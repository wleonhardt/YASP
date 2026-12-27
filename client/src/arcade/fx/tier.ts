import { useSyncExternalStore } from "react";
import { safeGetStoredValue, safeSetStoredValue } from "../../lib/storage";

/** Ordered from most to least work. */
export const EFFECTS_TIERS = ["full", "lite", "off"] as const;
export type EffectsTier = (typeof EFFECTS_TIERS)[number];
export type EffectsPreference = "auto" | EffectsTier;

type Device = { cores?: number; memoryGb?: number };

/** What a device gets when the person has not chosen a tier. */
export function detectTier({ cores, memoryGb }: Device): EffectsTier {
  const weak = (cores !== undefined && cores <= 4) || (memoryGb !== undefined && memoryGb < 4);
  return weak ? "lite" : "full";
}

/**
 * The tier in force. Reduced motion and forced colours always mean Off. A
 * chosen tier beats detection, and `cap` (set by the watchdog) can only make
 * the result lighter.
 */
export function resolveTier(
  preference: EffectsPreference,
  device: Device,
  cap: EffectsTier,
  stillOnly: boolean
): EffectsTier {
  if (stillOnly) {
    return "off";
  }
  const wanted = preference === "auto" ? detectTier(device) : preference;
  return EFFECTS_TIERS[Math.max(EFFECTS_TIERS.indexOf(wanted), EFFECTS_TIERS.indexOf(cap))];
}

const SLOW_FRAME_MS = 24;
const WATCHDOG_FRAMES = 60;

/** Returns a frame recorder that calls `onSlow` whenever 60 frames average over 24 ms. */
export function createWatchdog(onSlow: () => void): (frameMs: number) => void {
  let total = 0;
  let frames = 0;
  return (frameMs) => {
    total += frameMs;
    frames += 1;
    if (frames === WATCHDOG_FRAMES) {
      if (total / frames > SLOW_FRAME_MS) {
        onSlow();
      }
      total = 0;
      frames = 0;
    }
  };
}

const STORAGE_KEY = "yasp-arcade-effects";
const STILL_QUERIES = ["(prefers-reduced-motion: reduce)", "(forced-colors: active)"];

// Lasts for the page's lifetime: the watchdog never steps back up by itself.
let cap: EffectsTier = "full";

const listeners = new Set<() => void>();

function mediaQueries(): MediaQueryList[] {
  return typeof window.matchMedia === "function"
    ? STILL_QUERIES.map((query) => window.matchMedia(query))
    : [];
}

function getPreference(): EffectsPreference {
  const stored = safeGetStoredValue(STORAGE_KEY);
  return EFFECTS_TIERS.find((tier) => tier === stored) ?? "auto";
}

function readDevice(): Device {
  return {
    cores: navigator.hardwareConcurrency,
    memoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
  };
}

export function isWeakDevice(): boolean {
  return detectTier(readDevice()) === "lite";
}

function getTier(): EffectsTier {
  return resolveTier(
    getPreference(),
    readDevice(),
    cap,
    mediaQueries().some((query) => query.matches)
  );
}

function subscribe(listener: () => void) {
  const queries = mediaQueries();
  listeners.add(listener);
  queries.forEach((query) => query.addEventListener("change", listener));
  return () => {
    listeners.delete(listener);
    queries.forEach((query) => query.removeEventListener("change", listener));
  };
}

/** Choosing a tier also forgets any step down the watchdog made. */
export function setEffectsPreference(next: EffectsPreference) {
  safeSetStoredValue(STORAGE_KEY, next);
  cap = "full";
  listeners.forEach((listener) => listener());
}

/** Drops one tier for the rest of the session. Called by the watchdog. */
export function stepEffectsDown() {
  const tier = getTier();
  if (tier !== "off") {
    cap = EFFECTS_TIERS[EFFECTS_TIERS.indexOf(tier) + 1];
    listeners.forEach((listener) => listener());
  }
}

export function useEffectsPreference(): EffectsPreference {
  return useSyncExternalStore(subscribe, getPreference);
}

export function useEffectsTier(): EffectsTier {
  return useSyncExternalStore(subscribe, getTier);
}
