// The review card shown in chat before notes are written (overhaul slice 27,
// sketch-to-notes D3). Driven through the rendered UI; entries and callbacks are
// props, no network.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TranscriptionReview from "./TranscriptionReview";

const entries = [
  {
    cropId: "c1",
    segments: [
      { text: "Mitosis has", uncertain: false },
      { text: "[unclear]", uncertain: true },
      { text: "phases", uncertain: false },
    ],
  },
  { cropId: "c3", segments: [{ text: "anaphse", uncertain: true }] },
];

describe("TranscriptionReview", () => {
  it("shows each unclear word inside its line, so the user can tell what they meant", () => {
    render(<TranscriptionReview entries={entries} />);

    expect(screen.getByText("Mitosis has")).toBeInTheDocument();
    expect(screen.getByText("phases")).toBeInTheDocument();
    const fields = screen.getAllByRole("textbox");
    expect(fields).toHaveLength(2);
    // What the reader guessed is offered as a hint, not pre-filled as an answer.
    expect(fields[1]).toHaveAttribute("placeholder", "anaphse");
    expect(fields[1]).toHaveValue("");
  });

  it("confirms with only the words the user typed — the rest are left as they are", async () => {
    const onConfirm = vi.fn();
    render(<TranscriptionReview entries={entries} onConfirm={onConfirm} />);

    await userEvent.type(screen.getAllByRole("textbox")[0], "four");
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }));

    expect(onConfirm).toHaveBeenCalledWith([{ cropId: "c1", index: 1, text: "four" }]);
  });

  it("can be confirmed without correcting anything", async () => {
    const onConfirm = vi.fn();
    render(<TranscriptionReview entries={entries} onConfirm={onConfirm} />);

    await userEvent.click(screen.getByRole("button", { name: /confirm/i }));

    expect(onConfirm).toHaveBeenCalledWith([]);
  });

  it("cancels without confirming", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<TranscriptionReview entries={entries} onConfirm={onConfirm} onCancel={onCancel} />);

    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("once answered it is locked and says what happened", () => {
    render(<TranscriptionReview entries={entries} status="confirmed" />);

    expect(screen.queryByRole("button", { name: /confirm|cancel/i })).not.toBeInTheDocument();
    for (const field of screen.getAllByRole("textbox")) expect(field).toBeDisabled();
    expect(screen.getByText(/confirmed/i)).toBeInTheDocument();
  });
});
