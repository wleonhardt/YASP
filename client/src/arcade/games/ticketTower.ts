import { GAME_HEIGHT, GAME_WIDTH, type CreateGame, type GameSound } from "./types";

const TICKET_HEIGHT = 8;
/** Narrow enough that a ticket still at either wall misses the first one. */
const FIRST_WIDTH = 72;
/** A drop this close to lined up counts as perfect and loses nothing. */
const PERFECT = 2.5;
/** A ticket left alone drops by itself on this many bounces, so the game always ends. */
const MAX_BOUNCES = 4;
const VISIBLE_ROWS = 12;

type Ticket = { x: number; width: number };

/** One button: drop sliding tickets on a stack. Whatever hangs over is cut off. */
export const create: CreateGame = (random) => {
  const stack: Ticket[] = [{ x: (GAME_WIDTH - FIRST_WIDTH) / 2, width: FIRST_WIDTH }];
  let moving: Ticket;
  let direction = 1;
  let bounces = 0;
  let points = 0;
  let dead = false;

  function addTicket() {
    const { width } = stack[stack.length - 1];
    direction = random() < 0.5 ? 1 : -1;
    bounces = 0;
    moving = { x: direction > 0 ? 0 : GAME_WIDTH - width, width };
  }
  addTicket();

  function drop(): GameSound[] {
    const top = stack[stack.length - 1];
    if (Math.abs(moving.x - top.x) <= PERFECT) {
      stack.push({ ...top });
      points += 20;
      addTicket();
      return ["ticket_perfect"];
    }
    const left = Math.max(moving.x, top.x);
    const width = Math.min(moving.x, top.x) + top.width - left;
    if (width <= 0) {
      dead = true;
      return [];
    }
    stack.push({ x: left, width });
    points += 10;
    addTicket();
    return ["ticket_drop"];
  }

  return {
    step(input) {
      if (dead) {
        return [];
      }
      moving.x += direction * (1.8 + Math.min(stack.length, 40) * 0.06);
      const end = GAME_WIDTH - moving.width;
      if (moving.x <= 0 || moving.x >= end) {
        moving.x = Math.max(0, Math.min(end, moving.x));
        direction = -direction;
        bounces += 1;
      }
      return input.firePressed || bounces === MAX_BOUNCES ? drop() : [];
    },
    draw(context, palette) {
      context.fillStyle = palette.background;
      context.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

      const hidden = Math.max(0, stack.length - VISIBLE_ROWS);
      const drawTicket = (ticket: Ticket, row: number) => {
        const y = GAME_HEIGHT - (row - hidden + 1) * TICKET_HEIGHT;
        context.fillRect(Math.round(ticket.x), y, Math.max(1, Math.round(ticket.width)), TICKET_HEIGHT - 1);
      };
      context.fillStyle = palette.ink;
      stack.slice(hidden).forEach((ticket, index) => drawTicket(ticket, hidden + index));
      context.fillStyle = dead ? palette.danger : palette.accent;
      drawTicket(moving, stack.length);
    },
    score: () => points,
    over: () => dead,
  };
};
