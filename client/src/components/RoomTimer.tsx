import { useEffect, useId, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ROOM_TIMER_MIN_SECONDS, ROOM_TIMER_MAX_SECONDS, type PublicRoomState } from "@yasp/shared";
import { requestTimerHonk } from "../hooks/useRoomTimerSounds";
import { useTimerSoundPreference } from "../hooks/useTimerSoundPreference";
import { isMeModerator } from "../lib/room";
import { SoundIcon } from "./icons/SoundIcon";

export type RoomTimerStatus = "running" | "complete" | "paused" | "ready";

const COUNTDOWN_DISPLAY_BIAS_MS = 120;

type Props = {
  state: PublicRoomState;
  onSetDuration: (durationSeconds: number) => unknown;
  onStart: () => Promise<boolean> | boolean;
  onPause: () => unknown;
  onReset: () => unknown;
  onHonk: () => Promise<boolean> | boolean;
  disabled?: boolean;
  variant?: "panel" | "embedded";
  headingLevel?: "h2" | "h3";
  className?: string;
  showSectionLabel?: boolean;
  showStatusChip?: boolean;
  roundActions?: ReactNode;
  compactActions?: boolean;
  serverClockOffsetMs?: number;
};

export function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatTimerDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  if (m === 0) return `${s}s`;
  if (s === 0) return `${m}m`;
  return `${m}m ${s}s`;
}

export function getRoomTimerStatus(
  timer: PublicRoomState["timer"],
  remainingSeconds: number
): RoomTimerStatus {
  if (timer.running) {
    return "running";
  }
  if (timer.completedAt && remainingSeconds === 0) {
    return "complete";
  }
  if (remainingSeconds < timer.durationSeconds) {
    return "paused";
  }
  return "ready";
}

export function getDisplayRemainingSeconds(
  timer: PublicRoomState["timer"],
  nowMs: number,
  serverClockOffsetMs = 0,
  displayBiasMs = COUNTDOWN_DISPLAY_BIAS_MS
): number {
  if (!timer.running || timer.endsAt === null) {
    return timer.remainingSeconds;
  }

  const adjustedNowMs = nowMs + serverClockOffsetMs;
  const remainingMs = timer.endsAt - adjustedNowMs;

  if (remainingMs <= 0) {
    return 0;
  }

  const biasedSeconds = Math.ceil((remainingMs - displayBiasMs) / 1000);
  return Math.max(1, Math.min(timer.remainingSeconds, biasedSeconds));
}

export function getCooldownSeconds(
  targetAtMs: number | null,
  nowMs: number,
  serverClockOffsetMs = 0
): number {
  if (!targetAtMs) {
    return 0;
  }

  const adjustedNowMs = nowMs + serverClockOffsetMs;
  return targetAtMs > adjustedNowMs ? Math.ceil((targetAtMs - adjustedNowMs) / 1000) : 0;
}

export function useRoomTimerCountdown(
  timer: PublicRoomState["timer"],
  serverClockOffsetMs = 0
): {
  remainingSeconds: number;
  honkCooldownSeconds: number;
} {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const remainingSeconds = useMemo(() => {
    return getDisplayRemainingSeconds(timer, nowMs, serverClockOffsetMs);
  }, [nowMs, serverClockOffsetMs, timer]);

  const honkCooldownSeconds = useMemo(
    () => getCooldownSeconds(timer.honkAvailableAt, nowMs, serverClockOffsetMs),
    [nowMs, serverClockOffsetMs, timer.honkAvailableAt]
  );

  useLayoutEffect(() => {
    setNowMs(Date.now());
  }, [timer.endsAt, timer.honkAvailableAt, timer.running]);

  useEffect(() => {
    if (!timer.running && honkCooldownSeconds === 0) {
      return;
    }

    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);

    return () => window.clearInterval(interval);
  }, [honkCooldownSeconds, timer.running]);

  return { remainingSeconds, honkCooldownSeconds };
}

const TIMER_MIN = ROOM_TIMER_MIN_SECONDS;
const TIMER_MAX = ROOM_TIMER_MAX_SECONDS;

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 6.5v11l8.5-5.5L8 6.5Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v6h-6" />
    </svg>
  );
}

function BeepIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 6a4 4 0 0 1 4 4v3.5l1.5 2.5h-11L8 13.5V10a4 4 0 0 1 4-4Z" />
      <path d="M10 18a2 2 0 0 0 4 0" />
      <path d="M18 8.5a6.5 6.5 0 0 1 0 7" />
      <path d="M6 15.5a6.5 6.5 0 0 1 0-7" />
    </svg>
  );
}

type TimerActionContentProps = {
  label: string;
  icon: ReactNode;
  badge?: ReactNode;
};

function TimerActionContent({ label, icon, badge = null }: TimerActionContentProps) {
  return (
    <>
      <span className="room-timer__button-icon">{icon}</span>
      <span className="room-timer__button-label">{label}</span>
      {badge ? <span className="room-timer__button-badge">{badge}</span> : null}
    </>
  );
}

export function RoomTimer({
  state,
  onSetDuration,
  onStart,
  onPause,
  onReset,
  onHonk,
  disabled = false,
  variant = "panel",
  headingLevel = "h2",
  className,
  showSectionLabel = true,
  showStatusChip = true,
  roundActions = null,
  compactActions = false,
  serverClockOffsetMs = 0,
}: Props) {
  const { t } = useTranslation();
  const moderator = isMeModerator(state);
  const HeadingTag = headingLevel;
  const [soundEnabled] = useTimerSoundPreference();
  const headingId = useId();
  const { remainingSeconds, honkCooldownSeconds } = useRoomTimerCountdown(state.timer, serverClockOffsetMs);
  const timerStatus = getRoomTimerStatus(state.timer, remainingSeconds);
  const timerStateLabel =
    timerStatus === "running"
      ? t("room.timerState.running")
      : timerStatus === "complete"
        ? t("room.timerState.complete")
        : timerStatus === "paused"
          ? t("room.timerState.paused")
          : t("room.timerState.ready");
  const pauseLabel = t("room.timerPause");
  const startLabel = t("room.timerStart");
  const resetLabel = t("room.timerReset");
  const honkLabel = t("room.timerHonk");
  const soundLabel = soundEnabled ? t("room.timerSoundOn") : t("room.timerSoundOff");
  const honkAccessibleLabel = honkCooldownSeconds > 0 ? `${honkLabel} (${honkCooldownSeconds})` : honkLabel;

  const summaryContent = (
    <div className="room-timer__summary">
      <div>
        {showSectionLabel && <div className="section-label">{t("room.timer")}</div>}
        <HeadingTag id={headingId} className="room-timer__value">
          {formatCountdown(remainingSeconds)}
        </HeadingTag>
      </div>
      <div className="room-timer__summary-status">
        {showStatusChip ? (
          <div
            className={["ui-chip", timerStatus === "complete" ? "ui-chip--success" : "ui-chip--neutral"].join(
              " "
            )}
            aria-live="polite"
          >
            {timerStateLabel}
          </div>
        ) : null}
        <span className="room-timer__sound-indicator" title={soundLabel}>
          <span className="sr-only">{soundLabel}</span>
          <span aria-hidden="true">
            <SoundIcon enabled={soundEnabled} />
          </span>
        </span>
      </div>
    </div>
  );

  const durationMinutes = Math.floor(state.timer.durationSeconds / 60);
  const durationSecondsRemainder = state.timer.durationSeconds % 60;
  const durationDisabled = disabled || !moderator || state.timer.running;

  const commitDuration = (minutes: number, seconds: number) => {
    const total = Math.max(TIMER_MIN, Math.min(TIMER_MAX, minutes * 60 + seconds));
    if (total !== state.timer.durationSeconds) void onSetDuration(total);
  };

  const durationField = (
    <fieldset className="room-timer__duration-fieldset" disabled={durationDisabled}>
      <legend className="field__label">{t("room.timerDuration")}</legend>
      <div className="room-timer__duration-inputs">
        <label className="room-timer__duration-field">
          <input
            className="input room-timer__duration-input"
            type="number"
            min={0}
            max={Math.floor(TIMER_MAX / 60)}
            step={1}
            value={durationMinutes}
            inputMode="numeric"
            autoComplete="off"
            pattern="[0-9]*"
            onChange={(e) => {
              const m = Math.max(0, Math.min(Math.floor(TIMER_MAX / 60), Number(e.target.value) | 0));
              commitDuration(m, durationSecondsRemainder);
            }}
            onWheel={(event) => event.currentTarget.blur()}
            aria-label={t("room.timerMinutes")}
          />
          <span className="room-timer__duration-unit" aria-hidden="true">
            m
          </span>
        </label>
        <label className="room-timer__duration-field">
          <input
            className="input room-timer__duration-input"
            type="number"
            min={0}
            max={59}
            step={5}
            value={durationSecondsRemainder}
            inputMode="numeric"
            autoComplete="off"
            pattern="[0-9]*"
            onChange={(e) => {
              const s = Math.max(0, Math.min(59, Number(e.target.value) | 0));
              commitDuration(durationMinutes, s);
            }}
            onWheel={(event) => event.currentTarget.blur()}
            aria-label={t("room.timerSeconds")}
          />
          <span className="room-timer__duration-unit" aria-hidden="true">
            s
          </span>
        </label>
      </div>
    </fieldset>
  );

  const moderatorActionButtons = moderator ? (
    <>
      {state.timer.running ? (
        <button
          className="button button--secondary"
          type="button"
          onClick={() => void onPause()}
          disabled={disabled}
          aria-label={pauseLabel}
        >
          <TimerActionContent label={pauseLabel} icon={<PauseIcon />} />
        </button>
      ) : (
        <button
          className="button button--primary room-timer__toggle"
          type="button"
          onClick={() => void onStart()}
          disabled={disabled}
          aria-label={startLabel}
        >
          <TimerActionContent label={startLabel} icon={<PlayIcon />} />
        </button>
      )}

      <button
        className="button button--ghost room-timer__secondary-action"
        type="button"
        onClick={() => void onReset()}
        disabled={disabled}
        aria-label={resetLabel}
      >
        <TimerActionContent label={resetLabel} icon={<ResetIcon />} />
      </button>

      <button
        className="button button--ghost room-timer__secondary-action"
        type="button"
        onClick={() => void requestTimerHonk(onHonk, soundEnabled)}
        disabled={disabled || honkCooldownSeconds > 0}
        aria-label={honkAccessibleLabel}
      >
        <TimerActionContent
          label={honkAccessibleLabel}
          icon={<BeepIcon />}
          badge={honkCooldownSeconds > 0 ? honkCooldownSeconds : null}
        />
      </button>
    </>
  ) : null;

  return (
    <section
      className={[
        variant === "panel" ? "app-panel" : "",
        "room-timer",
        variant === "embedded" ? "room-timer--embedded" : "",
        compactActions ? "room-timer--compact-actions" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      aria-labelledby={headingId}
    >
      {compactActions ? (
        <div className="timerPacingLayout">
          {summaryContent}
          {durationField}
          <div className="timerControlsGrid">{moderatorActionButtons}</div>
          {roundActions ? <div className="room-timer__compact-round-actions">{roundActions}</div> : null}
        </div>
      ) : (
        <>
          {summaryContent}

          <div className="room-timer__controls">
            {durationField}

            <div className="room-timer__actions">
              <div className="room-timer__actions-primary">
                {moderator ? (
                  <div className="room-timer__action-group room-timer__action-group--moderator">
                    {moderatorActionButtons}
                  </div>
                ) : null}

                {roundActions ? (
                  <div className="room-timer__action-group room-timer__action-group--round">
                    {roundActions}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
