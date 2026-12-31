// Blows that the player takes and deals: shake of the camera, thrown bodies, a short stop, blood and venom.

import { Kind } from '../../../shared/constants.ts';
import { clamp } from '../engine/math.ts';
import type { HitReport, HurtReport } from '../net/messages.ts';
import { settings } from '../ui/store.ts';
import { type Burst, Kick } from '../world/effects.ts';
import type { GameClient } from './game.ts';
import { relativeSize } from './pose.ts';

/** Causes of damage that come from no direction: the view is not thrown aside. */
const CAUSES_WITHOUT_BLOW = new Set(['cold', 'hunger', 'heat', 'age', 'ball']);
/** Less damage than this is a prick: it is seen and heard, but does not throw the view about. */
const PRICK_DAMAGE = 4;
/** Both bodies of a blow almost stop for this long (s), which gives it weight. */
const STOP_SECONDS = 0.07;
const STOP_TIME_FACTOR = 0.06;
const MAX_SHAKE = 2;
/** Blows from further away do not stop the bodies. */
const CLOSE_RANGE = 9;

const burstOfCause = (cause: string): Burst => {
  if (cause === 'poison') return 'venom';
  return cause === 'sting' || cause === 'spider' ? 'hit' : 'bite';
};

export class Impacts {
  /** The body of the player, thrown by a blow. */
  readonly kick = new Kick();
  /** The body of the player lights up, 0..1. */
  flash = 0;
  /** Broken view: direction of the blow on the screen, and strength. */
  readonly jolt: [number, number, number] = [0, 0, 0];
  private readonly game: GameClient;
  private stopSeconds = 0;
  /** The other body that stops. */
  private stoppedId = 0;

  constructor(game: GameClient) {
    this.game = game;
  }

  reset() {
    this.flash = 0;
    this.stopSeconds = 0;
    this.jolt.fill(0);
  }

  /** At the end of a frame. */
  passTime(dt: number) {
    this.stopSeconds = Math.max(0, this.stopSeconds - dt);
  }

  fadeJolt(dt: number) {
    this.jolt[2] = this.jolt[2] * Math.exp(-4.2 * dt);
    if (this.jolt[2] < 0.004) this.jolt[2] = 0;
  }

  /** Time that passes for the animation of the player, or of the bee `id`. */
  animationTime(dt: number, id = this.stoppedId) {
    return this.stopSeconds > 0 && id === this.stoppedId ? dt * STOP_TIME_FACTOR : dt;
  }

  shake(strength: number) {
    const { cam, shakeOn } = this.game;
    if (shakeOn) cam.shake = Math.min(MAX_SHAKE, cam.shake + strength * settings.shakeK);
  }

  /** The direction on the screen for a direction in the world: [right, up]. What comes from behind appears below. */
  private toScreen(x: number, y: number, z: number): [number, number] {
    const { view } = this.game.cam.cam;
    const length = Math.hypot(x, y, z) || 1;
    const right = (view[0]! * x + view[4]! * y + view[8]! * z) / length;
    const up = (view[1]! * x + view[5]! * y + view[9]! * z) / length;
    const forward = -(view[2]! * x + view[6]! * y + view[10]! * z) / length;
    const vertical = up * 0.5 + forward * 0.75;
    const screenLength = Math.hypot(right, vertical) || 1;
    return [right / screenLength, vertical / screenLength];
  }

  /** The player was hurt: blood, the body and the camera are thrown, and the view breaks from that side. */
  receive({ d: damage, c: cause, x: fromX, y: fromY, z: fromZ, id }: HurtReport) {
    const { game } = this;
    const body = game.predictor.view;
    game.hurt = Math.min(1, game.hurt + 0.22 + damage / 55);
    this.flash = Math.max(this.flash, clamp(0.55 + damage / 40));
    if (CAUSES_WITHOUT_BLOW.has(cause)) {
      this.shake(Math.min(0.5, 0.15 + damage / 40));
      return;
    }
    // direction in which the blow throws the player
    let x = body.x - fromX;
    let y = body.y - fromY;
    let z = body.z - fromZ;
    if (Math.hypot(x, y, z) < 0.05) {
      x = 0;
      y = 1;
      z = 0;
    }
    const distance = Math.hypot(x, y, z) || 1;
    const force = clamp(damage / 34, 0.12, 1.5);
    const isPrick = damage < PRICK_DAMAGE;
    if (isPrick) this.shake(0.15);
    else this.throwView(x, y, z, force, damage);
    this.kick.push(x, y, z, 9 * force);

    const { effects } = game;
    const size = relativeSize(body.kind);
    const woundX = body.x - (x / distance) * 0.35;
    const woundY = body.y - (y / distance) * 0.35;
    const woundZ = body.z - (z / distance) * 0.35;
    effects.burst(burstOfCause(cause), woundX, woundY, woundZ, x, y, z, 0.6 + force, size);
    if (cause === 'sting') effects.burst('venom', body.x, body.y, body.z, x, y, z, 0.7, size);
    if (!isPrick && distance < CLOSE_RANGE && game.others.get(id)) {
      this.stopSeconds = STOP_SECONDS;
      this.stoppedId = id;
    }
  }

  private throwView(x: number, y: number, z: number, force: number, damage: number) {
    const { cam, shakeOn } = this.game;
    const [screenX, screenY] = this.toScreen(-x, -y, -z);
    const comfort = shakeOn ? 1 : 0.45;
    this.jolt[0] = screenX;
    this.jolt[1] = screenY;
    this.jolt[2] = Math.min(1, this.jolt[2] * 0.5 + (0.35 + 0.55 * force) * comfort);
    this.shake(Math.min(1.7, 0.35 + damage / 20));
    if (shakeOn) cam.punch(-screenX * 2.6 * force, -screenY * 2.2 * force + 0.5 * force, -0.9 * force);
  }

  /** A blow of the player has landed: the target lights up and is thrown, both bodies stop for a moment. */
  deal({ id, d: damage, end: isLast, crit: isCritical }: HitReport) {
    const { game } = this;
    const { effects } = game;
    const body = game.predictor.view;
    const force = clamp(damage / 30, 0.2, 1.3) * (isCritical ? 1.35 : 1);
    this.stopSeconds = STOP_SECONDS + 0.035 * force;
    this.stoppedId = id;
    if (game.shakeOn) {
      game.cam.punch(0, -0.5 * force, 1.2 * force + 0.5);
      this.shake(0.25 + 0.2 * force);
    }
    const target = game.others.get(id);
    if (!target) return;
    const { state } = target;
    const x = state.x - body.x;
    const y = state.y - body.y;
    const z = state.z - body.z;
    const distance = Math.hypot(x, y, z) || 1;
    const size = relativeSize(target.kind, 0.5);
    target.hitAt = game.time;
    target.flash = 1;
    target.kick ??= new Kick();
    target.kick.push(x, y, z, 7 + 6 * force);

    const toSurface = Math.min(distance * 0.5, 0.55 * size);
    const woundX = state.x - (x / distance) * toSurface;
    const woundY = state.y - (y / distance) * toSurface;
    const woundZ = state.z - (z / distance) * toSurface;
    effects.burst('hit', woundX, woundY, woundZ, x, y, z, 0.7 + force * 0.6, Math.min(1.5, size));
    if (body.kind !== Kind.hornet) effects.burst('venom', woundX, woundY, woundZ, x, y, z, 0.8, 1);
    if (isCritical) effects.burst('level', state.x, state.y, state.z, x, y + 0.4, z, 0.45, 1);
    if (isLast) effects.burst('fall', state.x, state.y, state.z, 0, 1, 0, 1.2, size);
  }
}
