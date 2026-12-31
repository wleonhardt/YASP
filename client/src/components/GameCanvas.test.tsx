import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Game, GameInput } from "../arcade/games/types";
import { GameCanvas } from "./GameCanvas";

function mountGame(initiallyHidden = false) {
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(initiallyHidden);
  const visibility = (value: boolean) => {
    hidden.mockReturnValue(value);
    fireEvent(document, new Event("visibilitychange"));
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  let id = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frames.set(++id, callback);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((key) => {
    frames.delete(key);
  });
  const advance = (time: number) =>
    act(() => {
      const pending = [...frames.values()];
      frames.clear();
      for (const frame of pending) frame(time);
    });

  const steps: GameInput[] = [];
  const draw = vi.fn();
  const game: Game = {
    step: (input) => {
      steps.push(structuredClone(input));
      return [];
    },
    over: () => false,
    score: () => 0,
    draw,
  };
  const { unmount } = render(
    <GameCanvas
      game={game}
      label="Test game"
      describedBy="rules"
      soundEffects={false}
      onScore={vi.fn()}
      onEnd={vi.fn()}
    />
  );
  return {
    canvas: screen.getByRole("application"),
    frames,
    steps,
    draw,
    advance,
    visibility,
    unmount,
  };
}

describe("GameCanvas frame lifecycle", () => {
  it.each(["canvas", "window", "tab"])(
    "stops on %s blur and resumes once without elapsed time or held controls",
    (target) => {
      const { canvas, advance, frames, steps, draw, visibility, unmount } = mountGame();
      advance(0);
      advance(50);
      expect(steps).toHaveLength(1);
      fireEvent.keyDown(canvas, { key: "ArrowRight" });
      fireEvent.keyDown(canvas, { key: " " });
      fireEvent.keyUp(canvas, { key: " " });
      fireEvent.pointerDown(canvas, { clientX: 25, clientY: 40 });

      if (target === "tab") visibility(true);
      if (target === "window") fireEvent(window, new Event("blur"));
      if (target === "canvas") act(() => canvas.blur());
      expect(frames.size).toBe(0);
      expect(screen.getByText("Paused. Select the game to continue.")).toBeVisible();
      advance(30_000);
      expect(draw).toHaveBeenCalledTimes(2);
      expect(steps).toHaveLength(1);

      // Returning to a visible tab must not steal focus from room controls.
      if (target === "canvas") {
        visibility(true);
        visibility(false);
        expect(frames.size).toBe(0);
        act(() => canvas.focus());
      }
      if (target === "tab") visibility(false);
      fireEvent(window, new Event("focus"));
      expect(frames.size).toBe(1);
      advance(60_000);
      advance(60_020);
      expect(steps).toHaveLength(1);
      advance(60_040);
      expect(steps).toHaveLength(2);
      expect(steps[1]).toEqual({
        left: false,
        right: false,
        up: false,
        down: false,
        fire: false,
        firePressed: false,
        pointer: null,
      });

      unmount();
      visibility(true);
      visibility(false);
      fireEvent(window, new Event("focus"));
      expect(frames.size).toBe(0);
    }
  );

  it("queues no frames on a hidden mount and waits for both focus and visibility", () => {
    const { canvas, frames, visibility } = mountGame(true);
    expect(frames.size).toBe(0);
    act(() => canvas.blur());
    visibility(false);
    expect(frames.size).toBe(0);
    act(() => canvas.focus());
    expect(frames.size).toBe(1);
  });
});
