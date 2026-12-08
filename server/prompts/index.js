"use strict";

// Every prompt the app sends to the model, in one place (overhaul slice 30).
//
// An entry is { name, version, system, schema?, job?, thinking? }:
//   name      what a feature asks for ("notes.write")
//   version   bumped whenever the wording or schema changes, so a usage record
//             can tell which prompt produced a reply
//   system    the system instruction: a string, or (options) => string when the
//             wording depends on the request (a note type, documents in scope)
//   schema    the response schema, for every prompt that returns JSON. It is sent
//             as responseSchema AND checked against the reply when it arrives.
//   job       the model fallback order ("read" | "write"); absent = default
//   thinking  "minimal" for bulk work where reasoning buys nothing; absent = the
//             model's default thinking
//
//   const request = requestFor("notes.write", { userId, parts, options });
//   const items   = readList("notes.write", replyText, { key: "lines" });
//
// The prompt goes in config.systemInstruction, never in the user content, so the
// model treats it as instructions and the content stays the material. Features
// never build prompt text inline: they pass the material as `parts`.
//
// Tests never assert wording. They assert that every entry is well formed and that
// a reply violating its schema is rejected.

const { parseList, UnusableReply } = require("../gemini/jsonList");

const NOTE_KINDS = ["summary", "heading", "key-point", "sequence-step"];
const SEVERITIES = ["high", "medium", "low"];
const SCOPE_SOURCES = ["notes", "documents", "notes+documents"];
const SCOPE_DIFFICULTIES = ["easy", "mixed", "hard"];
const SCOPE_FORMATS = ["flashcards", "mock-exam"];

// The four note types (D8): each is a framing of the same request. The line shape
// is identical across them; only this text differs.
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

// Shared grounding for every note type: the material is the only source, nothing
// may be invented, and lines are finished prose whose structure comes from `kind`.
const NOTES_FENCE =
  "Use ONLY the material in the user's message as source — never add facts, topics, " +
  "or terms that are not present in it. Return ONLY JSON: an array of note lines, " +
  'each { "text": string, "kind": one of ' +
  `${JSON.stringify(NOTE_KINDS)}, "sourceElementIds": string[] }. ` +
  "sourceElementIds must reference the element ids the line came from. " +
  "The source is a hand-drawn whiteboard, so it is often bare keywords and short " +
  "phrases rather than prose. Organise them: group related terms under headings " +
  "and keep the terms themselves as points. NEVER describe the input itself — " +
  'phrases like "the provided list", "the notes mention" or "this board ' +
  'contains" are not notes. If two terms are clearly related, say how in a short ' +
  "sentence; if they are not, simply list them under a heading that groups them. " +
  "Write each line as finished prose, not a fragment: a heading is a short title " +
  "in Title Case with no trailing punctuation; a key-point is a complete " +
  "sentence. You may use inline markdown for emphasis — **bold** for terms that " +
  "matter, *italics* sparingly, `code` for literal notation — but do NOT start a " +
  "line with #, -, *, or a number: the structure comes from `kind`, not from " +
  "typed-in symbols. Order the lines as they should be read, with each heading " +
  "followed by the points that belong under it.";

// Added when documents are in scope (slice 46): a document line cites its page.
const NOTES_DOCUMENT_FENCE =
  "Some of the material comes from the user's documents. Each document page is " +
  "tagged [docId=<id> page=<n>]. A line drawn from a document page must set " +
  '"docId" and "page" to that tag and leave sourceElementIds empty; a line drawn ' +
  "from the board must not set docId or page. Never mix both sources in one line.";

// --- schemas -----------------------------------------------------------------------

const str = { type: "string" };
const int = { type: "integer" };
const num = { type: "number" };
const bool = { type: "boolean" };
const list = (properties, required = []) => ({
  type: "array",
  items: { type: "object", properties, required },
});

const ENTRIES = [
  {
    name: "chat.answer",
    // v2 (slice 32): streamed prose with inline citation markers instead of JSON.
    // v3 (slice 34): the four chat tools; the model decides what a message wants.
    version: 3,
    job: "write",
    tools: [
      {
        name: "make_notes",
        description:
          "Write (or rewrite) the user's study notes from their board and documents. Call when " +
          "the user asks for notes, a summary or a write-up to be MADE — not when they ask " +
          "what their notes say.",
      },
      {
        name: "make_flashcards",
        description:
          "Make flashcards from the user's notes. Call when the user asks for flashcards, a " +
          "quiz or to be tested.",
      },
      {
        name: "read_board",
        description:
          "Read the whiteboard again. Call when the user asks you to look at or re-read their " +
          "board, or says its reading is wrong.",
      },
      {
        name: "open_practice",
        description:
          "Open the study page to practise flashcards. Call when the user wants to practise, " +
          "revise or study their cards now.",
      },
    ],
    system:
      "You are the study assistant for a whiteboard. Answer the user's question using " +
      "the BOARD context and the DOCUMENT context in their message when they are " +
      "relevant. Each document chunk is tagged [doc:<docId> p.<page>]. When a sentence " +
      "uses a fact from a chunk, write that chunk's tag, exactly as given, right after " +
      "the sentence — never invent a tag. If neither the board nor the documents answer " +
      "the question, answer from general knowledge and say briefly that it isn't in " +
      "their material. Reply in plain prose: short paragraphs, no JSON, no headings. " +
      "When the user asks you to DO one of your functions' jobs, call that function instead " +
      "of replying; a question about notes or cards is answered, never a function call.",
  },
  {
    name: "notes.write",
    version: 1,
    // Writing notes is one call over text where quality is visible, so it leads
    // with a stronger model (the read path leads with the fastest).
    job: "write",
    system: ({ noteType, withDocuments } = {}) =>
      [NOTE_TYPES[noteType] || NOTE_TYPES[DEFAULT_NOTE_TYPE], NOTES_FENCE, withDocuments ? NOTES_DOCUMENT_FENCE : ""]
        .filter(Boolean)
        .join("\n\n"),
    schema: list(
      {
        text: str,
        kind: { type: "string", enum: NOTE_KINDS },
        sourceElementIds: { type: "array", items: str },
        docId: str,
        page: int,
      },
      ["text", "kind"]
    ),
  },
  {
    name: "cards.fromNotes",
    version: 1,
    system:
      "Write study flashcards from the notes in the user's message. Use ONLY these " +
      "notes as source — never add facts, terms, or topics not present in them. One " +
      "card per distinct point. Return ONLY JSON: an array of cards, each " +
      '{ "question": string, "answer": string, "sourceElementIds": string[] }. ' +
      "sourceElementIds MUST be copied from the note line the card is drawn from, so " +
      "each card links back to the shape it came from.",
    schema: list(
      { question: str, answer: str, sourceElementIds: { type: "array", items: str } },
      ["question", "answer"]
    ),
  },
  {
    name: "cards.fromDocuments",
    version: 1,
    system:
      "Write study flashcards from the notes in the user's message. Use ONLY these " +
      "notes as source — never add facts, terms, or topics not present in them. One " +
      "card per distinct point. Each note is tagged [docId=<id> page=<n>], the " +
      "document page it came from. Return ONLY JSON: an array of cards, each " +
      '{ "question": string, "answer": string, "docId": string, "page": integer }, ' +
      "with docId and page copied from the tag of the note the card is drawn from.",
    schema: list({ question: str, answer: str, docId: str, page: int }, ["question", "answer", "docId", "page"]),
  },
  {
    name: "board.read",
    version: 1,
    // Reading handwriting is bulk perception, not reasoning: thinking only adds
    // latency and cost to every read.
    thinking: "minimal",
    system:
      "You are transcribing handwriting and diagram labels from images. " +
      "Each image is tagged with a cropId. Return ONLY a JSON array, one entry per " +
      'image: { "cropId": string, "segments": [ { "text": string, "uncertain": boolean } ] }. ' +
      "Use the cropId exactly as given. Include an entry for every cropId you were shown. " +
      // The user reviews the NOTES, not the raw reading, so hedging on a smudged
      // letter helps nobody. Inventing content that is not on the board is still
      // absolutely out.
      "Read messy handwriting as a careful human reader would: use surrounding " +
      "context to resolve an ambiguous letter or word rather than hedging. Omit a " +
      "cropId entirely only if there is genuinely nothing legible in it. " +
      "Read only what is drawn; never invent, summarize, or add anything.",
    // An ARRAY of per-crop readings, because a schema cannot describe an object
    // whose keys are dynamic cropIds.
    schema: list(
      {
        cropId: str,
        segments: {
          type: "array",
          items: { type: "object", properties: { text: str, uncertain: bool }, required: ["text"] },
        },
      },
      ["cropId", "segments"]
    ),
  },
  {
    name: "factcheck.check",
    version: 1,
    system:
      "You are fact-checking a student's board notes against an attached source. " +
      "For each place a NOTE contradicts a SOURCE chunk, emit one discrepancy citing " +
      "the chunk. Flag ONLY genuine contradictions, never mere absences or rewordings. " +
      "Return ONLY JSON: an array of discrepancies, each " +
      '{ "boardClaim": string (the note text that is wrong), ' +
      '"sourceClaim": string (what the source actually says, in the source\'s own words), ' +
      '"citation": { "docId": string, "page": number } (the chunk it came from), ' +
      `"severity": one of ${JSON.stringify(SEVERITIES)} }. ` +
      "The sourceClaim MUST be drawn from the cited chunk's text and the citation MUST " +
      "point at that chunk — a flag whose source claim can't be found in its cited chunk " +
      "will be discarded.",
    schema: list(
      {
        boardClaim: str,
        sourceClaim: str,
        citation: { type: "object", properties: { docId: str, page: num }, required: ["docId", "page"] },
        severity: { type: "string", enum: SEVERITIES },
      },
      ["boardClaim", "sourceClaim", "citation"]
    ),
  },
  {
    name: "coverage.topics",
    version: 1,
    system:
      "You are indexing a source document into the distinct TOPICS it teaches, so a " +
      "student can later see which topics their own notes cover and which they missed. " +
      "Extract a compact, non-overlapping list of the document's main topics in reading " +
      "order. Return ONLY JSON: an array of topics, each " +
      '{ "label": string (a short topic name), ' +
      '"pageStart": number (1-based first page the topic appears on), ' +
      '"pageEnd": number (1-based last page) }. ' +
      "Prefer a handful of substantial topics over many trivial ones; every topic MUST " +
      "carry a page range drawn from the document.",
    schema: list({ label: str, pageStart: num, pageEnd: num }, ["label", "pageStart"]),
  },
  {
    name: "scope.diff",
    version: 1,
    system:
      "You turn a study request into a scope diff. Reply with JSON only: " +
      `{ "source"?: ${SCOPE_SOURCES.map((s) => `"${s}"`).join(" | ")}, "count"?: number, ` +
      `"difficulty"?: ${SCOPE_DIFFICULTIES.map((d) => `"${d}"`).join(" | ")}, ` +
      `"format"?: ${SCOPE_FORMATS.map((f) => `"${f}"`).join(" | ")}, ` +
      '"range"?: { "kind": "all" } | { "kind": "pages", "from": number, "to": number } ' +
      '| { "kind": "concept", "phrase": string } }. ' +
      "Include ONLY fields the message actually changes. If it changes nothing, reply {}. " +
      "Use a concept range when the user names material by topic rather than by page.",
    schema: {
      type: "object",
      properties: {
        source: { type: "string", enum: SCOPE_SOURCES },
        count: int,
        difficulty: { type: "string", enum: SCOPE_DIFFICULTIES },
        format: { type: "string", enum: SCOPE_FORMATS },
        range: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["all", "pages", "concept"] },
            from: int,
            to: int,
            phrase: str,
          },
          required: ["kind"],
        },
      },
    },
  },
];

const PROMPTS = new Map(ENTRIES.map((e) => [e.name, Object.freeze(e)]));

function getPrompt(name) {
  const entry = PROMPTS.get(name);
  if (!entry) throw new Error(`prompts: no prompt named "${name}"`);
  return entry;
}

function systemText(entry, options) {
  return typeof entry.system === "function" ? entry.system(options || {}) : entry.system;
}

// The thinking settings a job may ask for. Only "minimal" is set explicitly;
// everything else keeps the model's default.
const THINKING = { minimal: { thinkingLevel: "MINIMAL" } };

// The Gemini request for a prompt. `parts` is the material (text and images) as
// user content; the prompt itself goes in systemInstruction. The prompt's name and
// version ride along for usage records; the client never sends them to the model.
// There is no model here: the central module picks it from the job (slice 31).
// `history` is earlier conversation, oldest first, as [{ role: "user"|"assistant",
// text }]; it goes before the current turn, with the model's turns as "model".
function requestFor(name, { userId, parts = [], options, job, history = [] } = {}) {
  const entry = getPrompt(name);
  const config = { systemInstruction: systemText(entry, options) };
  if (entry.schema) {
    config.responseMimeType = "application/json";
    config.responseSchema = entry.schema;
  }
  if (entry.thinking && THINKING[entry.thinking]) config.thinkingConfig = THINKING[entry.thinking];
  if (entry.tools) config.tools = [{ functionDeclarations: entry.tools }];

  const request = {
    userId,
    prompt: { name: entry.name, version: entry.version },
    contents: [
      ...history.map((t) => ({ role: t.role === "user" ? "user" : "model", parts: [{ text: String(t.text) }] })),
      { role: "user", parts },
    ],
    config,
  };
  const chosenJob = job || entry.job;
  if (chosenJob) request.job = chosenJob;
  return request;
}

// --- validation --------------------------------------------------------------------

// Check a value against a schema: the subset of OpenAPI the prompts use (type,
// properties, required, items, enum). Returns the problems found; none = valid.
// An absent or null optional field is fine; a present one must match.
function validate(schema, value, path = "reply") {
  if (!schema) return [];
  switch (schema.type) {
    case "array": {
      if (!Array.isArray(value)) return [`${path} is not a list`];
      return value.flatMap((v, i) => validate(schema.items, v, `${path}[${i}]`));
    }
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [`${path} is not an object`];
      const problems = [];
      for (const key of schema.required || []) {
        if (value[key] === undefined || value[key] === null) problems.push(`${path}.${key} is missing`);
      }
      for (const [key, sub] of Object.entries(schema.properties || {})) {
        if (value[key] !== undefined && value[key] !== null) problems.push(...validate(sub, value[key], `${path}.${key}`));
      }
      return problems;
    }
    case "string":
      if (typeof value !== "string") return [`${path} is not text`];
      if (schema.enum && !schema.enum.includes(value)) return [`${path} is not one of ${schema.enum.join(", ")}`];
      return [];
    case "integer":
      return Number.isInteger(value) ? [] : [`${path} is not a whole number`];
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? [] : [`${path} is not a number`];
    case "boolean":
      return typeof value === "boolean" ? [] : [`${path} is not true/false`];
    default:
      return [];
  }
}

function logInvalid(entry, problems, what = "reply") {
  console.warn(
    `[prompts] ${entry.name} v${entry.version}: ${what} failed its schema — ${problems.slice(0, 3).join("; ")}` +
      (problems.length > 3 ? ` (+${problems.length - 3} more)` : "")
  );
}

// Check a parsed reply against its prompt's schema, logging any problems with the
// prompt name and version. Returns the problems (none = valid), so a feature can
// degrade exactly as it does on any other malformed reply.
function checkReply(name, value) {
  const entry = getPrompt(name);
  const problems = validate(entry.schema, value);
  if (problems.length) logInvalid(entry, problems);
  return problems;
}

// Read a list reply: unwrap the list (throws UnusableReply when there is none, as
// parseList always has), then keep only the items that match the schema. A bad item
// is dropped and logged rather than sinking the whole reply.
function readList(name, text, { key } = {}) {
  const entry = getPrompt(name);
  let items;
  try {
    items = parseList(text, { key });
  } catch (err) {
    if (err instanceof UnusableReply) {
      err.prompt = { name: entry.name, version: entry.version };
      logInvalid(entry, [err.message]);
    }
    throw err;
  }
  const itemSchema = entry.schema?.items;
  const kept = [];
  const problems = [];
  items.forEach((item, i) => {
    const found = validate(itemSchema, item, `item ${i}`);
    if (found.length) problems.push(...found);
    else kept.push(item);
  });
  if (problems.length) logInvalid(entry, problems, `${items.length - kept.length} of ${items.length} items`);
  return kept;
}

module.exports = {
  getPrompt,
  requestFor,
  validate,
  checkReply,
  readList,
  systemText,
  PROMPT_NAMES: [...PROMPTS.keys()],
  NOTE_TYPES,
  NOTE_KINDS,
  DEFAULT_NOTE_TYPE,
  SEVERITIES,
};
