import { Act } from '../../../../../shared/actions.ts';
import { clamp, lerp } from '../../../../../shared/rng.ts';
import { FrogBone } from '../../critter-mesh/frog.ts';
import { SIDES } from '../../critter-mesh/helpers.ts';
import type { Point } from '../../critter-mesh/types.ts';
import type { Place } from '../beast.ts';
import { type BoneMatrices, setRod } from '../matrix.ts';
import { combine, type Poser, pitchBy, rollBy, yawBy } from '../poser.ts';

const SCALE = 1.25;

/** Duration of a jump and of a stroke of the tongue in seconds. */
const JUMP_TIME = 0.62;
const TONGUE_TIME = 0.26;

/** The server moves a frog at once; from this distance on it is shown as a jump. */
const JUMP_DISTANCE = 3;

const TONGUE_REACH = 18;
/** Length of the tongue in the mesh. */
const TONGUE_LENGTH = 0.72;
/** Root of the tongue in the space of the head, and the x at which its two parts begin in the mesh. */
const MOUTH_X = 1.72;
const MOUTH_Y = 1.42;
const TONGUE_X = 1.7;
const TONGUE_TIP_X = 2.5;

const TONGUE_UP: Point = [0, 1, 0.01];

const setPoint = (point: Place, { x, y, z }: Place) => {
  point.x = x;
  point.y = y;
  point.z = z;
};

/** Moves the frog along the arc of its jump. */
function updateJump(p: Poser): { inAir: number; distance: number } {
  const { beast, state } = p;
  const { jumpFrom: from, jumpTo: to } = beast;
  if (Math.hypot(state.x - to.x, state.z - to.z) > JUMP_DISTANCE) {
    setPoint(from, to);
    beast.jump = 0;
  }
  setPoint(to, state);
  beast.jump = Math.min(1, beast.jump + p.dt / JUMP_TIME);
  const t = beast.jump;
  const inAir = Math.sin(Math.PI * t) * (t < 1 ? 1 : 0);
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const height = inAir * Math.min(40, distance * 0.32);
  p.setPlace(lerp(from.x, to.x, t), lerp(from.y, to.y, t) + height, lerp(from.z, to.z, t), 4);
  return { inAir, distance };
}

/** Direction of the body; in a jump it points along the arc. */
function direction(p: Poser, jumpDistance: number): Point {
  const { jump, jumpFrom: from, jumpTo: to } = p.beast;
  if (jump >= 1 || jumpDistance <= 1) return [p.state.hx, 0, p.state.hz];
  return [(to.x - from.x) / jumpDistance, 0.5 * Math.cos(Math.PI * jump), (to.z - from.z) / jumpDistance];
}

/** How far the tongue is out: 0 … 1 … 0. */
function tongueStroke(p: Poser): number {
  const t = p.state.act === Act.bite ? clamp(p.state.actionTime / TONGUE_TIME) : 1;
  return t < 1 ? Math.sin(Math.PI * t ** 0.7) : 0;
}

/** prey: where the tongue goes. */
export function poseFrog(p: Poser, prey: Place | null) {
  const { beast } = p;
  const { inAir, distance } = updateJump(p);
  const forward = direction(p, distance);
  const up: Point = beast.jump < 1 ? [-forward[0] * forward[1], 1, -forward[2] * forward[1]] : [0, 1, 0];
  const upLength = Math.hypot(...up);
  const guard = p.updateGuard(6);
  const stroke = tongueStroke(p);
  const root = p.placeBody(
    beast.x + forward[0] * stroke * 0.8,
    beast.y + 0.25 + stroke * 0.35,
    beast.z + forward[2] * stroke * 0.8,
    forward,
    [up[0] / upLength, up[1] / upLength, up[2] / upLength],
    SCALE,
  );

  const breath = p.swing(1.9);
  const throat = p.swing(11) * (0.5 + 0.5 * p.swing(0.8));
  const body = p.bone(FrogBone.body, root, pitchBy(0.1 * guard + 0.12 * stroke), 1 + 0.012 * breath);
  const head = p.bone(FrogBone.head, body, pitchBy(0.1 * guard + 0.28 * stroke));
  p.bone(FrogBone.jaw, head, pitchBy(-0.75 * stroke), 1 + 0.05 * throat, [0, -0.04 * throat, 0]);
  poseLegs(p, body, inAir, guard, stroke, breath);
  if (stroke > 0.02) poseTongue(p, head, forward, stroke, prey);
  else p.hideBones(FrogBone.tongue, 2);
}

function poseLegs(p: Poser, body: BoneMatrices, inAir: number, guard: number, stroke: number, breath: number) {
  const stretch = 2.05 * inAir + 0.35 * stroke;
  SIDES.forEach((side, index) => {
    const armTurn = combine(pitchBy(0.9 * inAir - 0.12 * guard), rollBy(side * 0.05 * breath));
    const upperArm = p.bone(FrogBone.upperArm + index, body, armTurn);
    p.bone(FrogBone.hand + index, upperArm, pitchBy(0.2 * inAir));
    const thighTurn = combine(pitchBy(-stretch * 0.95), yawBy(side * stretch * 0.32));
    const thigh = p.bone(FrogBone.thigh + index, body, thighTurn);
    p.bone(FrogBone.shin + index, thigh, pitchBy(stretch * 1.35));
  });
}

/** The tongue shoots from the mouth to the prey. */
function poseTongue(p: Poser, head: BoneMatrices, forward: Point, stroke: number, prey: Place | null) {
  const mouthAt = (row: number) => head[row]! * MOUTH_X + head[row + 1]! * MOUTH_Y + head[row + 3]!;
  const mouth: Point = [mouthAt(0), mouthAt(4), mouthAt(8)];
  let target: Point = [mouth[0] + forward[0] * 12, mouth[1] + 1, mouth[2] + forward[2] * 12];
  if (prey) {
    const eye = p.cameraPosition;
    target = [prey.x - eye.x, prey.y - eye.y, prey.z - eye.z];
  }
  const dx = target[0] - mouth[0];
  const dy = target[1] - mouth[1];
  const dz = target[2] - mouth[2];
  const distance = Math.hypot(dx, dy, dz);
  const length = Math.min(TONGUE_REACH, distance) * stroke;
  const directionX = dx / (distance || 1);
  const directionY = dy / (distance || 1);
  const directionZ = dz / (distance || 1);
  const pointAt = (along: number): Point => [
    mouth[0] + directionX * along,
    mouth[1] + directionY * along,
    mouth[2] + directionZ * along,
  ];
  setRod(p.scratch, mouth, target, TONGUE_UP, length / TONGUE_LENGTH, SCALE);
  setOffsetMatrix(p.matrixOf(FrogBone.tongue), p.scratch, TONGUE_X);
  setRod(p.scratch, pointAt(length), pointAt(length + 1), TONGUE_UP, SCALE, SCALE);
  setOffsetMatrix(p.matrixOf(FrogBone.tongueTip), p.scratch, TONGUE_TIP_X);
}

/** Copies `rod`, so that the point (x, MOUTH_Y, 0) of the mesh lies at the start of the rod. */
function setOffsetMatrix(out: BoneMatrices, rod: BoneMatrices, x: number) {
  for (let row = 0; row < 12; row += 4) {
    out[row] = rod[row]!;
    out[row + 1] = rod[row + 1]!;
    out[row + 2] = rod[row + 2]!;
    out[row + 3] = rod[row + 3]! - rod[row]! * x - rod[row + 1]! * MOUTH_Y;
  }
}
