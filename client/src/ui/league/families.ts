// The families in the honey league: the seals of the best three, the places below them, what is known about one of them,
// and where the own one stands.
import {
  type FamilyBoard,
  type FamilyNow,
  MIN_FAMILY_POINTS,
  type RankedFamily,
  type Seal,
} from '../../../../shared/family.ts';
import { BOARD_SIZE } from '../../../../shared/ranking.ts';
import { amount, t } from '../../i18n/index.ts';
import { createElement, icon } from '../dom.ts';
import { createSeal, createSmallSeal } from '../family/seal.ts';
import { createGoal, familyGoalNote } from '../goals.ts';
import { carefulButton } from '../panels/sheet.ts';
import { createBadge, tierClass } from './badge.ts';
import { createEntry, createPodium, PODIUM, type Selection } from './parts.ts';

const thanks = () => createElement('small', 'lg-report', { role: 'status' }, t('chat.reported'));

/** Names of families that the player finds bad. The button for one of them stays while the ranking is drawn again. */
export class NameReports {
  private readonly send: (id: number) => void;
  private readonly sent = new Set<number>();
  private current: { id: number; root: HTMLElement } | null = null;

  constructor(send: (id: number) => void) {
    this.send = send;
  }

  /** A button that asks before it reports, or thanks for the report. */
  createFor(id: number): HTMLElement {
    if (this.sent.has(id)) return thanks();
    if (this.current?.id !== id) this.current = { id, root: this.createButton(id) };
    return this.current.root;
  }

  private createButton(id: number): HTMLElement {
    const report = () => {
      this.sent.add(id);
      this.send(id);
      root.replaceWith(thanks());
    };
    const root = carefulButton('family.report', 'family.reportSure', report, 'link lg-report');
    root.dataset.key = 'report';
    return root;
  }
}

/** Once enough players have reported a name, nobody sees it any more but the family itself. */
const withName = (family: RankedFamily) => ({ ...family, name: family.name || t('family.hiddenName') });

const createPicture = (place: number, _share: number, family: Seal & { level: number }) =>
  createElement('span', 'lg-seal', {}, createSeal(family, family.level), createBadge(place, true));

const createHere = ({ here }: RankedFamily) =>
  here ? createElement('i', 'on', { title: t('family.hereCount', { n: here }) }) : null;

function createRows(rows: RankedFamily[], families: number, selection: Selection | null, limit: number): HTMLElement {
  const best = rows[0]?.points ?? 1;
  const list = createElement('ul', 'lg-rows');
  for (const [index, family] of rows.slice(0, limit).entries()) {
    if (index < PODIUM) continue;
    const parts = [
      createBadge(index + 1, true),
      createSmallSeal(family),
      createElement('b', '', {}, family.name),
      createHere(family),
      createElement('span', 'pts', {}, amount(family.points)),
    ];
    const row = createEntry('lg-row', index, family, parts, selection);
    row.style.setProperty('--v', `${((family.points / best) * 100).toFixed(1)}%`);
    list.append(createElement('li', tierClass(index + 1), {}, row));
  }
  list.append(createElement('li', 'lg-open', {}, t('family.leagueCount', { n: families })));
  return list;
}

function createDetails(family: RankedFamily, isHidden: boolean, reports: NameReports | null): HTMLElement {
  const { id, name, level, members, here, me } = family;
  const facts = [t('family.memberCount', { n: members }), here ? t('family.hereCount', { n: here }) : ''];
  return createElement(
    'div',
    'lg-info',
    { 'aria-live': 'polite' },
    createElement(
      'p',
      '',
      {},
      createSmallSeal(family),
      createElement('b', '', {}, me ? `${name} (${t('family.yours')})` : name),
      createHere(family),
      createElement('em', '', {}, t('family.level', { level })),
    ),
    createElement('small', '', {}, facts.filter(Boolean).join(' · ')),
    me || isHidden || !reports ? null : reports.createFor(id),
  );
}

const createEmptyNote = () =>
  createElement(
    'div',
    'lg-info',
    {},
    createElement('p', '', {}, createElement('b', '', {}, t('family.leagueEmpty'))),
    createElement('small', '', {}, t('family.leagueEnter', { n: MIN_FAMILY_POINTS })),
  );

/** All parts of the board. `limit`: only the places up to this one. */
export function createFamilies(
  { top, families }: FamilyBoard,
  selection: Selection | null,
  reports: NameReports | null,
  limit = Number.POSITIVE_INFINITY,
): HTMLElement[] {
  const rows = top.map(withName);
  const podium = createPodium(rows, true, selection, createPicture);
  if (!rows.length) return [podium, createEmptyNote()];
  const index = selection?.index ?? -1;
  const chosen = rows[index];
  return [
    podium,
    ...(chosen ? [createDetails(chosen, !top[index]!.name, reports)] : []),
    ...(rows.length > PODIUM ? [createRows(rows, families, selection, limit)] : []),
  ];
}

/** The place of the own family, or how to get one. */
function describePlace(me: FamilyBoard['me']): { title: string; text: string } {
  if (!me) return { title: t('family.found'), text: t('family.leagueNone') };
  if (me.place) return { title: t('family.leaguePlace', { place: me.place }), text: '' };
  return { title: t('family.yours'), text: t('family.leagueEnter', { n: MIN_FAMILY_POINTS }) };
}

/** Where the own family stands, on the start screen. */
export function createFamilyPlace(me: FamilyBoard['me']): HTMLElement {
  const { title, text } = describePlace(me);
  return createElement(
    'div',
    'lg-goal',
    {},
    me?.points ? createElement('span', 'pts', {}, amount(me.points)) : null,
    createElement('b', '', {}, title),
    text ? createElement('span', '', {}, text) : null,
  );
}

/** The own family as the panel in the game shows it: its place, and the goal of the week. */
export function createOwnFamily(now: FamilyNow | null, me: FamilyBoard['me']): HTMLElement {
  const { title, text } = describePlace(now ? (me ?? { place: 0, points: 0 }) : null);
  return createElement(
    'section',
    `own ${tierClass(me?.place || BOARD_SIZE + 1)}`,
    { 'aria-label': title },
    now ? createSeal(now, now.level) : icon('seal'),
    createElement(
      'div',
      'own-who',
      {},
      createElement('b', '', {}, now?.name ?? title),
      createElement('span', '', {}, now ? t('family.level', { level: now.level }) : ''),
    ),
    createElement('div', 'own-pts', {}, me?.points ? createElement('b', '', {}, amount(me.points)) : null),
    createElement(
      'div',
      'own-goal',
      {},
      now && me?.place ? createElement('b', '', {}, title) : null,
      text ? createElement('p', '', {}, text) : null,
      now ? createGoal(now.goal, familyGoalNote(now.goal)) : null,
    ),
  );
}
