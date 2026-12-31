import { useEffect, useRef } from "react";
import { isRoomAudioPrimed, playTimerComplete, playTimerTick } from "../lib/audio";
import { useTimerSoundPreference } from "../hooks/useTimerSoundPreference";
import { useTranslation } from "react-i18next";
import type { PublicRoomState } from "@yasp/shared";
import { setMusicDucked } from "../arcade/audio/music";
import { formatCountdown, formatTimerDuration, getRoomTimerStatus, useRoomTimerCountdown } from "./RoomTimer";

type Props = {
  state: PublicRoomState;
  serverClockOffsetMs?: number;
};

export function TimerStrip({ state, serverClockOffsetMs = 0 }: Props) {
  const { t } = useTranslation();
  const { remainingSeconds } = useRoomTimerCountdown(state.timer, serverClockOffsetMs);
  const timerStatus = getRoomTimerStatus(state.timer, remainingSeconds);
  const statusLabel = t(`room.timerState.${timerStatus}`);
  const low = state.timer.running && remainingSeconds > 0 && remainingSeconds <= 10;

  // Keep the countdown listener mounted through reveal, even when the
  // available actions move from the voting deck into the results panel.
  const [soundEnabled] = useTimerSoundPreference();
  const previousRemainingSeconds = useRef(remainingSeconds);
  const previousCompletedAt = useRef(state.timer.completedAt);
  useEffect(() => {
    if (soundEnabled && isRoomAudioPrimed()) {
      if (
        state.timer.running &&
        remainingSeconds > 0 &&
        remainingSeconds <= 10 &&
        remainingSeconds < previousRemainingSeconds.current
      ) {
        void playTimerTick(remainingSeconds <= 5 ? "fast" : "slow");
      }
      if (state.timer.completedAt !== null && state.timer.completedAt !== previousCompletedAt.current) {
        void playTimerComplete();
      }
    }
    previousRemainingSeconds.current = remainingSeconds;
    previousCompletedAt.current = state.timer.completedAt;
  }, [remainingSeconds, soundEnabled, state.timer.running, state.timer.completedAt]);

  // The countdown ticks must be heard, so the music steps back for them.
  useEffect(() => {
    setMusicDucked(low);
    return () => setMusicDucked(false);
  }, [low]);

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
