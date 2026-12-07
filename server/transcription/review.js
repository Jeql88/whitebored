"use strict";

// The review step before notes (sketch-to-notes D3, back in chat in overhaul slice
// 27). When the reader was unsure of a word, the user sees it — in its line, for
// context — and may correct it or leave it before any notes are written.
//
// A reading is asked about ONCE: applying the user's answer marks it `reviewed`,
// and a fresh read of a changed board replaces the reading (and the flag) whole.
// Corrections are applied here, against the stored reading, rather than accepting
// a whole artifact from the browser that could be stale.

function isUnclear(segment) {
  return Boolean(segment && segment.uncertain);
}

function unclearEntries(reading) {
  return (reading?.entries || []).filter((e) => (e.segments || []).some(isUnclear));
}

function countUnclear(reading) {
  return (reading?.entries || []).reduce(
    (n, e) => n + (e.segments || []).filter(isUnclear).length,
    0
  );
}

function needsReview(reading) {
  return Boolean(reading && !reading.reviewed && countUnclear(reading) > 0);
}

// corrections: [{ cropId, index, text }]. A blank text leaves the word as it was.
function applyCorrections(reading, corrections = []) {
  const entries = (reading.entries || []).map((e) => ({ ...e, segments: [...(e.segments || [])] }));
  for (const { cropId, index, text } of corrections) {
    const entry = entries.find((e) => e.cropId === cropId);
    if (!entry) throw new Error(`applyCorrections: no line "${cropId}" in this reading`);
    if (!Number.isInteger(index) || index < 0 || index >= entry.segments.length) {
      throw new Error(`applyCorrections: no word ${index} in line "${cropId}"`);
    }
    const said = typeof text === "string" ? text.trim() : "";
    if (!said) continue;
    entry.segments[index] = { ...entry.segments[index], text: said, uncertain: false };
  }
  const corrected = { ...reading, entries, reviewed: true };
  corrected.hasUnclear = countUnclear(corrected) > 0;
  return corrected;
}

module.exports = { needsReview, unclearEntries, countUnclear, applyCorrections };
