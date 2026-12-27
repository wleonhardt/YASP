import { GAME_HEIGHT, GAME_WIDTH, type CreateGame, type GameSound } from "./types";

const SERVER_Y = GAME_HEIGHT - 14;
const SERVER_XS = [36, 92, 148, 204];
const BLAST_RADIUS = 16;
const BLAST_STEPS = 22;
const MAX_BLASTS = 3;

type Threat = { startX: number; x: number; y: number; dx: number; dy: number; target: number };
type Blast = { x: number; y: number; age: number };

/** Missile defence: set off blasts to stop incidents before they reach the servers. */
export const create: CreateGame = (random) => {
  const alive = SERVER_XS.map(() => true);
  const cursor = { x: GAME_WIDTH / 2, y: GAME_HEIGHT / 2 };
  let threats: Threat[] = [];
  let blasts: Blast[] = [];
  let points = 0;
  let elapsed = 0;
  let untilNext = 30;

  const blastRadius = (blast: Blast) => Math.min(blast.age * 2, BLAST_RADIUS);

  return {
    step(input) {
      if (!alive.includes(true)) {
        return [];
      }
      const sounds: GameSound[] = [];
      elapsed += 1;

      if (input.pointer) {
        cursor.x = input.pointer.x;
        cursor.y = input.pointer.y;
      } else {
        cursor.x += (input.right ? 3 : 0) - (input.left ? 3 : 0);
        cursor.y += (input.down ? 3 : 0) - (input.up ? 3 : 0);
      }
      cursor.x = Math.max(0, Math.min(GAME_WIDTH, cursor.x));
      cursor.y = Math.max(0, Math.min(SERVER_Y, cursor.y));

      if (input.firePressed && blasts.length < MAX_BLASTS) {
        blasts.push({ x: cursor.x, y: cursor.y, age: 0 });
        sounds.push("launch");
      }
      blasts = blasts.filter((blast) => {
        blast.age += 1;
        return blast.age < BLAST_STEPS;
      });

      untilNext -= 1;
      if (untilNext <= 0) {
        const standing = SERVER_XS.map((_, index) => index).filter((index) => alive[index]);
        const target = standing[Math.floor(random() * standing.length)];
        const startX = 10 + random() * (GAME_WIDTH - 20);
        const speed = 0.8 + Math.min(elapsed / 1800, 1);
        const distance = Math.hypot(SERVER_XS[target] - startX, SERVER_Y);
        threats.push({
          startX,
          x: startX,
          y: 0,
          dx: ((SERVER_XS[target] - startX) / distance) * speed,
          dy: (SERVER_Y / distance) * speed,
          target,
        });
        untilNext = Math.max(18, 60 - elapsed / 30);
      }

      threats = threats.filter((threat) => {
        threat.x += threat.dx;
        threat.y += threat.dy;
        if (
          blasts.some((blast) => Math.hypot(blast.x - threat.x, blast.y - threat.y) <= blastRadius(blast))
        ) {
          points += 25;
          sounds.push("intercept");
          return false;
        }
        if (threat.y >= SERVER_Y) {
          if (alive[threat.target]) {
            alive[threat.target] = false;
            if (alive.includes(true)) {
              sounds.push("server_lost");
            }
          }
          return false;
        }
        return true;
      });
      return sounds;
    },
    draw(context, palette) {
      context.fillStyle = palette.background;
      context.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

      SERVER_XS.forEach((x, index) => {
        context.fillStyle = alive[index] ? palette.ink : palette.dim;
        context.fillRect(x - 10, alive[index] ? SERVER_Y : SERVER_Y + 8, 20, alive[index] ? 12 : 4);
      });

      context.strokeStyle = palette.danger;
      context.fillStyle = palette.danger;
      context.lineWidth = 1;
      for (const threat of threats) {
        context.beginPath();
        context.moveTo(threat.startX, 0);
        context.lineTo(threat.x, threat.y);
        context.stroke();
        context.fillRect(Math.round(threat.x) - 1, Math.round(threat.y) - 1, 3, 3);
      }

      context.strokeStyle = palette.accent;
      context.lineWidth = 2;
      for (const blast of blasts) {
        context.beginPath();
        context.arc(blast.x, blast.y, blastRadius(blast), 0, Math.PI * 2);
        context.stroke();
      }

      context.fillStyle = palette.ink;
      context.fillRect(Math.round(cursor.x) - 4, Math.round(cursor.y), 9, 1);
      context.fillRect(Math.round(cursor.x), Math.round(cursor.y) - 4, 1, 9);
    },
    score: () => points,
    over: () => !alive.includes(true),
  };
};
