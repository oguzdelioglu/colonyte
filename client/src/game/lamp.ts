// The light of the task "Lantern": a firefly goes along with one of the two, and in the middle of the night everything near
// it shows its colours.

import { LANTERN } from '../../../shared/joint.ts';
import type { Body } from '../../../shared/move.ts';
import { damp, V3 } from '../engine/math.ts';
import type { RGB } from '../world/effects/palette.ts';
import type { GameClient } from './game.ts';

/** It fades out a little beyond the distance that counts. */
const RADIUS = LANTERN.light * 1.25;
/** How many times brighter it makes what is right beside it, in red, green and blue. */
const LIGHT: RGB = [15, 11, 5];
const COLOR: RGB = [1, 0.86, 0.34];
/** The circle that it flies around its bee: radius and height above it (cm), and its pace (radians per second). */
const CIRCLE = { radius: 1.9, height: 2.6, pace: 1.7 } as const;
/** How fast it comes and goes, and how fast it gets to the other one when the two change places. */
const FADING = 2.2;
const CHANGING = 2.6;
const SPARK_SECONDS = 0.11;

export class Lamp {
  private readonly game: GameClient;
  /** 0: there is none, 1: full light */
  private strength = 0;
  private bearer = 0;
  /** What is left of the way from the one who had it before. */
  private readonly lag = new V3();
  private readonly place = new V3();
  private nextSparkIn = 0;

  constructor(game: GameClient) {
    this.game = game;
  }

  update(dt: number, player: Body) {
    const { guide, fx, scene } = this.game;
    const { duty } = guide;
    const isOwn = duty?.part === 'shine' || duty?.part === 'near';
    const isOn = duty?.k === 'lantern' && this.follow(isOwn ? player : this.game.seen(duty.mate ?? -1), dt);
    this.strength += (Number(isOn) - this.strength) * damp(FADING, dt);
    const { time } = this.game;
    const flicker = 1 + 0.07 * Math.sin(time * 9) * Math.sin(time * 5.3);
    const light = this.strength * flicker * scene.atmosphere.night;
    const { x, y, z } = this.place;
    fx.lamp = [x, y, z, RADIUS];
    fx.lampColor = [...LIGHT, light < 0.01 ? 0 : light];
    if (this.strength > 0.02) this.drawFirefly(dt);
  }

  /** Returns whether the one who has the light is to be seen. */
  private follow(bearer: { id?: number; x: number; y: number; z: number } | null, dt: number): boolean {
    if (!bearer) return false;
    const { place, lag, game } = this;
    const id = bearer === game.predictor.view ? -1 : 1;
    const angle = game.time * CIRCLE.pace;
    const x = bearer.x + Math.cos(angle) * CIRCLE.radius;
    const y = bearer.y + CIRCLE.height + Math.sin(angle * 1.7) * 0.4;
    const z = bearer.z + Math.sin(angle) * CIRCLE.radius;
    if (id !== this.bearer) lag.set(place.x - x, place.y - y, place.z - z);
    if (this.strength < 0.05) lag.set(0, 0, 0);
    this.bearer = id;
    lag.scale(1 - damp(CHANGING, dt));
    place.set(x, y, z).add(lag);
    return true;
  }

  private drawFirefly(dt: number) {
    const { effects, cam } = this.game;
    const { x, y, z } = this.place;
    const { pos } = cam.cam;
    const far = Math.hypot(x - pos.x, y - pos.y, z - pos.z);
    effects.glow(x, y, z, 1.1 + far * 0.012, COLOR, this.strength);
    effects.glow(x, y, z, 4 + far * 0.03, COLOR, 0.22 * this.strength);
    this.nextSparkIn -= dt;
    if (this.nextSparkIn > 0) return;
    this.nextSparkIn = SPARK_SECONDS;
    effects.grain(x, y, z, COLOR, 0.8 * this.strength, true);
  }
}
