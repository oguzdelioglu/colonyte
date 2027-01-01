// The economy of the colony: it must neither collapse nor grow without limit in 10 game years with virtual workers only,
// and the work of many players must not ruin it. tests/sim/years.ts prints the course of the years.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Colony } from '../../server/colony.ts';
import { Rng } from '../../shared/rng.ts';
import { simulateYears } from '../sim/colony-years.ts';

test('the counters stay in step with the cells', () => {
  const { colony } = simulateYears(5, 0.3);
  const counts = new Array(16).fill(0);
  const levels = new Array(16).fill(0);
  for (const cell of colony.cells) {
    const type = cell & 15;
    counts[type]++;
    levels[type] += cell >> 4;
  }
  for (let type = 0; type < 16; type++) {
    assert.equal(colony.count[type], counts[type]);
    assert.equal(Math.round(colony.levelSum[type]!), levels[type]);
  }
});

for (const seed of [1, 2, 3])
  test(`stays in balance for 10 years (seed ${seed})`, () => {
    const { events, minPopulation, maxPopulation, minFood } = simulateYears(seed, 10);
    assert.ok(!events.includes('collapse'), 'the colony collapsed');
    assert.ok(minPopulation > 500, `lowest population ${minPopulation}`);
    assert.ok(maxPopulation < 9000, `highest population ${maxPopulation}`);
    assert.ok(minFood > 1500, `lowest honey ${minFood}`);
  });

for (const nurses of [6, 40])
  test(`${nurses} players who do nothing but nurse do not starve the colony in three winters`, () => {
    for (const seed of [1, 5]) {
      const { events, minFood } = simulateYears(seed, 3, { nurses });
      assert.ok(!events.includes('collapse'), `seed ${seed}: the colony collapsed`);
      assert.ok(minFood > 8000, `seed ${seed}: lowest honey ${minFood}`);
    }
  });

test('saving and loading gives the same state', () => {
  const { colony } = simulateYears(9, 0.2);
  const saved = JSON.parse(JSON.stringify(colony.save()));
  const restored = new Colony(new Rng(1));
  restored.load(saved);
  assert.deepEqual([...restored.cells], [...colony.cells]);
  assert.equal(restored.honey, colony.honey);
  assert.ok(Math.abs(restored.pop - colony.pop) < 1e-9);
});
