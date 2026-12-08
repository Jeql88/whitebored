// Behaviour tests for the AI Chat panel (slice #13, D10/D11), driven through the
// rendered UI with Testing Library (query by role/text, drive with user-event) —
// never implementation details. Messages and callbacks are injected as props (the
// seam): no live socket, no model. The panel just renders the conversation and its
// provenance tags, and reports a sent question through onSend.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ChatPanel from "./ChatPanel";

function boardMsg(over = {}) {
  return {
    role: "assistant",
    text: "Approval comes before review.",
    source: { bucket: "board", label: "from your board", addableToNotes: true },
    ...over,
  };
}

function docMsg(over = {}) {
  return {
    role: "assistant",
    text: "Mitochondria are the powerhouse of the cell.",
    source: {
      bucket: "document",
      label: "from biology.pdf, p.3",
      docId: "doc1",
      page: 3,
      addableToNotes: true,
    },
    ...over,
  };
}

function generalMsg(over = {}) {
  return {
    role: "assistant",
    text: "Photosynthesis converts light into sugar.",
    source: { bucket: "general", label: "general knowledge", addableToNotes: false },
    ...over,
  };
}

describe("ChatPanel", () => {
  it("renders a board answer with its 'from your board' provenance tag (story 17)", () => {
    render(<ChatPanel messages={[boardMsg()]} />);
    expect(screen.getByText("Approval comes before review.")).toBeInTheDocument();
    expect(screen.getByText("from your board")).toBeInTheDocument();
  });

  it("renders a document answer with its 'from [doc], p.N' tag (story 17)", () => {
    render(<ChatPanel messages={[docMsg()]} />);
    expect(screen.getByText("from biology.pdf, p.3")).toBeInTheDocument();
  });

  it("marks the general-knowledge tag as visually distinct (story 18, D11)", () => {
    render(<ChatPanel messages={[generalMsg()]} />);
    const tag = screen.getByText("general knowledge");
    // The distinct styling is signalled by a data attribute the test can assert on
    // without coupling to exact classes — the general bucket must be marked apart.
    expect(tag).toHaveAttribute("data-bucket", "general");
  });

  it("tags each bucket with its own data-bucket so the three are distinguishable", () => {
    render(
      <ChatPanel messages={[boardMsg(), docMsg(), generalMsg()]} />
    );
    expect(screen.getByText("from your board")).toHaveAttribute("data-bucket", "board");
    expect(screen.getByText("from biology.pdf, p.3")).toHaveAttribute("data-bucket", "document");
    expect(screen.getByText("general knowledge")).toHaveAttribute("data-bucket", "general");
  });

  it("sends a typed question through onSend and clears the input (story 16)", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<ChatPanel messages={[]} onSend={onSend} />);

    const input = screen.getByPlaceholderText(/ask/i);
    await user.type(input, "What is the order?");
    await user.click(screen.getByRole("button", { name: /send/i }));

    expect(onSend).toHaveBeenCalledWith("What is the order?");
    expect(input).toHaveValue("");
  });

  it("does not send a blank question", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<ChatPanel messages={[]} onSend={onSend} />);

    await user.click(screen.getByRole("button", { name: /send/i }));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("shows a working state while an answer is pending (story 56)", () => {
    render(<ChatPanel messages={[]} pending />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("renders the user's own questions in the transcript", () => {
    render(
      <ChatPanel
        messages={[{ role: "user", text: "What is the order?" }, boardMsg()]}
      />
    );
    expect(screen.getByText("What is the order?")).toBeInTheDocument();
    expect(screen.getByText("Approval comes before review.")).toBeInTheDocument();
  });

  it("offers Add to notes only on board/document answers, never general (story 19)", async () => {
    const user = userEvent.setup();
    const onAddToNotes = vi.fn();
    render(
      <ChatPanel
        messages={[boardMsg(), generalMsg()]}
        onAddToNotes={onAddToNotes}
      />
    );

    // Exactly one addable answer here (the board one) → exactly one add button.
    const addButtons = screen.getAllByRole("button", { name: /add to notes/i });
    expect(addButtons).toHaveLength(1);

    await user.click(addButtons[0]);
    expect(onAddToNotes).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Approval comes before review." })
    );
  });

  // Slice 32: streaming answers with Stop.
  describe("a streaming answer", () => {
    it("shows the text as it arrives, replacing the thinking line", () => {
      const { rerender } = render(<ChatPanel messages={[]} pending streamingText={null} />);
      expect(screen.getByRole("status")).toHaveTextContent("Thinking");

      rerender(<ChatPanel messages={[]} pending streamingText="Approval" />);
      expect(screen.getByTestId("streaming-reply")).toHaveTextContent("Approval");
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      rerender(<ChatPanel messages={[]} pending streamingText="Approval comes before" />);
      expect(screen.getByTestId("streaming-reply")).toHaveTextContent("Approval comes before");
    });

    it("offers Stop only while a reply streams", () => {
      const onStop = vi.fn();
      const { rerender } = render(<ChatPanel messages={[]} onStop={onStop} />);
      expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();

      rerender(<ChatPanel messages={[]} pending onStop={onStop} />);
      expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();

      rerender(<ChatPanel messages={[]} pending streamingText="Approval" onStop={onStop} />);
      expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();

      rerender(<ChatPanel messages={[boardMsg()]} onStop={onStop} />);
      expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Send" })).toBeInTheDocument();
    });

    it("Stop keeps the partial text and frees the input at once", async () => {
      const user = userEvent.setup();
      const onStop = vi.fn();
      const onSend = vi.fn();
      const { rerender } = render(
        <ChatPanel messages={[]} pending streamingText="Approval comes" onStop={onStop} onSend={onSend} />
      );
      await user.click(screen.getByRole("button", { name: "Stop" }));
      expect(onStop).toHaveBeenCalledTimes(1);

      // The caller releases pending straight away; the partial text stays shown.
      rerender(<ChatPanel messages={[]} streamingText="Approval comes" onStop={onStop} onSend={onSend} />);
      expect(screen.getByTestId("streaming-reply")).toHaveTextContent("Approval comes");
      await user.type(screen.getByPlaceholderText(/ask about your board/i), "Next question{enter}");
      expect(onSend).toHaveBeenCalledWith("Next question");

      // Then the stopped reply lands in the transcript, marked as stopped.
      rerender(
        <ChatPanel messages={[boardMsg({ text: "Approval comes", stopped: true })]} onStop={onStop} />
      );
      expect(screen.getByText("Approval comes")).toBeInTheDocument();
      expect(screen.getByText("Stopped")).toBeInTheDocument();
      expect(screen.queryByTestId("streaming-reply")).not.toBeInTheDocument();
    });
  });

  // Slice 35: chat asks before replacing notes.
  describe("the replace question", () => {
    const ask = (over = {}) => ({
      role: "assistant",
      text: "Replace your 14 notes?",
      source: { bucket: "general", label: "confirm", addableToNotes: false },
      artifact: { kind: "confirm", action: "notes", count: 14, ...over },
    });

    it("answers Yes", async () => {
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      render(<ChatPanel messages={[{ role: "user", text: "notes please" }, ask()]} onConfirm={onConfirm} />);

      await user.click(screen.getByRole("button", { name: /yes, replace/i }));
      expect(onConfirm).toHaveBeenCalledWith(1, "yes");
    });

    it("answers No", async () => {
      const user = userEvent.setup();
      const onConfirm = vi.fn();
      render(<ChatPanel messages={[ask()]} onConfirm={onConfirm} />);

      await user.click(screen.getByRole("button", { name: /no, keep/i }));
      expect(onConfirm).toHaveBeenCalledWith(0, "no");
    });

    it("can't be answered twice, or once it is closed", () => {
      render(<ChatPanel messages={[ask({ status: "yes" }), ask({ status: "closed" })]} onConfirm={vi.fn()} />);
      expect(screen.queryByRole("button", { name: /yes, replace/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /no, keep/i })).not.toBeInTheDocument();
    });
  });

  // Slice 36: typed errors, in chat, with Retry.
  describe("an error", () => {
    const failed = (error) => ({ role: "assistant", error, retry: { kind: "message", text: "hi" } });

    it.each([
      [{ code: "busy" }, /all models are busy right now/i],
      [{ code: "read_failed" }, /couldn't read your board/i],
      [{ code: "forbidden" }, /don't have access to this board/i],
      [{ code: "failed" }, /something went wrong/i],
      [{ code: "a_code_from_the_future" }, /something went wrong/i],
    ])("%o renders its own message", (error, text) => {
      render(<ChatPanel messages={[failed(error)]} onRetry={vi.fn()} />);
      expect(screen.getByText(text)).toBeInTheDocument();
    });

    it("says when a used-up daily limit resets", () => {
      const resetsAt = new Date(2026, 11, 10, 0, 0).toISOString();
      render(<ChatPanel messages={[failed({ code: "limit", resetsAt })]} onRetry={vi.fn()} />);
      const time = new Date(resetsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      expect(screen.getByText(new RegExp(`limit reached.*resets at ${time}`, "i"))).toBeInTheDocument();
    });

    it("Retry resends the request that failed", async () => {
      const user = userEvent.setup();
      const onRetry = vi.fn();
      render(<ChatPanel messages={[{ role: "user", text: "hi" }, failed({ code: "busy" })]} onRetry={onRetry} />);

      await user.click(screen.getByRole("button", { name: "Retry" }));
      expect(onRetry).toHaveBeenCalledWith(1);
    });

    it("a waiting request shows what it is waiting for", () => {
      render(<ChatPanel messages={[]} pending statusText="Waiting for the AI…" />);
      expect(screen.getByRole("status")).toHaveTextContent("Waiting for the AI…");
    });
  });
});
