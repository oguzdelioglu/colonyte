// The way to the window of the lineage. It looks the same on the start screen, in the pause and on the life card: the
// level in a comb cell that fills with honey until the next one, and the points that wait to be given.
import { lineageLevel, pointsForLevel } from '../../../../shared/lineage.ts';
import { t } from '../../i18n/index.ts';
import { createElement } from '../dom.ts';
import { honeyCell, honeyLevel } from '../league/parts.ts';

/** The level that these points are worth, the share of the way to the next one, and how many points are missing. */
export function measureLevel(points: number) {
  const level = lineageLevel(points);
  const from = pointsForLevel(level);
  const next = pointsForLevel(level + 1);
  return { level, share: (points - from) / (next - from), missing: next - points };
}

export const createLevelCell = (level: number, share: number) => honeyCell(level, honeyLevel(share));

/** Points that wait to be given to a side, as a small number behind something. */
export const createFreeBadge = (free: number) =>
  free ? createElement('em', 'kin-badge', { title: t('lineage.free', { n: free }) }, String(free)) : null;

interface WayContent {
  points: number;
  /** Points that can be given to the tree of the side in question. */
  free: number;
  /** In place of the usual line, which tells of these points or of the next level. */
  note?: string;
}

export function createLineageWay(onclick: () => void) {
  const root = createElement('button', 'kin-way', { type: 'button', 'data-key': 'lineage', onclick: () => onclick() });
  let shown = '';
  const show = ({ points, free, note }: WayContent) => {
    const { level, share, missing } = measureLevel(points);
    const usual = free ? t('lineage.free', { n: free }) : t('lineage.progress', { n: missing, level: level + 1 });
    const title = level ? t('lineage.titleWithLevel', { level }) : t('lineage.title');
    const texts = [title, note ?? usual] as const;
    // the same content again would pour the honey once more
    const content = [points, free, ...texts].join('|');
    if (content === shown) return;
    shown = content;
    const badge = createFreeBadge(free);
    root.replaceChildren(
      createLevelCell(level, share),
      createElement('b', '', {}, texts[0]),
      // where there is little room: the level is in the cell already
      createElement('b', 'brief', {}, t('lineage.title')),
      createElement('small', '', {}, texts[1]),
      ...(badge ? [badge] : []),
    );
  };
  return { root, show };
}
export type LineageWay = ReturnType<typeof createLineageWay>;
