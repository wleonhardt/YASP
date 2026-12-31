import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicRoomState } from "@yasp/shared";
import { DISCONNECTED_PARTICIPANT_GRACE_MS } from "../config.js";
import { AsyncCleanupService } from "../services/async-cleanup-service.js";
import { AsyncOperationQueue } from "../services/async-operation-queue.js";
import { AsyncSocketRoomStatePublisher } from "../services/async-room-state-publisher.js";
import { AsyncInMemoryRoomStore } from "../services/async-room-store.js";
import { assertSuccess } from "./assert-success.js";
import { CleanupService } from "../services/cleanup-service.js";
import { RoomService } from "../services/room-service.js";
import { SocketRoomStatePublisher } from "../services/room-state-publisher.js";
import { InMemoryRoomStore, type RoomStore } from "../services/room-store.js";
import { InMemoryRoomTimerScheduler, type RoomTimerScheduler } from "../services/timer-service.js";

let store: RoomStore;
let roomService: RoomService;
let timerScheduler: RoomTimerScheduler;
let emit: ReturnType<typeof vi.fn>;
let cleanupService: CleanupService;
let asyncCleanup: AsyncCleanupService;

beforeEach(() => {
  store = new InMemoryRoomStore();
  roomService = new RoomService(store);
  timerScheduler = new InMemoryRoomTimerScheduler();
  emit = vi.fn();
  const io = { sockets: { sockets: new Map([["sock-1", { emit, rooms: { has: () => true } }]]) } };
  const roomStatePublisher = new SocketRoomStatePublisher(io as never, store);
  const asyncStore = new AsyncInMemoryRoomStore(store);
  asyncCleanup = new AsyncCleanupService(
    asyncStore,
    timerScheduler,
    new AsyncSocketRoomStatePublisher(io as never, asyncStore),
    new AsyncOperationQueue()
  );
  cleanupService = new CleanupService(store, timerScheduler, roomStatePublisher);
});

afterEach(() => {
  timerScheduler.cancelAll();
  vi.restoreAllMocks();
});

describe("CleanupService", () => {
  it.each(["sync", "async"])("cleans votes and both score maps after grace (%s)", async (mode) => {
    const create = roomService.createRoom("s1", "sock-1", "Alice", "voter");
    assertSuccess(create);
    const {
      participantId: alice,
      room: { id },
    } = create.data;
    const join = roomService.joinRoom(id, "s2", "sock-2", "Bob", "voter");
    assertSuccess(join);
    const bob = join.data.participantId;
    assertSuccess(roomService.submitArcadeScore(id, "s1", 1, 90));
    assertSuccess(roomService.submitArcadeScore(id, "s2", 1, 70));
    assertSuccess(roomService.castVote(id, "s2", "8"));
    assertSuccess(roomService.revealVotes(id, "s1"));
    assertSuccess(roomService.nextRound(id, "s1"));
    assertSuccess(roomService.submitArcadeScore(id, "s1", 2, 30));
    assertSuccess(roomService.submitArcadeScore(id, "s2", 2, 10));
    assertSuccess(roomService.castVote(id, "s2", "5"));
    const disconnect = roomService.disconnectParticipant(id, "s2", "sock-2");
    assertSuccess(disconnect);

    const cleanup = mode === "sync" ? cleanupService : asyncCleanup;
    await cleanup.run();
    expect(emit).not.toHaveBeenCalled();
    expect(store.get(id)?.arcade).toEqual({
      roundScores: { [alice]: 30, [bob]: 10 },
      sessionTotals: { [alice]: 90, [bob]: 70 },
    });

    const participant = store.get(id)?.participants.get("s2");
    if (!participant) throw new Error("Bob was removed before the grace period ended");
    participant.lastSeenAt = Date.now() - DISCONNECTED_PARTICIPANT_GRACE_MS - 1;
    await cleanup.run();

    const room = store.get(id);
    expect(room?.participants.has("s2")).toBe(false);
    expect(room?.votes.has(bob)).toBe(false);
    expect(room?.arcade).toEqual({ roundScores: { [alice]: 30 }, sessionTotals: { [alice]: 90 } });
    expect(room?.sessionRounds[0].participants).toContainEqual(
      expect.objectContaining({ participantId: bob, vote: "8" })
    );
    expect(emit).toHaveBeenCalledTimes(1);
    const state = emit.mock.calls[0]?.[1] as PublicRoomState;
    expect(state.participants.map((p) => p.id)).toEqual([alice]);
    expect(state.participants.every((p) => !("sessionId" in p))).toBe(true);
    expect(state.me.sessionId).toBe("s1");
    expect(state.arcade).toEqual(room?.arcade);
  });

  it("clears previousModeratorId and preserves the replacement moderator when cleaning a stale previous moderator", () => {
    const create = roomService.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) throw new Error("create failed");

    const join = roomService.joinRoom(create.data.room.id, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) throw new Error("join failed");

    const roomId = create.data.room.id;
    const aliceParticipantId = create.data.participantId;
    const bobParticipantId = join.data.participantId;

    const disconnect = roomService.disconnectParticipant(roomId, "s1", "sock-1");
    if (!disconnect.ok) throw new Error("disconnect failed");

    const room = store.get(roomId);
    if (!room) throw new Error("room missing");

    expect(room.moderatorId).toBe(bobParticipantId);
    expect(room.previousModeratorId).toBe(aliceParticipantId);

    const alice = room.participants.get("s1");
    if (!alice) throw new Error("alice missing");

    alice.lastSeenAt = Date.now() - DISCONNECTED_PARTICIPANT_GRACE_MS - 1;

    cleanupService.run();

    expect(room.participants.has("s1")).toBe(false);
    expect(room.moderatorId).toBe(bobParticipantId);
    expect(room.previousModeratorId).toBeNull();
  });
});
