import type { PublicRoomState } from "@yasp/shared";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { diffRoomState } from "../arcade/events";
import { playEffect } from "../arcade/fx/effects";
import { createEngine, type Engine } from "../arcade/fx/engine";
import { createWatchdog, stepEffectsDown, useEffectsTier } from "../arcade/fx/tier";
import { useTheme } from "../hooks/useTheme";

/** Mirrors the effects tier onto `<html data-fx>`, where the ambient scenes read it. */
export function useEffectsTierAttribute() {
  const tier = useEffectsTier();

  useEffect(() => {
    document.documentElement.dataset.fx = tier;
  }, [tier]);
}

const BANNERS = { consensus: "arcadeFx.perfect", split: "arcadeFx.split" } as const;

/** A cursor trail particle is dropped each time the mouse has moved this far. */
const TRAIL_SPACING = 28;

/**
 * Lasers, explosions, and fireworks for what happens in the room, drawn on
 * one canvas above the page. It is decoration: hidden from assistive
 * technology and transparent to the pointer. Nothing renders in Calm or on
 * the Off tier, which reduced motion and forced colours select.
 */
export function ArcadeEffects({ roomState }: { roomState: PublicRoomState }) {
  const { t } = useTranslation();
  const { isCalm } = useTheme();
  const tier = useEffectsTier();
  const enabled = !isCalm && tier !== "off";
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engine = useRef<Engine | null>(null);
  const previous = useRef(roomState);
  const [banner, setBanner] = useState<{ key: number; outcome: keyof typeof BANNERS } | null>(null);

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

  useEffect(() => {
    const before = previous.current;
    previous.current = roomState;
    if (!engine.current) {
      return;
    }
    for (const event of diffRoomState(before, roomState)) {
      playEffect(engine.current.spawn, event, tier === "lite");
      if (event.type === "reveal" && event.outcome !== "mixed") {
        setBanner({ key: roomState.roundNumber, outcome: event.outcome });
      }
    }
  }, [roomState, tier]);

  if (!enabled) {
    return null;
  }

  return (
    <>
      <canvas ref={canvasRef} className="arcade-fx" aria-hidden="true" />
      {banner ? (
        <div
          key={banner.key}
          className={`reveal-banner reveal-banner--${banner.outcome}`}
          aria-hidden="true"
          onAnimationEnd={() => setBanner(null)}
        >
          {t(BANNERS[banner.outcome])}
        </div>
      ) : null}
    </>
  );
}
