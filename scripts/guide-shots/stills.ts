// Single moments of the game: places, animals, the comb, and the display with a running task.
import type { Page } from 'playwright-core';
import { Kind } from '../../shared/constants.ts';
import { AREAS } from '../../shared/wild.ts';
import { CELLS_PER_SIDE, COMB } from '../../shared/world.ts';
import { BROOD_CELL, creatureView, director, HEALTHY_FORAGER, inPage, queenView } from '../film.ts';
import { DISPLAY_SIZE, type Picture, type Size, type Studio } from './studio.ts';

const DEFAULT_WAIT_MS = 1100;
/** Height above the ground when a shot gives none. */
const DEFAULT_HEIGHT = 70;
const FOREST_ZONE = 7;

interface Shot {
  name: string;
  size: Size;
  /** Where the player goes: [x, height above the surface, z], a cell of the comb, or in front of the first web. */
  position?: readonly [number, number, number];
  cell?: number;
  atFirstWeb?: boolean;
  /** Goes to the place that this task points to. */
  task?: string;
  /** The running task leads to this cell. */
  goal?: number;
  /** Where the player looks, as an angle around the vertical axis. */
  yaw?: number;
  /** Where the guide puts its number for the mark of the goal, in per cent of the picture. */
  markAt?: readonly [x: number, y: number];
  /** Development commands before the picture. */
  commands?: object[];
  /** Camera for every frame, made by `inPage`. */
  view?: string;
  /** An animal that is only drawn, made by `inPage`. */
  extra?: string;
  waitMs?: number;
  withDisplay?: boolean;
}

// ---- views (they run in the page, see film.ts) ----

function playerView(game: any, _seconds: number, dx: number, dy: number, dz: number, fov: number) {
  const { x, y, z } = game.predictor.view;
  return [x + dx, y + dy, z + dz, x, y, z, fov];
}

/** The nearest robber bee, seen from the side and a little from the front. */
function robberView(game: any, _seconds: number, distance: number) {
  const robber = game.threats.list.find((threat: any) => threat.kind === 'robber');
  if (!robber) return [260, 60, -420, 266, 61, -430, 0.6];
  const { x, y, z } = robber;
  const { hx, hz } = game.seen(robber.id);
  const angle = Math.atan2(hx, hz) + 1.1;
  return [x + Math.sin(angle) * distance, y + 0.6, z + Math.cos(angle) * distance, x, y - 0.1, z, 0.6];
}

interface LandscapeShot {
  x: number;
  z: number;
  cameraX: number;
  cameraZ: number;
  height: number;
  targetHeight: number;
}
function landscapeView({ world }: any, _seconds: number, shot: LandscapeShot) {
  const surface = (x: number, z: number) => Math.max(world.height(x, z), world.water(x, z));
  const { x, z, cameraX, cameraZ, height, targetHeight } = shot;
  return [cameraX, surface(cameraX, cameraZ) + height, cameraZ, x, surface(x, z) + targetHeight, z, 0.86];
}

function webView({ world }: any) {
  const web = world.webs[0];
  return [web.x + web.nx * 21 + 4, web.y - 2, web.z + web.nz * 21 + 4, web.x, web.y, web.z, 0.66];
}

function cellView({ world }: any, _seconds: number, cell: number, distance: number, side: number) {
  const [x, y, z, facing] = world.cell(cell);
  return [x + facing * distance, y + 0.6, z + side, x, y, z, 0.62];
}

function mothOnComb({ world }: any, _seconds: number, kind: number, cell: number) {
  const [x, y, z, facing] = world.cell(cell);
  return { kind, x: x + facing * 0.3, y, z, nx: facing, ny: 0, nz: 0, hx: 0, hy: 0.5, hz: 0.86 };
}

const constant = (_game: any, _seconds: number, value: unknown) => value;

// ---- shots ----

const WEST = Math.PI / 2;
/** Along the comb to the entrance. */
const TO_THE_EDGE = -2.55;

const CREATURE_SIZE = [720, 480] as const;
const PLACE_SIZE = [800, 500] as const;
const COMB_SIZE = [960, 600] as const;

/** One picture of a zone. `turn` is the direction of the camera, 0 is from the south. */
function zoneShot(zone: number, back: number, height: number, targetHeight: number, turn: number): Shot {
  const { x, z } = AREAS[zone]!;
  const rounded = (value: number) => Number(value.toFixed(1));
  return {
    name: `zone${zone}`,
    size: PLACE_SIZE,
    position: [x, 0, z],
    view: inPage(landscapeView, {
      x,
      z,
      cameraX: x + rounded(Math.sin(turn) * back),
      cameraZ: z + rounded(Math.cos(turn) * back),
      height,
      targetHeight,
    }),
  };
}

/** The display with a running task, once per language. */
const displayShot = (name: string): Shot => ({
  name,
  size: DISPLAY_SIZE,
  position: [150, 32, -170],
  yaw: WEST,
  markAt: [52, 75],
  withDisplay: true,
  commands: [{ duty: 'nectar', set: { nectar: 0.35, pollen: 0.4 } }],
});

/** Both sides of the middle comb, seen from the entrance. */
const cellOn = (side: 'left' | 'right', row: number, column: number) =>
  (side === 'left' ? 2 : 3) * CELLS_PER_SIDE + row * COMB.cols + column;

/** The display in the hive with a goal on the other side of the comb, once per language. */
const combShot = (name: string): Shot => ({
  name,
  size: DISPLAY_SIZE,
  cell: cellOn('left', 47, 44),
  goal: cellOn('right', 44, 40),
  yaw: TO_THE_EDGE,
  withDisplay: true,
  commands: [{ duty: 'feed', set: { age: 8 } }],
  // until the name of the task has left the middle of the picture
  waitMs: 2500,
});

const MOTH_CELL = BROOD_CELL + 124;

const SHOTS: Shot[] = [
  { name: 'hero', size: [1920, 900], position: [-690, 74, 250], view: inPage(playerView, -5.4, 0.5, 3.4, 0.52) },
  {
    name: 'queen',
    size: COMB_SIZE,
    cell: BROOD_CELL,
    view: inPage(queenView, Kind.queen, { distance: 4.4, side: 0.9, riseRate: 0, sideRate: 0 }),
    waitMs: 1600,
  },
  zoneShot(0, 70, 26, 2, 0.4),
  zoneShot(1, 80, 48, 26, 2.4),
  zoneShot(2, 90, 58, 24, -0.6),
  zoneShot(3, 190, 150, 104, 2.7),
  zoneShot(4, 70, 36, 14, 0.9),
  zoneShot(5, 230, 120, 50, 0.7),
  zoneShot(6, 330, 60, 2, 0.8),
  zoneShot(7, 260, 90, 60, -0.5),
  {
    name: 'crab',
    size: CREATURE_SIZE,
    position: [330, 40, 560],
    commands: [{ beast: Kind.crab, at: [0, 0, -6] }],
    view: inPage(creatureView, { kind: Kind.crab, distance: 3.2, height: 1.5, targetHeight: 0.1 }),
    waitMs: 1800,
  },
  {
    name: 'mantis',
    size: CREATURE_SIZE,
    position: [-780, 60, 280],
    commands: [{ beast: Kind.mantis, at: [0, 0, -9] }],
    view: inPage(creatureView, { kind: Kind.mantis, distance: 10, height: 4.5, targetHeight: 2 }),
    waitMs: 1800,
  },
  {
    name: 'dragonfly',
    size: CREATURE_SIZE,
    position: [950, 30, 800],
    commands: [{ beast: Kind.dragonfly, at: [0, 6, -20] }],
    view: inPage(creatureView, { kind: Kind.dragonfly, distance: 8, height: 3 }),
    waitMs: 700,
  },
  {
    name: 'lizard',
    size: CREATURE_SIZE,
    position: [720, 40, -160],
    commands: [{ beast: Kind.lizard, at: [0, 0, -30] }],
    view: inPage(creatureView, { kind: Kind.lizard, distance: 13, height: 5, targetHeight: 0.6 }),
    waitMs: 1500,
  },
  {
    name: 'frog',
    size: CREATURE_SIZE,
    position: [950, 40, 800],
    view: inPage(creatureView, { kind: Kind.frog, distance: 12, height: 4.5, targetHeight: 1 }),
    waitMs: 1800,
  },
  { name: 'spider', size: CREATURE_SIZE, atFirstWeb: true, view: inPage(webView) },
  {
    name: 'ant',
    size: CREATURE_SIZE,
    position: [900, 60, -900],
    task: 'ant',
    view: inPage(creatureView, { kind: Kind.ant, distance: 2.4, height: 1.3 }),
    waitMs: 1500,
  },
  {
    name: 'moth',
    size: CREATURE_SIZE,
    cell: BROOD_CELL,
    extra: inPage(mothOnComb, Kind.moth, MOTH_CELL),
    view: inPage(cellView, MOTH_CELL, 3.8, 1.4),
    waitMs: 900,
  },
  {
    name: 'bird',
    size: CREATURE_SIZE,
    position: [100, 250, 0],
    extra: inPage(constant, {
      kind: Kind.bird,
      mode: 0,
      x: 140,
      y: 330,
      z: -60,
      vx: 90,
      vy: 6,
      vz: 20,
      hx: 0.97,
      hy: 0.06,
      hz: 0.22,
    }),
    view: inPage(constant, [168, 322, -22, 140, 330, -60, 0.62]),
  },
  { name: 'cells', size: COMB_SIZE, cell: BROOD_CELL, view: inPage(cellView, BROOD_CELL, 5.2, 0.4), waitMs: 1500 },
  {
    name: 'grub',
    size: CREATURE_SIZE,
    position: [300, 16, 100],
    commands: [{ beast: Kind.grub, at: [0, -15, -9] }],
    view: inPage(creatureView, { kind: Kind.grub, distance: 4.8, height: 2.6 }),
    waitMs: 2600,
  },
  {
    name: 'robber',
    size: CREATURE_SIZE,
    position: [260, 60, -420],
    commands: [{ robber: [6, 1, -10], still: 1 }],
    view: inPage(robberView, 3.6),
    waitMs: 900,
  },
  {
    name: 'hornet',
    size: CREATURE_SIZE,
    position: [260, 60, -420],
    commands: [{ hornet: [6, 1, -10], still: 1 }],
    view: inPage(creatureView, {
      kind: Kind.hornet,
      distance: 5.8,
      height: 0.9,
      targetHeight: -0.2,
      fov: 0.6,
      angle: 1.1,
    }),
    waitMs: 900,
  },
];

const DISPLAY_SHOTS = [displayShot('hud-tr'), displayShot('hud-en'), combShot('combs-tr'), combShot('combs-en')];

// ---- taking the pictures ----

type Director = ReturnType<typeof director>;

/** Goes to the place a task points to and stops a little beside it. */
async function goToTask(page: Page, { evaluate, command }: Director, task: string) {
  await page.waitForTimeout(400);
  await command({ beast: Kind.ant, zone: FOREST_ZONE });
  await command({ duty: task });
  const isShown = `game.guide.duty&&game.guide.duty.k==='${task}'&&game.guide.duty.at`;
  await page.waitForFunction(isShown, undefined, { timeout: 5000 });
  const [x, y, z] = (await evaluate('game.guide.duty.at')) as [number, number, number];
  await command({ tp: [x + 14, y + 5, z + 6] });
}

async function goToPosition({ evaluate, command, teleport }: Director, shot: Shot) {
  if (shot.cell) {
    await command({ cell: shot.cell });
    return;
  }
  const position = shot.atFirstWeb
    ? await evaluate('(()=>{const w=game.world.webs[0];return [w.x+w.nx*60,w.y+16,w.z+w.nz*60]})()')
    : shot.position;
  if (!position) return;
  const [x, height, z] = position as [number, number, number];
  await teleport(x, height || DEFAULT_HEIGHT, z);
}

/**
 * Where the player hovers before the flower of the task, in cm. The numbers of the guide stand at fixed places of the
 * picture, so the flower has to be at the same one every time.
 */
const BEFORE_FLOWER = { east: 17, up: 9 };

async function goBeforeFlower(page: Page, { evaluate, command }: Director) {
  await page.waitForFunction('game.guide.step?.flower>=0', undefined, { timeout: 5000 });
  const [x, y, z] = (await evaluate('game.guide.step.target')) as [number, number, number];
  await command({ tp: [x + BEFORE_FLOWER.east, y + BEFORE_FLOWER.up, z] });
}

/** What has happened before the picture would cover it. */
const HIDE_NEWS = '.toast,.tip,.chat .cl{display:none!important}';
/** Two players who take the same picture one after the other do not meet. */
const AWAY = [-400, 90, 500] as const;

/** The mark may be this far from the place where the guide expects it, in per cent of the picture. */
const MARK_TOLERANCE = 2.5;

async function checkMark(page: Page, name: string, [x, y]: readonly [number, number]) {
  const [left, top] = await page.locator('.mk.goal .d').evaluate((mark) => {
    const box = mark.getBoundingClientRect();
    return [((box.x + box.width / 2) / innerWidth) * 100, ((box.y + box.height / 2) / innerHeight) * 100] as const;
  });
  if (Math.hypot(left - x, top - y) > MARK_TOLERANCE)
    console.log(`${name}: the mark is at ${left.toFixed(1)}, ${top.toFixed(1)}, take the picture again`);
}

/** Leads the task to a cell, with the arrows that otherwise show the way now and then. */
const leadTo = (cell: number) =>
  `void(()=>{const{guide,wayArrows}=game;
    guide.plan=()=>({messageKey:'steps.larva',target:guide.finder.cellPoint(${cell}),radius:0,cell:${cell}});
    wayArrows.update=()=>{};wayArrows.strength=1})()`;
const STOP_LEADING = 'void(delete game.guide.plan,delete game.wayArrows.update)';

async function takeShot(studio: Studio, page: Page, shot: Shot) {
  const actions = director(page);
  const { evaluate, command } = actions;
  const [width, height] = shot.size;
  await page.setViewportSize({ width, height });
  await evaluate(`document.documentElement.classList.toggle('photo',${!shot.withDisplay});film.view=film.extra=null`);
  await command({ set: { ...HEALTHY_FORAGER, pollen: 0.5 }, duty: 'free' });
  await goToPosition(actions, shot);
  if (shot.task) await goToTask(page, actions, shot.task);
  await page.waitForTimeout(700);
  for (const options of shot.commands ?? []) await command(options);
  if (shot.goal !== undefined) await evaluate(leadTo(shot.goal));
  else if (shot.withDisplay) await goBeforeFlower(page, actions);
  await page.waitForTimeout(300);
  // the game turns the view itself when the bee leaves the comb
  if (shot.yaw !== undefined) await evaluate(`game.input.yaw=${shot.yaw}`);
  await evaluate(`film.extra=${shot.extra ?? 'null'};film.view=${shot.view ?? 'null'}`);
  await page.waitForTimeout(shot.waitMs ?? DEFAULT_WAIT_MS);
  if (shot.withDisplay) {
    await page.addStyleTag({ content: HIDE_NEWS });
    await evaluate('hud.fest.clear()');
  }
  await evaluate('film.running=false');
  if (shot.markAt) await checkMark(page, shot.name, shot.markAt);
  await studio.save(page, shot.name);
  await evaluate('film.running=true');
  if (shot.goal !== undefined) await evaluate(STOP_LEADING);
  if (shot.withDisplay) await actions.teleport(...AWAY);
}

const localeOf = ({ name }: Shot) => (name.endsWith('-en') ? 'en-US' : 'tr-TR');

const toPicture = (shot: Shot): Picture => ({
  name: shot.name,
  take: (studio) => studio.withGame(localeOf(shot), (page) => takeShot(studio, page, shot)),
});

export const STILLS = SHOTS.map(toPicture);
/** One after the other: otherwise the players of both languages are at the same place. */
export const DISPLAYS = DISPLAY_SHOTS.map(toPicture);
