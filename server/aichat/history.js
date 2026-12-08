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

function summarize(message = {}) {
  const out = {
    role: message.role === "user" ? "user" : "assistant",
    text: String(message.text || ""),
  };
  if (message.source) out.source = message.source;
  if (message.stopped) out.stopped = true;
  if (message.interrupted) out.interrupted = true;
  const a = message.artifact;
  if (a && a.kind) {
    const count =
      a.kind === "notes" ? (a.lines || []).length
        : a.kind === "review" ? (a.entries || []).length
          : Number(a.count) || 0;
    out.artifact = { kind: a.kind, count };
  }
  return out;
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

module.exports = { createHistoryStore, summarize, HISTORY_CAP };
