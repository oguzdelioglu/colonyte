// Who takes part in the events.
import { hasFinishedLessons } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Bees of players who can help. Nobody counts on beginners. */
export function helpersIn({ clients }: Game): Entity[] {
  const helpers: Entity[] = [];
  for (const { entity } of clients) if (entity?.isBee && !entity.rookie) helpers.push(entity);
  return helpers;
}

/** Whether somebody knows enough for the difficult ones. */
export function isAnyoneTrained({ clients }: Game): boolean {
  for (const { entity } of clients) if (entity?.isBee && hasFinishedLessons(entity)) return true;
  return false;
}
