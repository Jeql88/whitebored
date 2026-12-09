// The shared toast and skeleton (overhaul slice 40).
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import Toaster from "./Toast";
import { toast, TOAST_MS } from "./toastStore";
import Skeleton from "./Skeleton";

afterEach(() => {
  act(() => toast.clear());
  vi.useRealTimers();
});

describe("toast", () => {
  it.each([
    ["info", (m) => toast(m), "status", "Info: "],
    ["success", (m) => toast.success(m), "status", "Success: "],
    ["error", (m) => toast.error(m), "alert", "Error: "],
  ])("a %s toast says what kind it is", (_kind, show, role, prefix) => {
    render(<Toaster />);
    act(() => show("Board saved"));
    expect(screen.getByRole(role)).toHaveTextContent(`${prefix}Board saved`);
  });

  it("dismisses itself", () => {
    vi.useFakeTimers();
    render(<Toaster />);
    act(() => toast.success("Added lecture.pdf."));
    expect(screen.getByText("Added lecture.pdf.")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(TOAST_MS + 50));
    expect(screen.queryByText("Added lecture.pdf.")).toBeNull();
  });

  it("can be dismissed early", () => {
    render(<Toaster />);
    act(() => toast.error("Couldn't upload that file."));
    act(() => screen.getByRole("button", { name: "Dismiss" }).click());
    expect(screen.queryByText("Couldn't upload that file.")).toBeNull();
  });

  it("shows nothing until something is toasted", () => {
    render(<Toaster />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Skeleton", () => {
  it("renders a placeholder block that assistive technology skips", () => {
    const { container } = render(<Skeleton className="h-4 w-24" />);
    const block = container.querySelector("[data-skeleton]");
    expect(block).not.toBeNull();
    expect(block).toHaveAttribute("aria-hidden", "true");
  });

  it("renders several lines when asked", () => {
    const { container } = render(<Skeleton lines={3} />);
    expect(container.querySelectorAll("[data-skeleton]")).toHaveLength(3);
  });
});
