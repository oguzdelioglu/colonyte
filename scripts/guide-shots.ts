// Takes the pictures of the guide: with the real server and the real engine, without the display. No sound, no window.
// node scripts/guide-shots.ts [name,name,…]   → client/src/guide/img/<name>.webp (needs cwebp)
// Environment: DAY (0..1), the time of day
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import type { Frame, Page } from 'playwright-core';
import { Mode } from '../shared/actions.ts';
import { cellSide } from '../shared/comb.ts';
import { Kind } from '../shared/constants.ts';
import { cornerCell } from '../shared/family.ts';
import { packStyle } from '../shared/lineage.ts';
import { AREAS } from '../shared/wild.ts';
import { NEST } from '../shared/world.ts';
import { collectErrors, launch } from './browser.ts';
import { BROOD_CELL, creatureView, director, HEALTHY_FORAGER, inPage, installFilm, queenView } from './film.ts';
import { halfOf, sitDown } from './halves.ts';
import { offsetFor, stage } from './stage.ts';
import { exitAfter } from './timeout.ts';
import { PAD_IDS, VirtualPad } from './virtual-pad.ts';

const OUTPUT = 'client/src/guide/img';
const RAW = '.shots/guide';
const TIME_LIMIT_MS = 170_000;
/** Pages that take pictures at the same time. */
const MAX_PAGES = 3;
/** Late summer. */
const SEASON = 1.38;
const DEFAULT_WAIT_MS = 1100;
/** Height above the ground when a shot gives none. */
const DEFAULT_HEIGHT = 70;
const FOREST_ZONE = 7;

interface Shot {
  name: string;
  size: readonly [width: number, height: number];
  /** Where the player goes: [x, height above the surface, z], a cell of the comb, or in front of the first web. */
  position?: readonly [number, number, number];
  cell?: number;
  atFirstWeb?: boolean;
  /** Goes to the place that this task points to. */
  task?: string;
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

function hornetNestView({ world }: any, _seconds: number, x: number, z: number) {
  const ground = world.height(x, z);
  return [x - 70, ground + 62, z + 130, x, ground + 24, z, 0.8];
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

const CREATURE_SIZE = [720, 480] as const;
const PLACE_SIZE = [800, 500] as const;
const COMB_SIZE = [960, 600] as const;
const DISPLAY_SIZE = [1600, 900] as const;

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
  withDisplay: true,
  commands: [{ duty: 'nectar', set: { nectar: 0.35, pollen: 0.4 } }],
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
  displayShot('hud-tr'),
  displayShot('hud-en'),
  zoneShot(0, 70, 26, 2, 0.4),
  zoneShot(1, 80, 48, 26, 2.4),
  zoneShot(2, 90, 58, 24, -0.6),
  zoneShot(3, 190, 150, 104, 2.7),
  zoneShot(4, 70, 36, 14, 0.9),
  zoneShot(5, 230, 120, 50, 0.7),
  zoneShot(6, 330, 60, 2, 0.8),
  zoneShot(7, 260, 90, 60, -0.5),
  { name: 'nest', size: PLACE_SIZE, position: [1300, 80, -1000], view: inPage(hornetNestView, NEST.x, NEST.z) },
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

function saveAsWebp(name: string, width: number) {
  const quality = width > 1000 ? '80' : '78';
  const files = [`${RAW}/${name}.png`, '-o', `${OUTPUT}/${name}.webp`];
  const result = spawnSync('cwebp', ['-quiet', '-q', quality, '-m', '6', '-sharp_yuv', ...files]);
  if (result.status) console.log(name, String(result.stderr));
}

async function takeShot(page: Page, shot: Shot) {
  const actions = director(page);
  const { evaluate, command } = actions;
  const [width, height] = shot.size;
  await page.setViewportSize({ width, height });
  await evaluate(`document.documentElement.classList.toggle('photo',${!shot.withDisplay});film.view=film.extra=null`);
  await command({ set: { ...HEALTHY_FORAGER, pollen: 0.5 }, duty: 'free' });
  await goToPosition(actions, shot);
  // the numbers of the guide stand at fixed places of the picture, so the view is always to the west
  if (shot.withDisplay) await evaluate('game.input.yaw=Math.PI/2');
  if (shot.task) await goToTask(page, actions, shot.task);
  await page.waitForTimeout(700);
  for (const options of shot.commands ?? []) await command(options);
  await evaluate(`film.extra=${shot.extra ?? 'null'};film.view=${shot.view ?? 'null'}`);
  await page.waitForTimeout(shot.waitMs ?? DEFAULT_WAIT_MS);
  if (shot.withDisplay) await evaluate('hud.fest.clear()');
  await evaluate('film.running=false');
  await page.screenshot({ path: `${RAW}/${shot.name}.png` });
  await evaluate('film.running=true');
  saveAsWebp(shot.name, width);
}

// ---- two players at one screen ----

/** Once per language. */
const SHARED_SCREENS = [
  { name: 'couch-tr', locale: 'tr-TR' },
  { name: 'couch-en', locale: 'en-US' },
];

/** One player is on the way to the flowers, and the other one works in the brood nest. */
async function takeSharedScreen({ name, locale }: (typeof SHARED_SCREENS)[number]) {
  const [width, height] = DISPLAY_SIZE;
  const page = await (await browser.newContext({ locale, viewport: { width, height } })).newPage();
  errorLists.push(collectErrors(page));
  await VirtualPad.install(page);
  await page.addInitScript(sitDown({ knowsTour: true }));
  await page.goto(`${game.url}/couch/?q=high`);
  const halves = await Promise.all([halfOf(page, 1), halfOf(page, 2)]);
  const isPlaying = `game.joined&&game.self&&!document.querySelector('#veil').classList.contains('on')`;
  for (const half of halves) {
    await half.waitForFunction('window.ready===true', undefined, { timeout: 40_000 });
    await half.evaluate(`document.querySelector('.m-go .btn').click()`);
    await half.waitForFunction(isPlaying, undefined, { timeout: 15_000 });
  }
  const pad = new VirtualPad(page);
  await pad.plug(PAD_IDS.xbox);
  await pad.press('north');
  const send = (half: Frame, options: object) =>
    half.evaluate(`game.net.send(${JSON.stringify({ t: 'dev', ...options })})`);
  const [outside, inside] = halves as [Frame, Frame];
  const ground = (await outside.evaluate('game.world.height(150,-170)')) as number;
  await send(outside, { set: { ...HEALTHY_FORAGER, pollen: 0.5, nectar: 0.35 }, tp: [150, ground + 32, -170] });
  await send(inside, { set: { ...HEALTHY_FORAGER, age: 8 }, cell: BROOD_CELL });
  await page.waitForTimeout(500);
  await send(outside, { duty: 'nectar' });
  await send(inside, { duty: 'feed' });
  await outside.evaluate('game.input.yaw=Math.PI/2');
  // until the news of the arrival are gone
  await page.waitForTimeout(4500);
  for (const half of halves) await half.evaluate('hud.fest.clear()');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${RAW}/${name}.png` });
  saveAsWebp(name, width);
}

// ---- the window of the lineage ----

const LINEAGE_WINDOWS = [
  { name: 'lineage-tr', locale: 'tr-TR', x: 150 },
  { name: 'lineage-en', locale: 'en-US', x: 210 },
];
/** Skill of several lives, and how its points are shared out. Some are left to give. */
const LINEAGE_SKILL = 3700;
const LINEAGE_TREE = { wing: 10, sting: 5, honey: 6, hive: 1, endurance: 2 };
const LINEAGE_LOOK = { shimmer: 2, flower: 2 };

/** The tree of a player with some lives behind, open above the meadow. */
async function takeLineage({ name, locale, x }: (typeof LINEAGE_WINDOWS)[number]) {
  const [width, height] = DISPLAY_SIZE;
  const page = await openGame(locale);
  const { evaluate, command, teleport } = director(page);
  await page.setViewportSize({ width, height });
  await command({ set: HEALTHY_FORAGER, duty: 'free', gain: LINEAGE_SKILL });
  await teleport(x, 32, -170);
  await page.waitForFunction('game.kin.level>20', undefined, { timeout: 8000 });
  for (const [place, choice] of Object.entries(LINEAGE_LOOK))
    await evaluate(`session.manageLineage({do:'look',place:'${place}',choice:${choice}})`);
  for (const [branch, points] of Object.entries(LINEAGE_TREE))
    for (let point = 0; point < points; point++) {
      await evaluate(`session.manageLineage({do:'spend',side:'bee',branch:'${branch}'})`);
      await page.waitForTimeout(70);
    }
  await page.keyboard.press('Escape');
  await page.click('dialog .kin-way');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${RAW}/${name}.png` });
  saveAsWebp(name, width);
}

// ---- two players in one party ----

const RELAYS = [
  { name: 'together-tr', locale: 'tr-TR', mate: 'Deniz' },
  { name: 'together-en', locale: 'en-US', mate: 'Robin' },
];
/** Points of a bond that has reached the fourth of its five steps. */
const BOND = 560;
/** Where the player is before the ring, and the other one beside the player, in cm. */
const BEFORE_RING = { back: 120, up: 3 };
const BESIDE = { ahead: 11, right: 8, up: 1.2 };
/** What has happened before the picture would cover the rings. */
const HIDE_NEWS = '.toast,.tip,.chat,.fest{display:none!important}';

interface RingInPage {
  x: number;
  y: number;
  z: number;
  /** direction of the flight */
  dx: number;
  dz: number;
}

/** A relay race after its first two rings: the player is about to take the third one, with the other one beside it. */
async function takeRelay({ name, locale, mate }: (typeof RELAYS)[number]) {
  const [width, height] = DISPLAY_SIZE;
  const page = await openPlayer(locale, 'Mira', '&q=high');
  await page.setViewportSize({ width, height });
  const first = director(page);
  const second = director(await openPlayer(locale, mate, `&q=low&with=${await first.evaluate('session.inv')}`));
  await page.waitForFunction('game.party.mates.length===1', undefined, { timeout: 8000 });
  const ready = { set: HEALTHY_FORAGER, taught: 1, duty: 'free' };
  await Promise.all([first, second].map((one) => one.teleport(150, 60, -170)));
  await second.command(ready);
  await first.command({ ...ready, bond: BOND });
  await first.command({ joint: 'relay' });
  const nextRing = async (passed: number) => {
    const isNext = `game.guide.duty.k==='relay'&&game.guide.duty.n>=${passed}`;
    await page.waitForFunction(isNext, undefined, { timeout: 8000 });
    return (await first.evaluate('game.guide.rings()[0]')) as RingInPage;
  };
  for (const [passed, one] of [first, second].entries()) {
    const { x, y, z } = await nextRing(passed);
    await one.command({ tp: [x, y, z] });
  }
  const { x, y, z, dx, dz } = await nextRing(2);
  const length = Math.hypot(dx, dz);
  const [ahead, aside] = [dx / length, dz / length];
  const place = [x - ahead * BEFORE_RING.back, y + BEFORE_RING.up, z - aside * BEFORE_RING.back] as const;
  await first.command({ tp: place });
  await second.command({
    tp: [
      place[0] + ahead * BESIDE.ahead - aside * BESIDE.right,
      place[1] + BESIDE.up,
      place[2] + aside * BESIDE.ahead + ahead * BESIDE.right,
    ],
  });
  for (const one of [first, second]) await one.evaluate(`game.input.yaw=${Math.atan2(-dx, -dz)}`);
  await page.addStyleTag({ content: HIDE_NEWS });
  // until both bees hover at their places
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${RAW}/${name}.png` });
  saveAsWebp(name, width);
}

// ---- the corner of a family on the comb ----

const FAMILIES = [
  {
    name: 'family-tr',
    locale: 'tr-TR',
    title: 'Yonca Tepesi',
    members: ['Mira', 'Deniz', 'Papatya', 'Bora', 'Kiraz', 'Ada', 'Defne', 'Rüzgâr', 'Nehir'],
  },
  {
    name: 'family-en',
    locale: 'en-US',
    title: 'Clover Hill',
    members: ['Mira', 'Robin', 'Poppy', 'Basil', 'Hazel', 'Ada', 'Juniper', 'Finn', 'Olive'],
  },
];
const FAMILY_SEAL = { emblem: 1, color: 3, level: 17, corner: 0 };
/** Shimmer, flower and trail of the members, in turn. */
const MEMBER_LOOKS = [
  {},
  { shimmer: 3 },
  { flower: 2 },
  {},
  { shimmer: 4, flower: 3 },
  {},
  { shimmer: 1 },
  { flower: 4 },
  {},
];
/** Where the player stands, seen from the seal: above it and to the side, in cm. */
const BESIDE_SEAL = { up: 2.7, ahead: -4.7 };
/** Only the scene, with the names in it: those of the family, not those of the bots behind the comb. */
const ONLY_NAMES = '#hud>:not(:has(.nm)),.nm:has(.bt){display:none!important}';
/** So far from the seal nobody but the members is to be seen, in cm. */
const CORNER_REACH = 4.3;

function cornerView({ world }: any, _seconds: number, cell: number) {
  const [x, y, z, facing] = world.cell(cell);
  return [x + facing * 8.7, y - 2.2, z - 2, x, y + 0.3, z + 0.1, 0.8];
}

/** Whether none of the bees that walk about in the hive hides the seal or a member. */
function isCornerFree({ world, others, ambient }: any, _seconds: number, cell: number, side: number, reach: number) {
  const [x, y, z] = world.cell(cell);
  const isNear = (bee: any) => Math.hypot(bee.y - y, bee.z - z) < reach;
  const walkers = ambient.walkers.filter((walker: any) => walker.side === side);
  const bees = [...others.all()].map(({ state }: any) => state).filter((bee: any) => Math.abs(bee.x - x) < 2);
  return ![...walkers, ...bees].some(isNear);
}

/** The seal of a family, and its members asleep around it. The player has come to have a look. */
async function takeFamily({ name, locale, title, members }: (typeof FAMILIES)[number]) {
  const [width, height] = DISPLAY_SIZE;
  const page = await openGame(locale);
  const { evaluate, command } = director(page);
  await page.setViewportSize({ width, height });
  const cell = cornerCell(FAMILY_SEAL.corner);
  const [x, y, z, facing] = (await evaluate(`game.world.cell(${cell})`)) as [number, number, number, number];
  await command({
    set: { ...HEALTHY_FORAGER, mode: Mode.walk },
    duty: 'free',
    tp: [x + facing * 0.3, y + BESIDE_SEAL.up, z + BESIDE_SEAL.ahead],
  });
  const self = (await evaluate('game.net.self.id')) as number;
  const now = {
    ...FAMILY_SEAL,
    name: title,
    n: 1,
    goal: { k: 'flowers', n: 72, c: 51 },
    members: members.map((member, index) => [
      index + 1,
      member,
      index ? 0 : self,
      Kind.bee,
      packStyle(MEMBER_LOOKS[index] ?? {}),
    ]),
  };
  const { corner, emblem, color, level } = FAMILY_SEAL;
  await page.addStyleTag({ content: ONLY_NAMES });
  await evaluate(`game.net.emit('families',${JSON.stringify({ l: [[corner, emblem, color, level, [self]]] })})`);
  await evaluate(`game.net.emit('family',${JSON.stringify({ now })})`);
  await evaluate(`film.view=${inPage(cornerView, cell)}`);
  await page.waitForTimeout(2500);
  const isFree = `(${inPage(isCornerFree, cell, cellSide(cell), CORNER_REACH)})(game,0)`;
  await page.waitForFunction(isFree, undefined, { timeout: 30_000, polling: 100 });
  await page.screenshot({ path: `${RAW}/${name}.png` });
  saveAsWebp(name, width);
  // the next one comes to the same place
  await page.context().close();
}

const only = (process.argv[2] ?? '').split(',').filter(Boolean);
mkdirSync(OUTPUT, { recursive: true });
mkdirSync(RAW, { recursive: true });
exitAfter(TIME_LIMIT_MS);
const [game, browser] = await Promise.all([
  stage({ TIME_OFFSET: String(offsetFor(SEASON, Number(process.env.DAY ?? 0.38))) }),
  launch(true),
]);
const errorLists: string[][] = [];

async function openPlayer(locale: string, name: string, query: string): Promise<Page> {
  const page = await (await browser.newContext({ locale })).newPage();
  errorLists.push(collectErrors(page));
  await page.goto(`${game.url}/?auto=${name}${query}`);
  await page.waitForFunction('window.ready===true&&game.joined&&game.net.self', undefined, { timeout: 40000 });
  return page;
}

/** A page whose camera and animals the script can control. */
async function openGame(locale: string): Promise<Page> {
  const page = await openPlayer(locale, 'Mira', '&manual&q=high');
  await page.addStyleTag({ content: '.photo body>*:not(#c){visibility:hidden!important}' });
  await page.evaluate(installFilm);
  return page;
}

/** Takes a list of shots one after the other. */
async function takeAll(shots: Shot[], locale: string) {
  const page = await openGame(locale);
  for (const shot of shots)
    await takeShot(page, shot).catch((error) => console.log(shot.name, String(error.message).split('\n')[0]));
}

try {
  const wanted = SHOTS.filter((shot) => !only.length || only.includes(shot.name));
  const english = wanted.filter((shot) => shot.name.endsWith('-en'));
  const others = wanted.filter((shot) => !english.includes(shot));
  const pages = Math.min(MAX_PAGES, others.length);
  const shares = Array.from({ length: pages }, (_, page) => others.filter((_shot, i) => i % pages === page));
  await Promise.all([
    ...shares.map((shots) => takeAll(shots, 'tr-TR')),
    ...(english.length ? [takeAll(english, 'en-US')] : []),
  ]);
  for (const shared of SHARED_SCREENS) if (!only.length || only.includes(shared.name)) await takeSharedScreen(shared);
  await Promise.all(LINEAGE_WINDOWS.filter(({ name }) => !only.length || only.includes(name)).map(takeLineage));
  await Promise.all(RELAYS.filter(({ name }) => !only.length || only.includes(name)).map(takeRelay));
  for (const family of FAMILIES) if (!only.length || only.includes(family.name)) await takeFamily(family);
} finally {
  await browser.close();
  await game.close();
}
const errors = [...new Set(errorLists.flat())];
if (errors.length) console.log('console:', errors.slice(0, 4).join('\n').slice(0, 800));
console.log('done');
process.exit(0);
