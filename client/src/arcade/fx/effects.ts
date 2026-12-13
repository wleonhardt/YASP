import type { ArcadeEvent } from "../events";
import type { Particle } from "./engine";

type Spawn = (particle: Particle) => void;
type Point = { x: number; y: number };

type BurstOptions = {
  count: number;
  /** Fastest particle, in pixels per second. */
  speed: number;
  life: number;
  colors: string[];
  gravity?: number;
  delay?: number;
};

/** Particles thrown outward from a point. */
export function burst(spawn: Spawn, at: Point, options: BurstOptions) {
  for (let index = 0; index < options.count; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = options.speed * (0.35 + Math.random() * 0.65);
    spawn({
      x: at.x,
      y: at.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: options.life * (0.6 + Math.random() * 0.4),
      color: options.colors[index % options.colors.length],
      size: index % 3 === 0 ? 6 : 4,
      gravity: options.gravity,
      delay: options.delay,
    });
  }
}

const LASER_SECONDS = 0.22;
const LASER_PARTICLES = 12;

/** A streak from one point to another. Returns how long it takes to arrive. */
export function laser(spawn: Spawn, from: Point, to: Point, color: string): number {
  for (let index = 0; index < LASER_PARTICLES; index += 1) {
    spawn({
      x: from.x,
      y: from.y,
      vx: (to.x - from.x) / LASER_SECONDS,
      vy: (to.y - from.y) / LASER_SECONDS,
      life: LASER_SECONDS,
      color,
      size: 5,
      delay: index * 0.005,
    });
  }
  return LASER_SECONDS;
}

type Palette = { accent: string; ring: string; success: string; warning: string; danger: string };

function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(name).trim();
  return {
    accent: token("--color-accent"),
    ring: token("--color-ring"),
    success: token("--color-success"),
    warning: token("--color-warning"),
    danger: token("--color-danger"),
  };
}

function centreOf(selector: string): Point | null {
  const bounds = document.querySelector(selector)?.getBoundingClientRect();
  if (!bounds || bounds.width === 0) {
    return null;
  }
  return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
}

/** Where the action is: near the top of the stage, kept on screen. */
function stagePoint(): Point {
  const bounds = document.querySelector(".room-layout__stage")?.getBoundingClientRect();
  const x = bounds ? bounds.left + bounds.width / 2 : window.innerWidth / 2;
  const y = bounds ? bounds.top + 140 : window.innerHeight / 3;
  return { x, y: Math.max(80, Math.min(window.innerHeight - 80, y)) };
}

function participantPoint(participantId: string): Point | null {
  return centreOf(`[data-participant-id="${CSS.escape(participantId)}"]`);
}

/**
 * Draws the effect for one room event. `lite` halves particle counts and
 * shortens lifetimes. Round changes are not handled here: `RoundCard` owns
 * that moment.
 */
export function playEffect(spawn: Spawn, event: ArcadeEvent, lite: boolean) {
  const palette = readPalette();
  const count = (full: number) => Math.round(full * (lite ? 0.5 : 1));
  const life = (full: number) => full * (lite ? 0.6 : 1);

  switch (event.type) {
    case "vote_cast": {
      const from = participantPoint(event.participantId);
      const to = stagePoint();
      const delay = from ? laser(spawn, from, to, palette.ring) : 0;
      burst(spawn, to, { count: count(12), speed: 160, life: life(0.4), colors: [palette.ring], delay });
      return;
    }
    case "self_vote": {
      const at = centreOf(".vote-card--selected");
      if (at) {
        burst(spawn, at, { count: count(14), speed: 220, life: life(0.35), colors: [palette.accent] });
      }
      return;
    }
    case "player_joined": {
      const at = participantPoint(event.participantId);
      if (at) {
        burst(spawn, at, { count: count(12), speed: 140, life: life(0.5), colors: [palette.success] });
      }
      return;
    }
    case "reveal": {
      if (event.outcome === "consensus") {
        // Fireworks: several shells across the upper half, a beat apart.
        const colors = [palette.accent, palette.ring, palette.success, palette.warning];
        const shells = lite ? 3 : 5;
        for (let shell = 0; shell < shells; shell += 1) {
          const at = {
            x: window.innerWidth * (0.15 + (0.7 * (shell + 0.5)) / shells),
            y: window.innerHeight * (0.2 + 0.25 * Math.random()),
          };
          burst(spawn, at, {
            count: count(40),
            speed: 260,
            life: life(1.1),
            colors: [colors[shell % colors.length], colors[(shell + 1) % colors.length]],
            gravity: 220,
            delay: shell * 0.18,
          });
        }
        return;
      }
      burst(spawn, stagePoint(), {
        count: count(48),
        speed: 320,
        life: life(0.7),
        colors:
          event.outcome === "split" ? [palette.danger, palette.warning] : [palette.accent, palette.warning],
        gravity: 260,
      });
      return;
    }
    default:
      return;
  }
}
