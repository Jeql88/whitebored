import PropTypes from "prop-types";
import Spinner from "./Spinner";
import { BASE, cx } from "./styles";

// An action chip — the AI sidebar's Notes / Flashcards / Practise (overhaul slice 38).
//
//   <Chip icon={<NotebookPen size={12} />} running={job === "notes"} disabled={busy}
//         onClick={onNotes}>
//     {job === "notes" ? "Writing notes…" : "Notes"}
//   </Chip>
//
// Three states: idle; running (a spinner in place of the icon, aria-busy, and it
// can't be fired again); disabled. The caller words the running label.
export default function Chip({ icon = null, running = false, disabled = false, className, children, ref, ...rest }) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || running}
      aria-busy={running ? "true" : undefined}
      className={cx(
        BASE,
        "h-7 rounded-chip border px-2.5 text-xs",
        running
          ? "border-brand-500 bg-brand-50 text-brand-700 disabled:opacity-100 dark:bg-brand-600/15 dark:text-brand-300"
          : "border-[var(--surface-border)] text-[var(--surface-text)] hover:border-brand-500 hover:bg-[var(--surface-hover)] hover:text-brand-600 active:bg-[var(--surface-active)] dark:hover:text-brand-300",
        className
      )}
      {...rest}
    >
      {running ? <Spinner size={12} /> : icon}
      {children}
    </button>
  );
}

Chip.propTypes = {
  icon: PropTypes.node,
  running: PropTypes.bool,
  disabled: PropTypes.bool,
  className: PropTypes.string,
  children: PropTypes.node,
  ref: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
};
