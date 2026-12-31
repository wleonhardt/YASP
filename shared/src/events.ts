import type {
  RoomId,
  ParticipantId,
  SessionId,
  VoteValue,
  ParticipantRole,
  PublicRoomState,
  RoomSettings,
} from "./types.js";

// --- Deck input ---

export type DeckInput =
  | { type: "fibonacci" }
  | { type: "modified_fibonacci" }
  | { type: "tshirt" }
  | { type: "powers_of_two" }
  | { type: "custom"; label: string; cards: string[] };

// --- Client to server ---

export type CreateRoomInput = {
  sessionId: SessionId;
  displayName: string;
  requestedRole: ParticipantRole;
  /** Opt into room updates that omit unchanged completed estimates. */
  compactRoomState?: true;
  deck?: DeckInput;
};

export type CreateRoomOutput = {
  roomId: RoomId;
  state: PublicRoomState;
};

export type JoinRoomInput = {
  roomId: RoomId;
  sessionId: SessionId;
  displayName: string;
  requestedRole: ParticipantRole;
  /** Opt into room updates that omit unchanged completed estimates. */
  compactRoomState?: true;
};

export type JoinRoomOutput = {
  state: PublicRoomState;
};

export type LeaveRoomInput = {
  roomId: RoomId;
};

/** Echo the revision displayed when the action was chosen, including after a same-number reset. */
export type RoundInput = {
  roomId: RoomId;
  roundRevision: number;
};

export type CastVoteInput = RoundInput & {
  value: VoteValue;
};

export type ClearVoteInput = RoundInput;

export type RevealVotesInput = RoundInput;

export type ResetRoundInput = RoundInput;

export type ReopenVotingInput = RoundInput;

export type NextRoundInput = RoundInput;

export type UpdateStoryLabelInput = RoundInput & {
  label: string;
};

export type AddStoryAgendaItemsInput = {
  roomId: RoomId;
  labels: string[];
};

export type RemoveStoryAgendaItemInput = {
  roomId: RoomId;
  itemId: string;
};

export type MoveStoryAgendaItemInput = {
  roomId: RoomId;
  itemId: string;
  direction: "up" | "down";
};

export type StartNextStoryInput = RoundInput & {
  itemId: string;
};

export type TransferModeratorInput = {
  roomId: RoomId;
  targetParticipantId: ParticipantId;
};

export type SetTimerDurationInput = RoundInput & {
  durationSeconds: number;
};

export type StartTimerInput = RoundInput;

export type PauseTimerInput = RoundInput;

export type ResetTimerInput = RoundInput;

export type HonkTimerInput = RoundInput;

export type SubmitArcadeScoreInput = {
  roomId: RoomId;
  /** The round the game was played in. A score for any other round is rejected. */
  roundNumber: number;
  score: number;
};

export type ChangeNameInput = {
  roomId: RoomId;
  name: string;
};

export type ChangeRoleInput = {
  roomId: RoomId;
  role: ParticipantRole;
};

export type ChangeDeckInput = RoundInput & {
  deck: DeckInput;
};

export type UpdateSettingsInput = {
  roomId: RoomId;
  settings: Partial<RoomSettings>;
};

export type RoundCommands = {
  cast_vote: CastVoteInput;
  clear_vote: ClearVoteInput;
  reveal_votes: RevealVotesInput;
  reset_round: ResetRoundInput;
  reopen_voting: ReopenVotingInput;
  next_round: NextRoundInput;
  update_story_label: UpdateStoryLabelInput;
  start_next_story: StartNextStoryInput;
  set_timer_duration: SetTimerDurationInput;
  start_timer: StartTimerInput;
  pause_timer: PauseTimerInput;
  reset_timer: ResetTimerInput;
  honk_timer: HonkTimerInput;
  change_deck: ChangeDeckInput;
};

export type PingInput = {
  roomId?: RoomId;
  clientTs: number;
};

// --- Server to client ---

/** Without sessionRounds, reuse only the same room, participant and sessionRevision.
 * An explicit empty list replaces earlier estimates. Entry acknowledgements are always full. */
export type RoomStateEvent = Omit<PublicRoomState, "sessionRounds"> & {
  sessionRounds?: PublicRoomState["sessionRounds"];
};

export type PongEvent = {
  clientTs: number;
  serverTs: number;
};
