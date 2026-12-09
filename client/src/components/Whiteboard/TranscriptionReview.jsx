import React, { useState } from "react";
import PropTypes from "prop-types";
import Button from "../ui/Button";

// The review card in chat (sketch-to-notes D3, overhaul slice 27). Before notes
// are written, the words the reader was unsure of are shown IN THEIR LINE so the
// user can tell what they meant, and each can be corrected or left as it is.
//
// It reports only what the user typed, as [{ cropId, index, text }]. The server
// applies those to the reading it stored — the card never sends back a whole
// transcription, which could be stale by the time it arrives. Nothing here can
// change or delete ink: the strokes stay the source of truth.
//
// Props:
//   entries    the lines holding an unclear word: [{ cropId, segments: [{ text, uncertain }] }]
//   onConfirm  (corrections) => void   write notes with these corrections
//   onCancel   () => void              end the job; nothing is written
//   status     "confirmed" | "cancelled" | undefined — answered cards are locked

const UNREAD = "[unclear]";

export default function TranscriptionReview({ entries = [], onConfirm, onCancel, status }) {
  const [typed, setTyped] = useState({}); // "cropId:index" -> text
  const answered = Boolean(status);
  let n = 0;

  const corrections = () =>
    Object.entries(typed)
      .filter(([, text]) => text.trim())
      .map(([key, text]) => {
        const at = key.lastIndexOf(":");
        return { cropId: key.slice(0, at), index: Number(key.slice(at + 1)), text: text.trim() };
      });

  return (
    <section
      aria-label="Transcription review"
      className="mt-2 flex flex-col gap-2 rounded-lg border border-amber-300/70 bg-amber-50/60 p-2.5 dark:border-amber-500/40 dark:bg-amber-500/10"
    >
      <ol className="flex flex-col gap-1.5">
        {entries.map((entry) => (
          <li key={entry.cropId} className="flex flex-wrap items-center gap-1 text-sm text-[var(--surface-text)]">
            {entry.segments.map((seg, index) => {
              const key = `${entry.cropId}:${index}`;
              if (!seg.uncertain) return <span key={key}>{seg.text}</span>;
              n += 1;
              const guess = seg.text && seg.text !== UNREAD ? seg.text : "unclear";
              return (
                <input
                  key={key}
                  aria-label={`Unclear word ${n}`}
                  placeholder={guess}
                  value={typed[key] || ""}
                  disabled={answered}
                  onChange={(e) => setTyped((t) => ({ ...t, [key]: e.target.value }))}
                  className="w-28 rounded border border-dashed border-amber-500 bg-[var(--surface-card)] px-1.5 py-0.5 text-sm outline-none placeholder:italic placeholder:text-amber-600/70 focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-(--focus-ring)/40 disabled:opacity-60"
                />
              );
            })}
          </li>
        ))}
      </ol>

      {answered ? (
        <p className="text-xs text-[var(--surface-muted)]">
          {status === "confirmed" ? "Confirmed — notes written from this reading." : "Cancelled — nothing was written."}
        </p>
      ) : (
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => onCancel?.()}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={() => onConfirm?.(corrections())}>
            Confirm &amp; write notes
          </Button>
        </div>
      )}
    </section>
  );
}

TranscriptionReview.propTypes = {
  entries: PropTypes.arrayOf(
    PropTypes.shape({
      cropId: PropTypes.string.isRequired,
      segments: PropTypes.arrayOf(
        PropTypes.shape({ text: PropTypes.string, uncertain: PropTypes.bool })
      ).isRequired,
    })
  ),
  onConfirm: PropTypes.func,
  onCancel: PropTypes.func,
  status: PropTypes.oneOf(["confirmed", "cancelled"]),
};
