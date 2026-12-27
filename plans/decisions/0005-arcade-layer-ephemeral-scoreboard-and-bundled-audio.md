# ADR 0005: Arcade Layer — Ephemeral Scoreboard Event and Bundled Audio

- Status: accepted
- Date: 2026-12-07
- Relates to: ADR 0003, [arcade-overhaul.md](../arcade-overhaul.md)

## Context

The arcade overhaul turns YASP into a set of rotating 80s arcade themes with
effects, music, and mini-games. Almost all of it is client-only presentation
derived from the existing `PublicRoomState`.

Two parts are structural and need a recorded decision:

1. The owner chose a shared room scoreboard for the mini-games. Scores must
   reach other participants, which means a new client-to-server event and a
   new field on `PublicRoomState`.
2. Music ships as audio files. This is the first time the app serves media,
   and it adds several megabytes of binary assets to the repository and image.

`AGENTS.md` requires an ADR before a structural or pattern change, and it
restricts state to TTL-bound active room state.

## Decision

### Scoreboard

Add one event and one state field.

- `submit_arcade_score { roomId, roundNumber, score }` is defined in
  `shared/src/events.ts` and validated in `server/src/transport/validators.ts`.
- The server accepts a score only when the sender is a participant in the
  room, `roundNumber` equals the room's current round, and `score` is an
  integer from 0 to 999,999. It stores the participant's best score for the
  round. Anything else is rejected with an existing error code.
- `PublicRoomState.arcade` exposes `roundScores` and `sessionTotals`, both
  keyed by participant id. Round scores roll into session totals and clear
  when the round advances.
- Scores are part of the room record. They live in process memory or inside
  the existing `yasp:room:{roomId}` Redis value, and they expire with the
  room. No new Redis key, no history, and no cross-room leaderboard.
- The existing per-socket and per-IP rate limits apply. The client submits at
  most twice per round.
- Scores are self-reported and unverified. They are entertainment, and nothing
  in the estimation flow reads them.

The theme and the mini-game for a round are derived on the client from
`roomId` and `roundNumber`. The server does not know or store either.

### Bundled audio

- Music tracks are static AAC files in the client bundle, served by the app
  from its own origin. No CDN, object store, or third-party host.
- The CSP is not changed. `media-src` falls back to `default-src 'self'`.
- No audio is requested and no `AudioContext` is created until the user opts
  in to sound.
- Sound effects are synthesized in the browser and add no assets.

## Consequences

- The server gains a small, bounded write path that is not part of
  estimation. It must stay isolated from voting logic so a scoreboard bug
  cannot affect a round.
- `PublicRoomState` grows by one always-present object,
  and both state backends must serialize it.
- The repository and the Docker image grow by roughly 9 MB.
- A cheating client can post any score up to the cap. This is accepted.
- Real-time multiplayer games, persistent high scores, and a moderator switch
  to disable games room-wide are out of scope. Each would need its own
  decision.
