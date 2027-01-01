// Perks: with the experience of its life a player may choose one of three, again and again. They stay for life, and one may
// pass on to the offspring.
import { PERKS } from '../shared/constants.ts';
import { abilityPlaces, earnedAbilities } from '../shared/lineage.ts';
import { isUsefulFor } from '../shared/perks.ts';
import type { Entity } from './entity.ts';
import type { Game } from './game.ts';

const CHOICES_PER_PICK = 3;

/** Grants the perks that the experience of this life has earned by now. Nobody loses one. */
export function reviewPerks(game: Game, player: Entity) {
  if (player.bot || !player.owner) return;
  const due = earnedAbilities(player.experience, player.kin) - player.perks.length - player.picks;
  if (due <= 0) return;
  player.picks += due;
  propose(game, player);
}

/** For tests: grants the right to choose one more perk. */
export function earn(game: Game, player: Entity) {
  if (player.bot || !player.owner || player.perks.length + player.picks >= abilityPlaces(player.kin)) return;
  player.picks++;
  propose(game, player);
}

/** Presents the choices. They stay the same when the connection was lost before one was chosen. */
export function propose(game: Game, player: Entity) {
  if (player.picks <= 0) return;
  if (!player.choice.length) {
    drawChoices(game, player);
    if (!player.choice.length) {
      player.picks = 0;
      return;
    }
  }
  player.client?.event({ t: 'perk', l: player.choice, n: player.picks });
}

function drawChoices(game: Game, player: Entity) {
  const available = PERKS.filter((perk) => !player.has(perk) && isUsefulFor(perk, player.kind));
  while (player.choice.length < CHOICES_PER_PICK && available.length) {
    const [drawn] = available.splice(game.rng.int(available.length), 1);
    player.choice.push(drawn!);
  }
}

/** Takes the perk the player chose. False when it was not offered. */
export function pick(game: Game, player: Entity, perk: string) {
  if (player.picks <= 0 || !player.choice.includes(perk)) return false;
  player.perks.push(perk);
  player.picks--;
  player.choice = [];
  player.client?.event({ t: 'perked', k: perk });
  player.sendSummary();
  propose(game, player);
  return true;
}
