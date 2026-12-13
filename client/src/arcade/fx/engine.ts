export type Particle = {
  x: number;
  y: number;
  /** Pixels per second. */
  vx: number;
  vy: number;
  /** Seconds visible. */
  life: number;
  color: string;
  size: number;
  /** Pixels per second squared, downward. */
  gravity?: number;
  /** Seconds to wait before appearing. */
  delay?: number;
};

/**
 * A fixed pool of particles. Nothing is allocated after creation: a spawn
 * takes a free slot, and when the pool is full the new particle is dropped.
 */
export function createParticles(capacity: number) {
  const x = new Float32Array(capacity);
  const y = new Float32Array(capacity);
  const vx = new Float32Array(capacity);
  const vy = new Float32Array(capacity);
  const gravity = new Float32Array(capacity);
  const size = new Float32Array(capacity);
  /** Total lifetime in seconds. Zero marks a free slot. */
  const life = new Float32Array(capacity);
  /** Negative while the particle is still waiting out its delay. */
  const age = new Float32Array(capacity);
  const color = new Array<string>(capacity).fill("");

  return {
    spawn(particle: Particle) {
      const slot = life.indexOf(0);
      if (slot < 0) {
        return;
      }
      x[slot] = particle.x;
      y[slot] = particle.y;
      vx[slot] = particle.vx;
      vy[slot] = particle.vy;
      gravity[slot] = particle.gravity ?? 0;
      size[slot] = particle.size;
      life[slot] = particle.life;
      age[slot] = -(particle.delay ?? 0);
      color[slot] = particle.color;
    },

    /** Advances every particle by `seconds` and returns how many are left. */
    step(seconds: number): number {
      let alive = 0;
      for (let slot = 0; slot < capacity; slot += 1) {
        if (life[slot] === 0) {
          continue;
        }
        age[slot] += seconds;
        if (age[slot] >= life[slot]) {
          life[slot] = 0;
          continue;
        }
        alive += 1;
        if (age[slot] > 0) {
          // A particle whose delay ended during this step only moves for the time since.
          const moving = Math.min(seconds, age[slot]);
          vy[slot] += gravity[slot] * moving;
          x[slot] += vx[slot] * moving;
          y[slot] += vy[slot] * moving;
        }
      }
      return alive;
    },

    /** Draws every visible particle as a square. It fades over the second half of its life. */
    draw(context: CanvasRenderingContext2D) {
      for (let slot = 0; slot < capacity; slot += 1) {
        if (life[slot] === 0 || age[slot] < 0) {
          continue;
        }
        const half = size[slot] / 2;
        context.globalAlpha = Math.min(1, 2 - (2 * age[slot]) / life[slot]);
        context.fillStyle = color[slot];
        context.fillRect(Math.round(x[slot] - half), Math.round(y[slot] - half), size[slot], size[slot]);
      }
      context.globalAlpha = 1;
    },
  };
}

type EngineOptions = {
  capacity: number;
  /** The backing store never exceeds this many device pixels per CSS pixel. */
  maxPixelRatio: number;
  /** Told the time between consecutive frames, for the watchdog. */
  onFrame: (frameMs: number) => void;
};

export type Engine = { spawn: (particle: Particle) => void; destroy: () => void };

/**
 * Draws particles on one full-viewport canvas. The frame loop runs only while
 * a particle is alive, so an idle room costs nothing. Squares only: no blur
 * and no shadows, which are what hurt weak GPUs.
 */
export function createEngine(canvas: HTMLCanvasElement, options: EngineOptions): Engine {
  const context = canvas.getContext("2d");
  const particles = createParticles(options.capacity);
  let frame = 0;
  let last = 0;
  let ratio = 1;

  const tick = (now: number) => {
    const elapsed = last === 0 ? 0 : now - last;
    // A long gap means the tab was hidden. It says nothing about the device.
    if (last !== 0 && elapsed < 250) {
      options.onFrame(elapsed);
    }
    last = now;

    const alive = particles.step(Math.min(elapsed, 50) / 1000);
    context?.setTransform(ratio, 0, 0, ratio, 0, 0);
    context?.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (alive === 0) {
      frame = 0;
      return;
    }
    if (context) {
      particles.draw(context);
    }
    frame = requestAnimationFrame(tick);
  };

  return {
    spawn(particle) {
      particles.spawn(particle);
      if (frame === 0) {
        ratio = Math.min(window.devicePixelRatio || 1, options.maxPixelRatio);
        const width = Math.round(window.innerWidth * ratio);
        const height = Math.round(window.innerHeight * ratio);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        last = 0;
        frame = requestAnimationFrame(tick);
      }
    },
    destroy() {
      cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
