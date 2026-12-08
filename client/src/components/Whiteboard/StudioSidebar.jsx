import React, { useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { Sparkles, FileText, StickyNote, X } from "lucide-react";

import ChatPanel from "./ChatPanel";
import DocumentsPanel from "./DocumentsPanel";
import NotesDocument from "./NotesDocument";
import ScopeSelector from "./ScopeSelector";

// One sidebar for the whole Sketch-to-Notes surface. Before this, each panel was
// its own floating sheet fighting for the same corner of the screen; a user with
// notes open could not see the document they were about to cite. Collecting them
// into a single docked column with tabs means one region, one width, one close
// affordance — the canvas reflows once instead of per panel.
//
// The panels themselves are unchanged and still prop-driven: this component owns
// only which tab is showing and the shared chrome. Each child renders in "docked"
// mode so it contributes content, not its own sheet frame.
//
// Layout (D22): a docked right COLUMN on wide screens (the editor reflows the
// canvas around it) and a full-height slide-over SHEET on narrow ones.

// Chat is where everything is asked for, including notes. The Notes tab is only a
// viewer over what chat saved — it has no generate button, so there is still one
// way to ask. Fact-check flags and coverage gaps render inside the notes document,
// beside the thing they describe, rather than as tabs of their own.
const TABS = [
  { id: "chat", label: "Chat", Icon: Sparkles },
  { id: "notes", label: "Notes", Icon: StickyNote },
  { id: "documents", label: "Documents", Icon: FileText },
];

export default function StudioSidebar({
  activeTab = "chat",
  onTabChange,
  onClose,
  variant = "docked",
  aiModels = [],
  aiModel = "",
  onAiModelChange,
  onHighlight,
  messages,
  chatPending,
  onSendChat,
  onAddToNotes,
  documents,
  activeDoc,
  activePage,
  rawUrl,
  onUpload,
  onSelectDocument,
  onJumpToPage,
  onDeleteDocument,
  uploadingDoc,
  flags,
  coverageGaps,
  onAcceptFlag,
  onDismissFlag,
  onCitationClick,
  notesLines,
  onNotes,
  onFlashcards,
  onPractise,
  aiJob = null,
  scope,
  onScopeChange,
  onReviewConfirm,
  onReviewCancel,
  onClearChat,
}) {
  const isSheet = variant === "sheet";
  const headingRef = useRef(null);

  // Moving focus to the panel heading on open keeps keyboard and screen-reader
  // users with the content instead of stranding focus back on the toolbar.
  useEffect(() => {
    headingRef.current?.focus();
  }, [activeTab]);

  // Escape closes the sidebar, the convention for any overlay surface.
  useEffect(() => {
    if (!onClose) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tabClass = (selected) =>
    [
      "flex flex-1 flex-col items-center gap-0.5 border-b-2 px-1 py-2 text-[10px] font-medium transition-colors",
      selected
        ? "border-brand-600 text-brand-600"
        : "border-transparent text-[var(--surface-muted)] hover:text-[var(--surface-text)]",
    ].join(" ");

  return (
    <aside
      aria-label="Study tools"
      data-variant={variant}
      className={
        isSheet
          ? "fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col border-l border-[var(--surface-border)] bg-[var(--surface-card)] shadow-xl"
          : "flex h-full w-96 shrink-0 flex-col overflow-hidden border-l border-[var(--surface-border)] bg-[var(--surface-card)]"
      }
    >
      <header className="flex shrink-0 items-center justify-between border-b border-[var(--surface-border)] px-3 py-2">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-sm font-semibold text-[var(--surface-text)] outline-none"
        >
          Study tools
        </h2>
        {onClose && (
          <button
            type="button"
            aria-label="Close study tools"
            onClick={onClose}
            className="rounded p-1 text-[var(--surface-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--surface-text)]"
          >
            <X size={16} />
          </button>
        )}
      </header>

      <div role="tablist" aria-label="Study tools" className="flex shrink-0 border-b border-[var(--surface-border)]">
        {TABS.map((tab) => {
          const { id, label } = tab;
          const TabIcon = tab.Icon;
          const selected = activeTab === id;
          return (
            <button
              key={id}
              role="tab"
              id={"studio-tab-" + id}
              aria-selected={selected}
              aria-controls={"studio-panel-" + id}
              tabIndex={selected ? 0 : -1}
              onClick={() => onTabChange?.(id)}
              title={label}
              className={tabClass(selected)}
            >
              <TabIcon size={16} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={"studio-panel-" + activeTab}
        aria-labelledby={"studio-tab-" + activeTab}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {activeTab === "chat" && (
          <>
            {/* The same picker as the notes tab: chat is now where notes and
                flashcards are requested too, so the model choice belongs here as
                much as there. One stored preference drives both. */}
            {aiModels.length > 0 && (
              <div className="border-b border-[var(--surface-border)] p-3">
                <label className="block">
                  <span className="sr-only">AI model</span>
                  <select
                    aria-label="AI model for chat"
                    value={aiModel}
                    onChange={(e) => onAiModelChange?.(e.target.value)}
                    disabled={chatPending}
                    className="w-full rounded-lg border border-[var(--surface-border)] bg-[var(--surface-bg)] px-2 py-1 text-[11px] text-[var(--surface-text)] disabled:opacity-50"
                  >
                    <option value="">Auto — fastest available</option>
                    {aiModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                        {m.note ? ` — ${m.note}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

          <ChatPanel
            variant="embedded"
            messages={messages}
            pending={chatPending}
            onSend={onSendChat}
            onAddToNotes={onAddToNotes}
            onNotes={onNotes}
            onFlashcards={onFlashcards}
            onPractise={onPractise}
            job={aiJob}
            // Notes live in the Notes tab; a reply that wrote them links there.
            onOpenNotes={() => onTabChange?.("notes")}
            onReviewConfirm={onReviewConfirm}
            onReviewCancel={onReviewCancel}
            onClear={onClearChat}
            scopeControl={
              scope ? (
                <ScopeSelector scope={scope} documents={documents || []} onScopeChange={onScopeChange} />
              ) : null
            }
          />
          </>
        )}
        {activeTab === "notes" &&
          (notesLines?.length > 0 ? (
            <NotesDocument
              lines={notesLines}
              flags={flags}
              gaps={coverageGaps}
              documents={documents || []}
              onHighlight={onHighlight}
              onAcceptFlag={onAcceptFlag}
              onDismissFlag={onDismissFlag}
              onCitationClick={onCitationClick}
            />
          ) : (
            <p className="p-4 text-[13px] text-[var(--surface-muted)]">
              No notes yet. Use the Notes chip in Chat to write them from your board.
            </p>
          ))}
        {activeTab === "documents" && (
          <DocumentsPanel
            variant="embedded"
            documents={documents}
            activeDoc={activeDoc}
            activePage={activePage}
            rawUrl={rawUrl}
            onUpload={onUpload}
            onSelectDocument={onSelectDocument}
            onJumpToPage={onJumpToPage}
            onDelete={onDeleteDocument}
            uploading={uploadingDoc}
          />
        )}
      </div>

    </aside>
  );
}

StudioSidebar.propTypes = {
  activeTab: PropTypes.oneOf(TABS.map((t) => t.id)),
  onTabChange: PropTypes.func,
  onClose: PropTypes.func,
  variant: PropTypes.oneOf(["docked", "sheet"]),
  aiModels: PropTypes.array,
  aiModel: PropTypes.string,
  onAiModelChange: PropTypes.func,
  onHighlight: PropTypes.func,
  messages: PropTypes.array,
  chatPending: PropTypes.bool,
  onSendChat: PropTypes.func,
  onAddToNotes: PropTypes.func,
  documents: PropTypes.array,
  activeDoc: PropTypes.object,
  activePage: PropTypes.number,
  rawUrl: PropTypes.func,
  onUpload: PropTypes.func,
  onSelectDocument: PropTypes.func,
  onJumpToPage: PropTypes.func,
  onDeleteDocument: PropTypes.func,
  uploadingDoc: PropTypes.bool,
  flags: PropTypes.array,
  coverageGaps: PropTypes.array,
  onAcceptFlag: PropTypes.func,
  onDismissFlag: PropTypes.func,
  onCitationClick: PropTypes.func,
  notesLines: PropTypes.array,
  onNotes: PropTypes.func,
  onFlashcards: PropTypes.func,
  onPractise: PropTypes.func,
  aiJob: PropTypes.oneOf(["notes", "cards", null]),
  scope: PropTypes.object,
  onScopeChange: PropTypes.func,
  onReviewConfirm: PropTypes.func,
  onReviewCancel: PropTypes.func,
  onClearChat: PropTypes.func,
};

export { TABS };
