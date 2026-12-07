import React, { useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { Sparkles, FileText, X } from "lucide-react";

import ChatPanel from "./ChatPanel";
import DocumentsPanel from "./DocumentsPanel";
import ScopeBar from "./ScopeBar";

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

// Three destinations, not five. Fact-check and coverage were their own tabs, but
// neither is a place you go — a contradiction is a property of a specific note
// line, and a gap is something missing from the notes as a whole. Both now render
// inside the notes document itself, where the thing they describe actually is.
// Two destinations. Notes had its own tab, which meant two ways to do the same
// thing: chat could already write notes, and the tab duplicated it with a second
// button and a second mental model. Notes are now a RESULT that appears in the
// conversation that asked for them, so there is one place to ask for anything.
const TABS = [
  { id: "chat", label: "Chat", Icon: Sparkles },
  { id: "documents", label: "Documents", Icon: FileText },
];

export default function StudioSidebar({
  activeTab = "notes",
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
  scope,
  scopeDiff,
  matchedTopics,
  onScopeChange,
  onConfirmScope,
  onGenerateStudy,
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

  // The scope bar drives study generation, so it belongs with the tabs that make
  // study material — not with the document reader or the fact-check list.
  // Scope governs what a generate run covers, so it belongs with the notes.
  const showScope = activeTab === "notes";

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
            // Notes are a RESULT in the conversation now, so the renderer and the
            // things it needs (highlighting a line back to the board, fact-check
            // flags, coverage gaps) travel with the transcript.
            onHighlight={onHighlight}
            flags={flags}
            coverageGaps={coverageGaps}
            onAcceptFlag={onAcceptFlag}
            onDismissFlag={onDismissFlag}
            onCitationClick={onCitationClick}
          />
          </>
        )}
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

      {/* Scope is the contract for what a generate run covers, so it sits directly
          above the action it governs rather than inside a tab that can scroll away. */}
      {showScope && scope && (
        <ScopeBar
          scope={scope}
          diff={scopeDiff}
          matchedTopics={matchedTopics}
          onScopeChange={onScopeChange}
          onConfirmScope={onConfirmScope}
          onGenerate={onGenerateStudy}
        />
      )}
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
  scope: PropTypes.object,
  scopeDiff: PropTypes.object,
  matchedTopics: PropTypes.arrayOf(PropTypes.string),
  onScopeChange: PropTypes.func,
  onConfirmScope: PropTypes.func,
  onGenerateStudy: PropTypes.func,
};

export { TABS };
