import type { RoomStore } from "./room-store.js";
import { removeStaleParticipants, hasConnectedParticipants } from "../domain/room.js";
import { now } from "../utils/time.js";
import { CLEANUP_INTERVAL_MS, DISCONNECTED_PARTICIPANT_GRACE_MS } from "../config.js";
import type { RoomTimerScheduler } from "./timer-service.js";
import type { RoomStatePublisher } from "./room-state-publisher.js";
import { logger } from "../utils/logger.js";

export class CleanupService {
  private intervalHandle: NodeJS.Timeout | null = null;

  constructor(
    private store: RoomStore,
    private timerScheduler: RoomTimerScheduler,
    private roomStatePublisher: RoomStatePublisher
  ) {}

  start(): void {
    this.intervalHandle = setInterval(() => this.run(), CLEANUP_INTERVAL_MS);
  }

  stop(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  run(): void {
    const t = now();

    for (const room of this.store.list()) {
      const changed = removeStaleParticipants(room, t - DISCONNECTED_PARTICIPANT_GRACE_MS);

      // Delete expired rooms with no connected participants
      if (room.expiresAt <= t && !hasConnectedParticipants(room)) {
        this.timerScheduler.cancelRoom(room.id);
        this.store.delete(room.id);
        logger.info("Room expired", { roomId: room.id });
        continue;
      }

      // Broadcast updated state if participants were cleaned up
      if (changed) {
        this.store.save(room);
        this.roomStatePublisher.broadcastRoomState(room.id);
      }
    }
  }
}
