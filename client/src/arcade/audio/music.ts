import type { ArcadeThemeId } from "../themes/registry";

/**
 * Music loops composed in AiFi, one per theme. A theme with no entry is
 * silent. Files live in `client/public/audio/music/`.
 */
export const MUSIC_TRACKS: Partial<Record<ArcadeThemeId, string>> = {
  "neon-grid": "/audio/music/neon-grid.m4a",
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

/** Plays `track` on a loop at `volume`, or stops when `track` is null. */
export function syncMusic(track: string | null, volume: number) {
  wantedTrack = track;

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
  for (const deck of decks) {
    deck.volume = volume;
  }
  play();
}
