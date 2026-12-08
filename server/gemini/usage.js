"use strict";

// AI usage records (overhaul slice 31). The central Gemini module writes one per
// call, so an admin can see which models answer, how often fallback kicks in, and
// how each prompt version fares.
//
//   record ::= { job, model, prompt, promptVersion, outcome, fellBack, userId, at }
//   outcome ::= "ok" | "busy" (every model at capacity) | "limit" (daily budget
//               or quota used up) | "error" | "stopped" (the user stopped a reply)
//
//   const usage = createUsageStore({ collection });
//   await usage.record(entry);
//   summarizeUsage(await usage.since(date)) -> { total, byModel, byPrompt }
//
// The collection is injected (the DB seam); records expire after RETENTION_DAYS
// through a TTL index on `at` (db.js), so this never grows without bound.

const RETENTION_DAYS = 30;

// A stopped reply was the user's choice, not a failure.
const FAILURES = ["busy", "limit", "error"];

function createUsageStore({ collection } = {}) {
  if (!collection || typeof collection.insertOne !== "function") {
    throw new Error("createUsageStore: a Mongo collection is required");
  }
  return {
    record: (entry) => collection.insertOne({ ...entry }),
    since: (date) => collection.find({ at: { $gte: date } }).toArray(),
  };
}

// Totals for the admin stats: calls per model (with how many were fallbacks and
// how many failed) and calls per prompt version, busiest first.
function summarizeUsage(records = []) {
  const byModel = new Map();
  const byPrompt = new Map();

  for (const r of records) {
    const failed = FAILURES.includes(r.outcome);

    const modelKey = r.model || "none";
    const m = byModel.get(modelKey) || { model: r.model || null, calls: 0, fellBack: 0, failed: 0 };
    m.calls += 1;
    if (r.fellBack) m.fellBack += 1;
    if (failed) m.failed += 1;
    byModel.set(modelKey, m);

    if (r.prompt) {
      const promptKey = `${r.prompt}@${r.promptVersion}`;
      const p = byPrompt.get(promptKey) || { prompt: r.prompt, version: r.promptVersion ?? null, calls: 0, failed: 0 };
      p.calls += 1;
      if (failed) p.failed += 1;
      byPrompt.set(promptKey, p);
    }
  }

  const busiest = (a, b) => b.calls - a.calls;
  return {
    total: records.length,
    byModel: [...byModel.values()].sort(busiest),
    byPrompt: [...byPrompt.values()].sort(busiest),
  };
}

module.exports = { createUsageStore, summarizeUsage, RETENTION_DAYS };
