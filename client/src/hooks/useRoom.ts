import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type {
  PublicRoomState,
  AckResult,
  ServerErrorEvent,
  ParticipantRole,
  RoomSettings,
  RoundCommands,
  SubmitArcadeScoreInput,
} from "@yasp/shared";
import type { CreateRoomOutput, JoinRoomOutput, DeckInput } from "@yasp/shared";

export function useRoom(socket: Socket, sessionId: string) {
  const [roomState, setRoomState] = useState<PublicRoomState | null>(null);
  const [error, setError] = useState<ServerErrorEvent | null>(null);
  const [sessionReplaced, setSessionReplaced] = useState(false);
  /** The last mini-game score the server has not confirmed. */
  const unsavedScore = useRef<SubmitArcadeScoreInput | null>(null);

  useEffect(() => {
    const onRoomState = (state: PublicRoomState) => {
      setRoomState(state);
      setError(null);
    };

    const onServerError = (err: ServerErrorEvent) => {
      if (err.code === "SESSION_REPLACED") {
        setSessionReplaced(true);
      }
      setError(err);
    };

    socket.on("room_state", onRoomState);
    socket.on("server_error", onServerError);

    return () => {
      socket.off("room_state", onRoomState);
      socket.off("server_error", onServerError);
    };
  }, [socket]);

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
    <T = undefined>(event: string, payload: unknown): Promise<AckResult<T>> => {
      return new Promise((resolve) => {
        socket.emit(event, payload, (result: AckResult<T>) => {
          resolve(surfaceAckError(result));
        });
      });
    },
    [socket, surfaceAckError]
  );

  const createRoom = useCallback(
    async (
      displayName: string,
      role: ParticipantRole,
      deck?: DeckInput
    ): Promise<AckResult<CreateRoomOutput>> => {
      return emitAck<CreateRoomOutput>("create_room", {
        sessionId,
        displayName,
        requestedRole: role,
        deck,
      });
    },
    [emitAck, sessionId]
  );

  /** Fails quietly: a lost mini-game score is not worth an error banner. */
  const sendUnsavedScore = useCallback(() => {
    const input = unsavedScore.current;
    if (input) {
      socket.emit("submit_arcade_score", input, (result: AckResult) => {
        if (result.ok && unsavedScore.current === input) {
          unsavedScore.current = null;
        }
      });
    }
  }, [socket]);

  const joinRoom = useCallback(
    async (
      roomId: string,
      displayName: string,
      role: ParticipantRole
    ): Promise<AckResult<JoinRoomOutput>> => {
      setSessionReplaced(false);
      const result = await emitAck<JoinRoomOutput>("join_room", {
        roomId,
        sessionId,
        displayName,
        requestedRole: role,
      });
      if (result.ok) {
        // A score sent while the connection was down is refused until the room is rejoined.
        sendUnsavedScore();
      }
      return result;
    },
    [emitAck, sendUnsavedScore, sessionId]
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
          error: { code: "STALE_ROUND", message: "Waiting for room state" },
        });
      }
      return emitAck(event, { ...input, roundRevision });
    },
    [emitAck, roundRevision]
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
    createRoom,
    joinRoom,
    leaveRoom,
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
