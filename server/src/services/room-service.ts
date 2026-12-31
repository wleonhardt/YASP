import {
  DEFAULT_ROOM_SETTINGS,
  ROOM_TIMER_HONK_COOLDOWN_MS,
  ROOM_TIMER_MIN_SECONDS,
  ROOM_TIMER_MAX_SECONDS,
  type AckResult,
  type DeckInput,
  type ParticipantRole,
  type RoomId,
  type RoundInput,
  type RoomSettings,
  type ServerErrorEvent,
  type SessionId,
  type SessionRoundSnapshot,
  type SocketId,
  type VoteValue,
} from "@yasp/shared";
import type { Room, Participant } from "../domain/types.js";
import type { RoomStore } from "./room-store.js";
import { resolveDeck } from "../domain/deck.js";
import { computeStats } from "../domain/stats.js";
import {
  reassignModeratorIfNeeded,
  findNextModerator,
  hasConnectedParticipants,
  findParticipantBySessionId,
  findParticipantByPublicId,
} from "../domain/room.js";
import { createRoomTimerState, getRemainingSeconds } from "../domain/timer.js";
import * as permissions from "../domain/permissions.js";
import { generateParticipantId, generateRoomId, generateStoryAgendaItemId } from "../utils/id.js";
import { now } from "../utils/time.js";
import {
  ROOM_TTL_MS,
  EMPTY_ROOM_TTL_MS,
  MAX_ROOM_PARTICIPANTS,
  MAX_ACTIVE_ROOMS,
  MAX_ROOMS_MODERATED_PER_SESSION,
  PARTICIPANT_HONK_COOLDOWN_MS,
} from "../config.js";
import { logger } from "../utils/logger.js";
import {
  validateName,
  sanitizeName,
  validateRole,
  validateDeckInput,
  normalizeDeckInput,
  validateVote,
  validateArcadeScore,
  validateSettingsUpdate,
  validateStoryLabel,
  validateStoryLabels,
  normalizeStoryLabel,
} from "../transport/validators.js";

function fail(error: ServerErrorEvent): AckResult<never> {
  return { ok: false, error };
}

function success<T>(data: T): AckResult<T> {
  return { ok: true, data };
}

function touchRoom(room: Room): void {
  const t = now();
  room.lastActivityAt = t;
  room.expiresAt = t + ROOM_TTL_MS;
  // Any call-site that reaches touchRoom is a real action (join, vote, reveal,
  // reset, deck change, settings change, name/role change, timer op). Flip
  // the activity flag so disconnect handling no longer applies the shorter
  // empty-room TTL to this room.
  room.hasBeenActive = true;
}

/**
 * Count how many currently-stored rooms have this session as moderator.
 * O(N rooms); called only on create_room, which is already rare relative
 * to other socket traffic. Avoids keeping a separate index (and the
 * invariant-maintenance burden) for a cap that only needs to hold against
 * honest clients.
 */
function countRoomsModeratedBy(rooms: Iterable<Room>, sessionId: SessionId): number {
  let count = 0;
  for (const room of rooms) {
    const participant = room.participants.get(sessionId);
    if (participant && room.moderatorId === participant.id) {
      count++;
    }
  }
  return count;
}

function resetCountdown(room: Room): void {
  stopRoomTimer(room);
  room.timer.remainingSeconds = room.timer.durationSeconds;
  room.timer.completedAt = null;
}

function resetRoundState(room: Room): void {
  room.roundRevision += 1;
  resetCountdown(room);
  room.votes.clear();
  room.revealed = false;
}

/** Moves the finished round's mini-game scores into the session totals. */
function bankArcadeScores(room: Room): void {
  for (const [participantId, score] of Object.entries(room.arcade.roundScores)) {
    room.arcade.sessionTotals[participantId] = (room.arcade.sessionTotals[participantId] ?? 0) + score;
  }
  room.arcade.roundScores = {};
}

function appendSessionRoundSnapshot(room: Room): void {
  const stats = computeStats(room.votes, room.deck.cards);
  const previous = room.sessionRounds.at(-1);
  const snapshot: SessionRoundSnapshot = {
    roundNumber: room.roundNumber,
    attemptNumber: previous?.roundNumber === room.roundNumber ? previous.attemptNumber + 1 : 1,
    storyLabel: room.currentStoryLabel,
    revealedAt: now(),
    deck: room.deck,
    participants: Array.from(room.participants.values()).map((p) => ({
      participantId: p.id,
      name: p.name,
      role: p.role,
      vote: room.votes.get(p.id) ?? null,
      connected: p.connected,
    })),
    stats,
  };
  room.sessionRounds.push(snapshot);
  room.sessionRevision += 1;
}

function revealRoomWithSnapshot(room: Room): void {
  if (room.revealed) {
    return;
  }

  room.roundRevision += 1;
  // Timer expiry already installed the completed state. Manual and automatic
  // reveals end a running or paused countdown without announcing expiry.
  if (room.timer.completedAt === null) resetCountdown(room);
  room.revealed = true;
  appendSessionRoundSnapshot(room);
}

export function allConnectedVotersVoted(room: Room): boolean {
  let hasVoter = false;
  for (const participant of room.participants.values()) {
    if (participant.connected && participant.role === "voter") {
      if (!room.votes.has(participant.id)) return false;
      hasVoter = true;
    }
  }
  return hasVoter;
}

function stopRoomTimer(room: Room): void {
  room.timer.running = false;
  room.timer.endsAt = null;
}

export class RoomService {
  constructor(private store: RoomStore) {}

  private saveRoom(room: Room): void {
    this.store.save(room);
  }

  createRoom(
    sessionId: SessionId,
    socketId: SocketId,
    displayName: string,
    requestedRole: ParticipantRole,
    deckInput?: DeckInput
  ): AckResult<{ room: Room; participantId: string }> {
    const nameCheck = validateName(displayName);
    if (!nameCheck.valid) return fail(nameCheck.error);

    const roleCheck = validateRole(requestedRole);
    if (!roleCheck.valid) return fail(roleCheck.error);

    if (deckInput) {
      const deckCheck = validateDeckInput(deckInput);
      if (!deckCheck.valid) return fail(deckCheck.error);
      deckInput = normalizeDeckInput(deckInput);
    }

    // Global cap: stop new allocations above MAX_ACTIVE_ROOMS. Existing rooms
    // keep working; only new create_room calls are rejected.
    const activeRooms = this.store.list();
    if (activeRooms.length >= MAX_ACTIVE_ROOMS) {
      logger.warn("Room creation rejected: global cap", { activeRooms: activeRooms.length });
      return fail({ code: "SERVER_BUSY", message: "Server is at capacity, try again later" });
    }

    // Per-session cap: one sessionId can moderate up to
    // MAX_ROOMS_MODERATED_PER_SESSION rooms at any moment. This is an honest-
    // client sanity check; attackers rotating sessionIds are constrained by
    // the per-IP connection and event caps.
    if (countRoomsModeratedBy(activeRooms, sessionId) >= MAX_ROOMS_MODERATED_PER_SESSION) {
      logger.warn("Room creation rejected: per-session moderator cap", { sessionId });
      return fail({
        code: "TOO_MANY_ROOMS",
        message: "Too many active rooms for this session",
      });
    }

    const roomId = this.generateUniqueRoomId();
    const t = now();
    const participantId = generateParticipantId();

    const participant: Participant = {
      id: participantId,
      sessionId,
      name: sanitizeName(displayName),
      role: requestedRole,
      connected: true,
      socketId,
      joinedAt: t,
      lastSeenAt: t,
    };

    const room: Room = {
      id: roomId,
      createdAt: t,
      lastActivityAt: t,
      expiresAt: t + ROOM_TTL_MS,
      // Starts false. Flipped true by touchRoom on the first real activity
      // (second participant join, vote, reveal, etc.). Rooms that stay false
      // and lose their last connected participant get EMPTY_ROOM_TTL_MS.
      hasBeenActive: false,
      revealed: false,
      roundNumber: 1,
      roundRevision: 1,
      currentStoryLabel: null,
      storyQueue: [],
      deck: resolveDeck(deckInput),
      settings: { ...DEFAULT_ROOM_SETTINGS },
      timer: createRoomTimerState(),
      moderatorId: participantId,
      previousModeratorId: null,
      participants: new Map([[sessionId, participant]]),
      votes: new Map(),
      sessionRevision: 0,
      sessionRounds: [],
      arcade: { roundScores: {}, sessionTotals: {} },
    };

    this.saveRoom(room);
    logger.info("Room created", { roomId, moderator: participantId });
    return success({ room, participantId });
  }

  joinRoom(
    roomId: RoomId,
    sessionId: SessionId,
    socketId: SocketId,
    displayName: string,
    requestedRole: ParticipantRole
  ): AckResult<{ room: Room; participantId: string; replacedSocketId: SocketId | null }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });

    const nameCheck = validateName(displayName);
    if (!nameCheck.valid) return fail(nameCheck.error);

    const roleCheck = validateRole(requestedRole);
    if (!roleCheck.valid) return fail(roleCheck.error);

    // Admission controls new arrivals. A rejoin restores the existing role
    // even if the stored preference changed since this participant joined.
    const existing = findParticipantBySessionId(room, sessionId);
    if (!existing && requestedRole === "spectator" && !room.settings.allowSpectators) {
      return fail({ code: "SPECTATORS_DISABLED", message: "Spectators are not allowed in this room" });
    }

    // Enforce participant limit for new joins (reconnects are always allowed)
    if (!existing && room.participants.size >= MAX_ROOM_PARTICIPANTS) {
      return fail({ code: "ROOM_FULL", message: "Room is full" });
    }
    let replacedSocketId: SocketId | null = null;
    let participantId: string;

    if (existing) {
      participantId = existing.id;
      const reconnectedAt = now();
      // Reconnect / tab takeover
      replacedSocketId = existing.socketId;
      existing.socketId = socketId;
      existing.connected = true;
      existing.lastSeenAt = reconnectedAt;
      // Only update name on reconnect if name changes are allowed
      if (room.settings.allowNameChange) {
        existing.name = sanitizeName(displayName);
      }
      // Restore moderator status if this participant was auto-demoted on disconnect
      if (room.previousModeratorId === existing.id) {
        room.moderatorId = existing.id;
        room.previousModeratorId = null;
        logger.info("Moderator restored on reconnect", { roomId, participantId: existing.id });
      }
      // Preserve prior vote for current round
    } else {
      participantId = generateParticipantId();
      const joinedAt = now();
      // New participant
      const participant: Participant = {
        id: participantId,
        sessionId,
        name: sanitizeName(displayName),
        role: requestedRole,
        connected: true,
        socketId,
        joinedAt,
        lastSeenAt: joinedAt,
      };
      room.participants.set(sessionId, participant);
    }

    // The last person to disconnect had nobody to hand off to. The first
    // arrival can run the room until that moderator returns or control is transferred.
    const moderator = room.moderatorId && findParticipantByPublicId(room, room.moderatorId);
    if (!moderator || !moderator.connected) {
      if (moderator) room.previousModeratorId ??= moderator.id;
      room.moderatorId = participantId;
    }

    touchRoom(room);
    this.saveRoom(room);
    logger.info("Participant joined", { roomId, participantId });
    return success({ room, participantId, replacedSocketId });
  }

  leaveRoom(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });

    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });

    // Remove participant, their vote, and their mini-game scores
    room.participants.delete(sessionId);
    room.votes.delete(participant.id);
    delete room.arcade.roundScores[participant.id];
    delete room.arcade.sessionTotals[participant.id];

    // Clear auto-restore if the previous moderator is leaving
    if (room.previousModeratorId === participant.id) {
      room.previousModeratorId = null;
    }

    // Reassign moderator if needed
    if (room.moderatorId === participant.id) {
      room.moderatorId = null;
      reassignModeratorIfNeeded(room);
    }

    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  disconnectParticipant(
    roomId: RoomId,
    sessionId: string,
    expectedSocketId: SocketId
  ): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });

    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });

    // In Redis mode a takeover may already have run ahead of this disconnect.
    if (participant.socketId !== expectedSocketId) {
      return fail({ code: "SESSION_REPLACED", message: "This socket no longer owns the session" });
    }

    const disconnectedAt = now();
    participant.connected = false;
    participant.socketId = null;
    participant.lastSeenAt = disconnectedAt;

    // If the moderator disconnected, hand off to the next connected participant
    // so the room isn't stuck without anyone who can reveal/reset.
    // Track the previous moderator so we can restore them on reconnect.
    if (room.moderatorId === participant.id && hasConnectedParticipants(room)) {
      const next = findNextModerator(room, participant.id);
      if (next && next.connected) {
        room.previousModeratorId = participant.id;
        room.moderatorId = next.id;
        logger.info("Moderator disconnected, auto-transferred", {
          roomId,
          from: participant.id,
          to: next.id,
        });
      }
    }

    // If no connected participants remain, reset expiry. Rooms that have
    // never had real activity get the shorter EMPTY_ROOM_TTL_MS so
    // create-and-abandon spam is reaped quickly. Rooms with real activity
    // keep the full ROOM_TTL_MS so participants who briefly disconnect
    // (tab reload, network blip, short break) can reconnect to their room.
    if (!hasConnectedParticipants(room)) {
      const ttl = room.hasBeenActive ? ROOM_TTL_MS : EMPTY_ROOM_TTL_MS;
      room.expiresAt = disconnectedAt + ttl;
    }

    logger.info("Participant disconnected", { roomId, participantId: participant.id });
    this.saveRoom(room);
    return success({ room });
  }

  /** The async adapter runs this check and the synchronous mutation in one queue entry. */
  runForRound(
    input: RoundInput,
    sessionId: SessionId,
    socketId: SocketId,
    action: (service: RoomService) => AckResult<{ room: Room }>
  ): AckResult<{ room: Room }> {
    const room = this.store.get(input.roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    if (room.participants.get(sessionId)?.socketId !== socketId) {
      return fail({ code: "SESSION_REPLACED", message: "This tab is no longer active" });
    }
    if (input.roundRevision !== room.roundRevision) {
      return fail({ code: "STALE_ROUND", message: "The round has changed" });
    }
    return action(this);
  }

  castVote(roomId: RoomId, sessionId: string, value: VoteValue): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });

    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!participant.connected) return fail({ code: "NOT_ALLOWED", message: "Participant is not connected" });
    if (participant.role !== "voter") return fail({ code: "NOT_ALLOWED", message: "Spectators cannot vote" });
    if (room.revealed) return fail({ code: "ALREADY_REVEALED", message: "Votes have already been revealed" });

    const voteCheck = validateVote(value, room.deck.cards);
    if (!voteCheck.valid) return fail(voteCheck.error);

    room.votes.set(participant.id, value);
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  /**
   * Records a mini-game score for the current round, keeping the participant's
   * best. Deliberately separate from voting: it never touches votes, reveal
   * state, or the room's activity clock.
   */
  submitArcadeScore(
    roomId: RoomId,
    sessionId: string,
    roundNumber: number,
    score: number
  ): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });

    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!participant.connected) return fail({ code: "NOT_ALLOWED", message: "Participant is not connected" });

    const scoreCheck = validateArcadeScore(roundNumber, score);
    if (!scoreCheck.valid) return fail(scoreCheck.error);
    if (roundNumber !== room.roundNumber) {
      return fail({ code: "NOT_ALLOWED", message: "Score is for a different round" });
    }

    room.arcade.roundScores[participant.id] = Math.max(room.arcade.roundScores[participant.id] ?? 0, score);
    this.saveRoom(room);
    return success({ room });
  }

  clearVote(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });

    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (room.revealed) return fail({ code: "ALREADY_REVEALED", message: "Cannot clear vote after reveal" });

    room.votes.delete(participant.id);
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  revealVotes(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    if (room.revealed) return fail({ code: "ALREADY_REVEALED", message: "Already revealed" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canReveal(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Not allowed to reveal votes" });
    }

    revealRoomWithSnapshot(room);

    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  autoRevealIfReady(roomId: RoomId, revision: number): AckResult<{ room: Room; changed: boolean }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    if (
      room.roundRevision !== revision ||
      room.revealed ||
      !room.settings.autoReveal ||
      !allConnectedVotersVoted(room)
    ) {
      return success({ room, changed: false });
    }

    // Mirror the pre-Phase-3 socket callback behavior: auto-reveal writes the
    // reveal snapshot without extending last-activity / expiry.
    revealRoomWithSnapshot(room);

    this.saveRoom(room);
    return success({ room, changed: true });
  }

  resetRound(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canReset(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Not allowed to reset round" });
    }

    resetRoundState(room);
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  reopenVoting(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    if (!room.revealed) return fail({ code: "NOT_REVEALED", message: "Votes are not revealed" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canReset(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Not allowed to re-open voting" });
    }

    room.roundRevision += 1;
    resetCountdown(room);
    room.revealed = false;
    if (room.sessionRounds.at(-1)?.roundNumber === room.roundNumber) {
      room.sessionRounds.pop();
      room.sessionRevision += 1;
    }

    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  nextRound(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canNextRound(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Not allowed to advance round" });
    }

    resetRoundState(room);
    bankArcadeScores(room);
    room.roundNumber += 1;
    room.currentStoryLabel = null;
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  updateStoryLabel(roomId: RoomId, sessionId: string, label: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canUpdateSettings(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can change the story" });
    }

    const labelCheck = validateStoryLabel(label);
    if (!labelCheck.valid) return fail(labelCheck.error);

    const normalized = normalizeStoryLabel(label);
    room.currentStoryLabel = normalized.length > 0 ? normalized : null;
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  addStoryAgendaItems(roomId: RoomId, sessionId: string, labels: string[]): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canUpdateSettings(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can change the agenda" });
    }

    const labelsCheck = validateStoryLabels(labels, room.storyQueue.length);
    if (!labelsCheck.valid) return fail(labelsCheck.error);

    const items = labels
      .map(normalizeStoryLabel)
      .filter((label) => label.length > 0)
      .map((label) => ({ id: generateStoryAgendaItemId(), label }));
    room.storyQueue.push(...items);
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  removeStoryAgendaItem(roomId: RoomId, sessionId: string, itemId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canUpdateSettings(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can change the agenda" });
    }

    const nextQueue = room.storyQueue.filter((item) => item.id !== itemId);
    if (nextQueue.length === room.storyQueue.length) {
      return fail({ code: "INVALID_STORY", message: "Story not found" });
    }

    room.storyQueue = nextQueue;
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  moveStoryAgendaItem(
    roomId: RoomId,
    sessionId: string,
    itemId: string,
    direction: "up" | "down"
  ): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canUpdateSettings(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can change the agenda" });
    }
    if (direction !== "up" && direction !== "down") {
      return fail({ code: "INVALID_STORY", message: "Move direction must be up or down" });
    }

    const index = room.storyQueue.findIndex((item) => item.id === itemId);
    if (index === -1) {
      return fail({ code: "INVALID_STORY", message: "Story not found" });
    }

    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= room.storyQueue.length) {
      return success({ room });
    }

    const queue = [...room.storyQueue];
    const current = queue[index];
    const target = queue[targetIndex];
    if (!current || !target) {
      return success({ room });
    }
    queue[index] = target;
    queue[targetIndex] = current;
    room.storyQueue = queue;
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  startNextStory(roomId: RoomId, sessionId: string, itemId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canNextRound(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Not allowed to start the next story" });
    }

    const [nextStory, ...remainingStories] = room.storyQueue;
    if (!nextStory) {
      return fail({ code: "INVALID_STORY", message: "Agenda is empty" });
    }

    if (itemId !== nextStory.id) {
      return fail({ code: "STALE_ROUND", message: "The next story has changed" });
    }
    resetRoundState(room);
    bankArcadeScores(room);
    room.roundNumber += 1;
    room.currentStoryLabel = nextStory.label;
    room.storyQueue = remainingStories;
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  transferModerator(
    roomId: RoomId,
    sessionId: string,
    targetParticipantId: string
  ): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });

    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canTransferModerator(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can transfer host" });
    }
    if (participant.id === targetParticipantId) {
      return fail({ code: "NOT_ALLOWED", message: "Choose another participant to transfer host" });
    }

    const targetParticipant = findParticipantByPublicId(room, targetParticipantId);
    if (!targetParticipant) {
      return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    }

    if (!targetParticipant.connected) {
      return fail({ code: "NOT_ALLOWED", message: "Choose a connected participant" });
    }
    room.moderatorId = targetParticipant.id;
    room.previousModeratorId = null; // Manual transfer clears auto-restore
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  setTimerDuration(roomId: RoomId, sessionId: string, durationSeconds: number): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.isModerator(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can change the timer" });
    }
    if (
      !Number.isInteger(durationSeconds) ||
      durationSeconds < ROOM_TIMER_MIN_SECONDS ||
      durationSeconds > ROOM_TIMER_MAX_SECONDS
    ) {
      return fail({ code: "NOT_ALLOWED", message: "Timer duration is not allowed" });
    }
    if (room.timer.running) {
      return fail({ code: "NOT_ALLOWED", message: "Pause the timer before changing duration" });
    }

    // Only an explicit Reset should rewind a paused timer with the same duration.
    if (room.timer.durationSeconds === durationSeconds) return success({ room });
    room.timer.durationSeconds = durationSeconds;
    room.timer.remainingSeconds = durationSeconds;
    room.timer.completedAt = null;
    room.timer.endsAt = null;
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  startTimer(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.isModerator(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can start the timer" });
    }

    const remainingSeconds =
      room.timer.remainingSeconds > 0 ? room.timer.remainingSeconds : room.timer.durationSeconds;
    room.timer.running = true;
    room.timer.remainingSeconds = remainingSeconds;
    room.timer.endsAt = now() + remainingSeconds * 1000;
    room.timer.completedAt = null;
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  pauseTimer(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.isModerator(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can pause the timer" });
    }

    room.timer.remainingSeconds = getRemainingSeconds(room.timer, now());
    stopRoomTimer(room);
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  resetTimer(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.isModerator(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can reset the timer" });
    }

    stopRoomTimer(room);
    room.timer.remainingSeconds = room.timer.durationSeconds;
    room.timer.completedAt = null;
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  completeTimer(roomId: RoomId, revision: number, endsAt: number): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });

    if (room.roundRevision !== revision || !room.timer.running || room.timer.endsAt !== endsAt) {
      return fail({ code: "NOT_ALLOWED", message: "This countdown is no longer active" });
    }
    stopRoomTimer(room);
    room.timer.remainingSeconds = 0;
    room.timer.completedAt = now();
    revealRoomWithSnapshot(room);
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  honkTimer(roomId: RoomId, sessionId: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.isModerator(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can honk the timer" });
    }

    const t = now();
    // Room-level cooldown first — keeps the broadcast rate bounded regardless
    // of who is honking.
    if (room.timer.honkAvailableAt !== null && t < room.timer.honkAvailableAt) {
      return fail({ code: "NOT_ALLOWED", message: "Please wait before sending another reminder" });
    }
    // Per-participant cooldown (F-10). Defense-in-depth: today only the
    // moderator can honk and the 5s room gate is strictly tighter, but this
    // guarantees a single sender cannot exceed the per-participant rate even
    // if the permission model ever widens or the room-level gate is relaxed.
    if (participant.lastHonkAt !== undefined && t - participant.lastHonkAt < PARTICIPANT_HONK_COOLDOWN_MS) {
      return fail({ code: "NOT_ALLOWED", message: "Please wait before sending another reminder" });
    }

    participant.lastHonkAt = t;
    room.timer.lastHonkAt = t;
    room.timer.honkAvailableAt = t + ROOM_TIMER_HONK_COOLDOWN_MS;
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  changeName(roomId: RoomId, sessionId: string, name: string): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    if (!permissions.canChangeName(room)) {
      return fail({ code: "NAME_CHANGE_DISABLED", message: "Name changes are disabled" });
    }

    const nameCheck = validateName(name);
    if (!nameCheck.valid) return fail(nameCheck.error);

    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });

    participant.name = sanitizeName(name);
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  changeRole(roomId: RoomId, sessionId: string, role: ParticipantRole): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    if (!permissions.canChangeRole(room)) {
      return fail({ code: "ROLE_CHANGE_DISABLED", message: "Role changes are disabled" });
    }

    const roleCheck = validateRole(role);
    if (!roleCheck.valid) return fail(roleCheck.error);

    if (role === "spectator" && !permissions.canBeSpectator(room)) {
      return fail({ code: "SPECTATORS_DISABLED", message: "Spectators are not allowed" });
    }

    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });

    participant.role = role;

    // If switching to spectator, remove their vote
    if (role === "spectator") {
      room.votes.delete(participant.id);
    }

    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  changeDeck(roomId: RoomId, sessionId: string, deckInput: DeckInput): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canChangeDeck(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Not allowed to change deck" });
    }

    const deckCheck = validateDeckInput(deckInput);
    if (!deckCheck.valid) return fail(deckCheck.error);

    const normalized = normalizeDeckInput(deckInput);
    room.deck = resolveDeck(normalized);

    // Clear votes and reset reveal since deck changed
    resetRoundState(room);

    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  updateSettings(
    roomId: RoomId,
    sessionId: string,
    settingsUpdate: Partial<RoomSettings>
  ): AckResult<{ room: Room }> {
    const room = this.store.get(roomId);
    if (!room) return fail({ code: "ROOM_NOT_FOUND", message: "Room not found" });
    const participant = findParticipantBySessionId(room, sessionId);
    if (!participant) return fail({ code: "PARTICIPANT_NOT_FOUND", message: "Participant not found" });
    if (!permissions.canUpdateSettings(room, participant.id)) {
      return fail({ code: "NOT_ALLOWED", message: "Only the moderator can update settings" });
    }

    const settingsCheck = validateSettingsUpdate(settingsUpdate);
    if (!settingsCheck.valid) return fail(settingsCheck.error);

    Object.assign(room.settings, settingsUpdate);
    touchRoom(room);
    this.saveRoom(room);
    return success({ room });
  }

  allConnectedVotersVoted(room: Room): boolean {
    return allConnectedVotersVoted(room);
  }

  private generateUniqueRoomId(): string {
    let id: string;
    do {
      id = generateRoomId();
    } while (this.store.get(id));
    return id;
  }
}
