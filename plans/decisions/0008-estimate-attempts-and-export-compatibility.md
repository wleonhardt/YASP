# ADR 0008 · Estimate attempts and export compatibility

Status: Accepted

## Context

The same display round can have several completed estimates. Using its number
alone as a report key made repeated attempts ambiguous. The original average
field holds a rounded card, so changing its meaning would silently change
existing integrations.

## Decision

Within the lifetime of a room, identify a completed estimate by the pair
`(roundNumber, attemptNumber)`. Attempts start at 1. Reset retains all
completed attempts. A subsequent reveal adds one. Re-open withdraws only
the latest attempt, allowing the team to revise it under the same number.
The next round starts again at attempt 1. Reset before a reveal adds nothing.
The count of completed rounds uses distinct round numbers.

The server computes the mean across numeric cards only. The deck suggestion
is the nearest numeric card, with exact ties going to the larger card.
Without numeric votes both are unavailable. Unavailable values appear as
`null` in JSON and empty cells in CSV. Presentation uses up to six significant
digits for the mean. Exports keep the full numeric value.

| Format | Arithmetic mean | Nearest card | Attempt |
| --- | --- | --- | --- |
| Round and session JSON | `stats.arithmeticMean` | `stats.numericAverage` | `attemptNumber` |
| Session CSV | `arithmetic_mean` | `average` | `attempt_number` |
| Round CSV | `Arithmetic Mean` | `Nearest Card` | `Attempt` |

New CSV columns follow existing columns. Consumers that require an exact
column count need to allow the added fields. The printed report, clipboard
summary and visible results use Average and Nearest card as separate labels.

## Consequences

Older active Redis snapshots get their attempt numbers from reveal order
and their means from frozen votes when loaded. This change uses existing
TTL-bound snapshots. Room expiry, storage keys and the single-instance
deployment model stay unchanged. The revision used to reject stale commands
in [ADR 0007](0007-round-revisions-and-reveal-snapshots.md) remains separate
from report numbering.
