// What stays: the window of the lineage, and the corner of a family on the comb. Each of them exists once per language.
import { Mode } from '../../shared/actions.ts';
import { cellSide } from '../../shared/comb.ts';
import { Kind } from '../../shared/constants.ts';
import { cornerCell } from '../../shared/family.ts';
import { packStyle } from '../../shared/lineage.ts';
import { director, HEALTHY_FORAGER, inPage } from '../film.ts';
import { DISPLAY_SIZE, type Picture, type Studio } from './studio.ts';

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
async function takeLineage(studio: Studio, { name, locale, x }: (typeof LINEAGE_WINDOWS)[number]) {
  const [width, height] = DISPLAY_SIZE;
  const page = await studio.openGame(locale);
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
  await studio.save(page, name);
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
async function takeFamily(studio: Studio, { name, locale, title, members }: (typeof FAMILIES)[number]) {
  const [width, height] = DISPLAY_SIZE;
  const page = await studio.openGame(locale);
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
  await studio.save(page, name);
  // the next one comes to the same place
  await page.context().close();
}

export const LINEAGE: Picture[] = [
  ...LINEAGE_WINDOWS.map((shot) => ({ name: shot.name, take: (studio: Studio) => takeLineage(studio, shot) })),
  ...FAMILIES.map((family) => ({ name: family.name, take: (studio: Studio) => takeFamily(studio, family) })),
];
