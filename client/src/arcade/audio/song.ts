/**
 * Plays a song from its notes and a few recorded samples, composed in AiFi.
 * Each song is a folder with a `song.json` and some sprites: short recordings
 * laid end to end in one file, which the notes play at different pitches.
 *
 * Ported from AiFi's `renders/web/player.js`. The sound graph, constants, and
 * timing match it, apart from the final limiter (see `createLimiter`).
 */

/** [seconds, value] */
type Point = [number, number];

type Expression = {
  /** Milliseconds of the sample's attack to skip. */
  s?: number;
  /** Vibrato: rate in Hz, depth in cents, seconds before it begins. */
  vib?: [number, number, number];
  /** Pitch bend in semitones over the note. */
  b?: Point[];
};

/** [start in seconds, duration, MIDI pitch, velocity, expression] */
type Note = [number, number, number, number, Expression?];

type Part = { notes: Note[]; dyn?: Point[] | null };

/** One recorded note inside a sprite. */
type Zone = {
  /** Pitch and velocity of the recording. */
  p: number;
  v: number;
  /** Offset and duration in the sprite. */
  o: number;
  d: number;
  /** Gain, and tuning error in cents. */
  g: number;
  t?: number;
  /** Start and end of the sustain loop, from the offset. */
  ls?: number;
  le?: number;
};

type Instrument = {
  sprite: string;
  zones: Zone[];
  pan: [number, number];
  /** Level in dB for each velocity. */
  vel: Point[];
  /** Release time constant. Without one a sample always rings out. */
  rel: number | null;
  level: number;
  /** Sends to the first room, the second room, and the echo. */
  send: number;
  send2?: number;
  echo: number;
  /** Curves over the whole song: level in dB, low-pass cutoff, and echo send. */
  lane?: Point[];
  lpf?: Point[];
  q?: number;
  throw?: Point[];
  /** Tape-like pitch drift. */
  wobble?: { rate: number; depth: number; flutter?: number };
  /** Dips when the `from` instrument plays. */
  duck?: { from: string; depth: number; rel: number };
};

/** A reverb response: left input then right input, at two offsets in a stereo sprite. */
type Room = { offsets: number[]; length: number; gain: number };

export type SongData = {
  /** Length in seconds. */
  loop: number;
  instruments: Record<string, Instrument>;
  parts: Record<string, Part>;
  /** Phrases that replace what is written between `at` and `to` on later passes. */
  alts?: { at: number; to: number; parts: Record<string, Part> }[];
  room: Room;
  room2?: Room;
  /** A noise loop under everything. */
  bed?: { gain: number; length: number };
  echo?: { time: number; fb: number; wet: number; damp: number };
  master: { gain: number; ceiling: number; release: number; eq?: { f: number; g: number; q: number }[] };
};

type Channel = {
  instrument: Instrument;
  input: GainNode;
  strip: GainNode;
  tone?: BiquadFilterNode;
  echoSend?: GainNode;
  duck?: GainNode;
};

/** How far ahead notes are handed to the audio thread, and how often. */
const LOOKAHEAD_S = 1.5;
const TICK_MS = 250;
const FADE_OUT_S = 0.1;

/** Faster drifts added to a wobble: rate in Hz, share of its depth. */
const FLUTTER = [
  [6.7, 0.35],
  [10.3, 0.25],
];

const fromDb = (db: number) => 10 ** (db / 20);

function valueAt(points: Point[], x: number): number {
  const next = points.findIndex(([at]) => x <= at);
  if (next === -1) {
    return points[points.length - 1][1];
  }
  if (next === 0) {
    return points[0][1];
  }
  const [x0, y0] = points[next - 1];
  const [x1, y1] = points[next];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/**
 * The parts as played on one pass. The first pass is the song as written. The
 * three after it swap in the odd, the even, and then all the alternate phrases.
 */
export function arrange(data: SongData, pass: number): Record<string, Part> {
  const swapped = (data.alts ?? []).filter((_, index) => (pass % 4) & (1 << (index % 2)));
  return Object.fromEntries(
    Object.entries(data.parts).map(([id, part]) => {
      let { notes, dyn } = part;
      for (const { at, to, parts } of swapped) {
        const phrase = parts[id];
        if (!phrase) {
          continue;
        }
        const outside = ([time]: Note | Point) => time < at - 0.05 || time >= to - 0.05;
        notes = notes.filter(outside).concat(phrase.notes);
        if (dyn && phrase.dyn) {
          dyn = dyn
            .filter(outside)
            .concat(phrase.dyn)
            .sort((a, b) => a[0] - b[0]);
        }
      }
      return [id, { notes, dyn }];
    })
  );
}

export class Song {
  private readonly out: GainNode;
  private readonly mix: GainNode;
  private readonly channels: Record<string, Channel> = {};
  private readonly live = new Set<AudioScheduledSourceNode>();
  private timer: ReturnType<typeof setInterval> | undefined;

  private pass = 0;
  private passStart = 0;
  private notes: { id: string; note: Note }[] = [];
  private nextNote = 0;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly data: SongData,
    private readonly sprites: Record<string, AudioBuffer>
  ) {
    // Silent until `setVolume`, which fades it in.
    this.out = this.gain(0, context.destination);
    this.mix = this.gain(fromDb(data.master.gain), this.createMaster());
    this.mix.channelCount = 2;
    this.mix.channelCountMode = "explicit";

    const room = this.createRoom(data.room, "room");
    const room2 = this.createRoom(data.room2, "room2");
    const echo = this.createEcho();
    for (const [id, instrument] of Object.entries(data.instruments)) {
      this.channels[id] = this.createChannel(instrument, room, room2, echo);
    }
  }

  setVolume(volume: number) {
    this.out.gain.setTargetAtTime(volume, this.context.currentTime, 0.1);
  }

  start() {
    this.beginPass(0, this.context.currentTime + 0.1);
    this.startBed();
    this.schedule();
    this.timer = setInterval(() => this.schedule(), TICK_MS);
  }

  /** Fades the song out and lets go of everything it holds. It cannot be started again. */
  dispose() {
    clearInterval(this.timer);
    const now = this.context.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setTargetAtTime(0, now, FADE_OUT_S / 5);
    for (const source of this.live) {
      source.stop(now + FADE_OUT_S);
    }
    setTimeout(() => this.out.disconnect(), FADE_OUT_S * 1000 + 50);
  }

  /** Hands over every note that starts within the lookahead, across the end of a pass. */
  private schedule() {
    const horizon = this.context.currentTime + LOOKAHEAD_S;
    for (;;) {
      const next = this.notes[this.nextNote];
      if (next) {
        if (this.passStart + next.note[0] > horizon) {
          return;
        }
        this.playNote(next.id, next.note);
        this.nextNote += 1;
      } else {
        const end = this.passStart + this.data.loop;
        if (end > horizon) {
          return;
        }
        this.beginPass(this.pass + 1, end);
      }
    }
  }

  private beginPass(pass: number, at: number) {
    this.pass = pass;
    this.passStart = at;
    this.nextNote = 0;
    const parts = arrange(this.data, pass);
    this.notes = Object.entries(parts)
      .flatMap(([id, part]) => part.notes.map((note) => ({ id, note })))
      .sort((a, b) => a.note[0] - b.note[0]);

    for (const [id, { dyn }] of Object.entries(parts)) {
      const { instrument, input, strip, tone, echoSend } = this.channels[id];
      if (dyn) {
        this.ride(input.gain, dyn);
      }
      if (instrument.lane) {
        this.ride(strip.gain, instrument.lane, (db) => fromDb(db - instrument.level));
      }
      if (tone && instrument.lpf) {
        // Sweeps in octaves, so it is even to the ear.
        const octaves = instrument.lpf.map(([time, hz]): Point => [time, Math.log2(hz)]);
        this.ride(tone.frequency, octaves, (octave) => 2 ** octave);
      }
      if (echoSend && instrument.throw) {
        this.ride(echoSend.gain, instrument.throw);
      }
    }
  }

  /** Automates `param` along `points`. A curved `shape` is followed in eight straight steps. */
  private ride(param: AudioParam, points: Point[], shape?: (value: number) => number) {
    const value = shape ?? ((plain: number) => plain);
    param.setValueAtTime(value(points[0][1]), this.passStart);
    for (let index = 1; index < points.length; index += 1) {
      const [x0, y0] = points[index - 1];
      const [x1, y1] = points[index];
      const steps = shape && y0 !== y1 ? 8 : 1;
      for (let step = 1; step <= steps; step += 1) {
        const share = step / steps;
        param.linearRampToValueAtTime(value(y0 + (y1 - y0) * share), this.passStart + x0 + (x1 - x0) * share);
      }
    }
  }

  private playNote(id: string, [start, duration, pitch, velocity, expression = {}]: Note) {
    const { context } = this;
    for (const { duck, instrument } of Object.values(this.channels)) {
      if (duck && instrument.duck?.from === id) {
        const at = this.passStart + start;
        duck.gain.setTargetAtTime(1 - instrument.duck.depth, at, 0.004);
        duck.gain.setTargetAtTime(1, at + 0.03, instrument.duck.rel);
      }
    }

    const { instrument, input } = this.channels[id];
    const { sampleRate } = context;
    // A start between two samples dulls the top end.
    const snap = (seconds: number) => Math.round(seconds * sampleRate) / sampleRate;
    const at = snap(this.passStart + start);

    const distance = (zone: Zone) => Math.abs(zone.p - pitch) * 100 + Math.abs(zone.v - velocity);
    const zone = instrument.zones.reduce((best, other) => (distance(other) < distance(best) ? other : best));
    const cents = (pitch - zone.p) * 100 - (zone.t ?? 0);
    const rate = 2 ** (cents / 1200);
    const level = zone.g * fromDb(valueAt(instrument.vel, velocity) - valueAt(instrument.vel, zone.v));

    const source = context.createBufferSource();
    source.buffer = this.sprites[instrument.sprite];
    source.playbackRate.value = rate;
    if (expression.vib || expression.b) {
      this.bend(source.playbackRate, cents, at, duration, expression);
    }

    const envelope = this.gain(level, input);
    source.connect(envelope);
    const skip = (expression.s ?? 0) / 1000;
    if (skip) {
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(level, at + 0.004);
    }

    let end = at + zone.d / rate;
    if (zone.ls !== undefined && zone.le !== undefined) {
      source.loop = true;
      source.loopStart = zone.o + zone.ls;
      source.loopEnd = zone.o + zone.le;
      end = Infinity;
    }
    if (instrument.rel) {
      envelope.gain.setValueAtTime(level, at + duration);
      envelope.gain.setTargetAtTime(0, at + duration, instrument.rel);
      end = Math.min(end, at + duration + instrument.rel * 8);
    }

    source.start(at, snap(zone.o + skip));
    source.stop(end);
    this.live.add(source);
    source.onended = () => {
      this.live.delete(source);
      envelope.disconnect();
    };
  }

  private bend(rate: AudioParam, cents: number, at: number, duration: number, { vib, b }: Expression) {
    const steps = Math.ceil(duration * 80);
    const curve = new Float32Array(steps + 1);
    for (let step = 0; step <= steps; step += 1) {
      const time = (step / steps) * duration;
      let offset = b ? valueAt(b, time) * 100 : 0;
      if (vib) {
        const [hz, depth, delay] = vib;
        const since = time - delay;
        if (since > 0) {
          const fadeIn = Math.min(1 / hz, (duration - delay) / 2);
          const share = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, since / fadeIn));
          offset += depth * share * Math.sin(2 * Math.PI * hz * since);
        }
      }
      curve[step] = 2 ** ((cents + offset) / 1200);
    }
    rate.setValueCurveAtTime(curve, at, duration);
  }

  private startBed() {
    const { bed } = this.data;
    if (!bed) {
      return;
    }
    const source = new AudioBufferSourceNode(this.context, {
      buffer: this.sprites.bed,
      loop: true,
      loopStart: 0.05,
      loopEnd: bed.length,
    });
    source.connect(this.gain(bed.gain, this.mix));
    source.start(this.passStart);
    this.live.add(source);
  }

  private gain(value: number, to?: AudioNode | AudioParam): GainNode {
    const node = this.context.createGain();
    node.gain.value = value;
    if (to instanceof AudioParam) {
      node.connect(to);
    } else if (to) {
      node.connect(to);
    }
    return node;
  }

  /** The end of the chain. Returns the node the mix feeds. */
  private createMaster(): AudioNode {
    const { eq = [], ceiling, release } = this.data.master;
    let head: AudioNode = this.createLimiter(ceiling, release / 1000);
    for (const { f, g, q } of eq) {
      const band = new BiquadFilterNode(this.context, { type: "peaking", frequency: f, gain: g, Q: q });
      band.connect(head);
      head = band;
    }
    return head;
  }

  /**
   * Catches the rare peak over the ceiling. AiFi's player does this in an audio
   * worklet, which the CSP blocks and which does not exist on plain HTTP. The
   * built-in compressor needs neither, and leaves everything under its
   * threshold alone, except for a fixed make-up gain that is undone here.
   */
  private createLimiter(ceiling: number, release: number): AudioNode {
    const ratio = 20;
    const makeUpDb = -ceiling * (1 - 1 / ratio) * 0.6;
    const limiter = new DynamicsCompressorNode(this.context, {
      threshold: ceiling,
      knee: 0,
      ratio,
      attack: 0.001,
      release,
    });
    limiter.connect(this.gain(fromDb(-makeUpDb), this.out));
    return limiter;
  }

  /** A true-stereo reverb, or nothing when its response was not loaded. */
  private createRoom(room: Room | undefined, sprite: string): AudioNode | undefined {
    const recording = this.sprites[sprite];
    if (!room || !recording) {
      return undefined;
    }
    const { sampleRate } = this.context;
    const length = Math.round(room.length * sampleRate);
    const response = this.context.createBuffer(4, length, sampleRate);
    const scale = (room.gain * 44_100) / sampleRate;
    room.offsets.forEach((offset, side) => {
      const from = Math.round(offset * sampleRate);
      for (const channel of [0, 1]) {
        const samples = recording.getChannelData(channel).slice(from, from + length);
        response.copyToChannel(
          samples.map((sample) => sample * scale),
          side * 2 + channel
        );
      }
    });
    const reverb = new ConvolverNode(this.context, {
      buffer: response,
      disableNormalization: true,
      channelCount: 2,
      channelCountMode: "explicit",
    });
    reverb.connect(this.mix);
    return reverb;
  }

  /** An echo that starts on the left, then crosses over and back. */
  private createEcho(): AudioNode | undefined {
    const { echo } = this.data;
    if (!echo) {
      return undefined;
    }
    const { context } = this;
    const warped = Math.tan((Math.PI * echo.damp) / context.sampleRate);
    const damp = () =>
      context.createIIRFilter(
        [warped / (1 + warped), warped / (1 + warped)],
        [1, (warped - 1) / (warped + 1)]
      );
    const left = new DelayNode(context, { maxDelayTime: 3, delayTime: echo.time });
    const right = new DelayNode(context, { maxDelayTime: 3, delayTime: echo.time });
    left.connect(damp()).connect(this.gain(echo.fb, right));
    right.connect(damp()).connect(this.gain(echo.fb, left));

    const merger = context.createChannelMerger(2);
    left.connect(merger, 0, 0);
    right.connect(merger, 0, 1);
    merger.connect(this.gain(echo.wet, this.mix));

    const input = this.gain(1, left);
    input.channelCount = 1;
    input.channelCountMode = "explicit";
    return input;
  }

  private createChannel(
    instrument: Instrument,
    room?: AudioNode,
    room2?: AudioNode,
    echo?: AudioNode
  ): Channel {
    const { context } = this;
    const channel: Channel = { instrument, input: this.gain(1), strip: this.gain(1) };

    if (instrument.lpf) {
      channel.tone = new BiquadFilterNode(context, {
        type: "lowpass",
        Q: instrument.q ?? 1,
        frequency: instrument.lpf[0][1],
      });
      channel.input.connect(channel.tone).connect(channel.strip);
    } else {
      channel.input.connect(channel.strip);
    }

    let post: AudioNode = channel.strip;
    if (this.sprites[instrument.sprite].numberOfChannels === 1) {
      const merger = context.createChannelMerger(2);
      instrument.pan.forEach((level, side) => {
        const pan = this.gain(level);
        channel.strip.connect(pan);
        pan.connect(merger, 0, side);
      });
      post = merger;
    }
    if (instrument.wobble) {
      post = this.createWobble(post, instrument.wobble);
    }
    if (instrument.duck) {
      channel.duck = this.gain(1);
      post.connect(channel.duck);
      post = channel.duck;
    }

    post.connect(this.mix);
    if (room && instrument.send) {
      post.connect(this.gain(instrument.send, room));
    }
    if (room2 && instrument.send2) {
      post.connect(this.gain(instrument.send2, room2));
    }
    if (echo && instrument.echo) {
      channel.echoSend = this.gain(instrument.echo, echo);
      post.connect(channel.echoSend);
    }
    return channel;
  }

  /** Bends the pitch of `input` slowly up and down by moving a short delay. */
  private createWobble(input: AudioNode, { rate, depth, flutter = 0 }: NonNullable<Instrument["wobble"]>) {
    const drifts = [[rate, depth], ...FLUTTER.map(([hz, share]) => [hz, share * flutter * depth])]
      .filter(([, cents]) => cents)
      .map(([hz, cents]) => ({ hz, seconds: (2 ** (cents / 1200) - 1) / (2 * Math.PI * hz) }));
    const delay = new DelayNode(this.context, {
      maxDelayTime: 0.1,
      delayTime: drifts.reduce((total, { seconds }) => total + seconds, 0.002),
    });
    for (const { hz, seconds } of drifts) {
      const oscillator = new OscillatorNode(this.context, { frequency: hz });
      oscillator.connect(this.gain(seconds, delay.delayTime));
      oscillator.start();
      this.live.add(oscillator);
    }
    input.connect(delay);
    return delay;
  }
}

async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return response;
}

/**
 * Loads the song in the folder `base`. The room reverb is about two thirds of
 * the work of playing a song, so `reverb: false` is for weak devices.
 */
export async function loadSong(
  context: BaseAudioContext,
  base: string,
  { reverb }: { reverb: boolean }
): Promise<Song> {
  const data = (await (await fetchOk(`${base}song.json`)).json()) as SongData;
  const names = new Set(Object.values(data.instruments).map(({ sprite }) => sprite));
  if (data.bed) {
    names.add("bed");
  }
  if (reverb) {
    names.add("room");
    if (data.room2) {
      names.add("room2");
    }
  }
  const sprites = await Promise.all(
    [...names].map(async (name) => {
      const file = await fetchOk(`${base}${name}.m4a`);
      return [name, await context.decodeAudioData(await file.arrayBuffer())] as const;
    })
  );
  return new Song(context, data, Object.fromEntries(sprites));
}
