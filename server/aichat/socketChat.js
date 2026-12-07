"use strict";

const { parseCommand } = require("./commands");

// The AI-chat Socket.IO channel (slice #13, D10) — the "Chat" tab's transport. It
// wires the chat responder to a socket without the responder or its tests ever
// knowing about Socket.IO: the socket is the seam, driven in tests with a fake that
// records emits and fires the inbound event by hand (no real Socket.IO, per the
// slice constraints).
//
//   registerChatHandlers(socket, { responder, canAccess, boardText });
//
// Events:
//   in:  "aiChatMessage"   { boardId, text, elements?, model? }   typed text
//        "aiChatAction"    { boardId, action: "notes"|"cards", elements?, model?, read? }
//                                                  a chip — no text parsing
//   out: "aiChatReply"     { boardId, message }   the assistant message (see index.js)
//        "aiChatNeedsRead" { boardId, action }    read the board in the browser,
//                                                  then resend the action with read: true
//        "aiChatStatus"    { boardId, status, message }
//        "aiChatError"     { boardId, error }     denied access or an unexpected fault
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

  const reply = (boardId, message) => socket.emit("aiChatReply", { boardId, message });
  const FROM_BOARD = { bucket: "board", label: "from your board", addableToNotes: false };

  // The ONE place each job runs, whether it was asked for by a chip, by a typed
  // command, or (later) by the model calling a tool. A new way to ask must only
  // ever add a caller here, never a second implementation of the job.
  //
  // `read` is the browser saying it has just read and stored the board. Reading
  // has to happen in the browser (ink is rasterized there), so when the board has
  // changed the server cannot read it itself: it asks the client to, and the
  // client sends the same job back with read: true.
  const runJob = async (boardId, action, { elements, model, read } = {}) => {
    const userId = socket.user?.userId;

    if (action === "notes" && typeof makeNotes === "function") {
      const stale =
        !read && typeof needsRead === "function"
          ? await needsRead(boardId, elements).catch(() => false)
          : false;
      if (stale) {
        socket.emit("aiChatNeedsRead", { boardId, action });
        return;
      }
      socket.emit("aiChatStatus", { boardId, status: "working", message: "Writing your notes…" });
      const record = await makeNotes(boardId, { elements, model, userId });
      const count = record?.lines?.length || 0;
      reply(boardId, {
        role: "assistant",
        text: count
          ? `Wrote ${count} ${count === 1 ? "note" : "notes"}.`
          : "I read your board but could not write notes that trace back to it. Try adding more written detail.",
        source: FROM_BOARD,
        // The lines ride with the message so the Notes tab can be replaced live;
        // chat itself shows only the summary and an "Open in Notes" action.
        artifact: { kind: "notes", lines: record?.lines || [] },
      });
      return;
    }

    if (action === "cards" && typeof makeCards === "function") {
      socket.emit("aiChatStatus", { boardId, status: "working", message: "Making your flashcards…" });
      const deck = await makeCards(boardId, { elements, model, userId });
      const count = deck?.cards?.length || 0;
      reply(boardId, {
        role: "assistant",
        text: count
          ? `I made ${count} flashcards. Tap Practise to study them.`
          : deck?.needsNotes
            ? "Flashcards are made from your notes. Tap Notes first, then Flashcards."
            : "I could not make flashcards from this board yet — try adding more written detail.",
        source: FROM_BOARD,
        artifact: { kind: "cards", count },
      });
      return;
    }

    return false; // no maker wired for this action
  };

  // A chip. It names its job outright, so nothing is parsed — a chip can never be
  // misread as a question.
  socket.on("aiChatAction", async (payload = {}) => {
    const { boardId, action, elements, model, read } = payload;
    if (!boardId || typeof boardId !== "string") return;
    if (!(await allowedOn(boardId))) return;
    if (action !== "notes" && action !== "cards") {
      socket.emit("aiChatError", { boardId, error: "unknown_action" });
      return;
    }
    try {
      const ran = await runJob(boardId, action, { elements, model, read: read === true });
      if (ran === false) socket.emit("aiChatError", { boardId, error: "not_configured" });
    } catch (err) {
      console.error(`[aichat] ${action} failed:`, err.message);
      socket.emit("aiChatError", { boardId, error: "job_failed" });
    }
  });

  socket.on("aiChatMessage", async (payload = {}) => {
    const { boardId, text, elements, model, readFailed } = payload;
    if (!boardId || typeof boardId !== "string") return;
    const question = typeof text === "string" ? text.trim() : "";
    if (!question) return; // empty question — nothing to ask, no model call
    if (!(await allowedOn(boardId))) return;

    try {
      const { action, attempted } = parseCommand(question);

      // An unrecognised slash command is a typo, not a question. Answering it as
      // prose would hide the mistake and spend a model call doing so.
      if (action === "unknown") {
        reply(boardId, {
          role: "assistant",
          text: `I do not know the command ${attempted}. Try /generate-notes, /generate-flashcards or /read-board — or just ask in your own words.`,
          source: { bucket: "general", label: "general knowledge", addableToNotes: false },
        });
        return;
      }

      // An explicit re-read is its own outcome: the user asked for the board to be
      // looked at again, so report what was found rather than silently answering.
      if (action === "read") {
        socket.emit("aiChatStatus", { boardId, status: "reading", message: "Reading your board…" });
        const fresh = typeof forceRead === "function"
          ? await forceRead(boardId, { elements, model, readFailed: readFailed === true, userId: socket.user?.userId }).catch((e) => ({ error: e }))
          : null;
        const words = fresh?.error
          ? null
          : (fresh?.entries || []).flatMap((e) => e.segments || [])
              .filter((sg) => String(sg?.text || "").trim()).length;
        reply(boardId, {
          role: "assistant",
          text: fresh?.error
            ? "I could not read the board just now. Your previous reading is still in use."
            : words
              ? `I read your board and found ${words} pieces of text. Ask me anything about it, or tap Notes.`
              : "I read your board but could not make out any writing. Try writing a little larger.",
          source: FROM_BOARD,
        });
        return;
      }

      // Acting on the board is a different job from answering about it. Without a
      // maker wired, fall through and answer — the one thing chat can always do.
      if ((action === "notes" || action === "cards")
          && (await runJob(boardId, action, { elements, model })) !== false) {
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
      const message = await responder.answer({
        question,
        boardText: board || "",
        scope: { boardId },
        userId: socket.user?.userId,
        // The model the user picked, if any — chat honours the same choice the
        // rest of the app does rather than always taking the server default.
        model,
      });
      reply(boardId, message);
    } catch (err) {
      // The central module absorbs rate limits into a working state, so a throw here
      // is a real fault — fail loud to the client rather than leaving it waiting.
      console.error("[aichat] answer failed:", err.message);
      socket.emit("aiChatError", { boardId, error: "answer_failed" });
    }
  });
}

module.exports = { registerChatHandlers };
