import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ARCADE_SOUND_ON, setArcadeSound } from "../arcade/audio/preferences";
import { setEffectsPreference } from "../arcade/fx/tier";
import { useTheme } from "../hooks/useTheme";
import { AttractMode } from "./AttractMode";

const themeOnScreen = () => document.documentElement.dataset.arcade;

function setTheme(preference: Parameters<ReturnType<typeof useTheme>["setPreference"]>[0]) {
  const theme = renderHook(() => useTheme());
  act(() => theme.result.current.setPreference(preference));
}

describe("AttractMode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    act(() => setEffectsPreference("full"));
    setTheme("arcade");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does nothing while the page is in use", () => {
    render(<AttractMode />);
    const before = themeOnScreen();

    act(() => vi.advanceTimersByTime(14_000));
    fireEvent.keyDown(window, { key: "Tab" });
    act(() => vi.advanceTimersByTime(14_000));

    expect(screen.queryByText("Free play")).not.toBeInTheDocument();
    expect(themeOnScreen()).toBe(before);
  });

  it("starts the show after fifteen idle seconds and walks the themes", () => {
    render(<AttractMode />);
    const before = themeOnScreen();

    act(() => vi.advanceTimersByTime(15_000));
    const first = themeOnScreen();
    expect(screen.getByText("Free play")).toHaveAttribute("aria-hidden", "true");
    expect(first).not.toBe(before);

    act(() => vi.advanceTimersByTime(8_000));
    expect(themeOnScreen()).not.toBe(first);
  });

  it("stops on the first input and leaves the theme where it is", () => {
    render(<AttractMode />);
    act(() => vi.advanceTimersByTime(15_000));
    const shown = themeOnScreen();

    fireEvent.pointerMove(window);
    act(() => vi.advanceTimersByTime(10_000));

    expect(screen.queryByText("Free play")).not.toBeInTheDocument();
    expect(themeOnScreen()).toBe(shown);
  });

  it("keeps a locked theme, and keeps the theme while music is on", () => {
    setTheme("phosphor");
    const { unmount } = render(<AttractMode />);
    act(() => vi.advanceTimersByTime(40_000));
    expect(screen.getByText("Free play")).toBeInTheDocument();
    expect(themeOnScreen()).toBe("phosphor");
    unmount();

    setTheme("arcade");
    act(() => setArcadeSound(ARCADE_SOUND_ON));
    const before = themeOnScreen();
    render(<AttractMode />);
    act(() => vi.advanceTimersByTime(40_000));
    expect(themeOnScreen()).toBe(before);
  });

  it("never starts in Calm or with effects off", () => {
    act(() => setEffectsPreference("off"));
    const off = render(<AttractMode />);
    act(() => vi.advanceTimersByTime(40_000));
    expect(off.container).toBeEmptyDOMElement();
    off.unmount();

    act(() => setEffectsPreference("full"));
    setTheme("dark");
    const calm = render(<AttractMode />);
    act(() => vi.advanceTimersByTime(40_000));
    expect(calm.container).toBeEmptyDOMElement();
  });
});
