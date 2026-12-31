export type RoomId = string;
export type ParticipantId = string;
export type SessionId = string;
export type SocketId = string;
export type VoteValue = string;
export type DeckType = "fibonacci" | "modified_fibonacci" | "tshirt" | "powers_of_two" | "custom";
export type ParticipantRole = "voter" | "spectator";
export type PermissionPolicy = "moderator_only" | "anyone";

export type Deck = {
  type: DeckType;
  label: string;
  cards: string[];
};

export type RoomSettings = {
  allowSpectators: boolean;
  allowNameChange: boolean;
  allowSelfRoleSwitch: boolean;
  revealPolicy: PermissionPolicy;
  resetPolicy: PermissionPolicy;
  deckChangePolicy: PermissionPolicy;
  autoReveal: boolean;
  autoRevealDelayMs: number;
};

export type PublicParticipant = {
  id: ParticipantId;
  name: string;
  role: ParticipantRole;
  connected: boolean;
  hasVoted: boolean;
  isSelf: boolean;
  isModerator: boolean;
};

export type RoomTimerState = {
  durationSeconds: number;
  remainingSeconds: number;
  running: boolean;
  endsAt: number | null;
  completedAt: number | null;
  lastHonkAt: number | null;
  honkAvailableAt: number | null;
};

export type RevealStats = {
  totalVotes: number;
  /** Nearest numeric deck card. Retained under this name for existing exports. */
  numericAverage: number | null;
  arithmeticMean: number | null;
  distribution: Record<string, number>;
  consensus: boolean;
  mostCommon: string | null;
};

export type SessionRoundParticipant = {
  participantId: string;
  name: string;
  role: "voter" | "spectator";
  vote: string | null;
  connected: boolean;
};

export type StoryAgendaItem = {
  id: string;
  label: string;
};

export type SessionRoundSnapshot = {
  roundNumber: number;
  /** One-based within the round. Reset retains attempts, re-open replaces the latest. */
  attemptNumber: number;
  storyLabel: string | null;
  revealedAt: number;
  deck: Deck;
  participants: SessionRoundParticipant[];
  stats: RevealStats;
};

/**
 * Mini-game scores for a room. Self-reported by clients and unverified:
 * entertainment only, never an input to estimation. See ADR 0005.
 */
export type ArcadeScores = {
  /** Each participant's best score in the current round. */
  roundScores: Record<ParticipantId, number>;
  /** Each participant's total across earlier rounds of this session. */
  sessionTotals: Record<ParticipantId, number>;
};

export const ARCADE_MAX_SCORE = 999_999;

export type PublicRoomState = {
  id: RoomId;
  title?: string;
  roundNumber: number;
  roundRevision: number;
  revealed: boolean;
  currentStoryLabel: string | null;
  storyQueue: StoryAgendaItem[];
  deck: Deck;
  settings: RoomSettings;
  timer: RoomTimerState;
  participants: PublicParticipant[];
  votes: Record<ParticipantId, VoteValue> | null;
  stats: RevealStats | null;
  /** Advances on an append or removal, independently of roundRevision. */
  sessionRevision: number;
  sessionRounds: SessionRoundSnapshot[];
  arcade: ArcadeScores;
  me: {
    participantId: ParticipantId | null;
    sessionId: SessionId;
    connected: boolean;
    ownVote: VoteValue | null;
  };
};

export type ErrorCode =
  | "ROOM_NOT_FOUND"
  | "ROOM_EXPIRED"
  | "INVALID_NAME"
  | "INVALID_ROOM_ID"
  | "INVALID_ROLE"
  | "INVALID_DECK"
  | "INVALID_VOTE"
  | "INVALID_STORY"
  | "SPECTATORS_DISABLED"
  | "NAME_CHANGE_DISABLED"
  | "ROLE_CHANGE_DISABLED"
  | "NOT_ALLOWED"
  | "ACK_TIMEOUT"
  | "STALE_ROUND"
  | "ALREADY_REVEALED"
  | "NOT_REVEALED"
  | "PARTICIPANT_NOT_FOUND"
  | "SESSION_REPLACED"
  | "ROOM_FULL"
  | "TOO_MANY_ROOMS"
  | "SERVER_BUSY"
  | "INTERNAL_ERROR";

export type ServerErrorEvent = {
  code: ErrorCode;
  message: string;
};

export type AckSuccess<T = undefined> = {
  ok: true;
  data: T;
};

export type AckFailure = {
  ok: false;
  error: ServerErrorEvent;
};

export type AckResult<T = undefined> = AckSuccess<T> | AckFailure;

export const DEFAULT_DECKS: Record<Exclude<DeckType, "custom">, Deck> = {
  fibonacci: {
    type: "fibonacci",
    label: "Fibonacci",
    cards: ["0", "1", "2", "3", "5", "8", "13", "21", "?"],
  },
  modified_fibonacci: {
    type: "modified_fibonacci",
    label: "Modified Fibonacci",
    cards: ["0", "0.5", "1", "2", "3", "5", "8", "13", "20", "40", "100", "?"],
  },
  tshirt: {
    type: "tshirt",
    label: "T-Shirt",
    cards: ["XS", "S", "M", "L", "XL", "XXL", "?"],
  },
  powers_of_two: {
    type: "powers_of_two",
    label: "Powers of Two",
    cards: ["1", "2", "4", "8", "16", "32", "64", "?"],
  },
};

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  allowSpectators: true,
  allowNameChange: true,
  allowSelfRoleSwitch: true,
  revealPolicy: "moderator_only",
  resetPolicy: "moderator_only",
  deckChangePolicy: "moderator_only",
  autoReveal: false,
  autoRevealDelayMs: 1500,
};

export const DEFAULT_TIMER_DURATION_SECONDS = 10;
export const ROOM_TIMER_MIN_SECONDS = 5;
export const ROOM_TIMER_MAX_SECONDS = 1800;
export const ROOM_TIMER_HONK_COOLDOWN_MS = 5000;
