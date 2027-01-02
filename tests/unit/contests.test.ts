// Friendly contests of two players: how they begin, how each of them is won, and that nobody is at a disadvantage.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Button, Kind } from '../../shared/constants.ts';
import { CONTEST, type Contest, POLLEN_RACE, TAG } from '../../shared/joint.ts';
import { RINGS, ringAt } from '../../shared/rings.ts';
import {
  begin,
  type Couple,
  care,
  drinkFrom,
  findFlowers,
  MEADOW,
  partsOf,
  playUntilDone,
  startCouple,
} from './couple.ts';
import { advance, MIDDLE_CELL, type Player, placeInAir } from './helpers.ts';

const caring = ({ both }: Couple) => void both.map(({ entity }) => care(entity));

/** Both wait at the start until the contest begins. */
function startContest(couple: Couple, k: Contest) {
  const { game, both, ada } = couple;
  both.forEach(({ entity }, index) => void placeInAir(entity, MEADOW.x + index * 10, MEADOW.y, MEADOW.z));
  advance(game, 0.2, both);
  begin(couple, k);
  const [x, y, z] = ada.entity.duty!.at!;
  const seconds = advance(game, 10, both, () => {
    caring(couple);
    both.forEach(({ entity }, index) => void placeInAir(entity, x + index * 10 - 5, y, z));
    return !['start', 'await', 'ready'].includes(ada.entity.duty!.part!);
  });
  const expected = CONTEST.rules + CONTEST.countdown;
  assert.ok(seconds >= expected - 0.1 && seconds < expected + 1, `${seconds} s until it begins`);
  return ada.entity.duty!;
}

const winsOf = ({ game, ada, bora }: Couple, k: Contest) => game.bonds.infoOf(ada.account, bora.account).wins?.[k];

test('every contest begins when both are at the start, and stops counting when one of them leaves it', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  both.forEach(({ entity }, index) => void placeInAir(entity, MEADOW.x + index * 150, MEADOW.y, MEADOW.z));
  advance(game, 0.2, both);
  begin(couple, 'ringrace');
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['start', 'start']);
  const [x, y, z] = ada.entity.duty!.at!;
  const hold = (player: Player, dx: number) => placeInAir(player.entity, x + dx, y, z);
  hold(ada, 0);
  hold(bora, 80);
  advance(game, 0.5, both, () => void hold(ada, 0));
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['await', 'start']);
  const holdBoth = (): undefined => {
    hold(ada, 0);
    hold(bora, 10);
  };
  advance(game, 1, both, holdBoth);
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['ready', 'ready']);
  assert.equal(bora.messages('jointevent').length, 0, 'there is time to read what it is about');
  advance(game, CONTEST.rules, both, holdBoth);
  assert.deepEqual([bora.lastMessage('jointevent').e, bora.lastMessage('jointevent').s], ['ready', CONTEST.countdown]);
  advance(game, 0.5, both, () => {
    hold(ada, 0);
    hold(bora, 90);
  });
  assert.equal(ada.entity.duty!.part, 'await');
  assert.equal(ada.lastMessage('jointevent').e, 'halt');
  advance(game, CONTEST.countdown + 0.3, both, holdBoth);
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['fly', 'fly']);
  assert.equal(ada.lastMessage('jointevent').e, 'go');
});

test('the wind does not blow anybody away who waits at the start', () => {
  const couple = startCouple();
  const { game, both, ada } = couple;
  both.forEach(({ entity }, index) => void placeInAir(entity, MEADOW.x + index * 10, MEADOW.y, MEADOW.z));
  advance(game, 0.2, both);
  begin(couple, 'ringrace');
  const [x, y, z] = ada.entity.duty!.at!;
  const places = both.map((_player, index) => ({ x: x + index * 10 - 5, y, z }));
  both.forEach(({ entity }, index) => void placeInAir(entity, places[index]!.x, y, z));
  const drift = () => Math.max(...both.map(({ entity }, index) => Math.sqrt(entity.distanceSquaredTo(places[index]!))));
  advance(game, CONTEST.rules + CONTEST.countdown - 0.3, both, () => caring(couple));
  assert.equal(ada.entity.duty!.part, 'ready');
  assert.ok(drift() < 2, `${drift()} cm while they wait`);
  const before = drift();
  advance(game, 6, both, () => caring(couple));
  assert.ok(drift() > before + 5, 'afterwards it blows as everywhere');
});

test('ring race: whoever is first through the last ring wins, and both are rewarded', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  const { course } = startContest(couple, 'ringrace');
  playUntilDone(couple, 'ringrace', (_second, tick) => {
    caring(couple);
    if (tick % 20 || !ada.entity.duty) return;
    // the second one misses every other ring
    both.forEach(({ entity }, index) => {
      const [x, y, z] = ringAt(game.world, 'ringrace', Math.floor(entity.duty!.n), course);
      placeInAir(entity, x, y + (index && tick % 40 ? 60 : 0), z);
    });
  });
  const [won, lost] = [ada, bora].map((player) => player.messages('done').find(({ k }) => k === 'ringrace'));
  assert.deepEqual([won.n, won.wins], [RINGS.ringrace, [1, 0]]);
  assert.deepEqual([lost.rival, lost.wins], [RINGS.ringrace, [0, 1]]);
  assert.ok(lost.n < won.n && lost.n === won.rival);
  assert.equal(won.xp, lost.xp, 'the same reward for both');
  assert.deepEqual(winsOf(couple, 'ringrace'), [1, 0]);
  assert.deepEqual(partsOf(ada, 'ringrace').slice(-2), ['ready', 'fly']);
});

test('wings of different strength do not decide a contest', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  // one of them has old wings
  bora.entity.wear = 1;
  startContest(couple, 'ringrace');
  advance(game, 0.2, both, () => caring(couple));
  assert.ok(bora.entity.ownSpeed < ada.entity.ownSpeed - 0.2);
  assert.ok(Math.abs(ada.entity.speed - bora.entity.speed) < 0.02, `${ada.entity.speed} and ${bora.entity.speed}`);
  game.joints.leave(ada.entity);
  advance(game, 0.2, both, () => caring(couple));
  assert.ok(ada.entity.speed > bora.entity.speed + 0.2, 'afterwards everybody flies as before');
});

/** Both go from flower to flower; the second one rests half of the time. */
function gatherPollen({ game, both }: Couple, flowers: ReturnType<typeof findFlowers>, tick: number) {
  both.forEach((player, index) => {
    const own = flowers.filter((_, at) => at % 2 === index);
    drinkFrom(game, player, own, tick);
    if (index && tick % 180 > 90) player.input.btn = 0;
  });
}

test('pollen race: what both gather is weighed, and nobody loses what was in the baskets before', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  ada.entity.pollen = 0.9;
  bora.entity.resin = 0.4;
  startContest(couple, 'pollenrace');
  assert.ok(ada.entity.pollen < 0.1 && bora.entity.resin === 0, 'the baskets are empty at the start');
  assert.equal(ada.entity.duty!.ttl, POLLEN_RACE.seconds);
  const flowers = findFlowers(game).filter(({ id }) => game.flora.pollen[id]! > 0.4);
  assert.ok(flowers.length > 20, `${flowers.length} flowers`);
  let isOverfull = false;
  const seconds = playUntilDone(
    couple,
    'pollenrace',
    (_second, tick) => {
      gatherPollen(couple, flowers, tick);
      isOverfull ||= both.some(({ entity }) => entity.duty?.k === 'pollenrace' && entity.pollen >= 0.97);
    },
    { seconds: POLLEN_RACE.seconds + 5 },
  );
  assert.ok(Math.abs(seconds - POLLEN_RACE.seconds) < 2, `${seconds} s`);
  assert.ok(!isOverfull, 'full baskets hold nobody up');
  const { n, rival, wins } = ada.messages('done').find(({ k }) => k === 'pollenrace');
  assert.ok(n > rival && rival > 0, `${n} : ${rival} grains`);
  assert.deepEqual(wins, [1, 0]);
  assert.ok(ada.entity.pollen >= 0.9, 'what was there before is back');
  const reports = ada.messages('duty').filter(({ k }) => k === 'pollenrace').length;
  assert.ok(reports < POLLEN_RACE.seconds * 2, `${reports} messages`);
});

test('pollen race: resin comes back when no pollen was found, and giving up takes nothing away', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  ada.entity.pollen = 0.6;
  bora.entity.resin = 0.4;
  startContest(couple, 'pollenrace');
  game.joints.leave(ada.entity);
  assert.equal(ada.entity.pollen, 0.6);
  assert.equal(bora.entity.resin, 0.4);
  assert.equal(winsOf(couple, 'pollenrace'), undefined, 'nobody has won');
});

test('tag: a touch changes who has to catch, and every second of freedom counts', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  startContest(couple, 'tag');
  const catcher = ada.entity.duty!.part === 'chase' ? ada : bora;
  const runner = catcher === ada ? bora : ada;
  assert.equal(runner.entity.duty!.part, 'flee');
  const [x, y, z] = ada.entity.duty!.at!;
  const place = (distance: number) => {
    caring(couple);
    placeInAir(catcher.entity, x, y, z);
    placeInAir(runner.entity, x + distance, y, z);
  };
  // right after the start nobody can be caught
  advance(game, 1, both, () => void place(3));
  assert.equal(catcher.entity.duty!.part, 'chase');
  advance(game, 9, both, () => void place(40));
  assert.ok(Math.abs(runner.entity.duty!.n - 10) <= 1, `${runner.entity.duty!.n} s free`);
  assert.equal(catcher.entity.duty!.n, 0);
  assert.ok(catcher.entity.speed > runner.entity.speed, 'the one who has to catch is a little faster');
  // outside of the field nothing counts
  advance(game, 3, both, () => void place(TAG.field + 20));
  assert.equal(runner.entity.duty!.part, 'outside');
  const before = runner.entity.duty!.n;
  advance(game, 3, both, () => void place(TAG.field + 20));
  assert.equal(Math.floor(runner.entity.duty!.n), Math.floor(before));
  advance(game, 0.2, both, () => void place(4));
  assert.deepEqual([catcher.entity.duty!.part, runner.entity.duty!.part], ['flee', 'chase']);
  advance(game, 0.1, both);
  assert.deepEqual([ada.lastMessage('jointevent').e, ada.lastMessage('jointevent').id], ['caught', runner.entity.id]);
  playUntilDone(couple, 'tag', () => void place(60));
  const done = catcher.messages('done').find(({ k }) => k === 'tag');
  assert.ok(done.n > done.rival, 'whoever was free for longer has won');
  assert.ok(done.n + done.rival <= TAG.seconds);
  assert.deepEqual(done.wins, [1, 0]);
});

test('a draw counts for nobody', () => {
  const couple = startCouple();
  const { game, both } = couple;
  startContest(couple, 'pollenrace');
  advance(game, POLLEN_RACE.seconds + 2, both, () => caring(couple));
  const [one, two] = both.map((player) => player.messages('done').find(({ k }) => k === 'pollenrace'));
  assert.deepEqual([one.n, one.rival, one.wins], [0, 0, [0, 0]]);
  assert.deepEqual(two.wins, [0, 0]);
});

test('the wins stay with the bond of the two', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  const win = (by: Player) => game.bonds.countContest(ada.entity, bora.entity, 'tag', by.entity);
  assert.deepEqual(win(ada), [1, 0]);
  assert.deepEqual(win(bora), [1, 1]);
  assert.deepEqual(win(bora), [1, 2]);
  game.bonds.save();
  // as after a restart
  (game.bonds as any).known.clear();
  assert.deepEqual(winsOf(couple, 'tag'), [1, 2]);
  assert.deepEqual(game.bonds.infoOf(bora.account, ada.account).wins!.tag, [2, 1], 'each sees the own wins first');
});

test('two who are apart or at home begin in front of their home', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  game.stand(ada.entity, game.world.cell(MIDDLE_CELL));
  placeInAir(bora.entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(game, 0.2, both);
  begin(couple, 'tag');
  const [x, , z] = ada.entity.duty!.at!;
  const gate = game.world.gate(0);
  assert.ok(Math.hypot(x - gate[0], z - gate[2]) < 120);

  const hornets = startCouple({ hornets: false }, Kind.hornet);
  placeInAir(hornets.bora.entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(hornets.game, 0.2, hornets.both);
  begin(hornets, 'tag');
  const start = hornets.ada.entity.duty!.at!;
  assert.ok(start[1] > hornets.game.world.height(start[0], start[2]) + 20);
  assert.equal(hornets.ada.input.btn & Button.use, 0);
});
