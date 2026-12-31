import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RoundActionBar } from "./RoundActionBar";
import { makePublicRoomState } from "../test/roomState";

function handlers() {
  return {
    onReveal: vi.fn(),
    onReopenVoting: vi.fn(),
    onNextRound: vi.fn(),
  };
}

describe("RoundActionBar", () => {
  it("renders Reveal votes as the single primary voting action", async () => {
    const user = userEvent.setup();
    const props = handlers();

    render(<RoundActionBar state={makePublicRoomState()} {...props} />);

    await user.click(screen.getByRole("button", { name: /reveal votes/i }));

    expect(props.onReveal).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /next round/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reset round/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/next step/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^voting$/i)).not.toBeInTheDocument();
  });

  it("shows moderator-only timer shortcuts alongside Reveal votes", async () => {
    const user = userEvent.setup();
    const props = handlers();
    const onSetTimerDuration = vi.fn();
    const onStartTimer = vi.fn().mockResolvedValue(true);
    const onPauseTimer = vi.fn();
    const onHonkTimer = vi.fn().mockResolvedValue(true);

    render(
      <RoundActionBar
        state={makePublicRoomState()}
        {...props}
        onSetTimerDuration={onSetTimerDuration}
        onStartTimer={onStartTimer}
        onPauseTimer={onPauseTimer}
        onHonkTimer={onHonkTimer}
      />
    );

    await user.click(screen.getByRole("button", { name: /^start$/i }));
    await user.click(screen.getByRole("button", { name: /beep/i }));

    expect(onStartTimer).toHaveBeenCalledTimes(1);
    expect(onHonkTimer).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/minutes/i)).toHaveValue("00");
    expect(screen.getByLabelText(/seconds/i)).toHaveValue("10");
    expect(screen.getByRole("button", { name: /reveal votes/i })).toBeInTheDocument();
  });

  it("preserves a paused countdown on Tab and equivalent edits and clamps the displayed value", async () => {
    const state = makePublicRoomState();
    state.timer.remainingSeconds = 8;
    const onSetTimerDuration = vi.fn();
    const user = userEvent.setup();
    render(
      <RoundActionBar
        state={state}
        {...handlers()}
        onSetTimerDuration={onSetTimerDuration}
        onStartTimer={vi.fn()}
        onPauseTimer={vi.fn()}
        onHonkTimer={vi.fn()}
      />
    );
    const minutes = screen.getByLabelText(/minutes/i);
    const seconds = screen.getByLabelText(/seconds/i);
    minutes.focus();
    await user.tab();
    expect(seconds).toHaveFocus();
    fireEvent.change(seconds, { target: { value: "010" } });
    await user.tab();
    expect(onSetTimerDuration).not.toHaveBeenCalled();
    expect(seconds).toHaveValue("10");
    fireEvent.change(minutes, { target: { value: "99" } });
    fireEvent.blur(minutes);
    expect(onSetTimerDuration).toHaveBeenCalledExactlyOnceWith(1800);
    expect(minutes).toHaveValue("30");
    expect(seconds).toHaveValue("00");
  });

  it("lets moderators adjust the shortcut timer duration", () => {
    const onSetTimerDuration = vi.fn();

    const { rerender } = render(
      <RoundActionBar
        state={makePublicRoomState()}
        {...handlers()}
        onSetTimerDuration={onSetTimerDuration}
        onStartTimer={vi.fn()}
        onPauseTimer={vi.fn()}
        onHonkTimer={vi.fn()}
      />
    );

    const minutes = screen.getByLabelText(/minutes/i);

    fireEvent.change(minutes, { target: { value: "02" } });
    fireEvent.blur(minutes);
    expect(onSetTimerDuration).toHaveBeenLastCalledWith(130);

    rerender(
      <RoundActionBar
        state={makePublicRoomState({
          timer: {
            durationSeconds: 120,
            remainingSeconds: 120,
            running: false,
            endsAt: null,
            completedAt: null,
            lastHonkAt: null,
            honkAvailableAt: null,
          },
        })}
        {...handlers()}
        onSetTimerDuration={onSetTimerDuration}
        onStartTimer={vi.fn()}
        onPauseTimer={vi.fn()}
        onHonkTimer={vi.fn()}
      />
    );

    const seconds = screen.getByLabelText(/seconds/i);
    fireEvent.change(seconds, { target: { value: "30" } });
    fireEvent.blur(seconds);
    expect(onSetTimerDuration).toHaveBeenLastCalledWith(150);
  });

  it("hides timer shortcuts from non-moderators", () => {
    render(
      <RoundActionBar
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
        onSetTimerDuration={vi.fn()}
        onStartTimer={vi.fn()}
        onPauseTimer={vi.fn()}
        onHonkTimer={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: /^start$/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/minutes/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /beep/i })).not.toBeInTheDocument();
  });

  it("switches Start to Pause and locks duration while the timer is running", async () => {
    const user = userEvent.setup();
    const onPauseTimer = vi.fn();

    render(
      <RoundActionBar
        state={makePublicRoomState({
          timer: {
            durationSeconds: 60,
            remainingSeconds: 42,
            running: true,
            endsAt: Date.now() + 42_000,
            completedAt: null,
            lastHonkAt: Date.now(),
            honkAvailableAt: Date.now() + 4_000,
          },
        })}
        {...handlers()}
        onSetTimerDuration={vi.fn()}
        onStartTimer={vi.fn()}
        onPauseTimer={onPauseTimer}
        onHonkTimer={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: /^pause$/i }));

    expect(onPauseTimer).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/minutes/i)).toBeDisabled();
    expect(screen.getByLabelText(/seconds/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /beep/i })).toBeDisabled();
  });

  it("renders Next round as the primary revealed action with Re-open as a text action", async () => {
    const user = userEvent.setup();
    const props = handlers();

    render(<RoundActionBar state={makePublicRoomState({ revealed: true })} {...props} />);

    await user.click(screen.getByRole("button", { name: /next round/i }));
    await user.click(screen.getByRole("button", { name: /re-open voting/i }));

    expect(props.onNextRound).toHaveBeenCalledTimes(1);
    expect(props.onReopenVoting).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /reset round/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/next step/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^revealed$/i)).not.toBeInTheDocument();
  });

  it("disables moderator-only reveal for non-moderators and explains why", () => {
    render(
      <RoundActionBar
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

    expect(screen.getByRole("button", { name: /reveal votes/i })).toBeDisabled();
    expect(screen.getByText(/only the moderator can reveal/i)).toBeInTheDocument();
  });

  it("disables moderator-only revealed actions for non-moderators and explains why", () => {
    render(
      <RoundActionBar
        state={makePublicRoomState({
          revealed: true,
          participants: [
            {
              id: "me",
              name: "Alice",
              role: "voter",
              connected: true,
              hasVoted: true,
              isSelf: true,
              isModerator: false,
            },
          ],
        })}
        {...handlers()}
      />
    );

    expect(screen.getByRole("button", { name: /next round/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /re-open voting/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /reset round/i })).not.toBeInTheDocument();
    expect(screen.getByText(/advance or re-open/i)).toBeInTheDocument();
  });
});
