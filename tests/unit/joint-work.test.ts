// The newer tasks for two, each from start to finish: the heavy load, the lantern, the convoy of young bees, the wing duet.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { CARRY, CONVOY, DUET, LANTERN, secondsOfBeat } from '../../shared/joint.ts';
import { loadGoal, loadHandle, RINGS, ringAt } from '../../shared/rings.ts';
import { HIVE, Hit } from '../../shared/world.ts';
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
import { advance, createGame, type Player, placeInAir } from './helpers.ts';

type Place = readonly [number, number, number];

const caring = ({ both }: Couple) => void both.map(({ entity }) => care(entity));

/** Flies to a place like a player who looks ahead, and stays there. Returns the distance. */
function flyTo({ entity, input }: Player, [x, y, z]: Place): number {
  const { body } = entity;
  const way = [x - body.x, y - body.y, z - body.z] as const;
  const distance = Math.hypot(...way) || 1;
  const thrust = Math.min(1, distance / 6);
  input.wx = (way[0] / distance) * thrust;
  input.wy = (way[1] / distance) * thrust;
  input.wz = (way[2] / distance) * thrust;
  input.btn = body.mode === Mode.walk ? Button.up : 0;
  return distance;
}

const stop = ({ input }: Player) => Object.assign(input, { wx: 0, wy: 0, wz: 0, btn: 0 });

// ---- heavy load ----

/** Both stand on the landing board, each at its end of the twig. */
function standAtLoad({ game, both }: Couple) {
  both.forEach((player, seat) => {
    const [x, y, z] = loadHandle(game.world, seat as 0 | 1);
    const ground = new Hit();
    game.world.nearest(x, y + 1, z, ground);
    const { nx, ny, nz, tag, ref } = ground;
    Object.assign(player.entity.body, { mode: Mode.walk, x, y: y + 1, z, vx: 0, vy: 0, vz: 0, nx, ny, nz, tag, ref });
    stop(player);
  });
}

/** Both fly side by side to where the task sends them, `apart` cm from each other. */
function flyLoaded({ both }: Couple, apart: number = CARRY.length) {
  both.forEach((player, seat) => {
    const at = player.entity.duty?.at;
    if (at) flyTo(player, [at[0] + (seat ? -0.5 : 0.5) * apart, at[1], at[2]]);
  });
}

test('heavy load: both take an end, fly side by side through the rings and drop it', () => {
  const couple = startCouple();
  const { game, ada, bora } = couple;
  for (const { entity } of couple.both) placeInAir(entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(game, 0.2, couple.both);
  begin(couple, 'carry');
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['take', 'take']);
  assert.ok(ada.entity.duty!.at![0] > bora.entity.duty!.at![0], 'each has an end of its own');
  let fastest = 0;
  let hasCarried = false;
  const seconds = playUntilDone(couple, 'carry', (_second, tick) => {
    caring(couple);
    if (tick === 0) standAtLoad(couple);
    if (ada.entity.duty!.n < 1) return;
    flyLoaded(couple);
    fastest = Math.max(fastest, Math.hypot(ada.entity.body.vx, ada.entity.body.vz));
    hasCarried ||= ada.entity.act === Act.carry && bora.entity.act === Act.carry;
  });
  assert.ok(seconds > 8, `${seconds} s`);
  assert.ok(fastest > 15 && fastest < 30, `with the load they are slow: ${fastest}`);
  assert.ok(hasCarried, 'everybody sees that they carry something');
  const parts = partsOf(ada, 'carry');
  assert.deepEqual([parts[0], parts.at(-2), parts.at(-1)], ['take', 'bring', 'drop']);
  assert.ok(ada.messages('jointevent').some(({ e }) => e === 'lifted'));
  assert.equal(ada.messages('jointevent').filter(({ e }) => e === 'slipped').length, 0, 'nobody has let go');
  assert.deepEqual([ada.entity.handicap, bora.entity.handicap], [1, 1], 'afterwards both are as fast as before');
  assert.notEqual(ada.entity.act, Act.carry);
});

test('heavy load: whoever takes it alone has to wait, and lets go by walking away', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  begin(couple, 'carry');
  standAtLoad(couple);
  placeInAir(bora.entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(game, 0.5, both, () => caring(couple));
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['hold', 'take']);
  placeInAir(ada.entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(game, 0.5, both, () => caring(couple));
  assert.deepEqual([ada.entity.duty!.part, ada.entity.duty!.n], ['take', 0]);
});

test('heavy load: whoever hurries ahead gets slow, loses the end and has to catch it', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  begin(couple, 'carry');
  const [x, y, z] = ringAt(game.world, 'carry', 0);
  standAtLoad(couple);
  advance(game, 0.3, both, () => caring(couple));
  assert.equal(ada.entity.duty!.n, 1);
  placeInAir(ada.entity, x + 4, y, z - 30);
  placeInAir(bora.entity, x - 4, y, z - 30);
  // one flies on, the other one does not
  stop(bora);
  advance(game, 4, both, () => {
    caring(couple);
    flyTo(ada, [x, y, z + 300]);
    return ada.entity.duty!.part === 'catch';
  });
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['catch', 'hold']);
  const distance = Math.sqrt(ada.entity.distanceSquaredTo(bora.entity.body));
  assert.ok(distance > CARRY.stretch && distance < CARRY.stretch + 16, `it is not torn away far: ${distance}`);
  advance(game, 0.2, both);
  const { e, id } = ada.messages('jointevent').at(-1);
  assert.deepEqual([e, id], ['slipped', ada.entity.id]);
  const { n } = ada.entity.duty!;
  // the one who holds it alone hardly gets ahead
  const before = bora.entity.body.z;
  advance(game, 1.5, both, () => {
    caring(couple);
    stop(ada);
    flyTo(bora, [x, y, z + 300]);
  });
  assert.ok(bora.entity.body.z - before < 30, `${bora.entity.body.z - before}`);
  stop(bora);
  advance(game, 5, both, () => {
    caring(couple);
    const { body } = bora.entity;
    flyTo(ada, [body.x, body.y - 6, body.z]);
    return ada.entity.duty!.part === 'bring';
  });
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['bring', 'bring']);
  assert.equal(ada.entity.duty!.n, n, 'what has been done is not lost');
});

test('heavy load: when nobody holds it any more, it lies on the board again', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  begin(couple, 'carry');
  standAtLoad(couple);
  advance(game, 0.3, both, () => caring(couple));
  assert.equal(ada.entity.duty!.n, 1);
  both.forEach(({ entity }, index) => {
    placeInAir(entity, MEADOW.x + index * CARRY.length, MEADOW.y, MEADOW.z);
    entity.body.mode = Mode.down;
  });
  advance(game, 0.1, both);
  for (const { entity } of both) entity.body.mode = Mode.fly;
  advance(game, 0.5, both, () => caring(couple));
  assert.equal(ada.entity.duty!.k, 'carry');
  assert.equal(ada.entity.duty!.n, 0);
  assert.equal(bora.entity.duty!.part, 'take');
});

test('the way of the load and the way of the young bees are free', () => {
  const { world } = createGame({ bees: 0 });
  const surface = new Hit();
  const ringsOf = (k: string) =>
    Array.from({ length: RINGS[k]! }, (_, index) => ringAt(world, k, index).slice(0, 3) as unknown as Place);
  const ways: [string, Place[], number][] = [
    ['carry', [...ringsOf('carry'), loadGoal(world).slice(0, 3) as unknown as Place], 6],
    ['convoy', ringsOf('convoy'), 15],
  ];
  for (const [k, way, room] of ways) {
    for (let index = 1; index < way.length; index++) {
      const [from, to] = [way[index - 1]!, way[index]!];
      for (let share = 0; share <= 1; share += 0.05) {
        const point = from.map((value, axis) => value + (to[axis]! - value) * share) as unknown as Place;
        const { d } = world.nearest(...point, surface);
        assert.ok(d > room, `${k}: ${d.toFixed(1)} cm at ${point.map(Math.round)}`);
      }
    }
  }
});

// ---- lantern ----

test('lantern: only what is gathered in the light counts, and half-way the two change places', () => {
  const couple = startCouple({ day: 0.9 });
  const { game, ada, bora, both } = couple;
  game.sky.night = 1;
  const keepNight = () => {
    game.sky.night = 1;
    caring(couple);
    for (const { entity } of both) Object.assign(entity, { nectar: Math.min(entity.nectar, 0.5), pollen: 0 });
  };
  const flowers = findFlowers(game);
  begin(couple, 'lantern');
  const gatherInLight = (gatherer: Player, bearer: Player, tick: number, distance: number) => {
    drinkFrom(game, gatherer, flowers, tick);
    stop(bearer);
    const { x, y, z } = gatherer.entity.body;
    placeInAir(bearer.entity, x + distance, y + 6, z);
  };
  advance(game, 4, both, (elapsed) => {
    keepNight();
    gatherInLight(ada, bora, Math.round(elapsed * 30), 60);
    return undefined;
  });
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['dark', 'near']);
  assert.equal(ada.entity.duty!.n, 0, 'nothing is found in the dark');
  playUntilDone(couple, 'lantern', (_second, tick) => {
    keepNight();
    const isFirst = ada.entity.duty!.part === 'pick' || ada.entity.duty!.part === 'dark';
    const [gatherer, bearer] = isFirst ? [ada, bora] : [bora, ada];
    gatherInLight(gatherer, bearer, tick, 12);
  });
  const change = ada.messages('jointevent').find(({ e }) => e === 'changed');
  assert.equal(change.id, ada.entity.id, 'the first one has the light now');
  assert.deepEqual(partsOf(ada, 'lantern', 'dark').slice(0, 2), ['pick', 'shine']);
  assert.ok(partsOf(bora, 'lantern').includes('pick'));
  assert.equal(LANTERN.units % 2, 0);
});

test('lantern: full baskets count as the own half', () => {
  const couple = startCouple({ day: 0.9 });
  const { game, ada, bora, both } = couple;
  ada.entity.pollen = 1;
  begin(couple, 'lantern');
  advance(game, 2.5, both, () => {
    game.sky.night = 1;
    caring(couple);
    placeInAir(ada.entity, MEADOW.x, MEADOW.y, MEADOW.z);
    placeInAir(bora.entity, MEADOW.x + 10, MEADOW.y, MEADOW.z);
  });
  assert.equal(ada.entity.duty!.n, LANTERN.units / 2);
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['shine', 'pick']);
});

// ---- convoy ----

test('convoy: one leads the young bees through the rings, the other one fetches those that stray', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  const fledglings = () => game.entities.filter(({ isFledgling }) => isFledgling);
  for (const { entity } of both) placeInAir(entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(game, 0.2, both);
  begin(couple, 'convoy');
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['meet', 'meet']);
  const [x, y, z] = ada.entity.duty!.at!;
  placeInAir(ada.entity, x, y, z);
  advance(game, 0.3, both, () => caring(couple));
  assert.equal(ada.entity.duty!.part, 'await');
  assert.equal(fledglings().length, 0, 'they come out when both are there');
  placeInAir(bora.entity, x + 8, y, z);
  const strayed = new Set<number>();
  playUntilDone(
    couple,
    'convoy',
    () => {
      caring(couple);
      const { part, at } = ada.entity.duty!;
      if (part === 'lead') flyTo(ada, [at![0], at![1], at![2]]);
      else stop(ada);
      const { foe } = bora.entity.duty!;
      if (foe) strayed.add(foe[0]);
      const stray = foe && game.byId.get(foe[0]);
      const { body } = stray ?? ada.entity;
      flyTo(bora, [body.x, body.y + (stray ? 1 : 9), body.z]);
    },
    { seconds: 120 },
  );
  const events = ada.messages('jointevent').map(({ e }) => e);
  assert.deepEqual(
    events,
    CONVOY.straysAfter.flatMap(() => ['strayed', 'fetched']),
  );
  assert.ok(strayed.size >= 1);
  assert.ok(partsOf(ada, 'convoy').includes('pause'), 'the leader waits for them');
  assert.ok(partsOf(bora, 'convoy').includes('fetch'));
  assert.equal(fledglings().length, CONVOY.young, 'nobody has been lost');
  advance(game, 40, both, () => caring(couple));
  assert.equal(fledglings().length, 0, 'they are at home again');
});

test('convoy: nobody can touch the young bees, and the colony does not count them', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  begin(couple, 'convoy');
  const [x, y, z] = ada.entity.duty!.at!;
  advance(game, 3, both, () => {
    caring(couple);
    placeInAir(ada.entity, x, y, z);
    placeInAir(bora.entity, x + 8, y, z);
  });
  const young = game.entities.filter(({ isFledgling }) => isFledgling);
  assert.equal(young.length, CONVOY.young);
  const hornet = game.spawnBot(Kind.hornet);
  const { hp } = young[0]!;
  game.combat.hurt(young[0]!, 50, hornet, 'bite');
  assert.equal(young[0]!.hp, hp);
  advance(game, 5, both, () => caring(couple));
  assert.ok(
    young.every((bee) => !bee.gone && !bee.name),
    'no bot is withdrawn or gets a name because of them',
  );
  game.joints.leave(ada.entity);
  assert.ok(young.every(({ bot }) => bot!.outing === null));
});

// ---- duet ----

/** Both stand in the entrance, beside each other. */
function standInEntrance({ game, both }: Couple) {
  both.forEach(({ entity }, index) => {
    const ground = new Hit();
    const [x, y, z] = [HIVE.x + (index ? -2.5 : 2.5), game.world.gate(0)[1] - 5, game.world.gate(5)[2]];
    game.world.nearest(x, y, z, ground);
    const { nx, ny, nz, tag, ref } = ground;
    Object.assign(entity.body, { mode: Mode.walk, x, y, z, vx: 0, vy: 0, vz: 0, nx, ny, nz, tag, ref });
  });
}

/** Presses the key whenever it is this player's turn. */
function playBeats({ both }: Couple) {
  for (const { entity, input } of both) {
    input.btn = entity.duty?.part === 'beat' && entity.hint === Hint.fan && !entity.mustRelease ? Button.use : 0;
  }
}

test('wing duet: the two fan in turn, faster with every beat, and cool the hive', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  placeInAir(ada.entity, MEADOW.x, MEADOW.y, MEADOW.z);
  advance(game, 0.2, both);
  begin(couple, 'duet');
  assert.equal(ada.entity.duty!.part, 'meet');
  standInEntrance(couple);
  advance(game, 0.3, both, () => caring(couple));
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['beat', 'listen']);
  assert.equal(bora.entity.hint, Hint.none, 'whoever listens has nothing to press');
  const before = game.colony.cooling;
  playUntilDone(couple, 'duet', () => {
    caring(couple);
    playBeats(couple);
  });
  assert.ok(game.colony.cooling > before + 1, `${game.colony.cooling}`);
  const beats = bora.messages('jointevent').filter(({ e }) => e === 'beat');
  assert.deepEqual(
    beats.map(({ n }) => n),
    Array.from({ length: DUET.beats }, (_, index) => index + 1),
  );
  beats.forEach(({ id }, index) => {
    assert.equal(id, both[index % 2]!.entity.id, 'in turn');
  });
  assert.ok(secondsOfBeat(DUET.beats - 1) < secondsOfBeat(0));
  assert.equal(secondsOfBeat(DUET.beats - 1), DUET.last);
});

test('wing duet: a beat that is held too long does not count, and the other one goes on', () => {
  const couple = startCouple();
  const { game, ada, bora, both } = couple;
  begin(couple, 'duet');
  standInEntrance(couple);
  ada.skilled = false;
  advance(game, 8, both, () => {
    caring(couple);
    if (ada.entity.duty!.part === 'beat') ada.input.btn = Button.use;
    return bora.entity.duty!.part === 'beat';
  });
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['listen', 'beat']);
  assert.equal(bora.entity.duty!.n, 0);
  advance(game, 0.2, both);
  assert.equal(bora.lastMessage('jointevent').e, 'missed');
});
