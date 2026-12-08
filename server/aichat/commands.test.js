"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { parseCommand, COMMANDS } = require("./commands");

test("every advertised command resolves to an action", () => {
  // The input lists these to the user; one that does not resolve would be a
  // suggestion that does nothing when clicked.
  for (const cmd of COMMANDS) {
    const { action } = parseCommand(cmd.name);
    assert.notEqual(action, "answer", `${cmd.name} should not fall through`);
    assert.notEqual(action, "unknown", `${cmd.name} should be recognised`);
  }
});

test("slash commands route exactly", () => {
  assert.equal(parseCommand("/generate-notes").action, "notes");
  assert.equal(parseCommand("/generate-flashcards").action, "cards");
  assert.equal(parseCommand("/read-board").action, "read");
});

test("a slash command is case-insensitive and may carry an argument", () => {
  const r = parseCommand("/Generate-Notes focus on the diagram");
  assert.equal(r.action, "notes");
  assert.equal(r.argument, "focus on the diagram");
});

test("an unknown slash command is reported, not silently answered", () => {
  // Guessing would hide a typo: the user clearly meant to invoke something.
  const r = parseCommand("/generat-notes");
  assert.equal(r.action, "unknown");
  assert.equal(r.attempted, "/generat-notes");
});

test("prose is left to the model, however it is phrased", () => {
  // Slice 34: no regex guesses. The model reads the message with its tools.
  for (const msg of [
    "generate notes from my board",
    "make me some flashcards",
    "re-read the board",
    "what do my notes say?",
  ]) {
    assert.equal(parseCommand(msg).action, "answer", msg);
  }
});

test("an ordinary question is answered", () => {
  for (const msg of ["what is on my board?", "explain the diagram", "who is the antagonist"]) {
    assert.equal(parseCommand(msg).action, "answer", msg);
  }
});

test("an empty message is answered rather than guessed at", () => {
  assert.equal(parseCommand("").action, "answer");
  assert.equal(parseCommand("   ").action, "answer");
});

test("telling chat what to work from is a scope change, not a question", () => {
  for (const text of [
    "just use lecture 3",
    "only use lecture 4 genetics",
    "only the board",
    "use my board and lecture 3",
    "use all the documents",
    "work from lecture 3",
    "stick to lecture 3",
  ]) {
    assert.equal(parseCommand(text).action, "scope", text);
  }
});

test("a question that mentions a document stays a question", () => {
  for (const text of [
    "what does lecture 3 say about mitosis?",
    "use the quadratic formula to solve x^2 - 4 = 0",
    "explain my board",
  ]) {
    assert.equal(parseCommand(text).action, "answer", text);
  }
});
