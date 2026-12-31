import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEffectsTier } from "../arcade/fx/tier";
import { useTheme } from "../hooks/useTheme";

/**
 * The "ROUND N" title card that wipes across the screen when a round starts.
 * It covers the page at the moment the theme changes and then slides away, so
 * the new theme is revealed rather than popping in.
 *
 * It is decoration only: hidden from assistive technology, never in the way
 * of the pointer, and not shown at all with reduced motion or forced colours
 * (see `.round-card` in arcade.css). The existing live region announces the
 * round.
 */
export function RoundCard({ roundNumber }: { roundNumber: number }) {
  const { t } = useTranslation();
  const { isCalm } = useTheme();
  const tier = useEffectsTier();
  const enabled = !isCalm && tier !== "off";
  const [seen, setSeen] = useState(roundNumber);
  const [showing, setShowing] = useState<number | null>(null);

  if (roundNumber !== seen) {
    setSeen(roundNumber);
    setShowing(enabled && roundNumber > seen ? roundNumber : null);
  } else if (!enabled && showing !== null) {
    // Cancelling the animation unmounts it, so animationend will never fire.
    setShowing(null);
  }

  if (!enabled || showing === null) {
    return null;
  }

  return (
    <div key={showing} className="round-card" aria-hidden="true" onAnimationEnd={() => setShowing(null)}>
      {t("room.round", { count: showing })}
    </div>
  );
}
