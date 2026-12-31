// A full life: one player lives all 168 minutes and more from cocoon to old age, in the real game loop at high speed.

import assert from 'node:assert/strict';
import test from 'node:test';
import type { Role } from '../../server/bots.ts';
import { Mode } from '../../shared/actions.ts';
import { BEE_DAY_S, Button, JOBS, LIFE_DAYS } from '../../shared/constants.ts';
import { advance, createGame, Player } from './helpers.ts';

/** The work a real worker bee does at this age, in days. */
function roleForAge(age: number): Role {
  if (age < 3) return 'cleaner';
  if (age < 12) return 'nurse';
  if (age < 17) return 'builder';
  if (age < 18) return 'guard';
  return 'forager';
}

test('a full life from cocoon to old age', () => {
  const game = createGame({ season: 0.55, day: 0.3, bees: 8, seed: 9 });
  game.sky.force = null;
  const player = new Player(game).join({ name: 'Methuselah' });
  const bee = player.entity;
  player.input.btn = Button.use;
  advance(game, 9, [player], () => bee.body.mode === Mode.walk);

  let role: Role | '' = '';
  const roleChanges: string[] = [];
  const injuries: string[] = [];
  const lifetime = advance(game, (LIFE_DAYS + 8) * BEE_DAY_S, [player], () => {
    const roleNow = roleForAge(bee.age);
    if (roleNow !== role) {
      role = roleNow;
      player.playAs(roleNow);
      roleChanges.push(`day ${bee.age.toFixed(0)} ${roleNow}`);
    }
    if (bee.hp <= 0 && bee.alive && bee.cause !== 'age') {
      const helper = game.entities.find((other) => other.isBee && other.isOnFeet && other !== bee)!;
      injuries.push(`day ${bee.age.toFixed(1)} hurt (${bee.cause})`);
      game.revive(bee, helper);
    }
    return !bee.alive;
  });
  advance(game, 0.2, [player]);

  const card = player.lastMessage('death')?.card;
  assert.ok(card, `the life did not end: age ${bee.age.toFixed(1)}`);
  console.log(`  ${roleChanges.join(', ')}`);
  console.log(`  ${(lifetime / 60).toFixed(0)} min, ${injuries.join(', ') || 'never hurt'}`);
  console.log(`  card ${JSON.stringify(card)}`);
  assert.equal(card.cause, 'age');
  assert.ok(card.age >= LIFE_DAYS && card.age < LIFE_DAYS + 6, `age ${card.age}`);
  assert.ok(card.full);
  assert.ok(card.clean > 5, 'cells cleaned');
  assert.ok(card.fed > 20, 'larvae fed');
  assert.ok(card.built + card.honey > 0, 'cells built or honey ripened');
  assert.ok(card.flowers > 60, 'flowers visited');
  assert.ok(card.nectar > 100, 'nectar');
  assert.ok(bee.wear > 0.2, 'worn wings');
  assert.ok(
    JOBS.some((job) => bee.level(job) >= 3),
    'skill',
  );
});
