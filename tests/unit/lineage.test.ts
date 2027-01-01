// The lineage: what stays when a bee dies. Levels, the tree of inheritance with every effect, abilities of a life, fair
// fights, the notebook, the album, looks, and the tasks of young bees.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Album } from '../../server/album.ts';
import { isOutside } from '../../server/duty/catalog.ts';
import { nextDuty } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { applyLineage, levelOf, lineageOf, lineagePoints } from '../../server/lineage.ts';
import { Store } from '../../server/persist.ts';
import { pointsOf } from '../../server/ranking.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import { BALL, Button, DASH, DOWN_S, JOBS, Kind, LIFE_DAYS, MAX_PERKS } from '../../shared/constants.ts';
import {
  ABILITY_AT,
  abilityPlaces,
  allPoints,
  BRANCH_POINTS,
  BRANCHES_OF,
  earnedAbilities,
  FAIR_LEVELS,
  freePoints,
  GIFT,
  isLookOpen,
  LOOK_PLACES,
  LOOKS,
  lineageLevel,
  openedBetween,
  PLACE_AT,
  packStyle,
  pointsForLevel,
  pointsIn,
  SIDES,
  spentPoints,
  spread,
  styleOf,
  type Tree,
  wayToAbility,
} from '../../shared/lineage.ts';
import { bookPoints, CREATURES, ENTRIES, entryOf, entryPoints, PAGE_NAMES, PAGES } from '../../shared/notebook.ts';
import { FLOWERS, ZONE_KEYS } from '../../shared/world.ts';
import {
  advance,
  cellInFront,
  createGame,
  faceTowards,
  type GameSetup,
  MIDDLE_CELL,
  makeExperienced,
  Player,
  placeInAir,
  soilCellsAround,
  workOn,
} from './helpers.ts';

/** A grown player in the meadow. `tree`: what its lineage has given it. */
function startGrown(tree: Tree = {}, kind: number = Kind.bee, setup: GameSetup = {}) {
  const game = createGame({ bees: 4, ...setup });
  const player = new Player(game).join({ kind });
  const { entity } = player;
  if (kind === Kind.bee) game.emerge(entity);
  makeExperienced(entity);
  Object.assign(entity, { age: 22, energy: 90, hp: 100, heat: 37 });
  grant(player, tree);
  return { game, player, entity };
}

/** Gives the lineage of a player enough points for this tree. */
function grant({ entity }: Player, tree: Tree, level = 60) {
  const { profile } = entity.owner!;
  addPoints(entity, pointsForLevel(level) - lineagePoints(profile));
  lineageOf(profile)[entity.isHornet ? 'hornet' : 'bee'] = tree;
  applyLineage(entity);
}

/** Points of earlier lives. */
function addPoints({ owner }: Entity, points: number) {
  const { meta } = owner!.profile;
  levelOf(owner!.profile);
  const { all } = meta.tally!;
  all.xp.forager = (all.xp.forager ?? 0) + points / 10;
}

const request = (game: Game, player: Player, message: Record<string, unknown>) => {
  game.message(player.client, { t: 'lineage', ...message });
  return player.lastMessage('lineage');
};

// ---- rules ----

test('levels: the first one after a few tasks, the late ones after many lives', () => {
  for (const [level, points] of [
    [1, 50],
    [5, 1250],
    [10, 5000],
    [20, 20000],
    [30, 45000],
    [60, 180000],
    [100, 500000],
  ] as const) {
    assert.equal(pointsForLevel(level), points);
    assert.equal(lineageLevel(points), level);
    assert.equal(lineageLevel(points - 1), level - 1);
  }
  assert.equal(lineageLevel(-5), 0);
});

test('tree: a point for each level on both sides, until the branches are full', () => {
  for (const side of SIDES) {
    const places = BRANCHES_OF[side].length * BRANCH_POINTS;
    assert.equal(allPoints(7, side), 7);
    assert.equal(allPoints(999, side), places);
    for (const level of [1, 4, 17, 999]) {
      const tree = spread({}, level, side);
      assert.equal(spentPoints(tree, side), Math.min(level, places));
      assert.equal(freePoints(tree, level, side), 0);
      const sizes = BRANCHES_OF[side].map((branch) => pointsIn(tree, branch));
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, 'the points are spread evenly');
    }
  }
  const grown = spread({ sting: 6 }, 10, 'bee');
  assert.deepEqual([grown.sting, spentPoints(grown, 'bee')], [6, 10], 'what was chosen stays');
});

test('abilities come all through a life, and the lineage opens two more places', () => {
  assert.equal(ABILITY_AT.length, MAX_PERKS + PLACE_AT.length);
  assert.ok(ABILITY_AT.every((from, index) => index === 0 || from > ABILITY_AT[index - 1]!));
  assert.equal(earnedAbilities(ABILITY_AT[0] - 1, 0), 0);
  assert.equal(earnedAbilities(ABILITY_AT[0], 0), 1);
  assert.equal(earnedAbilities(1e6, 0), MAX_PERKS);
  assert.equal(earnedAbilities(1e6, PLACE_AT[0]), MAX_PERKS + 1);
  assert.equal(abilityPlaces(PLACE_AT[1]), MAX_PERKS + 2);
  assert.equal(wayToAbility(0, 0, 0), 0);
  assert.equal(wayToAbility(ABILITY_AT[0], 0, 0), 1);
  assert.equal(wayToAbility((ABILITY_AT[0] + ABILITY_AT[1]) / 2, 0, 1), 0.5);
  assert.equal(wayToAbility(1e6, 0, MAX_PERKS), 1);
});

test('looks: five for each place, they open one after the other and fit into two bytes', () => {
  for (const place of LOOK_PLACES) {
    const levels = LOOKS[place].map(([, level]) => level);
    assert.deepEqual(
      levels,
      [...levels].sort((a, b) => a - b),
    );
    assert.ok(isLookOpen(place, 0, 0), 'nobody has to wear something');
    assert.ok(isLookOpen(place, 1, levels[0]!) && !isLookOpen(place, 1, levels[0]! - 1));
    assert.ok(!isLookOpen(place, LOOKS[place].length + 1, 999));
  }
  const packed = packStyle({ crest: 3, shimmer: 5, flower: 0, trail: 2 });
  assert.ok(packed < 65536);
  assert.deepEqual(
    LOOK_PLACES.map((place) => styleOf(packed, place)),
    [3, 5, 0, 2],
  );
});

test('a level that opens something says what, and everything is opened once', () => {
  const all = openedBetween(0, 200);
  const looks = LOOK_PLACES.reduce((sum, place) => sum + LOOKS[place].length, 0);
  assert.equal(all.length, looks + PLACE_AT.length);
  let found = 0;
  for (let level = 1; level <= 200; level++) found += openedBetween(level - 1, level).length;
  assert.equal(found, all.length);
  assert.deepEqual(openedBetween(14, 15), [{ place: MAX_PERKS + 1 }]);
});

test('notebook: every page is complete and every entry is worth something', () => {
  assert.equal(PAGES.flower.length, FLOWERS.length);
  assert.equal(PAGES.zone.length, ZONE_KEYS.length);
  assert.equal(PAGES.creature.length, 13);
  assert.equal(new Set(CREATURES).size, CREATURES.length);
  const entries = PAGE_NAMES.flatMap((page) => PAGES[page].map((subject) => entryOf(page, subject)));
  assert.equal(new Set(entries).size, ENTRIES);
  assert.ok(entries.every((entry) => entryPoints(entry) > 0));
  assert.equal(entryPoints('flower:99'), 0);
  assert.equal(bookPoints({ 'flower:0': 1, 'flower:99': 1, 'moment:ball': 2 }), 20 + 100);
});

// ---- playing with a lineage ----

test('a new player reaches the first level with the first flight, and is told about every level', () => {
  const game = createGame({ bees: 4 });
  const player = new Player(game).join();
  const { entity } = player;
  advance(game, 1.2, [player]);
  assert.equal(player.messages('kin').length, 0);
  game.emerge(entity);
  Object.assign(entity, { energy: 90, heat: 37 });
  placeInAir(entity, 0, 60, 200);
  advance(game, 1.2, [player]);
  const [first] = player.messages('kin');
  assert.ok(first, 'the first flight is worth a level');
  assert.ok(first.lv >= 1 && first.from === 0 && first.free === first.lv, JSON.stringify(first));
  const before = player.messages('kin').length;
  game.gain(entity, 'forager', pointsForLevel(first.lv + 2) / 10);
  advance(game, 1.2, [player]);
  const last = player.lastMessage('kin');
  assert.equal(player.messages('kin').length, before + 1, 'several levels at once are one message');
  assert.ok(last.lv > first.lv && last.from === first.lv);
  assert.equal(entity.kin, last.lv);
  assert.equal(player.lastMessage('me').kin, last.lv);
});

test('a player from before the lineages gets the level of all earlier points at once, with one introduction', () => {
  const store = new Store(':memory:');
  const { id, token } = store.keys.create();
  const tally = { xp: { forager: 2000 }, hornet: 0, deeds: {} };
  const meta = { lives: 7, best: 12, seen: 0, inv: 'X', tally: { all: tally, week: tally, no: 1 } };
  store.put(id, { name: 'Old', bee: null, hornet: null, meta });
  const game = createGame({ store });
  const player = new Player(game).join({ token });
  advance(game, 2.2, [player]);
  const told = player.messages('kin');
  assert.equal(told.length, 1);
  assert.deepEqual([told[0].from, told[0].lv], [-1, 20]);
  assert.equal(game.store.get(id)!.meta.tally!.all.xp.forager, 2000);
});

test('points go into the tree: one by one, evenly, per side, and never more than there are', () => {
  const { game, player, entity } = startGrown({}, Kind.bee);
  grant(player, {}, 12);
  assert.equal(request(game, player, { do: 'open' }).level, 12);
  for (let i = 0; i < 11; i++) request(game, player, { do: 'spend', side: 'bee', branch: 'wing' });
  assert.deepEqual(
    request(game, player, { do: 'open' }).trees,
    { bee: { wing: 10 }, hornet: {} },
    'a full branch is full',
  );
  request(game, player, { do: 'spend', side: 'bee', branch: 'claw' });
  request(game, player, { do: 'spend', side: 'hornet', branch: 'claw' });
  const { trees } = request(game, player, { do: 'spread', side: 'bee' });
  assert.deepEqual(trees.hornet, { claw: 1 }, 'the claw belongs to the hornet');
  assert.equal(spentPoints(trees.bee, 'bee'), 12);
  assert.equal(spentPoints(request(game, player, { do: 'spend', side: 'bee', branch: 'sting' }).trees.bee, 'bee'), 12);
  assert.deepEqual(entity.tree, trees.bee, 'it works at once');
  const stored = game.store.get(player.account)!.meta.lineage!;
  assert.deepEqual(stored.bee, trees.bee);
});

test('points can be taken back between two lives, but not in the middle of one', () => {
  const { game, player, entity } = startGrown({ sting: 10 });
  assert.equal(request(game, player, { do: 'open' }).open.bee, false);
  assert.equal(request(game, player, { do: 'reset', side: 'bee' }).trees.bee.sting, 10);
  grantHornet(player, { claw: 4 });
  assert.equal(request(game, player, { do: 'open' }).open.hornet, true, 'the other side is free');
  assert.deepEqual(request(game, player, { do: 'reset', side: 'hornet' }).trees.hornet, {});
  entity.cause = 'age';
  game.fall(entity, null);
  assert.equal(request(game, player, { do: 'open' }).open.bee, true);
  assert.deepEqual(request(game, player, { do: 'reset', side: 'bee' }).trees.bee, {});
  request(game, player, { do: 'spend', side: 'bee', branch: 'honey' });
  game.message(player.client, { t: 'reborn', trait: '' });
  assert.deepEqual(player.entity.tree, { honey: 1 });
});

const grantHornet = ({ entity }: Player, tree: Tree) => {
  lineageOf(entity.owner!.profile).hornet = tree;
};

test('the start screen can open the lineage with the key of the browser', () => {
  const { game, player } = startGrown({ wing: 3 });
  const { token } = player;
  game.save(player.entity);
  player.leave();
  const visitor = new Player(game);
  game.message(visitor.client, { t: 'peek', token });
  const { me } = visitor.lastMessage('peek');
  assert.deepEqual([me.kin, me.free.bee, me.free.hornet], [60, 47, 30]);
  assert.equal(request(game, visitor, { do: 'open', token }).trees.bee.wing, 3);
  assert.equal(request(game, visitor, { do: 'spend', side: 'bee', branch: 'wing', token }).trees.bee.wing, 4);
  const stranger = new Player(game);
  assert.equal(request(game, stranger, { do: 'open', token: 'nobody' }), undefined);
});

test('looks: only what the level has opened, and others see it', () => {
  const { game, player, entity } = startGrown();
  grant(player, {}, 24);
  assert.equal(request(game, player, { do: 'look', place: 'crest', choice: 4 }).look.crest, undefined);
  assert.equal(request(game, player, { do: 'look', place: 'crest', choice: 3 }).look.crest, 3);
  assert.equal(request(game, player, { do: 'look', place: 'trail', choice: 1 }).look.trail, 1);
  entity.refresh();
  assert.equal(styleOf(entity.net.style, 'crest'), 3);
  assert.equal(styleOf(entity.net.style, 'trail'), 1);
  assert.equal(entity.net.kin, 24);
  request(game, player, { do: 'look', place: 'crest', choice: 0 });
  entity.refresh();
  assert.equal(styleOf(entity.net.style, 'crest'), 0);
});

// ---- effects ----

test('a full branch makes a blow twelve percent stronger and a wound eleven percent lighter', () => {
  const damageOf = (attackerTree: Tree, victimTree: Tree) => {
    const { game, entity: bee } = startGrown(attackerTree);
    const other = new Player(game).join({ name: 'Hornet', kind: Kind.hornet });
    makeExperienced(other.entity);
    grant(other, victimTree);
    other.entity.hp = 100;
    game.combat.hurt(other.entity, 20, bee, 'sting');
    return 100 - other.entity.hp;
  };
  assert.ok(Math.abs(damageOf({}, {}) - 20) < 1e-6);
  assert.ok(Math.abs(damageOf({ sting: 10 }, {}) - 22.4) < 1e-6);
  assert.ok(Math.abs(damageOf({ sting: 5 }, {}) - 21.2) < 1e-6);
  assert.ok(Math.abs(damageOf({}, { claw: 10 }) - 17.8) < 1e-6);
  const advantage = damageOf({ sting: 10 }, {}) / damageOf({}, { claw: 10 });
  assert.ok(advantage > 1.25 && advantage < 1.3, `a full branch is worth ${advantage.toFixed(2)}`);
  const { game, entity } = startGrown({ claw: 10 });
  game.combat.hurt(entity, 20, null, 'frog');
  assert.equal(entity.hp, 80, 'the claw of a bee does nothing');
});

test('nobody is born a master in a fight: what was inherited counts for work only', () => {
  const { entity } = startGrown();
  entity.xp.guard = 400;
  entity.inherited = { guard: 400 };
  assert.deepEqual([entity.level('guard'), entity.fighting, entity.experience], [5, 0, 0]);
  entity.xp.guard += 48;
  assert.deepEqual([entity.fighting, entity.experience], [2, 48]);
});

test('wings: faster, longer in the air, and the rain does not force them down', () => {
  const fly = (tree: Tree) => {
    const { game, player, entity } = startGrown(tree, Kind.bee, { day: 0.45 });
    entity.duty = null;
    const hover = () => {
      placeInAir(entity, 0, 90, 300);
      return false;
    };
    advance(game, 10, [player], hover);
    const dry = { energy: 90 - entity.energy, speed: entity.speed };
    game.sky.force = 'storm';
    advance(game, 60, [player], () => {
      Object.assign(entity, { energy: 90, hp: 100, heat: 37 });
      return hover();
    });
    return { ...dry, wet: entity.wet };
  };
  const plain = fly({});
  const winged = fly({ wing: 10 });
  assert.ok(Math.abs(winged.speed / plain.speed - 1.08) < 0.01, `speed ${winged.speed / plain.speed}`);
  assert.ok(Math.abs(winged.energy / plain.energy - 0.75) < 0.03, `energy ${winged.energy / plain.energy}`);
  assert.ok(plain.wet > 0.9, `wet ${plain.wet}`);
  assert.ok(winged.wet <= GIFT.rain + 1e-6);
});

test('wings: the last gift is a second dash', () => {
  const dashes = (tree: Tree) => {
    const { game, player, entity } = startGrown(tree);
    placeInAir(entity, 0, 120, 300);
    player.input = { ...player.input, wx: 1 };
    advance(game, 0.5, [player]);
    let count = 0;
    let before = entity.body.rush;
    advance(game, 2, [player], (elapsed) => {
      player.input.btn = Math.floor(elapsed * 10) % 2 ? Button.dash : 0;
      if (entity.body.rush > before) count++;
      before = entity.body.rush;
      return false;
    });
    return count;
  };
  assert.equal(dashes({ wing: 9 }), 1);
  assert.equal(dashes({ wing: 10 }), 2);
});

test('sting: a hit makes the dash ready again, at most every five seconds', () => {
  const { game, entity } = startGrown({ sting: 10 });
  const hornet = game.spawnBot(Kind.hornet);
  hornet.bot!.role = 'idle';
  const strike = () => {
    placeInAir(entity, 0, 120, 300);
    placeInAir(hornet, 0, 120, 302);
    faceTowards(entity, hornet);
    hornet.hp = 100;
    entity.body.dash = DASH.cool;
    Object.assign(entity, { attackCooldown: 0, strikeIn: 1e-7, strikeTarget: hornet });
    game.combat.step(entity, 1 / 30);
    return entity.body.dash;
  };
  assert.equal(strike(), 0);
  assert.equal(strike(), DASH.cool, 'not twice in a row');
  game.time += GIFT.springBack;
  assert.equal(strike(), 0);
});

test('endurance: less cold, less hunger, more time to be saved and a longer life', () => {
  const { game, entity } = startGrown({ endurance: 10 });
  const plain = new Player(game).join({ name: 'Plain' }).entity;
  makeExperienced(plain);
  game.emerge(plain);
  for (const bee of [entity, plain]) {
    Object.assign(bee, { age: 22, energy: 50, heat: 37, hp: 60, lastHurt: -99 });
    game.stand(bee, game.world.cell(MIDDLE_CELL + (bee === plain ? 6 : 0)));
  }
  advance(game, 10);
  const use = (50 - entity.energy) / (50 - plain.energy);
  const recovery = (entity.hp - 60) / (plain.hp - 60);
  assert.ok(Math.abs(use - 0.75) < 0.02, `hunger ${use}`);
  assert.ok(Math.abs(recovery - 1.25) < 0.03, `recovery ${recovery}`);
  assert.deepEqual([entity.lifeDays, plain.lifeDays], [LIFE_DAYS + GIFT.days, LIFE_DAYS]);
  game.fall(entity, null);
  game.fall(plain, null);
  assert.deepEqual([entity.downSeconds, plain.downSeconds], [DOWN_S + GIFT.wounded, DOWN_S]);
  assert.ok(Math.abs(game.selfState(entity).workProgress - 1) < 1e-6, 'the ring starts full');
});

test('endurance: a bee that sits outside in the cold stays warmer', () => {
  const heatAfter = (tree: Tree) => {
    const { game, entity } = startGrown(tree, Kind.bee, { season: 2.7, day: 0.3 });
    const y = game.world.height(0, 260);
    Object.assign(entity.body, { mode: Mode.walk, x: 0, y: y + 0.4, z: 260, nx: 0, ny: 1, nz: 0 });
    advance(game, 120, [], () => {
      entity.energy = 90;
      return false;
    });
    return entity.heat;
  };
  const plain = heatAfter({});
  const tough = heatAfter({ endurance: 10 });
  assert.ok(tough - plain > 2, `${plain.toFixed(1)} °C and ${tough.toFixed(1)} °C`);
});

test('honey: a fuller crop and fuller baskets, filled and emptied faster', () => {
  const trip = (tree: Tree) => {
    const { entity } = startGrown(tree);
    return { crop: entity.cropFactor, baskets: entity.basketFactor, rate: entity.skill('forager') };
  };
  const plain = trip({});
  const full = trip({ honey: 10 });
  assert.ok(Math.abs(full.crop / plain.crop - 1.25) < 1e-9);
  assert.ok(Math.abs(full.baskets / plain.baskets - 1.25) < 1e-9);
  assert.ok(Math.abs(full.rate / plain.rate - 1.25) < 1e-9);
});

test('honey: more levels of pollen reach the comb', () => {
  const stored = (tree: Tree) => {
    const { game, entity } = startGrown(tree);
    entity.pollen = 1;
    for (let cell = MIDDLE_CELL; entity.pollen > 0 && cell < MIDDLE_CELL + 3; cell++) {
      game.colony.set(cell, Cell.clean, 0);
      const isDone = () => entity.pollen <= 0 || game.colony.level(cell) >= 15;
      workOn(game, entity, Hint.storePollen, cell, isDone);
    }
    assert.equal(entity.pollen, 0);
    return entity.stat.pollen ?? 0;
  };
  assert.equal(stored({}), 20);
  assert.equal(stored({ honey: 10 }), 25);
});

test('hive: good timing serves the cell next to it as well', () => {
  const cleaned = (tree: Tree) => {
    const { game, player, entity } = startGrown(tree);
    game.stand(entity, game.world.cell(MIDDLE_CELL));
    soilCellsAround(game, entity);
    entity.duty = null;
    const cell = cellInFront(game, entity);
    const around = [cell, ...neighbors(cell, [])];
    const experience = entity.xp.cleaner;
    player.input.btn = Button.use;
    advance(game, 4, [player], () => (entity.stat.clean ?? 0) > 0);
    const dirty = around.filter((one) => game.colony.type(one) === Cell.dirty).length;
    return { cells: around.length - dirty, count: entity.stat.clean, gained: entity.xp.cleaner - experience };
  };
  const plain = cleaned({ hive: 4 });
  const skilled = cleaned({ hive: 5 });
  assert.deepEqual([plain.cells, plain.count], [1, 1]);
  assert.deepEqual([skilled.cells, skilled.count], [2, 2]);
  assert.ok(Math.abs(skilled.gained - plain.gained) < 1e-6, 'the second cell teaches nothing');
});

test('hive: a quarter faster, and the last gift carries the bees around along', () => {
  const { game, player, entity } = startGrown({ hive: 10 });
  const plain = startGrown().entity;
  assert.ok(Math.abs(entity.skill('nurse') / plain.skill('nurse') - 1.25) < 1e-9);
  assert.equal(entity.skill('guard'), plain.skill('guard'));
  const friend = new Player(game).join({ name: 'Friend' });
  game.emerge(friend.entity);
  const stranger = new Player(game).join({ name: 'Stranger' });
  game.emerge(stranger.entity);
  game.stand(entity, game.world.cell(MIDDLE_CELL));
  game.stand(friend.entity, game.world.cell(MIDDLE_CELL + 5));
  game.stand(stranger.entity, game.world.cell(MIDDLE_CELL - 29));
  advance(game, 1.2, [player]);
  assert.ok(friend.entity.cheeredUntil > game.time);
  assert.ok(stranger.entity.cheeredUntil <= game.time);
  assert.ok(entity.cheeredUntil <= game.time, 'nobody cheers for itself');
});

test('claw: once in a life a hornet bursts out of the ball when its heat becomes deadly', () => {
  const { game, entity: hornet } = startGrown({ claw: 5 }, Kind.hornet);
  placeInAir(hornet, 0, 100, 300);
  const surround = () => {
    for (let i = 0; i < 12; i++) {
      const bee = game.spawnBot(Kind.bee);
      placeInAir(bee, Math.cos(i) * 2, 100 + Math.sin(i * 2), 300 + Math.sin(i) * 2);
      game.combat.cling(bee, hornet);
    }
    hornet.ballTemperature = BALL.lethal + 1;
    Object.assign(hornet, { ballHeatIn: 0, ballStingIn: 9 });
  };
  surround();
  const { hp } = hornet;
  game.combat.step(hornet, 1 / 30);
  assert.equal(hornet.clingers.size, 0);
  assert.ok(hornet.hp === hp && hornet.ballTemperature < BALL.lethal);
  surround();
  game.combat.step(hornet, 1 / 30);
  assert.ok(hornet.clingers.size > 0 && hornet.hp < hp, 'only once');
});

test('claw: the last gift carries two prey to the nest', () => {
  const { game, entity: hornet } = startGrown({ claw: 10 }, Kind.hornet);
  const kill = () => {
    const bee = game.spawnBot(Kind.bee);
    Object.assign(hornet, { holding: bee });
    Object.assign(bee, { holder: hornet, heldSeconds: 99 });
    bee.body.mode = Mode.held;
    game.combat.step(hornet, 1 / 30);
  };
  placeInAir(hornet, 0, 100, 300);
  kill();
  assert.equal(hornet.prey, 1);
  kill();
  assert.equal(hornet.prey, 2);
  const { fed } = game.nest;
  game.nest.feed(hornet);
  game.nest.feed(hornet);
  assert.deepEqual([hornet.prey, game.nest.fed - fed], [0, 2]);
});

// ---- fairness ----

test('a much younger lineage is no fair opponent: the blow counts, but it gives no points', () => {
  const { game, player, entity } = startGrown({}, Kind.hornet);
  const victim = new Player(game).join({ name: 'Young' });
  game.emerge(victim.entity);
  makeExperienced(victim.entity);
  const bite = (level: number) => {
    grant(player, {}, level);
    Object.assign(victim.entity, { hp: 100, age: 22, heat: 37, energy: 90 });
    placeInAir(entity, 0, 120, 300);
    placeInAir(victim.entity, 0, 120, 302);
    faceTowards(entity, victim.entity);
    const before = entity.xp.guard;
    Object.assign(entity, { strikeIn: 1e-7, strikeTarget: victim.entity });
    game.combat.step(entity, 1 / 30);
    assert.ok(victim.entity.hp < 100, 'it hurts all the same');
    return entity.xp.guard - before;
  };
  const young = victim.entity.kin;
  assert.ok(bite(young + FAIR_LEVELS) > 0);
  assert.equal(bite(young + FAIR_LEVELS + 1), 0);
  advance(game, 0.2, [player]);
  assert.equal(player.lastMessage('unfair').by, 'Young');
});

// ---- notebook ----

test('the notebook remembers the first time of everything, once', () => {
  const { game, player, entity } = startGrown();
  const entries = () => Object.keys(lineageOf(entity.owner!.profile).book ?? {});
  const flower = game.world.flowers.find(({ species }) => game.world.open[species])!;
  advance(game, 1.2, [player], () => {
    placeInAir(entity, flower.x, flower.y + 40, flower.z);
    return false;
  });
  assert.ok(entries().includes(`zone:${flower.zone}`));
  assert.ok(entries().includes('season:1'));
  const spider = game.wild.spawn(Kind.mantis, flower.zone, true)!;
  Object.assign(spider.animal.body, { x: entity.body.x + 40, y: entity.body.y, z: entity.body.z });
  advance(game, 1.2, [player]);
  assert.ok(entries().includes(`creature:${Kind.mantis}`));
  const points = lineagePoints(entity.owner!.profile);
  const league = entity.owner!.profile.meta.tally!.all;
  const before = pointsOf(league);
  game.count(entity, 'dance', 1);
  assert.equal(lineagePoints(entity.owner!.profile), points + 50);
  assert.equal(pointsOf(league), before, 'the league does not count it');
  game.count(entity, 'dance', 1);
  assert.equal(lineagePoints(entity.owner!.profile), points + 50);
  advance(game, 0.2, [player]);
  assert.deepEqual(
    player.messages('note').filter(({ k }) => k === 'moment:dance'),
    [{ t: 'note', k: 'moment:dance', pts: 50 }],
  );
});

test('a life that lasts to its end is a moment of its own', () => {
  const { game, entity } = startGrown();
  entity.age = LIFE_DAYS + 0.1;
  entity.cause = 'age';
  game.fall(entity, null);
  assert.ok('moment:fulllife' in lineageOf(entity.owner!.profile).book!);
});

// ---- album ----

test('the album keeps the card of every life, and can be opened by its owner only', () => {
  const { game, player, entity } = startGrown();
  game.gain(entity, 'forager', 12.5);
  entity.cause = 'frog';
  game.die(entity, null);
  game.message(player.client, { t: 'album' });
  const [life, ...others] = player.lastMessage('album').l;
  assert.equal(others.length, 0);
  assert.deepEqual([life.cause, life.points, life.kind], ['frog', 125, Kind.bee]);
  game.message(player.client, { t: 'album', id: life.id });
  const { card } = player.lastMessage('album');
  assert.deepEqual([card.cause, card.pts, card.name], ['frog', 125, 'Test']);
  const stranger = new Player(game).join({ name: 'Stranger' });
  game.message(stranger.client, { t: 'album', id: life.id });
  assert.equal(stranger.lastMessage('album').card, null);
});

test('the latest lives and the best ones stay in the album', () => {
  const store = new Store(':memory:');
  const { album } = store;
  assert.ok(album instanceof Album);
  for (let life = 1; life <= 100; life++)
    album.add('someone', { kind: 0, date: life, pts: life === 3 ? 9999 : life, age: 1, cause: 'age' });
  album.add('other', { kind: 1, date: 1, pts: 1, age: 1, cause: 'bird' });
  const lives = album.of('someone');
  assert.equal(lives.length, 31, 'the latest thirty are also the best ones here, besides the record');
  assert.deepEqual([lives[0]!.ended, lives.at(-1)!.points], [100, 9999]);
  assert.equal(album.of('other').length, 1);
});

// ---- lives ----

test('half of the experience passes on, and the next abilities have to be earned anew', () => {
  const { game, player, entity } = startGrown();
  game.gain(entity, 'forager', 100);
  advance(game, 1.2, [player]);
  assert.equal(entity.perks.length + entity.picks, ABILITY_AT.filter((from) => from <= 100).length);
  entity.cause = 'age';
  game.fall(entity, null);
  game.message(player.client, { t: 'reborn', trait: '' });
  const child = player.entity;
  assert.equal(child.xp.forager, 50);
  advance(game, 1.2, [player]);
  assert.deepEqual([child.experience, child.perks.length + child.picks], [0, 0]);
});

test('a life from before the lineages keeps its abilities, and only its own experience counts for new ones', () => {
  const store = new Store(':memory:');
  const { id, token } = store.keys.create();
  const first = createGame({ store });
  const player = new Player(first).join({ token, name: 'Old' });
  first.emerge(player.entity);
  makeExperienced(player.entity);
  Object.assign(player.entity.xp, { forager: 130, guard: 30 });
  player.entity.perks = ['swift', 'armor', 'quick', 'thrift', 'scout'];
  first.save(player.entity);
  const profile = store.get(id) ?? store.get(player.account)!;
  delete profile.bee!.inherited;
  profile.meta.legacies = {
    bee: { xp: { forager: 100 }, perks: [], trait: '', card: null },
    hornet: { xp: {}, perks: [], trait: '', card: null },
  };
  store.put(player.account, profile);
  const second = createGame({ store });
  const back = new Player(second).join({ token: player.token });
  advance(second, 1.2, [back]);
  assert.equal(back.entity.experience, 60);
  assert.deepEqual([back.entity.perks.length, back.entity.picks], [5, 0]);
});

// ---- tasks of the phases ----

test('young bees spend at least two fifths of their tasks outside, in fair weather', () => {
  const TASKS = 400;
  for (const [phase, age] of [
    ['cleaner', 1.5],
    ['nurse', 7],
    ['builder', 15],
  ] as const) {
    const { game, entity } = startGrown({}, Kind.bee, { bees: 12, hornets: true });
    Object.assign(game.colony, { gate: 0.2 });
    for (let cell = 0; cell < 60; cell++) game.colony.set(MIDDLE_CELL + cell, Cell.dirty, 0);
    entity.age = age;
    let outside = 0;
    let inRow = 0;
    let longest = 0;
    const names = new Set<string>();
    for (let i = 0; i < TASKS; i++) {
      nextDuty(game, entity);
      const name = entity.duty!.k;
      names.add(name);
      const isOut = isOutside(name);
      if (isOut) outside++;
      inRow = isOut ? 0 : inRow + 1;
      longest = Math.max(longest, inRow);
    }
    const share = outside / TASKS;
    assert.ok(share >= 0.4 && share < 0.75, `${phase}: ${(share * 100).toFixed(0)} % outside`);
    assert.ok(longest <= 3, `${phase}: ${longest} tasks inside in a row`);
    assert.ok(names.size >= 8, `${phase}: ${[...names].join()}`);
  }
});

test('every job has a name that the card of a life can show', () => {
  const { game, entity } = startGrown();
  const card = game.card(entity);
  assert.equal(card.lv.length, JOBS.length);
  assert.equal(card.pts, 0);
});
