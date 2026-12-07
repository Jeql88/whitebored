"use strict";

// Per-board, per-user chat history (overhaul slice 28).

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { createHistoryStore, summarize, HISTORY_CAP } = require("./history");

// Faithful to the Mongo calls the store makes: one document per (boardId, userId),
// $push with $each + $slice (negative = keep the newest), findOne, deleteOne.
function fakeCollection() {
  const docs = [];
  const match = (q) => (d) => Object.entries(q).every(([k, v]) => d[k] === v);
  return {
    docs,
    async updateOne(q, update, opts = {}) {
      let doc = docs.find(match(q));
      if (!doc) {
        if (!opts.upsert) return { matchedCount: 0 };
        doc = { ...q };
        docs.push(doc);
      }
      for (const [field, spec] of Object.entries(update.$push || {})) {
        const next = [...(doc[field] || []), ...spec.$each];
        doc[field] = spec.$slice < 0 ? next.slice(spec.$slice) : next;
      }
      Object.assign(doc, update.$set || {});
      return { matchedCount: 1 };
    },
    async findOne(q) {
      return docs.find(match(q)) || null;
    },
    async deleteOne(q) {
      const i = docs.findIndex(match(q));
      if (i >= 0) docs.splice(i, 1);
      return { deletedCount: i >= 0 ? 1 : 0 };
    },
  };
}

test("a saved turn comes back for the same user on the same board", async () => {
  const store = createHistoryStore({ collection: fakeCollection() });
  await store.append("b1", "u1", { role: "user", text: "hi" });
  await store.append("b1", "u1", { role: "assistant", text: "hello", source: { bucket: "general", label: "general knowledge" } });

  const got = await store.load("b1", "u1");
  assert.deepEqual(got.map((m) => m.text), ["hi", "hello"]);
  assert.equal(got[1].source.label, "general knowledge");
  assert.ok(got[0].at, "each turn is timestamped");
});

test("history is never shared between users or boards", async () => {
  const store = createHistoryStore({ collection: fakeCollection() });
  await store.append("b1", "u1", { role: "user", text: "mine" });

  assert.deepEqual(await store.load("b1", "u2"), []);
  assert.deepEqual(await store.load("b2", "u1"), []);
});

test("past the cap, the oldest turns are dropped", async () => {
  const store = createHistoryStore({ collection: fakeCollection() });
  for (let i = 0; i < HISTORY_CAP + 5; i++) await store.append("b1", "u1", { role: "user", text: `m${i}` });

  const got = await store.load("b1", "u1");
  assert.equal(got.length, HISTORY_CAP);
  assert.equal(got[0].text, "m5");
});

test("clearing removes only that user's history for that board", async () => {
  const store = createHistoryStore({ collection: fakeCollection() });
  await store.append("b1", "u1", { role: "user", text: "a" });
  await store.append("b1", "u2", { role: "user", text: "b" });

  await store.clear("b1", "u1");

  assert.deepEqual(await store.load("b1", "u1"), []);
  assert.equal((await store.load("b1", "u2")).length, 1);
});

test("an artifact is kept as a summary, not its whole payload", () => {
  assert.deepEqual(summarize({ role: "assistant", text: "Wrote 2 notes.", artifact: { kind: "notes", lines: [{}, {}] } }).artifact, { kind: "notes", count: 2 });
  assert.deepEqual(summarize({ role: "assistant", text: "x", artifact: { kind: "cards", count: 3, cards: [1, 2, 3] } }).artifact, { kind: "cards", count: 3 });
  assert.deepEqual(summarize({ role: "assistant", text: "x", artifact: { kind: "review", entries: [{}, {}] } }).artifact, { kind: "review", count: 2 });
});
