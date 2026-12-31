// The voice of an insect: its wings and flight muscles, computed wing beat by wing beat. Real recordings of angry bees
// show what matters here: no two beats are alike, the shell rings at a few fixed pitches whatever the wings do, the
// moving air hisses with every stroke, and the pitch climbs with the anger.

/** A line through points [share of the length 0..1, value]. */
export type Curve = readonly (readonly [number, number])[];

export interface Species {
  /** Pitches at which the shell rings (Hz) and how strongly. */
  readonly rings: Curve;
  /** Above this the voice gets quieter (Hz). */
  readonly dullness: number;
}
export const BEE: Species = {
  rings: [
    [510, 1],
    [1080, 1],
    [2450, 1],
    [3900, 0.6],
  ],
  dullness: 5200,
};
/** Four times as heavy: everything lies deeper. */
export const HORNET: Species = {
  rings: [
    [235, 1],
    [560, 1],
    [1320, 1],
    [2500, 0.6],
  ],
  dullness: 3400,
};

export interface Buzzing {
  species: Species;
  seconds: number;
  /** Wing beats per second. */
  pitch: Curve;
  loudness: Curve;
  /** Share of the hissing air, 0..1. */
  breath?: number;
  /** How irregular the beats are, 0..1. */
  unrest?: number;
  /** Wings that hit something stop again and again: so many times a second. */
  stutter?: number;
}

type RandomSource = () => number;
const TURN = Math.PI * 2;
/** Pitch and loudness are read from their curves only once for this many samples. */
const CONTROL_STEP = 16;
/** Moments of the two strokes in a wing beat and their length, as a share of the beat. */
const DOWNSTROKE = { at: 0.24, width: 0.055 };
const UPSTROKE = { at: 0.68, width: 0.075 };
/** The closer to 1, the longer a part of the shell rings. */
const RING_DAMPING = 0.985;
/** Share of the plain wing beat, without the ringing shell. */
const PLAIN_SHARE = 0.16;

export function valueAt(curve: Curve, share: number): number {
  let [lastShare, lastValue] = curve[0]!;
  for (const [pointShare, value] of curve) {
    if (share <= pointShare) {
      const width = pointShare - lastShare;
      return width > 0 ? lastValue + ((value - lastValue) * (share - lastShare)) / width : value;
    }
    lastShare = pointShare;
    lastValue = value;
  }
  return lastValue;
}

const stroke = (phase: number, { at, width }: typeof DOWNSTROKE) => Math.exp(-(((phase - at) / width) ** 2));

/** A part of the shell that rings at its own pitch when it is struck: a band-pass filter with two poles and gain 1. */
class Ring {
  private readonly a: number;
  private readonly b: number;
  private readonly gain: number;
  private last = 0;
  private beforeLast = 0;
  private lastInput = 0;
  private inputBeforeLast = 0;

  constructor(frequency: number, gain: number, rate: number, damping = RING_DAMPING) {
    this.a = 2 * damping * Math.cos((TURN * frequency) / rate);
    this.b = -damping * damping;
    this.gain = (gain * (1 - damping * damping)) / 2;
  }

  next(input: number): number {
    const value = this.gain * (input - this.inputBeforeLast) + this.a * this.last + this.b * this.beforeLast;
    this.beforeLast = this.last;
    this.last = value;
    this.inputBeforeLast = this.lastInput;
    this.lastInput = input;
    return value;
  }
}

/** Adds the voice of one insect to the samples, beginning at the second `from`. */
export function addBuzzing(
  samples: Float32Array,
  rate: number,
  from: number,
  buzzing: Buzzing,
  random: RandomSource = Math.random,
) {
  const { species, seconds, pitch, loudness, breath = 0.3, unrest = 0.4, stutter = 0 } = buzzing;
  const rings = species.rings.map(([frequency, gain]) => new Ring(frequency * (0.95 + 0.1 * random()), gain, rate));
  const smoothing = 1 - Math.exp((-TURN * species.dullness) / rate);
  const first = Math.floor(from * rate);
  const count = Math.min(Math.floor(seconds * rate), samples.length - first);
  let phase = random();
  let beatPitch = 1;
  let beatStrength = 1;
  let wingsStopped = 0;
  let nextStop = stutter ? random() / stutter : Number.POSITIVE_INFINITY;
  let smoothed = 0;
  let currentPitch = 0;
  let currentLoudness = 0;
  for (let i = 0; i < count; i++) {
    const time = i / rate;
    if (i % CONTROL_STEP === 0) {
      currentPitch = valueAt(pitch, i / count);
      currentLoudness = valueAt(loudness, i / count);
    }
    phase += (currentPitch * beatPitch) / rate;
    if (phase >= 1) {
      phase -= 1;
      beatPitch = 1 + unrest * 0.09 * (random() * 2 - 1);
      beatStrength = 1 - unrest * 0.6 * random();
    }
    if (time > nextStop) {
      wingsStopped = 1;
      nextStop = time + (0.5 + random()) / stutter;
    }
    wingsStopped *= 1 - 90 / rate;
    const down = stroke(phase, DOWNSTROKE);
    const up = stroke(phase, UPSTROKE);
    const air = (random() * 2 - 1) * breath * (0.25 + down + 0.7 * up);
    const strength = currentLoudness * beatStrength * (1 - Math.min(1, wingsStopped * 1.15));
    const struck = (down - 0.72 * up + 0.12 * Math.sin(TURN * phase) + air) * strength;
    let value = struck * PLAIN_SHARE;
    for (const ring of rings) value += ring.next(struck);
    smoothed += (value - smoothed) * smoothing;
    samples[first + i]! += smoothed;
  }
}

/** Adds a knock on a shell: a short crack that rings at the given pitches. */
export function addKnock(
  samples: Float32Array,
  rate: number,
  at: number,
  pitches: Curve,
  gain: number,
  random: RandomSource = Math.random,
) {
  const first = Math.floor(at * rate);
  const crack = rate * 0.0012;
  const rings = pitches.map(([frequency, strength]) => new Ring(frequency * (0.92 + 0.16 * random()), strength, rate));
  const count = Math.min(Math.floor(rate * 0.06), samples.length - first);
  for (let i = 0; i < count; i++) {
    const input = i < crack ? (random() * 2 - 1) * 30 : 0;
    let value = input * 0.03;
    for (const ring of rings) value += ring.next(input);
    samples[first + i]! += value * gain;
  }
}

/** Adds the dull push of one body against another. */
export function addThud(samples: Float32Array, rate: number, at: number, pitch: number, seconds: number, gain: number) {
  const first = Math.floor(at * rate);
  const count = Math.min(Math.floor(seconds * 4 * rate), samples.length - first);
  let phase = 0;
  for (let i = 0; i < count; i++) {
    const time = i / rate;
    phase += (pitch * (0.6 + 0.4 * Math.exp(-time / (seconds * 0.4)))) / rate;
    samples[first + i]! += Math.sin(TURN * phase) * Math.exp(-time / seconds) * Math.min(1, time * 900) * gain;
  }
}

/** Scales the samples to the same loudness, whatever they are made of, and fades both ends. */
export function finish(samples: Float32Array, rate: number, level: number, highestPeak = 0.95) {
  const fade = Math.min(samples.length / 4, rate * 0.004);
  let peak = 0;
  let loudest = 0;
  const windowSize = Math.floor(rate * 0.05);
  for (let start = 0; start < samples.length; start += windowSize) {
    let sum = 0;
    const end = Math.min(samples.length, start + windowSize);
    for (let i = start; i < end; i++) {
      sum += samples[i]! ** 2;
      peak = Math.max(peak, Math.abs(samples[i]!));
    }
    loudest = Math.max(loudest, Math.sqrt(sum / windowSize));
  }
  const scale = Math.min(level / (loudest || 1), highestPeak / (peak || 1));
  for (let i = 0; i < samples.length; i++) {
    const edge = Math.min(1, i / (fade * 0.25), (samples.length - 1 - i) / fade);
    samples[i] = samples[i]! * scale * edge;
  }
}
