"use strict";

// Inline citation markers in a streamed chat answer (overhaul slice 32).
//
// A chat answer streams as prose, so a document citation can't be a JSON field.
// The model writes it inline instead, right after the fact it supports:
//
//   "Mitochondria make ATP [doc:665f1c p.3] for the cell."
//
// parseMarkers() runs once the reply has finished: it lifts the first marker into a
// { docId, page } citation (which the provenance check then verifies against the
// retrieved chunks) and removes every marker from the text the user keeps.
// visibleText() is for the text while it streams: it hides complete markers and a
// marker still arriving, so "[doc:" never flashes on screen.

const MARKER = /\s*\[doc:\s*([^\]\s]+)\s+p\.?\s*(\d+)\s*\]/gi;

function clean(text) {
  return String(text || "")
    .replace(MARKER, "")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
}

function parseMarkers(raw) {
  const text = String(raw || "");
  let citation = null;
  for (const m of text.matchAll(MARKER)) {
    citation = { docId: m[1], page: Number(m[2]) };
    break;
  }
  return { text: clean(text), citation };
}

// A trailing "[", "[d", "[doc:abc p." … is a marker that hasn't finished arriving.
function withoutOpenMarker(text) {
  const open = /\s*\[([^\]]*)$/.exec(text);
  if (!open) return text;
  const inside = open[1].toLowerCase();
  const isMarker = "doc:".startsWith(inside) || inside.startsWith("doc:");
  return isMarker ? text.slice(0, open.index) : text;
}

function visibleText(soFar) {
  return clean(withoutOpenMarker(String(soFar || "")));
}

module.exports = { parseMarkers, visibleText };
