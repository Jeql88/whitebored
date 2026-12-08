"use strict";

// The prompts module (overhaul slice 30): every prompt in one place, named and
// versioned, sent as a system instruction, with a schema for every JSON reply that
// is also checked when the reply arrives. Wording is never asserted.

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { getPrompt, requestFor, validate, checkReply, readList, PROMPT_NAMES } = require("./index");

test("every prompt has a name, a version and system text", () => {
  assert.ok(PROMPT_NAMES.length >= 8);
  for (const name of PROMPT_NAMES) {
    const entry = getPrompt(name);
    assert.equal(entry.name, name);
    assert.ok(Number.isInteger(entry.version) && entry.version > 0, `${name} has a version`);
    const system = typeof entry.system === "function" ? entry.system({}) : entry.system;
    assert.ok(typeof system === "string" && system.trim(), `${name} has system text`);
  }
});

test("every prompt that returns JSON has a schema", () => {
  for (const name of PROMPT_NAMES) {
    const request = requestFor(name, { userId: "u1", parts: [{ text: "material" }] });
    if (request.config.responseMimeType === "application/json") {
      assert.ok(getPrompt(name).schema, `${name} declares a schema`);
      assert.equal(request.config.responseSchema, getPrompt(name).schema);
    }
  }
});

test("the prompt is sent as the system instruction, and the material as user content", () => {
  const request = requestFor("notes.write", {
    userId: "u1",
    parts: [{ text: "Transcription:\nMitosis" }],
    options: { noteType: "lecture" },
  });

  assert.equal(typeof request.config.systemInstruction, "string");
  assert.ok(request.config.systemInstruction.trim());
  assert.deepEqual(request.contents, [{ role: "user", parts: [{ text: "Transcription:\nMitosis" }] }]);
  assert.deepEqual(request.prompt, { name: "notes.write", version: getPrompt("notes.write").version });
  assert.equal(request.userId, "u1");
});

test("options change the system instruction, not the content", () => {
  const a = requestFor("notes.write", { parts: [], options: { noteType: "process" } });
  const b = requestFor("notes.write", { parts: [], options: { noteType: "meeting" } });
  assert.notEqual(a.config.systemInstruction, b.config.systemInstruction);
  assert.deepEqual(a.contents, b.contents);
});

test("handwriting reads ask for minimal thinking; writing keeps the model default", () => {
  assert.deepEqual(requestFor("board.read", {}).config.thinkingConfig, { thinkingLevel: "MINIMAL" });
  for (const name of ["notes.write", "chat.answer", "cards.fromNotes"]) {
    assert.equal(requestFor(name, {}).config.thinkingConfig, undefined, `${name} uses the default`);
  }
});

test("asking for an unknown prompt fails loudly", () => {
  assert.throws(() => getPrompt("nope"), /no prompt named/);
});

test("a reply that violates its schema is rejected", () => {
  const schema = getPrompt("notes.write").schema;

  assert.deepEqual(validate(schema, [{ text: "Mitosis", kind: "heading" }]), []);
  assert.ok(validate(schema, { text: "not a list" }).length > 0);
  assert.ok(validate(schema, [{ text: "Mitosis" }]).length > 0, "a missing required field");
  assert.ok(validate(schema, [{ text: "Mitosis", kind: "poem" }]).length > 0, "a value outside the enum");
  assert.ok(validate(schema, [{ text: 4, kind: "heading" }]).length > 0, "the wrong type");
  assert.ok(validate(schema, [{ text: "x", kind: "heading", page: 1.5 }]).length > 0, "a fraction for a page");
});

test("checkReply reports problems and logs them with the prompt's name and version", () => {
  const warnings = [];
  const warn = console.warn;
  console.warn = (msg) => warnings.push(msg);
  try {
    const problems = checkReply("scope.diff", { count: "many" });
    assert.ok(problems.length > 0);
  } finally {
    console.warn = warn;
  }
  assert.match(warnings[0], /scope\.diff v1/);
});

test("readList keeps the items that match and drops, and logs, the ones that don't", () => {
  const warnings = [];
  const warn = console.warn;
  console.warn = (msg) => warnings.push(msg);
  let kept;
  try {
    kept = readList(
      "coverage.topics",
      JSON.stringify({ topics: [{ label: "Cells", pageStart: 1 }, { label: "Mitosis", pageStart: "two" }] }),
      { key: "topics" }
    );
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(kept, [{ label: "Cells", pageStart: 1 }]);
  assert.match(warnings[0], /coverage\.topics v1/);
});

test("readList still fails loudly on a reply with no list at all", () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.throws(() => readList("notes.write", "not json"), (err) => err.unusableReply && err.prompt.name === "notes.write");
  } finally {
    console.warn = warn;
  }
});

test("earlier conversation goes before the current turn, with the model's turns as model", () => {
  const request = requestFor("chat.answer", {
    parts: [{ text: "Question:\nand then?" }],
    history: [
      { role: "user", text: "What is first?" },
      { role: "assistant", text: "Approval." },
    ],
  });
  assert.deepEqual(
    request.contents.map((c) => [c.role, c.parts[0].text]),
    [["user", "What is first?"], ["model", "Approval."], ["user", "Question:\nand then?"]]
  );
});
