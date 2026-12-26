import { GAME_HEIGHT, GAME_WIDTH, type CreateGame, type GameSound } from "./types";

const PLAYER_X = 56;
const PLAYER_SIZE = 8;
const GATE_WIDTH = 18;
const GATE_SPACING = 96;

type Gate = { x: number; gapTop: number; gap: number; passed: boolean };

/** One button: hop a ticket through the gaps between blockers. */
export const create: CreateGame = (random) => {
  let y = GAME_HEIGHT / 2;
  let velocity = 0;
  let passed = 0;
  let dead = false;
  const gates: Gate[] = [];

  function addGate(x: number) {
    const gap = Math.max(46, 62 - passed);
    gates.push({ x, gap, gapTop: 12 + random() * (GAME_HEIGHT - 24 - gap), passed: false });
  }
  addGate(GAME_WIDTH + 60);

  return {
    step(input) {
      if (dead) {
        return [];
      }
      const sounds: GameSound[] = [];
      if (input.firePressed) {
        velocity = -3.4;
        sounds.push("hop");
      }
      velocity = Math.min(velocity + 0.3, 5);
      y += velocity;

      const speed = 1.6 + Math.min(passed, 30) * 0.03;
      for (const gate of gates) {
        gate.x -= speed;
        if (!gate.passed && gate.x + GATE_WIDTH < PLAYER_X) {
          gate.passed = true;
          passed += 1;
          sounds.push("gate_cleared");
        }
        const overlaps = gate.x < PLAYER_X + PLAYER_SIZE && gate.x + GATE_WIDTH > PLAYER_X;
        if (overlaps && (y < gate.gapTop || y + PLAYER_SIZE > gate.gapTop + gate.gap)) {
          dead = true;
        }
      }
      if (gates[0].x + GATE_WIDTH < 0) {
        gates.shift();
      }
      if (gates[gates.length - 1].x < GAME_WIDTH - GATE_SPACING) {
        addGate(GAME_WIDTH);
      }
      if (y < 0 || y + PLAYER_SIZE > GAME_HEIGHT) {
        dead = true;
      }
      return sounds;
    },
    draw(context, palette) {
      context.fillStyle = palette.background;
      context.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      context.fillStyle = palette.dim;
      for (const gate of gates) {
        const x = Math.round(gate.x);
        context.fillRect(x, 0, GATE_WIDTH, Math.round(gate.gapTop));
        const bottom = Math.round(gate.gapTop + gate.gap);
        context.fillRect(x, bottom, GATE_WIDTH, GAME_HEIGHT - bottom);
      }
      context.fillStyle = dead ? palette.danger : palette.accent;
      context.fillRect(PLAYER_X, Math.round(y), PLAYER_SIZE, PLAYER_SIZE);
      context.fillStyle = palette.background;
      context.fillRect(PLAYER_X + 5, Math.round(y) + 2, 2, 2);
    },
    score: () => passed * 10,
    over: () => dead,
  };
};
