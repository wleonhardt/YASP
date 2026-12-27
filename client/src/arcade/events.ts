import type { ParticipantId, PublicRoomState } from "@yasp/shared";

export type ArcadeEvent =
  | { type: "round_start" }
  | { type: "reveal"; outcome: "consensus" | "split" | "mixed" }
  | { type: "self_vote" }
  | { type: "vote_cast"; participantId: ParticipantId }
  | { type: "player_joined"; participantId: ParticipantId }
  | { type: "player_left"; participantId: ParticipantId }
  | { type: "timer_done" }
  | { type: "honk" };

/** Votes at least this many deck positions apart count as a split decision. */
const SPLIT_DECK_DISTANCE = 3;

function revealOutcome(state: PublicRoomState): "consensus" | "split" | "mixed" {
  if (state.stats?.consensus) {
    return "consensus";
  }

  const positions = Object.values(state.votes ?? {})
    .map((vote) => state.deck.cards.indexOf(vote))
    .filter((position) => position >= 0);
  if (positions.length > 1 && Math.max(...positions) - Math.min(...positions) >= SPLIT_DECK_DISTANCE) {
    return "split";
  }

  return "mixed";
}

/**
 * What happened between two consecutive snapshots of the same room.
 *
 * The server only ever sends whole room states. Sound and effects need
 * moments ("someone just voted"), so this turns two states into the moments
 * between them. It is pure: no DOM, no audio, no clock.
 */
export function diffRoomState(previous: PublicRoomState, next: PublicRoomState): ArcadeEvent[] {
  if (previous.id !== next.id) {
    return [];
  }

  const events: ArcadeEvent[] = [];
  const before = new Map(previous.participants.map((participant) => [participant.id, participant]));
  const after = new Map(next.participants.map((participant) => [participant.id, participant]));

  for (const participant of next.participants) {
    if (!participant.isSelf && participant.connected && !before.get(participant.id)?.connected) {
      events.push({ type: "player_joined", participantId: participant.id });
    }
  }
  for (const participant of previous.participants) {
    if (!participant.isSelf && participant.connected && !after.get(participant.id)?.connected) {
      events.push({ type: "player_left", participantId: participant.id });
    }
  }

  if (next.timer.completedAt !== null && next.timer.completedAt !== previous.timer.completedAt) {
    events.push({ type: "timer_done" });
  }
  if (next.timer.lastHonkAt !== null && next.timer.lastHonkAt !== previous.timer.lastHonkAt) {
    events.push({ type: "honk" });
  }

  if (next.roundNumber > previous.roundNumber) {
    events.push({ type: "round_start" });
    return events;
  }

  if (next.revealed) {
    if (!previous.revealed) {
      events.push({ type: "reveal", outcome: revealOutcome(next) });
    }
    return events;
  }

  if (next.me.ownVote !== null && next.me.ownVote !== previous.me.ownVote) {
    events.push({ type: "self_vote" });
  }
  for (const participant of next.participants) {
    if (!participant.isSelf && participant.hasVoted && before.get(participant.id)?.hasVoted === false) {
      events.push({ type: "vote_cast", participantId: participant.id });
    }
  }

  return events;
}
