import type { ArcadeThemeId } from "../themes/registry";

/**
 * Music loops composed in AiFi, one per theme. Files live in
 * `client/public/audio/music/`, with the credits they need in `CREDITS.md`.
 */
export const MUSIC_TRACKS: Record<ArcadeThemeId, string> = {
  "neon-grid": "/audio/music/neon-grid.m4a",
  "dungeon-8bit": "/audio/music/dungeon-8bit.m4a",
  "vector-void": "/audio/music/vector-void.m4a",
  phosphor: "/audio/music/phosphor.m4a",
  "candy-cabinet": "/audio/music/candy-cabinet.m4a",
  "pocket-lcd": "/audio/music/pocket-lcd.m4a",
  "vhs-glitch": "/audio/music/vhs-glitch.m4a",
  "iso-pastel": "/audio/music/iso-pastel.m4a",
};

/**
 * How long before the playing deck runs out the other deck is started. It
 * covers the time a loaded, rewound element takes to begin sounding: about
 * 70 ms in Chromium on the machine this was measured on. Each handoff
 * measures the real figure and the next one uses it.
 */
let handoffLeadMs = 70;
let handoffStartedAt: number | undefined;

/**
 * The loop is played by two elements taking turns. A single `<audio loop>`
 * stalls for about 90 ms each time it wraps in Chromium, which is an audible
 * stumble in a track that loops sample to sample. Starting a second, already
 * loaded element as the first runs out has no such stall.
 */
let decks: HTMLAudioElement[] = [];
let playing = 0;
let handoff: ReturnType<typeof setTimeout> | undefined;
let wantedTrack: string | null = null;

/** While ducked, the music plays at this share of the chosen volume. */
const DUCKED_GAIN = 0.35;
/** A duck is a short ramp, not a jump, so it does not click. */
const DUCK_STEPS = 6;
const DUCK_STEP_MS = 50;

let volume = 0;
let gain = 1;
let targetGain = 1;
let ramp: ReturnType<typeof setInterval> | undefined;

function applyVolume() {
  for (const deck of decks) {
    deck.volume = volume * gain;
  }
}

/** Turns the music down under something that must be heard, and back up after. */
export function setMusicDucked(ducked: boolean) {
  targetGain = ducked ? DUCKED_GAIN : 1;
  if (ramp !== undefined || gain === targetGain) {
    return;
  }

  ramp = setInterval(() => {
    const step = (1 - DUCKED_GAIN) / DUCK_STEPS;
    gain = targetGain > gain ? Math.min(targetGain, gain + step) : Math.max(targetGain, gain - step);
    applyVolume();
    if (gain === targetGain) {
      clearInterval(ramp);
      ramp = undefined;
    }
  }, DUCK_STEP_MS);
}

function play() {
  if (decks.length === 0 || !wantedTrack || document.hidden) {
    return;
  }
  // Browsers refuse playback until the page has had a click or key press.
  // The gesture listener below tries again when that happens.
  decks[playing].play().catch(() => {});
}

function pause() {
  clearTimeout(handoff);
  handoff = undefined;
  handoffStartedAt = undefined;
  for (const deck of decks) {
    deck.pause();
  }
}

function createDeck(index: number): HTMLAudioElement {
  // Streaming elements: the browser decodes a few seconds at a time off the
  // main thread, so a long track never sits in memory as raw samples.
  // `preload="none"` means no bytes are fetched until the first play().
  const audio = new Audio();
  audio.preload = "none";

  audio.addEventListener("timeupdate", () => {
    if (index === playing && handoffStartedAt !== undefined && audio.currentTime > 0) {
      const latency = performance.now() - handoffStartedAt - audio.currentTime * 1000;
      handoffLeadMs = Math.max(0, Math.min(200, latency));
      handoffStartedAt = undefined;
    }

    const remaining = audio.duration - audio.currentTime;
    if (index !== playing || handoff !== undefined || !wantedTrack || !(remaining < 10)) {
      return;
    }

    // Load the other deck late, so its bytes come from the HTTP cache the
    // first deck has filled rather than from a second download.
    const next = decks[1 - index];
    if (next.getAttribute("src") !== wantedTrack) {
      next.preload = "auto";
      next.src = wantedTrack;
    }

    if (remaining < 1) {
      handoff = setTimeout(
        () => {
          handoff = undefined;
          playing = 1 - index;
          handoffStartedAt = performance.now();
          play();
        },
        remaining * 1000 - handoffLeadMs
      );
    }
  });

  // Rewind as soon as the turn is over, so the deck is ready long before its next one.
  audio.addEventListener("ended", () => {
    audio.currentTime = 0;
  });

  return audio;
}

function createDecks(): HTMLAudioElement[] {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      pause();
    } else {
      play();
    }
  });
  window.addEventListener("pointerdown", play);
  window.addEventListener("keydown", play);

  return [createDeck(0), createDeck(1)];
}

/** Plays `track` on a loop at `nextVolume`, or stops when `track` is null. */
export function syncMusic(track: string | null, nextVolume: number) {
  wantedTrack = track;
  volume = nextVolume;

  if (!track) {
    pause();
    return;
  }

  if (decks.length === 0) {
    decks = createDecks();
  }
  if (decks[playing].getAttribute("src") !== track) {
    pause();
    decks[playing].src = track;
  }
  applyVolume();
  play();
}
