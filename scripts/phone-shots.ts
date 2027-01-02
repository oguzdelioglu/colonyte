// Takes pictures of all screens on phones, tablets, computers and televisions, and with two players side by side, to look
// at their layout: start screen, windows, hive, meadow, fights and the ends of a life.
// node scripts/phone-shots.ts [devices] [screens]     for example: iphone,sideways fly,panel     (nothing or '-': all)
// Environment: LOCALE (language of the browser), LIMIT (seconds), OUT (folder)
// The pictures are in .shots/phone/<device>-<screen>.png. Silent, opens no window.
import { mkdirSync } from 'node:fs';
import type { Frame, Page } from 'playwright-core';
import { WebSocket } from 'ws';
import { Mode } from '../shared/actions.ts';
import { cornerCell } from '../shared/family.ts';
import { GHOST_RATE, PathRecorder } from '../shared/ghost.ts';
import { weekOf } from '../shared/ranking.ts';
import type { Champion, Outcome, Past, YearFigures } from '../shared/results.ts';
import { RINGS, ringAt } from '../shared/rings.ts';
import { STORM_SECONDS } from '../shared/storm.ts';
import { SURGE } from '../shared/surge.ts';
import { HIVE, World } from '../shared/world.ts';
import { collectErrors, launch } from './browser.ts';
import { halfOf, sitDown } from './halves.ts';
import { offsetFor, stage } from './stage.ts';
import { exitAfter } from './timeout.ts';
import { PAD_IDS, VirtualPad } from './virtual-pad.ts';

interface Device {
  width: number;
  height: number;
  density: number;
  /** Edges that belong to the camera, the round corners and the home bar: top, right, bottom, left. */
  insets?: [number, number, number, number];
  /** A computer with mouse and keys, without a touch screen. */
  hasMouse?: boolean;
  /** The player uses a gamepad. */
  pad?: keyof typeof PAD_IDS;
  /** Two players share the screen. Everything happens in the half of this player, the other one stays in the cell. */
  half?: 1 | 2;
  isTv?: boolean;
}
/** Sizes in CSS pixels. Browsers with visible bars leave less height than the screen has. */
const DEVICES: Record<string, Device> = {
  iphone: { width: 390, height: 844, density: 2, insets: [47, 0, 34, 0] },
  safari: { width: 390, height: 664, density: 2 },
  small: { width: 360, height: 560, density: 2 },
  sideways: { width: 844, height: 390, density: 2, insets: [0, 47, 21, 47] },
  flat: { width: 667, height: 331, density: 2 },
  /** A browser that keeps its address bar and leaves the edges beside the camera free. */
  brave: { width: 780, height: 357, density: 2, insets: [0, 0, 20, 0] },
  tablet: { width: 820, height: 1180, density: 1 },
  desk: { width: 1180, height: 820, density: 1 },
  computer: { width: 1440, height: 810, density: 1, hasMouse: true },
  laptop: { width: 1280, height: 600, density: 1, hasMouse: true },
  gamepad: { width: 1440, height: 810, density: 1, hasMouse: true, pad: 'xbox' },
  shapes: { width: 1280, height: 720, density: 1, hasMouse: true, pad: 'playstation' },
  /** A phone in a holder, with a gamepad. */
  holder: { width: 844, height: 390, density: 2, insets: [0, 47, 21, 47], pad: 'xbox' },
  /** Two players at a large screen, at two laptops and at a television, and a television for one. */
  couch: { width: 1920, height: 1080, density: 1, hasMouse: true, pad: 'xbox', half: 2 },
  couchleft: { width: 1920, height: 1080, density: 1, hasMouse: true, half: 1 },
  shared: { width: 1366, height: 768, density: 1, hasMouse: true, pad: 'xbox', half: 2 },
  /** The same laptop with the bars of its browser. */
  bars: { width: 1366, height: 641, density: 1, hasMouse: true, pad: 'xbox', half: 2 },
  tight: { width: 1280, height: 720, density: 1, hasMouse: true, pad: 'playstation', half: 2 },
  tvhalf: { width: 1920, height: 1080, density: 1, hasMouse: true, pad: 'xbox', half: 2, isTv: true },
  tv: { width: 1920, height: 1080, density: 1, hasMouse: true, pad: 'xbox', isTv: true },
};

/** A grown bee in good health. */
const FIT = { energy: 90, hp: 100, heat: 36, age: 22 };
const MIDDLE_CELL = 17130;
/** Damage that brings a bee down without killing it at once. */
const LAST_BLOW = { set: { hp: 4 }, hurt: 8 };
const PAGES_AT_ONCE = 5;
const OUT_DIR = process.env.OUT ?? '.shots/phone';

/** Players for the ranking: name, side and experience. */
const LEAGUE: [name: string, kind: number, experience: number][] = [
  ['Mira', 0, 412],
  ['Bombus', 0, 365],
  ['Vespa', 1, 298],
  ['Kiraz', 0, 214],
  ['Nektar', 0, 177],
  ['Papatya', 0, 121],
  ['Lavender', 0, 96],
  ['Zephyr', 0, 61],
  ['Orientalis', 1, 40],
  ['Pollen Pete', 0, 23],
  ['Drone 7', 0, 12],
];
/** More names for the lower tiers, with less and less experience. */
const CROWD = 'Amber,Basil,Clover,Dandy,Elder,Fennel,Ginger,Hazel,Iris,Juniper,Kestrel,Linden,Maple,Nettle,Olive,Poppy'
  .split(',')
  .flatMap((name, i, names) => [1, 2, 3, 4].map((n) => [`${name} ${n}`, 0, 104 - (i + (n - 1) * names.length) * 1.4]));
const LEAGUE_FULL = [...LEAGUE, ...(CROWD as typeof LEAGUE)];
/** A finished life. */
const LIFE = {
  name: 'Elif',
  kind: 0,
  cause: 'spider',
  by: '',
  age: 23.4,
  full: false,
  pts: 1284,
  gen: 3,
  job: 'forager',
  lv: [1, 2, 0, 1, 3],
  ...{ flowers: 143, nectar: 38, pollen: 12, fed: 21, clean: 9, built: 0, honey: 4, dances: 6, rescues: 2, balls: 1 },
  ...{ prey: 0, km: 4.18, trait: 'wings', perks: ['swift', 'healer', 'armor'], hunts: 3, life: 4, date: 1767225600 },
  rec: [
    { k: 'age', v: 23.4, best: 18.2 },
    { k: 'flowers', v: 143, best: 160 },
  ],
};
/** The lineage behind it: 25 levels, and points that wait on both sides. */
const LINEAGE = {
  points: 32_400,
  level: 25,
  trees: {
    bee: { wing: 10, sting: 2, honey: 6, hive: 4, endurance: 0 },
    hornet: { wing: 10, claw: 6 },
  },
  open: { bee: true, hornet: false },
  book: Object.fromEntries(
    [
      ...[0, 1, 2, 3, 5, 6].map((species) => `flower:${species}`),
      ...[1, 2, 3, 4, 5].map((kind) => `creature:${kind}`),
      ...[0, 1, 2, 6, 7, 8, 9].map((zone) => `zone:${zone}`),
      ...['event:ants', 'event:flow', 'season:0', 'season:1', 'season:2', 'season:3'],
      ...['moment:flight', 'moment:dance', 'moment:haul', 'moment:rescue', 'moment:fulllife'],
    ].map((entry, index) => [entry, 20_440 + index]),
  ),
  look: { crest: 3, shimmer: 2, flower: 2, trail: 1 },
  tales: ['winter'],
  lives: 6,
};
/** What the player has finished with somebody else. */
const PAGES = [{ adventure: 'winter', day: 20_455, by: 'Mira', looks: [0x1223, 0x2014] }];
/** Level, points and look as the page is told them before the window is open. */
const LINEAGE_SUMMARY = { kin: 25, pts: 32_400, free: { bee: 3, hornet: 9 }, style: 0x1223 };
const LIVES = [
  { id: 1, kind: 0, ended: 1_767_225_600, points: 1284, age: 23.4, cause: 'spider' },
  { id: 2, kind: 0, ended: 1_767_139_200, points: 6120, age: 42, cause: 'age' },
  { id: 3, kind: 1, ended: 1_767_052_800, points: 860, age: 11.2, cause: 'ball' },
  { id: 4, kind: 0, ended: 1_766_880_000, points: 2475, age: 31.7, cause: 'frog' },
  { id: 5, kind: 0, ended: 1_766_707_200, points: 412, age: 6.3, cause: 'hornet' },
  { id: 6, kind: 0, ended: 1_766_620_800, points: 97, age: 2.1, cause: 'cold' },
];
/** So many of them join at the same time. */
const CROWD_AT_ONCE = 15;
/** Experience of the player in the pictures. */
const OWN_EXPERIENCE = 78;

/** The party in the pictures, and the points of the bond with each member. */
const BOND_POINTS = [0, 511, 64, 12, 1180];
const MEMBERS = ['Elif', 'Mira', 'Bombus', 'Papatya', 'Kiraz'].map((name, i) => ({
  n: i + 1,
  id: 900 + i,
  name,
  bond: {
    points: BOND_POINTS[i],
    minutes: 412,
    tasks: 16,
    relay: 31_640,
    since: 1_766_620_800,
    wins: { ringrace: [4, 2], tag: [1, 3] },
    tales: { sister: [2, 0], winter: [0, 20_455] },
  },
}));
/** What the player can do with the first of them, at the same screen. */
const POSSIBLE = {
  id: 901,
  s: 1,
  l: [
    ['relay', ''],
    ['mouth', ''],
    ['find', 'place'],
    ['carry', ''],
    ['lantern', 'light'],
    ['convoy', ''],
    ['duet', ''],
    ['decoy', 'animal'],
    ['cluster', 'warm'],
    ['harvest', ''],
    ['ringrace', ''],
    ['pollenrace', ''],
    ['tag', ''],
  ],
  a: [
    ['sister', 2, '', 0],
    ['winter', 0, '', 20_455],
    ['home', 1, 'rain', 0],
  ],
};
const STORY_REWARD = { step: 99, job: 'nurse', e: 30, xp: 14, pts: 32, total: 12, by: 'Mira' };
const CANDIDATES = [
  { id: 1, name: 'Lavender', far: 340 },
  { id: 2, name: 'Zephyr', far: 1260, busy: 1 },
  { id: 3, name: 'Pollen Pete', far: 2210 },
];

const FRIENDS = [
  { key: 'a', name: 'Clover', is: 'asks', id: 0, kind: 0 },
  { key: 'b', name: 'Lavender', is: 'friend', id: 1, kind: 0 },
  { key: 'c', name: 'Honeysuckle', is: 'friend', id: 7, kind: 1 },
  { key: 'd', name: 'Buzz', is: 'friend', id: 0, kind: 0 },
  { key: 'e', name: 'Marigold', is: 'asked', id: 8, kind: 0 },
  { key: 'f', name: 'Nettle', is: 'blocked', id: 0, kind: 0 },
];

const HOUR_S = 3600;
/** So many hours ago, in seconds since 1970. */
const hoursAgo = (hours: number) => Math.round(Date.now() / 1000 - hours * HOUR_S);
/** The family in the pictures, of which the player is the head, and what its window shows. */
const FAMILY = {
  name: 'Clover Hill',
  emblem: 11,
  color: 0,
  level: 7,
  corner: 0,
  n: 1,
  head: 1,
  goal: { k: 'flowers', n: 72, c: 51 },
  members: [
    [1, 'Elif', 900, 0, 0x1223],
    [2, 'Mira', 901, 0, 0x0403],
    [3, 'Vespa', 0, 1, 0x0001],
    [4, 'Papatya', 0, 0, 0],
  ],
};
/** The same a little later: most of its members sleep in their corner of the comb. */
const SLEEPING_FAMILY = {
  ...FAMILY,
  level: 18,
  members: ['Elif', 'Mira', 'Vespa', 'Papatya', 'Bombus', 'Kiraz', 'Deniz', 'Ada'].map((name, index) => {
    const isHornet = index === 2;
    return [index + 1, name, index ? 0 : 900, Number(isHornet), [0, 0x0403, 1, 0, 0x0220, 0x0330, 0, 0x0110][index]];
  }),
};
const FAMILY_VIEW = {
  ...FAMILY,
  founded: hoursAgo(700),
  points: 11_240,
  week: 2310,
  place: 3,
  list: [
    { n: 1, name: 'Elif', kind: 0, id: 900, seen: hoursAgo(0), kin: 25, week: 1290, points: 6110, share: 31 },
    { n: 2, name: 'Mira', kind: 0, id: 901, seen: hoursAgo(0), kin: 18, week: 740, points: 3320, share: 20 },
    { n: 3, name: 'Vespa', kind: 1, id: 0, seen: hoursAgo(3.2), kin: 9, week: 280, points: 1640, share: 0 },
    { n: 4, name: 'Papatya', kind: 0, id: 0, seen: hoursAgo(190), kin: 2, week: 0, points: 170, share: 0 },
  ],
  chronicle: [
    { at: hoursAgo(1), k: 'level', by: '', n: 7, what: '' },
    { at: hoursAgo(3), k: 'played', by: 'Vespa', n: 280, what: '' },
    { at: hoursAgo(26), k: 'kin', by: 'Mira', n: 18, what: '' },
    { at: hoursAgo(27), k: 'life', by: 'Elif', n: 31, what: '' },
    { at: hoursAgo(29), k: 'goal', by: '', n: 9, what: 'joint' },
    { at: hoursAgo(190), k: 'joined', by: 'Papatya', n: 0, what: '' },
    { at: hoursAgo(700), k: 'founded', by: 'Elif', n: 0, what: '' },
  ],
};
/** The league of families: name, emblem, colour, level, members, points and how many of them are here. */
const FAMILY_LEAGUE: [string, number, number, number, number, number, number][] = [
  ['Honey Pot', 1, 1, 31, 6, 4820, 2],
  ['Waggle Dancers', 4, 4, 16, 4, 3175, 0],
  ['Clover Hill', 11, 0, 7, 4, 2310, 2],
  ['Lavender Lane', 2, 5, 9, 3, 1904, 1],
  ['', 7, 3, 5, 2, 1290, 0],
  ['Foxglove', 5, 7, 4, 5, 866, 0],
  ['Morning Dew', 3, 2, 2, 2, 310, 0],
];
const FAMILY_BOARD = {
  families: 7,
  me: { place: 3, points: 2310 },
  top: FAMILY_LEAGUE.map(([name, emblem, color, level, members, points, here], index) => ({
    ...{ id: index + 1, name, emblem, color, level, members, points, here },
    ...(name === FAMILY.name ? { me: 1 } : {}),
  })),
};
/** The best three of a week or a year: name, side and points. */
const best = (...players: [name: string, kind: number, points: number][]): Champion[] =>
  players.map(([name, kind, points], index) => ({
    ...{ place: index + 1, name, kind, points },
    ...(name === 'Elif' && { me: 1 as const }),
  }));
const WEEKS = [
  best(['Elif', 0, 41_250], ['Vespa', 1, 38_700], ['Honeysuckle', 0, 22_100]),
  best(['Mira', 0, 36_400], ['Elif', 0, 30_150], ['Morning Dewdrop', 1, 12_890]),
  best(['Bombus', 0, 28_300]),
  best(['Kiraz', 0, 19_020], ['Orientalis', 1, 18_950]),
];
const YEAR_FIGURES: YearFigures = {
  ...{ pop: 2210, honey: 74_800, swarms: 1, queens: 1, won: 7, lost: 2, foes: 14 },
  ...{ storeys: 4, prey: 61 },
};
const YEARS = [
  best(['Mira', 0, 6120], ['Elif', 0, 5480], ['Vespa', 1, 2960]),
  [],
  best(['Honeysuckle', 0, 3870], ['Bombus', 0, 2210]),
];
/** The league as it is after some weeks and years. */
const PAST: Past = {
  now: {
    ...{ no: 9, left: 6900, me: { place: 4, points: 1830 } },
    top: best(['Mira', 0, 5120], ['Kiraz', 0, 3890], ['Vespa', 1, 2410]),
  },
  weeks: WEEKS.map((top, ago) => ({
    no: weekOf(Date.now() / 1000) - 1 - ago,
    top,
    family: ago % 2 ? { name: 'Clover Hill', emblem: 11, color: 0, points: 50_000 } : null,
  })),
  years: YEARS.map((top, ago) => ({ no: 8 - ago, at: hoursAgo(2 + ago * 4), top, figures: YEAR_FIGURES })),
  trophies: { week: [2, 1, 0], year: [1, 0, 3] },
};
const WEEK_IS_OVER: Outcome = { no: 1, place: 1, points: 41_250, players: 63, prize: 2000, top: WEEKS[0]! };
const YEAR_IS_OVER = {
  ...{ no: 8, place: 2, points: 5480, players: 14, prize: 120, top: YEARS[0]!, figures: YEAR_FIGURES },
  record: 1,
};
const GOALS = [
  { k: 'flowers', n: 30, c: 21 },
  { k: 'rescue', n: 2, c: 2 },
  { k: 'hunt', n: 5, c: 0 },
];
const RELATIVES_TO_BE = [
  { id: 11, name: 'Bombus', kind: 0, how: 'party' },
  { id: 12, name: 'Honeysuckle', kind: 1, how: 'friend' },
  { id: 13, name: 'Lavender', kind: 0, how: 'home' },
  { id: 14, name: 'Zephyr', kind: 0, how: 'near', busy: 1 },
];

/** The chat in the pictures: channel, name, side, place and text, or a piece of news. */
const CHAT = [
  { ch: 'news', what: 'join', name: 'Lavender' },
  { ch: 'all', name: 'Mira', place: 1, m: 'Good morning, meadow!' },
  { ch: 'all', name: 'Vespa', kind: 1, place: 3, m: 'I can smell your honey from here' },
  { ch: 'side', name: 'Kiraz', place: 4, m: 'Two hornets at the gate, we need guards' },
  { ch: 'news', what: 'death', name: 'Bombus', note: 'frog' },
  { ch: 'party', name: 'Elif', place: 27, m: 'Follow me to the sunflowers' },
  {
    ch: 'all',
    name: 'Pollen Pete',
    m: 'Which flowers have the most nectar in autumn? I have been looking for a while now',
  },
  { ch: 'side', name: 'You', me: 1, place: 64, m: 'On my way' },
].map((line, i) => ({ n: 100_000 + i, at: 0, kind: 0, key: `k${i}`, id: 0, ...line }));

/** Seconds between two rings for the best flight in the pictures. */
const GHOST_LAP_SECONDS = 1.7;

/** A flight in straight lines through the first course of the race. */
function straightRace() {
  const world = new World();
  const rings = Array.from({ length: RINGS.race! }, (_, index) => ringAt(world, 'race', index));
  const recorder = new PathRecorder();
  const steps = Math.round(GHOST_LAP_SECONDS * GHOST_RATE);
  for (const [index, [x, y, z]] of rings.entries()) {
    const [nextX, nextY, nextZ] = rings[index + 1] ?? [x, y, z];
    for (let step = 0; step < steps; step++) {
      const share = step / steps;
      recorder.add(x + (nextX - x) * share, y + (nextY - y) * share, z + (nextZ - z) * share);
    }
  }
  return { rings, path: recorder.packed };
}

type Actions = ReturnType<typeof actionsOf>;
interface Screen {
  /** Part of the tour: the pages of a part run through its screens in order. */
  part: 'menu' | 'game';
  /** Brings the screen up. False: this device does not have it. */
  open: (page: Actions) => Promise<unknown>;
  /** Milliseconds until the picture. */
  wait?: number;
  /** Puts the game back into its usual state. */
  close?: (page: Actions) => Promise<unknown>;
  /** The screen belongs to the touch controls. */
  needsTouch?: true;
  /** The screen belongs to the gamepad. */
  needsPad?: true;
}

/** What the screens need from a page. view: where the game is, which is the page itself or a half of it. */
function actionsOf(page: Page, view: Page | Frame, { hasMouse = false, pad: hasPad }: Partial<Device> = {}) {
  const pad = new VirtualPad(page);
  const evaluate = (expression: string) => view.evaluate(expression);
  const until = (condition: string, timeout = 9000) =>
    view.waitForFunction(condition, undefined, { timeout, polling: 30 });
  const dev = (command: object) => evaluate(`game.net.send(${JSON.stringify({ t: 'dev', ...command })})`);
  /** Flies above a point of the meadow. */
  const fly = async (x: number, z: number, height = 30, more: object = {}) => {
    const ground = (await evaluate(`Math.max(game.world.height(${x},${z}),game.world.water(${x},${z}))`)) as number;
    await dev({ tp: [x, ground + height, z], set: FIT, ...more });
    await until(`Math.abs(game.self.x-(${x}))<20&&Math.abs(game.self.z-(${z}))<20`);
  };
  /** Acts as if the server had sent this message. */
  const emit = (name: string, message: object) => evaluate(`game.net.emit('${name}',${JSON.stringify(message)})`);
  const showParty = async () => {
    await emit('party', { me: 1, l: MEMBERS.map((member) => (member.n === 5 ? { ...member, id: 0 } : member)) });
    const { x, y, z } = (await evaluate('({x:game.self.x,y:game.self.y,z:game.self.z})')) as Record<string, number>;
    const places = [
      [2, x! + 240, y! + 10, z! - 120, 92, 0],
      [3, x! - 160, y! + 4, z! - 190, 18, 2],
      [4, 0, 120, 0, 64, 1],
    ];
    await emit('mates', { l: places });
  };
  /** The server of the stage has no families and no past, so they are added to its ranking. */
  const addToRanking = (more: object) =>
    evaluate(
      `(()=>{const{net}=session,emit=net.emit.bind(net),more=${JSON.stringify(more)};` +
        `net.emit=(name,message)=>emit(name,name==='ranking'?{...message,...more}:message);` +
        `net.emit('ranking',session.ranking)})()`,
    );
  const rankFamilies = () => addToRanking({ families: FAMILY_BOARD });
  const rankChampions = () => addToRanking({ past: PAST, champion: WEEKS[0]![0] });
  const press = async (selector: string) => {
    const target = view.locator(selector).first();
    // a real click or touch would change the device
    if (hasPad) await target.evaluate((element) => (element as HTMLElement).click());
    else await (hasMouse ? target.click({ timeout: 4000 }) : target.tap({ timeout: 4000 }));
  };
  const pause = () => {
    if (hasPad) return pad.press('menu');
    return hasMouse ? page.keyboard.press('Escape') : press('.tb.sm:last-child');
  };
  const leave = () => (hasPad ? pad.press('east') : page.keyboard.press('Escape'));
  const closeWindow = () => evaluate(`document.querySelector('dialog .go,dialog .sheet>.btn:last-child')?.click()`);
  /** Takes the first card until nothing is left to choose. */
  const choose = async () => {
    for (let round = 0; round < 8; round++) {
      await page.waitForTimeout(round ? 220 : 500);
      if (!(await evaluate('hud.choice.take(0)'))) return;
    }
  };
  /** On phones the cards wait behind a button. */
  const openCards = () => evaluate(`document.querySelector('.choice.folded .ch')?.click()`);
  const actions = { evaluate, until, dev, fly, press, pause, leave, closeWindow, choose, openCards, emit };
  /** One of the boards of the league, on the start page or in its window. */
  const openBoard = async (board: string) => {
    const isBeside = await evaluate(`!!document.querySelector('.m-league')?.offsetWidth`);
    if (!isBeside) await press('.m-chip');
    await page.waitForTimeout(300);
    const league = isBeside ? '.m-league' : 'dialog';
    await press(`${league} [data-key=${board}]`);
    return league;
  };
  const ranking = { rankFamilies, rankChampions, openBoard };
  return { page, pad, hasMouse, hasPad: !!hasPad, showParty, ...ranking, ...actions };
}

/** A touch screen has the most stops. */
const TOUR_STOPS = Array.from({ length: 9 }, (_, index) => `tour${index + 1}`);
const NEXT_STOP: Screen = {
  part: 'game',
  open: async ({ evaluate, press }) => {
    const isOpen = await evaluate(`!!document.querySelector('.tour .go')`);
    return isOpen ? press('.tour .go') : false;
  },
  wait: 650,
};

/** The window with everything for two. `possible` is what the server of the pictures, which has nobody else, cannot know. */
async function openTogether({ evaluate, page, pause, press }: Actions, possible: unknown, tab = 'activities') {
  await pause();
  await page.waitForTimeout(200);
  await press('dialog .pz-duo');
  await evaluate(`window.answers=setInterval(()=>game.net.emit('joints',${JSON.stringify(possible)}),30)`);
  await press(`dialog .tab[data-k=${tab}]`);
  await page.waitForTimeout(150);
}
async function leaveTogether({ evaluate, leave, page }: Actions) {
  await evaluate('clearInterval(window.answers)');
  await leave();
  await page.waitForTimeout(150);
  await leave();
}

const SCREENS: Record<string, Screen> = {
  start: { part: 'menu', open: async () => {}, wait: 900 },
  // On computers the league is on the start screen itself.
  league: {
    part: 'menu',
    needsTouch: true,
    open: ({ press }) => press('.m-chip'),
    wait: 900,
    close: ({ closeWindow }) => closeWindow(),
  },
  families: {
    part: 'menu',
    open: async ({ evaluate, press, rankFamilies, openBoard }) => {
      await rankFamilies();
      await evaluate(`session.token||='x'`);
      await press(`${await openBoard('families')} [data-key=place1]`);
    },
    wait: 700,
    close: ({ closeWindow }) => closeWindow(),
  },
  champions: {
    part: 'menu',
    open: async ({ rankChampions, openBoard }) => {
      await rankChampions();
      await openBoard('champions');
    },
    wait: 900,
    close: ({ closeWindow }) => closeWindow(),
  },
  settings: {
    part: 'menu',
    open: ({ press }) => press('.m-top .btn:last-child'),
    wait: 500,
    close: ({ leave }) => leave(),
  },
  // The way into an account from another device: for somebody new, and for a browser in which somebody plays already.
  enter: {
    part: 'menu',
    open: ({ press }) => press('.m-foot button.link'),
    wait: 500,
    close: ({ leave }) => leave(),
  },
  replace: {
    part: 'menu',
    open: async ({ evaluate, press }) => {
      await evaluate(`session.peek.me={name:'Papatya',bee:null,hornet:null,lives:2}`);
      await press('.m-foot button.link');
    },
    wait: 500,
    close: ({ leave }) => leave(),
  },
  // Somebody who has played before: the way to the lineage, and its window beside the bee.
  known: {
    part: 'menu',
    open: async ({ evaluate }) => {
      const family = { ...FAMILY, here: ['Mira', 'Vespa'] };
      const me = { name: 'Papatya', bee: { age: 12.4, hp: 90 }, hornet: null, lives: 6, ...LINEAGE_SUMMARY, family };
      await evaluate(`session.peek.me=${JSON.stringify(me)};session.style=${LINEAGE_SUMMARY.style};menu.refresh()`);
    },
    wait: 700,
  },
  beside: {
    part: 'menu',
    open: async ({ page, press, emit }) => {
      await press('.kin-way');
      await page.waitForTimeout(300);
      await emit('lineage', LINEAGE);
    },
    wait: 1400,
  },
  worn: {
    part: 'menu',
    open: ({ press }) => press('dialog .tab[data-k=look]'),
    wait: 1400,
    close: ({ leave }) => leave(),
  },
  // The keyboard on the screen, and the guide in a window.
  typing: {
    part: 'menu',
    needsPad: true,
    open: async ({ pad, page }) => {
      await pad.press('dpadUp', 'dpadUp');
      await page.waitForTimeout(300);
      await pad.press('south');
    },
    wait: 400,
    close: ({ leave }) => leave(),
  },
  handbook: {
    part: 'menu',
    needsPad: true,
    open: async ({ pad, press, page }) => {
      await press('.m-guide');
      await page.waitForTimeout(1500);
      await pad.press('r1');
    },
    wait: 900,
    close: ({ leave }) => leave(),
  },
  cell: { part: 'game', open: async () => {}, wait: 2500 },
  walk: {
    part: 'game',
    open: ({ dev }) => dev({ cell: MIDDLE_CELL, duty: 'clean', set: FIT }),
    wait: 6500,
  },
  chat: { part: 'game', open: ({ emit }) => emit('chat', { l: CHAT }), wait: 700 },
  chatting: {
    part: 'game',
    open: async ({ evaluate, hasMouse, hasPad, pause, press, page }) => {
      if (hasPad) {
        await pause();
        await press('dialog [data-tile=chat]');
      } else await (hasMouse ? page.keyboard.press('Enter') : press('.tb.talk'));
      await evaluate(`document.querySelector('.ch-log button.who')?.click()`);
    },
    wait: 600,
    close: ({ evaluate }) => evaluate('hud.chat.close()'),
  },
  // The window before the first message, for somebody who can only be asked for the month as well.
  rules: {
    part: 'game',
    open: async ({ evaluate, page }) => {
      await evaluate(`hud.chat.open();document.querySelector('.ch-write input').value='Hello!';hud.chat.send()`);
      await page.waitForTimeout(300);
      await evaluate(`(()=>{const year=document.querySelector('.rules-window .inp');
        year.value=String(new Date().getFullYear()-14);year.dispatchEvent(new Event('input'))})()`);
    },
    wait: 500,
    close: ({ leave }) => leave(),
  },
  panel: {
    part: 'game',
    open: ({ evaluate }) => evaluate('hud.toggleBoard()'),
    wait: 900,
    close: ({ evaluate }) => evaluate('hud.toggleBoard()'),
  },
  // The families on the same panel, for a player who belongs to one.
  clans: {
    part: 'game',
    open: async ({ evaluate, emit, rankFamilies }) => {
      await rankFamilies();
      await emit('family', { now: FAMILY });
      await evaluate('hud.toggleBoard();hud.chooseBoard(2)');
    },
    wait: 900,
    close: async ({ evaluate, emit }) => {
      await evaluate('hud.chooseBoard(0);hud.toggleBoard()');
      await emit('family', { now: null });
    },
  },
  winners: {
    part: 'game',
    open: async ({ evaluate, rankChampions }) => {
      await rankChampions();
      await evaluate('hud.toggleBoard();hud.chooseBoard(3)');
    },
    wait: 900,
    close: ({ evaluate }) => evaluate('hud.chooseBoard(0);hud.toggleBoard()'),
  },
  fly: { part: 'game', open: ({ fly }) => fly(300, 100, 30, { duty: 'nectar' }), wait: 6500 },
  // A week and a year are over. It is told when nothing else is announced.
  weekend: {
    part: 'game',
    open: async ({ emit, until, fly }) => {
      await fly(300, 100);
      await emit('results', { week: WEEK_IS_OVER });
      await until(`document.querySelector('.fest.f-won')`, 20_000);
    },
    wait: 1100,
  },
  newyear: {
    part: 'game',
    open: async ({ emit, until, evaluate }) => {
      await evaluate('hud.fest.clear()');
      await emit('results', { year: YEAR_IS_OVER });
      await until(`document.querySelector('.fest.f-won')`, 20_000);
    },
    wait: 1100,
  },
  announce: { part: 'game', open: ({ dev }) => dev({ duty: 'field' }), wait: 1300 },
  offer: { part: 'game', open: ({ dev }) => dev({ offer: 1 }), wait: 3500 },
  offers: { part: 'game', open: ({ openCards }) => openCards(), wait: 500, close: ({ choose }) => choose() },
  perk: {
    part: 'game',
    open: async ({ page, choose, dev, openCards }) => {
      await choose();
      await dev({ perk: 1 });
      await page.waitForTimeout(700);
      await openCards();
    },
    wait: 700,
    close: ({ choose }) => choose(),
  },
  // An ability that completes a pair, the moment it does, and a flower with golden dew.
  pair: {
    part: 'game',
    open: async ({ page, choose, evaluate, emit, openCards }) => {
      await choose();
      await evaluate(`Object.defineProperty(game,'perks',{value:['warm','wings'],configurable:true})`);
      await emit('perk', { l: ['healer', 'thrift', 'swift'], n: 1 });
      await page.waitForTimeout(700);
      await openCards();
    },
    wait: 700,
  },
  united: { part: 'game', open: ({ emit }) => emit('perked', { k: 'healer' }), wait: 1300 },
  gold: {
    part: 'game',
    open: async ({ fly, dev, evaluate }) => {
      await dev({ clear: 1 });
      await fly(300, 100, 30, { duty: 'nectar' });
      await evaluate(`(()=>{
        const { x, z } = game.self;
        const far = (flower) => Math.abs(Math.hypot(flower.x - x, flower.z - z) - 45);
        const { id, x: toX, z: toZ } = game.world.flowers.reduce((best, flower) => (far(flower) < far(best) ? flower : best));
        game.input.yaw = Math.atan2(x - toX, z - toZ);
        game.net.emit('gold', { i: id, s: 60 });
      })()`);
    },
    wait: 1600,
    close: ({ emit }) => emit('goldgot', { pts: 36 }),
  },
  // The bonus for different flowers, and the own best flight at the start of a race.
  bonus: {
    part: 'game',
    open: async ({ dev, emit, fly }) => {
      await fly(300, 100, 30);
      await dev({ set: { ...FIT, nectar: 0.7, pollen: 0.5 } });
      await emit('haul', { n: 7, pts: 29 });
    },
    wait: 1500,
    close: ({ emit }) => emit('haul', { n: 0, pts: 0 }),
  },
  race: {
    part: 'game',
    open: async ({ dev, emit, evaluate, until }) => {
      const { rings, path } = straightRace();
      const [x, y, z] = rings[0]!;
      await dev({ duty: 'race', set: FIT });
      await dev({ tp: [x + 4, y + 2, z - 34] });
      await until(`Math.abs(game.self.z-(${z - 34}))<20`);
      await evaluate('game.input.yaw=Math.PI');
      await emit('ghost', { ms: 9840, path });
      await emit('duty', { k: 'race', n: 0, goal: 6, job: 'forager', step: 99, at: rings[0], course: 0, risk: 1 });
      await emit('split', { d: -420 });
    },
    wait: 900,
  },
  event: { part: 'game', open: ({ dev }) => dev({ event: 'flow' }), wait: 5200 },
  // Royal jelly that waits, and then at work.
  jelly: { part: 'game', open: ({ emit }) => emit('surge', { n: SURGE.tasks, s: 0 }), wait: 1500 },
  surge: {
    part: 'game',
    open: async ({ fly, emit }) => {
      await fly(300, 100, 30);
      await emit('surge', { n: 0, s: SURGE.seconds });
    },
    wait: 1500,
    close: ({ emit }) => emit('surge', { n: 2, s: 0 }),
  },
  // The storm front halfway, seen from the free area, on the map, and from behind.
  storm: {
    part: 'game',
    open: async ({ dev, emit, evaluate, fly }) => {
      await dev({ clear: 1, wx: 'front' });
      await fly(HIVE.x + 900, HIVE.z + 300, 60);
      await emit('event', {
        k: 'storm',
        s: STORM_SECONDS / 2,
        n: 1,
        goal: 3,
        zone: 0,
        at: [HIVE.x, 120, HIVE.z, 190],
        fresh: 1,
      });
      await evaluate('game.input.yaw=-Math.PI/2');
    },
    wait: 6500,
  },
  stormmap: {
    part: 'game',
    open: ({ evaluate }) => evaluate('hud.toggleMap()'),
    wait: 700,
    close: ({ evaluate }) => evaluate('hud.toggleMap()'),
  },
  caught: {
    part: 'game',
    open: async ({ emit, fly }) => {
      await fly(HIVE.x + 2300, HIVE.z + 300, 60);
      await emit('caught', {});
    },
    wait: 1500,
    close: async ({ dev, emit }) => {
      await dev({ wx: 'clear' });
      await emit('evend', { k: 'storm', ok: 1, mine: 1 });
    },
  },
  // Everything at once: a colony event, a new ability, a new task and a message.
  busy: {
    part: 'game',
    open: async ({ dev, choose, page }) => {
      await choose();
      await dev({ clear: 1, cell: MIDDLE_CELL, set: FIT, event: 'swarm' });
      await page.waitForTimeout(3800);
      await dev({ perk: 1 });
      await dev({ duty: 1 });
    },
    wait: 1300,
  },
  // The same some seconds later.
  later: { part: 'game', open: async () => {}, wait: 5200, close: ({ choose }) => choose() },
  wheel: {
    part: 'game',
    needsTouch: true,
    open: ({ press }) => press('.tb.thumb'),
    wait: 500,
    close: ({ page }) => page.touchscreen.tap(5, 5),
  },
  map: {
    part: 'game',
    open: ({ evaluate }) => evaluate('hud.toggleMap()'),
    wait: 700,
    close: ({ evaluate }) => evaluate('hud.toggleMap()'),
  },
  // Party messages come from here: the server of the stage has nobody else on this side.
  invited: {
    part: 'game',
    open: ({ emit }) => emit('invited', { id: 9, by: 'Lavender', s: 45 }),
    wait: 900,
    close: ({ evaluate }) => evaluate('game.question?.decline()'),
  },
  befriend: {
    part: 'game',
    open: ({ emit }) => emit('friendask', { key: 'a', by: 'Lavender', s: 45 }),
    wait: 900,
    close: ({ evaluate }) => evaluate('game.question?.decline()'),
  },
  mates: { part: 'game', open: ({ showParty }) => showParty(), wait: 1500 },
  // Tasks for two: the question, the answer, the card of the task, and a stronger bond.
  both: {
    part: 'game',
    open: async ({ emit, showParty }) => {
      await showParty();
      await emit('joint', { k: 'harvest', id: 901, by: 'Mira', s: 30 });
    },
    wait: 900,
  },
  agreed: {
    part: 'game',
    open: ({ evaluate }) => evaluate('game.question?.accept()'),
    wait: 500,
    close: ({ emit }) => emit('jointnews', { k: 'over', by: 'Mira' }),
  },
  relay: {
    part: 'game',
    open: async ({ dev, emit, evaluate, showParty, until }) => {
      const { rings } = straightRace();
      const [x, y, z] = rings[0]!;
      const duty = { k: 'relay', goal: 6, job: 'forager', step: 99, course: 0, risk: 2, mate: 901, by: 'Mira' };
      await dev({ clear: 1, set: FIT, tp: [x + 4, y + 2, z - 34] });
      await until(`Math.abs(game.self.z-(${z - 34}))<20`);
      await evaluate('game.input.yaw=Math.PI');
      await showParty();
      await emit('duty', { ...duty, n: 2, part: 'wait', at: rings[3], ttl: 31 });
    },
    wait: 3900,
    close: ({ dev }) => dev({ duty: 'nectar' }),
  },
  bonded: {
    part: 'game',
    open: async ({ emit, page, until }) => {
      // the news of the new task come first
      await page.waitForTimeout(1500);
      await until(`!document.querySelector('.fest')`);
      await emit('bond', { id: 901, by: 'Mira', lv: 2 });
    },
    wait: 1300,
    close: ({ page }) => page.waitForTimeout(4600),
  },
  bond: {
    part: 'game',
    open: async ({ evaluate, page, press, showParty }) => {
      await showParty();
      await evaluate('hud.onParty()');
      await page.waitForTimeout(400);
      await press('.pt-in .bond');
    },
    wait: 700,
    close: async ({ page, leave }) => {
      await leave();
      await page.waitForTimeout(150);
      await leave();
    },
  },
  // Everything for two: with somebody at the same screen, in the middle of an activity, and alone.
  together: {
    part: 'game',
    open: async (actions) => {
      await actions.showParty();
      await openTogether(actions, POSSIBLE);
    },
    wait: 700,
    close: leaveTogether,
  },
  stories: {
    part: 'game',
    open: async (actions) => {
      await actions.showParty();
      await openTogether(actions, POSSIBLE, 'adventures');
    },
    wait: 700,
    close: leaveTogether,
  },
  contests: {
    part: 'game',
    open: async (actions) => {
      await actions.showParty();
      await openTogether(actions, POSSIBLE, 'contests');
    },
    wait: 700,
    close: leaveTogether,
  },
  // A chapter of an adventure: the question, its beginning, its end, and the end of the whole story.
  storyask: {
    part: 'game',
    open: async ({ emit, showParty }) => {
      await showParty();
      await emit('joint', { k: 'decoy', tale: ['sister', 1], id: 901, by: 'Mira', s: 30 });
    },
    wait: 900,
    close: ({ emit }) => emit('jointnews', { k: 'over', by: 'Mira' }),
  },
  chapter: {
    part: 'game',
    open: async ({ emit, page, showParty, until }) => {
      await showParty();
      await page.waitForTimeout(1500);
      await until(`!document.querySelector('.fest')`);
      const duty = { k: 'wake', goal: 3, n: 0, job: 'nurse', step: 99, risk: 2, mate: 901, by: 'Mira', part: 'home' };
      await emit('duty', { ...duty, tale: ['winter', 2] });
    },
    wait: 1600,
  },
  chapterend: {
    part: 'game',
    open: async ({ emit, page, until }) => {
      await page.waitForTimeout(1500);
      await until(`!document.querySelector('.fest')`);
      await emit('done', { ...STORY_REWARD, k: 'wake', tale: ['winter', 2] });
    },
    wait: 1600,
  },
  storyend: {
    part: 'game',
    open: async ({ emit, page, until }) => {
      await page.waitForTimeout(1500);
      await until(`!document.querySelector('.fest')`);
      await emit('done', { ...STORY_REWARD, k: 'lantern', tale: ['winter', 3] });
    },
    wait: 1600,
    close: ({ page }) => page.waitForTimeout(6500),
  },
  togetherend: {
    part: 'game',
    open: async (actions) => {
      const { emit, evaluate, showParty } = actions;
      await showParty();
      await emit('duty', { k: 'mouth', goal: 3, n: 1, step: 99, job: 'forager', mate: 901, part: 'home' });
      await openTogether(actions, { ...POSSIBLE, w: 'going' });
      await evaluate(`document.querySelector('.together-window .sbody').scrollTop=9999`);
    },
    wait: 700,
    close: leaveTogether,
  },
  togetheralone: {
    part: 'game',
    open: async (actions) => {
      await actions.emit('party', { me: 0, l: [] });
      await openTogether(actions, { id: 0, l: [] });
    },
    wait: 700,
    close: leaveTogether,
  },
  party: {
    part: 'game',
    open: async ({ evaluate, emit, showParty }) => {
      await showParty();
      await evaluate('hud.onParty()');
      await evaluate(`window.answers=setInterval(()=>game.net.emit('people',{l:${JSON.stringify(CANDIDATES)}}),30)`);
      await emit('people', { l: CANDIDATES });
      await emit('friends', { who: 'friends', l: FRIENDS });
    },
    wait: 900,
    close: async ({ leave, evaluate, emit }) => {
      await evaluate('clearInterval(window.answers)');
      await leave();
      await emit('party', { me: 0, l: [] });
      await emit('friends', { who: 'all', l: [] });
    },
  },
  pause: { part: 'game', open: (page) => page.pause(), wait: 500, close: ({ closeWindow }) => closeWindow() },
  // The lineage: its tree, the notebook, the album, a card from it, and the look.
  tree: {
    part: 'game',
    open: async ({ page, pause, press, emit }) => {
      await pause();
      await page.waitForTimeout(200);
      await press('dialog .kin-way');
      await page.waitForTimeout(300);
      await emit('lineage', LINEAGE);
    },
    wait: 1300,
  },
  goals: {
    part: 'game',
    open: async ({ press, emit }) => {
      await emit('family', { now: FAMILY });
      await emit('goals', { own: GOALS, won: 1250, left: 3.4 * 86_400 });
      await press('dialog .tab[data-k=goals]');
    },
    wait: 600,
    close: ({ emit }) => emit('family', { now: null }),
  },
  notebook: { part: 'game', open: ({ press }) => press('dialog .tab[data-k=notebook]'), wait: 500 },
  album: {
    part: 'game',
    open: async ({ page, press, emit }) => {
      await press('dialog .tab[data-k=album]');
      await page.waitForTimeout(300);
      await emit('album', { l: LIVES, pages: PAGES });
    },
    wait: 500,
  },
  sharedpage: {
    part: 'game',
    open: ({ press }) => press('[data-key=shared-0]'),
    wait: 1500,
    close: async ({ page, press, emit }) => {
      await press('dialog [data-back]');
      await page.waitForTimeout(300);
      // the game has asked for the album again, and the one of the server is empty
      await emit('album', { l: LIVES, pages: PAGES });
    },
  },
  oldcard: {
    part: 'game',
    open: async ({ page, press, emit }) => {
      await press('[data-key^=life-]');
      await page.waitForTimeout(300);
      await emit('album', { id: LIVES[0]!.id, card: LIFE });
    },
    wait: 1500,
  },
  dress: {
    part: 'game',
    open: async ({ page, press, evaluate }) => {
      // low windows hide the tabs while a card is open
      await evaluate(`document.querySelector('dialog [data-back]')?.click()`);
      await page.waitForTimeout(200);
      await press('dialog .tab[data-k=look]');
    },
    wait: 700,
    close: async ({ page, leave, evaluate }) => {
      await leave();
      await page.waitForTimeout(150);
      await evaluate(`document.querySelector('dialog .go')?.click()`);
    },
  },
  // A family: how it is founded, its window, the two questions, and the news. The server of the stage knows nothing of it,
  // so the page does not ask.
  found: {
    part: 'game',
    open: async ({ page, pause, press, evaluate }) => {
      await evaluate(`(()=>{const send=game.net.send.bind(game.net);game.net.send=(m)=>m.t==='family'||send(m)})()`);
      await evaluate('Math.random=()=>0.3');
      await pause();
      await page.waitForTimeout(200);
      await press('dialog [data-tile=seal]');
    },
    wait: 700,
  },
  relatives: {
    part: 'game',
    open: async ({ emit, page }) => {
      await emit('family', { now: FAMILY, view: FAMILY_VIEW });
      await page.waitForTimeout(400);
    },
    wait: 400,
  },
  chronicle: { part: 'game', open: ({ press }) => press('dialog .tab[data-k=chronicle]'), wait: 400 },
  adopt: {
    part: 'game',
    open: async ({ press, emit }) => {
      await press('dialog .tab[data-k=invite]');
      await emit('familypeople', { l: RELATIVES_TO_BE });
    },
    wait: 500,
  },
  reseal: {
    part: 'game',
    open: ({ press }) => press('dialog .tab[data-k=seal]'),
    wait: 400,
    close: async ({ page, leave, evaluate }) => {
      await leave();
      await page.waitForTimeout(150);
      await evaluate(`document.querySelector('dialog .go')?.click()`);
    },
  },
  adopted: {
    part: 'game',
    open: ({ emit }) => emit('familyask', { by: 'Mira', name: 'Clover Hill', emblem: 11, color: 0, s: 45 }),
    wait: 700,
    close: ({ evaluate }) => evaluate('game.question?.decline()'),
  },
  couple: {
    part: 'game',
    open: ({ emit }) => emit('familyask', { offer: 1, head: 1, by: 'Mira', id: 901, s: 45 }),
    wait: 700,
    close: ({ evaluate }) => evaluate('game.question?.decline()'),
  },
  welcomed: {
    part: 'game',
    open: async ({ dev, until, emit }) => {
      // in the cell nobody hears of anything
      await dev({ cell: MIDDLE_CELL, duty: 'clean', set: FIT });
      await until(`!document.querySelector('.fest')`, 20_000);
      await emit('family', { now: FAMILY });
      await emit('familynews', { k: 'founded', by: FAMILY.name });
      await until(`document.querySelector('.f-family')`);
    },
    wait: 1400,
    close: ({ until }) => until(`!document.querySelector('.fest')`),
  },
  missing: {
    part: 'game',
    open: async ({ until, emit }) => {
      const played = [
        { by: 'Mira', n: 740 },
        { by: 'Vespa', n: 280 },
      ];
      await emit('familyaway', { away: 40_000, played, level: 7, up: 1, goal: 'flowers', joined: ['Papatya'] });
      await until(`document.querySelector('.f-family')`);
    },
    wait: 1300,
    close: ({ until }) => until(`!document.querySelector('.fest')`, 12_000),
  },
  goalwon: {
    part: 'game',
    open: async ({ until, emit }) => {
      await emit('goal', { k: 'flowers', n: 30, pts: 250, left: 2 });
      await until(`document.querySelector('.f-goal')`);
    },
    wait: 1300,
    close: ({ until }) => until(`!document.querySelector('.fest')`),
  },
  corner: {
    part: 'game',
    open: async ({ dev, emit, evaluate, until }) => {
      const [x, y, z, facing] = (await evaluate(`game.world.cell(${cornerCell(0)})`)) as number[];
      await dev({ tp: [x! + facing! * 0.3, y! - 2.4, z! - 0.5], set: { ...FIT, mode: Mode.walk } });
      await until(`Math.abs(game.self.y-(${y! - 2.4}))<2&&game.self.mode===${Mode.walk}`);
      const { emblem, color, level } = SLEEPING_FAMILY;
      await emit('families', {
        l: [
          [0, emblem, color, level, [900]],
          [4, 9, 3, 52, [901]],
        ],
      });
      await emit('family', { now: SLEEPING_FAMILY });
    },
    wait: 1500,
    close: async ({ emit }) => {
      await emit('families', { l: [] });
      await emit('family', { now: null });
    },
  },
  options: {
    part: 'game',
    open: async ({ page, pause, press }) => {
      await pause();
      await page.waitForTimeout(200);
      await press('dialog [data-tile=gear]');
    },
    wait: 500,
    close: async ({ page, leave, evaluate }) => {
      await leave();
      await page.waitForTimeout(150);
      await evaluate(`document.querySelector('dialog .go')?.click()`);
    },
  },
  controls: {
    part: 'game',
    open: async ({ page, pause, press }) => {
      await pause();
      await page.waitForTimeout(200);
      await press('dialog [data-tile=keys]');
    },
    wait: 500,
    close: async ({ page, leave, evaluate }) => {
      await leave();
      await page.waitForTimeout(150);
      await evaluate(`document.querySelector('dialog .go')?.click()`);
    },
  },
  // The gamepad in the settings: the upper part, the buttons below it, and the set-up of an unknown one.
  padtab: {
    part: 'game',
    needsPad: true,
    open: async ({ page, pause, press }) => {
      await pause();
      await page.waitForTimeout(200);
      await press('dialog [data-tile=gear]');
      await press('dialog .tab[data-k=control]');
    },
    wait: 500,
  },
  padkeys: {
    part: 'game',
    needsPad: true,
    open: async ({ page, pad }) => {
      await pad.push('right', 0, 1);
      await page.waitForTimeout(700);
      await pad.push('right', 0, 0);
      await pad.press('dpadDown', 'dpadDown', 'dpadUp', 'dpadUp', 'dpadUp', 'south');
    },
    wait: 400,
    close: ({ pad }) => pad.press('menu'),
  },
  padlearn: {
    part: 'game',
    needsPad: true,
    open: async ({ page, pad, press }) => {
      await press('.set-up .btn');
      await page.waitForTimeout(700);
      await pad.press('south');
      await page.waitForTimeout(600);
      await pad.press('east');
    },
    wait: 700,
    close: async ({ page, leave, evaluate }) => {
      await evaluate(`document.querySelector('dialog .sheet>.btn:last-child')?.click()`);
      await page.waitForTimeout(200);
      await leave();
      await page.waitForTimeout(150);
      await evaluate(`document.querySelector('dialog .go')?.click()`);
    },
  },
  padlost: {
    part: 'game',
    needsPad: true,
    open: ({ pad }) => pad.unplug(),
    wait: 600,
    close: async ({ pad, closeWindow }) => {
      await pad.plug();
      await pad.press('north');
      await closeWindow();
    },
  },
  padwheel: {
    part: 'game',
    needsPad: true,
    open: async ({ pad }) => {
      await pad.press('dpadLeft');
      await pad.push('right', 0.9, 0.3);
    },
    wait: 400,
    close: async ({ pad }) => {
      await pad.push('right', 0, 0);
      await pad.press('east');
    },
  },
  devices: {
    part: 'game',
    open: async ({ page, pause, press }) => {
      await pause();
      await page.waitForTimeout(200);
      await press('dialog [data-tile=key]');
    },
    wait: 700,
  },
  written: {
    part: 'game',
    open: async ({ press, emit }) => {
      await press('.devices .sheet>.btn:not([hidden])');
      await emit('account', { do: 'backup', code: 'H7QKM-3XPRT', devices: 3, backup: 1 });
    },
    wait: 600,
    close: async ({ page, leave, evaluate }) => {
      await leave();
      await page.waitForTimeout(150);
      await evaluate(`document.querySelector('dialog .go')?.click()`);
    },
  },
  safe: { part: 'game', open: ({ emit }) => emit('keepsafe', { h: 2 }), wait: 700 },
  // The tour of the screen: the greeting and its stops.
  tour: {
    part: 'game',
    open: async ({ page, pause, press }) => {
      await pause();
      await page.waitForTimeout(200);
      await press('dialog [data-tile=eye]');
    },
    wait: 700,
  },
  ...Object.fromEntries(TOUR_STOPS.map((name) => [name, NEXT_STOP])),
  tourend: {
    part: 'game',
    open: async ({ evaluate }) => {
      await evaluate(`document.querySelector('.tour .go')?.click()`);
      return false;
    },
  },
  // The server of the stage never asks, so the page gets the messages from here.
  away: {
    part: 'game',
    open: async ({ page, evaluate }) => {
      await page.waitForTimeout(3200);
      await evaluate(`game.net.emit('away',{s:47})`);
    },
    wait: 900,
    // on a computer the question is gone as soon as the mouse moves
    close: ({ page, press, hasMouse }) =>
      hasMouse ? page.mouse.move(90, 90, { steps: 5 }) : press('.still-there .go'),
  },
  rest: {
    part: 'game',
    open: ({ evaluate }) => evaluate(`game.net.emit('rest',{})`),
    wait: 1100,
    close: async ({ page, press, until }) => {
      await press('.rest .go');
      await until(`game.joined&&game.self&&!document.getElementById('veil').classList.contains('on')`);
      await page.waitForTimeout(700);
    },
  },
  enemy: {
    part: 'game',
    open: async ({ fly, dev }) => {
      await fly(260, -420, 45);
      await dev({ hornet: [10, 4, -40], chase: 12 });
    },
    wait: 1500,
  },
  mash: {
    part: 'game',
    open: ({ dev, until }) =>
      dev({ set: { ...FIT, energy: 60 }, hornet: [0, 0, -2], chase: 20 }).then(() =>
        until('game.self.mode===6||game.self.hp<=0', 9000).catch(() => {}),
      ),
    wait: 700,
  },
  down: {
    part: 'game',
    open: async ({ fly, dev, page }) => {
      await dev({ clear: 1 });
      await fly(300, 100, 30);
      await page.waitForTimeout(400);
      await dev(LAST_BLOW);
    },
    wait: 2200,
  },
  card: {
    part: 'game',
    open: ({ dev }) => dev({ set: { stat: { duty: 9, flowers: 34, feed: 6 } }, kill: 'hornet' }),
    wait: 5500,
  },
  // The first card of an account offers a code that keeps it.
  offered: {
    part: 'game',
    open: ({ emit }) => emit('death', { card: LIFE, offer: 1 }),
    wait: 3600,
  },
  missed: { part: 'game', open: ({ emit }) => emit('missed', { card: LIFE }), wait: 1200 },
  // The end of the next life, which has records to beat.
  records: {
    part: 'game',
    open: async ({ dev, hasMouse, hasPad, page, press, until }) => {
      if (hasMouse && !hasPad) await page.keyboard.press('Enter');
      else await press('.finale .go');
      await until('game.joined&&game.self?.hp>0');
      await page.waitForTimeout(900);
      await dev({ set: { stat: { duty: 7, flowers: 51, feed: 1 } }, kill: 'age' });
    },
    wait: 5500,
  },
};

/** Lets players without a page earn experience, so that the ranking has rows. */
async function fillLeague(address: string) {
  const play = ([name, kind, experience]: (typeof LEAGUE)[number]) =>
    new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(address);
      socket.on('error', reject);
      socket.on('open', () => socket.send(JSON.stringify({ t: 'join', name, kind, lang: 'en' })));
      socket.on('message', (data, isBinary) => {
        if (isBinary || JSON.parse(String(data)).t !== 'welcome') return;
        socket.send(JSON.stringify({ t: 'dev', gain: experience }));
        setTimeout(() => {
          socket.close();
          resolve();
        }, 250);
      });
    });
  for (let first = 0; first < LEAGUE_FULL.length; first += CROWD_AT_ONCE)
    await Promise.all(LEAGUE_FULL.slice(first, first + CROWD_AT_ONCE).map(play));
}

/** These screens lead to each other, so whoever wants one of them gets all. */
const CHAINS = [
  ['known', 'beside', 'worn'],
  ['both', 'agreed'],
  ['tree', 'goals', 'notebook', 'album', 'sharedpage', 'oldcard', 'dress'],
  ['found', 'relatives', 'chronicle', 'adopt', 'reseal'],
  ['padtab', 'padkeys', 'padlearn'],
  ['devices', 'written'],
  ['tour', ...TOUR_STOPS, 'tourend'],
];

const [devicesWanted = '-', screensWanted = '-'] = process.argv.slice(2);
function chosen<T>(all: Record<string, T>, wanted: string): [string, T][] {
  const names = wanted.split(',');
  const isWanted = (name: string) => {
    const chain = CHAINS.find((one) => one.includes(name)) ?? [name];
    return chain.some((one) => names.includes(one));
  };
  return Object.entries(all).filter(([name]) => wanted === '-' || isWanted(name));
}
const devices = chosen(DEVICES, devicesWanted);
const screens = chosen(SCREENS, screensWanted);

exitAfter(Number(process.env.LIMIT ?? 170) * 1000);
mkdirSync(OUT_DIR, { recursive: true });
const [game, browser] = await Promise.all([stage({ TIME_OFFSET: String(offsetFor(1.35, 0.4)) }), launch(true)]);
await fillLeague(game.ws);

async function tour(name: string, device: Device, part: Screen['part']) {
  const { hasMouse, pad } = device;
  const own = screens.filter(
    ([, screen]) => screen.part === part && !((hasMouse || pad) && screen.needsTouch) && !(!pad && screen.needsPad),
  );
  if (!own.length) return;
  const context = await browser.newContext({
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: device.density,
    hasTouch: !hasMouse,
    isMobile: !hasMouse,
    locale: process.env.LOCALE ?? 'en-US',
  });
  const page = await context.newPage();
  const errors = collectErrors(page);
  if (device.insets) {
    const [top, right, bottom, left] = device.insets;
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom, left } });
  }
  await VirtualPad.install(page);
  const isCouch = device.half !== undefined || !!device.isTv;
  if (isCouch) await page.addInitScript(sitDown({ halves: device.half ? [1, 2] : [1], isTv: device.isTv }));
  await page.goto(`${game.url}/${isCouch ? 'couch/' : ''}?${part === 'game' ? 'auto=Elif&' : ''}q=low`);
  const view = isCouch ? await halfOf(page, device.half ?? 1) : page;
  const actions = actionsOf(page, view, device);
  await actions.until(
    part === 'game'
      ? 'window.ready===true&&game.joined&&game.self'
      : 'window.ready===true&&session.ranking?.week.top.length',
    40_000,
  );
  if (pad) {
    await actions.pad.plug(PAD_IDS[pad]);
    await actions.pad.press('north');
  }
  if (part === 'game') {
    await actions.dev({ gain: OWN_EXPERIENCE });
    await actions.until(`!document.getElementById('veil').classList.contains('on')`);
    await actions.choose();
  }
  for (const [screenName, screen] of own) {
    try {
      if ((await screen.open(actions)) === false) continue;
      await page.waitForTimeout(screen.wait ?? 600);
      await page.screenshot({ path: `${OUT_DIR}/${name}-${screenName}.png` });
      await screen.close?.(actions);
      await page.waitForTimeout(150);
    } catch (error) {
      console.log(`${name}-${screenName}: ${String((error as Error).message).split('\n')[0]}`);
    }
  }
  if (errors.length) console.log(name, part, [...new Set(errors)].slice(0, 4).join('\n'));
  await context.close();
}

const jobs = devices.flatMap(([name, device]) => [() => tour(name, device, 'menu'), () => tour(name, device, 'game')]);
await Promise.all(
  Array.from({ length: PAGES_AT_ONCE }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  }),
);
await browser.close();
await game.close();
process.exit();
