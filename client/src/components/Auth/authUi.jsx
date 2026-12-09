import { Link } from "react-router-dom";
import Button from "../ui/Button";
import { cx } from "../ui/styles";

// Pieces shared by the sign-in, register, reset and account pages (overhaul
// slice 44), built on the shared controls.

// "Continue with Google" — a full-width secondary Button with Google's mark.
// Each page keeps its own sign-in handler.
export function GoogleButton({ label, onClick }) {
  return (
    <Button variant="secondary" onClick={onClick} className="w-full">
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
      {label}
    </Button>
  );
}

// The "or" rule between the Google button and the email form.
export function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-xs text-[var(--surface-muted)]">
      <div className="flex-1 border-t border-[var(--surface-border)]" />
      or
      <div className="flex-1 border-t border-[var(--surface-border)]" />
    </div>
  );
}

// A message in a form. An error is announced (role=alert); a success is a polite
// status. Renders nothing without children.
export function Notice({ kind = "ok", children }) {
  if (!children) return null;
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={cx(
        "rounded-control px-3 py-2 text-sm",
        kind === "error"
          ? "bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400"
          : "bg-brand-50 text-[var(--surface-text)] dark:bg-brand-600/15"
      )}
    >
      {children}
    </div>
  );
}

// An inline text link (Register, Forgot password?, Back to login), with the same
// keyboard focus ring as the controls.
export function TextLink({ to, className, children }) {
  return (
    <Link
      to={to}
      className={cx(
        "rounded-sm font-semibold text-brand-600 underline-offset-2 outline-none hover:underline",
        "focus-visible:ring-2 focus-visible:ring-(--focus-ring) dark:text-brand-300",
        className
      )}
    >
      {children}
    </Link>
  );
}
