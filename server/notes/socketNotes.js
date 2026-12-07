"use strict";

const { lineFromChatMessage } = require("./fromChat");

// The notes Socket.IO channel. Notes are WRITTEN by chat now (server/aichat, via
// notes/forChat.js); this channel only moves a chat answer into the saved notes.
//
//   registerNotesHandlers(socket, { store, canAccess });
//
//   in:  "addChatToNotes" { boardId, text, bucket, sourceElementIds, citation }
//   out: "notesDone"      { boardId, record }   the saved notes, with the new line
//        "notesError"     { boardId, error }
//
// Access is checked through the injected `canAccess(user, boardId)` seam so a
// client can't change notes on a board it can't reach. All deps are injected so
// this file is drivable from a unit test with fakes.

function registerNotesHandlers(socket, { store, canAccess } = {}) {
  // Move a verified AI-chat answer into the notes artifact (slice #14, D11/D12).
  // The client mirrors this rule so it never offers an un-addable move, but the
  // server re-checks provenance here rather than trusting the emit: general
  // knowledge must never be laundered into the artifact (story 19).
  socket.on("addChatToNotes", async (payload = {}) => {
    const { boardId, text, bucket, sourceElementIds, citation } = payload;
    if (!boardId) return;

    if (typeof canAccess === "function") {
      const ok = await canAccess(socket.user, boardId).catch(() => false);
      const allowed = ok === true || (ok && ok.allowed === true);
      if (!allowed) {
        socket.emit("notesError", { boardId, error: "forbidden" });
        return;
      }
    }

    // Rebuild the chat message shape the provenance rule is written against, so
    // one module decides addability for both the socket and the generator paths.
    const line = lineFromChatMessage({
      role: "assistant",
      text,
      source: {
        bucket,
        addableToNotes: bucket === "board" || bucket === "document",
        sourceElementIds,
        docId: citation?.docId,
        page: citation?.page,
      },
    });
    if (!line) return; // not addable — refuse silently, the UI offered nothing

    if (!store || typeof store.load !== "function") return;

    try {
      const record = (await store.load(boardId)) || { boardId, lines: [] };
      const lines = Array.isArray(record.lines) ? record.lines : [];
      const updated = { ...record, boardId, lines: [...lines, line] };

      await store.save(updated);
      // Hand back the whole artifact so the panel re-renders with the new line.
      socket.emit("notesDone", { boardId, record: updated });
    } catch (err) {
      console.error("[notes] add-from-chat failed:", err.message);
      socket.emit("notesError", { boardId, error: "add_failed" });
    }
  });
}

module.exports = { registerNotesHandlers };
