// The comments panel on the shared controls (overhaul slice 45): named icon
// buttons to close, delete your own comment, and send.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const api = {
  getComments: vi.fn(async () => [
    { _id: "c1", userId: "me", userName: "Ada", text: "Mine", createdAt: new Date().toISOString() },
    { _id: "c2", userId: "u2", userName: "Grace", text: "Theirs", createdAt: new Date().toISOString() },
  ]),
  addComment: vi.fn(async () => ({})),
  deleteComment: vi.fn(async () => ({})),
};
vi.mock("../../api/whiteboard", () => ({
  getComments: (...a) => api.getComments(...a),
  addComment: (...a) => api.addComment(...a),
  deleteComment: (...a) => api.deleteComment(...a),
}));

import CommentsSidebar from "./CommentsSidebar";

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockClear());
});

const renderPanel = (onClose = vi.fn()) => {
  render(<CommentsSidebar whiteboardId="b1" open onClose={onClose} currentUserId="me" socket={null} />);
  return onClose;
};

describe("CommentsSidebar", () => {
  it("closes from a named button", async () => {
    const onClose = renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Close comments" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("offers delete on your own comments only", async () => {
    renderPanel();
    await screen.findByText("Mine");
    const deletes = screen.getAllByRole("button", { name: /delete comment/i });
    expect(deletes).toHaveLength(1);
    await userEvent.click(deletes[0]);
    expect(api.deleteComment).toHaveBeenCalledWith("b1", "c1");
  });

  it("sends a comment from a named button", async () => {
    renderPanel();
    await userEvent.type(screen.getByLabelText("Add a comment"), "Nice");
    await userEvent.click(screen.getByRole("button", { name: "Send comment" }));
    expect(api.addComment).toHaveBeenCalledWith("b1", "Nice");
    expect(document.querySelector("[title]")).toBeNull();
  });
});
