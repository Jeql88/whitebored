import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StudioSidebar from "./StudioSidebar";

// The sidebar owns tab selection and shared chrome; the panels inside it are
// already covered by their own tests. So we assert what THIS component decides:
// one region, which panel is showing, and that the scope bar follows the tabs
// that actually generate study material.

const scope = {
  source: "notes",
  range: { kind: "all" },
  count: 10,
  difficulty: "mixed",
  format: "flashcards",
};

function renderSidebar(props = {}) {
  return render(
    <StudioSidebar
      activeTab="chat"
      onTabChange={() => {}}
      messages={[]}
      documents={[]}
      flags={[]}
      {...props}
    />
  );
}

describe("StudioSidebar", () => {
  it("is a single labelled region with a tab for each tool", () => {
    renderSidebar();

    expect(screen.getByRole("complementary", { name: /study tools/i })).toBeInTheDocument();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Chat", "Notes", "Documents"]);
  });

  it("opens on Chat when no tab is specified", () => {
    render(<StudioSidebar messages={[]} documents={[]} flags={[]} />);
    expect(screen.getByRole("tab", { name: /chat/i })).toHaveAttribute("aria-selected", "true");
  });

  it("shows only the active tab's panel, so the tools never fight for the same space", () => {
    renderSidebar({ activeTab: "documents" });

    expect(screen.getByRole("tabpanel")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /documents/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /chat/i })).toHaveAttribute("aria-selected", "false");
    // The chat panel is not merely hidden — it is not rendered at all.
    expect(screen.queryByRole("complementary", { name: /ai chat/i })).not.toBeInTheDocument();
  });

  it("reports the selected tab when another is clicked", async () => {
    const onTabChange = vi.fn();
    renderSidebar({ onTabChange });

    await userEvent.click(screen.getByRole("tab", { name: /documents/i }));

    expect(onTabChange).toHaveBeenCalledWith("documents");
  });

  it("hides the scope bar on tabs that only read, so it cannot mislead", () => {
    renderSidebar({ activeTab: "documents", scope });
    expect(screen.queryByRole("region", { name: /scope/i })).not.toBeInTheDocument();
  });

  it("closes from the header control", async () => {
    const onClose = vi.fn();
    renderSidebar({ onClose });

    await userEvent.click(screen.getByRole("button", { name: /close study tools/i }));

    expect(onClose).toHaveBeenCalled();
  });

  it("closes on Escape, the convention for an overlay surface", async () => {
    const onClose = vi.fn();
    renderSidebar({ onClose });

    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalled();
  });
});

// The panels were written to stand alone: in "docked" mode each carries its own
// w-80 width and left border. Nested inside the sidebar that produced a fixed,
// under-wide child with a spurious inner border. They render "embedded" here —
// content only — so the sidebar owns the frame.
describe("StudioSidebar — embedded panel chrome", () => {
  it("renders its panels without their own width or border", () => {
    renderSidebar({ activeTab: "chat" });

    const panel = screen.getByRole("complementary", { name: /ai chat/i });
    expect(panel).toHaveAttribute("data-variant", "embedded");
    // The sidebar sets the width; a nested w-80 would under-fill it.
    expect(panel.className).not.toMatch(/\bw-80\b/);
    expect(panel.className).not.toMatch(/\bborder-l\b/);
    expect(panel.className).toMatch(/\bw-full\b/);
  });

  it("still gives each panel its own accessible name, so the tools stay distinguishable", () => {
    renderSidebar({ activeTab: "documents" });
    expect(screen.getByRole("complementary", { name: /documents/i })).toBeInTheDocument();
  });
});

// The server picks the model and falls back between models on its own, so users
// no longer choose one (overhaul slice 31).
describe("StudioSidebar — no model picker", () => {
  it("offers no model choice, even when handed a list of models", () => {
    renderSidebar({ activeTab: "chat", aiModels: [{ id: "gemini-3.8-flash", label: "Flash 3.8" }] });
    expect(screen.queryByRole("combobox", { name: /model/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/flash 3\.8/i)).not.toBeInTheDocument();
  });
});

// Notes are a READ-ONLY viewer: they are written from chat, and this tab only
// shows what is saved.
describe("StudioSidebar — notes viewer", () => {
  const notesLines = [
    { text: "Cell biology", kind: "heading", sourceElementIds: [] },
    { text: "Mitochondria make ATP", kind: "key-point", sourceElementIds: ["e1"] },
  ];

  it("renders the saved lines as a document", () => {
    renderSidebar({ activeTab: "notes", notesLines });
    expect(screen.getByText("Cell biology")).toBeInTheDocument();
    expect(screen.getByText("Mitochondria make ATP")).toBeInTheDocument();
  });

  it("shows a line's source on the board when it is clicked", async () => {
    const onHighlight = vi.fn();
    renderSidebar({ activeTab: "notes", notesLines, onHighlight });

    await userEvent.click(screen.getByRole("button", { name: /mitochondria make atp/i }));

    expect(onHighlight).toHaveBeenCalledWith(["e1"], notesLines[1]);
  });

  it("renders a flag on its line and lets it be accepted or dismissed", async () => {
    const flag = { id: "f1", boardClaim: "Mitochondria make ATP", sourceClaim: "They make ADP", status: "open" };
    const onAcceptFlag = vi.fn();
    const onDismissFlag = vi.fn();
    renderSidebar({ activeTab: "notes", notesLines, flags: [flag], onAcceptFlag, onDismissFlag });

    expect(screen.getByText(/They make ADP/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /accept/i }));
    await userEvent.click(screen.getByRole("button", { name: /dismiss/i }));

    expect(onAcceptFlag).toHaveBeenCalledWith(flag);
    expect(onDismissFlag).toHaveBeenCalledWith(flag);
  });

  it("renders coverage gaps", () => {
    renderSidebar({
      activeTab: "notes",
      notesLines,
      coverageGaps: [{ id: "t1", label: "Meiosis", pageStart: 12, docId: "d1" }],
    });
    expect(screen.getByText("Meiosis")).toBeInTheDocument();
  });

  it("has no generate button and points an empty tab at the Notes chip in Chat", () => {
    renderSidebar({ activeTab: "notes", notesLines: [], scope });

    expect(screen.getByText(/notes chip in chat/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /generate|regenerate/i })).not.toBeInTheDocument();
  });

  it("does not show the scope bar, which moves into chat", () => {
    renderSidebar({ activeTab: "notes", notesLines, scope });
    expect(screen.queryByRole("region", { name: /scope/i })).not.toBeInTheDocument();
  });
});

// The chips are the way to ask for the three jobs without knowing any commands.
// They call the editor's callbacks directly — no text is sent or parsed.
describe("StudioSidebar — chat chips", () => {
  it("always shows Notes, Flashcards and Practise above the chat input", () => {
    renderSidebar({ activeTab: "chat" });

    for (const name of [/^notes$/i, /^flashcards$/i, /^practise$/i]) {
      expect(screen.getByRole("button", { name })).toBeEnabled();
    }
  });

  it("each chip fires its own callback without sending any text", async () => {
    const onNotes = vi.fn();
    const onFlashcards = vi.fn();
    const onPractise = vi.fn();
    const onSendChat = vi.fn();
    renderSidebar({ activeTab: "chat", onNotes, onFlashcards, onPractise, onSendChat });

    await userEvent.click(screen.getByRole("button", { name: /^notes$/i }));
    await userEvent.click(screen.getByRole("button", { name: /^flashcards$/i }));
    await userEvent.click(screen.getByRole("button", { name: /^practise$/i }));

    expect(onNotes).toHaveBeenCalledTimes(1);
    expect(onFlashcards).toHaveBeenCalledTimes(1);
    expect(onPractise).toHaveBeenCalledTimes(1);
    expect(onSendChat).not.toHaveBeenCalled();
  });

  it("shows the running chip as working and disables the rest until the job ends", () => {
    renderSidebar({ activeTab: "chat", aiJob: "notes" });

    const running = screen.getByRole("button", { name: /writing notes/i });
    expect(running).toBeDisabled();
    expect(running).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: /^flashcards$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^practise$/i })).toBeDisabled();
  });

  it("a notes reply is a summary with Open in Notes, which switches to the Notes tab", async () => {
    const onTabChange = vi.fn();
    const lines = [{ text: "Mitosis has four phases", kind: "key-point", sourceElementIds: ["s1"] }];
    renderSidebar({
      activeTab: "chat",
      onTabChange,
      messages: [
        { role: "user", text: "Notes" },
        { role: "assistant", text: "Wrote 1 note.", source: { bucket: "board", label: "from your board" }, artifact: { kind: "notes", lines } },
      ],
    });

    expect(screen.getByText("Wrote 1 note.")).toBeInTheDocument();
    // The notes document has one home — the Notes tab — so chat does not render it.
    expect(screen.queryByText(/Mitosis has four phases/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /open in notes/i }));
    expect(onTabChange).toHaveBeenCalledWith("notes");
  });

  it("offers no Open in Notes when the notes run wrote nothing", () => {
    renderSidebar({
      activeTab: "chat",
      messages: [{ role: "assistant", text: "I could not write notes.", artifact: { kind: "notes", lines: [] } }],
    });
    expect(screen.queryByRole("button", { name: /open in notes/i })).not.toBeInTheDocument();
  });
});

// "From:" decides what the chips and answers work from: the board and/or chosen
// documents. It edits the same per-board scope record typed scoping does.
describe("StudioSidebar — scope selector", () => {
  const docs = [
    { docId: "d1", filename: "Lecture 3.pdf", kind: "pdf" },
    { docId: "d2", filename: "Lecture 4.pdf", kind: "pdf" },
  ];
  const withFrom = (from) => ({ ...scope, from });

  it("summarises the scope as Board, Board + N docs, or N docs", () => {
    const { rerender } = render(
      <StudioSidebar activeTab="chat" documents={docs} scope={withFrom({ board: true, docIds: null })} />
    );
    expect(screen.getByRole("button", { name: /from: board \+ 2 docs/i })).toBeInTheDocument();

    rerender(<StudioSidebar activeTab="chat" documents={docs} scope={withFrom({ board: true, docIds: [] })} />);
    expect(screen.getByRole("button", { name: /^from: board$/i })).toBeInTheDocument();

    rerender(<StudioSidebar activeTab="chat" documents={docs} scope={withFrom({ board: false, docIds: ["d1", "d2"] })} />);
    expect(screen.getByRole("button", { name: /^from: 2 docs$/i })).toBeInTheDocument();

    rerender(<StudioSidebar activeTab="chat" documents={docs} scope={withFrom({ board: true, docIds: ["d2"] })} />);
    expect(screen.getByRole("button", { name: /from: board \+ 1 doc$/i })).toBeInTheDocument();
  });

  it("lists the board and each document, and reports a change as a new scope", async () => {
    const onScopeChange = vi.fn();
    renderSidebar({ documents: docs, scope: withFrom({ board: true, docIds: null }), onScopeChange });

    await userEvent.click(screen.getByRole("button", { name: /^from:/i }));
    expect(screen.getByRole("checkbox", { name: "Board" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Lecture 3.pdf" })).toBeChecked();

    await userEvent.click(screen.getByRole("checkbox", { name: "Lecture 3.pdf" }));
    expect(onScopeChange).toHaveBeenLastCalledWith(withFrom({ board: true, docIds: ["d2"] }));

    await userEvent.click(screen.getByRole("checkbox", { name: "Board" }));
    expect(onScopeChange).toHaveBeenLastCalledWith(withFrom({ board: false, docIds: null }));
  });

  it("will not let the last source be unticked", async () => {
    renderSidebar({ documents: [], scope: withFrom({ board: true, docIds: null }), onScopeChange: vi.fn() });

    await userEvent.click(screen.getByRole("button", { name: /^from:/i }));
    expect(screen.getByRole("checkbox", { name: "Board" })).toBeDisabled();
  });

  it("closes on Escape and gives focus back to From", async () => {
    renderSidebar({ documents: docs, scope: withFrom({ board: true, docIds: null }), onScopeChange: vi.fn() });
    const trigger = screen.getByRole("button", { name: /^from:/i });

    await userEvent.click(trigger);
    expect(screen.getByRole("checkbox", { name: "Board" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("checkbox", { name: "Board" })).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("follows a scope set by typing in chat", () => {
    const { rerender } = render(
      <StudioSidebar activeTab="chat" documents={docs} scope={withFrom({ board: true, docIds: null })} />
    );
    // The server pushes the typed scope; the editor passes it straight down.
    rerender(<StudioSidebar activeTab="chat" documents={docs} scope={withFrom({ board: false, docIds: ["d1"] })} />);
    expect(screen.getByRole("button", { name: /^from: 1 doc$/i })).toBeInTheDocument();
  });
});

describe("StudioSidebar — review card in chat", () => {
  const review = {
    role: "assistant",
    text: "I couldn't make out 1 word on your board.",
    artifact: { kind: "review", entries: [{ cropId: "c1", segments: [{ text: "[unclear]", uncertain: true }] }] },
  };

  it("renders the card inside the chat and sends the confirm and cancel answers", async () => {
    const onReviewConfirm = vi.fn();
    const onReviewCancel = vi.fn();
    renderSidebar({ activeTab: "chat", messages: [review], onReviewConfirm, onReviewCancel });

    const card = screen.getByRole("region", { name: /transcription review/i });
    expect(screen.getByRole("complementary", { name: /ai chat/i })).toContainElement(card);

    await userEvent.type(screen.getByRole("textbox", { name: /unclear word 1/i }), "telophase");
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }));
    expect(onReviewConfirm).toHaveBeenCalledWith(0, [{ cropId: "c1", index: 0, text: "telophase" }]);

    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onReviewCancel).toHaveBeenCalledWith(0);
  });
});

describe("StudioSidebar — chat history", () => {
  it("Clear chat fires its callback", async () => {
    const onClearChat = vi.fn();
    renderSidebar({ activeTab: "chat", messages: [{ role: "user", text: "hi" }], onClearChat });

    await userEvent.click(screen.getByRole("button", { name: /clear chat/i }));

    expect(onClearChat).toHaveBeenCalled();
  });

  it("a notes reply restored from history still opens the Notes tab", async () => {
    const onTabChange = vi.fn();
    renderSidebar({
      activeTab: "chat",
      onTabChange,
      // Saved turns keep a summary of what was made, not the notes themselves.
      messages: [{ role: "assistant", text: "Wrote 12 notes.", artifact: { kind: "notes", count: 12 } }],
    });

    await userEvent.click(screen.getByRole("button", { name: /open in notes/i }));
    expect(onTabChange).toHaveBeenCalledWith("notes");
  });

  it("a review restored from history is text only — it can no longer be answered", () => {
    renderSidebar({
      activeTab: "chat",
      messages: [{ role: "assistant", text: "I couldn't make out 2 words.", artifact: { kind: "review", count: 2 } }],
    });
    expect(screen.queryByRole("region", { name: /transcription review/i })).not.toBeInTheDocument();
  });

  // Slice 41: panels show a placeholder while their data loads, rather than an
  // empty state that then jumps.
  describe("while loading", () => {
    const placeholders = (container) => container.querySelectorAll("[data-skeleton]").length;

    it("the Notes tab shows skeletons, not 'No notes yet'", () => {
      const { container } = renderSidebar({ activeTab: "notes", notesLines: [], notesLoading: true });
      expect(placeholders(container)).toBeGreaterThan(0);
      expect(screen.queryByText(/no notes yet/i)).toBeNull();
      expect(screen.getByRole("status")).toHaveTextContent(/loading notes/i);
    });

    it("the Documents tab shows skeletons, not 'No documents yet'", () => {
      const { container } = renderSidebar({ activeTab: "documents", documentsLoading: true });
      expect(placeholders(container)).toBeGreaterThan(0);
      expect(screen.queryByText(/no documents yet/i)).toBeNull();
      expect(screen.getByRole("status")).toHaveTextContent(/loading documents/i);
    });

    it("loaded notes show at once, even while a refresh is in flight", () => {
      const { container } = renderSidebar({
        activeTab: "notes",
        notesLines: [{ id: "l1", text: "Mitosis has four phases", kind: "bullet" }],
        notesLoading: true,
      });
      expect(placeholders(container)).toBe(0);
      expect(screen.getByText("Mitosis has four phases")).toBeInTheDocument();
    });

    it("once loaded, the empty states come back", () => {
      renderSidebar({ activeTab: "notes", notesLines: [], notesLoading: false });
      expect(screen.getByText(/no notes yet/i)).toBeInTheDocument();
    });
  });

  it("closes from a named close button", async () => {
    const onClose = vi.fn();
    renderSidebar({ onClose });
    await userEvent.click(screen.getByRole("button", { name: "Close study tools" }));
    expect(onClose).toHaveBeenCalled();
  });
});
