import PropTypes from "prop-types";
import { cx } from "./styles";

// A button that reads as a link: "Resend email", a topic to look up, a board
// count to filter by (overhaul slice 45). Underlines on hover, the shared focus
// ring for keyboard focus. Use a real link (<Link>, <a>) when it navigates to a
// URL; this is for in-page actions.
const TONES = {
  brand: "font-semibold text-brand-600 dark:text-brand-300",
  muted: "text-[var(--surface-muted)] hover:text-[var(--surface-text)]",
  inherit: "font-semibold",
};

export default function TextButton({ tone = "brand", type = "button", className, children, ref, ...rest }) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        "rounded-sm text-left underline-offset-2 outline-none transition-colors duration-(--motion-fast)",
        "hover:underline focus-visible:ring-2 focus-visible:ring-(--focus-ring)",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline",
        TONES[tone] || TONES.brand,
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

TextButton.propTypes = {
  tone: PropTypes.oneOf(["brand", "muted", "inherit"]),
  type: PropTypes.oneOf(["button", "submit", "reset"]),
  className: PropTypes.string,
  children: PropTypes.node,
  ref: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
};
