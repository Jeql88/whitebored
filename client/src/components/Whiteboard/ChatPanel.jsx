import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import TranscriptionReview from "./TranscriptionReview";
import { errorMessage } from "./chatErrors";
import { Send, Square, Plus, NotebookPen, Layers, GraduationCap, ArrowRight } from "lucide-react";

// The AI "Chat" tab (slice #13, D10/D11) — a NEW panel, distinct from the human
// "Room" chat (that stays the floating box, renamed). It answers questions about the
// board, notes, and documents, and shows every answer with its PROVENANCE tag.
//
// This is a thin, prop-driven shell (same seam as Flashcards): the caller
// owns the socket and the message list and injects them + callbacks as props. No live
// socket, no model here — so the component is drivable from a test with fakes.
//
// The provenance tag is derived + locally verified on the SERVER (see server/aichat);
// the panel only renders what the message carries. The general-knowledge tag is
// visually distinct (story 18) so an untraceable fact can't pass for board/document
// content. "Add to notes" (story 19) appears only on answers whose source is addable
// (board/document) — never on general knowledge.
//
// Props (the seam):
//   messages       [{ role: "user"|"assistant", text, source? }]  the transcript
//                  source ::= { bucket: "board"|"document"|"general", label,
//                               addableToNotes, docId?, page? }
//   onSend         (text) => void      send a question
//   onAddToNotes   (message) => void   add a board/document answer to the notes (slice #14)
//   pending        boolean — an answer is in flight (working state, story 56)
//   onNotes / onFlashcards / onPractise   the chips — call the job directly, no text
//   job            "notes" | "cards" | null — the chip job running now
//   onOpenNotes    () => void   a notes reply's "Open in Notes" action
//   variant        "docked" | "sheet"  responsive chrome (D22)
//   onClose        optional; sheet dismiss
//   streamingText  string | null — the answer as it streams in (slice 32); null when
//                  nothing is streaming. Kept after Stop until the stopped reply lands.
//   onStop         () => void — stop the answer streaming now
//   onConfirm      (messageIndex, "yes"|"no") — answer a replace question (slice 35)
//   onRetry        (messageIndex) — resend the request an error message failed (slice 36)
//   statusText     what a pending request is doing ("Waiting for the AI…")

// The chips. Each names its job outright, so tapping one is never parsed as a
// question. Practise is not an AI job — it opens the study page — but it is still
// held while a job runs, so nothing changes under a job that is writing.
const CHIPS = [
  { id: "notes", label: "Notes", working: "Writing notes…", Icon: NotebookPen, prop: "onNotes" },
  { id: "cards", label: "Flashcards", working: "Making flashcards…", Icon: Layers, prop: "onFlashcards" },
  { id: "practise", label: "Practise", Icon: GraduationCap, prop: "onPractise" },
];

// Per-bucket tag styling. The general bucket is deliberately set apart (amber/warn)
// so untraceable facts read differently from grounded (brand) ones (story 18/D11).
const TAG_CLASS = {
  board:
    "bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-300 border border-brand-200/60",
  document:
    "bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-300 border border-brand-200/60",
  general:
    "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 border border-amber-300/60",
};

function ProvenanceTag({ source }) {
  if (!source || !source.label) return null;
  const cls = TAG_CLASS[source.bucket] || TAG_CLASS.general;
  return (
    <span
      data-bucket={source.bucket}
      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${cls}`}
    >
      {source.label}
    </span>
  );
}

ProvenanceTag.propTypes = {
  source: PropTypes.shape({
    bucket: PropTypes.string,
    label: PropTypes.string,
  }),
};

export default function ChatPanel({
  messages = [],
  onSend,
  onAddToNotes,
  pending = false,
  variant = "docked",
  onClose,
  onNotes,
  onFlashcards,
  onPractise,
  job = null,
  onOpenNotes,
  scopeControl = null,
  onReviewConfirm,
  onReviewCancel,
  onClear,
  streamingText = null,
  onStop,
  onConfirm,
  onRetry,
  statusText = null,
}) {
  const chipHandlers = { onNotes, onFlashcards, onPractise };
  const busy = Boolean(job) || pending;
  // Stop belongs to a reply that is streaming, and only while it still is.
  const streaming = pending && typeof streamingText === "string";
  const [input, setInput] = useState("");
  const endRef = useRef(null);
  const isSheet = variant === "sheet";
  // "embedded" = rendered inside another panel's chrome (the study sidebar), so
  // this panel contributes CONTENT only: full width, no border, no own surface.
  const isEmbedded = variant === "embedded";

  useEffect(() => {
    // Guard the call itself, not just the ref — jsdom (tests) has no scrollIntoView.
    endRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages, pending, streamingText]);

  const send = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    onSend?.(text);
    setInput("");
  };

  return (
    <aside
      aria-label="AI Chat"
      data-variant={variant}
      className={
        isSheet
          ? "fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col border-l border-[var(--surface-border)] bg-[var(--surface-card)] shadow-xl"
          : isEmbedded
            ? "flex h-full w-full flex-col bg-transparent"
            : "flex h-full w-80 flex-col border-l border-[var(--surface-border)] bg-[var(--surface-card)]"
      }
    >
      <header className="flex items-center justify-between border-b border-[var(--surface-border)] px-4 py-2.5">
        <h2 className="text-sm font-semibold text-[var(--surface-text)]">Chat</h2>
        {onClear && messages.length > 0 && (
          <button
            type="button"
            onClick={() => onClear()}
            className="ml-auto mr-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--surface-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--surface-text)]"
          >
            Clear chat
          </button>
        )}
        {onClose && (
          <button
            type="button"
            aria-label="Close chat"
            onClick={onClose}
            className="rounded p-1 text-[var(--surface-muted)] hover:text-[var(--surface-text)]"
          >
            ✕
          </button>
        )}
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {messages.length === 0 && !pending && (
          <p className="text-xs text-[var(--surface-muted)]">
            Ask about your board, notes, or documents. Every answer is tagged with
            where it came from.
          </p>
        )}

        {messages.map((msg, i) => {
          const isUser = msg.role === "user";
          const addable = !isUser && msg.source && msg.source.addableToNotes;
          return (
            <div
              key={i}
              className={`flex ${isUser ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
                  isUser
                    ? "bg-brand-600 text-white"
                    : "bg-[var(--surface-bg)] text-[var(--surface-text)]"
                }`}
              >
                {msg.error ? (
                  // A typed failure (slice 36), shown where the request was made.
                  <div role="alert" className="flex flex-wrap items-center gap-2">
                    <span>{errorMessage(msg.error)}</span>
                    {onRetry && msg.retry && (
                      <button
                        type="button"
                        onClick={() => onRetry(i)}
                        className="rounded-full border border-[var(--surface-border)] px-2 py-0.5 text-[11px] font-semibold text-brand-600 hover:border-brand-500 dark:text-brand-300"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="whitespace-pre-wrap">{msg.text}</span>
                )}
                {!isUser && (msg.stopped || msg.interrupted) && (
                  <span className="mt-1 block text-[10px] italic text-[var(--surface-muted)]">
                    {msg.stopped ? "Stopped" : "Cut short"}
                  </span>
                )}
                {/* Notes have one home, the Notes tab: a reply that wrote them is a
                    summary and a way there, never a second copy of the document. */}
                {/* A review restored from history has no words left to answer. */}
                {!isUser && msg.artifact?.kind === "review" && msg.artifact.entries?.length > 0 && (
                  <TranscriptionReview
                    entries={msg.artifact.entries}
                    status={msg.artifact.status}
                    onConfirm={(corrections) => onReviewConfirm?.(i, corrections)}
                    onCancel={() => onReviewCancel?.(i)}
                  />
                )}
                {/* Asked before a model-called notes job replaces notes (slice 35).
                    Answered or restored from history, it no longer takes an answer. */}
                {!isUser && msg.artifact?.kind === "confirm" && !msg.artifact.status && (
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => onConfirm?.(i, "yes")}
                      className="rounded-full bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
                    >
                      Yes, replace
                    </button>
                    <button
                      type="button"
                      onClick={() => onConfirm?.(i, "no")}
                      className="rounded-full border border-[var(--surface-border)] px-2.5 py-1 text-xs font-medium text-[var(--surface-text)] hover:border-brand-500"
                    >
                      No, keep them
                    </button>
                  </div>
                )}
                {!isUser && msg.artifact?.kind === "notes" && (msg.artifact.lines?.length || msg.artifact.count) > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenNotes?.()}
                    className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300"
                  >
                    Open in Notes <ArrowRight size={12} />
                  </button>
                )}
                {!isUser && (
                  <div className="flex flex-wrap items-center gap-2">
                    <ProvenanceTag source={msg.source} />
                    {addable && (
                      <button
                        type="button"
                        onClick={() => onAddToNotes?.(msg)}
                        className="mt-1 inline-flex items-center gap-1 rounded-full border border-[var(--surface-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--surface-muted)] hover:border-brand-500 hover:text-brand-600"
                      >
                        <Plus size={11} /> Add to notes
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {streamingText ? (
          <div className="flex justify-start">
            <div
              data-testid="streaming-reply"
              aria-live="polite"
              className="max-w-[85%] rounded-2xl bg-[var(--surface-bg)] px-3 py-2 text-sm text-[var(--surface-text)]"
            >
              <span className="whitespace-pre-wrap">{streamingText}</span>
            </div>
          </div>
        ) : (
          pending && (
            <p role="status" className="text-xs text-[var(--surface-muted)]">
              {statusText || "Thinking…"}
            </p>
          )
        )}
        <div ref={endRef} />
      </div>

      {/* Transcript → scope → chips → input: what the chips will work from sits
          directly above them. */}
      <div className="border-t border-[var(--surface-border)]">{scopeControl}</div>
      <div className="flex gap-1.5 px-3 pt-2">
        {CHIPS.map(({ id, label, working, Icon, prop }) => {
          const running = job === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => chipHandlers[prop]?.()}
              disabled={busy}
              aria-busy={running ? "true" : undefined}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                running
                  ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-600/15 dark:text-brand-300"
                  : "border-[var(--surface-border)] text-[var(--surface-text)] hover:border-brand-500 hover:text-brand-600 disabled:opacity-50"
              }`}
            >
              <Icon size={12} />
              {running ? working : label}
            </button>
          );
        })}
      </div>

      <form
        onSubmit={send}
        className="flex gap-2 p-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your board…"
          autoComplete="off"
          className="flex-1 rounded-lg border border-[var(--surface-border)] bg-transparent px-3 py-2 text-sm text-[var(--surface-text)] outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
        />
        {streaming && onStop ? (
          <button
            type="button"
            aria-label="Stop"
            onClick={() => onStop()}
            className="inline-flex items-center justify-center rounded-lg border border-[var(--surface-border)] px-3 text-[var(--surface-text)] hover:border-brand-500 hover:text-brand-600"
          >
            <Square size={14} />
          </button>
        ) : (
          <button
            type="submit"
            aria-label="Send"
            className="inline-flex items-center justify-center rounded-lg bg-brand-600 px-3 text-white hover:bg-brand-700"
          >
            <Send size={16} />
          </button>
        )}
      </form>
    </aside>
  );
}

ChatPanel.propTypes = {
  messages: PropTypes.arrayOf(
    PropTypes.shape({
      role: PropTypes.oneOf(["user", "assistant"]),
      text: PropTypes.string,
      stopped: PropTypes.bool,
      error: PropTypes.shape({ code: PropTypes.string, resetsAt: PropTypes.string }),
      interrupted: PropTypes.bool,
      source: PropTypes.shape({
        bucket: PropTypes.string,
        label: PropTypes.string,
        addableToNotes: PropTypes.bool,
        docId: PropTypes.string,
        page: PropTypes.number,
      }),
    })
  ),
  onSend: PropTypes.func,
  onAddToNotes: PropTypes.func,
  pending: PropTypes.bool,
  variant: PropTypes.oneOf(["docked", "sheet", "embedded"]),
  onClose: PropTypes.func,
  onNotes: PropTypes.func,
  onFlashcards: PropTypes.func,
  onPractise: PropTypes.func,
  job: PropTypes.oneOf(["notes", "cards", null]),
  onOpenNotes: PropTypes.func,
  scopeControl: PropTypes.node,
  onReviewConfirm: PropTypes.func, // (messageIndex, corrections)
  onReviewCancel: PropTypes.func,  // (messageIndex)
  onClear: PropTypes.func,
  streamingText: PropTypes.string,
  onStop: PropTypes.func,
  onConfirm: PropTypes.func, // (messageIndex, "yes"|"no")
  onRetry: PropTypes.func, // (messageIndex)
  statusText: PropTypes.string,
};
