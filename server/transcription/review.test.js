"use strict";

// The review step before notes (overhaul slice 27, sketch-to-notes D3): words the
// reader was unsure of are shown to the user once per reading, and their
// corrections are applied to the stored reading on the server.

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { needsReview, unclearEntries, countUnclear, applyCorrections } = require("./review");

const reading = () => ({
  phase: "transcription",
  hasUnclear: true,
  boardVersion: "v1",
  entries: [
    { cropId: "c1", segments: [{ text: "Mitosis has", uncertain: false }, { text: "[unclear]", uncertain: true }, { text: "phases", uncertain: false }] },
    { cropId: "c2", segments: [{ text: "Meiosis", uncertain: false }] },
    { cropId: "c3", segments: [{ text: "anaphse", uncertain: true }] },
  ],
});

test("a reading with unsure words needs review; a clean one does not", () => {
  assert.equal(needsReview(reading()), true);
  const clean = { ...reading(), entries: [reading().entries[1]] };
  assert.equal(needsReview(clean), false);
  assert.equal(needsReview(null), false);
});

test("only the entries holding an unsure word are shown, with their whole line for context", () => {
  const shown = unclearEntries(reading());
  assert.deepEqual(shown.map((e) => e.cropId), ["c1", "c3"]);
  assert.equal(shown[0].segments.length, 3, "the certain words around it are kept as context");
  assert.equal(countUnclear(reading()), 2);
});

test("corrections replace the unsure words and mark the reading reviewed", () => {
  const fixed = applyCorrections(reading(), [
    { cropId: "c1", index: 1, text: "four" },
    { cropId: "c3", index: 0, text: "anaphase" },
  ]);
  assert.deepEqual(fixed.entries[0].segments[1], { text: "four", uncertain: false });
  assert.deepEqual(fixed.entries[2].segments[0], { text: "anaphase", uncertain: false });
  assert.equal(fixed.reviewed, true);
  assert.equal(fixed.boardVersion, "v1", "it is still the same reading");
  assert.equal(needsReview(fixed), false, "the same reading is never asked about twice");
});

test("a word left as it is stays unsure, but the reading is still reviewed", () => {
  const fixed = applyCorrections(reading(), [{ cropId: "c1", index: 1, text: "four" }]);
  assert.deepEqual(fixed.entries[2].segments[0], { text: "anaphse", uncertain: true });
  assert.equal(needsReview(fixed), false);
});

test("a blank correction is the same as leaving the word", () => {
  const fixed = applyCorrections(reading(), [{ cropId: "c3", index: 0, text: "   " }]);
  assert.deepEqual(fixed.entries[2].segments[0], { text: "anaphse", uncertain: true });
});

test("a correction for a word that is not in the reading fails loudly", () => {
  assert.throws(() => applyCorrections(reading(), [{ cropId: "nope", index: 0, text: "x" }]), /nope/);
  assert.throws(() => applyCorrections(reading(), [{ cropId: "c1", index: 9, text: "x" }]), /9/);
});
