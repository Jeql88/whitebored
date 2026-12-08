"use strict";

// Notes written from chat — the Notes chip, /generate-notes and the review card
// all land here. The first run for a board writes notes; every later run
// REGENERATES over the saved ones (D7), so a line the user added from a chat
// answer or edited by hand survives a re-tap instead of being overwritten.
//
//   const makeNotes = createChatNotesMaker({ generator, regenerator, store, loadReading, loadDocuments });
//   await makeNotes(boardId, { elements, userId, from }) -> notes record ({ lines: [] } when nothing to read)
//
// `from` is the scope's "From" choice, { board, docIds } (docIds null = every
// document, [] = none). It works from the board's STORED reading — the browser
// reads (and the review card corrects) before a job gets here — and from the
// selected documents' pages (overhaul slice 46), so a notes request is one model
// call. loadDocuments(boardId, docIds) -> [{ docId, filename, pages }].

function createChatNotesMaker({ generator, regenerator, store, loadReading, loadDocuments } = {}) {
  if (!generator || !store || typeof loadReading !== "function") {
    throw new Error("createChatNotesMaker: a generator, a notes store and loadReading are required");
  }

  return async function makeNotes(boardId, { elements = [], userId, from } = {}) {
    const board = from?.board !== false;
    const docIds = Array.isArray(from?.docIds) ? from.docIds : null;
    const reading = board ? await loadReading(boardId) : null;
    const transcription = reading?.entries?.length ? reading : null;

    const wantDocs = typeof loadDocuments === "function" && !(docIds && docIds.length === 0);
    const documents = wantDocs ? (await loadDocuments(boardId, docIds)) || [] : [];
    const hasDocText = documents.some((d) => d?.pages?.some((p) => p?.text?.trim()));

    if (!transcription && !hasDocText) return { boardId, lines: [] };

    const prior = await store.load(boardId);
    const noteType = prior?.noteType || "freeform";
    const record = prior?.lines?.length && regenerator
      ? await regenerator.regenerate({
          transcription,
          documents,
          // What this run read, so lines from anything else are left alone. When
          // every document was asked for, the list is also the board's current
          // documents, so lines from a deleted one can go.
          sources: {
            board: Boolean(transcription),
            docIds: documents.map((d) => d.docId),
            knownDocIds: wantDocs && docIds === null ? documents.map((d) => d.docId) : undefined,
          },
          noteType,
          boardId,
          prior: prior.lines,
          // The shapes still on the board: a prior line whose ink was erased retires.
          boardElementIds: (Array.isArray(elements) ? elements : []).map((el) => el.id),
          userId,
        })
      : await generator.generate({ transcription, documents, noteType, boardId, userId });

    // A run that traced nothing to the board must not wipe notes that did.
    if (record?.lines?.length) await store.save(record);
    return record;
  };
}

module.exports = { createChatNotesMaker };
