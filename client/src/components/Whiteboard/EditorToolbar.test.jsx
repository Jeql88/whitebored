import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EditorToolbar, { CanvasMenu } from "./EditorToolbar";

// Excalidraw's MainMenu only works inside an Excalidraw instance, which jsdom
// can't host. Stand in a faithful-enough menu: items are buttons, groups divide.
vi.mock("@excalidraw/excalidraw", () => {
  const MainMenu = ({ children }) => <div role="menu">{children}</div>;
  MainMenu.Item = ({ children, onSelect }) => (
    <button role="menuitem" onClick={onSelect}>{children}</button>
  );
  MainMenu.Separator = () => <hr />;
  MainMenu.DefaultItems = { ChangeCanvasBackground: () => <div>Canvas background</div> };
  return { MainMenu };
});
vi.mock("../UserMenu", () => ({ default: () => <button>Account menu</button> }));

const baseProps = (over = {}) => ({
  boardName: "Physics",
  role: "user",
  openPanel: null,
  theme: "light",
  presence: [],
  ...over,
});

const labels = () =>
  screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") || b.textContent);

describe("EditorToolbar", () => {
  it("renders the signed-in button set in order, with no Study and no Sign in", () => {
    render(<EditorToolbar {...baseProps()} />);
    expect(labels()).toEqual(["Back", "Comments", "AI", "Share", "Toggle theme", "Account menu"]);
    expect(screen.getByLabelText("Board name")).toHaveValue("Physics");
    expect(screen.queryByText(/study/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /sign in/i })).toBeNull();
  });

  it("shows Sign in for guests, before Comments, and no account menu", () => {
    render(<EditorToolbar {...baseProps({ role: "guest" })} />);
    const signIn = screen.getByRole("link", { name: /sign in/i });
    expect(signIn).toHaveAttribute("href", expect.stringContaining("/login?returnTo="));
    const comments = screen.getByRole("button", { name: "Comments" });
    expect(signIn.compareDocumentPosition(comments) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Account menu")).toBeNull();
  });

  it("marks only the open panel's button active", () => {
    const { rerender } = render(<EditorToolbar {...baseProps({ openPanel: "comments" })} />);
    expect(screen.getByRole("button", { name: "Comments" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "AI" })).toHaveAttribute("aria-pressed", "false");
    rerender(<EditorToolbar {...baseProps({ openPanel: "studio" })} />);
    expect(screen.getByRole("button", { name: "AI" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Comments" })).toHaveAttribute("aria-pressed", "false");
  });

  it("asks to toggle the panel it was clicked for", async () => {
    const onTogglePanel = vi.fn();
    render(<EditorToolbar {...baseProps({ onTogglePanel })} />);
    await userEvent.click(screen.getByRole("button", { name: "Comments" }));
    await userEvent.click(screen.getByRole("button", { name: "AI" }));
    expect(onTogglePanel.mock.calls).toEqual([["comments"], ["studio"]]);
  });

  it("fires back and theme callbacks; a guest's Share just copies the link", async () => {
    const p = { onBack: vi.fn(), onShare: vi.fn(), onToggleTheme: vi.fn(), onShareOpenChange: vi.fn() };
    render(<EditorToolbar {...baseProps({ ...p, role: "guest" })} />);
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    await userEvent.click(screen.getByRole("button", { name: "Toggle theme" }));
    expect(p.onBack).toHaveBeenCalled();
    expect(p.onShare).toHaveBeenCalled();
    expect(p.onShareOpenChange).not.toHaveBeenCalled();
    expect(p.onToggleTheme).toHaveBeenCalled();
  });

  it("shows other people's presence and follows the one clicked", async () => {
    const onFollow = vi.fn();
    const presence = [{ userId: "u2", socketId: "s2", username: "Ada Lovelace" }];
    render(<EditorToolbar {...baseProps({ presence, onFollow })} />);
    await userEvent.click(screen.getByRole("button", { name: /follow ada lovelace/i }));
    expect(onFollow).toHaveBeenCalledWith(presence[0]);
  });

  it("names the followed person's avatar as the way to stop following", () => {
    const presence = [{ userId: "u2", socketId: "s2", username: "Ada Lovelace" }];
    render(<EditorToolbar {...baseProps({ presence, followedSocketId: "s2" })} />);
    const avatar = screen.getByRole("button", { name: "Stop following Ada Lovelace" });
    expect(avatar).toHaveAttribute("aria-pressed", "true");
  });

  it("has no native title tooltips — every control is named and tooltipped", () => {
    const presence = [{ userId: "u2", socketId: "s2", username: "Ada Lovelace" }];
    const { container } = render(<EditorToolbar {...baseProps({ presence, role: "guest" })} />);
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
  });

  it("renames through the name field", async () => {
    const onBoardNameChange = vi.fn();
    const onRenameCommit = vi.fn();
    render(<EditorToolbar {...baseProps({ onBoardNameChange, onRenameCommit })} />);
    const input = screen.getByLabelText("Board name");
    await userEvent.type(input, "!");
    expect(onBoardNameChange).toHaveBeenCalledWith("Physics!");
    await userEvent.tab();
    expect(onRenameCommit).toHaveBeenCalled();
  });

  it("disables rename for guests", () => {
    render(<EditorToolbar {...baseProps({ role: "guest" })} />);
    expect(screen.getByLabelText("Board name")).toBeDisabled();
  });
});

// Slice 39: the share panel is a Radix Popover anchored to Share. The editor owns
// whether it is open; this harness plays the editor.
function SharingToolbar({ onShare = () => {} }) {
  const [open, setOpen] = React.useState(false);
  return (
    <EditorToolbar
      {...baseProps()}
      shareOpen={open}
      onShareOpenChange={setOpen}
      onShare={onShare}
      sharePanel={
        <div>
          <p>Share board</p>
          <button>Copy share link</button>
        </div>
      }
    />
  );
}

describe("the share popover", () => {
  const share = () => screen.getByRole("button", { name: "Share" });

  it("opens from Share, anchored as a dialog, and Share shows it is open", async () => {
    render(<SharingToolbar />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(share());
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Share board")).toBeInTheDocument();
    expect(share()).toHaveAttribute("aria-expanded", "true");
  });

  it("opens from the keyboard", async () => {
    render(<SharingToolbar />);
    share().focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("closes on Escape and gives focus back to Share", async () => {
    render(<SharingToolbar />);
    await userEvent.click(share());
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(share()).toHaveFocus();
  });

  it("closes on a click outside", async () => {
    render(<SharingToolbar />);
    await userEvent.click(share());
    await screen.findByRole("dialog");
    await userEvent.click(screen.getByLabelText("Board name"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not copy the link when a signed-in user opens it", async () => {
    const onShare = vi.fn();
    render(<SharingToolbar onShare={onShare} />);
    await userEvent.click(share());
    expect(onShare).not.toHaveBeenCalled();
  });
});

describe("CanvasMenu", () => {
  const menuProps = (over = {}) => ({
    gridMode: false,
    onExport: vi.fn(),
    onZoomToFit: vi.fn(),
    onToggleGrid: vi.fn(),
    onClearCanvas: vi.fn(),
    ...over,
  });

  it("groups its items as export | view | clear, with no Back to dashboard or OCR", () => {
    render(<CanvasMenu {...menuProps()} />);
    // Walk the menu in order, cutting a new group at every separator.
    const groups = [[]];
    for (const node of screen.getByRole("menu").children) {
      if (node.tagName === "HR") groups.push([]);
      else groups.at(-1).push(node.textContent);
    }
    expect(groups).toEqual([
      ["Export PNG", "Export PDF"],
      ["Zoom to fit", "Show grid", "Canvas background"],
      ["Clear canvas"],
    ]);
    expect(screen.queryByText(/back to dashboard/i)).toBeNull();
    // The board is read one way only — through chat.
    expect(screen.queryByText(/extract text|ocr/i)).toBeNull();
  });

  it("labels the grid item by current state and fires export with the format", async () => {
    const p = menuProps({ gridMode: true });
    render(<CanvasMenu {...p} />);
    await userEvent.click(screen.getByRole("menuitem", { name: "Hide grid" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Export PDF" }));
    expect(p.onToggleGrid).toHaveBeenCalled();
    expect(p.onExport).toHaveBeenCalledWith("pdf");
  });

  it("does not clear until confirmed, and Cancel has the default focus", async () => {
    const p = menuProps();
    render(<CanvasMenu {...p} />);
    await userEvent.click(screen.getByRole("menuitem", { name: "Clear canvas" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(p.onClearCanvas).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(p.onClearCanvas).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("menuitem", { name: "Clear canvas" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Clear canvas" }));
    expect(p.onClearCanvas).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("asks \"Clear the board for everyone?\" and pressing Enter on open does not clear", async () => {
    const p = menuProps();
    render(<CanvasMenu {...p} />);
    await userEvent.click(screen.getByRole("menuitem", { name: "Clear canvas" }));
    expect(screen.getByRole("alertdialog", { name: "Clear the board for everyone?" })).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    expect(p.onClearCanvas).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
