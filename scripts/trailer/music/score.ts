// Composes the music and the sounds of the trailer: node scripts/trailer/music/score.ts [--stems] [file.wav]
// It is written to a file and never played; --stems also writes every group of instruments to a file of its own. The melody grows out of the five notes that the game plays at the birth of a
// bee: D G A D G.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { addBuzzing, addKnock, BEE, type Buzzing, type Curve, HORNET } from '../../../client/src/audio/bee-voice.ts';
import { BAR, BEAT, CLICK_AT, DURATION, LANDING_AT, NAME_TAGS, SCENES, STRIKE_AFTER, TYPING } from '../timeline.ts';
import {
  filter,
  limit,
  noiseSource,
  pingPong,
  RATE,
  render,
  reverb,
  type Samples,
  samplesFor,
  saturate,
  Track,
  tilt,
  writeWav,
} from './dsp.ts';
import * as play from './instruments.ts';

const TARGET_LOUDNESS = -14;
/** Highest peak in the file: -1.3 dB, so that the compression of the platforms does not clip. */
const CEILING = 10 ** (-1.3 / 20);
const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { stems: { type: 'boolean' } },
});
const file = positionals[0] ?? '.shots/trailer/score.wav';
const LENGTH = DURATION + 0.5;

// ---- tracks ----

const drums = new Track(LENGTH);
const low = new Track(LENGTH);
const strings = new Track(LENGTH);
const guitar = new Track(LENGTH);
const melody = new Track(LENGTH);
const effects = new Track(LENGTH);

const at = (bar: number, beat = 0) => bar * BAR + beat * BEAT;

/** The same loudness for every sound, whatever it is made of. */
function leveled(sound: Samples): Samples {
  let peak = 0;
  for (const value of sound) peak = Math.max(peak, Math.abs(value));
  if (peak > 0) for (let i = 0; i < sound.length; i++) sound[i]! /= peak;
  return sound;
}

/** Moments of the kicks: the other instruments step back for a moment. */
const kicks: number[] = [];
function kick(time: number, gain = 0.8) {
  drums.add(leveled(play.stomp()), time, gain);
  kicks.push(time);
}
const clap = (time: number, gain = 0.34) => {
  drums.add(leveled(play.clap()), time, gain, -0.25);
  drums.add(leveled(play.clap()), time + 0.006, gain * 0.8, 0.3);
};
const shake = (time: number, gain: number, pan = 0.35) => drums.add(leveled(play.shaker(gain * 6)), time, gain, pan);
const boom = (time: number, gain: number, size = 1, hardness = 0.5, pan = 0) =>
  drums.add(leveled(play.drum(size, hardness)), time, gain, pan);
/** A blow that is also heard on the small speaker of a phone. */
function blow(time: number, gain: number, size = 1, pan = 0) {
  boom(time, gain, size, 0.9, pan);
  drums.add(leveled(play.crack()), time, gain * 0.62, pan * 0.6);
  drums.add(leveled(play.crack(0.7)), time + 0.011, gain * 0.34, -pan * 0.8 - 0.2);
}
const pluck = (time: number, note: number, gain = 0.3, pan = 0) =>
  melody.add(leveled(play.kalimba(note)), time, gain, pan);

function chord(time: number, notes: readonly number[], seconds: number, gain: number, options = {}) {
  const [left, right] = play.bowed(notes, seconds, options);
  strings.add(left, time, gain, -0.8);
  strings.add(right, time, gain, 0.8);
}

// ---- chords ----

const CHORDS = {
  D: { guitar: [50, 57, 62, 66, 69], strings: [50, 57, 62, 66, 69], bass: 38 },
  G: { guitar: [43, 50, 55, 59, 62, 67], strings: [43, 55, 59, 62, 69], bass: 31 },
  Bm: { guitar: [47, 54, 59, 62, 66], strings: [47, 54, 59, 62, 66], bass: 35 },
  A: { guitar: [45, 52, 57, 61, 64, 69], strings: [45, 57, 61, 64, 69], bass: 33 },
} as const;
type ChordName = keyof typeof CHORDS;

/** The strumming hand: beat, upwards. */
const STRUM: readonly (readonly [number, boolean])[] = [
  [0, false],
  [1, false],
  [1.5, true],
  [2.5, true],
  [3, false],
  [3.5, true],
];

/** One bar of the band. */
function band(bar: number, name: ChordName, { strums = 0.3, pads = 0.55, isLight = false } = {}) {
  const { guitar: strung, strings: bowed, bass } = CHORDS[name];
  for (const [beat, isUp] of STRUM) {
    if (isLight && beat % 1) continue;
    const seconds = isLight ? 0.9 : 0.62;
    const pan = isUp ? 0.4 : -0.4;
    guitar.add(leveled(play.strum(strung, seconds, isUp, 0.42)), at(bar, beat), strums * (isUp ? 0.62 : 1), pan);
  }
  chord(at(bar), bowed, BAR + 0.35, pads, { attack: 0.12, release: 0.4, dark: 900, bright: 2600 });
  for (const [beat, length] of [
    [0, 0.7],
    [1.5, 0.45],
    [2.5, 0.7],
  ] as const)
    low.add(leveled(play.bass(bass + (beat === 1.5 ? 12 : 0), length)), at(bar, beat), 0.5);
}

/** One bar of stamping, clapping and shaking. */
function groove(bar: number, { isFull = true } = {}) {
  kick(at(bar, 0));
  kick(at(bar, 2));
  if (isFull) kick(at(bar, 2.5), 0.5);
  clap(at(bar, 1));
  clap(at(bar, 3));
  for (let step = 0; step < 8; step++) shake(at(bar, step / 2), step % 2 ? 0.16 : 0.09);
}

// ---- insects ----

const quiet = noiseSource(4242);
const random = () => (quiet() + 1) / 2;

function insect(time: number, gain: number, pan: number | readonly [number, number], voice: Buzzing, dullness = 0) {
  const sound = samplesFor(voice.seconds);
  addBuzzing(sound, RATE, 0, voice, random);
  if (dullness) filter(sound, 'low', dullness);
  for (let i = 0; i < sound.length; i++) sound[i]! *= Math.min(1, i / 200, (sound.length - i) / 400);
  effects.add(leveled(sound), time, gain, pan);
}
const knock = (time: number, pitches: Curve, gain: number, pan = 0) => {
  const sound = samplesFor(0.08);
  addKnock(sound, RATE, 0, pitches, 1, random);
  effects.add(leveled(sound), time, gain, pan);
};
const whoosh = (time: number, seconds: number, gain: number, pan: number | readonly [number, number] = 0, peak = 0.6) =>
  effects.add(leveled(play.whoosh(seconds, peak)), time - seconds * peak, gain, pan);
const crash = (time: number, gain: number, seconds = 2.6) => drums.add(leveled(play.cymbal(seconds)), time, gain, 0.2);
const swell = (until: number, seconds: number, gain: number) =>
  drums.add(leveled(play.cymbal(seconds, true)), until - seconds, gain, -0.1);
const rise = (until: number, seconds: number, note: number, gain: number) =>
  effects.add(leveled(play.riser(seconds, note)), until - seconds, gain);

// ==== 0-4 s: a face, and a question ====

boom(0, 0.7, 1.5, 0.2);
effects.add(leveled(play.impact(2.6)), 0, 0.5);
chord(0, [38, 45, 50], 4.1, 0.75, { attack: 0.25, release: 0.3, dark: 260, bright: 760 });
chord(0, [62, 65, 69, 76], 4.05, 0.42, { attack: 1.4, release: 0.15, dark: 500, bright: 2100, swell: 0.6 });
// the wings beat in slow motion, faster and faster, until they are the hum of the bee
insect(0, 0.42, [-0.3, 0.2], {
  species: BEE,
  seconds: 4,
  pitch: [
    [0, 3.8],
    [0.45, 5],
    [0.62, 11],
    [0.75, 34],
    [0.88, 120],
    [1, 262],
  ],
  loudness: [
    [0, 0.8],
    [0.5, 0.75],
    [0.75, 0.55],
    [1, 1],
  ],
  breath: 0.75,
  unrest: 0.2,
});
for (const [index, time] of [0.02, 0.28, 0.54, 0.79, 1.04, 1.29, 1.53, 1.75, 1.95, 2.13, 2.29, 2.43].entries())
  whoosh(time + 0.09, 0.2, 0.13 + index * 0.004, index % 2 ? 0.45 : -0.45, 0.45);
pluck(1, 62, 0.26, -0.2);
pluck(1.5, 65, 0.24, 0.2);
pluck(2, 69, 0.28, -0.1);
pluck(2.5, 76, 0.34, 0.15);
rise(SCENES.hatch, 1.3, 50, 0.46);
swell(SCENES.hatch, 1.4, 0.3);
whoosh(3.85, 0.9, 0.5, 0, 0.85);

// ==== 4-10 s: a life in the hive ====

effects.add(leveled(play.impact(2)), SCENES.hatch, 0.62);
boom(SCENES.hatch, 0.62, 1.1, 0.3);
chord(at(2), [38, 45, 50, 57], 2.2, 0.62, { attack: 0.3, release: 0.4, dark: 420, bright: 1300 });
chord(at(3), [34, 46, 53, 58, 62], 2.2, 0.62, { attack: 0.25, release: 0.4, dark: 520, bright: 1700 });
chord(at(4), [36, 48, 55, 60, 64, 67], 2.05, 0.68, {
  attack: 0.2,
  release: 0.12,
  dark: 700,
  bright: 3000,
  swell: 0.5,
});
// the melody of the birth, as in the game
for (const [beat, note, gain] of [
  [0, 62, 0.32],
  [0.5, 67, 0.32],
  [1, 69, 0.34],
  [1.5, 74, 0.37],
  [2, 79, 0.42],
  [3, 74, 0.26],
  [3.5, 69, 0.24],
] as const)
  pluck(at(2, beat), note, gain, beat % 1 ? 0.25 : -0.25);
for (const [index, note] of [70, 65, 74, 77, 74, 70, 77, 82].entries())
  pluck(at(3, index / 2), note, 0.27 + index * 0.008, index % 2 ? 0.3 : -0.3);
for (const [index, note] of [72, 67, 76, 79, 76, 79, 84, 88].entries())
  pluck(at(4, index / 2), note, 0.3 + index * 0.012, index % 2 ? 0.3 : -0.3);
for (let beat = 0; beat < 12; beat++) kick(at(2, beat), 0.34 + beat * 0.02);
for (let step = 0; step < 8; step++) shake(at(3, step / 2), step % 2 ? 0.11 : 0.06);
for (let step = 0; step < 16; step++) shake(at(4, step / 4), 0.07 + step * 0.007, step % 2 ? 0.4 : -0.4);
// a gnawed lid, then a tap of wax at every new day
for (const [index, time] of [4.05, 4.16, 4.3, 4.38, 4.55, 4.71].entries())
  knock(
    time,
    [
      [1350 + index * 130, 1],
      [2900, 0.6],
    ],
    0.13,
    index % 2 ? 0.3 : -0.3,
  );
for (const time of [SCENES.nurse, SCENES.builder, SCENES.guard, SCENES.takeoff]) {
  effects.add(leveled(play.tick(1250)), time, 0.26, -0.15);
  effects.add(leveled(play.tick(830)), time + 0.012, 0.22, 0.15);
  whoosh(time + 0.02, 0.26, 0.16, [-0.6, 0.6], 0.6);
}
// the first flight: the bee roars up and disappears into the light
insect(9.02, 0.5, [0.35, 0.05], {
  species: BEE,
  seconds: 1.25,
  pitch: [
    [0, 215],
    [0.18, 272],
    [0.6, 250],
    [1, 238],
  ],
  loudness: [
    [0, 0],
    [0.1, 1],
    [0.45, 0.5],
    [1, 0.02],
  ],
  breath: 0.35,
});
rise(SCENES.reveal, 2, 48, 0.55);
swell(SCENES.reveal, 1.8, 0.4);

// ==== 10-14 s: the world, and the name of the game ====

const THEME = [
  [0, 74, 0.42],
  [0.5, 69, 0.23],
  [0.75, 71, 0.23],
  [1, 74, 0.44],
  [1.5, 76, 0.23],
  [1.75, 78, 0.24],
  [2, 79, 0.46],
  [2.5, 78, 0.23],
  [2.75, 76, 0.23],
  [3, 74, 0.46],
  [3.5, 71, 0.23],
  [3.75, 69, 0.24],
] as const;
/** Somebody whistles the theme an octave above the thumb piano. */
function theme(from: number, notes: readonly (readonly [number, number, number])[], gain = 0.2) {
  const whistled = play.whistle(notes.map(([time, note, length]) => [time, note + 12, length]));
  melody.add(leveled(whistled), from, gain, 0.12);
  for (const [time, note] of notes) pluck(from + time, note, 0.3, -0.18);
}

effects.add(leveled(play.impact(3)), SCENES.reveal, 0.85);
boom(SCENES.reveal, 0.7, 1.3, 0.5);
crash(SCENES.reveal, 0.42);
band(5, 'D');
band(6, 'G');
groove(5);
groove(6);
theme(at(5), THEME);
insect(
  10,
  0.1,
  [-0.4, 0.15],
  {
    species: BEE,
    seconds: 4,
    pitch: [
      [0, 236],
      [0.3, 222],
      [0.7, 231],
      [1, 225],
    ],
    loudness: [
      [0, 1],
      [0.5, 0.6],
      [1, 0.4],
    ],
  },
  3200,
);
for (const beat of [3, 3.25, 3.5, 3.75]) boom(at(6, beat), 0.2 + (beat - 3) * 0.2, 0.55, 0.7, (beat - 3.4) * 0.9);

// ==== 14-20 s: what there is to do ====

band(7, 'Bm');
groove(7);
band(8, 'G', { isLight: true, strums: 0.24 });
band(9, 'A');
groove(9);
kick(at(8, 0), 0.6);
kick(at(8, 2), 0.6);
for (let step = 0; step < 8; step++) shake(at(8, step / 2), step % 2 ? 0.1 : 0.06);
for (const [beat, note] of [
  [0, 78],
  [0.75, 74],
  [1.5, 71],
  [2, 66],
  [2.75, 71],
  [3.25, 74],
  [3.75, 76],
] as const)
  pluck(at(7, beat), note, 0.3, beat % 1 ? 0.3 : -0.2);
// the bee flies to the sunflower, lands and drinks
insect(SCENES.play, 0.2, [-0.2, 0.1], {
  species: BEE,
  seconds: LANDING_AT - SCENES.play + 0.05,
  pitch: [
    [0, 228],
    [0.7, 238],
    [1, 176],
  ],
  loudness: [
    [0, 0.7],
    [0.85, 1],
    [1, 0],
  ],
});
knock(
  LANDING_AT,
  [
    [420, 1],
    [760, 0.6],
  ],
  0.3,
);
for (const [index, note] of [81, 86].entries()) pluck(LANDING_AT + 0.3 + index * 0.1, note, 0.24, 0.35);
// one bell and one sound for every season: rain, summer air, falling leaves, snow
const SEASON_SECONDS = BEAT;
for (const [index, note] of [79, 83, 86, 91].entries()) {
  melody.add(leveled(play.bell(note)), SCENES.seasons + index * SEASON_SECONDS, 0.26, index % 2 ? 0.3 : -0.3);
  whoosh(SCENES.seasons + index * SEASON_SECONDS + 0.02, 0.34, 0.2, index % 2 ? [0.7, -0.7] : [-0.7, 0.7], 0.65);
}
{
  const drops = noiseSource(99);
  const rain = render(0.62, () => (Math.abs(drops()) > 0.985 ? drops() : drops() * 0.05));
  effects.add(leveled(filter(rain, 'high', 1800)), SCENES.seasons, 0.2, 0.1);
  const leaves = render(
    0.6,
    (time) => drops() * Math.max(0, Math.sin(time * 38)) ** 3 * Math.sin((time / 0.6) * Math.PI),
  );
  effects.add(leveled(filter(leaves, 'band', 3300, 0.8)), SCENES.seasons + 2 * SEASON_SECONDS, 0.16, [-0.5, 0.5]);
  for (let i = 0; i < 6; i++)
    melody.add(
      leveled(play.bell(98 + [0, 5, 7, 12, 3, 10][i]!, 0.8)),
      SCENES.seasons + 3 * SEASON_SECONDS + 0.05 + i * 0.07,
      0.055,
      i % 2 ? 0.6 : -0.6,
    );
}
// the dance: short bursts of the wings while the abdomen swings
for (let i = 0; i < 24; i++) {
  const time = SCENES.dance + 0.05 + i / 13;
  if (i % 12 > 9) continue;
  insect(time, 0.17, i % 2 ? 0.22 : -0.22, {
    species: BEE,
    seconds: 0.055,
    pitch: [
      [0, 246],
      [1, 262],
    ],
    loudness: [
      [0, 0],
      [0.4, 1],
      [1, 0],
    ],
    unrest: 0.2,
  });
}
for (const [beat, note] of [
  [0, 76],
  [0.5, 73],
  [1, 69],
  [1.5, 73],
  [2, 76],
  [2.5, 81],
  [3, 85],
  [3.5, 88],
] as const)
  pluck(at(9, beat), note, 0.27, beat % 1 ? 0.3 : -0.3);
rise(SCENES.players, 1, 45, 0.3);

// ==== 20-24 s: the others are real ====

effects.add(leveled(play.impact(2.4)), SCENES.players, 0.6);
crash(SCENES.players, 0.3);
band(10, 'Bm', { pads: 0.75, strums: 0.24 });
band(11, 'G', { pads: 0.4, strums: 0.24 });
groove(10);
groove(11);
chord(at(11, 2), [45, 57, 61, 64, 69, 73], 1.02, 0.6, { attack: 0.08, release: 0.05, dark: 1100, bright: 3600 });
// a note for every name
for (const [index, note] of [71, 74, 76, 78, 81, 83, 86, 88, 90, 93, 95].entries())
  pluck(NAME_TAGS.first + index * NAME_TAGS.every, note, 0.34 - index * 0.012, ((index % 5) - 2) * 0.3);
theme(at(11), [
  [0, 79, 0.45],
  [0.5, 78, 0.23],
  [0.75, 79, 0.23],
  [1, 81, 0.46],
  [1.5, 85, 0.42],
]);
for (const [index, pitchOfWings] of [212, 224, 231, 240, 219, 248].entries())
  insect(
    SCENES.players,
    0.05,
    [-0.8 + index * 0.3, 0.8 - index * 0.3],
    {
      species: BEE,
      seconds: 3.95,
      pitch: [
        [0, pitchOfWings],
        [0.5, pitchOfWings * 1.03],
        [1, pitchOfWings * 0.98],
      ],
      loudness: [
        [0, 0.5],
        [0.4, 1],
        [1, 0.8],
      ],
    },
    3000,
  );
for (let step = 0; step < 8; step++) boom(at(11, 2 + step / 4), 0.14 + step * 0.035, 0.5, 0.8, step % 2 ? 0.3 : -0.3);

/** Short bows: a restless figure of the low strings. */
function bows(from: number, notes: readonly number[], gain: number, step = BEAT / 2) {
  for (const [index, note] of notes.entries()) {
    const accent = index % 4 === 0 ? 1 : 0.68;
    chord(from + index * step, [note, note + 12, note + 24], 0.18, gain * accent, {
      attack: 0.01,
      release: 0.08,
      dark: 2600,
      bright: 5200,
    });
  }
}
// ==== 24-28 s: four hunters, one per bar half ====

const HUNTERS = [
  { from: SCENES.mantis, notes: [38, 45] },
  { from: SCENES.frog, notes: [39, 46] },
  { from: SCENES.dragonfly, notes: [41, 48] },
  { from: SCENES.web, notes: [44, 50] },
] as const;
for (const [index, { from, notes }] of HUNTERS.entries()) {
  const strike = from + STRIKE_AFTER;
  // the cut
  blow(from, 0.72, 1.1);
  effects.add(leveled(play.impact(0.9)), from, 0.3);
  low.add(leveled(play.horn(notes, 0.5)), from, 0.6);
  kicks.push(from, strike);
  // it waits, and then it strikes
  for (const [step, gain] of [0.16, 0.22, 0.3].entries())
    boom(from + BEAT / 2 + (step * BEAT) / 6, gain, 0.5, 0.9, step % 2 ? 0.35 : -0.35);
  blow(strike, 0.95, 1.2, index % 2 ? 0.2 : -0.2);
  low.add(leveled(play.horn([notes[0] + 1, notes[1] + 1], 0.55)), strike, 0.5);
  const tense = [notes[0] + 24, notes[0] + 25, notes[1] + 24];
  chord(from, tense, BEAT, 0.85, { attack: 0.3, release: 0.02, dark: 1500, bright: 5200, swell: 0.8 });
  whoosh(strike, 0.3, 0.42, index % 2 ? [0.7, -0.4] : [-0.7, 0.4], 0.85);
  // the clock of the hunter
  for (let step = 0; step < 8; step++) {
    const time = from + (step * BEAT) / 4;
    effects.add(leveled(play.tick(step % 2 ? 1480 : 1870)), time, step % 4 ? 0.16 : 0.26, step % 2 ? 0.5 : -0.5);
  }
  bows(from, [notes[0], notes[0], notes[0] + 1, notes[0]], 0.9);
}
// arms that snap shut
whoosh(SCENES.mantis + STRIKE_AFTER, 0.2, 0.7, [-0.5, 0.4], 0.75);
for (const [index, delay] of [0, 0.035].entries())
  knock(
    SCENES.mantis + STRIKE_AFTER + delay,
    [
      [1700 + index * 300, 1],
      [3100, 0.8],
      [5200, 0.4],
    ],
    0.8,
    0.2,
  );
{
  // a tongue
  let phase = 0;
  const tongue = render(0.2, (time) => {
    phase += (240 + 1250 * Math.sin((time / 0.2) * Math.PI)) / RATE;
    return Math.sin(phase * Math.PI * 2) * Math.sin((time / 0.2) * Math.PI);
  });
  effects.add(tongue, SCENES.frog + STRIKE_AFTER - 0.12, 0.42, [-0.5, 0.5]);
  knock(
    SCENES.frog + STRIKE_AFTER,
    [
      [420, 1],
      [760, 0.6],
    ],
    0.85,
    0.4,
  );
  // four wings in a dive
  const rattle = render(0.95, (time) => Math.sin(time * Math.PI * 2 * 31) ** 9);
  const wings = play.whoosh(0.95, 0.52, 500, 3000);
  for (let i = 0; i < wings.length; i++) wings[i]! *= 0.35 + Math.abs(rattle[i]!);
  effects.add(leveled(wings), SCENES.dragonfly, 0.95, [0.6, -0.4]);
}
// a thread that is plucked, before and after the bite
for (const [delay, note, gain] of [
  [0.02, 86, 0.3],
  [0.25, 87, 0.3],
  [STRIKE_AFTER, 80, 0.5],
  [STRIKE_AFTER + 0.08, 74, 0.4],
  [STRIKE_AFTER + 0.16, 68, 0.36],
] as const)
  melody.add(leveled(play.strum([note], 0.6, false, 0.8)), SCENES.web + delay, gain, 0.3 - delay);

// ==== 28-32 s: the hornet is at the gate, and the colony answers ====

bows(at(14), [38, 38, 41, 38, 38, 39, 38, 36, 38, 38, 41, 38, 43, 41, 39, 41], 1.5);
bows(at(15), [46, 46, 50, 46, 53, 50, 46, 50, 48, 48, 52, 48, 55, 52, 60, 64], 1.25);
chord(at(14), [38, 45, 50], 2.05, 0.5, { attack: 0.5, release: 0.1, dark: 240, bright: 900, swell: 0.5 });
for (const [beat, gain, size] of [
  [0, 0.95, 1.2],
  [0.75, 0.45, 0.8],
  [1.5, 0.6, 1],
  [2, 0.85, 1.2],
  [2.75, 0.45, 0.8],
  [3.25, 0.5, 0.8],
  [3.5, 0.65, 1],
] as const) {
  blow(at(14, beat), gain * 0.85, size, beat % 1 ? 0.35 : -0.1);
}
for (let step = 0; step < 16; step++) {
  const isAccent = step % 4 === 0;
  blow(at(15, step / 4), isAccent ? 0.85 : 0.28 + step * 0.02, isAccent ? 1.15 : 0.6, step % 2 ? 0.4 : -0.4);
}
for (const beat of [0, 2]) kicks.push(at(14, beat), at(15, beat));
for (const beat of [1, 3]) clap(at(15, beat), 0.36);
low.add(leveled(play.horn([34, 46, 53], 1.05)), at(15), 0.44);
low.add(leveled(play.horn([36, 48, 55], 1.05)), at(15, 2), 0.5);
for (const [beat, note] of [
  [0, 74],
  [0.75, 79],
  [1.5, 81],
  [2, 84],
  [2.75, 86],
  [3.5, 91],
] as const)
  pluck(at(15, beat), note, 0.36, beat % 1 ? 0.2 : -0.2);
insect(SCENES.siege - 0.1, 0.5, [-0.5, 0.15], {
  species: HORNET,
  seconds: 2.2,
  pitch: [
    [0, 96],
    [0.45, 112],
    [0.8, 104],
    [1, 118],
  ],
  loudness: [
    [0, 0.05],
    [0.4, 1],
    [0.8, 0.8],
    [1, 0.4],
  ],
  breath: 0.5,
  unrest: 0.5,
});
// the bees heat the hornet with their trembling muscles
for (const [index, pan] of [-0.7, -0.25, 0.3, 0.75].entries())
  insect(SCENES.ball, 0.17, pan, {
    species: BEE,
    seconds: 1.98,
    pitch: [
      [0, 232 + index * 9],
      [0.6, 286 + index * 8],
      [1, 330 + index * 10],
    ],
    loudness: [
      [0, 0.4],
      [0.7, 0.9],
      [1, 1],
    ],
    unrest: 0.7,
  });
rise(SCENES.hornet, 1.2, 46, 0.42);
swell(SCENES.hornet, 1, 0.34);

// ==== 32-34 s: the hornet ====

effects.add(leveled(play.impact(2.2)), SCENES.hornet, 0.95);
blow(SCENES.hornet, 0.95, 1.5);
crash(SCENES.hornet, 0.36, 2);
low.add(leveled(play.horn([26, 38, 45, 50], 1.05)), SCENES.hornet, 0.95);
low.add(leveled(play.horn([27, 39, 46, 51], 0.8)), at(16, 2), 0.85);
blow(at(16, 1.5), 0.45, 0.8, -0.3);
blow(at(16, 2), 0.9, 1.3);
effects.add(leveled(play.impact(1)), at(16, 2), 0.5);
for (const beat of [0, 2]) kicks.push(at(16, beat));
insect(SCENES.hornet, 0.62, [0.2, -0.15], {
  species: HORNET,
  seconds: 1.75,
  pitch: [
    [0, 128],
    [0.25, 101],
    [0.6, 97],
    [0.85, 142],
    [1, 160],
  ],
  loudness: [
    [0, 1],
    [0.3, 0.7],
    [0.8, 1],
    [1, 0],
  ],
  breath: 0.45,
  unrest: 0.7,
});
for (const time of [32.55, 32.62, 33.55, 33.61])
  knock(
    time,
    [
      [900, 1],
      [1700, 0.8],
      [3100, 0.4],
    ],
    0.42,
    0.1,
  );

// ==== 34-36 s: the invitation ====

for (const [index, note] of [67, 71, 74, 79, 69, 73, 76, 81].entries())
  pluck(at(17, index / 2), note, 0.3, index % 2 ? 0.3 : -0.3);
chord(at(17), [43, 55, 59, 62], 1.05, 0.4, { attack: 0.15, release: 0.2, dark: 600, bright: 1700 });
chord(at(17, 2), [45, 57, 61, 64, 69], 1.02, 0.55, {
  attack: 0.1,
  release: 0.05,
  dark: 800,
  bright: 3200,
  swell: 0.5,
});
for (let letter = 0; letter < TYPING.letters; letter++) {
  const time = TYPING.first + letter * TYPING.every;
  effects.add(leveled(play.tick(1900 + letter * 90, 0.05)), time, 0.24, -0.15);
  effects.add(leveled(play.tick(420, 0.05)), time + 0.004, 0.2, -0.1);
}
effects.add(leveled(play.tick(980)), CLICK_AT, 0.4);
effects.add(leveled(play.tick(1960)), CLICK_AT + 0.05, 0.3);
rise(SCENES.end, 1, 45, 0.4);
swell(SCENES.end, 1.2, 0.36);

// ==== 36-42 s: the end card ====

effects.add(leveled(play.impact(3)), SCENES.end, 0.85);
boom(SCENES.end, 0.75, 1.3, 0.5);
crash(SCENES.end, 0.42);
band(18, 'D');
band(19, 'G');
groove(18);
groove(19);
theme(at(18), THEME.slice(0, 9));
for (const beat of [2, 2.5, 3, 3.25, 3.5, 3.75])
  boom(at(19, beat), 0.18 + (beat - 2) * 0.16, 0.55, 0.7, (beat - 2.9) * 0.7);
const LAST = at(20);
effects.add(leveled(play.impact(2.6)), LAST, 0.6);
boom(LAST, 0.75, 1.3, 0.4);
kick(LAST);
crash(LAST, 0.3);
guitar.add(leveled(play.strum(CHORDS.D.guitar, 2.4, false, 0.42)), LAST, 0.4, -0.3);
low.add(leveled(play.bass(38, 2)), LAST, 0.5);
chord(LAST, [38, 50, 57, 62, 66, 69, 74], 2.4, 0.55, { attack: 0.05, release: 1.7, dark: 900, bright: 2300 });
// the birth melody once more, now in a major key
for (const [index, note] of [62, 67, 69, 74, 78].entries())
  pluck(LAST + index * (BEAT / 2), note, 0.36 + index * 0.02, (index - 2) * 0.15);
melody.add(leveled(play.bell(90, 1.6)), LAST + BEAT * 2, 0.14, 0.2);

// ==== the mix ====

/** The strings and the guitar step back for a moment when the big drum speaks. */
const ducking = (depth: number) => {
  const times = [...kicks].sort((a, b) => a - b);
  let next = 0;
  return (time: number) => {
    while (next + 1 < times.length && times[next + 1]! <= time) next++;
    const since = time - (times[next] ?? 1e9);
    return since < 0 ? 1 : 1 - depth * Math.exp(-since / 0.11);
  };
};
strings.shape(ducking(0.42));
guitar.shape(ducking(0.25));
low.shape(ducking(0.3));

strings.each((samples) => tilt(samples, 3200, 2));
guitar.each((samples) => tilt(samples, 2600, 3));
melody.each((samples) => tilt(samples, 3000, 2.5));

const GAINS = [
  [drums, 0.62],
  [low, 0.5],
  [strings, 0.62],
  [guitar, 0.7],
  [melody, 0.95],
  [effects, 0.62],
] as const;
/** How much of each track is heard in the hall. */
const HALL = [
  [drums, 0.2],
  [low, 0.06],
  [strings, 0.34],
  [guitar, 0.2],
  [melody, 0.42],
  [effects, 0.24],
] as const;

const hall = new Track(LENGTH);
for (const [track, gain] of HALL) hall.mix(track, gain);
hall.each((samples) => filter(samples, 'high', 140));
const echo = new Track(LENGTH);
echo.mix(melody, 0.3);

const master = new Track(LENGTH);
for (const [track, gain] of GAINS) master.mix(track, gain);
master.mix(reverb(hall, { low: 1.5, middle: 1.9, high: 1.1, delay: 0.018 }), 0.62);
master.mix(pingPong(echo, BEAT * 0.75, 0.34), 0.5);
// a breath of silence before the invitation, and a soft end
master.shape((time) => {
  if (time > SCENES.start - 0.22 && time < SCENES.start) return Math.max(0.12, 1 - (time - SCENES.start + 0.22) / 0.1);
  return Math.min(1, Math.max(0, (DURATION - time) / 0.9));
});
master.each((samples) => filter(samples, 'high', 28));

/** Integrated loudness (LUFS) of a file. */
function loudnessOf(path: string): number {
  const { stderr } = spawnSync('ffmpeg', ['-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], {
    encoding: 'utf8',
  });
  return Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec(stderr)?.[1]);
}

/** Even loudness: quiet parts rise a little, loud parts are held back. */
function compress(track: Track) {
  const { left, right } = track;
  let level = 0;
  const attack = 1 - Math.exp(-1 / (0.02 * RATE));
  const release = 1 - Math.exp(-1 / (0.25 * RATE));
  for (let i = 0; i < left.length; i++) {
    const power = (left[i]! ** 2 + right[i]! ** 2) / 2;
    level += (power - level) * (power > level ? attack : release);
    const decibels = 10 * Math.log10(level + 1e-9);
    const over = Math.max(0, decibels + 18);
    const gain = 10 ** ((-over * 0.3) / 20);
    left[i]! *= gain;
    right[i]! *= gain;
  }
}

// the story also happens in the loudness: a quiet beginning, a big world, a gentle invitation
const LOUDNESS: readonly (readonly [seconds: number, decibels: number])[] = [
  [0, -4.5],
  [2.8, -4.5],
  [3.95, -1],
  [4, -2.5],
  [5, -4],
  [8, -3],
  [9.95, -0.5],
  [10, 1],
  [14, 0],
  [15.95, 0],
  [16, -1.5],
  [18, -1],
  [20, 0.5],
  [SCENES.mantis, 0.5],
  [SCENES.siege, 0.5],
  [SCENES.hornet, 1],
  [SCENES.start - 0.1, 0],
  [SCENES.start, -3],
  [SCENES.end - 0.1, -1.5],
  [SCENES.end, 1],
  [DURATION, 0],
];
const loudnessAt = (time: number) => {
  const next = LOUDNESS.findIndex(([seconds]) => seconds > time);
  if (next < 0) return LOUDNESS.at(-1)![1];
  const [[from, before], [to, after]] = [LOUDNESS[next - 1]!, LOUDNESS[next]!];
  return before + ((after - before) * (time - from)) / (to - from);
};

mkdirSync('.shots/trailer', { recursive: true });
if (options.stems) {
  mkdirSync('.shots/trailer/stems', { recursive: true });
  for (const [name, track] of Object.entries({ drums, low, strings, guitar, melody, effects }))
    writeWav(`.shots/trailer/stems/${name}.wav`, track);
}
master.each((samples) => tilt(samples, 2600, 5));
let loudest = 0;
master.each((samples) => {
  for (const value of samples) loudest = Math.max(loudest, Math.abs(value));
});
master.each((samples) => {
  for (let i = 0; i < samples.length; i++) samples[i]! *= 0.9 / loudest;
});
compress(master);
master.shape((time) => 10 ** (loudnessAt(time) / 20));
let gain = 1;
for (let round = 0; round < 4; round++) {
  const result = new Track(LENGTH);
  result.mix(master, gain);
  result.each((samples) => saturate(samples, 0.8));
  limit(result, CEILING);
  writeWav(file, result);
  const loudness = loudnessOf(file);
  console.log(`round ${round + 1}: ${loudness.toFixed(1)} LUFS`);
  if (Math.abs(loudness - TARGET_LOUDNESS) < 0.15) break;
  gain *= 10 ** ((TARGET_LOUDNESS - loudness) / 20);
}
console.log(`written: ${file}`);
