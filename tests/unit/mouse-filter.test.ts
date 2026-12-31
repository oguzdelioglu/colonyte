// The mouse filter: invented jumps of the browser are dropped, quick movements of the player are not.

import assert from 'node:assert/strict';
import test from 'node:test';
import { MouseFilter } from '../../client/src/game/mouse-filter.ts';

const EVENT_MS = 8;

/** Sum of the horizontal movements that the filter lets through. */
function travel(moves: number[], everyMs = EVENT_MS) {
  const filter = new MouseFilter();
  return moves.reduce((sum, x, i) => sum + (filter.read({ x, y: 0 }, 1000 + i * everyMs)?.x ?? 0), 0);
}

const sum = (moves: number[]) => moves.reduce((total, x) => total + x, 0);

test('a single jump against the movement is dropped, large or small', () => {
  const steady = [12, 14, 13, 15, 14];
  for (const jump of [-40, -120, -640, -1400]) assert.equal(travel([...steady, jump, ...steady]), 2 * sum(steady));
});

test('a single huge jump in the direction of the movement is dropped', () => {
  assert.equal(travel([6, 6, 6, 1400, 6, 6]), 5 * 6);
});

test('two opposite jumps right after each other are dropped', () => {
  assert.equal(travel([8, 9, 8, -500, 500, 8, 9]), sum([8, 9, 8, 8, 9]));
});

test('quick flicks and quick changes of direction get through completely', () => {
  const flick = [3, 20, 70, 160, 220, 180, 90, 30, 6];
  assert.equal(travel(flick), sum(flick));
  const backAndForth = [30, 45, 50, 30, 8, -10, -40, -60, -55, -20];
  assert.equal(travel(backAndForth), sum(backAndForth));
  const suddenTurn = [40, 45, 40, -80, -90, -60];
  assert.equal(travel(suddenTurn), sum(suddenTurn));
});

test('a flick from rest gets through when the browser reports only once per frame', () => {
  const flick = [150, 260, 180, 40];
  assert.equal(travel(flick, 16), sum(flick));
});
