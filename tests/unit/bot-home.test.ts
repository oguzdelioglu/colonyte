// Bots at home: they find a place on the comb, eat in time, and work on the side of the comb on which they stand.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mode } from '../../shared/actions.ts';
import { DT } from '../../shared/constants.ts';
import { Surface } from '../../shared/world.ts';
import { createGame } from './helpers.ts';

const MINUTES = 40;

/** Lets a colony of bots live for a while: who starved, and how long they stood on a side that they did not work on. */
function watchBots(seed: number, season: number) {
  const game = createGame({ seed, season, bees: 30 });
  const starved: string[] = [];
  const buried = new Set<number>();
  let onComb = 0;
  let onWrongSide = 0;
  for (let time = 0; time < MINUTES * 60; time += DT) {
    game.step();
    for (const { id, bot, isBee, alive, cause, body } of game.entities) {
      if (!bot || !isBee) continue;
      if (!alive) {
        if (!buried.has(id) && cause === 'hunger') starved.push(bot.role);
        buried.add(id);
      } else if (body.mode === Mode.walk && body.tag === Surface.comb) {
        onComb++;
        if (bot.side !== body.ref * 2 + (body.nx > 0 ? 1 : 0)) onWrongSide++;
      }
    }
  }
  return { starved, wrongShare: onWrongSide / onComb };
}

for (const [name, seed, season] of [
  ['summer', 11, 1.2],
  ['spring', 23, 0.4],
] as const)
  test(`no bot starves in ${MINUTES} minutes of ${name}, and all work on the side on which they stand`, () => {
    const { starved, wrongShare } = watchBots(seed, season);
    assert.deepEqual(starved, []);
    assert.ok(wrongShare < 0.02, `${(wrongShare * 100).toFixed(1)}% of the time on another side`);
  });
