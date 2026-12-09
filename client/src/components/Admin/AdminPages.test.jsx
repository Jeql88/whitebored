// The admin pages on the shared controls (overhaul slice 45): Skeletons while
// loading, named icon buttons for every row action, the shared delete dialog,
// and named pagination.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";

const navigate = vi.fn();
const pending = {};
const later = (name) => () => new Promise((r) => { pending[name] = r; });
const api = {
  getAdminStats: vi.fn(),
  getAdminUsers: vi.fn(),
  deleteAdminUser: vi.fn(async () => ({})),
  verifyAdminUser: vi.fn(async () => ({})),
  getAdminBoards: vi.fn(),
  deleteAdminBoard: vi.fn(async () => ({})),
  getAdminLive: vi.fn(),
};

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));
vi.mock("../../api/admin", () => ({
  getAdminStats: (...a) => api.getAdminStats(...a),
  getAdminUsers: (...a) => api.getAdminUsers(...a),
  deleteAdminUser: (...a) => api.deleteAdminUser(...a),
  verifyAdminUser: (...a) => api.verifyAdminUser(...a),
  getAdminBoards: (...a) => api.getAdminBoards(...a),
  deleteAdminBoard: (...a) => api.deleteAdminBoard(...a),
  getAdminLive: (...a) => api.getAdminLive(...a),
}));
vi.mock("../../hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: true, checked: true }) }));

import AdminLayout from "./AdminLayout";
import AdminBoards from "./AdminBoards";
import AdminUsers from "./AdminUsers";
import AdminLive from "./AdminLive";
import AdminStats from "./AdminStats";
import { ThemeProvider } from "../../theme/ThemeContext";

const at = (ui, path = "/") =>
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </ThemeProvider>
  );

const now = new Date().toISOString();

beforeEach(() => {
  navigate.mockClear();
  Object.values(api).forEach((f) => f.mockReset());
  api.deleteAdminUser.mockResolvedValue({});
  api.verifyAdminUser.mockResolvedValue({});
  api.deleteAdminBoard.mockResolvedValue({});
});

describe("AdminLayout", () => {
  it("opens and closes the mobile menu from named buttons, and goes back to the app", async () => {
    at(
      <Routes>
        <Route path="/admin" element={<AdminLayout />} />
      </Routes>,
      "/admin"
    );
    await userEvent.click(screen.getByRole("button", { name: "Open admin menu" }));
    await userEvent.click(screen.getByRole("button", { name: "Close admin menu" }));
    await userEvent.click(screen.getByRole("button", { name: /back to app/i }));
    expect(navigate).toHaveBeenCalledWith("/whiteboards");
    expect(screen.getByRole("link", { name: /analytics/i })).toBeInTheDocument();
  });
});

describe("AdminBoards", () => {
  it("shows Skeletons while loading, then named open and delete buttons per board", async () => {
    api.getAdminBoards.mockImplementation(later("boards"));
    at(<AdminBoards />, "/admin/boards");
    expect(screen.getByRole("status", { name: /loading boards/i })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(0);

    pending.boards({ boards: [{ id: "b1", name: "Physics", ownerName: "Ada" }], total: 1, page: 1, pages: 1 });
    await userEvent.click(await screen.findByRole("button", { name: "Open Physics" }));
    expect(navigate).toHaveBeenCalledWith("/whiteboard/b1");

    await userEvent.click(screen.getByRole("button", { name: "Delete Physics" }));
    const dialog = screen.getByRole("dialog", { name: "Delete board?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(api.deleteAdminBoard).toHaveBeenCalledWith("b1");
  });

  it("pages with named buttons and clears a user filter", async () => {
    api.getAdminBoards.mockResolvedValue({ boards: [{ id: "b1", name: "Physics" }], total: 40, page: 1, pages: 2 });
    at(<AdminBoards />, "/admin/boards?userId=u1");
    expect(await screen.findByRole("button", { name: "Previous page" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(api.getAdminBoards).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(screen.getByText(/filtered by user/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear user filter" }));
    expect(screen.queryByText(/filtered by user/i)).toBeNull();
  });
});

describe("AdminUsers", () => {
  const users = {
    users: [{ id: "u1", name: "Ada", email: "ada@example.com", emailVerified: false, ownedBoards: 3, createdAt: now }],
    total: 1,
    page: 1,
    pages: 1,
  };

  it("verifies and deletes from named buttons", async () => {
    api.getAdminUsers.mockResolvedValue(users);
    at(<AdminUsers />, "/admin/users");
    await userEvent.click(await screen.findByRole("button", { name: "Verify ada@example.com" }));
    expect(api.verifyAdminUser).toHaveBeenCalledWith("u1");
    expect(screen.getByText("Not verified")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Delete ada@example.com" }));
    const dialog = screen.getByRole("dialog", { name: "Delete user?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(api.deleteAdminUser).toHaveBeenCalledWith("u1");
  });

  it("opens a user's boards from their board count", async () => {
    api.getAdminUsers.mockResolvedValue(users);
    at(<AdminUsers />, "/admin/users");
    await userEvent.click(await screen.findByRole("button", { name: "View 3 boards by ada@example.com" }));
    expect(navigate).toHaveBeenCalledWith("/admin/boards?userId=u1");
  });
});

describe("AdminLive", () => {
  it("opens a live board from a named button", async () => {
    api.getAdminLive.mockResolvedValue({
      totalOnline: 1,
      boards: [{ id: "b1", name: "Physics", users: [{ userId: "u1", username: "Ada" }] }],
    });
    at(<AdminLive />, "/admin/live");
    await userEvent.click(await screen.findByRole("button", { name: "Open Physics" }));
    expect(navigate).toHaveBeenCalledWith("/whiteboard/b1");
    expect(document.querySelector("[title]")).toBeNull();
  });
});

describe("AdminStats", () => {
  it("shows Skeletons while the numbers load", async () => {
    api.getAdminStats.mockImplementation(later("stats"));
    at(<AdminStats />, "/admin/stats");
    expect(screen.getByRole("status", { name: /loading analytics/i })).toBeInTheDocument();
    pending.stats({ totalUsers: 5, totalBoards: 9, dailyBoards: [] });
    expect(await screen.findByText("Total users")).toBeInTheDocument();
    expect(document.querySelector("[data-skeleton]")).toBeNull();
  });
});
