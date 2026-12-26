import { playSequence, type ToneSpec } from "../../lib/audio";
import type { ArcadeEvent } from "../events";
import type { GameSound } from "../games/types";

type GameSoundName = GameSound | "game_over";
/** The timer's chime and the honk already have their own sounds in `lib/audio`. */
type SilentEvent = "timer_done" | "honk";
type SoundName =
  | Exclude<ArcadeEvent["type"], SilentEvent>
  | "reveal_consensus"
  | "reveal_split"
  | GameSoundName;

/**
 * Every arcade sound effect, synthesized from a handful of oscillator notes
 * and noise bursts. Nothing is downloaded.
 */
const SOUNDS: Record<SoundName, ToneSpec[]> = {
  // Laser zap: a fast falling square wave.
  vote_cast: [{ at: 0, duration: 0.14, frequency: 1320, endFrequency: 220, volume: 0.06, type: "square" }],
  // Lock-in: two quick rising blips.
  self_vote: [
    { at: 0, duration: 0.06, frequency: 660, volume: 0.07, type: "square" },
    { at: 0.07, duration: 0.1, frequency: 990, volume: 0.07, type: "square" },
  ],
  // Explosion: a noise burst that closes down, over a falling thump.
  reveal: [
    { at: 0, duration: 0.45, frequency: 2400, endFrequency: 180, volume: 0.16, type: "noise" },
    { at: 0, duration: 0.3, frequency: 140, endFrequency: 40, volume: 0.14, type: "sine" },
  ],
  // Explosion, then a rising major arpeggio.
  reveal_consensus: [
    { at: 0, duration: 0.3, frequency: 2400, endFrequency: 300, volume: 0.12, type: "noise" },
    { at: 0.1, duration: 0.1, frequency: 523, volume: 0.07, type: "square" },
    { at: 0.2, duration: 0.1, frequency: 659, volume: 0.07, type: "square" },
    { at: 0.3, duration: 0.1, frequency: 784, volume: 0.07, type: "square" },
    { at: 0.4, duration: 0.32, frequency: 1047, volume: 0.08, type: "square" },
    { at: 0.4, duration: 0.32, frequency: 523, volume: 0.05, type: "triangle" },
  ],
  // Explosion, then a low falling stinger.
  reveal_split: [
    { at: 0, duration: 0.45, frequency: 2400, endFrequency: 180, volume: 0.16, type: "noise" },
    { at: 0.12, duration: 0.22, frequency: 196, endFrequency: 185, volume: 0.07, type: "sawtooth" },
    { at: 0.36, duration: 0.4, frequency: 147, endFrequency: 98, volume: 0.08, type: "sawtooth" },
  ],
  // Three-note riff upward.
  round_start: [
    { at: 0, duration: 0.09, frequency: 392, volume: 0.06, type: "square" },
    { at: 0.1, duration: 0.09, frequency: 523, volume: 0.06, type: "square" },
    { at: 0.2, duration: 0.2, frequency: 784, volume: 0.07, type: "square" },
  ],
  // Coin.
  player_joined: [
    { at: 0, duration: 0.07, frequency: 988, volume: 0.06, type: "square" },
    { at: 0.07, duration: 0.3, frequency: 1319, volume: 0.06, type: "square" },
  ],
  // Power-down.
  player_left: [{ at: 0, duration: 0.35, frequency: 440, endFrequency: 110, volume: 0.06, type: "triangle" }],
  // Blocker Hop, a hop: a quick chirp upward.
  hop: [{ at: 0, duration: 0.09, frequency: 330, endFrequency: 660, volume: 0.04, type: "square" }],
  // Blocker Hop, through a gap: a two-note chime.
  gate_cleared: [
    { at: 0, duration: 0.06, frequency: 784, volume: 0.05, type: "triangle" },
    { at: 0.06, duration: 0.12, frequency: 1175, volume: 0.06, type: "triangle" },
  ],
  // Bug Blaster, a shot: a thin falling zap. Quiet, because it repeats while Space is held.
  ship_shot: [{ at: 0, duration: 0.07, frequency: 1760, endFrequency: 520, volume: 0.025, type: "square" }],
  // Bug Blaster, a bug destroyed: a short crunch over a falling squeak.
  bug_hit: [
    { at: 0, duration: 0.09, frequency: 3200, endFrequency: 700, volume: 0.09, type: "noise" },
    { at: 0, duration: 0.08, frequency: 620, endFrequency: 200, volume: 0.04, type: "square" },
  ],
  // Bug Blaster, a life lost: a low rumble.
  ship_hit: [
    { at: 0, duration: 0.28, frequency: 1100, endFrequency: 150, volume: 0.12, type: "noise" },
    { at: 0, duration: 0.28, frequency: 220, endFrequency: 70, volume: 0.06, type: "sawtooth" },
  ],
  // Bug Blaster, a wave cleared: three notes up.
  wave_cleared: [
    { at: 0.06, duration: 0.07, frequency: 587, volume: 0.05, type: "square" },
    { at: 0.13, duration: 0.07, frequency: 740, volume: 0.05, type: "square" },
    { at: 0.2, duration: 0.16, frequency: 880, volume: 0.05, type: "square" },
  ],
  // Uptime Defense, a launch: a whoosh that opens up, over a rising tone.
  launch: [
    { at: 0, duration: 0.18, frequency: 300, endFrequency: 1800, volume: 0.06, type: "noise" },
    { at: 0, duration: 0.16, frequency: 180, endFrequency: 420, volume: 0.05, type: "triangle" },
  ],
  // Uptime Defense, an incident stopped: a pop and a bright ping.
  intercept: [
    { at: 0, duration: 0.12, frequency: 2600, endFrequency: 400, volume: 0.09, type: "noise" },
    { at: 0.03, duration: 0.16, frequency: 1397, endFrequency: 1319, volume: 0.05, type: "sine" },
  ],
  // Uptime Defense, a server lost: a two-tone alarm.
  server_lost: [
    { at: 0, duration: 0.14, frequency: 311, volume: 0.06, type: "sawtooth" },
    { at: 0.15, duration: 0.22, frequency: 208, endFrequency: 156, volume: 0.07, type: "sawtooth" },
  ],
  // Ticket Tower, an off-centre drop: a dull thud.
  ticket_drop: [
    { at: 0, duration: 0.1, frequency: 196, endFrequency: 98, volume: 0.1, type: "triangle" },
    { at: 0, duration: 0.05, frequency: 1200, endFrequency: 300, volume: 0.06, type: "noise" },
  ],
  // Ticket Tower, a perfect drop: the thud with a bright chord on top.
  ticket_perfect: [
    { at: 0, duration: 0.1, frequency: 196, endFrequency: 98, volume: 0.1, type: "triangle" },
    { at: 0.03, duration: 0.2, frequency: 1047, volume: 0.05, type: "triangle" },
    { at: 0.08, duration: 0.22, frequency: 1568, volume: 0.05, type: "triangle" },
  ],
  // Coffee Catch, a catch: a soft plop.
  coffee_caught: [{ at: 0, duration: 0.09, frequency: 440, endFrequency: 880, volume: 0.07, type: "sine" }],
  // Coffee Catch, five in a row: a quick run upward.
  coffee_streak: [
    { at: 0.08, duration: 0.06, frequency: 1047, volume: 0.04, type: "square" },
    { at: 0.14, duration: 0.06, frequency: 1319, volume: 0.04, type: "square" },
    { at: 0.2, duration: 0.14, frequency: 1568, volume: 0.04, type: "square" },
  ],
  // Coffee Catch, a coffee missed: a splash over a falling tone.
  coffee_spilled: [
    { at: 0, duration: 0.2, frequency: 1500, endFrequency: 250, volume: 0.1, type: "noise" },
    { at: 0, duration: 0.22, frequency: 262, endFrequency: 131, volume: 0.06, type: "triangle" },
  ],
  // Coffee Catch, a bug in the mug: a harsh buzz.
  bug_caught: [{ at: 0, duration: 0.26, frequency: 147, endFrequency: 110, volume: 0.08, type: "sawtooth" }],
  // Backlog Crawler, a turn: a faint tick. Quiet, because it repeats constantly.
  crawler_turn: [{ at: 0, duration: 0.03, frequency: 494, volume: 0.02, type: "square" }],
  // Backlog Crawler, a ticket eaten: two quick bites.
  ticket_eaten: [
    { at: 0, duration: 0.05, frequency: 523, endFrequency: 392, volume: 0.05, type: "square" },
    { at: 0.06, duration: 0.07, frequency: 784, endFrequency: 659, volume: 0.05, type: "square" },
  ],
  // Mini-game over: a small crunch and a falling tone.
  game_over: [
    { at: 0, duration: 0.25, frequency: 1800, endFrequency: 200, volume: 0.1, type: "noise" },
    { at: 0, duration: 0.4, frequency: 330, endFrequency: 82, volume: 0.07, type: "square" },
  ],
};

function soundFor(event: ArcadeEvent): SoundName | null {
  if (event.type === "timer_done" || event.type === "honk") {
    return null;
  }
  if (event.type === "reveal" && event.outcome !== "mixed") {
    return event.outcome === "consensus" ? "reveal_consensus" : "reveal_split";
  }
  return event.type;
}

export function playEventSound(event: ArcadeEvent) {
  const name = soundFor(event);
  if (name) {
    void playSequence(SOUNDS[name], `arcade:${name}`);
  }
}

export function playGameSound(name: GameSoundName) {
  void playSequence(SOUNDS[name], `arcade:${name}`);
}
