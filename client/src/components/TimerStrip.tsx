import { useEffect } from "react";
import { useRoomTimerSounds } from "../hooks/useRoomTimerSounds";
import { useTranslation } from "react-i18next";
import type { PublicRoomState } from "@yasp/shared";
import { setMusicDucked } from "../arcade/audio/music";
import { formatCountdown, formatTimerDuration, getRoomTimerStatus, useRoomTimerCountdown } from "./RoomTimer";

type Props = {
  state: PublicRoomState;
  visible?: boolean;
  joined?: boolean;
  serverClockOffsetMs?: number;
};

export function TimerStrip({ state, serverClockOffsetMs = 0, visible = true, joined = true }: Props) {
  const { t } = useTranslation();
  const { remainingSeconds } = useRoomTimerCountdown(state.timer, serverClockOffsetMs);
  const timerStatus = getRoomTimerStatus(state.timer, remainingSeconds);
  const statusLabel = t(`room.timerState.${timerStatus}`);
  const low = state.timer.running && remainingSeconds > 0 && remainingSeconds <= 10;

  // Keep one listener alive even before the strip is visible and across reveals.
  useRoomTimerSounds(state.timer, remainingSeconds, joined);

  // The countdown ticks must be heard, so the music steps back for them.
  useEffect(() => {
    setMusicDucked(low);
    return () => setMusicDucked(false);
  }, [low]);

  if (!visible) return null;

  return (
    <section className={low ? "timer-strip timer-strip--low" : "timer-strip"} aria-label={t("room.timer")}>
      <div className="timer-strip__copy">
        <div className="section-label">{t("room.timer")}</div>
        <p>
          {t("room.timerDuration")} {formatTimerDuration(state.timer.durationSeconds)}
        </p>
      </div>
      <div className="timer-strip__status">
        <strong className="timer-strip__value">{formatCountdown(remainingSeconds)}</strong>
        <span
          className={["ui-chip", timerStatus === "complete" ? "ui-chip--success" : "ui-chip--neutral"].join(
            " "
          )}
          aria-live="polite"
        >
          {statusLabel}
        </span>
      </div>
    </section>
  );
}
