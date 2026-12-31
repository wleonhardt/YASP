import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ARCADE_SOUND_OFF, ARCADE_SOUND_ON, setArcadeSound } from "../arcade/audio/preferences";
import { setStoredTimerSoundEnabled } from "../lib/storage";
import { useTimerSoundPreference } from "./useTimerSoundPreference";

describe("timer sound preferences", () => {
  it("keeps a previous Start quiet choice silent until the timer is explicitly enabled", () => {
    setArcadeSound(ARCADE_SOUND_OFF);
    const { result, unmount } = renderHook(() => useTimerSoundPreference());
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    unmount();
    const restored = renderHook(() => useTimerSoundPreference());
    expect(restored.result.current[0]).toBe(true);
  });

  it("preserves an explicit timer opt-out when arcade sound is enabled", () => {
    setStoredTimerSoundEnabled(false);
    setArcadeSound(ARCADE_SOUND_ON);
    const { result } = renderHook(() => useTimerSoundPreference());
    expect(result.current[0]).toBe(false);
  });
});
