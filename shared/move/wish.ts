// The wish to move: from the stick and the camera to a direction in the world.
import { Mode } from '../actions.ts';
import type { Body, MoveInput } from './body.ts';

/** Wanted direction, at most of length 1. */
export interface Wish {
  x: number;
  y: number;
  z: number;
  /** Length of the input before it was limited. */
  strength: number;
}

/** Copies the wish of the input and limits its length to 1. */
export function readWish(input: MoveInput, out: Wish) {
  out.x = input.wx;
  out.y = input.wy;
  out.z = input.wz;
  out.strength = Math.sqrt(out.x * out.x + out.y * out.y + out.z * out.z);
  if (out.strength > 1) {
    out.x /= out.strength;
    out.y /= out.strength;
    out.z /= out.strength;
  }
}

/** Turns the input of the stick into a direction in the world, relative to the camera (for the client and the bots). */
export function wishFrom(
  body: Body,
  forward: number,
  right: number,
  up: number,
  yaw: number,
  pitch: number,
  out: number[] = [],
): number[] {
  if (body.mode === Mode.fly) wishInAir(forward, right, up, yaw, pitch, out);
  else wishOnSurface(body, forward, right, yaw, pitch, out);
  const length = Math.sqrt(out[0]! * out[0]! + out[1]! * out[1]! + out[2]! * out[2]!);
  if (length > 1) {
    out[0]! /= length;
    out[1]! /= length;
    out[2]! /= length;
  }
  return out;
}

function wishInAir(forward: number, right: number, up: number, yaw: number, pitch: number, out: number[]) {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  out[0] = -sinYaw * cosPitch * forward + cosYaw * right;
  out[1] = Math.sin(pitch) * forward + up;
  out[2] = -cosYaw * cosPitch * forward + -sinYaw * right;
}

/** Forward is the view within the surface. The more the camera looks at the surface, the more its upward direction counts. */
function wishOnSurface(body: Body, forward: number, right: number, yaw: number, pitch: number, out: number[]) {
  const { nx, ny, nz } = body;
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const viewX = -sinYaw * cosPitch;
  const viewY = sinPitch;
  const viewZ = -cosYaw * cosPitch;
  const viewAway = viewX * nx + viewY * ny + viewZ * nz;
  const upX = sinYaw * sinPitch;
  const upY = cosPitch;
  const upZ = cosYaw * sinPitch;
  const upAway = upX * nx + upY * ny + upZ * nz;
  const upShare = Math.max(0, -viewAway);
  let ax = viewX - nx * viewAway + (upX - nx * upAway) * upShare;
  let ay = viewY - ny * viewAway + (upY - ny * upAway) * upShare;
  let az = viewZ - nz * viewAway + (upZ - nz * upAway) * upShare;
  const aheadLength = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
  ax /= aheadLength;
  ay /= aheadLength;
  az /= aheadLength;

  // Right of the camera within the surface.
  const rightX = cosYaw;
  const rightZ = -sinYaw;
  const rightAway = rightX * nx + rightZ * nz;
  let sx = rightX - nx * rightAway;
  let sy = -ny * rightAway;
  let sz = rightZ - nz * rightAway;
  let sideLength = Math.sqrt(sx * sx + sy * sy + sz * sz);
  if (sideLength < 0.2) {
    // The camera looks along the surface from the side: use the direction at a right angle to forward.
    sx = ay * nz - az * ny;
    sy = az * nx - ax * nz;
    sz = ax * ny - ay * nx;
    sideLength = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
  }
  sx /= sideLength;
  sy /= sideLength;
  sz /= sideLength;
  out[0] = ax * forward + sx * right;
  out[1] = ay * forward + sy * right;
  out[2] = az * forward + sz * right;
}
