import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeAudio {
  static instances: FakeAudio[] = [];
  preload = "";
  loop = false;
  volume = 1;
  src = "";
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  constructor() {
    FakeAudio.instances.push(this);
  }
  getAttribute(name: string) {
    return name === "src" && this.src ? this.src : null;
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
    vi.unstubAllGlobals();
    setHidden(false);
  });

  it("creates no audio element while there is nothing to play", async () => {
    const { syncMusic } = await loadPlayer();

    syncMusic(null, 0.5);

    expect(FakeAudio.instances).toHaveLength(0);
  });

  it("streams the track on a loop without preloading it", async () => {
    const { syncMusic } = await loadPlayer();

    syncMusic("/audio/music/neon-grid.m4a", 0.3);

    const [audio] = FakeAudio.instances;
    expect(audio.preload).toBe("none");
    expect(audio.loop).toBe(true);
    expect(audio.src).toBe("/audio/music/neon-grid.m4a");
    expect(audio.volume).toBe(0.3);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it("reuses one element when the theme changes the track", async () => {
    const { syncMusic } = await loadPlayer();

    syncMusic("/audio/music/neon-grid.m4a", 0.3);
    syncMusic("/audio/music/phosphor.m4a", 0.3);

    expect(FakeAudio.instances).toHaveLength(1);
    expect(FakeAudio.instances[0].src).toBe("/audio/music/phosphor.m4a");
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
