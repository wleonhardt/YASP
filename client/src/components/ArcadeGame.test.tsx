import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadGame, pickGame } from "../arcade/games";
import type { Game } from "../arcade/games/types";
import { useTheme } from "../hooks/useTheme";
import { ArcadeGame } from "./ArcadeGame";

vi.mock("../arcade/games", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../arcade/games")>()),
  loadGame: vi.fn(),
}));

/** A game that scores `score` on its first step and ends after `length` steps. */
function fakeGame(score: number, length = Infinity): Game {
  let steps = 0;
  return {
    step: () => {
      steps += 1;
    },
    draw: () => {},
    score: () => (steps > 0 ? score : 0),
    over: () => steps >= length,
  };
}

const GAME_NAMES = {
  "blocker-hop": "Blocker Hop",
  "bug-blaster": "Bug Blaster",
  "uptime-defense": "Uptime Defense",
};

function renderGame(game: Game, bestScore = 0) {
  vi.mocked(loadGame).mockResolvedValue(game);
  const onSubmitScore = vi.fn();
  const view = render(
    <ArcadeGame roomId="ROOM01" roundNumber={3} bestScore={bestScore} onSubmitScore={onSubmitScore} />
  );
  return { ...view, onSubmitScore };
}

describe("ArcadeGame", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  });

  it("offers the round's game and loads nothing until Play is pressed", () => {
    renderGame(fakeGame(0));

    expect(screen.getByRole("heading", { name: GAME_NAMES[pickGame("ROOM01", 3)] })).toBeVisible();
    expect(screen.getByRole("button", { name: "Play" })).not.toHaveFocus();
    expect(loadGame).not.toHaveBeenCalled();
  });

  it("sends the score when a game ends and offers another go", async () => {
    const user = userEvent.setup();
    const { onSubmitScore } = renderGame(fakeGame(120, 3));

    await user.click(screen.getByRole("button", { name: "Play" }));

    await waitFor(() => expect(onSubmitScore).toHaveBeenCalledWith(3, 120));
    expect(screen.getByRole("status")).toHaveTextContent("Game over. Score: 120");
    expect(screen.getByRole("button", { name: "Play again" })).toHaveFocus();
  });

  it("keeps a score to itself when it does not beat the best already recorded", async () => {
    const user = userEvent.setup();
    const { onSubmitScore } = renderGame(fakeGame(120, 3), 500);

    await user.click(screen.getByRole("button", { name: "Play" }));

    await screen.findByRole("button", { name: "Play again" });
    expect(onSubmitScore).not.toHaveBeenCalled();
    expect(screen.getByText("Your best this round: 500")).toBeVisible();
  });

  it("stops on Escape and sends the score so far", async () => {
    const user = userEvent.setup();
    const { onSubmitScore } = renderGame(fakeGame(40));

    await user.click(screen.getByRole("button", { name: "Play" }));
    await screen.findByText("Score: 40");
    expect(screen.getByRole("application")).toHaveFocus();
    await user.keyboard("{Escape}");

    expect(onSubmitScore).toHaveBeenCalledWith(3, 40);
    expect(screen.getByRole("button", { name: "Play again" })).toHaveFocus();
  });

  it("sends the score in hand when the reveal takes the game away", async () => {
    const user = userEvent.setup();
    const { onSubmitScore, unmount } = renderGame(fakeGame(40));

    await user.click(screen.getByRole("button", { name: "Play" }));
    await screen.findByText("Score: 40");
    unmount();

    expect(onSubmitScore).toHaveBeenCalledWith(3, 40);
  });

  it("pauses while something else has focus", async () => {
    const user = userEvent.setup();
    const game = fakeGame(40);
    const step = vi.spyOn(game, "step");
    renderGame(game);

    await user.click(screen.getByRole("button", { name: "Play" }));
    await screen.findByText("Score: 40");
    act(() => screen.getByRole("application").blur());
    await screen.findByText("Paused. Select the game to continue.");
    const stepsWhenPaused = step.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(step.mock.calls.length).toBe(stepsWhenPaused);
  });

  it("starts at once when the frame clock is far behind performance.now()", async () => {
    const requestFrame = window.requestAnimationFrame.bind(window);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) =>
      requestFrame((now) => callback(now - 1_000_000))
    );
    const user = userEvent.setup();
    renderGame(fakeGame(40));

    await user.click(screen.getByRole("button", { name: "Play" }));

    expect(await screen.findByText("Score: 40")).toBeVisible();
  });

  it("is not offered in Calm", () => {
    const theme = renderHook(() => useTheme());
    act(() => theme.result.current.setPreference("dark"));
    const { container } = renderGame(fakeGame(0));

    expect(container).toBeEmptyDOMElement();
  });
});
