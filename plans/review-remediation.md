# YASP review implementation plan

The December review used 65e3373. The tree at main 9e4d831 is identical.
Keep the original IDs below stable. Each checkbox names the change and the
behavior that closes it. All work stays within the existing single-instance,
TTL-bound room model. A checked item means implemented and tested locally.

## Progress

**40 of 40 verified locally** on `fix/review-rounds-and-sessions`.
All five phases are complete. Phase 1 also covered contrast (32) and
mobile journeys (33), counted in the Phase 4 total.

| Phase | Scope | Complete | Exit check |
| --- | --- | --- | --- |
| 1 | Estimates, session recovery and mobile reachability | 12/12 | Independent clients agree on the result after tab, connection and roster changes. |
| 2 | Reports and interactions | 10/10 | Reports, timers and role changes agree across both clients and state backends. |
| 3 | Entry, settings and sound | 7/7 | First-time and returning participants can find and use the same controls in two locales. |
| 4 | Coverage and transport | 6/6 | A failed setup fails CI and a long session has measured, bounded vote traffic. |
| 5 | Consistency and resource use | 5/5 | Cleanup, storage isolation and background behavior pass lifecycle tests. |

The remaining release steps are branch review, required CI checks and
approval. Local verification does not establish deployment status.

## Phase 1a · High priority · Protect each estimate

Start with the server contract. Use the existing session snapshot at reveal
and make stale operations harmless before changing reconnect behavior.

- [x] **01** Freeze results, votes and exports at reveal. A 3–8 split survives a departure and a late join while the live roster changes.
- [x] **02** Stop both reveal schedules at transitions. Fire an obsolete deadline after an early reveal and advance. The next round stays hidden.
- [x] **03** Bind votes, transitions and timer actions to the displayed round revision. Reject duplicate story advances, changed queue heads and delayed votes, including after a same-number reset.
- [x] **04** Assign an interim moderator when someone joins an unattended room. Check restoration, explicit transfer and offline targets.

## Phase 1b · High priority · Recover sessions without changing votes

Build on the revision checks. Verify with independent browser contexts, network interruptions and controlled acknowledgements.

- [x] **05** Render the confirmed vote. Disable actions through offline and rejoining states and verify an offline click never reaches the server.
- [x] **06** Give overlays and games ownership of their keys. Escape closes Preferences and a second client still sees the vote.
- [x] **09** Retain audio choice and identity in memory when storage fails. A first visit can dismiss Press Start and create a room as moderator.
- [x] **10** Keep a replaced tab read-only through reconnection. Only successful explicit takeover can reclaim control.
- [x] **11** Bound acknowledgement waits and recover interrupted joins on a new connection. Release pending controls after failure and never replay creation automatically.
- [x] **12** Give full-room invitations a localized explanation, Retry and Back. Test remembered and manually entered names.

## Phase 1c · High priority · Restore reachability

Exercise the real room after the session changes. Check phone widths of 320, 375 and 390 px plus a short desktop viewport.

- [x] **07** Keep the voting deck clear of the timer and actions for both roles. Check the button hit target with a long deck.
- [x] **08** Fit Preferences to the available height. Reach Close and Language by touch and keyboard with scrolling locked behind the sheet.

## Phase 2 · Medium priority · Reports and interaction

The [report decisions](decisions/0008-estimate-attempts-and-export-compatibility.md) preserve earlier estimates after Reset and keep rounded export fields compatible.

- [x] **13** Preserve focus inside both reports during room broadcasts. Return focus once on dismissal.
- [x] **14** Separate arithmetic mean and nearest-card suggestion. Align UI, clipboard, exports and spec for numeric and mixed decks.
- [x] **15** Retain each completed attempt on Reset and revise the latest on Re-open. Verify distinct report keys, labels and counts.
- [x] **16** Reuse the server reveal timestamp. Late joiners see the same instant in both reports.
- [x] **17** Submit duration only when changed. Tabbing through paused controls preserves remaining time.
- [x] **18** Apply spectator admission to new arrivals. Reconnect an existing spectator after admission closes.
- [x] **19** Check disconnect ownership inside the queued Redis update. A stale disconnect cannot clear a replacement socket.
- [x] **20** Lead with the outcome on narrow screens. Show viewers a short waiting state in place of unavailable actions.
- [x] **21** Summarize all nonzero buckets before the scrolling chart. A 5–21 split shows both votes at 375 px.
- [x] **22** Share the default duration. Hide the untouched timer strip and show it after use.

## Phase 3 · Medium priority · Entry, settings and sound

Test first-time and returning visitors in English and a longer translated locale. Include silent and sound-enabled participants.

- [x] **23** Offer Create and Join beside the name. Enter a code without scrolling past deck configuration.
- [x] **24** Welcome first-time invitees. Reserve failed-join wording for a rejected attempt.
- [x] **25** Make preferences and moderator controls identifiable before and after reveal. Check volume and agenda discovery on mobile.
- [x] **26** Match deck, name and role policies to actual controls. Verify allowed and denied paths or hide unavailable options.
- [x] **27** Localize server failures by code and provide a translated fallback. Check invalid input, missing rooms and denied actions in nine locales.
- [x] **28** Suppress round wipes on Effects Off and discard transitions skipped during Calm.
- [x] **29** Give timer sounds one room-level listener. Verify a single remote Beep per enabled listener with the drawer open and closed.

## Phase 4 · Medium priority · Test coverage and transport

Run a longer session after the report and reconnect contracts settle. Add regression coverage alongside earlier fixes whenever practical.

- [x] **30** Fail tests on unsuccessful setup. Inject a failed join and verify dependent assertions cannot silently disappear.
- [x] **31** Discover script tests automatically. Include the three advisory-summary cases in the normal CI command.
- [x] **32** Remove the activation contrast race. Check immediate enabled contrast and all ten settled themes with Axe.
- [x] **33** Add narrow-viewport journeys with hit testing, sheet reachability, focus and two-person reveal checks.
- [x] **34** Measure and bound vote payload growth. Synchronize completed snapshots on join and changes, including invalidation on re-open, without exposing another participant's private fields.
- [x] **35** Reuse the acknowledged connection and room across navigation. Count one join per arrival with explicit cleanup on leave.

## Phase 5 · Lower priority · Consistency and resource use

- [x] **36** Share participant removal across leave and both cleanup paths. Expired players disappear from both score maps.
- [x] **37** Isolate nested async memory reads. Unsaved changes cannot alter the next read.
- [x] **38** Register music lifecycle handling before first visibility. Activate a background tab and check one permitted resume.
- [x] **39** Stop drawing on blur or hide. Resume without elapsed-time jumps or stuck controls.
- [x] **40** Explain browser preferences and room expiry accurately. Check all locale variants against observed storage behavior.

## Phase 1 verification

- [Room service](../server/src/__tests__/room-service.test.ts) and [live Redis](../server/src/__tests__/redis-runtime.integration.test.ts) cover reveal, timer, moderator and stale-command behavior. The four-participant simulation completed all three rounds and rejected spectator voting and non-moderator reveal as expected. The single-instance state model is unchanged.
- [Hook tests](../client/src/hooks/useRoom.test.tsx) cover lost replies, offline voting, takeover failure and newer broadcasts. [Room journeys](../tests/a11y/room-recovery.spec.ts) cover separate browser contexts, dropped requests, full invitations, write-denied storage and keyboard input. The full-room tests simulate a capacity rejection and use real connections for retries.
- Chromium checked 320 × 568, 375 × 667, 390 × 844 and 1280 × 720. The responsive checks use Neon Grid. The Axe suite runs across all ten themes, with arcade-only checks skipped in Calm. Physical-device checks remain in [next-up](next-up.md).
- Build, required lint, formatting, nine-locale validation and 815 script and Vitest checks passed. Playwright passed 84 with four intended skips. Advisory strict lint reported 131 errors against 145 on the base tree.
- Deploy both sides together and reload older tabs. See [ADR 0007](decisions/0007-round-revisions-and-reveal-snapshots.md) and the [runbook](../docs/operations-runbook.md#deploying-round-revisions).

## Phase 2 verification

- [Browser journeys](../tests/a11y/room-recovery.spec.ts) exercise both report dialogs during another participant's departure, keyboard navigation across paused timer fields, and a 5–21 split on two 375 × 667 screens. Both results panels pass Axe. Widening the viewport removes the scroll hint.
- The [report tests](../client/src/lib/roundReport.test.ts) cover numeric fields, CSV positions, JSON and clipboard summaries. [Room service tests](../server/src/__tests__/room-service.test.ts) check repeated estimates, spectator continuity and unchanged durations.
- [State contract tests](../server/src/__tests__/async-room-store.contract.test.ts) verify older active records and disconnect ownership with queued replacement on async memory, mock Redis and live Redis. The [live runtime suite](../server/src/__tests__/redis-runtime.integration.test.ts) checks repeated attempts over Socket.IO.
- Required lint, formatting, production build, TypeScript checks for browser tests, nine-locale validation and 826 script and Vitest checks passed. Playwright passed 88 checks with four expected arcade-only skips in Calm themes. Advisory strict lint reports 130 errors, down from 131 after Phase 1.
- Consumers that hardcode CSV column counts must allow the new trailing fields. The [field guide](decisions/0008-estimate-attempts-and-export-compatibility.md) lists the preserved and new names.

## Phase 3 verification

- [Browser journeys](../tests/a11y/room-recovery.spec.ts) cover first-time
  and returning room entry at 390 × 844. At 320 × 568 the English and German
  checks reach music volume and Track stories before and after reveal,
  verify focus return, and check that the room code clears the other buttons.
  A separate Axe pass on the expanded preferences at 375 × 667 found no
  violations or horizontal overflow with the deck reset warning visible.
- Two tabs exercise live permission grants and denials, renaming, spectator
  switching and a deck reset. In-room deck selection uses the built-in
  presets. The custom deck editor remains on the creation form. All three
  commands use existing server validation. Changing the round revision
  invalidates an unconfirmed deck selection.
- [Error tests](../client/src/i18n/roomErrors.test.ts) cover all nine locales.
  The German browser case submits a code for a missing room. The client translates
  error codes at display time and uses a generic fallback for unknown codes.
- [Round card tests](../client/src/components/RoundCard.test.tsx) cover
  cancelled and skipped wipes. A browser check uses Effects Off with
  reduced motion explicitly disabled.
- [Timer tests](../client/src/components/RoomTimer.test.tsx) cover closed
  and open drawers, reconnect, muting and repeat broadcasts. A browser
  test records one scheduled Beep per enabled tab and none in a Start quiet
  tab. This checks playback scheduling without requiring a microphone.
  The shared listener in [TimerStrip](../client/src/components/TimerStrip.tsx)
  stays mounted even when the timer strip is hidden.
- The theme sweep reproduced an edge case in finding 06. A game could
  finish while Axe ran, moving focus to Play again before Escape. The
  entire game panel now owns its keys. [Accessibility checks](../tests/a11y/accessibility.smoke.spec.ts)
  exercise Escape and a number key on Play again and verify the vote stays selected.
- The local production build, required lint, formatting, browser test
  type check and nine-locale check passed. All 845 script and Vitest tests
  passed, including live Redis. Playwright passed 96 checks across ten
  themes with four expected Calm skips. Advisory strict lint still
  reports 117 errors, down from 130 after Phase 2. Vite still flags the
  main bundle size. Physical phones and unaided first-time discovery
  remain outside this automated coverage.

## Phase 4 verification

- Room service and Redis tests now assert successful setup before accessing
  the result. A temporary join against a missing room made Vitest exit 1
  with `ROOM_NOT_FOUND`. The normal script command discovers all 44 tests,
  including the three advisory and output-capture failure cases. Adding
  a temporary failing script produced 44 passes, one failure and exit 1.
  Removing the probe restored 44 passes.
- [The delivery test](../server/src/__tests__/room-updates.test.ts)
  measures JSON bytes for one of ten voters after all ten select 5.
  Run `npm test -w server -- room-updates --silent=false --reporter=verbose`
  to reproduce. These sizes exclude transport framing.

  | Completed rounds | Full state | Vote update |
  | ---: | ---: | ---: |
  | 0 | 2,289 | 2,270 |
  | 20 | 32,222 | 2,273 |
  | 100 | 151,986 | 2,276 |

- [ADR 0009](decisions/0009-session-report-delivery.md) covers delivery
  and entry. Full reports still scale with session length on entry,
  revision changes and legacy connections. Redis continues to write
  complete active rooms. Mixed-client tests check that votes and session
  identifiers stay private before reveal.
- [Chromium journeys](../tests/a11y/room-recovery.spec.ts) count one socket
  and one command for Create or Join by code. Both tabs received lists of
  1, 0, 1 and 2 attempts on reveal, re-open, revised reveal and the next
  reveal. Reload restored both estimates. Leave cleared the previous room.
  Back and Forward restored the confirmed vote. Entry now resets the
  phone scroll position without moving the page on later votes.
- The production build, required lint, formatting, browser test type
  check and nine-locale validation passed. All 857 tests passed, including
  44 scripts, 322 server tests with live Redis and 491 client tests.
  Chromium passed 98 checks across ten themes with four expected Calm
  skips. Advisory strict lint reports 115 errors, down from 117. Vite
  still flags the main bundle size. Mobile checks used Chromium
  viewports. Physical devices and other browser engines remain unverified.

## Phase 5 verification

- **36.** [Participant removal](../server/src/domain/room.ts) clears both
  score maps, the live vote and any moderator restoration claim. The sync,
  async and live Redis cleanup tests reproduced the stale scores before the
  fix. The tests now preserve scores during grace, the other player's scores
  after cleanup and the departed player's completed estimate. Rejoining
  after Leave starts with a fresh participant.
- **37.** The [store contract](../server/src/__tests__/async-room-store.contract.test.ts)
  reproduced shared objects on `save`, `get` and `list` in async memory.
  The adapter now deep-copies each room with `structuredClone`. The same
  checks pass against memory, mock Redis and isolated live Redis, including
  nested reports, scores, participant details, decks, agenda and timers.
- **38.** [Music tests](../client/src/arcade/audio/music.test.ts) cover an
  initially hidden tab, a theme change before activation, one permitted
  start and cancellation while hidden. A separate built-app Chromium
  check observed zero song requests while hidden and one on visibility.
  The request was intercepted before playback.
- **39.** [Frame tests](../client/src/components/GameCanvas.test.tsx)
  cover canvas blur, window blur, hidden tabs, unmount and a one-minute
  clock jump with held input. In Chromium the game made zero canvas fills
  during five frame intervals on blur and on simulated hide. Drawing
  resumed on focus and visibility without moving focus from room controls.
- **40.** [Mobile checks](../tests/a11y/room-recovery.spec.ts) exercised
  all nine locales at 320 × 568. The landing notice and report footer
  were reachable. The browser retained the name, role, session ID and
  locale. Voting, reveal and opening the report left local and session
  storage unchanged. The app keeps no archive after room expiry.

## Completion and handoff

The final production build, required lint, formatting, browser test type
check and locale validation passed. All 873 tests passed, comprising
44 scripts, 332 server tests including live Redis and 497 client tests.
Chromium passed 107 checks across ten themes, with four expected Calm
skips. Advisory strict lint reports 111 errors, down from 115 after Phase 4.
Vite still flags the 637 kB main bundle. Physical phones, other browser
engines and listening checks remain outside the automated coverage.

The fixes use the existing room and arcade decisions. No new services,
storage keys or retention periods were introduced. For manual device
checks see [next-up](next-up.md). Never export real rooms as test fixtures.
