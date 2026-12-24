import { playSequence, type ToneSpec } from "../../lib/audio";
import type { ArcadeEvent } from "../events";

type GameSoundName = "game_score" | "game_over";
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
  // Mini-game point: one short blip.
  game_score: [{ at: 0, duration: 0.05, frequency: 880, volume: 0.05, type: "square" }],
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
