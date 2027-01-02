// Pictures of the livelier tasks: the first flight of the young, the firefly at night, and the two animals that come only
// with their task.
import type { Page } from 'playwright-core';
import { Kind } from '../../shared/constants.ts';
import { CELLS_PER_SIDE, COMB } from '../../shared/world.ts';
import { creatureView, director, HEALTHY_FORAGER, inPage } from '../film.ts';
import { type Picture, type Size, type Studio, showScene } from './studio.ts';

const WIDE: Size = [1280, 640];
const CREATURE_SIZE: Size = [720, 480];
const PATIENCE_MS = 20_000;
/** Until everybody is where they belong. */
const SETTLING_MS = 2200;

type Point = [x: number, y: number, z: number];

/** A game in which the task has begun. The player is in the air in front of the hive. */
async function beginTask(studio: Studio, size: Size, task: string) {
  const page = await studio.openGame('en-US');
  const actions = director(page);
  await showScene(page, size);
  await actions.teleport(60, 90, -520);
  await actions.command({ set: HEALTHY_FORAGER, taught: 1, wx: 'clear', duty: task });
  await waitFor(page, `game.guide.duty?.k==='${task}'`);
  return { page, ...actions };
}
const waitFor = (page: Page, condition: string) => page.waitForFunction(condition, undefined, { timeout: PATIENCE_MS });

interface FollowingShot {
  /** Position of the camera: behind the bee, to its right, and above it (cm). */
  back: number;
  aside: number;
  up: number;
  /** The camera looks at a point so far ahead of the bee and above it (cm). */
  ahead: number;
  above: number;
  fov: number;
  aperture: number;
}
/** Over the shoulder of the player, who looks straight ahead. */
function followingView(game: any, _seconds: number, shot: FollowingShot) {
  const { x, y, z } = game.predictor.view;
  const { yaw } = game.input;
  const [forwardX, forwardZ] = [-Math.sin(yaw), -Math.cos(yaw)];
  const camera = [
    x - forwardX * shot.back - forwardZ * shot.aside,
    y + shot.up,
    z - forwardZ * shot.back + forwardX * shot.aside,
  ];
  return [...camera, x + forwardX * shot.ahead, y + shot.above, z + forwardZ * shot.ahead, shot.fov, shot.aperture];
}

/** Hovers in front of a place and looks at it. */
async function hoverBefore(page: Page, place: string, distance: number, up: number) {
  const { evaluate, command } = director(page);
  const [x, y, z] = (await evaluate(place)) as Point;
  const own = (await evaluate('[game.self.x,game.self.z]')) as [number, number];
  const away = Math.hypot(own[0] - x, own[1] - z) || 1;
  const [outX, outZ] = [(own[0] - x) / away, (own[1] - z) / away];
  await command({ tp: [x + outX * distance, y + up, z + outZ * distance], set: HEALTHY_FORAGER });
  await evaluate(`game.input.yaw=${Math.atan2(outX, outZ)};game.input.pitch=0`);
}

const NEXT_PLACE = 'game.guide.duty.at.slice(0,3)';
/** A film shows neither rings nor lights. Here they belong to the picture, but the arrows of the way do not. */
const SHOW_LIGHTS = 'void(delete game.effects.mark,game.wayArrows.update=()=>{},game.wayArrows.strength=0)';
/** The firefly has left the tree of the hive behind when it waits for the third time. */
const LIGHTS_BEFORE = 2;

async function takeYoung(studio: Studio) {
  const { page, evaluate, command } = await beginTask(studio, WIDE, 'young');
  await waitFor(page, 'game.guide.duty.at');
  await command({ tp: await evaluate(NEXT_PLACE) });
  await waitFor(page, `game.guide.duty.part==='lead'`);
  await hoverBefore(page, NEXT_PLACE, 62, 1);
  const shot = { back: 11, aside: 5, up: 2.5, ahead: 16, above: 1.5, fov: 0.66, aperture: 0.2 };
  await evaluate(`${SHOW_LIGHTS};film.view=${inPage(followingView, shot)}`);
  await page.waitForTimeout(SETTLING_MS);
  await studio.save(page, 'young');
  await page.context().close();
}

async function takeLights(studio: Studio) {
  const { page, evaluate, command } = await beginTask(studio, WIDE, 'lights');
  await waitFor(page, 'game.guide.duty.at');
  for (let reached = 1; reached <= LIGHTS_BEFORE; reached++) {
    await command({ tp: await evaluate(NEXT_PLACE) });
    await waitFor(page, `game.guide.duty.n>=${reached}`);
  }
  await hoverBefore(page, NEXT_PLACE, 20, 2);
  const shot = { back: 11, aside: 4, up: 3, ahead: 14, above: -1, fov: 0.74, aperture: 0.15 };
  await evaluate(`${SHOW_LIGHTS};film.view=${inPage(followingView, shot)}`);
  await page.waitForTimeout(SETTLING_MS);
  await studio.save(page, 'lights');
  await page.context().close();
}

/** On the brood nest, on the side of the middle comb that the morning light reaches. */
const BROOD_CELL = 2 * CELLS_PER_SIDE + 40 * COMB.cols + 30;

/** The beetle from diagonally in front of it, above the comb on which it runs. */
function beetleView(game: any, _seconds: number, distance: number, ahead: number) {
  const beetle = game.seen(game.guide.duty.foe?.[0]);
  if (!beetle) return null;
  const { x, y, z, nx, hy, hz } = beetle;
  return [x + nx * distance, y + hy * ahead + 0.8, z + hz * ahead + 0.8, x, y, z, 0.6];
}

async function takeBeetle(studio: Studio) {
  const { page, evaluate, command } = await beginTask(studio, CREATURE_SIZE, 'beetle');
  await command({ cell: BROOD_CELL });
  await waitFor(page, `game.guide.duty.part==='chase'&&game.seen(game.guide.duty.foe?.[0])`);
  await evaluate(`film.view=${inPage(beetleView, 3.3, 1.8)}`);
  await page.waitForTimeout(SETTLING_MS);
  await studio.save(page, 'beetle');
  await page.context().close();
}

async function takeButterfly(studio: Studio) {
  const { page, evaluate } = await beginTask(studio, CREATURE_SIZE, 'butterfly');
  await waitFor(page, `game.seen(game.guide.duty.foe?.[0])`);
  const shot = { kind: Kind.butterfly, distance: 8.5, height: 3.5, angle: 0.9, fov: 0.62 };
  await evaluate(`film.view=${inPage(creatureView, shot)}`);
  await page.waitForTimeout(SETTLING_MS);
  await studio.save(page, 'butterfly');
  await page.context().close();
}

export const DAY_TASKS: Picture[] = [
  { name: 'young', take: takeYoung },
  { name: 'beetle', take: takeBeetle },
  { name: 'butterfly', take: takeButterfly },
];
export const NIGHT_TASKS: Picture[] = [{ name: 'lights', take: takeLights }];
