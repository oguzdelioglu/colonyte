// The line between the bee and the camera: when something is in the way behind the bee, the camera swings aside or upwards
// first, then it comes closer.

import type { Body } from '../../../shared/move.ts';
import { Hit, Surface, type World } from '../../../shared/world.ts';
import { clamp, damp, V3 } from '../engine/math.ts';
import type { Shot } from './camera-shot.ts';

/** Swings [sideways, upwards] in radians that are tried when the place behind the bee is blocked. */
const SWINGS: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.17, 0],
  [-0.17, 0],
  [0.36, 0],
  [-0.36, 0],
  [0, 0.17],
  [0, 0.32],
  [0.2, 0.17],
  [-0.2, 0.17],
  [0, -0.26],
  [0, -0.42],
  [0.24, -0.26],
  [-0.24, -0.26],
];
/** Free space that the camera needs around itself. */
const CAMERA_RADIUS = 0.28;
/** After an obstacle the camera waits this long before it moves away again. */
const HOLD_SECONDS = 0.18;
const FAR_AWAY = 1e9;
/** Tries to leave an object step by step before the camera jumps in front of it. */
const MAX_STEPS_OUT = 12;

const hit = new Hit();

export class CameraBoom {
  /** Real distance, shortened by obstacles. */
  distance = 6;
  private readonly shot: Shot;
  /** Direction of the view. */
  private readonly forward: V3;
  private swingX = 0;
  private swingY = 0;
  private swingIndex = 0;
  private holdTime = 0;
  private readonly trial = new V3();
  private readonly soonPivot = new V3();

  constructor(shot: Shot, forward: V3) {
    this.shot = shot;
    this.forward = forward;
  }

  restart() {
    this.swingX = 0;
    this.swingY = 0;
  }

  /** Finds the direction and the free distance of this frame. */
  update(body: Body, world: World) {
    const { shot } = this;
    const { dt, direction } = shot;
    this.chooseSwing(world);
    const [swingX, swingY] = SWINGS[this.swingIndex]!;
    this.swingX += (swingX - this.swingX) * damp(6, dt);
    this.swingY += (swingY - this.swingY) * damp(6, dt);
    this.swing(direction, this.swingX, this.swingY);
    shot.clearDistance = freeDistance(world, shot.pivot, direction, shot.targetDistance);
    this.adjustDistance(world, this.clearDistanceSoon(body, world));
  }

  /** Direction from the pivot to the camera after a swing to the side and upwards. */
  private swing(out: V3, sideways: number, upwards: number): V3 {
    const { shot } = this;
    return out
      .copy(shot.backward)
      .addScaled(shot.up, Math.tan(shot.tilt) + Math.tan(upwards))
      .addScaled(shot.right, Math.tan(sideways + shot.shoulder))
      .normalize();
  }

  /** When the place behind the bee is blocked: the smallest swing that opens up the most. */
  private chooseSwing(world: World) {
    const { trial } = this;
    const { pivot, targetDistance } = this.shot;
    const isSwung = Math.abs(this.swingX) + Math.abs(this.swingY) > 0.004;
    if (!isSwung && freeDistance(world, pivot, this.swing(trial, 0, 0), targetDistance) >= targetDistance * 0.9) {
      this.swingIndex = 0;
      return;
    }
    let bestScore = -9;
    let bestIndex = 0;
    for (let i = 0; i < SWINGS.length; i++) {
      const [x, y] = SWINGS[i]!;
      this.swing(trial, x, y);
      if (i && !this.keepsBeeInPicture(trial)) continue;
      const openness = freeDistance(world, pivot, trial, targetDistance) / targetDistance;
      const score = openness - 1.9 * (x * x + y * y) + (i === this.swingIndex ? 0.07 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    this.swingIndex = bestIndex;
  }

  private keepsBeeInPicture(direction: V3) {
    const { shot } = this;
    const depth = -direction.dot(this.forward);
    return !(
      depth < 0.2 ||
      Math.abs(Math.atan(direction.dot(shot.right) / depth)) > 0.72 * shot.halfWidth ||
      Math.abs(Math.atan(direction.dot(shot.up) / depth)) > 0.78 * shot.halfHeight
    );
  }

  /**
   * Free distance a moment later: if movement and turning are about to block the line, the camera begins to come
   * closer now and does not jump in a single frame.
   */
  private clearDistanceSoon(body: Body, world: World) {
    const { shot } = this;
    const { pivot } = shot;
    if (shot.isFresh || shot.clearDistance < this.distance) return FAR_AWAY;
    const seconds = Math.min(0.22, (2.5 * shot.size) / (shot.speed + 0.1));
    const x = pivot.x + body.vx * seconds;
    const y = pivot.y + body.vy * seconds;
    const z = pivot.z + body.vz * seconds;
    if (world.nearest(x, y, z, hit, Surface.flower).d <= 0.15) return FAR_AWAY;
    const direction = this.trial
      .copy(shot.direction)
      .addScaled(shot.right, clamp(shot.yawRate, -4, 4) * 0.2)
      .addScaled(shot.up, -clamp(shot.pitchRate, -4, 4) * 0.2)
      .normalize();
    return freeDistance(world, this.soonPivot.set(x, y, z), direction, this.distance);
  }

  /** Comes closer quickly but smoothly, unless the camera would be inside something. Moves away again without hurry. */
  private adjustDistance(world: World, clearSoon: number) {
    const { dt, pivot, clearDistance, wantedDistance, direction, isFresh } = this.shot;
    if (isFresh) this.distance = clearDistance;
    else if (clearDistance < this.distance) {
      this.holdTime = HOLD_SECONDS;
      this.distance += (clearDistance - this.distance) * damp(26, dt);
      // the camera must not be inside something: it comes just as close as it has to
      for (let i = 0; i < MAX_STEPS_OUT && this.distance > clearDistance; i++) {
        const x = pivot.x + direction.x * this.distance;
        const y = pivot.y + direction.y * this.distance;
        const z = pivot.z + direction.z * this.distance;
        world.nearest(x, y, z, hit, Surface.flower);
        const missing = CAMERA_RADIUS * 0.4 - hit.d;
        if (missing <= 0) break;
        this.distance =
          i === MAX_STEPS_OUT - 1 ? clearDistance : Math.max(clearDistance, this.distance - missing - 0.03);
      }
    } else if (clearSoon < this.distance - 0.05) {
      this.holdTime = HOLD_SECONDS;
      this.distance += (clearSoon - this.distance) * damp(5.5, dt);
    } else {
      this.holdTime -= dt;
      const rate = this.distance < wantedDistance * 0.75 ? 3 : 6;
      if (this.holdTime < 0) this.distance += (clearDistance - this.distance) * damp(rate, dt);
    }
  }
}

/**
 * Free distance from the bee towards the camera. The line starts thin at the bee: in a narrow place the wall
 * beside it is no obstacle. Flowers fade out of the line of sight by themselves.
 */
export function freeDistance(world: World, origin: V3, direction: V3, max: number) {
  let distance = 0;
  for (let i = 0; i < 36 && distance < max; i++) {
    const x = origin.x + direction.x * distance;
    const y = origin.y + direction.y * distance;
    const z = origin.z + direction.z * distance;
    world.nearest(x, y, z, hit, Surface.flower);
    const radius = Math.min(CAMERA_RADIUS, 0.05 + distance * 0.3);
    const free = Math.min(hit.d, y - world.water(x, z) + 0.3) - radius;
    if (free < 0.015) return distance;
    distance += clamp(free * 0.77, 0.02, 7);
  }
  return Math.min(distance, max);
}
