// Pictures with two players: at one screen, and in one party. Each of them exists once per language.
import type { Frame } from 'playwright-core';
import { BROOD_CELL, director, HEALTHY_FORAGER } from '../film.ts';
import { halfOf, sitDown } from '../halves.ts';
import { PAD_IDS, VirtualPad } from '../virtual-pad.ts';
import { DISPLAY_SIZE, type Picture, type Studio } from './studio.ts';

// ---- two players at one screen ----

const SHARED_SCREENS = [
  { name: 'couch-tr', locale: 'tr-TR' },
  { name: 'couch-en', locale: 'en-US' },
];

/** What is told about the arrival would cover the picture. */
const HIDE_ARRIVAL = '.toast,.chat .cl{display:none!important}';
/** What each of them has already done for the task, from left to right. */
const SHARES = [14, 9] as const;

/** Both have the same task: one of them is on the way to the flowers, and the other one brings nectar to the comb. */
async function takeSharedScreen(studio: Studio, { name, locale }: (typeof SHARED_SCREENS)[number]) {
  const [width, height] = DISPLAY_SIZE;
  const page = await studio.newPage({ locale, viewport: { width, height } });
  await VirtualPad.install(page);
  await page.addInitScript(sitDown({ knowsTour: true }));
  await page.goto(`${studio.url}/couch/?q=high`);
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
  for (const half of halves) await send(half, { taught: 1, duty: 1 });
  const ground = (await outside.evaluate('game.world.height(150,-170)')) as number;
  await send(outside, { set: { ...HEALTHY_FORAGER, pollen: 0.5, nectar: 0.35 }, tp: [150, ground + 32, -170] });
  await send(inside, { set: { ...HEALTHY_FORAGER, nectar: 0.9 }, cell: BROOD_CELL });
  await page.waitForTimeout(500);
  await send(outside, { duty: 'nectar' });
  await inside.waitForFunction(`game.guide.duty.k==='nectar'`, undefined, { timeout: 8000 });
  for (const [index, half] of halves.entries()) await send(half, { deed: 'nectar', times: SHARES[index] });
  await outside.evaluate('game.input.yaw=Math.PI/2');
  // until the name of the place is gone. The tips stay: they show the keys of each player
  await page.waitForTimeout(6000);
  for (const half of halves) {
    await half.addStyleTag({ content: HIDE_ARRIVAL });
    await half.evaluate('hud.fest.clear()');
  }
  await page.waitForTimeout(300);
  await studio.save(page, name);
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
async function takeRelay(studio: Studio, { name, locale, mate }: (typeof RELAYS)[number]) {
  const [width, height] = DISPLAY_SIZE;
  const page = await studio.openPlayer(locale, 'Mira', '&q=high');
  await page.setViewportSize({ width, height });
  const first = director(page);
  const second = director(await studio.openPlayer(locale, mate, `&q=low&with=${await first.evaluate('session.inv')}`));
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
  await studio.save(page, name);
}

export const TWO_PLAYERS: Picture[] = [
  ...SHARED_SCREENS.map((shared) => ({
    name: shared.name,
    take: (studio: Studio) => takeSharedScreen(studio, shared),
  })),
  ...RELAYS.map((relay) => ({ name: relay.name, take: (studio: Studio) => takeRelay(studio, relay) })),
];
