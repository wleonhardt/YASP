import { useEffect, useRef } from "react";
import { createEngine, type Engine } from "./engine";
import { createWatchdog, stepEffectsDown, type EffectsTier } from "./tier";

/** A cursor trail particle is dropped each time the mouse has moved this far. */
const TRAIL_SPACING = 28;

/**
 * The particle engine for a `<canvas className="arcade-fx">`, sized for the
 * tier, with the cursor trail on Full. `engine.current` is null while
 * effects are disabled.
 */
export function useEffectsCanvas(enabled: boolean, tier: EffectsTier) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled || !canvas) {
      return;
    }

    const created = createEngine(canvas, {
      capacity: tier === "full" ? 256 : 96,
      maxPixelRatio: tier === "full" ? 1.5 : 1,
      onFrame: createWatchdog(stepEffectsDown),
    });
    engine.current = created;

    let last: { x: number; y: number } | null = null;
    const trail = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      if (last && Math.hypot(event.clientX - last.x, event.clientY - last.y) < TRAIL_SPACING) {
        return;
      }
      last = { x: event.clientX, y: event.clientY };
      created.spawn({
        x: event.clientX,
        y: event.clientY,
        vx: 0,
        vy: 24,
        life: 0.35,
        size: 4,
        color: getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim(),
      });
    };
    if (tier === "full") {
      window.addEventListener("pointermove", trail);
    }

    return () => {
      window.removeEventListener("pointermove", trail);
      created.destroy();
      engine.current = null;
    };
  }, [enabled, tier]);

  return { canvasRef, engine };
}
