import { ARCADE_MAX_SCORE } from "@yasp/shared";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../random";
import { create as createBlockerHop } from "./blockerHop";
import { create as createBugBlaster } from "./bugBlaster";
import { GAME_IDS, pickGame } from "./index";
import type { CreateGame, GameInput, GameSound } from "./types";
import { create as createUptimeDefense } from "./uptimeDefense";

const IDLE: GameInput = {
  left: false,
  right: false,
  up: false,
  down: false,
  fire: false,
  firePressed: false,
  pointer: null,
};

const MAX_STEPS = 30_000;

/** Plays until the game ends and reports how long it lasted, what it scored, and every sound it made. */
function play(create: CreateGame, seed: number, inputAt: (step: number) => GameInput) {
  const game = create(seededRandom(seed));
  const sounds: GameSound[] = [];
  let steps = 0;
  while (!game.over() && steps < MAX_STEPS) {
    sounds.push(...game.step(inputAt(steps)));
    steps += 1;
  }
  return { steps, score: game.score(), over: game.over(), sounds };
}

function count(sounds: GameSound[], name: GameSound) {
  return sounds.filter((sound) => sound === name).length;
}

const GAMES: [string, CreateGame][] = [
  ["blocker-hop", createBlockerHop],
  ["bug-blaster", createBugBlaster],
  ["uptime-defense", createUptimeDefense],
];

describe.each(GAMES)("%s", (_name, create) => {
  it("ends by itself when nobody plays", () => {
    expect(play(create, 1, () => IDLE).over).toBe(true);
  });

  it("plays out the same way for everyone given the same seed", () => {
    const mash = (step: number): GameInput => ({
      ...IDLE,
      fire: true,
      firePressed: step % 9 === 0,
      left: step % 40 < 20,
      right: step % 40 >= 20,
    });
    expect(play(create, 7, mash)).toEqual(play(create, 7, mash));
  });

  it("keeps the score a whole number the server accepts", () => {
    const mash = (step: number): GameInput => ({ ...IDLE, fire: true, firePressed: step % 9 === 0 });
    const { score } = play(create, 3, mash);
    expect(Number.isInteger(score)).toBe(true);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(ARCADE_MAX_SCORE);
  });

  it("stops changing once it is over", () => {
    const game = create(seededRandom(1));
    while (!game.over()) {
      game.step(IDLE);
    }
    const score = game.score();
    expect(game.step({ ...IDLE, fire: true, firePressed: true })).toEqual([]);
    expect(game.over()).toBe(true);
    expect(game.score()).toBe(score);
  });
});

describe("blocker-hop", () => {
  it("stays in the air longer when the player hops", () => {
    const idle = play(createBlockerHop, 1, () => IDLE);
    const hopping = play(createBlockerHop, 1, (step) => ({ ...IDLE, firePressed: step % 11 === 0 }));
    expect(hopping.steps).toBeGreaterThan(idle.steps);
  });

  it("sounds each hop and each gap cleared", () => {
    expect(play(createBlockerHop, 1, () => IDLE).sounds).toEqual([]);

    const game = play(createBlockerHop, 1, (step) => ({ ...IDLE, firePressed: step % 23 === 0 }));
    expect(count(game.sounds, "hop")).toBe(Math.ceil(game.steps / 23));
    expect(game.score).toBeGreaterThan(0);
    expect(count(game.sounds, "gate_cleared")).toBe(game.score / 10);
  });
});

describe("bug-blaster", () => {
  it("scores when shots hit bugs", () => {
    expect(play(createBugBlaster, 1, () => ({ ...IDLE, fire: true })).score).toBeGreaterThan(0);
  });

  it("scores nothing without firing", () => {
    expect(play(createBugBlaster, 1, () => IDLE).score).toBe(0);
  });

  it("sounds shots, hits, and cleared waves", () => {
    const sweep = (step: number) => ({
      ...IDLE,
      fire: true,
      left: step % 140 >= 70,
      right: step % 140 < 70,
    });
    const game = play(createBugBlaster, 1, sweep);
    expect(count(game.sounds, "ship_shot")).toBeGreaterThan(count(game.sounds, "bug_hit"));
    expect(count(game.sounds, "wave_cleared")).toBeGreaterThan(0);
    expect(count(game.sounds, "bug_hit") * 10 + count(game.sounds, "wave_cleared") * 50).toBe(game.score);
  });

  it("sounds a lost life, but leaves the last one to the game over sound", () => {
    // Under the bugs and never firing, so bombs end the game.
    const game = play(createBugBlaster, 1, (step) => ({ ...IDLE, left: step < 10 }));
    expect(count(game.sounds, "ship_shot")).toBe(0);
    expect(count(game.sounds, "ship_hit")).toBe(2);
  });
});

describe("uptime-defense", () => {
  it("scores when a blast catches an incident, and lasts longer for it", () => {
    const idle = play(createUptimeDefense, 1, () => IDLE);
    // Keep blasts going right above the second server.
    const guarding = play(createUptimeDefense, 1, () => ({
      ...IDLE,
      firePressed: true,
      pointer: { x: 92, y: 136 },
    }));
    expect(idle.score).toBe(0);
    expect(guarding.score).toBeGreaterThan(0);
    expect(guarding.steps).toBeGreaterThan(idle.steps);
  });

  it("sounds launches, intercepts, and every lost server but the last", () => {
    const idle = play(createUptimeDefense, 1, () => IDLE);
    expect(idle.sounds).toEqual(["server_lost", "server_lost", "server_lost"]);

    const guarding = play(createUptimeDefense, 1, (step) => ({
      ...IDLE,
      firePressed: step % 30 === 0,
      pointer: { x: 92, y: 136 },
    }));
    expect(count(guarding.sounds, "launch")).toBe(Math.ceil(guarding.steps / 30));
    expect(guarding.score).toBeGreaterThan(0);
    expect(count(guarding.sounds, "intercept")).toBe(guarding.score / 25);
  });
});

describe("pickGame", () => {
  it("gives everyone in a room the same game for a round", () => {
    expect(pickGame("ROOM01", 4)).toBe(pickGame("ROOM01", 4));
  });

  it("offers every game before repeating and never the same game twice running", () => {
    for (const roomId of ["ROOM01", "ABC123", "ZZZZZZ"]) {
      const picks = Array.from({ length: 12 }, (_, index) => pickGame(roomId, index + 1));
      expect(new Set(picks.slice(0, GAME_IDS.length)).size).toBe(GAME_IDS.length);
      picks.slice(1).forEach((pick, index) => expect(pick).not.toBe(picks[index]));
    }
  });
});
