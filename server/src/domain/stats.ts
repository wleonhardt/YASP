import type { RevealStats, VoteValue } from "@yasp/shared";

import { isNumericCard } from "@yasp/shared";

export function getArithmeticMean(values: (string | null)[]): number | null {
  const numeric = values.filter(isNumericCard).map(Number);
  return numeric.length ? numeric.reduce((sum, value) => sum + value, 0) / numeric.length : null;
}

function getNumericDeckValues(deckCards: string[]): number[] {
  return Array.from(
    new Set(
      deckCards
        .filter(isNumericCard)
        .map((value) => Number(value))
        .sort((a, b) => a - b)
    )
  );
}

function roundToNearestDeckValue(mean: number, deckValues: number[]): number {
  let nearest = deckValues[0];

  for (const candidate of deckValues.slice(1)) {
    const nearestDistance = Math.abs(mean - nearest);
    const candidateDistance = Math.abs(mean - candidate);

    if (
      candidateDistance < nearestDistance ||
      (candidateDistance === nearestDistance && candidate > nearest)
    ) {
      nearest = candidate;
    }
  }

  return nearest;
}

export function computeStats(votes: Map<string, VoteValue>, deckCards: string[]): RevealStats {
  const values = Array.from(votes.values());
  const totalVotes = values.length;

  if (totalVotes === 0) {
    return {
      totalVotes: 0,
      numericAverage: null,
      arithmeticMean: null,
      distribution: {},
      consensus: false,
      mostCommon: null,
    };
  }

  // Distribution
  const distribution: Record<string, number> = {};
  for (const v of values) {
    distribution[v] = (distribution[v] || 0) + 1;
  }

  const arithmeticMean = getArithmeticMean(values);
  const deckNumericValues = getNumericDeckValues(deckCards);
  const numericAverage =
    arithmeticMean !== null && deckNumericValues.length
      ? roundToNearestDeckValue(arithmeticMean, deckNumericValues)
      : null;

  // Consensus: all votes identical and at least one vote
  const consensus = totalVotes > 0 && new Set(values).size === 1;

  // Most common: single winner mode
  let mostCommon: string | null = null;
  let maxCount = 0;
  let tieAtMax = false;
  for (const [label, count] of Object.entries(distribution)) {
    if (count > maxCount) {
      maxCount = count;
      mostCommon = label;
      tieAtMax = false;
    } else if (count === maxCount) {
      tieAtMax = true;
    }
  }
  if (tieAtMax) {
    mostCommon = null;
  }

  return {
    totalVotes,
    numericAverage,
    arithmeticMean,
    distribution,
    consensus,
    mostCommon,
  };
}
