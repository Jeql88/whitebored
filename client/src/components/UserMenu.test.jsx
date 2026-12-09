// The account menu (overhaul slice 39): a Radix DropdownMenu. Tested as a user
// meets it — opening, the items, Escape closing it, and focus going back to the
// avatar it opened from.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const navigate = vi.fn();
const signOut = vi.fn(async () => {});
let isAdmin = false;

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));
vi.mock("../lib/auth-client", () => ({
  useSession: () => ({ data: { user: { name: "Ada Lovelace", email: "ada@example.com" } } }),
  authClient: { signOut: () => signOut() },
}));
vi.mock("../hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin }) }));

import UserMenu from "./UserMenu";

const renderMenu = () =>
  render(
    <MemoryRouter>
      <UserMenu />
    </MemoryRouter>
  );
const trigger = () => screen.getByRole("button", { name: /account menu/i });

beforeEach(() => {
  navigate.mockClear();
  signOut.mockClear();
  isAdmin = false;
});

describe("UserMenu", () => {
  it("opens from the avatar and lists the account actions", async () => {
    renderMenu();
    expect(screen.queryByRole("menu")).toBeNull();
    await userEvent.click(trigger());
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent("Signed in as Ada Lovelace");
    expect(screen.getByRole("menuitem", { name: /account settings/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /logout/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /admin panel/i })).toBeNull();
  });

  it("opens from the keyboard, and shows Admin panel to admins", async () => {
    isAdmin = true;
    renderMenu();
    trigger().focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("menuitem", { name: /admin panel/i })).toBeInTheDocument();
  });

  it("closes on Escape and gives focus back to the avatar", async () => {
    renderMenu();
    await userEvent.click(trigger());
    await screen.findByRole("menu");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it("goes to account settings, and logs out", async () => {
    renderMenu();
    await userEvent.click(trigger());
    await userEvent.click(await screen.findByRole("menuitem", { name: /account settings/i }));
    expect(navigate).toHaveBeenCalledWith("/account");

    await userEvent.click(trigger());
    await userEvent.click(await screen.findByRole("menuitem", { name: /logout/i }));
    expect(signOut).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/login");
  });
});
