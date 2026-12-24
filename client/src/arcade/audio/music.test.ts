import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeAudio extends EventTarget {
  static instances: FakeAudio[] = [];
  preload = "";
  volume = 1;
  src = "";
  duration = NaN;
  currentTime = 0;
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  constructor() {
    super();
    FakeAudio.instances.push(this);
  }
  getAttribute(name: string) {
    return name === "src" && this.src ? this.src : null;
  }
  /** Reports the playhead `remaining` seconds before the end of a 76.8 s track. */
  reach(remaining: number) {
    this.duration = 76.8;
    this.currentTime = 76.8 - remaining;
    this.dispatchEvent(new Event("timeupdate"));
  }
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  document.dispatchEvent(new Event("visibilitychange"));
}

async function loadPlayer() {
  vi.resetModules();
  return import("./music");
}

describe("syncMusic", () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    vi.stubGlobal("Audio", FakeAudio);
    setHidden(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    setHidden(false);
  });

  it("creates no audio element while there is nothing to play", async () => {
    const { syncMusic } = await loadPlayer();

    syncMusic(null, 0.5);

    expect(FakeAudio.instances).toHaveLength(0);
  });

  it("streams the track without preloading it", async () => {
    const { syncMusic } = await loadPlayer();

    syncMusic("/audio/music/neon-grid.m4a", 0.3);

    const [audio, spare] = FakeAudio.instances;
    expect(audio.preload).toBe("none");
    expect(audio.src).toBe("/audio/music/neon-grid.m4a");
    expect(audio.volume).toBe(0.3);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(spare.src).toBe("");
    expect(spare.play).not.toHaveBeenCalled();
  });

  it("ducks to about a third of the chosen volume over a short ramp, and comes back", async () => {
    vi.useFakeTimers();
    const { setMusicDucked, syncMusic } = await loadPlayer();
    syncMusic("/audio/music/neon-grid.m4a", 0.4);
    const [audio, spare] = FakeAudio.instances;

    setMusicDucked(true);
    vi.advanceTimersByTime(100);
    expect(audio.volume).toBeLessThan(0.4);
    expect(audio.volume).toBeGreaterThan(0.14);

    vi.advanceTimersByTime(400);
    expect(audio.volume).toBeCloseTo(0.14);
    expect(spare.volume).toBeCloseTo(0.14);

    setMusicDucked(false);
    vi.advanceTimersByTime(500);
    expect(audio.volume).toBeCloseTo(0.4);
  });

  it("keeps the duck when the volume setting changes", async () => {
    vi.useFakeTimers();
    const { setMusicDucked, syncMusic } = await loadPlayer();
    syncMusic("/audio/music/neon-grid.m4a", 0.4);
    setMusicDucked(true);
    vi.advanceTimersByTime(500);

    syncMusic("/audio/music/neon-grid.m4a", 0.8);

    expect(FakeAudio.instances[0].volume).toBeCloseTo(0.28);
  });

  it("reuses the same elements when the theme changes the track", async () => {
    const { syncMusic } = await loadPlayer();

    syncMusic("/audio/music/neon-grid.m4a", 0.3);
    syncMusic("/audio/music/phosphor.m4a", 0.3);

    expect(FakeAudio.instances).toHaveLength(2);
    expect(FakeAudio.instances[0].src).toBe("/audio/music/phosphor.m4a");
  });

  it("loops by starting the second element as the first runs out, and back again", async () => {
    vi.useFakeTimers();
    const { syncMusic } = await loadPlayer();
    syncMusic("/audio/music/neon-grid.m4a", 0.3);
    const [first, second] = FakeAudio.instances;

    first.reach(30);
    expect(second.src).toBe("");

    first.reach(8);
    expect(second.src).toBe("/audio/music/neon-grid.m4a");
    expect(second.play).not.toHaveBeenCalled();

    // The second element is started 70 ms early, to cover the time it takes to sound.
    first.reach(0.5);
    vi.advanceTimersByTime(429);
    expect(second.play).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(second.play).toHaveBeenCalledTimes(1);

    first.currentTime = 76.8;
    first.dispatchEvent(new Event("ended"));
    expect(first.currentTime).toBe(0);

    // It turned out to take 50 ms this time, so the next handoff leads by 50 ms.
    vi.advanceTimersByTime(150);
    second.reach(76.7);
    second.reach(0.5);
    vi.advanceTimersByTime(440);
    expect(first.play).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20);
    expect(first.play).toHaveBeenCalledTimes(2);
  });

  it("does not start the second element while the tab is hidden", async () => {
    vi.useFakeTimers();
    const { syncMusic } = await loadPlayer();
    syncMusic("/audio/music/neon-grid.m4a", 0.3);
    const [first, second] = FakeAudio.instances;

    first.reach(0.5);
    setHidden(true);
    vi.advanceTimersByTime(1000);

    expect(second.play).not.toHaveBeenCalled();
  });

  it("stops when music is turned off", async () => {
    const { syncMusic } = await loadPlayer();

    syncMusic("/audio/music/neon-grid.m4a", 0.3);
    syncMusic(null, 0.3);

    expect(FakeAudio.instances[0].pause).toHaveBeenCalled();
  });

  it("pauses while the tab is hidden and resumes when it is shown", async () => {
    const { syncMusic } = await loadPlayer();
    syncMusic("/audio/music/neon-grid.m4a", 0.3);
    const [audio] = FakeAudio.instances;
    audio.pause.mockClear();

    setHidden(true);
    expect(audio.pause).toHaveBeenCalledTimes(1);

    setHidden(false);
    expect(audio.play).toHaveBeenCalledTimes(2);
  });

  it("tries again on the first click when the browser blocked playback", async () => {
    const { syncMusic } = await loadPlayer();
    syncMusic("/audio/music/neon-grid.m4a", 0.3);
    const [audio] = FakeAudio.instances;

    window.dispatchEvent(new Event("pointerdown"));

    expect(audio.play).toHaveBeenCalledTimes(2);
  });
});

describe("MUSIC_TRACKS", () => {
  it("names only tracks that ship with the client", async () => {
    const shipped = import.meta.glob("../../../public/audio/music/*.m4a", {
      query: "?url",
      import: "default",
    });
    const { MUSIC_TRACKS } = await loadPlayer();

    for (const track of Object.values(MUSIC_TRACKS)) {
      expect(shipped).toHaveProperty(`../../../public${track}`);
    }
  });
});
