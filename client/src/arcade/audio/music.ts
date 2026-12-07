import type { ArcadeThemeId } from "../themes/registry";

/**
 * Music loops composed in AiFi, one per theme. A theme with no entry is
 * silent. Files live in `client/public/audio/music/`.
 */
export const MUSIC_TRACKS: Partial<Record<ArcadeThemeId, string>> = {};

let element: HTMLAudioElement | null = null;
let wantedTrack: string | null = null;

function play() {
  if (!element || !wantedTrack || document.hidden) {
    return;
  }
  // Browsers refuse playback until the page has had a click or key press.
  // The gesture listener below tries again when that happens.
  element.play().catch(() => {});
}

function createElement(): HTMLAudioElement {
  // One streaming element for the whole app. The browser decodes a few
  // seconds at a time off the main thread, so a long track never sits in
  // memory as raw samples. `preload="none"` means no bytes are fetched until
  // the first play().
  const audio = new Audio();
  audio.preload = "none";
  audio.loop = true;

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      audio.pause();
    } else {
      play();
    }
  });
  window.addEventListener("pointerdown", play);
  window.addEventListener("keydown", play);

  return audio;
}

/** Plays `track` on a loop at `volume`, or stops when `track` is null. */
export function syncMusic(track: string | null, volume: number) {
  wantedTrack = track;

  if (!track) {
    element?.pause();
    return;
  }

  element ??= createElement();
  if (element.getAttribute("src") !== track) {
    element.src = track;
  }
  element.volume = volume;
  play();
}
