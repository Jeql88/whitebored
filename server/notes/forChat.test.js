"use strict";

// Notes written from chat (Notes chip, /generate-notes, the review card). The
// first run writes notes; every later run REGENERATES over them, so lines the user
// added or edited survive a re-tap instead of being overwritten.

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { createChatNotesMaker } = require("./forChat");
const { createNotesRegenerator } = require("./regenerate");

const reading = {
  phase: "transcription",
  entries: [{ cropId: "c0", segments: [{ text: "Mitosis has four phases", uncertain: false }], sourceElementIds: ["f0"] }],
};

// Stands in for the notes generator: same interface, returns grounded lines.
const generator = {
  generate: async ({ boardId, noteType }) => ({
    boardId,
    noteType,
    lines: [{ text: "Mitosis has four phases", kind: "key-point", sourceElementIds: ["f0"], origin: "board" }],
  }),
};

function memoryStore(initial = null) {
  let record = initial;
  return {
    saved: () => record,
    load: async () => record,
    save: async (r) => { record = r; return r; },
  };
}

function maker(store, read = reading) {
  return createChatNotesMaker({
    generator,
    regenerator: createNotesRegenerator({ generator }),
    store,
    loadReading: async () => read,
  });
}

test("the first notes for a board are written fresh and saved", async () => {
  const store = memoryStore();
  const record = await maker(store)("b1", { elements: [{ id: "f0" }], userId: "u1" });

  assert.deepEqual(record.lines.map((l) => l.text), ["Mitosis has four phases"]);
  assert.equal(store.saved(), record);
});

test("re-tapping Notes keeps a line the user added from chat", async () => {
  const added = { text: "Ask about prophase in class", kind: "key-point", sourceElementIds: ["f1"], origin: "chat" };
  const store = memoryStore({ boardId: "b1", noteType: "freeform", lines: [added] });

  const record = await maker(store)("b1", { elements: [{ id: "f0" }, { id: "f1" }], userId: "u1" });

  const texts = record.lines.map((l) => l.text);
  assert.ok(texts.includes("Ask about prophase in class"), "the user's own line survives");
  assert.ok(texts.includes("Mitosis has four phases"));
});

test("with no reading of the board there is nothing to write from", async () => {
  const store = memoryStore();
  const record = await maker(store, null)("b1", { elements: [], userId: "u1" });

  assert.deepEqual(record.lines, []);
  assert.equal(store.saved(), null, "nothing is saved over existing notes");
});

test("a run that traces nothing to the board does not replace the saved notes", async () => {
  const kept = { boardId: "b1", noteType: "freeform", lines: [{ text: "Earlier note", sourceElementIds: ["f0"], origin: "board" }] };
  const store = memoryStore(kept);
  const empty = { generate: async () => ({ boardId: "b1", lines: [] }) };
  const make = createChatNotesMaker({
    generator: empty,
    regenerator: createNotesRegenerator({ generator: empty }),
    store,
    loadReading: async () => reading,
  });

  const record = await make("b1", { elements: [{ id: "f9" }], userId: "u1" });

  assert.deepEqual(record.lines, [], "the reply still says nothing could be written");
  assert.equal(store.saved(), kept, "the earlier notes are untouched");
});
