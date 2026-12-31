<div align="center">
<pre>
██╗   ██╗ █████╗ ███████╗██████╗ 
╚██╗ ██╔╝██╔══██╗██╔════╝██╔══██╗
 ╚████╔╝ ███████║███████╗██████╔╝
  ╚██╔╝  ██╔══██║╚════██║██╔═══╝ 
   ██║   ██║  ██║███████║██║     
   ╚═╝   ╚═╝  ╚═╝╚══════╝╚═╝     
</pre>

### 🃏 Yet Another Scrum Poker

[![CI](https://img.shields.io/github/actions/workflow/status/wleonhardt/yasp/validate.yml?branch=main&style=flat-square&label=CI&color=6C63FF)](https://github.com/wleonhardt/yasp/actions)
[![Docker Pulls](https://img.shields.io/docker/pulls/wleonhardt/yasp?style=flat-square&color=6C63FF&logo=docker&logoColor=white)](https://hub.docker.com/r/wleonhardt/yasp)
[![Image Size](https://img.shields.io/docker/image-size/wleonhardt/yasp/main?style=flat-square&color=6C63FF)](https://hub.docker.com/r/wleonhardt/yasp/tags)
[![Node 22](https://img.shields.io/badge/node-22+-6C63FF?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![License MIT](https://img.shields.io/badge/license-MIT-6C63FF?style=flat-square)](./LICENSE)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/12783/badge)](https://www.bestpractices.dev/projects/12783)

**Lightweight · Realtime · Self-hosted · Ephemeral by design**

🌐 **[app.yasp.team](https://app.yasp.team)** · 🐳 **[wleonhardt/yasp](https://hub.docker.com/r/wleonhardt/yasp)**

</div>

---

> *Planning poker should feel like a team ritual, not infrastructure management.*

YASP lets teams estimate together without accounts. Rooms are temporary. Export the session report before the room expires if you need a record.

---

## Who Is This For?

```
  ┌─────────────────────────────────────────────────────────────┐
  │                                                             │
  │   🧑‍💻  Just want to use it?    →  app.yasp.team            │
  │                                                             │
  │   🐳  Self-host it?            →  Quick Start below        │
  │                                                             │
  │   🏗️   Run it in production?   →  Deployment section       │
  │                                                             │
  │   🛠️   Hack on it?             →  Local Development        │
  │                                                             │
  │   🌍  Improve a translation?   →  Contributing guide       │
  │                                                             │
  └─────────────────────────────────────────────────────────────┘
```

---

## How a Room Works

```
  You        ─── create/join room ──►  Server  ◄── teammates join ───  Team
                                         │
                                    Server owns
                                    all room state
                                         │
  You pick a card        ◄──────── broadcasts ──────────►  teammates see
  (hidden until reveal)              updates              (their cards too)
                                         │
  Moderator hits Reveal  ──► all votes shown ──► stats: avg · median · mode
                                         │
                          Next round or call it done
```

Choose **Join room** on the home page to enter a code, or **Create room**
to pick a deck. Switching between the two keeps your entries.

In the room, open the gear for **Session preferences**. Under **Your room
options**, you can change your display name, role or deck when permitted.
Switching to spectator removes your vote from an open ballot. Applying
a different preset clears the ballot and resets the countdown for everyone.
Custom decks are configured at room creation.

**Moderator controls** stays beside the round heading during voting and
after reveal. Use **Track stories** there to manage the agenda. **Room
settings** controls which changes participants can make.

**Start quiet** mutes incoming timer sounds as well as music and arcade
effects. Adjust timer sound and music volume separately in preferences.
A moderator who presses **Beep** still hears their own successful action.
The browser may need a click or keypress before it can play sound.

Reveal freezes the result even if someone leaves. **Reset** keeps the
completed estimate and starts a fresh ballot for the same round. The
session report labels each attempt separately. **Re-open voting** lets
the team revise its latest attempt. **Next round** advances the round
number and starts with a fresh timer.

**Average** is the arithmetic mean of numeric votes. **Nearest card** is
the closest numeric card in the deck. For example, votes of 3 and 8 on
the Fibonacci deck give an average of 5.5 and a nearest card of 5.
Export any records you need before the room expires. Existing exports
keep their rounded fields. See the [export field guide](plans/decisions/0008-estimate-attempts-and-export-compatibility.md).

---

## Feature Highlights

| | Feature |
|---|---|
| ⚡ | Realtime voting via WebSockets |
| 🃏 | Multiple deck presets + custom decks |
| 👀 | Spectator mode |
| 🔄 | Reconnect-friendly — rejoin mid-session |
| ⏱️ | Shared round timer with presets, pause, auto-reveal |
| 🎯 | Reveal / reset / next round flows |
| 📊 | Results with avg, median, mode, spread, consensus |
| 🔁 | Moderator transfer + disconnect handoff |
| 📋 | Round reports with CSV / JSON / Print export |
| 🌍 | Localized in 9 languages |
| 🦾 | Keyboard-navigable, live-region announcements |
| 🕹️ | Arcade mode: eight retro themes, sound, music, mini-games, effects |
| 🧘 | Calm mode: the plain dark and light themes, one click away |
| 🧼 | No database · No Redis · No external services needed |

---

## 🚀 Quick Start

```bash
docker run --rm -p 3001:3001 wleonhardt/yasp:main
```

Open → `http://localhost:3001`

Three things true once this command runs:

- a full scrum poker app is live
- nothing was installed on your machine
- nothing will remain when you stop it

---

## ☁️ Ephemeral by Design

The server keeps estimates and scores in the active room. By default,
restarting the server clears all rooms. Optional [Redis mode](docs/horizontal-scaling.md)
can preserve active rooms across an app restart on a single instance.
YASP keeps no archive after a room expires.

- **Leave** removes you from the room and clears your current vote and game scores.
  Previously revealed estimates keep their original names and votes.
- **Disconnect** gives you 30 minutes to return with your vote and scores
  while the room exists. Cleanup runs every five minutes.
- **Room expiry** normally starts a 12-hour countdown when the last
  participant leaves or disconnects. If the creator disconnects without
  ever using the room, the countdown is five minutes.

---

## 🧰 Run It Your Way

**One-off session** — gone on `Ctrl-C`:
```bash
docker run --rm -p 3001:3001 wleonhardt/yasp:main
```

**Persistent background service** — survives reboots:
```bash
docker run -d --restart unless-stopped --name yasp -p 3001:3001 wleonhardt/yasp:main
```

**Build locally:**
```bash
docker build -t yasp:local .
docker run --rm -p 3001:3001 yasp:local
```

**Apple Silicon:** add `--platform linux/amd64` if you need the x86_64 image target.

---

## 🏗️ Architecture

```
  ┌────────────────────────────────────────────────────────────┐
  │                        Browser                             │
  │           React 18 + Vite SPA  (port 5173/dev)            │
  └────────────────────────┬───────────────────────────────────┘
                           │  HTTP + Socket.IO
  ┌────────────────────────▼───────────────────────────────────┐
  │              Fastify + Socket.IO  (port 3001)              │
  │                                                            │
  │   Server is authoritative. Clients emit commands:         │
  │   cast_vote · reveal_votes · timer actions · etc.         │
  │   Server validates, updates state, broadcasts back.       │
  └────────────────────────┬───────────────────────────────────┘
                           │  optional (YASP_STATE_BACKEND=redis)
  ┌────────────────────────▼───────────────────────────────────┐
  │              Redis  (TTL-bound active state)               │
  │              single-instance · no history                  │
  └────────────────────────────────────────────────────────────┘
```

| Layer | Technology |
|---|---|
| Client | React 18 + Vite |
| Server | Fastify 5 + Socket.IO 4 |
| Shared contracts | TypeScript project refs (`shared/`) |
| Runtime | Node.js 22+ |
| Default deploy | Single Docker container |
| Production deploy | OCI Always Free (`docs/oci-always-free.md`) |
| Optional infra | Manual AWS CDK (`cdk/`) |

Your browser can remember your display name, role, language, sound and
appearance preferences. It also saves a session ID for reconnects and tab
takeover. The ID provides continuity only. If storage is blocked, the page
keeps the ID and sound choice in memory until reload. Compatibility mode
applies to the current tab. Voting and opening reports do not write
estimates to browser storage.

Create and Join keep the same connection as you enter the room. The app
receives the full session report on entry, on reconnect and whenever
the completed estimates change. Ordinary votes skip that history.

While reconnecting, your last confirmed vote stays visible. Room actions
resume once you rejoin. If another tab took control, use **Take control in
this tab** to switch back. An invitation to a full room offers **Retry**
when a spot opens up or **Back** to choose a different room.

---

## 📁 Repository Layout

```
  yasp/
  ├── client/    React + Vite SPA
  ├── server/    Fastify + Socket.IO runtime and tests
  ├── shared/    Shared TypeScript types and event contracts
  ├── cdk/       Manual optional AWS deployment stack
  ├── docs/      Deep-dive operational and contributor docs
  ├── plans/     ADRs, work queue, open questions
  └── tests/     Script-level and Playwright checks
```

---

## 🔧 Local Development

Prerequisites: **Node.js 22+**, **npm 9+**

```bash
git clone https://github.com/wleonhardt/YASP.git yasp
cd yasp
npm install
npm run dev
```

Starts two processes:
```
  http://localhost:3001  ←  Fastify + Socket.IO server
  http://localhost:5173  ←  Vite dev client (hot reload)
```

### Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Client + server in watch mode |
| `npm test` | Script tests + server Vitest + client Vitest |
| `npm run test:a11y` | Playwright accessibility smoke suite |
| `npm run i18n:check` | Validate locale key parity and placeholders |
| `npm run lint` | ESLint, zero warnings |
| `npm run lint:strict` | Type-aware rules (advisory) |
| `npm run build` | Production build (shared → server → client) |
| `npm run format:check` | Prettier verification |
| `npm run knip` | Unused files/exports/deps |

No `.env` file required for the default memory profile.

---

## ⚙️ Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3001` | HTTP + WebSocket listen port |
| `HOST` | `0.0.0.0` | Bind address |
| `YASP_STATE_BACKEND` | `memory` | `memory` or `redis` |
| `REDIS_URL` | — | Required when backend is `redis` |
| `NODE_ENV` | unset locally | Set to `production` in Docker/prod |

---

## 📡 Runtime Profiles

| Profile | Status | What it does | What it doesn't do |
|---|---|---|---|
| `memory` | ✅ default | Active rooms in-process | History · multi-instance |
| `redis` | ⚙️ opt-in | Active state with TTL, survives restarts | History · true horizontal scale |

`redis` mode is still **single-instance**. Multiple nodes pointed at the same Redis remain out of scope until cross-node fanout, timer ownership, and write coordination are solved. See [docs/horizontal-scaling.md](./docs/horizontal-scaling.md).

---

## 🐳 Docker Image

```
  Published tags:

  wleonhardt/yasp:main          Rolling build from main branch
  wleonhardt/yasp:<short-sha>   Immutable commit-pinned tag for rollback/debug
```

The image runs hardened by default — non-root user, read-only filesystem, dropped capabilities:

```bash
docker run --rm \
  --read-only --tmpfs /tmp:size=64m \
  --cap-drop ALL --memory 512m \
  -p 3001:3001 wleonhardt/yasp:main
```

---

## ❤️ Health Endpoint

```
GET /api/health  →  { "ok": true }
```

```yaml
# Docker Compose healthcheck
healthcheck:
  test: ["CMD", "curl", "-sf", "http://localhost:3001/api/health"]
  interval: 30s
  timeout: 5s
  retries: 3
```

The image ships a `HEALTHCHECK` out of the box.

---

## ☁️ Deployment

```
  ┌─────────────────────────────────────────────────────────────┐
  │  Option A: Plain Docker                                     │
  │  ─────────────────────                                      │
  │  One container. memory mode. Zero extra infra.             │
  │  The simplest supported path.                              │
  │                                                             │
  │  Option B: OCI Always Free                                  │
  │  ─────────────────────                                      │
  │  One Always Free VM + Docker + Caddy in us-ashburn-1.      │
  │  GitHub-driven production deploys target this path only.   │
  │  See  docs/oci-always-free.md  for the CLI runbook.        │
  │                                                             │
  │  Option C: AWS / CDK (manual)                               │
  │  ───────────────────────                                    │
  │  CloudFront + WAF + Basic Auth + EC2 + nginx + Docker.     │
  │  See  cdk/README.md  if intentionally bringing up AWS.     │
  │  No automatic GitHub deployment workflow is enabled.        │
  └─────────────────────────────────────────────────────────────┘
```

- Operational runbook → [docs/operations-runbook.md](./docs/operations-runbook.md)
- OCI Always Free runbook → [docs/oci-always-free.md](./docs/oci-always-free.md)
- Branch protection + CI gates → [docs/branch-protection.md](./docs/branch-protection.md)

OCI Ampere A1 is Arm-based. Build a `linux/arm64` image on the VM or publish a
multi-arch image before using that path; if A1 capacity is unavailable, the
Always Free `VM.Standard.E2.1.Micro` fallback can run the current `linux/amd64`
Docker Hub image.

---

## 🔒 Security Posture

YASP is **intentionally no-auth:**

- Room URLs are bearer-style meeting links
- `sessionId` is continuity, not identity proof
- Moderators are a room-level role, not an authenticated account

Within that boundary, hardening includes:

```
  CSP + browser security headers      Input validation + abuse shaping
  Non-root container image            Hardened runtime flags (--cap-drop ALL)
  Healthcheck-based deploy rollback   Layered CI security scanning
```

**What YASP does not claim:**

- Strong user authentication
- Durable privacy beyond bearer-link secrecy
- History, audit trails, or persistence
- True multi-instance readiness

Security docs → [SECURITY_THREAT_MODEL.md](./SECURITY_THREAT_MODEL.md) · [SECURITY_AUDIT_REPORT.md](./SECURITY_AUDIT_REPORT.md) · [docs/security-scanning.md](./docs/security-scanning.md)

---

## ✅ CI & Quality Gates

**Blocking checks — these must pass before any merge:**

| Check | What it covers |
|---|---|
| `validate` | Translations · lint · build · tests · format |
| `a11y-smoke` | Playwright accessibility smoke |
| `docker-validation` | Production image build + healthcheck |
| `cdk-synth` | CDK stack synthesis (on `cdk/` changes) |
| `CodeQL` | Security query pack (JS/TS) |

**Advisory lanes** (visible, not yet blocking): dependency review · Trivy scans · `npm audit` · strict lint · Knip · OSSF Scorecard.

Every PR gets two advisory signals: **client bundle size report** and a **7-day preview artifact** of `client/dist/`.

Full details → [docs/security-scanning.md](./docs/security-scanning.md)

---

## 🦾 Accessibility

```
  ✓ Keyboard-operable core flows
  ✓ Semantic landmarks + route-aware document titles
  ✓ Live-region announcements for room state changes
  ✓ Reduced-motion handling
  ✓ Forced-colors fallbacks
  ✓ Automated smoke coverage via  npm run test:a11y
  ✓ Arcade decoration is hidden from assistive technology,
    off under reduced motion, and removable with Calm mode
```

> YASP should **not** be described as WCAG-conformant yet. Automated and browser/manual QA is complete for core flows; real assistive-technology validation is still outstanding in some areas.

Audit docs → [ACCESSIBILITY_WCAG_2_2_AAA_AUDIT.md](./ACCESSIBILITY_WCAG_2_2_AAA_AUDIT.md) · [ACCESSIBILITY_MANUAL_QA_CHECKLIST.md](./ACCESSIBILITY_MANUAL_QA_CHECKLIST.md)

---

## 🌍 Localization

Powered by `i18next` + `react-i18next`. English is the source and fallback locale. `npm run i18n:check` enforces key parity in CI.

| | Locale | | Locale |
|---|---|---|---|
| 🇺🇸 | `en` — English | 🇯🇵 | `ja` — Japanese |
| 🇪🇸 | `es` — Spanish | 🇰🇷 | `ko` — Korean |
| 🇫🇷 | `fr` — French | 🇨🇳 | `zh-Hans` — Simplified Chinese |
| 🇩🇪 | `de` — German | 🇹🇼 | `zh-Hant` — Traditional Chinese |
| 🇧🇷 | `pt` — Portuguese | | |

Translator terminology guide → [docs/i18n-glossary.md](./docs/i18n-glossary.md)

---

## 🔁 Realtime Recovery

Recovery UI only appears when the live room connection is unhealthy — the happy path stays completely silent.

```
  Disconnected?  →  Retry           (standard reconnect attempt)
                 →  Compatibility   (polling transport fallback for this tab)
                 →  Details         (non-sensitive diagnostics for support)
```

Common causes: browser extensions, VPNs, proxies, or network policies interfering with WebSocket upgrades.

---

## 🕹️ Arcade Mode

YASP looks and sounds like an 80s arcade by default. Everything here is
decoration on top of the same room: it never slows a vote, never leaks one,
and one button turns it all off.

| | What you get |
|---|---|
| 🎨 | **Eight themes**: Neon Grid, 8-Bit Dungeon, Vector Void, Phosphor, Candy Cabinet, Pocket LCD, VHS Glitch, Iso Pastel. The whole room shares one, and it changes every round. Anyone can lock their own. |
| 🖱️ | **Pixel cursors and a moving backdrop** per theme, plus a "ROUND N" card between rounds. |
| 💥 | **Effects**: a laser for each vote, an explosion on reveal, fireworks on consensus, a shockwave for the honk. |
| 🔊 | **Sound effects** made in the browser from a few oscillator notes. Nothing is downloaded. |
| 🎵 | **Music** per theme, loaded only after you turn it on. Eight original songs of 10 to 12 minutes, one for each theme ([credits](client/public/audio/music/CREDITS.md)). |
| 👾 | **Mini-games** while you wait for the reveal: Blocker Hop, Bug Blaster, Uptime Defense, Ticket Tower, Coffee Catch, Backlog Crawler. Scores go on a room high-score table that is gone when the room is. |
| 🪙 | **Attract mode**: leave the landing page alone for fifteen seconds and it puts on a show. |

**Sound is opt-in.** The first visit asks "Press Start", and the quiet choice
is the default, so a teammate on a call is never surprised. Music waits
until the tab is visible. Your browser may require a click or keypress.

**Mini-games pause** when you switch tabs or focus another control or
window. Return to the game to resume with the same score. Release and
press any held keys again.

**Calm mode** is one button in the top bar. It brings back the plain dark or
light theme with no effects, games, music, or scoreboard.

**Weak devices are looked after.** Effects run on one canvas that draws
nothing while the room is idle. A device with four or fewer cores starts on
the Lite tier, and a frame-time watchdog steps the tier down if frames run
slow. `prefers-reduced-motion` and forced colours turn effects off entirely.
The tier can be set by hand under the room's preferences menu.

Your choices stay in your browser's `localStorage`: `yasp-theme`,
`yasp-arcade-sound`, and `yasp-arcade-effects`.

Design and decisions → [plans/arcade-overhaul.md](./plans/arcade-overhaul.md) ·
[ADR 0005](./plans/decisions/0005-arcade-layer-ephemeral-scoreboard-and-bundled-audio.md)

---

## 📋 Round Reports

- **Moderators** get `View round report` after reveal — CSV / JSON / Print export available
- **Participants** get `View round summary` — view-only, no export
- Resetting or advancing the round removes the current report entry point

> **Export before the room expires** to keep a copy. The session report
> retains completed attempts across Reset and Next round. Re-opening
> voting removes the latest attempt until the team reveals again.

---

## 🤝 Contributing

Want to contribute? See **[CONTRIBUTING.md](./CONTRIBUTING.md)** for the full guide.

Quick checklist before submitting a PR:

1. Read [plans/next-up.md](./plans/next-up.md) and [plans/open-questions.md](./plans/open-questions.md)
2. Check accepted ADRs in [plans/decisions/](./plans/decisions/)
3. Run `npm test && npm run lint && npm run build`
4. Update docs/plans if product or operational behavior changed

AI-agent repo rules → [AGENTS.md](./AGENTS.md)

---

## 📄 License

MIT — see [LICENSE](./LICENSE). Copyright 2026 William Leonhardt.

---

<div align="center">

```
  Pull it.  Run it.  Estimate.  Shut it down.  Done.
```

</div>
