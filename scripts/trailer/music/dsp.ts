// Basic tools for computing sound: stereo tracks, filters, reverb, limiter and WAV files. Nothing here plays anything.
import { writeFileSync } from 'node:fs';

export const RATE = 48_000;
const TURN = Math.PI * 2;

export type Samples = Float32Array<ArrayBuffer>;

/** Random numbers that are the same in every run, -1..1. */
export function noiseSource(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x80000000 - 1;
  };
}

export const samplesFor = (seconds: number): Samples => new Float32Array(Math.ceil(seconds * RATE));

/** Fills samples with a function of the time in seconds. */
export function render(seconds: number, valueAt: (time: number, index: number) => number): Samples {
  const samples = samplesFor(seconds);
  for (let i = 0; i < samples.length; i++) samples[i] = valueAt(i / RATE, i);
  return samples;
}

// ---- tracks ----

export class Track {
  readonly left: Samples;
  readonly right: Samples;

  constructor(seconds: number) {
    this.left = samplesFor(seconds);
    this.right = samplesFor(seconds);
  }

  /** Adds a mono sound. `pan`: -1 left … 1 right; two values: it moves from the first to the second. */
  add(sound: Samples, at: number, gain = 1, pan: number | readonly [number, number] = 0) {
    const first = Math.round(at * RATE);
    const [from, to] = typeof pan === 'number' ? [pan, pan] : pan;
    const count = Math.min(sound.length, this.left.length - first);
    for (let i = Math.max(0, -first); i < count; i++) {
      const angle = ((from + ((to - from) * i) / sound.length + 1) * Math.PI) / 4;
      this.left[first + i]! += sound[i]! * gain * Math.cos(angle) * Math.SQRT2;
      this.right[first + i]! += sound[i]! * gain * Math.sin(angle) * Math.SQRT2;
    }
  }

  /** Adds another track. */
  mix(other: Track, gain = 1) {
    for (const side of ['left', 'right'] as const) {
      const [target, source] = [this[side], other[side]];
      for (let i = 0; i < target.length; i++) target[i]! += source[i]! * gain;
    }
  }

  each(change: (samples: Samples) => void) {
    change(this.left);
    change(this.right);
  }

  /** Multiplies with a curve of the time in seconds. */
  shape(gainAt: (time: number) => number) {
    for (let i = 0; i < this.left.length; i++) {
      const gain = gainAt(i / RATE);
      this.left[i]! *= gain;
      this.right[i]! *= gain;
    }
  }
}

// ---- filters ----

type FilterKind = 'low' | 'high' | 'band';

/** A filter with two poles whose frequency may change with the time (seconds). */
export function filter(
  samples: Samples,
  kind: FilterKind,
  frequency: number | ((time: number) => number),
  resonance = Math.SQRT1_2,
): Samples {
  // state variable filter after Simper: stable while the frequency moves
  let [first, second] = [0, 0];
  let [a1, a2, a3, damping] = [0, 0, 0, 1 / resonance];
  const update = (hertz: number) => {
    const g = Math.tan((Math.PI * Math.min(hertz, RATE * 0.45)) / RATE);
    damping = 1 / resonance;
    a1 = 1 / (1 + g * (g + damping));
    a2 = g * a1;
    a3 = g * a2;
  };
  if (typeof frequency === 'number') update(frequency);
  for (let i = 0; i < samples.length; i++) {
    if (typeof frequency !== 'number' && i % 16 === 0) update(frequency(i / RATE));
    const input = samples[i]!;
    const difference = input - second;
    const band = a1 * first + a2 * difference;
    const low = second + a2 * first + a3 * difference;
    first = 2 * band - first;
    second = 2 * low - second;
    if (kind === 'low') samples[i] = low;
    else if (kind === 'band') samples[i] = band * damping;
    else samples[i] = input - damping * band - low;
  }
  return samples;
}

/** Raises or lowers the range above a frequency (shelf); gain in decibels. */
export function tilt(samples: Samples, frequency: number, decibels: number) {
  const gain = 10 ** (decibels / 20) - 1;
  const share = 1 - Math.exp((-TURN * frequency) / RATE);
  let low = 0;
  for (let i = 0; i < samples.length; i++) {
    low += (samples[i]! - low) * share;
    samples[i]! += (samples[i]! - low) * gain;
  }
}

/** A saw wave without the harsh mirror tones: `phase` 0..1 and its step per sample. */
export function saw(phase: number, step: number): number {
  const value = 2 * phase - 1;
  if (phase < step) {
    const t = phase / step;
    return value - (t + t - t * t - 1);
  }
  if (phase > 1 - step) {
    const t = (phase - 1) / step;
    return value - (t * t + t + t + 1);
  }
  return value;
}

/** Soft limit, adds overtones. */
export const saturate = (samples: Samples, drive: number) => {
  const scale = 1 / Math.tanh(drive);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(samples[i]! * drive) * scale;
};

// ---- space ----

/** Fast Fourier transform in place; the length is a power of two. */
function transform(real: Float64Array, imaginary: Float64Array, isInverse: boolean) {
  const { length } = real;
  for (let i = 1, j = 0; i < length; i++) {
    let bit = length >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j]!, real[i]!];
      [imaginary[i], imaginary[j]] = [imaginary[j]!, imaginary[i]!];
    }
  }
  for (let size = 2; size <= length; size <<= 1) {
    const half = size >> 1;
    const angle = ((isInverse ? 1 : -1) * TURN) / size;
    const cosines = new Float64Array(half);
    const sines = new Float64Array(half);
    for (let k = 0; k < half; k++) {
      cosines[k] = Math.cos(angle * k);
      sines[k] = Math.sin(angle * k);
    }
    for (let start = 0; start < length; start += size) {
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const re = real[b]! * cosines[k]! - imaginary[b]! * sines[k]!;
        const im = real[b]! * sines[k]! + imaginary[b]! * cosines[k]!;
        real[b] = real[a]! - re;
        imaginary[b] = imaginary[a]! - im;
        real[a]! += re;
        imaginary[a]! += im;
      }
    }
  }
}

/** Convolves both sides of a track, each with its own answer of the room. */
function convolve(track: Track, room: Track): Track {
  const needed = track.left.length + room.left.length;
  const length = 2 ** Math.ceil(Math.log2(needed));
  const result = new Track(track.left.length / RATE);
  // two real signals fit into one complex transform: left in the real part, right in the imaginary part
  const spectrum = (left: Samples, right: Samples) => {
    const real = new Float64Array(length);
    const imaginary = new Float64Array(length);
    real.set(left);
    imaginary.set(right);
    transform(real, imaginary, false);
    return { real, imaginary };
  };
  const dry = spectrum(track.left, track.right);
  const wet = spectrum(room.left, room.right);
  const real = new Float64Array(length);
  const imaginary = new Float64Array(length);
  for (let k = 0; k < length; k++) {
    const mirror = (length - k) % length;
    const [ar, ai, br, bi] = [dry.real[k]!, dry.imaginary[k]!, dry.real[mirror]!, dry.imaginary[mirror]!];
    const [cr, ci, dr, di] = [wet.real[k]!, wet.imaginary[k]!, wet.real[mirror]!, wet.imaginary[mirror]!];
    const [leftRe, leftIm, rightRe, rightIm] = [(ar + br) / 2, (ai - bi) / 2, (ai + bi) / 2, (br - ar) / 2];
    const [roomLeftRe, roomLeftIm, roomRightRe, roomRightIm] = [
      (cr + dr) / 2,
      (ci - di) / 2,
      (ci + di) / 2,
      (dr - cr) / 2,
    ];
    const [lr, li] = [leftRe * roomLeftRe - leftIm * roomLeftIm, leftRe * roomLeftIm + leftIm * roomLeftRe];
    const [rr, ri] = [rightRe * roomRightRe - rightIm * roomRightIm, rightRe * roomRightIm + rightIm * roomRightRe];
    real[k] = lr - ri;
    imaginary[k] = li + rr;
  }
  transform(real, imaginary, true);
  for (let i = 0; i < result.left.length; i++) {
    result.left[i] = real[i]! / length;
    result.right[i] = imaginary[i]! / length;
  }
  return result;
}

/** Seconds until the echo has faded by 60 dB, for low, middle and high tones. */
export interface Room {
  low: number;
  middle: number;
  high: number;
  /** Seconds before the first echo. */
  delay: number;
}

/** The sound of a track in a room, without the direct sound. */
export function reverb(track: Track, { low, middle, high, delay }: Room): Track {
  const length = Math.max(low, middle, high) + delay;
  const room = new Track(length);
  const decay = (seconds: number) => (time: number) => 10 ** ((-3 * Math.max(0, time - delay)) / seconds);
  for (const [side, seed] of [
    ['left', 71],
    ['right', 1913],
  ] as const) {
    const bands: [number, (samples: Samples) => Samples][] = [
      [low, (samples) => filter(samples, 'low', 300)],
      [middle, (samples) => filter(filter(samples, 'high', 300), 'low', 2800)],
      [high, (samples) => filter(samples, 'high', 2800)],
    ];
    for (const [index, [seconds, limit]] of bands.entries()) {
      const noise = noiseSource(seed + index * 977);
      const band = limit(render(length, () => noise()));
      const fade = decay(seconds);
      for (let i = 0; i < band.length; i++) {
        const time = i / RATE;
        // the echo grows for a moment before it fades
        const start = Math.min(1, Math.max(0, time - delay) / 0.012);
        room[side][i]! += band[i]! * fade(time) * start;
      }
    }
  }
  let energy = 0;
  for (const value of room.left) energy += value * value;
  const scale = 1 / Math.sqrt(energy);
  room.each((samples) => {
    for (let i = 0; i < samples.length; i++) samples[i]! *= scale;
  });
  return convolve(track, room);
}

/** Echoes that change sides. */
export function pingPong(track: Track, seconds: number, feedback: number): Track {
  const steps = Math.round(seconds * RATE);
  const result = new Track(track.left.length / RATE);
  const { left, right } = result;
  for (let i = steps; i < left.length; i++) {
    const input = (track.left[i - steps]! + track.right[i - steps]!) / 2;
    left[i] = input + right[i - steps]! * feedback;
    right[i] = left[i - steps]! * feedback;
  }
  result.each((samples) => filter(filter(samples, 'low', 4200), 'high', 260));
  return result;
}

// ---- mastering ----

const PEAK_REACH = 8;
/** Weights for the values between two samples, at a quarter, the half and three quarters of the way. */
const BETWEEN_SAMPLES = [0.25, 0.5, 0.75].map((share) =>
  Float64Array.from({ length: PEAK_REACH * 2 }, (_, index) => {
    const distance = index + 1 - PEAK_REACH - share;
    const window = Math.cos((Math.PI * distance) / (2 * PEAK_REACH)) ** 2;
    return (Math.sin(Math.PI * distance) / (Math.PI * distance)) * window;
  }),
);

/** The highest value from one sample to the next, as a loudspeaker plays it. */
function peakAt(samples: Samples, index: number): number {
  let peak = Math.abs(samples[index]!);
  const first = index + 1 - PEAK_REACH;
  if (first < 0 || first + PEAK_REACH * 2 > samples.length) return peak;
  for (const weights of BETWEEN_SAMPLES) {
    let value = 0;
    for (let k = 0; k < weights.length; k++) value += samples[first + k]! * weights[k]!;
    peak = Math.max(peak, Math.abs(value));
  }
  return peak;
}

/** Keeps the peaks below a limit; the gain moves so softly that it is not heard. */
export function limit(track: Track, ceiling: number) {
  const { left, right } = track;
  const ahead = Math.round(0.004 * RATE);
  const release = Math.exp(-1 / (0.09 * RATE));
  const wanted = new Float32Array(left.length);
  for (let i = 0; i < left.length; i++)
    wanted[i] = Math.min(1, ceiling / Math.max(1e-9, peakAt(left, i), peakAt(right, i)));
  // the lowest gain of the next moments, found with a queue
  const queue: number[] = [];
  let head = 0;
  const lowest = new Float32Array(left.length);
  for (let i = 0; i < left.length + ahead; i++) {
    if (i < left.length) {
      while (queue.length > head && wanted[queue.at(-1)!]! >= wanted[i]!) queue.pop();
      queue.push(i);
    }
    const at = i - ahead;
    if (at < 0) continue;
    while (queue[head]! < at) head++;
    lowest[at] = wanted[queue[head]!]!;
  }
  let gain = 1;
  const smooth = new Float32Array(left.length);
  for (let i = 0; i < left.length; i++) {
    gain = Math.min(lowest[i]!, 1 - (1 - gain) * release);
    smooth[i] = gain;
  }
  // an average over the time ahead makes the fall of the gain soft
  let sum = ahead;
  for (let i = 0; i < left.length; i++) {
    sum += smooth[i]! - (i >= ahead ? smooth[i - ahead]! : 1);
    const value = Math.min(sum / ahead, 1);
    left[i]! *= value;
    right[i]! *= value;
  }
}

/** Writes a WAV file with 24 bits. */
export function writeWav(path: string, { left, right }: Track) {
  const bytes = Buffer.alloc(44 + left.length * 6);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(RATE, 24);
  bytes.writeUInt32LE(RATE * 6, 28);
  bytes.writeUInt16LE(6, 32);
  bytes.writeUInt16LE(24, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(left.length * 6, 40);
  const write = (value: number, at: number) =>
    bytes.writeIntLE(Math.round(Math.max(-1, Math.min(1, value)) * 8388607), at, 3);
  for (let i = 0; i < left.length; i++) {
    write(left[i]!, 44 + i * 6);
    write(right[i]!, 47 + i * 6);
  }
  writeFileSync(path, bytes);
}
