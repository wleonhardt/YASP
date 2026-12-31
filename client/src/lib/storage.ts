import type { ParticipantRole } from "@yasp/shared";

const SESSION_KEY = "yasp.sessionId";
const NAME_KEY = "yasp.displayName";
const ROLE_KEY = "yasp.role";
const TIMER_SOUND_KEY = "yasp.timerSoundEnabled";
const COMPATIBILITY_MODE_KEY = "yasp.compatibilityMode";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Generate a UUID v4 session ID.
 * crypto.randomUUID() is only available in secure contexts (https or localhost).
 * For plain HTTP on LAN IPs, fall back to a manual v4 UUID via crypto.getRandomValues().
 */
function generateSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Fallback: manual UUID v4 using crypto.getRandomValues (available in all modern browsers)
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 1
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// Keep the most recent values across route changes when the browser denies
// storage. Failed writes take precedence over stale values until a save succeeds.
const tabValues = new Map<string, { value: string; memoryOnly: boolean }>();

function getSessionStorage(): StorageLike | null {
  if (typeof window === "undefined") {
    return null;
  }

  return window.sessionStorage;
}

export function safeGetStoredValue(key: string): string | null {
  if (typeof window === "undefined") return null;
  const cached = tabValues.get(key);
  if (cached?.memoryOnly) return cached.value;

  try {
    const value = window.localStorage.getItem(key);
    if (value === null) {
      tabValues.delete(key);
    } else if (value !== cached?.value) {
      tabValues.set(key, { value, memoryOnly: false });
    }
    return value;
  } catch {
    return cached?.value ?? null;
  }
}

export function safeSetStoredValue(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
    tabValues.set(key, { value, memoryOnly: false });
  } catch {
    tabValues.set(key, { value, memoryOnly: true });
  }
}

export function safeGetSessionStoredValue(key: string): string | null {
  try {
    return getSessionStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function safeSetSessionStoredValue(key: string, value: string): void {
  try {
    getSessionStorage()?.setItem(key, value);
  } catch {
    // Storage full or unavailable — silently ignore
  }
}

export function safeRemoveSessionStoredValue(key: string): void {
  try {
    getSessionStorage()?.removeItem(key);
  } catch {
    // Storage unavailable — silently ignore
  }
}

export function getSessionId(): string {
  let id = safeGetStoredValue(SESSION_KEY);
  if (!id) {
    id = generateSessionId();
    safeSetStoredValue(SESSION_KEY, id);
  }
  return id;
}

export function getStoredDisplayName(): string {
  return safeGetStoredValue(NAME_KEY) || "";
}

export function setStoredDisplayName(name: string): void {
  safeSetStoredValue(NAME_KEY, name);
}

export function getStoredRole(): ParticipantRole | null {
  const v = safeGetStoredValue(ROLE_KEY);
  if (v === "voter" || v === "spectator") return v;
  return null;
}

export function setStoredRole(role: ParticipantRole): void {
  safeSetStoredValue(ROLE_KEY, role);
}

export function getStoredTimerSoundEnabled(fallback = true): boolean {
  const value = safeGetStoredValue(TIMER_SOUND_KEY);
  if (value === "0") {
    return false;
  }
  if (value === "1") {
    return true;
  }
  return fallback;
}

export function setStoredTimerSoundEnabled(enabled: boolean): void {
  safeSetStoredValue(TIMER_SOUND_KEY, enabled ? "1" : "0");
}

export function getStoredCompatibilityModeEnabled(): boolean {
  return safeGetSessionStoredValue(COMPATIBILITY_MODE_KEY) === "1";
}

export function setStoredCompatibilityModeEnabled(enabled: boolean): void {
  if (enabled) {
    safeSetSessionStoredValue(COMPATIBILITY_MODE_KEY, "1");
    return;
  }

  safeRemoveSessionStoredValue(COMPATIBILITY_MODE_KEY);
}
