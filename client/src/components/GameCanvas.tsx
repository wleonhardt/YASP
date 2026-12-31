import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { playGameSound } from "../arcade/audio/sfx";
import {
  GAME_HEIGHT,
  GAME_WIDTH,
  STEPS_PER_SECOND,
  type Game,
  type GameInput,
  type GamePalette,
} from "../arcade/games/types";

const STEP_MS = 1000 / STEPS_PER_SECOND;
const IDLE_INPUT: GameInput = {
  left: false,
  right: false,
  up: false,
  down: false,
  fire: false,
  firePressed: false,
  pointer: null,
};

/** Number keys are left alone on purpose: they cast votes. */
const KEYS: Record<string, "left" | "right" | "up" | "down" | "fire"> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  " ": "fire",
};

function readPalette(element: Element): GamePalette {
  const style = getComputedStyle(element);
  const token = (name: string) => style.getPropertyValue(name).trim();
  return {
    background: token("--color-bg"),
    ink: token("--color-text"),
    dim: token("--color-text-muted"),
    accent: token("--color-accent"),
    danger: token("--color-danger"),
  };
}

type GameCanvasProps = {
  game: Game;
  label: string;
  describedBy: string;
  soundEffects: boolean;
  onScore: (score: number) => void;
  /** The game ended, or the player pressed Escape. */
  onEnd: () => void;
};

/**
 * Runs one game on a small canvas at a fixed step rate. The game only
 * advances while the canvas has focus, so clicking anywhere else in the room
 * (to change a vote, say) pauses it.
 */
export function GameCanvas({ game, label, describedBy, soundEffects, onScore, onEnd }: GameCanvasProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const input = useRef<GameInput>({ ...IDLE_INPUT });
  /** Let go of since the last step. Cleared after a step, so a press shorter than one still counts. */
  const released = useRef(new Set<"left" | "right" | "up" | "down" | "fire">());
  const callbacks = useRef({ soundEffects, onScore, onEnd });
  const [score, setScore] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    callbacks.current = { soundEffects, onScore, onEnd };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) {
      return;
    }

    canvas.focus();
    const palette = readPalette(canvas);
    let frame: number | undefined;
    let last: number | undefined;
    let owed = 0;
    let shown = 0;

    const tick = (now: number) => {
      owed += Math.min(now - (last ?? now), 250);
      last = now;
      while (owed >= STEP_MS && !game.over()) {
        const sounds = game.step(input.current);
        if (callbacks.current.soundEffects) {
          sounds.forEach(playGameSound);
        }
        input.current.firePressed = false;
        released.current.forEach((control) => {
          input.current[control] = false;
        });
        released.current.clear();
        owed -= STEP_MS;
      }
      game.draw(context, palette);

      if (game.score() !== shown) {
        shown = game.score();
        setScore(shown);
        callbacks.current.onScore(shown);
      }
      if (game.over()) {
        if (callbacks.current.soundEffects) {
          playGameSound("game_over");
        }
        callbacks.current.onEnd();
        return;
      }
      frame = requestAnimationFrame(tick);
    };

    const pause = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      setPaused(true);
    };
    const resume = () => {
      if (document.hidden || document.activeElement !== canvas || !document.hasFocus()) {
        pause();
        return;
      }
      if (frame !== undefined) return;
      // Ignore time, pointer movement and keys carried over from the pause.
      last = undefined;
      owed = 0;
      input.current = { ...IDLE_INPUT };
      released.current.clear();
      setPaused(false);
      frame = requestAnimationFrame(tick);
    };

    canvas.addEventListener("blur", pause);
    canvas.addEventListener("focus", resume);
    window.addEventListener("blur", pause);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    resume();

    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      canvas.removeEventListener("blur", pause);
      canvas.removeEventListener("focus", resume);
      window.removeEventListener("blur", pause);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [game]);

  const handleKey = (event: KeyboardEvent<HTMLCanvasElement>, down: boolean) => {
    if (event.key === "Escape" && down) {
      event.preventDefault();
      onEnd();
      return;
    }
    const control = KEYS[event.key];
    if (!control) {
      return;
    }
    event.preventDefault();
    if (down) {
      if (event.repeat && !input.current[control]) return;
      released.current.delete(control);
      input.current[control] = true;
    } else {
      released.current.add(control);
    }
    if (control !== "fire") {
      input.current.pointer = null;
    } else if (down && !event.repeat) {
      input.current.firePressed = true;
    }
  };

  const movePointer = (event: PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    input.current.pointer = {
      x: ((event.clientX - bounds.left) * GAME_WIDTH) / bounds.width,
      y: ((event.clientY - bounds.top) * GAME_HEIGHT) / bounds.height,
    };
  };

  const releasePointer = () => {
    released.current.add("fire");
  };

  return (
    <div className="arcade-game__play">
      <canvas
        ref={canvasRef}
        className="arcade-game__canvas"
        width={GAME_WIDTH}
        height={GAME_HEIGHT}
        tabIndex={0}
        // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role -- A keyboard-driven game is what role="application" is for: it tells assistive technology to pass keys through.
        role="application"
        aria-label={label}
        aria-describedby={describedBy}
        onKeyDown={(event) => handleKey(event, true)}
        onKeyUp={(event) => handleKey(event, false)}
        onPointerDown={(event) => {
          event.currentTarget.focus();
          movePointer(event);
          released.current.delete("fire");
          input.current.fire = true;
          input.current.firePressed = true;
        }}
        onPointerMove={movePointer}
        onPointerUp={releasePointer}
        onPointerCancel={releasePointer}
      />
      <p className="arcade-game__status">
        <span>{t("arcadeGame.score", { score })}</span>
        {/* Touch screens get this in place of the Escape hint; see arcade.css. */}
        <button type="button" className="button button--secondary arcade-game__stop" onClick={onEnd}>
          {t("arcadeGame.stop")}
        </button>
        {paused ? (
          <span className="arcade-game__paused">{t("arcadeGame.paused")}</span>
        ) : (
          <span className="arcade-game__exit-hint">{t("arcadeGame.exitHint")}</span>
        )}
      </p>
    </div>
  );
}
