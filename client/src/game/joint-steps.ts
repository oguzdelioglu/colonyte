// The next step of the tasks for two and of the contests: what this player has to do right now, and where. The server
// decides who has which part, see server/joint/.

import { Cell } from '../../../shared/comb.ts';
import { CARRY, FIND, type JOINT_PARTS, JOINT_TASKS, type JointTask } from '../../../shared/joint.ts';
import { STORY_COURSES } from '../../../shared/rings.ts';
import {
  atHome,
  goToBee,
  goToBeeAtHome,
  goToFoe,
  goToMate,
  meetAtHome,
  type Plan,
  stay,
  waitAtHome,
} from './mate-steps.ts';
import {
  atSite,
  danceStep,
  goToSite,
  leaveHome,
  type Step,
  type StepContext,
  store,
  Tone,
  visitFlower,
} from './step-parts.ts';

const waitForTurn = (context: StepContext): Step => {
  if (context.isInside) return leaveHome(context);
  const { n, goal } = context.duty;
  return goToSite(context, n < goal - 1 ? 'steps.relayWait' : 'steps.relayEnd');
};

/** Flowers near the place that was danced. */
function harvestPlace(context: StepContext): Step {
  const { duty, world } = context;
  const isElsewhere = (id: number) => {
    const { x, z } = world.flowers[id]!;
    return !!duty.at && Math.hypot(x - duty.at[0], z - duty.at[2]) > FIND.near;
  };
  const step = visitFlower(context, 'any', 'steps.findGather', isElsewhere);
  return step.target ? step : goToSite(context, 'steps.findGather');
}

/** What begins with a dance at home. */
const DANCED = {
  home: meetAtHome,
  await: waitAtHome,
  dance: atHome((context) => danceStep(context, 'steps.findDance', 'steps.findDancing')),
  follow: goToMate('steps.findFollow'),
  seek: atSite('steps.findSeek'),
} as const;

/** As the chapter of an adventure a task can take another way, and has other words for it. */
const onCourse =
  (course: number, there: Plan, usual: Plan): Plan =>
  (context) =>
    (context.duty.course === course ? there : usual)(context);
/** One lost sister follows instead of the young bees. */
const withSister = (there: Plan, usual: Plan) => onCourse(STORY_COURSES.convoyHome, there, usual);

/** Before a contest: both have to come to the start and to stay there. */
const BEFORE_CONTEST = {
  start: atSite('steps.contestStart'),
  await: atSite('steps.waitHere'),
  ready: atSite('steps.contestReady'),
} as const;

const PARTS: { [Task in JointTask]: Record<(typeof JOINT_PARTS)[Task][number], Plan> } = {
  // ---- work for two ----
  relay: {
    fly: atSite('steps.relayFly'),
    wait: waitForTurn,
  },
  mouth: {
    drink: (context) => visitFlower(context, 'nectar', 'steps.mouthDrink'),
    home: meetAtHome,
    await: waitAtHome,
    give: goToMate('steps.mouthGive'),
    take: goToMate('steps.mouthTake'),
    store: atHome((context) => store(context, Cell.nectar)),
    stay: goToMate('steps.mouthStay'),
  },
  find: {
    ...DANCED,
    gather: harvestPlace,
    rest: goToMate('steps.findRest'),
  },
  carry: {
    take: onCourse(STORY_COURSES.loadAtHollow, atSite('steps.carryTakeAtTree'), atSite('steps.carryTake')),
    hold: stay('steps.carryHold'),
    catch: goToMate('steps.carryCatch', { below: CARRY.hangs }),
    bring: atSite('steps.carryBring'),
    drop: atSite('steps.carryDrop'),
  },
  lantern: {
    pick: (context) => visitFlower(context, 'any', 'steps.lanternPick'),
    dark: goToMate('steps.lanternDark'),
    shine: goToMate('steps.lanternShine'),
    near: goToMate('steps.lanternNear'),
  },
  convoy: {
    meet: withSister(atSite('steps.sisterMeet'), atSite('steps.convoyMeet')),
    await: atSite('steps.waitHere'),
    lead: withSister(atSite('steps.sisterLead'), atSite('steps.convoyLead')),
    pause: withSister(stay('steps.sisterPause'), stay('steps.convoyPause')),
    follow: withSister(goToMate('steps.sisterFollow'), goToMate('steps.convoyFollow')),
    fetch: withSister(goToBee('steps.sisterFetch'), goToBee('steps.convoyFetch')),
  },
  duet: {
    meet: atSite('steps.duetMeet'),
    await: stay('steps.waitHere'),
    beat: stay('steps.duetBeat'),
    listen: stay('steps.duetListen'),
  },
  decoy: {
    near: goToFoe('steps.decoyNear'),
    lure: goToFoe('steps.decoyLure'),
    strike: goToFoe('steps.decoyStrike'),
  },
  cluster: {
    home: meetAtHome,
    await: waitAtHome,
    near: goToMate('steps.clusterNear'),
    warm: atHome(stay('steps.clusterWarm')),
  },
  harvest: {
    gather: (context) => visitFlower(context, 'any', 'steps.harvestGather'),
    alone: goToMate('steps.harvestAlone'),
    hide: stay('steps.harvestHide'),
    guard: goToMate('steps.harvestGuard'),
    return: goToMate('steps.harvestReturn'),
    defend: goToFoe('steps.harvestDefend'),
  },

  // ---- contests ----
  ringrace: {
    ...BEFORE_CONTEST,
    fly: atSite('steps.ringraceFly'),
  },
  pollenrace: {
    ...BEFORE_CONTEST,
    pick: (context) => visitFlower(context, 'pollen', 'steps.pollenracePick'),
  },
  tag: {
    ...BEFORE_CONTEST,
    chase: goToMate('steps.tagChase', { tone: Tone.urgent }),
    flee: stay('steps.tagFlee'),
    outside: atSite('steps.tagOutside'),
  },

  // ---- only as chapters of an adventure ----
  trail: {
    ...DANCED,
    sniff: atSite('steps.trailSniff'),
    rest: goToMate('steps.trailRest'),
  },
  care: {
    drink: (context) => visitFlower(context, 'nectar', 'steps.mouthDrink'),
    feed: goToBee('steps.careFeed'),
    warm: goToBee('steps.careWarm'),
    watch: goToBee('steps.careWatch'),
  },
  wake: {
    home: meetAtHome,
    await: waitAtHome,
    warm: goToBeeAtHome('steps.thaw'),
    watch: goToBeeAtHome('steps.wakeWatch'),
  },
};

/** The plan for the part that the player has at the moment. */
const byPart =
  (parts: Record<string, Plan>): Plan =>
  (context) =>
    parts[context.duty.part ?? '']?.(context) ?? null;

/** By the name of the task, like all others. */
export const JOINT_PLANS = Object.fromEntries(JOINT_TASKS.map((task) => [task, byPart(PARTS[task])])) as Record<
  JointTask,
  Plan
>;
