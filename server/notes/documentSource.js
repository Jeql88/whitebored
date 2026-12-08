"use strict";

// The document pages a notes run reads (overhaul slice 46), and the grounding
// haystack for lines drawn from them.
//
//   const source = documentSource(documents, { budget });
//   source.text               the pages as sent to the model, each tagged
//                             "[docId=<id> page=<n>]" so a line can cite it
//   source.has(docId, page)   was this page sent?
//   source.pageText(docId, page)
//   source.truncated          true when pages were left out to fit the budget
//
// `documents` is [{ docId, filename, pages: [{ page, text }] }], the document
// store's record shape. A line citing a page is checked against THAT page's text,
// the document equivalent of checking a board line against the transcription. A
// page that was never sent can't be cited, so a line citing one is dropped.
//
// The budget keeps one notes call within reason on a long PDF. It is shared evenly
// between the documents, so one long document can't crowd out the others; pages
// are taken in order, so a cut document loses its end, not its start.

const DEFAULT_BUDGET_CHARS = 60000;

function documentSource(documents, { budget = DEFAULT_BUDGET_CHARS } = {}) {
  const docs = (Array.isArray(documents) ? documents : []).filter((d) => d && d.docId);
  const pages = new Map(); // "docId#page" -> text
  const blocks = [];
  let truncated = false;

  const share = docs.length ? Math.floor(budget / docs.length) : 0;
  for (const doc of docs) {
    let used = 0;
    for (const p of Array.isArray(doc.pages) ? doc.pages : []) {
      const text = typeof p?.text === "string" ? p.text.trim() : "";
      if (!text || !Number.isInteger(p.page)) continue;
      if (used + text.length > share) {
        truncated = true;
        break;
      }
      used += text.length;
      pages.set(`${doc.docId}#${p.page}`, text);
      const name = doc.filename ? ` (${doc.filename})` : "";
      blocks.push(`[docId=${doc.docId} page=${p.page}]${name}\n${text}`);
    }
  }

  return {
    text: blocks.join("\n\n"),
    truncated,
    empty: pages.size === 0,
    has: (docId, page) => pages.has(`${docId}#${page}`),
    pageText: (docId, page) => pages.get(`${docId}#${page}`) || "",
  };
}

module.exports = { documentSource, DEFAULT_BUDGET_CHARS };
