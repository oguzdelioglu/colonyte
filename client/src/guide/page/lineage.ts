// The section about the lineage: everything that stays when a bee dies. Numbers come from the rules, and branches, pages
// and looks have the names of the game.
import { MAX_PERKS } from '../../../../shared/constants.ts';
import {
  ALBUM,
  allPoints,
  BRANCHES,
  FAIR_LEVELS,
  GIFT_AT,
  LOOK_PLACES,
  LOOKS,
  type LookPlace,
  MAX_SHOWN_LEVEL,
  PLACE_AT,
  pointsForLevel,
} from '../../../../shared/lineage.ts';
import { ENTRIES, entryOf, entryPoints, PAGE_NAMES, PAGES, type PageName } from '../../../../shared/notebook.ts';
import { branchLooks } from '../../ui/lineage/branches.ts';
import { LOOK_NAMES, PAGE_LOOKS, PLACE_LOOKS } from '../../ui/lineage/names.ts';
import { figure, heading, icon, image, paragraphs, table } from './html.ts';
import type { Text } from './text.ts';

const SHOWN_LEVELS = [1, 5, 10, 20, 30, 50, 100];

function levelTable({ g, number }: Text): string {
  const rows = SHOWN_LEVELS.map((level) => [String(level), number(pointsForLevel(level))]);
  return table([g('lineage.level'), g('lineage.points')], rows, 'num');
}

/** Each branch with all of its points, and its gifts. */
function branchList(text: Text): string {
  const looks = branchLooks(text);
  const items = BRANCHES.map((branch) => {
    const { name, icon: symbol, describe, gifts } = looks[branch];
    const giftLines = gifts.map((gift, index) => `<span class="gift"><i>${GIFT_AT[index]}</i>${gift}</span>`);
    return `<li>${icon(symbol)}<b>${text.t(name)}</b><span class="effect">${describe(1)}</span>${giftLines.join('')}</li>`;
  });
  return `<ul class="perks wide">${items.join('')}</ul>`;
}

function pageTable({ g, t }: Text): string {
  const row = (page: PageName) => {
    const points = PAGES[page].map((subject) => entryPoints(entryOf(page, subject)));
    const least = Math.min(...points);
    const most = Math.max(...points);
    const each = least === most ? String(least) : `${least}–${most}`;
    return [t(PAGE_LOOKS[page].name), String(points.length), each];
  };
  return table([g('lineage.page'), g('lineage.entries'), g('lineage.each')], PAGE_NAMES.map(row), 'num');
}

function lookTable({ g, t }: Text): string {
  const row = (place: LookPlace) => {
    const { name, note } = PLACE_LOOKS[place];
    const looks = LOOKS[place].map(([look, level]) => `<span class="nb">${t(LOOK_NAMES[look])} <b>${level}</b></span>`);
    return [`${t(name)} <small>${t(note)}</small>`, looks.join(', ')];
  };
  return table([t('lineage.look'), g('lineage.opens')], LOOK_PLACES.map(row), 'looks');
}

export function lineageSection(text: Text): string {
  const { g, t, language } = text;
  const [first, second] = PLACE_AT;
  const full = { bee: allPoints(MAX_SHOWN_LEVEL, 'bee'), hornet: allPoints(MAX_SHOWN_LEVEL, 'hornet') };
  return (
    paragraphs(g('lineage.intro')) +
    figure(image(`lineage-${language}`, g('lineage.alt'), 1600, 900), g('lineage.caption')) +
    levelTable(text) +
    paragraphs(g('lineage.places', { n: MAX_PERKS, first, second })) +
    heading('tree', g('lineage.treeTitle')) +
    paragraphs(g('lineage.tree', full)) +
    branchList(text) +
    paragraphs(g('lineage.strength'), g('lineage.fair', { n: FAIR_LEVELS })) +
    heading('notebook', t('lineage.notebook')) +
    paragraphs(g('lineage.notebook', { n: ENTRIES })) +
    pageTable(text) +
    heading('album', t('lineage.album')) +
    paragraphs(g('lineage.album', ALBUM)) +
    heading('looks', t('lineage.look')) +
    paragraphs(g('lineage.looks')) +
    lookTable(text)
  );
}
