// Tools for the cameras of the trailer. They run in the page, as `window.optics`.

import type { Move, Point } from './cameras.ts';

export interface Optics {
  /** Height of the picture divided by its width, 1 for wide pictures. */
  tallness: number;
  mix(from: number, to: number, share: number): number;
  /** Soft beginning and end, 0..1. */
  ease(share: number): number;
  /** Fast beginning, soft end. */
  easeOut(share: number): number;
  easeIn(share: number): number;
  clamp(value: number, min?: number, max?: number): number;
  /** Calm movement of a camera that a hand holds. */
  handheld(seconds: number, strength: number): Point;
  /**
   * A camera view for every format: in tall pictures the subject keeps its size in pixels, and there is more to see
   * above and below. `lift` moves the subject up by a share of the height, `zoomTall` makes it smaller in tall pictures.
   * `aside` moves it to the right by a share of the width, but only in wide pictures: there the texts stand on the left.
   */
  frame(
    camera: Point,
    target: Point,
    fov: number,
    more?: Partial<Record<'aperture' | 'roll' | 'focus' | 'aside' | 'lift' | 'liftTall' | 'zoomTall', number>>,
  ): number[];
  /** The target for a camera that turns to the left until the subject is `aside`, see `frame`. */
  turnedTarget(camera: Point, target: Point, halfHeight: number, aside: number): Point;
  /** The view of a moving camera. `place` turns a point of the move into one of the world. */
  travel(move: Move, seconds: number, place: (point: Point) => Point): number[];
}

/** Runs in the page. */
export function installOptics() {
  const isWide = innerWidth / innerHeight > 1.5;
  const tallness = isWide ? 1 : innerHeight / innerWidth;
  const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
  const optics: Optics = {
    tallness,
    clamp,
    mix: (from, to, share) => from + (to - from) * share,
    ease: (share) => clamp(share) ** 2 * (3 - 2 * clamp(share)),
    easeOut: (share) => 1 - (1 - clamp(share)) ** 3,
    easeIn: (share) => clamp(share) ** 3,
    handheld: (seconds, strength) => [
      strength * (Math.sin(seconds * 1.9) * 0.6 + Math.sin(seconds * 3.7 + 1) * 0.3 + Math.sin(seconds * 7.1) * 0.1),
      strength * (Math.sin(seconds * 2.3 + 2) * 0.5 + Math.sin(seconds * 4.3) * 0.3 + Math.sin(seconds * 8.3) * 0.1),
      strength * (Math.sin(seconds * 1.7 + 4) * 0.6 + Math.sin(seconds * 3.1 + 3) * 0.3),
    ],
    turnedTarget([x, , z], [targetX, targetY, targetZ], halfHeight, aside) {
      const turn = isWide ? Math.atan(((halfHeight * innerWidth) / innerHeight) * 2 * aside) : 0;
      const [dx, dz] = [targetX - x, targetZ - z];
      return [
        x + dx * Math.cos(turn) + dz * Math.sin(turn),
        targetY,
        z + dz * Math.cos(turn) - dx * Math.sin(turn),
      ] as Point;
    },
    frame(camera, target, wideFov, more = {}) {
      const { aperture, roll, focus, aside = 0, lift = 0, liftTall = lift, zoomTall = 1 } = more;
      const [x, y, z] = camera;
      const halfHeight = Math.tan(wideFov / 2) * (isWide ? 1 : tallness * zoomTall);
      const turned = optics.turnedTarget(camera, target, halfHeight, aside);
      const [dx, dy, dz] = [turned[0] - x, turned[1] - y, turned[2] - z];
      const across = Math.hypot(dx, dz) || 1e-6;
      const distance = Math.hypot(dx, dy, dz);
      // the subject moves up when the camera looks further down
      const pitch = Math.atan2(dy, across) - Math.atan(halfHeight * 2 * (isWide ? lift : liftTall));
      const flat = Math.cos(pitch) * distance;
      return [
        x,
        y,
        z,
        x + (dx / across) * flat,
        y + Math.sin(pitch) * distance,
        z + (dz / across) * flat,
        2 * Math.atan(halfHeight),
        aperture,
        roll,
        focus,
      ] as number[];
    },
    travel(plan, seconds, place) {
      const move = isWide ? plan : { ...plan, ...plan.tall };
      const { from, to = from, look, lookTo = look, fov, fovTo = fov, pace = 'ease', shake = 0 } = move;
      const { roll = 0, rollTo = roll, aperture, aside, lift, liftTall, zoomTall } = move;
      const progress = clamp(seconds / move.seconds);
      const share = pace === 'even' ? progress : optics[pace](progress);
      const between = (a: Point, b: Point) => a.map((value, axis) => optics.mix(value, b[axis]!, share)) as Point;
      const hand = optics.handheld(seconds, shake);
      const camera = place(between(from, to)).map((value, axis) => value + hand[axis]!) as Point;
      const target = place(between(look, lookTo));
      const sharp = move.focus && place(move.focus);
      return optics.frame(camera, target, optics.mix(fov, fovTo, share), {
        aperture,
        roll: optics.mix(roll, rollTo, share),
        focus: sharp && Math.hypot(sharp[0] - camera[0], sharp[1] - camera[1], sharp[2] - camera[2]),
        aside,
        lift,
        liftTall,
        zoomTall,
      });
    },
  };
  Object.assign(window, { optics });
}
