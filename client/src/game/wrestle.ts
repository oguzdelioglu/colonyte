// Two bees that hold each other are drawn as one pair. The server moves them 15 times a second: here the rotation is
// smoothed, and the opponent is placed opposite the player, so that delays of the network cannot pull them apart.
import { Mode } from '../../../shared/actions.ts';
import { GRAPPLE } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import { damp } from '../engine/math.ts';
import type { MovingSample } from '../net/net.ts';

const TURN_RATE = 14;

export class Wrestle {
  /** The bee that holds the player. */
  opponentId = 0;
  private readonly normal = [0, 1, 0];
  private readonly heading = [0, 0, 1];
  private isGoing = false;

  /** Whether the bee `id` is held by the player `body`. */
  isWith(id: number, body: Body): boolean {
    return id === this.opponentId && body.mode === Mode.grapple;
  }

  /** Smooths the rotation of the drawn player. */
  smooth(body: Body, dt: number) {
    if (body.mode !== Mode.grapple) {
      this.isGoing = false;
      return;
    }
    const share = this.isGoing ? damp(TURN_RATE, dt) : 1;
    this.isGoing = true;
    follow(this.normal, body.nx, body.ny, body.nz, share);
    follow(this.heading, body.hx, body.hy, body.hz, share);
    [body.nx, body.ny, body.nz] = this.normal as [number, number, number];
    [body.hx, body.hy, body.hz] = this.heading as [number, number, number];
  }

  /** Places the opponent belly to belly with the player. */
  placeOpposite(state: MovingSample, { x, y, z, vx, vy, vz, nx, ny, nz, hx, hy, hz }: Body) {
    const gap = GRAPPLE.gap * 2;
    Object.assign(state, { x: x - nx * gap, y: y - ny * gap, z: z - nz * gap, vx, vy, vz, hx, hy, hz });
    state.nx = -nx;
    state.ny = -ny;
    state.nz = -nz;
    state.mode = Mode.grapple;
  }
}

function follow(direction: number[], x: number, y: number, z: number, share: number) {
  direction[0]! += (x - direction[0]!) * share;
  direction[1]! += (y - direction[1]!) * share;
  direction[2]! += (z - direction[2]!) * share;
  const length = Math.hypot(direction[0]!, direction[1]!, direction[2]!) || 1;
  direction[0]! /= length;
  direction[1]! /= length;
  direction[2]! /= length;
}
