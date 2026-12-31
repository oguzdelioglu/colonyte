// Around small animals the grass is short, so that the player can find them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Glades } from '../../client/src/game/glades.ts';
import { MAX_GLADES } from '../../client/src/world/grass/shader.ts';
import { Kind } from '../../shared/constants.ts';

const PLAYER = { x: 0, y: 10, z: 0 };
const grubAt = (x: number, id = 1) => ({ id, kind: Kind.grub, state: { x, y: 10, z: 0 } });

/** Strengths of the clearings after some seconds. */
function strengthsAfter(glades: Glades, animals: ReturnType<typeof grubAt>[], task: string, seconds = 4) {
  for (let time = 0; time < seconds; time += 1 / 60) glades.update(1 / 60, animals, PLAYER, task);
  return glades.list.map(({ strength }) => strength);
}

test('the animal of the task gets a clearing from further away than others', () => {
  const animals = [grubAt(90)];
  assert.ok(strengthsAfter(new Glades(), animals, 'grub')[0]! > 0.95);
  assert.deepEqual(strengthsAfter(new Glades(), animals, 'nectar'), []);
  assert.ok(strengthsAfter(new Glades(), [grubAt(20)], 'nectar')[0]! > 0.95);
});

test('the grass grows again when the animal is gone', () => {
  const glades = new Glades();
  strengthsAfter(glades, [grubAt(30)], 'grub');
  assert.ok(strengthsAfter(glades, [], 'grub', 0.3)[0]! > 0.2, 'not all at once');
  assert.deepEqual(strengthsAfter(glades, [], 'grub', 5), []);
});

test('there are never more clearings than the shader takes', () => {
  const animals = Array.from({ length: MAX_GLADES + 5 }, (_, index) => grubAt(20 + index * 10, index));
  const strengths = strengthsAfter(new Glades(), animals, 'grub');
  assert.equal(strengths.length, MAX_GLADES);
  assert.ok(strengths.every((strength) => strength > 0.95));
});
