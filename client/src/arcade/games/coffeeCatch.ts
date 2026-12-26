import { GAME_HEIGHT, GAME_WIDTH, type CreateGame, type GameSound } from "./types";

const MUG_Y = GAME_HEIGHT - 14;
const MUG_WIDTH = 24;
const MUG_HEIGHT = 10;
const MUG_SPEED = 4;
const EDGE = 12;
const STREAK = 5;

/** `x` is the middle of the item and `y` is its bottom edge. */
type Item = { x: number; y: number; bug: boolean };

/** Catcher: slide a mug under the falling coffee and out of the way of the bugs. */
export const create: CreateGame = (random) => {
  let mugX = GAME_WIDTH / 2;
  let lives = 3;
  let points = 0;
  let streak = 0;
  let elapsed = 0;
  let untilNext = 10;
  let lastX = GAME_WIDTH / 2;
  let reach = GAME_WIDTH;
  let items: Item[] = [];

  return {
    step(input) {
      if (lives === 0) {
        return [];
      }
      const sounds: GameSound[] = [];
      elapsed += 1;

      const wanted = input.pointer
        ? input.pointer.x - mugX
        : (input.right ? MUG_SPEED : 0) - (input.left ? MUG_SPEED : 0);
      mugX += Math.max(-MUG_SPEED, Math.min(MUG_SPEED, wanted));
      mugX = Math.max(EDGE, Math.min(GAME_WIDTH - EDGE, mugX));

      untilNext -= 1;
      if (untilNext <= 0) {
        // Never farther from the last item than the mug can travel in between.
        const low = Math.max(EDGE, lastX - reach);
        const high = Math.min(GAME_WIDTH - EDGE, lastX + reach);
        lastX = low + random() * (high - low);
        items.push({ x: lastX, y: 0, bug: random() < 0.25 });
        untilNext = Math.max(14, Math.round(38 - elapsed / 75));
        reach = untilNext * MUG_SPEED;
      }

      const speed = 1.6 + Math.min(elapsed / 1800, 1) * 1.6;
      const loseLife = (sound: GameSound) => {
        lives -= 1;
        streak = 0;
        if (lives > 0) {
          sounds.push(sound);
        }
      };
      items = items.filter((item) => {
        item.y += speed;
        const inMug =
          item.y >= MUG_Y && item.y < MUG_Y + MUG_HEIGHT && Math.abs(item.x - mugX) < MUG_WIDTH / 2 + 2;
        if (inMug && item.bug) {
          loseLife("bug_caught");
        } else if (inMug) {
          points += 10;
          streak += 1;
          sounds.push("coffee_caught");
          if (streak % STREAK === 0) {
            points += 25;
            sounds.push("coffee_streak");
          }
        } else if (item.y >= GAME_HEIGHT && !item.bug) {
          loseLife("coffee_spilled");
        }
        return !inMug && item.y < GAME_HEIGHT && lives > 0;
      });
      return sounds;
    },
    draw(context, palette) {
      context.fillStyle = palette.background;
      context.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

      for (const item of items) {
        const x = Math.round(item.x);
        const y = Math.round(item.y);
        if (item.bug) {
          context.fillStyle = palette.danger;
          context.fillRect(x - 2, y - 8, 4, 8);
          context.fillRect(x - 5, y - 7, 10, 1);
          context.fillRect(x - 5, y - 4, 10, 1);
          context.fillRect(x - 5, y - 1, 10, 1);
        } else {
          // A paper cup with a lid.
          context.fillStyle = palette.ink;
          context.fillRect(x - 3, y - 7, 6, 7);
          context.fillRect(x - 4, y - 9, 8, 2);
        }
      }

      context.fillStyle = lives === 0 ? palette.danger : palette.accent;
      const left = Math.round(mugX) - MUG_WIDTH / 2;
      context.fillRect(left, MUG_Y, MUG_WIDTH, MUG_HEIGHT);
      context.fillRect(left + MUG_WIDTH, MUG_Y + 2, 4, 2);
      context.fillRect(left + MUG_WIDTH + 2, MUG_Y + 4, 2, 2);
      context.fillRect(left + MUG_WIDTH, MUG_Y + 6, 4, 2);
      for (let life = 0; life < lives; life += 1) {
        context.fillRect(4 + life * 8, 4, 5, 3);
      }
    },
    score: () => points,
    over: () => lives === 0,
  };
};
