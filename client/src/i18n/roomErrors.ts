import type { ErrorCode } from "@yasp/shared";
import type { TFunction } from "i18next";

const keys = {
  ROOM_NOT_FOUND: "room.roomMissing",
  ROOM_EXPIRED: "room.roomExpiredMessage",
  INVALID_NAME: "roomErrors.name",
  INVALID_ROOM_ID: "roomErrors.code",
  INVALID_ROLE: "roomErrors.role",
  INVALID_DECK: "roomErrors.deck",
  INVALID_VOTE: "roomErrors.vote",
  INVALID_STORY: "roomErrors.story",
  SPECTATORS_DISABLED: "roomErrors.spectators",
  NAME_CHANGE_DISABLED: "roomErrors.rename",
  ROLE_CHANGE_DISABLED: "roomErrors.switchRole",
  NOT_ALLOWED: "roomErrors.denied",
  ACK_TIMEOUT: "room.noReply",
  STALE_ROUND: "room.staleRound",
  ALREADY_REVEALED: "roomErrors.revealed",
  NOT_REVEALED: "roomErrors.unrevealed",
  PARTICIPANT_NOT_FOUND: "roomErrors.participant",
  SESSION_REPLACED: "room.readOnlyTitle",
  ROOM_FULL: "room.roomFull",
  TOO_MANY_ROOMS: "roomErrors.limit",
  SERVER_BUSY: "roomErrors.busy",
  INTERNAL_ERROR: "roomErrors.fallback",
} satisfies Record<ErrorCode, string>;

export function roomErrorMessage(t: TFunction, code: string): string {
  // A newer server can send codes this client does not know yet.
  return t(Object.hasOwn(keys, code) ? keys[code as ErrorCode] : "roomErrors.fallback");
}
