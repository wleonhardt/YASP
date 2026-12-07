import { describe, expect, it } from "vitest";
import { ARCADE_THEME_COLORS, ARCADE_THEME_IDS, type ArcadeThemeId } from "./registry";

const sources = import.meta.glob<string>("../../styles/themes/*.css", {
  query: "?raw",
  import: "default",
  eager: true,
});

function sourceFor(id: ArcadeThemeId): string {
  return sources[`../../styles/themes/${id}.css`] ?? "";
}

function tokensFor(id: ArcadeThemeId): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const match of sourceFor(id).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) {
    tokens.set(match[1], match[2].trim());
  }
  return tokens;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first: string, second: string): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const BACKGROUNDS = [
  "color-bg-base",
  "color-bg",
  "color-bg-elevated",
  "color-surface",
  "color-surface-strong",
  "color-surface-soft",
];

const TEXT_COLORS = [
  "color-text",
  "color-text-secondary",
  "color-text-muted",
  "color-accent",
  "color-accent-strong",
  "color-success",
  "color-warning",
  "color-danger",
  "color-info",
];

/** Text that sits on a tinted or filled surface rather than a page background. */
const EXTRA_TEXT_PAIRS: [foreground: string, background: string][] = [
  ["color-on-accent", "color-accent"],
  ["color-on-accent", "color-accent-strong"],
  ["color-text", "color-self-surface"],
  ["color-success", "color-ready-surface"],
  ["color-warning", "color-warning-surface"],
  ["color-danger", "color-danger-surface"],
  ["color-info", "color-info-surface"],
];

const BOUNDARY_COLORS = ["color-ring", "color-border-strong"];

const TEXT_MINIMUM = 4.5;
const BOUNDARY_MINIMUM = 3;

function failures(id: ArcadeThemeId, pairs: [string, string][], minimum: number): string[] {
  const tokens = tokensFor(id);
  const failed: string[] = [];
  for (const [foreground, background] of pairs) {
    const foregroundValue = tokens.get(foreground);
    const backgroundValue = tokens.get(background);
    if (!foregroundValue || !backgroundValue) {
      failed.push(`${foreground} or ${background} is not defined`);
      continue;
    }
    if (!/^#[0-9a-f]{6}$/.test(foregroundValue) || !/^#[0-9a-f]{6}$/.test(backgroundValue)) {
      failed.push(`${foreground} and ${background} must be six-digit lowercase hex`);
      continue;
    }
    const ratio = contrast(foregroundValue, backgroundValue);
    if (ratio < minimum) {
      failed.push(
        `${foreground} ${foregroundValue} on ${background} ${backgroundValue}: ${ratio.toFixed(2)}`
      );
    }
  }
  return failed;
}

describe("arcade theme stylesheets", () => {
  it("has exactly one stylesheet per registered theme", () => {
    const files = Object.keys(sources)
      .map((path) => path.replace("../../styles/themes/", "").replace(".css", ""))
      .sort();
    expect(files).toEqual([...ARCADE_THEME_IDS].sort());
  });

  describe.each(ARCADE_THEME_IDS)("%s", (id) => {
    it("scopes its tokens to its own data-arcade value", () => {
      expect(sourceFor(id)).toContain(`[data-arcade="${id}"]`);
    });

    it("declares a colour scheme and a display font", () => {
      expect(sourceFor(id)).toMatch(/color-scheme:\s*(dark|light);/);
      expect(tokensFor(id).has("font-display")).toBe(true);
    });

    it("matches the registry's browser-chrome colour", () => {
      expect(tokensFor(id).get("color-bg")).toBe(ARCADE_THEME_COLORS[id]);
    });

    it("meets WCAG AA 4.5:1 for every text colour on every background", () => {
      const pairs = TEXT_COLORS.flatMap((foreground) =>
        BACKGROUNDS.map((background): [string, string] => [foreground, background])
      );
      expect(failures(id, [...pairs, ...EXTRA_TEXT_PAIRS], TEXT_MINIMUM)).toEqual([]);
    });

    it("meets WCAG AA 3:1 for focus rings and strong borders on every background", () => {
      const pairs = BOUNDARY_COLORS.flatMap((foreground) =>
        BACKGROUNDS.map((background): [string, string] => [foreground, background])
      );
      expect(failures(id, pairs, BOUNDARY_MINIMUM)).toEqual([]);
    });
  });
});
