// Who an attack hits: the nearest suitable target in front of the attacker.
import { Mode } from '../../shared/actions.ts';
import { Kind, MOVE } from '../../shared/constants.ts';
import type { Entity } from '../entity.ts';
import { isSparedBy } from '../game/newcomers.ts';
import type { Game } from '../game.ts';

/** Extra reach for the attacks of players: makes up for fingers and network delay (cm). */
export const HAND = 0.9;
/** Smallest cosine between the view and the direction to the target; players get a wider angle than bots. */
const PLAYER_CONE = -0.4;
const BOT_CONE = -0.1;
/** Targets nearer than this are hit whatever the angle (cm). The body of a wild animal counts too. */
const TOUCHING_DISTANCE = 1.2;
/** How far behind the server a client shows the others, without the network delay (ms). */
const DISPLAY_DELAY_MS = 105;
const TICK_MS = 33.3;
const MAX_REWIND_TICKS = 8;

/** What a bee can sting. Caterpillars are no business of the bees. */
const STINGABLE = new Set<number>([
  Kind.hornet,
  Kind.spider,
  Kind.crab,
  Kind.mantis,
  Kind.dragonfly,
  Kind.lizard,
  Kind.moth,
  Kind.ant,
  Kind.mouse,
]);

// a mouse that runs away has no health left either
const isStingable = (other: Entity) => STINGABLE.has(other.kind) && other.isOnFeet && other.hp > 0;

/** Bees sting enemies of the colony and robber bees; those only sting the bees of the colony. */
export const isStingableBy = (attacker: Entity) => (other: Entity) =>
  other.kind === Kind.bee
    ? other.isRival !== attacker.isRival && other.isOnFeet && other.body.mode !== Mode.cell
    : !attacker.isRival && isStingable(other);

/** Hornets attack bees, spiders and every animal of the wild. Frogs and birds are too large for anyone. */
export const isHornetTarget = (other: Entity) =>
  other.isOnFeet && !other.isHornet && other.kind !== Kind.frog && other.kind !== Kind.bird;

/** An opponent in front of the player whom an attack would reach. A hornet can always bite the bees on its back. */
export function findOpponent(game: Game, attacker: Entity): Entity | null {
  if (!attacker.isHornet) return findTarget(game, attacker, 2.9, isStingableBy(attacker));
  return attacker.clingers.size ? attacker : findTarget(game, attacker, 3, isHornetTarget);
}

/** The nearest suitable target in front that the attacker can harm. */
export const findTarget = (game: Game, attacker: Entity, reach: number, isSuitable: (other: Entity) => boolean) =>
  findInFront(
    game,
    attacker,
    reach,
    (other) => !other.isUntouchable && isSuitable(other) && !isSparedBy(attacker, other),
  );

/** A hornet player who attacks the bee of a new player or of a child gets to know why nothing happens. */
export function tellIfSpared(game: Game, hornet: Entity, reach: number) {
  const isSpared = (other: Entity) => other.isOnFeet && isSparedBy(hornet, other);
  const bee = hornet.client && findInFront(game, hornet, reach, isSpared);
  if (bee) hornet.client!.notify('spared', bee);
}

/** How many ticks ago the others were where the page of a player shows them now. */
const ticksBehind = ({ client }: Entity) =>
  client ? Math.min(MAX_REWIND_TICKS, Math.round((client.rtt / 2 + DISPLAY_DELAY_MS) / TICK_MS)) : 0;

/** Whether somebody touches another being: where it is, or where the page of a player shows it. */
export function touches({ tick }: Game, entity: Entity, other: Entity, reach: number): boolean {
  if (!entity.isOnFeet) return false;
  const [x, y, z] = other.positionAt(tick - ticksBehind(entity), tick);
  return Math.min(entity.distanceSquaredTo(other.body), entity.distanceSquaredTo({ x, y, z })) < reach * reach;
}

/** The nearest one in front. For players the others are rewound to the moment the client was showing. */
function findInFront(
  game: Game,
  attacker: Entity,
  reach: number,
  isSuitable: (other: Entity) => boolean,
): Entity | null {
  const { client, body } = attacker;
  const cone = client ? PLAYER_CONE : BOT_CONE;
  const fullReach = client ? reach + HAND : reach;
  const rewind = ticksBehind(attacker);
  let nearest: Entity | null = null;
  let nearestDistance = 1e9;
  for (const other of game.entities) {
    if (other === attacker || !isSuitable(other)) continue;
    // the animals of the wild are larger: their body counts too
    const size = other.kind > Kind.bird ? MOVE[other.kind]!.stand * 1.3 : 0;
    const past = rewind ? other.positionAt(game.tick - rewind, game.tick) : null;
    const x = (past ? past[0] : other.body.x) - body.x;
    const y = (past ? past[1] : other.body.y) - body.y;
    const z = (past ? past[2] : other.body.z) - body.z;
    const distance = Math.sqrt(x * x + y * y + z * z);
    if (distance > fullReach + size) continue;
    if (distance > TOUCHING_DISTANCE + size && alongView(attacker, x, y, z) / distance < cone) continue;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = other;
    }
  }
  return nearest;
}

/** Length of the vector along the view: where the player looks in flight, where the body points on foot. */
function alongView({ body, input }: Entity, x: number, y: number, z: number): number {
  if (body.mode !== Mode.fly) return x * body.hx + y * body.hy + z * body.hz;
  const horizontal = Math.cos(input.pitch);
  const viewX = -Math.sin(input.yaw) * horizontal;
  const viewY = Math.sin(input.pitch);
  const viewZ = -Math.cos(input.yaw) * horizontal;
  return x * viewX + y * viewY + z * viewZ;
}
