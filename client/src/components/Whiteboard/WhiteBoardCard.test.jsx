// A dashboard board card (overhaul slice 43): its "More options" menu is a Radix
// DropdownMenu on the shared IconButton, and the rename/delete dialogs use the
// shared Button. Tested as a user meets them.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const navigate = vi.fn();
const api = {
  deleteWhiteboard: vi.fn(async () => ({})),
  updateWhiteboard: vi.fn(async () => ({})),
  duplicateWhiteboard: vi.fn(async () => ({ _id: "b2", name: "Copy of Physics" })),
};

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));
vi.mock("../../lib/auth-client", () => ({
  useSession: () => ({ data: { user: { id: "me" } } }),
}));
vi.mock("../../api/whiteboard", () => ({
  deleteWhiteboard: (...a) => api.deleteWhiteboard(...a),
  updateWhiteboard: (...a) => api.updateWhiteboard(...a),
  duplicateWhiteboard: (...a) => api.duplicateWhiteboard(...a),
}));

import WhiteboardCard from "./WhiteBoardCard.jsx";

const board = (over = {}) => ({
  _id: "b1",
  name: "Physics",
  userId: "me",
  updatedAt: new Date().toISOString(),
  ...over,
});

const handlers = () => ({ onDelete: vi.fn(), onRename: vi.fn(), onDuplicate: vi.fn() });

const renderCard = (wb = board(), props = handlers(), extra = {}) => {
  render(
    <MemoryRouter>
      <WhiteboardCard whiteboard={wb} {...props} {...extra} />
    </MemoryRouter>
  );
  return props;
};
const trigger = () => screen.getByRole("button", { name: "More options for Physics" });

beforeEach(() => {
  navigate.mockClear();
  Object.values(api).forEach((f) => f.mockClear());
});

describe("WhiteboardCard", () => {
  it("opens the board when the card is clicked", async () => {
    renderCard();
    await userEvent.click(screen.getByText("Physics"));
    expect(navigate).toHaveBeenCalledWith("/whiteboard/b1");
  });

  it("opens its menu from the More options button without opening the board", async () => {
    renderCard();
    expect(screen.queryByRole("menu")).toBeNull();
    await userEvent.click(trigger());
    await screen.findByRole("menu");
    for (const name of [/open in new tab/i, /rename/i, /duplicate/i, /delete/i]) {
      expect(screen.getByRole("menuitem", { name })).toBeInTheDocument();
    }
    expect(navigate).not.toHaveBeenCalled();
  });

  it("shows only Open in new tab on a board shared with you", async () => {
    renderCard(board({ userId: "someone-else" }));
    await userEvent.click(trigger());
    await screen.findByRole("menu");
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
    expect(screen.getByText("Shared")).toBeInTheDocument();
  });

  it("closes the menu on Escape and gives focus back to its button", async () => {
    renderCard();
    await userEvent.click(trigger());
    await screen.findByRole("menu");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger()).toHaveFocus();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("renames from the menu", async () => {
    const props = renderCard();
    await userEvent.click(trigger());
    await userEvent.click(await screen.findByRole("menuitem", { name: /rename/i }));
    const input = await screen.findByRole("textbox");
    await userEvent.clear(input);
    await userEvent.type(input, "Chemistry");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(api.updateWhiteboard).toHaveBeenCalledWith("b1", "Chemistry");
    expect(props.onRename).toHaveBeenCalledWith("b1", "Chemistry", expect.any(String));
  });

  it("asks before deleting, and deletes on confirm", async () => {
    const props = renderCard();
    await userEvent.click(trigger());
    await userEvent.click(await screen.findByRole("menuitem", { name: /delete/i }));
    expect(await screen.findByText(/cannot be undone/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(api.deleteWhiteboard).toHaveBeenCalledWith("b1");
    expect(props.onDelete).toHaveBeenCalledWith("b1");
  });

  it("duplicates from the menu", async () => {
    const props = renderCard();
    await userEvent.click(trigger());
    await userEvent.click(await screen.findByRole("menuitem", { name: /duplicate/i }));
    expect(api.duplicateWhiteboard).toHaveBeenCalledWith("b1");
    expect(props.onDuplicate).toHaveBeenCalledWith({ _id: "b2", name: "Copy of Physics" });
  });

  it("names the people on the board without a title tooltip", () => {
    renderCard(board(), handlers(), { activeUsers: [{ userId: "u1", username: "Ada Lovelace" }] });
    expect(screen.getByLabelText("Ada Lovelace is on this board")).toBeInTheDocument();
    expect(document.querySelector("[title]")).toBeNull();
  });
});
