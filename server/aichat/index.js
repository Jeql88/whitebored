"use strict";

// AI-chat responder (slice #13, D10/D11) — the "Chat" tab's brain. It answers a
// question about the board, the notes, or the uploaded documents, and stamps every
// answer with a provenance-derived, locally-verified source tag.
//
//   const responder = createChatResponder({ gemini, retrieve, documents });
//   const message = await responder.answer({ question, boardText, scope, userId,
//                                            signal, onDelta, onWaiting });
//
// PUBLIC INTERFACE
//   answer({ question, boardText, scope, userId, signal?, onDelta?, onWaiting? })
//     The answer STREAMS (overhaul slice 32): onDelta(textSoFar) is called as the
//     prose arrives, citation markers already hidden; onWaiting() when the call has
//     to wait its turn in the per-user queue; `signal` stops it. Resolves to:
//     {
//       role: "assistant",
//       text,                       // the answer prose, markers removed
//       stopped?: true,             // the user stopped it; text is what arrived
//       source: {                   // the provenance tag (see provenance.js)
//         bucket,                   // "board" | "document" | "general"
//         label,                    // "from your board" | "from [doc], p.N" | "general knowledge"
//         addableToNotes,           // board/document → true; general → false (story 19)
//         docId?, page?,            // present on a document tag (the citation, verified)
//       },
//     }
//
// SEAMS (all injected; tests fake every one — no Mongo, no model, no network):
//   - gemini     the central Gemini module (createGemini). The SINGLE model choke
//                point; this module never touches the SDK. A deferred ("working")
//                result is awaited so a throttled call still answers (story 56).
//   - retrieve   slice #12's retriever's retrieve(query, scope) -> hits[] — the
//                retrieved-document-chunk context bucket. Injected read-only.
//   - documents  a document source with get(docId) -> { filename, ... } (slice #11),
//                used only to label a verified citation with its filename.
//
// The message shape is the contract slice #14 (add-to-notes-from-chat) builds on:
// it carries provenance INTO a note line via `text` + `source`, and only adds when
// `source.addableToNotes` is true.

const { classifyProvenance } = require("./provenance");

// How many retrieved chunks to feed the model as document context. Enough to ground
// an answer or a citation without flooding the window (mirrors retrieval's top-k).
const DEFAULT_CONTEXT_K = 6;

// The answering prompt is "chat.answer" in the prompts module. The answer is prose,
// with a document citation written inline as [doc:<docId> p.<page>] (markers.js);
// "not in your material" is decided by the local provenance check, never the model.
const { requestFor } = require("../prompts");
const { parseMarkers, visibleText } = require("./markers");

function buildRequest({ userId, question, boardText, hits, history }) {
  const boardBlock = boardText && boardText.trim() ? boardText.trim() : "(empty)";
  const docBlock =
    hits.length > 0
      ? hits
          .map((h) => `[doc:${h.docId} p.${h.page}] ${h.text}`)
          .join("\n")
      : "(no documents)";
  return requestFor("chat.answer", {
    userId,
    history,
    parts: [
      { text: `BOARD context:\n${boardBlock}` },
      { text: `DOCUMENT context:\n${docBlock}` },
      { text: `Question:\n${question}` },
    ],
  });
}

function createChatResponder({ gemini, retrieve, documents } = {}) {
  if (!gemini || typeof gemini.generate !== "function") {
    throw new Error("createChatResponder: a central Gemini module is required");
  }
  if (typeof retrieve !== "function") {
    throw new Error("createChatResponder: a retrieve(query, scope) function is required");
  }

  // Build the filename lookup for the docs the retrieval surfaced, so a verified
  // citation can render "from [filename], p.N" rather than a bare id. Best-effort:
  // a missing document simply falls back to the docId in the tag.
  async function documentMetaFor(hits) {
    const map = {};
    if (!documents || typeof documents.get !== "function") return map;
    const ids = [...new Set(hits.map((h) => h.docId))];
    await Promise.all(
      ids.map(async (id) => {
        const meta = await documents.get(id).catch(() => null);
        if (meta) map[id] = meta;
      })
    );
    return map;
  }

  // The finished message for some answer text: markers lifted into a citation,
  // then the provenance check decides the tag.
  async function messageFor(raw, { boardText, hits }) {
    const { text, citation } = parseMarkers(raw);
    const docMeta = await documentMetaFor(hits);
    const source = classifyProvenance({ answer: text, citation, boardText, hits, documents: docMeta });
    return { role: "assistant", kind: "answer", text, source };
  }

  async function answer({ question, boardText = "", scope = {}, userId, history = [], signal, onDelta, onWaiting } = {}) {
    const q = typeof question === "string" ? question.trim() : "";
    if (!q) {
      throw new Error("createChatResponder.answer: a question is required");
    }

    // The retrieved-document-chunk context bucket (slice #12). Failure here must not
    // sink the whole answer — degrade to no document context rather than erroring.
    const k = Number.isFinite(scope.k) ? scope.k : DEFAULT_CONTEXT_K;
    const hits = await retrieve(q, { ...scope, k }).catch(() => []);

    let shown = "";
    const onText = (_piece, soFar) => {
      const visible = visibleText(soFar);
      if (visible === shown) return;
      shown = visible;
      if (typeof onDelta === "function") onDelta(visible);
    };

    let result;
    try {
      result = await gemini.stream(buildRequest({ userId, question: q, boardText, hits, history }), { signal, onText });
      if (result.status === "deferred") {
        if (typeof onWaiting === "function") onWaiting();
        result = await result.done;
      }
    } catch (err) {
      // Text already on screen is kept: the reply ends with what arrived.
      if (typeof err?.partialText === "string" && visibleText(err.partialText)) {
        err.partialMessage = { ...(await messageFor(err.partialText, { boardText, hits })), interrupted: true };
      }
      throw err;
    }

    // The model chose a tool (slice 34): the handler runs the job; nothing to show.
    if (result.functionCall && !result.stopped) {
      return { toolCall: { name: result.functionCall.name, args: result.functionCall.args || {} } };
    }

    const message = await messageFor(result.text, { boardText, hits });
    if (result.stopped) message.stopped = true;
    return message;
  }

  return { answer };
}

module.exports = { createChatResponder, DEFAULT_CONTEXT_K };
