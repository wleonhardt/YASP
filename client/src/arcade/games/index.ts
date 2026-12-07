import { hash, pickForRound, seededRandom } from "../random";
import type { CreateGame, Game } from "./types";

export const GAME_IDS = ["blocker-hop", "bug-blaster", "uptime-defense"] as const;

export type GameId = (typeof GAME_IDS)[number];

/** Each game is its own chunk, fetched only when someone presses Play. */
const LOADERS: Record<GameId, () => Promise<{ create: CreateGame }>> = {
  "blocker-hop": () => import("./blockerHop"),
  "bug-blaster": () => import("./bugBlaster"),
  "uptime-defense": () => import("./uptimeDefense"),
};

/** The mini-game a room is offered in a given round. See {@link pickForRound}. */
export function pickGame(roomId: string, roundNumber: number): GameId {
  return pickForRound(GAME_IDS, `${roomId}:game`, roundNumber);
}

/** Loads a game and seeds it so everyone in the room plays the same level this round. */
export async function loadGame(id: GameId, roomId: string, roundNumber: number): Promise<Game> {
  const { create } = await LOADERS[id]();
  return create(seededRandom(hash(`${roomId}:${roundNumber}`)));
}
