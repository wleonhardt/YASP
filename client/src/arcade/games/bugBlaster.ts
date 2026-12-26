import { GAME_HEIGHT, GAME_WIDTH, type CreateGame, type GameSound } from "./types";

const SHIP_Y = GAME_HEIGHT - 12;
const BUG_WIDTH = 12;
const BUG_HEIGHT = 8;
const COLUMNS = 7;
const ROWS = 3;

type Point = { x: number; y: number };

/** Fixed shooter: slide along the bottom and clear each wave of bugs. */
export const create: CreateGame = (random) => {
  let shipX = GAME_WIDTH / 2;
  let lives = 3;
  let points = 0;
  let wave = 0;
  let direction = 1;
  let cooldown = 0;
  let dead = false;
  let bugs: Point[] = [];
  let shots: Point[] = [];
  let bombs: Point[] = [];

  function addWave() {
    wave += 1;
    direction = 1;
    bugs = [];
    for (let row = 0; row < ROWS; row += 1) {
      for (let column = 0; column < COLUMNS; column += 1) {
        bugs.push({ x: 20 + column * 20, y: 14 + row * 12 });
      }
    }
  }
  addWave();

  return {
    step(input) {
      if (dead) {
        return [];
      }
      const sounds: GameSound[] = [];

      if (input.pointer) {
        shipX += Math.max(-4, Math.min(4, input.pointer.x - shipX));
      } else {
        shipX += (input.right ? 3 : 0) - (input.left ? 3 : 0);
      }
      shipX = Math.max(8, Math.min(GAME_WIDTH - 8, shipX));

      cooldown -= 1;
      if (input.fire && cooldown <= 0) {
        shots.push({ x: shipX, y: SHIP_Y - 4 });
        cooldown = 8;
        sounds.push("ship_shot");
      }

      const speed = 0.4 + wave * 0.15 + (ROWS * COLUMNS - bugs.length) * 0.04;
      const atEdge = bugs.some((bug) =>
        direction > 0 ? bug.x + BUG_WIDTH + speed > GAME_WIDTH - 4 : bug.x - speed < 4
      );
      for (const bug of bugs) {
        if (atEdge) {
          bug.y += 6;
        } else {
          bug.x += direction * speed;
        }
      }
      if (atEdge) {
        direction = -direction;
      }

      if (random() < 0.02 + wave * 0.005) {
        const bug = bugs[Math.floor(random() * bugs.length)];
        bombs.push({ x: bug.x + BUG_WIDTH / 2, y: bug.y + BUG_HEIGHT });
      }

      shots = shots.filter((shot) => {
        shot.y -= 5;
        const hit = bugs.findIndex(
          (bug) =>
            shot.x >= bug.x && shot.x <= bug.x + BUG_WIDTH && shot.y >= bug.y && shot.y <= bug.y + BUG_HEIGHT
        );
        if (hit >= 0) {
          bugs.splice(hit, 1);
          points += 10;
          sounds.push("bug_hit");
          return false;
        }
        return shot.y > 0;
      });

      let struck = false;
      bombs = bombs.filter((bomb) => {
        bomb.y += 2;
        if (Math.abs(bomb.x - shipX) < 7 && bomb.y >= SHIP_Y - 2 && bomb.y <= SHIP_Y + 6) {
          struck = true;
        }
        return bomb.y < GAME_HEIGHT;
      });
      if (struck) {
        lives -= 1;
        bombs = [];
      }

      if (lives === 0 || bugs.some((bug) => bug.y + BUG_HEIGHT >= SHIP_Y)) {
        dead = true;
        return sounds;
      }
      if (struck) {
        sounds.push("ship_hit");
      }
      if (bugs.length === 0) {
        points += 50;
        addWave();
        sounds.push("wave_cleared");
      }
      return sounds;
    },
    draw(context, palette) {
      context.fillStyle = palette.background;
      context.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

      context.fillStyle = palette.ink;
      for (const bug of bugs) {
        const x = Math.round(bug.x);
        context.fillRect(x + 2, bug.y, BUG_WIDTH - 4, BUG_HEIGHT);
        context.fillRect(x, bug.y + 2, BUG_WIDTH, 2);
        context.fillRect(x, bug.y + 6, 2, 2);
        context.fillRect(x + BUG_WIDTH - 2, bug.y + 6, 2, 2);
      }
      for (let life = 0; life < lives; life += 1) {
        context.fillRect(4 + life * 8, 4, 5, 3);
      }

      context.fillStyle = palette.danger;
      for (const bomb of bombs) {
        context.fillRect(Math.round(bomb.x) - 1, Math.round(bomb.y), 2, 4);
      }

      context.fillStyle = dead ? palette.danger : palette.accent;
      for (const shot of shots) {
        context.fillRect(Math.round(shot.x) - 1, Math.round(shot.y), 2, 5);
      }
      const x = Math.round(shipX);
      context.fillRect(x - 6, SHIP_Y + 2, 12, 4);
      context.fillRect(x - 2, SHIP_Y - 2, 4, 4);
    },
    score: () => points,
    over: () => dead,
  };
};
