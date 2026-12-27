# ADR 0006: Music Is Played From Notes in the Browser

- Status: accepted
- Date: 2026-12-27
- Amends: ADR 0005, "Bundled audio"

## Context

ADR 0005 shipped one recorded loop of 64 to 84 seconds per theme, streamed by
an `<audio>` element. The owner asked for songs of 10 minutes or more. Eight
recordings of that length would be about 58 MB at 96 kbps.

AiFi now delivers each song as a list of notes and a few short instrument
recordings, with a Web Audio player. The eight songs run 10 to 12 minutes and
take 8.8 MB together. The owner kept all eight and asked for them in YASP.

This gives up two reasons the plan had for streaming: playing a song now
costs more processor time, and its instrument recordings sit decoded in
memory.

## Decision

- Each theme's song is a folder in `client/public/audio/music/`.
  `client/src/arcade/audio/song.ts` plays it, ported to TypeScript from AiFi's
  player. The recorded loops are removed.
- The final limiter is the browser's own compressor and not AiFi's audio
  worklet. The worklet is loaded from a `blob:` URL, which the CSP blocks, and
  worklets do not exist on plain HTTP, where people self-host YASP.
- Weak devices, by the same test the effects tiers use (four or fewer cores,
  or under 4 GB of memory), play without the room reverb. The reverb is about
  two thirds of the work.
- The audio context asks for `latencyHint: "playback"`, and is suspended while
  music is off or the tab is hidden.
- Unchanged from ADR 0005: files come from the app's own origin, the CSP is
  not touched, and nothing is fetched and no `AudioContext` is created until
  the person turns sound on.

## Consequences

- The repository and image stay at roughly the size ADR 0005 accepted.
- Only the song on screen is loaded. Decoded, it takes from 8 MB
  (`dungeon-8bit`) to 61 MB (`phosphor`) of memory.
- Song files must match the format `song.ts` reads. A change to AiFi's format
  means a change here.
