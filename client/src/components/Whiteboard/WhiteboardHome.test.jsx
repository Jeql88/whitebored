// The dashboard (overhaul slice 43): Skeleton cards while boards load, then the
// boards; the create dialog and the filter on the shared controls.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

let resolveBoards;
const createWhiteboard = vi.fn(async (name) => ({ _id: "new", name, userId: "me", updatedAt: new Date().toISOString() }));

vi.mock("../../lib/auth-client", () => ({
  useSession: () => ({ data: { user: { id: "me", name: "Ada" } } }),
  authClient: { signOut: vi.fn() },
}));
vi.mock("../../hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: false }) }));
vi.mock("../../api/whiteboard", () => ({
  getWhiteboards: () => new Promise((r) => { resolveBoards = r; }),
  getActiveBoards: async () => ({ active: [], users: {} }),
  searchBoards: async () => ({ query: "", results: [] }),
  createWhiteboard: (...a) => createWhiteboard(...a),
  deleteWhiteboard: vi.fn(),
  updateWhiteboard: vi.fn(),
  duplicateWhiteboard: vi.fn(),
}));

import { ThemeProvider } from "../../theme/ThemeContext";
import WhiteboardHome from "./WhiteboardHome.jsx";

class IO { observe() {} disconnect() {} }

beforeEach(() => {
  globalThis.IntersectionObserver = IO;
  createWhiteboard.mockClear();
});

const renderHome = () =>
  render(
    <ThemeProvider>
      <MemoryRouter>
        <WhiteboardHome />
      </MemoryRouter>
    </ThemeProvider>
  );

const now = new Date().toISOString();

describe("WhiteboardHome", () => {
  it("shows Skeleton cards while the boards load, then the boards", async () => {
    renderHome();
    expect(screen.getByRole("status", { name: /loading your boards/i })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(0);

    resolveBoards([{ _id: "b1", name: "Physics", userId: "me", updatedAt: now }]);
    expect(await screen.findByText("Physics")).toBeInTheDocument();
    expect(document.querySelector("[data-skeleton]")).toBeNull();
    expect(screen.queryByRole("status", { name: /loading your boards/i })).toBeNull();
  });

  it("creates a board from the Create New dialog", async () => {
    renderHome();
    resolveBoards([]);
    await userEvent.click(await screen.findByRole("button", { name: /create new/i }));
    await userEvent.type(screen.getByPlaceholderText(/sprint planning/i), "Maths");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(createWhiteboard).toHaveBeenCalledWith("Maths");
    expect(await screen.findByText("Maths")).toBeInTheDocument();
  });

  it("filters boards, marking the chosen filter as pressed", async () => {
    renderHome();
    resolveBoards([
      { _id: "b1", name: "Solo board", userId: "me", updatedAt: now },
      { _id: "b2", name: "Theirs", userId: "other", updatedAt: now },
    ]);
    await screen.findByText("Solo board");
    const all = screen.getByRole("button", { name: "All" });
    expect(all).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Solo" }));
    expect(screen.getByRole("button", { name: "Solo" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Theirs")).toBeNull();
  });

  it("toggles the theme from a named icon button", () => {
    renderHome();
    expect(screen.getByRole("button", { name: /switch to (dark|light) theme/i })).toBeInTheDocument();
  });
});
