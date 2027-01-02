// State of an animal between two frames.
import { TAU } from '../../../../shared/rng.ts';
import { BONE_FLOATS, type BoneMatrices, boneMatrix, MAX_BONES } from './matrix.ts';

export interface Place {
  x: number;
  y: number;
  z: number;
}

/** What the game says about an animal in this frame. */
export interface CritterIn {
  id: number;
  kind: number;
  /** species of the flower on which it sits; some animals take its colour */
  speed?: number;
  /** rim light: r, g, b, strength */
  glow?: number[];
  /** how many times longer than its mesh it is, for what two pull at */
  stretch?: number;
  /** 0..1, flashes when the animal was hit */
  hurt?: number;
  /** position */
  x: number;
  y: number;
  z: number;
  /** velocity */
  vx: number;
  vy: number;
  vz: number;
  /** normal of the surface on which it stands */
  nx: number;
  ny: number;
  nz: number;
  /** direction in which it looks */
  hx: number;
  hy: number;
  hz: number;
  /** `Mode` and `Act` of the shared code */
  mode: number;
  act: number;
  /** seconds since the action began */
  actionTime: number;
}

/** An animal as it is drawn. */
export interface Beast {
  kind: number;
  matrices: BoneMatrices;
  /** the matrix of every bone, as a view into `matrices` */
  bones: BoneMatrices[];
  x: number;
  y: number;
  z: number;
  radius: number;
  /** phase of the wing beat */
  wingPhase: number;
  /** phase of the steps; grows with the distance covered */
  gait: number;
  yaw: number;
  /** how far it leans into a curve */
  bank: number;
  /** progress of the jump of a frog, 0..1 */
  jump: number;
  /** start and end of the jump */
  jumpFrom: Place;
  jumpTo: Place;
  /** number of the last frame in which the game reported it */
  lastFrame: number;
  /** 0 at ease … 1 on guard */
  guard: number;
  /** gives every animal movements of its own */
  seed: number;
  /** colour and its share */
  tint: number[];
  glow: number[];
}

export function createBeast(state: CritterIn): Beast {
  const { x, y, z } = state;
  const matrices = new Float32Array(MAX_BONES * BONE_FLOATS);
  return {
    kind: state.kind,
    matrices,
    bones: Array.from({ length: MAX_BONES }, (_, bone) => boneMatrix(matrices, bone)),
    x,
    y,
    z,
    radius: 4,
    wingPhase: (state.id * 2.4) % TAU,
    gait: 0,
    yaw: 0,
    bank: 0,
    jump: 1,
    jumpFrom: { x, y, z },
    jumpTo: { x, y, z },
    lastFrame: 0,
    guard: 0,
    seed: state.id * 1.7,
    tint: [1, 1, 1, 0],
    glow: [0, 0, 0, 0],
  };
}
