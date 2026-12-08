"use strict";

// Behaviour tests for the AI-chat responder + socket channel (slice #13, D10/D11).
// Every seam is faked: the central Gemini module is built on the slice-#1 stub (no
// network, no real model), retrieve() is a stub returning canned chunks, and the
// socket is a fake that records emits and lets a test fire the inbound event by hand
// (no real Socket.IO, per the slice constraints). We assert observable behaviour:
// the message shape a chat answer produces, that its tag is provenance-derived and
// locally verified, and the socket wiring.

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { createChatResponder } = require("./index");
const { registerChatHandlers } = require("./socketChat");
const { createGemini } = require("../gemini");
const { createGeminiStub, createFakeClock } = require("../gemini/testHarness");

// A chat answer as the model streams it (slice 32): prose, with a document citation
// written as an inline [doc:<id> p.<n>] marker. One chunk; streamed tests queue
// several with stub.enqueueStream.
function modelReply({ answer, citation }) {
  const marker = citation ? ` [doc:${citation.docId} p.${citation.page}]` : "";
  return { text: `${answer}${marker}` };
}

function makeResponder(stub, { retrieve, documents } = {}) {
  const gemini = createGemini({ client: stub, clock: createFakeClock() });
  return createChatResponder({
    gemini,
    retrieve: retrieve || (async () => []),
    documents: documents || { get: async () => null },
  });
}

// --- responder: message shape + provenance ----------------------------------------

test("a board-grounded answer produces a message tagged 'from your board'", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "Approval comes before review." }));
  const responder = makeResponder(stub);

  const msg = await responder.answer({
    question: "What is the order?",
    boardText: "Approval step then review step",
    scope: { boardId: "b1" },
    userId: "u1",
  });

  assert.equal(msg.role, "assistant");
  assert.equal(msg.text, "Approval comes before review.");
  assert.equal(msg.source.bucket, "board");
  assert.equal(msg.source.label, "from your board");
});

test("a document-cited answer verified against a retrieved chunk tags 'from [doc], p.N'", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelReply({
      answer: "Mitochondria are the powerhouse of the cell.",
      citation: { docId: "doc1", page: 3 },
    })
  );
  const retrieve = async () => [
    { docId: "doc1", boardId: "b1", page: 3, text: "Mitochondria are the powerhouse of the cell.", score: 0.9 },
  ];
  const documents = { get: async () => ({ filename: "biology.pdf" }) };
  const responder = makeResponder(stub, { retrieve, documents });

  const msg = await responder.answer({
    question: "What are mitochondria?",
    boardText: "",
    scope: { boardId: "b1" },
    userId: "u1",
  });

  assert.equal(msg.source.bucket, "document");
  assert.equal(msg.source.docId, "doc1");
  assert.equal(msg.source.page, 3);
  assert.equal(msg.source.label, "from biology.pdf, p.3");
});

test("a self-reported citation that matches no retrieved chunk is downgraded to general knowledge", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelReply({
      answer: "A fact the model claims from a document.",
      citation: { docId: "doc1", page: 99 },
    })
  );
  // The retrieved set has doc1 p.3 only — the cited p.99 does not exist.
  const retrieve = async () => [
    { docId: "doc1", boardId: "b1", page: 3, text: "unrelated chunk text", score: 0.5 },
  ];
  const responder = makeResponder(stub, {
    retrieve,
    documents: { get: async () => ({ filename: "biology.pdf" }) },
  });

  const msg = await responder.answer({
    question: "Tell me something",
    boardText: "",
    scope: { boardId: "b1" },
    userId: "u1",
  });

  assert.equal(msg.source.bucket, "general");
  assert.equal(msg.source.label, "general knowledge");
});

test("an answer grounded in neither board nor document is tagged general knowledge", async () => {
  const stub = createGeminiStub();
  stub.enqueue(
    modelReply({
      answer: "Photosynthesis converts light into sugar.",
      notInMaterial: true,
    })
  );
  const responder = makeResponder(stub);

  const msg = await responder.answer({
    question: "What is photosynthesis?",
    boardText: "Approval step then review step",
    scope: { boardId: "b1" },
    userId: "u1",
  });

  assert.equal(msg.source.bucket, "general");
});

test("the message carries the fields slice #14 needs to carry provenance into a note line", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "Approval comes before review." }));
  const responder = makeResponder(stub);

  const msg = await responder.answer({
    question: "Order?",
    boardText: "Approval step then review step",
    scope: { boardId: "b1" },
    userId: "u1",
  });

  // #14 (add-to-notes-from-chat) reads exactly these: the text and the source tag.
  assert.equal(typeof msg.text, "string");
  assert.ok(msg.source && typeof msg.source.bucket === "string");
  // board/document answers are addable; general knowledge is not (story 19).
  assert.equal(msg.source.addableToNotes, true);
});

test("a general-knowledge message is marked NOT addable to notes (story 19)", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "Some general fact.", notInMaterial: true }));
  const responder = makeResponder(stub);

  const msg = await responder.answer({
    question: "General?",
    boardText: "",
    scope: { boardId: "b1" },
    userId: "u1",
  });

  assert.equal(msg.source.bucket, "general");
  assert.equal(msg.source.addableToNotes, false);
});

// --- socket channel (the D10 AI-chat channel) -------------------------------------

// A fake socket faithful to the subset the handler uses: on() registers a handler,
// emit() records, and fire() invokes a registered handler as Socket.IO would.
function fakeSocket({ user } = {}) {
  const handlers = {};
  const emitted = [];
  const rooms = new Set();
  return {
    user,
    rooms,
    emitted,
    on(event, fn) {
      handlers[event] = fn;
    },
    emit(event, payload) {
      emitted.push({ event, payload });
    },
    async fire(event, payload) {
      if (handlers[event]) await handlers[event](payload);
    },
    join(id) {
      rooms.add(id);
    },
  };
}

test("registerChatHandlers answers an aiChatMessage and emits an aiChatReply", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "Approval comes before review." }));
  const responder = makeResponder(stub);
  const socket = fakeSocket({ user: { userId: "u1" } });
  socket.join("b1");

  registerChatHandlers(socket, {
    responder,
    canAccess: async () => true,
    boardText: async () => "Approval step then review step",
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "What is the order?" });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.ok(reply, "an aiChatReply is emitted");
  assert.equal(reply.payload.boardId, "b1");
  assert.equal(reply.payload.message.source.bucket, "board");
  assert.equal(reply.payload.message.role, "assistant");
});

test("the AI-chat channel fails closed when board access is denied", async () => {
  const stub = createGeminiStub();
  const responder = makeResponder(stub);
  const socket = fakeSocket({ user: { userId: "u1" } });
  socket.join("b1");

  registerChatHandlers(socket, {
    responder,
    canAccess: async () => false,
    boardText: async () => "",
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "hi" });

  assert.ok(
    socket.emitted.some((e) => e.event === "aiChatError"),
    "an aiChatError is emitted on denied access"
  );
  assert.ok(
    !socket.emitted.some((e) => e.event === "aiChatReply"),
    "no reply leaks for a board the user can't reach"
  );
  assert.equal(stub.calls.length, 0, "the model is never called for a denied board");
});

test("an empty or missing question is ignored (no model call)", async () => {
  const stub = createGeminiStub();
  const responder = makeResponder(stub);
  const socket = fakeSocket({ user: { userId: "u1" } });
  socket.join("b1");

  registerChatHandlers(socket, {
    responder,
    canAccess: async () => true,
    boardText: async () => "something",
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "   " });
  await socket.fire("aiChatMessage", { boardId: "b1" });

  assert.equal(stub.calls.length, 0);
  assert.ok(!socket.emitted.some((e) => e.event === "aiChatReply"));
});

// --- chat as the single surface: ask, or ask for something to be made --------

function chatSocket(user = { userId: "u1" }) {
  const handlers = new Map();
  const emitted = [];
  return {
    user,
    emitted,
    on: (e, fn) => handlers.set(e, fn),
    emit: (event, payload) => emitted.push({ event, payload }),
    fire: async (e, p) => {
      const fn = handlers.get(e);
      if (fn) await fn(p);
    },
  };
}

const stubResponder = {
  answer: async () => ({ role: "assistant", text: "an answer", source: { bucket: "general" } }),
};

test("asking for notes makes notes instead of describing them", async () => {
  let called = null;
  const stub = createGeminiStub();
  stub.enqueueFunctionCall("make_notes");
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: makeResponder(stub),
    makeNotes: async (boardId, opts) => {
      called = { boardId, opts };
      return { lines: [{ text: "a note" }, { text: "another" }] };
    },
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "generate notes from my board" });

  assert.ok(called, "the notes maker was used");
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /2 notes/);
  assert.equal(reply.payload.message.artifact.kind, "notes");
});

test("asking for flashcards makes cards", async () => {
  const stub = createGeminiStub();
  stub.enqueueFunctionCall("make_flashcards");
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: makeResponder(stub),
    makeCards: async () => ({ cards: [{ id: "c1" }, { id: "c2" }, { id: "c3" }] }),
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "make flashcards" });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /3 flashcards/);
  assert.equal(reply.payload.message.artifact.kind, "cards");
});

test("an ordinary question is answered, and makes nothing", async () => {
  let made = false;
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    makeNotes: async () => { made = true; return { lines: [] }; },
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "what is on my board?" });

  assert.equal(made, false, "a question must not rewrite the user's notes");
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.equal(reply.payload.message.text, "an answer");
});

test("a changed board is announced before the wait, an unchanged one is not", async () => {
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    needsRead: async () => true,
  });
  await socket.fire("aiChatMessage", { boardId: "b1", text: "what is here?" });
  const status = socket.emitted.find((e) => e.event === "aiChatStatus");
  assert.equal(status?.payload.status, "reading");

  const quiet = chatSocket();
  registerChatHandlers(quiet, { responder: stubResponder, needsRead: async () => false });
  await quiet.fire("aiChatMessage", { boardId: "b1", text: "what is here?" });
  assert.ok(
    !quiet.emitted.some((e) => e.event === "aiChatStatus" && e.payload.status === "reading"),
    "an unchanged board must not claim to be re-reading"
  );
});

test("without a maker wired, a tool the model calls says it can't, rather than failing", async () => {
  const stub = createGeminiStub();
  stub.enqueueFunctionCall("make_notes");
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: makeResponder(stub) });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "generate notes" });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /can't/i);
  assert.ok(!socket.emitted.some((e) => e.event === "aiChatError"));
});

test("an unknown slash command names the mistake and costs no model call", async () => {
  let answered = false;
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: { answer: async () => { answered = true; return { role: "assistant", text: "x" }; } },
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "/generat-notes" });

  assert.equal(answered, false, "a typo must not reach the model");
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /\/generat-notes/);
  assert.match(reply.payload.message.text, /generate-notes/);
});

test("/read-board reports what it found", async () => {
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    forceRead: async () => ({
      entries: [{ segments: [{ text: "Mitosis" }, { text: "Meiosis" }] }],
    }),
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "/read-board" });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /2 pieces of text/);
});

test("/read-board that fails is a read error, and stores nothing new", async () => {
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    forceRead: async () => { throw new Error("quota"); },
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "/read-board" });

  assert.equal(socket.emitted.find((e) => e.event === "aiChatError").payload.error, "read_failed");
  assert.ok(!socket.emitted.some((e) => e.event === "aiChatReply"));
});

test("generated notes ride back with the message so chat can render them", async () => {
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    makeNotes: async () => ({ lines: [{ text: "a note", kind: "key-point", sourceElementIds: ["s1"] }] }),
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "/generate-notes" });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.equal(reply.payload.message.artifact.kind, "notes");
  assert.equal(reply.payload.message.artifact.lines.length, 1);
});

test("/read-board after the client's own read failed says so instead of reporting a stale reading", async () => {
  let seen;
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    forceRead: async (_boardId, opts) => {
      seen = opts;
      if (opts.readFailed) throw new Error("the board could not be read");
      return { entries: [{ segments: [{ text: "stale" }] }] };
    },
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "/read-board", readFailed: true });

  assert.equal(seen.readFailed, true);
  assert.equal(socket.emitted.find((e) => e.event === "aiChatError").payload.error, "read_failed");
});

// With OCR gone, chat is how a user gets their board's text: the question must be
// answered from the board reading, not mistaken for a re-read or a notes request.
test("asking chat for the board's text answers from the board reading", async () => {
  let asked;
  let reread = false;
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: { answer: async (q) => { asked = q; return { role: "assistant", text: "Mitosis, Meiosis" }; } },
    boardText: async () => "Mitosis Meiosis",
    forceRead: async () => { reread = true; return { entries: [] }; },
    makeNotes: async () => { throw new Error("must not write notes"); },
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "what text is on my board?" });

  assert.equal(reread, false);
  assert.equal(asked.boardText, "Mitosis Meiosis");
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.equal(reply.payload.message.text, "Mitosis, Meiosis");
});

// --- chips: structured actions, no text parsing (slice 25) --------------------

test("the Notes chip writes notes without its request being parsed as text", async () => {
  let answered = false;
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: { answer: async () => { answered = true; return { role: "assistant", text: "x" }; } },
    makeNotes: async () => ({ lines: [{ text: "a" }, { text: "b" }] }),
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes" });

  assert.equal(answered, false);
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.equal(reply.payload.message.text, "Wrote 2 notes.");
  assert.equal(reply.payload.message.artifact.kind, "notes");
});

test("a changed board is read in the browser before notes are written", async () => {
  let made = false;
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    needsRead: async () => true,
    makeNotes: async () => { made = true; return { lines: [] }; },
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes", elements: [{ id: "e1" }] });

  assert.equal(made, false, "notes must not be written from a stale reading");
  const ask = socket.emitted.find((e) => e.event === "aiChatNeedsRead");
  assert.deepEqual(ask.payload, { boardId: "b1", action: "notes" });
});

test("once the browser has read the board, notes are written without asking again", async () => {
  let made = false;
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    needsRead: async () => true,
    makeNotes: async () => { made = true; return { lines: [{ text: "a" }] }; },
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes", read: true });

  assert.equal(made, true);
  assert.ok(!socket.emitted.some((e) => e.event === "aiChatNeedsRead"));
});

test("an unchanged board goes straight to notes", async () => {
  let made = false;
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    needsRead: async () => false,
    makeNotes: async () => { made = true; return { lines: [{ text: "a" }] }; },
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes" });

  assert.equal(made, true);
});

test("typing /generate-notes on a changed board takes the same read-first path", async () => {
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    needsRead: async () => true,
    makeNotes: async () => ({ lines: [] }),
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "/generate-notes" });

  const ask = socket.emitted.find((e) => e.event === "aiChatNeedsRead");
  assert.equal(ask?.payload.action, "notes");
});

test("the Flashcards chip makes cards", async () => {
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    makeCards: async () => ({ cards: [{ id: "c1" }, { id: "c2" }] }),
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "cards" });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /2 flashcards/);
});

test("flashcards with no notes yet say to make notes first", async () => {
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    makeCards: async () => ({ cards: [], needsNotes: true }),
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "cards" });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /notes first/i);
});

test("an action the server does not know ends the job with an error, so the chip stops spinning", async () => {
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: stubResponder });

  await socket.fire("aiChatAction", { boardId: "b1", action: "delete-board" });

  const err = socket.emitted.find((e) => e.event === "aiChatError");
  assert.equal(err?.payload.error, "failed");
});

test("a chip on a board the user cannot reach is refused", async () => {
  let made = false;
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    canAccess: async () => false,
    makeNotes: async () => { made = true; return { lines: [] }; },
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes" });

  assert.equal(made, false);
  assert.equal(socket.emitted.find((e) => e.event === "aiChatError")?.payload.error, "forbidden");
});

// --- scope (slice 26) ----------------------------------------------------------

const { defaultScope, applyDiff } = require("../scope");
const lectureDocs = [
  { docId: "d1", filename: "Lecture 3 - Cells.pdf" },
  { docId: "d2", filename: "Lecture 4.pdf" },
];

function scopeSeams(initial = defaultScope()) {
  const saved = [];
  let current = initial;
  return {
    saved,
    listDocuments: async () => lectureDocs,
    loadScope: async () => current,
    saveScope: async (_boardId, scope) => { current = scope; saved.push(scope); return scope; },
  };
}

test("typing a scope saves it, tells the selector, and says what chat now works from", async () => {
  const seams = scopeSeams();
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: stubResponder, ...seams });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "just use lecture 3" });

  assert.deepEqual(seams.saved[0].from, { board: false, docIds: ["d1"] });
  const pushed = socket.emitted.find((e) => e.event === "aiChatScope");
  assert.deepEqual(pushed.payload.scope.from, { board: false, docIds: ["d1"] });
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /Lecture 3 - Cells\.pdf/);
});

test("a scope naming a document that does not exist changes nothing and lists the real ones", async () => {
  const seams = scopeSeams();
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: stubResponder, ...seams });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "just use lecture 9" });

  assert.equal(seams.saved.length, 0);
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /lecture 9/);
  assert.match(reply.payload.message.text, /Lecture 4\.pdf/);
});

test("with the board out of scope, notes are written from the documents without reading the board", async () => {
  let asked;
  let readChecked = false;
  const seams = scopeSeams(applyDiff(defaultScope(), { from: { board: false, docIds: ["d1"] } }));
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    ...seams,
    needsRead: async () => { readChecked = true; return true; },
    loadReading: async () => unsureReading(),
    makeNotes: async (_boardId, opts) => {
      asked = opts;
      return { lines: [{ text: "Meiosis produces four gametes", origin: "document", citation: { docId: "d1", page: 2 } }] };
    },
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes", elements: [{ id: "f0" }] });

  assert.deepEqual(asked.from, { board: false, docIds: ["d1"] });
  assert.equal(readChecked, false, "the board is not read, so it is never stale");
  assert.equal(socket.emitted.some((e) => e.event === "aiChatNeedsRead"), false);
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.equal(reply.payload.message.artifact.kind, "notes", "no review card for a board that wasn't read");
  assert.match(reply.payload.message.text, /from your documents/);
});

test("notes from the board and documents say how many came from the documents", async () => {
  const seams = scopeSeams();
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    ...seams,
    makeNotes: async () => ({
      lines: [
        { text: "Mitosis has four phases", origin: "board" },
        { text: "Meiosis produces four gametes", origin: "document", citation: { docId: "d1", page: 2 } },
      ],
      documentsTruncated: true,
    }),
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes", read: true });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /Wrote 2 notes \(1 from your documents\)/);
  assert.match(reply.payload.message.text, /first pages/, "a cut-short document is owned up to");
});

test("flashcards follow the scope and say which deck they went to", async () => {
  let asked;
  const seams = scopeSeams(applyDiff(defaultScope(), { from: { board: true, docIds: ["d2"] } }));
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    ...seams,
    makeCards: async (_boardId, opts) => {
      asked = opts;
      return { cards: [{}, {}, {}], counts: { notes: 2, document: 1 } };
    },
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "cards" });

  assert.deepEqual(asked.from, { board: true, docIds: ["d2"] });
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /3 flashcards \(1 from your documents\)/);
});

test("answers search only the documents in scope", async () => {
  let asked;
  const seams = scopeSeams(applyDiff(defaultScope(), { from: { board: true, docIds: ["d2"] } }));
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: { answer: async (q) => { asked = q; return { role: "assistant", text: "ok" }; } },
    ...seams,
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "what is meiosis?" });

  assert.deepEqual(asked.scope, { boardId: "b1", docIds: ["d2"] });
});

// --- the review card (slice 27) -------------------------------------------------

function readingSeams(reading) {
  const saved = [];
  let current = reading;
  return {
    saved,
    loadReading: async () => current,
    saveReading: async (_boardId, next) => { current = next; saved.push(next); },
  };
}

const unsureReading = () => ({
  phase: "transcription",
  hasUnclear: true,
  entries: [
    { cropId: "c1", segments: [{ text: "Mitosis has", uncertain: false }, { text: "[unclear]", uncertain: true }] },
    { cropId: "c2", segments: [{ text: "Meiosis", uncertain: false }] },
  ],
});

test("a notes job on a reading with unsure words asks for review and writes nothing yet", async () => {
  let made = false;
  const seams = readingSeams(unsureReading());
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    ...seams,
    makeNotes: async () => { made = true; return { lines: [] }; },
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes" });

  assert.equal(made, false, "notes must not be built from words the user has not seen");
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.equal(reply.payload.message.artifact.kind, "review");
  assert.deepEqual(reply.payload.message.artifact.entries.map((e) => e.cropId), ["c1"]);
  assert.match(reply.payload.message.text, /1 word/);
});

test("confirming the review applies the corrections, then writes notes from them", async () => {
  let notesFrom;
  const seams = readingSeams(unsureReading());
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    ...seams,
    makeNotes: async () => { notesFrom = await seams.loadReading(); return { lines: [{ text: "a" }] }; },
  });

  await socket.fire("aiChatReview", {
    boardId: "b1",
    decision: "confirm",
    corrections: [{ cropId: "c1", index: 1, text: "four phases" }],
  });

  assert.equal(seams.saved.length, 1);
  assert.equal(seams.saved[0].reviewed, true);
  assert.equal(notesFrom.entries[0].segments[1].text, "four phases");
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.equal(reply.payload.message.artifact.kind, "notes");
});

test("cancelling the review writes nothing", async () => {
  let made = false;
  const seams = readingSeams(unsureReading());
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    ...seams,
    makeNotes: async () => { made = true; return { lines: [] }; },
  });

  await socket.fire("aiChatReview", { boardId: "b1", decision: "cancel" });

  assert.equal(made, false);
  assert.equal(seams.saved.length, 0);
  const reply = socket.emitted.find((e) => e.event === "aiChatReply");
  assert.match(reply.payload.message.text, /nothing/i);
});

test("a clean reading goes straight to notes with no review", async () => {
  let made = false;
  const clean = { ...unsureReading(), entries: [unsureReading().entries[1]] };
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    ...readingSeams(clean),
    makeNotes: async () => { made = true; return { lines: [{ text: "a" }] }; },
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes" });

  assert.equal(made, true);
  assert.ok(!socket.emitted.some((e) => e.event === "aiChatReply" && e.payload.message.artifact?.kind === "review"));
});

test("a correction that does not match the reading is refused and writes nothing", async () => {
  let made = false;
  const seams = readingSeams(unsureReading());
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: stubResponder,
    ...seams,
    makeNotes: async () => { made = true; return { lines: [] }; },
  });

  await socket.fire("aiChatReview", { boardId: "b1", decision: "confirm", corrections: [{ cropId: "zz", index: 0, text: "x" }] });

  assert.equal(made, false);
  assert.equal(seams.saved.length, 0);
  assert.ok(socket.emitted.some((e) => e.event === "aiChatError"));
});

// --- chat history (slice 28) ------------------------------------------------------

const { summarize } = require("./history");

// Faithful to the real store: it keeps the same summary of each turn.
function fakeHistory() {
  const rows = new Map(); // "board|user" -> messages
  const key = (b, u) => `${b}|${u}`;
  return {
    rows,
    append: async (b, u, m) => { rows.set(key(b, u), [...(rows.get(key(b, u)) || []), summarize(m)]); },
    load: async (b, u) => rows.get(key(b, u)) || [],
    clear: async (b, u) => { rows.delete(key(b, u)); },
  };
}

test("each turn is saved as it is sent and as its reply arrives", async () => {
  const history = fakeHistory();
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, { responder: stubResponder, history });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "what is here?" });

  const saved = await history.load("b1", "u1");
  assert.deepEqual(saved.map((m) => [m.role, m.text]), [["user", "what is here?"], ["assistant", "an answer"]]);
});

test("a chip is saved under its label, with the job's reply", async () => {
  const history = fakeHistory();
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, {
    responder: stubResponder,
    history,
    makeNotes: async () => ({ lines: [{ text: "a" }] }),
  });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes" });

  const saved = await history.load("b1", "u1");
  assert.equal(saved[0].text, "Write notes");
  assert.deepEqual(saved[1].artifact, { kind: "notes", count: 1 });
});

test("asking for history returns only the caller's own", async () => {
  const history = fakeHistory();
  await history.append("b1", "u1", { role: "user", text: "mine" });
  await history.append("b1", "u2", { role: "user", text: "theirs" });
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, { responder: stubResponder, history });

  await socket.fire("aiChatHistory", { boardId: "b1" });

  const sent = socket.emitted.find((e) => e.event === "aiChatHistory");
  assert.deepEqual(sent.payload.messages.map((m) => m.text), ["mine"]);
});

test("Clear chat empties only the caller's history", async () => {
  const history = fakeHistory();
  await history.append("b1", "u1", { role: "user", text: "mine" });
  await history.append("b1", "u2", { role: "user", text: "theirs" });
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, { responder: stubResponder, history });

  await socket.fire("aiChatClear", { boardId: "b1" });

  assert.deepEqual(await history.load("b1", "u1"), []);
  assert.equal((await history.load("b1", "u2")).length, 1);
  assert.ok(socket.emitted.some((e) => e.event === "aiChatCleared"));
});

test("a guest's chat is never saved", async () => {
  const history = fakeHistory();
  const socket = chatSocket({ userId: "guest-1", isGuest: true });
  registerChatHandlers(socket, { responder: stubResponder, history });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "hi" });

  assert.equal(history.rows.size, 0);
});

test("history is not served for a board the user cannot reach", async () => {
  const history = fakeHistory();
  await history.append("b1", "u1", { role: "user", text: "mine" });
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, { responder: stubResponder, history, canAccess: async () => false });

  await socket.fire("aiChatHistory", { boardId: "b1" });

  assert.ok(!socket.emitted.some((e) => e.event === "aiChatHistory"));
});

// --- streaming and Stop (slice 32) ---------------------------------------------------

test("a cited answer is shown without its marker, and the marker becomes the citation", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["Mitochondria make ATP [doc:", "doc1 p.3]", " for the cell."]);
  const retrieve = async () => [{ docId: "doc1", boardId: "b1", page: 3, text: "Mitochondria make ATP for the cell.", score: 0.9 }];
  const responder = makeResponder(stub, { retrieve, documents: { get: async () => ({ filename: "bio.pdf" }) } });

  const shown = [];
  const msg = await responder.answer({
    question: "What do mitochondria do?",
    boardText: "",
    scope: { boardId: "b1" },
    userId: "u1",
    onDelta: (text) => shown.push(text),
  });

  assert.equal(msg.text, "Mitochondria make ATP for the cell.");
  assert.equal(msg.source.bucket, "document");
  assert.equal(msg.source.page, 3);
  for (const text of shown) assert.ok(!text.includes("[doc"), `no marker while streaming: ${text}`);
  assert.equal(shown.at(-1), "Mitochondria make ATP for the cell.");
});

function streamingSocket({ stopOnDelta = false } = {}) {
  const handlers = new Map();
  const emitted = [];
  const socket = {
    user: { userId: "u1" },
    emitted,
    on: (e, fn) => handlers.set(e, fn),
    emit: (event, payload) => {
      emitted.push({ event, payload });
      // The user presses Stop as soon as the first words appear.
      if (stopOnDelta && event === "aiChatDelta" && !socket.stopped) {
        socket.stopped = true;
        handlers.get("aiChatStop")?.({ boardId: payload.boardId });
      }
    },
    fire: async (e, p) => {
      const fn = handlers.get(e);
      if (fn) await fn(p);
    },
  };
  return socket;
}

test("a streamed answer emits its text in order, then the finished reply with its tag", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["Approval ", "comes before ", "review."]);
  const socket = streamingSocket();
  registerChatHandlers(socket, {
    responder: makeResponder(stub),
    boardText: async () => "Approval step then review step",
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "What is the order?" });

  const deltas = socket.emitted.filter((e) => e.event === "aiChatDelta").map((e) => e.payload.text);
  assert.deepEqual(deltas, ["Approval", "Approval comes before", "Approval comes before review."]);
  const events = socket.emitted.map((e) => e.event).filter((e) => e === "aiChatDelta" || e === "aiChatReply");
  assert.equal(events.at(-1), "aiChatReply", "the reply comes after every delta");
  const reply = socket.emitted.find((e) => e.event === "aiChatReply").payload.message;
  assert.equal(reply.text, "Approval comes before review.");
  assert.equal(reply.source.bucket, "board");
  assert.equal(reply.stopped, undefined);
});

test("Stop keeps the text so far, marks it stopped, and saves it to history", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["Approval comes ", "before ", "review."]);
  const history = fakeHistory();
  const socket = streamingSocket({ stopOnDelta: true });
  registerChatHandlers(socket, {
    responder: makeResponder(stub),
    boardText: async () => "Approval step then review step",
    history,
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "What is the order?" });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply").payload.message;
  assert.equal(reply.stopped, true);
  assert.equal(reply.text, "Approval comes");
  const saved = await history.load("b1", "u1");
  assert.equal(saved.at(-1).stopped, true);
  assert.equal(saved.at(-1).text, "Approval comes");
});

test("a reply that fails part-way keeps what arrived and reports the error", async () => {
  const stub = createGeminiStub();
  stub.enqueueStream(["Approval comes ", "before"], { failAfter: 1, error: new Error("connection reset") });
  const socket = streamingSocket();
  registerChatHandlers(socket, {
    responder: makeResponder(stub),
    boardText: async () => "Approval step then review step",
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "What is the order?" });

  const reply = socket.emitted.find((e) => e.event === "aiChatReply").payload.message;
  assert.equal(reply.text, "Approval comes");
  assert.equal(reply.interrupted, true);
  assert.ok(socket.emitted.some((e) => e.event === "aiChatError"));
});

test("Stop for a board with nothing streaming does nothing", async () => {
  const socket = streamingSocket();
  registerChatHandlers(socket, { responder: stubResponder });

  await socket.fire("aiChatStop", { boardId: "b1" });

  assert.deepEqual(socket.emitted, []);
});

// --- conversation memory (slice 33) --------------------------------------------------

// The earlier turns the model was sent: every content entry before the current question.
const priorTurns = (request) =>
  request.contents.slice(0, -1).map((c) => [c.role, c.parts.map((p) => p.text).join("")]);

test("a follow-up question is sent with the earlier question and answer", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "First approval, then review." }));
  stub.enqueue(modelReply({ answer: "Review checks the approved draft." }));
  const history = fakeHistory();
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, { responder: makeResponder(stub), history, boardText: async () => "approval, review" });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "What is the order?" });
  await socket.fire("aiChatMessage", { boardId: "b1", text: "Explain the second point more" });

  const second = stub.calls[1];
  assert.deepEqual(priorTurns(second), [
    ["user", "What is the order?"],
    ["model", "First approval, then review."],
  ]);
  // The board and the question still travel in the current turn.
  const current = second.contents.at(-1).parts.map((p) => p.text).join("\n");
  assert.match(current, /approval, review/);
  assert.match(current, /Explain the second point more/);
});

test("only the last ten turns are sent", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "ok" }));
  const history = fakeHistory();
  for (let i = 1; i <= 8; i++) {
    await history.append("b1", "u1", { role: "user", text: `q${i}` });
    await history.append("b1", "u1", { role: "assistant", text: `a${i}`, kind: "answer" });
  }
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, { responder: makeResponder(stub), history });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "and now?" });

  const turns = priorTurns(stub.calls[0]);
  assert.equal(turns.length, 10);
  assert.deepEqual(turns[0], ["user", "q4"]);
  assert.deepEqual(turns.at(-1), ["model", "a8"]);
});

test("job turns and failed turns stay out of what the model remembers", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "ok" }));
  const history = fakeHistory();
  const say = (role, text, extra = {}) => history.append("b1", "u1", { role, text, ...extra });
  await say("user", "What is mitosis?");
  await say("assistant", "Cell division.", { kind: "answer" });
  await say("user", "Write notes"); // a chip
  await say("assistant", "Wrote 4 notes.", { artifact: { kind: "notes", lines: [1, 2, 3, 4] } });
  await say("user", "/read-board");
  await say("assistant", "I read your board and found 3 pieces of text.");
  await say("user", "What about meiosis?"); // its answer failed outright: nothing saved
  await say("user", "Why does it matter?");
  await say("assistant", "Because it", { kind: "answer", interrupted: true });
  await say("user", "Say more about division");
  await say("assistant", "Division splits", { kind: "answer", stopped: true });
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, { responder: makeResponder(stub), history });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "and now?" });

  assert.deepEqual(priorTurns(stub.calls[0]), [
    ["user", "What is mitosis?"],
    ["model", "Cell division."],
    ["user", "Say more about division"],
    ["model", "Division splits"],
  ]);
});

test("only the caller's own turns are sent", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "ok" }));
  const history = fakeHistory();
  await history.append("b1", "u2", { role: "user", text: "their secret question" });
  await history.append("b1", "u2", { role: "assistant", text: "their answer", kind: "answer" });
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, { responder: makeResponder(stub), history });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "hello?" });

  assert.deepEqual(priorTurns(stub.calls[0]), []);
});

test("after Clear chat no earlier turns are sent", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "First." }));
  stub.enqueue(modelReply({ answer: "Second." }));
  const history = fakeHistory();
  const socket = chatSocket({ userId: "u1" });
  registerChatHandlers(socket, { responder: makeResponder(stub), history });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "one" });
  await socket.fire("aiChatClear", { boardId: "b1" });
  await socket.fire("aiChatMessage", { boardId: "b1", text: "two" });

  assert.deepEqual(priorTurns(stub.calls[1]), []);
});

// --- function calling (slice 34) ----------------------------------------------------

const jobSeams = (calls) => ({
  makeNotes: async (boardId, opts) => {
    calls.push("notes");
    return { lines: [{ text: "a note" }] };
  },
  makeCards: async () => {
    calls.push("cards");
    return { cards: [{ id: "c1" }] };
  },
  forceRead: async () => {
    calls.push("read");
    return { entries: [{ segments: [{ text: "mitosis" }] }] };
  },
});

test("the model is offered the four tools with every typed question", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "ok" }));
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: makeResponder(stub) });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "hello" });

  const names = stub.calls[0].config.tools.flatMap((t) => t.functionDeclarations.map((f) => f.name));
  assert.deepEqual(names.sort(), ["make_flashcards", "make_notes", "open_practice", "read_board"]);
});

test("\"Turn this into study notes\" makes notes, showing the Notes chip's working state", async () => {
  const stub = createGeminiStub();
  stub.enqueueFunctionCall("make_notes");
  const calls = [];
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: makeResponder(stub), ...jobSeams(calls) });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "Turn this into study notes" });

  assert.deepEqual(calls, ["notes"]);
  const status = socket.emitted.find((e) => e.event === "aiChatStatus" && e.payload.job);
  assert.equal(status.payload.job, "notes");
  const reply = socket.emitted.find((e) => e.event === "aiChatReply").payload.message;
  assert.equal(reply.artifact.kind, "notes");
});

test("\"quiz me on this\" makes flashcards, showing the Flashcards chip's working state", async () => {
  const stub = createGeminiStub();
  stub.enqueueFunctionCall("make_flashcards");
  const calls = [];
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: makeResponder(stub), ...jobSeams(calls) });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "quiz me on this" });

  assert.deepEqual(calls, ["cards"]);
  assert.equal(socket.emitted.find((e) => e.event === "aiChatStatus" && e.payload.job).payload.job, "cards");
});

test("\"have another look at my board\" has the browser re-read it, then reports", async () => {
  const stub = createGeminiStub();
  stub.enqueueFunctionCall("read_board");
  const calls = [];
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: makeResponder(stub), ...jobSeams(calls) });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "have another look at my board" });

  // Ink is rasterized in the browser, so the server asks it to read.
  const ask = socket.emitted.find((e) => e.event === "aiChatNeedsRead");
  assert.deepEqual(ask.payload, { boardId: "b1", action: "read" });
  assert.deepEqual(calls, []);

  // The browser reads, then sends the same job back.
  await socket.fire("aiChatAction", { boardId: "b1", action: "read", read: true });
  assert.deepEqual(calls, ["read"]);
  const reply = socket.emitted.find((e) => e.event === "aiChatReply").payload.message;
  assert.match(reply.text, /found 1 pieces? of text/);
  assert.equal(stub.calls.length, 1, "the report costs no second model call");
});

test("\"I want to practise\" opens the study page", async () => {
  const stub = createGeminiStub();
  stub.enqueueFunctionCall("open_practice");
  const calls = [];
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: makeResponder(stub), ...jobSeams(calls) });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "I want to practise" });

  const nav = socket.emitted.find((e) => e.event === "aiChatNavigate");
  assert.deepEqual(nav.payload, { boardId: "b1", to: "study" });
  assert.ok(socket.emitted.some((e) => e.event === "aiChatReply"), "the request ends, so chat is not left waiting");
  assert.deepEqual(calls, []);
});

test("\"What do my notes say about X?\" is answered and regenerates nothing", async () => {
  const stub = createGeminiStub();
  stub.enqueue(modelReply({ answer: "They say mitosis has four phases." }));
  const calls = [];
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: makeResponder(stub), ...jobSeams(calls) });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "What do my notes say about mitosis?" });

  assert.deepEqual(calls, []);
  const reply = socket.emitted.find((e) => e.event === "aiChatReply").payload.message;
  assert.equal(reply.text, "They say mitosis has four phases.");
});

test("notes asked for in prose still go through the review card when words are unclear", async () => {
  const stub = createGeminiStub();
  stub.enqueueFunctionCall("make_notes");
  const calls = [];
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: makeResponder(stub),
    ...jobSeams(calls),
    ...readingSeams(unsureReading()),
  });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "write my notes please" });

  assert.deepEqual(calls, [], "nothing is written before the review");
  const reply = socket.emitted.find((e) => e.event === "aiChatReply").payload.message;
  assert.equal(reply.artifact.kind, "review");
});

test("chips and slash commands make no model call", async () => {
  const stub = createGeminiStub();
  const calls = [];
  const socket = chatSocket();
  registerChatHandlers(socket, { responder: makeResponder(stub), ...jobSeams(calls) });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes" });
  await socket.fire("aiChatAction", { boardId: "b1", action: "cards" });
  await socket.fire("aiChatMessage", { boardId: "b1", text: "/generate-notes" });
  await socket.fire("aiChatMessage", { boardId: "b1", text: "/generate-flashcards" });
  await socket.fire("aiChatMessage", { boardId: "b1", text: "/read-board" });
  await socket.fire("aiChatMessage", { boardId: "b1", text: "/nonsense" });

  assert.equal(stub.calls.length, 0);
  assert.deepEqual(calls, ["notes", "cards", "notes", "cards", "read"]);
});


// --- the replace guard (slice 35) ---------------------------------------------------

function guardSetup({ existing = 14, reading = null } = {}) {
  const stub = createGeminiStub();
  const calls = [];
  const socket = chatSocket();
  registerChatHandlers(socket, {
    responder: makeResponder(stub),
    ...jobSeams(calls),
    ...(reading ? readingSeams(reading) : {}),
    countNotes: async () => existing,
  });
  return { stub, calls, socket };
}

const replies = (socket) => socket.emitted.filter((e) => e.event === "aiChatReply").map((e) => e.payload.message);

test("a model-called make_notes on a board with notes asks first, stating the count", async () => {
  const { stub, calls, socket } = guardSetup({ existing: 14 });
  stub.enqueueFunctionCall("make_notes");

  await socket.fire("aiChatMessage", { boardId: "b1", text: "turn this into notes" });

  assert.deepEqual(calls, [], "nothing is replaced before the user says yes");
  const ask = replies(socket).at(-1);
  assert.match(ask.text, /Replace your 14 notes\?/);
  assert.deepEqual(ask.artifact, { kind: "confirm", action: "notes", count: 14 });
});

test("Yes to the replace question writes the notes", async () => {
  const { stub, calls, socket } = guardSetup({ existing: 14 });
  stub.enqueueFunctionCall("make_notes");
  await socket.fire("aiChatMessage", { boardId: "b1", text: "turn this into notes" });

  await socket.fire("aiChatConfirm", { boardId: "b1", decision: "yes" });

  assert.deepEqual(calls, ["notes"]);
  assert.equal(replies(socket).at(-1).artifact.kind, "notes");
  assert.equal(stub.calls.length, 1, "Yes costs no second model call");
});

test("Yes still goes through the review card when words are unclear", async () => {
  const { stub, calls, socket } = guardSetup({ existing: 3, reading: unsureReading() });
  stub.enqueueFunctionCall("make_notes");
  await socket.fire("aiChatMessage", { boardId: "b1", text: "turn this into notes" });

  await socket.fire("aiChatConfirm", { boardId: "b1", decision: "yes" });

  assert.deepEqual(calls, []);
  assert.equal(replies(socket).at(-1).artifact.kind, "review");
});

test("No to the replace question changes nothing", async () => {
  const { stub, calls, socket } = guardSetup({ existing: 14 });
  stub.enqueueFunctionCall("make_notes");
  await socket.fire("aiChatMessage", { boardId: "b1", text: "turn this into notes" });

  await socket.fire("aiChatConfirm", { boardId: "b1", decision: "no" });

  assert.deepEqual(calls, []);
  assert.match(replies(socket).at(-1).text, /unchanged/i);
});

test("a Yes nobody was asked for does nothing", async () => {
  const { calls, socket } = guardSetup({ existing: 14 });

  await socket.fire("aiChatConfirm", { boardId: "b1", decision: "yes" });

  assert.deepEqual(calls, []);
  assert.deepEqual(replies(socket), []);
});

test("on a board with no notes, the model's make_notes runs without asking", async () => {
  const { stub, calls, socket } = guardSetup({ existing: 0 });
  stub.enqueueFunctionCall("make_notes");

  await socket.fire("aiChatMessage", { boardId: "b1", text: "turn this into notes" });

  assert.deepEqual(calls, ["notes"]);
  assert.ok(!replies(socket).some((m) => m.artifact?.kind === "confirm"));
});

test("the Notes chip and /generate-notes never ask", async () => {
  const { calls, socket } = guardSetup({ existing: 14 });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes" });
  await socket.fire("aiChatMessage", { boardId: "b1", text: "/generate-notes" });

  assert.deepEqual(calls, ["notes", "notes"]);
  assert.ok(!replies(socket).some((m) => m.artifact?.kind === "confirm"));
});

// --- typed errors (slice 36) ---------------------------------------------------------

const { WRITE_ORDER } = require("../gemini/models");

const errorOf = (socket) => socket.emitted.find((e) => e.event === "aiChatError")?.payload;

function erroringSetup(geminiOpts = {}, seams = {}) {
  const stub = createGeminiStub();
  const clock = createFakeClock();
  const gemini = createGemini({ client: stub, clock, ...geminiOpts });
  const responder = createChatResponder({ gemini, retrieve: async () => [], documents: { get: async () => null } });
  const socket = chatSocket();
  registerChatHandlers(socket, { responder, ...seams });
  return { stub, clock, socket };
}

test("a used-up daily budget says so, with when it resets", async () => {
  const { stub, socket } = erroringSetup({ daily: { max: 1 } });
  stub.enqueue(modelReply({ answer: "first" }));
  await socket.fire("aiChatMessage", { boardId: "b1", text: "one" });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "two" });

  const err = errorOf(socket);
  assert.equal(err.error, "limit");
  assert.ok(!Number.isNaN(Date.parse(err.resetsAt)), "a reset time the browser can show");
});

test("every model at capacity says all models are busy", async () => {
  const { stub, socket } = erroringSetup();
  for (let i = 0; i < WRITE_ORDER.length; i++) {
    stub.enqueueError(Object.assign(new Error("high demand"), { status: 503 }));
  }

  await socket.fire("aiChatMessage", { boardId: "b1", text: "hello" });

  assert.equal(errorOf(socket).error, "busy");
});

test("a failed board read says the read failed", async () => {
  const { socket } = erroringSetup({}, { forceRead: async () => { throw new Error("vision down"); } });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "/read-board" });

  assert.equal(errorOf(socket).error, "read_failed");
  assert.ok(!socket.emitted.some((e) => e.event === "aiChatReply"));
});

test("refused access says so", async () => {
  const { socket } = erroringSetup({}, { canAccess: async () => false });

  await socket.fire("aiChatMessage", { boardId: "b1", text: "hello" });

  assert.equal(errorOf(socket).error, "forbidden");
});

test("anything else is something went wrong", async () => {
  const { socket } = erroringSetup({}, { makeNotes: async () => { throw new Error("db down"); } });

  await socket.fire("aiChatAction", { boardId: "b1", action: "notes" });

  assert.equal(errorOf(socket).error, "failed");
});

test("a question waiting its turn shows the working state, then is answered", async () => {
  const { stub, clock, socket } = erroringSetup({ perUser: { windowMs: 1000, max: 1 } });
  stub.enqueue(modelReply({ answer: "first" }));
  stub.enqueue(modelReply({ answer: "second" }));
  await socket.fire("aiChatMessage", { boardId: "b1", text: "one" });

  const waiting = socket.fire("aiChatMessage", { boardId: "b1", text: "two" });
  await new Promise((r) => setImmediate(r));
  const status = socket.emitted.find((e) => e.event === "aiChatStatus" && e.payload.status === "working");
  assert.ok(status, "the queued question shows it is being worked on");
  await clock.tick(1000);
  await waiting;

  assert.equal(socket.emitted.filter((e) => e.event === "aiChatReply").at(-1).payload.message.text, "second");
});
