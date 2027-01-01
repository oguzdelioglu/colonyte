// The next step of the tasks for two: what this player has to do right now, and where. The server decides who has which
// part, see server/joint/.

import { Cell } from '../../../shared/comb.ts';
import { FIND, type JOINT_PARTS, type JointTask } from '../../../shared/joint.ts';
import type { MessageKey } from '../i18n/index.ts';
import { aboveBack, latestSample, type Vec3 } from './guide-finder.ts';
import {
  atCombCentre,
  atSite,
  danceStep,
  goHome,
  goToNest,
  goToSite,
  isHornet,
  leaveHome,
  type Step,
  type StepContext,
  store,
  Tone,
  visitFlower,
} from './step-parts.ts';
import { KIND_OF } from './threat.ts';

type Plan = (context: StepContext) => Step | null;

// ---- to the other one, and to an enemy ----

/** Home, where the other one is or will be. */
const meetAtHome = (context: StepContext): Step => ({
  ...(isHornet(context) ? goToNest(context) : goHome(context)),
  messageKey: 'steps.meetAtHome',
});

/** The step only makes sense at home. */
const atHome =
  (plan: Plan): Plan =>
  (context) =>
    context.isInside ? plan(context) : meetAtHome(context);

/** Until the other one is there. */
const waitAtHome: Plan = (context) =>
  isHornet(context)
    ? { messageKey: 'steps.waitForMate', target: null, radius: 0 }
    : atHome((inside) => atCombCentre(inside, 'steps.waitForMate', 4, 9))(context);

/** To the other one, or first out of the hive or into it. */
export const goToMate =
  (messageKey: MessageKey) =>
  (context: StepContext): Step => {
    const { mate, net, world, isInside } = context;
    const seen = mate && latestSample(net.remotes.get(mate.id));
    if (!mate || !(seen || mate.isPlaced)) return { messageKey, target: null, radius: 0 };
    const { x, y, z } = seen ?? mate;
    const isMateInside = world.inHive(x, y, z) > 0.5 || world.inNest(x, y, z) > 0.5;
    if (isInside !== isMateInside) return isInside ? leaveHome(context) : meetAtHome(context);
    const target: Vec3 = seen ? aboveBack(seen) : [x, y, z];
    return { messageKey, target, radius: 0, targetId: seen && mate.id, mate: mate.id, name: mate.name };
  };

/** To the animal or the robber of the task. */
const goToFoe =
  (messageKey: MessageKey): Plan =>
  (context) => {
    const { duty, net, isInside } = context;
    if (isInside) return leaveHome(context);
    const [id, kind] = duty.foe ?? [-1, -1];
    const step: Step = { ...goToSite(context, messageKey, Tone.urgent), foe: KIND_OF[kind] };
    const seen = latestSample(net.remotes.get(id));
    return seen ? { ...step, target: aboveBack(seen), radius: 0, targetId: id } : step;
  };

// ---- the six tasks ----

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

const PARTS: { [Task in JointTask]: Record<(typeof JOINT_PARTS)[Task][number], Plan> } = {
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
    home: meetAtHome,
    await: waitAtHome,
    dance: atHome((context) => danceStep(context, 'steps.findDance', 'steps.findDancing')),
    follow: goToMate('steps.findFollow'),
    seek: atSite('steps.findSeek'),
    gather: harvestPlace,
    rest: goToMate('steps.findRest'),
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
    warm: atHome(() => ({ messageKey: 'steps.clusterWarm', target: null, radius: 0 })),
  },
  harvest: {
    gather: (context) => visitFlower(context, 'any', 'steps.harvestGather'),
    alone: goToMate('steps.harvestAlone'),
    hide: () => ({ messageKey: 'steps.harvestHide', target: null, radius: 0 }),
    guard: goToMate('steps.harvestGuard'),
    return: goToMate('steps.harvestReturn'),
    defend: goToFoe('steps.harvestDefend'),
  },
};

/** The plan for the part that the player has at the moment. */
const byPart =
  (parts: Record<string, Plan>): Plan =>
  (context) =>
    parts[context.duty.part ?? '']?.(context) ?? null;

/** By the name of the task, like all others. */
export const JOINT_PLANS: Record<JointTask, Plan> = {
  relay: byPart(PARTS.relay),
  mouth: byPart(PARTS.mouth),
  find: byPart(PARTS.find),
  decoy: byPart(PARTS.decoy),
  cluster: byPart(PARTS.cluster),
  harvest: byPart(PARTS.harvest),
};
