import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setEffectsPreference } from "../arcade/fx/tier";
import { useTheme } from "../hooks/useTheme";
import { makePublicRoomState } from "../test/roomState";
import { ArcadeEffects, useEffectsTierAttribute } from "./ArcadeEffects";
import { ArcadeEffectsSetting } from "./ArcadeSoundControls";

const voting = makePublicRoomState();
const consensus = makePublicRoomState({
  revealed: true,
  votes: { me: "5" },
  stats: {
    totalVotes: 1,
    numericAverage: 5,
    arithmeticMean: 5,
    distribution: { "5": 1 },
    consensus: true,
    mostCommon: "5",
  },
});

describe("ArcadeEffects", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    act(() => setEffectsPreference("full"));
  });

  it("draws on a canvas that assistive technology and the pointer ignore", () => {
    const { container } = render(<ArcadeEffects roomState={voting} />);

    const canvas = container.querySelector("canvas");
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveClass("arcade-fx");
  });

  it("raises a banner when a reveal is unanimous", () => {
    const { rerender } = render(<ArcadeEffects roomState={voting} />);

    rerender(<ArcadeEffects roomState={consensus} />);

    expect(screen.getByText("Perfect!")).toHaveAttribute("aria-hidden", "true");
  });

  it("raises a banner when the timer runs out", () => {
    const { rerender } = render(<ArcadeEffects roomState={voting} />);

    rerender(
      <ArcadeEffects
        roomState={makePublicRoomState({
          timer: { ...voting.timer, remainingSeconds: 0, completedAt: 1000 },
        })}
      />
    );

    expect(screen.getByText("Time's up")).toHaveClass("reveal-banner--time-up");
  });

  it("renders nothing when effects are off", () => {
    act(() => setEffectsPreference("off"));
    const { container, rerender } = render(<ArcadeEffects roomState={voting} />);

    rerender(<ArcadeEffects roomState={consensus} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing in Calm", () => {
    const theme = renderHook(() => useTheme());
    act(() => theme.result.current.setPreference("dark"));
    const { container } = render(<ArcadeEffects roomState={voting} />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe("effects setting", () => {
  it("lets the person pick a tier, which the page records for the ambient scenes", async () => {
    const user = userEvent.setup();
    act(() => setEffectsPreference("full"));
    renderHook(() => useEffectsTierAttribute());
    render(<ArcadeEffectsSetting />);
    expect(document.documentElement.dataset.fx).toBe("full");

    await user.selectOptions(screen.getByRole("combobox", { name: "Effects" }), "Lite");

    expect(document.documentElement.dataset.fx).toBe("lite");
  });
});
