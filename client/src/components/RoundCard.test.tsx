import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useTheme } from "../hooks/useTheme";
import { RoundCard } from "./RoundCard";

describe("RoundCard", () => {
  it("stays away when someone arrives in a round already under way", () => {
    render(<RoundCard roundNumber={3} />);

    expect(screen.queryByText("Round 3")).not.toBeInTheDocument();
  });

  it("announces a new round to the eye only, and leaves when its wipe ends", () => {
    const { rerender } = render(<RoundCard roundNumber={3} />);

    rerender(<RoundCard roundNumber={4} />);
    const card = screen.getByText("Round 4");
    expect(card).toHaveAttribute("aria-hidden", "true");

    // jsdom has no AnimationEvent, so React listens for the prefixed event name there.
    fireEvent(card, new Event("webkitAnimationEnd", { bubbles: true }));
    expect(screen.queryByText("Round 4")).not.toBeInTheDocument();
  });

  it("is not shown in Calm", () => {
    const theme = renderHook(() => useTheme());
    act(() => theme.result.current.setPreference("dark"));
    const { rerender } = render(<RoundCard roundNumber={3} />);

    rerender(<RoundCard roundNumber={4} />);

    expect(screen.queryByText("Round 4")).not.toBeInTheDocument();
  });
});
