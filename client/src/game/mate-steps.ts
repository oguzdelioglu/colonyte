// Steps that lead to somebody: to the other one of two, home to meet them, and to an animal, a robber or a bee in need.
import type { MessageKey } from '../i18n/index.ts';
import { aboveBack, latestSample, type Vec3 } from './guide-finder.ts';
import {
  atCombCentre,
  goHome,
  goToNest,
  goToSite,
  isHornet,
  leaveHome,
  type Step,
  type StepContext,
  Tone,
} from './step-parts.ts';
import { KIND_OF } from './threat.ts';

/** What a player has to do for a part of a task. */
export type Plan = (context: StepContext) => Step | null;

/** The plan for the part that the player has at the moment. */
export const byPart =
  (parts: Record<string, Plan>): Plan =>
  (context) =>
    parts[context.duty.part ?? '']?.(context) ?? null;

/** Nothing to go to: the text says it all. */
export const stay =
  (messageKey: MessageKey): Plan =>
  () => ({ messageKey, target: null, radius: 0 });

// ---- home ----

/** Home, where the other one is or will be. Whoever has nobody to meet just goes home. */
export const meetAtHome = (context: StepContext): Step => {
  const step = isHornet(context) ? goToNest(context) : goHome(context);
  return context.duty.by ? { ...step, messageKey: 'steps.meetAtHome' } : step;
};

/** The step only makes sense at home. */
export const atHome =
  (plan: Plan): Plan =>
  (context) =>
    context.isInside ? plan(context) : meetAtHome(context);

/** Until the other one is there. */
export const waitAtHome: Plan = (context) =>
  isHornet(context)
    ? { messageKey: 'steps.waitForMate', target: null, radius: 0 }
    : atHome((inside) => atCombCentre(inside, 'steps.waitForMate', 4, 9))(context);

// ---- to somebody ----

/** To the other one, or first out of the hive or into it. `below`: to what hangs so far below them. */
export const goToMate =
  (messageKey: MessageKey, { tone = Tone.honey, below = 0 }: Pick<Step, 'tone' | 'below'> = {}) =>
  (context: StepContext): Step => {
    const { mate, net, world, isInside } = context;
    const seen = mate && latestSample(net.remotes.get(mate.id));
    if (!mate || !(seen || mate.isPlaced)) return { messageKey, target: null, radius: 0 };
    const { x, y, z } = seen ?? mate;
    const isMateInside = world.inHive(x, y, z) > 0.5 || world.inNest(x, y, z) > 0.5;
    if (isInside !== isMateInside) return isInside ? leaveHome(context) : meetAtHome(context);
    const [toX, toY, toZ]: Vec3 = seen ? aboveBack(seen) : [x, y, z];
    const target: Vec3 = [toX, toY - below, toZ];
    return { messageKey, target, radius: 0, targetId: seen && mate.id, mate: mate.id, name: mate.name, tone, below };
  };

/** To the one that the server has named, or to where it has been seen last. */
function goToNamed(context: StepContext, messageKey: MessageKey, tone: number): Step {
  const { duty, net } = context;
  const [id] = duty.foe ?? [-1];
  const step = goToSite(context, messageKey, tone);
  const seen = latestSample(net.remotes.get(id));
  return seen ? { ...step, target: aboveBack(seen), radius: 0, targetId: id } : step;
}

/** To the animal or the robber of the task. */
export const goToFoe =
  (messageKey: MessageKey): Plan =>
  (context) =>
    context.isInside
      ? leaveHome(context)
      : { ...goToNamed(context, messageKey, Tone.urgent), foe: KIND_OF[context.duty.foe?.[1] ?? -1] };

/** To a bee outside that has strayed or is exhausted. */
export const goToBee =
  (messageKey: MessageKey): Plan =>
  (context) =>
    context.isInside ? leaveHome(context) : goToNamed(context, messageKey, Tone.honey);

/** To a bee on the comb. */
export const goToBeeAtHome = (messageKey: MessageKey): Plan =>
  atHome((context) => goToNamed(context, messageKey, Tone.honey));
