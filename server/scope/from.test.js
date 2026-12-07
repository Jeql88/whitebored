"use strict";

// What the chat jobs and answers work FROM (overhaul slice 26): the board, and
// which uploaded documents. Kept apart from `source`, which picks a study deck.

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { defaultScope, applyDiff, includesBoard, retrievalDocIds } = require("./index");
const { parseTypedScope } = require("./typed");

const docs = [
  { docId: "d1", filename: "Lecture 3 - Cells.pdf" },
  { docId: "d2", filename: "lecture_4_genetics.pdf" },
];

test("by default the board and every document are in scope", () => {
  const s = defaultScope();
  assert.deepEqual(s.from, { board: true, docIds: null });
  assert.equal(includesBoard(s), true);
  assert.equal(retrievalDocIds(s), null, "null means every document");
});

test("a chosen set of documents is kept, and narrows retrieval to them", () => {
  const s = applyDiff(defaultScope(), { from: { board: true, docIds: ["d2"] } });
  assert.deepEqual(s.from, { board: true, docIds: ["d2"] });
  assert.deepEqual(retrievalDocIds(s), ["d2"]);
});

test("board only means no documents are searched", () => {
  const s = applyDiff(defaultScope(), { from: { board: true, docIds: [] } });
  assert.deepEqual(retrievalDocIds(s), []);
});

test("excluding the board is remembered", () => {
  const s = applyDiff(defaultScope(), { from: { board: false, docIds: ["d1"] } });
  assert.equal(includesBoard(s), false);
});

test("a scope with nothing in it is refused, keeping the previous one", () => {
  const before = applyDiff(defaultScope(), { from: { board: true, docIds: ["d1"] } });
  const after = applyDiff(before, { from: { board: false, docIds: [] } });
  assert.deepEqual(after.from, before.from);
});

test("a stored scope from before `from` existed reads as the default", () => {
  const legacy = { source: "notes", range: { kind: "all" }, count: 10, difficulty: "mixed", format: "flashcards" };
  assert.deepEqual(applyDiff(legacy, {}).from, { board: true, docIds: null });
});

// --- typing a scope in chat ---------------------------------------------------

test("'just use lecture 3' picks that document and leaves the board out", () => {
  assert.deepEqual(parseTypedScope("just use lecture 3", docs), { from: { board: false, docIds: ["d1"] } });
});

test("a document name matches across underscores, case and extension", () => {
  assert.deepEqual(parseTypedScope("only use Lecture 4 genetics", docs), { from: { board: false, docIds: ["d2"] } });
});

test("naming the board keeps it alongside the named document", () => {
  assert.deepEqual(parseTypedScope("use my board and lecture 3", docs), { from: { board: true, docIds: ["d1"] } });
});

test("'only the board' drops every document", () => {
  assert.deepEqual(parseTypedScope("only the board", docs), { from: { board: true, docIds: [] } });
});

test("'all documents' brings every document back", () => {
  assert.deepEqual(parseTypedScope("use the board and all documents", docs), { from: { board: true, docIds: null } });
});

test("a document that does not exist is reported, not guessed at", () => {
  assert.deepEqual(parseTypedScope("just use lecture 9", docs), { unknown: "lecture 9" });
});

test("several documents can be named at once", () => {
  assert.deepEqual(parseTypedScope("just use lecture 3 and lecture 4", docs), { from: { board: false, docIds: ["d1", "d2"] } });
});

test("one unknown name among real ones is still reported", () => {
  assert.deepEqual(parseTypedScope("just use lecture 3 and lecture 9", docs), { unknown: "lecture 9" });
});
