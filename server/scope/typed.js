"use strict";

// Scope set by typing in chat ("just use lecture 3"), resolved WITHOUT a model call.
// Documents are matched by name, so the result is deterministic and a typo is
// reported back rather than guessed at — a wrong guess would silently change
// what every later answer is based on.
//
//   parseTypedScope(text, documents)
//     -> { from: { board, docIds } }   what to work from
//      | { unknown: phrase }           named something that is not a document
//      | null                          no scope in this message

const ALL_DOCS = /\b(all|every)\s+(the\s+|my\s+)?(documents?|docs?|files?|pdfs?)\b/i;
const BOARD = /\b(board|whiteboard|drawing|sketch)\b/i;

// Strip the words that wrap a scope request, leaving the thing it names.
const FILLER =
  /\b(please|just|only|use|work|from|stick|to|with|the|my|a|an|and|plus|also|document|doc|file|pdf|board|whiteboard|drawing|sketch|instead)\b/gi;

function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, "") // a file extension
    .replace(/[_\-–—.,:;()[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseTypedScope(text, documents = []) {
  const said = normalize(text);
  if (!said) return null;
  const docs = (Array.isArray(documents) ? documents : []).map((d) => ({
    docId: d.docId,
    name: normalize(d.filename),
  }));

  const wantsBoard = BOARD.test(said);
  if (ALL_DOCS.test(said)) return { from: { board: wantsBoard, docIds: null } };

  // Each part of "lecture 3 and lecture 4" names one thing. A document is named
  // when the message holds its whole name, or a part is the start of its name
  // ("lecture 3" names "lecture 3 cells").
  const phrases = said
    .split(/\band\b|\bplus\b|,|&/)
    .map((part) => part.replace(FILLER, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const docIds = [];
  const unknown = [];
  for (const p of phrases) {
    const hit = docs.filter((d) => d.name && d.name.startsWith(p));
    if (hit.length) hit.forEach((d) => docIds.includes(d.docId) || docIds.push(d.docId));
    else unknown.push(p);
  }
  for (const d of docs) {
    if (d.name && said.includes(d.name) && !docIds.includes(d.docId)) docIds.push(d.docId);
  }

  // A leftover fragment of a document's full name ("cells" in "lecture 3 cells")
  // is not a second, missing document.
  const missing = unknown.filter(
    (u) => !docs.some((d) => docIds.includes(d.docId) && d.name.includes(u))
  );
  if (missing.length) return { unknown: missing.join(", ") };
  if (docIds.length) return { from: { board: wantsBoard, docIds } };
  if (wantsBoard) return { from: { board: true, docIds: [] } };
  return null;
}

module.exports = { parseTypedScope };
