// Apps of the stores carry the files of the game with them, so for months an older page meets a newer server. A page of the
// oldest version that may still connect plays with the server of today. An app and a page of the website go through two
// updates of the server, and the second one is too new for them. Another page hears of things that do not exist yet.
// Silent, opens no window. Needs the history of the repository.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Page } from 'playwright-core';
import type { Ring } from '../../client/src/game/guide.ts';
import { NO_LESSON } from '../../client/src/i18n/index.ts';
import { PAGE_ORIGIN, SERVER_ORIGIN } from '../../scripts/stage.ts';
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { MIN_PROTOCOL, Msg, PROTOCOL, type SelfState, Writer, writeEntity, writeSelf } from '../../shared/protocol.ts';
import { RINGS } from '../../shared/rings.ts';
import { callsOf, insideApp, pressBack } from './lib/app-shell.ts';
import { hasTask, PAGE_IS_READY, shows, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, hoverAboveMeadow, joinFromMenu, leaveCell, openPage, TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';
import { copyServer, serveOldPage, temporaryDirectory } from './lib/versions.ts';

/**
 * From this commit the oldest app was built that may still connect. It rises together with MIN_PROTOCOL. No app is out yet:
 * this is the last page of the website with the messages of that version. OLD=<commit> tries another.
 */
const OLDEST_APP = process.env.OLD ?? '1416600';
/** Work that this page has never heard of, and the last kind of animal that it can draw. */
const YOUNGER_TASKS = ['stray', 'cobweb', 'butterfly'];
const LAST_KIND_OF_OLDEST = Kind.mouse;

declare const game: any;

limitTime();
const report = new Report();
const directory = temporaryDirectory();
const database = join(directory, 'game.db');
const tomorrow = copyServer(directory, 'tomorrow', { PROTOCOL: PROTOCOL + 1, MIN_PROTOCOL });
const nextYear = copyServer(directory, 'next-year', { PROTOCOL: PROTOCOL + 1, MIN_PROTOCOL: PROTOCOL + 1 });
const [testGame, oldPages] = await Promise.all([
  TestGame.start({ APP_ORIGINS: PAGE_ORIGIN, DB: database }),
  serveOldPage(directory, OLDEST_APP),
]);

const [veteran, app, website, newcomer, { page: dreamer, errors: errorsOfDreamer }] = await Promise.all([
  testGame.openPage(DESKTOP, { initScript: insideApp({ store: 'android', version: '0.9.0', server: oldPages.url }) }),
  testGame.openPage(DESKTOP, { initScript: insideApp({ store: 'ios', version: '1.0.0', server: SERVER_ORIGIN }) }),
  testGame.openPage(DESKTOP),
  testGame.openPage(DESKTOP),
  openPage(testGame.browser, DESKTOP),
]);
let visitsToWebsite = 0;
website.on('load', () => visitsToWebsite++);

async function open(page: Page, url: string, name: string) {
  await page.goto(`${url}/?q=low`);
  await waitUntil(page, PAGE_IS_READY);
  await joinFromMenu(page, name);
  await waitUntil(page, VEIL_IS_GONE);
  await sendDev(page, { set: FIT });
}
const hasRead = (page: Page, text: string) =>
  waitUntil(page, `game.chat.lines.some(({m})=>m===${JSON.stringify(text)})`);
const isClosed = (page: Page) => waitUntil(page, `!document.querySelector('dialog')&&game.input.enabled`);

await Promise.all([
  open(veteran, oldPages.url, 'Veteran'),
  open(app, testGame.stage.url, 'Ada'),
  open(website, testGame.stage.url, 'Bora'),
  open(dreamer, testGame.stage.url, 'Mina'),
  newcomer.goto(`${testGame.stage.url}/?q=low`),
]);

// ---- the oldest page, today's server ----

/** Flies through every ring. Only the way is shortened by teleport. */
async function finishRace(page: Page) {
  await sendDev(page, { duty: 'race' });
  await waitUntil(page, `${hasTask('race')}&&game.guide.rings().length>0`);
  for (let count = 1; count <= RINGS.race!; count++) {
    const { x, y, z } = await evaluate<Ring>(page, 'game.guide.rings()[0]');
    await sendDev(page, { tp: [x, y, z], set: FIT });
    await waitUntil(page, `!(${hasTask('race')})||game.guide.duty.n>=${count}`);
  }
  await waitUntil(page, `!(${hasTask('race')})`);
}

async function playOldPage(page: Page) {
  const story = report.story('a page of the oldest version', () => [page]);
  await story('leaves the cell, flies out and wins a race', async () => {
    await leaveCell(page);
    await hoverAboveMeadow(page);
    await finishRace(page);
  });
  await story(
    'has a neutral text for work that it does not know, shows none of its animals, and can leave it',
    async () => {
      for (const task of YOUNGER_TASKS) {
        await sendDev(page, { duty: task });
        await waitUntil(page, `${hasTask(task)}&&${shows('.duty', en.app.unknown)}`);
        await page.waitForTimeout(NEWS_ARRIVE_MS);
        assert.doesNotMatch(await evaluate<string>(page, WHOLE_TEXT), RAW_TEXT);
      }
      const kinds = await evaluate<number[]>(page, '[...game.net.remotes.values()].map(({net})=>net.kind)');
      assert.ok(Math.max(...kinds) <= LAST_KIND_OF_OLDEST, `kinds on the page: ${kinds}`);
      await page.keyboard.press('KeyN');
      await waitUntil(page, `!(${hasTask(YOUNGER_TASKS.at(-1)!)})`);
    },
  );
  await story('accepts the rules of the chat, writes, and reads an answer', async () => {
    await page.keyboard.press('Enter');
    await waitUntil(page, 'hud.chat.isOpen');
    await page.keyboard.type('greetings from long ago');
    await page.keyboard.press('Enter');
    await page.locator('.rules-window input').fill('1990');
    await page.keyboard.press('Enter');
    await isClosed(page);
    await hasRead(app, 'greetings from long ago');
    await sendDev(app, { chat: 30 });
    await evaluate(app, `game.chat.say('all','greetings from today')`);
    await hasRead(page, 'greetings from today');
  });
  await story('shows the lineage and begins another life', async () => {
    await page.keyboard.press('Escape');
    await page.click('dialog .kin-way');
    for (const tab of ['notebook', 'album', 'look', 'tree']) await page.click(`dialog .tab[data-k=${tab}]`);
    await page.locator('dialog .kin-tree').waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await isClosed(page);
    await sendDev(page, { kill: 'hornet' });
    await page.click('.finale .btn.go');
    await waitUntil(page, `!document.querySelector('.finale')&&game.self.age<1&&session.lives===1`);
  });
}

// ---- today's page, things that only tomorrow's server knows ----

/** A name that no page knows. Nobody may ever read it. */
const NEW = 'somethingNew';
const NUMBER = 99;
const PLACE = { x: 300, y: 60, z: 100 };
const BORA = { by: 'Bora', id: NUMBER };
const LONG_AGO = 1_790_000_000;
const OLD_TASK = { k: 'nectar', goal: 2, job: 'forager', xp: 10, e: 1 };
const CARD = {
  ...{
    name: 'Mina',
    kind: Kind.bee,
    cause: NEW,
    by: '',
    age: 12,
    full: false,
    pts: 5,
    gen: 1,
    job: NEW,
    lv: [1, 1, 1],
  },
  ...{
    flowers: 1,
    nectar: 1,
    pollen: 1,
    fed: 0,
    clean: 0,
    built: 0,
    honey: 0,
    dances: 0,
    rescues: 0,
    balls: 0,
    prey: 0,
  },
  ...{ km: 1, trait: NEW, perks: [NEW, 'wings'], hunts: 0, life: 1, date: LONG_AGO, style: 0xffff },
  rec: [{ k: NEW, v: 3, best: 2 }],
};
type Message = [name: string, content: object];
/** Animals and a place that the page does not know either. */
const LIVELY_WORK = {
  ...{ n: 1, goal: 3, job: 'forager', step: NO_LESSON },
  ...{ at: [PLACE.x, PLACE.y, PLACE.z, 20], foe: [NUMBER, NUMBER], guests: [NUMBER] },
};
const NEWS: Message[] = [
  [NEW, { any: 1 }],
  ['note', { k: `${NEW}:1`, pts: 50 }],
  ['goals', { own: [{ k: NEW, n: 3, c: 1 }], won: 0, left: 5000 }],
  ['goal', { k: NEW, n: 3, pts: 100, left: 1 }],
  ['colony', { e: NEW }],
  ['nest', { e: NEW, n: 2 }],
  ['event', { k: NEW, n: 0, goal: 5, s: 60, zone: NUMBER, at: [PLACE.x, PLACE.y, PLACE.z], fresh: 1 }],
  ['evend', { k: NEW, ok: 1, mine: 1, xp: 5 }],
  ['evend', { k: NEW, ok: 0, mine: 0 }],
  ['sig', { ...BORA, ...PLACE, k: NUMBER }],
  ['slain', { k: NUMBER, xp: 5, own: 1 }],
  ['aim', { id: NUMBER, k: NUMBER, s: 1 }],
  ['dodge', { id: NUMBER, k: NUMBER }],
  ['stalk', { id: NUMBER, k: NUMBER }],
  ['hurt', { ...PLACE, d: 5, c: NEW, id: 0 }],
  ['level', { job: NEW, lv: 3 }],
  ['perk', { l: [NEW, 'wings', 'sting'], n: 1 }],
  ['perked', { k: NEW }],
  ['offer', { s: 9, cur: 0, l: [{ ...OLD_TASK, k: NEW, job: NEW, zone: NUMBER }, OLD_TASK] }],
  ['duty', { k: NEW, n: 1, goal: 3, job: NEW, step: NO_LESSON, zone: NUMBER, at: [PLACE.x, PLACE.y, PLACE.z, 20] }],
  ['done', { k: NEW, step: NO_LESSON, e: 1, xp: 5, pts: 50, job: NEW, total: 3, zone: NUMBER, streak: 1 }],
  ['duty', { ...LIVELY_WORK, k: NEW, part: NEW, cut: [NUMBER], ttl: 9 }],
  ['duty', { ...LIVELY_WORK, k: 'stray', part: NEW }],
  ['scene', { e: NEW, n: 1, id: NUMBER, s: 1 }],
  ['partynews', { k: NEW, by: 'Bora' }],
  ['joint', { ...BORA, k: NEW, s: 20 }],
  ['jointnews', { k: NEW, by: 'Bora' }],
  ['bond', { ...BORA, lv: NUMBER }],
  ['familynews', { k: NEW, by: 'Bora' }],
  ['familyask', { by: 'Bora', s: 20, name: 'Sunny side', emblem: NUMBER, color: NUMBER }],
  ['families', { l: [[3, NUMBER, NUMBER, 4, [NUMBER]]] }],
  ['familyaway', { away: 90_000, played: [{ by: 'Bora', n: 9 }], level: 3, up: 1, goal: NEW, joined: [] }],
  ['friends', { who: NEW, l: [{ key: 'b', name: 'Bora', is: NEW, id: 0, kind: NUMBER }] }],
  ['chat', { l: [{ n: 9001, at: Date.now(), ch: 'news', name: 'Bora', kind: NUMBER, key: 'b', id: 0, what: NEW }] }],
  ['chat', { l: [{ n: 9002, at: Date.now(), ch: NEW, name: 'Bora', kind: NUMBER, key: 'b', id: 0, m: 'Hello' }] }],
  [
    'chat',
    { l: [{ n: 9003, at: Date.now(), ch: 'news', name: 'Bora', kind: 0, key: 'b', id: 0, what: 'death', note: NEW }] },
  ],
  ['chatno', { why: NEW, n: 0 }],
];

// ---- the same with another player ----
const TALE = [NEW, NUMBER];
const WORK_FOR_TWO = { mate: NUMBER, by: 'Bora', job: 'nurse', n: 1, goal: 3, step: NO_LESSON };
const PARTY = {
  me: 1,
  share: 1,
  l: [
    { n: 1, id: 1, name: 'Mina' },
    {
      ...{ n: 2, id: NUMBER, name: 'Bora' },
      bond: { points: 60, seconds: 900, tasks: 3, relay: 0, wins: { [NEW]: [2, 1] }, tales: { [NEW]: [2, 0] } },
    },
  ],
};
const TOGETHER: Message[] = [
  ['duty', { ...WORK_FOR_TWO, k: NEW, part: NEW, foe: [NUMBER, NUMBER], rival: 2 }],
  ['duty', { ...WORK_FOR_TWO, k: 'carry', part: NEW }],
  ['duty', { ...WORK_FOR_TWO, k: NEW, part: NEW, tale: TALE }],
  ['duty', { ...WORK_FOR_TWO, k: 'escort', mate: undefined, with: NUMBER, their: [NEW, 7] }],
  [
    'duty',
    {
      ...WORK_FOR_TWO,
      k: NEW,
      mate: undefined,
      team: [
        [1, 0.2],
        [NUMBER, 0.1],
      ],
    },
  ],
  ['jointevent', { e: NEW, id: NUMBER, n: 1 }],
  ['teamnews', { k: NEW, by: 'Bora' }],
  ['joint', { ...BORA, k: NEW, tale: TALE, s: 20 }],
  ['done', { ...OLD_TASK, k: NEW, step: NO_LESSON, pts: 50, total: 3, streak: 1, by: 'Bora', tale: TALE }],
  [
    'done',
    { ...OLD_TASK, k: NEW, step: NO_LESSON, pts: 50, total: 3, streak: 1, by: 'Bora', n: 3, rival: 2, wins: [1, 0] },
  ],
];
const POSSIBILITIES = {
  ...{ id: NUMBER, s: 1 },
  l: [
    [NEW, ''],
    ['relay', NEW],
    ['ringrace', NEW],
  ],
  a: [
    [NEW, 1, '', 0],
    ['sister', NUMBER, NEW, 0],
  ],
};

// ---- the same in the windows ----
const LINEAGE = {
  ...{ points: 45_000, level: 30, lives: 3, open: { bee: true, hornet: true } },
  trees: { bee: { wing: 3, [NEW]: 4 }, hornet: { [NEW]: 2 } },
  book: { [`${NEW}:1`]: 20_000, [`zone:${NEW}`]: 20_000, [`moment:${NEW}`]: 20_000 },
  look: { crest: 15, [NEW]: 3 },
};
const ALBUM = {
  l: [{ id: 1, kind: NUMBER, ended: LONG_AGO, points: 5, age: 3, cause: NEW }],
  pages: [{ adventure: NEW, day: 20_000, by: 'Bora', looks: [0xffff, 0xffff] }],
};
const SEAL = { emblem: NUMBER, color: NUMBER };
const GOAL = { k: NEW, n: 30, c: 12 };
const FAMILY = {
  ...{ ...SEAL, name: 'Sunny side', level: 3, corner: 0, n: 1, head: 1, goal: GOAL },
  members: [
    [1, 'Mina', 0, NUMBER, 0xffff],
    [2, 'Bora', 0, Kind.bee, 0xffff],
  ],
};
const FAMILY_VIEW = {
  ...{ ...FAMILY, founded: LONG_AGO, points: 900, week: 90, place: 2 },
  list: [{ n: 1, name: 'Mina', kind: NUMBER, id: 0, seen: LONG_AGO, kin: 3, week: 90, points: 900, share: 2 }],
  chronicle: [
    { at: LONG_AGO, k: NEW, by: 'Mina', n: 1, what: NEW },
    { at: LONG_AGO, k: 'goal', by: 'Mina', n: 1, what: NEW },
  ],
};
const PLAYER = { name: 'Bora', kind: NUMBER, points: 900, title: NUMBER, job: NEW, deeds: { [NEW]: 3 }, lives: 2 };
const BOARD = { top: [PLAYER], players: 1, me: { place: 0, points: 0, rival: null } };
const RANKING = { left: 5000, week: BOARD, all: BOARD, champion: { ...PLAYER, place: 1 } };

/** What is on the screen, and what is told to those who cannot see it. */
const WHOLE_TEXT = `[document.body.innerText,...[...document.querySelectorAll('[aria-label],[title]')]
  .filter((element)=>element.checkVisibility()).flatMap(({ariaLabel,title})=>[ariaLabel??'',title??''])].join('\\n')`;
/** Names of texts, placeholders without a value, and values of the program: nobody has written these for a player. */
const RAW_TEXT = new RegExp(
  `\\b(?:${Object.keys(en).join('|')})\\.[a-z]\\w+|\\{\\w+\\}|undefined|NaN|\\[object|${NEW}`,
);
/** Long enough for everything to appear. */
const LOOK_MS = 120;
/** Until the animals of a task have come in with a snapshot as well. */
const NEWS_ARRIVE_MS = 400;

/** Hands the page a message as if it came from the server. */
const receive = (page: Page, [name, content]: Message) =>
  page.evaluate(([name, content]) => game.net.emit(name, { ...content, isNew: true }), [name, content] as const);
/** From now on these messages come from `receive` alone: the real server does not know what it would be asked about. */
const receiveOnly = (page: Page, names: string[]) =>
  page.evaluate((names) => {
    const { net } = game;
    const { emit } = net;
    net.emit = (name: string, message: { isNew?: boolean }) => {
      if (message?.isNew || !names.includes(name)) emit.call(net, name, message);
    };
  }, names);

/** Beings as a newer server could send them: one of an unknown kind, and a bee that does and wears what nobody knows. */
async function meetStrangers(page: Page) {
  const { self, place, tick } = await page.evaluate(() => {
    const { px, py, pz } = game.net.remotes.values().next().value.net;
    return { self: game.net.self as SelfState, place: { px, py, pz }, tick: game.net.tick as number };
  });
  const stranger = { ...place, looksSeed: 7, actAge: 3, carrier: 0, seat: 0, o0: 3, o1: 0, o2: 0, hp: 80 };
  const look = { look: 0xffffffff, flags: 0xff, kin: 255, style: 0xffff };
  const writer = new Writer();
  writer.u8(Msg.snapshot).u32(tick);
  writeSelf(writer, self);
  writer.u8(2).u8(0);
  const beings = [
    { id: 65_001, kind: NUMBER, name: 'Comet', mode: Mode.fly, act: 0 },
    { id: 65_002, kind: Kind.bee, name: 'Nova', mode: NUMBER, act: NUMBER },
  ];
  for (const being of beings) writeEntity(writer, { ...stranger, ...look, ...being }, undefined);
  await page.evaluate((bytes) => game.net.receive(new Uint8Array(bytes).buffer), [...writer.done()]);
  await waitUntil(page, `game.seen(65002)&&!game.seen(65001)`);
}

async function hearOfTomorrow(page: Page, errors: string[]) {
  const faults: string[] = [];
  /** Looks at the whole page after something new has come. */
  const look = async (what: string) => {
    await page.waitForTimeout(LOOK_MS);
    const raw = RAW_TEXT.exec(await evaluate<string>(page, WHOLE_TEXT))?.[0];
    for (const error of errors.splice(0)) faults.push(`${what}: ${error}`);
    if (raw) faults.push(`${what}: the page shows ${raw}`);
  };
  const passNothing = () => assert.equal(faults.length, 0, faults.splice(0).join(' · '));
  const story = report.story('news from the future', () => [page]);
  await story('a message, a task or an event of an unknown kind has a neutral text or none', async () => {
    await leaveCell(page);
    await sendDev(page, { chat: 30 });
    for (const message of NEWS) {
      // one announcement waits for the other
      await evaluate(page, 'hud.fest.clear()');
      await receive(page, message);
      await look(message[0]);
    }
    passNothing();
  });
  await story('unknown work and unknown beings', async () => {
    await evaluate(
      page,
      `(()=>{const{net}=game,{onSelf}=net;window.restore=()=>{net.onSelf=onSelf};
      net.onSelf=(self)=>onSelf(Object.assign(self,{hint:${NUMBER},act:${NUMBER}}))})()`,
    );
    await waitUntil(page, shows('.prompt', en.app.unknown));
    await look('hint');
    await evaluate(page, 'restore()');
    await meetStrangers(page);
    await look('strangers');
    passNothing();
  });
  await story('another player, and everything that the two can do', async () => {
    await receiveOnly(page, ['party', 'mates', 'joints']);
    await receive(page, ['party', PARTY]);
    for (const message of TOGETHER) {
      await evaluate(page, 'hud.fest.clear()');
      await receive(page, message);
      await look(`${message[0]} together`);
    }
    await page.keyboard.press('KeyJ');
    for (const hindrance of [undefined, NEW]) {
      await receive(page, ['joints', { ...POSSIBILITIES, w: hindrance }]);
      for (const tab of ['activities', 'adventures', 'contests']) {
        await page.click(`dialog .tab[data-k=${tab}]`);
        await look(`together, ${tab}`);
      }
    }
    await page.keyboard.press('Escape');
    await receive(page, ['party', { me: 0, l: [] }]);
    passNothing();
  });
  await story('the windows', async () => {
    const open = async (name: string) => {
      await page.keyboard.press('Escape');
      await look('pause menu');
      await page.getByRole('button', { name, exact: true }).click();
    };
    const close = async () => {
      while (await page.locator('dialog').count()) await page.keyboard.press('Escape');
    };
    await receiveOnly(page, ['lineage', 'album', 'family', 'ranking']);
    await page.keyboard.press('Escape');
    await page.click('dialog .kin-way');
    await receive(page, ['lineage', LINEAGE]);
    for (const tab of ['tree', 'notebook', 'look', 'album']) {
      await page.click(`dialog .tab[data-k=${tab}]`);
      if (tab === 'album') await receive(page, ['album', ALBUM]);
      await look(`lineage, ${tab}`);
    }
    await close();
    await open(en.family.title);
    await receive(page, ['family', { now: FAMILY, view: FAMILY_VIEW }]);
    for (const tab of ['home', 'chronicle', 'seal']) {
      await page.click(`dialog .tab[data-k=${tab}]`);
      await look(`family, ${tab}`);
    }
    await close();
    await open(en.league.title);
    await receive(page, ['ranking', RANKING]);
    await look('league');
    await close();
    passNothing();
  });
  await story('a refusal on the start screen, and the life card after another start', async () => {
    await receive(page, ['refused', { why: NEW, s: 0 }]);
    await page.locator('#menu').getByText(en.app.unknownReason).waitFor();
    await look('refused');
    // the server has never heard of this refusal: to it the player is still in the meadow
    await evaluate(page, 'session.leave()');
    await waitUntil(page, 'session.peek?.me');
    await page.click('.btn.go');
    await waitUntil(page, `${VEIL_IS_GONE}&&!menu.visible`);
    await receive(page, ['death', { card: CARD }]);
    await page.locator('.finale .btn.go').waitFor();
    await look('death');
    passNothing();
  });
}

// ---- the server gets newer, twice ----

const isOnline = `session.status==='online'&&!!game.self&&game.predictor.ready`;
const readBee = (page: Page) =>
  evaluate<{ x: number; y: number; z: number; age: number; token: string }>(
    page,
    '({x:game.self.x,y:game.self.y,z:game.self.z,age:game.self.age,token:session.token})',
  );
/** As the server has written it when it stopped. */
function countAccounts(name: string) {
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    return db.prepare(`SELECT count(*) AS n FROM players WHERE json_extract(data,'$.name')=?`).get(name)?.n;
  } finally {
    db.close();
  }
}
/** Another version of the server takes over. The players see that their connection breaks. */
async function updateServer(release: string) {
  await testGame.stage.restart(300, undefined, { RELEASE: release });
}

async function goThroughUpdates() {
  const story = report.story('a newer server', () => [app, website, newcomer]);
  await story('an app plays on with the same bee, and the website loads itself again once', async () => {
    await Promise.all([leaveCell(app), leaveCell(website)]);
    const before = await readBee(app);
    await updateServer(tomorrow);
    await waitUntil(app, isOnline);
    const after = await readBee(app);
    assert.equal(after.token, before.token);
    assert.ok(after.age >= before.age - 0.02, `age ${before.age} → ${after.age}`);
    await hoverAboveMeadow(app);
    const { x, z } = await readBee(app);
    await holdKey(app, 'KeyW', `Math.hypot(game.self.x-(${x}),game.self.z-(${z}))>25`);
    await waitUntil(website, shows('#veil', en.app.updated));
    await website.waitForTimeout(2500);
    assert.equal(visitsToWebsite, 2, 'the page has to load itself again exactly once');
  });
  await story('somebody new on an old start screen gets in with one press', async () => {
    await evaluate(newcomer, 'window.isFirstVisit=true');
    await newcomer.fill('#name', 'Nil');
    await newcomer.click('.btn.go');
    // the page loads itself again, and goes on without the menu
    await waitUntil(newcomer, `!window.isFirstVisit&&${shows('#veil', en.app.updated)}`);
    await updateServer(nextYear);
    assert.equal(countAccounts('Nil'), 1);
  });
  await story('an app that is too old asks for the new version, and its button opens the store', async () => {
    const title = app.getByRole('heading', { name: en.app.updateTitle });
    await title.waitFor();
    await app.getByRole('button', { name: en.app.update }).click();
    assert.equal((await callsOf(app, 'openStore')).length, 1);
    assert.equal(await pressBack(app), true);
    await title.waitFor({ state: 'hidden' });
    await app.locator('#menu').getByText(en.app.updateNote).waitFor();
    // whoever wants to play hears it again
    await app.click('.btn.go');
    await title.waitFor();
  });
  await story('the same when it is started', async () => {
    await app.reload();
    await app.getByRole('heading', { name: en.app.updateTitle }).waitFor();
    assert.equal(visitsToWebsite, 2, 'the website must not load itself again and again');
  });
}

await Promise.all([playOldPage(veteran), hearOfTomorrow(dreamer, errorsOfDreamer)]);
await Promise.all([veteran.close(), dreamer.close()]);
await goThroughUpdates();

// while the server changes there is none for a moment
report.checkConsole(testGame.consoleErrors(/WebSocket|ERR_CONNECTION_REFUSED/i));
await Promise.all([testGame.close(), oldPages.close()]);
report.finish();
