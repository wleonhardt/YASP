import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AckResult, PublicRoomState, RoomStateEvent } from "@yasp/shared";
import type { Socket } from "socket.io-client";
import { makePublicRoomState } from "../test/roomState";
import { useRoom } from "./useRoom";

type Listener = (...args: unknown[]) => void;
type AckCallback<T> = (result: AckResult<T>) => void;

function createSocketMock() {
  const listeners = new Map<string, Set<Listener>>();

  const emitWithAck = vi.fn((event: string) =>
    Promise.resolve({
      ok: true,
      data: event === "join_room" ? { state: makePublicRoomState({ roundRevision: 7 }) } : undefined,
    })
  );
  return {
    id: "connection-1",
    connected: true,
    disconnect: vi.fn().mockReturnThis(),
    connect: vi.fn(),
    receive(event: string, payload?: unknown) {
      listeners.get(event)?.forEach((listener) => listener(payload));
    },
    timeout: vi.fn(() => ({ emitWithAck })),
    emitWithAck,
    on: vi.fn((event: string, listener: Listener) => {
      const current = listeners.get(event) ?? new Set<Listener>();
      current.add(listener);
      if (event === "room_state") listener(makePublicRoomState({ roundRevision: 7 }));
      listeners.set(event, current);
    }),
    off: vi.fn((event: string, listener: Listener) => {
      listeners.get(event)?.delete(listener);
    }),
    emit: vi.fn<(event: string, payload: unknown, callback: AckCallback<undefined>) => void>(),
  };
}

function renderRoom(socket: ReturnType<typeof createSocketMock>) {
  return renderHook(() => useRoom(socket as unknown as Socket, "session-1"));
}

function compact(state: PublicRoomState): RoomStateEvent {
  const update: RoomStateEvent = { ...state };
  delete update.sessionRounds;
  return update;
}

describe("useRoom", () => {
  it("merges the ack with a compact update received before its Promise resolves", async () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);
    await act(async () => {
      const join = result.current.joinRoom("ROOM01", "Ada", "voter");
      socket.receive("room_state", compact(makePublicRoomState({ roundRevision: 8 })));
      await join;
    });
    expect(socket.emitWithAck).toHaveBeenCalledWith(
      "join_room",
      expect.objectContaining({ compactRoomState: true })
    );
    expect(result.current.roomState).toMatchObject({ sessionRounds: [], roundRevision: 8 });
    expect(result.current.joined).toBe(true);
  });

  it("retains completed attempts across compact updates and replaces them on re-open", () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);
    const state = makePublicRoomState({ sessionRevision: 1 });
    state.sessionRounds.push({
      roundNumber: 1,
      attemptNumber: 1,
      storyLabel: "Estimate",
      revealedAt: 1000,
      deck: state.deck,
      participants: [],
      stats: {
        totalVotes: 0,
        arithmeticMean: null,
        numericAverage: null,
        distribution: {},
        consensus: false,
        mostCommon: null,
      },
    });
    act(() => socket.receive("room_state", state));
    act(() => socket.receive("room_state", compact({ ...state, roundRevision: 9 })));
    expect(result.current.roomState?.sessionRounds).toBe(state.sessionRounds);
    act(() => socket.receive("room_state", makePublicRoomState({ sessionRevision: 2 })));
    expect(result.current.roomState?.sessionRounds).toEqual([]);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it.each([
    { id: "ROOM02" },
    { sessionRevision: 9 },
    { me: { ...makePublicRoomState().me, participantId: "another" } },
  ])("requests a fresh baseline instead of merging mismatched reports %j", (change) => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);
    const before = result.current.roomState;
    act(() => socket.receive("room_state", compact(makePublicRoomState(change))));
    expect(socket.disconnect).toHaveBeenCalledOnce();
    expect(socket.connect).toHaveBeenCalledOnce();
    expect(result.current.roomState).toBe(before);
  });

  it("sends participant changes and scopes deck changes to the active round revision", async () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);
    await act(async () => {
      await result.current.changeName("ROOM01", "Ada");
      await result.current.changeRole("ROOM01", "spectator");
      await result.current.changeDeck("ROOM01", { type: "fibonacci" });
    });
    expect(socket.emitWithAck.mock.calls).toEqual([
      ["change_name", { roomId: "ROOM01", name: "Ada" }],
      ["change_role", { roomId: "ROOM01", role: "spectator" }],
      ["change_deck", { roomId: "ROOM01", deck: { type: "fibonacci" }, roundRevision: 7 }],
    ]);
  });

  it("emits submit_arcade_score with the expected payload", () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);

    act(() => result.current.submitArcadeScore("ROOM01", 2, 150));

    expect(socket.emit).toHaveBeenCalledWith(
      "submit_arcade_score",
      { roomId: "ROOM01", roundNumber: 2, score: 150 },
      expect.any(Function)
    );
  });

  it("sends a mini-game score again after rejoining when the server did not take it", async () => {
    const socket = createSocketMock();
    const recorded: unknown[] = [];
    socket.emit.mockImplementation((_event: string, payload: unknown, callback) => {
      const joined = socket.emitWithAck.mock.calls.length > 0;
      if (joined) recorded.push(payload);
      callback(
        joined
          ? { ok: true, data: undefined }
          : { ok: false, error: { code: "NOT_ALLOWED", message: "Not in room" } }
      );
    });
    const { result } = renderRoom(socket);

    act(() => result.current.submitArcadeScore("ROOM01", 2, 150));
    expect(result.current.error).toBeNull();
    await act(async () => {
      await result.current.joinRoom("ROOM01", "Ada", "voter");
    });
    await act(async () => {
      await result.current.joinRoom("ROOM01", "Ada", "voter");
    });

    expect(recorded).toEqual([{ roomId: "ROOM01", roundNumber: 2, score: 150 }]);
  });

  it("emits update_settings with the expected payload", async () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);

    let ack: AckResult | null = null;
    await act(async () => {
      ack = await result.current.updateSettings("ROOM01", {
        revealPolicy: "anyone",
        allowSpectators: false,
      });
    });

    expect(socket.emitWithAck).toHaveBeenCalledWith("update_settings", {
      roomId: "ROOM01",
      settings: {
        revealPolicy: "anyone",
        allowSpectators: false,
      },
    });
    expect(ack).toEqual({ ok: true, data: undefined });
  });

  it("emits reopen_voting with the expected payload", async () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);

    let ack: AckResult | null = null;
    await act(async () => {
      ack = await result.current.reopenVoting("ROOM01");
    });

    expect(socket.emitWithAck).toHaveBeenCalledWith("reopen_voting", {
      roundRevision: 7,
      roomId: "ROOM01",
    });
    expect(ack).toEqual({ ok: true, data: undefined });
  });

  it("emits story agenda events with the expected payloads", async () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);

    await act(async () => {
      await result.current.updateStoryLabel("ROOM01", "Checkout total");
      await result.current.addStoryAgendaItems("ROOM01", ["Discount code", "Guest checkout"]);
      await result.current.moveStoryAgendaItem("ROOM01", "story-2", "up");
      await result.current.removeStoryAgendaItem("ROOM01", "story-1");
      await result.current.startNextStory("ROOM01", "story-2");
    });

    expect(socket.emitWithAck).toHaveBeenCalledWith("update_story_label", {
      roomId: "ROOM01",
      label: "Checkout total",
      roundRevision: 7,
    });
    expect(socket.emitWithAck).toHaveBeenCalledWith("add_story_agenda_items", {
      roomId: "ROOM01",
      labels: ["Discount code", "Guest checkout"],
    });
    expect(socket.emitWithAck).toHaveBeenCalledWith("move_story_agenda_item", {
      roomId: "ROOM01",
      itemId: "story-2",
      direction: "up",
    });
    expect(socket.emitWithAck).toHaveBeenCalledWith("remove_story_agenda_item", {
      roomId: "ROOM01",
      itemId: "story-1",
    });
    expect(socket.emitWithAck).toHaveBeenCalledWith("start_next_story", {
      roomId: "ROOM01",
      roundRevision: 7,
      itemId: "story-2",
    });
  });

  it("settles lost replies without replaying a creation", async () => {
    const socket = createSocketMock();
    socket.emitWithAck.mockRejectedValueOnce(new Error("timeout"));
    const { result } = renderRoom(socket);
    await act(async () => {
      const response = await result.current.createRoom("Ada", "voter");
      expect(response).toMatchObject({ ok: false, error: { code: "ACK_TIMEOUT" } });
    });
    expect(socket.timeout).toHaveBeenCalledWith(8000);
    expect(socket.emitWithAck).toHaveBeenCalledTimes(1);
    expect(result.current.error?.message).toMatch(/No reply/);
  });

  it("does not buffer an offline vote or lose the confirmed selection", async () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);
    const state = makePublicRoomState();
    act(() => {
      socket.receive("room_state", { ...state, me: { ...state.me, ownVote: "3" } });
      socket.connected = false;
      socket.receive("disconnect");
    });
    expect(result.current.joined).toBe(false);
    await act(async () => {
      await result.current.castVote("ROOM01", "8");
    });
    expect(socket.emitWithAck).not.toHaveBeenCalled();
    expect(result.current.roomState?.me.ownVote).toBe("3");
  });

  it("keeps a replaced tab read-only until explicit takeover succeeds", async () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);
    act(() => socket.receive("server_error", { code: "SESSION_REPLACED", message: "replaced" }));
    socket.emitWithAck.mockRejectedValueOnce(new Error("timeout"));
    await act(async () => {
      await result.current.joinRoom("ROOM01", "Ada", "voter");
    });
    expect(result.current.sessionReplaced).toBe(true);
    expect(result.current.joined).toBe(false);
    expect(result.current.joining).toBe(false);
    await act(async () => {
      await result.current.joinRoom("ROOM01", "Ada", "voter");
    });
    expect(result.current.sessionReplaced).toBe(false);
    expect(result.current.joined).toBe(true);
  });

  it("preserves a newer broadcast over a delayed join acknowledgement", async () => {
    const socket = createSocketMock();
    const { result } = renderRoom(socket);
    await act(async () => {
      const pending = result.current.joinRoom("ROOM01", "Ada", "voter");
      socket.receive("room_state", makePublicRoomState({ roundRevision: 8 }));
      await pending;
    });
    expect(result.current.roomState?.roundRevision).toBe(8);
  });
});
