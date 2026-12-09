import PropTypes from "prop-types";
import { cx } from "./styles";

// A whole row that is one button: a document in the Documents tab, a line of the
// notes (overhaul slice 45). Left-aligned, full width, with the shared hover,
// press and keyboard focus ring.
//
//   boxed  — a bordered row on the panel background; `current` marks the open one
//   plain  — no border, just a hover wash (lines of text)
//
// `current` sets aria-current, so the open item is read out as such.
const LOOKS = {
  boxed: (current) =>
    cx(
      "rounded-control border px-3 py-2 text-sm text-[var(--surface-text)]",
      current
        ? "border-brand-500 bg-brand-50/40 dark:bg-brand-600/10"
        : "border-[var(--surface-border)] bg-[var(--surface-bg)] hover:border-brand-500 hover:bg-[var(--surface-hover)]"
    ),
  plain: () => "rounded-md hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)]",
};

export default function ListButton({ variant = "boxed", current = false, className, children, ref, ...rest }) {
  return (
    <button
      ref={ref}
      type="button"
      aria-current={current ? "true" : undefined}
      className={cx(
        "w-full cursor-pointer text-left outline-none transition-colors duration-(--motion-base)",
        "focus-visible:ring-2 focus-visible:ring-(--focus-ring)",
        (LOOKS[variant] || LOOKS.boxed)(current),
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

ListButton.propTypes = {
  variant: PropTypes.oneOf(["boxed", "plain"]),
  current: PropTypes.bool,
  className: PropTypes.string,
  children: PropTypes.node,
  ref: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
};
