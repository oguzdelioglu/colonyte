// The traces of the lost sister: soft clouds of her scent, which draw together while the player takes them in, and rise as
// sparks when the trace has been found.

import { TRAIL } from '../../../shared/joint.ts';
import type { Body } from '../../../shared/move.ts';
import { clamp, damp, lerp, smooth, TAU, V3 } from '../engine/math.ts';
import type { RGB } from '../world/effects/palette.ts';
import type { GameClient } from './game.ts';

const COLOR: RGB = [0.56, 0.28, 1];
/** How many clouds drift around the middle, their radius and how far out they are (cm), and their pace (radians per second). */
const CLOUDS = { count: 6, radius: 7, drift: 6, pace: 0.5 } as const;
/** How dense they are: from afar they are easy to see, and whoever is inside still sees where it flies. */
const DENSITY = { afar: 0.3, inside: 0.11 } as const;
/** A cloud thins out in front of the camera between these distances, in cm. */
const THINS_OUT = [16, 3] as const;
const FADING = 2;
/** What has been taken in is lost so many times faster when the player leaves. */
const LOSING = 2;
const SPARK_SECONDS = 0.09;
/** From here on the trace counts as found when the task goes on. */
const FOUND_FROM = 0.5;

const random = (around: number) => (Math.random() - 0.5) * 2 * around;

export class Scent {
  private readonly game: GameClient;
  private readonly place = new V3();
  /** 0: there is none, 1: all of it */
  private strength = 0;
  /** How much of it the player has taken in, 0..1. */
  private taken = 0;
  private nextSparkIn = 0;

  constructor(game: GameClient) {
    this.game = game;
  }

  update(dt: number, player: Body) {
    const { duty } = this.game.guide;
    const trace = duty?.part === 'sniff' ? duty.at : undefined;
    const { place } = this;
    const isHere = trace !== undefined && trace[0] === place.x && trace[2] === place.z;
    if (!isHere && this.taken > FOUND_FROM) this.rise();
    if (trace && !isHere) {
      place.set(trace[0], trace[1], trace[2]);
      this.strength = 0;
    }
    if (!isHere) this.taken = 0;
    this.strength += (Number(trace !== undefined) - this.strength) * damp(FADING, dt);
    if (this.strength < 0.02) return;
    const distance = Math.hypot(player.x - place.x, player.y - place.y, player.z - place.z);
    const isInside = trace !== undefined && distance < TRAIL.near;
    this.taken = clamp(this.taken + (isInside ? dt : -LOSING * dt) / TRAIL.sniff);
    const density = lerp(DENSITY.inside, DENSITY.afar, smooth(TRAIL.near, 4 * TRAIL.near, distance));
    this.draw(density * (1 + 0.6 * this.taken));
    this.sparkle(dt, isInside);
  }

  private draw(density: number) {
    const { game, place, strength } = this;
    const { effects, time } = game;
    const eye = game.cam.cam.pos;
    for (let index = 0; index < CLOUDS.count; index++) {
      const angle = (index / CLOUDS.count) * TAU + time * CLOUDS.pace * (index % 2 ? 1 : -1.3);
      const breath = Math.sin(time * 1.1 + index * 2.1);
      const x = place.x + Math.cos(angle) * this.drift;
      const y = place.y + breath * 2.2;
      const z = place.z + Math.sin(angle) * this.drift;
      const thinness = smooth(...THINS_OUT, Math.hypot(x - eye.x, y - eye.y, z - eye.z));
      effects.glow(x, y, z, CLOUDS.radius * (1 + 0.18 * breath), COLOR, strength * density * (1 - thinness));
    }
  }

  /** How far out the clouds are: they draw together while they are taken in, in cm. */
  private get drift() {
    return CLOUDS.drift * (1 - 0.55 * this.taken);
  }

  private sparkle(dt: number, isInside: boolean) {
    const { place, drift } = this;
    this.nextSparkIn -= dt;
    if (!isInside || this.nextSparkIn > 0) return;
    this.nextSparkIn = SPARK_SECONDS;
    this.game.effects.grain(place.x + random(drift), place.y + random(3), place.z + random(drift), COLOR, 1.1, true);
  }

  /** It has been found. */
  private rise() {
    const { x, y, z } = this.place;
    this.game.effects.burst('done', x, y, z);
  }
}
