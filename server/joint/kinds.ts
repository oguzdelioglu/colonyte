// All tasks for two, and what stands in the way when two players want to begin one of them.
import { Mode } from '../../shared/actions.ts';
import {
  type Hindrance,
  HORNET_JOINT_TASKS,
  JOINT_TASKS,
  type JointTask,
  type Obstacle,
  type Possibilities,
} from '../../shared/joint.ts';
import { hasFlownOut } from '../duty/lessons.ts';
import { workOf } from '../duty/team.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { Carry } from './carry.ts';
import { Cluster } from './cluster.ts';
import { Convoy } from './convoy.ts';
import { Decoy } from './decoy.ts';
import { Duet } from './duet.ts';
import { Find } from './find.ts';
import { Harvest } from './harvest.ts';
import { Lantern } from './lantern.ts';
import { Mouth } from './mouth.ts';
import { PollenRace } from './pollen-race.ts';
import { Relay } from './relay.ts';
import { RingRace } from './ring-race.ts';
import { Tag } from './tag.ts';
import type { Joint, Pair } from './types.ts';

interface Kind {
  new (game: Game, members: Pair): Joint;
  /** What is missing right now. Null: it can begin. */
  obstacle(game: Game, one: Entity, two: Entity): Obstacle | null;
}
const KINDS: Record<JointTask, Kind> = {
  relay: Relay,
  mouth: Mouth,
  find: Find,
  carry: Carry,
  lantern: Lantern,
  convoy: Convoy,
  duet: Duet,
  decoy: Decoy,
  cluster: Cluster,
  harvest: Harvest,
  ringrace: RingRace,
  pollenrace: PollenRace,
  tag: Tag,
};

const BUSY_MODES = new Set<number>([Mode.cell, Mode.held, Mode.cling, Mode.grapple]);

export const createJoint = (game: Game, k: JointTask, members: Pair) => new KINDS[k](game, members);

/** The tasks that there are for the side of a player. */
const tasksOf = ({ isHornet }: Entity) => (isHornet ? HORNET_JOINT_TASKS : JOINT_TASKS);

export const canBegin = (game: Game, k: JointTask, [one, two]: Pair) =>
  tasksOf(one).includes(k) && KINDS[k].obstacle(game, one, two) === null;

/** The tasks that two players could begin right now. */
export const possibleTasks = (game: Game, pair: Pair) => tasksOf(pair[0]).filter((k) => canBegin(game, k, pair));

/** Why a player can begin nothing right now. Null: nothing is in the way. */
export function hindranceOf(entity: Entity): Hindrance | null {
  const { client, duty, body } = entity;
  if (duty?.mate !== undefined) return 'going';
  if (!hasFlownOut(entity, workOf(entity))) return 'new';
  if (!client || !duty || !entity.isOnFeet || BUSY_MODES.has(body.mode)) return 'busy';
  // an urgent call, or a race that is going on
  return duty.who !== undefined || duty.ttl !== undefined ? 'busy' : null;
}

/** For the page that lists what two players could do together. Without `mate` nobody is here. */
export function describePossibilities(game: Game, entity: Entity, mate: Entity | undefined): Possibilities {
  if (!mate) return { id: 0, l: [] };
  const own = hindranceOf(entity);
  const others = own ? null : hindranceOf(mate);
  return {
    id: mate.id,
    s: game.parties.areAtOneScreen(entity, mate) ? 1 : undefined,
    w: own ?? others ?? undefined,
    o: others ? 1 : undefined,
    l: tasksOf(entity).map((k) => [k, KINDS[k].obstacle(game, entity, mate) ?? '']),
  };
}
