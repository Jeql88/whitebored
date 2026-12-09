import PropTypes from "prop-types";
import * as Tooltip from "@radix-ui/react-tooltip";
import Spinner from "./Spinner";
import { BASE, VARIANTS, ACTIVE, cx } from "./styles";

const SIZES = {
  sm: "h-control-sm w-control-sm rounded-control",
  md: "h-control w-control rounded-control",
};

// A button that is only an icon (overhaul slice 38).
//
//   <IconButton label="Comments" shortcut="C" active={open} onClick={toggle}>
//     <MessageSquare size={18} />
//   </IconButton>
//
// `label` is required: it is the accessible name and the tooltip text, so an icon
// can never be unnamed. `shortcut` is shown in the tooltip. `active` (a panel
// toggle) becomes aria-pressed; leave it out for a plain action.
//
// The tooltip is Radix's: it opens after a short delay on hover, at once on
// keyboard focus, and not at all ahead of a tap on touch. `ref` and any other
// props land on the <button>, so it can be a Radix trigger itself (asChild).
export default function IconButton({
  label,
  shortcut,
  active,
  variant = "ghost",
  size = "md",
  loading = false,
  disabled = false,
  side = "bottom",
  className,
  children,
  ref,
  ...rest
}) {
  return (
    <Tooltip.Provider delayDuration={400} skipDelayDuration={250}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            ref={ref}
            type="button"
            aria-label={label}
            aria-pressed={active === undefined ? undefined : Boolean(active)}
            aria-busy={loading ? "true" : undefined}
            disabled={disabled || loading}
            className={cx(
              BASE,
              active ? ACTIVE : VARIANTS[variant] || VARIANTS.ghost,
              SIZES[size] || SIZES.md,
              className
            )}
            {...rest}
          >
            {loading ? <Spinner size={size === "sm" ? 12 : 16} /> : children}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side={side}
            sideOffset={6}
            className="z-[60] flex items-center gap-2 rounded-control bg-slate-900 px-2 py-1 text-caption font-medium text-white shadow-popover dark:bg-slate-100 dark:text-slate-900"
          >
            {label}
            {shortcut && (
              <kbd className="rounded border border-white/20 px-1 font-sans text-2xs text-white/70 dark:border-slate-900/20 dark:text-slate-600">
                {shortcut}
              </kbd>
            )}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

IconButton.propTypes = {
  label: PropTypes.string.isRequired,
  shortcut: PropTypes.string,
  active: PropTypes.bool,
  variant: PropTypes.oneOf(["primary", "secondary", "ghost", "danger"]),
  size: PropTypes.oneOf(["sm", "md"]),
  loading: PropTypes.bool,
  disabled: PropTypes.bool,
  side: PropTypes.oneOf(["top", "right", "bottom", "left"]),
  className: PropTypes.string,
  children: PropTypes.node,
  ref: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
};
