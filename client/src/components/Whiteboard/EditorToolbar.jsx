import { useState } from "react";
import { MainMenu } from "@excalidraw/excalidraw";
import * as Popover from "@radix-ui/react-popover";
import {
  ArrowLeft,
  MessageSquare,
  Sparkles,
  Link2,
  Check,
  Sun,
  Moon,
  Grid3x3,
  FileImage,
  FileText,
  Trash2,
  Maximize,
  LogIn,
} from "lucide-react";
import UserMenu from "../UserMenu";
import IconButton from "../ui/IconButton";
import Button from "../ui/Button";
import { getColorForName, getInitials } from "../../utils/userColor";

// Every control here is a shared control (overhaul slice 38): IconButton names
// each icon and gives it a tooltip, so nothing relies on a native `title`.

// The editor's top bar. Prop-driven: it owns no board state, only what the user
// sees and which callback a click fires. `role` is "guest" or "user";
// `openPanel` is "comments" | "studio" | null.
//
// Share (slice 39): for a signed-in user it opens `sharePanel` in a Radix Popover
// anchored to the button; the editor owns `shareOpen` and hears every change
// through `onShareOpenChange` (click, Escape, outside click). A guest's Share has
// no panel and just copies the link through `onShare`.
export default function EditorToolbar({
  boardName,
  presence = [],
  followedSocketId = null,
  role,
  openPanel,
  theme,
  copied = false,
  shareOpen = false,
  sharePanel = null,
  onBack,
  onBoardNameChange,
  onRenameCommit,
  onFollow,
  onTogglePanel,
  onShare,
  onShareOpenChange,
  onToggleTheme,
}) {
  const isGuest = role === "guest";
  return (
    <header className="z-10 flex shrink-0 items-center gap-1.5 border-b border-[var(--surface-border)] bg-[var(--surface-card)] px-2 py-2 sm:gap-2 sm:px-3">
      <IconButton label="Back" onClick={onBack}>
        <ArrowLeft size={18} />
      </IconButton>
      <div
        aria-hidden="true"
        className="hidden h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white sm:inline-flex"
      >
        W
      </div>

      <input
        aria-label="Board name"
        value={boardName}
        onChange={(e) => onBoardNameChange?.(e.target.value)}
        onBlur={onRenameCommit}
        disabled={isGuest}
        className="w-28 max-w-[220px] rounded-md bg-transparent px-2 py-1 text-sm font-semibold text-[var(--surface-text)] outline-none transition-colors duration-(--motion-base) hover:bg-[var(--surface-hover)] focus-visible:bg-brand-50 focus-visible:ring-2 focus-visible:ring-(--focus-ring) sm:w-auto dark:focus-visible:bg-brand-600/10 disabled:opacity-70 disabled:hover:bg-transparent"
      />

      <div className="flex-1" />

      {/* Presence avatars: deduped by userId, clickable to follow camera */}
      <div className="mr-1 flex -space-x-2">
        {presence.slice(0, 5).map((u) => {
          const isFollowing = followedSocketId === u.socketId;
          return (
            <IconButton
              key={u.userId}
              label={isFollowing ? `Stop following ${u.username}` : `Follow ${u.username}'s camera`}
              active={isFollowing}
              onClick={() => onFollow?.(u)}
              size="sm"
              className={`rounded-full! border-2 text-caption font-semibold text-white! ${
                isFollowing
                  ? "border-brand-400 ring-2 ring-brand-400"
                  : "border-[var(--surface-card)] hover:border-brand-400"
              }`}
              style={{ background: getColorForName(u.username) }}
            >
              {getInitials(u.username)}
            </IconButton>
          );
        })}
      </div>

      {isGuest && (
        <a
          href={`/login?returnTo=${encodeURIComponent(window.location.pathname)}`}
          className="flex h-control-sm flex-shrink-0 items-center gap-1.5 rounded-control bg-brand-600 px-2.5 text-xs font-semibold text-white outline-none transition-[background-color,transform] duration-(--motion-base) hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-(--focus-ring) focus-visible:ring-offset-1 active:bg-brand-800 motion-safe:active:scale-[0.97]"
        >
          <LogIn size={14} />
          <span className="hidden sm:inline">Sign in</span>
        </a>
      )}

      <IconButton
        label="Comments"
        active={openPanel === "comments"}
        onClick={() => onTogglePanel?.("comments")}
      >
        <MessageSquare size={18} />
      </IconButton>
      <IconButton label="AI" active={openPanel === "studio"} onClick={() => onTogglePanel?.("studio")}>
        <Sparkles size={18} />
      </IconButton>

      {isGuest ? (
        <IconButton label="Share" onClick={onShare}>
          {copied ? <Check size={18} className="text-green-500" /> : <Link2 size={18} />}
        </IconButton>
      ) : (
        <Popover.Root open={shareOpen} onOpenChange={(open) => onShareOpenChange?.(open)}>
          <Popover.Trigger asChild>
            <IconButton label="Share" active={shareOpen}>
              {copied ? <Check size={18} className="text-green-500" /> : <Link2 size={18} />}
            </IconButton>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="end"
              sideOffset={6}
              collisionPadding={8}
              aria-label="Share board"
              // Focus the panel itself, not its first control: focusing the close
              // button on open would also pop its tooltip every time.
              onOpenAutoFocus={(e) => {
                e.preventDefault();
                e.currentTarget.focus();
              }}
              tabIndex={-1}
              className="z-40 max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-16px)] overflow-y-auto rounded-popover border border-[var(--surface-border)] bg-[var(--surface-card)] p-4 shadow-popover outline-none"
            >
              {sharePanel}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}

      <IconButton label="Toggle theme" onClick={onToggleTheme}>
        {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
      </IconButton>
      {!isGuest && <UserMenu />}
    </header>
  );
}

// Contents of the canvas menu, rendered inside <Excalidraw> through its own
// main-menu slot. Owns the Clear canvas confirmation: `onClearCanvas` only
// fires once the user confirms.
export function CanvasMenu({ gridMode, onExport, onZoomToFit, onToggleGrid, onClearCanvas }) {
  const [confirmingClear, setConfirmingClear] = useState(false);
  return (
    <>
      {/* Custom menu fully replaces the default — removes excalidraw.com
          promo/social links and consolidates our actions. */}
      <MainMenu>
        <MainMenu.Item onSelect={() => onExport("png")} icon={<FileImage size={16} />}>
          Export PNG
        </MainMenu.Item>
        <MainMenu.Item onSelect={() => onExport("pdf")} icon={<FileText size={16} />}>
          Export PDF
        </MainMenu.Item>
        <MainMenu.Separator />
        <MainMenu.Item onSelect={onZoomToFit} icon={<Maximize size={16} />}>
          Zoom to fit
        </MainMenu.Item>
        <MainMenu.Item onSelect={onToggleGrid} icon={<Grid3x3 size={16} />}>
          {gridMode ? "Hide grid" : "Show grid"}
        </MainMenu.Item>
        <MainMenu.DefaultItems.ChangeCanvasBackground />
        <MainMenu.Separator />
        {/* Destructive action sits alone, away from the everyday view items. */}
        <MainMenu.Item onSelect={() => setConfirmingClear(true)} icon={<Trash2 size={16} />}>
          Clear canvas
        </MainMenu.Item>
      </MainMenu>

      {confirmingClear && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="clear-canvas-title"
            className="w-full max-w-sm rounded-xl border border-[var(--surface-border)] bg-[var(--surface-card)] p-5 shadow-2xl"
          >
            <h2 id="clear-canvas-title" className="font-semibold text-[var(--surface-text)]">
              Clear the board for everyone?
            </h2>
            <p className="mt-1 text-sm text-[var(--surface-muted)]">
              This removes everything on the board, for every collaborator.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              {/* Cancel is the default focus: Enter must never destroy the board. */}
              <Button variant="secondary" autoFocus onClick={() => setConfirmingClear(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirmingClear(false);
                  onClearCanvas?.();
                }}
              >
                Clear canvas
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
