// The sounds of all fights around the player: own blows come through the cues of the engine, those of others are heard
// from where they happen.

import { Act } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import { clamp, wrapPi } from '../engine/math.ts';
import type { GameClient } from '../game/game.ts';
import { FIGHT_SAMPLES, type FightSample, renderFightSample } from './fight-samples.ts';
import { randomBetween } from './noise.ts';
import type { Voices } from './voices.ts';

/** All of them together: present, but never startling. */
const LEVEL = 0.6;
/** So many versions of each sound exist, so that no two blows sound the same. */
const VERSIONS = 3;
/** Nothing in these sounds lies above half of this frequency. */
const SAMPLE_RATE = 32000;
/** Others are heard within this distance (cm). */
const RANGE = 55;
/** Loss of health (0..255 in the snapshots) that is a blow and not hunger or cold. */
const BLOW_DAMAGE = 6;
/** The victim answers a little later than it is touched. */
const PAIN_DELAY = 0.03;
/** After an own blow the loss of health of the opponent is not played a second time. */
const OWN_BLOW_SECONDS = 0.6;
/** In a big battle not every blow is played. */
const MIN_PAUSE = 0.05;

interface Watched {
  act: number;
  hp: number;
  time: number;
}

const hasWings = (kind: number) => kind <= Kind.queen;
const attackOf = (kind: number): FightSample => (kind === Kind.hornet ? 'hornetAttack' : 'beeAttack');
const painOf = (kind: number): FightSample => (kind === Kind.hornet ? 'hornetPain' : 'beePain');
const endOf = (kind: number): FightSample => (kind === Kind.hornet ? 'hornetEnd' : 'beeEnd');

export class FightSounds {
  private readonly context: AudioContext;
  private readonly voices: Voices;
  private readonly versions = new Map<FightSample, AudioBuffer[]>();
  private readonly watched = new Map<number, Watched>();
  private time = 0;
  private pause = 0;
  private ownKind: number = Kind.bee;
  /** Kind and number of the opponent that the player looks at. */
  private foeKind: number = Kind.hornet;
  private foeId = 0;
  private ownBlowAt = Number.NEGATIVE_INFINITY;

  constructor(context: AudioContext, voices: Voices) {
    this.context = context;
    this.voices = voices;
  }

  update(dt: number, game: GameClient) {
    this.time += dt;
    this.pause -= dt;
    this.prepareOne();
    this.ownKind = game.self!.kind;
    const { foe } = game.assist;
    if (foe) {
      this.foeId = foe.id;
      this.foeKind = game.net.remotes.get(foe.id)?.net.kind ?? this.foeKind;
    }
    this.listenToOthers(game);
  }

  // ---- own fight ----

  /** The player darts at an opponent. */
  attack() {
    this.play(attackOf(this.ownKind), 0.8);
  }

  /** The player hits. */
  hit(isSoft: boolean, isHard = false) {
    this.ownBlowAt = this.time;
    this.play(isSoft ? 'soft' : 'shell', isHard ? 1.15 : 0.9);
    if (isSoft && isHard) this.play('shell', 0.6);
    if (hasWings(this.foeKind)) this.play(painOf(this.foeKind), isSoft || isHard ? 0.85 : 0.6, 0, PAIN_DELAY);
  }

  /** The opponent of the player is beaten. */
  beat() {
    this.ownBlowAt = this.time;
    this.play('soft', 1);
    if (hasWings(this.foeKind)) this.play(endOf(this.foeKind), 0.8, 0, PAIN_DELAY);
    else this.play('shell', 0.8, 0, 0.05);
  }

  /** The player is hurt. strength: 0..1. */
  hurt(strength: number) {
    this.play('soft', 0.55 + 0.6 * strength);
    this.play(painOf(this.ownKind), 0.45 + 0.5 * strength, 0, PAIN_DELAY);
  }

  /** The player and another bee hold each other. */
  clasp() {
    this.play('clasp', 0.9);
  }

  /** A hornet holds the player. */
  grabbed() {
    this.play('hornetAttack', 1);
    this.play('soft', 0.8, 0, 0.1);
    this.play('beePain', 0.8, 0, 0.14);
  }

  alarm() {
    this.play('alarm', 0.65);
  }

  // ---- fights of others ----

  private listenToOthers(game: GameClient) {
    const { x, y, z } = game.predictor.view;
    for (const [id, { net }] of game.net.remotes) {
      const state = game.seen(id);
      if (!state) continue;
      const distance = Math.hypot(state.x - x, state.y - y, state.z - z);
      const last = this.watched.get(id);
      if (!last || distance > RANGE) {
        this.watched.set(id, { act: net.act, hp: net.hp, time: this.time });
        continue;
      }
      const hasAttacked = net.act !== last.act && (net.act === Act.sting || net.act === Act.bite);
      const isHit = net.hp < last.hp - BLOW_DAMAGE && !this.isOwnBlow(id);
      last.act = net.act;
      last.hp = net.hp;
      last.time = this.time;
      if ((!hasAttacked && !isHit) || this.pause > 0) continue;
      this.pause = MIN_PAUSE;
      const nearness = (1 - distance / RANGE) ** 2 / (1 + distance * 0.06);
      const angle = wrapPi(Math.atan2(x - state.x, z - state.z) - game.input.yaw);
      const pan = -Math.sin(angle) * clamp(distance / 6) * 0.85;
      if (hasAttacked && hasWings(net.kind)) this.play(attackOf(net.kind), 0.6 * nearness, pan);
      if (!isHit) continue;
      this.play('shell', 0.6 * nearness, pan);
      if (hasWings(net.kind)) this.play(net.hp ? painOf(net.kind) : endOf(net.kind), 0.6 * nearness, pan, PAIN_DELAY);
    }
    for (const [id, { time }] of this.watched) if (time < this.time - 1) this.watched.delete(id);
  }

  private isOwnBlow(id: number) {
    return id === this.foeId && this.time - this.ownBlowAt < OWN_BLOW_SECONDS;
  }

  // ---- samples ----

  private play(name: FightSample, gain: number, pan = 0, at = 0) {
    const versions = this.versions.get(name) ?? [this.render(name)];
    const buffer = versions[Math.floor(Math.random() * versions.length)]!;
    this.voices.sample(buffer, gain * LEVEL, { pan, at, rate: randomBetween(0.95, 1.06) });
  }

  private render(name: FightSample): AudioBuffer {
    const samples = renderFightSample(name, SAMPLE_RATE);
    const buffer = this.context.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);
    const versions = this.versions.get(name);
    if (versions) versions.push(buffer);
    else this.versions.set(name, [buffer]);
    return buffer;
  }

  /** One sound per frame is computed ahead, so that no fight has to wait for it. */
  private prepareOne() {
    for (let count = 0; count < VERSIONS; count++)
      for (const name of FIGHT_SAMPLES)
        if ((this.versions.get(name)?.length ?? 0) <= count) {
          this.render(name);
          return;
        }
  }
}
