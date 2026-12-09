const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ownFrontend } = require("./oauthRedirect");

const CLIENT = "https://whitebored.vercel.app";
const FALLBACK = CLIENT + "/whiteboards";

test("keeps a destination on our own frontend", () => {
  assert.equal(ownFrontend(CLIENT + "/whiteboard/abc?x=1", FALLBACK, CLIENT), CLIENT + "/whiteboard/abc?x=1");
});

test("resolves a path against our own frontend", () => {
  assert.equal(ownFrontend("/login", FALLBACK, CLIENT), CLIENT + "/login");
});

test("refuses another site, so the login token never leaves our frontend", () => {
  assert.equal(ownFrontend("https://evil.example/steal", FALLBACK, CLIENT), FALLBACK);
});

test("refuses look-alikes that only start with our address", () => {
  assert.equal(ownFrontend("https://whitebored.vercel.app.evil.example/", FALLBACK, CLIENT), FALLBACK);
  assert.equal(ownFrontend("https://whitebored.vercel.app@evil.example/", FALLBACK, CLIENT), FALLBACK);
});

test("refuses protocol-relative and non-http destinations", () => {
  assert.equal(ownFrontend("//evil.example/steal", FALLBACK, CLIENT), FALLBACK);
  assert.equal(ownFrontend("javascript:alert(1)", FALLBACK, CLIENT), FALLBACK);
});

test("falls back when nothing usable is given", () => {
  assert.equal(ownFrontend(undefined, FALLBACK, CLIENT), FALLBACK);
  assert.equal(ownFrontend("", FALLBACK, CLIENT), FALLBACK);
  assert.equal(ownFrontend(["https://evil.example", "/x"], FALLBACK, CLIENT), FALLBACK);
});

test("falls back when the frontend origin is not configured", () => {
  assert.equal(ownFrontend("https://evil.example", "/fallback", ""), "/fallback");
});
