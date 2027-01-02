// All tasks for two, and what stands in the way when two players want to begin one of them.
import { Mode } from '../../shared/actions.ts';
import {
  ADVENTURE_NAMES,
  type Adventure,
  type Chapter,
  chapterOf,
  type Tale,
  type Tales,
} from '../../shared/adventures.ts';
import {
  BEE_JOINT_TASKS,
  type Hindrance,
  HORNET_JOINT_TASKS,
  type JointTask,
  type Obstacle,
  type Possibilities,
} from '../../shared/joint.ts';
import { hasFlownOut } from '../duty/lessons.ts';
import { workOf } from '../duty/team.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { Care } from './care.ts';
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
import { Trail } from './trail.ts';
import type { Joint, Pair } from './types.ts';
import { Wake } from './wake.ts';

/** What two players play: a task, and the chapter of an adventure, if it is one. */
export interface Choice {
  k: JointTask;
  tale?: Tale;
}
export const choiceOf = (tale: Tale): Choice => ({ k: chapterOf(tale).k, tale });

interface Kind {
  new (game: Game, members: Pair, chapter?: Chapter): Joint;
  /** What is missing right now. Null: it can begin. */
  obstacle(game: Game, one: Entity, two: Entity, chapter?: Chapter): Obstacle | null;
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
  trail: Trail,
  care: Care,
  wake: Wake,
};

const BUSY_MODES = new Set<number>([Mode.cell, Mode.held, Mode.cling, Mode.grapple]);

export const createJoint = (game: Game, { k, tale }: Choice, members: Pair) =>
  new KINDS[k](game, members, tale && chapterOf(tale));

/** The tasks that there are for the side of a player. */
const tasksOf = ({ isHornet }: Entity) => (isHornet ? HORNET_JOINT_TASKS : BEE_JOINT_TASKS);

const obstacleTo = (game: Game, { k, tale }: Choice, [one, two]: Pair) =>
  KINDS[k].obstacle(game, one, two, tale && chapterOf(tale));

export const canBegin = (game: Game, choice: Choice, pair: Pair) =>
  (choice.tale ? pair[0].isBee : tasksOf(pair[0]).includes(choice.k)) && obstacleTo(game, choice, pair) === null;

/** The tasks that two players could begin right now. */
export const possibleTasks = (game: Game, pair: Pair) => tasksOf(pair[0]).filter((k) => canBegin(game, { k }, pair));

/** The chapter of an adventure that two players come to next. */
export const nextChapter = (tales: Tales, adventure: Adventure): Tale => [adventure, tales[adventure]?.[0] ?? 0];

/** Why a player can begin nothing right now. Null: nothing is in the way. */
export function hindranceOf(entity: Entity): Hindrance | null {
  const { client, duty, body } = entity;
  if (duty?.mate !== undefined) return 'going';
  if (!hasFlownOut(entity, workOf(entity))) return 'new';
  if (!client || !duty || !entity.isOnFeet || BUSY_MODES.has(body.mode)) return 'busy';
  // an urgent call, or a race that is going on. A scene waits, even if it has a clock
  const isRacing = duty.ttl !== undefined && duty.scene === undefined;
  return duty.who !== undefined || isRacing ? 'busy' : null;
}

/** For the page that lists what two players could do together. Without `mate` nobody is here. */
export function describePossibilities(game: Game, entity: Entity, mate: Entity | undefined): Possibilities {
  if (!mate) return { id: 0, l: [] };
  const own = hindranceOf(entity);
  const others = own ? null : hindranceOf(mate);
  const pair: Pair = [entity, mate];
  const tales = game.bonds.talesOf(entity, mate);
  return {
    id: mate.id,
    s: game.parties.areAtOneScreen(entity, mate) ? 1 : undefined,
    w: own ?? others ?? undefined,
    o: others ? 1 : undefined,
    l: tasksOf(entity).map((k) => [k, obstacleTo(game, { k }, pair) ?? '']),
    a: entity.isBee
      ? ADVENTURE_NAMES.map((adventure) => {
          const tale = nextChapter(tales, adventure);
          return [...tale, obstacleTo(game, choiceOf(tale), pair) ?? '', tales[adventure]?.[1] ?? 0];
        })
      : undefined,
  };
}
