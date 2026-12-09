import { useSyncExternalStore } from "react";
import { Info, CheckCircle2, AlertCircle, X } from "lucide-react";
import IconButton from "./IconButton";
import { subscribe, snapshot, toast } from "./toastStore";

// The one toast in the app (overhaul slice 40): one position, one style, one
// duration, three kinds that are easy to tell apart.
//
//   import { toast } from "../ui/toastStore";
//   toast("Reading PDF text…");          // info
//   toast.success("Added lecture.pdf."); // success
//   toast.error("Couldn't upload that file.");
//
// <Toaster /> is mounted once, at the app root. Anything can show a toast without
// threading a callback down to it. Each kind has its own icon and colour, and a
// visually hidden "Success:"/"Error:" so a screen reader hears the kind too;
// errors are announced assertively (role="alert").

const KINDS = {
  info: { Icon: Info, label: "Info", tint: "text-brand-500 dark:text-brand-300" },
  success: { Icon: CheckCircle2, label: "Success", tint: "text-green-600 dark:text-green-400" },
  error: { Icon: AlertCircle, label: "Error", tint: "text-red-600 dark:text-red-400" },
};
const EDGE = { info: "border-l-brand-500", success: "border-l-green-500", error: "border-l-red-500" };

export default function Toaster() {
  const list = useSyncExternalStore(subscribe, snapshot, snapshot);
  if (list.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[70] flex flex-col items-center gap-2 px-4">
      {list.map(({ id, kind, message }) => {
        const { Icon, label, tint } = KINDS[kind] || KINDS.info;
        return (
          <div
            key={id}
            role={kind === "error" ? "alert" : "status"}
            data-kind={kind}
            className={`animate-fade-in pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-control border border-l-4 border-[var(--surface-border)] ${EDGE[kind] || EDGE.info} bg-[var(--surface-card)] py-2.5 pl-3 pr-1.5 text-sm text-[var(--surface-text)] shadow-toast`}
          >
            <Icon size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${tint}`} />
            <p className="min-w-0 flex-1 py-0.5">
              <span className="sr-only">{label}: </span>
              {message}
            </p>
            <IconButton label="Dismiss" size="sm" onClick={() => toast.dismiss(id)}>
              <X size={14} />
            </IconButton>
          </div>
        );
      })}
    </div>
  );
}
