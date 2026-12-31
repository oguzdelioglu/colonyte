// How each action changes the posture. Actions without an entry keep the posture of the movement mode.
import { Act } from '../../../../shared/actions.ts';
import { STRIKE } from '../../../../shared/constants.ts';
import { lerp, smooth } from '../../engine/math.ts';
import { Ch } from './channels.ts';
import type { Moment } from './moment.ts';
import type { Posture } from './posture.ts';

type ActionPosture = (p: Posture, m: Moment) => void;
const { sin, max } = Math;

const drink: ActionPosture = (p, { time }) => {
  const t = p.target;
  t[Ch.pitch]! += 0.2;
  t[Ch.headP] = 0.42 + 0.05 * sin(time * 17);
  t[Ch.prob] = 1;
  t[Ch.antE] = 0.75;
  t[Ch.antS] = 0.25;
  t[Ch.lift] = -0.06;
  p.pump = 1.5;
  p.pumpHz = 2.7;
  p.antennaActivity = 0.6;
};

/** Collecting pollen, with short bursts of buzzing. */
const pollen: ActionPosture = (p, { time }) => {
  const t = p.target;
  const buzz = smooth(0.1, 0.6, sin(time * 1.9));
  t[Ch.pitch]! += 0.16 + 0.1 * sin(time * 3.1);
  t[Ch.yaw] = 0.35 * sin(time * 2.3);
  t[Ch.headP] = 0.3;
  t[Ch.mand] = 0.5;
  t[Ch.lift] = -0.16;
  t[Ch.fold] = 1 - 0.35 * buzz;
  p.scrabble = 1;
  p.buzz = buzz;
  p.shake = 0.02 * buzz;
  p.antennaActivity = 1.4;
};

const pack: ActionPosture = (p, { time }) => {
  const t = p.target;
  t[Ch.headP] = 0.25 * sin(time * 6);
  t[Ch.tuck] = 0;
  p.rub = 1;
};

const groom: ActionPosture = (p) => {
  const t = p.target;
  t[Ch.pitch] = -0.13;
  t[Ch.headP] = 0.3;
  p.cleanAntennae = 1;
  p.antennaActivity = 0.2;
};

/**
 * The sting: the body draws back with a stretched abdomen, then rears up and drives the bent abdomen forward between its
 * own legs. While the sting is in, the abdomen pumps venom. Then it tears itself loose.
 */
const sting: ActionPosture = (p, { input: { actT }, time, flying }) => {
  const t = p.target;
  const { sting: touch } = STRIKE;
  const drawnBack = 1 - smooth(touch * 0.25, touch * 0.55, actT);
  const bent = smooth(touch * 0.25, touch * 0.6, actT) * smooth(0.6, 0.4, actT);
  const isIn = smooth(touch * 0.7, touch, actT) * smooth(0.42, 0.34, actT);
  const pumping = isIn * sin(time * 82);
  t[Ch.abdP] = 0.24 * drawnBack - (0.5 + 0.05 * pumping) * bent;
  t[Ch.abdC] = 0.05 * drawnBack - (0.41 + 0.03 * pumping) * bent;
  t[Ch.abdX] = 1.6 * drawnBack + (1.2 + pumping) * bent;
  t[Ch.pitch] = lerp(t[Ch.pitch]! + 0.24 * drawnBack, flying ? -0.72 : -0.5, bent);
  t[Ch.headP] = 0.22 * drawnBack + 0.3 * bent;
  t[Ch.sting] = isIn;
  t[Ch.reach] = bent;
  t[Ch.tuck] = 0;
  t[Ch.mand] = 0.35 * drawnBack + bent;
  t[Ch.antE]! += 0.5 * bent;
  p.shake = 0.012 * isIn;
  p.urgency = smooth(0.62, 0.46, actT);
  if (!flying) p.buzz = 0.9 * bent;
};

/** The bite: jaws wide open in the dart, a snap that ends exactly at the touch, then the head tears from side to side. */
const bite: ActionPosture = (p, { input: { actT }, time }) => {
  const t = p.target;
  const { bite: touch } = STRIKE;
  const open = smooth(0, touch * 0.4, actT) * (1 - smooth(touch * 0.55, touch * 0.8, actT));
  const hold = smooth(touch * 0.7, touch, actT) * smooth(0.34, 0.25, actT);
  const thrust = smooth(touch * 0.2, touch * 0.9, actT) * smooth(0.34, 0.24, actT);
  t[Ch.mand] = 1.7 * open + 0.12 * hold;
  t[Ch.headP] = -0.34 * open + 0.34 * thrust + 0.12 * hold * sin(time * 47);
  t[Ch.headY] = 0.34 * hold * sin(time * 38);
  t[Ch.headR] = 0.26 * hold * sin(time * 31 + 1);
  t[Ch.pitch]! += -0.16 * open + 0.26 * thrust;
  t[Ch.reach] = smooth(0, touch, actT) * smooth(0.36, 0.26, actT);
  t[Ch.tuck] = 0;
  t[Ch.antE]! += 0.7 * thrust;
  p.shake = 0.008 * hold;
  p.urgency = smooth(0.36, 0.28, actT);
};

const waggle: ActionPosture = (p) => {
  const t = p.target;
  t[Ch.fold] = 0.72;
  t[Ch.abdP] = 0.1;
  t[Ch.pitch] = 0.02;
  t[Ch.lift] = -0.06;
  t[Ch.antE] = 0.05;
  p.waggle = 1;
  p.buzz = 0.75;
};

const fan: ActionPosture = (p) => {
  const t = p.target;
  t[Ch.fold] = 0;
  t[Ch.amp] = 0.86;
  t[Ch.pitch] = 0.13;
  t[Ch.tilt] = 0.5;
  t[Ch.abdP] = 0.14;
  t[Ch.abdC] = 0.02;
  t[Ch.lift] = -0.1;
  t[Ch.antE] = 0.25;
  p.shake = 0.006;
  p.pump = 1.2;
  p.pumpHz = 4;
  p.antennaActivity = 0.2;
};

const shiver: ActionPosture = (p) => {
  const t = p.target;
  t[Ch.lift] = -0.14;
  t[Ch.antE] = 0.55;
  p.shake = 0.011;
  p.pump = 1.6;
  p.pumpHz = 5.5;
  p.antennaActivity = 0.2;
  p.buzz = 0.12;
};

const feed: ActionPosture = (p) => {
  const t = p.target;
  t[Ch.pitch] = -0.16;
  t[Ch.headP] = -0.12;
  t[Ch.prob] = 0.72;
  t[Ch.mand] = 0.75;
  t[Ch.antE] = 0.12;
  p.antennaActivity = 2.4;
  p.pump = 1;
  p.pumpHz = 2.2;
};

const build: ActionPosture = (p, { time }) => {
  const t = p.target;
  t[Ch.headP] = 0.34 + 0.1 * sin(time * 8.3);
  t[Ch.mand] = 0.55 + 0.55 * sin(time * 21);
  t[Ch.headR] = 0.14 * sin(time * 3.7);
  t[Ch.pitch] = 0.1;
  p.cleanAntennae = 0.55;
};

const clean: ActionPosture = (p, { time }) => {
  const t = p.target;
  t[Ch.pitch] = 0.34;
  t[Ch.headP] = 0.45 + 0.12 * sin(time * 9);
  t[Ch.headY] = 0.3 * sin(time * 5.1);
  t[Ch.mand] = 0.4 + 0.4 * sin(time * 16);
  t[Ch.lift] = -0.1;
  p.scrabble = 0.45;
};

/**
 * Hatching: first the jaws gnaw all around the cap while the head turns. Then the front legs feel for the edge, the legs
 * pull and the body winds itself out, and in the end the young bee shakes its crumpled wings.
 */
const emerge: ActionPosture = (p, { time, input: { emerged } }) => {
  const t = p.target;
  const chewing = 1 - smooth(0.02, 0.3, emerged);
  const pulling = smooth(0.02, 0.2, emerged) * smooth(1, 0.85, emerged);
  const free = smooth(0.8, 1, emerged);
  t[Ch.ground] = smooth(0, 0.35, emerged);
  t[Ch.headP] = chewing * (0.12 + 0.16 * sin(time * 9)) + pulling * 0.12 * sin(time * 5);
  t[Ch.headY] = (0.4 * chewing + 0.12) * sin(time * 3.3);
  t[Ch.headR] = 0.35 * chewing * sin(time * 2.1);
  t[Ch.mand] = chewing * (0.5 + 0.5 * sin(time * 17)) + 0.15 * pulling;
  t[Ch.yaw] = (0.1 * chewing + 0.14 * pulling) * sin(time * 4.1);
  t[Ch.roll]! += (0.1 * chewing + 0.16 * pulling) * sin(time * 3.1 + 1);
  t[Ch.abdP]! += 0.08 * pulling * sin(time * 6.5);
  t[Ch.antE] = 0.7 * chewing + 0.1;
  t[Ch.fold] = 1 - 0.3 * free;
  p.scrabble = 0.6 * pulling;
  p.antennaActivity = 0.4 + 1.6 * emerged;
  p.buzz = 0.5 * free;
  p.pump = 1.2;
  p.pumpHz = 3;
};

const guard: ActionPosture = (p) => {
  const t = p.target;
  t[Ch.pitch] = -0.44;
  t[Ch.mand] = 0.95;
  t[Ch.antE] = -0.15;
  t[Ch.antS] = 0.1;
  t[Ch.fold] = 0.86;
  t[Ch.headP] = 0.2;
  p.raiseFront = 1;
  p.antennaActivity = 0.7;
  p.buzz = 0.1;
};

const struggle: ActionPosture = (p, { time }) => {
  p.target[Ch.abdC] = -0.22 * max(0, sin(time * 5));
  p.flail = 1.15;
  p.buzz = 0.9;
};

const sleep: ActionPosture = (p) => {
  const t = p.target;
  t[Ch.lift] = -0.3;
  t[Ch.headP] = 0.34;
  t[Ch.antE] = 1.05;
  t[Ch.antS] = 0.15;
  t[Ch.abdP] = -0.06;
  t[Ch.pitch] = 0.02;
  p.antennaActivity = 0.04;
  p.pump = 0.9;
  p.pumpHz = 0.45;
};

const sniff: ActionPosture = (p, { time }) => {
  const t = p.target;
  t[Ch.antE] = 0.22;
  t[Ch.headP] = 0.12 * sin(time * 4);
  t[Ch.pitch] = -0.1;
  p.antennaActivity = 2.6;
};

/** A hornet hovering in front of the hive. */
const hawk: ActionPosture = (p, { plan }) => {
  const t = p.target;
  t[Ch.pitch] = plan.hoverPitch - 0.08;
  t[Ch.mand] = 0.7;
  t[Ch.reach] = 0.55;
};

/** The queen lays an egg: the abdomen goes into the cell. */
const lay: ActionPosture = (p, { input: { actT } }) => {
  const t = p.target;
  const bent = smooth(0.2, 1, actT) * smooth(3.4, 2.7, actT);
  t[Ch.pitch] = -0.34 * bent;
  t[Ch.lift] = 0.1 * bent;
  t[Ch.abdP] = -0.75 * bent;
  t[Ch.abdC] = -0.24 * bent;
  p.antennaActivity = 0.3;
  p.pump = 1;
  p.pumpHz = 1.6;
};

const carry: ActionPosture = (p) => {
  const t = p.target;
  t[Ch.mand] = 0.35;
  t[Ch.headP]! += 0.12;
};

/** The posture of each action, by its number. */
export const ACTION_POSTURES: Record<number, ActionPosture | undefined> = {
  [Act.drink]: drink,
  [Act.nurse]: drink,
  [Act.pollen]: pollen,
  [Act.pack]: pack,
  [Act.groom]: groom,
  [Act.sting]: sting,
  [Act.bite]: bite,
  [Act.waggle]: waggle,
  [Act.fan]: fan,
  [Act.shiver]: shiver,
  [Act.feed]: feed,
  [Act.build]: build,
  [Act.clean]: clean,
  [Act.emerge]: emerge,
  [Act.guard]: guard,
  [Act.struggle]: struggle,
  [Act.sleep]: sleep,
  [Act.sniff]: sniff,
  [Act.hawk]: hawk,
  [Act.lay]: lay,
  [Act.carry]: carry,
};

/** Cleaning of the antennae after standing still for a while. */
export const idleGroom = (p: Posture) => {
  const t = p.target;
  t[Ch.headP] = 0.28;
  t[Ch.pitch] = -0.1;
  p.cleanAntennae = 1;
  p.antennaActivity = 0.3;
};
