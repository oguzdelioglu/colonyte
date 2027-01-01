// The album: the finished lives, the latest first, and the card of the one that the player has opened.
import { ALBUM, type AlbumEntry } from '../../../../../shared/lineage.ts';
import { causeOfDeath, longDate, t } from '../../../i18n/index.ts';
import { createElement, icon } from '../../dom.ts';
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

/** lives: null until the server has answered. */
export function createAlbumPage(lives: AlbumEntry[] | null, open: (id: number) => void): HTMLElement[] {
  if (!lives) return [];
  if (!lives.length) return [paragraph('album.empty')];
  const latestFirst = [...lives].sort((a, b) => b.ended - a.ended || b.id - a.id);
  const best = Math.max(...lives.map(({ points }) => points));
  const rows = latestFirst.map((life) => createLife(life, lives.length > 1 && life.points === best && best > 0, open));
  const note = createElement('p', 'kin-note', {}, t('album.kept', { latest: ALBUM.latest, best: ALBUM.best }));
  return [createElement('ul', 'kin-lives', {}, ...rows), note];
}
