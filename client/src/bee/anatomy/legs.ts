// Legs of the honey bee. The hind legs are wide and flat and carry the pollen baskets.
import { fbm, sphere } from '../../engine/geo.ts';
import { type Color, clamp, V3 } from '../../engine/math.ts';
import { addClaws, addShaft, addTarsus, combAlong, type Leg, placeLeg, type Radii } from '../parts/leg.ts';
import { hex, type Point, SIDES, type Side } from '../parts/shape.ts';
import { BONE, legBone } from '../rig.ts';
import { type BeeBody, DARK, GOLD, PALE } from './body.ts';

interface LegPlan {
  /** position of the hip along the body */
  hipX: number;
  joints: readonly Point[];
  size: number;
  hind?: boolean;
}

/** Front, middle and hind leg. */
const LEG_PLANS: LegPlan[] = [
  {
    hipX: -0.3,
    joints: [
      [0, 0, 0],
      [-0.1, -0.2, 0.1],
      [-0.3, -0.36, 0.18],
      [-0.16, -0.62, 0.16],
      [-0.02, -0.8, 0.13],
      [0.1, -0.93, 0.12],
    ],
    size: 0.85,
  },
  {
    hipX: -0.02,
    joints: [
      [0, 0, 0],
      [0.02, -0.22, 0.14],
      [-0.08, -0.5, 0.3],
      [0.16, -0.8, 0.3],
      [0.34, -1.0, 0.27],
      [0.5, -1.13, 0.25],
    ],
    size: 0.9,
  },
  {
    hipX: 0.24,
    joints: [
      [0, 0, 0],
      [0.12, -0.2, 0.14],
      [0.36, -0.36, 0.32],
      [0.72, -0.72, 0.38],
      [1.0, -1.02, 0.36],
      [1.24, -1.2, 0.34],
    ],
    size: 1.08,
    hind: true,
  },
];

/** Thickness of coxa, femur, tibia and basitarsus. */
const SHAFT_RADII: Radii[] = [
  [0.06, 0.07, 0.045],
  [0.04, 0.058, 0.034],
  [0.03, 0.04, 0.034],
  [0.034, 0.027, 0.022],
];
const HIND_SHAFT_RADII: Radii[] = [
  [0.06, 0.07, 0.045],
  [0.04, 0.058, 0.034],
  [0.03, 0.078, 0.066],
  [0.034, 0.056, 0.022],
];
const SHAFT_COLORS = [0x160b06, 0x160b06, 0x1e0f07, 0x34190a];

export function addLegs(body: BeeBody) {
  SIDES.forEach((side, sideIndex) => {
    LEG_PLANS.forEach((plan, i) => {
      addLeg(body, sideIndex * LEG_PLANS.length + i, side, plan);
    });
  });
}

function addLeg(body: BeeBody, index: number, side: Side, { hipX, joints, size, hind = false }: LegPlan) {
  const { B, materials } = body;
  const leg = placeLeg(B, index, side, new V3(hipX, -0.36, side * 0.24), joints, size);
  addShafts(body, leg, hind);
  const end = addTarsus(
    B,
    leg,
    { material: materials.leg, color: 0x4a2812, radii: [0.014, 0.021, 0.019], sink: 0.012 },
    (piece, bone) => B.hairs(piece, 40, leg.hip, bone, () => ({ l: 0.03, w: 0.002, c: B.pick(GOLD), j: 0.3 })),
  );
  addClaws(B, leg, end, {
    material: materials.leg,
    color: 0x120a06,
    thickness: 0.01,
    middle: [0.13, 0.025],
    tip: [0.18, 0.03],
    drop: 0.045,
  });
  if (hind) addPollenBasket(body, leg);
}

function addShafts({ B, materials }: BeeBody, leg: Leg, hind: boolean) {
  const { rnd, pick, seg } = B;
  const hairColor = (): Color => {
    if (rnd() < 0.25) return pick(DARK);
    return rnd() < 0.6 ? pick(GOLD) : pick(PALE);
  };
  const radii = hind ? HIND_SHAFT_RADII : SHAFT_RADII;
  for (let part = 0; part < radii.length; part++) {
    // tibia and basitarsus of the hind leg
    const wide = hind && part > 1;
    const geo = addShaft(B, leg, part, {
      material: materials.leg,
      color: SHAFT_COLORS[part]!,
      radii: radii[part]!,
      lift: part === 1 ? 0.03 : 0.015,
      segments: [seg(50, 5), seg(20, 6)],
      flat: wide ? 0.55 : 0.85,
    });
    const hairLength = (wide ? 0.085 : 0.055) * (part === 0 ? 1.2 : 1);
    B.hairs(geo, hind ? 620 : 380, leg.hip, legBone(leg.index, part), () => ({
      l: hairLength,
      w: 0.0019,
      c: hairColor(),
      comb: combAlong(leg, part),
      j: 0.35,
      curl: 0.5,
    }));
  }
}

/** The ball of pollen on the tibia. Its bone scales it with the load. */
function addPollenBasket({ B, materials }: BeeBody, { joints, side, hip }: Leg) {
  const { seg, pick } = B;
  const knee = joints[2]!;
  const ankle = joints[3]!;
  const center = knee.clone().lerp(ankle, 0.6);
  const direction = ankle.clone().sub(knee).normalize();
  const bone = side > 0 ? BONE.pollenL : BONE.pollenR;
  const geo = sphere(1, seg(90, 10), seg(70, 8));
  geo.displace((v) => {
    const lumps = fbm(v.x * 4 + side, v.y * 4, v.z * 4);
    const grains = fbm(v.x * 13, v.y * 13 + side, v.z * 13);
    v.scale(1 + 0.28 * (lumps - 0.45) + 0.14 * (grains - 0.45));
    v.set(v.x * 0.185, v.y * 0.115, v.z * 0.1);
  });
  geo.aim(direction);
  geo.translate(center.x, center.y, center.z + side * 0.055);
  geo.normals();
  B.pivot(bone, hip.x + center.x, hip.y + center.y, hip.z + center.z + side * 0.03);
  const light = hex(0xcf8412);
  B.color(geo, (v, color) => color.set(0xa85206).lerp(light, clamp(fbm(v.x * 30, v.y * 30, v.z * 30) * 1.6 - 0.3)));
  B.add(geo, materials.pollen, bone, hip);
  B.hairs(geo, 60, hip, bone, () => ({ l: 0.07, w: 0.0024, c: pick(GOLD), comb: direction, j: 0.4 }));
}
