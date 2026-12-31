import type { PublicRoomState } from "@yasp/shared";
import { useEffect, useRef } from "react";
import { useTheme } from "../../hooks/useTheme";
import { diffRoomState } from "../events";
import { isArcadeThemeId } from "../themes/registry";
import { syncMusic } from "./music";
import { useArcadeSound } from "./preferences";
import { playEventSound } from "./sfx";

/** Keeps the music in step with the theme on screen and the sound settings. */
export function useArcadeMusic() {
  const { theme } = useTheme();
  const sound = useArcadeSound();
  const volume = sound?.musicVolume ?? 0;
  const song = sound?.music && volume > 0 && isArcadeThemeId(theme) ? theme : null;

  useEffect(() => {
    syncMusic(song, volume);
  }, [song, volume]);

  useEffect(() => () => syncMusic(null, 0), []);
}

/** Plays a sound effect for each thing that happens in the room. */
export function useRoomSoundEffects(roomState: PublicRoomState | null) {
  const { isCalm } = useTheme();
  const sound = useArcadeSound();
  const enabled = !isCalm && sound?.effects === true;
  const previous = useRef(roomState);

  useEffect(() => {
    const before = previous.current;
    previous.current = roomState;
    if (!enabled || !before || !roomState) {
      return;
    }
    for (const event of diffRoomState(before, roomState)) {
      playEventSound(event);
    }
  }, [enabled, roomState]);
}
