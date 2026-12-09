"use strict";

// AI usage records and the admin summary (overhaul slice 31).

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { createUsageStore, summarizeUsage } = require("./usage");

const at = new Date("2026-12-09T10:00:00Z");
const rec = (over) => ({
  job: "write",
  model: "gemini-3.8-flash",
  prompt: "notes.write",
  promptVersion: 1,
  outcome: "ok",
  fellBack: false,
  userId: "u1",
  at,
  ...over,
});

test("the summary counts calls per model, with fallbacks and failures", () => {
  const summary = summarizeUsage([
    rec(),
    rec(),
    rec({ model: "gemini-4-hydrogen", fellBack: true }),
    rec({ model: "gemini-4-hydrogen", fellBack: true, outcome: "busy" }),
    rec({ model: null, outcome: "limit" }),
  ]);

  assert.equal(summary.total, 5);
  assert.deepEqual(summary.byModel, [
    { model: "gemini-3.8-flash", calls: 2, fellBack: 0, failed: 0 },
    { model: "gemini-4-hydrogen", calls: 2, fellBack: 2, failed: 1 },
    { model: null, calls: 1, fellBack: 0, failed: 1 },
  ]);
});

test("the summary tells prompt versions apart", () => {
  const summary = summarizeUsage([
    rec({ promptVersion: 1 }),
    rec({ promptVersion: 2 }),
    rec({ promptVersion: 2, outcome: "error" }),
    rec({ prompt: null, job: "embed" }),
  ]);

  assert.deepEqual(summary.byPrompt, [
    { prompt: "notes.write", version: 2, calls: 2, failed: 1 },
    { prompt: "notes.write", version: 1, calls: 1, failed: 0 },
  ]);
});

test("the store writes a record and reads back the recent ones", async () => {
  const docs = [];
  const collection = {
    insertOne: async (d) => { docs.push(d); },
    find: (filter) => ({ toArray: async () => docs.filter((d) => d.at >= filter.at.$gte) }),
  };
  const usage = createUsageStore({ collection });

  await usage.record(rec({ at: new Date("2026-12-01T00:00:00Z") }));
  await usage.record(rec());

  assert.equal((await usage.since(new Date("2026-12-08T00:00:00Z"))).length, 1);
});
