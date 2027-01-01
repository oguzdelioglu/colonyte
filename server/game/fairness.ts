// Fights that give no points. Nobody is kept from fighting, but there is nothing to be gained from an opponent who has only
// just begun, or from somebody of the own family.
import { FAIR_LEVELS } from '../../shared/lineage.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Bots and animals are fair opponents for everybody. */
const isFair = (attacker: Entity, victim: Entity) =>
  !attacker.owner || !victim.owner || attacker.kin - victim.kin <= FAIR_LEVELS;

/** Experience for a blow that has hit. When there is none, the attacker is told why. */
export function learnFromFight(game: Game, attacker: Entity, victim: Entity, experience: number) {
  if (game.families.areRelatives(attacker, victim)) attacker.client?.notify('relative', victim);
  else if (isFair(attacker, victim)) game.gain(attacker, 'guard', experience);
  else attacker.client?.notify('unfair', victim);
}
