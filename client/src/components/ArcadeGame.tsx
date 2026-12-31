import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useArcadeSound } from "../arcade/audio/preferences";
import { loadGame, pickGame } from "../arcade/games";
import type { Game } from "../arcade/games/types";
import { useTheme } from "../hooks/useTheme";
import { GameCanvas } from "./GameCanvas";

/** Long enough that someone still tapping or pressing Space as a game ends sees how it ended. */
const RESTART_DELAY_MS = 600;

type ArcadeGameProps = {
  roomId: string;
  roundNumber: number;
  /** This person's best score so far this round, as the server has it. */
  bestScore: number;
  onSubmitScore: (roundNumber: number, score: number) => void;
};

/**
 * The mini-game offered while a round waits for its reveal. Mount it with
 * `key={roundNumber}`: it is built to live for exactly one round.
 *
 * Nothing loads or takes focus until the person presses Play. A score is
 * sent when a game ends and when the panel goes away (the reveal), and only
 * if it beats what was already sent.
 */
export function ArcadeGame({ roomId, roundNumber, bestScore, onSubmitScore }: ArcadeGameProps) {
  const { t } = useTranslation();
  const { isCalm } = useTheme();
  const soundEffects = useArcadeSound()?.effects === true;
  const gameId = pickGame(roomId, roundNumber);
  const [game, setGame] = useState<Game | null>(null);
  const [lastScore, setLastScore] = useState<number | null>(null);
  const score = useRef(0);
  const submitted = useRef(bestScore);
  const endedAt = useRef(-Infinity);
  const playButtonRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  const howToId = useId();

  const submit = useCallback(() => {
    if (score.current > submitted.current) {
      submitted.current = score.current;
      onSubmitScore(roundNumber, score.current);
    }
  }, [onSubmitScore, roundNumber]);

  useEffect(() => submit, [submit]);

  // The canvas had focus; hand it to the button that replaces it.
  useLayoutEffect(() => {
    if (!game && lastScore !== null) {
      playButtonRef.current?.focus();
    }
  }, [game, lastScore]);

  if (isCalm) {
    return null;
  }

  const start = async () => {
    if (performance.now() - endedAt.current < RESTART_DELAY_MS) {
      return;
    }
    score.current = 0;
    setGame(await loadGame(gameId, roomId, roundNumber));
  };

  const end = () => {
    submit();
    endedAt.current = performance.now();
    setLastScore(score.current);
    setGame(null);
  };

  const name = t(`arcadeGame.games.${gameId}.name`);

  return (
    <section className="app-panel arcade-game" data-room-shortcuts="off" aria-labelledby={titleId}>
      <div className="section-header">
        <div>
          <p className="section-label">{t("arcadeGame.label")}</p>
          <h2 id={titleId}>{name}</h2>
        </div>
      </div>
      <p id={howToId} className="arcade-game__how-to">
        {t(`arcadeGame.games.${gameId}.howTo`)}
      </p>
      {game ? (
        <GameCanvas
          game={game}
          label={name}
          describedBy={howToId}
          soundEffects={soundEffects}
          onScore={(next) => {
            score.current = next;
          }}
          onEnd={end}
        />
      ) : (
        <div className="arcade-game__attract">
          {lastScore !== null ? <p role="status">{t("arcadeGame.gameOver", { score: lastScore })}</p> : null}
          <button ref={playButtonRef} className="button button--primary" type="button" onClick={start}>
            {lastScore === null ? t("arcadeGame.play") : t("arcadeGame.playAgain")}
          </button>
          {bestScore > 0 ? <p>{t("arcadeGame.best", { score: bestScore })}</p> : null}
        </div>
      )}
    </section>
  );
}
