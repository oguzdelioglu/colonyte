// What a page of version 14 sends, and what it needs in the messages of the server. An app of a store that was built with
// this version goes on playing for months, so this is a record and never changes: a new message or field does not belong
// here. When a test fails in this file, the server has left something out or changed it, and every such app would break.
// See "Older versions" in CONTRIBUTING.md. The file goes when MIN_PROTOCOL rises, and a record of that version takes its
// place.
import assert from 'node:assert/strict';

/** Throws when the page could not use the value. */
type Check = (value: unknown, where: string) => void;
type Fields = Readonly<Record<string, Check>>;

const typeOf =
  (...types: string[]): Check =>
  (value, where) =>
    assert.ok(types.includes(typeof value), `a page of version 14 needs ${where} as a ${types.join(' or ')}: ${value}`);
const num = typeOf('number');
const str = typeOf('string');
const bool = typeOf('boolean');
/** The page can do without it. */
const maybe =
  (check: Check): Check =>
  (value, where) => {
    if (value !== undefined) check(value, where);
  };
const orNull =
  (check: Check): Check =>
  (value, where) => {
    if (value !== null) check(value, where);
  };
const all =
  (check: Check): Check =>
  (value, where) => {
    assert.ok(Array.isArray(value), `a page of version 14 needs ${where} as a list`);
    for (const [index, item] of value.entries()) check(item, `${where}[${index}]`);
  };
/** A list whose first places have a fixed meaning. More may follow. */
const row =
  (...checks: Check[]): Check =>
  (value, where) => {
    assert.ok(Array.isArray(value), `a page of version 14 needs ${where} as a list`);
    for (const [index, check] of checks.entries()) check(value[index], `${where}[${index}]`);
  };
const has =
  (fields: Fields): Check =>
  (value, where) => {
    assert.ok(typeof value === 'object' && value !== null, `a page of version 14 needs ${where}`);
    for (const [name, check] of Object.entries(fields))
      check((value as Record<string, unknown>)[name], `${where}.${name}`);
  };

// ---- parts of several messages ----

const COLONY: Fields = {
  pop: num,
  honey: num,
  nectar: num,
  pollen: num,
  brood: num,
  larva: num,
  dirty: num,
  clean: num,
  worn: num,
  built: num,
  temp: num,
  gate: num,
  gen: num,
  queen: typeOf('number', 'boolean'),
  care: num,
  mood: num,
  heirs: maybe(num),
  snow: num,
  bees: num,
  hornets: num,
  players: num,
  nest: num,
  storey: num,
  growth: num,
  ranked: all(row(num, num)),
};
const CARD: Fields = {
  name: str,
  kind: num,
  cause: str,
  by: str,
  age: num,
  full: bool,
  pts: num,
  gen: num,
  job: str,
  lv: all(num),
  flowers: num,
  nectar: num,
  pollen: num,
  fed: num,
  clean: num,
  built: num,
  honey: num,
  dances: num,
  rescues: num,
  balls: num,
  prey: num,
  km: num,
  trait: str,
  perks: maybe(all(str)),
  hunts: maybe(num),
  life: num,
  date: num,
  style: maybe(num),
  rec: maybe(all(has({ k: str, v: num, best: num }))),
};
const SEAL: Fields = { emblem: num, color: num };
const TREE = has({});
const TREES = has({ bee: TREE, hornet: TREE });
const GOAL: Fields = { k: str, n: num, c: num };
const PLACES = has({ taken: num, total: num });
const SAVED_LIFE = orNull(has({ age: num, hp: num }));
const FAMILY_NOW: Fields = {
  ...SEAL,
  name: str,
  level: num,
  corner: num,
  n: num,
  head: maybe(num),
  goal: has(GOAL),
  members: all(row(num, str, num, num, num)),
};
const FAMILY_VIEW: Fields = {
  ...FAMILY_NOW,
  founded: num,
  points: num,
  week: num,
  place: num,
  list: all(has({ n: num, name: str, kind: num, id: num, seen: num, kin: num, week: num, points: num, share: num })),
  chronicle: all(has({ at: num, k: str, by: str, n: maybe(num), what: maybe(str) })),
};
const CHAMPION: Fields = { place: num, name: str, kind: num, points: num, me: maybe(num) };
const FIGURES: Fields = {
  pop: num,
  honey: num,
  swarms: num,
  queens: num,
  won: num,
  lost: num,
  foes: num,
  storeys: num,
  prey: num,
};
const OUTCOME: Fields = { no: num, place: num, points: num, players: num, prize: num, top: all(has(CHAMPION)) };
const STANDING = orNull(has({ place: num, points: num, rival: orNull(has({ name: str, points: num })) }));
const RANKED: Fields = { name: str, kind: num, points: num, title: num, online: maybe(num), me: maybe(num) };
const BOARD = has({
  top: all(has({ ...RANKED, job: str, deeds: has({}), lives: num })),
  players: num,
  me: STANDING,
  near: maybe(all(has({ ...RANKED, place: num }))),
});
const PAST = has({
  now: has({ no: num, left: num, top: all(has(CHAMPION)), me: orNull(has({ place: num, points: num })) }),
  weeks: all(has({ no: num, top: all(has(CHAMPION)), family: orNull(has({ ...SEAL, name: str, points: num })) })),
  years: all(has({ no: num, at: num, figures: has(FIGURES), top: all(has(CHAMPION)) })),
  trophies: orNull(has({ week: all(num), year: all(num) })),
});
const FAMILY_BOARD = has({
  top: all(has({ ...SEAL, id: num, name: str, level: num, members: num, points: num, here: num, me: maybe(num) })),
  families: num,
  me: orNull(has({ place: num, points: num })),
});
const BOND = has({ points: num, minutes: num, tasks: num, relay: num, since: num });
const ID: Fields = { id: num };
const BY: Fields = { by: str };
const SPOT: Fields = { x: num, y: num, z: num };
const LOAD: Fields = { n: num, pts: num };

// ---- what the page hears ----

/** By the name of the message. Names that are not here are newer than the page, and it passes them over. */
const HEARD: Readonly<Record<string, Fields>> = {
  welcome: {
    ...ID,
    token: str,
    inv: str,
    protocol: num,
    digest: num,
    now: num,
    kind: num,
    yaw: num,
    lives: num,
    child: maybe(num),
  },
  peek: {
    me: orNull(
      has({
        name: str,
        bee: SAVED_LIFE,
        hornet: SAVED_LIFE,
        lives: num,
        kin: num,
        pts: num,
        free: has({ bee: num, hornet: num }),
        style: num,
        child: maybe(num),
        family: maybe(orNull(has({ ...SEAL, name: str, level: num, here: all(str), goal: has(GOAL) }))),
      }),
    ),
    places: has({ bees: PLACES, hornets: PLACES }),
    players: num,
    now: num,
    col: has(COLONY),
  },
  ranking: {
    left: num,
    week: BOARD,
    all: BOARD,
    champion: orNull(has(CHAMPION)),
    families: maybe(FAMILY_BOARD),
    past: maybe(PAST),
  },
  results: {
    week: maybe(has(OUTCOME)),
    year: maybe(has({ ...OUTCOME, figures: has(FIGURES), record: maybe(num) })),
    missed: maybe(num),
  },
  chat: {
    l: all(
      has({
        n: num,
        at: num,
        ch: str,
        name: str,
        kind: num,
        key: str,
        id: num,
        place: maybe(num),
        me: maybe(num),
        m: maybe(str),
        what: maybe(str),
        note: maybe(str),
      }),
    ),
    old: maybe(num),
  },
  chatno: { why: str, n: num },
  chatgone: { l: all(num) },
  chatgate: { is: str, from: num, young: maybe(num) },
  other: {},
  outdated: {},
  erased: {},
  renamed: { name: str },
  full: {},
  nohornet: {},
  refused: { why: str, s: num, until: maybe(num), reason: maybe(str) },
  away: { s: num },
  rest: {},
  account: { do: str, code: maybe(str), s: maybe(num), devices: num, backup: num, child: maybe(num) },
  recovered: { token: orNull(str), name: maybe(str), child: maybe(num) },
  missed: { card: has(CARD) },
  death: { card: has(CARD), offer: maybe(num) },
  keepsafe: { h: num },
  lineage: {
    points: num,
    level: num,
    trees: TREES,
    open: has({ bee: bool, hornet: bool }),
    book: has({}),
    look: has({}),
    lives: num,
  },
  album: {
    l: maybe(all(has({ ...ID, kind: num, ended: num, points: num, age: num, cause: str }))),
    id: maybe(num),
    card: maybe(orNull(has(CARD))),
  },
  kin: { lv: num, from: num, free: num },
  note: { k: str, pts: num },
  goals: { own: all(has(GOAL)), won: num, left: num },
  goal: { k: str, n: num, pts: num, left: num, family: maybe(str) },
  family: { now: orNull(has(FAMILY_NOW)), view: maybe(orNull(has(FAMILY_VIEW))) },
  families: { l: all(row(num, num, num, num, all(num))) },
  familynews: { k: str, ...BY },
  familyask: {
    ...BY,
    s: num,
    name: maybe(str),
    emblem: maybe(num),
    color: maybe(num),
    offer: maybe(num),
    id: maybe(num),
    child: maybe(num),
    head: maybe(num),
  },
  familypeople: { l: all(has({ ...ID, name: str, kind: num, how: str, busy: maybe(num) })) },
  familyaway: {
    away: num,
    played: all(has({ ...BY, n: num })),
    level: num,
    up: num,
    goal: orNull(str),
    joined: all(str),
  },
  familylevel: { lv: num, from: num },
  col: COLONY,
  colony: { e: str },
  crowned: { n: num },
  nest: { e: str, n: num, xp: maybe(num) },
  wx: { n: str, cloud: num, rain: num, fog: num, snow: num, windX: num, windZ: num, temp: num },
  hz: { webs: all(num), spray: num },
  web: { i: num, on: num },
  spray: { on: num, s: maybe(num) },
  event: {
    k: str,
    n: num,
    goal: num,
    s: num,
    zone: num,
    at: row(num, num, num),
    fresh: num,
    id: maybe(num),
    hp: maybe(num),
    stage: maybe(str),
    alone: maybe(num),
    to: maybe(row(num, num, num)),
  },
  evend: { k: str, ok: num, mine: num, xp: maybe(num), lost: maybe(num) },
  me: {
    xp: all(num),
    trait: str,
    perks: all(str),
    picks: num,
    next: num,
    streak: num,
    site: (value, where) => (value === 0 ? undefined : has({ x: num, z: num, sp: num })(value, where)),
    kin: num,
    pts: num,
    tree: TREE,
    style: num,
    days: num,
  },
  duty: {
    k: str,
    n: num,
    goal: num,
    job: str,
    step: num,
    at: maybe(row(num, num, num, num)),
    zone: maybe(num),
    course: maybe(num),
    seen: maybe(all(num)),
    who: maybe(num),
    ttl: maybe(num),
    risk: maybe(num),
    mate: maybe(num),
    by: maybe(str),
    part: maybe(str),
    foe: maybe(row(num, num)),
  },
  done: {
    k: str,
    step: num,
    e: num,
    xp: num,
    pts: num,
    job: str,
    total: num,
    zone: maybe(num),
    risk: maybe(num),
    streak: num,
    by: maybe(str),
  },
  calm: { k: str },
  late: {},
  ghost: { ms: num, path: all(num) },
  split: { d: num },
  raced: { ms: num, best: num, two: maybe(num) },
  haul: LOAD,
  haulpaid: LOAD,
  haullost: LOAD,
  gold: { i: num, s: num },
  goldgot: { pts: num },
  caught: {},
  surge: { n: num, s: num, by: maybe(str) },
  glow: { ...ID, s: num },
  offer: {
    s: num,
    cur: num,
    l: all(has({ k: str, goal: num, job: str, zone: maybe(num), risk: maybe(num), xp: num, e: num })),
  },
  perk: { l: all(str), n: num },
  perked: { k: str },
  level: { job: str, lv: num },
  work: { q: num, n: num },
  hurt: { ...ID, ...SPOT, d: num, c: str },
  hit: { ...ID, d: num, hp: num, end: maybe(num), k: maybe(num), crit: maybe(num), soft: maybe(num) },
  slain: { k: num, xp: num, own: num },
  grabbed: {},
  grapple: ID,
  pinned: {},
  cling: { n: num },
  shaken: { n: num },
  ballkill: {},
  burst: { n: num },
  unfair: { ...ID, ...BY },
  relative: { ...ID, ...BY },
  alarm: SPOT,
  hunt: ID,
  chase: ID,
  stalk: { ...ID, k: num },
  frog: ID,
  bird: { w: num, id: maybe(num) },
  spared: { ...ID, ...BY },
  unprotected: {},
  aim: { ...ID, k: num, s: num },
  unaim: ID,
  dodge: { ...ID, k: num },
  down: { c: str, s: num },
  coming: { n: num },
  sos: { ...ID, ...BY, ...SPOT },
  saved: BY,
  rescued: BY,
  fed: BY,
  groomed: BY,
  ask: { ...ID, ...BY },
  nodance: { ...ID, ...BY },
  danceroom: { ...ID, ...BY },
  dance: { ...BY, x: num, z: num, sp: num, k: num },
  followers: { n: num },
  bornfrom: { ...BY, n: num },
  raised: BY,
  friend: { ...ID, ...BY },
  sig: { ...ID, ...SPOT, k: num },
  party: { me: num, l: all(has({ ...ID, n: num, name: str, bond: maybe(BOND) })) },
  people: { l: all(has({ ...ID, name: str, far: num, busy: maybe(num) })) },
  invited: { ...ID, ...BY, s: num },
  mates: { l: all(row(num, num, num, num, num, num)) },
  partynews: { k: str, ...BY },
  bond: { ...ID, ...BY, lv: num },
  call: { ...ID, ...BY, s: num },
  joint: { ...ID, ...BY, k: str, s: num },
  jointnews: { k: str, ...BY },
  friends: { who: str, l: all(has({ ...ID, key: str, name: str, is: str, kind: num })) },
  friendask: { ...BY, key: str, s: num },
};

/** Throws when a page of version 14 could not read this message. The helpers pass every message of every test through it. */
export function readLikePage14(message: { t: string }) {
  const fields = Object.hasOwn(HEARD, message.t) ? HEARD[message.t] : undefined;
  if (fields) has(fields)(message, message.t);
}

// ---- what the page sends ----

const token = 'k'.repeat(43);
const PERSON = { name: 'Ada', kind: 0, token, lang: 'en', away: 0 };
/** Everything that the page can send, each kind of request at least once. */
export const SENT: readonly Readonly<Record<string, unknown>>[] = [
  { t: 'ping', c: 1234.5, rtt: 40 },
  { t: 'peek', token },
  { t: 'ranking', token, long: 1 },
  { t: 'join', ...PERSON, token: '', with: 'ABCDEF', child: 1 },
  { t: 'join', ...PERSON, beside: 'ABCDEF', guest: 1 },
  { t: 'reborn', ...PERSON, trait: 'swift' },
  { t: 'here' },
  { t: 'giveup' },
  { t: 'skip' },
  { t: 'help' },
  { t: 'surge' },
  ...['transfer', 'backup', 'signout', 'delete'].map((request) => ({ t: 'account', do: request, token })),
  { t: 'account', do: 'child', token, on: 1 },
  { t: 'sig', k: 5 },
  { t: 'take', i: 2 },
  { t: 'pick', k: 'swift' },
  { t: 'recover', code: 'ABCD-1234', keys: [token] },
  ...['all', 'party', 'family'].map((channel) => ({ t: 'chat', ch: channel, m: 'Hello' })),
  { t: 'rules', age: 16 },
  { t: 'report', n: 12 },
  { t: 'badname', token, key: 'abc123' },
  { t: 'badname', token, board: 'week', name: 'Ada' },
  { t: 'lineage', token, do: 'open' },
  { t: 'lineage', token, do: 'spend', side: 'bee', branch: 'wing' },
  { t: 'lineage', token, do: 'spread', side: 'hornet' },
  { t: 'lineage', token, do: 'reset', side: 'bee' },
  { t: 'lineage', token, do: 'look', place: 'trail', choice: 1 },
  { t: 'album', token },
  { t: 'album', token, id: 3 },
  ...['list', 'accept', 'decline', 'leave'].map((request) => ({ t: 'party', do: request })),
  { t: 'party', do: 'invite', id: 77 },
  { t: 'party', do: 'remove', n: 2 },
  { t: 'joint', do: 'ask', id: 77 },
  { t: 'joint', do: 'yes' },
  { t: 'joint', do: 'no' },
  ...['open', 'people', 'decline', 'leave'].map((request) => ({ t: 'family', do: request })),
  { t: 'family', do: 'found', name: 'Linden', emblem: 2, color: 3 },
  { t: 'family', do: 'change', name: 'Linden', emblem: 2, color: 3 },
  { t: 'family', do: 'accept', name: 'Linden' },
  { t: 'family', do: 'invite', id: 77 },
  { t: 'family', do: 'remove', n: 2 },
  { t: 'family', do: 'report', id: 5, token },
  { t: 'friends', do: 'add', id: 77 },
  { t: 'friends', do: 'block', key: 'abc123' },
  ...['accept', 'remove', 'unblock'].map((request) => ({ t: 'friends', do: request, key: 'abc123' })),
  ...['all', 'friends', 'none'].map((who) => ({ t: 'friends', do: 'inviters', who })),
];

// ---- messages in bytes ----

const SELF = {
  ack: 513,
  id: 1027,
  kind: 1,
  mode: 2,
  act: 3,
  actAge: 4,
  x: 1.5,
  y: 2.5,
  z: -3.5,
  vx: 4.5,
  vy: 5.5,
  vz: -6.5,
  nx: 0,
  ny: 1,
  nz: 0,
  hx: 0,
  hy: 0,
  hz: -1,
  air: 7.5,
  swim: 0.5,
  dash: 1.25,
  rush: 0.25,
  speed: 1,
  windX: -8,
  windZ: 9,
  flags: 4097,
  energy: 90,
  heat: 37,
  hp: 80,
  wear: 0.1,
  nectar: 0.2,
  pollen: 0.3,
  pollenSp: 5,
  water: 0.4,
  resin: 0.5,
  wax: 0.6,
  jelly: 0.7,
  wet: 0.8,
  age: 21.5,
  hint: 6,
  hintTarget: 1541,
  workProgress: 0.9,
  zoneStart: 0.44,
  zoneWidth: 0.24,
  pace: 0.5,
  mustRelease: 1,
  meter: 0.96,
  clingers: 7,
  carrier: 2055,
  seat: 8,
};
const BEING = {
  id: 1027,
  kind: 1,
  name: 'Çiğdem',
  looksSeed: 9,
  px: 70000,
  py: 80000,
  pz: 90000,
  mode: 0,
  act: 2,
  actAge: 3,
  carrier: 0,
  seat: 0,
  o0: 64,
  o1: 0,
  o2: 0,
  look: 0x01020304,
  hp: 200,
  flags: 33,
  kin: 12,
  style: 4660,
};
/** Contents, and the bytes in which the page has written or can read them. */
export const BYTES = {
  input: {
    content: { seq: 513, wx: 1, wy: -1, wz: 0, yaw: Math.PI, pitch: 0, btn: 1027 },
    bytes: '0101027f8100ff7f00000304',
  },
  self: {
    content: SELF,
    bytes:
      '010203040102033c0000c03f00002040000060c0000090400000b0400000d0c0000000000000803f000000000000000000000000000080bf' +
      '0000f0400000003f0000a03f0000803ea0e0240110e194c819324b05647d96afc8fc53060506e16e3c6401f007070808',
  },
  /** Another being: seen for the first time, and then what has changed since. */
  being: {
    content: BEING,
    bytes: '0304ff010908c38769c49f64656d701101803801905f010002034004030201c8210c3412',
    changes: [
      { to: { px: 70100, py: 79900, hp: 100 }, bytes: '030421649c006421' },
      { to: { px: 70800, mode: 1, o1: 10, o2: 20 }, bytes: '03040e640000010203400a14' },
      {
        to: { px: 170000, mode: 6, carrier: 2055, seat: 4, o1: 10, o2: 20, kin: 13 },
        bytes: '03048f109802803801905f01060203070804400a140d3412',
      },
    ],
  },
  /** Flowers and cells. */
  runs: { content: [7, 7, 7, 7, 7, 1, 2, 2], bytes: '050701010202' },
} as const;

// ---- the meadow and the way in which bodies move ----

/** See World.digest. An app builds the meadow itself and cannot enter another one. */
export const MEADOW = 2316559299;

const { up, down, sprint, use, dash } = { up: 1, down: 2, sprint: 4, use: 8, dash: 512 };
/**
 * Where a body ends after ten seconds, with the buttons of each step of two thirds of a second. The page works out the
 * way of its player before the server has answered: with other rules the bee would tremble. height: above the ground.
 */
export const WAYS = [
  { kind: 0, from: { x: 10, height: 40, z: -300 }, buttons: [up, 0, sprint, dash, down], to: [89.795, 47.894, -337.5] },
  {
    kind: 1,
    from: { x: 10, height: 40, z: -300 },
    buttons: [up, 0, sprint, dash, down],
    to: [84.137, 47.894, -343.107],
  },
  { kind: 0, from: { x: 10, height: 3, z: -300 }, buttons: [use, use, 0, 0, 0, sprint], to: [18.297, 7.916, -302.271] },
  { kind: 1, from: { x: 10, height: 3, z: -300 }, buttons: [use, use, 0, 0, 0, sprint], to: [20.337, 8.125, -302.676] },
  { kind: 0, from: { x: 0.5, height: 88, z: -700 }, buttons: [use, use, 0, 0, 0, 0], to: [1.53, 115.344, -702.627] },
] as const;
