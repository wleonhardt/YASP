import type { PublicRoomState } from "@yasp/shared";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { diffRoomState } from "../arcade/events";
import { participantPoints, playEffect } from "../arcade/fx/effects";
import { useEffectsTier } from "../arcade/fx/tier";
import { useEffectsCanvas } from "../arcade/fx/useEffectsCanvas";
import { useTheme } from "../hooks/useTheme";

/** Mirrors the effects tier onto `<html data-fx>`, where the ambient scenes read it. */
export function useEffectsTierAttribute() {
  const tier = useEffectsTier();

  useEffect(() => {
    document.documentElement.dataset.fx = tier;
  }, [tier]);
}

const BANNERS = {
  consensus: "arcadeFx.perfect",
  split: "arcadeFx.split",
  "time-up": "arcadeFx.timeUp",
} as const;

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
  const { canvasRef, engine } = useEffectsCanvas(enabled, tier);
  const previous = useRef(roomState);
  const lastSeen = useRef(new Map<string, { x: number; y: number }>());
  const [banner, setBanner] = useState<{ key: number; kind: keyof typeof BANNERS } | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = roomState;
    if (!engine.current) {
      return;
    }
    for (const event of diffRoomState(before, roomState)) {
      playEffect(engine.current.spawn, event, tier === "lite", lastSeen.current);
      const kind =
        event.type === "timer_done"
          ? "time-up"
          : event.type === "reveal" && event.outcome !== "mixed"
            ? event.outcome
            : null;
      if (kind) {
        setBanner((shown) => ({ key: (shown?.key ?? 0) + 1, kind }));
      }
    }
    lastSeen.current = participantPoints();
  }, [engine, roomState, tier]);

  if (!enabled) {
    return null;
  }

  return (
    <>
      <canvas ref={canvasRef} className="arcade-fx" aria-hidden="true" />
      {banner ? (
        <div
          key={banner.key}
          className={`reveal-banner reveal-banner--${banner.kind}`}
          aria-hidden="true"
          onAnimationEnd={() => setBanner(null)}
        >
          {t(BANNERS[banner.kind])}
        </div>
      ) : null}
    </>
  );
}
