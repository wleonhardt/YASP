import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type {
  PublicRoomState,
  RoomStateEvent,
  CreateRoomInput,
  JoinRoomInput,
  ChangeNameInput,
  ChangeRoleInput,
  AckResult,
  ServerErrorEvent,
  ParticipantRole,
  RoomSettings,
  RoundCommands,
  SubmitArcadeScoreInput,
} from "@yasp/shared";
import type { CreateRoomOutput, JoinRoomOutput, DeckInput } from "@yasp/shared";

import i18n from "../i18n";

const ACK_TIMEOUT_MS = 8000;

function noReply(): AckResult<never> {
  return { ok: false, error: { code: "ACK_TIMEOUT", message: i18n.t("room.noReply") } };
}

// Socket.IO orders packets, but a broadcast can run before the Promise
// continuation for the preceding acknowledgement. Keep only the newest view.
type Entry = { latest?: RoomStateEvent };

function restoreReport(update: RoomStateEvent, baseline?: RoomStateEvent | null): PublicRoomState | null {
  if (update.sessionRounds !== undefined) return { ...update, sessionRounds: update.sessionRounds };
  if (
    !baseline?.sessionRounds ||
    update.id !== baseline.id ||
    update.me.participantId !== baseline.me.participantId ||
    update.me.sessionId !== baseline.me.sessionId ||
    update.sessionRevision !== baseline.sessionRevision
  )
    return null;
  return { ...update, sessionRounds: baseline.sessionRounds };
}

export function useRoom(socket: Socket, sessionId: string) {
  const [roomState, setRoomState] = useState<PublicRoomState | null>(null);
  const [error, setError] = useState<ServerErrorEvent | null>(null);
  const [sessionReplaced, setSessionReplaced] = useState(false);
  const [joinedSocketId, setJoinedSocketId] = useState<string>();
  const [joiningSocketId, setJoiningSocketId] = useState<string>();
  const entry = useRef<Entry | null>(null);
  const latest = useRef<PublicRoomState | null>(null);
  /** The last mini-game score the server has not confirmed. */
  const unsavedScore = useRef<SubmitArcadeScoreInput | null>(null);

  const acceptState = useCallback(
    (state: PublicRoomState) => {
      latest.current = state;
      setRoomState(state);
      setJoinedSocketId(socket.id);
      setError(null);
    },
    [socket]
  );

  useEffect(() => {
    const onRoomState = (update: RoomStateEvent) => {
      if (entry.current) {
        entry.current.latest = restoreReport(update, entry.current.latest) ?? update;
        return;
      }
      const state = restoreReport(update, latest.current);
      if (!state) {
        // No matching baseline. Rejoin for a full snapshot, never guess the report.
        socket.disconnect().connect();
        return;
      }
      acceptState(state);
    };

    const onServerError = (err: ServerErrorEvent) => {
      if (err.code === "SESSION_REPLACED") {
        entry.current = null;
        setJoiningSocketId(undefined);
        setSessionReplaced(true);
      }
      setError(err);
    };

    const onDisconnect = () => {
      setJoinedSocketId(undefined);
      setJoiningSocketId(undefined);
      entry.current = null;
    };
    socket.on("disconnect", onDisconnect);
    socket.on("room_state", onRoomState);
    socket.on("server_error", onServerError);

    return () => {
      entry.current = null;
      socket.off("disconnect", onDisconnect);
      socket.off("room_state", onRoomState);
      socket.off("server_error", onServerError);
    };
  }, [socket, acceptState]);

  const surfaceAckError = useCallback(<T>(result: AckResult<T>): AckResult<T> => {
    if (!result.ok) {
      if (result.error.code === "SESSION_REPLACED") {
        setSessionReplaced(true);
      }
      setError(result.error);
    }
    return result;
  }, []);

  const emitAck = useCallback(
    async <T = undefined>(event: string, payload: unknown): Promise<AckResult<T>> => {
      // Socket.IO otherwise buffers commands across a disconnect and flushes
      // them before the room has been rejoined. Timed acks also settle on disconnect.
      if (!socket.connected) return surfaceAckError(noReply());
      const id = socket.id;
      let result: AckResult<T>;
      try {
        result = (await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload)) as AckResult<T>;
      } catch {
        result = noReply();
      }
      if (socket.id !== id) return noReply();
      return surfaceAckError(result);
    },
    [socket, surfaceAckError]
  );

  /** Fails quietly: a lost mini-game score is not worth an error banner. */
  const sendUnsavedScore = useCallback(() => {
    const input = unsavedScore.current;
    if (input && socket.connected) {
      socket.emit("submit_arcade_score", input, (result: AckResult) => {
        if (result.ok && unsavedScore.current === input) {
          unsavedScore.current = null;
        }
      });
    }
  }, [socket]);

  const enterRoom = useCallback(
    async <T extends JoinRoomOutput>(
      event: "join_room" | "create_room",
      input: JoinRoomInput | CreateRoomInput
    ): Promise<AckResult<T>> => {
      const attempt: Entry = {};
      entry.current = attempt;
      setJoiningSocketId(socket.id);
      setError(null);
      const result = await emitAck<T>(event, input);
      if (entry.current !== attempt) return noReply();
      entry.current = null;
      setJoiningSocketId(undefined);
      if (!result.ok) return result;

      const baseline = result.data.state;
      const state = attempt.latest ? restoreReport(attempt.latest, baseline) : baseline;
      if (!state) {
        socket.disconnect().connect();
        return noReply();
      }
      acceptState(state);
      setSessionReplaced(false);
      if (unsavedScore.current?.roomId === state.id) sendUnsavedScore();
      return result;
    },
    [acceptState, emitAck, sendUnsavedScore, socket]
  );

  const createRoom = useCallback(
    (displayName: string, role: ParticipantRole, deck?: DeckInput) =>
      enterRoom<CreateRoomOutput>("create_room", {
        sessionId,
        displayName,
        requestedRole: role,
        deck,
        compactRoomState: true,
      }),
    [enterRoom, sessionId]
  );

  const joinRoom = useCallback(
    (roomId: string, displayName: string, role: ParticipantRole) =>
      enterRoom<JoinRoomOutput>("join_room", {
        roomId,
        sessionId,
        displayName,
        requestedRole: role,
        compactRoomState: true,
      }),
    [enterRoom, sessionId]
  );

  const leaveRoom = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitAck("leave_room", { roomId });
    },
    [emitAck]
  );

  const roundRevision = roomState?.roundRevision;
  const emitRoundAck = useCallback(
    <K extends keyof RoundCommands>(
      event: K,
      input: Omit<RoundCommands[K], "roundRevision">
    ): Promise<AckResult> => {
      if (roundRevision === undefined) {
        return Promise.resolve({
          ok: false,
          error: { code: "STALE_ROUND", message: i18n.t("room.staleRound") },
        });
      }
      return emitAck(event, { ...input, roundRevision });
    },
    [emitAck, roundRevision]
  );

  const changeName = useCallback(
    (roomId: string, name: string) => emitAck("change_name", { roomId, name } satisfies ChangeNameInput),
    [emitAck]
  );
  const changeRole = useCallback(
    (roomId: string, role: ParticipantRole) =>
      emitAck("change_role", { roomId, role } satisfies ChangeRoleInput),
    [emitAck]
  );
  const changeDeck = useCallback(
    (roomId: string, deck: DeckInput) => emitRoundAck("change_deck", { roomId, deck }),
    [emitRoundAck]
  );

  const castVote = useCallback(
    async (roomId: string, value: string): Promise<AckResult> => {
      return emitRoundAck("cast_vote", { roomId, value });
    },
    [emitRoundAck]
  );

  const clearVote = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitRoundAck("clear_vote", { roomId });
    },
    [emitRoundAck]
  );

  const revealVotes = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitRoundAck("reveal_votes", { roomId });
    },
    [emitRoundAck]
  );

  const resetRound = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitRoundAck("reset_round", { roomId });
    },
    [emitRoundAck]
  );

  const reopenVoting = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitRoundAck("reopen_voting", { roomId });
    },
    [emitRoundAck]
  );

  const nextRound = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitRoundAck("next_round", { roomId });
    },
    [emitRoundAck]
  );

  const updateStoryLabel = useCallback(
    async (roomId: string, label: string): Promise<AckResult> => {
      return emitRoundAck("update_story_label", { roomId, label });
    },
    [emitRoundAck]
  );

  const addStoryAgendaItems = useCallback(
    async (roomId: string, labels: string[]): Promise<AckResult> => {
      return emitAck("add_story_agenda_items", { roomId, labels });
    },
    [emitAck]
  );

  const removeStoryAgendaItem = useCallback(
    async (roomId: string, itemId: string): Promise<AckResult> => {
      return emitAck("remove_story_agenda_item", { roomId, itemId });
    },
    [emitAck]
  );

  const moveStoryAgendaItem = useCallback(
    async (roomId: string, itemId: string, direction: "up" | "down"): Promise<AckResult> => {
      return emitAck("move_story_agenda_item", { roomId, itemId, direction });
    },
    [emitAck]
  );

  const startNextStory = useCallback(
    async (roomId: string, itemId: string): Promise<AckResult> => {
      return emitRoundAck("start_next_story", { roomId, itemId });
    },
    [emitRoundAck]
  );

  const transferModerator = useCallback(
    async (roomId: string, targetParticipantId: string): Promise<AckResult> => {
      return emitAck("transfer_moderator", { roomId, targetParticipantId });
    },
    [emitAck]
  );

  const setTimerDuration = useCallback(
    async (roomId: string, durationSeconds: number): Promise<AckResult> => {
      return emitRoundAck("set_timer_duration", { roomId, durationSeconds });
    },
    [emitRoundAck]
  );

  const startTimer = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitRoundAck("start_timer", { roomId });
    },
    [emitRoundAck]
  );

  const pauseTimer = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitRoundAck("pause_timer", { roomId });
    },
    [emitRoundAck]
  );

  const resetTimer = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitRoundAck("reset_timer", { roomId });
    },
    [emitRoundAck]
  );

  const honkTimer = useCallback(
    async (roomId: string): Promise<AckResult> => {
      return emitRoundAck("honk_timer", { roomId });
    },
    [emitRoundAck]
  );

  /** Sent without an ack: a rejected score, such as one for a round that has moved on, is not an error worth showing. */
  const submitArcadeScore = useCallback(
    (roomId: string, roundNumber: number, score: number) => {
      unsavedScore.current = { roomId, roundNumber, score };
      sendUnsavedScore();
    },
    [sendUnsavedScore]
  );

  const updateSettings = useCallback(
    async (roomId: string, settings: Partial<RoomSettings>): Promise<AckResult> => {
      return emitAck("update_settings", { roomId, settings });
    },
    [emitAck]
  );

  return {
    roomState,
    error,
    sessionReplaced,
    joining: Boolean(joiningSocketId && joiningSocketId === socket.id),
    joined: Boolean(socket.connected && joinedSocketId && joinedSocketId === socket.id && !sessionReplaced),
    createRoom,
    joinRoom,
    leaveRoom,
    changeName,
    changeRole,
    changeDeck,
    castVote,
    clearVote,
    revealVotes,
    resetRound,
    reopenVoting,
    nextRound,
    updateStoryLabel,
    addStoryAgendaItems,
    removeStoryAgendaItem,
    moveStoryAgendaItem,
    startNextStory,
    transferModerator,
    setTimerDuration,
    startTimer,
    pauseTimer,
    resetTimer,
    honkTimer,
    submitArcadeScore,
    updateSettings,
  };
}
