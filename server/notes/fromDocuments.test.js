"use strict";

// Notes written from the documents in scope (overhaul slice 46). The "From"
// selector decides what notes read: the board, some documents, or both. Every
// line traces back to its source: shapes on the board, or a page of a document,
// cited as { docId, page }. A line that traces to neither is dropped, as today.
//
// The model is stubbed through the Gemini harness: no network, no real model.

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { createNotesGenerator } = require("./index");
const { createNotesRegenerator } = require("./regenerate");
const { createChatNotesMaker } = require("./forChat");
const { documentSource } = require("./documentSource");
const { createGemini } = require("../gemini");
const { createGeminiStub, createFakeClock } = require("../gemini/testHarness");

function modelResponse(lines) {
  return { text: JSON.stringify(lines) };
}

function transcription(...texts) {
  return {
    phase: "transcription",
    entries: texts.map((text, i) => ({
      cropId: `c${i}`,
      segments: [{ text, uncertain: false }],
      sourceElementIds: [`f${i}`],
    })),
  };
}

const lecture = {
  docId: "d1",
  filename: "lecture-3.pdf",
  pages: [
    { page: 1, text: "Mitosis is cell division producing two identical daughter cells." },
    { page: 2, text: "Meiosis halves the chromosome number and produces four gametes." },
  ],
};

function makeGenerator(stub) {
  const gemini = createGemini({ client: stub, clock: createFakeClock() });
  return createNotesGenerator({ gemini, userId: "u1" });
}

// --- the generator ---------------------------------------------------------------

test("a line drawn from a document page is kept, citing that page", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelResponse([
      { text: "Meiosis produces four gametes", kind: "key-point", docId: "d1", page: 2 },
    ])
  );

  const record = await makeGenerator(stub).generate({ documents: [lecture], boardId: "b1" });

  assert.equal(record.lines.length, 1);
  const [line] = record.lines;
  assert.equal(line.origin, "document");
  assert.deepEqual(line.citation, { docId: "d1", page: 2 });
  assert.deepEqual(line.sourceElementIds, []);
});

test("the selected pages reach the model, tagged so a line can cite them", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelResponse([]));

  await makeGenerator(stub).generate({ documents: [lecture], boardId: "b1" });

  const sent = JSON.stringify(stub.calls[0].contents);
  assert.match(sent, /Meiosis halves the chromosome number/);
  assert.match(sent, /docId=d1 page=2/);
});

test("a document line that does not trace to the page it cites is dropped", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelResponse([
      // Page 1 is about mitosis; nothing on it mentions gametes.
      { text: "Meiosis produces four gametes", kind: "key-point", docId: "d1", page: 1 },
      { text: "Photosynthesis needs sunlight", kind: "key-point", docId: "d1", page: 2 },
    ])
  );

  const record = await makeGenerator(stub).generate({ documents: [lecture], boardId: "b1" });

  assert.deepEqual(record.lines, []);
});

test("a line citing a document or page that was not given is dropped", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelResponse([
      { text: "Meiosis produces four gametes", kind: "key-point", docId: "d9", page: 2 },
      { text: "Meiosis produces four gametes", kind: "key-point", docId: "d1", page: 7 },
    ])
  );

  const record = await makeGenerator(stub).generate({ documents: [lecture], boardId: "b1" });

  assert.deepEqual(record.lines, []);
});

test("board and document lines come out of one call, each tracing to its own source", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelResponse([
      { text: "Mitosis has four phases", kind: "key-point", sourceElementIds: ["f0"] },
      { text: "Meiosis produces four gametes", kind: "key-point", docId: "d1", page: 2 },
    ])
  );

  const record = await makeGenerator(stub).generate({
    transcription: transcription("Mitosis has four phases"),
    documents: [lecture],
    boardId: "b1",
  });

  assert.equal(stub.calls.length, 1, "one model call for both sources");
  assert.deepEqual(record.lines.map((l) => l.origin), ["board", "document"]);
});

test("with the board out of scope, a line claiming board shapes is dropped", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelResponse([
      { text: "Mitosis produces two identical daughter cells", kind: "key-point", sourceElementIds: ["f0"] },
    ])
  );

  const record = await makeGenerator(stub).generate({ documents: [lecture], boardId: "b1" });

  assert.deepEqual(record.lines, [], "without the board there is nothing for it to trace to");
});

// --- the page budget -------------------------------------------------------------

test("long documents are cut to a budget, shared between them, and say so", () => {
  const long = (id) => ({
    docId: id,
    filename: `${id}.pdf`,
    pages: Array.from({ length: 10 }, (_, i) => ({ page: i + 1, text: "x".repeat(100) })),
  });

  const source = documentSource([long("a"), long("b")], { budget: 1000 });

  assert.equal(source.truncated, true);
  assert.ok(source.has("a", 1) && source.has("b", 1), "each document gets a share");
  assert.ok(!source.has("a", 10) && !source.has("b", 10));
});

test("documents within the budget are sent whole", () => {
  const source = documentSource([lecture]);

  assert.equal(source.truncated, false);
  assert.ok(source.has("d1", 1) && source.has("d1", 2));
  assert.match(source.pageText("d1", 2), /four gametes/);
});

// --- regenerating over saved notes ------------------------------------------------

function fixedGenerator(lines) {
  return { generate: async ({ boardId, noteType }) => ({ boardId, noteType, lines }) };
}

const boardLine = { text: "Mitosis has four phases", kind: "key-point", sourceElementIds: ["f0"], origin: "board" };
const docLine = (docId, text) => ({
  text,
  kind: "key-point",
  sourceElementIds: [],
  origin: "document",
  citation: { docId, page: 1 },
  generated: true,
});

test("a run from documents alone leaves the board's notes as they are", async () => {
  const regen = createNotesRegenerator({
    generator: fixedGenerator([docLine("d1", "Meiosis produces four gametes")]),
  });

  const record = await regen.regenerate({
    boardId: "b1",
    prior: [boardLine],
    boardElementIds: ["f0"],
    sources: { board: false, docIds: ["d1"] },
  });

  assert.deepEqual(record.lines.map((l) => l.text), [
    "Mitosis has four phases",
    "Meiosis produces four gametes",
  ]);
});

test("a run from the board alone leaves notes from documents as they are", async () => {
  const regen = createNotesRegenerator({ generator: fixedGenerator([boardLine]) });
  const fromDoc = docLine("d1", "Meiosis produces four gametes");

  const record = await regen.regenerate({
    boardId: "b1",
    prior: [fromDoc],
    boardElementIds: ["f0"],
    sources: { board: true, docIds: [], knownDocIds: ["d1"] },
  });

  assert.ok(record.lines.includes(fromDoc));
});

test("re-reading a document replaces its earlier lines rather than piling up", async () => {
  const regen = createNotesRegenerator({
    generator: fixedGenerator([docLine("d1", "Meiosis halves the chromosome number")]),
  });

  const record = await regen.regenerate({
    boardId: "b1",
    prior: [docLine("d1", "Meiosis produces four gametes")],
    boardElementIds: [],
    sources: { board: false, docIds: ["d1"] },
  });

  assert.deepEqual(record.lines.map((l) => l.text), ["Meiosis halves the chromosome number"]);
});

test("lines from a document that was deleted are dropped", async () => {
  const regen = createNotesRegenerator({ generator: fixedGenerator([boardLine]) });

  const record = await regen.regenerate({
    boardId: "b1",
    prior: [docLine("gone", "Meiosis produces four gametes")],
    boardElementIds: ["f0"],
    sources: { board: true, docIds: [], knownDocIds: ["d1"] },
  });

  assert.deepEqual(record.lines.map((l) => l.text), ["Mitosis has four phases"]);
});

test("a document line the user added from chat still survives a re-read of that document", async () => {
  const added = { ...docLine("d1", "Ask about crossing over"), generated: undefined };
  const regen = createNotesRegenerator({
    generator: fixedGenerator([docLine("d1", "Meiosis produces four gametes")]),
  });

  const record = await regen.regenerate({
    boardId: "b1",
    prior: [added],
    boardElementIds: [],
    sources: { board: false, docIds: ["d1"] },
  });

  assert.ok(record.lines.includes(added));
});

// --- the chat notes job -----------------------------------------------------------

function memoryStore(initial = null) {
  let record = initial;
  return { saved: () => record, load: async () => record, save: async (r) => { record = r; return r; } };
}

function recordingGenerator(lines) {
  const calls = [];
  return {
    calls,
    generate: async (args) => {
      calls.push(args);
      return { boardId: args.boardId, noteType: args.noteType, lines };
    },
  };
}

test("with Board unticked, notes are written from the documents alone", async () => {
  const generator = recordingGenerator([docLine("d1", "Meiosis produces four gametes")]);
  const asked = [];
  const make = createChatNotesMaker({
    generator,
    store: memoryStore(),
    loadReading: async () => transcription("Mitosis has four phases"),
    loadDocuments: async (boardId, docIds) => { asked.push(docIds); return [lecture]; },
  });

  const record = await make("b1", { from: { board: false, docIds: ["d1"] }, userId: "u1" });

  assert.deepEqual(asked, [["d1"]]);
  assert.equal(generator.calls[0].transcription, null, "the board is not read");
  assert.deepEqual(generator.calls[0].documents, [lecture]);
  assert.equal(record.lines.length, 1);
});

test("with every document in scope, all of the board's documents are read", async () => {
  const generator = recordingGenerator([boardLine]);
  const asked = [];
  const make = createChatNotesMaker({
    generator,
    store: memoryStore(),
    loadReading: async () => transcription("Mitosis has four phases"),
    loadDocuments: async (boardId, docIds) => { asked.push(docIds); return [lecture]; },
  });

  await make("b1", { from: { board: true, docIds: null }, userId: "u1" });

  assert.deepEqual(asked, [null]);
  assert.deepEqual(generator.calls[0].documents, [lecture]);
});

test("with no documents in scope, notes are written from the board as before", async () => {
  const generator = recordingGenerator([boardLine]);
  const make = createChatNotesMaker({
    generator,
    store: memoryStore(),
    loadReading: async () => transcription("Mitosis has four phases"),
    loadDocuments: async () => { throw new Error("no documents were asked for"); },
  });

  const record = await make("b1", { from: { board: true, docIds: [] }, userId: "u1" });

  assert.deepEqual(record.lines, [boardLine]);
});

test("with neither a reading nor any document there is nothing to write from", async () => {
  const generator = recordingGenerator([boardLine]);
  const make = createChatNotesMaker({
    generator,
    store: memoryStore(),
    loadReading: async () => null,
    loadDocuments: async () => [],
  });

  const record = await make("b1", { from: { board: true, docIds: null }, userId: "u1" });

  assert.deepEqual(record.lines, []);
  assert.equal(generator.calls.length, 0, "no model call is spent");
});
