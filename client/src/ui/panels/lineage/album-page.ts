// The album: what the player has finished with others, and the finished lives. The latest comes first, and each of them opens
// a picture.
import { ADVENTURE_NAMES, flowerOf, type SharedPage } from '../../../../../shared/adventures.ts';
import { ALBUM, type AlbumEntry } from '../../../../../shared/lineage.ts';
import { causeOfDeath, dayName, longDate, storyText, t } from '../../../i18n/index.ts';
import { createElement, icon } from '../../dom.ts';
import { createLookSample } from '../../lineage/dress.ts';
import { paragraph } from '../sheet.ts';
import { createHexagon } from '../tiles.ts';

const HORNET = 1;

function createLife({ id, kind, ended, points, age, cause }: AlbumEntry, isBest: boolean, open: (id: number) => void) {
  const day = t('status.day', { day: Math.max(1, Math.floor(age)) });
  return createElement(
    'li',
    '',
    {},
    createElement(
      'button',
      `kin-life${isBest ? ' best' : ''}`,
      { type: 'button', 'data-key': `life-${id}`, onclick: () => open(id) },
      createHexagon(kind === HORNET ? 'hornet' : 'wing'),
      createElement(
        'span',
        '',
        {},
        createElement('b', '', {}, `${day} · ${t('league.points', { n: points })}`),
        createElement('small', '', {}, `${causeOfDeath(cause)} · ${longDate(new Date(ended * 1000))}`),
      ),
      isBest ? createElement('em', '', { title: t('album.best') }, icon('star')) : null,
    ),
  );
}

/** An adventure that the player has finished with somebody. */
function createShared(page: SharedPage, index: number, open: (page: SharedPage) => void) {
  const { adventure, by, day } = page;
  const sign = createElement('span', 'kin-flower', {}, createLookSample('flower', flowerOf(adventure)));
  return createElement(
    'li',
    '',
    {},
    createElement(
      'button',
      'kin-life',
      { type: 'button', 'data-key': `shared-${index}`, onclick: () => open(page) },
      sign,
      createElement(
        'span',
        '',
        {},
        createElement('b', '', {}, storyText(adventure).title),
        createElement('small', '', {}, `${t('bond.with', { name: by })} · ${dayName(day)}`),
      ),
    ),
  );
}

/** What the server tells about the album. */
export interface Album {
  lives: AlbumEntry[];
  pages: SharedPage[];
}
interface AlbumActions {
  openLife: (id: number) => void;
  openPage: (page: SharedPage) => void;
}

const list = (rows: HTMLElement[]) => createElement('ul', 'kin-lives', {}, ...rows);

/** album: null until the server has answered. */
export function createAlbumPage(album: Album | null, { openLife, openPage }: AlbumActions): HTMLElement[] {
  if (!album) return [];
  // a newer server can know more stories than this page
  const pages = album.pages.filter(({ adventure }) => ADVENTURE_NAMES.includes(adventure));
  const lives = createLives(album.lives, openLife);
  if (!pages.length) return lives;
  return [
    createElement('h3', '', {}, t('album.together')),
    list(pages.map((page, index) => createShared(page, index, openPage))),
    createElement('h3', '', {}, t('album.lives')),
    ...lives,
  ];
}

function createLives(lives: AlbumEntry[], open: (id: number) => void): HTMLElement[] {
  if (!lives.length) return [paragraph('album.empty')];
  const latestFirst = [...lives].sort((a, b) => b.ended - a.ended || b.id - a.id);
  const best = Math.max(...lives.map(({ points }) => points));
  const rows = latestFirst.map((life) => createLife(life, lives.length > 1 && life.points === best && best > 0, open));
  const note = createElement('p', 'kin-note', {}, t('album.kept', { latest: ALBUM.latest, best: ALBUM.best }));
  return [list(rows), note];
}
