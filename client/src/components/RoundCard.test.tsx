import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { setEffectsPreference } from "../arcade/fx/tier";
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

  it("cancels a wipe and consumes rounds skipped while effects are off", () => {
    const { rerender } = render(<RoundCard roundNumber={1} />);
    rerender(<RoundCard roundNumber={2} />);
    expect(screen.getByText("Round 2")).toBeInTheDocument();
    act(() => setEffectsPreference("off"));
    expect(screen.queryByText("Round 2")).not.toBeInTheDocument();
    act(() => setEffectsPreference("full"));
    expect(screen.queryByText("Round 2")).not.toBeInTheDocument();
    act(() => setEffectsPreference("off"));
    rerender(<RoundCard roundNumber={3} />);
    expect(screen.queryByText("Round 3")).not.toBeInTheDocument();
    act(() => setEffectsPreference("auto"));
    expect(screen.queryByText("Round 3")).not.toBeInTheDocument();
    rerender(<RoundCard roundNumber={4} />);
    expect(screen.getByText("Round 4")).toBeInTheDocument();
  });

  it("discards rounds skipped in Calm even after returning to Arcade", () => {
    const theme = renderHook(() => useTheme());
    act(() => theme.result.current.setPreference("dark"));
    const { rerender } = render(<RoundCard roundNumber={3} />);

    rerender(<RoundCard roundNumber={4} />);

    expect(screen.queryByText("Round 4")).not.toBeInTheDocument();
    act(() => theme.result.current.setPreference("arcade"));
    expect(screen.queryByText("Round 4")).not.toBeInTheDocument();
  });
});
