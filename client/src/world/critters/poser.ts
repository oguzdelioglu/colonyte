// Tools for the poses of the animals: place of the body, bones, walking legs.
import { Act, Mode } from '../../../../shared/actions.ts';
import { clamp, TAU } from '../../../../shared/rng.ts';
import { type Quat, qAxis, qMul } from '../../engine/math.ts';
import type { Camera } from '../../engine/pipeline.ts';
import type { Leg, Point, Rig } from '../critter-mesh/types.ts';
import type { Beast, CritterIn } from './beast.ts';
import { BONE_FLOATS, type BoneMatrices, IDENTITY, setBone, setProduct, setRod } from './matrix.ts';

/** Rotations around the axes of the body: x forwards, y up, z to the right. */
export const rollBy = (angle: number): Quat => qAxis(1, 0, 0, angle);
export const yawBy = (angle: number): Quat => qAxis(0, 1, 0, angle);
export const pitchBy = (angle: number): Quat => qAxis(0, 0, 1, angle);
export const combine = (first: Quat, second: Quat): Quat => qMul(first, second);

/** Shortest way from the angle `from` to `to`. */
export function angleBetween(from: number, to: number): number {
  const difference = to - from;
  return difference - Math.round(difference / TAU) * TAU;
}

/** How the legs of an animal walk. Lengths are in units of its body, `reach` and `stride` in lengths of a leg. */
export interface WalkStyle {
  /** height of the feet */
  footHeight: number;
  /** distance of the feet from the hip */
  reach: number;
  /** angle of the thigh above the horizontal */
  kneeAngle: number;
  /** 0 standing … 1 walking */
  walking: number;
  isDead: boolean;
  stride: number;
  /** phase of a leg. side: 1 right, -1 left */
  phase: (leg: number, side: number) => number;
  /** how far a leg is raised, to threaten or to grab */
  raise?: (leg: number) => number;
  /** changes the direction of a leg */
  aim?: (leg: number, direction: number) => number;
}

/** How an animal hangs in the air: so far above its place (cm), nose up (radians), and how far it leans into a curve. */
export interface Flight {
  lift: number;
  pitch: number;
  lean: number;
}

/** It leans by no more than this (radians). */
const MAX_BANK = 0.8;

/** Keeps the rods of the legs from turning around their own axis when they are exactly vertical. */
const LEG_UP: Point = [0, 1, 0.001];

/** Builds the pose of one animal after the other. */
export class Poser {
  /** time in seconds */
  time = 0;
  dt = 0;
  beast!: Beast;
  state!: CritterIn;
  private cam!: Camera;
  private rig!: Rig;
  private readonly root: BoneMatrices = new Float32Array(BONE_FLOATS);
  /** matrix for short use */
  readonly scratch: BoneMatrices = new Float32Array(BONE_FLOATS);

  start(beast: Beast, state: CritterIn, rig: Rig, cam: Camera, dt: number) {
    this.beast = beast;
    this.state = state;
    this.rig = rig;
    this.cam = cam;
    this.dt = dt;
  }

  get cameraPosition() {
    return this.cam.pos;
  }

  get isDead() {
    return this.state.mode === Mode.dead;
  }

  /** Dead or lying on its back. */
  get isDown() {
    return this.state.mode === Mode.dead || this.state.mode === Mode.down;
  }

  /** Speed in all three directions. */
  get speed() {
    return Math.hypot(this.state.vx, this.state.vy, this.state.vz);
  }

  /** Swinging between -1 and 1, different for every animal. */
  swing(frequency: number): number {
    return Math.sin(this.time * frequency + this.beast.seed);
  }

  /** Step of a movement that approaches its goal exponentially. */
  easing(rate: number): number {
    return 1 - Math.exp(-this.dt * rate);
  }

  /** Follows whether the animal is on guard: 0 at ease … 1 ready to strike. */
  updateGuard(rate: number): number {
    const { beast, state } = this;
    beast.guard += ((state.act === Act.guard ? 1 : 0) - beast.guard) * this.easing(rate);
    return beast.guard;
  }

  /** Forwards and back again during a bite: 0 … 1 … 0. */
  strike(seconds: number): number {
    if (this.state.act !== Act.bite) return 0;
    return Math.sin(Math.PI * clamp(this.state.actionTime / seconds) ** 0.6);
  }

  setPlace(x: number, y: number, z: number, radius: number) {
    const { beast } = this;
    beast.x = x;
    beast.y = y;
    beast.z = z;
    beast.radius = radius;
  }

  /** Matrix of the whole body: x points forwards, y along `up`, z to the right. */
  placeBody(x: number, y: number, z: number, forward: ArrayLike<number>, up: ArrayLike<number>, scale: number) {
    const [upX, upY, upZ] = up as Point;
    const [forwardX, forwardY, forwardZ] = forward as Point;
    // the part of the direction that is at a right angle to `up`
    const rise = forwardX * upX + forwardY * upY + forwardZ * upZ;
    let aheadX = forwardX - upX * rise;
    let aheadY = forwardY - upY * rise;
    let aheadZ = forwardZ - upZ * rise;
    const length = Math.hypot(aheadX, aheadY, aheadZ) || 1;
    aheadX /= length;
    aheadY /= length;
    aheadZ /= length;
    const rightX = aheadY * upZ - aheadZ * upY;
    const rightY = aheadZ * upX - aheadX * upZ;
    const rightZ = aheadX * upY - aheadY * upX;
    const eye = this.cam.pos;
    const out = this.root;
    out[0] = aheadX * scale;
    out[1] = upX * scale;
    out[2] = rightX * scale;
    out[3] = x - eye.x;
    out[4] = aheadY * scale;
    out[5] = upY * scale;
    out[6] = rightY * scale;
    out[7] = y - eye.y;
    out[8] = aheadZ * scale;
    out[9] = upZ * scale;
    out[10] = rightZ * scale;
    out[11] = z - eye.z;
    return out;
  }

  /** Body of an animal that stands on a surface; it lies on its back when it is dead. lift: distance from the surface. */
  stand(scale: number, radius: number, lift = 0) {
    const { state } = this;
    const { nx, ny, nz } = state;
    const side = this.isDown ? -1 : 1;
    this.setPlace(state.x, state.y, state.z, radius);
    return this.placeBody(
      state.x + nx * lift,
      state.y + ny * lift,
      state.z + nz * lift,
      [state.hx, state.hy, state.hz],
      [nx * side, ny * side, nz * side],
      scale,
    );
  }

  /** Body of an animal that flies. It looks where it goes, and leans into the curves. */
  flyLevel(scale: number, radius: number, { lift, pitch, lean }: Flight) {
    const { beast, state, dt } = this;
    const yaw = Math.atan2(state.hz, state.hx);
    const turn = angleBetween(beast.yaw, yaw);
    beast.yaw = yaw;
    if (dt > 0) beast.bank += (clamp((turn / dt) * lean, -MAX_BANK, MAX_BANK) - beast.bank) * this.easing(6);
    const bankSin = Math.sin(beast.bank);
    this.setPlace(state.x, state.y, state.z, radius);
    return this.placeBody(
      state.x,
      state.y + lift,
      state.z,
      [state.hx * Math.cos(pitch), Math.sin(pitch), state.hz * Math.cos(pitch)],
      [-state.hz * bankSin, Math.cos(beast.bank), state.hx * bankSin],
      scale,
    );
  }

  matrixOf(bone: number): BoneMatrices {
    return this.beast.bones[bone]!;
  }

  /** Sets a bone relative to `parent`: turned and scaled around its pivot, then moved by `shift`. Returns its matrix. */
  bone(
    bone: number,
    parent: BoneMatrices,
    turn: Quat = IDENTITY,
    scale = 1,
    shift: Point | null = null,
    pivot: Point = this.rig.pivot[bone]!,
  ) {
    const matrix = this.matrixOf(bone);
    setBone(matrix, parent, pivot, turn, scale, shift);
    return matrix;
  }

  /** Sets a bone as a rod between two points in the space of `parent`. */
  rod(bone: number, parent: BoneMatrices, from: Point, to: Point, up: Point) {
    setRod(this.scratch, from, to, up);
    setProduct(this.matrixOf(bone), parent, this.scratch);
  }

  /** Shrinks bones to nothing, so that their part of the mesh is invisible. */
  hideBones(first: number, count: number) {
    this.beast.matrices.fill(0, first * BONE_FLOATS, (first + count) * BONE_FLOATS);
  }

  /** Walking legs with three bones each. The feet are placed first, then the joints between hip and foot. */
  walk(body: BoneMatrices, legs: Leg[], firstBone: number, style: WalkStyle) {
    legs.forEach((leg, index) => {
      const joints = this.legJoints(leg, index, style);
      for (let segment = 0; segment < 3; segment++)
        this.rod(firstBone + index * 3 + segment, body, joints[segment]!, joints[segment + 1]!, LEG_UP);
    });
  }

  private footPosition(leg: Leg, index: number, style: WalkStyle, legLength: number, raised: number): Point {
    const [hipX, , hipZ] = leg.hip;
    const reach = legLength * (style.isDead ? 0.34 : style.reach);
    const phase = style.phase(index, Math.sign(hipZ));
    const restDirection = leg.dir + 0.04 * Math.sin(this.time * 1.3 + index * 2 + this.beast.seed);
    const direction = style.aim ? style.aim(index, restDirection) : restDirection;
    const step = Math.max(0, Math.sin(phase)) * 0.11 * legLength * style.walking;
    return [
      hipX + Math.cos(direction) * reach + style.stride * legLength * Math.cos(phase) * style.walking,
      (style.isDead ? legLength * 0.23 : style.footHeight) + step + raised,
      hipZ + Math.sin(direction) * reach,
    ];
  }

  /** Hip, knee, ankle and foot (inverse kinematics). The whole leg lies in one vertical plane. */
  private legJoints(leg: Leg, index: number, style: WalkStyle): [Point, Point, Point, Point] {
    const [thigh, shin, foot] = leg.len;
    const [hipX, hipY, hipZ] = leg.hip;
    const legLength = thigh + shin + foot;
    const raised = style.raise?.(index) ?? 0;
    const footPoint = this.footPosition(leg, index, style, legLength, raised);
    const [footX, footY, footZ] = footPoint;
    // direction of the plane of the leg
    const dx = footX - hipX;
    const dz = footZ - hipZ;
    const horizontal = Math.hypot(dx, dz) || 1;
    const outX = dx / horizontal;
    const outZ = dz / horizontal;
    const thighAngle = style.isDead ? 1.25 : style.kneeAngle + (raised / legLength) * 0.6;
    const kneeX = hipX + outX * thigh * Math.cos(thighAngle);
    const kneeY = hipY + thigh * Math.sin(thighAngle);
    const kneeZ = hipZ + outZ * thigh * Math.cos(thighAngle);
    // triangle of knee, ankle and foot: the law of cosines gives the angle at the knee
    const out = (footX - kneeX) * outX + (footZ - kneeZ) * outZ;
    const rise = footY - kneeY;
    const distance = clamp(Math.hypot(out, rise), 0.1 * legLength, (shin + foot) * 0.995);
    const cosine = (shin * shin + distance * distance - foot * foot) / (2 * shin * distance);
    const shinAngle = Math.atan2(rise, out) + Math.acos(clamp(cosine, -1, 1));
    const ankle: Point = [
      kneeX + outX * shin * Math.cos(shinAngle),
      kneeY + shin * Math.sin(shinAngle),
      kneeZ + outZ * shin * Math.cos(shinAngle),
    ];
    return [leg.hip, [kneeX, kneeY, kneeZ], ankle, footPoint];
  }
}
