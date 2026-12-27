import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { burst, laser, participantPoints, playEffect, ring } from "./effects";
import type { Particle } from "./engine";

function collector() {
  const particles: Particle[] = [];
  return { particles, spawn: (particle: Particle) => particles.push(particle) };
}

function place(element: Element, left: number, top: number) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(left, top, 40, 40));
}

describe("burst", () => {
  it("throws the requested number of particles out from one point", () => {
    const { particles, spawn } = collector();

    burst(spawn, { x: 50, y: 60 }, { count: 20, speed: 100, life: 1, colors: ["#ff0000", "#00ff00"] });

    expect(particles).toHaveLength(20);
    expect(particles.every((particle) => particle.x === 50 && particle.y === 60)).toBe(true);
    expect(new Set(particles.map((particle) => particle.color))).toEqual(new Set(["#ff0000", "#00ff00"]));
  });
});

describe("laser", () => {
  it("sends particles that arrive at the target when their life ends", () => {
    const { particles, spawn } = collector();

    const seconds = laser(spawn, { x: 0, y: 0 }, { x: 300, y: 100 }, "#00ffff");

    for (const particle of particles) {
      expect(particle.x + particle.vx * seconds).toBeCloseTo(300);
      expect(particle.y + particle.vy * seconds).toBeCloseTo(100);
      expect(particle.life).toBe(seconds);
    }
  });
});

describe("ring", () => {
  it("sends every particle out at the same speed, in all directions", () => {
    const { particles, spawn } = collector();

    ring(spawn, { x: 0, y: 0 }, { count: 16, speed: 200, life: 1, color: "#ffff00" });

    expect(particles).toHaveLength(16);
    for (const particle of particles) {
      expect(Math.hypot(particle.vx, particle.vy)).toBeCloseTo(200);
    }
    expect(new Set(particles.map((particle) => Math.sign(Math.round(particle.vx)))).size).toBe(3);
  });
});

describe("playEffect", () => {
  beforeEach(() => {
    document.body.innerHTML = `<div class="room-layout__stage"></div><span data-participant-id="p2"></span>`;
    place(document.querySelector(".room-layout__stage")!, 400, 100);
    place(document.querySelector("[data-participant-id]")!, 900, 300);
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("fires a laser from the voter to the stage, then a burst where it lands", () => {
    const { particles, spawn } = collector();

    playEffect(spawn, { type: "vote_cast", participantId: "p2" }, false);

    const beam = particles.filter((particle) => particle.x === 920 && particle.y === 320);
    const impact = particles.filter((particle) => particle.x === 420);
    expect(beam.length).toBeGreaterThan(0);
    expect(impact.length).toBe(12);
    expect(impact.every((particle) => (particle.delay ?? 0) > 0)).toBe(true);
  });

  it("still marks the vote when the voter is not on screen", () => {
    const { particles, spawn } = collector();

    playEffect(spawn, { type: "vote_cast", participantId: "gone" }, false);

    expect(particles).toHaveLength(12);
  });

  it("keeps fireworks inside each tier's particle budget", () => {
    const full = collector();
    const lite = collector();

    playEffect(full.spawn, { type: "reveal", outcome: "consensus" }, false);
    playEffect(lite.spawn, { type: "reveal", outcome: "consensus" }, true);

    expect(full.particles.length).toBeGreaterThan(lite.particles.length);
    expect(full.particles.length).toBeLessThanOrEqual(256);
    expect(lite.particles.length).toBeLessThanOrEqual(96);
  });

  it("pops each revealed vote card in turn, after the main explosion", () => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<article class="participant-card"><span class="deck-token--card"></span></article>
       <article class="participant-card"><span class="deck-token--card"></span></article>`
    );
    const [first, second] = document.querySelectorAll(".deck-token--card");
    place(first, 800, 500);
    place(second, 800, 600);
    const { particles, spawn } = collector();

    playEffect(spawn, { type: "reveal", outcome: "mixed" }, false);

    const firstPop = particles.filter((particle) => particle.y === 520);
    const secondPop = particles.filter((particle) => particle.y === 620);
    expect(firstPop).toHaveLength(6);
    expect(secondPop).toHaveLength(6);
    expect(secondPop[0].delay).toBeGreaterThan(firstPop[0].delay ?? 0);
  });

  it("sends a shockwave out from the stage for a honk", () => {
    const { particles, spawn } = collector();

    playEffect(spawn, { type: "honk" }, false);

    expect(particles).toHaveLength(36);
    expect(particles.every((particle) => particle.x === 420)).toBe(true);
  });

  it("powers a leaver down where they were last seen, even once they are off the page", () => {
    const lastSeen = participantPoints();
    document.querySelector("[data-participant-id]")!.remove();
    const { particles, spawn } = collector();

    playEffect(spawn, { type: "player_left", participantId: "p2" }, false, lastSeen);

    expect(particles).toHaveLength(10);
    expect(particles.every((particle) => particle.x === 920 && particle.y === 320)).toBe(true);
    expect(particles.every((particle) => (particle.gravity ?? 0) > 0)).toBe(true);
  });

  it("draws nothing for the timer running out, which the banner covers", () => {
    const { particles, spawn } = collector();

    playEffect(spawn, { type: "timer_done" }, false);

    expect(particles).toHaveLength(0);
  });

  it("draws nothing for a round change, which the round card covers", () => {
    const { particles, spawn } = collector();

    playEffect(spawn, { type: "round_start" }, false);

    expect(particles).toHaveLength(0);
  });
});
