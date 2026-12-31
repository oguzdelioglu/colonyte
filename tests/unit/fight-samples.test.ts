// The computed sounds of a fight: they are made of wing beats at the pitch of the insect, and have an even loudness.
import assert from 'node:assert/strict';
import test from 'node:test';
import { addBuzzing, BEE } from '../../client/src/audio/bee-voice.ts';
import { FIGHT_SAMPLES, type FightSample, renderFightSample } from '../../client/src/audio/fight-samples.ts';

const RATE = 32000;

/** Pitch at which the samples repeat themselves best, between 60 and 500 Hz. */
function pitchOf(samples: Float32Array, from: number, to: number) {
  const part = samples.subarray(Math.floor(samples.length * from), Math.floor(samples.length * to));
  let best = 0;
  let bestLag = 1;
  for (let lag = Math.floor(RATE / 500); lag <= RATE / 60; lag++) {
    let sum = 0;
    let energy = 1e-9;
    for (let i = lag; i < part.length; i++) {
      sum += part[i]! * part[i - lag]!;
      energy += part[i]! ** 2 + part[i - lag]! ** 2;
    }
    const likeness = (2 * sum) / energy;
    // a longer lag has to be clearly better: every multiple of a period fits as well
    if (likeness > best * 1.12) {
      best = likeness;
      bestLag = lag;
    }
  }
  return RATE / bestLag;
}

const averagePitch = (name: FightSample, from: number, to: number) => {
  const pitches = Array.from({ length: 9 }, () => pitchOf(renderFightSample(name, RATE), from, to));
  return pitches.sort((a, b) => a - b)[4]!;
};

test('every sound is finite, audible and not too loud', () => {
  for (const name of FIGHT_SAMPLES) {
    const samples = renderFightSample(name, RATE);
    const peak = samples.reduce((highest, value) => Math.max(highest, Math.abs(value)), 0);
    assert.ok(samples.every(Number.isFinite), name);
    assert.ok(peak > 0.2 && peak <= 0.96, `${name}: peak ${peak}`);
    assert.ok(Math.abs(samples[0]!) < 0.01 && Math.abs(samples.at(-1)!) < 0.01, `${name} clicks`);
  }
});

test('an attacking bee buzzes above its normal pitch, a hornet much deeper', () => {
  const bee = averagePitch('beeAttack', 0.3, 0.6);
  const hornet = averagePitch('hornetAttack', 0.35, 0.8);
  assert.ok(bee > 260 && bee < 400, `bee ${bee}`);
  assert.ok(hornet > 85 && hornet < 180, `hornet ${hornet}`);
});

test('the wings beat at the pitch that is asked for', () => {
  const steady = { species: BEE, seconds: 0.5, loudness: [[0, 1]], breath: 0, unrest: 0 } as const;
  for (const pitch of [125, 250, 320]) {
    const samples = new Float32Array(RATE / 2);
    addBuzzing(samples, RATE, 0, { ...steady, pitch: [[0, pitch]] });
    const heard = pitchOf(samples, 0.2, 0.8);
    assert.ok(Math.abs(heard / pitch - 1) < 0.04, `${pitch} → ${heard}`);
  }
});
