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
const { listSchema, parseList } = require("../gemini/jsonList");

const NOTE_KINDS = ["summary", "heading", "key-point", "sequence-step"];

// The four note types (D8/story 10). Each maps to a prompt framing; the requested
// JSON line shape is identical across all four (buildRequest appends it). The exact
// wording is server-side grounding and is never asserted in tests (tests assert on
// the RESULT), but each framing must forbid inventing anything not on the board.
const NOTE_TYPES = {
  lecture:
    "Write these as lecture notes: open with a one-sentence summary, then group " +
    "the material under headings with the supporting points beneath each.",
  meeting:
    "Write these as meeting notes: group under headings, and make decisions and " +
    "action items unmistakable as their own points.",
  process:
    "Write these as an ordered process: number the steps in the order the " +
    "diagram's arrows and bindings imply, one step per line.",
  freeform:
    "Write these as clean study notes: keep the author's own structure, tidy the " +
    "wording, and add headings only where they genuinely clarify.",
};

const DEFAULT_NOTE_TYPE = "freeform";

// Shared grounding fence appended to every type's framing (§7 / D6): the board is
// the only source, the output schema is fixed, nothing may be invented. Kept terse.
const SCHEMA_FENCE =
  "Use ONLY the material below as source — never add facts, topics, or terms " +
  "that are not present in it. Return ONLY JSON: an array of note lines, each " +
  '{ "text": string, "kind": one of ' +
  `${JSON.stringify(NOTE_KINDS)}, "sourceElementIds": string[] }. ` +
  "sourceElementIds must reference the element ids the line came from. " +
  // Notes are read as a DOCUMENT, not a list of chips, so the model writes real
  // prose structure. Inline markdown only: block syntax (# headings, - bullets)
  // is not used because `kind` already carries the structural role and the
  // renderer supplies the bullet and heading weight — emitting both would
  // double them up.
  // A mind-map board is mostly disconnected keywords, and asking for "notes" from
  // those produced a single meta-line describing the input ("The provided list
  // includes the terms..."). Say plainly that the source is a whiteboard and that
  // grouping bare terms IS the useful output — a reader wants the terms organised,
  // not a sentence about there being terms.
  "The source is a hand-drawn whiteboard, so it is often bare keywords and short " +
  "phrases rather than prose. Organise them: group related terms under headings " +
  "and keep the terms themselves as points. NEVER describe the input itself — " +
  "phrases like \"the provided list\", \"the notes mention\" or \"this board " +
  "contains\" are not notes. If two terms are clearly related, say how in a short " +
  "sentence; if they are not, simply list them under a heading that groups them. " +
  "Write each line as finished prose, not a fragment: a heading is a short title " +
  "in Title Case with no trailing punctuation; a key-point is a complete " +
  "sentence. You may use inline markdown for emphasis — **bold** for terms that " +
  "matter, *italics* sparingly, `code` for literal notation — but do NOT start a " +
  "line with #, -, *, or a number: the structure comes from `kind`, not from " +
  "typed-in symbols. Order the lines as they should be read, with each heading " +
  "followed by the points that belong under it.";

// Added when documents are in scope (overhaul slice 46). A document line cites
// the page it came from instead of board shapes, so it can be checked against
// that page and opened from the notes.
const DOCUMENT_FENCE =
  "Some of the material comes from the user's documents. Each document page is " +
  "tagged [docId=<id> page=<n>]. A line drawn from a document page must set " +
  '"docId" and "page" to that tag and leave sourceElementIds empty; a line drawn ' +
  "from the board must not set docId or page. Never mix both sources in one line.";

function promptFor(noteType) {
  return NOTE_TYPES[noteType] || NOTE_TYPES[DEFAULT_NOTE_TYPE];
}

// Normalize a raw model line into the D6 line shape, filling defaults for a
// tolerant-but-honest parse: an unknown/absent kind degrades to "key-point"
// (a plain traceable point) rather than being dropped for a formatting slip;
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

// Parse the model's JSON into a raw line array, via the shared list contract.
//
// A malformed reply used to yield [] and be reported as success, so a spent model
// call surfaced as an empty notes panel and the user was left to guess whether
// their board was the problem. On a ~20-call-per-day free tier that is the most
// expensive possible outcome, so an unreadable reply now throws and the caller
// says what happened.
function parseLines(text) {
  return parseList(text, { key: "lines" });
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
  const withDocs = docs && !docs.empty;
  const instruction = [promptFor(noteType), SCHEMA_FENCE, withDocs ? DOCUMENT_FENCE : ""]
    .filter(Boolean)
    .join("\n\n");
  const parts = [{ text: instruction }];
  if (source.trim() || !withDocs) parts.push({ text: `Transcription:\n${source}` });
  if (withDocs) parts.push({ text: `Documents:\n${docs.text}` });
  const fields = {
    text: { type: "string" },
    kind: { type: "string", enum: NOTE_KINDS },
    sourceElementIds: { type: "array", items: { type: "string" } },
  };
  if (withDocs) {
    fields.docId = { type: "string" };
    fields.page = { type: "integer" };
  }
  return {
    userId,
    // Writing notes is one call over text where quality is visible, so it leads
    // with a stronger model (the read path leads with the fastest).
    job: "write",
    contents: [{ role: "user", parts }],
    config: {
      responseMimeType: "application/json",
      // Pin the envelope rather than only asking for it in the prompt: a JSON mime
      // type constrains that the reply IS json, not its shape, and a reframed
      // envelope used to parse as "no lines".
      responseSchema: listSchema(fields, ["text", "kind"]),
    },
  };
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
