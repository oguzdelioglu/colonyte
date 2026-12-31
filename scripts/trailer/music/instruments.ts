// The instruments of the trailer music. Each function returns one mono sound of about the same loudness.
import { filter, noiseSource, RATE, render, type Samples, samplesFor, saturate, saw } from './dsp.ts';

const TURN = Math.PI * 2;
const { sin, exp, min, max } = Math;

/** Frequency of a MIDI note: 69 is A4 with 440 Hz. */
export const pitch = (note: number) => 440 * 2 ** ((note - 69) / 12);

let seed = 11;
/** Every sound gets its own noise, but it is the same in every run. */
function newNoise() {
  seed += 7919;
  return noiseSource(seed);
}

/** Soft edges, so that nothing clicks. */
const edges = (time: number, length: number, attack: number, release: number) =>
  min(1, time / attack) * min(1, max(0, length - time) / release);

// ---- melody ----

/** The thumb piano of the game: a wooden body, a clear tone and two short overtones. */
export function kalimba(note: number, seconds = 1.6): Samples {
  const frequency = pitch(note);
  const noise = newNoise();
  const ringing = 0.35 + 0.35 * min(1, 440 / frequency);
  const tone = render(seconds, (time) => {
    const phase = TURN * frequency * time;
    const value =
      sin(phase) * exp(-time / ringing) +
      0.14 * sin(2 * phase) * exp(-time / (ringing * 0.5)) +
      0.26 * sin(2.76 * phase) * exp(-time / 0.11) +
      0.09 * sin(5.4 * phase) * exp(-time / 0.045) +
      0.16 * sin(TURN * 165 * time) * exp(-time / 0.05);
    return value * edges(time, seconds, 0.0012, 0.05);
  });
  const thumb = filter(
    render(0.03, (time) => noise() * exp(-time / 0.005)),
    'band',
    2200,
    0.8,
  );
  for (let i = 0; i < thumb.length; i++) tone[i]! += thumb[i]! * 0.35;
  return tone;
}

/** A small glass bell. */
export function bell(note: number, seconds = 2.2): Samples {
  const frequency = pitch(note);
  return render(seconds, (time) => {
    const phase = TURN * frequency * time;
    const shimmer = 1.4 * exp(-time / 0.25) * sin(3.51 * phase);
    const value = sin(phase + shimmer) * exp(-time / 0.7) + 0.3 * sin(2.01 * phase) * exp(-time / 0.4);
    return value * 0.8 * edges(time, seconds, 0.002, 0.1);
  });
}

/** Somebody whistles a line of notes: [start in seconds, note, length]. The tone slides from note to note. */
export function whistle(line: readonly (readonly [number, number, number])[]): Samples {
  const [lastStart, , lastLength] = line.at(-1)!;
  const seconds = lastStart + lastLength + 0.3;
  const noise = newNoise();
  let phase = 0;
  let frequency = pitch(line[0]![1]);
  let loudness = 0;
  let index = 0;
  const breath = samplesFor(seconds);
  const tone = render(seconds, (time, i) => {
    while (index + 1 < line.length && time >= line[index + 1]![0]) index++;
    const [start, note, length] = line[index]!;
    const isSounding = time >= start && time < start + length;
    const sinceStart = time - start;
    frequency += (pitch(note) - frequency) * (1 - exp(-1 / (0.018 * RATE)));
    loudness += ((isSounding ? 1 : 0) - loudness) * (1 - exp(-1 / ((isSounding ? 0.03 : 0.05) * RATE)));
    const vibrato = 1 + 0.0065 * sin(TURN * 5.4 * time) * min(1, max(0, sinceStart - 0.12) / 0.2);
    phase += (frequency * vibrato) / RATE;
    breath[i] = noise() * loudness;
    return (sin(TURN * phase) + 0.09 * sin(2 * TURN * phase) + 0.03 * sin(3 * TURN * phase)) * loudness;
  });
  filter(breath, 'band', () => frequency * 1.5, 0.9);
  for (let i = 0; i < tone.length; i++) tone[i]! += breath[i]! * 0.16;
  return tone;
}

// ---- chords ----

/** A plucked string: a short noise runs around a loop that swallows the high tones. */
function string(note: number, seconds: number, brightness: number): Samples {
  const frequency = pitch(note);
  const noise = newNoise();
  const period = RATE / frequency;
  const size = Math.floor(period - 0.5);
  const fraction = period - 0.5 - size;
  const smoothing = (1 - fraction) / (1 + fraction);
  const loop = new Float32Array(size);
  let soft = 0;
  for (let i = 0; i < size; i++) {
    soft += (noise() - soft) * brightness;
    loop[i] = soft;
  }
  // the string is not plucked in its middle: this takes away some overtones
  const plucked = Float32Array.from(loop, (value, i) => value - loop[(i + Math.floor(size * 0.18)) % size]!);
  const keep = 0.996 - 0.0012 * (frequency / 200);
  let position = 0;
  let last = 0;
  let [lastInput, lastOutput] = [0, 0];
  return render(seconds, (time) => {
    const value = plucked[position]!;
    const damped = keep * (0.5 * value + 0.5 * last);
    last = value;
    const tuned = smoothing * damped + lastInput - smoothing * lastOutput;
    lastInput = damped;
    lastOutput = tuned;
    plucked[position] = tuned;
    position = (position + 1) % size;
    return value * edges(time, seconds, 0.0008, 0.06);
  });
}

/** A strum across the strings of a small guitar. */
export function strum(notes: readonly number[], seconds: number, isUp = false, brightness = 0.5): Samples {
  const result = samplesFor(seconds + 0.1);
  const order = isUp ? [...notes].reverse() : notes;
  for (const [index, note] of order.entries()) {
    const sound = string(note, seconds, brightness);
    const first = Math.floor(index * (isUp ? 0.007 : 0.011) * RATE);
    const gain = isUp ? 0.7 - index * 0.06 : 1 - index * 0.05;
    for (let i = 0; i < sound.length && first + i < result.length; i++) result[first + i]! += sound[i]! * gain;
  }
  const body = filter(result.slice(), 'band', 190, 1.6);
  for (let i = 0; i < result.length; i++) result[i] = result[i]! * 0.8 + body[i]! * 0.7;
  return filter(result, 'high', 90);
}

/** Bowed strings: several players per note, each a little out of tune. Returns left and right. */
export function bowed(
  notes: readonly number[],
  seconds: number,
  { attack = 0.35, release = 0.5, dark = 500, bright = 2200, swell = 0 } = {},
): [Samples, Samples] {
  const sides: [Samples, Samples] = [samplesFor(seconds), samplesFor(seconds)];
  const noise = newNoise();
  const players = 6;
  for (const note of notes) {
    for (let player = 0; player < players; player++) {
      const detune = 2 ** (((player - (players - 1) / 2) * 5.2 + noise() * 2) / 1200);
      const frequency = pitch(note) * detune;
      const speed = 4.6 + noise() * 0.8;
      const start = noise() * 3;
      let phase = (noise() + 1) / 2;
      const place = player / (players - 1);
      const gains = [Math.cos((place * Math.PI) / 2), sin((place * Math.PI) / 2)];
      for (let i = 0; i < sides[0].length; i++) {
        const time = i / RATE;
        const step = (frequency * (1 + 0.0028 * sin(TURN * speed * time + start) * min(1, time / 0.6))) / RATE;
        phase += step;
        if (phase >= 1) phase -= 1;
        const loudness = edges(time, seconds, attack, release) * (1 - swell + (swell * time) / seconds);
        const value = saw(phase, step) * loudness * 0.12;
        sides[0][i]! += value * gains[0]!;
        sides[1][i]! += value * gains[1]!;
      }
    }
  }
  for (const side of sides) {
    filter(side, 'low', (time) => dark + (bright - dark) * min(1, time / (attack * 1.5)) ** 1.5, 0.75);
    filter(side, 'high', 110);
  }
  return sides;
}

export function bass(note: number, seconds: number): Samples {
  const frequency = pitch(note);
  const sound = render(seconds, (time) => {
    const phase = TURN * frequency * time;
    const tone = sin(phase) + 0.42 * sin(2 * phase) * exp(-time / 0.5) + 0.2 * sin(3 * phase) * exp(-time / 0.2);
    return tone * (0.55 + 0.45 * exp(-time / 0.25)) * edges(time, seconds, 0.006, 0.05);
  });
  saturate(sound, 1.3);
  return sound;
}

/** The deep, wide horn of film trailers. */
export function horn(notes: readonly number[], seconds: number): Samples {
  const sound = samplesFor(seconds);
  const noise = newNoise();
  for (const note of notes) {
    for (let player = 0; player < 5; player++) {
      const frequency = pitch(note) * 2 ** (((player - 2) * 7 + noise() * 3) / 1200);
      let phase = (noise() + 1) / 2;
      for (let i = 0; i < sound.length; i++) {
        const time = i / RATE;
        const step = (frequency * (1 - 0.02 * exp(-time / 0.05))) / RATE;
        phase += step;
        if (phase >= 1) phase -= 1;
        sound[i]! += saw(phase, step) * 0.13;
      }
    }
  }
  filter(sound, 'low', (time) => 160 + 2100 * min(1, time / 0.09) * exp(-time / (seconds * 0.32)), 1.1);
  saturate(sound, 2.2);
  for (let i = 0; i < sound.length; i++) {
    const time = i / RATE;
    sound[i]! *= edges(time, seconds, 0.015, 0.25) * exp(-time / (seconds * 0.8));
  }
  return sound;
}

// ---- drums ----

/** A boot on a wooden floor. */
export function stomp(): Samples {
  const noise = newNoise();
  let phase = 0;
  const skin = filter(
    render(0.09, (time) => noise() * exp(-time / 0.016)),
    'low',
    900,
  );
  return render(0.5, (time, i) => {
    phase += (47 + 95 * exp(-time / 0.028)) / RATE;
    const value = sin(TURN * phase) * exp(-time / 0.15) + (skin[i] ?? 0) * 0.7;
    return value * edges(time, 0.5, 0.0015, 0.05);
  });
}

/** A large drum. `size` 1 is the deepest. */
export function drum(size = 1, hardness = 0.5): Samples {
  const noise = newNoise();
  const seconds = 1.4 * size + 0.3;
  let phase = 0;
  const skin = filter(
    render(0.2, (time) => noise() * exp(-time / (0.02 + 0.02 * size))),
    'band',
    420 / size + 500 * hardness,
    0.7,
  );
  const sound = render(seconds, (time, i) => {
    phase += (56 / size) * (1 + 0.9 * exp(-time / 0.04)) * (1 / RATE);
    const value =
      sin(TURN * phase) * exp(-time / (0.34 * size)) +
      0.3 * sin(TURN * phase * 1.59) * exp(-time / (0.12 * size)) +
      (skin[i] ?? 0) * (0.5 + hardness);
    return value * edges(time, seconds, 0.001, 0.1);
  });
  saturate(sound, 1.2);
  return sound;
}

/** The stick on the rim of a drum: the bright part of a blow. */
export function crack(size = 1): Samples {
  const noise = newNoise();
  const sound = render(0.22, (time) => {
    const wood =
      sin(TURN * 410 * size * time) * exp(-time / 0.02) + 0.6 * sin(TURN * 1130 * size * time) * exp(-time / 0.012);
    return (noise() * (exp(-time / 0.012) + 0.25 * exp(-time / 0.06)) + wood) * edges(time, 0.22, 0.0006, 0.03);
  });
  return filter(filter(sound, 'high', 260), 'low', 7800);
}

export function clap(): Samples {
  const noise = newNoise();
  const hands = [0, 0.009, 0.021, 0.029];
  const sound = render(0.35, (time) => {
    let loudness = 0;
    for (const start of hands) if (time >= start) loudness = max(loudness, exp(-(time - start) / 0.006));
    if (time > 0.029) loudness += 0.45 * exp(-(time - 0.029) / 0.07);
    return noise() * loudness;
  });
  return filter(filter(sound, 'band', 1500, 0.9), 'high', 500);
}

/** Seeds in a gourd. */
export function shaker(accent = 1): Samples {
  const noise = newNoise();
  const length = 0.05 + 0.04 * accent;
  const sound = render(length + 0.05, (time) => {
    const loudness = min(1, time / 0.018) * exp(-max(0, time - 0.018) / (0.02 + 0.014 * accent));
    return noise() * loudness;
  });
  return filter(filter(sound, 'high', 5200), 'low', 12500);
}

/** A tap on a piece of wax or wood. */
export function tick(frequency: number, seconds = 0.09): Samples {
  const noise = newNoise();
  return render(seconds, (time) => {
    const tone = sin(TURN * frequency * time) + 0.5 * sin(TURN * frequency * 2.31 * time) * exp(-time / 0.01);
    return (tone * exp(-time / 0.016) + noise() * exp(-time / 0.0025) * 0.5) * edges(time, seconds, 0.0006, 0.02);
  });
}

// ---- transitions ----

/** Air that rushes by; it is loudest at `peak` (share of the length). */
export function whoosh(seconds: number, peak = 0.6, low = 260, high = 3800): Samples {
  const noise = newNoise();
  const shape = (time: number) => {
    const share = time / seconds;
    return share < peak ? (share / peak) ** 2.2 : ((1 - share) / (1 - peak)) ** 1.6;
  };
  const sound = render(seconds, (time) => noise() * shape(time));
  return filter(sound, 'band', (time) => low + (high - low) * shape(time) ** 1.3, 0.8);
}

/** Tension that rises until the end. */
export function riser(seconds: number, note: number): Samples {
  const noise = newNoise();
  let phase = 0;
  const air = filter(
    render(seconds, (time) => noise() * (time / seconds) ** 2.2),
    'band',
    (time) => 320 * 20 ** (time / seconds),
    1.1,
  );
  const tone = render(seconds, (time) => {
    const share = time / seconds;
    phase += (pitch(note) * 2 ** share) / RATE;
    const step = (pitch(note) * 2) / RATE;
    const trembling = 0.55 + 0.45 * sin(TURN * (4 + 12 * share) * time);
    return saw(phase % 1, step) * share ** 2.4 * trembling;
  });
  filter(tone, 'low', (time) => 300 + 2600 * (time / seconds) ** 2);
  const sound = render(seconds, (time, i) => (air[i]! * 0.9 + tone[i]! * 0.3) * edges(time, seconds, 0.05, 0.012));
  return sound;
}

/** Something huge arrives: a deep fall and a cloud of dust. */
export function impact(seconds = 2.4): Samples {
  const noise = newNoise();
  let phase = 0;
  const dust = filter(
    render(seconds, (time) => noise() * exp(-time / (seconds * 0.16))),
    'low',
    (time) => 260 + 5200 * exp(-time / 0.16),
  );
  const sound = render(seconds, (time, i) => {
    phase += (34 + 46 * exp(-time / 0.11)) / RATE;
    return (sin(TURN * phase) * exp(-time / (seconds * 0.26)) + dust[i]! * 0.6) * edges(time, seconds, 0.001, 0.2);
  });
  saturate(sound, 1.5);
  return sound;
}

/** A cymbal; `isReversed`: it swells and ends abruptly. */
export function cymbal(seconds: number, isReversed = false): Samples {
  const noise = newNoise();
  const partials = [3150, 4120, 5230, 6410, 7890, 9120].map((frequency) => [frequency, noise() * 3] as const);
  const sound = render(seconds, (time) => {
    let metal = 0;
    for (const [frequency, start] of partials) metal += sin(TURN * frequency * time + start + sin(time * 700) * 0.6);
    return (noise() * 0.8 + metal * 0.06) * exp(-time / (seconds * 0.24)) * edges(time, seconds, 0.002, 0.1);
  });
  filter(sound, 'high', 3600);
  return isReversed ? sound.reverse() : sound;
}
