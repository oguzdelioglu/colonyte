// Wounded bees: they stay where they lie, and helpers save them wherever that is, without circling around them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { FLOWERS, Surface } from '../../shared/world.ts';
import { advance, combCell, createGame, Player } from './helpers.ts';

const LESSONS_DONE = 3;
const FULL_TURN = Math.PI * 2;
/** Nearer than this a helper counts as beside the patient, in cm. */
const BESIDE = 14;
const MIDDLE_ROW = 40;
const MIDDLE_COLUMN = 30;

function addForager(game: Game) {
  const player = new Player(game).join({ kind: Kind.bee });
  advance(game, 0.2, [player]);
  const { entity } = player;
  game.emerge(entity);
  entity.owner!.profile.meta.taught = LESSONS_DONE;
  Object.assign(entity, { age: 22, energy: 90, hp: 100, heat: 37 });
  return player;
}

function putInAir(entity: Entity, x: number, y: number, z: number) {
  Object.assign(entity, { energy: 90, hp: 100, heat: 37 });
  Object.assign(entity.body, { x, y, z, vx: 0, vy: 0, vz: 0, mode: Mode.fly });
}

function flowerPlace({ world }: Game): number[] {
  const { x, y, z } = world.flowers.find(
    (flower) => world.open[flower.species] && FLOWERS[flower.species]!.nectar && flower.x > 100,
  )!;
  return [x, y + 3, z];
}

function pondPlace({ world }: Game): number[] {
  for (let x = -1500; x < 1500; x += 20)
    for (let z = -1500; z < 1500; z += 20)
      if (world.water(x, z) > world.height(x, z) + 3) return [x, world.water(x, z) + 10, z];
  throw new Error('no pond');
}

/** Wounds the player and calls for help. Returns the seconds until the rescue and the turns of all helpers. */
function waitForHelp(game: Game, player: Player) {
  const patient = player.entity;
  // the game notices that everyone has moved
  advance(game, 0.3, [player]);
  game.combat.hurt(patient, 999, null, 'hornet');
  game.message(player.client, { t: 'help' });
  const angles = new Map<Entity, number>();
  let turned = 0;
  const seconds = advance(game, 50, [player], () => {
    for (const helper of game.entities) {
      if (helper.bot?.patient !== patient) continue;
      const x = helper.body.x - patient.body.x;
      const z = helper.body.z - patient.body.z;
      if (Math.hypot(x, z) > BESIDE) continue;
      const angle = Math.atan2(x, z);
      const change = angle - (angles.get(helper) ?? angle);
      turned += Math.abs(Math.atan2(Math.sin(change), Math.cos(change)));
      angles.set(helper, angle);
    }
    return patient.hp > 0;
  });
  return { seconds, turns: turned / FULL_TURN };
}

const OUTSIDE_PLACES: Record<string, (game: Game) => number[]> = {
  'on the ground': ({ world }) => [300, world.height(300, 100) + 30, 100],
  'on a flower': flowerPlace,
  'in the pond': pondPlace,
};

for (const [name, placeIn] of Object.entries(OUTSIDE_PLACES))
  test(`bots save a wounded player ${name} and do not circle around them`, () => {
    const game = createGame({ bees: 12 });
    const player = addForager(game);
    const [x, y, z] = placeIn(game) as [number, number, number];
    putInAir(player.entity, x, y, z);
    const helpers = game.entities.filter(({ bot, isBee }) => bot && isBee).slice(0, 5);
    for (const [index, helper] of helpers.entries()) {
      game.emerge(helper);
      putInAir(helper, x + 60 + index * 15, y + 30, z + 40);
    }
    const { seconds, turns } = waitForHelp(game, player);
    assert.ok(player.entity.hp > 0, 'nobody helped');
    assert.ok(seconds < 25, `${seconds.toFixed(1)} s`);
    assert.ok(turns < 4, `${turns.toFixed(1)} turns`);
  });

// bots live on one face of the comb: the others have to fly around it
const FACES: [string, number, number][] = [
  ['on their side of the comb', 2, 2],
  ['on the other side of the comb', 2, 3],
  ['on another comb', 2, 4],
  ['on the outermost side', 0, 3],
];

for (const [name, face, home] of FACES)
  test(`bots save a wounded player ${name}`, () => {
    for (const seed of [7, 8, 9]) {
      const game = createGame({ bees: 6, seed });
      const player = addForager(game);
      game.stand(player.entity, game.world.cell(combCell(face, MIDDLE_ROW, MIDDLE_COLUMN)));
      for (const [index, helper] of game.entities.filter(({ bot, isBee }) => bot && isBee).entries()) {
        if (helper.kind !== Kind.bee) continue;
        helper.bot!.side = home;
        game.stand(helper, game.world.cell(combCell(home, 30 + index * 3, 24)));
        Object.assign(helper, { energy: 90, hp: 100, heat: 37 });
      }
      const { seconds, turns } = waitForHelp(game, player);
      assert.ok(player.entity.hp > 0, `seed ${seed}: nobody helped`);
      assert.ok(seconds < 30, `seed ${seed}: ${seconds.toFixed(1)} s`);
      assert.ok(turns < 4, `seed ${seed}: ${turns.toFixed(1)} turns`);
    }
  });

test('a player on a flower is offered the rescue before the nectar', () => {
  const game = createGame({ bees: 0 });
  const [victim, rescuer] = [addForager(game), addForager(game)];
  const [x, y, z] = flowerPlace(game) as [number, number, number];
  putInAir(victim.entity, x, y, z);
  advance(game, 0.3, [victim, rescuer]);
  game.combat.hurt(victim.entity, 999, null, 'hornet');
  advance(game, 1.5, [victim, rescuer]);
  putInAir(rescuer.entity, x, y, z);
  rescuer.input.wy = -1;
  const isBeside = () => rescuer.entity.body.mode === Mode.walk;
  advance(game, 3, [victim, rescuer], isBeside);
  rescuer.input.wy = 0;
  advance(game, 0.3, [victim, rescuer]);
  assert.equal(rescuer.entity.body.tag, Surface.flower);
  assert.equal(rescuer.entity.hint, Hint.rescue);
  assert.equal(rescuer.entity.hintTarget, victim.entity.id);
});

test('a wounded or dead bee does not move, whatever keys are held', () => {
  const game = createGame({ bees: 0 });
  const player = addForager(game);
  const { entity } = player;
  putInAir(entity, 300, game.world.height(300, 100) + 5, 100);
  game.combat.hurt(entity, 999, null, 'hornet');
  advance(game, 2, [player]);
  assert.equal(entity.body.mode, Mode.down);
  const holdKeys = (seconds: number) => {
    const { x, y, z } = entity.body;
    Object.assign(player.input, { wx: 1, wy: 0.4, wz: 0.6, btn: Button.sprint | Button.up | Button.dash });
    advance(game, seconds, [player]);
    assert.ok(Math.hypot(entity.body.x - x, entity.body.y - y, entity.body.z - z) < 0.05);
  };
  holdKeys(5);
  game.die(entity, null);
  advance(game, 0.2, [player]);
  holdKeys(3);
});
