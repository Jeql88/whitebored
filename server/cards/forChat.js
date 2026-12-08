"use strict";

// Flashcards made from chat — the Flashcards chip and /flashcards (overhaul slice
// 46). They follow the "From" scope: the board's notes lines make the notes deck,
// and the document lines from the documents in scope make the document deck. The
// two decks are saved apart and never merged, so a notes card can always be shown
// on the board and a document card always opens its page.
//
//   const makeCards = createChatCardsMaker({ generator, notesStore, cardsStore });
//   await makeCards(boardId, { elements, userId, from })
//     -> { cards, counts: { notes, document } }   or   { cards: [], needsNotes: true }
//
// A deck whose source isn't in scope is left exactly as it was.

const { DEFAULT_DECK, DOCUMENT_DECK } = require("./index");
const { notesDeckLines, documentDeckLines } = require("../notes/fromChat");

function createChatCardsMaker({ generator, notesStore, cardsStore } = {}) {
  if (!generator || !notesStore || !cardsStore) {
    throw new Error("createChatCardsMaker: a generator, a notes store and a cards store are required");
  }

  async function makeDeck(boardId, deck, lines, { elements, userId }) {
    const prior = (await cardsStore.load(boardId, deck))?.cards || [];
    const els = Array.isArray(elements) ? elements : [];
    const collection = await generator.generate({
      notes: { boardId, lines },
      boardId,
      deck,
      prior,
      boardElementIds: els.map((el) => el.id),
      elements: els,
      userId,
    });
    await cardsStore.save(collection);
    return collection.cards || [];
  }

  return async function makeCards(boardId, { elements, userId, from } = {}) {
    const notes = await notesStore.load(boardId);
    const board = from?.board !== false;
    const docIds = Array.isArray(from?.docIds) ? from.docIds : null;

    const boardLines = board ? notesDeckLines(notes) : [];
    const docLines = documentDeckLines(notes, docIds);
    if (boardLines.length === 0 && docLines.length === 0) return { cards: [], needsNotes: true };

    const opts = { elements, userId };
    const notesCards = boardLines.length ? await makeDeck(boardId, DEFAULT_DECK, boardLines, opts) : [];
    const docCards = docLines.length ? await makeDeck(boardId, DOCUMENT_DECK, docLines, opts) : [];

    return {
      cards: [...notesCards, ...docCards],
      counts: { notes: notesCards.length, document: docCards.length },
    };
  };
}

module.exports = { createChatCardsMaker };
