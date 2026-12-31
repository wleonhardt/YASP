import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeSoundSettings, MusicControl } from "../../components/ArcadeSoundControls";
import { PressStart } from "../../components/PressStart";
import { useTheme } from "../../hooks/useTheme";
import * as audio from "../../lib/audio";
import { makePublicRoomState } from "../../test/roomState";
import { ARCADE_SOUND_OFF, ARCADE_SOUND_ON, getArcadeSound, setArcadeSound } from "./preferences";
import * as music from "./music";
import { useArcadeMusic, useRoomSoundEffects } from "./useArcadeAudio";

function goCalm() {
  const theme = renderHook(() => useTheme());
  act(() => theme.result.current.setPreference("dark"));
}

describe("PressStart", () => {
  it("asks before any sound, with the quiet choice focused", () => {
    render(<PressStart />);

    expect(screen.getByRole("dialog", { name: "Press Start" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Start quiet" })).toHaveFocus();
    expect(getArcadeSound()).toBeNull();
  });

  it("turns effects and music on and closes when the person starts with sound", async () => {
    const user = userEvent.setup();
    const prime = vi.spyOn(audio, "primeRoomAudio").mockResolvedValue(true);
    render(<PressStart />);

    await user.click(screen.getByRole("button", { name: "Start with sound" }));

    expect(prime).toHaveBeenCalled();
    expect(getArcadeSound()).toEqual(ARCADE_SOUND_ON);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps everything off when the person starts quiet or presses Escape", async () => {
    const user = userEvent.setup();
    const prime = vi.spyOn(audio, "primeRoomAudio");
    render(<PressStart />);

    await user.keyboard("{Escape}");

    expect(prime).not.toHaveBeenCalled();
    expect(getArcadeSound()).toEqual(ARCADE_SOUND_OFF);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not ask again once answered, and never asks in Calm", () => {
    setArcadeSound(ARCADE_SOUND_OFF);
    const { unmount } = render(<PressStart />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();

    localStorage.clear();
    goCalm();
    render(<PressStart />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("useRoomSoundEffects", () => {
  const before = makePublicRoomState();
  const after = makePublicRoomState({ me: { ...before.me, ownVote: "5" } });
  let playSequence: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    playSequence = vi.spyOn(audio, "playSequence").mockResolvedValue(true);
  });

  function vote() {
    const { rerender } = renderHook(({ state }) => useRoomSoundEffects(state), {
      initialProps: { state: before },
    });
    rerender({ state: after });
  }

  it("plays a sound for a room event when effects are on", () => {
    setArcadeSound(ARCADE_SOUND_ON);

    vote();

    expect(playSequence).toHaveBeenCalledTimes(1);
  });

  it("stays silent until the person has opted in", () => {
    vote();

    expect(playSequence).not.toHaveBeenCalled();
  });

  it("stays silent when effects are off", () => {
    setArcadeSound({ ...ARCADE_SOUND_ON, effects: false });

    vote();

    expect(playSequence).not.toHaveBeenCalled();
  });

  it("adds no sound to the honk and the timer chime, which have their own", () => {
    setArcadeSound(ARCADE_SOUND_ON);
    const honked = makePublicRoomState({
      timer: { ...before.timer, remainingSeconds: 0, completedAt: 1000, lastHonkAt: 1000 },
    });

    const { rerender } = renderHook(({ state }) => useRoomSoundEffects(state), {
      initialProps: { state: before },
    });
    rerender({ state: honked });

    expect(playSequence).not.toHaveBeenCalled();
  });

  it("stays silent in Calm", () => {
    setArcadeSound(ARCADE_SOUND_ON);
    goCalm();

    vote();

    expect(playSequence).not.toHaveBeenCalled();
  });
});

describe("arcade sound controls", () => {
  it("switches music from the always-visible button", async () => {
    const user = userEvent.setup();
    setArcadeSound(ARCADE_SOUND_OFF);
    render(<MusicControl />);

    await user.click(screen.getByRole("button", { name: "Turn music on" }));
    expect(getArcadeSound()?.music).toBe(true);

    await user.click(screen.getByRole("button", { name: "Turn music off" }));
    expect(getArcadeSound()?.music).toBe(false);
  });

  it("offers a volume slider next to the music button while music is on", async () => {
    const user = userEvent.setup();
    setArcadeSound({ ...ARCADE_SOUND_ON, music: false });
    render(<MusicControl />);
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Turn music on" }));
    fireEvent.change(screen.getByRole("slider", { name: "Music volume" }), { target: { value: "0.7" } });
    expect(getArcadeSound()).toEqual({ ...ARCADE_SOUND_ON, musicVolume: 0.7 });

    await user.click(screen.getByRole("button", { name: "Turn music off" }));
    expect(getArcadeSound()?.musicVolume).toBe(0.7);
  });

  it("releases music when the app unmounts", () => {
    const syncMusic = vi.spyOn(music, "syncMusic").mockImplementation(() => {});
    setArcadeSound(ARCADE_SOUND_ON);
    const { unmount } = renderHook(() => useArcadeMusic());
    expect(syncMusic).toHaveBeenLastCalledWith(expect.any(String), 0.4);
    unmount();
    expect(syncMusic).toHaveBeenLastCalledWith(null, 0);
  });

  it("pauses the music at zero volume, so a silent song costs nothing", () => {
    const syncMusic = vi.spyOn(music, "syncMusic").mockImplementation(() => {});
    setArcadeSound(ARCADE_SOUND_ON);
    renderHook(() => useArcadeMusic());
    expect(syncMusic).toHaveBeenLastCalledWith(expect.any(String), 0.4);

    act(() => setArcadeSound({ ...ARCADE_SOUND_ON, musicVolume: 0 }));
    expect(syncMusic).toHaveBeenLastCalledWith(null, 0);
  });

  it("switches effects and sets the music volume from the settings", async () => {
    const user = userEvent.setup();
    vi.spyOn(audio, "primeRoomAudio").mockResolvedValue(true);
    setArcadeSound(ARCADE_SOUND_OFF);
    render(<ArcadeSoundSettings />);

    await user.click(screen.getByRole("button", { name: "Sound effects off" }));
    expect(getArcadeSound()?.effects).toBe(true);

    fireEvent.change(screen.getByRole("slider", { name: "Music volume" }), { target: { value: "0.8" } });
    expect(getArcadeSound()?.musicVolume).toBe(0.8);
  });

  it("shows no arcade sound controls in Calm", () => {
    goCalm();
    const { container } = render(
      <>
        <MusicControl />
        <ArcadeSoundSettings />
      </>
    );

    expect(container).toBeEmptyDOMElement();
  });
});
