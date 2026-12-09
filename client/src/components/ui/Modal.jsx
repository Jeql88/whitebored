import PropTypes from "prop-types";
import Button from "./Button";

// A centred dialog over a dimmed page (overhaul slices 43, 45): rename, delete and
// create on the dashboard, delete on the admin pages. A click on the backdrop
// closes it; so does Escape.
export default function Modal({ title, children, onClose }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onClick={onClose}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-fade-in w-full max-w-sm rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)] p-6 shadow-popover"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-3 text-lg font-semibold text-[var(--surface-text)]">{title}</h3>
        {children}
      </div>
    </div>
  );
}

Modal.propTypes = {
  title: PropTypes.string.isRequired,
  children: PropTypes.node,
  onClose: PropTypes.func.isRequired,
};

// Cancel + the confirming action, right-aligned. `danger` makes it red.
export function ModalButtons({ onCancel, onConfirm, confirmLabel, danger = false, loading = false }) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant={danger ? "danger" : "primary"} loading={loading} onClick={onConfirm}>
        {confirmLabel}
      </Button>
    </div>
  );
}

ModalButtons.propTypes = {
  onCancel: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
  confirmLabel: PropTypes.string.isRequired,
  danger: PropTypes.bool,
  loading: PropTypes.bool,
};
