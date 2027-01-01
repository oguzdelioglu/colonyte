// The first page of the family: the goal of the week with what everyone has done for it, the members, and what the family
// has reached.
import { Kind } from '../../../../../shared/constants.ts';
import { FAMILY_SIZE, type FamilyMember, type FamilyView } from '../../../../../shared/family.ts';
import { styleOf } from '../../../../../shared/lineage.ts';
import { amount, longDate, t, timeAgo } from '../../../i18n/index.ts';
import { createElement, icon } from '../../dom.ts';
import { sealColor } from '../../family/looks.ts';
import { createGoal, familyGoalNote, GOAL_LOOKS, goalText, untilNextGoals } from '../../goals.ts';
import { createBadge } from '../../hud/party-panel.ts';
import { createKinMark } from '../../lineage/dress.ts';
import { createRow, factsOf, iconButton, listOf, textButton } from '../list-parts.ts';
import { actionButton } from '../sheet.ts';

export interface HomeActions {
  /** Leads to the corner on the comb. Null for a hornet, which has no bed there. */
  showCorner: (() => void) | null;
  /** Number of the member whose removal waits for a second press, or 0. */
  leaving: number;
  /** Only for the head of the family. */
  remove: ((n: number) => void) | null;
}

/** The name as it stands above the insect: with the sign of a hornet and the mark of the lineage. */
function createName({ name, kind, kin }: FamilyMember, crest: number): HTMLElement {
  return createElement(
    'span',
    'fam-name',
    {},
    createElement('b', '', {}, name),
    kind === Kind.hornet ? icon('hornet', 'ic hornet') : null,
    kin ? createKinMark(kin, crest) : null,
  );
}

/** Whether somebody is here, and what the week has brought. */
function describeMember({ id, seen, week }: FamilyMember, isSelf: boolean, isHead: boolean): string {
  const here = t(isSelf ? 'party.you' : 'league.online');
  const parts = [
    id || isSelf ? here : t('family.lastHere', { when: timeAgo(Date.now() / 1000 - seen) }),
    isHead ? t('family.head') : '',
    week ? t('family.week', { n: week }) : '',
  ];
  return parts.filter(Boolean).join(' · ');
}

function createMember(view: FamilyView, member: FamilyMember, index: number, { leaving, remove }: HomeActions) {
  const { n, name, id, share } = member;
  const isSelf = n === view.n;
  const badge = createBadge(name, sealColor(view.color));
  if (id) badge.append(createElement('i', 'here'));
  const style = view.members.find(([number]) => number === n)?.[4] ?? 0;
  const { k, n: size } = view.goal;
  const part = share
    ? createElement('em', 'fam-share', { title: goalText(k, size) }, icon(GOAL_LOOKS[k].icon), `+${amount(share)}`)
    : null;
  const takeOut = () => remove?.(n);
  const button =
    leaving === n
      ? textButton(`r${n}`, 'family.removeNow', takeOut)
      : iconButton(`r${n}`, 'close', 'family.remove', name, takeOut);
  return createRow(
    badge,
    createName(member, styleOf(style, 'crest')),
    describeMember(member, isSelf, index === 0),
    part,
    remove && !isSelf ? button : null,
  );
}

function createWeek({ goal }: FamilyView, secondsLeft: number): HTMLElement {
  const left = createElement('small', '', {}, goal.c >= goal.n ? '' : untilNextGoals(secondsLeft));
  const head = createElement('h3', '', {}, t('family.goal'), left);
  return createElement('section', '', {}, head, createGoal(goal, familyGoalNote(goal)));
}

export function createHomePage(view: FamilyView, secondsLeft: number, actions: HomeActions): (HTMLElement | null)[] {
  const size = createElement('small', '', {}, t('party.size', { n: view.list.length, max: FAMILY_SIZE }));
  const members = createElement(
    'section',
    '',
    {},
    createElement('h3', '', {}, t('family.members'), size),
    listOf(view.list.map((member, index) => createMember(view, member, index, actions))),
  );
  const facts = factsOf([
    ['family.place', view.place ? t('league.place', { place: view.place }) : '–'],
    ['family.points', amount(view.points)],
    ['family.founded', longDate(new Date(view.founded * 1000))],
  ]);
  const { showCorner } = actions;
  const way = showCorner && actionButton('seal', 'family.showCorner', showCorner, 'btn fam-way');
  return [createWeek(view, secondsLeft), members, facts, way];
}
