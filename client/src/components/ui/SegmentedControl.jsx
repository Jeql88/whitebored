import PropTypes from "prop-types";
import Button from "./Button";
import { cx } from "./styles";

// A row of mutually exclusive choices — the dashboard's All / Solo / Shared, the
// share panel's access settings (overhaul slice 45). Each choice is a shared
// Button; the chosen one is primary and aria-pressed, inside a labelled group.
//
//   <SegmentedControl label="Show boards" value={filter} onChange={setFilter}
//     options={[{ value: "all", label: "All" }, …]} />
//
// `disabled` locks every choice (a viewer looking at the owner's settings).
export default function SegmentedControl({ label, options, value, onChange, disabled = false, size = "md", className }) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cx(
        "flex items-center gap-0.5 rounded-control border border-[var(--surface-border)] bg-[var(--surface-card)] p-0.5",
        size === "md" ? "h-control" : "h-control-sm",
        className
      )}
    >
      {options.map((o) => (
        <Button
          key={o.value}
          size="sm"
          variant={value === o.value ? "primary" : "ghost"}
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => value !== o.value && onChange(o.value)}
          className={cx("flex-1", size === "sm" && "h-6! px-2 text-xs")}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}

SegmentedControl.propTypes = {
  label: PropTypes.string.isRequired,
  options: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string.isRequired, label: PropTypes.node.isRequired }))
    .isRequired,
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  size: PropTypes.oneOf(["sm", "md"]),
  className: PropTypes.string,
};
