"use strict";

// Streaming through the central Gemini module (overhaul slice 32). A stream shares
// everything generate() has — the per-user throttle and queue, 429 backoff, the
// daily budget and model fallback — with two rules of its own: fallback happens
// only before the first chunk, and a stopped request keeps what arrived. The client
// is the stub; time is the fake clock.

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { createGemini } = require("./index");
const { WRITE_ORDER } = require("./models");
const { createGeminiStub, createFakeClock } = require("./testHarness");

const busy = () => Object.assign(new Error("high demand"), { status: 503 });

test("chunks arrive in order and the result carries the whole text, model and prompt", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["Mitosis ", "has four ", "phases."]);
  const gemini = createGemini({ client: stub, clock: createFakeClock() });

  const seen = [];
  const result = await gemini.stream(
    { userId: "u1", job: "write", prompt: { name: "chat.answer", version: 2 } },
    { onText: (piece) => seen.push(piece) }
  );

  assert.deepEqual(seen, ["Mitosis ", "has four ", "phases."]);
  assert.equal(result.status, "ok");
  assert.equal(result.text, "Mitosis has four phases.");
  assert.equal(result.stopped, false);
  assert.equal(result.model, WRITE_ORDER[0]);
  assert.deepEqual(result.prompt, { name: "chat.answer", version: 2 });
});

test("a stream over the per-user limit waits its turn, like generate", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["first"]).enqueueStream(["second"]);
  const clock = createFakeClock();
  const gemini = createGemini({ client: stub, clock, perUser: { windowMs: 1000, max: 1 } });

  await gemini.stream({ userId: "u1", job: "write" });
  const queued = await gemini.stream({ userId: "u1", job: "write" });

  assert.equal(queued.status, "deferred");
  await clock.tick(1000);
  assert.equal((await queued.done).text, "second");
});

test("a 429 before the first chunk is backed off and retried", async () => {
  const stub = createGeminiStub();
  stub.enqueueRateLimit({ retryAfterMs: 500 });
  stub.enqueueStream(["after the wait"]);
  const clock = createFakeClock();
  const gemini = createGemini({ client: stub, clock });

  const pending = gemini.stream({ userId: "u1", job: "write" });
  await clock.tick(500);

  assert.equal((await pending).text, "after the wait");
  assert.equal(stub.calls[0].model, stub.calls[1].model, "the same model, after backing off");
});

test("a busy model before the first chunk falls back to the next", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream([], { failAfter: 0, error: busy() });
  stub.enqueueStream(["from the fallback"]);
  const gemini = createGemini({ client: stub, clock: createFakeClock() });

  const result = await gemini.stream({ userId: "u1", job: "write" });

  assert.equal(result.text, "from the fallback");
  assert.equal(result.model, WRITE_ORDER[1]);
});

test("a failure after the first chunk ends the reply with what arrived, on the same model", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["Mitosis has ", "four"], { failAfter: 1, error: busy() });
  stub.enqueueStream(["must not be used"]);
  const gemini = createGemini({ client: stub, clock: createFakeClock() });

  await assert.rejects(gemini.stream({ userId: "u1", job: "write" }), (err) => {
    assert.equal(err.partialText, "Mitosis has ");
    return true;
  });
  assert.equal(stub.calls.length, 1, "no restart on another model once text has streamed");
});

test("stopping mid-stream keeps the text that arrived and marks it stopped", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["one ", "two ", "three"]);
  const gemini = createGemini({ client: stub, clock: createFakeClock() });
  const controller = new AbortController();

  const result = await gemini.stream(
    { userId: "u1", job: "write" },
    { signal: controller.signal, onText: () => controller.abort() }
  );

  assert.equal(result.stopped, true);
  assert.equal(result.text, "one ");
});

test("a request stopped before any response doesn't count toward the daily budget", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["the one that counts"]);
  const gemini = createGemini({ client: stub, clock: createFakeClock(), daily: { max: 1 } });
  const controller = new AbortController();
  controller.abort();

  const stopped = await gemini.stream({ userId: "u1", job: "write" }, { signal: controller.signal });
  const next = await gemini.stream({ userId: "u1", job: "write" });

  assert.equal(stopped.stopped, true);
  assert.equal(stopped.text, "");
  assert.equal(stub.calls.length, 1, "the stopped request never reached the model");
  assert.equal(next.text, "the one that counts", "the budget was still there");
});

test("a stream refused by the daily budget fails like generate", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["ok"]);
  const gemini = createGemini({ client: stub, clock: createFakeClock(), daily: { max: 1 } });

  await gemini.stream({ userId: "u1", job: "write" });
  await assert.rejects(gemini.stream({ userId: "u1", job: "write" }), (err) => err.quotaExhausted === true);
});

test("a stream writes a usage record, including when it is stopped", async () => {
  const records = [];
  const stub = createGeminiStub();
  stub.enqueueStream(["a ", "b"]).enqueueStream(["c ", "d"]);
  const gemini = createGemini({ client: stub, clock: createFakeClock(), recordUsage: (r) => records.push(r) });
  const controller = new AbortController();

  await gemini.stream({ userId: "u1", job: "write", prompt: { name: "chat.answer", version: 2 } });
  await gemini.stream({ userId: "u1", job: "write" }, { signal: controller.signal, onText: () => controller.abort() });

  assert.deepEqual(records.map((r) => r.outcome), ["ok", "stopped"]);
  assert.equal(records[0].prompt, "chat.answer");
});

// --- function calls (slice 34) -----------------------------------------------------

test("a reply that calls a function resolves with the call and streams no text", async () => {
  const stub = createGeminiStub();
  stub.enqueueFunctionCall("make_notes", { focus: "mitosis" });
  const gemini = createGemini({ client: stub, clock: createFakeClock() });

  const seen = [];
  const result = await gemini.stream(
    { userId: "u1", job: "write", contents: [] },
    { onText: (piece) => seen.push(piece) }
  );

  assert.deepEqual(result.functionCall, { name: "make_notes", args: { focus: "mitosis" } });
  assert.equal(result.text, "");
  assert.deepEqual(seen, []);
});

test("a plain answer carries no function call", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["Hello", " there"]);
  const gemini = createGemini({ client: stub, clock: createFakeClock() });

  const result = await gemini.stream({ userId: "u1", job: "write", contents: [] });

  assert.equal(result.text, "Hello there");
  assert.equal("functionCall" in result, false);
});
