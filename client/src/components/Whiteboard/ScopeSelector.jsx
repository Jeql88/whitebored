import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { ChevronDown } from "lucide-react";

// "From: Board + 2 docs ▾" — what the chips and chat answers work from. It edits
// the `from` part of the board's saved scope: the board, and which documents.
// docIds null means every document, so a newly uploaded one is included without
// anyone having to tick it. Scope typed in chat ("just use lecture 3") lands in
// the same record, and this simply renders whatever the record says.

const DEFAULT_FROM = { board: true, docIds: null };

function chosenDocIds(from, documents) {
  const ids = documents.map((d) => d.docId);
  return from.docIds === null ? ids : from.docIds.filter((id) => ids.includes(id));
}

export function scopeLabel(from = DEFAULT_FROM, documents = []) {
  const n = chosenDocIds(from, documents).length;
  const docs = `${n} ${n === 1 ? "doc" : "docs"}`;
  if (!from.board) return docs;
  return n ? `Board + ${docs}` : "Board";
}

export default function ScopeSelector({ scope, documents = [], onScopeChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const from = scope?.from || DEFAULT_FROM;
  const chosen = chosenDocIds(from, documents);
  const sources = (from.board ? 1 : 0) + chosen.length;

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const change = (nextFrom) => onScopeChange?.({ ...scope, from: nextFrom });

  const toggleDoc = (docId) => {
    const next = chosen.includes(docId) ? chosen.filter((id) => id !== docId) : [...chosen, docId];
    // Every document ticked again is "all documents", so a later upload joins in.
    const all = documents.every((d) => next.includes(d.docId));
    change({ board: from.board, docIds: all ? null : next });
  };

  const label = scopeLabel(from, documents);

  return (
    <div ref={ref} className="relative px-3 pt-2">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`From: ${label}`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-[var(--surface-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--surface-text)]"
      >
        From: <span className="font-semibold text-[var(--surface-text)]">{label}</span>
        <ChevronDown size={12} />
      </button>

      {open && (
        <fieldset className="absolute bottom-full left-3 z-20 mb-1 w-64 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-card)] p-2 shadow-lg">
          <legend className="sr-only">Work from</legend>
          {/* The last ticked source cannot be unticked: working from nothing is
              never what anyone meant. */}
          <label className="flex items-center gap-2 rounded px-1.5 py-1 text-xs text-[var(--surface-text)] hover:bg-[var(--surface-hover)]">
            <input
              type="checkbox"
              checked={from.board}
              disabled={from.board && sources === 1}
              onChange={() => change({ board: !from.board, docIds: from.docIds })}
            />
            Board
          </label>
          {documents.map((d) => {
            const on = chosen.includes(d.docId);
            return (
              <label
                key={d.docId}
                className="flex items-center gap-2 rounded px-1.5 py-1 text-xs text-[var(--surface-text)] hover:bg-[var(--surface-hover)]"
              >
                <input
                  type="checkbox"
                  checked={on}
                  disabled={on && sources === 1}
                  onChange={() => toggleDoc(d.docId)}
                />
                <span className="truncate">{d.filename}</span>
              </label>
            );
          })}
          {documents.length === 0 && (
            <p className="px-1.5 py-1 text-[11px] text-[var(--surface-muted)]">
              Upload documents in the Documents tab to work from them too.
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}

ScopeSelector.propTypes = {
  scope: PropTypes.object,
  documents: PropTypes.arrayOf(PropTypes.shape({ docId: PropTypes.string, filename: PropTypes.string })),
  onScopeChange: PropTypes.func,
};
