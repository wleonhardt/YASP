export const GAME_WIDTH = 240;
export const GAME_HEIGHT = 160;
export const STEPS_PER_SECOND = 30;

/** What the player is doing during one fixed step. */
export type GameInput = {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  /** Space or the pointer is held down. */
  fire: boolean;
  /** True only on the step in which Space or the pointer went down. */
  firePressed: boolean;
  /** Where the pointer is, in game pixels. Null while the keyboard is in use. */
  pointer: { x: number; y: number } | null;
};

/** Colours a game draws with, read from the active theme's tokens. */
export type GamePalette = {
  background: string;
  ink: string;
  dim: string;
  accent: string;
  danger: string;
};

/** Things that happen inside a game and have their own sound effect. */
export type GameSound =
  | "hop"
  | "gate_cleared"
  | "ship_shot"
  | "bug_hit"
  | "ship_hit"
  | "wave_cleared"
  | "launch"
  | "intercept"
  | "server_lost"
  | "ticket_drop"
  | "ticket_perfect"
  | "coffee_caught"
  | "coffee_streak"
  | "coffee_spilled"
  | "bug_caught"
  | "crawler_turn"
  | "ticket_eaten";

export type Game = {
  /**
   * Advances the game by one step of 1 / STEPS_PER_SECOND seconds and reports
   * the sounds it made. The end of the game is not one of them: see `over`.
   */
  step(input: GameInput): GameSound[];
  draw(context: CanvasRenderingContext2D, palette: GamePalette): void;
  score(): number;
  over(): boolean;
};

/** Builds a game whose level comes only from `random`, so a seed fixes the level. */
export type CreateGame = (random: () => number) => Game;
