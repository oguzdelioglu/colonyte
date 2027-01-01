// Wrestling between a bee of the colony and a robber. The two clasp each other belly to belly, tumble through the air or
// over the ground, and each tries to bend its abdomen to a gap between the plates of the other. Pressing the attack key
// again and again gains the upper hand. The winner stings, and both fly apart.
import { Act, Mode } from '../../shared/actions.ts';
import { Button, GRAPPLE } from '../../shared/constants.ts';
import type { Body } from '../../shared/move.ts';
import { Hit } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import { provoke } from '../game/newcomers.ts';
import type { Game } from '../game.ts';

export interface Grapple {
  /** whoever got hold of the other */
  first: Entity;
  second: Entity;
  /** -1..1: at 1 the first has won, at -1 the second */
  balance: number;
  seconds: number;
  /** time until the one on top bites again */
  biteIn: number;
  /** what the first gains per second when no player takes part */
  lead: number;
  /** middle of the two bodies and its velocity */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** direction of both heads, and rotation of the pair around it (radians) */
  yaw: number;
  roll: number;
  isOnGround: boolean;
}

/** Height of the middle of the pair above the ground (cm). */
const GROUND_CLEARANCE = 0.7;
/** The pair sinks at this speed, and other movement fades with this rate. */
const SINK_SPEED = 9;
const DRAG = 2.2;
const ROLL_SPEED = 4.6;
const YAW_SPEED = 1.3;
/** The one with the upper hand turns itself on top on the ground, at this rate (1/s). */
const PIN_RATE = 5;

/** What a bot wins per second on average. Robbers fight for their lives, bees of the colony defend their home. */
const BOT_EFFORT = 0.2;
/** Between two bots one is stronger from the start: its lead per second, and how often that is the bee of the colony. */
const BOT_LEAD = [0.16, 0.36] as const;
const HOME_CHANCE = 0.65;
/** Bites during the match: pause (s), advantage that is needed, damage. */
const BITE_PAUSE = 1.2;
const BITE_ADVANTAGE = 0.25;
const BITE_DAMAGE = 3;
/** Damage of the sting that decides the match. */
const FINAL_STING = 42;
const FINAL_STING_ON_PLAYER = 24;
/** After a match nobody clasps the same bee again for this long, and the loser is dazed (s). */
const PAUSE_SECONDS = 3;
const DAZED_SECONDS = 1.1;
const THROW_SPEED = 26;

const surface = new Hit();

const isFree = ({ body, holder, holding, cling }: Entity) =>
  (body.mode === Mode.fly || body.mode === Mode.walk) && !holder && !holding && !cling;

/** Bees of different colonies fight, those of the same never do. */
export const areEnemyBees = (a: Entity, b: Entity) => (a.isBee && b.isRival) || (a.isRival && b.isBee);

export const canGrapple = (game: Game, attacker: Entity, other: Entity) =>
  areEnemyBees(attacker, other) &&
  isFree(attacker) &&
  isFree(other) &&
  attacker.clingPauseEnds <= game.time &&
  other.clingPauseEnds <= game.time;

export function startGrapple(game: Game, first: Entity, second: Entity): Grapple {
  const a = first.body;
  const b = second.body;
  const grapple: Grapple = {
    first,
    second,
    balance: 0,
    seconds: 0,
    biteIn: BITE_PAUSE,
    lead: first.bot && second.bot ? leadOfFirst(game, first) : 0,
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: (a.z + b.z) / 2,
    vx: (a.vx + b.vx) / 2,
    vy: (a.vy + b.vy) / 2,
    vz: (a.vz + b.vz) / 2,
    yaw: Math.atan2(b.x - a.x, b.z - a.z),
    roll: 0,
    isOnGround: false,
  };
  provoke(first, second);
  for (const bee of [first, second]) {
    bee.grapple = grapple;
    bee.strikeIn = 0;
    bee.body.mode = Mode.grapple;
    bee.setAct(Act.none);
    bee.client?.event({ t: 'grapple', id: bee === first ? second.id : first.id });
  }
  place(grapple);
  game.combat.alarm(grapple.x, grapple.y, grapple.z, first.isBee ? first : second);
  return grapple;
}

function leadOfFirst({ rng }: Game, first: Entity): number {
  const isFirstStronger = rng.chance(HOME_CHANCE) === first.isBee;
  return rng.range(...BOT_LEAD) * (isFirstStronger ? 1 : -1);
}

/** Input step of a bee in a match: a press of the attack key gains ground, the dash key tears it away. */
export function wrestle(game: Game, bee: Entity) {
  const { grapple } = bee;
  if (!grapple) {
    bee.body.mode = Mode.fly;
    return;
  }
  const side = grapple.first === bee ? 1 : -1;
  if (bee.pressed(Button.attack) || bee.pressed(Button.guard)) {
    grapple.balance += side * GRAPPLE.tap * (1 + 0.04 * bee.level('guard'));
  }
  if (bee.pressed(Button.dash) && bee.energy > GRAPPLE.escape) {
    bee.energy -= GRAPPLE.escape;
    endGrapple(game, grapple);
    return;
  }
  bee.meter = (1 + side * grapple.balance) / 2;
}

/** One tick of a match. False when it is over. */
export function stepGrapple(game: Game, grapple: Grapple, dt: number): boolean {
  const { first, second } = grapple;
  if (first.grapple !== grapple || second.grapple !== grapple) return false;
  const isIntact = [first, second].every((bee) => !bee.gone && bee.alive && bee.body.mode === Mode.grapple);
  if (!isIntact) {
    endGrapple(game, grapple);
    return false;
  }
  grapple.seconds += dt;
  grapple.balance += grapple.lead * dt;
  if (first.bot) grapple.balance += effortOfBot(game, dt);
  if (second.bot) grapple.balance -= effortOfBot(game, dt);
  tumble(game, grapple, dt);
  place(grapple);
  biteFromAbove(game, grapple, dt);
  if (first.grapple !== grapple) return false;
  if (Math.abs(grapple.balance) >= 1) {
    decide(game, grapple);
    return false;
  }
  if (grapple.seconds > GRAPPLE.seconds) endGrapple(game, grapple);
  return first.grapple === grapple;
}

const effortOfBot = (game: Game, dt: number) => dt * BOT_EFFORT * game.rng.range(0, 2);

/** The pair sinks turning, as neither can fly properly. On the ground the stronger one rolls on top. */
function tumble({ world }: Game, grapple: Grapple, dt: number) {
  const fade = Math.exp(-DRAG * dt);
  grapple.vx *= fade;
  grapple.vz *= fade;
  grapple.vy = (grapple.vy + SINK_SPEED) * fade - SINK_SPEED;
  grapple.x += grapple.vx * dt;
  grapple.y += grapple.vy * dt;
  grapple.z += grapple.vz * dt;
  world.nearest(grapple.x, grapple.y, grapple.z, surface);
  grapple.isOnGround = surface.d < GROUND_CLEARANCE + 0.1;
  if (surface.d < GROUND_CLEARANCE) {
    const lift = GROUND_CLEARANCE - surface.d;
    grapple.x += surface.nx * lift;
    grapple.y += surface.ny * lift;
    grapple.z += surface.nz * lift;
    const into = Math.min(0, grapple.vx * surface.nx + grapple.vy * surface.ny + grapple.vz * surface.nz);
    grapple.vx -= into * surface.nx;
    grapple.vy -= into * surface.ny;
    grapple.vz -= into * surface.nz;
  }
  grapple.yaw += YAW_SPEED * dt * (1 + 0.6 * Math.sin(grapple.seconds * 2.3));
  if (!grapple.isOnGround) {
    grapple.roll += ROLL_SPEED * dt * (1 + 0.5 * Math.sin(grapple.seconds * 3.1));
    return;
  }
  const wanted = grapple.balance >= 0 ? 0 : Math.PI;
  const turn = grapple.roll - wanted;
  const shortest = turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
  const wriggle = 0.5 * Math.sin(grapple.seconds * 9);
  grapple.roll += (wriggle - shortest) * Math.min(1, PIN_RATE * dt);
}

/** Puts both bodies in their places: heads side by side, bellies together, backs outward. */
function place(grapple: Grapple) {
  const nod = 0.35 * Math.sin(grapple.seconds * 2.7);
  const flat = Math.cos(nod);
  const hx = Math.sin(grapple.yaw) * flat;
  const hy = Math.sin(nod);
  const hz = Math.cos(grapple.yaw) * flat;
  // two directions across the heading: one level, one upwards
  const sx = Math.cos(grapple.yaw);
  const sz = -Math.sin(grapple.yaw);
  const ux = -Math.sin(grapple.yaw) * hy;
  const uy = flat;
  const uz = -Math.cos(grapple.yaw) * hy;
  const cos = Math.cos(grapple.roll);
  const sin = Math.sin(grapple.roll);
  const nx = ux * cos + sx * sin;
  const ny = uy * cos;
  const nz = uz * cos + sz * sin;
  for (const [body, side] of [
    [grapple.first.body, 1],
    [grapple.second.body, -1],
  ] as [Body, number][]) {
    body.x = grapple.x + nx * GRAPPLE.gap * side;
    body.y = grapple.y + ny * GRAPPLE.gap * side;
    body.z = grapple.z + nz * GRAPPLE.gap * side;
    body.nx = nx * side;
    body.ny = ny * side;
    body.nz = nz * side;
    body.hx = hx;
    body.hy = hy;
    body.hz = hz;
    body.vx = grapple.vx;
    body.vy = grapple.vy;
    body.vz = grapple.vz;
  }
}

function biteFromAbove(game: Game, grapple: Grapple, dt: number) {
  grapple.biteIn -= dt;
  if (grapple.biteIn > 0) return;
  grapple.biteIn = BITE_PAUSE;
  if (Math.abs(grapple.balance) < BITE_ADVANTAGE) return;
  const [stronger, weaker] = inOrder(grapple);
  stronger.setAct(Act.bite, 0.34);
  game.combat.hurt(weaker, BITE_DAMAGE, stronger, weaker.isBee ? 'robber' : 'sting');
}

const inOrder = ({ first, second, balance }: Grapple): [stronger: Entity, weaker: Entity] =>
  balance >= 0 ? [first, second] : [second, first];

/** The winner has found the gap. */
function decide(game: Game, grapple: Grapple) {
  const [winner, loser] = inOrder(grapple);
  endGrapple(game, grapple);
  winner.setAct(Act.sting, 0.62);
  winner.attackCooldown = 1;
  loser.stun = DAZED_SECONDS;
  loser.venom = Math.min(1, loser.venom + 0.5);
  const damage = loser.owner ? FINAL_STING_ON_PLAYER : FINAL_STING * (0.9 + 0.12 * winner.level('guard'));
  game.combat.hurt(loser, damage, winner, loser.isBee ? 'robber' : 'sting', { isSoft: true });
  winner.client?.event({ t: 'pinned' });
  if (!winner.isBee) return;
  game.gain(winner, 'guard', 6);
  game.count(winner, 'grapple', 1);
}

/** Both let go and are thrown apart. */
export function endGrapple(game: Game, grapple: Grapple) {
  for (const bee of [grapple.first, grapple.second]) {
    if (bee.grapple !== grapple) continue;
    const { body } = bee;
    bee.grapple = null;
    bee.meter = 0;
    bee.clingPauseEnds = game.time + PAUSE_SECONDS;
    if (body.mode !== Mode.grapple) continue;
    const { nx, ny, nz } = body;
    body.mode = Mode.fly;
    body.vx = grapple.vx + nx * THROW_SPEED;
    body.vy = Math.max(6, ny * THROW_SPEED);
    body.vz = grapple.vz + nz * THROW_SPEED;
    body.nx = 0;
    body.ny = 1;
    body.nz = 0;
    body.air = 0;
  }
}
