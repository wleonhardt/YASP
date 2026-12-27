import { useSyncExternalStore } from "react";
import { safeGetStoredValue, safeSetStoredValue } from "../../lib/storage";

export type ArcadeSoundPreference = {
  effects: boolean;
  music: boolean;
  /** 0 to 1. */
  musicVolume: number;
};

export const ARCADE_SOUND_ON: ArcadeSoundPreference = { effects: true, music: true, musicVolume: 0.4 };
export const ARCADE_SOUND_OFF: ArcadeSoundPreference = { effects: false, music: false, musicVolume: 0.4 };

const STORAGE_KEY = "yasp-arcade-sound";

function parse(raw: string | null): ArcadeSoundPreference | null {
  if (!raw) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === "object" &&
      value !== null &&
      "effects" in value &&
      "music" in value &&
      "musicVolume" in value &&
      typeof value.effects === "boolean" &&
      typeof value.music === "boolean" &&
      typeof value.musicVolume === "number" &&
      value.musicVolume >= 0 &&
      value.musicVolume <= 1
    ) {
      return { effects: value.effects, music: value.music, musicVolume: value.musicVolume };
    }
  } catch {
    /* not JSON: treat as never chosen */
  }
  return null;
}

// useSyncExternalStore needs the same object back until the stored value changes.
let cachedRaw: string | null = null;
let cached: ArcadeSoundPreference | null = null;

/** `null` means the person has not answered the Press Start screen yet. */
export function getArcadeSound(): ArcadeSoundPreference | null {
  const raw = safeGetStoredValue(STORAGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parse(raw);
  }
  return cached;
}

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setArcadeSound(next: ArcadeSoundPreference) {
  safeSetStoredValue(STORAGE_KEY, JSON.stringify(next));
  listeners.forEach((listener) => listener());
}

export function useArcadeSound() {
  return useSyncExternalStore(subscribe, getArcadeSound);
}
