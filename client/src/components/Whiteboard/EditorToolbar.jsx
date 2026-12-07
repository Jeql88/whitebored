import { useState } from "react";
import { MainMenu } from "@excalidraw/excalidraw";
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
  ScanText,
  LogIn,
} from "lucide-react";
import UserMenu from "../UserMenu";
import { getColorForName, getInitials } from "../../utils/userColor";

const btn =
  "inline-flex items-center justify-center h-9 w-9 rounded-lg text-[var(--surface-muted)] hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-600/15 transition-colors";
const activeBtn = "bg-brand-50 text-brand-600 dark:bg-brand-600/15";

function PanelButton({ label, title, panel, openPanel, onTogglePanel, children }) {
  const active = openPanel === panel;
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      title={title ?? label}
      onClick={() => onTogglePanel?.(panel)}
      className={`${btn} ${active ? activeBtn : ""}`}
    >
      {children}
    </button>
  );
}

// The editor's top bar. Prop-driven: it owns no board state, only what the user
// sees and which callback a click fires. `role` is "guest" or "user";
// `openPanel` is "comments" | "studio" | null. `sharePanel` is the popup node
// shown under the Share button while `shareOpen`.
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
  onToggleTheme,
}) {
  const isGuest = role === "guest";
  return (
    <header className="z-10 flex shrink-0 items-center gap-1.5 border-b border-[var(--surface-border)] bg-[var(--surface-card)] px-2 py-2 sm:gap-2 sm:px-3">
      <button aria-label="Back" onClick={onBack} className={btn} title="Back to Whitebored">
        <ArrowLeft size={18} />
      </button>
      <div
        className="hidden h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white sm:inline-flex"
        title="Whitebored"
      >
        W
      </div>

      <input
        aria-label="Board name"
        value={boardName}
        onChange={(e) => onBoardNameChange?.(e.target.value)}
        onBlur={onRenameCommit}
        disabled={isGuest}
        className="w-28 max-w-[220px] rounded-md bg-transparent px-2 py-1 text-sm font-semibold text-[var(--surface-text)] outline-none focus:bg-brand-50 sm:w-auto dark:focus:bg-brand-600/10 disabled:opacity-70"
        title={isGuest ? "Sign in to rename" : "Rename board"}
      />

      <div className="flex-1" />

      {/* Presence avatars: deduped by userId, clickable to follow camera */}
      <div className="mr-1 flex -space-x-2">
        {presence.slice(0, 5).map((u) => {
          const isFollowing = followedSocketId === u.socketId;
          return (
            <div
              key={u.userId}
              title={isFollowing ? `Following ${u.username} — click to unfollow` : `Follow ${u.username}'s camera`}
              onClick={() => onFollow?.(u)}
              className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 text-[11px] font-semibold text-white transition-all ${
                isFollowing
                  ? "border-brand-400 ring-2 ring-brand-400"
                  : "border-[var(--surface-card)] hover:border-brand-400"
              }`}
              style={{ background: getColorForName(u.username) }}
            >
              {getInitials(u.username)}
            </div>
          );
        })}
      </div>

      {isGuest && (
        <a
          href={`/login?returnTo=${encodeURIComponent(window.location.pathname)}`}
          className="flex flex-shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 transition-colors"
          title="Sign in"
        >
          <LogIn size={14} />
          <span className="hidden sm:inline">Sign in</span>
        </a>
      )}

      <PanelButton label="Comments" panel="comments" openPanel={openPanel} onTogglePanel={onTogglePanel}>
        <MessageSquare size={18} />
      </PanelButton>
      <PanelButton label="AI" title="AI study tools" panel="studio" openPanel={openPanel} onTogglePanel={onTogglePanel}>
        <Sparkles size={18} />
      </PanelButton>

      {/* Share: the editor decides copy-link (guest) vs share panel (signed in) */}
      <div className="relative">
        <button
          aria-label="Share"
          onClick={onShare}
          className={`${btn} ${shareOpen ? activeBtn : ""}`}
          title={isGuest ? "Copy shareable link" : "Share & copy link"}
        >
          {copied ? <Check size={18} className="text-green-500" /> : <Link2 size={18} />}
        </button>
        {shareOpen && sharePanel}
      </div>

      <button aria-label="Toggle theme" onClick={onToggleTheme} className={btn} title="Toggle theme">
        {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      {!isGuest && <UserMenu />}
    </header>
  );
}

// Contents of the canvas menu, rendered inside <Excalidraw> through its own
// main-menu slot. Owns the Clear canvas confirmation: `onClearCanvas` only
// fires once the user confirms.
export function CanvasMenu({ gridMode, onExport, onZoomToFit, onExtractText, onToggleGrid, onClearCanvas }) {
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
        {/* Temporary: the OCR slice deletes this item. */}
        <MainMenu.Item onSelect={onExtractText} icon={<ScanText size={16} />}>
          Extract text (OCR)
        </MainMenu.Item>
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
              <button
                autoFocus
                onClick={() => setConfirmingClear(false)}
                className="rounded-lg border border-[var(--surface-border)] px-3 py-1.5 text-sm text-[var(--surface-text)]"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setConfirmingClear(false);
                  onClearCanvas?.();
                }}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700"
              >
                Clear canvas
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
