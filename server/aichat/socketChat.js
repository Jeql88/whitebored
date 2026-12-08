"use strict";

const { parseCommand } = require("./commands");
const { applyDiff, includesBoard, retrievalDocIds } = require("../scope");
const { parseTypedScope } = require("../scope/typed");
const { needsReview, unclearEntries, countUnclear, applyCorrections } = require("../transcription/review");
const { contextTurns } = require("./history");

// What a chip's turn says in the transcript. The client shows the same words.
const CHIP_LABELS = { notes: "Write notes", cards: "Make flashcards", read: "Read board" };

// What went wrong, as a code the chat panel turns into words (slice 36). The
// browser shows the reset time in its own timezone, so the moment is sent, not text.
function errorFor(err) {
  if (err?.readFailed) return { error: "read_failed" };
  if (err?.quotaExhausted) return err.resetsAt ? { error: "limit", resetsAt: err.resetsAt } : { error: "limit" };
  if (err?.allModelsBusy) return { error: "busy" };
  return { error: "failed" };
}

// The model's tools (slice 34), each mapped to the job a chip runs. Practice is not
// an AI job: it sends the browser to the study page.
const TOOL_ACTIONS = {
  make_notes: "notes",
  make_flashcards: "cards",
  read_board: "read",
  open_practice: "practice",
};
const WORKING = { notes: "Writing your notes…", cards: "Making your flashcards…", read: "Reading your board…" };

// The AI-chat Socket.IO channel (slice #13, D10) — the "Chat" tab's transport. It
// wires the chat responder to a socket without the responder or its tests ever
// knowing about Socket.IO: the socket is the seam, driven in tests with a fake that
// records emits and fires the inbound event by hand (no real Socket.IO, per the
// slice constraints).
//
//   registerChatHandlers(socket, { responder, canAccess, boardText });
//
// Events:
//   in:  "aiChatMessage"   { boardId, text, elements? }   typed text
//        "aiChatAction"    { boardId, action: "notes"|"cards"|"read", elements?, read? }
//                                                  a chip — no text parsing
//        "aiChatReview"    { boardId, decision: "confirm"|"cancel", corrections? }
//                                                  the answer to a review card
//        "aiChatStop"      { boardId }            stop the answer streaming (slice 32)
//        "aiChatConfirm"   { boardId, decision: "yes"|"no", elements? }
//                                                  the answer to a replace question (35)
//        "aiChatHistory"   { boardId }            the caller's saved chat for this board
//        "aiChatClear"     { boardId }            delete the caller's chat for this board
//   out: "aiChatReply"     { boardId, message }   the assistant message (see index.js)
//        "aiChatNeedsRead" { boardId, action }    read the board in the browser,
//                                                  then resend the action with read: true
//        "aiChatScope"     { boardId, scope }      scope set by typing; the selector follows
//        "aiChatHistory"   { boardId, messages }   saved turns, oldest first
//        "aiChatCleared"   { boardId }
//        "aiChatDelta"     { boardId, text }       the answer so far, while it streams
//        "aiChatStatus"    { boardId, status, message, job? }  working / reading / waiting
//        "aiChatNavigate"  { boardId, to: "study" }  the model opened practice (slice 34)
//        "aiChatError"     { boardId, error, resetsAt? }  a typed failure (slice 36):
//                          limit | busy | read_failed | forbidden | failed
//
// Access is checked
// through the injected `canAccess(user, boardId)` seam (mirroring the notes/scene
// handlers) so a client can't ask the AI about a board it can't reach; the board
// context is fetched through the injected `boardText(boardId)` seam so this file
// stays drivable from a unit test with fakes.

function registerChatHandlers(socket, {
  responder,
  canAccess,
  boardText,
  // Optional: when wired, chat can act on the board rather than only describe it.
  needsRead,   // (boardId, elements) -> boolean
  makeNotes,   // (boardId, opts) -> notes record
  makeCards,   // (boardId, opts) -> cards collection
  forceRead,   // (boardId, { readFailed }) -> the artifact the client just read and stored
  // What jobs and answers work FROM (slice 26). Optional: without them chat works
  // from the board and every document, as it did before scope existed.
  listDocuments, // (boardId) -> [{ docId, filename }]
  loadScope,     // (boardId) -> scope
  saveScope,     // (boardId, scope) -> scope
  // The stored reading of the board (slice 27): words the reader was unsure of are
  // shown for review before notes are written from them.
  loadReading,   // (boardId) -> transcription artifact | null
  saveReading,   // (boardId, artifact) -> void
  // Per-user chat history (slice 28): { append, load, clear } keyed by board + user.
  history,
  // How many notes the board has now (slice 35), so a model-called make_notes can
  // ask before replacing them.
  countNotes,    // (boardId) -> number
} = {}) {
  if (!responder || typeof responder.answer !== "function") {
    throw new Error("registerChatHandlers: a chat responder is required");
  }

  // Gate on board access when a checker is wired (production). Fail closed on a
  // rejected/false check — no reply, and the model is never called.
  const allowedOn = async (boardId) => {
    if (typeof canAccess !== "function") return true;
    const ok = await canAccess(socket.user, boardId).catch(() => false);
    const allowed = ok === true || (ok && ok.allowed === true);
    if (!allowed) socket.emit("aiChatError", { boardId, error: "forbidden" });
    return allowed;
  };

  // History belongs to the signed-in user; guests chat for the session only.
  const historyUser = () => {
    const u = socket.user;
    return history && u?.userId && !u.isGuest ? u.userId : null;
  };
  // Saving is a record of the chat, not part of it: a failed write is logged and
  // the conversation carries on.
  const save = async (boardId, message) => {
    const userId = historyUser();
    if (!userId) return;
    await history.append(boardId, userId, message).catch((err) =>
      console.error("[aichat] history save failed:", err.message)
    );
  };

  // The answer streaming on each board, so Stop can abort it (slice 32).
  const streams = new Map(); // boardId -> AbortController
  // A replace question waiting for Yes or No (slice 35). Only an asked question
  // can be answered, so a stray Yes never writes anything.
  const confirms = new Map(); // boardId -> action

  const reply = async (boardId, message) => {
    socket.emit("aiChatReply", { boardId, message });
    await save(boardId, message);
  };
  const FROM_BOARD = { bucket: "board", label: "from your board", addableToNotes: false };
  const FROM_DOCUMENTS = { bucket: "document", label: "from your documents", addableToNotes: false };

  // " (2 from your documents)" when a job's output mixes sources; nothing when it
  // all came from one place.
  const mixed = (fromDocs, count, from) => {
    if (fromDocs === 0) return "";
    if (fromDocs === count) return from.board ? " (all from your documents)" : " from your documents";
    return ` (${fromDocs} from your documents)`;
  };

  // The ONE place each job runs, whether it was asked for by a chip, by a typed
  // command, or (later) by the model calling a tool. A new way to ask must only
  // ever add a caller here, never a second implementation of the job.
  //
  // `read` is the browser saying it has just read and stored the board. Reading
  // has to happen in the browser (ink is rasterized there), so when the board has
  // changed the server cannot read it itself: it asks the client to, and the
  // client sends the same job back with read: true.
  const scopeOf = async (boardId) =>
    typeof loadScope === "function" ? loadScope(boardId).catch(() => null) : null;

  const runJob = async (boardId, action, { elements, read, readFailed } = {}) => {
    const userId = socket.user?.userId;

    // Notes and flashcards work from what "From" selects: the board, documents, or
    // both (overhaul slice 46). With the board out of scope it isn't read, so it
    // can't be stale and has nothing to review.
    const scope = await scopeOf(boardId);
    const from = { board: includesBoard(scope), docIds: retrievalDocIds(scope) };
    const source = from.board ? FROM_BOARD : FROM_DOCUMENTS;

    if (action === "notes" && typeof makeNotes === "function") {
      const stale =
        from.board && !read && typeof needsRead === "function"
          ? await needsRead(boardId, elements).catch(() => false)
          : false;
      if (stale) {
        socket.emit("aiChatNeedsRead", { boardId, action });
        return;
      }
      // Notes are never written from words the user had no chance to correct. The
      // reading is asked about once; confirming marks it reviewed.
      const reading = from.board && typeof loadReading === "function" ? await loadReading(boardId) : null;
      if (needsReview(reading)) {
        const n = countUnclear(reading);
        await reply(boardId, {
          role: "assistant",
          text: `I couldn't make out ${n} ${n === 1 ? "word" : "words"} on your board. Correct ${n === 1 ? "it" : "them"} or leave ${n === 1 ? "it" : "them"} as ${n === 1 ? "it is" : "they are"}, then confirm and I'll write your notes.`,
          source: FROM_BOARD,
          artifact: { kind: "review", entries: unclearEntries(reading) },
        });
        return;
      }
      socket.emit("aiChatStatus", { boardId, status: "working", message: "Writing your notes…" });
      const record = await makeNotes(boardId, { elements, userId, from });
      const lines = record?.lines || [];
      const count = lines.length;
      const fromDocs = lines.filter((l) => l?.origin === "document").length;
      const cut = record?.documentsTruncated
        ? " Some documents were too long to read whole, so I used their first pages."
        : "";
      await reply(boardId, {
        role: "assistant",
        text: count
          ? `Wrote ${count} ${count === 1 ? "note" : "notes"}${mixed(fromDocs, count, from)}.${cut}`
          : from.board
            ? "I read your board but could not write notes that trace back to it. Try adding more written detail."
            : "I could not write notes that trace back to the documents in “From”. Check they have text, or pick others.",
        source,
        // The lines ride with the message so the Notes tab can be replaced live;
        // chat itself shows only the summary and an "Open in Notes" action.
        artifact: { kind: "notes", lines: record?.lines || [] },
      });
      return;
    }

    if (action === "cards" && typeof makeCards === "function") {
      socket.emit("aiChatStatus", { boardId, status: "working", message: "Making your flashcards…" });
      const deck = await makeCards(boardId, { elements, userId, from });
      const count = deck?.cards?.length || 0;
      const fromDocs = deck?.counts?.document || 0;
      await reply(boardId, {
        role: "assistant",
        text: count
          ? `I made ${count} flashcards${mixed(fromDocs, count, from)}. Tap Practise to study them.`
          : deck?.needsNotes
            ? from.board
              ? "Flashcards are made from your notes. Tap Notes first, then Flashcards."
              : "Flashcards are made from your notes, and none come from the documents in “From” yet. Tap Notes first, then Flashcards."
            : "I could not make flashcards from these notes yet — try adding more written detail.",
        source,
        artifact: { kind: "cards", count },
      });
      return;
    }

    // Re-reading the board. Ink is rasterized in the browser, so unless the browser
    // has just read it, ask it to; it sends this job back with read: true.
    if (action === "read") {
      if (!read) {
        socket.emit("aiChatNeedsRead", { boardId, action });
        return;
      }
      socket.emit("aiChatStatus", { boardId, status: "reading", message: "Reading your board…" });
      // A failed read stores nothing, so the previous reading stays in use.
      const fresh = typeof forceRead === "function"
        ? await forceRead(boardId, { elements, readFailed: readFailed === true, userId }).catch((e) => {
            throw Object.assign(e instanceof Error ? e : new Error(String(e)), { readFailed: true });
          })
        : null;
      const words = (fresh?.entries || []).flatMap((e) => e.segments || [])
        .filter((sg) => String(sg?.text || "").trim()).length;
      await reply(boardId, {
        role: "assistant",
        text: words
          ? `I read your board and found ${words} pieces of text. Ask me anything about it, or tap Notes.`
          : "I read your board but could not make out any writing. Try writing a little larger.",
        source: FROM_BOARD,
      });
      return;
    }

    return false; // no maker wired for this action
  };

  // A function the model called (slice 34): the same job its chip runs, with the
  // chip's working state, so asking in words and tapping behave the same.
  const runTool = async (boardId, toolCall, { elements } = {}) => {
    const action = TOOL_ACTIONS[toolCall?.name];
    if (action === "practice") {
      socket.emit("aiChatNavigate", { boardId, to: "study" });
      await reply(boardId, {
        role: "assistant",
        text: "Opening your flashcards so you can practise.",
        source: { bucket: "general", label: "practice", addableToNotes: false },
      });
      return;
    }
    // The model may have misread the message, and notes are the user's work: ask
    // before replacing any. Chips and slash commands are explicit and never ask.
    if (action === "notes" && typeof countNotes === "function") {
      const existing = Number(await countNotes(boardId).catch(() => 0)) || 0;
      if (existing > 0) {
        confirms.set(boardId, action);
        await reply(boardId, {
          role: "assistant",
          text: `Replace your ${existing} ${existing === 1 ? "note" : "notes"}? New notes will be written from what “From” selects; lines you wrote yourself are kept.`,
          source: { bucket: "general", label: "confirm", addableToNotes: false },
          artifact: { kind: "confirm", action, count: existing },
        });
        return;
      }
    }
    if (action) {
      socket.emit("aiChatStatus", { boardId, status: "working", job: action, message: WORKING[action] });
      if ((await runJob(boardId, action, { elements })) !== false) return;
    }
    await reply(boardId, {
      role: "assistant",
      text: "I can't do that here yet — try the chips below instead.",
      source: { bucket: "general", label: "general knowledge", addableToNotes: false },
    });
  };

  // A chip. It names its job outright, so nothing is parsed — a chip can never be
  // misread as a question.
  socket.on("aiChatAction", async (payload = {}) => {
    const { boardId, action, elements, read } = payload;
    if (!boardId || typeof boardId !== "string") return;
    if (!(await allowedOn(boardId))) return;
    if (!CHIP_LABELS[action]) {
      socket.emit("aiChatError", { boardId, error: "failed" });
      return;
    }
    // read: true is the browser resuming a job after reading the board; the
    // request that started it is already saved.
    if (read !== true) await save(boardId, { role: "user", text: CHIP_LABELS[action] });
    try {
      const ran = await runJob(boardId, action, { elements, read: read === true });
      if (ran === false) socket.emit("aiChatError", { boardId, error: "failed" });
    } catch (err) {
      console.error(`[aichat] ${action} failed:`, err.message);
      socket.emit("aiChatError", { boardId, ...errorFor(err) });
    }
  });

  // The answer to a replace question (slice 35). Yes runs the job it asked about —
  // review card included; No leaves everything as it was.
  socket.on("aiChatConfirm", async (payload = {}) => {
    const { boardId, decision, elements } = payload;
    if (!boardId || typeof boardId !== "string") return;
    if (!(await allowedOn(boardId))) return;
    const action = confirms.get(boardId);
    if (!action) return;
    confirms.delete(boardId);

    if (decision !== "yes") {
      await reply(boardId, {
        role: "assistant",
        text: "Okay — your notes are unchanged.",
        source: { bucket: "general", label: "confirm", addableToNotes: false },
      });
      return;
    }
    try {
      socket.emit("aiChatStatus", { boardId, status: "working", job: action, message: WORKING[action] });
      await runJob(boardId, action, { elements });
    } catch (err) {
      console.error(`[aichat] ${action} failed:`, err.message);
      socket.emit("aiChatError", { boardId, ...errorFor(err) });
    }
  });

  // The caller's own history for this board, on join. Keyed by the authenticated
  // user, never by anything the client sends, so one user can't read another's.
  socket.on("aiChatHistory", async ({ boardId } = {}) => {
    if (!boardId || typeof boardId !== "string") return;
    if (!(await allowedOn(boardId))) return;
    const userId = historyUser();
    const messages = userId ? await history.load(boardId, userId).catch(() => []) : [];
    socket.emit("aiChatHistory", { boardId, messages });
  });

  // Clear chat: the caller's history for this board only. Notes and flashcards
  // are separate records and are never touched.
  socket.on("aiChatClear", async ({ boardId } = {}) => {
    if (!boardId || typeof boardId !== "string") return;
    if (!(await allowedOn(boardId))) return;
    const userId = historyUser();
    if (userId) await history.clear(boardId, userId);
    socket.emit("aiChatCleared", { boardId });
  });

  // The review card's answer. Confirm applies the corrections to the STORED reading
  // (never a whole artifact from the browser, which could be stale) and writes
  // notes; cancel ends the job with nothing written.
  socket.on("aiChatReview", async (payload = {}) => {
    const { boardId, decision, corrections, elements } = payload;
    if (!boardId || typeof boardId !== "string") return;
    if (!(await allowedOn(boardId))) return;

    if (decision !== "confirm") {
      await reply(boardId, {
        role: "assistant",
        text: "Okay — nothing was written. Fix the words on your board and tap Notes again when you're ready.",
        source: FROM_BOARD,
      });
      return;
    }

    try {
      const reading = typeof loadReading === "function" ? await loadReading(boardId) : null;
      if (!reading || typeof saveReading !== "function") {
        socket.emit("aiChatError", { boardId, error: "read_failed" });
        return;
      }
      const corrected = applyCorrections(reading, Array.isArray(corrections) ? corrections : []);
      await saveReading(boardId, corrected);
      await runJob(boardId, "notes", { elements, read: true });
    } catch (err) {
      console.error("[aichat] review failed:", err.message);
      socket.emit("aiChatError", { boardId, ...errorFor(err) });
    }
  });

  socket.on("aiChatMessage", async (payload = {}) => {
    const { boardId, text, elements, readFailed } = payload;
    if (!boardId || typeof boardId !== "string") return;
    const question = typeof text === "string" ? text.trim() : "";
    if (!question) return; // empty question — nothing to ask, no model call
    if (!(await allowedOn(boardId))) return;
    // What the model remembers (slice 33): the caller's own earlier turns, read
    // before this question is saved so it isn't sent twice. Guests have none.
    const historyUserId = historyUser();
    const earlier = historyUserId
      ? contextTurns(await history.load(boardId, historyUserId).catch(() => []))
      : [];
    await save(boardId, { role: "user", text: question });

    try {
      const { action, attempted } = parseCommand(question);

      // An unrecognised slash command is a typo, not a question. Answering it as
      // prose would hide the mistake and spend a model call doing so.
      if (action === "unknown") {
        await reply(boardId, {
          role: "assistant",
          text: `I do not know the command ${attempted}. Try /generate-notes, /generate-flashcards or /read-board — or just ask in your own words.`,
          source: { bucket: "general", label: "general knowledge", addableToNotes: false },
        });
        return;
      }

      // An explicit re-read is its own outcome: the user asked for the board to be
      // looked at again, so report what was found rather than silently answering.
      // The browser has already read the board for /read-board.
      if (action === "read") {
        await runJob(boardId, "read", { elements, read: true, readFailed: readFailed === true });
        return;
      }

      // Telling chat what to work from. Resolved by name, saved, and pushed to the
      // selector so the two ways of setting scope always agree.
      if (action === "scope" && typeof saveScope === "function" && typeof listDocuments === "function") {
        const docs = (await listDocuments(boardId).catch(() => [])) || [];
        const parsed = parseTypedScope(question, docs);
        if (parsed?.from) {
          const next = applyDiff(await scopeOf(boardId), { from: parsed.from });
          await saveScope(boardId, next);
          socket.emit("aiChatScope", { boardId, scope: next });
          const names = parsed.from.docIds === null
            ? docs.map((d) => d.filename)
            : docs.filter((d) => parsed.from.docIds.includes(d.docId)).map((d) => d.filename);
          const parts = [...(next.from.board ? ["your board"] : []), ...names];
          await reply(boardId, {
            role: "assistant",
            text: `Now working from ${parts.length ? parts.join(" and ") : "your board"}.`,
            source: { bucket: "general", label: "scope", addableToNotes: false },
          });
          return;
        }
        if (parsed?.unknown) {
          await reply(boardId, {
            role: "assistant",
            text: docs.length
              ? `I couldn't find a document called “${parsed.unknown}”. Your documents are: ${docs.map((d) => d.filename).join(", ")}.`
              : `I couldn't find a document called “${parsed.unknown}” — this board has no documents yet.`,
            source: { bucket: "general", label: "scope", addableToNotes: false },
          });
          return;
        }
      }

      // A slash command names its job outright: no model call. Without a maker
      // wired, fall through and answer — the one thing chat can always do.
      if ((action === "notes" || action === "cards")
          && (await runJob(boardId, action, { elements })) !== false) {
        return;
      }

      // Tell the user what is about to happen. A request that has to re-read the
      // board takes far longer than one that does not, and silence for that long
      // reads as a hang.
      const stale =
        typeof needsRead === "function"
          ? await needsRead(boardId, elements).catch(() => false)
          : false;
      if (stale) {
        socket.emit("aiChatStatus", {
          boardId,
          status: "reading",
          message: "Your board changed — reading it first…",
        });
      }

      const board =
        typeof boardText === "function"
          ? await boardText(boardId).catch(() => "")
          : "";
      // Answers search only the documents in scope (null = every document).
      const docIds = retrievalDocIds(await scopeOf(boardId));
      // The answer streams (slice 32): its text goes out as it arrives, and Stop
      // aborts the model call itself, so a cancelled answer stops spending budget.
      const controller = new AbortController();
      streams.get(boardId)?.abort();
      streams.set(boardId, controller);
      let message;
      try {
        message = await responder.answer({
          question,
          boardText: board || "",
          scope: docIds === null ? { boardId } : { boardId, docIds },
          userId: socket.user?.userId,
          history: earlier,
          signal: controller.signal,
          onDelta: (text) => socket.emit("aiChatDelta", { boardId, text }),
          onWaiting: () =>
            socket.emit("aiChatStatus", { boardId, status: "working", message: "Waiting for the AI…" }),
        });
      } finally {
        if (streams.get(boardId) === controller) streams.delete(boardId);
      }
      // Prose that asks for a job comes back as a function call (slice 34).
      if (message?.toolCall) {
        await runTool(boardId, message.toolCall, { elements });
        return;
      }
      await reply(boardId, message);
    } catch (err) {
      // The central module absorbs rate limits into a working state, so a throw here
      // is a real fault — fail loud to the client rather than leaving it waiting.
      // Whatever had already streamed is kept, so the reply ends with what arrived.
      console.error("[aichat] answer failed:", err.message);
      if (err.partialMessage) await reply(boardId, err.partialMessage).catch(() => {});
      socket.emit("aiChatError", { boardId, ...errorFor(err) });
    }
  });

  // Stop (slice 32): abort the answer streaming for this board. Its partial text
  // still arrives as a reply marked stopped, and is saved like any other.
  socket.on("aiChatStop", (payload = {}) => {
    const { boardId } = payload;
    if (!boardId || typeof boardId !== "string") return;
    streams.get(boardId)?.abort();
  });

  // A closed tab can't read the rest of an answer, so stop paying for it.
  socket.on("disconnect", () => {
    for (const controller of streams.values()) controller.abort();
    streams.clear();
  });
}

module.exports = { registerChatHandlers };
