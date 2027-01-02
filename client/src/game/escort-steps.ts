// What the members of a party do for each other: beside somebody whose task nobody can share, and at a place that
// everyone has to see.
import type { MessageKey } from '../i18n/index.ts';
import { goToMate } from './joint-steps.ts';
import { goToSite, leaveHome, type Step, type StepContext } from './step-parts.ts';

/** What the other one is doing, where there is more to say than to stay near. */
const BESIDE: Readonly<Record<string, MessageKey>> = { emerge: 'steps.escortCell', exit: 'steps.escortExit' };

export function escort(context: StepContext): Step {
  const task = context.duty.their?.[0] ?? '';
  return goToMate(BESIDE[task] ?? 'steps.escort')(context);
}

/** To a place. Whoever has been there waits for the others who share the task. */
export function visitPlace(context: StepContext): Step {
  if (context.isInside) return leaveHome(context);
  const { mate } = context;
  if (!mate) return goToSite(context, 'steps.visit');
  return { ...goToSite(context, 'steps.visitWait'), name: mate.name };
}
