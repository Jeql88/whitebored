// The toast queue (overhaul slice 40), apart from the component that draws it so
// anything can import `toast` without importing React components.
//
//   toast("Reading PDF text…");          // info
//   toast.success("Added lecture.pdf.");
//   toast.error("Couldn't upload that file.");

export const TOAST_MS = 4000;
const MAX = 3; // older toasts give way rather than stacking up the screen

let toasts = [];
let nextId = 1;
const listeners = new Set();
const timers = new Map();
const emit = () => listeners.forEach((l) => l());

function dismiss(id) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

function show(kind, message) {
  if (!message) return null;
  const id = nextId++;
  toasts = [...toasts, { id, kind, message: String(message) }].slice(-MAX);
  timers.set(id, setTimeout(() => dismiss(id), TOAST_MS));
  emit();
  return id;
}

export const toast = (message) => show("info", message);
toast.info = (message) => show("info", message);
toast.success = (message) => show("success", message);
toast.error = (message) => show("error", message);
toast.dismiss = dismiss;
toast.clear = () => [...toasts].forEach((t) => dismiss(t.id));

export const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const snapshot = () => toasts;
