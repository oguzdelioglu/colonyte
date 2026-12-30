// Timed work: one press does one unit, the release is judged on the server, holding or tapping the key gains nothing.

import assert from 'node:assert/strict';
import test from 'node:test';
import type { Role } from '../../server/bots.ts';
import { force } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { BRIGHT_ZONE, GRADE, WORK } from '../../shared/rules.ts';
import type { Flower } from '../../shared/world.ts';
import { advance, createGame, MIDDLE_CELL, Player, soilCellsAround } from './helpers.ts';

/** Grades of a finished or abandoned press in the 'work' message. */
const EARLY = 0;
const PLAIN = 1;
const FINE = 2;

/** A bee standing on dirty cells with the cleaning task. */
function startCleaner(skilled = true) {
  const game = createGame({ bees: 2 });
  const player = new Player(game).join();
  const bee = player.entity;
  game.emerge(bee);
  bee.age = 1;
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  soilCellsAround(game, bee);
  force(game, bee, 'clean');
  Object.assign(bee, { energy: 60, hp: 100, heat: 36 });
  player.skilled = skilled;
  advance(game, 0.2, [player]);
  assert.equal(bee.hint, Hint.clean);
  const cellsCleaned = () => bee.stat.clean ?? 0;
  return { game, player, bee, cellsCleaned };
}

test('holding the key finishes one unit only, slowly and for less', () => {
  const { game, player, bee, cellsCleaned } = startCleaner(false);
  player.input.btn = Button.use;
  const seconds = advance(game, 12, [player], () => cellsCleaned() > 0);
  const skill = bee.xp.cleaner;
  assert.ok(seconds > WORK.clean / bee.skill('cleaner'), `${seconds}`);
  assert.ok(Math.abs(skill - GRADE.plain) < 1e-6, `${skill}`);
  assert.ok(bee.mustRelease);
  advance(game, 12, [player]);
  assert.equal(cellsCleaned(), 1, 'the next cell needs a new press');
  player.input.btn = 0;
  advance(game, 0.2, [player]);
  assert.ok(!bee.mustRelease);
  player.input.btn = Button.use;
  advance(game, 12, [player]);
  assert.equal(cellsCleaned(), 2);
  assert.deepEqual(
    player.messages('work').map((message) => message.q),
    [PLAIN, PLAIN],
  );
});

test('releasing in the bright zone finishes at once with a bonus and builds a run', () => {
  const { game, player, bee, cellsCleaned } = startCleaner();
  player.input.btn = Button.use;
  const energyBefore = bee.energy;
  const seconds = advance(game, 6, [player], () => cellsCleaned() > 0);
  assert.ok(seconds < WORK.clean / bee.skill('cleaner'), `${seconds}`);
  assert.ok(Math.abs(bee.xp.cleaner - GRADE.fine) < 1e-6);
  assert.ok(bee.energy > energyBefore);
  advance(game, 6, [player], () => cellsCleaned() === 3);
  advance(game, 0.1, [player]);
  assert.deepEqual(
    player.messages('work').map((message) => [message.q, message.n]),
    [
      [FINE, 1],
      [FINE, 2],
      [FINE, 3],
    ],
  );
});

test('tapping and early releases never finish anything', () => {
  const { game, player, bee, cellsCleaned } = startCleaner(false);
  for (let tap = 0; tap < 40; tap++) {
    player.input.btn = Button.use;
    advance(game, 0.2, [player]);
    player.input.btn = 0;
    advance(game, 0.07, [player]);
  }
  assert.equal(cellsCleaned(), 0);
  player.input.btn = Button.use;
  advance(game, 1, [player]);
  player.input.btn = 0;
  advance(game, 0.2, [player]);
  assert.equal(cellsCleaned(), 0);
  assert.equal(player.lastMessage('work').q, EARLY);
  assert.equal(bee.work, 0);
});

test('a late release keeps the progress, the next press finishes it as plain work', () => {
  const { game, player, bee, cellsCleaned } = startCleaner(false);
  player.input.btn = Button.use;
  advance(
    game,
    8,
    [player],
    () => bee.zoneStart > 0 && bee.work > bee.zoneStart + bee.zoneWidth + BRIGHT_ZONE.grace * 2,
  );
  player.input.btn = 0;
  advance(game, 0.5, [player]);
  assert.equal(cellsCleaned(), 0);
  assert.ok(bee.work > bee.zoneStart);
  player.input.btn = Button.use;
  advance(game, 6, [player], () => cellsCleaned() > 0);
  advance(game, 0.1, [player]);
  assert.equal(cellsCleaned(), 1);
  assert.equal(player.lastMessage('work').q, PLAIN);
});

test('the bright zone moves from press to press and always fits on the ring', () => {
  const { game, player, bee } = startCleaner();
  const positions = new Set<string>();
  player.input.btn = Button.use;
  advance(game, 14, [player], () => {
    if (!bee.zoneStart) return;
    positions.add(bee.zoneStart.toFixed(3));
    assert.ok(bee.zoneStart >= BRIGHT_ZONE.from && bee.zoneStart + bee.zoneWidth <= BRIGHT_ZONE.to + BRIGHT_ZONE.max);
  });
  assert.ok(positions.size > 3, [...positions].join());
});

test('a press used on one flower does not drink from the next', () => {
  const { game, bee } = startCleaner(false);
  const { world, flora } = game;
  const [first, second] = world.flowers.filter(
    (flower) => world.open[flower.species] && flora.nectar[flower.id]! > 0.3,
  );
  assert.ok(first && second);
  /** Stands on a flower and holds the given buttons. */
  const standOn = (flower: Flower, button: number, seconds: number) => {
    Object.assign(bee.body, {
      mode: Mode.walk,
      x: flower.x + flower.nx * 0.4,
      y: flower.y + flower.ny * 0.4,
      z: flower.z + flower.nz * 0.4,
      nx: flower.nx,
      ny: flower.ny,
      nz: flower.nz,
      vx: 0,
      vy: 0,
      vz: 0,
    });
    for (let tick = 0; tick < seconds * 30; tick++) {
      bee.hint = Hint.nectar;
      bee.hintTarget = flower.id;
      bee.input.btn = button;
      game.acts.run(bee, 1 / 30);
    }
  };
  bee.nectar = 0;
  standOn(first, Button.use, 0.3);
  const fromFirst = bee.nectar;
  assert.ok(fromFirst > 0);
  standOn(second, Button.use, 0.5);
  assert.equal(bee.nectar, fromFirst);
  standOn(second, 0, 0.1);
  standOn(second, Button.use, 0.3);
  assert.ok(bee.nectar > fromFirst);
});

test('a cell on which a player works stays with the player: bots leave it, bees that walk by do not interrupt', () => {
  const { game, player, bee, cellsCleaned } = startCleaner(false);
  const cell = bee.hintTarget;
  const bots = ['cleaner', 'idle'].map((role) => game.spawnBot(Kind.bee, role as Role));
  for (const bot of bots) game.stand(bot, game.world.cell(cell));
  const [cleaner, neighbour] = bots as [Entity, Entity];
  Object.assign(cleaner.bot!, { state: 'work', side: 2, target: cell, timer: 99, focus: { hint: Hint.clean, cell } });
  neighbour.energy = 20;
  bee.nectar = 0.5;
  player.input.btn = Button.use;
  advance(game, 12, [player], () => {
    game.stand(neighbour, game.world.cell(cell));
    return cellsCleaned() > 0;
  });
  assert.equal(cellsCleaned(), 1);
  assert.equal(game.colony.type(cell), Cell.clean);
});

test('a cell in front of a player is not taken by a bot before the player presses the key', () => {
  const { game, player, cellsCleaned, bee } = startCleaner(false);
  const cell = bee.hintTarget;
  const cleaner = game.spawnBot(Kind.bee, 'cleaner');
  game.stand(cleaner, game.world.cell(cell));
  Object.assign(cleaner.bot!, { state: 'work', side: 2, target: cell, timer: 99, focus: { hint: Hint.clean, cell } });
  advance(game, 12, [player]);
  assert.equal(game.colony.type(cell), Cell.dirty);
  assert.equal(cellsCleaned(), 0);
});

test('the virtual workers of the colony leave the cell of a player alone', () => {
  const { game, player, bee } = startCleaner(false);
  const { colony } = game;
  const cell = bee.hintTarget;
  for (let i = 0; colony.count[Cell.dirty]! < 400; i++) if (i !== cell) colony.set(i, Cell.dirty);
  advance(game, 60, [player]);
  assert.ok(colony.count[Cell.dirty]! < 300, 'the virtual workers clean other cells');
  assert.equal(colony.type(cell), Cell.dirty);
});
