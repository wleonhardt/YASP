# Arcade Overhaul Plan

Status: `in-progress`
Date: 2026-12-07
Relates to: [ADR 0005](decisions/0005-arcade-layer-ephemeral-scoreboard-and-bundled-audio.md)

YASP becomes an 80s arcade. Every round drops the whole room into a different
retro world with its own palette, pixel font, cursors, background, and music.
Votes fire lasers, reveals explode, consensus sets off fireworks, and everyone
plays the same mini-game while they wait, competing on a room scoreboard.

The estimation flow itself does not change. The arcade is a layer on top of the
existing room, and it must never slow a vote down, leak a vote, or lock anyone
out.

## Implementation progress

- 2026-12-07: Phase A0 landed the plan and ADR 0005.
- 2026-12-07: Phase A1 landed the theme engine. Arcade is now the default
  look. `pickTheme` gives a room one shared theme per round, the eight
  palettes and their display fonts are in place, the theme picker and the
  one-click Calm toggle work, and Calm dark and Calm light render as before.
  The contrast test covers every theme, and the Playwright accessibility
  suite now runs once per theme (60 checks). The room route grew by 1.4 KB of
  JavaScript and 2.6 KB of CSS, gzipped. One scope change and two
  implementation notes:
  - The Press Start screen moved to phase A3. Its only job is the sound
    choice, and there is no arcade sound to choose until A3.
  - An arcade theme sets `data-theme="arcade"` plus `data-arcade="<id>"` on
    `<html>`. Keeping `data-theme` away from `light` stops the light-theme
    overrides in `globals.css` from applying to light arcade themes.
  - `client/src/styles/arcade.css` holds the font faces and the shared
    `[data-arcade]` rules. It replaces the hard-coded dark colours in
    `globals.css` with tokens, mirroring the existing light-theme block.
  Next is phase A2: cursor sets, ambient backgrounds, and the round-change
  wipe.

- 2026-12-07: The owner asked for sound and music before the visual phases,
  so the sound half of A3 and the player half of A4 landed next. Phase A2 and
  the effects engine follow.
  - `diffRoomState` in `client/src/arcade/events.ts` turns two room states
    into events. Sound uses it now, and the effects engine will reuse it. It
    emits `vote_cast`, `self_vote`, `reveal` (consensus, split, or mixed),
    `round_start`, `player_joined`, and `player_left`. Timer and honk events
    are not emitted yet, because the timer already plays its own sounds and
    nothing else needs them until effects exist.
  - Sound effects are synthesized through `playSequence` in
    `client/src/lib/audio.ts`, which now also plays filtered noise bursts.
    When more than 16 voices are already sounding, a new sound is skipped
    rather than the oldest being cut. Skipping is simpler and has the same
    bound.
  - The Press Start screen asks once per browser, with "Start quiet" focused
    and Escape meaning quiet. The answer is stored under `yasp-arcade-sound`.
    Calm never shows it and never plays arcade sound.
  - `client/src/arcade/audio/music.ts` is the streaming player: one
    `<audio>` element, `preload="none"`, created only when a track should
    play, paused while the tab is hidden. `MUSIC_TRACKS` lists the themes
    that have a track; a theme without one is silent.
  - A music button sits in the top bar and on the landing page. Sound
    effects, music, and music volume are in session preferences.
  - Not done yet: ducking the music under the timer's final countdown, and
    the gapless-loop check, which needs a real track.
- 2026-12-07: The pilot track for `neon-grid` was commissioned from AiFi in
  its own session. The other seven wait on what the pilot teaches.
- 2026-12-07: Phases A5 and A6 landed together: three mini-games and the
  room scoreboard.
  - The owner reviewed the game list and asked for games that are not
    head-to-head and stay small. The launch set changed to a one-button hop
    game, a fixed shooter, and a missile-defence game. The owner kept
    per-person scores, as ADR 0005 already described.
  - The server half is `submit_arcade_score`, `validateArcadeScore`,
    `RoomService.submitArcadeScore`, and `Room.arcade`. Submitting a score
    does not count as room activity, so playing cannot keep a room alive.
    Rooms stored before this change deserialize with empty scores.
  - `client/src/arcade/random.ts` now holds the seeded generator and
    `pickForRound`, which both `pickTheme` and `pickGame` use.
  - Each game is a plain object with `step`, `draw`, `score`, and `over`,
    built from a seeded generator and tested without a browser. The three
    chunks are 0.5 to 0.8 KB gzipped each and load only when someone presses
    Play.
  - `GameCanvas` runs the fixed-step loop and the input. `ArcadeGame` is the
    panel under the vote deck. `ArcadeScoreboard` is the table under the
    results. All three render nothing in Calm.
  - The room route's main bundle grew by about 4 KB gzipped, most of it the
    new strings in nine locales.
  - Two game sounds were added: a blip per point and a crunch on game over.
  - Not done yet: the fourth game, and a check on a real phone. Touch input
    was exercised only through synthetic pointer events.
- 2026-12-13: Phase A2 landed: cursors, ambient backgrounds, and the round
  card.
  - Each theme has three 32×32 pixel cursors (default, pointer, text) in
    `client/public/cursors/<id>/`, drawn in the theme's accent colour with an
    outline in its on-accent colour. The plan listed a grabbing cursor too.
    It was left out because nothing in the app can be dragged.
  - Each theme paints a scene on two fixed layers behind the page,
    `body::before` and `body::after`. The second layer may animate, with
    `transform` or `opacity` only. Pocket LCD stays still on purpose.
  - Each theme declares the scene's colours and opacities as tokens
    (`--ambient-ink`, `--ambient-opacity`, and the `-2` pair). The contrast
    test blends them over the page backgrounds and fails if any text colour
    drops under 4.5:1, so a scene cannot make page text unreadable. This is
    why the scenes are subtle, most of all in the light themes.
  - `RoundCard` covers the page when the round number goes up, holds, and
    wipes off in steps, so the new theme is revealed instead of popping in.
    It is hidden from assistive technology and never blocks the pointer.
  - With reduced motion the scenes are stills and there is no round card.
    With forced colours there are no scenes, no custom cursors, and no card.
  - The scene animations always run for now. Pausing them on weak devices
    belongs to the effects tiers in A3.
  - Not checked: Firefox and Safari, and how the cursors look on a real
    high-density display.
- 2026-12-13: The `neon-grid` pilot track is in. It is the first music the
  site plays.
  - AiFi delivered take v11: 76.8 seconds, 100 BPM, G minor, 32 bars, looping
    sample to sample. It arrived as 273 kbps AAC and was re-encoded to 96 kbps
    with ffmpeg's own `aac` encoder, which keeps the length at exactly
    3,386,880 samples. The AudioToolbox encoder added 512 samples of padding
    and was rejected for that. The file is 0.95 MB.
  - The loop check found a real gap. One `<audio loop>` element stalls for
    about 90 ms each time it wraps in Chromium. The plan's fallback was a
    crossfade. A crossfade would smear a loop that is already seamless, so
    `music.ts` instead plays the loop on two elements that take turns: the
    idle one is started as the playing one runs out. It is started early by
    the time an element takes to begin sounding, about 70 ms, and each
    handoff measures that time for the next one. Measured this way the seam
    is 1 to 3 ms.
  - The second element is given the track only in the last ten seconds of
    the first pass, so it loads from the HTTP cache rather than downloading
    the file twice. Nothing is fetched until music is on.
  - Not checked: the seam in Firefox and Safari, and the track by ear. All
    timing here was measured from `currentTime`, not listened to.
- 2026-12-13: The effects half of phase A3 is in: the engine, the three
  tiers, and the first effects.
  - `client/src/arcade/fx/engine.ts` draws square particles from a fixed
    pool on one full-viewport canvas. The frame loop starts on the first
    spawn and stops when the last particle dies, so an idle room draws
    nothing. Particles are plain squares in theme colours. The glow sprites
    the plan called for were not needed for a pixel look, so there are none.
  - `client/src/arcade/fx/tier.ts` picks Full, Lite, or Off. Four or fewer
    cores or under 4 GB of reported memory means Lite. Reduced motion and
    forced colours mean Off, whatever was chosen. The watchdog steps down
    one tier when 60 frames average over 24 ms, for the rest of the page's
    life. The person can pick a tier in the preferences menu, stored under
    `yasp-arcade-effects`; picking one forgets the watchdog's step down.
  - The tier is mirrored onto `<html data-fx>`. Only `data-fx="full"`
    animates the ambient scenes, which closes the A2 gap where they always
    ran.
  - `client/src/arcade/fx/effects.ts` maps room events to particles. A vote
    fires a laser from the voter's dot to the stage with a burst where it
    lands. Your own vote bursts on the chosen card. A join bursts on the new
    player. A reveal explodes on the stage, a unanimous one sets off
    fireworks with a "PERFECT!" banner, and a split one gets a "SPLIT
    DECISION" banner. Full adds a cursor trail.
  - The banner sits over the room header, so it never covers the results or
    the moderator's buttons. It and the canvas are `aria-hidden` and ignore
    the pointer. The existing live regions still announce the reveal.
  - Nothing pauses explicitly when the tab is hidden. Browsers stop
    `requestAnimationFrame` there, and a frame gap over 250 ms is kept away
    from the watchdog so a hidden tab does not look like a slow device.
  - Checked in headless Chromium with two players: every effect drew, the
    canvas was empty when idle, Lite stilled the scene, and Off removed the
    canvas.
- 2026-12-24: The rest of the A3 effects are in.
  - `diffRoomState` now reports `timer_done` and `honk`. Neither adds a
    sound: the timer's chime and the honk keep the sounds they already had.
  - A honk sends a shockwave ring out from the stage. The timer running out
    raises a "TIME'S UP" banner. When the room also reveals in that same
    update, a "PERFECT!" or "SPLIT DECISION" banner replaces it.
  - Someone leaving powers down: grey sparks drop from where they were. The
    effects component remembers where each participant was drawn, because a
    leaver is already off the page when the effect runs.
  - A reveal pops each revealed vote card in turn, at most twelve, after the
    main explosion. A split decision also rattles the vote cards while its
    banner is up. The cards do not flip: the bursts carry the moment.
  - The timer-low pulse is not a `diffRoomState` event. That function has no
    clock, and the countdown already ticks in `TimerStrip`. The strip marks
    its last ten seconds, and arcade themes turn its border to the danger
    colour, pulsing once a second unless effects are Off.
  - The watchdog was run for real. With Chromium's CPU throttled 20 times
    and the cursor trail kept busy, it stepped Full down to Lite after 2.2
    seconds. At 12 times and below, frames stayed under 24 ms and the tier
    held.
  - Not checked: a real weak device, a phone, and Firefox and Safari.
- 2026-12-24: Phase A7 is in: attract mode and the documentation.
  - `client/src/components/AttractMode.tsx` runs on the landing page. After
    fifteen seconds with no key, click, touch, wheel, or mouse movement it
    fires fireworks, shows a blinking "FREE PLAY" badge, and moves on to the
    next arcade theme every eight seconds. The first input stops it and
    leaves the theme where it is.
  - The themes are only walked when the person has not locked one and music
    is off. Each theme has its own track, so walking them with music on
    would restart the music every eight seconds.
  - Nothing happens in Calm, on the Off effects tier, or while the tab is
    hidden. Walking all eight themes loads all eight display fonts, which
    is the one extra cost of the show.
  - The engine setup and cursor trail moved out of `ArcadeEffects` into
    `client/src/arcade/fx/useEffectsCanvas.ts` so the landing page can share
    them. The landing page now has the cursor trail too.
  - Documented: an Arcade Mode section in `README.md`, an Unreleased entry in
    `CHANGELOG.md`, an arcade section with its unverified items in the
    accessibility audit, arcade items in the manual QA checklist, arcade
    terms in the i18n glossary, and the mini-game score row in the threat
    model.
  - Not done: the manual moderator and voter smoke pass. Everything was
    checked by tests and headless Chromium, not by a person.
- 2026-12-24: The other seven tracks were commissioned from AiFi, in the
  session that made the pilot. The owner chose to go ahead before listening
  to the pilot in the site.
  - The brief carries each theme's row from the table below and the pilot's
    constraints, plus two things the integration taught. Loudness is matched
    to `neon-grid` v11, because the room changes theme every round and the
    level must not jump. Tempo and key vary between tracks so neighbours do
    not blur.
  - Tracks are delivered under AiFi's `archive/exports/` and copied into
    YASP from this side. AiFi commits locally and does not push.
- 2026-12-24: The music ducks under the timer's final countdown.
  - `setMusicDucked` in `music.ts` ramps the music to 35% of the chosen
    volume over 300 ms, and back. It is a ramp so the change does not click.
  - `TimerStrip` asks for the duck during the same last ten seconds that it
    marks as low, which is when the countdown ticks play. The music comes
    back when the timer ends, pauses, or leaves the page.
  - Checked in headless Chromium: 0.4 fell to 0.14 as the last ten seconds
    began and returned to 0.4 after the timer ended. Not checked by ear.
- 2026-12-24: The owner asked for the mini-games to get their own sound
  effects. It is queued in `next-up.md`. Today the games share two sounds.
- 2026-12-24: The other seven AiFi tracks are in, so every theme has music.
  - Versions: `dungeon-8bit` v09, `vector-void` v11, `phosphor` v16,
    `candy-cabinet` v19, `pocket-lcd` v15, `vhs-glitch` v09, `iso-pastel`
    v06. The owner heard the first takes of four of them and asked for
    changes; the versions here are the reworked ones, not yet heard.
  - Each was re-encoded to 96 kbps. Sample counts match the AiFi exports
    exactly, and all eight sit within 0.3 LUFS of each other. The folder is
    about 7.6 MB.
  - Loop seam in Chrome: every track, `neon-grid` included, hands off either
    about 5 ms early or about 18 ms late. The two differ by one AAC frame
    (23 ms), so this comes from the player, not from a track. The pilot
    measurement had the same outlier. Not checked by ear.
  - `client/public/audio/music/CREDITS.md` lists the recorded instruments.
    The Wurlitzer in `vhs-glitch` is CC BY 3.0 and requires attribution.
- 2026-12-24: `phosphor` v23 replaces v16. The owner heard v16 and found its
  drum lost and the piece short of structure. v23 has a steady half-time kit
  and a returning theme, and runs 84 s. The owner has approved every other
  loop in AiFi; v23 has not been heard yet.
- 2026-12-25: `phosphor` v31 replaces v23. The owner asked for bars 1 to 16
  to be revised and chose v31. It adds a tenor saxophone melody and a
  walking bass, and is still 84 s long. The saxophone recordings are
  CC BY 4.0 and require attribution. The owner has now approved every loop.
- 2026-12-25: Each mini-game has its own sound effects.
  - `Game.step` now returns the sounds that step made, and `GameCanvas`
    plays them when sound effects are on. The games stay free of audio code.
  - Blocker Hop has a hop and a gap cleared. The queue entry said
    "landing", but nothing lands in that game, so clearing a gap stands in.
    Bug Blaster has a shot, a hit, a lost life, and a cleared wave. Uptime
    Defense has a launch, an intercept, and a lost server.
  - These replace the shared score blip. The game-over crunch is still
    shared, and it also covers the last life and the last server.
  - Played in headless Chromium: all nine sounds fired. Not checked by ear.
- 2026-12-25: Three more games: Ticket Tower, Coffee Catch, and Backlog
  Crawler. The owner asked for games that are simple to play and to build.
  - Ticket Tower drops a ticket by itself on its fourth bounce, so an idle
    game still ends. The first ticket is narrow enough that one still at a
    wall misses it.
  - Coffee Catch never drops an item farther from the last one than the mug
    can travel in between, so every coffee can be caught. A test plays five
    levels to check this.
  - Backlog Crawler keeps up to two turns waiting, so two quick presses make
    a U-turn. A tap turns the crawler toward the tapped side of its heading.
  - Adding games changes which game a room is offered in a given round. This
    matters only while two client versions share a room during a deploy.
  - Played in headless Chromium with keyboard, pointer, and simulated taps.
    Not checked by ear, on a real phone, or for difficulty by a person.
    Native speakers have not reviewed the new instructions.
- 2026-12-27: Each theme has a 10 to 12 minute song in place of its short
  loop. The owner kept all eight in AiFi. They are played from notes in the
  browser; see ADR 0006.
  - `song.ts` is a port of AiFi's player. Rendered against the original for
    all eight songs, across a loop join and an alternate phrase, with both
    limiters off, the difference is 71 to 97 dB below the music. The new
    limiter lets a peak reach 0.8 dB higher than AiFi's.
  - Work, as a share of one M1 Pro core in headless Chromium: about 9 to 11%
    in full, and about 3% without the room reverb, which is what weak devices
    get. A recorded loop took about 1.6%.
  - Checked in the built app: every theme plays and they sit within about
    1.5 dB of each other, a new round changes the song, quick theme changes
    leave one song playing, muting and Calm suspend the audio, and music plays
    over plain HTTP at a network address.
  - Music listens for visibility changes as soon as playback is enabled.
    A hidden first load defers the audio context and song until visibility.
    Turning music off cancels that request. A gesture can still unlock a
    browser that blocks playback.
  - Not checked: Firefox, Safari, a phone, a real weak device, and the songs
    under the site's own sounds by ear.

## Decisions taken with the owner (2026-12-07)

| Question | Decision |
|---|---|
| What happens to today's look? | Arcade is the default. Today's dark and light themes stay as "Calm" behind one toggle. |
| How social are the mini-games? | Solo play plus an ephemeral room scoreboard. This needs one new socket event (ADR 0005). |
| How many themes at launch? | Eight, each with its own AiFi-composed music loop. |
| Who shares a random theme? | The whole room shares one theme, and it changes every round. Each person can lock a favourite. |

Decisions taken by default during design, open to challenge:

- Music ships as rendered audio streamed through an `<audio>` element. Sound
  effects are synthesized in the browser. The reasoning is in "Audio" below.
- Sound never starts on its own. A "Press Start" screen asks once for
  "Start with sound" or "Start quiet", because YASP is normally open during a
  video call.
- Everyone in a room plays the same mini-game in a given round, so scores are
  comparable.
- No new runtime dependencies. Canvas 2D and Web Audio are written by hand,
  which matches the client's current zero-dependency stance beyond React.
- Everything is original. Themes and games borrow genres and mechanics, never
  the name, characters, art, music, or levels of an existing game.

## Success criteria

1. A new visitor lands in an arcade theme, and two people in the same room and
   round always see the same theme and the same mini-game.
2. The eight themes each pass WCAG 2.1 AA contrast for every text and UI token
   pair, proven by an automated test, and `npm run test:a11y` passes in every
   theme and in Calm.
3. With `prefers-reduced-motion: reduce`, nothing animates beyond what the
   current app already does, and no mini-game auto-starts.
4. On a throttled low-end profile (Chrome DevTools 6x CPU slowdown), voting
   stays responsive: input-to-paint under 100 ms and no long task over 50 ms
   caused by the arcade layer while idle.
5. The room route's initial JavaScript grows by at most 15 KB gzipped. Effects,
   games, and music load lazily.
6. No audio byte is fetched and no `AudioContext` is created before the user
   chooses "Start with sound".
7. Calm mode renders today's app unchanged.
8. The server remains authoritative: scores are validated, bounded, tied to
   the current round, and never persisted beyond the room's TTL.

## The eight themes

A theme is a set of CSS token overrides plus a registry entry. The existing
stylesheet already consumes `--color-*` tokens from
`client/src/styles/theme.css`, so a theme is mostly a new `[data-theme="…"]`
block rather than a rewrite of `globals.css`.

| Id | World | Look | Music brief for AiFi |
|---|---|---|---|
| `neon-grid` | Synthwave highway | Magenta and cyan on deep purple, a perspective grid running to a striped sun | Driving outrun synthwave, about 100 BPM, gated drums, warm analog bass |
| `dungeon-8bit` | Pixel dungeon | Torch-lit stone, chunky pixel borders, amber on charcoal | Minor-key adventure march with square-lead melody and a walking bass |
| `vector-void` | Vector space | Glowing line art on black, drifting starfield | Tense arpeggio pulse, sparse and cold, rising filter sweeps |
| `phosphor` | Monochrome terminal | Green phosphor on near-black, scanlines, typed-on text | Slow hypnotic sequencer ambient, soft clicks, long pads |
| `candy-cabinet` | Arcade cabinet | Primary colours, thick bezels, chasing marquee lights | Bouncy major-key bubblegum tune, bright plucks, hand claps |
| `pocket-lcd` | Handheld LCD | Four shades of olive, dot-matrix texture | Tiny cheerful two-voice tune, music-box simple |
| `vhs-glitch` | Worn videotape | Tracking lines, colour fringing, tape-counter overlay | Lo-fi synth-funk with tape wobble and a lazy slap bass |
| `iso-pastel` | Isometric pastel | Soft pastel tiles, late-80s home computer feel | Breezy city-pop instrumental, electric piano, light bossa drums |

Each theme defines:

- **Palette.** Overrides for every existing colour token. A Vitest contrast
  test computes ratios for the known foreground and background pairs and fails
  under 4.5:1 for text and 3:1 for UI boundaries.
- **Display font.** Each theme has a self-hosted pixel or display face for
  headings and button labels. Vote cards and the selected value beside
  “Your vote” use Press Start 2P for up to three characters. Its flat base
  on 2 and square top on 5 distinguish both from the T-shirt size S.
  Longer labels, translated coffee text and body copy use Inter.
  Pixel fonts have no CJK glyphs, so
  `ja`, `ko`, `zh-Hans`, and `zh-Hant` fall back to the system face with the
  theme's colour and letter-spacing treatment. The faces are Orbitron, Press
  Start 2P, Share Tech Mono, VT323, Bungee, Silkscreen, Jersey 10, and
  Pixelify Sans, in table order. All are SIL OFL 1.1, taken from the
  Fontsource npm packages as Latin-subset woff2 files, with each licence text
  in `client/public/fonts/licenses/`. `font-size-adjust` evens out their very
  different x-heights.
- **Cursor set.** Default, pointer, and text cursors as 32×32 SVG files,
  applied only under `@media (pointer: fine)` and disabled under
  `forced-colors: active`.
- **Background.** A CSS-only ambient scene (gradients and one or two
  transform or opacity animations that stay on the compositor). The low
  effects tier shows the same scene as a still.
- **Effects preset.** Particle colours and shapes for the shared effects
  engine: laser colour, explosion sprite, firework palette.
- **Music track.** One loop, described under "Audio".

### Theme selection

`pickTheme(roomId, roundNumber)` is a pure function. It derives a permutation
of the eight themes from a hash of the room id and indexes it by round number,
so a room cycles through all eight before repeating and never shows the same
theme twice in a row. The server is not involved: `roomId` and `roundNumber`
are already in `PublicRoomState`.

- The landing page picks a random theme per visit.
- A person can lock one theme, or choose Calm dark or Calm light. The choice
  persists in `localStorage` under the existing `yasp-theme` key.
- A round change plays a short "level wipe" and a "ROUND N" title card, then
  swaps the theme. Reduced motion swaps instantly with no card.

## Room events drive everything

One pure function turns two consecutive room states into arcade events:

```
diffRoomState(prev: PublicRoomState, next: PublicRoomState): ArcadeEvent[]
```

| Event | Derived from | Effect | Sound |
|---|---|---|---|
| `vote_cast` | A participant's `hasVoted` turns true | Laser from their card to the stage | Zap |
| `self_vote` | `me.ownVote` changes | Card locks in with a muzzle flash | Lock-in blip |
| `reveal` | `revealed` turns true | Cards flip in sequence, each with a small burst | Drum roll, then hit |
| `consensus` | `stats.consensus` on reveal | Fireworks and a "PERFECT" banner | Victory jingle |
| `split` | Wide spread on reveal | Cards shake apart, "SPLIT DECISION" banner | Low stinger |
| `round_start` | `roundNumber` increases | Level wipe and title card | Round-start riff |
| `player_joined` / `player_left` | Participant list changes | Name flies in or powers down | Coin, or power-down |
| `timer_low` | Timer under ten seconds, read from the countdown in `TimerStrip` rather than from `diffRoomState` | Border pulse, at most once per second | Existing tick |
| `timer_done` | `completedAt` set | "TIME UP" banner | Existing chime |
| `honk` | `lastHonkAt` changes | Shockwave ring | Existing honk |

Effects and sound both subscribe to this stream. Because it is pure, it gets
unit tests without a DOM, and nothing in it needs a server change.

Flash safety follows WCAG 2.3.1: no full-screen luminance flash, no effect
covering more than a quarter of the viewport flashes, and nothing flashes more
than three times a second.

## Effects engine and the potato budget

One fixed, full-viewport `<canvas>` sits above the app with
`pointer-events: none` and `aria-hidden="true"`.

- The `requestAnimationFrame` loop runs only while particles are alive. An
  idle room costs nothing.
- Particles come from a fixed pool (256 on the high tier, 96 on low) with no
  per-frame allocation.
- Particles are plain squares. `shadowBlur`, `backdrop-filter`, and large
  CSS blurs are banned in arcade themes because they are what hurts weak GPUs.
- The canvas backing store is capped at device pixel ratio 1.5 on high and 1
  on low.
- Everything pauses when the tab is hidden.

Three effects tiers:

| Tier | Background | Particles | Cursor trail | Chosen when |
|---|---|---|---|---|
| Full | Animated | 256 | On | Default on capable devices |
| Lite | Still | 96, shorter lifetimes | Off | Four or fewer cores, or under 4 GB reported memory, or the watchdog steps down |
| Off | Still | None | Off | `prefers-reduced-motion: reduce`, `forced-colors`, or the watchdog steps down again |

A watchdog measures frame time inside the effects loop. An average above 24 ms
across 60 frames steps the tier down for the rest of the session. It never
steps back up on its own. The person can override the tier in settings.

## Audio

### Sound effects

Sound effects are synthesized with Web Audio on top of the existing
`client/src/lib/audio.ts` `playSequence` helper, so they cost zero download
bytes. Explosions need noise, which comes from one shared one-second noise
buffer created on first use. At most eight voices play at once, and the oldest
is dropped when a ninth starts.

### Music

> Replaced on 2026-12-27 by [ADR 0006](decisions/0006-music-played-from-notes.md):
> each theme now has a 10 to 12 minute song played from its notes. The rest of
> this section is the original design.

AiFi composes and renders the eight tracks. YASP ships them as audio files and
streams them. This was chosen over replaying AiFi's score through an in-browser
chip synthesizer for three reasons:

- AiFi's value is in its casting, mixing, and mastering, which a four-voice
  browser synth would throw away.
- A streaming `<audio>` element is the cheapest way to play music on a weak
  machine. The browser decodes a few seconds at a time off the main thread.
  Loading a track through `decodeAudioData` instead would hold roughly 30 MB
  of PCM in memory for a 90-second stereo track.
- No sequencer timer has to run on the main thread next to React.

Delivery rules:

- One AAC `.m4a` file per theme, 60 to 90 seconds, about 96 kbps stereo, so
  roughly 0.7 to 1.1 MB each and under 9 MB for all eight.
- Files live in the client bundle and are served by the app itself. The
  current CSP already allows this, because `media-src` falls back to
  `default-src 'self'`.
- `preload="none"`. A track is fetched only when music is on and that theme is
  on screen.
- Music pauses when the tab is hidden and ducks under the timer's final
  countdown.
- A mute button is always visible in the top bar, and music and effects have
  separate on/off and volume settings in the utility menu, which satisfies
  WCAG 1.4.2.

### Producing the tracks in AiFi

Each track is one `/aifi-band` session in `/Users/william/Projects/AiFi`, run
under that repo's own rules. The brief for every session carries the theme's
row from the table above plus these constraints:

- Instrumental, 60 to 90 seconds.
- Built to loop: no long intro, no fade-out, and the last bar leads back into
  the first.
- It sits behind a meeting. It should stay interesting at low volume and leave
  space for short, bright sound effects.

`./mus doctor` must report READY before the first session. The AiFi store
currently holds no songs. Delivered m4a files are transcoded to the target
bitrate if needed and copied into YASP; AiFi keeps the song folders and
masters.

## Mini-games

Games appear in the stage area after a person has voted, or straight away for
spectators, and they end the instant votes are revealed.

- A game never blocks voting. "Change vote" stays visible and usable the whole
  time.
- A game shows an attract screen and starts only when the person presses
  Play. Nothing loads and focus does not move before that. Escape stops the
  game and returns focus to the Play button.
- The game schedules frames only while the canvas and window have focus
  and the tab is visible. A pause cancels drawing as well as simulation.
  Resume starts a new frame clock with neutral controls. Returning to the
  tab does not move focus away from another room control.
- Every game uses only Space and the arrow keys, or the pointer. Number keys
  are left alone because they cast votes.
- Games are not head-to-head. Everyone plays the same seeded level on their
  own, and nothing one player does affects another.
- Games render at 240×160 and scale up with `image-rendering: pixelated`. This
  is the authentic look and it keeps the fill cost tiny.
- Logic runs on a fixed 30 Hz step with a seeded random generator, so everyone
  in the room gets the same level.
- `pickGame(roomId, roundNumber)` chooses the round's game the same way themes
  are chosen.
- Each game is its own lazy chunk of at most 10 KB gzipped.
- The canvas has an accessible name and a one-line text description. Games are
  optional decoration, so screen-reader users are told a game is available and
  nothing more is announced while it runs.

All original. Each borrows a genre's mechanics and nothing else:

| Game | Genre | Play |
|---|---|---|
| Blocker Hop | One-button hopper | Hop a ticket through the gaps between blockers. The gaps narrow and the pace rises. |
| Bug Blaster | Fixed shooter | Bugs march down the backlog. Slide and zap them before they reach production. Three lives. |
| Uptime Defense | Missile defence | Incidents fall toward four servers. Set off blasts to stop them. The game ends when the last server is down. |
| Ticket Tower | Stacker | A ticket slides over the stack. Drop it. Whatever hangs over is cut off, so the next one is narrower. A miss ends the game. |
| Coffee Catch | Catcher | Slide a mug under falling coffee and away from bugs. Five in a row earn a bonus. Three mistakes end the game. |
| Backlog Crawler | Grid crawler | Eat tickets and grow longer. A wall or your own tail ends the game. |

The last three were added on 2026-12-25. They replace the planned
flap-and-bump arena game, which was harder to learn and needed enemy movement
and bounce physics.
Pinball was considered and dropped, because believable ball physics and a
table layout would cost far more code than the other games combined.

### Room scoreboard

The scoreboard is the only part of the overhaul that touches the server. The
shape is fixed by ADR 0005:

- New event `submit_arcade_score { roomId, roundNumber, score }`.
- The server accepts it only from a participant in the room, only for the
  current round number, and only when `score` is an integer from 0 to 999,999.
  It keeps each participant's best score for the round.
- `PublicRoomState` gains `arcade: { roundScores, sessionTotals }`, keyed by
  participant id. Round scores clear when the round advances and roll into the
  session totals.
- The client submits when a game ends or is stopped, and once more on reveal
  if a game was still running. It sends a score only when it beats the best
  already sent, and it does not wait for an ack: a rejected score is dropped
  silently.
- Scores are self-reported and cannot be verified. That is acceptable for a
  toy leaderboard, and the validation above is what bounds the damage.
- Scores live inside the existing room record, in memory or in the existing
  `yasp:room:{roomId}` Redis value. Leave removes both scores immediately.
  Disconnect preserves them during reconnect grace while the room exists.
  Cleanup removes both scores with the participant. Room expiry clears
  the remaining scoreboard.

The scoreboard appears under the results after reveal as a "High scores"
table with one row per person who has scored: their score this round and
their session total. It is hidden in Calm mode.

## Calm mode and accessibility

- Calm dark and Calm light are today's themes, untouched. In Calm there is no
  effects canvas, no mini-game, no music control, and no scoreboard.
- Reduced motion keeps an arcade theme's colours and fonts but forces the Off
  effects tier, a still background, and instant transitions.
- `forced-colors: active` disables arcade decoration and custom cursors and
  uses system colours.
- All arcade copy goes through `t()` and all nine locale files. Banner text is
  kept short so it translates cleanly.
- The Playwright accessibility smoke suite is extended to run across every
  theme.

## Code layout

```
client/src/arcade/
  ArcadeProvider.tsx   settings context: theme lock, effects tier, sound prefs
  events.ts            diffRoomState, pure
  themes/
    registry.ts        the eight theme definitions
    pick.ts            pickTheme, pure
  random.ts            seeded generator and pickForRound, pure
  fx/
    engine.ts          canvas, particle pool, frame loop
    tier.ts            tier detection and watchdog, pure
    effects/           one file per effect
  audio/
    sfx.ts             synthesized effects on top of lib/audio.ts
    music.ts           which song plays, volume, pausing
    song.ts            plays one song from its notes and samples
  games/
    types.ts           Game interface
    index.ts           pickGame and the lazy loaders
    blockerHop.ts  bugBlaster.ts  uptimeDefense.ts
    ticketTower.ts  coffeeCatch.ts  backlogCrawler.ts
client/src/components/
  GameCanvas.tsx       fixed-step loop, keyboard and pointer input
  ArcadeGame.tsx       the panel: Play, lifecycle, score submit
  ArcadeScoreboard.tsx the high-score table
client/src/styles/arcade.css  font faces and shared [data-arcade] rules
client/src/styles/themes/   one CSS file per theme
client/public/cursors/      SVG cursor sets
client/public/audio/music/  one folder per song: notes and samples
```

## Phases

Each phase is one reviewable pull request that passes every gate in
`AGENTS.md`. The AiFi music work is independent and starts alongside phase 1.

| Phase | Scope | Proof |
|---|---|---|
| A0 | This plan and ADR 0005 | Committed |
| A1 | Theme engine: eight palettes, fonts, `pickTheme`, theme picker, Calm toggle. Done 2026-12-07. | Contrast test, selection tests, a11y smoke across themes |
| A2 | Cursor sets, ambient backgrounds, round-change wipe and title card. Done 2026-12-13. | Visual check in every theme, reduced-motion check |
| A3 | `diffRoomState`, effects engine, effects tiers, synthesized sound effects, Press Start screen. Done 2026-12-24. | Event diff tests, tier tests, throttled-CPU profile |
| A4 | Music player and the eight AiFi tracks. Done 2026-12-24. | No fetch before opt-in, hidden-tab pause, loop check per track |
| A5 | Game host and three games, client-only. Done 2026-12-07; three more games on 2026-12-25. | Game logic tests on the fixed-step core, keyboard and touch check |
| A6 | Scoreboard: shared types, validator, `RoomService`, memory and Redis stores, client table. Done 2026-12-07. | Server tests including Redis mock, validator tests |
| A7 | Landing-page attract mode, docs, accessibility audit update, changelog. Done 2026-12-24. | Full gate run, manual moderator and voter smoke pass (not done yet) |

## Risks

- **Looping AAC may gap.** Gone since ADR 0006: songs loop by their notes. AAC encoders add priming samples, and
  `<audio loop>` can leave an audible gap at the seam. Verify in phase A4 on
  Chrome, Firefox, and Safari. The fallback is a short crossfade between two
  audio elements, which the loop-friendly composition brief already supports.
- **Audio in git.** About 9 MB of binary lands in the repository and the
  Docker image. This keeps the single-container, no-external-service posture.
  Git LFS is the alternative if the weight becomes a problem.
- **Theme count multiplies QA.** Eight themes plus two Calm themes means ten
  visual states per screen. The contrast test and the themed a11y smoke run
  carry most of this; the rest is a manual pass per phase.
- **Meeting bleed.** Music through a laptop speaker reaches the call. The
  Press Start choice and the always-visible mute button are the mitigations.
