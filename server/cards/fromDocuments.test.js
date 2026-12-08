"use strict";

// Flashcards from the documents in scope (overhaul slice 46). Document lines in
// the notes feed their own "document" deck, kept apart from the shapes-only notes
// deck. Every document card cites the page it came from; a card that traces to
// no page is dropped. The model is stubbed: no network, no real model.

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { createCardsGenerator } = require("./index");
const { createChatCardsMaker } = require("./forChat");
const { documentDeckLines } = require("../notes/fromChat");
const { createGemini } = require("../gemini");
const { createGeminiStub, createFakeClock } = require("../gemini/testHarness");

function modelResponse(cards) {
  return { text: JSON.stringify(cards) };
}

function makeGenerator(stub) {
  const gemini = createGemini({ client: stub, clock: createFakeClock() });
  return createCardsGenerator({ gemini, userId: "u1" });
}

const boardLine = { text: "Mitosis has four phases", kind: "key-point", sourceElementIds: ["f0"], origin: "board" };
const docLine = (docId, page, text, extra = {}) => ({
  text,
  kind: "key-point",
  sourceElementIds: [],
  origin: "document",
  citation: { docId, page },
  generated: true,
  ...extra,
});

const notes = {
  boardId: "b1",
  lines: [
    boardLine,
    docLine("d1", 2, "Meiosis produces four gametes"),
    docLine("d2", 5, "Crossing over swaps chromosome segments"),
  ],
};

// --- which lines feed the document deck -----------------------------------------

test("the document deck reads the document lines of the documents in scope", () => {
  assert.deepEqual(documentDeckLines(notes, null).map((l) => l.citation.docId), ["d1", "d2"]);
  assert.deepEqual(documentDeckLines(notes, ["d2"]).map((l) => l.citation.docId), ["d2"]);
  assert.deepEqual(documentDeckLines(notes, []), []);
});

test("a document line the user added from chat feeds the document deck too", () => {
  const added = docLine("d1", 3, "Ask about chiasmata", { generated: undefined });
  assert.deepEqual(documentDeckLines({ lines: [added] }, null), [added]);
});

// --- the generator ----------------------------------------------------------------

test("a document card cites the page its note line came from", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelResponse([
      { question: "How many gametes does meiosis produce?", answer: "Four gametes", docId: "d1", page: 2 },
    ])
  );

  const deck = await makeGenerator(stub).generate({
    notes: { boardId: "b1", lines: documentDeckLines(notes, ["d1"]) },
    boardId: "b1",
    deck: "document",
  });

  assert.equal(deck.deck, "document");
  assert.equal(deck.cards.length, 1);
  const [card] = deck.cards;
  assert.deepEqual(card.citation, { docId: "d1", page: 2 });
  assert.equal(card.deck, "document");
  assert.ok(card.reviewState, "it starts on a schedule like any card");
  assert.match(JSON.stringify(stub.calls[0].contents), /docId=d1 page=2/);
});

test("a document card that cites no page of its notes, or invents its answer, is dropped", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelResponse([
      { question: "How many gametes?", answer: "Four gametes", docId: "d1", page: 9 },
      { question: "How many gametes?", answer: "Four gametes" },
      { question: "What does meiosis need?", answer: "Sunlight and glucose", docId: "d1", page: 2 },
    ])
  );

  const deck = await makeGenerator(stub).generate({
    notes: { boardId: "b1", lines: documentDeckLines(notes, ["d1"]) },
    boardId: "b1",
    deck: "document",
  });

  assert.deepEqual(deck.cards, []);
});

test("re-making the document deck keeps an unchanged card's schedule", async () => {
  const stub = createGeminiStub();
  const reply = [{ question: "How many gametes does meiosis produce?", answer: "Four gametes", docId: "d1", page: 2 }];
  stub.enqueue(modelResponse(reply)).enqueue(modelResponse(reply));
  const gen = makeGenerator(stub);
  const input = { notes: { boardId: "b1", lines: documentDeckLines(notes, ["d1"]) }, boardId: "b1", deck: "document" };

  const first = await gen.generate(input);
  const studied = first.cards.map((c) => ({ ...c, reviewState: { ...c.reviewState, reps: 3 } }));
  const second = await gen.generate({ ...input, prior: studied });

  assert.equal(second.cards[0].reviewState.reps, 3);
  assert.equal(second.cards[0].id, first.cards[0].id);
});

// --- the chat flashcards job -------------------------------------------------------

function memoryCardsStore() {
  const saved = new Map();
  return {
    saved,
    load: async (boardId, deck) => saved.get(deck) || null,
    save: async (c) => { saved.set(c.deck, c); return c; },
  };
}

function fakeGenerator() {
  const calls = [];
  return {
    calls,
    generate: async ({ notes: n, boardId, deck }) => {
      calls.push({ deck, lines: n.lines });
      return {
        boardId,
        deck,
        cards: n.lines.map((l, i) => ({ id: `${deck}-${i}`, question: `Q${i}`, answer: l.text, deck })),
      };
    },
  };
}

function maker(cardsStore, generator, saved = notes) {
  return createChatCardsMaker({
    generator,
    notesStore: { load: async () => saved },
    cardsStore,
  });
}

test("with the board and documents in scope, both decks are made, kept apart", async () => {
  const store = memoryCardsStore();
  const generator = fakeGenerator();

  const result = await maker(store, generator)("b1", { from: { board: true, docIds: null }, userId: "u1" });

  assert.deepEqual(generator.calls.map((c) => c.deck), ["notes", "document"]);
  assert.deepEqual(result.counts, { notes: 1, document: 2 });
  assert.equal(store.saved.get("notes").cards.length, 1);
  assert.equal(store.saved.get("document").cards.length, 2);
});

test("with Board unticked, only the selected documents' deck is made", async () => {
  const store = memoryCardsStore();
  const generator = fakeGenerator();

  const result = await maker(store, generator)("b1", { from: { board: false, docIds: ["d2"] }, userId: "u1" });

  assert.deepEqual(generator.calls.map((c) => c.deck), ["document"]);
  assert.deepEqual(generator.calls[0].lines.map((l) => l.citation.docId), ["d2"]);
  assert.deepEqual(result.counts, { notes: 0, document: 1 });
  assert.equal(store.saved.has("notes"), false, "the board's deck is left as it was");
});

test("with no documents in scope, only the notes deck is made", async () => {
  const store = memoryCardsStore();
  const generator = fakeGenerator();

  const result = await maker(store, generator)("b1", { from: { board: true, docIds: [] }, userId: "u1" });

  assert.deepEqual(generator.calls.map((c) => c.deck), ["notes"]);
  assert.deepEqual(result.counts, { notes: 1, document: 0 });
});

test("with no notes from the sources in scope, it asks for notes first", async () => {
  const generator = fakeGenerator();
  const onlyBoard = { boardId: "b1", lines: [boardLine] };

  const result = await maker(memoryCardsStore(), generator, onlyBoard)("b1", {
    from: { board: false, docIds: null },
    userId: "u1",
  });

  assert.equal(result.needsNotes, true);
  assert.equal(generator.calls.length, 0, "no model call is spent");
});
