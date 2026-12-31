// Whoever clings to a hornet or hangs in its jaws is drawn relative to the drawn hornet. News about the two arrives at
// different times, and the player is shown ahead of all others: without this they would drift apart in every fast turn.
import { Mode } from '../../../shared/actions.ts';
import { type Frame, placeInJaws, placeOnHornet } from '../../../shared/carrying.ts';
import type { Animator } from '../bee/animator.ts';
import { smooth } from '../engine/math.ts';

export type Moving = Frame & { vx: number; vy: number; vz: number; mode: number };

/** What a body hangs on. */
export interface Link {
  mode: number;
  carrier: number;
  seat: number;
}
export interface Carrier {
  /** Place and direction of the carrier in this frame. */
  state: Moving;
  /** Knows how the body leans and sways, or null as long as it was never drawn. */
  anim: Animator | null;
  /** Where a blow has pushed the drawn body. */
  push: { x: number; y: number; z: number } | null;
}

/** Holding on and letting go: the body glides to its new place in this time (s). */
const GLIDE_SECONDS = 0.18;
/** A longer way is a jump and not a grip (cm). */
const LONGEST_GLIDE = 6;

const newFrame = (): Frame => ({ x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, hx: 0, hy: 0, hz: -1 });
const drawn = newFrame();

/** Whether the body moves with a carrier. In a web there is none. */
export const isCarried = ({ mode, carrier }: Link) => carrier > 0 && (mode === Mode.cling || mode === Mode.held);

export class Ride {
  /** The carrier in the last frame, 0 without one. */
  private carrierId = 0;
  /** Seconds since the last change of the carrier. */
  private age = GLIDE_SECONDS;
  /** What is drawn, and where that was at the last change, relative to the new place. */
  private readonly last = newFrame();
  private readonly start = newFrame();
  private isKnown = false;

  /** Moves the drawn body. `find` returns the carrier when it is in sight. */
  update(body: Moving, link: Link, find: (id: number) => Carrier | null, dt: number) {
    const carrier = isCarried(link) ? find(link.carrier) : null;
    if (carrier) attach(body, link, carrier);
    const id = carrier ? link.carrier : 0;
    if (id !== this.carrierId) this.change(body, id);
    this.age += dt;
    if (this.age < GLIDE_SECONDS) this.glide(body, smooth(0, 1, this.age / GLIDE_SECONDS));
    copyFrame(this.last, body);
    this.isKnown = true;
  }

  /** Once more in the same frame, as soon as the carrier has moved its body: it leans a little differently now. */
  settle(body: Moving, link: Link, find: (id: number) => Carrier | null) {
    const carrier = this.carrierId === link.carrier && this.age >= GLIDE_SECONDS ? find(link.carrier) : null;
    if (!carrier) return;
    attach(body, link, carrier);
    copyFrame(this.last, body);
  }

  private change(body: Moving, id: number) {
    this.carrierId = id;
    const { last, start } = this;
    copyFrame(start, last);
    start.x -= body.x;
    start.y -= body.y;
    start.z -= body.z;
    const isNear = this.isKnown && Math.hypot(start.x, start.y, start.z) < LONGEST_GLIDE;
    this.age = isNear ? 0 : GLIDE_SECONDS;
  }

  private glide(body: Moving, share: number) {
    const { start } = this;
    const rest = 1 - share;
    body.x += start.x * rest;
    body.y += start.y * rest;
    body.z += start.z * rest;
    [body.nx, body.ny, body.nz] = between(start.nx, start.ny, start.nz, body.nx, body.ny, body.nz, share);
    [body.hx, body.hy, body.hz] = between(start.hx, start.hy, start.hz, body.hx, body.hy, body.hz, share);
  }
}

function attach(body: Moving, { mode, seat }: Link, { state, anim, push }: Carrier) {
  copyFrame(drawn, state);
  if (mode === Mode.cling) {
    anim?.lean(drawn);
    placeOnHornet(body, drawn, seat);
  } else placeInJaws(body, drawn, state.mode);
  if (push) {
    body.x += push.x;
    body.y += push.y;
    body.z += push.z;
  }
  body.vx = state.vx;
  body.vy = state.vy;
  body.vz = state.vz;
  body.mode = mode;
}

function copyFrame(to: Frame, { x, y, z, nx, ny, nz, hx, hy, hz }: Frame) {
  to.x = x;
  to.y = y;
  to.z = z;
  to.nx = nx;
  to.ny = ny;
  to.nz = nz;
  to.hx = hx;
  to.hy = hy;
  to.hz = hz;
}

/** A direction between two others. Opposite ones have nothing in between: then the second one counts. */
function between(ax: number, ay: number, az: number, bx: number, by: number, bz: number, share: number) {
  const x = ax + (bx - ax) * share;
  const y = ay + (by - ay) * share;
  const z = az + (bz - az) * share;
  const length = Math.hypot(x, y, z);
  return length < 0.05 ? ([bx, by, bz] as const) : ([x / length, y / length, z / length] as const);
}
