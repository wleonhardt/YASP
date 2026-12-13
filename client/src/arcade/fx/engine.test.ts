import { describe, expect, it, vi } from "vitest";
import { createParticles, type Particle } from "./engine";

const SPARK: Particle = { x: 0, y: 0, vx: 100, vy: 0, life: 1, color: "#ffffff", size: 4 };

describe("createParticles", () => {
  it("has nothing alive until something is spawned", () => {
    expect(createParticles(8).step(0.016)).toBe(0);
  });

  it("keeps a particle alive for its lifetime and then frees it", () => {
    const particles = createParticles(8);
    particles.spawn(SPARK);

    expect(particles.step(0.5)).toBe(1);
    expect(particles.step(0.6)).toBe(0);
  });

  it("counts a delayed particle as alive while it waits", () => {
    const particles = createParticles(8);
    particles.spawn({ ...SPARK, delay: 1 });

    expect(particles.step(0.9)).toBe(1);
    expect(particles.step(0.9)).toBe(1);
    expect(particles.step(0.9)).toBe(0);
  });

  it("starts a delayed particle from its origin at the moment its delay ends", () => {
    const particles = createParticles(8);
    const fillRect = vi.fn();
    particles.spawn({ ...SPARK, vx: 1000, delay: 0.01 });

    particles.step(0.016);
    particles.draw({ fillRect } as unknown as CanvasRenderingContext2D);

    // 6 ms of travel at 1000 px/s, drawn centred on a 4 px square.
    expect(fillRect).toHaveBeenCalledWith(4, -2, 4, 4);
  });

  it("drops new particles when the pool is full, and reuses freed slots", () => {
    const particles = createParticles(4);
    for (let index = 0; index < 10; index += 1) {
      particles.spawn(SPARK);
    }
    expect(particles.step(0.1)).toBe(4);

    particles.step(1);
    particles.spawn(SPARK);
    expect(particles.step(0.1)).toBe(1);
  });
});
