import { useId, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  ARCADE_SOUND_OFF,
  ARCADE_SOUND_ON,
  setArcadeSound,
  useArcadeSound,
} from "../arcade/audio/preferences";
import { useTheme } from "../hooks/useTheme";
import { primeRoomAudio } from "../lib/audio";

/**
 * The arcade's title screen. It asks once whether this person wants sound,
 * so nothing is ever played into a meeting unasked. The click also gives the
 * browser the user gesture it needs before it will play audio.
 */
export function PressStart() {
  const { t } = useTranslation();
  const { isCalm } = useTheme();
  const sound = useArcadeSound();
  const open = !isCalm && sound === null;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const quietButtonRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    if (!open) {
      return;
    }

    const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    quietButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setArcadeSound(ARCADE_SOUND_OFF);
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) {
        return;
      }

      const buttons = Array.from(dialogRef.current.querySelectorAll<HTMLElement>("button"));
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousActive?.focus();
    };
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div className="modal-backdrop">
      <div
        ref={dialogRef}
        className="deck-modal press-start"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <h2 id={titleId} className="press-start__title">
          {t("pressStart.title")}
        </h2>
        <p id={descriptionId} className="press-start__description">
          {t("pressStart.description")}
        </p>
        <div className="press-start__actions">
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              void primeRoomAudio();
              setArcadeSound(ARCADE_SOUND_ON);
            }}
          >
            {t("pressStart.withSound")}
          </button>
          <button
            ref={quietButtonRef}
            type="button"
            className="button button--secondary"
            onClick={() => setArcadeSound(ARCADE_SOUND_OFF)}
          >
            {t("pressStart.quiet")}
          </button>
        </div>
        <p className="press-start__hint">{t("pressStart.hint")}</p>
      </div>
    </div>
  );
}
