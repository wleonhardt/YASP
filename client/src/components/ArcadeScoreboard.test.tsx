import { act, render, renderHook, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useTheme } from "../hooks/useTheme";
import { makePublicRoomState } from "../test/roomState";
import { ArcadeScoreboard } from "./ArcadeScoreboard";

function participant(id: string, name: string) {
  return {
    id,
    name,
    role: "voter" as const,
    connected: true,
    hasVoted: true,
    isSelf: id === "me",
    isModerator: id === "me",
  };
}

const scoredState = makePublicRoomState({
  revealed: true,
  participants: [participant("me", "Alice"), participant("p2", "Bob"), participant("p3", "Cy")],
  arcade: { roundScores: { me: 50, p2: 120 }, sessionTotals: { me: 300, p2: 10 } },
});

describe("ArcadeScoreboard", () => {
  it("lists each player's round score and session total, best round first", () => {
    render(<ArcadeScoreboard state={scoredState} />);

    expect(screen.getByRole("heading", { name: "High scores" })).toBeVisible();
    const [, first, second, ...rest] = screen.getAllByRole("row");
    expect(
      within(first)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Bob", "120", "130"]);
    expect(
      within(second)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Alice", "50", "350"]);
    expect(rest).toHaveLength(0);
  });

  it("stays away when nobody has played", () => {
    const { container } = render(<ArcadeScoreboard state={makePublicRoomState({ revealed: true })} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("is not shown in Calm", () => {
    const theme = renderHook(() => useTheme());
    act(() => theme.result.current.setPreference("dark"));
    const { container } = render(<ArcadeScoreboard state={scoredState} />);

    expect(container).toBeEmptyDOMElement();
  });
});
