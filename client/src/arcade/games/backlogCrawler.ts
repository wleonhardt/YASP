import { GAME_HEIGHT, GAME_WIDTH, type CreateGame, type GameSound } from "./types";

const CELL = 10;
const COLUMNS = GAME_WIDTH / CELL;
const ROWS = GAME_HEIGHT / CELL;

type Cell = { x: number; y: number };

const DIRECTIONS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};
const KEYS = ["left", "right", "up", "down"] as const;

const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;

/** Grid crawler: eat tickets, grow longer, and keep off the walls and your own tail. */
export const create: CreateGame = (random) => {
  /** Head first. */
  const body: Cell[] = [6, 5, 4, 3].map((x) => ({ x, y: ROWS / 2 }));
  let direction: Cell = DIRECTIONS.right;
  /** Up to two turns, so two quick presses make a U-turn. */
  const turns: Cell[] = [];
  let held = { left: false, right: false, up: false, down: false };
  let untilMove = 0;
  let eaten = 0;
  let dead = false;
  let ticket = placeTicket();

  function placeTicket(): Cell {
    const free: Cell[] = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLUMNS; x += 1) {
        if (!body.some((cell) => same(cell, { x, y }))) {
          free.push({ x, y });
        }
      }
    }
    return free[Math.floor(random() * free.length)];
  }

  function turn(next: Cell) {
    const heading = turns[turns.length - 1] ?? direction;
    // Only a turn across the current heading means anything.
    if (turns.length < 2 && (next.x === 0) !== (heading.x === 0)) {
      turns.push(next);
    }
  }

  return {
    step(input) {
      if (dead) {
        return [];
      }
      for (const key of KEYS) {
        if (input[key] && !held[key]) {
          turn(DIRECTIONS[key]);
        }
      }
      held = { left: input.left, right: input.right, up: input.up, down: input.down };
      if (input.firePressed && input.pointer) {
        const { x, y } = input.pointer;
        const heading = turns[turns.length - 1] ?? direction;
        if (heading.y === 0) {
          turn(y < (body[0].y + 0.5) * CELL ? DIRECTIONS.up : DIRECTIONS.down);
        } else {
          turn(x < (body[0].x + 0.5) * CELL ? DIRECTIONS.left : DIRECTIONS.right);
        }
      }

      untilMove -= 1;
      if (untilMove > 0) {
        return [];
      }
      untilMove = Math.max(3, 6 - Math.floor(eaten / 6));

      const sounds: GameSound[] = [];
      const next = turns.shift();
      if (next) {
        direction = next;
        sounds.push("crawler_turn");
      }
      const head = { x: body[0].x + direction.x, y: body[0].y + direction.y };
      const ate = same(head, ticket);
      const tail = ate ? undefined : body.pop();
      const outside = head.x < 0 || head.x >= COLUMNS || head.y < 0 || head.y >= ROWS;
      if (outside || body.some((cell) => same(cell, head))) {
        if (tail) {
          body.push(tail);
        }
        dead = true;
        return sounds;
      }
      body.unshift(head);
      if (ate) {
        eaten += 1;
        sounds.push("ticket_eaten");
        if (body.length === COLUMNS * ROWS) {
          dead = true;
        } else {
          ticket = placeTicket();
        }
      }
      return sounds;
    },
    draw(context, palette) {
      context.fillStyle = palette.background;
      context.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

      context.fillStyle = palette.ink;
      context.fillRect(ticket.x * CELL + 1, ticket.y * CELL + 2, CELL - 2, CELL - 4);

      context.fillStyle = dead ? palette.danger : palette.accent;
      for (const cell of body) {
        context.fillRect(cell.x * CELL, cell.y * CELL, CELL - 1, CELL - 1);
      }
      context.fillStyle = palette.background;
      context.fillRect(body[0].x * CELL + 3 + direction.x * 2, body[0].y * CELL + 3 + direction.y * 2, 3, 3);
    },
    score: () => eaten * 10,
    over: () => dead,
  };
};
