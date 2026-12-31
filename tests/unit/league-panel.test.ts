// The honey league in the game: what is told about the own place, how to pass the next one, and where markers go.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RankTracker } from '../../client/src/game/rank-tracker.ts';
import { describeGoal, describeWay } from '../../client/src/ui/league/goal.ts';
import { type Area, type Box, findFreePoint } from '../../client/src/ui/place.ts';
import type { Ranking, Standing } from '../../shared/ranking.ts';
import { REWARDS } from '../../shared/rules.ts';

const DAY = 86400;
const standing = (place: number, points: number, name = 'Mira', theirs = points + 100): Standing => ({
  place,
  points,
  rival: { name, points: theirs },
});

/** A ranking in which only the own place matters. */
const ranking = (me: Standing | null, left = 3 * DAY): Ranking => ({
  left,
  week: { top: [], players: 20, me },
  all: { top: [], players: 20, me },
});

test('the first ranking tells nothing, later ones tell who was passed', () => {
  const tracker = new RankTracker();
  assert.equal(tracker.update(ranking(standing(9, 300))), null);
  assert.equal(tracker.update(ranking(standing(9, 340))), null);
  assert.deepEqual(tracker.update(ranking(standing(8, 420, 'Kiraz'))), {
    kind: 'passed',
    place: 8,
    name: 'Mira',
    places: 1,
  });
  assert.deepEqual(tracker.update(ranking(standing(5, 900, 'Vespa'))), {
    kind: 'passed',
    place: 5,
    name: 'Kiraz',
    places: 3,
  });
  assert.deepEqual(tracker.update(ranking(standing(6, 900, 'Bombus'))), { kind: 'lost', place: 6, name: 'Bombus' });
  assert.deepEqual(tracker.update(ranking(standing(1, 2000, 'Bombus', 1500))), { kind: 'first', place: 1 });
});

test('a higher tier is news of its own', () => {
  const tracker = new RankTracker();
  tracker.update(ranking(standing(33, 300)));
  assert.deepEqual(tracker.update(ranking(standing(29, 420))), { kind: 'tier', place: 29, tier: 'gold' });
  assert.equal(tracker.update(ranking(standing(28, 440)))!.kind, 'passed');
});

test('entering the ranking is news, and a new week is not', () => {
  const tracker = new RankTracker();
  tracker.update(ranking({ place: 0, points: 20, rival: null }, 600));
  assert.deepEqual(tracker.update(ranking(standing(12, 60), 590)), { kind: 'entered', place: 12 });
  assert.equal(tracker.update(ranking({ place: 0, points: 0, rival: null }, 7 * DAY)), null);
  assert.deepEqual(tracker.update(ranking(standing(3, 60), 7 * DAY - 60)), { kind: 'entered', place: 3 });
});

test('the gains count from the beginning of the visit and never below zero', () => {
  const tracker = new RankTracker();
  tracker.update(ranking(standing(9, 300)));
  const now = standing(6, 520);
  tracker.update(ranking(now));
  assert.deepEqual(tracker.gains('week', now), { points: 220, places: 3 });
  assert.deepEqual(tracker.gains('all', now), { points: 220, places: 3 });
  assert.deepEqual(tracker.gains('week', standing(11, 520)), { points: 220, places: 0 });
  assert.deepEqual(tracker.gains('week', null), { points: 0, places: 0 });
});

test('the goal is the player right ahead, and for the leader the lead', () => {
  const next = describeGoal(standing(8, 1060, 'Papatya', 1210));
  assert.equal(next.gap, 151);
  assert.ok(Math.abs(next.share - 1060 / 1210) < 1e-9);
  assert.match(next.text, /151.*Papatya/);
  const lead = describeGoal(standing(1, 1000, 'Papatya', 900));
  assert.deepEqual([lead.gap, lead.share], [0, 1]);
  assert.equal(describeGoal({ place: 0, points: 20, rival: null }).gap, 30);
});

test('the way to the next place names the smallest task that is enough', () => {
  const calm = { job: 'forager' as const, risk: 1 as const };
  const pointsOf = (risk: 1 | 2 | 3) => REWARDS[risk].xp * 10;
  const texts = [
    describeWay(pointsOf(1), calm, false),
    describeWay(pointsOf(2), calm, false),
    describeWay(pointsOf(3), calm, false),
    describeWay(pointsOf(3) + 1, calm, false),
  ];
  assert.equal(new Set(texts).size, 4);
  assert.ok(texts.every(Boolean));
  // a lesson earns no points, so it is not the way
  assert.equal(describeWay(pointsOf(1), null, false), describeWay(pointsOf(2), calm, false));
  assert.equal(describeWay(0, calm, false), '');
  assert.equal(describeWay(1e6, calm, false), '');
  assert.ok(describeWay(1e6, null, true));
});

// ---- markers ----

const screen = (covered: Box[]): Area => ({
  w: 390,
  h: 700,
  marginX: 48,
  marginTop: 240,
  marginBottom: 200,
  phone: true,
  placed: [],
  covered,
});

test('a marker moves to the nearest free point beside the interface and other markers', () => {
  const free = screen([]);
  assert.deepEqual(findFreePoint(free, 200, 300, 'withRoom'), [200, 300]);
  const card: Box = [20, 200, 370, 320];
  const area = screen([card]);
  const first = findFreePoint(area, 200, 300, 'withRoom')!;
  assert.ok(first[1] >= card[3] + 90 || first[1] <= card[1], `beside the card: ${first}`);
  area.placed.push(first);
  const second = findFreePoint(area, 200, 300, 'withRoom')!;
  assert.ok(Math.abs(first[0] - second[0]) >= 56 || Math.abs(first[1] - second[1]) >= 78);
});

test('on a full screen only a hunting enemy keeps its marker', () => {
  const full = screen([[0, 0, 390, 700]]);
  assert.equal(findFreePoint(full, 200, 300, 'withRoom'), null);
  assert.deepEqual(findFreePoint(full, 200, 300, 'always'), [200, 300]);
  const crowded = screen([]);
  for (let x = 48; x <= 342; x += 50) for (let y = 60; y < 700; y += 70) crowded.placed.push([x, y]);
  assert.equal(findFreePoint(crowded, 200, 300, 'withRoom'), null);
  assert.deepEqual(findFreePoint(crowded, 200, 300, 'always'), [200, 300]);
});
