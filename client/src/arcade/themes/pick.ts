import { pickForRound } from "../random";
import { ARCADE_THEME_IDS, type ArcadeThemeId } from "./registry";

/** The arcade theme a room shows in a given round. See {@link pickForRound}. */
export function pickTheme(roomId: string, roundNumber: number): ArcadeThemeId {
  return pickForRound(ARCADE_THEME_IDS, roomId, roundNumber);
}
