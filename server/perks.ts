// Perks: a player who gains a level in a job chooses one of three. It stays for life, and one may pass on to the offspring.
import { MAX_PERKS, PERKS } from '../shared/constants.ts';
import type { Entity } from './entity.ts';
import type { Game } from './game.ts';

const CHOICES_PER_PICK = 3;
/** Perks that are of no use to a hornet. */
const BEE_ONLY = ['crop', 'healer'];

/** Grants the right to choose one more perk. */
export function earn(game: Game, player: Entity) {
  if (player.bot || !player.owner || player.perks.length + player.picks >= MAX_PERKS) return;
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
  const available = PERKS.filter((perk) => !player.has(perk) && !(player.isHornet && BEE_ONLY.includes(perk)));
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
