import type { ReactNode } from "react";
import type { TFunction } from "i18next";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { DeckInput, DeckType, ParticipantRole } from "@yasp/shared";
import { DEFAULT_DECKS } from "@yasp/shared";
import { AttractMode } from "../components/AttractMode";
import { Banner } from "../components/Banner";
import { ConnectionBadge } from "../components/ConnectionBadge";
import { ConnectionStatusNotice } from "../components/ConnectionStatusNotice";
import { DeckToken } from "../components/DeckToken";
import { DeckCustomizeModal } from "../components/DeckCustomizeModal";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { MusicControl } from "../components/ArcadeSoundControls";
import { ThemePicker } from "../components/ThemePicker";
import { ThemeToggle } from "../components/ThemeToggle";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { getBaseDeckLabel } from "../i18n/decks";
import { getNextRovingValue } from "../lib/rovingFocus";
import { useRoom } from "../hooks/useRoom";
import { COFFEE_CARD_TOKEN, QUESTION_MARK_TOKEN } from "../lib/deckTokens";
import { useSession } from "../hooks/useSession";
import { useSocket } from "../hooks/useSocket";
import { setStoredDisplayName, setStoredRole } from "../lib/storage";

function formatDeckOverrideSummary(deckOverride: DeckInput | null, t: TFunction): ReactNode {
  if (!deckOverride || deckOverride.type !== "custom") {
    return null;
  }

  const hasQuestionMark = deckOverride.cards.includes(QUESTION_MARK_TOKEN);
  const hasCoffee = deckOverride.cards.includes(COFFEE_CARD_TOKEN);
  return (
    <>
      <span>{t("landing.customDeckSummary", { label: deckOverride.label })}</span>
      <span aria-hidden="true"> · </span>
      <span>? {hasQuestionMark ? t("landing.settingOn") : t("landing.settingOff")}</span>
      <span aria-hidden="true"> · </span>
      <DeckToken token={COFFEE_CARD_TOKEN} coffeeText={t("deck.coffee")} />
      <span> {hasCoffee ? t("landing.settingOn") : t("landing.settingOff")}</span>
    </>
  );
}

export function LandingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const connection = useSocket();
  const { sessionId, storedName } = useSession();
  const { createRoom, joinRoom, error } = useRoom(connection.socket, sessionId);

  const [name, setName] = useState(storedName || "");
  const [role, setRole] = useState<ParticipantRole>("voter");
  const [deckType, setDeckType] = useState<Exclude<DeckType, "custom">>("fibonacci");
  const [deckOverride, setDeckOverride] = useState<DeckInput | null>(null);
  const [showDeckModal, setShowDeckModal] = useState(false);
  const [deckModalBaseType, setDeckModalBaseType] = useState<Exclude<DeckType, "custom">>(deckType);
  const [joinRoomId, setJoinRoomId] = useState("");
  const [pendingAction, setPendingAction] = useState<"create" | "join" | null>(null);

  useDocumentTitle(t("documentTitle.landing"));

  const connected = connection.status === "connected";
  const canSubmitIdentity = name.trim().length > 0 && connected;
  const deckOptions = Object.values(DEFAULT_DECKS);
  const deckOverrideSummary = formatDeckOverrideSummary(deckOverride, t);

  const headlines = t("landing.headlines", { returnObjects: true }) as string[];
  const headlineIndex = useRef(Math.floor(Math.random() * headlines.length));
  const headline = headlines[headlineIndex.current];
  const roleOptions = [
    {
      value: "voter",
      label: t("roles.voter.label"),
      helper: t("roles.voter.helper"),
    },
    {
      value: "spectator",
      label: t("roles.spectator.label"),
      helper: t("roles.spectator.helper"),
    },
  ] as const satisfies ReadonlyArray<{ value: ParticipantRole; label: string; helper: string }>;
  const roleOptionRefs = useRef<Record<ParticipantRole, HTMLButtonElement | null>>({
    voter: null,
    spectator: null,
  });
  const customizeButtonRef = useRef<HTMLButtonElement | null>(null);

  const handleRoleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentRole: ParticipantRole) => {
    const nextRole = getNextRovingValue(
      roleOptions.map((option) => option.value),
      currentRole,
      event.key
    );

    if (!nextRole) {
      return;
    }

    event.preventDefault();
    setRole(nextRole);
    roleOptionRefs.current[nextRole]?.focus();
  };

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmitIdentity || pendingAction) {
      return;
    }

    setPendingAction("create");
    try {
      setStoredDisplayName(name.trim());
      setStoredRole(role);

      const deckInputToSend = deckOverride ?? { type: deckType };
      const result = await createRoom(name.trim(), role, deckInputToSend);

      if (result.ok) {
        navigate(`/r/${result.data.roomId}`, { state: { role } });
      }
    } finally {
      setPendingAction(null);
    }
  }

  async function handleJoin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmitIdentity || pendingAction || !joinRoomId.trim()) {
      return;
    }

    const normalizedRoomId = joinRoomId.trim().toUpperCase();

    setPendingAction("join");
    try {
      setStoredDisplayName(name.trim());
      setStoredRole(role);

      const result = await joinRoom(normalizedRoomId, name.trim(), role);

      if (result.ok) {
        navigate(`/r/${normalizedRoomId}`, { state: { role } });
      }
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <div className="page-shell page-shell--centered">
      <a className="skip-link" href="#main">
        {t("common.skipToContent")}
      </a>
      <main id="main" className="landing-page">
        <div className="landing-page__status">
          <ConnectionBadge status={connection.status} compatibilityMode={connection.compatibilityMode} />
          <LanguageSwitcher compact />
          <ThemePicker />
          <MusicControl />
          <ThemeToggle />
        </div>

        <header className="landing-page__hero">
          <div className="landing-page__eyebrow">{t("landing.eyebrow")}</div>
          <h1>{headline}</h1>
          <p>{t("landing.description")}</p>
        </header>

        {connection.showRecoveryNotice && <ConnectionStatusNotice connection={connection} />}

        {error && (
          <Banner tone="error" title={t("landing.errorTitle")}>
            {error.message}
          </Banner>
        )}

        <section className="app-panel identity-panel">
          <div className="section-header">
            <div>
              <h2>{t("landing.identityTitle")}</h2>
            </div>
          </div>

          <label className="field">
            <span className="field__label">{t("landing.displayNameLabel")}</span>
            <input
              className="input"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("landing.displayNamePlaceholder")}
              maxLength={30}
            />
          </label>

          <div className="field">
            <span className="field__label" id="role-label">
              {t("landing.roleLabel")}
            </span>
            <div className="segmented" role="radiogroup" aria-labelledby="role-label">
              {roleOptions.map(({ value, label, helper }) => (
                <button
                  key={value}
                  ref={(element) => {
                    roleOptionRefs.current[value] = element;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={role === value}
                  tabIndex={role === value ? 0 : -1}
                  className={["segmented__option", role === value ? "segmented__option--active" : ""]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => setRole(value)}
                  onKeyDown={(event) => handleRoleKeyDown(event, value)}
                >
                  <span>{label}</span>
                  <small>{helper}</small>
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="landing-page__actions">
          <form
            className="app-panel action-card"
            onSubmit={handleCreate}
            aria-label={t("landing.createRoom")}
          >
            <div className="section-header">
              <div>
                <h2>{t("landing.createRoom")}</h2>
              </div>
            </div>

            <div className="field">
              <div className="landing-page__deck-head">
                <label className="field__label" htmlFor="deck-select">
                  {t("landing.deckLabel")}
                </label>
                <button
                  ref={customizeButtonRef}
                  className="landing-page__customize-trigger"
                  type="button"
                  onClick={() => {
                    setDeckModalBaseType(deckType);
                    setShowDeckModal(true);
                  }}
                >
                  {t("landing.customize")}
                </button>
              </div>
              <select
                id="deck-select"
                className="input"
                value={deckType}
                onChange={(event) => {
                  setDeckType(event.target.value as Exclude<DeckType, "custom">);
                  setDeckOverride(null);
                }}
              >
                {deckOptions.map((deck) => (
                  <option key={deck.type} value={deck.type}>
                    {getBaseDeckLabel(t, deck.type as Exclude<DeckType, "custom">)}
                  </option>
                ))}
              </select>
              {deckOverrideSummary && <p className="landing-page__deck-note">{deckOverrideSummary}</p>}
            </div>

            <button
              className="button button--primary button--full"
              type="submit"
              disabled={!canSubmitIdentity || pendingAction !== null}
            >
              {pendingAction === "create" ? t("landing.creating") : t("landing.createRoom")}
            </button>
          </form>

          <form
            className="app-panel action-card action-card--secondary"
            onSubmit={handleJoin}
            aria-label={t("landing.joinRoom")}
          >
            <div className="section-header">
              <div>
                <h2>{t("landing.joinRoom")}</h2>
              </div>
            </div>

            <label className="field">
              <span className="field__label">{t("landing.roomCodeLabel")}</span>
              <input
                className="input input--code"
                type="text"
                value={joinRoomId}
                onChange={(event) => setJoinRoomId(event.target.value.toUpperCase())}
                placeholder={t("landing.roomCodePlaceholder")}
                maxLength={10}
              />
            </label>

            <button
              className="button button--secondary button--full"
              type="submit"
              disabled={!canSubmitIdentity || !joinRoomId.trim() || pendingAction !== null}
            >
              {pendingAction === "join" ? t("landing.joining") : t("landing.joinRoom")}
            </button>
          </form>
        </div>

        <p className="landing-page__note">{t("landing.roomNote")}</p>
        <a
          href="https://github.com/wleonhardt/YASP"
          target="_blank"
          rel="noopener noreferrer"
          className="landing-page__github-link"
          aria-label={t("meta.github")}
        >
          <svg
            viewBox="0 0 16 16"
            width="1em"
            height="1em"
            fill="currentColor"
            aria-hidden="true"
            className="landing-page__github-icon"
          >
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
        </a>
      </main>

      <AttractMode />

      <DeckCustomizeModal
        open={showDeckModal}
        baseDeckType={deckModalBaseType}
        onClose={() => setShowDeckModal(false)}
        onApply={(customDeck) => {
          setDeckOverride(customDeck);
          setShowDeckModal(false);
        }}
        returnFocusRef={customizeButtonRef}
      />
    </div>
  );
}
