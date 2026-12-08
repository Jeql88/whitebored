"use strict";

// Notes generation (Phase 2 of the pipeline, D6/D8/D9) — turns a CORRECTED
// transcription into the persistent Notes artifact beside the canvas. This is the
// hub many later slices build on (regenerate, cards, search, documents, AI chat).
//
//   const notes = createNotesGenerator({ gemini, userId });
//   const record = await notes.generate({
//     transcription,           // the corrected phase-1 artifact (or plain text)
//     noteType,                // "lecture" | "meeting" | "process" | "freeform"
//     boardId,                 // stamped onto the record (one record per board)
//     onLine,                  // optional streaming seam: called per VERIFIED line
//     userId,                  // per-user throttle key (defaults to constructor's)
//   });
//
// The record is the D6 shape — a structured list of lines, ONE record per board:
//
//   {
//     boardId,
//     noteType,                        // which prompt template produced it (D8)
//     lines: [
//       { text, kind, sourceElementIds, origin }
//     ],
//   }
//
//   kind   ::= "summary" | "heading" | "key-point" | "sequence-step"
//   origin ::= "board" | "chat"        (this slice generates board-origin lines;
//                                        chat-added lines arrive later, slice #13)
//
// TYPE CHANGES THE PROMPT ONLY (D8). Lecture / Meeting / Process / Freeform are
// four prompt templates feeding the SINGLE line shape above — the schema is
// identical across types; only the framing sent to the model differs.
//
// STREAMING + LOCAL VERIFICATION (D9). Lines are emitted one at a time through the
// injected `onLine` seam as they are parsed. Each line is shown ONLY after passing
// the LOCAL key-terms verification in verify.js (its terms appear in the
// transcription — a string match, NOT an AI call), so a line never flickers in and
// gets retracted. An un-traceable line is dropped: not emitted, not persisted.
//
// All model access is through the central Gemini module (D2/D23); this module never
// touches the SDK, and a deferred ("working") result is awaited so a throttled call
// still yields notes rather than failing (story 56). The Gemini client is stubbed
// in tests — no network, no real model.

const { verifyLine, transcriptionText } = require("./verify");
const { documentSource } = require("./documentSource");
const { requestFor, readList, NOTE_TYPES, NOTE_KINDS, DEFAULT_NOTE_TYPE } = require("../prompts");

// The prompt — the four note-type framings (D8) and the grounding fence — lives in
// the prompts module as "notes.write". The note type changes the system instruction
// only; every type returns the same line shape.

// Normalize a raw model line into the D6 line shape, filling defaults for a
// tolerant-but-honest parse (the reply schema already pins kind; this is the
// last-line fallback should a caller pass lines in directly);
// sourceElementIds defaults to []. origin is always "board" here — chat-origin
// lines are added by a different path (slice #13). A line with no usable text is
// returned as null so the caller can skip it.
function normalizeLine(raw) {
  if (!raw || typeof raw.text !== "string" || !raw.text.trim()) return null;
  const kind = NOTE_KINDS.includes(raw.kind) ? raw.kind : "key-point";
  // A line citing a document page traces to that page, not to ink. `generated`
  // tells it apart from a document line the user added from chat, which is theirs
  // and protected when notes are regenerated.
  if (typeof raw.docId === "string" && raw.docId && Number.isInteger(raw.page)) {
    return {
      text: raw.text.trim(),
      kind,
      sourceElementIds: [],
      origin: "document",
      citation: { docId: raw.docId, page: raw.page },
      generated: true,
    };
  }
  const ids = Array.isArray(raw.sourceElementIds)
    ? raw.sourceElementIds.filter((id) => typeof id === "string")
    : [];
  return {
    text: raw.text.trim(),
    kind,
    sourceElementIds: ids,
    origin: "board",
  };
}

// Parse the model's JSON into the lines that match the prompt's schema.
//
// A malformed reply used to yield [] and be reported as success, so a spent model
// call surfaced as an empty notes panel. An unreadable reply now throws and the
// caller says what happened; a single line that breaks the schema is dropped.
function parseLines(text) {
  return readList("notes.write", text, { key: "lines" });
}

// Pull the JSON text out of a central-module result. { status:"ok", response }
// now, or { status:"deferred", done } when throttled — await the working state so
// notes still come back on a busy moment (story 56). Mirrors recognize.js's textOf
// so both seams read the module identically.
async function textOf(result) {
  const settled = result.status === "deferred" ? await result.done : result;
  const response = settled.response;
  return typeof response === "string" ? response : response?.text ?? "";
}

function buildRequest(userId, transcription, noteType, docs) {
  const source = transcriptionText(transcription);
  const withDocuments = Boolean(docs && !docs.empty);
  const parts = [];
  if (source.trim() || !withDocuments) parts.push({ text: `Transcription:\n${source}` });
  if (withDocuments) parts.push({ text: `Documents:\n${docs.text}` });
  return requestFor("notes.write", { userId, parts, options: { noteType, withDocuments } });
}

// Does a line trace to its source? A document line is checked against the page it
// cites (which must have been sent); a board line against the transcription. With
// the board out of scope the transcription is empty, so a line claiming board
// shapes has nothing to trace to and is dropped.
function traces(line, transcription, docs) {
  if (line.origin === "document") {
    const { docId, page } = line.citation;
    return docs.has(docId, page) && verifyLine(line, docs.pageText(docId, page));
  }
  return Boolean(transcription.trim()) && verifyLine(line, transcription);
}

function createNotesGenerator({ gemini, userId: defaultUserId } = {}) {
  if (!gemini || typeof gemini.generate !== "function") {
    throw new Error("createNotesGenerator: a central Gemini module is required");
  }

  // Generate the notes record from a corrected transcription. Streams each
  // VERIFIED line through `onLine` as it is confirmed, and returns the full record
  // (verified lines only) for persistence. `noteType` selects the prompt template
  // only — all types produce the same line shape.
  async function generate({
    transcription,
    documents,
    noteType = DEFAULT_NOTE_TYPE,
    boardId,
    onLine,
    userId = defaultUserId,
  } = {}) {
    const docs = documentSource(documents);
    const request = buildRequest(userId, transcription, noteType, docs);
    const result = await gemini.generate(request);
    const raw = parseLines(await textOf(result));

    // The transcription is flattened once and reused as the verification haystack
    // for every line — the D9 local key-terms gate. A line whose key terms are not
    // all present in the transcription is dropped: never emitted, never persisted,
    // so nothing untraceable reaches the artifact and nothing flickers/retracts.
    const source = transcriptionText(transcription);

    const lines = [];
    for (const rawLine of raw) {
      const line = normalizeLine(rawLine);
      if (!line) continue;
      if (!traces(line, source, docs)) continue; // un-traceable → drop (D9)
      lines.push(line);
      // Emit only after the line has passed verification, so a streamed line is
      // always one the user gets to keep (story 15).
      if (typeof onLine === "function") onLine(line);
    }

    const record = { boardId, noteType, lines };
    // Tells the caller some pages were left out, so the reply can say so. The store
    // saves only boardId, noteType and lines, so this never persists.
    if (docs.truncated) record.documentsTruncated = true;
    return record;
  }

  return { generate };
}

// Production wiring: build a notes generator from a central Gemini module (built
// from config elsewhere). Returns null when no Gemini module is configured so the
// notes feature degrades gracefully (mirrors createGeminiFromConfig) rather than
// crashing the server at boot.
function createNotesFromGemini(gemini) {
  if (!gemini) return null;
  return createNotesGenerator({ gemini });
}

module.exports = {
  createNotesGenerator,
  createNotesFromGemini,
  NOTE_TYPES,
  NOTE_KINDS,
  DEFAULT_NOTE_TYPE,
};
