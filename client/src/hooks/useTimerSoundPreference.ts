import { useCallback, useEffect, useState } from "react";
import { getArcadeSound } from "../arcade/audio/preferences";
import { getStoredTimerSoundEnabled, setStoredTimerSoundEnabled } from "../lib/storage";

const TIMER_SOUND_CHANGE_EVENT = "yasp:timer-sound-preference-changed";

function notifyTimerSoundPreferenceChanged(): void {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new Event(TIMER_SOUND_CHANGE_EVENT));
}

// Older browsers stored Start quiet only in the arcade settings. An explicit
// timer preference always takes priority over this initial default.
function readTimerSound(): boolean {
  const arcade = getArcadeSound();
  return getStoredTimerSoundEnabled(!arcade || arcade.effects || arcade.music);
}

export function useTimerSoundPreference(): readonly [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabled] = useState(readTimerSound);

  useEffect(() => {
    const syncPreference = () => setEnabled(readTimerSound());

    window.addEventListener(TIMER_SOUND_CHANGE_EVENT, syncPreference);
    window.addEventListener("storage", syncPreference);
    return () => {
      window.removeEventListener(TIMER_SOUND_CHANGE_EVENT, syncPreference);
      window.removeEventListener("storage", syncPreference);
    };
  }, []);

  const setPreference = useCallback((nextEnabled: boolean) => {
    setStoredTimerSoundEnabled(nextEnabled);
    setEnabled(nextEnabled);
    notifyTimerSoundPreferenceChanged();
  }, []);

  return [enabled, setPreference] as const;
}
