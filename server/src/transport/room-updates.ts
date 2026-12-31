import type { PublicRoomState, RoomStateEvent } from "@yasp/shared";
import type { Server, Socket } from "socket.io";
import type { Room } from "../domain/types.js";
import { serializeRoom } from "./serializers.js";

type Cursor = Pick<PublicRoomState, "id" | "sessionRevision"> & { participantId: string | null };
// A fresh socket has no baseline, even for a returning participant. Keep no
// room data alive after disconnect and never copy a cursor into Redis.
const delivered = new WeakMap<Socket, Cursor>();

export function endRoomUpdates(socket: Socket) {
  delivered.delete(socket);
}

/** Called only after sending the full create/join acknowledgement. */
export function beginRoomUpdates(socket: Socket, state: PublicRoomState, compact: unknown): boolean {
  if (compact !== true) {
    endRoomUpdates(socket);
    return false;
  }
  delivered.set(socket, {
    id: state.id,
    participantId: state.me.participantId,
    sessionRevision: state.sessionRevision,
  });
  return true;
}

export function publishRoomUpdates(io: Server, room: Room) {
  for (const participant of room.participants.values()) {
    if (!participant.connected || !participant.socketId) continue;
    const socket = io.sockets.sockets.get(participant.socketId);
    // An async store read can finish after Leave has unbound this socket.
    if (!socket?.rooms.has(room.id)) continue;
    const cursor = delivered.get(socket);
    const update: RoomStateEvent = serializeRoom(room, participant.sessionId);
    if (!cursor) {
      // Clients predating compact updates require a full PublicRoomState.
      socket.emit("room_state", update);
      continue;
    }
    if (cursor.id !== room.id || cursor.participantId !== participant.id) continue;
    if (update.sessionRevision < cursor.sessionRevision) continue;
    if (cursor.sessionRevision === update.sessionRevision) delete update.sessionRounds;
    socket.emit("room_state", update);
    cursor.sessionRevision = update.sessionRevision;
  }
}
