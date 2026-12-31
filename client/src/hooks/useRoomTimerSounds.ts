import { useEffect, useRef } from "react";
import type { RoomTimerState } from "@yasp/shared";
import {
  isRoomAudioPrimed,
  playTimerComplete,
  playTimerHonk,
  playTimerStart,
  playTimerTick,
  primeRoomAudio,
} from "../lib/audio";
import { useTimerSoundPreference } from "./useTimerSoundPreference";

// Entry can be the only user gesture before the first remote Beep.
export function usePrimeTimerAudio() {
  const [enabled] = useTimerSoundPreference();
  useEffect(() => {
    if (!enabled || isRoomAudioPrimed()) return;
    function detach() {
      window.removeEventListener("click", prime, true);
      window.removeEventListener("keydown", prime, true);
    }
    function prime() {
      void primeRoomAudio().then((ready) => {
        if (ready) detach();
      });
    }
    window.addEventListener("click", prime, true);
    window.addEventListener("keydown", prime, true);
    return detach;
  }, [enabled]);
}

// With sound on, the broadcast is the only source of the cue, even for the
// initiator. Muted moderators still hear their own explicit Beep on success.
export async function requestTimerHonk(honk: () => Promise<boolean> | boolean, enabled: boolean) {
  const localFeedback = !enabled && (await primeRoomAudio());
  const accepted = await honk();
  if (accepted && localFeedback) void playTimerHonk();
}

export function useRoomTimerSounds(timer: RoomTimerState, remainingSeconds: number, joined: boolean) {
  const [enabled] = useTimerSoundPreference();
  const { running, completedAt, lastHonkAt } = timer;
  const previous = useRef({ running, completedAt, lastHonkAt, remainingSeconds, joined });
  useEffect(() => {
    const before = previous.current;
    // Consume muted and disconnected snapshots too. Rejoining must not replay missed events.
    previous.current = { running, completedAt, lastHonkAt, remainingSeconds, joined };
    if (!joined || !before.joined || !enabled || !isRoomAudioPrimed()) return;

    if (running && !before.running) {
      void playTimerStart();
    } else if (
      running &&
      remainingSeconds > 0 &&
      remainingSeconds <= 10 &&
      remainingSeconds < before.remainingSeconds
    ) {
      void playTimerTick(remainingSeconds <= 5 ? "fast" : "slow");
    }
    if (completedAt !== null && completedAt !== before.completedAt) void playTimerComplete();
    if (lastHonkAt !== null && lastHonkAt !== before.lastHonkAt) void playTimerHonk();
  }, [enabled, joined, running, completedAt, lastHonkAt, remainingSeconds]);
}
