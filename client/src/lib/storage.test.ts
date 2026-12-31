import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ARCADE_SOUND_OFF, getArcadeSound, setArcadeSound } from "../arcade/audio/preferences";
import {
  getSessionId,
  getStoredDisplayName,
  getStoredRole,
  getStoredTimerSoundEnabled,
  safeGetStoredValue,
  safeSetStoredValue,
  setStoredDisplayName,
  setStoredRole,
  setStoredTimerSoundEnabled,
} from "./storage";

describe("storage fallback", () => {
  it("keeps the sound choice and identity across route reads when localStorage is blocked", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });

    const id = getSessionId();
    setStoredDisplayName("Lee");
    setStoredRole("spectator");
    setArcadeSound(ARCADE_SOUND_OFF);

    expect(getSessionId()).toBe(id);
    expect(getStoredDisplayName()).toBe("Lee");
    expect(getStoredRole()).toBe("spectator");
    expect(getArcadeSound()).toEqual(ARCADE_SOUND_OFF);
  });

  it("prefers a failed write over stale disk data until a later write succeeds", () => {
    localStorage.setItem("choice", "old");
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    safeSetStoredValue("choice", "new");
    expect(localStorage.getItem("choice")).toBe("old");
    expect(safeGetStoredValue("choice")).toBe("new");

    safeSetStoredValue("choice", "saved");
    expect(localStorage.getItem("choice")).toBe("saved");
    localStorage.removeItem("choice");
    expect(safeGetStoredValue("choice")).toBeNull();
  });

  it("keeps the last successful read or write during a read failure and observes recovery", () => {
    localStorage.setItem("first", "A");
    expect(safeGetStoredValue("first")).toBe("A");
    safeSetStoredValue("second", "B");
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });
    expect(safeGetStoredValue("first")).toBe("A");
    expect(safeGetStoredValue("second")).toBe("B");
    expect(safeGetStoredValue("never-saved")).toBeNull();

    read.mockRestore();
    localStorage.setItem("first", "C");
    expect(safeGetStoredValue("first")).toBe("C");
    localStorage.clear();
    expect(safeGetStoredValue("first")).toBeNull();
    expect(safeGetStoredValue("second")).toBeNull();
  });
});

describe("timer sound storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("defaults to on for fresh users", () => {
    expect(getStoredTimerSoundEnabled()).toBe(true);
  });

  it("preserves an explicit off preference", () => {
    setStoredTimerSoundEnabled(false);
    expect(getStoredTimerSoundEnabled()).toBe(false);
  });

  it("preserves an explicit on preference", () => {
    setStoredTimerSoundEnabled(true);
    expect(getStoredTimerSoundEnabled()).toBe(true);
  });
});
