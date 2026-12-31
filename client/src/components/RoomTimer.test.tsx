import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDisplayRemainingSeconds, RoomTimer } from "./RoomTimer";
import { TimerStrip } from "./TimerStrip";
import { makePublicRoomState } from "../test/roomState";
import * as storage from "../lib/storage";

const audioMocks = vi.hoisted(() => ({
  isRoomAudioPrimed: vi.fn().mockReturnValue(false),
  playTimerComplete: vi.fn().mockResolvedValue(true),
  playTimerHonk: vi.fn().mockResolvedValue(true),
  playTimerStart: vi.fn().mockResolvedValue(true),
  playTimerTick: vi.fn().mockResolvedValue(true),
  primeRoomAudio: vi.fn().mockResolvedValue(true),
}));

vi.mock("../lib/audio", () => audioMocks);

const handlers = () => ({
  onSetDuration: vi.fn(),
  onStart: vi.fn().mockResolvedValue(true),
  onPause: vi.fn(),
  onReset: vi.fn(),
  onHonk: vi.fn().mockResolvedValue(true),
});

describe("RoomTimer", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    audioMocks.isRoomAudioPrimed.mockReturnValue(false);
    audioMocks.primeRoomAudio.mockResolvedValue(true);
    audioMocks.playTimerStart.mockResolvedValue(true);
    audioMocks.playTimerHonk.mockResolvedValue(true);
    audioMocks.playTimerTick.mockResolvedValue(true);
    audioMocks.playTimerComplete.mockResolvedValue(true);
  });

  it("renders moderator timer controls", () => {
    render(<RoomTimer state={makePublicRoomState()} {...handlers()} />);

    expect(screen.getByRole("heading", { name: "00:10" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reset/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /beep/i })).toBeInTheDocument();
  });

  it("hides moderator-only actions for non-moderators", () => {
    render(
      <RoomTimer
        state={makePublicRoomState({
          participants: [
            {
              id: "me",
              name: "Alice",
              role: "voter",
              connected: true,
              hasVoted: false,
              isSelf: true,
              isModerator: false,
            },
          ],
        })}
        {...handlers()}
      />
    );

    expect(screen.queryByRole("button", { name: /start/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /beep/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sound on/i })).not.toBeInTheDocument();
    expect(screen.getByTitle(/sound on/i)).toBeInTheDocument();
  });

  it("shows Pause instead of Start when running", () => {
    render(
      <RoomTimer
        state={makePublicRoomState({
          timer: {
            durationSeconds: 60,
            remainingSeconds: 45,
            running: true,
            endsAt: Date.now() + 45_000,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
        {...handlers()}
      />
    );

    expect(screen.getByRole("button", { name: /pause/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /start/i })).not.toBeInTheDocument();
  });

  it("disables honk button during cooldown and shows remaining seconds", () => {
    render(
      <RoomTimer
        state={makePublicRoomState({
          timer: {
            durationSeconds: 60,
            remainingSeconds: 60,
            running: false,
            endsAt: null,
            completedAt: null,
            lastHonkAt: Date.now(),
            honkAvailableAt: Date.now() + 4_000,
          },
        })}
        {...handlers()}
      />
    );

    const beepButton = screen.getByRole("button", { name: /beep/i });
    expect(beepButton).toBeDisabled();
    expect(beepButton.textContent).toMatch(/\(\d\)/);
  });

  it("disables duration inputs while timer is running", () => {
    render(
      <RoomTimer
        state={makePublicRoomState({
          timer: {
            durationSeconds: 60,
            remainingSeconds: 30,
            running: true,
            endsAt: Date.now() + 30_000,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
        {...handlers()}
      />
    );

    expect(screen.getByRole("spinbutton", { name: /minutes/i })).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: /seconds/i })).toBeDisabled();
  });

  it("uses numeric input hints for duration fields", () => {
    render(<RoomTimer state={makePublicRoomState()} {...handlers()} />);

    const minutes = screen.getByRole("spinbutton", { name: /minutes/i });
    const seconds = screen.getByRole("spinbutton", { name: /seconds/i });

    expect(minutes).toHaveAttribute("inputmode", "numeric");
    expect(minutes).toHaveAttribute("autocomplete", "off");
    expect(minutes).toHaveAttribute("pattern", "[0-9]*");
    expect(seconds).toHaveAttribute("inputmode", "numeric");
    expect(seconds).toHaveAttribute("autocomplete", "off");
    expect(seconds).toHaveAttribute("pattern", "[0-9]*");
  });

  it("synchronizes countdown immediately when a timer starts after mount", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));

    const props = handlers();
    const { rerender } = render(<RoomTimer state={makePublicRoomState()} {...props} />);

    vi.setSystemTime(new Date(24_000));
    rerender(
      <RoomTimer
        state={makePublicRoomState({
          timer: {
            durationSeconds: 60,
            remainingSeconds: 60,
            running: true,
            endsAt: 84_000,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
        {...props}
      />
    );

    expect(screen.getByRole("heading", { name: "01:00" })).toBeInTheDocument();
  });

  it("does not render one second above the server timer snapshot when clocks drift", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));

    render(
      <RoomTimer
        state={makePublicRoomState({
          timer: {
            durationSeconds: 60,
            remainingSeconds: 60,
            running: true,
            endsAt: 60_900,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
        {...handlers()}
      />
    );

    expect(screen.getByRole("heading", { name: "01:00" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "01:01" })).not.toBeInTheDocument();
  });

  it("uses adjusted server time when the client clock lags behind", () => {
    expect(
      getDisplayRemainingSeconds(
        {
          durationSeconds: 60,
          remainingSeconds: 60,
          running: true,
          endsAt: 60_000,
          completedAt: null,
          lastHonkAt: null,
          honkAvailableAt: null,
        },
        0,
        900
      )
    ).toBe(59);
  });

  it("keeps the final second visible until the timer has actually expired", () => {
    expect(
      getDisplayRemainingSeconds(
        {
          durationSeconds: 10,
          remainingSeconds: 1,
          running: true,
          endsAt: 80,
          completedAt: null,
          lastHonkAt: null,
          honkAvailableAt: null,
        },
        0
      )
    ).toBe(1);

    expect(
      getDisplayRemainingSeconds(
        {
          durationSeconds: 10,
          remainingSeconds: 1,
          running: true,
          endsAt: 0,
          completedAt: null,
          lastHonkAt: null,
          honkAvailableAt: null,
        },
        0
      )
    ).toBe(0);
  });

  it("plays a local honk immediately after a successful honk action even when sound preference is off", async () => {
    const user = userEvent.setup();
    const props = handlers();
    storage.setStoredTimerSoundEnabled(false);

    render(<RoomTimer state={makePublicRoomState()} {...props} />);

    await user.click(screen.getByRole("button", { name: /beep/i }));

    expect(audioMocks.primeRoomAudio).toHaveBeenCalled();
    expect(props.onHonk).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(audioMocks.playTimerHonk).toHaveBeenCalledTimes(1);
    });
  });

  it("does not duplicate a broadcast cue when a local action succeeds", async () => {
    const user = userEvent.setup();
    const props = handlers();
    storage.setStoredTimerSoundEnabled(true);
    audioMocks.isRoomAudioPrimed.mockReturnValue(true);
    const initial = makePublicRoomState();
    function controls(state: typeof initial) {
      return (
        <>
          <TimerStrip state={state} />
          <RoomTimer state={state} {...props} />
        </>
      );
    }
    const { rerender } = render(controls(initial));
    await user.click(screen.getByRole("button", { name: /^start$/i }));
    await user.click(screen.getByRole("button", { name: /beep/i }));
    expect(props.onStart).toHaveBeenCalledTimes(1);
    expect(props.onHonk).toHaveBeenCalledTimes(1);
    rerender(
      controls({
        ...initial,
        timer: { ...initial.timer, running: true, endsAt: Date.now() + 10_000, lastHonkAt: 123 },
      })
    );
    expect(audioMocks.playTimerStart).toHaveBeenCalledTimes(1);
    expect(audioMocks.playTimerHonk).toHaveBeenCalledTimes(1);
  });

  it("sends a muted Beep even if local audio cannot start and stays quiet on rejection", async () => {
    const user = userEvent.setup();
    const props = handlers();
    storage.setStoredTimerSoundEnabled(false);
    audioMocks.primeRoomAudio.mockResolvedValueOnce(false);
    render(<RoomTimer state={makePublicRoomState()} {...props} />);
    const beep = screen.getByRole("button", { name: /beep/i });
    await user.click(beep);
    props.onHonk.mockResolvedValueOnce(false);
    await user.click(beep);
    expect(props.onHonk).toHaveBeenCalledTimes(2);
    expect(audioMocks.playTimerHonk).not.toHaveBeenCalled();
  });

  it("plays a remote Beep once with the drawer closed or open even without a visible strip", () => {
    audioMocks.isRoomAudioPrimed.mockReturnValue(true);
    const initial = makePublicRoomState();
    function room(lastHonkAt: number, drawerOpen: boolean, joined = true) {
      const state = { ...initial, timer: { ...initial.timer, lastHonkAt } };
      return (
        <>
          <TimerStrip state={state} visible={false} joined={joined} />
          {drawerOpen && <RoomTimer state={state} {...handlers()} />}
        </>
      );
    }
    const { rerender } = render(room(1, false));
    expect(audioMocks.playTimerHonk).not.toHaveBeenCalled();
    rerender(room(2, false));
    rerender(room(2, true));
    expect(audioMocks.playTimerHonk).toHaveBeenCalledTimes(1);
    rerender(room(3, true));
    rerender(room(3, false));
    rerender(room(4, false, false));
    rerender(room(5, false, true));
    expect(audioMocks.playTimerHonk).toHaveBeenCalledTimes(2);
    storage.setStoredTimerSoundEnabled(false);
    act(() => {
      window.dispatchEvent(new Event("storage"));
    });
    rerender(room(6, false));
    storage.setStoredTimerSoundEnabled(true);
    act(() => {
      window.dispatchEvent(new Event("storage"));
    });
    expect(audioMocks.playTimerHonk).toHaveBeenCalledTimes(2);
    rerender(room(7, false));
    expect(audioMocks.playTimerHonk).toHaveBeenCalledTimes(3);
  });

  it("plays a start cue when the timer begins and sound is enabled", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));
    audioMocks.isRoomAudioPrimed.mockReturnValue(true);

    const { rerender } = render(<TimerStrip state={makePublicRoomState()} />);

    rerender(
      <TimerStrip
        state={makePublicRoomState({
          timer: {
            durationSeconds: 60,
            remainingSeconds: 60,
            running: true,
            endsAt: 60_000,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
      />
    );

    expect(audioMocks.playTimerStart).toHaveBeenCalledTimes(1);
  });

  it("plays a slower tick in the last ten seconds when sound is enabled", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));
    audioMocks.isRoomAudioPrimed.mockReturnValue(true);

    render(
      <TimerStrip
        state={makePublicRoomState({
          timer: {
            durationSeconds: 10,
            remainingSeconds: 10,
            running: true,
            endsAt: 10_000,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
      />
    );

    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    expect(audioMocks.playTimerTick).toHaveBeenCalledWith("slow");
  });

  it("plays a faster tick in the last five seconds when sound is enabled", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));
    audioMocks.isRoomAudioPrimed.mockReturnValue(true);

    render(
      <TimerStrip
        state={makePublicRoomState({
          timer: {
            durationSeconds: 5,
            remainingSeconds: 5,
            running: true,
            endsAt: 5_000,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
      />
    );

    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    expect(audioMocks.playTimerTick).toHaveBeenCalledWith("fast");
  });

  it("plays the completion ring when the timer finishes and sound is enabled", () => {
    audioMocks.isRoomAudioPrimed.mockReturnValue(true);
    const { rerender } = render(<TimerStrip state={makePublicRoomState()} />);

    rerender(
      <TimerStrip
        state={makePublicRoomState({
          timer: {
            durationSeconds: 60,
            remainingSeconds: 0,
            running: false,
            endsAt: null,
            completedAt: 1234,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
      />
    );

    expect(audioMocks.playTimerComplete).toHaveBeenCalledTimes(1);
  });

  it("keeps timer sounds off when the stored preference is off", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));
    storage.setStoredTimerSoundEnabled(false);

    const { rerender } = render(
      <TimerStrip
        state={makePublicRoomState({
          timer: {
            durationSeconds: 10,
            remainingSeconds: 10,
            running: true,
            endsAt: 10_000,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
      />
    );

    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    rerender(
      <TimerStrip
        state={makePublicRoomState({
          timer: {
            durationSeconds: 10,
            remainingSeconds: 0,
            running: false,
            endsAt: null,
            completedAt: 1234,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
      />
    );

    expect(audioMocks.playTimerTick).not.toHaveBeenCalled();
    expect(audioMocks.playTimerComplete).not.toHaveBeenCalled();
  });

  it("keeps passive timer sounds quiet until audio has actually been primed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));

    const { rerender } = render(
      <TimerStrip
        state={makePublicRoomState({
          timer: {
            durationSeconds: 10,
            remainingSeconds: 10,
            running: true,
            endsAt: 10_000,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
      />
    );

    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    rerender(
      <TimerStrip
        state={makePublicRoomState({
          timer: {
            durationSeconds: 10,
            remainingSeconds: 0,
            running: false,
            endsAt: null,
            completedAt: 1234,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
      />
    );

    expect(audioMocks.playTimerTick).not.toHaveBeenCalled();
    expect(audioMocks.playTimerComplete).not.toHaveBeenCalled();
  });
});
