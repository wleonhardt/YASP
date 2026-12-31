import { isWeakDevice } from "../fx/tier";
import type { ArcadeThemeId } from "../themes/registry";
import { loadSong, type Song } from "./song";

/** While ducked, the music plays at this share of the chosen volume. */
const DUCKED_GAIN = 0.35;

let context: AudioContext | undefined;
let song: Song | undefined;
/** The theme whose song is playing or being loaded. */
let current: ArcadeThemeId | null = null;
let wanted: ArcadeThemeId | null = null;
let volume = 0;
let ducked = false;

function applyVolume() {
  song?.setVolume(volume * (ducked ? DUCKED_GAIN : 1));
}

/** Turns the music down under something that must be heard, and back up after. */
export function setMusicDucked(next: boolean) {
  ducked = next;
  applyVolume();
}

function onVisibilityChange() {
  if (document.hidden) pause();
  else play();
}

function createContext(): AudioContext {
  // Nothing here has to answer a click at once, and larger buffers cost less
  // and are harder to interrupt on a slow machine.
  return new AudioContext({ latencyHint: "playback" });
}

let latestLoad = 0;

async function changeSong(audio: AudioContext, theme: ArcadeThemeId) {
  latestLoad += 1;
  const load = latestLoad;
  current = theme;
  song?.dispose();
  song = undefined;

  try {
    const next = await loadSong(audio, `/audio/music/${theme}/`, { reverb: !isWeakDevice() });
    if (load !== latestLoad) {
      next.dispose();
      return;
    }
    song = next;
    applyVolume();
    next.start();
  } catch {
    // Most likely offline. The next click or key press tries again.
    if (load === latestLoad) {
      current = null;
    }
  }
}

function play() {
  if (!wanted || document.hidden || typeof AudioContext === "undefined") {
    return;
  }
  context ??= createContext();
  // Browsers hold the sound back until the page has had a click or key press.
  // Retry on gestures only while the context still needs unlocking.
  if (context.state !== "running") context.resume().catch(() => {});
  if (current !== wanted) {
    void changeSong(context, wanted);
  }
}

function pause() {
  context?.suspend().catch(() => {});
}

/** Plays the theme's song at `nextVolume`, or pauses the music when `theme` is null. */
export function syncMusic(theme: ArcadeThemeId | null, nextVolume: number) {
  // A background tab has no context yet. Listen as soon as music is wanted.
  if (theme && !wanted) {
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pointerdown", play);
    window.addEventListener("keydown", play);
  } else if (!theme && wanted) {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pointerdown", play);
    window.removeEventListener("keydown", play);
  }
  wanted = theme;
  volume = nextVolume;
  applyVolume();
  if (theme) {
    play();
  } else {
    pause();
  }
}
