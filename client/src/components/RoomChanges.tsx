import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  DEFAULT_DECKS,
  type AckResult,
  type DeckType,
  type ErrorCode,
  type PublicRoomState,
  type ParticipantRole,
} from "@yasp/shared";
import type { useRoom } from "../hooks/useRoom";
import { getDeckLabel } from "../i18n/decks";
import { roomErrorMessage } from "../i18n/roomErrors";
import { getSelf } from "../lib/room";
import { setStoredDisplayName, setStoredRole } from "../lib/storage";

type Props = Pick<ReturnType<typeof useRoom>, "changeName" | "changeRole" | "changeDeck"> & {
  state: PublicRoomState;
  disabled: boolean;
};

export function RoomChanges({ state, disabled, changeName, changeRole, changeDeck }: Props) {
  const { t } = useTranslation();
  const self = getSelf(state);
  const [name, setName] = useState<string>();
  const [deck, setDeck] = useState<{ type: DeckType; revision: number }>();
  const [requestedRole, setRequestedRole] = useState<ParticipantRole>();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<ErrorCode | "saved">();
  const roleNote = useId();
  const deckNote = useId();
  if (!self) return null;

  const { allowNameChange, allowSelfRoleSwitch, allowSpectators, deckChangePolicy } = state.settings;
  const canSwitch = allowSelfRoleSwitch && (allowSpectators || self.role === "spectator");
  const canChangeDeck = self.isModerator || deckChangePolicy === "anyone";
  if (!allowNameChange && !canSwitch && !canChangeDeck) return null;

  const locked = disabled || pending;
  const trimmed = (name ?? self.name).trim();
  const role = requestedRole ?? self.role;
  const switchRole = role !== self.role;
  const removesVote = switchRole && role === "spectator" && self.hasVoted && !state.revealed;
  // A different round must never inherit confirmation of a destructive change.
  const selected = deck?.revision === state.roundRevision ? deck.type : state.deck.type;
  const changesDeck = selected !== state.deck.type && selected !== "custom";

  async function apply(command: () => Promise<AckResult>, onSuccess: () => void) {
    if (locked) return;
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await command();
      if (result.ok) onSuccess();
      setFeedback(result.ok ? "saved" : result.error.code);
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="room-changes" onChange={() => setFeedback(undefined)}>
      <summary>{t("roomChanges.title")}</summary>
      {allowNameChange && (
        <form
          className="room-changes__field"
          onSubmit={(event) => {
            event.preventDefault();
            if (!trimmed || trimmed === self.name) return;
            void apply(
              () => changeName(state.id, trimmed),
              () => {
                setStoredDisplayName(trimmed);
                setName(undefined);
              }
            );
          }}
        >
          <label className="field">
            <span className="field__label">{t("landing.displayNameLabel")}</span>
            <input
              className="input"
              value={name ?? self.name}
              maxLength={30}
              required
              disabled={locked}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </label>
          <button
            type="submit"
            className="button button--secondary"
            disabled={locked || !trimmed || trimmed === self.name}
          >
            {t("roomChanges.rename")}
          </button>
        </form>
      )}
      {canSwitch && (
        <div className="room-changes__field">
          <label className="field">
            <span className="field__label">{t("landing.roleLabel")}</span>
            <select
              className="input"
              value={role}
              disabled={locked}
              onChange={(event) =>
                setRequestedRole(event.currentTarget.value === "spectator" ? "spectator" : "voter")
              }
            >
              <option value="voter">{t("roles.voter.label")}</option>
              <option value="spectator">{t("roles.spectator.label")}</option>
            </select>
          </label>
          {removesVote && (
            <p id={roleNote} className="room-utility__hint">
              {t("roomChanges.removeVote")}
            </p>
          )}
          <button
            type="button"
            className="button button--secondary"
            disabled={locked || !switchRole}
            aria-describedby={removesVote ? roleNote : undefined}
            onClick={() =>
              void apply(
                () => changeRole(state.id, role),
                () => {
                  setStoredRole(role);
                  setRequestedRole(undefined);
                }
              )
            }
          >
            {t("roomChanges.switchRole")}
          </button>
        </div>
      )}
      {canChangeDeck && (
        <div className="room-changes__field">
          <label className="field">
            <span className="field__label">{t("landing.deckLabel")}</span>
            <select
              className="input"
              value={selected}
              disabled={locked}
              onChange={(event) =>
                setDeck({ type: event.currentTarget.value as DeckType, revision: state.roundRevision })
              }
            >
              {state.deck.type === "custom" && <option value="custom">{state.deck.label}</option>}
              {Object.values(DEFAULT_DECKS).map((preset) => (
                <option key={preset.type} value={preset.type}>
                  {getDeckLabel(t, preset)}
                </option>
              ))}
            </select>
          </label>
          {changesDeck && (
            <p id={deckNote} className="room-utility__hint">
              {t("roomChanges.reset")}
            </p>
          )}
          <button
            type="button"
            className="button button--secondary"
            disabled={locked || !changesDeck}
            aria-describedby={changesDeck ? deckNote : undefined}
            onClick={() => {
              if (changesDeck)
                void apply(
                  () => changeDeck(state.id, { type: selected }),
                  () => setDeck(undefined)
                );
            }}
          >
            {t("roomChanges.changeDeck")}
          </button>
        </div>
      )}
      <div role="status">
        {feedback && (feedback === "saved" ? t("roomChanges.saved") : roomErrorMessage(t, feedback))}
      </div>
    </details>
  );
}
