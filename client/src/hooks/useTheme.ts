import { useCallback, useEffect, useSyncExternalStore } from "react";
import { pickTheme } from "../arcade/themes/pick";
import {
  ARCADE_THEME_COLORS,
  ARCADE_THEME_IDS,
  isArcadeThemeId,
  type ArcadeThemeId,
} from "../arcade/themes/registry";

type CalmTheme = "dark" | "light";

/**
 * What the person chose. `arcade` follows the room: a different arcade theme
 * each round. An arcade theme id locks that theme. `dark` and `light` are the
 * Calm themes, with no arcade layer at all.
 */
export type ThemePreference = "arcade" | ArcadeThemeId | CalmTheme;

/** What is on screen right now. */
type ActiveTheme = ArcadeThemeId | CalmTheme;

const STORAGE_KEY = "yasp-theme";

const CALM_THEME_COLORS: Record<CalmTheme, string> = { dark: "#080f19", light: "#f5f7fa" };

function isCalmTheme(value: unknown): value is CalmTheme {
  return value === "dark" || value === "light";
}

function randomArcadeTheme(): ArcadeThemeId {
  return ARCADE_THEME_IDS[Math.floor(Math.random() * ARCADE_THEME_IDS.length)];
}

/**
 * Outside a room there is nothing to derive a theme from, so each page load
 * rolls one. Attract mode moves it on while the landing page sits idle.
 */
let pageLoadTheme = randomArcadeTheme();

/** The theme the room asks for, while a room page is mounted. */
let roomTheme: ArcadeThemeId | null = null;

function getPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isCalmTheme(stored) || isArcadeThemeId(stored)) return stored;
  } catch {
    /* SSR / private browsing */
  }
  return "arcade";
}

function getActiveTheme(): ActiveTheme {
  const preference = getPreference();
  return preference === "arcade" ? (roomTheme ?? pageLoadTheme) : preference;
}

function applyTheme(theme: ActiveTheme) {
  const root = document.documentElement;
  if (isCalmTheme(theme)) {
    root.setAttribute("data-theme", theme);
    root.removeAttribute("data-arcade");
  } else {
    root.setAttribute("data-theme", "arcade");
    root.setAttribute("data-arcade", theme);
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", isCalmTheme(theme) ? CALM_THEME_COLORS[theme] : ARCADE_THEME_COLORS[theme]);
  }
}

// Apply immediately on module load to avoid flash
applyTheme(getActiveTheme());

// Tiny pub/sub so useSyncExternalStore can react
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function refresh() {
  applyTheme(getActiveTheme());
  listeners.forEach((cb) => cb());
}

export function useTheme() {
  const preference = useSyncExternalStore(subscribe, getPreference);
  const theme = useSyncExternalStore(subscribe, getActiveTheme);

  const setPreference = useCallback((next: ThemePreference) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* quota / private browsing */
    }
    refresh();
  }, []);

  /** The one-click escape hatch: arcade to Calm dark, and Calm back to arcade. */
  const toggleCalm = useCallback(() => {
    setPreference(isCalmTheme(getPreference()) ? "arcade" : "dark");
  }, [setPreference]);

  return { preference, theme, isCalm: isCalmTheme(theme), setPreference, toggleCalm } as const;
}

/** Moves the theme shown outside a room on to the next arcade theme. */
export function showNextArcadeTheme() {
  pageLoadTheme = ARCADE_THEME_IDS[(ARCADE_THEME_IDS.indexOf(pageLoadTheme) + 1) % ARCADE_THEME_IDS.length];
  refresh();
}

/** Makes everyone in a room share one arcade theme, which changes each round. */
export function useRoomTheme(roomId: string, roundNumber: number) {
  useEffect(() => {
    roomTheme = pickTheme(roomId, roundNumber);
    refresh();
    return () => {
      roomTheme = null;
      refresh();
    };
  }, [roomId, roundNumber]);
}
