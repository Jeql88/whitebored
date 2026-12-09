// The shared controls (overhaul slice 38), tested as a user or assistive technology
// meets them: role, accessible name, disabled and busy state, aria-pressed, the
// tooltip after focus, and whether a click fires. No class names, no colours.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Plus } from "lucide-react";
import Button from "./Button";
import IconButton from "./IconButton";
import Chip from "./Chip";

const spinnerIn = (el) => el.querySelector("[data-spinner]");

describe("Button", () => {
  it.each(["primary", "secondary", "ghost", "danger"])("the %s variant fires onClick", async (variant) => {
    const onClick = vi.fn();
    render(<Button variant={variant} onClick={onClick}>Save</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("does not fire when disabled", async () => {
    const onClick = vi.fn();
    render(<Button disabled onClick={onClick}>Save</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("while loading: busy, disabled, a spinner, and the label kept for its name and width", async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeDisabled();
    expect(spinnerIn(button)).not.toBeNull();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is not busy and shows no spinner otherwise", () => {
    render(<Button>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).not.toHaveAttribute("aria-busy");
    expect(spinnerIn(button)).toBeNull();
  });

  it("passes native button props through", () => {
    render(<Button type="submit" form="f1" data-x="1">Send</Button>);
    const button = screen.getByRole("button", { name: "Send" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toHaveAttribute("form", "f1");
    expect(button).toHaveAttribute("data-x", "1");
  });

  it("defaults to type=button, so it never submits a form by accident", () => {
    render(<Button>Go</Button>);
    expect(screen.getByRole("button", { name: "Go" })).toHaveAttribute("type", "button");
  });
});

describe("IconButton", () => {
  it("is named by its label", () => {
    render(<IconButton label="Comments"><Plus /></IconButton>);
    expect(screen.getByRole("button", { name: "Comments" })).toBeInTheDocument();
  });

  it("shows its label and shortcut in a tooltip on keyboard focus", async () => {
    render(<IconButton label="Comments" shortcut="C"><Plus /></IconButton>);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Comments" })).toHaveFocus();
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Comments");
    expect(tip).toHaveTextContent("C");
  });

  it("reflects active as aria-pressed, and leaves it off when not a toggle", () => {
    const { rerender } = render(<IconButton label="AI" active><Plus /></IconButton>);
    expect(screen.getByRole("button", { name: "AI" })).toHaveAttribute("aria-pressed", "true");
    rerender(<IconButton label="AI" active={false}><Plus /></IconButton>);
    expect(screen.getByRole("button", { name: "AI" })).toHaveAttribute("aria-pressed", "false");
    rerender(<IconButton label="AI"><Plus /></IconButton>);
    expect(screen.getByRole("button", { name: "AI" })).not.toHaveAttribute("aria-pressed");
  });

  it("fires onClick, but not when disabled or loading", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<IconButton label="Add" onClick={onClick}><Plus /></IconButton>);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<IconButton label="Add" onClick={onClick} disabled><Plus /></IconButton>);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    rerender(<IconButton label="Add" onClick={onClick} loading><Plus /></IconButton>);
    const button = screen.getByRole("button", { name: "Add" });
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("aria-busy", "true");
  });
});

describe("Chip", () => {
  it("idle: fires onClick", async () => {
    const onClick = vi.fn();
    render(<Chip onClick={onClick}>Notes</Chip>);
    const chip = screen.getByRole("button", { name: "Notes" });
    expect(chip).not.toHaveAttribute("aria-busy");
    await userEvent.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("running: shows a spinner, is busy, and can't be fired again", async () => {
    const onClick = vi.fn();
    render(<Chip running onClick={onClick}>Writing notes…</Chip>);
    const chip = screen.getByRole("button", { name: "Writing notes…" });
    expect(chip).toHaveAttribute("aria-busy", "true");
    expect(spinnerIn(chip)).not.toBeNull();
    await userEvent.click(chip);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("disabled: does not fire", async () => {
    const onClick = vi.fn();
    render(<Chip disabled onClick={onClick}>Flashcards</Chip>);
    const chip = screen.getByRole("button", { name: "Flashcards" });
    expect(chip).toBeDisabled();
    await userEvent.click(chip);
    expect(onClick).not.toHaveBeenCalled();
  });
});
