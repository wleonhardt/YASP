import { assertSuccess } from "./assert-success.js";
import { assert, afterEach, beforeEach, describe, expect, it } from "vitest";
import { io, type Socket } from "socket.io-client";
import type {
  AckResult,
  CreateRoomOutput,
  JoinRoomOutput,
  PublicRoomState,
  RoomStateEvent,
  ServerErrorEvent,
} from "@yasp/shared";
import { DISCONNECTED_PARTICIPANT_GRACE_MS } from "../config.js";
import { createServerRuntime, type ServerRuntime } from "../runtime.js";
import { getLiveRedisTestUrl, hasLiveRedisTestUrl, resetLiveRedisDb } from "./redis-test-utils.js";

const EVENT_TIMEOUT_MS = 5_000;
const RUNTIME_REDIS_DB_OFFSET = 2;
const ALICE_SESSION_ID = "550e8400-e29b-41d4-a716-446655440000";
const BOB_SESSION_ID = "6ba7b810-9dad-41d6-8bbb-010203040506";

function getRedisRuntime(runtime: ServerRuntime): Extract<ServerRuntime, { kind: "redis" }> {
  if (runtime.kind !== "redis") {
    throw new Error(`Expected redis runtime, received ${runtime.kind}`);
  }
  return runtime;
}

function getRuntimeBaseUrl(runtime: ServerRuntime): string {
  const address = runtime.app.server.address();
  if (!address || typeof address === "string") {
    throw new Error("Runtime did not expose a TCP address");
  }
  return `http://127.0.0.1:${address.port}`;
}

function waitForEvent<T>(socket: Socket, event: string, label = event): Promise<T> {
  return new Promise((resolve, reject) => {
    const onEvent = (value: T) => {
      clearTimeout(timer);
      resolve(value);
    };

    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for ${label}`));
    }, EVENT_TIMEOUT_MS);

    socket.once(event, onEvent);
  });
}

function emitAck<T>(socket: Socket, event: string, payload: unknown): Promise<AckResult<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for ack:${event}`));
    }, EVENT_TIMEOUT_MS);

    socket.emit(event, payload, (result: AckResult<T>) => {
      clearTimeout(timer);
      resolve(result);
    });
  });
}

async function waitForCondition(check: () => Promise<boolean>, label: string): Promise<void> {
  const deadline = Date.now() + EVENT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  throw new Error(`Timed out waiting for ${label}`);
}

describe.skipIf(!hasLiveRedisTestUrl())("Redis runtime integration", () => {
  let runtime: Extract<ServerRuntime, { kind: "redis" }> | null = null;
  let baseUrl = "";
  let sockets: Socket[] = [];

  async function connectClient(): Promise<Socket> {
    const socket = io(baseUrl, {
      forceNew: true,
      reconnection: false,
      transports: ["websocket"],
    });
    sockets.push(socket);
    await waitForEvent(socket, "connect", "socket connect");
    return socket;
  }

  beforeEach(async () => {
    await resetLiveRedisDb(RUNTIME_REDIS_DB_OFFSET);

    const redisUrl = getLiveRedisTestUrl(RUNTIME_REDIS_DB_OFFSET);
    if (!redisUrl) {
      throw new Error("REDIS_TEST_URL is required for live Redis runtime tests");
    }

    const created = await createServerRuntime({ kind: "redis", redisUrl });
    runtime = getRedisRuntime(created);
    await runtime.listen({ host: "127.0.0.1", port: 0 });
    baseUrl = getRuntimeBaseUrl(runtime);
  });

  afterEach(async () => {
    for (const socket of sockets) {
      socket.disconnect();
    }
    sockets = [];

    try {
      if (runtime) {
        await runtime.close();
      }
    } finally {
      runtime = null;
      await resetLiveRedisDb(RUNTIME_REDIS_DB_OFFSET);
    }
  });

  it("supports create, join, disconnect, and reconnect with session continuity", async () => {
    const alice = await connectClient();
    const aliceCreatedStatePromise = waitForEvent<PublicRoomState>(
      alice,
      "room_state",
      "alice create room_state"
    );
    const createAck = await emitAck<CreateRoomOutput>(alice, "create_room", {
      sessionId: ALICE_SESSION_ID,
      displayName: "Alice",
      requestedRole: "voter",
    });

    assertSuccess(createAck);

    const aliceCreatedState = await aliceCreatedStatePromise;
    const { roomId } = createAck.data;
    expect(aliceCreatedState.id).toBe(roomId);
    expect(aliceCreatedState.participants).toHaveLength(1);

    const bob = await connectClient();
    const aliceJoinStatePromise = waitForEvent<PublicRoomState>(alice, "room_state", "alice join room_state");
    const bobJoinStatePromise = waitForEvent<PublicRoomState>(bob, "room_state", "bob join room_state");
    const joinAck = await emitAck<JoinRoomOutput>(bob, "join_room", {
      roomId,
      sessionId: BOB_SESSION_ID,
      displayName: "Bob",
      requestedRole: "voter",
    });

    assertSuccess(joinAck);

    const [aliceJoinedState, bobJoinedState] = await Promise.all([
      aliceJoinStatePromise,
      bobJoinStatePromise,
    ]);
    const bobParticipantId = joinAck.data.state.me.participantId;

    expect(bobParticipantId).not.toBeNull();
    expect(aliceJoinedState.participants).toHaveLength(2);
    expect(bobJoinedState.me.participantId).toBe(bobParticipantId);

    const aliceDisconnectStatePromise = waitForEvent<PublicRoomState>(
      alice,
      "room_state",
      "alice sees bob disconnect"
    );
    bob.disconnect();
    const aliceAfterDisconnect = await aliceDisconnectStatePromise;

    expect(
      aliceAfterDisconnect.participants.find((participant) => participant.name === "Bob")?.connected
    ).toBe(false);
    await waitForCondition(async () => {
      const room = await runtime?.roomStore.get(roomId);
      return room?.participants.get(BOB_SESSION_ID)?.connected === false;
    }, "bob disconnect persistence");

    const bobReconnected = await connectClient();
    const aliceReconnectStatePromise = waitForEvent<PublicRoomState>(
      alice,
      "room_state",
      "alice sees bob reconnect"
    );
    const bobReconnectStatePromise = waitForEvent<PublicRoomState>(
      bobReconnected,
      "room_state",
      "bob reconnect room_state"
    );
    const reconnectAck = await emitAck<JoinRoomOutput>(bobReconnected, "join_room", {
      roomId,
      sessionId: BOB_SESSION_ID,
      displayName: "Bob Reconnected",
      requestedRole: "voter",
    });

    assertSuccess(reconnectAck);

    const [aliceAfterReconnect, bobReconnectState] = await Promise.all([
      aliceReconnectStatePromise,
      bobReconnectStatePromise,
    ]);

    expect(reconnectAck.data.state.me.participantId).toBe(bobParticipantId);
    expect(bobReconnectState.me.participantId).toBe(bobParticipantId);
    expect(
      aliceAfterReconnect.participants.find((participant) => participant.id === bobParticipantId)?.connected
    ).toBe(true);
  });

  it("preserves latest-tab-wins and rejects stale-socket actions", async () => {
    const originalSocket = await connectClient();
    const originalStatePromise = waitForEvent<PublicRoomState>(
      originalSocket,
      "room_state",
      "original create room_state"
    );
    const createAck = await emitAck<CreateRoomOutput>(originalSocket, "create_room", {
      sessionId: ALICE_SESSION_ID,
      displayName: "Alice",
      requestedRole: "voter",
    });

    assertSuccess(createAck);

    await originalStatePromise;
    const { roomId } = createAck.data;

    const replacementSocket = await connectClient();
    const replacementErrorPromise = waitForEvent<ServerErrorEvent>(
      originalSocket,
      "server_error",
      "session replaced error"
    );
    const replacementStatePromise = waitForEvent<PublicRoomState>(
      replacementSocket,
      "room_state",
      "replacement join room_state"
    );
    const joinAck = await emitAck<JoinRoomOutput>(replacementSocket, "join_room", {
      roomId,
      sessionId: ALICE_SESSION_ID,
      displayName: "Alice",
      requestedRole: "voter",
    });

    assertSuccess(joinAck);

    const [replacementError, replacementState] = await Promise.all([
      replacementErrorPromise,
      replacementStatePromise,
    ]);

    expect(replacementError.code).toBe("SESSION_REPLACED");
    expect(replacementState.me.connected).toBe(true);

    const staleVoteAck = await emitAck(originalSocket, "cast_vote", {
      roundRevision: createAck.data.state.roundRevision,
      roomId,
      value: "5",
    });

    expect(staleVoteAck).toMatchObject({ ok: false, error: { code: "SESSION_REPLACED" } });

    const activeVoteStatePromise = waitForEvent<PublicRoomState>(
      replacementSocket,
      "room_state",
      "replacement cast room_state"
    );
    const activeVoteAck = await emitAck(replacementSocket, "cast_vote", {
      roundRevision: replacementState.roundRevision,
      roomId,
      value: "5",
    });

    assertSuccess(activeVoteAck);

    const activeVoteState = await activeVoteStatePromise;
    expect(activeVoteState.participants[0]?.hasVoted).toBe(true);
  });

  it("preserves vote, reveal, reset, and next-round semantics", async () => {
    const alice = await connectClient();
    const createAck = await emitAck<CreateRoomOutput>(alice, "create_room", {
      sessionId: ALICE_SESSION_ID,
      compactRoomState: true,
      displayName: "Alice",
      requestedRole: "voter",
    });

    assertSuccess(createAck);
    expect(createAck.data.state.sessionRounds).toEqual([]);
    const { roomId } = createAck.data;

    const bob = await connectClient();
    const aliceJoinStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "alice join room_state");
    const bobJoinStatePromise = waitForEvent<RoomStateEvent>(bob, "room_state", "bob join room_state");
    const joinAck = await emitAck<JoinRoomOutput>(bob, "join_room", {
      roomId,
      sessionId: BOB_SESSION_ID,
      displayName: "Bob",
      requestedRole: "voter",
    });

    assertSuccess(joinAck);
    await Promise.all([aliceJoinStatePromise, bobJoinStatePromise]);

    const storyStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "story label");
    const storyAck = await emitAck(alice, "update_story_label", {
      roundRevision: joinAck.data.state.roundRevision,
      roomId,
      label: "Checkout total",
    });
    assertSuccess(storyAck);
    expect((await storyStatePromise).currentStoryLabel).toBe("Checkout total");

    const agendaStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "agenda add");
    const agendaAck = await emitAck(alice, "add_story_agenda_items", {
      roomId,
      labels: ["Discount code"],
    });
    assertSuccess(agendaAck);
    expect((await agendaStatePromise).storyQueue.map((item) => item.label)).toEqual(["Discount code"]);

    const aliceVoteStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "alice cast room_state");
    const aliceVoteAck = await emitAck(alice, "cast_vote", {
      roundRevision: joinAck.data.state.roundRevision,
      roomId,
      value: "5",
    });
    assertSuccess(aliceVoteAck);
    expect(
      (await aliceVoteStatePromise).participants.find((participant) => participant.isSelf)?.hasVoted
    ).toBe(true);

    const bobVoteStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "bob cast room_state");
    const bobVoteAck = await emitAck(bob, "cast_vote", {
      roundRevision: joinAck.data.state.roundRevision,
      roomId,
      value: "8",
    });
    assertSuccess(bobVoteAck);
    expect((await bobVoteStatePromise).participants.every((participant) => participant.hasVoted)).toBe(true);

    const revealStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "reveal room_state");
    const revealAck = await emitAck(alice, "reveal_votes", {
      roundRevision: joinAck.data.state.roundRevision,
      roomId,
    });
    assertSuccess(revealAck);
    const revealedState = await revealStatePromise;
    expect(revealedState.revealed).toBe(true);
    expect(revealedState.sessionRevision).toBe(1);
    expect(revealedState.sessionRounds?.[0]?.storyLabel).toBe("Checkout total");
    expect(revealedState.votes).toMatchObject(
      expect.objectContaining({
        [revealedState.participants.find((participant) => participant.name === "Alice")!.id]: "5",
        [revealedState.participants.find((participant) => participant.name === "Bob")!.id]: "8",
      })
    );

    const aliceReopenStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "reopen alice");
    const bobReopenStatePromise = waitForEvent<RoomStateEvent>(bob, "room_state", "reopen bob");
    const reopenAck = await emitAck(alice, "reopen_voting", {
      roundRevision: revealedState.roundRevision,
      roomId,
    });
    assertSuccess(reopenAck);
    const [aliceReopenedState, bobReopenedState] = await Promise.all([
      aliceReopenStatePromise,
      bobReopenStatePromise,
    ]);
    expect(aliceReopenedState.revealed).toBe(false);
    expect(aliceReopenedState.votes).toBeNull();
    expect(aliceReopenedState.me.ownVote).toBe("5");
    expect(bobReopenedState.me.ownVote).toBe("8");
    expect(aliceReopenedState.sessionRevision).toBe(2);
    expect(aliceReopenedState.sessionRounds).toHaveLength(0);

    const rerevealStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "rereveal room_state");
    const rerevealAck = await emitAck(alice, "reveal_votes", {
      roundRevision: aliceReopenedState.roundRevision,
      roomId,
    });
    assertSuccess(rerevealAck);
    const rerevealed = await rerevealStatePromise;

    const resetStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "reset room_state");
    const resetAck = await emitAck(alice, "reset_round", { roundRevision: rerevealed.roundRevision, roomId });
    assertSuccess(resetAck);
    const resetState = await resetStatePromise;
    expect(resetState).not.toHaveProperty("sessionRounds");
    expect(resetState.sessionRevision).toBe(rerevealed.sessionRevision);
    expect(resetState.revealed).toBe(false);
    expect(resetState.roundNumber).toBe(1);
    expect(resetState.votes).toBeNull();

    const secondAliceVoteStatePromise = waitForEvent<RoomStateEvent>(
      alice,
      "room_state",
      "second alice cast"
    );
    const secondAliceVoteAck = await emitAck(alice, "cast_vote", {
      roundRevision: resetState.roundRevision,
      roomId,
      value: "13",
    });
    assertSuccess(secondAliceVoteAck);
    await secondAliceVoteStatePromise;

    const secondBobVoteStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "second bob cast");
    const secondBobVoteAck = await emitAck(bob, "cast_vote", {
      roundRevision: resetState.roundRevision,
      roomId,
      value: "21",
    });
    assertSuccess(secondBobVoteAck);
    await secondBobVoteStatePromise;

    const secondRevealStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "second reveal");
    const secondRevealAck = await emitAck(alice, "reveal_votes", {
      roundRevision: resetState.roundRevision,
      roomId,
    });
    assertSuccess(secondRevealAck);
    const secondReveal = await secondRevealStatePromise;
    expect(
      secondReveal.sessionRounds?.map(({ roundNumber, attemptNumber }) => [roundNumber, attemptNumber])
    ).toEqual([
      [1, 1],
      [1, 2],
    ]);

    const nextRoundStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "next round");
    const nextRoundAck = await emitAck(alice, "next_round", {
      roundRevision: secondReveal.roundRevision,
      roomId,
    });
    assertSuccess(nextRoundAck);
    const nextRoundState = await nextRoundStatePromise;
    expect(nextRoundState).not.toHaveProperty("sessionRounds");
    expect(nextRoundState.revealed).toBe(false);
    expect(nextRoundState.roundNumber).toBe(2);
    expect(nextRoundState.currentStoryLabel).toBeNull();
    expect(nextRoundState.storyQueue.map((item) => item.label)).toEqual(["Discount code"]);
    expect(nextRoundState.votes).toBeNull();

    const startNextStoryStatePromise = waitForEvent<RoomStateEvent>(alice, "room_state", "start next story");
    const startNextStoryAck = await emitAck(alice, "start_next_story", {
      roundRevision: nextRoundState.roundRevision,
      itemId: nextRoundState.storyQueue[0].id,
      roomId,
    });
    assertSuccess(startNextStoryAck);
    const startNextStoryState = await startNextStoryStatePromise;
    expect(startNextStoryState.roundNumber).toBe(3);
    expect(startNextStoryState.currentStoryLabel).toBe("Discount code");
    expect(startNextStoryState.storyQueue).toHaveLength(0);
    for (const payload of [
      { roomId, value: "8" },
      { roomId, value: "8", roundRevision: nextRoundState.roundRevision },
    ]) {
      const late = await emitAck(bob, "cast_vote", payload);
      expect(late).toMatchObject({ ok: false, error: { code: "STALE_ROUND" } });
    }
  });

  it("supports moderator transfer and moves moderator-only permissions immediately", async () => {
    const alice = await connectClient();
    const createdStatePromise = waitForEvent<PublicRoomState>(alice, "room_state", "alice create room_state");
    const createAck = await emitAck<CreateRoomOutput>(alice, "create_room", {
      sessionId: ALICE_SESSION_ID,
      displayName: "Alice",
      requestedRole: "voter",
    });

    assertSuccess(createAck);
    await createdStatePromise;
    const { roomId } = createAck.data;

    const bob = await connectClient();
    const aliceJoinStatePromise = waitForEvent<PublicRoomState>(alice, "room_state", "alice join room_state");
    const bobJoinStatePromise = waitForEvent<PublicRoomState>(bob, "room_state", "bob join room_state");
    const joinAck = await emitAck<JoinRoomOutput>(bob, "join_room", {
      roomId,
      sessionId: BOB_SESSION_ID,
      displayName: "Bob",
      requestedRole: "voter",
    });

    assertSuccess(joinAck);
    await Promise.all([aliceJoinStatePromise, bobJoinStatePromise]);

    const bobParticipantId = joinAck.data.state.me.participantId;
    expect(bobParticipantId).not.toBeNull();

    const transferStatePromise = waitForEvent<PublicRoomState>(alice, "room_state", "transfer room_state");
    const transferAck = await emitAck(alice, "transfer_moderator", {
      roomId,
      targetParticipantId: bobParticipantId,
    });

    assertSuccess(transferAck);
    const transferredState = await transferStatePromise;
    expect(
      transferredState.participants.find((participant) => participant.id === bobParticipantId)?.isModerator
    ).toBe(true);

    const oldModeratorReveal = await emitAck(alice, "reveal_votes", {
      roundRevision: transferredState.roundRevision,
      roomId,
    });
    expect(oldModeratorReveal).toMatchObject({ ok: false, error: { code: "NOT_ALLOWED" } });

    const newModeratorStatePromise = waitForEvent<PublicRoomState>(bob, "room_state", "new moderator reveal");
    const newModeratorReveal = await emitAck(bob, "reveal_votes", {
      roundRevision: transferredState.roundRevision,
      roomId,
    });
    assertSuccess(newModeratorReveal);
    await newModeratorStatePromise;
  });

  it("persists settings for reconnects within the room lifetime", async () => {
    const alice = await connectClient();
    const createdStatePromise = waitForEvent<PublicRoomState>(alice, "room_state", "alice create room_state");
    const createAck = await emitAck<CreateRoomOutput>(alice, "create_room", {
      sessionId: ALICE_SESSION_ID,
      displayName: "Alice",
      requestedRole: "voter",
    });

    assertSuccess(createAck);
    await createdStatePromise;
    const { roomId } = createAck.data;

    const updateStatePromise = waitForEvent<PublicRoomState>(
      alice,
      "room_state",
      "settings update room_state"
    );
    const updateAck = await emitAck(alice, "update_settings", {
      roomId,
      settings: {
        allowNameChange: false,
        allowSelfRoleSwitch: false,
        allowSpectators: false,
        revealPolicy: "anyone",
        resetPolicy: "anyone",
        deckChangePolicy: "anyone",
      },
    });

    assertSuccess(updateAck);
    const updatedState = await updateStatePromise;
    expect(updatedState.settings.allowNameChange).toBe(false);
    expect(updatedState.settings.revealPolicy).toBe("anyone");

    const storedRoom = await runtime?.roomStore.get(roomId);
    expect(storedRoom?.settings.allowSelfRoleSwitch).toBe(false);
    expect(storedRoom?.settings.allowSpectators).toBe(false);

    alice.disconnect();
    await waitForCondition(async () => {
      const room = await runtime?.roomStore.get(roomId);
      return room?.participants.get(ALICE_SESSION_ID)?.connected === false;
    }, "alice disconnect persistence");

    const aliceReconnected = await connectClient();
    const reconnectStatePromise = waitForEvent<PublicRoomState>(
      aliceReconnected,
      "room_state",
      "alice reconnect room_state"
    );
    const reconnectAck = await emitAck<JoinRoomOutput>(aliceReconnected, "join_room", {
      roomId,
      sessionId: ALICE_SESSION_ID,
      displayName: "Alice",
      requestedRole: "voter",
    });

    assertSuccess(reconnectAck);
    const reconnectState = await reconnectStatePromise;
    expect(reconnectState.settings.allowNameChange).toBe(false);
    expect(reconnectState.settings.allowSelfRoleSwitch).toBe(false);
    expect(reconnectState.settings.allowSpectators).toBe(false);
    expect(reconnectState.settings.deckChangePolicy).toBe("anyone");
  });

  it("cleans stale disconnected participants and expires empty rooms coherently", async () => {
    const alice = await connectClient();
    const createdStatePromise = waitForEvent<PublicRoomState>(alice, "room_state", "alice create room_state");
    const createAck = await emitAck<CreateRoomOutput>(alice, "create_room", {
      sessionId: ALICE_SESSION_ID,
      displayName: "Alice",
      requestedRole: "voter",
    });

    assertSuccess(createAck);
    await createdStatePromise;
    const { roomId } = createAck.data;

    const bob = await connectClient();
    const aliceJoinStatePromise = waitForEvent<PublicRoomState>(alice, "room_state", "alice join room_state");
    const bobJoinStatePromise = waitForEvent<PublicRoomState>(bob, "room_state", "bob join room_state");
    const joinAck = await emitAck<JoinRoomOutput>(bob, "join_room", {
      roomId,
      sessionId: BOB_SESSION_ID,
      displayName: "Bob",
      requestedRole: "voter",
    });

    assertSuccess(joinAck);
    await Promise.all([aliceJoinStatePromise, bobJoinStatePromise]);

    const bobVoteStatePromise = waitForEvent<PublicRoomState>(alice, "room_state", "bob vote room_state");
    const bobVoteAck = await emitAck(bob, "cast_vote", {
      roundRevision: joinAck.data.state.roundRevision,
      roomId,
      value: "8",
    });
    assertSuccess(bobVoteAck);
    await bobVoteStatePromise;

    const aliceDisconnectStatePromise = waitForEvent<PublicRoomState>(
      alice,
      "room_state",
      "alice sees bob disconnect"
    );
    bob.disconnect();
    await aliceDisconnectStatePromise;

    const roomBeforeCleanup = await runtime?.roomStore.get(roomId);
    assert.isDefined(roomBeforeCleanup);

    const bobParticipant = roomBeforeCleanup.participants.get(BOB_SESSION_ID);
    assert.isDefined(bobParticipant);

    roomBeforeCleanup.arcade.roundScores[bobParticipant.id] = 80;
    roomBeforeCleanup.arcade.sessionTotals[bobParticipant.id] = 120;
    bobParticipant.lastSeenAt = Date.now() - DISCONNECTED_PARTICIPANT_GRACE_MS - 1;
    await runtime?.roomStore.save(roomBeforeCleanup);
    await runtime?.runCleanupOnce();

    const roomAfterParticipantCleanup = await runtime?.roomStore.get(roomId);
    expect(roomAfterParticipantCleanup?.participants.has(BOB_SESSION_ID)).toBe(false);
    expect(roomAfterParticipantCleanup?.votes.has(bobParticipant.id)).toBe(false);
    expect(roomAfterParticipantCleanup?.arcade).toEqual({ roundScores: {}, sessionTotals: {} });

    alice.disconnect();
    await waitForCondition(async () => {
      const room = await runtime?.roomStore.get(roomId);
      return room?.participants.get(ALICE_SESSION_ID)?.connected === false;
    }, "alice disconnect persistence");

    const expiredRoom = await runtime?.roomStore.get(roomId);
    assert.isDefined(expiredRoom);

    const aliceParticipant = expiredRoom.participants.get(ALICE_SESSION_ID);
    assert.isDefined(aliceParticipant);

    aliceParticipant.lastSeenAt = Date.now() - DISCONNECTED_PARTICIPANT_GRACE_MS - 1;
    expiredRoom.expiresAt = Date.now() - 1;
    await runtime?.roomStore.save(expiredRoom);
    await runtime?.runCleanupOnce();

    expect(await runtime?.roomStore.get(roomId)).toBeUndefined();
  });
});
