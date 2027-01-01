// Pictures of the year of the colony: the swarm and the young queens of spring, the snow and the mouse of winter, and the
// nest of the hornets in autumn.
import type { Page } from 'playwright-core';
import { Act, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Kind } from '../../shared/constants.ts';
import { NEST } from '../../shared/world.ts';
import { BROOD_CELL, creatureView, director, HEALTHY_FORAGER, inPage } from '../film.ts';
import { type Picture, type Studio, showScene } from './studio.ts';

const WIDE = [1280, 720] as const;
const COMB_SIZE = [960, 600] as const;
const CREATURE_SIZE = [720, 480] as const;
const PLACE_SIZE = [800, 500] as const;

/** A player who knows the lessons and has nothing to do, so that no marks are in the picture. */
const IDLE = { set: HEALTHY_FORAGER, taught: 1, duty: 'free', wx: 'clear' };

// ---- the swarm ----

const GATHERING_TIMEOUT_MS = 70_000;
/** Until all bees hang on the bark. */
const SETTLING_MS = 14_000;
/** At this share of the way (%) the swarm flies in the sun, with the tree of the hive behind it and no hornets around. */
const SUNNY_SHARE = 34;
const FLIGHT_TIMEOUT_MS = 60_000;
/** The player keeps so near to the queen, out of the picture: without an escort she would not fly on. */
const ESCORT_PLACE = [-6, 34, 26] as const;
const ESCORT_INTERVAL_MS = 700;

/** The bees on the bark, with the entrance beside them. */
function beardView(game: any, _seconds: number, distance: number, turn: number) {
  const { swarm } = game;
  const queen = game.seen(swarm.queenId);
  if (!queen || !swarm.seat) return null;
  const [outX, , outZ] = swarm.seat.out;
  const angle = Math.atan2(outZ, outX) + turn;
  const { x, y, z } = queen;
  return [x + Math.cos(angle) * distance, y - 4, z + Math.sin(angle) * distance, x, y - 10, z, 0.7];
}

/** The same swarm is taken twice: on the bark, and in flight. */
async function takeSwarm(studio: Studio) {
  const page = await studio.openGame('en-US');
  const { evaluate, command } = director(page);
  await showScene(page, COMB_SIZE);
  await command(IDLE);
  const [x, y, z] = (await evaluate('game.world.gate(70)')) as [number, number, number];
  await command({ tp: [x + 20, y + 24, z + 30] });
  await page.waitForTimeout(500);
  await command({ event: 'exodus' });
  await page.waitForFunction('game.swarm.seat!==null', undefined, { timeout: GATHERING_TIMEOUT_MS });
  await page.waitForTimeout(SETTLING_MS);
  await evaluate(`film.view=${inPage(beardView, 40, -0.5)}`);
  await page.waitForTimeout(500);
  await studio.save(page, 'beard');

  await page.waitForFunction(`game.swarm.stage==='flying'`, undefined, { timeout: GATHERING_TIMEOUT_MS });
  await showScene(page, WIDE);
  const follow = `(()=>{
    const queen=game.seen(game.swarm.queenId),[x,y,z]=${JSON.stringify(ESCORT_PLACE)};
    const escort={slay:${Kind.hornet},set:${JSON.stringify(HEALTHY_FORAGER)}};
    if(queen)game.net.send({t:'dev',tp:[queen.x+x,queen.y+y,queen.z+z],...escort});
  })()`;
  await evaluate(`window.escort=setInterval(()=>${follow},${ESCORT_INTERVAL_MS})`);
  await evaluate(`window.share=0;game.net.listen('event',({n})=>{window.share=n})`);
  const view = { kind: Kind.queen, distance: 58, height: 6, fov: 0.7, angle: 0.6 };
  await evaluate(`film.view=${inPage(creatureView, view)}`);
  await page.waitForFunction(`window.share>=${SUNNY_SHARE}`, undefined, { timeout: FLIGHT_TIMEOUT_MS });
  await studio.save(page, 'swarm');
  await page.context().close();
}

// ---- the cell of a young queen ----

function heirView({ world }: any, _seconds: number, cell: number) {
  const [x, y, z, facing] = world.cell(cell);
  return [x + facing * 5.2, y + 0.5, z + 2.6, x, y - 0.9, z + 0.3, 0.68];
}

async function takeHeirs(studio: Studio) {
  const page = await studio.openGame('en-US');
  const { evaluate, command } = director(page);
  await showScene(page, COMB_SIZE);
  await command({ ...IDLE, cell: BROOD_CELL });
  // the colony wants to divide, and its young queens have nearly grown up
  await command({ hive: { mood: 0.6 } });
  const findCell = `[...game.net.comb].findIndex((value)=>(value&15)===${Cell.queen})`;
  await page.waitForFunction(`${findCell}>=0`, undefined, { timeout: 5000 });
  await command({ hive: { growth: 0.95 } });
  const cell = (await evaluate(findCell)) as number;
  const [x, y, z, facing] = (await evaluate(`game.world.cell(${cell})`)) as [number, number, number, number];
  await command({ tp: [x + facing * 0.3, y - 1, z - 1.3], mode: Mode.walk });
  await evaluate(`film.view=${inPage(heirView, cell)}`);
  await page.waitForTimeout(2500);
  await studio.save(page, 'heirs');
  await page.context().close();
}

/** While a swarm is in the air no young queens grow up, so it comes last. */
export const SPRING: Picture[] = [
  { name: 'heirs', take: takeHeirs },
  { name: 'swarm', take: takeSwarm },
];

// ---- winter ----

/** The bee in the snow, and the entrance behind it. */
function snowView(game: any, _seconds: number) {
  const { x, y, z } = game.predictor.view;
  return [x - 7, y + 3.6, z + 9.5, x - 0.4, y + 1.9, z - 3, 0.78];
}

async function takeSnow(studio: Studio) {
  const page = await studio.openGame('en-US');
  const { evaluate, command } = director(page);
  await showScene(page, WIDE);
  const [x, y, z] = (await evaluate('game.world.gate(0)')) as [number, number, number];
  await command({ ...IDLE, hive: { snow: 0.9 } });
  // it comes down on the board in front of the entrance
  await command({ tp: [x - 1.5, y - 3, z + 9], mode: Mode.walk });
  await page.waitForTimeout(1200);
  await page.keyboard.down('KeyE');
  await evaluate(`game.input.yaw=0;film.view=${inPage(snowView)}`);
  await page.waitForTimeout(1500);
  await studio.save(page, 'winter');
  await page.context().close();
}

const MOUSE_CELL = 4800 * 3 + 46 * 60 + 30;

/** A mouse that is only drawn. It sits on the comb and sniffs. */
function mouseOnComb({ world }: any, seconds: number, kind: number, act: number, cell: number) {
  const [x, y, z, facing] = world.cell(cell);
  const pose = { mode: 1, act, actionTime: seconds, hurt: 0, speed: 0 };
  return { kind, x: x + facing * 1.25, y, z, nx: facing, ny: 0, nz: 0, hx: 0, hy: 0.3, hz: -0.95, ...pose };
}

function mouseView({ world }: any, _seconds: number, cell: number) {
  const [x, y, z, facing] = world.cell(cell);
  return [x + facing * 4.4, y + 6.4, z - 5.3, x + facing * 1.1, y, z - 0.5, 0.8];
}

async function takeMouse(studio: Studio) {
  const page = await studio.openGame('en-US');
  const { evaluate, command } = director(page);
  await showScene(page, CREATURE_SIZE);
  await command({ ...IDLE, cell: MOUSE_CELL - 600 });
  await evaluate(`film.extra=${inPage(mouseOnComb, Kind.mouse, Act.none, MOUSE_CELL)}`);
  await evaluate(`film.view=${inPage(mouseView, MOUSE_CELL)}`);
  await page.waitForTimeout(2500);
  await studio.save(page, 'mouse');
  await page.context().close();
}

export const WINTER: Picture[] = [
  { name: 'winter', take: takeSnow },
  { name: 'mouse', take: takeMouse },
];

// ---- the nest of the hornets ----

/** Prey for a nest of four storeys. */
const PREY = 24;

function logView({ world }: any, _seconds: number, x: number, z: number) {
  const ground = world.height(x, z);
  return [x - 70, ground + 62, z + 130, x, ground + 24, z, 0.8];
}

/** Where the camera stands and where it looks: along the axis of the log, above it, and to the side (cm). */
const IN_LOG = { from: [-29, 20, -5], to: [-9, 9, 0] } as const;

/** The comb inside the log, and the meadow in front of it. */
function paperView({ world }: any, _seconds: number, nest: typeof NEST, { from, to }: typeof IN_LOG) {
  const place = ([along, up, aside]: readonly [number, number, number]) => [
    nest.x + nest.ax * along - nest.az * aside,
    world.nestY + nest.ay * along + up,
    nest.z + nest.az * along + nest.ax * aside,
  ];
  return [...place(from), ...place(to), 0.95];
}

async function openNest(studio: Studio): Promise<Page> {
  const page = await studio.openGame('en-US', '&kind=1');
  const { command } = director(page);
  await command({ ...IDLE, prey: PREY });
  return page;
}

async function takeNest(studio: Studio) {
  const page = await openNest(studio);
  const { evaluate } = director(page);
  await showScene(page, WIDE);
  await evaluate(`film.view=${inPage(paperView, NEST, IN_LOG)}`);
  await page.waitForTimeout(5000);
  await studio.save(page, 'nest-comb');
  await page.context().close();
}

async function takeLog(studio: Studio) {
  const page = await openNest(studio);
  const { evaluate, teleport } = director(page);
  await showScene(page, PLACE_SIZE);
  await teleport(NEST.x, 80, NEST.z + 90);
  await evaluate(`film.view=${inPage(logView, NEST.x, NEST.z)}`);
  await page.waitForTimeout(2000);
  await studio.save(page, 'nest');
  await page.context().close();
}

export const AUTUMN: Picture[] = [
  { name: 'nest-comb', take: takeNest },
  { name: 'nest', take: takeLog },
];
