// Wing sounds: the player's own wings and those of the nearest others.

import { Act, Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import { clamp, wrapPi } from '../engine/math.ts';
import type { GameClient } from '../game/game.ts';
import { isAttack } from '../game/lunge.ts';
import type { MovingSample, Remote } from '../net/net.ts';
import { Buzz } from './buzz.ts';

const OTHER_VOICES = 6;
/** Wing beats per second. */
const BEE_FREQUENCY = 218;
const HORNET_FREQUENCY = 98;
/** Hornets are heard from far away. */
const BEE_RANGE = 62;
const HORNET_RANGE = 190;
/** An attacking insect beats its wings so much faster. */
const ANGER_PITCH = 0.16;
/** Speed of sound for the Doppler effect. */
const SOUND_SPEED = 900;

/** Wings that can be heard. */
interface Heard {
  id: number;
  /** The most important ones get a voice. */
  weight: number;
  frequency: number;
  gain: number;
  pan: number;
  brightness: number;
}

export class Wings {
  private readonly own: Buzz;
  private readonly others: Buzz[];

  constructor(context: AudioContext, wingWave: PeriodicWave, output: AudioNode) {
    this.own = new Buzz(context, wingWave, output);
    this.others = Array.from({ length: OTHER_VOICES }, () => new Buzz(context, wingWave, output));
  }

  /** In the menu a single bee buzzes quietly. */
  updateMenu() {
    this.own.set(228, 0.012, 0.35, 700, 0.4);
    for (const voice of this.others) if (voice.level) voice.set(230, 0);
  }

  update(time: number, game: GameClient) {
    const self = game.self!;
    this.updateOwn(time, game.predictor.view, self.kind === Kind.hornet, game.own.act);
    this.updateOthers(time, game);
  }

  // ---- own wings ----

  /** The more thrust, the higher the tone. */
  private updateOwn(time: number, body: Body, isHornet: boolean, act: number) {
    const { own } = this;
    const { mode } = body;
    const base = isHornet ? HORNET_FREQUENCY : BEE_FREQUENCY;
    if (mode === Mode.grapple) {
      const struggle = wrestlingNoise(time);
      own.set(base * (1.1 + 0.22 * struggle), 0.03 + 0.032 * struggle, 0, 1500, 0.02);
    } else if (mode === Mode.fly) {
      const speed = Math.hypot(body.vx, body.vy, body.vz);
      const anger = isAttack(act) ? ANGER_PITCH : 0;
      const effort = 1 + 0.1 * clamp(speed / 80) + 0.07 * clamp(body.vy / 30, -1, 1) + anger;
      const gain = (isHornet ? 0.062 : 0.036) * (0.75 + 0.5 * clamp(speed / 80));
      own.set(base * effort + Math.sin(time * 1.7) * 2, gain, 0, 760 + speed * 9);
    } else if (act === Act.fan) own.set(196, 0.05, 0, 900);
    else if (act === Act.shiver || mode === Mode.cling) own.set(236 + Math.sin(time * 40) * 4, 0.034, 0, 480);
    else if (act === Act.waggle) {
      const isBuzzing = Math.sin(time * 13.5 * Math.PI * 2) > -0.1;
      own.set(258, isBuzzing ? 0.075 : 0.004, 0, 1100, 0.008);
    } else if (mode === Mode.held) own.set(base * 1.16 + Math.sin(time * 23) * 22, 0.05, 0, 1300, 0.02);
    else own.set(base * 0.7, 0, 0, 500, 0.05);
  }

  // ---- wings of others ----

  /** The loudest ones get a voice. Whoever already has one keeps it. */
  private updateOthers(time: number, game: GameClient) {
    const heard: Heard[] = [];
    for (const [id, remote] of game.net.remotes) {
      const state = game.seen(id);
      if (!state || !hasMovingWings(remote, state)) continue;
      const wings = hear(id, remote, state, game.predictor.view, game.input.yaw, time);
      if (wings) heard.push(wings);
    }
    heard.sort((a, b) => b.weight - a.weight);
    const waiting = heard.slice(0, this.others.length);
    const freeVoices: Buzz[] = [];
    for (const voice of this.others) {
      const index = waiting.findIndex(({ id }) => id === voice.id);
      if (index >= 0) {
        const { frequency, gain, pan, brightness } = waiting[index]!;
        voice.set(frequency, gain, pan, brightness, 0.03);
        waiting.splice(index, 1);
      } else {
        if (voice.level) voice.set(200, 0, 0, 800);
        freeVoices.push(voice);
      }
    }
    for (const { id, frequency, gain, pan, brightness } of waiting) {
      const voice = freeVoices.pop();
      if (!voice) break;
      voice.id = id;
      voice.set(frequency, gain, pan, brightness, 0.05);
    }
  }
}

/** Bees that hold each other whirr in irregular bursts, 0..1. */
const wrestlingNoise = (time: number) =>
  clamp(0.5 + 0.35 * Math.sin(time * 11.3) + 0.3 * Math.sin(time * 27.1) + 0.2 * Math.sin(time * 4.7));

function hasMovingWings({ net }: Remote, { mode }: MovingSample) {
  if (net.kind > Kind.queen) return false;
  return (
    mode === Mode.fly || mode === Mode.cling || mode === Mode.grapple || net.act === Act.fan || net.act === Act.waggle
  );
}

/** Calculates how the player hears the wings, or null when they are too far away. */
function hear(id: number, { net }: Remote, state: MovingSample, player: Body, yaw: number, time: number): Heard | null {
  const isHornet = net.kind === Kind.hornet;
  const isWaggling = net.act === Act.waggle;
  const x = state.x - player.x;
  const y = state.y - player.y;
  const z = state.z - player.z;
  const distance = Math.hypot(x, y, z);
  const range = isHornet ? HORNET_RANGE : BEE_RANGE;
  if (distance > range) return null;
  const angle = wrapPi(Math.atan2(-x, -z) - yaw);
  const departingSpeed =
    ((state.vx - player.vx) * x + (state.vy - player.vy) * y + (state.vz - player.vz) * z) / (distance + 1);
  const nearness = (1 - distance / range) ** 2 / (1 + distance * (isHornet ? 0.016 : 0.07));
  const struggle = state.mode === Mode.grapple ? wrestlingNoise(time + id) : 0;
  const anger = 1 + 0.25 * struggle + (isAttack(net.act) ? ANGER_PITCH : 0);
  const waggleRhythm = Math.sin(time * 84 + id) > 0 ? 1.4 : 0.1;
  return {
    id,
    weight: nearness * (isHornet ? 3 : 1),
    frequency: wingFrequency(id, isHornet, isWaggling) * anger * (1 - clamp(departingSpeed / SOUND_SPEED, -0.12, 0.12)),
    gain: (isHornet ? 0.17 : 0.032) * nearness * (isWaggling ? waggleRhythm : 1 + struggle),
    pan: -Math.sin(angle) * clamp(distance / 6) * 0.85,
    // from behind it sounds duller
    brightness: (isHornet ? 900 : 1300) * (Math.cos(angle) < 0 ? 0.6 : 1),
  };
}

/** Every body has its own pitch. */
function wingFrequency(id: number, isHornet: boolean, isWaggling: boolean) {
  if (isHornet) return 96 + (id % 7);
  return isWaggling ? 256 : 212 + ((id * 7) % 34);
}
