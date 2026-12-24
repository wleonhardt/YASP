import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useArcadeSound } from "../arcade/audio/preferences";
import { playEffect } from "../arcade/fx/effects";
import { useEffectsTier } from "../arcade/fx/tier";
import { useEffectsCanvas } from "../arcade/fx/useEffectsCanvas";
import { showNextArcadeTheme, useTheme } from "../hooks/useTheme";

/** How long the page sits untouched before the show starts. */
const IDLE_MS = 15_000;
/** How often the show moves on to the next theme and fires again. */
const CYCLE_MS = 8_000;
const INPUT_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

/**
 * Arcade attract mode for the landing page. When nobody has touched the page
 * for a while it shows off: fireworks, a blinking badge, and a walk through
 * the arcade themes. Any key, click, touch, or mouse movement stops it at
 * once and leaves the theme where it is.
 *
 * The themes are only walked when the person has not locked one and music is
 * off, because each theme has its own track and the music would keep
 * restarting. Nothing happens in Calm or on the Off effects tier, which
 * reduced motion and forced colours select.
 */
export function AttractMode() {
  const { t } = useTranslation();
  const { isCalm, preference } = useTheme();
  const tier = useEffectsTier();
  const music = useArcadeSound()?.music === true;
  const enabled = !isCalm && tier !== "off";
  const { canvasRef, engine } = useEffectsCanvas(enabled, tier);
  const [idle, setIdle] = useState(false);
  const walkThemes = preference === "arcade" && !music;

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let timer = setTimeout(() => setIdle(true), IDLE_MS);
    const wake = () => {
      clearTimeout(timer);
      setIdle(false);
      timer = setTimeout(() => setIdle(true), IDLE_MS);
    };
    INPUT_EVENTS.forEach((name) => window.addEventListener(name, wake, { passive: true }));

    return () => {
      clearTimeout(timer);
      setIdle(false);
      INPUT_EVENTS.forEach((name) => window.removeEventListener(name, wake));
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !idle) {
      return;
    }

    const show = () => {
      if (document.hidden) {
        return;
      }
      if (walkThemes) {
        showNextArcadeTheme();
      }
      if (engine.current) {
        playEffect(engine.current.spawn, { type: "reveal", outcome: "consensus" }, tier === "lite");
      }
    };
    show();
    const interval = setInterval(show, CYCLE_MS);
    return () => clearInterval(interval);
  }, [enabled, engine, idle, tier, walkThemes]);

  if (!enabled) {
    return null;
  }

  return (
    <>
      <canvas ref={canvasRef} className="arcade-fx" aria-hidden="true" />
      {idle ? (
        <div className="attract-badge" aria-hidden="true">
          {t("arcadeFx.freePlay")}
        </div>
      ) : null}
    </>
  );
}
