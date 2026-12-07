import type { PublicRoomState } from "@yasp/shared";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "../hooks/useTheme";

/** Everyone's mini-game score for the round just revealed, and for the session. */
export function ArcadeScoreboard({ state }: { state: PublicRoomState }) {
  const { t } = useTranslation();
  const { isCalm } = useTheme();
  const titleId = useId();

  const rows = state.participants
    .map((participant) => {
      const round = state.arcade.roundScores[participant.id] ?? 0;
      return {
        id: participant.id,
        name: participant.name,
        round,
        session: (state.arcade.sessionTotals[participant.id] ?? 0) + round,
      };
    })
    .filter((row) => row.session > 0)
    .sort((a, b) => b.round - a.round || b.session - a.session);

  if (isCalm || rows.length === 0) {
    return null;
  }

  return (
    <section className="app-panel arcade-scoreboard" aria-labelledby={titleId}>
      <h2 id={titleId}>{t("arcadeGame.highScores")}</h2>
      <table className="round-report-modal__table">
        <thead>
          <tr>
            <th scope="col">{t("arcadeGame.playerColumn")}</th>
            <th scope="col">{t("arcadeGame.roundColumn")}</th>
            <th scope="col">{t("arcadeGame.sessionColumn")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.name}</td>
              <td>{row.round}</td>
              <td>{row.session}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
