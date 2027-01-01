// Fights that give no points. Nobody is kept from fighting, but there is nothing to be gained from an opponent who has only
// just begun, or from somebody of the own family.
import { FAIR_LEVELS } from '../../shared/lineage.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Bots and animals are fair opponents for everybody. */
const isFair = (attacker: Entity, victim: Entity) =>
  !attacker.owner || !victim.owner || attacker.kin - victim.kin <= FAIR_LEVELS;

/**
 * Experience for a blow that has hit. When there is none, the attacker is told why, and the blow counts for nothing else
 * either: the result is false.
 */
export function learnFromFight(game: Game, attacker: Entity, victim: Entity, experience: number): boolean {
  const refusal = game.families.areRelatives(attacker, victim) ? 'relative' : 'unfair';
  if (refusal === 'relative' || !isFair(attacker, victim)) {
    attacker.client?.notify(refusal, victim);
    return false;
  }
  game.gain(attacker, 'guard', experience);
  return true;
}
