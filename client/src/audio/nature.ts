// Birds, frogs, and the music of the menu.

import { clamp } from '../engine/math.ts';
import { randomBetween } from './noise.ts';
import type { Voices } from './voices.ts';

/** One of four songs. closeness: 0 far away … 1 near. */
export function singBird(voices: Voices, pan: number, closeness: number) {
  const gain = 0.022 * closeness;
  const song = Math.random();
  if (song < 0.32) singTwoNotes(voices, pan, gain);
  else if (song < 0.6) singFallingTrill(voices, pan, gain);
  else if (song < 0.86) singWarble(voices, pan, gain);
  else singLowCall(voices, pan, gain);
}

/** Six notes, high and low in turn. */
function singTwoNotes(voices: Voices, pan: number, gain: number) {
  const low = randomBetween(3300, 3900);
  const high = low * 1.28;
  for (let i = 0; i < 6; i++) {
    const isLow = i % 2 === 1;
    const from = isLow ? low : high;
    const to = isLow ? low * 0.98 : high * 0.97;
    voices.tone(from, to, 0.09, gain, { at: i * 0.13, pan, bus: 'vAmb' });
  }
}

function singFallingTrill(voices: Voices, pan: number, gain: number) {
  const frequency = randomBetween(4200, 5600);
  const count = 7 + Math.floor(Math.random() * 9);
  for (let i = 0; i < count; i++)
    voices.tone(frequency * (1 - i * 0.012), frequency * 0.8, 0.045, gain * 0.8, { at: i * 0.062, pan, bus: 'vAmb' });
}

function singWarble(voices: Voices, pan: number, gain: number) {
  let at = 0;
  // the end is drawn anew after every note
  for (let i = 0; i < 4 + Math.random() * 5; i++) {
    const frequency = randomBetween(2300, 4300);
    const seconds = randomBetween(0.06, 0.2);
    voices.tone(frequency, frequency * randomBetween(0.75, 1.3), seconds, gain, { at, pan, bus: 'vAmb' });
    at += seconds + randomBetween(0.03, 0.1);
  }
}

function singLowCall(voices: Voices, pan: number, gain: number) {
  voices.tone(668, 655, 0.2, gain * 1.5, { pan, attack: 0.03, bus: 'vAmb' });
  voices.tone(532, 522, 0.3, gain * 1.5, { at: 0.34, pan, attack: 0.03, bus: 'vAmb' });
}

/** Two to four croaks of seven short pulses. */
export function croak(voices: Voices, pan: number, gain: number) {
  const frequency = randomBetween(190, 250);
  const croakCount = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < croakCount; i++) {
    for (let pulse = 0; pulse < 7; pulse++) {
      const at = i * 0.5 + pulse * 0.034;
      voices.tone(frequency, frequency * 0.92, 0.024, gain, { type: 'triangle', at, pan, echo: false, bus: 'vAmb' });
    }
  }
}

/** Pentatonic scale in Hz. */
const SCALE = [220, 261.6, 293.7, 349.2, 392, 440, 523.3, 587.3, 698.5];
const PAUSES = [0.42, 0.84, 0.84, 1.26, 1.68];

/** Sparse melody of the menu, which wanders up and down the scale. */
export class MenuMusic {
  private readonly voices: Voices;
  private note = 2;
  private nextNoteIn = 1.2;

  constructor(voices: Voices) {
    this.voices = voices;
  }

  update(dt: number) {
    this.nextNoteIn -= dt;
    if (this.nextNoteIn > 0) return;
    const { voices } = this;
    this.note = clamp(this.note + Math.round(randomBetween(-2.4, 2.4)), 0, SCALE.length - 1);
    voices.pluck(SCALE[this.note]!, randomBetween(0.028, 0.05), 0, randomBetween(-0.5, 0.5));
    const hasBass = Math.random() < 0.3;
    if (hasBass) voices.pluck(SCALE[Math.max(0, this.note - 2)]! / 2, 0.035, 0.02, 0);
    this.nextNoteIn = PAUSES[Math.floor(Math.random() * 5)]!;
  }
}
