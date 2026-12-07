import type { PublicRoomState } from "@yasp/shared";
import { useEffect, useRef } from "react";
import { useTheme } from "../../hooks/useTheme";
import { diffRoomState } from "../events";
import { isArcadeThemeId } from "../themes/registry";
import { MUSIC_TRACKS, syncMusic } from "./music";
import { useArcadeSound } from "./preferences";
import { playEventSound } from "./sfx";

/** Keeps the music loop in step with the theme on screen and the sound settings. */
export function useArcadeMusic() {
  const { theme } = useTheme();
  const sound = useArcadeSound();
  const track = sound?.music && isArcadeThemeId(theme) ? (MUSIC_TRACKS[theme] ?? null) : null;
  const volume = sound?.musicVolume ?? 0;

  useEffect(() => {
    syncMusic(track, volume);
  }, [track, volume]);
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
