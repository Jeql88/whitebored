// The share panel's content on the shared controls (overhaul slice 45): the
// access settings are labelled segmented controls the owner alone can change,
// inviting is a form with a busy Invite button, and copying is a shared Button.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const api = { addCollaborator: vi.fn() };
vi.mock("../../api/whiteboard", () => ({
  addCollaborator: (...a) => api.addCollaborator(...a),
  removeCollaborator: vi.fn(async () => ({})),
  updateCollaboratorRole: vi.fn(async () => ({})),
}));

import SharePanel from "./SharePanel";

const props = (over = {}) => ({
  whiteboardId: "b1",
  shareMode: "edit",
  shareAccess: "anyone",
  boardCollaborators: [{ userId: "u2", name: "Grace", email: "grace@example.com", role: "editor" }],
  setBoardCollaborators: vi.fn(),
  isOwner: true,
  ownerName: "Ada",
  currentUserId: "me",
  onShareModeChange: vi.fn(),
  onShareAccessChange: vi.fn(),
  onClose: vi.fn(),
  onCopyLink: vi.fn(),
  copied: false,
  ...over,
});

beforeEach(() => {
  api.addCollaborator.mockReset();
});

describe("SharePanel", () => {
  it("lets the owner change who can open the board and what guests can do", async () => {
    const p = props();
    render(<SharePanel {...p} />);
    const access = screen.getByRole("group", { name: "Who can open the board" });
    expect(access).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anyone with link" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Restricted" }));
    expect(p.onShareAccessChange).toHaveBeenCalledWith("auth");
    await userEvent.click(screen.getByRole("button", { name: "Viewer" }));
    expect(p.onShareModeChange).toHaveBeenCalledWith("view");
  });

  it("locks the guest role while access is restricted", () => {
    render(<SharePanel {...props({ shareAccess: "auth" })} />);
    expect(screen.getByRole("button", { name: "Editor" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Viewer" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Restricted" })).not.toBeDisabled();
  });

  it("shows the settings locked to someone who isn't the owner", () => {
    render(<SharePanel {...props({ isOwner: false })} />);
    expect(screen.getByRole("button", { name: "Anyone with link" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Restricted" })).toBeDisabled();
    expect(screen.getByText(/only the board owner/i)).toBeInTheDocument();
  });

  it("invites by email, busy while it sends", async () => {
    let finish;
    api.addCollaborator.mockImplementation(() => new Promise((r) => { finish = r; }));
    const p = props();
    render(<SharePanel {...p} />);
    const invite = screen.getByRole("button", { name: /invite/i });
    expect(invite).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Email address to invite"), "alan@example.com");
    await userEvent.selectOptions(screen.getByLabelText("Role for the person you invite"), "viewer");
    await userEvent.click(invite);
    expect(api.addCollaborator).toHaveBeenCalledWith("b1", "alan@example.com", "viewer");
    expect(screen.getByRole("button", { name: /invite/i })).toHaveAttribute("aria-busy", "true");
    finish({ error: "No user with that email" });
    expect(await screen.findByText("No user with that email")).toBeInTheDocument();
  });

  it("names each collaborator's role picker, and copies the link", async () => {
    const p = props();
    render(<SharePanel {...p} />);
    expect(screen.getByLabelText("Role for Grace")).toHaveValue("editor");
    await userEvent.click(screen.getByRole("button", { name: /copy share link/i }));
    expect(p.onCopyLink).toHaveBeenCalled();
  });
});
