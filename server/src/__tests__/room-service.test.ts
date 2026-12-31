import { describe, it, expect, beforeEach } from "vitest";
import { RoomService } from "../services/room-service.js";
import { InMemoryRoomStore, type RoomStore } from "../services/room-store.js";
import { serializeRoom } from "../transport/serializers.js";

let store: RoomStore;
let service: RoomService;

beforeEach(() => {
  store = new InMemoryRoomStore();
  service = new RoomService(store);
});

function getParticipantId(roomId: string, sessionId: string): string {
  const participantId = store.get(roomId)?.participants.get(sessionId)?.id;
  if (!participantId) {
    throw new Error(`Participant for session ${sessionId} not found`);
  }

  return participantId;
}

it("freezes the revealed vote set across departures and arrivals without freezing presence", () => {
  const created = service.createRoom("s1", "sock1", "Alice", "voter");
  if (!created.ok) throw new Error(created.error.message);
  const { room, participantId } = created.data;
  const joined = service.joinRoom(room.id, "s2", "sock2", "Bob", "voter");
  if (!joined.ok) throw new Error(joined.error.message);
  expect(service.castVote(room.id, "s1", "3").ok).toBe(true);
  expect(service.castVote(room.id, "s2", "8").ok).toBe(true);
  expect(service.revealVotes(room.id, "s1").ok).toBe(true);
  expect(service.leaveRoom(room.id, "s2").ok).toBe(true);
  expect(service.joinRoom(room.id, "s3", "sock3", "Cara", "voter").ok).toBe(true);
  const state = serializeRoom(room, "s3");
  expect(state.participants.map((p) => p.name)).toEqual(["Alice", "Cara"]);
  expect(state.votes).toEqual({ [participantId]: "3", [joined.data.participantId]: "8" });
  expect(state.stats).toEqual(state.sessionRounds[0].stats);
  expect(state.stats).toMatchObject({ consensus: false, totalVotes: 2 });
  expect(service.reopenVoting(room.id, "s1").ok).toBe(true);
  expect(serializeRoom(room, "s3")).toMatchObject({ votes: null, stats: null, sessionRounds: [] });
});

it("hands an unattended room to the first arrival and restores the returning moderator", () => {
  const created = service.createRoom("a", "one", "Alice", "voter");
  if (!created.ok) throw new Error(created.error.message);
  const { room, participantId } = created.data;
  expect(service.disconnectParticipant(room.id, "a", "one").ok).toBe(true);
  const joined = service.joinRoom(room.id, "b", "two", "Bob", "voter");
  if (!joined.ok) throw new Error(joined.error.message);
  expect(room.moderatorId).toBe(joined.data.participantId);
  expect(service.transferModerator(room.id, "b", participantId).ok).toBe(false);
  expect(service.nextRound(room.id, "b").ok).toBe(true);
  expect(service.joinRoom(room.id, "a", "three", "Alice", "voter").ok).toBe(true);
  expect(room.moderatorId).toBe(participantId);
  expect(room.previousModeratorId).toBeNull();
});

describe("RoomService.createRoom", () => {
  it("creates a room and assigns moderator", () => {
    const result = service.createRoom("session-1", "sock-1", "Alice", "voter");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const { room, participantId } = result.data;
    expect(room.moderatorId).toBe(participantId);
    expect(room.participants.size).toBe(1);
    expect(room.roundNumber).toBe(1);
    expect(room.revealed).toBe(false);
    expect(store.get(room.id)).toBe(room);
    expect(room.participants.get("session-1")?.id).toBe(participantId);
    expect(participantId).not.toBe("session-1");
  });

  it("rejects invalid name", () => {
    const result = service.createRoom("s1", "sock-1", "", "voter");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_NAME");
  });

  it("rejects invalid role", () => {
    const createRoom = service.createRoom as unknown as (
      sessionId: string,
      socketId: string,
      displayName: string,
      role: string
    ) => ReturnType<RoomService["createRoom"]>;
    const result = createRoom("s1", "sock-1", "Alice", "admin");
    expect(result.ok).toBe(false);
  });

  it("uses custom deck if provided", () => {
    const result = service.createRoom("s1", "sock-1", "Alice", "voter", {
      type: "custom",
      label: "My Deck",
      cards: ["S", "M", "L"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.deck.type).toBe("custom");
    expect(result.data.room.deck.cards).toEqual(["S", "M", "L"]);
  });
});

describe("RoomService.joinRoom", () => {
  it("adds new participant", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    expect(join.ok).toBe(true);
    if (!join.ok) return;
    expect(join.data.room.participants.size).toBe(2);
    expect(join.data.replacedSocketId).toBeNull();
    expect(join.data.room.participants.get("s2")?.id).toBe(join.data.participantId);
    expect(join.data.participantId).not.toBe("s2");
  });

  it("reconnects existing participant preserving vote", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const aliceParticipantId = create.data.participantId;

    // Cast a vote
    service.castVote(roomId, "s1", "5");

    // Rejoin with new socket
    const join = service.joinRoom(roomId, "s1", "sock-2", "Alice Updated", "voter");
    expect(join.ok).toBe(true);
    if (!join.ok) return;

    expect(join.data.room.participants.size).toBe(1);
    expect(join.data.replacedSocketId).toBe("sock-1");
    // Vote preserved
    expect(join.data.room.votes.get(aliceParticipantId)).toBe("5");
    // Name updated
    expect(join.data.room.participants.get("s1")!.name).toBe("Alice Updated");
    expect(join.data.participantId).toBe(aliceParticipantId);
  });

  it("rejects join to non-existent room", () => {
    const result = service.joinRoom("NONEXIST", "s1", "sock-1", "Alice", "voter");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("ROOM_NOT_FOUND");
  });

  it("assigns moderator if none exists", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const room = create.data.room;
    room.moderatorId = null;

    const join = service.joinRoom(room.id, "s2", "sock-2", "Bob", "voter");
    expect(join.ok).toBe(true);
    if (!join.ok) return;
    expect(join.data.room.moderatorId).toBe(join.data.participantId);
  });

  it("restores an admitted spectator with either requested role after admission closes", () => {
    const created = service.createRoom("host", "s", "Host", "voter");
    if (!created.ok) throw new Error(created.error.message);
    const room = created.data.room;
    const guest = service.joinRoom(room.id, "guest", "old", "Bob", "spectator");
    if (!guest.ok) throw new Error(guest.error.message);
    expect(service.updateSettings(room.id, "host", { allowSpectators: false }).ok).toBe(true);
    expect(service.disconnectParticipant(room.id, "guest", "old").ok).toBe(true);
    for (const role of ["spectator", "voter"] as const) {
      expect(service.joinRoom(room.id, "guest", role, "Bob", role).ok).toBe(true);
      expect(room.participants.get("guest")).toMatchObject({
        id: guest.data.participantId,
        role: "spectator",
        connected: true,
      });
      expect(service.castVote(room.id, "guest", "3").ok).toBe(false);
    }
    expect(service.joinRoom(room.id, "new", "new", "Carol", "spectator")).toMatchObject({
      ok: false,
      error: { code: "SPECTATORS_DISABLED" },
    });
  });

  it("rejects spectator when spectators disabled", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const room = create.data.room;
    room.settings.allowSpectators = false;

    const join = service.joinRoom(room.id, "s2", "sock-2", "Bob", "spectator");
    expect(join.ok).toBe(false);
    if (!join.ok) expect(join.error.code).toBe("SPECTATORS_DISABLED");
  });

  it("preserves existing name on reconnect when allowNameChange is false", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const room = create.data.room;
    room.settings.allowNameChange = false;

    // Reconnect with a different name
    const join = service.joinRoom(room.id, "s1", "sock-2", "New Name", "voter");
    expect(join.ok).toBe(true);
    if (!join.ok) return;
    // Name should still be "Alice" because allowNameChange is false
    expect(join.data.room.participants.get("s1")!.name).toBe("Alice");
  });

  it("updates name on reconnect when allowNameChange is true", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const room = create.data.room;
    room.settings.allowNameChange = true;

    const join = service.joinRoom(room.id, "s1", "sock-2", "New Name", "voter");
    expect(join.ok).toBe(true);
    if (!join.ok) return;
    expect(join.data.room.participants.get("s1")!.name).toBe("New Name");
  });
});

describe("RoomService.leaveRoom", () => {
  it("removes participant and their vote", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    service.castVote(roomId, "s2", "3");
    const bobParticipantId = getParticipantId(roomId, "s2");

    const leave = service.leaveRoom(roomId, "s2");
    expect(leave.ok).toBe(true);
    if (!leave.ok) return;
    expect(leave.data.room.participants.has("s2")).toBe(false);
    expect(leave.data.room.votes.has(bobParticipantId)).toBe(false);
  });

  it("reassigns moderator on leave", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) return;

    const leave = service.leaveRoom(roomId, "s1");
    expect(leave.ok).toBe(true);
    if (!leave.ok) return;
    expect(leave.data.room.moderatorId).toBe(join.data.participantId);
  });
});

describe("RoomService.disconnectParticipant", () => {
  it("marks participant disconnected but keeps record", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const result = service.disconnectParticipant(roomId, "s1", "sock-1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const p = result.data.room.participants.get("s1");
    expect(p).toBeDefined();
    expect(p!.connected).toBe(false);
    expect(p!.socketId).toBeNull();
  });

  it("auto-transfers moderator to next connected participant on disconnect", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const bobJoin = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!bobJoin.ok) return;
    const carolJoin = service.joinRoom(roomId, "s3", "sock-3", "Carol", "voter");
    if (!carolJoin.ok) return;

    // Alice is moderator, disconnects
    const result = service.disconnectParticipant(roomId, "s1", "sock-1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Moderator should transfer to Bob (next by join order)
    expect(result.data.room.moderatorId).toBe(bobJoin.data.participantId);
  });

  it("keeps moderator on disconnected participant if nobody else is connected", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const aliceParticipantId = create.data.participantId;

    // Only participant disconnects — no one to hand off to
    const result = service.disconnectParticipant(roomId, "s1", "sock-1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Stays with Alice (she'll get it back on reconnect)
    expect(result.data.room.moderatorId).toBe(aliceParticipantId);
  });

  it("new moderator can reveal after auto-transfer", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    service.castVote(roomId, "s2", "5");

    // Moderator disconnects
    service.disconnectParticipant(roomId, "s1", "sock-1");

    // Bob should now be able to reveal
    const reveal = service.revealVotes(roomId, "s2");
    expect(reveal.ok).toBe(true);
  });

  it("does not transfer moderator when a non-moderator disconnects", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");

    // Bob (non-moderator) disconnects
    const result = service.disconnectParticipant(roomId, "s2", "sock-2");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Alice stays moderator
    expect(result.data.room.moderatorId).toBe(create.data.participantId);
  });

  it("restores moderator on reconnect after auto-transfer", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const bobJoin = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!bobJoin.ok) return;
    const aliceParticipantId = create.data.participantId;

    // Alice disconnects → Bob becomes moderator
    service.disconnectParticipant(roomId, "s1", "sock-1");
    expect(store.get(roomId)!.moderatorId).toBe(bobJoin.data.participantId);

    // Alice reconnects → gets moderator back
    const rejoin = service.joinRoom(roomId, "s1", "sock-1b", "Alice", "voter");
    expect(rejoin.ok).toBe(true);
    if (!rejoin.ok) return;
    expect(rejoin.data.room.moderatorId).toBe(aliceParticipantId);
    expect(rejoin.data.room.previousModeratorId).toBeNull();
    expect(rejoin.data.participantId).toBe(aliceParticipantId);
  });

  it("does not restore moderator if manual transfer happened while away", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const bobJoin = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!bobJoin.ok) return;
    const carolJoin = service.joinRoom(roomId, "s3", "sock-3", "Carol", "voter");
    if (!carolJoin.ok) return;

    // Alice disconnects → Bob becomes moderator
    service.disconnectParticipant(roomId, "s1", "sock-1");
    expect(store.get(roomId)!.moderatorId).toBe(bobJoin.data.participantId);

    // Bob manually transfers to Carol (clears previousModeratorId)
    service.transferModerator(roomId, "s2", carolJoin.data.participantId);
    expect(store.get(roomId)!.moderatorId).toBe(carolJoin.data.participantId);

    // Alice reconnects → does NOT get moderator back
    const rejoin = service.joinRoom(roomId, "s1", "sock-1b", "Alice", "voter");
    expect(rejoin.ok).toBe(true);
    if (!rejoin.ok) return;
    expect(rejoin.data.room.moderatorId).toBe(carolJoin.data.participantId);
  });

  it("does not restore moderator if previous moderator left instead of reconnecting", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");

    // Alice disconnects → Bob becomes moderator
    service.disconnectParticipant(roomId, "s1", "sock-1");

    // Alice leaves entirely
    service.leaveRoom(roomId, "s1");

    // Bob stays moderator, previousModeratorId is cleared
    const room = store.get(roomId)!;
    expect(room.moderatorId).toBe(getParticipantId(roomId, "s2"));
    expect(room.previousModeratorId).toBeNull();
  });
});

describe("RoomService.castVote", () => {
  it("casts a valid vote", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const result = service.castVote(roomId, "s1", "5");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.votes.get(create.data.participantId)).toBe("5");
  });

  it("rejects vote not in deck", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const result = service.castVote(create.data.room.id, "s1", "999");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_VOTE");
  });

  it("rejects vote from spectator", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "spectator");
    if (!create.ok) return;
    const result = service.castVote(create.data.room.id, "s1", "5");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_ALLOWED");
  });

  it("rejects vote after reveal", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.castVote(roomId, "s1", "5");
    service.revealVotes(roomId, "s1");

    const result = service.castVote(roomId, "s1", "8");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("ALREADY_REVEALED");
  });

  it("rejects vote from disconnected participant", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.disconnectParticipant(roomId, "s1", "sock-1");

    const result = service.castVote(roomId, "s1", "5");
    expect(result.ok).toBe(false);
  });
});

describe("RoomService.clearVote", () => {
  it("clears a vote", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.castVote(roomId, "s1", "5");

    const result = service.clearVote(roomId, "s1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.votes.has(create.data.participantId)).toBe(false);
  });

  it("rejects clear after reveal", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.castVote(roomId, "s1", "5");
    service.revealVotes(roomId, "s1");

    const result = service.clearVote(roomId, "s1");
    expect(result.ok).toBe(false);
  });
});

describe("RoomService.revealVotes", () => {
  it("reveals votes", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const result = service.revealVotes(roomId, "s1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.revealed).toBe(true);
  });

  it("rejects double reveal", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.revealVotes(roomId, "s1");

    const result = service.revealVotes(roomId, "s1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("ALREADY_REVEALED");
  });

  it("rejects reveal from non-moderator when policy is moderator_only", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");

    const result = service.revealVotes(roomId, "s2");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_ALLOWED");
  });
});

describe("RoomService.resetRound", () => {
  it("clears votes and sets revealed=false", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.castVote(roomId, "s1", "5");
    service.revealVotes(roomId, "s1");

    const result = service.resetRound(roomId, "s1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.votes.size).toBe(0);
    expect(result.data.room.revealed).toBe(false);
    expect(result.data.room.roundNumber).toBe(1);
  });
});

describe("RoomService.reopenVoting", () => {
  it("returns a revealed round to voting while preserving hidden draft votes", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) return;
    service.castVote(roomId, "s1", "5");
    service.castVote(roomId, "s2", "8");
    service.revealVotes(roomId, "s1");

    const result = service.reopenVoting(roomId, "s1");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.revealed).toBe(false);
    expect(result.data.room.roundNumber).toBe(1);
    expect(result.data.room.votes.get(create.data.participantId)).toBe("5");
    expect(result.data.room.votes.get(join.data.participantId)).toBe("8");
    expect(result.data.room.sessionRounds).toHaveLength(0);
  });

  it("retains reset attempts and replaces only the latest attempt on re-open", () => {
    const create = service.createRoom("a", "sock", "Ada", "voter");
    if (!create.ok) throw new Error(create.error.message);
    const room = create.data.room;
    function reveal(value: string) {
      expect(service.castVote(room.id, "a", value).ok).toBe(true);
      expect(service.revealVotes(room.id, "a").ok).toBe(true);
    }
    reveal("3");
    expect(service.resetRound(room.id, "a").ok).toBe(true);
    reveal("5");
    expect(service.reopenVoting(room.id, "a").ok).toBe(true);
    expect(room.sessionRounds).toHaveLength(1);
    reveal("8");
    expect(service.nextRound(room.id, "a").ok).toBe(true);
    reveal("1");
    expect(room.sessionRounds.map((s) => [s.roundNumber, s.attemptNumber, s.stats.arithmeticMean])).toEqual([
      [1, 1, 3],
      [1, 2, 8],
      [2, 1, 1],
    ]);
  });

  it("replaces the reopened session snapshot when the round is revealed again", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) return;
    service.castVote(roomId, "s1", "5");
    service.castVote(roomId, "s2", "8");
    service.revealVotes(roomId, "s1");
    service.reopenVoting(roomId, "s1");
    service.castVote(roomId, "s2", "5");

    const reveal = service.revealVotes(roomId, "s1");

    expect(reveal.ok).toBe(true);
    if (!reveal.ok) return;
    expect(reveal.data.room.sessionRounds).toHaveLength(1);
    expect(reveal.data.room.sessionRounds[0].participants.map((participant) => participant.vote)).toEqual([
      "5",
      "5",
    ]);
  });

  it("rejects re-open before reveal and follows the reset policy", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");

    const beforeReveal = service.reopenVoting(roomId, "s1");
    expect(beforeReveal.ok).toBe(false);
    if (!beforeReveal.ok) expect(beforeReveal.error.code).toBe("NOT_REVEALED");

    service.revealVotes(roomId, "s1");
    const blocked = service.reopenVoting(roomId, "s2");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.code).toBe("NOT_ALLOWED");
  });
});

describe("RoomService.nextRound", () => {
  it("clears votes, sets revealed=false, increments roundNumber", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.castVote(roomId, "s1", "5");
    service.revealVotes(roomId, "s1");

    const result = service.nextRound(roomId, "s1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.votes.size).toBe(0);
    expect(result.data.room.revealed).toBe(false);
    expect(result.data.room.roundNumber).toBe(2);
  });

  it("clears the current story label for manually advanced rounds", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.updateStoryLabel(roomId, "s1", "Checkout total");

    const result = service.nextRound(roomId, "s1");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.roundNumber).toBe(2);
    expect(result.data.room.currentStoryLabel).toBeNull();
  });
});

describe("RoomService story agenda", () => {
  it("lets the moderator set the current story label and include it in the reveal snapshot", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.castVote(roomId, "s1", "5");

    const updated = service.updateStoryLabel(roomId, "s1", "  Checkout   total  ");
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.room.currentStoryLabel).toBe("Checkout total");

    const reveal = service.revealVotes(roomId, "s1");
    expect(reveal.ok).toBe(true);
    if (!reveal.ok) return;
    expect(reveal.data.room.sessionRounds[0]?.storyLabel).toBe("Checkout total");
  });

  it("lets the moderator add, reorder, remove, and start queued stories", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const added = service.addStoryAgendaItems(roomId, "s1", [
      "Checkout total",
      "Discount code",
      "Guest checkout",
    ]);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.data.room.storyQueue.map((item) => item.label)).toEqual([
      "Checkout total",
      "Discount code",
      "Guest checkout",
    ]);

    const guestCheckoutId = added.data.room.storyQueue[2]?.id;
    if (!guestCheckoutId) return;
    const moved = service.moveStoryAgendaItem(roomId, "s1", guestCheckoutId, "up");
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.data.room.storyQueue.map((item) => item.label)).toEqual([
      "Checkout total",
      "Guest checkout",
      "Discount code",
    ]);

    const discountId = moved.data.room.storyQueue[2]?.id;
    if (!discountId) return;
    const removed = service.removeStoryAgendaItem(roomId, "s1", discountId);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.data.room.storyQueue.map((item) => item.label)).toEqual([
      "Checkout total",
      "Guest checkout",
    ]);

    service.castVote(roomId, "s1", "8");
    const started = service.startNextStory(roomId, "s1", removed.data.room.storyQueue[0].id);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.data.room.roundNumber).toBe(2);
    expect(started.data.room.revealed).toBe(false);
    expect(started.data.room.votes.size).toBe(0);
    expect(started.data.room.currentStoryLabel).toBe("Checkout total");
    expect(started.data.room.storyQueue.map((item) => item.label)).toEqual(["Guest checkout"]);
  });

  it("rejects agenda changes from non-moderators", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");

    const updated = service.updateStoryLabel(roomId, "s2", "Checkout");
    expect(updated.ok).toBe(false);
    if (!updated.ok) expect(updated.error.code).toBe("NOT_ALLOWED");

    const added = service.addStoryAgendaItems(roomId, "s2", ["Checkout"]);
    expect(added.ok).toBe(false);
    if (!added.ok) expect(added.error.code).toBe("NOT_ALLOWED");
  });

  it("validates agenda labels and empty start-next-story requests", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const tooLong = service.updateStoryLabel(roomId, "s1", "x".repeat(121));
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.error.code).toBe("INVALID_STORY");

    const emptyStart = service.startNextStory(roomId, "s1", "missing");
    expect(emptyStart.ok).toBe(false);
    if (!emptyStart.ok) expect(emptyStart.error.code).toBe("INVALID_STORY");
  });
});

it("rejects a changed agenda head, duplicate advances and votes from an obsolete view", () => {
  const created = service.createRoom("a", "s", "Alice", "voter");
  if (!created.ok) throw new Error(created.error.message);
  const { room } = created.data;
  const id = room.id;
  expect(service.addStoryAgendaItems(id, "a", ["One", "Two"]).ok).toBe(true);
  const [first, second] = room.storyQueue;
  const input = { roomId: id, roundRevision: room.roundRevision };
  const advance = () =>
    service.runForRound(input, "a", "s", (current) => current.startNextStory(id, "a", first.id));
  const stale = { ok: false, error: { code: "STALE_ROUND" } };
  expect(service.moveStoryAgendaItem(id, "a", second.id, "up").ok).toBe(true);
  expect(advance()).toMatchObject(stale);
  expect(service.moveStoryAgendaItem(id, "a", first.id, "up").ok).toBe(true);
  expect(advance().ok).toBe(true);
  expect(advance()).toMatchObject(stale);
  expect(room.currentStoryLabel).toBe("One");
  expect(room.storyQueue).toEqual([second]);
  const vote = (current: RoomService) => current.castVote(id, "a", "5");
  expect(service.runForRound(input, "a", "s", vote)).toMatchObject(stale);
  const sameRound = { roomId: id, roundRevision: room.roundRevision };
  expect(service.resetRound(id, "a").ok).toBe(true);
  expect(service.runForRound(sameRound, "a", "s", vote)).toMatchObject(stale);
  expect(room.votes.size).toBe(0);
});

describe("RoomService.transferModerator", () => {
  it("allows the moderator to transfer host to another participant", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) return;

    const result = service.transferModerator(roomId, "s1", join.data.participantId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.room.moderatorId).toBe(join.data.participantId);
  });

  it("reflects the new moderator in serialized room state", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) return;

    const result = service.transferModerator(roomId, "s1", join.data.participantId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const previousModeratorState = serializeRoom(result.data.room, "s1");
    const newModeratorState = serializeRoom(result.data.room, "s2");

    expect(
      previousModeratorState.participants.find((participant) => participant.id === create.data.participantId)
        ?.isModerator
    ).toBe(false);
    expect(
      newModeratorState.participants.find((participant) => participant.id === join.data.participantId)
        ?.isModerator
    ).toBe(true);
  });

  it("rejects transfer from a non-moderator", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) return;

    const result = service.transferModerator(roomId, "s2", create.data.participantId);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_ALLOWED");
  });

  it("rejects transfer to self", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;

    const result = service.transferModerator(create.data.room.id, "s1", create.data.participantId);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_ALLOWED");
  });

  it("rejects transfer to a missing participant", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;

    const result = service.transferModerator(create.data.room.id, "s1", "missing");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("PARTICIPANT_NOT_FOUND");
  });

  it("rejects transfer to a disconnected participant and keeps the current moderator", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) throw new Error(create.error.message);
    const roomId = create.data.room.id;
    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) throw new Error(join.error.message);
    expect(service.disconnectParticipant(roomId, "s2", "sock-2").ok).toBe(true);
    const result = service.transferModerator(roomId, "s1", join.data.participantId);
    expect(result).toMatchObject({ ok: false, error: { code: "NOT_ALLOWED" } });
    expect(create.data.room.moderatorId).toBe(create.data.participantId);
  });

  it("moves moderator-only permissions immediately", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) return;

    const transfer = service.transferModerator(roomId, "s1", join.data.participantId);
    expect(transfer.ok).toBe(true);
    if (!transfer.ok) return;

    const previousModeratorReveal = service.revealVotes(roomId, "s1");
    expect(previousModeratorReveal.ok).toBe(false);
    if (!previousModeratorReveal.ok) {
      expect(previousModeratorReveal.error.code).toBe("NOT_ALLOWED");
    }

    const newModeratorReveal = service.revealVotes(roomId, "s2");
    expect(newModeratorReveal.ok).toBe(true);
  });
});

describe("RoomService.changeName", () => {
  it("changes participant name", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;

    const result = service.changeName(create.data.room.id, "s1", "  Alice B  ");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.participants.get("s1")!.name).toBe("Alice B");
  });

  it("rejects when name change disabled", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    create.data.room.settings.allowNameChange = false;

    const result = service.changeName(create.data.room.id, "s1", "New Name");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NAME_CHANGE_DISABLED");
  });
});

describe("RoomService.changeRole", () => {
  it("changes role and removes vote when switching to spectator", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.castVote(roomId, "s1", "5");

    const result = service.changeRole(roomId, "s1", "spectator");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.participants.get("s1")!.role).toBe("spectator");
    expect(result.data.room.votes.has(create.data.participantId)).toBe(false);
  });

  it("rejects switching to spectator when spectators are disabled", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    create.data.room.settings.allowSpectators = false;

    const result = service.changeRole(create.data.room.id, "s1", "spectator");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("SPECTATORS_DISABLED");
  });
});

describe("RoomService.changeDeck", () => {
  it("changes deck and clears votes", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.castVote(roomId, "s1", "5");

    const result = service.changeDeck(roomId, "s1", { type: "tshirt" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.deck.type).toBe("tshirt");
    expect(result.data.room.votes.size).toBe(0);
    expect(result.data.room.revealed).toBe(false);
  });
});

describe("RoomService.updateSettings", () => {
  it("updates surfaced room settings without corrupting current room state", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    const spectatorJoin = service.joinRoom(roomId, "s2", "sock-2", "Bob", "spectator");
    if (!spectatorJoin.ok) return;
    service.castVote(roomId, "s1", "5");

    const result = service.updateSettings(roomId, "s1", {
      revealPolicy: "anyone",
      resetPolicy: "anyone",
      deckChangePolicy: "anyone",
      allowNameChange: false,
      allowSelfRoleSwitch: false,
      allowSpectators: false,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.room.settings.revealPolicy).toBe("anyone");
    expect(result.data.room.settings.resetPolicy).toBe("anyone");
    expect(result.data.room.settings.deckChangePolicy).toBe("anyone");
    expect(result.data.room.settings.allowNameChange).toBe(false);
    expect(result.data.room.settings.allowSelfRoleSwitch).toBe(false);
    expect(result.data.room.settings.allowSpectators).toBe(false);
    expect(result.data.room.participants.get("s2")?.role).toBe("spectator");
    expect(result.data.room.votes.get(create.data.participantId)).toBe("5");
    expect(result.data.room.revealed).toBe(false);
  });

  it("serializes the current settings for reconnecting and newly joined clients", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const updated = service.updateSettings(roomId, "s1", {
      revealPolicy: "anyone",
      resetPolicy: "anyone",
      deckChangePolicy: "anyone",
      allowNameChange: false,
      allowSelfRoleSwitch: false,
      allowSpectators: false,
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    service.disconnectParticipant(roomId, "s1", "sock-1");
    const reconnect = service.joinRoom(roomId, "s1", "sock-2", "Alice", "voter");
    expect(reconnect.ok).toBe(true);
    if (!reconnect.ok) return;

    const reconnectedState = serializeRoom(reconnect.data.room, "s1");
    expect(reconnectedState.settings).toEqual({
      ...reconnect.data.room.settings,
    });

    const join = service.joinRoom(roomId, "s2", "sock-3", "Bob", "voter");
    expect(join.ok).toBe(true);
    if (!join.ok) return;

    const joinedState = serializeRoom(join.data.room, "s2");
    expect(joinedState.settings).toEqual({
      ...join.data.room.settings,
    });
  });

  it("rejects from non-moderator", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    service.joinRoom(create.data.room.id, "s2", "sock-2", "Bob", "voter");

    const result = service.updateSettings(create.data.room.id, "s2", { autoReveal: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_ALLOWED");
  });
});

describe("RoomService.allConnectedVotersVoted", () => {
  it("returns true when all connected voters voted", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const room = create.data.room;
    service.castVote(room.id, "s1", "5");

    expect(service.allConnectedVotersVoted(room)).toBe(true);
  });

  it("returns false when some voters haven't voted", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    service.castVote(roomId, "s1", "5");

    const room = store.get(roomId)!;
    expect(service.allConnectedVotersVoted(room)).toBe(false);
  });

  it("ignores spectators", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "spectator");
    service.castVote(roomId, "s1", "5");

    const room = store.get(roomId)!;
    expect(service.allConnectedVotersVoted(room)).toBe(true);
  });
});

describe("RoomService timer controls", () => {
  it("allows the moderator to start, pause, and reset the timer", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const started = service.startTimer(roomId, "s1");
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.data.room.timer.running).toBe(true);
    expect(started.data.room.timer.endsAt).not.toBeNull();

    const paused = service.pauseTimer(roomId, "s1");
    expect(paused.ok).toBe(true);
    if (!paused.ok) return;
    expect(paused.data.room.timer.running).toBe(false);
    expect(paused.data.room.timer.endsAt).toBeNull();

    const reset = service.resetTimer(roomId, "s1");
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;
    expect(reset.data.room.timer.remainingSeconds).toBe(reset.data.room.timer.durationSeconds);
    expect(reset.data.room.timer.completedAt).toBeNull();
  });

  it("rejects timer control actions from non-moderators", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");

    const started = service.startTimer(roomId, "s2");
    expect(started.ok).toBe(false);
    if (!started.ok) {
      expect(started.error.code).toBe("NOT_ALLOWED");
    }
  });

  it("updates timer duration and serializes it in room state", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const updated = service.setTimerDuration(roomId, "s1", 120);
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    const state = serializeRoom(updated.data.room, "s1");
    expect(state.timer.durationSeconds).toBe(120);
    expect(state.timer.remainingSeconds).toBe(120);
    expect(state.timer.running).toBe(false);
  });

  it("leaves a paused countdown alone when the same duration is submitted", () => {
    const created = service.createRoom("a", "socket", "Ada", "voter");
    if (!created.ok) throw new Error(created.error.message);
    const room = created.data.room;
    expect(room.timer.durationSeconds).toBe(10);
    room.timer.remainingSeconds = 8;
    expect(service.setTimerDuration(room.id, "a", 10).ok).toBe(true);
    expect(room.timer.remainingSeconds).toBe(8);
    expect(service.setTimerDuration(room.id, "a", 15).ok).toBe(true);
    expect(room.timer.remainingSeconds).toBe(15);
  });

  it("accepts the 10 second timer preset", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const updated = service.setTimerDuration(roomId, "s1", 10);
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    expect(updated.data.room.timer.durationSeconds).toBe(10);
    expect(updated.data.room.timer.remainingSeconds).toBe(10);
  });

  function timedRoom() {
    const created = service.createRoom("s1", "sock", "Alice", "voter");
    if (!created.ok) throw new Error(created.error.message);
    const { room } = created.data;
    expect(service.startTimer(room.id, "s1").ok).toBe(true);
    const { endsAt } = room.timer;
    if (endsAt === null) throw new Error("Missing deadline");
    return { room, endsAt, revision: room.roundRevision };
  }

  it("completes exactly once for the current deadline", () => {
    const { room, endsAt, revision } = timedRoom();
    expect(service.completeTimer(room.id, revision, endsAt + 1).ok).toBe(false);
    expect(room.revealed).toBe(false);
    expect(service.completeTimer(room.id, revision, endsAt).ok).toBe(true);
    expect(room.timer).toMatchObject({ running: false, remainingSeconds: 0, endsAt: null });
    expect(room.timer.completedAt).not.toBeNull();
    expect(room.revealed).toBe(true);
    expect(service.completeTimer(room.id, revision, endsAt).ok).toBe(false);
    expect(room.sessionRounds).toHaveLength(1);
  });

  it.each(["advance", "story", "reopen", "reset"])("rejects an obsolete timer after %s", (action) => {
    const { room, endsAt, revision } = timedRoom();
    const id = room.id;
    expect(service.castVote(id, "s1", "5").ok).toBe(true);
    expect(service.revealVotes(id, "s1").ok).toBe(true);
    expect(room.timer.running).toBe(false);
    expect(service.completeTimer(id, revision, endsAt).ok).toBe(false);
    expect(room.sessionRounds).toHaveLength(1);
    if (action === "advance") expect(service.nextRound(id, "s1").ok).toBe(true);
    if (action === "story") {
      expect(service.addStoryAgendaItems(id, "s1", ["New story"]).ok).toBe(true);
      expect(service.startNextStory(id, "s1", room.storyQueue[0].id).ok).toBe(true);
    }
    if (action === "reopen") expect(service.reopenVoting(id, "s1").ok).toBe(true);
    if (action === "reset") expect(service.resetRound(id, "s1").ok).toBe(true);
    expect(room.timer).toMatchObject({
      running: false,
      endsAt: null,
      remainingSeconds: room.timer.durationSeconds,
    });
    expect(service.startTimer(id, "s1").ok).toBe(true);
    expect(service.completeTimer(id, revision, endsAt).ok).toBe(false);
    expect(room.timer.running).toBe(true);
    expect(room.revealed).toBe(false);
  });

  it("ignores an old auto-reveal job even if all voters have voted again", () => {
    const { room, revision } = timedRoom();
    expect(service.updateSettings(room.id, "s1", { autoReveal: true }).ok).toBe(true);
    expect(service.resetRound(room.id, "s1").ok).toBe(true);
    expect(service.castVote(room.id, "s1", "3").ok).toBe(true);
    expect(service.autoRevealIfReady(room.id, revision)).toMatchObject({
      ok: true,
      data: { changed: false },
    });
    expect(room.revealed).toBe(false);
    expect(service.autoRevealIfReady(room.id, room.roundRevision)).toMatchObject({
      ok: true,
      data: { changed: true },
    });
    expect(room.revealed).toBe(true);
  });

  it("rate-limits honk and keeps it moderator-only", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");

    const first = service.honkTimer(roomId, "s1");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data.room.timer.lastHonkAt).not.toBeNull();
    expect(first.data.room.timer.honkAvailableAt).not.toBeNull();

    const cooldown = service.honkTimer(roomId, "s1");
    expect(cooldown.ok).toBe(false);
    if (!cooldown.ok) {
      expect(cooldown.error.code).toBe("NOT_ALLOWED");
    }

    const nonModerator = service.honkTimer(roomId, "s2");
    expect(nonModerator.ok).toBe(false);
    if (!nonModerator.ok) {
      expect(nonModerator.error.code).toBe("NOT_ALLOWED");
    }
  });

  it("records a per-participant lastHonkAt on success (F-10 per-sender cooldown)", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const before = store.get(roomId)?.participants.get("s1");
    expect(before?.lastHonkAt).toBeUndefined();

    const first = service.honkTimer(roomId, "s1");
    expect(first.ok).toBe(true);

    const after = store.get(roomId)?.participants.get("s1");
    expect(typeof after?.lastHonkAt).toBe("number");
  });

  it("per-participant cooldown rejects a re-honk even if room-level cooldown is cleared", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const first = service.honkTimer(roomId, "s1");
    expect(first.ok).toBe(true);

    // Simulate the room-level gate having expired (e.g. if that window were
    // ever shortened or removed). The per-participant gate must still hold.
    const room = store.get(roomId)!;
    room.timer.honkAvailableAt = null;

    const second = service.honkTimer(roomId, "s1");
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe("NOT_ALLOWED");
  });

  it("one participant's cooldown does not block a different eligible honker", () => {
    // Alice creates the room, Bob joins. Alice honks, then transfers host to
    // Bob. Clear the room-level cooldown so only the per-participant gate is
    // in play. Bob (never honked) must be allowed to honk.
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) return;
    const roomId = create.data.room.id;

    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    expect(join.ok).toBe(true);
    if (!join.ok) return;
    const bobId = join.data.participantId;

    const aliceHonk = service.honkTimer(roomId, "s1");
    expect(aliceHonk.ok).toBe(true);

    const transfer = service.transferModerator(roomId, "s1", bobId);
    expect(transfer.ok).toBe(true);

    // Clear the room-level gate to isolate the per-participant logic.
    const room = store.get(roomId)!;
    room.timer.honkAvailableAt = null;

    const bobHonk = service.honkTimer(roomId, "s2");
    expect(bobHonk.ok).toBe(true);
    if (!bobHonk.ok) return;

    const bob = store.get(roomId)?.participants.get("s2");
    expect(typeof bob?.lastHonkAt).toBe("number");
  });
});

describe("RoomService.createRoom — resource caps", () => {
  it("rejects creation above the per-session moderator cap", () => {
    const sessionId = "session-spam";
    // MAX_ROOMS_MODERATED_PER_SESSION defaults to 5; create that many.
    for (let i = 0; i < 5; i++) {
      const res = service.createRoom(sessionId, `sock-${i}`, "Alice", "voter");
      expect(res.ok).toBe(true);
    }
    const overflow = service.createRoom(sessionId, "sock-overflow", "Alice", "voter");
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.error.code).toBe("TOO_MANY_ROOMS");
    }
  });

  it("different sessions do not share the per-session moderator cap", () => {
    // Fill session A up to the cap.
    for (let i = 0; i < 5; i++) {
      const res = service.createRoom("session-A", `sock-A-${i}`, "Alice", "voter");
      expect(res.ok).toBe(true);
    }
    // Session B should still be able to create rooms.
    const res = service.createRoom("session-B", "sock-B", "Bob", "voter");
    expect(res.ok).toBe(true);
  });

  it("frees a slot when a session loses moderator status via transfer", () => {
    const sessionId = "session-transfer";
    for (let i = 0; i < 5; i++) {
      const res = service.createRoom(sessionId, `sock-${i}`, "Alice", "voter");
      expect(res.ok).toBe(true);
    }
    // Overflow attempt blocked.
    const blocked = service.createRoom(sessionId, "sock-blocked", "Alice", "voter");
    expect(blocked.ok).toBe(false);

    // Bring a second participant in and transfer moderator in one of the rooms.
    const rooms = store.list();
    const targetRoom = rooms[0];
    const join = service.joinRoom(targetRoom.id, "session-target", "sock-t", "Bob", "voter");
    if (!join.ok) throw new Error("join failed");
    const transfer = service.transferModerator(targetRoom.id, sessionId, join.data.participantId);
    expect(transfer.ok).toBe(true);

    // Now the spam session moderates only 4 rooms; a 6th create succeeds.
    const afterTransfer = service.createRoom(sessionId, "sock-after", "Alice", "voter");
    expect(afterTransfer.ok).toBe(true);
  });
});

describe("RoomService — hasBeenActive / empty-room short TTL", () => {
  it("starts false on newly-created rooms", () => {
    const create = service.createRoom("s-solo", "sock-solo", "Alice", "voter");
    if (!create.ok) throw new Error("create failed");
    expect(create.data.room.hasBeenActive).toBe(false);
  });

  it("is flipped true when a second participant joins", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) throw new Error("create failed");
    const join = service.joinRoom(create.data.room.id, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) throw new Error("join failed");
    expect(store.get(create.data.room.id)?.hasBeenActive).toBe(true);
  });

  it("is flipped true when a vote is cast", () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) throw new Error("create failed");
    const vote = service.castVote(create.data.room.id, "s1", "3");
    expect(vote.ok).toBe(true);
    expect(store.get(create.data.room.id)?.hasBeenActive).toBe(true);
  });

  it("uses the shorter empty-room TTL when the last participant disconnects from a never-active room", async () => {
    const create = service.createRoom("s-abandon", "sock-abandon", "Alice", "voter");
    if (!create.ok) throw new Error("create failed");
    const roomId = create.data.room.id;

    const disconnect = service.disconnectParticipant(roomId, "s-abandon", "sock-abandon");
    expect(disconnect.ok).toBe(true);

    const room = store.get(roomId);
    if (!room) throw new Error("room gone too early");
    const { EMPTY_ROOM_TTL_MS, ROOM_TTL_MS } = await import("../config.js");
    // expiresAt is now + EMPTY_ROOM_TTL_MS — i.e. well below the full ROOM_TTL_MS.
    expect(room.expiresAt - Date.now()).toBeLessThanOrEqual(EMPTY_ROOM_TTL_MS + 50);
    expect(room.expiresAt - Date.now()).toBeLessThan(ROOM_TTL_MS);
  });

  it("keeps the full ROOM_TTL_MS on disconnect when the room has had real activity", async () => {
    const create = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!create.ok) throw new Error("create failed");
    const roomId = create.data.room.id;

    // Real activity: another participant joins.
    const join = service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    if (!join.ok) throw new Error("join failed");
    // Both leave.
    service.disconnectParticipant(roomId, "s1", "sock-1");
    const lastDisconnect = service.disconnectParticipant(roomId, "s2", "sock-2");
    expect(lastDisconnect.ok).toBe(true);

    const room = store.get(roomId);
    if (!room) throw new Error("room missing");
    const { ROOM_TTL_MS, EMPTY_ROOM_TTL_MS } = await import("../config.js");
    // Expires under ROOM_TTL_MS, not the empty-room TTL.
    const remaining = room.expiresAt - Date.now();
    expect(remaining).toBeGreaterThan(EMPTY_ROOM_TTL_MS);
    expect(remaining).toBeLessThanOrEqual(ROOM_TTL_MS + 50);
  });
});

describe("RoomService.submitArcadeScore", () => {
  function setup() {
    const created = service.createRoom("s1", "sock-1", "Alice", "voter");
    if (!created.ok) throw new Error("room not created");
    const roomId = created.data.room.id;
    service.joinRoom(roomId, "s2", "sock-2", "Bob", "voter");
    return { roomId, alice: getParticipantId(roomId, "s1"), bob: getParticipantId(roomId, "s2") };
  }

  it("records a score for the current round and shows it to the room", () => {
    const { roomId, alice } = setup();

    const result = service.submitArcadeScore(roomId, "s1", 1, 120);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(serializeRoom(result.data.room, "s2").arcade.roundScores).toEqual({ [alice]: 120 });
  });

  it("keeps each participant's best score for the round", () => {
    const { roomId, alice } = setup();

    service.submitArcadeScore(roomId, "s1", 1, 120);
    service.submitArcadeScore(roomId, "s1", 1, 80);
    service.submitArcadeScore(roomId, "s1", 1, 200);

    expect(store.get(roomId)?.arcade.roundScores[alice]).toBe(200);
  });

  it("still accepts a score after votes are revealed", () => {
    const { roomId, alice } = setup();
    service.revealVotes(roomId, "s1");

    expect(service.submitArcadeScore(roomId, "s1", 1, 50).ok).toBe(true);
    expect(store.get(roomId)?.arcade.roundScores[alice]).toBe(50);
  });

  it("rejects a score for any round but the current one", () => {
    const { roomId } = setup();
    service.revealVotes(roomId, "s1");
    service.nextRound(roomId, "s1");

    const stale = service.submitArcadeScore(roomId, "s2", 1, 500);
    const future = service.submitArcadeScore(roomId, "s2", 3, 500);

    expect(stale.ok).toBe(false);
    expect(future.ok).toBe(false);
    if (!stale.ok) expect(stale.error.code).toBe("NOT_ALLOWED");
    expect(store.get(roomId)?.arcade.roundScores).toEqual({});
  });

  it("rejects an out-of-range score", () => {
    const { roomId } = setup();

    expect(service.submitArcadeScore(roomId, "s1", 1, 1_000_000).ok).toBe(false);
    expect(service.submitArcadeScore(roomId, "s1", 1, -5).ok).toBe(false);
    expect(store.get(roomId)?.arcade.roundScores).toEqual({});
  });

  it("rejects a score from someone who is not in the room", () => {
    const { roomId } = setup();

    const result = service.submitArcadeScore(roomId, "stranger", 1, 100);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("PARTICIPANT_NOT_FOUND");
  });

  it("banks round scores into session totals when the round advances", () => {
    const { roomId, alice, bob } = setup();
    service.submitArcadeScore(roomId, "s1", 1, 100);
    service.submitArcadeScore(roomId, "s2", 1, 40);
    service.revealVotes(roomId, "s1");
    service.nextRound(roomId, "s1");
    service.submitArcadeScore(roomId, "s1", 2, 30);
    service.revealVotes(roomId, "s1");
    service.nextRound(roomId, "s1");

    expect(store.get(roomId)?.arcade).toEqual({
      roundScores: {},
      sessionTotals: { [alice]: 130, [bob]: 40 },
    });
  });

  it("keeps round scores when the same round is reset for a re-vote", () => {
    const { roomId, alice } = setup();
    service.submitArcadeScore(roomId, "s1", 1, 100);
    service.revealVotes(roomId, "s1");
    service.resetRound(roomId, "s1");

    expect(store.get(roomId)?.arcade.roundScores).toEqual({ [alice]: 100 });
  });

  it("drops a participant's scores when they leave", () => {
    const { roomId, alice } = setup();
    service.submitArcadeScore(roomId, "s1", 1, 100);
    service.submitArcadeScore(roomId, "s2", 1, 70);
    service.revealVotes(roomId, "s1");
    service.nextRound(roomId, "s1");
    service.submitArcadeScore(roomId, "s2", 2, 10);

    service.leaveRoom(roomId, "s2");

    expect(store.get(roomId)?.arcade).toEqual({ roundScores: {}, sessionTotals: { [alice]: 100 } });
  });

  it("does not change votes, reveal state, or the room's expiry", () => {
    const { roomId } = setup();
    service.castVote(roomId, "s1", "5");
    const before = store.get(roomId);
    const snapshot = {
      votes: new Map(before?.votes),
      revealed: before?.revealed,
      expiresAt: before?.expiresAt,
    };

    service.submitArcadeScore(roomId, "s2", 1, 100);

    const after = store.get(roomId);
    expect(after?.votes).toEqual(snapshot.votes);
    expect(after?.revealed).toBe(snapshot.revealed);
    expect(after?.expiresAt).toBe(snapshot.expiresAt);
  });
});
