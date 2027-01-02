// The hive beetle: a sting slides off its shell, but whoever gets hold of it can carry it away, see scenes/beetle.ts.
// It strolls about on the comb and runs from every player who comes near. At the edge of the comb it has nowhere to go, and
// after a while it has to stop for breath.
import { Act } from '../../shared/actions.ts';
import { Kind, MOVE } from '../../shared/constants.ts';
import type { Body } from '../../shared/move.ts';
import { TAU } from '../../shared/rng.ts';
import { HIVE, type World } from '../../shared/world.ts';
import type { Game } from '../game.ts';
import type { Wild } from '../wild.ts';
import type { Beast } from './beast.ts';
import { crawl, standStill } from './movement.ts';
import type { Place } from './placement.ts';

/** The part of a comb on which it lives: to both sides of its middle, and up and down from the middle of the hive, in cm. */
const FIELD = { aside: 16.2, low: -4, high: 30 } as const;
/** On a stroll, and right after somebody has reached for it in vain, in cm per second. */
const SPEED = { stroll: 1.8, dart: 13 } as const;
const DART_SECONDS = 0.55;
/** So long it can run, and then it has to stand still (s). After that it has used this share of its breath already. */
const BREATH = { run: 4.5, pause: 1.5, used: 0.35 } as const;
/** On a stroll it gets all of its breath back in this time, in s. */
const RECOVERY_SECONDS = 9;
/** After a dart it has at least this share of its breath for the run. */
const DART_BREATH = 0.4;

/** On the run it looks in so many directions, so far ahead (cm), and chooses again after this time (s). */
const DIRECTIONS = 16;
const LOOKAHEAD = 3;
const CHOICE_SECONDS = 0.25;
/** To go on straight ahead is worth this much room, in cm. */
const STRAIGHT_AHEAD = 0.7;
/** On a stroll: how far it goes in one go, and how long it stands in between. */
const STROLL = { reach: 7, pause: [0.4, 1.6], seconds: 6 } as const;
/** It comes out of a crack about this far from the bee, in cm: the best one of so many. */
const CRACK = { distance: 12, tries: 12 } as const;

const isOnField = ({ hiveY }: World, y: number, z: number) =>
  Math.abs(z - HIVE.z) < FIELD.aside && y > hiveY + FIELD.low && y < hiveY + FIELD.high;

/** The edge of the comb, neither right beside the bee nor out of its sight. */
export function crackNear({ world, rng }: Game, { y, z, ref, nx }: Body): Place {
  const { hiveY } = world;
  const cracks = Array.from({ length: CRACK.tries }, (): [number, number] =>
    rng.chance(0.3)
      ? [hiveY + FIELD.low, HIVE.z + rng.range(-FIELD.aside, FIELD.aside)]
      : [hiveY + rng.range(FIELD.low, FIELD.high), HIVE.z + rng.pick([-1, 1]) * FIELD.aside],
  );
  const misfit = ([crackY, crackZ]: [number, number]) => Math.abs(Math.hypot(crackY - y, crackZ - z) - CRACK.distance);
  const [crackY, crackZ] = cracks.reduce((best, crack) => (misfit(crack) < misfit(best) ? crack : best));
  const cell = world.nearestCell(ref, nx, crackY, crackZ);
  const [x, cellY, cellZ, outward] = world.cell(cell) as [number, number, number, number];
  return { position: [x + outward * MOVE[Kind.beetle]!.stand, cellY, cellZ], normal: [outward, 0, 0], flower: -1 };
}

/** Whether somebody is in front of this side of the comb, and not behind it. */
export const isOnSideOf = ({ x, nx }: Body, other: Body) => (other.x - x) * nx > -0.5;

export function runLikeBeetle(wild: Wild, beast: Beast, dt: number) {
  const { animal } = beast;
  if (beast.state === 'back') {
    standStill(animal.body);
    if (beast.stateTimeLeft > 0) return;
    beast.progress = BREATH.used;
    beast.state = 'rest';
    animal.setAct(Act.none);
  }
  const pursuers = findPursuers(wild, beast);
  if (pursuers.length) flee(wild, beast, pursuers, dt);
  else stroll(wild, beast, dt);
}

/** Somebody has reached for it and missed it: it darts away, no matter how tired it is. */
export function startle(beast: Beast) {
  beast.state = 'flee';
  beast.stateTimeLeft = 0;
  beast.angerLeft = DART_SECONDS;
  beast.progress = Math.min(beast.progress, 1 - DART_BREATH);
  beast.animal.setAct(Act.none);
}

function findPursuers({ game }: Wild, { animal: { body }, spec }: Beast): Body[] {
  return [...game.clients].flatMap(({ entity }) => {
    const isNear = entity?.isOnFeet && entity.distanceSquaredTo(body) < spec.see ** 2;
    return isNear && isOnSideOf(body, entity.body) ? [entity.body] : [];
  });
}

function flee(wild: Wild, beast: Beast, pursuers: readonly Body[], dt: number) {
  const { animal, spec } = beast;
  const isDarting = beast.angerLeft > 0;
  if (!isDarting) beast.progress += dt / BREATH.run;
  if (beast.progress >= 1) {
    beast.state = 'back';
    beast.stateTimeLeft = BREATH.pause;
    animal.setAct(Act.shiver);
    return;
  }
  if (beast.state !== 'flee' || beast.stateTimeLeft <= 0) {
    beast.state = 'flee';
    beast.stateTimeLeft = CHOICE_SECONDS;
    chooseWayOut(wild, beast, pursuers);
  }
  const speed = isDarting ? SPEED.dart : spec.speed;
  crawl(wild.game.world, animal, animal.body.x, beast.goalY, beast.goalZ, speed, dt);
}

/** Away from all of them, as far as the edge of the comb allows it, and rather straight ahead than to the side. */
function chooseWayOut({ game: { world } }: Wild, beast: Beast, pursuers: readonly Body[]) {
  const { y, z, hy, hz } = beast.animal.body;
  let best = -Infinity;
  for (let i = 0; i < DIRECTIONS; i++) {
    const angle = (i / DIRECTIONS) * TAU;
    const up = Math.sin(angle);
    const along = Math.cos(angle);
    const goalY = y + up * LOOKAHEAD;
    const goalZ = z + along * LOOKAHEAD;
    if (!isOnField(world, goalY, goalZ)) continue;
    // on the way past somebody the middle of it is the narrowest place
    const room = Math.min(
      ...pursuers.flatMap((one) => [
        Math.hypot(goalY - one.y, goalZ - one.z),
        Math.hypot((goalY + y) / 2 - one.y, (goalZ + z) / 2 - one.z),
      ]),
    );
    const score = room + STRAIGHT_AHEAD * (up * hy + along * hz);
    if (score <= best) continue;
    best = score;
    Object.assign(beast, { goalY, goalZ });
  }
}

function stroll({ game: { world, rng } }: Wild, beast: Beast, dt: number) {
  const { animal } = beast;
  const { body } = animal;
  beast.progress = Math.max(0, beast.progress - dt / RECOVERY_SECONDS);
  if (beast.state !== 'go') {
    standStill(body);
    if (beast.state === 'rest' && beast.stateTimeLeft > 0) return;
    const goalY = body.y + rng.range(-STROLL.reach, STROLL.reach);
    const goalZ = body.z + rng.range(-STROLL.reach, STROLL.reach);
    // otherwise it looks again in the next step
    beast.stateTimeLeft = 0;
    beast.state = isOnField(world, goalY, goalZ) ? 'go' : 'rest';
    Object.assign(beast, { goalY, goalZ });
    if (beast.state === 'go') beast.stateTimeLeft = STROLL.seconds;
    return;
  }
  const distance = crawl(world, animal, body.x, beast.goalY, beast.goalZ, SPEED.stroll, dt);
  if (distance > 0.3 && beast.stateTimeLeft > 0) return;
  beast.state = 'rest';
  beast.stateTimeLeft = rng.range(...STROLL.pause);
}
