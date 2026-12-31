import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  resume = vi.fn(() => Promise.resolve());
  suspend = vi.fn(() => Promise.resolve());
  constructor() {
    FakeAudioContext.instances.push(this);
  }
}

function createSong() {
  return { setVolume: vi.fn(), start: vi.fn(), dispose: vi.fn() };
}

const loadSong = vi.hoisted(() => vi.fn());
vi.mock("./song", () => ({ loadSong }));

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  document.dispatchEvent(new Event("visibilitychange"));
}

async function loadPlayer() {
  vi.resetModules();
  return import("./music");
}

/** Lets a load that has already been answered finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("syncMusic", () => {
  beforeEach(() => {
    FakeAudioContext.instances = [];
    loadSong.mockReset();
    vi.stubGlobal("AudioContext", FakeAudioContext);
    setHidden(false);
  });

  afterEach(async () => {
    const { syncMusic } = await import("./music");
    syncMusic(null, 0);
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "hidden");
  });

  it("creates no audio context and loads nothing while there is nothing to play", async () => {
    const { syncMusic } = await loadPlayer();

    syncMusic(null, 0.5);

    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(loadSong).not.toHaveBeenCalled();
  });

  it("does nothing in a browser without Web Audio", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const { syncMusic } = await loadPlayer();

    expect(() => syncMusic("neon-grid", 0.5)).not.toThrow();
  });

  it("plays the theme's song at the chosen volume", async () => {
    const song = createSong();
    loadSong.mockResolvedValue(song);
    const { syncMusic } = await loadPlayer();

    syncMusic("neon-grid", 0.3);
    await settle();

    expect(loadSong.mock.calls[0][1]).toBe("/audio/music/neon-grid/");
    expect(song.setVolume).toHaveBeenLastCalledWith(0.3);
    expect(song.start).toHaveBeenCalledTimes(1);
  });

  it.each([
    { cores: 4, reverb: false },
    { cores: 8, reverb: true },
  ])("loads the song with reverb: $reverb on $cores cores", async ({ cores, reverb }) => {
    vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(cores);
    loadSong.mockResolvedValue(createSong());
    const { syncMusic } = await loadPlayer();

    syncMusic("neon-grid", 0.3);

    expect(loadSong.mock.calls[0][2]).toEqual({ reverb });
  });

  it("ducks to about a third of the chosen volume, and comes back", async () => {
    const song = createSong();
    loadSong.mockResolvedValue(song);
    const { setMusicDucked, syncMusic } = await loadPlayer();
    syncMusic("neon-grid", 0.4);
    await settle();

    setMusicDucked(true);
    expect(song.setVolume.mock.lastCall?.[0]).toBeCloseTo(0.14);

    syncMusic("neon-grid", 0.8);
    expect(song.setVolume.mock.lastCall?.[0]).toBeCloseTo(0.28);

    setMusicDucked(false);
    expect(song.setVolume.mock.lastCall?.[0]).toBeCloseTo(0.8);
  });

  it("lets go of the old song when the theme changes", async () => {
    const [first, second] = [createSong(), createSong()];
    loadSong.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const { syncMusic } = await loadPlayer();
    syncMusic("neon-grid", 0.3);
    await settle();

    syncMusic("phosphor", 0.3);
    await settle();

    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(second.start).toHaveBeenCalledTimes(1);
    expect(FakeAudioContext.instances).toHaveLength(1);
  });

  it("plays only the last song when the theme changes during a load", async () => {
    const [slow, other, last] = [createSong(), createSong(), createSong()];
    let finishSlow: (song: typeof slow) => void = () => {};
    loadSong
      .mockReturnValueOnce(new Promise<typeof slow>((resolve) => (finishSlow = resolve)))
      .mockResolvedValueOnce(other)
      .mockResolvedValueOnce(last);
    const { syncMusic } = await loadPlayer();

    syncMusic("neon-grid", 0.3);
    syncMusic("phosphor", 0.3);
    syncMusic("neon-grid", 0.3);
    finishSlow(slow);
    await settle();

    expect(slow.start).not.toHaveBeenCalled();
    expect(other.start).not.toHaveBeenCalled();
    expect(last.start).toHaveBeenCalledTimes(1);
  });

  it("pauses when music is turned off, and carries on with the same song", async () => {
    const song = createSong();
    loadSong.mockResolvedValue(song);
    const { syncMusic } = await loadPlayer();
    syncMusic("neon-grid", 0.3);
    await settle();
    const [context] = FakeAudioContext.instances;

    syncMusic(null, 0.3);
    expect(context.suspend).toHaveBeenCalledTimes(1);

    syncMusic("neon-grid", 0.3);
    expect(context.resume).toHaveBeenCalledTimes(2);
    expect(loadSong).toHaveBeenCalledTimes(1);
    expect(song.dispose).not.toHaveBeenCalled();
  });

  it("waits for the first visible tab and starts only the latest requested theme once", async () => {
    const song = createSong();
    loadSong.mockResolvedValue(song);
    setHidden(true);
    const { syncMusic } = await loadPlayer();
    syncMusic("neon-grid", 0.3);
    syncMusic("phosphor", 0.5);
    window.dispatchEvent(new Event("pointerdown"));
    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(loadSong).not.toHaveBeenCalled();

    setHidden(false);
    await settle();
    expect(FakeAudioContext.instances).toHaveLength(1);
    const [context] = FakeAudioContext.instances;
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(loadSong).toHaveBeenCalledTimes(1);
    expect(loadSong.mock.calls[0][1]).toBe("/audio/music/phosphor/");
    expect(song.setVolume).toHaveBeenLastCalledWith(0.5);
    expect(song.start).toHaveBeenCalledTimes(1);

    Object.assign(context, { state: "running" });
    window.dispatchEvent(new Event("keydown"));
    expect(context.resume).toHaveBeenCalledTimes(1);
  });

  it("stays quiet if music is disabled before the tab first appears", async () => {
    setHidden(true);
    const { syncMusic } = await loadPlayer();
    syncMusic("neon-grid", 0.3);
    syncMusic(null, 0);
    setHidden(false);
    window.dispatchEvent(new Event("keydown"));
    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(loadSong).not.toHaveBeenCalled();
  });

  it("pauses while the tab is hidden and resumes when it is shown", async () => {
    loadSong.mockResolvedValue(createSong());
    const { syncMusic } = await loadPlayer();
    syncMusic("neon-grid", 0.3);
    const [context] = FakeAudioContext.instances;

    setHidden(true);
    expect(context.suspend).toHaveBeenCalledTimes(1);

    setHidden(false);
    expect(context.resume).toHaveBeenCalledTimes(2);
  });

  it("tries again on the first click when the browser blocked playback", async () => {
    loadSong.mockResolvedValue(createSong());
    const { syncMusic } = await loadPlayer();
    syncMusic("neon-grid", 0.3);
    const [context] = FakeAudioContext.instances;

    window.dispatchEvent(new Event("pointerdown"));

    expect(context.resume).toHaveBeenCalledTimes(2);
    expect(loadSong).toHaveBeenCalledTimes(1);
  });

  it("loads the song again on the next click after a failed load", async () => {
    const song = createSong();
    loadSong.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(song);
    const { syncMusic } = await loadPlayer();
    syncMusic("neon-grid", 0.3);
    await settle();

    window.dispatchEvent(new Event("pointerdown"));
    await settle();

    expect(song.start).toHaveBeenCalledTimes(1);
  });
});
