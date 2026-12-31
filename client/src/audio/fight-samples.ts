// The sounds of a fight, put together from the voices of the insects, knocks on their shells and thuds.
import { addBuzzing, addKnock, addThud, BEE, type Curve, finish, HORNET } from './bee-voice.ts';

/** Shell of a worker bee, of a hornet, and jaws that snap shut. */
const BEE_SHELL: Curve = [
  [1900, 1],
  [3300, 0.7],
  [5200, 0.35],
];
const HORNET_SHELL: Curve = [
  [900, 1],
  [1700, 0.8],
  [3100, 0.4],
];
const SOFT_SKIN: Curve = [
  [420, 1],
  [760, 0.6],
];

type Fill = (samples: Float32Array, rate: number) => void;
interface Recipe {
  seconds: number;
  /** Loudness of the loudest 50 ms, 0..1. */
  level: number;
  fill: Fill;
}

const between = (min: number, max: number) => min + Math.random() * (max - min);
/** Shifts a whole curve up or down. */
const scaled = (curve: Curve, factor: number): Curve => curve.map(([share, value]) => [share, value * factor]);

/** The attacker darts: the wings roar up until the touch and calm down. */
const DART_LOUDNESS: Curve = [
  [0, 0],
  [0.1, 0.5],
  [0.4, 1],
  [0.55, 0.55],
  [1, 0],
];

const RECIPES = {
  /** A bee darts and stings. */
  beeAttack: {
    seconds: 0.36,
    level: 0.26,
    fill(samples, rate) {
      const pitch: Curve = [
        [0, 225],
        [0.38, 345],
        [0.5, 318],
        [1, 236],
      ];
      addBuzzing(samples, rate, 0, {
        species: BEE,
        seconds: 0.36,
        pitch: scaled(pitch, between(0.95, 1.06)),
        loudness: DART_LOUDNESS,
        unrest: 0.55,
      });
    },
  },
  /** A hornet darts, and its jaws snap. */
  hornetAttack: {
    seconds: 0.4,
    level: 0.3,
    fill(samples, rate) {
      const pitch: Curve = [
        [0, 98],
        [0.3, 158],
        [0.5, 140],
        [1, 101],
      ];
      addBuzzing(samples, rate, 0, {
        species: HORNET,
        seconds: 0.4,
        pitch: scaled(pitch, between(0.94, 1.06)),
        loudness: DART_LOUDNESS,
        unrest: 0.6,
        breath: 0.45,
      });
      addKnock(samples, rate, 0.1, HORNET_SHELL, 0.26);
      addKnock(samples, rate, 0.128, HORNET_SHELL, 0.17);
    },
  },
  /** The sting or the jaws meet the shell. */
  shell: {
    seconds: 0.16,
    level: 0.24,
    fill(samples, rate) {
      addKnock(samples, rate, 0, BEE_SHELL, 2.6);
      addKnock(samples, rate, between(0.012, 0.02), BEE_SHELL, 1.2);
      addThud(samples, rate, 0, 185, 0.03, 0.3);
    },
  },
  /** The sting goes in between the plates: hardly a crack, a deep push. */
  soft: {
    seconds: 0.24,
    level: 0.3,
    fill(samples, rate) {
      addKnock(samples, rate, 0, SOFT_SKIN, 1.1);
      addKnock(samples, rate, 0.03, SOFT_SKIN, 0.6);
      addThud(samples, rate, 0, 135, 0.05, 0.85);
    },
  },
  /** A bee is hit: its wings catch and start again. */
  beePain: {
    seconds: 0.34,
    level: 0.24,
    fill(samples, rate) {
      const pitch: Curve = [
        [0, 330],
        [0.2, 372],
        [0.6, 270],
        [1, 222],
      ];
      const loudness: Curve = [
        [0, 0.6],
        [0.12, 1],
        [0.5, 0.6],
        [1, 0],
      ];
      addBuzzing(samples, rate, 0, {
        species: BEE,
        seconds: 0.34,
        pitch: scaled(pitch, between(0.93, 1.07)),
        loudness,
        unrest: 0.9,
        stutter: 17,
      });
    },
  },
  hornetPain: {
    seconds: 0.44,
    level: 0.28,
    fill(samples, rate) {
      const pitch: Curve = [
        [0, 150],
        [0.2, 176],
        [0.6, 122],
        [1, 96],
      ];
      const loudness: Curve = [
        [0, 0.6],
        [0.12, 1],
        [0.5, 0.6],
        [1, 0],
      ];
      addBuzzing(samples, rate, 0, {
        species: HORNET,
        seconds: 0.44,
        pitch: scaled(pitch, between(0.94, 1.06)),
        loudness,
        unrest: 0.9,
        breath: 0.5,
        stutter: 12,
      });
    },
  },
  /** The last beats: the wings sputter, sink and stop. */
  beeEnd: {
    seconds: 0.85,
    level: 0.24,
    fill(samples, rate) {
      addBuzzing(samples, rate, 0, {
        species: BEE,
        seconds: 0.85,
        pitch: [
          [0, 340],
          [0.25, 262],
          [1, 92],
        ],
        loudness: [
          [0, 1],
          [0.4, 0.7],
          [1, 0],
        ],
        unrest: 1,
        breath: 0.4,
        stutter: 13,
      });
    },
  },
  hornetEnd: {
    seconds: 1,
    level: 0.28,
    fill(samples, rate) {
      addBuzzing(samples, rate, 0, {
        species: HORNET,
        seconds: 1,
        pitch: [
          [0, 165],
          [0.25, 118],
          [1, 46],
        ],
        loudness: [
          [0, 1],
          [0.4, 0.7],
          [1, 0],
        ],
        unrest: 1,
        breath: 0.5,
        stutter: 10,
      });
    },
  },
  /** Two bees grab each other: two voices that rub against one another, and legs that scratch over the shells. */
  clasp: {
    seconds: 0.8,
    level: 0.25,
    fill(samples, rate) {
      const loudness: Curve = [
        [0, 0.2],
        [0.15, 1],
        [0.7, 0.7],
        [1, 0],
      ];
      for (const base of [268, 301]) {
        const pitch: Curve = [
          [0, base * 0.85],
          [0.2, base * 1.2],
          [0.5, base * 0.95],
          [0.7, base * 1.12],
          [1, base * 0.9],
        ];
        addBuzzing(samples, rate, 0, { species: BEE, seconds: 0.8, pitch, loudness, unrest: 0.8, stutter: 9 });
      }
      for (let i = 0; i < 7; i++) addKnock(samples, rate, between(0, 0.6), BEE_SHELL, between(0.04, 0.12));
      addThud(samples, rate, 0, 170, 0.04, 0.5);
    },
  },
  /** The colony is alarmed: ten bees flare up one after the other, which together sounds like a hiss. */
  alarm: {
    seconds: 1.3,
    level: 0.22,
    fill(samples, rate) {
      for (let bee = 0; bee < 10; bee++) {
        const base = between(212, 288);
        addBuzzing(samples, rate, between(0, 0.35), {
          species: BEE,
          seconds: between(0.7, 0.95),
          pitch: [
            [0, base],
            [0.35, base * 1.25],
            [1, base * 1.02],
          ],
          loudness: [
            [0, 0],
            [0.25, 1],
            [0.6, 0.6],
            [1, 0],
          ],
          unrest: 0.7,
          breath: 0.9,
        });
      }
    },
  },
} satisfies Record<string, Recipe>;

export type FightSample = keyof typeof RECIPES;
export const FIGHT_SAMPLES = Object.keys(RECIPES) as FightSample[];

/** Computes one sound. Each call gives a slightly different one. */
export function renderFightSample(name: FightSample, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, level, fill }: Recipe = RECIPES[name];
  const samples = new Float32Array(Math.floor(seconds * rate));
  fill(samples, rate);
  finish(samples, rate, level);
  return samples;
}
