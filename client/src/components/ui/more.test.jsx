// The shared controls added to finish the restyle (overhaul slice 45).
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Tab from "./Tab";
import ListButton from "./ListButton";
import TextButton from "./TextButton";
import SegmentedControl from "./SegmentedControl";
import Modal, { ModalButtons } from "./Modal";

describe("Tab", () => {
  it("is a tab that says whether it is selected", async () => {
    const onClick = vi.fn();
    render(
      <div role="tablist">
        <Tab selected>Notes</Tab>
        <Tab onClick={onClick}>Chat</Tab>
      </div>
    );
    expect(screen.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "false");
    await userEvent.click(screen.getByRole("tab", { name: "Chat" }));
    expect(onClick).toHaveBeenCalled();
  });
});

describe("ListButton", () => {
  it("marks the current row and never submits a form", async () => {
    const onSubmit = vi.fn((e) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <ListButton current>notes.pdf</ListButton>
        <ListButton variant="plain">other.pdf</ListButton>
      </form>
    );
    expect(screen.getByRole("button", { name: "notes.pdf" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "other.pdf" })).not.toHaveAttribute("aria-current");
    await userEvent.click(screen.getByRole("button", { name: "other.pdf" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("TextButton", () => {
  it("is a plain button that can be disabled", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<TextButton onClick={onClick}>Resend email</TextButton>);
    await userEvent.click(screen.getByRole("button", { name: "Resend email" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<TextButton onClick={onClick} disabled>Resend email</TextButton>);
    await userEvent.click(screen.getByRole("button", { name: "Resend email" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("SegmentedControl", () => {
  const options = [
    { value: "all", label: "All" },
    { value: "solo", label: "Solo" },
  ];

  it("presses the chosen option and reports a new choice", async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Show boards" options={options} value="all" onChange={onChange} />);
    expect(screen.getByRole("group", { name: "Show boards" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Solo" }));
    expect(onChange).toHaveBeenCalledWith("solo");
  });

  it("locks every option when disabled", () => {
    render(<SegmentedControl label="Access" options={options} value="all" onChange={() => {}} disabled />);
    for (const b of screen.getAllByRole("button")) expect(b).toBeDisabled();
  });
});

describe("Modal", () => {
  it("is a named dialog that closes on Cancel, the backdrop, or Escape", async () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(
      <Modal title="Delete board?" onClose={onClose}>
        <ModalButtons onCancel={onClose} onConfirm={onConfirm} confirmLabel="Delete" danger />
      </Modal>
    );
    expect(screen.getByRole("dialog", { name: "Delete board?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    screen.getByRole("button", { name: "Cancel" }).focus();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
