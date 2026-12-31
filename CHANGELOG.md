# Changelog

All notable changes to YASP are documented in this file.

## [Unreleased]

### Features

- Choose Create or Join alongside the display name. Switching keeps the
  draft room code and deck choice.
- Change your name, role or deck preset from session preferences when
  permitted. Changing the deck requires confirmation and resets the ballot
  and timer.
- Arcade mode is the new default look: eight retro themes that the whole room
  shares and that change every round, with a personal theme lock
- Calm mode keeps the previous dark and light themes, one click away
- Pixel cursors, animated backdrops, and a "ROUND N" card for each theme
- Effects for room events: vote lasers, reveal explosions, consensus
  fireworks, a honk shockwave, and banners for a perfect or split vote
- Sound effects synthesized in the browser, and a 10 to 12 minute song per theme,
  both off until the person opts in on the "Press Start" screen
- A music volume slider next to the music button, and in the session menu
- Six mini-games to play while waiting for the reveal, with a room
  high-score table that is never stored beyond the room
- Attract mode on an idle landing page
- Effects tiers (Full, Lite, Off) chosen from the device, a frame-time
  watchdog, and a manual setting

### Fixes

- Arcade vote cards and the value beside “Your vote” use the Press Start 2P
  pixel font for short values so 2, 5 and the T-shirt size S are easier
  to tell apart.
- Leave and disconnect cleanup clear both game score columns for removed
  participants. Completed estimates keep their original roster.
- The asynchronous memory store isolates nested room data on reads and writes.
- A background tab waits until it is visible to start enabled music.
  Mini-games stop drawing on blur or hide and resume without replaying input.
- The landing page and session report explain what the browser can save
  and when room estimates expire in all nine languages.
- Create and Join open the room on the existing connection. On phones,
  the room opens at the top so moderator controls are visible.
- Vote updates omit unchanged session reports. Reconnecting restores all
  completed attempts, including revisions made after re-opening voting.
- Pressing Escape or a number on Play again keeps the selected vote.
- Phones show a settings gear, and moderators can reach the agenda and
  permissions from the round heading before and after reveal.
- Room failures use the selected language, including unknown server errors.
- Effects Off and Calm skip round wipes without replaying them later.
- Timer cues play once in each enabled tab, even with the timer hidden or
  the moderator drawer closed. Start quiet also mutes incoming timer sounds.
- Reports keep keyboard focus during live updates. Reset preserves completed
  attempts, and Re-open revises only the latest attempt.
- Average now shows the arithmetic mean. Nearest card shows the deck
  suggestion. CSV and JSON retain existing rounded fields and add the
  mean and attempt number.
- The ten-second timer stays out of the way until used. Tabbing through
  unchanged fields keeps a paused countdown intact.
- Existing spectators can reconnect after spectator admission closes. A
  delayed disconnect cannot remove a newer tab's connection.
- Revealed results lead with the outcome, including on phones. A summary
  lists every card that received votes before the scrollable chart.

- Revealed estimates and exports retain the names, votes and timestamp from
  reveal, even after participants leave.
- Round changes stop old timers. Delayed votes and duplicate story advances
  cannot change a later estimate. Reload older open tabs after deployment.
- The first arrival can moderate an unattended room until the host returns.
- Reconnecting preserves the last confirmed vote and respects tab takeover.
  Unanswered commands release controls and full invitations offer a retry.
- Storage failures no longer block quiet entry. Preferences and games keep
  their keyboard input, and small screens keep the deck clear of room actions.

### Accessibility

- Arcade decoration is hidden from assistive technology and ignores the
  pointer
- Reduced motion and forced colours turn effects, the round card, and attract
  mode off
- Every arcade theme is tested for 4.5:1 text contrast, including over its
  animated backdrop

## [1.0.0] - 2026-05-08

Initial public release of YASP (Yet Another Scrum Poker).

### Features

- Real-time planning poker via WebSockets
- Multiple deck presets (Fibonacci, T-shirt sizes, powers of two) plus custom decks
- Moderator controls: reveal, reset, next round, timer
- Shared round timer with presets, pause, and auto-reveal
- Spectator mode (join without voting)
- Reconnect-friendly — rejoin mid-session without losing state
- Moderator transfer and automatic handoff on disconnect
- Round results with average, median, mode, spread, and consensus indicator
- Story agenda queue: add, reorder, and bulk-import stories
- Session report with per-round history and story labels
- Localised in 9 languages (English, French, German, Spanish, Japanese,
  Chinese Simplified, Brazilian Portuguese, Russian, Swahili)
- Keyboard-navigable UI with live-region announcements (WCAG 2.1 AA)
- Self-hosted via Docker — no database, no Redis, no external services
- MIT licence

[1.0.0]: https://github.com/wleonhardt/YASP/releases/tag/v1.0.0
