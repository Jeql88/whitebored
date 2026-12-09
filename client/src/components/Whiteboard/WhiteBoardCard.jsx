import { useState } from "react";
import { useNavigate } from "react-router-dom";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal, Pencil, Trash2, Copy, ExternalLink, Lock, ShieldCheck } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useSession } from "../../lib/auth-client";
import { deleteWhiteboard, updateWhiteboard, duplicateWhiteboard } from "../../api/whiteboard";
import { getColorForName, getInitials } from "../../utils/userColor";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import { FIELD } from "../ui/styles";

// A board on the dashboard.
//
// Its "More options" menu is a Radix DropdownMenu on the shared IconButton
// (overhaul slice 43): it opens on click, Enter or Space, moves with the arrow
// keys, closes on Escape or an outside click and gives focus back to the button.
// The button shows on hover, on keyboard focus, while open, and always on touch
// screens (which have no hover).
const ITEM =
  "flex w-full cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm outline-none " +
  "transition-colors duration-(--motion-fast) data-[highlighted]:bg-[var(--surface-hover)]";

export default function WhiteboardCard({ whiteboard, onDelete, onRename, onDuplicate, activeUsers }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [newName, setNewName] = useState(whiteboard.name);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { data: session } = useSession();
  const isShared = whiteboard.userId !== session?.user?.id;

  const handleDelete = async () => {
    await deleteWhiteboard(whiteboard._id);
    onDelete(whiteboard._id);
    setShowDeleteConfirm(false);
  };

  const handleRename = async () => {
    if (newName.trim() && newName !== whiteboard.name) {
      await updateWhiteboard(whiteboard._id, newName);
      onRename(whiteboard._id, newName, new Date().toISOString());
    }
    setEditing(false);
  };

  const handleDuplicate = async () => {
    const res = await duplicateWhiteboard(whiteboard._id);
    if (res._id && onDuplicate) onDuplicate(res);
  };

  const lastEdited =
    whiteboard.updatedAt && !isNaN(new Date(whiteboard.updatedAt))
      ? formatDistanceToNow(new Date(whiteboard.updatedAt)) + " ago"
      : "unknown";

  return (
    <>
      <div
        onClick={() => {
          if (!editing && !showDeleteConfirm && !menuOpen)
            navigate(`/whiteboard/${whiteboard._id}`);
        }}
        className="group relative flex h-48 cursor-pointer flex-col overflow-hidden rounded-card border border-[var(--surface-border)] bg-[var(--surface-card)] shadow-card transition-shadow duration-(--motion-base) hover:shadow-popover"
      >
        {/* Thumbnail — 75% of card height */}
        <div className="relative flex flex-[3] items-center justify-center overflow-hidden bg-white">
          {whiteboard.thumbnail ? (
            <img
              src={whiteboard.thumbnail}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div
              className="h-full w-full"
              style={{
                backgroundImage:
                  "radial-gradient(circle, #d1d5db 1px, transparent 1px)",
                backgroundSize: "16px 16px",
              }}
            />
          )}

          {/* Presence — avatars of people currently on this board (bottom right) */}
          {Array.isArray(activeUsers) && activeUsers.length > 0 && (
            <div className="absolute bottom-1.5 right-1.5 flex -space-x-1.5">
              {activeUsers.slice(0, 4).map((u) => (
                <div
                  key={u.userId}
                  role="img"
                  aria-label={`${u.username} is on this board`}
                  className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white text-2xs font-semibold text-white shadow-card"
                  style={{ background: getColorForName(u.username) }}
                >
                  {getInitials(u.username)}
                </div>
              ))}
              {activeUsers.length > 4 && (
                <div
                  role="img"
                  aria-label={`${activeUsers.length - 4} more on this board`}
                  className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-slate-500 text-2xs font-semibold text-white shadow-card"
                >
                  +{activeUsers.length - 4}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer — 25% */}
        <div className="flex flex-1 flex-col justify-center border-t border-[var(--surface-border)] px-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-[var(--surface-text)]">
              {whiteboard.name}
            </span>
            {isShared && (
              <span className="shrink-0 rounded-chip bg-brand-50 px-1.5 py-0.5 text-2xs font-semibold text-brand-600 dark:bg-brand-600/15 dark:text-brand-300">
                Shared
              </span>
            )}
            {whiteboard.shareMode === "view" && (
              <span className="inline-flex shrink-0 text-amber-500">
                <Lock size={10} aria-hidden="true" />
                <span className="sr-only">View only for guests</span>
              </span>
            )}
            {whiteboard.shareAccess === "auth" && (
              <span className="inline-flex shrink-0 text-brand-400">
                <ShieldCheck size={10} aria-hidden="true" />
                <span className="sr-only">Signed-in users only</span>
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--surface-muted)]">{lastEdited}</p>
        </div>

        {/* Three-dot menu. Clicks inside it (the portalled menu included) stop
            here, so choosing an item never also opens the board. */}
        <div className="absolute right-2 top-2 z-10" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenu.Trigger asChild>
              <IconButton
                label={`More options for ${whiteboard.name}`}
                variant="secondary"
                size="sm"
                className="bg-[var(--surface-card)]/90 shadow-card opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
              >
                <MoreHorizontal size={15} />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                collisionPadding={8}
                className="z-50 w-48 rounded-popover border border-[var(--surface-border)] bg-[var(--surface-card)] p-1 shadow-popover"
              >
                <DropdownMenu.Item
                  onSelect={() => window.open(`/whiteboard/${whiteboard._id}`, "_blank")}
                  className={`${ITEM} text-[var(--surface-text)]`}
                >
                  <ExternalLink size={14} className="text-[var(--surface-muted)]" />
                  Open in new tab
                </DropdownMenu.Item>
                {!isShared && (
                  <>
                    <DropdownMenu.Item onSelect={() => setEditing(true)} className={`${ITEM} text-[var(--surface-text)]`}>
                      <Pencil size={14} className="text-[var(--surface-muted)]" />
                      Rename
                    </DropdownMenu.Item>
                    <DropdownMenu.Item onSelect={handleDuplicate} className={`${ITEM} text-[var(--surface-text)]`}>
                      <Copy size={14} className="text-[var(--surface-muted)]" />
                      Duplicate
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator className="my-1 h-px bg-[var(--surface-border)]" />
                    <DropdownMenu.Item
                      onSelect={() => setShowDeleteConfirm(true)}
                      className={`${ITEM} text-red-600 data-[highlighted]:bg-red-50 dark:text-red-400 dark:data-[highlighted]:bg-red-500/10`}
                    >
                      <Trash2 size={14} />
                      Delete
                    </DropdownMenu.Item>
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      {editing && (
        <Modal onClose={() => setEditing(false)} title="Rename board">
          <input
            autoFocus
            aria-label="Board name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleRename()}
            className={`mb-4 ${FIELD}`}
          />
          <ModalButtons
            onCancel={() => setEditing(false)}
            confirmLabel="Save"
            onConfirm={handleRename}
          />
        </Modal>
      )}

      {showDeleteConfirm && (
        <Modal onClose={() => setShowDeleteConfirm(false)} title="Delete board">
          <p className="mb-4 text-sm text-[var(--surface-muted)]">
            Are you sure you want to delete{" "}
            <strong className="text-[var(--surface-text)]">{whiteboard.name}</strong>? This cannot be undone.
          </p>
          <ModalButtons
            onCancel={() => setShowDeleteConfirm(false)}
            confirmLabel="Delete"
            danger
            onConfirm={handleDelete}
          />
        </Modal>
      )}
    </>
  );
}

// A centred dialog over a dimmed page; a click on the backdrop closes it. Shared
// with the dashboard's create dialog.
export function Modal({ title, children, onClose }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onClick={onClose}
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

export function ModalButtons({ onCancel, onConfirm, confirmLabel, danger }) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant={danger ? "danger" : "primary"} onClick={onConfirm}>
        {confirmLabel}
      </Button>
    </div>
  );
}
