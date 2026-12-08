// Socket.IO wiring: handshake auth, room join + scene hydration, then delegate
// to the scene and presence handler modules.

const { socketAuth } = require("../middleware/auth");
const { registerSceneHandlers, loadScene } = require("./scene");
const { registerPresenceHandlers } = require("./presence");
const { registerNotesHandlers } = require("../notes/socketNotes");
const { createNotesFromGemini } = require("../notes");
const { createNotesStore } = require("../notes/store");
const { boardVersion } = require("../recognition/boardVersion");
const { transcriptionText } = require("../notes/verify");
const { createNotesRegenerator } = require("../notes/regenerate");
const { createChatNotesMaker } = require("../notes/forChat");
const { createChatCardsMaker } = require("../cards/forChat");
const { createCardsFromGemini } = require("../cards");
const { createCardsStore } = require("../cards/store");
const { createScopeStore } = require("../scope/store");
const { createHistoryStore } = require("../aichat/history");
const { createGeminiFromConfig } = require("../gemini");
const { registerChatHandlers } = require("../aichat/socketChat");
const { createChatResponder } = require("../aichat");
const { createRetriever } = require("../retrieval");
const { createChunkStore } = require("../retrieval/store");
const { createDocumentStore } = require("../documents");
const config = require("../config");
const { canAccessBoard, getBoard, toObjectId } = require("../auth/boards");
const { getCollections, db } = require("../db");

// Max simultaneous Socket.IO connections per IP — prevents a single client
// from opening hundreds of sockets to inflate broadcast traffic or memory.
const MAX_CONNS_PER_IP = 10;
const connsByIp = new Map(); // ip -> Set of socket ids

function initSocket(io) {
  io.use(socketAuth);

  // Build the Notes streaming pipeline once (D6/D9). All Gemini access is through
  // the central module; if no key is configured the generator is null and the
  // notes handler is simply not registered — the feature degrades gracefully
  // rather than crashing collab.
  const gemini = createGeminiFromConfig(config);
  const notesGenerator = createNotesFromGemini(gemini);
  const cardsGenerator = createCardsFromGemini(gemini);

  // AI-chat responder (D10/D11 — the "Chat" tab). Built once, gated on Gemini being
  // configured (same graceful-degradation contract as notes: no key → no handler,
  // collab still runs). The retriever is the retrieved-document-chunk context bucket
  // (slice #12): it needs embeddings, so it is only wired when the client supports
  // embed(). The chunk collection is accessed via the raw db handle WITHOUT adding an
  // index in db.js (mirrors slice #11's lazy document access). If no chunks are
  // indexed yet, retrieve() simply returns [] and the chat still answers from the
  // board or general knowledge.
  const chatResponder = (() => {
    if (!gemini || typeof gemini.embed !== "function") return null;
    try {
      const documents = createDocumentStore({
        bucket: new (require("mongodb").GridFSBucket)(db, { bucketName: "documents" }),
        collection: db.collection("documents"),
      });
      const chunks = createChunkStore({ collection: db.collection("documentChunks") });
      const retriever = createRetriever({ gemini, chunks, documents });
      return createChatResponder({
        gemini,
        retrieve: (query, scope) => retriever.retrieve(query, scope),
        documents,
      });
    } catch (err) {
      console.error("[aichat] responder wiring failed, AI chat disabled:", err.message);
      return null;
    }
  })();

  // The board's documents. Built per call so it picks up the db after connectDB.
  const documentStore = () =>
    createDocumentStore({
      bucket: new (require("mongodb").GridFSBucket)(db, { bucketName: "documents" }),
      collection: db.collection("documents"),
    });

  // The pages of the documents a notes run reads (overhaul slice 46): every one of
  // the board's documents (docIds null) or just those chosen. Listing by board
  // first means a document id from another board can never be read here.
  async function loadDocuments(boardId, docIds) {
    const store = documentStore();
    const listed = await store.list(boardId);
    const wanted = Array.isArray(docIds) ? listed.filter((d) => docIds.includes(d.docId)) : listed;
    const full = await Promise.all(
      wanted.map(async (d) => {
        const doc = await store.get(d.docId);
        return doc ? { docId: d.docId, filename: d.filename, pages: doc.pages || [] } : null;
      })
    );
    return full.filter(Boolean);
  }

  // Flatten a board's stored text into the "board" context bucket for the AI chat:
  // the persisted Notes artifact lines plus the board's extracted-text fields (the
  // same fields the D20 search indexes). Read-only; degrades to "" on any miss so a
  // chat still runs (and simply can't earn a board tag) when a board has no text yet.
  async function boardTextFor(boardId) {
    const parts = [];
    try {
      const notes = await getCollections().notes.findOne({ boardId });
      if (notes && Array.isArray(notes.lines)) {
        for (const line of notes.lines) {
          if (line && typeof line.text === "string") parts.push(line.text);
        }
      }
      // The TRANSCRIPTION is the board as it was actually read, and it is present
      // long before any notes exist. Omitting it meant chat reported an empty
      // board while the words it needed were sitting in the same document — the
      // only source with content was the one never consulted.
      const fromRead = transcriptionText(notes?.transcription);
      if (fromRead.trim()) parts.push(fromRead);
    } catch { /* no notes yet */ }
    try {
      const _id = toObjectId(boardId);
      if (_id) {
        const board = await getCollections().whiteboards.findOne(
          { _id },
          { projection: { transcriptionText: 1, typedLabelsText: 1, notesText: 1 } }
        );
        for (const f of ["transcriptionText", "typedLabelsText", "notesText"]) {
          if (board && typeof board[f] === "string") parts.push(board[f]);
        }
      }
    } catch { /* no board text yet */ }
    return parts.join("\n");
  }

  io.on("connection", (socket) => {
    // Connection cap per IP.
    const ip = socket.handshake.headers["x-forwarded-for"]?.split(",")[0].trim()
      || socket.handshake.address;
    if (!connsByIp.has(ip)) connsByIp.set(ip, new Set());
    const ipConns = connsByIp.get(ip);
    if (ipConns.size >= MAX_CONNS_PER_IP) {
      socket.disconnect(true);
      return;
    }
    ipConns.add(socket.id);
    socket.on("disconnect", () => {
      ipConns.delete(socket.id);
      if (ipConns.size === 0) connsByIp.delete(ip);
    });
    socket.on("joinWhiteboard", async (whiteboardId) => {
      if (!whiteboardId) return;

      const { allowed, shareMode } = await canAccessBoard(socket.user, whiteboardId).catch(
        () => ({ allowed: false, shareMode: "edit" })
      );

      if (!allowed) {
        // Tell guest that auth is required for this board.
        socket.emit("accessDenied", {
          whiteboardId,
          reason: socket.user?.isGuest ? "auth_required" : "forbidden",
        });
        return;
      }

      // Attach shareMode to socket so scene handler can enforce view-only.
      socket.shareMode = shareMode;

      socket.join(whiteboardId);
      socket.whiteboardId = whiteboardId;

      // Hydrate this socket with the stored snapshot (or null for a new board).
      try {
        const scene = await loadScene(whiteboardId);
        socket.emit("sceneInit", { ...(scene || {}), shareMode });
      } catch (err) {
        console.error("[socket] sceneInit failed:", err.message);
        socket.emit("sceneInit", { shareMode });
      }

      // Track authenticated link visitors so the board appears in their
      // "Shared with me" dashboard — but only if they're not the owner or
      // an explicit collaborator (they already have a stronger relationship).
      const uid = socket.user?.userId;
      const _id = toObjectId(whiteboardId);
      if (uid && !socket.user?.isGuest && _id) {
        const { whiteboards } = getCollections();
        whiteboards
          .findOne({ _id }, { projection: { userId: 1, collaborators: 1, editors: 1 } })
          .then((board) => {
            if (!board) return;
            const isOwner = String(board.userId) === String(uid);
            const isCollab =
              (Array.isArray(board.collaborators) && board.collaborators.some((c) => String(c.userId) === String(uid))) ||
              (Array.isArray(board.editors) && board.editors.map(String).includes(String(uid)));
            if (!isOwner && !isCollab) {
              whiteboards.updateOne({ _id }, { $addToSet: { visitors: uid } }).catch(() => {});
            }
          })
          .catch(() => {});
      }
    });

    // Owner can change shareMode live — verify ownership before broadcasting.
    socket.on("shareModeChanged", async ({ whiteboardId, shareMode }) => {
      if (!whiteboardId || !socket.rooms.has(whiteboardId)) return;
      if (!["edit", "view"].includes(shareMode)) return;
      const board = await getBoard(whiteboardId).catch(() => null);
      if (!board || String(board.userId) !== String(socket.user?.userId)) return;
      socket.shareMode = shareMode;
      socket.to(whiteboardId).emit("shareModeChanged", { shareMode });
    });

    registerSceneHandlers(io, socket);
    registerPresenceHandlers(io, socket);

    // "Add to notes" from chat. No model call, so it works with or without Gemini.
    // The store is built per-connection so it picks up collections after connectDB
    // resolved; access rides the same canAccessBoard seam the scene handlers use.
    registerNotesHandlers(socket, {
      store: createNotesStore({ collection: getCollections().notes }),
      canAccess: canAccessBoard,
    });

    // AI-chat channel (D10) — the "Chat" tab.
    // Gated on the responder being wired (Gemini configured with embeddings); access
    // rides the same canAccessBoard seam, board context through boardTextFor.
    if (chatResponder) {
      registerChatHandlers(socket, {
        responder: chatResponder,
        canAccess: canAccessBoard,
        boardText: boardTextFor,
        // Whether the board differs from the one the last transcription was read
        // from. Cheap: geometry only, no images, no model call.
        needsRead: async (boardId, elements) => {
          if (!Array.isArray(elements) || elements.length === 0) return false;
          const doc = await getCollections().notes.findOne({ boardId });
          const stored = doc?.transcription?.boardVersion;
          return !stored || stored !== boardVersion(elements);
        },
        // The client does the reading (ink is rasterized in the browser) and stores
        // it before sending /read-board, so the fresh read is the stored one. A
        // client-side failure is passed along so the reply does not report a stale
        // reading as if it were new.
        forceRead: async (boardId, { readFailed } = {}) => {
          if (readFailed) throw new Error("the board could not be read");
          const doc = await getCollections().notes.findOne({ boardId });
          return doc?.transcription || { entries: [] };
        },
        // What chat works from — the same per-board record the selector edits.
        listDocuments: (boardId) => documentStore().list(boardId),
        loadScope: (boardId) => createScopeStore({ collection: getCollections().scope }).load(boardId),
        saveScope: async (boardId, scope) =>
          (await createScopeStore({ collection: getCollections().scope }).save({ boardId, scope })).scope,
        history: createHistoryStore({ collection: getCollections().chatHistory }),
        // How many notes the board has, for the replace question (slice 35).
        countNotes: async (boardId) =>
          ((await getCollections().notes.findOne({ boardId }))?.lines || []).length,
        // The stored reading, for the review card. It lives on the notes record,
        // where the transcription route writes it and makeNotes reads it.
        loadReading: async (boardId) =>
          (await getCollections().notes.findOne({ boardId }))?.transcription || null,
        saveReading: (boardId, transcription) =>
          getCollections().notes.updateOne(
            { boardId },
            { $set: { boardId, transcription, updatedAt: new Date() } },
            { upsert: true }
          ),
        // Chat can write the notes itself, from whatever the last read produced.
        // It deliberately does NOT re-run the vision pipeline here: the board text
        // it already has is what chat answers from, and reusing it keeps a notes
        // request to a single model call.
        // Chat writes notes from the board's stored reading (the browser reads and
        // the review card corrects first), regenerating over saved notes so the
        // user's own lines survive a re-tap.
        makeNotes: notesGenerator
          ? createChatNotesMaker({
              generator: notesGenerator,
              regenerator: createNotesRegenerator({ generator: notesGenerator }),
              store: createNotesStore({ collection: getCollections().notes }),
              loadReading: async (boardId) =>
                (await getCollections().notes.findOne({ boardId }))?.transcription || null,
              loadDocuments,
            })
          : undefined,
        // Flashcards come from the saved notes: board lines make the notes deck
        // (as the /cards/generate route does), and document lines from the
        // documents in scope make the document deck.
        makeCards: cardsGenerator
          ? createChatCardsMaker({
              generator: cardsGenerator,
              notesStore: createNotesStore({ collection: getCollections().notes }),
              cardsStore: createCardsStore({ collection: getCollections().cards }),
            })
          : undefined,
      });
    }
  });
}

module.exports = { initSocket };
