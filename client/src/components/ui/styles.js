// Class recipes shared by Button, IconButton and Chip (overhaul slice 38).
//
// One behaviour for every control: hover lightens or tints, pressed goes a shade
// darker and scales down slightly, the focus ring shows for keyboard focus only
// (:focus-visible), and transitions sit in the 100–150 ms token range. Scale and
// movement are behind `motion-safe`, so prefers-reduced-motion turns them off.

export const BASE =
  "relative inline-flex shrink-0 items-center justify-center gap-1.5 select-none font-medium " +
  "transition-[background-color,color,border-color,box-shadow,transform] duration-(--motion-base) ease-(--ease-control) " +
  "outline-none focus-visible:ring-2 focus-visible:ring-(--focus-ring) focus-visible:ring-offset-1 " +
  "focus-visible:ring-offset-[var(--surface-card)] motion-safe:active:scale-[0.97] " +
  "disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";

export const VARIANTS = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800",
  secondary:
    "border border-[var(--surface-border)] bg-[var(--surface-card)] text-[var(--surface-text)] " +
    "hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)]",
  ghost:
    "text-[var(--surface-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--surface-text)] " +
    "active:bg-[var(--surface-active)]",
  danger: "bg-red-600 text-white hover:bg-red-700 active:bg-red-800",
};

// A text input or select at control height (overhaul slice 43): the same border,
// radius and keyboard focus ring as the buttons beside it. To change a property it
// already sets (width, height, padding, text size, background), add the override
// with Tailwind's important suffix (`w-auto!`, `h-control-sm!`): two utilities for
// one property otherwise resolve by stylesheet order, not by class order.
export const FIELD =
  "h-control w-full rounded-control border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 text-sm " +
  "text-[var(--surface-text)] outline-none transition-colors duration-(--motion-base) " +
  "placeholder:text-[var(--surface-muted)] focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-(--focus-ring)/40";

// A toggled-on ghost control (an open panel's button).
export const ACTIVE =
  "bg-brand-50 text-brand-600 hover:bg-brand-100 hover:text-brand-700 " +
  "dark:bg-brand-600/15 dark:text-brand-300 dark:hover:bg-brand-600/25 dark:hover:text-brand-200";

export const cx = (...parts) => parts.filter(Boolean).join(" ");
