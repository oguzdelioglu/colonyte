// Values that the steps of the camera hand to each other. They belong to the current frame.

import { V3 } from '../engine/math.ts';

export class Shot {
  dt = 0;
  /** Size of the body, 1 for a bee. */
  size = 1;
  speed = 0;
  /** 0 outside, 1 in the hive or the nest. */
  inside = 0;
  aspect = 1;
  /** How much taller than wide the screen is, 0..1. */
  tallness = 0;
  /** In the air, or carried as if in the air: there is no surface under the bee. */
  isFlying = false;
  isInCell = false;
  isLying = false;
  isOnFlower = false;
  /** The camera starts anew, without a transition. */
  isFresh = false;
  readonly position = new V3();
  /** 0 flying, 1 walking, smoothed. */
  walking = 0;
  /** 0 outside, 1 in a cell, smoothed. */
  inCell = 0;
  /** 1 on an upright wall inside the hive or the nest, smoothed. */
  atWall = 0;
  /** Horizontal part of the surface normal: 0 on level ground, 1 on a wall. */
  steepness = 0;
  /** Compass direction of the surface normal. */
  normalYaw = 0;
  /** Half the field of view. */
  halfHeight = 0;
  halfWidth = 0;
  /** Right and up in the picture. */
  readonly right = new V3(1, 0, 0);
  readonly up = new V3();
  /** Lowest elevation of the camera above the surface. */
  minElevation = 0;
  /** Extra elevation needed to stay above the surface. */
  lift = 0;
  /** Direction from the bee to the camera, without the tilt. */
  readonly backward = new V3();
  tilt = 0;
  shoulder = 0;
  wantedDistance = 0;
  /** Wanted distance, smoothed. */
  targetDistance = 6;
  /** The bee, a little behind its real place. */
  readonly followed = new V3();
  /** The point the camera turns around. */
  readonly pivot = new V3();
  /** Direction from the pivot to the camera, and how far it is free. */
  readonly direction = new V3();
  clearDistance = 0;
  /** Smoothed speed at which the view turns (rad/s). */
  yawRate = 0;
  pitchRate = 0;
}
