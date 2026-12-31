import { describe, expect, it, vi } from "vitest";
import type { Server, Socket } from "socket.io";
import type { RoomStateEvent } from "@yasp/shared";
import { RoomService } from "../services/room-service.js";
import { InMemoryRoomStore } from "../services/room-store.js";
import { serializeRoom } from "../transport/serializers.js";
import { beginRoomUpdates, publishRoomUpdates } from "../transport/room-updates.js";
import { assertSuccess } from "./assert-success.js";

function setup(size: number) {
  const service = new RoomService(new InMemoryRoomStore());
  const created = service.createRoom("session-0", "sock-0", "Player 0", "voter");
  assertSuccess(created);
  const { room } = created.data;
  const sockets = new Map<string, Socket>();
  const clients = Array.from({ length: size }, (_, i) => {
    const session = "session-" + i;
    const id = "sock-" + i;
    if (i) assertSuccess(service.joinRoom(room.id, session, id, "Player " + i, "voter"));
    const emit = vi.fn<(event: string, data: RoomStateEvent) => void>();
    const socket = { emit, rooms: new Set([room.id]) } as unknown as Socket;
    sockets.set(id, socket);
    beginRoomUpdates(socket, serializeRoom(room, session), true);
    return { session, socket, emit };
  });
  const broadcast = () => publishRoomUpdates({ sockets: { sockets } } as unknown as Server, room);
  function receive() {
    broadcast();
    return clients.map(({ emit }) => {
      expect(emit).toHaveBeenCalledTimes(1);
      const [event, state] = emit.mock.calls[0];
      expect(event).toBe("room_state");
      emit.mockClear();
      return state;
    });
  }
  return { clients, room, service, receive, broadcast };
}

describe("room_state delivery", () => {
  it("keeps a ten-voter ballot independent of 20 and 100 completed rounds", () => {
    const { room, service, clients, receive } = setup(10);
    const bytes = (data: RoomStateEvent) => Buffer.byteLength(JSON.stringify(data));
    let initial = 0;
    for (let completed = 0; completed <= 100; completed++) {
      for (const { session } of clients) assertSuccess(service.castVote(room.id, session, "5"));
      const votes = receive();
      const size = bytes(votes[0]);
      if (!completed) initial = size;
      if ([0, 20, 100].includes(completed)) {
        const full = bytes(serializeRoom(room, clients[0].session));
        console.info({ completed, voteBytes: size, fullBytes: full });
        if (completed) expect(size).toBeLessThan(full / 10);
      }
      // Only the decimal widths of round and revision counters grow.
      expect(size).toBeLessThanOrEqual(initial + 10);
      for (const state of votes) expect(state).not.toHaveProperty("sessionRounds");
      if (completed === 100) break;
      assertSuccess(service.revealVotes(room.id, clients[0].session));
      const revealed = receive();
      expect(revealed[0].sessionRounds).toHaveLength(completed + 1);
      assertSuccess(service.nextRound(room.id, clients[0].session));
    }
  });

  it("drops a delayed store read after the socket leaves", () => {
    const { clients, room, broadcast } = setup(1);
    const [client] = clients;
    client.socket.rooms.delete(room.id);
    broadcast();
    expect(client.emit).not.toHaveBeenCalled();
  });

  it("isolates votes and session identifiers, including mixed-version and reconnecting clients", () => {
    const { room, clients, service, receive } = setup(2);
    const [alice, bob] = clients;
    beginRoomUpdates(bob.socket, serializeRoom(room, bob.session), undefined);
    assertSuccess(service.castVote(room.id, alice.session, "8"));
    assertSuccess(service.castVote(room.id, bob.session, "3"));
    const [a, b] = receive();
    expect(a.me.ownVote).toBe("8");
    expect(b.me.ownVote).toBe("3");
    expect(a.votes).toBeNull();
    expect(a).not.toHaveProperty("sessionRounds");
    expect(b.sessionRounds).toEqual([]);
    expect(JSON.stringify(a)).not.toContain(bob.session);
    expect(JSON.stringify(b)).not.toContain(alice.session);
    assertSuccess(service.revealVotes(room.id, alice.session));
    const [first] = receive();
    expect(first.sessionRounds).toHaveLength(1);
    expect(JSON.stringify(first)).not.toContain(bob.session);
    expect(receive()[0]).not.toHaveProperty("sessionRounds");
    const baseline = serializeRoom(room, bob.session);
    expect(baseline.sessionRounds).toHaveLength(1);
    beginRoomUpdates(bob.socket, baseline, true);
    expect(receive()[1]).not.toHaveProperty("sessionRounds");
    assertSuccess(service.reopenVoting(room.id, alice.session));
    const reopened = receive();
    for (const update of reopened) expect(update.sessionRounds).toEqual([]);
    assertSuccess(service.castVote(room.id, bob.session, "8"));
    expect(receive()[0]).not.toHaveProperty("sessionRounds");
    assertSuccess(service.revealVotes(room.id, alice.session));
    const [revised] = receive();
    expect(revised.sessionRevision).toBeGreaterThan(first.sessionRevision);
    expect(revised.sessionRounds?.[0].stats.consensus).toBe(true);
  });
});
