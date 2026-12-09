import PropTypes from "prop-types";
import * as Popover from "@radix-ui/react-popover";
import { ChevronDown } from "lucide-react";
import Button from "../ui/Button";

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
  const from = scope?.from || DEFAULT_FROM;
  const chosen = chosenDocIds(from, documents);
  const sources = (from.board ? 1 : 0) + chosen.length;

  const change = (nextFrom) => onScopeChange?.({ ...scope, from: nextFrom });

  const toggleDoc = (docId) => {
    const next = chosen.includes(docId) ? chosen.filter((id) => id !== docId) : [...chosen, docId];
    // Every document ticked again is "all documents", so a later upload joins in.
    const all = documents.every((d) => next.includes(d.docId));
    change({ board: from.board, docIds: all ? null : next });
  };

  const label = scopeLabel(from, documents);
  const row =
    "flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs text-[var(--surface-text)] " +
    "transition-colors duration-(--motion-fast) hover:bg-[var(--surface-hover)]";

  // A Radix Popover (overhaul slice 41): Escape, an outside click, focus back to
  // From, and staying on screen are all its job, not hand-written here.
  return (
    <div className="px-gutter pt-2">
      <Popover.Root>
        <Popover.Trigger asChild>
          <Button variant="ghost" size="sm" aria-label={`From: ${label}`} className="-ml-1.5">
            From: <span className="font-semibold text-[var(--surface-text)]">{label}</span>
            <ChevronDown size={12} />
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="top"
            align="start"
            sideOffset={4}
            collisionPadding={8}
            className="z-50 w-64 rounded-popover border border-[var(--surface-border)] bg-[var(--surface-card)] p-2 shadow-popover outline-none"
          >
            <fieldset>
              <legend className="sr-only">Work from</legend>
              {/* The last ticked source cannot be unticked: working from nothing is
                  never what anyone meant. */}
              <label className={row}>
                <input
                  type="checkbox"
                  checked={from.board}
                  disabled={from.board && sources === 1}
                  onChange={() => change({ board: !from.board, docIds: from.docIds })}
                  className="accent-brand-600"
                />
                Board
              </label>
              {documents.map((d) => {
                const on = chosen.includes(d.docId);
                return (
                  <label key={d.docId} className={row}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={on && sources === 1}
                      onChange={() => toggleDoc(d.docId)}
                      className="accent-brand-600"
                    />
                    <span className="truncate">{d.filename}</span>
                  </label>
                );
              })}
              {documents.length === 0 && (
                <p className="px-1.5 py-1 text-caption text-[var(--surface-muted)]">
                  Upload documents in the Documents tab to work from them too.
                </p>
              )}
            </fieldset>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

ScopeSelector.propTypes = {
  scope: PropTypes.object,
  documents: PropTypes.arrayOf(PropTypes.shape({ docId: PropTypes.string, filename: PropTypes.string })),
  onScopeChange: PropTypes.func,
};
