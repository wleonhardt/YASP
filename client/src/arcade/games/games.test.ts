import { ARCADE_MAX_SCORE } from "@yasp/shared";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../random";
import { create as createBacklogCrawler } from "./backlogCrawler";
import { create as createBlockerHop } from "./blockerHop";
import { create as createBugBlaster } from "./bugBlaster";
import { create as createCoffeeCatch } from "./coffeeCatch";
import { GAME_IDS, pickGame } from "./index";
import { create as createTicketTower } from "./ticketTower";
import type { CreateGame, Game, GameInput, GamePalette, GameSound } from "./types";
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

const PALETTE: GamePalette = {
  background: "background",
  ink: "ink",
  dim: "dim",
  accent: "accent",
  danger: "danger",
};

type Block = { colour: string; x: number; y: number; width: number; height: number };

/** What a player sees: every block the game paints, in order. */
function look(game: Game): Block[] {
  const blocks: Block[] = [];
  const context = {
    fillStyle: "",
    fillRect(x: number, y: number, width: number, height: number) {
      blocks.push({ colour: this.fillStyle, x, y, width, height });
    },
  };
  game.draw(context as unknown as CanvasRenderingContext2D, PALETTE);
  return blocks;
}

const GAMES: [string, CreateGame][] = [
  ["blocker-hop", createBlockerHop],
  ["bug-blaster", createBugBlaster],
  ["uptime-defense", createUptimeDefense],
  ["ticket-tower", createTicketTower],
  ["coffee-catch", createCoffeeCatch],
  ["backlog-crawler", createBacklogCrawler],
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

describe("ticket-tower", () => {
  /** Drops on the given steps and never again. */
  const dropAt = (...steps: number[]) =>
    play(createTicketTower, 1, (step) => ({ ...IDLE, firePressed: steps.includes(step) }));
  /** Long enough for a ticket to slide from one wall to the other. */
  const CROSSING = Array.from({ length: 130 }, (_, step) => step);

  it("rewards a lined-up drop, accepts an overlap, and ends on a miss", () => {
    const drops = CROSSING.map((step) => dropAt(step));

    expect(drops[0]).toMatchObject({ score: 0, sounds: [] });
    expect(drops.some(({ sounds, score }) => sounds[0] === "ticket_perfect" && score === 20)).toBe(true);
    expect(drops.some(({ sounds, score }) => sounds[0] === "ticket_drop" && score === 10)).toBe(true);
  });

  it("is harder after a sloppy drop than after a perfect one", () => {
    const landings = (first: number) =>
      CROSSING.filter((step) => dropAt(first, first + 1 + step).score > dropAt(first).score).length;
    const perfect = CROSSING.find((step) => dropAt(step).sounds[0] === "ticket_perfect") as number;
    const sloppy = CROSSING.find((step) => dropAt(step).sounds[0] === "ticket_drop") as number;

    expect(landings(sloppy)).toBeGreaterThan(0);
    expect(landings(sloppy)).toBeLessThan(landings(perfect));
  });
});

describe("coffee-catch", () => {
  it("lets a player who follows the coffee catch every one of them", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const game = createCoffeeCatch(seededRandom(seed));
      const sounds: GameSound[] = [];
      let steps = 0;
      while (!game.over() && steps < MAX_STEPS) {
        const cups = look(game).filter(({ colour }) => colour === "ink");
        const lowest = cups.sort((a, b) => b.y + b.height - (a.y + a.height))[0];
        const pointer = lowest ? { x: lowest.x + lowest.width / 2, y: 0 } : null;
        sounds.push(...game.step({ ...IDLE, pointer }));
        steps += 1;
      }

      const caught = count(sounds, "coffee_caught");
      const streaks = count(sounds, "coffee_streak");
      expect(count(sounds, "coffee_spilled")).toBe(0);
      expect(streaks).toBeGreaterThan(0);
      expect(game.score()).toBe(caught * 10 + streaks * 25);
    }
  });

  it("ends after three mistakes and leaves the last to the game over sound", () => {
    const { sounds } = play(createCoffeeCatch, 1, () => ({ ...IDLE, left: true }));
    expect(count(sounds, "coffee_spilled") + count(sounds, "bug_caught")).toBe(2);
  });
});

describe("backlog-crawler", () => {
  type Turn = "left" | "right" | "up" | "down";
  const OPPOSITE: Record<Turn, Turn> = { left: "right", right: "left", up: "down", down: "up" };

  /** Steers to one ticket after another with the arrow keys. */
  function hunt(tickets: number) {
    const game = createBacklogCrawler(seededRandom(1));
    const sounds: GameSound[] = [];
    let heading: Turn = "right";
    for (let step = 0; step < 2000 && !game.over() && game.score() < tickets * 10; step += 1) {
      const blocks = look(game);
      const head = blocks.find(({ colour }) => colour === "accent") as Block;
      const ticket = blocks.find(({ colour }) => colour === "ink") as Block;
      const across = Math.floor(ticket.x / 10) - head.x / 10;
      const down = Math.floor(ticket.y / 10) - head.y / 10;
      const useful: Turn[] = [];
      if (across !== 0) {
        useful.push(across > 0 ? "right" : "left");
      }
      if (down !== 0) {
        useful.push(down > 0 ? "down" : "up");
      }
      const turn = useful.find((option) => option !== OPPOSITE[heading]) ?? (across === 0 ? "left" : "up");
      const made = game.step({ ...IDLE, [turn]: true });
      if (made.includes("crawler_turn")) {
        heading = turn;
      }
      sounds.push(...made);
    }
    return { game, sounds };
  }

  it("eats tickets when steered with the arrow keys", () => {
    const { game, sounds } = hunt(5);
    expect(game.score()).toBe(50);
    expect(count(sounds, "ticket_eaten")).toBe(5);
    expect(count(sounds, "crawler_turn")).toBeGreaterThan(0);
  });

  it("turns toward the side that is tapped", () => {
    const tap = (y: number) => {
      const game = createBacklogCrawler(seededRandom(1));
      game.step({ ...IDLE, firePressed: true, pointer: { x: 200, y } });
      const head = () => (look(game).find(({ colour }) => colour === "accent") as Block).y;
      const before = head();
      for (let step = 0; step < 6; step += 1) {
        game.step(IDLE);
      }
      return head() - before;
    };
    expect(tap(0)).toBeLessThan(0);
    expect(tap(159)).toBeGreaterThan(0);
  });

  it("ignores a turn straight back onto itself", () => {
    const idle = play(createBacklogCrawler, 1, () => IDLE);
    const reversing = play(createBacklogCrawler, 1, () => ({ ...IDLE, left: true }));
    expect(reversing.steps).toBe(idle.steps);
  });

  it("can circle in a tight square while short, but bites its tail once it has grown", () => {
    const circle = (game: Game) => {
      const turns: Turn[] = ["up", "left", "down", "right"];
      for (let step = 0; step < 240; step += 1) {
        game.step(step % 6 === 0 ? { ...IDLE, [turns[(step / 6) % 4]]: true } : IDLE);
      }
      return game.over();
    };
    expect(circle(createBacklogCrawler(seededRandom(1)))).toBe(false);
    expect(circle(hunt(5).game)).toBe(true);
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
