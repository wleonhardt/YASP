export const ARCADE_THEME_IDS = [
  "neon-grid",
  "dungeon-8bit",
  "vector-void",
  "phosphor",
  "candy-cabinet",
  "pocket-lcd",
  "vhs-glitch",
  "iso-pastel",
] as const;

export type ArcadeThemeId = (typeof ARCADE_THEME_IDS)[number];

/**
 * Browser-chrome colour per theme. It must equal the theme's `--color-bg`
 * token in `styles/themes/<id>.css`; `themes.test.ts` enforces that.
 */
export const ARCADE_THEME_COLORS: Record<ArcadeThemeId, string> = {
  "neon-grid": "#150734",
  "dungeon-8bit": "#1c1917",
  "vector-void": "#05070d",
  phosphor: "#031207",
  "candy-cabinet": "#fff1f7",
  "pocket-lcd": "#c4cfa1",
  "vhs-glitch": "#12121f",
  "iso-pastel": "#f3ecfb",
};

export function isArcadeThemeId(value: unknown): value is ArcadeThemeId {
  return (ARCADE_THEME_IDS as readonly unknown[]).includes(value);
}
