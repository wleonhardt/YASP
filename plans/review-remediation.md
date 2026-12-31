# YASP review implementation plan

The December review used 65e3373. The tree at main 9e4d831 is identical.
Keep the original IDs below stable. Each checkbox names the change and the
behavior that closes it. All work stays within the existing single-instance,
TTL-bound room model. A checked item means implemented and tested locally.

## Progress

**25 of 40 verified locally** on `fix/review-rounds-and-sessions`. All 12 high-priority findings and all of Phase 2 are complete. Phase 1 also covered the invitation copy (24), contrast fix (32) and mobile journeys (33). Ten medium and five lower-priority findings remain.

| Phase | Scope | Complete | Exit check |
| --- | --- | --- | --- |
| 1 | Estimates, session recovery and mobile reachability | 12/12 | Independent clients agree on the result after tab, connection and roster changes. |
| 2 | Reports and interactions | 10/10 | Reports, timers and role changes agree across both clients and state backends. |
| 3 | Entry, settings and sound | 1/7 | First-time and returning participants can find and use the same controls in two locales. |
| 4 | Coverage and transport | 2/6 | A failed setup fails CI and a long session has measured, bounded vote traffic. |
| 5 | Consistency and resource use | 0/5 | Cleanup, storage isolation and background behavior pass lifecycle tests. |

Next, start Phase 3 with room entry (23). Keep the invitation copy from 24. Check discoverability, permission settings, error translations and effects before consolidating timer sounds (29).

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

- [ ] **23** Offer Create and Join beside the name. Enter a code without scrolling past deck configuration.
- [x] **24** Welcome first-time invitees. Reserve failed-join wording for a rejected attempt.
- [ ] **25** Make preferences and moderator controls identifiable before and after reveal. Check volume and agenda discovery on mobile.
- [ ] **26** Match deck, name and role policies to actual controls. Verify allowed and denied paths or hide unavailable options.
- [ ] **27** Localize server failures by code and provide a translated fallback. Check invalid input, missing rooms and denied actions in nine locales.
- [ ] **28** Suppress round wipes on Effects Off and discard transitions skipped during Calm.
- [ ] **29** Give timer sounds one room-level listener. Verify a single remote Beep per enabled listener with the drawer open and closed.

## Phase 4 · Medium priority · Test coverage and transport

Run a longer session after the report and reconnect contracts settle. Add regression coverage alongside earlier fixes whenever practical.

- [ ] **30** Fail tests on unsuccessful setup. Inject a failed join and verify dependent assertions cannot silently disappear.
- [ ] **31** Discover script tests automatically. Include the three advisory-summary cases in the normal CI command.
- [x] **32** Remove the activation contrast race. Check immediate enabled contrast and all ten settled themes with Axe.
- [x] **33** Add narrow-viewport journeys with hit testing, sheet reachability, focus and two-person reveal checks.
- [ ] **34** Measure and bound vote payload growth. Synchronize completed snapshots on join and changes, including invalidation on re-open, without exposing another participant's private fields.
- [ ] **35** Reuse the acknowledged connection and room across navigation. Count one join per arrival with explicit cleanup on leave.

## Phase 5 · Lower priority · Consistency and resource use

- [ ] **36** Share participant removal across leave and both cleanup paths. Expired players disappear from both score maps.
- [ ] **37** Isolate nested async memory reads. Unsaved changes cannot alter the next read.
- [ ] **38** Register music lifecycle handling before first visibility. Activate a background tab and check one permitted resume.
- [ ] **39** Stop drawing on blur or hide. Resume without elapsed-time jumps or stuck controls.
- [ ] **40** Explain browser preferences and room expiry accurately. Check all locale variants against observed storage behavior.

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

## Completion and handoff

For each phase commit focused changes on the branch and update this checklist
and next-up. Run the production build, Vitest and script suites, lint with
zero warnings, locale parity and Playwright for UI changes. Exercise live
Redis in isolation for adapter changes. Keep CI approval and merge separate.
Record unresolved product choices in open-questions and structural choices
in decisions. Never export real rooms as test fixtures.
