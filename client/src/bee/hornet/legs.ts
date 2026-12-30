// Legs of the hornet: long, thin and red; tibia and tarsus are yellowish.
import { limb } from '../../engine/geo.ts';
import { V3 } from '../../engine/math.ts';
import { addClaws, addShaft, addTarsus, combAlong, type Leg, placeLeg, type Radii } from '../parts/leg.ts';
import { type Point, SIDES, type Side } from '../parts/shape.ts';
import { BONE, legBone } from '../rig.ts';
import { BLACK, DARK_RUST, type HornetBody, RUST, RUST_HAIRS } from './body.ts';

interface LegPlan {
  /** position of the hip along the body */
  hipX: number;
  joints: readonly Point[];
  size: number;
}

/** Front, middle and hind leg. */
const LEG_PLANS: LegPlan[] = [
  {
    hipX: -0.36,
    joints: [
      [0, 0, 0],
      [-0.12, -0.22, 0.12],
      [-0.38, -0.36, 0.24],
      [-0.3, -0.72, 0.24],
      [-0.18, -0.94, 0.2],
      [-0.04, -1.1, 0.18],
    ],
    size: 0.95,
  },
  {
    hipX: -0.02,
    joints: [
      [0, 0, 0],
      [0.02, -0.24, 0.16],
      [-0.1, -0.5, 0.42],
      [0.16, -0.9, 0.44],
      [0.36, -1.14, 0.4],
      [0.56, -1.3, 0.36],
    ],
    size: 0.98,
  },
  {
    hipX: 0.3,
    joints: [
      [0, 0, 0],
      [0.13, -0.22, 0.16],
      [0.44, -0.34, 0.44],
      [0.86, -0.78, 0.52],
      [1.18, -1.1, 0.5],
      [1.46, -1.3, 0.46],
    ],
    size: 1.05,
  },
];
const HIND = 2;

/** Thickness and colour of coxa, femur, tibia and basitarsus. */
const SHAFT_RADII: Radii[] = [
  [0.075, 0.08, 0.05],
  [0.045, 0.062, 0.036],
  [0.032, 0.044, 0.036],
  [0.032, 0.028, 0.022],
];
const SHAFT_COLORS = [DARK_RUST, 0x5c1d0b, 0x9a4a14, 0xb8701c];
const TIBIA = 2;

export function addLegs(body: HornetBody) {
  SIDES.forEach((side, sideIndex) => {
    LEG_PLANS.forEach((plan, i) => {
      const leg = addLeg(body, sideIndex * LEG_PLANS.length + i, side, plan);
      if (i === HIND) placePollenBone(body, leg);
    });
  });
}

function addLeg(body: HornetBody, index: number, side: Side, { hipX, joints, size }: LegPlan): Leg {
  const { B, materials } = body;
  const leg = placeLeg(B, index, side, new V3(hipX, -0.35, side * 0.24), joints, size);
  addShafts(body, leg);
  const end = addTarsus(B, leg, {
    material: materials.leg,
    color: 0xc07c20,
    radii: [0.015, 0.022, 0.02],
    sink: 0.01,
  });
  addClaws(B, leg, end, {
    material: materials.leg,
    color: BLACK,
    thickness: 0.012,
    middle: [0.12, 0.03],
    tip: [0.16, 0.035],
    drop: 0.05,
  });
  return leg;
}

function addShafts(body: HornetBody, leg: Leg) {
  const { B, materials } = body;
  const { seg, pick } = B;
  for (let part = 0; part < SHAFT_RADII.length; part++) {
    const geo = addShaft(B, leg, part, {
      material: materials.leg,
      color: SHAFT_COLORS[part]!,
      radii: SHAFT_RADII[part]!,
      lift: part === 1 ? 0.035 : 0.012,
      segments: [seg(46, 5), seg(18, 6)],
      flat: 0.88,
    });
    B.hairs(geo, 110, leg.hip, legBone(leg.index, part), () => ({
      l: 0.04,
      w: 0.0014,
      c: pick(RUST_HAIRS),
      comb: combAlong(leg, part),
      j: 0.3,
    }));
    if (part === TIBIA) addSpurs(body, leg);
  }
}

/** Two thorns at the end of the tibia. */
function addSpurs({ B, materials }: HornetBody, leg: Leg) {
  const root = leg.joints[TIBIA + 1]!;
  for (const aside of [1, -1]) {
    const geo = limb(
      [
        root.clone(),
        new V3(root.x + 0.03, root.y - 0.06, root.z + aside * 0.03),
        new V3(root.x + 0.05, root.y - 0.12, root.z + aside * 0.04),
      ],
      (t) => 0.012 * (1 - t) + 0.001,
      B.seg(10, 3),
      B.seg(8, 4),
    );
    B.color(geo, (_, color) => color.set(RUST));
    B.add(geo, materials.leg, legBone(leg.index, TIBIA), leg.hip, true);
  }
}

/** A hornet carries no pollen, but the skeleton has the bone. */
function placePollenBone({ B }: HornetBody, { joints, hip, side }: Leg) {
  const center = joints[TIBIA]!.clone().lerp(joints[TIBIA + 1]!, 0.6);
  B.pivot(side > 0 ? BONE.pollenL : BONE.pollenR, hip.x + center.x, hip.y + center.y, hip.z + center.z);
}
