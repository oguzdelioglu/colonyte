// Pictures of what two players do together: two bees with the heavy load, and the page that a story leaves in the album.
import { type Adventure, flowerOf } from '../../shared/adventures.ts';
import { CARRY } from '../../shared/joint.ts';
import { packStyle } from '../../shared/lineage.ts';
import { director, HEALTHY_FORAGER, inPage } from '../film.ts';
import { type Picture, type Size, type Studio, showScene } from './studio.ts';

// ---- the heavy load ----

const LOAD_SIZE: Size = [1280, 640];
/** Above the daisies, with poppies far behind. Both look this way, as an angle around the vertical axis. */
const WAY = { x: 150, height: 34, z: -170, heading: 0.5 };
/** The camera stands diagonally in front of the first bee: angle to the twig, distance to its middle and height, in cm. */
const DIAGONAL = { angle: -2.45, far: 9.3, up: 1.3, below: 0.15, fov: 0.6, aperture: 0.35 };

/** Both bees and the twig between them. */
function loadView(game: any, _seconds: number, { angle, far, up, below, fov, aperture }: typeof DIAGONAL) {
  const own = game.predictor.view;
  const mate = game.seen(game.party.mates[0]?.id) ?? own;
  const [x, y, z] = [(own.x + mate.x) / 2, (own.y + mate.y) / 2, (own.z + mate.z) / 2];
  const direction = Math.atan2(mate.z - own.z, mate.x - own.x) + angle;
  return [x + Math.cos(direction) * far, y + up, z + Math.sin(direction) * far, x, y - below, z, fov, aperture];
}

async function takeLoad(studio: Studio) {
  const page = await studio.openGame('en-US');
  const first = director(page);
  const mate = await studio.openPlayer('en-US', 'Robin', `&q=low&with=${await first.evaluate('session.inv')}`);
  const second = director(mate);
  const both = [first, second];
  await showScene(page, LOAD_SIZE);
  await page.waitForFunction('game.party.mates.length===1', undefined, { timeout: 8000 });
  for (const one of both) {
    await one.teleport(WAY.x, WAY.height, WAY.z);
    await one.command({ set: HEALTHY_FORAGER, taught: 1, duty: 'free' });
  }
  await first.command({ joint: 'carry' });
  for (const [index, one] of both.entries()) {
    const own = [page, mate][index]!;
    await own.waitForFunction(`game.guide.duty?.k==='carry'&&game.guide.duty.at`, undefined, { timeout: 8000 });
    const [x, y, z] = (await one.evaluate('game.guide.duty.at')) as [number, number, number];
    await one.command({ tp: [x, y + 2, z] });
  }
  await page.waitForFunction('game.guide.duty.n>=1', undefined, { timeout: 8000 });
  const ground = (await first.evaluate(`game.world.height(${WAY.x},${WAY.z})`)) as number;
  const [acrossX, acrossZ] = [Math.cos(WAY.heading), -Math.sin(WAY.heading)];
  await Promise.all(
    both.map((one, index) => {
      const side = ((index ? 1 : -1) * CARRY.length) / 2;
      return one.command({ tp: [WAY.x + acrossX * side, ground + WAY.height, WAY.z + acrossZ * side] });
    }),
  );
  for (const one of both) await one.evaluate(`game.input.yaw=${WAY.heading}`);
  await first.evaluate(`film.view=${inPage(loadView, DIAGONAL)}`);
  await page.waitForTimeout(1500);
  await studio.save(page, 'load');
  await page.context().close();
}

// ---- the page in the album ----

const STORY_PAGES = [
  { name: 'story-tr', locale: 'tr-TR', by: 'Deniz' },
  { name: 'story-en', locale: 'en-US', by: 'Robin' },
];
const STORY: Adventure = 'sister';
/** Days since 1970: the second of January 2027. */
const FINISHED_ON = 20_820;
/** What the two bees of the picture wear besides the flower of the story. */
const SHIMMER = [3, 1];
const PAGE_SIZE: Size = [720, 900];

/** Opens the page as a player does who has finished the story. */
async function takeStory(studio: Studio, { name, locale, by }: (typeof STORY_PAGES)[number]) {
  const page = await studio.openGame(locale);
  const { evaluate } = director(page);
  const looks = SHIMMER.map((shimmer) => packStyle({ shimmer, flower: flowerOf(STORY) }));
  const pages = [{ adventure: STORY, day: FINISHED_ON, by, looks }];
  await page.waitForFunction(`!document.querySelector('#veil').classList.contains('on')`, undefined, {
    timeout: 15_000,
  });
  await page.keyboard.press('Escape');
  await page.click('dialog .kin-way');
  await page.click('dialog .tab[data-k=album]');
  // the album of the server comes first, and it is empty
  await page.waitForSelector('dialog .sbody p');
  await evaluate(`game.net.emit('album',${JSON.stringify({ l: [], pages })})`);
  await page.click('[data-key=shared-0]');
  await page.waitForSelector('dialog .photo');
  await studio.saveDrawing(page, 'dialog .photo', name, PAGE_SIZE);
  await page.context().close();
}

export const ACTIVITIES: Picture[] = [
  { name: 'load', take: takeLoad },
  ...STORY_PAGES.map((story) => ({ name: story.name, take: (studio: Studio) => takeStory(studio, story) })),
];
