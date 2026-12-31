# Next Up

## Queue

- Arcade overhaul, in progress. Plan in
  [`arcade-overhaul.md`](arcade-overhaul.md), structural decisions in ADR 0005.
  Done: A0 (plan and ADR), A1 (theme engine), the sound work pulled
  forward from A3 and A4 (event diff, sound effects, Press Start, music
  player), A5 with A6 (three mini-games and the room scoreboard), A2
  (cursors, ambient backgrounds, round card), A3 (effects engine, tiers,
  and every planned effect), and A7 (attract mode and docs). Every phase is
  built and live since 2026-12-27 (#113). Next, in order:
  1. In the site, check that the vote and timer sounds still cut through
     `phosphor`, and that the songs play in Firefox, in Safari, on a phone,
     and on a real weak device.
  2. Listen to the mini-game sounds while playing, over the music, and
     adjust any that grate or get lost.
  3. Try the six mini-games on a real phone, and check how hard they feel.
  4. Run the manual moderator and voter smoke pass with arcade mode on, in
     Chrome, Firefox, and Safari, and work through the unverified items in
     the accessibility audit's arcade section.
- No near-term Redis/CDK work is queued. Revisit Phase 4 only if operator
  needs justify it:
  - rolling deploys without losing active rooms
  - meaningful concurrent traffic beyond one app instance
  - hosting targets that require multiple app instances
  - higher availability requirements than the current single-instance posture
- If Phase 4 is reprioritized later, start with cross-instance write
  coordination and timer/cleanup ownership before any Socket.IO Redis adapter
  or Redis-backed deployment profile work.

## Done

- Arcade vote cards and the value beside “Your vote” use Press Start 2P
  for short values. The browser suite checks 2, 5, S, XXL and a longer
  custom label on both the cards and the heading in all ten themes.

- Phase 5 closes [all 40 review findings](review-remediation.md#phase-5-verification)
  on `fix/review-rounds-and-sessions`. Leave and expiry clear game scores,
  asynchronous room snapshots are isolated and inactive games stop drawing.
  Music handles an initially hidden tab. All nine locales describe browser
  storage and temporary rooms. Local checks are separate from PR review
  and deployment.

- Phase 4 of [review remediation](review-remediation.md#phase-4-verification)
  stops tests on setup failure, discovers all script tests and
  reuses one connection across room entry. Votes omit unchanged reports
  for clients that opt in. [ADR 0009](decisions/0009-session-report-delivery.md)
  records compatibility, recovery and the limits of this change.

- Phase 3 of [review remediation](review-remediation.md) covers room entry,
  mobile settings and the moderator launcher, in-room permissions, translated
  errors, round transitions and shared timer sounds. The branch is
  `fix/review-rounds-and-sessions`. Phase 1 already covered
  invitation copy (24).

- Phase 2 of [review remediation](review-remediation.md) is complete on
  `fix/review-rounds-and-sessions`. Nine additional findings cover report
  focus, arithmetic means and attempts, timer behavior, spectator admission,
  queued disconnects and mobile results. [ADR 0008](decisions/0008-estimate-attempts-and-export-compatibility.md)
  records the reporting and export decisions.

- On `fix/review-rounds-and-sessions`, all 12 high-priority review findings
  and four related medium findings (16, 24, 32, 33) passed local checks.
  [ADR 0007](decisions/0007-round-revisions-and-reveal-snapshots.md) records
  the protocol change. Deploy both sides together and reload older tabs.

- 2026-12-27: The music button has a volume slider next to it while music is
  on. In the room bar on phones there is no space for it, so there the slider
  is only in the session menu. Zero volume stops the player.
- 2026-12-27: Fixed the trigger of the OCI deploy workflow. It waited for a
  `push` event that a `workflow_run` chain never carries, so all 19 of its
  runs since 2026-05-21 were skipped. Its `production` variables and
  secrets are set, and it made its first deploy the same day, which put
  arcade mode live at `app.yasp.team` (#113).
- 2026-12-27: Each theme plays a 10 to 12 minute song from its notes in place
  of a short recorded loop (ADR 0006). Weak devices skip the reverb.
- 2026-12-26: Touch screens show a Stop button under a running mini-game in
  place of the "Press Escape to stop" hint, which they could not follow.
- 2026-12-26: Simulated a six-person session across all six mini-games and
  fixed what it found: key presses and taps shorter than one game step were
  dropped, pressing Space as a game ended restarted it before the result could
  be read, and a score earned while the connection was down was lost.
- 2026-12-25: Three more mini-games: Ticket Tower, Coffee Catch, and Backlog
  Crawler, each with its own sounds. They replace the planned arena game.
- 2026-12-25: Each mini-game has its own synthesized sound effects: hop and
  gap cleared in Blocker Hop; shot, hit, lost life, and cleared wave in Bug
  Blaster; launch, intercept, and lost server in Uptime Defense.
- 2026-12-24: All eight AiFi music tracks ship, one per theme, with a credits
  file. `vhs-glitch` and `phosphor` use CC BY instruments, so the credits
  must stay.
- 2026-12-24: The music ducks to about a third of its volume during the
  timer's last ten seconds, so the countdown ticks are heard.
- 2026-12-24: Arcade attract mode on the idle landing page, and the arcade
  documentation: README, changelog, accessibility audit and checklist, i18n
  glossary, threat model.
- 2026-12-24: The rest of the arcade effects: honk shockwave, "TIME'S UP"
  banner, timer-low pulse, power-down when someone leaves, per-card pops on
  reveal, and the split-decision shake. The frame-time watchdog was seen
  stepping down under a 20-times CPU throttle.
- 2026-12-13: Arcade effects engine: lasers, explosions, fireworks, and
  reveal banners on one canvas, with Full, Lite, and Off tiers, a frame-time
  watchdog, and a tier setting.
- 2026-12-13: The `neon-grid` music track from AiFi ships, and the music
  loop runs on two alternating audio elements because a single looping
  element stalls for about 90 ms per wrap in Chromium.
- 2026-12-13: Arcade phase A2. Per-theme pixel cursors, a CSS-only ambient
  scene behind the page in each theme with its contrast enforced by test,
  and the "ROUND N" card that wipes in the new theme when a round starts.
- 2026-12-07: Arcade mini-games and scoreboard (phases A5 and A6). Blocker
  Hop, Bug Blaster, and Uptime Defense, one per round via `pickGame`, offered
  under the vote deck once a person has voted. Scores go to the server
  through `submit_arcade_score` and show per person in a "High scores" table
  after reveal.
- 2026-12-07: Arcade sound. Synthesized sound effects driven by
  `diffRoomState`, the Press Start sound choice, and a streaming music player
  with a top-bar music button and sound settings. No music track ships yet.
- 2026-12-07: Arcade overhaul phase A1, the theme engine. Arcade themes are
  the default, one shared theme per room per round via `pickTheme`, with
  eight palettes, eight OFL display fonts, a theme picker, and a one-click
  Calm toggle that restores the previous dark and light looks. Contrast is
  enforced by `client/src/arcade/themes/themes.test.ts`, and the Playwright
  accessibility suite runs in all ten themes.
- 2026-12-11: Exempted Vitest and `eslint-plugin-*` from the auto-merge
  denylist when they are part of a qualifying dev group (every dependency a
  devDependency patch/minor). They remain denylisted for single-dependency
  PRs; Vite, TypeScript, and the ESLint core packages remain denylisted
  everywhere.
- 2026-12-11: Loosened the Dependabot auto-merge policy to allow grouped npm
  PRs where every dependency is a devDependency patch/minor update, judged
  per dependency and failing closed on missing metadata. Added script-level
  policy tests that run the workflow's eligibility logic against mocked
  inputs.
- 2026-12-11: Moved the nightly Fuzz workflow from Node 20 to Node 24 so
  every workflow runs on the same supported runtime. Jazzer.js 2.1 runs
  unchanged there.
- 2026-12-11: Repaired the Dependabot auto-merge workflow. It had ended in
  `startup_failure` on every run since GitHub began blocking
  `pull_request_target` by default in public repositories (2026-12-02). It
  now runs on `pull_request`; the eligibility policy is unchanged.
- 2026-12-11: Consolidated the follow-up Dependabot batch (#92 through #99)
  that opened once `main` was current. Notable majors: `@fastify/static` 11,
  `ioredis` 6 (with `ioredis-mock` 9), `vitest` 5, `jsdom` 31,
  `@testing-library/jest-dom` 8 and `actions/checkout` 7. The newer axe-core
  rules flagged the room-code copy button for WCAG 2.5.3 (Label in Name): its
  `aria-label` hid the visible room code, so the button now takes its
  accessible name from its visible content.
- 2026-12-11: Consolidated the ten open Dependabot PRs (#66, #67, #68, #69,
  #70, #72, #82, #83, #85, #90) into one change, plus in-range security
  updates so `npm audit` is clean for the root and `cdk/` lockfiles.
  TypeScript stays on 6.x in both projects (typescript-eslint and ts-node do
  not support TypeScript 7 yet) and Dependabot now ignores that major.
  Fastify's security release stopped honoring numeric `trustProxy`, so the
  server passes the trusted hop count as an equivalent trust function
  (`hopCountTrustProxy`); client-IP resolution is unchanged.
  CI (`validate`, `a11y-smoke`, `cdk-synth`, `lint-strict`, `knip`) moved from
  Node 20 to Node 24 and the documented minimum is now Node 22, because
  jsdom 30, jest-dom 7 and concurrently 10 no longer support Node 20.
- 2026-05-21: Retired the automatic AWS deployment workflow so GitHub-driven
  production releases now target OCI only. The CDK stack remains available as
  manual optional infrastructure, while README, the OCI runbook, the CDK
  README, and the operations runbook now point operators at the OCI/Caddy
  deployment and recovery path.
- 2026-05-21: Documented the OCI Always Free deployment path as a focused
  runbook for the existing single-instance memory profile. The runbook covers
  OCI CLI provisioning in `us-ashburn-1`, Arm64 local image build on
  `VM.Standard.A1.Flex`, the `VM.Standard.E2.1.Micro` fallback when A1 capacity
  is unavailable, Caddy HTTPS/WebSocket proxying, host firewall rules,
  container hardening, the reserved public IP cutover, GitHub-driven deploys
  over temporary SSH ingress, update/rollback, teardown, and troubleshooting.
  No ADR was needed because no new runtime architecture, persistence layer, or
  service dependency was added.
- 2026-05-05: Started the UI upgrade with the independent Phase 8 foundation
  pass. The app now has skip links on landing/room states, restored visible
  focus for the language switcher, native dark/light form chrome hints,
  deck-token translate guards, timer and consensus live-region hints, numeric
  mobile input attributes for timer duration controls, vote-card shortcut
  descriptions, mobile touch hygiene, and modal scroll containment. No backend,
  shared-package, persistence, or dependency changes were introduced.
- 2026-05-05: Landed the low-risk Phase 1 UI cleanup subset. The topbar now
  carries only room identity and utilities, Participants/Revealed votes no
  longer duplicate their headings with eyebrows, the timer Start action has
  primary weight while Reset/Beep stay quiet, and the duration minutes/seconds
  fields are visually grouped as one control. Sound relocation remains queued
  as the last Phase 1 slice because it changes timer sound state ownership.
- 2026-05-05: Completed Phase 1 by moving the interactive timer sound toggle
  into the room utility menu. Timer surfaces now subscribe to the shared
  persisted sound preference and render only a read-only sound-state indicator,
  while the utility toggle keeps audio priming behavior intact.
- 2026-05-05: Completed Phase 2 by adding `RoundActionBar` above the
  deck/results stage and removing Reveal/Next/Reset actions from
  `ModeratorControls` in both desktop and compact modes. The current phase now
  has a single primary CTA in the stage zone; moderator controls are timer,
  settings, and transfer only.
- 2026-05-05: Completed Phase 3 by swapping the room layout so
  `RoundActionBar` plus deck/results own the dominant stage column and
  Participants move into a compact awareness rail. The rail keeps participant
  names visible, removes the large waiting placeholders during voting, and
  makes the one connected voter who has not voted the visually prominent
  state.
- 2026-05-05: Completed Phase 4 by hiding remaining moderator-only controls
  behind a topbar drawer and adding a shared `TimerStrip` above the stage.
  Moderators can still reach timer pacing, settings, and transfer controls
  from the drawer, while non-moderators land directly on the stage plus
  participant rail.
- 2026-05-05: Completed Phase 5 by replacing the revealed-round distribution
  rows with a deck-ordered vertical column chart and compact stat strip. The
  chart preserves non-deck vote tokens, keeps non-numeric tokens at the right,
  and adds a separator when numeric and non-numeric card buckets appear
  together.
- 2026-05-05: Completed Phase 6 by replacing the participant rail with an
  invite hero whenever the room has no connected non-moderator voters. The
  hero makes the room code and copy-link action prominent, keeps
  moderator-plus-spectator rooms in the invite state, and intentionally skips
  QR generation to avoid a new dependency.
- 2026-05-05: Completed Phase 7 by making non-stage panels recede to the
  shared surface token, promoting only the stage deck/results panel with the
  stronger border/background treatment, and confirming the remaining
  operational section labels are not redundant panel headers.
- 2026-05-05: Started optional Phase 9 with P9.1 Waiting-on-Bob. The
  participant rail now switches from the numeric voted summary to "Waiting on
  {name}" only when exactly one connected voter has not voted, and that
  voter's presence dot gets a slightly stronger calm highlight.
- 2026-05-05: Continued optional Phase 9 with P9.2 Outlier callout. Revealed
  rounds now show a tone-safe "One estimate differs — worth a quick check?"
  disclosure above the distribution chart only when one or two voter estimates
  sit more than two deck cards from the mode. Names stay out of the headline
  and appear only after expanding the disclosure.
- 2026-05-05: Continued optional Phase 9 with P9.4 Almost-consensus prompt.
  Revealed rounds now reuse the round spotlight disclosure for cases where at
  least three voters participated and exactly one voter differs from the
  shared estimate. The headline stays name-free and the differing voter only
  appears after expansion.
- 2026-05-05: Continued optional Phase 9 with P9.6 Consensus celebration.
  The revealed-results consensus chip now gets a small decorative spark
  flourish when everyone agrees. The flourish is hidden from assistive tech
  and disables animation under reduced-motion preferences.
- 2026-05-05: Implemented Phase 9 P9.3 Re-open voting as a real
  shared/server/client state transition. Re-open follows the existing reset
  policy, returns the same round to hidden-vote voting, preserves each
  participant's previous card as their own editable selection, and removes the
  prior reveal snapshot so re-reveal writes the corrected result.
- 2026-05-05: Implemented Phase 9 P9.5 Story labels/agenda as ephemeral
  active room state. Rooms now carry a current story label plus an optional
  agenda queue; moderators can add, bulk-paste, reorder, remove, and start
  the next queued story as a new round. Participants see the current story
  and queued agenda read-only, and round/session reports include story labels.
- 2026-05-05: Started Phase 10 with P10.1/P10.2/P10.3, reclaiming deck
  space without new product scope. Empty rooms now hide the story agenda until
  a story exists or the moderator opts into "Track stories"; the timer strip
  stays hidden until the timer is used or configured away from the default;
  and the topbar room code becomes a code-only chip while InviteHero owns
  sharing.
- 2026-05-05: Continued Phase 10 with P10.4/P10.5, trimming the stage action
  bar to one primary action plus a small re-open-voting text action after
  reveal. Reset round moved into moderator room settings as an admin action,
  and the redundant visible `NEXT STEP` / `Voting` / `Revealed` copy was
  removed from the action bar.
- 2026-05-05: Continued Phase 10 with P10.6/P10.7/P10.8 drawer fixes. The
  moderator drawer trigger now uses a sliders icon instead of the light-mode
  style burst, embedded drawer controls suppress their duplicate
  "Moderator controls" heading, and the collapsed timer summary no longer
  repeats the timer sound preference.
- 2026-05-05: Continued Phase 10 with P10.9/P10.10 chart cleanup. Zero-count
  distribution columns now stay in deck order but render as subdued half-height
  context columns without a visible `0`, while the numeric/non-numeric chart
  separator remains explicit for mixed decks.
- 2026-05-05: Continued Phase 10 with P10.11. When the room is still in the
  invite state but the local user has already cast a vote, InviteHero now
  collapses to a slim share banner with the copy-link action instead of the
  full room-code hero.
- 2026-05-05: Continued Phase 10 with P10.12. The moderator drawer surface
  now has a 150ms reduced-motion-aware slide-in animation, and the close
  button uses a real SVG X icon instead of a text glyph while keeping the same
  accessible label and hit target.
- 2026-05-05: Continued Phase 10 with P10.13/P10.14. Moderator controls now
  sit inside the session preferences utility menu for moderators, reducing the
  topbar to room code, Leave, and utility, and the room code chip no longer
  carries the redundant visible "ROOM" eyebrow.
- 2026-05-05: Completed Phase 10 with P10.15/P10.16/P10.17. Story agenda
  actions now render only when actionable, the room main has a visible compact
  heading based on story label or round number, and the vote deck no longer
  repeats its heading with a "Your vote" eyebrow.
- 2026-05-05: Follow-up manual Phase 10 smoke testing fixed the only
  identified overlay polish bug: opening Moderator controls from session
  preferences now closes preferences first instead of stacking the sheet
  underneath the drawer.
- 2026-05-05: Added moderator-only timer shortcuts to the voting-stage action
  bar. Moderators can adjust the timer duration, start/pause the countdown,
  or send a beep from beside Reveal votes; non-moderators still see only the
  round action, and the shortcuts reuse the existing timer permissions and
  honk cooldown.
- 2026-04-16: Fixed the AWS deploy failure mode that was presenting as a
  health-check timeout but was actually Docker disk exhaustion on the EC2
  origin (`failed to register layer ... no space left on device`). The deploy
  workflow now logs host/Docker disk usage and prunes unused containers,
  images, build cache, and volumes before pulling a new immutable image tag
  and again before rollback. The EC2 bootstrap run script mirrors the same
  cleanup guard for future hosts, and the ops runbook now documents the
  symptom and manual recovery commands.
- 2026-04-16: Added the next layer of low-noise maintenance signals without
  growing the scanner stack. The validate CI job now appends a per-asset
  client bundle-size report to the run summary and uploads a seven-day
  `client/dist/` preview artifact on PRs. New focused docs consolidate the
  exact `main` ruleset / required-checks / merge-queue posture
  (`docs/branch-protection.md`) and the deployed-instance ops runbook
  covering uptime, certificate awareness, container restarts, and synthetic
  reconnect probes (`docs/operations-runbook.md`). Bundle thresholds stay
  advisory, no new scanner was added, and Dependabot/scanner posture is
  unchanged.
- 2026-04-16: Closed the remaining refresh-time recovery flash in the
  realtime bootstrap flow. Persisted compatibility mode now stays quiet on
  page refresh while the initial socket/bootstrap failure signals settle, and
  the recovery notice only appears after the initial attempt is terminally
  failed or survives the health-probe grace window. Happy-path refreshes stay
  neutral/connecting, compatibility mode remains session-scoped, and no
  backend changes were required.
- 2026-04-16: Smoothed the realtime recovery UX so the full recovery notice
  no longer flashes during initial bootstrap before a real failure signal, and
  compatibility mode now persists for the current browser session via
  `sessionStorage`. Recovery diagnostics/retry behavior remain intact, no
  backend changes were required, and a recovery-only "Use default mode"
  action now clears the session-scoped compatibility preference when users are
  actively troubleshooting.
- 2026-04-16: Post-remediation verification confirmed the code-fixable GitHub
  code scanning backlog is closed on commit `73babea`. The remaining open
  alerts are governance/settings/process items (`BranchProtectionID`,
  `CodeReviewID`, `FuzzingID`, `CIIBestPracticesID`) plus two dismissal
  candidates (`MaintainedID` age heuristic and the `js/biased-cryptographic-random`
  false positive). Maintainer follow-up and exact dismissal text now live in
  `docs/security-scanning.md`; runtime behavior stayed unchanged.
- 2026-04-16: Hardened the repository against the current GitHub code
  scanning backlog by pinning GitHub Action usages to immutable commits,
  narrowing the Dependabot auto-merge workflow token scope, replacing the
  privileged `workflow_run` checkout in the Docker publish workflow with an
  immutable Git context, pinning the Docker base image to a digest, removing
  the unused bundled npm toolchain from the runtime image to eliminate
  container-only CVEs, and adding a first-class `SECURITY.md` reporting
  policy. The app runtime behavior stayed unchanged.
- 2026-04-16: Polished the realtime recovery notice and revealed-round footer
  with calmer support copy, a current-tab-only compatibility-mode helper, and
  quiet current-round helper text for report/summary access. The diagnostics
  disclosure stayed non-sensitive, the happy path stayed visually quiet, and
  the report/summary flow remained current-round-only/session-only with
  moderator-only exports.
- 2026-04-16: Tightened the round report consensus stat so it no longer tries
  to render long status prose as the primary metric value. The modal now uses
  a compact consensus indicator with supporting copy and vote count in the
  tile meta, keeping the stat grid readable at narrow card widths without
  changing report behavior or data.
- 2026-04-16: Localized the realtime recovery and diagnostics `connection`
  namespace for the non-English locale bundles (`de`, `es`, `fr`, `pt`, `ja`,
  `ko`, `zh-Hans`, `zh-Hant`) so the new disconnected/retry/compatibility and
  diagnostics UI ships with real translations instead of English placeholders.
  Also trimmed the diagnostics panel to omit `Browser origin` when it matches
  the realtime endpoint, keeping the UI unchanged otherwise.
- 2026-04-15: Added a calmer realtime recovery path for users who can load
  the app but fail to establish Socket.IO. Disconnected states now distinguish
  connecting/reconnecting/offline/failed, expose an on-demand compatibility
  mode that reconnects with polling-only transport for the current tab
  session, and show a lightweight diagnostics panel with sanitized transport,
  retry, health-probe, and origin details without adding persistence,
  accounts, or background analytics.
- 2026-04-15: Polished the revealed-round Results footer so the moderator
  report entry point and participant summary entry point stay calm, balanced,
  and mobile-safe across narrow widths. Moderators also now get a
  session-only/current-round-only "Copy summary" action that copies a concise
  plain-text snapshot to the clipboard without adding exports, persistence,
  backend changes, or history/archive behavior.
- 2026-04-15: Extended the revealed-round detail modal so non-moderators can
  open a view-only "Round summary" after reveal using the same current-round
  client snapshot as the moderator report. Export actions remain
  moderator-only, no backend/persistence/history was added, and the modal
  still disappears on reset with no past-round recovery.
- 2026-04-15: Added a conservative Dependabot auto-merge workflow that only
  enables GitHub auto-merge for single-dependency low-risk bot PRs
  (GitHub Actions patch/minor, npm devDependency patch/minor, and qualifying
  non-major security updates). Major bumps, runtime/deployment-sensitive
  packages, Docker changes, `cdk/`, deployment workflows, and grouped updates
  stay manual.
- 2026-04-15: Accepted ADR 0004 to keep the supported/default AWS/CDK
  deployment path intentionally memory-only, defer first-class Redis infra
  wiring until Redis mode is honestly more than a single-instance runtime
  profile, and treat true multi-instance Redis support as later infrastructure
  work instead of a near-term product priority.
- 2026-04-15: Recorded the CI/security advisory-lane promotion policy:
  `npm audit` is the first blocker candidate, `lint:strict` is second, `knip`
  is third, and OSSF Scorecard stays advisory.
- 2026-04-15: Refreshed the repository documentation so README, AGENTS,
  security, accessibility, scaling, deployment, and localization guidance all
  describe the current Fastify + Socket.IO product, the default memory runtime,
  and the optional single-instance Redis-backed active-state profile
  consistently.
- 2026-04-15: Stabilized `ModeratorControls` client coverage by mocking the
  timer-sound storage read directly instead of relying on suite-global
  `localStorage`, which was racing under Vitest's parallel client workers.
- 2026-04-14: Phase 1 optional horizontal-scaling prep introduced explicit room/session/timer/publisher seams while keeping local in-memory behavior unchanged and documenting Redis as ephemeral shared state only.
- 2026-04-14: Phase 2 optional horizontal-scaling added Redis-backed `RoomStore` and `SessionBindingStore` prototypes behind `YASP_STATE_BACKEND=redis`, async store interfaces, composition-root backend selection with PING-based health check, and a shared contract suite running both in-memory and Redis (via `ioredis-mock`) implementations. Memory mode remains the default; RoomService async-wiring is deferred to Phase 3 (see ADR 0002).
- 2026-04-15: Phase 3 rewired the real server runtime so memory mode keeps the
  original synchronous path while `YASP_STATE_BACKEND=redis` uses Redis-backed
  async room/session state for authoritative active rooms and latest-tab-wins
  session ownership. Redis remains opt-in, ephemeral-only, and operationally
  single-instance (see ADR 0003).
- 2026-04-15: Phase 3 added live Redis coverage to the contract suites and a
  Redis-backed runtime integration suite, with CI now provisioning a Redis
  service container and `REDIS_TEST_URL` for real Redis validation.
