// Sounds of the player's body: landing, taking off, working and walking.

import { Act, Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import type { SelfState } from '../../../shared/protocol.ts';
import { Surface } from '../../../shared/world.ts';
import { randomBetween } from './noise.ts';
import type { Voices } from './voices.ts';

const UNKNOWN_MODE = -1;
const MIN_WALK_SPEED = 1.2;
/** Way between two audible steps. */
const BEE_STEP = 0.7;
const HORNET_STEP = 1.05;
/** At the end of a work it sounds so much higher than at its beginning. */
const SIP_RISE = 0.6;
const RUSTLE_RISE = 0.4;

export class BodySounds {
  private readonly voices: Voices;
  private readonly cue: (name: 'sting' | 'bite') => void;
  private lastMode = UNKNOWN_MODE;
  private lastAct = 0;
  private nextWorkSoundIn = 0;
  private wayToNextStep = 0;

  constructor(voices: Voices, cue: (name: 'sting' | 'bite') => void) {
    this.voices = voices;
    this.cue = cue;
  }

  /** act: the action that is shown, which begins before the server confirms it. */
  update(dt: number, self: SelfState, act: number, body: Body) {
    if (this.lastMode !== UNKNOWN_MODE) this.soundOfChange(this.lastMode, body.mode);
    this.lastMode = body.mode;
    this.soundOfWork(dt, act, self.workProgress);
    this.soundOfSteps(dt, self.kind === Kind.hornet, body);
  }

  private soundOfChange(from: number, to: number) {
    const { voices } = this;
    if (from === Mode.fly && to === Mode.walk) {
      voices.tone(130, 70, 0.08, 0.13, { type: 'triangle' });
      voices.hiss(0.05, 1400, 1, 0.07);
    } else if (from === Mode.walk && to === Mode.fly) voices.hiss(0.16, 500, 0.8, 0.12, { to: 1500 });
  }

  private soundOfWork(dt: number, act: number, progress: number) {
    if (act !== this.lastAct) {
      if (act === Act.sting) this.cue('sting');
      else if (act === Act.bite) this.cue('bite');
      this.lastAct = act;
      this.nextWorkSoundIn = 0;
    }
    this.nextWorkSoundIn -= dt;
    if (this.nextWorkSoundIn <= 0) this.nextWorkSoundIn = this.work(act, progress);
  }

  /** Makes one sound of the work and returns the seconds until the next one. */
  private work(act: number, progress: number): number {
    const higher = 1 + SIP_RISE * progress;
    const brighter = 1 + RUSTLE_RISE * progress;
    switch (act) {
      case Act.drink:
        this.sip(randomBetween(340, 410) * higher, 1.7, 0.07, 0.045);
        return randomBetween(0.2, 0.38);
      case Act.pollen:
      case Act.pack:
      case Act.clean:
      case Act.groom:
        this.rustle(3400 * brighter, 1.4, 0.05);
        return randomBetween(0.07, 0.16);
      case Act.build:
        this.rustle(1300 * brighter, 3, 0.09);
        return randomBetween(0.12, 0.26);
      case Act.emerge:
        this.rustle(1900, 2, 0.16);
        return randomBetween(0.06, 0.2);
      case Act.feed:
      case Act.nurse:
        this.sip(randomBetween(420, 500) * higher, 1.4, 0.05, 0.03);
        return randomBetween(0.25, 0.5);
      default:
        return 0.1;
    }
  }

  private sip(frequency: number, rise: number, seconds: number, gain: number) {
    this.voices.tone(frequency, frequency * rise, seconds, gain);
  }

  private rustle(frequency: number, q: number, gain: number) {
    const varied = frequency * randomBetween(0.8, 1.25);
    this.voices.hiss(0.03, varied, q, gain, { pan: randomBetween(-0.2, 0.2) });
  }

  private soundOfSteps(dt: number, isHornet: boolean, body: Body) {
    const speed = Math.hypot(body.vx, body.vy, body.vz);
    if (body.mode !== Mode.walk || speed <= MIN_WALK_SPEED) return;
    this.wayToNextStep -= dt * speed;
    if (this.wayToNextStep >= 0) return;
    this.wayToNextStep = isHornet ? HORNET_STEP : BEE_STEP;
    const isOnWax = body.tag === Surface.comb || body.tag === Surface.hive;
    this.voices.hiss(0.014, isOnWax ? 1900 : 3300, 1.6, 0.016, { pan: randomBetween(-0.25, 0.25) });
  }
}
