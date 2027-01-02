// The guide tells of every task that the game gives, with the job that it belongs to.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TASKS_OF_HORNETS } from '../../client/src/guide/page/hornet.ts';
import { LIVELY_TASKS, TASKS_OF_JOB } from '../../client/src/guide/page/tasks.ts';
import { BEE_TASKS, HORNET_TASKS, NEST_FOOD } from '../../server/duty/catalog.ts';
import { isSceneTask } from '../../shared/scenes.ts';

const sorted = (pairs: Iterable<readonly [string, string]>) =>
  [...pairs].map(([name, job]) => `${name}: ${job}`).toSorted();

test('every task of the bees is in one table, under its job', () => {
  const inGuide = [
    ...Object.values(LIVELY_TASKS).flatMap((tasks) => Object.entries(tasks)),
    ...Object.entries(TASKS_OF_JOB).flatMap(([job, tasks]) => tasks.map((name) => [name, job] as const)),
  ];
  assert.deepEqual(sorted(inGuide), sorted(BEE_TASKS.map(({ name, job }) => [name, job])));
});

test('every livelier task is among the livelier ones, where it is done', () => {
  const { home, outside, night } = LIVELY_TASKS;
  const isAtHome = (name: string) => !BEE_TASKS.find((task) => task.name === name)?.isOutside;
  assert.ok(Object.keys(home).every(isAtHome));
  assert.ok(!Object.keys({ ...outside, ...night }).some(isAtHome));
  const listed = new Set(Object.keys({ ...home, ...outside, ...night }));
  const missing = BEE_TASKS.filter(({ name }) => isSceneTask(name) && !listed.has(name));
  assert.deepEqual(missing, []);
});

test('every task of the hornets is in their table', () => {
  const names = new Set([...HORNET_TASKS, NEST_FOOD].map(([name]) => name));
  assert.deepEqual([...TASKS_OF_HORNETS].toSorted(), [...names].toSorted());
});
