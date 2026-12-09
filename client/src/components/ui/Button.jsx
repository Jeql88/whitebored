import PropTypes from "prop-types";
import Spinner from "./Spinner";
import { BASE, VARIANTS, cx } from "./styles";

const SIZES = {
  sm: "h-control-sm px-2.5 text-xs rounded-control",
  md: "h-control px-3.5 text-sm rounded-control",
};

// The shared button (overhaul slice 38).
//
//   <Button variant="primary" size="md" loading={saving} onClick={save}>Save</Button>
//
// `loading` disables it, sets aria-busy, and shows a spinner over the label; the
// label stays in place (hidden) so the button keeps its width and its name.
// Everything else is a native button prop and passes straight through. It is
// type="button" unless told otherwise, so it never submits a form by accident.
export default function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled = false,
  type = "button",
  className,
  children,
  ref,
  ...rest
}) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading ? "true" : undefined}
      className={cx(BASE, VARIANTS[variant] || VARIANTS.secondary, SIZES[size] || SIZES.md, className)}
      {...rest}
    >
      <span className={cx("inline-flex items-center gap-1.5", loading && "invisible")}>{children}</span>
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size={size === "sm" ? 12 : 14} />
        </span>
      )}
    </button>
  );
}

Button.propTypes = {
  variant: PropTypes.oneOf(["primary", "secondary", "ghost", "danger"]),
  size: PropTypes.oneOf(["sm", "md"]),
  loading: PropTypes.bool,
  disabled: PropTypes.bool,
  type: PropTypes.oneOf(["button", "submit", "reset"]),
  className: PropTypes.string,
  children: PropTypes.node,
  ref: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
};
