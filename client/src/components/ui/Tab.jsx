import PropTypes from "prop-types";
import { cx } from "./styles";

// One tab in a role="tablist" (overhaul slice 45). Two looks:
//
//   underline  — the AI sidebar's icon-over-label tabs, a bar under the chosen one
//   segmented  — the study page's Flashcards / Practice switch, the chosen one raised
//
// The caller owns the tablist, ids and keyboard roving (tabIndex); this owns the
// role, aria-selected and the look, so every tab in the app moves the same way.
const LOOKS = {
  underline: (selected) =>
    cx(
      "flex flex-1 flex-col items-center gap-0.5 border-b-2 px-1 py-2 text-2xs font-medium",
      "focus-visible:ring-inset",
      selected
        ? "border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-300"
        : "border-transparent text-[var(--surface-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--surface-text)]"
    ),
  segmented: (selected) =>
    cx(
      "rounded-md px-3 py-1.5 text-sm font-medium",
      selected
        ? "bg-[var(--surface-card)] text-[var(--surface-text)] shadow-card"
        : "text-[var(--surface-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--surface-text)]"
    ),
};

export default function Tab({ selected = false, variant = "underline", className, children, ref, ...rest }) {
  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      aria-selected={selected}
      className={cx(
        "outline-none transition-colors duration-(--motion-base) ease-(--ease-control)",
        "focus-visible:ring-2 focus-visible:ring-(--focus-ring)",
        (LOOKS[variant] || LOOKS.underline)(selected),
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

Tab.propTypes = {
  selected: PropTypes.bool,
  variant: PropTypes.oneOf(["underline", "segmented"]),
  className: PropTypes.string,
  children: PropTypes.node,
  ref: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
};
