"use strict";

// Notes written from chat — the Notes chip, /generate-notes and the review card
// all land here. The first run for a board writes notes; every later run
// REGENERATES over the saved ones (D7), so a line the user added from a chat
// answer or edited by hand survives a re-tap instead of being overwritten.
//
//   const makeNotes = createChatNotesMaker({ generator, regenerator, store, loadReading });
//   await makeNotes(boardId, { elements, userId }) -> notes record ({ lines: [] } when unread)
//
// It works from the board's STORED reading — the browser reads (and the review
// card corrects) before a job gets here — so a notes request is one model call.

function createChatNotesMaker({ generator, regenerator, store, loadReading } = {}) {
  if (!generator || !store || typeof loadReading !== "function") {
    throw new Error("createChatNotesMaker: a generator, a notes store and loadReading are required");
  }

  return async function makeNotes(boardId, { elements = [], userId } = {}) {
    const transcription = await loadReading(boardId);
    if (!transcription?.entries?.length) return { boardId, lines: [] };

    const prior = await store.load(boardId);
    const noteType = prior?.noteType || "freeform";
    const record = prior?.lines?.length && regenerator
      ? await regenerator.regenerate({
          transcription,
          noteType,
          boardId,
          prior: prior.lines,
          // The shapes still on the board: a prior line whose ink was erased retires.
          boardElementIds: (Array.isArray(elements) ? elements : []).map((el) => el.id),
          userId,
        })
      : await generator.generate({ transcription, noteType, boardId, userId });

    // A run that traced nothing to the board must not wipe notes that did.
    if (record?.lines?.length) await store.save(record);
    return record;
  };
}

module.exports = { createChatNotesMaker };
