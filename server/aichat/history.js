"use strict";

// Per-board, per-user chat history (overhaul slice 28), so chat survives a reload.
// One document per (boardId, userId), keyed by the AUTHENTICATED user — history is
// never shared, and clearing it touches nobody else's. New turns are pushed with a
// negative $slice, so the cap is enforced in the same atomic write.
//
// Artifacts are stored as summaries: a reply that wrote 12 notes keeps
// { kind: "notes", count: 12 }, not the notes themselves, which live in the notes
// record. Workstream 2 reads the last turns from here as model context.

const HISTORY_CAP = 200;
// How many earlier turns go to the model with each question (slice 33).
const CONTEXT_TURNS = 10;

function summarize(message = {}) {
  const out = {
    role: message.role === "user" ? "user" : "assistant",
    text: String(message.text || ""),
  };
  if (message.source) out.source = message.source;
  // An answer is marked as one, so the model's memory can tell it from job replies.
  if (message.kind === "answer") out.kind = "answer";
  if (message.stopped) out.stopped = true;
  if (message.interrupted) out.interrupted = true;
  const a = message.artifact;
  if (a && a.kind) {
    const count =
      a.kind === "notes" ? (a.lines || []).length
        : a.kind === "review" ? (a.entries || []).length
          : Number(a.count) || 0;
    out.artifact = { kind: a.kind, count };
    // The server forgets an unanswered question on disconnect, so a saved one is closed.
    if (a.kind === "confirm") out.artifact.status = "closed";
  }
  return out;
}

// The turns the model remembers (slice 33): questions and the answers they got,
// finished or stopped. Job replies (notes, cards, reads, scope) and the requests
// that asked for them stay out, as does a question whose answer failed — they are
// actions, not conversation, and would only crowd the context.
function contextTurns(messages = [], { limit = CONTEXT_TURNS } = {}) {
  const isAnswer = (m) =>
    m && m.role === "assistant" && m.kind === "answer" && !m.interrupted && String(m.text || "").trim();
  const turns = [];
  for (let i = 0; i < messages.length - 1; i++) {
    const q = messages[i];
    const a = messages[i + 1];
    if (q?.role !== "user" || !String(q.text || "").trim() || !isAnswer(a)) continue;
    turns.push({ role: "user", text: q.text }, { role: "assistant", text: a.text });
    i++;
  }
  return turns.slice(-limit);
}

function createHistoryStore({ collection } = {}) {
  if (!collection) throw new Error("createHistoryStore: a Mongo collection is required");
  return {
    async append(boardId, userId, message) {
      const turn = { ...summarize(message), at: new Date() };
      await collection.updateOne(
        { boardId, userId },
        { $push: { messages: { $each: [turn], $slice: -HISTORY_CAP } }, $set: { updatedAt: turn.at } },
        { upsert: true }
      );
    },
    async load(boardId, userId) {
      return (await collection.findOne({ boardId, userId }))?.messages || [];
    },
    async clear(boardId, userId) {
      await collection.deleteOne({ boardId, userId });
    },
  };
}

module.exports = { createHistoryStore, summarize, contextTurns, HISTORY_CAP, CONTEXT_TURNS };
