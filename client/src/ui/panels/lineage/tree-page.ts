// The tree of inheritance: a row for each branch with its ten cells, what they do by now, and its two gifts.
import {
  allPoints,
  BRANCH_POINTS,
  BRANCHES_OF,
  type Branch,
  freePoints,
  GIFT_AT,
  type LineageView,
  pointsIn,
  SIDES,
  type Side,
  spentPoints,
} from '../../../../../shared/lineage.ts';
import { exactPercent, type MessageKey, t } from '../../../i18n/index.ts';
import type { Words } from '../../../i18n/types.ts';
import { createElement, type IconName, icon } from '../../dom.ts';
import { branchLooks } from '../../lineage/branches.ts';
import { createFreeBadge } from '../../lineage/way.ts';
import { isChild } from '../../people.ts';
import { actionButton, carefulButton, paragraph } from '../sheet.ts';
import { createHexagon } from '../tiles.ts';

export interface TreeActions {
  showSide: (side: Side) => void;
  grow: (branch: Branch) => void;
  spread: () => void;
  takeBack: () => void;
}

const WORDS: Words = { t, percent: exactPercent };
const SIDE_LOOKS: Record<Side, { name: MessageKey; icon: IconName }> = {
  bee: { name: 'menu.bee', icon: 'wing' },
  hornet: { name: 'menu.hornet', icon: 'hornet' },
};

function createSides({ trees, level }: LineageView, current: Side, { showSide }: TreeActions): HTMLElement {
  const buttons = SIDES.map((side) => {
    const attributes = {
      type: 'button',
      role: 'radio',
      'aria-checked': String(side === current),
      'data-key': `side-${side}`,
      onclick: () => showSide(side),
    };
    const { name, icon: symbol } = SIDE_LOOKS[side];
    return createElement(
      'button',
      '',
      attributes,
      icon(symbol),
      t(name),
      createFreeBadge(freePoints(trees[side], level, side)),
    );
  });
  return createElement('div', 'seg kin-sides', { role: 'radiogroup', 'aria-label': t('lineage.side') }, ...buttons);
}

/** How many points there are to give, and the button for those who do not want to think about it. */
function createFree(free: number, isFull: boolean, spread: () => void): HTMLElement {
  if (!free) return createElement('p', 'kin-free', {}, t(isFull ? 'lineage.treeFull' : 'lineage.noneFree'));
  const button = actionButton('lineage', 'lineage.spread', spread);
  button.dataset.key = 'spread';
  return createElement('div', 'kin-free', {}, createElement('b', '', {}, t('lineage.free', { n: free })), button);
}

function createBranch(branch: Branch, points: number, canGrow: boolean, grow: () => void): HTMLElement {
  const { name, icon: symbol, describe, gifts } = branchLooks(WORDS)[branch];
  const isFull = points >= BRANCH_POINTS;
  const effect = points ? describe(points / BRANCH_POINTS) : t('lineage.whenFull', { effect: describe(1) });
  const isGift = (at: number) => (GIFT_AT as readonly number[]).includes(at);
  const cells = Array.from({ length: BRANCH_POINTS }, (_, index) =>
    createElement('i', `${index < points ? 'on' : ''}${isGift(index + 1) ? ' gift' : ''}`.trim()),
  );
  const attributes = {
    type: 'button',
    'data-key': `grow-${branch}`,
    'aria-label': t('lineage.grow', { branch: t(name) }),
    disabled: !canGrow || isFull,
    onclick: grow,
  };
  return createElement(
    'li',
    `kin-branch${points ? ' grown' : ''}${isFull ? ' full' : ''}`,
    { 'data-branch': branch },
    createHexagon(symbol),
    createElement(
      'div',
      '',
      {},
      createElement('h3', '', {}, t(name), createElement('small', '', {}, `${points}/${BRANCH_POINTS}`)),
      createElement('p', 'kin-effect', {}, effect),
      createElement('div', 'kin-cells', { 'aria-hidden': 'true' }, ...cells),
      createElement(
        'ul',
        'kin-gifts',
        {},
        ...gifts.map((gift, index) => {
          const from = GIFT_AT[index]!;
          return createElement('li', points >= from ? 'on' : '', {}, createElement('i', '', {}, String(from)), gift);
        }),
      ),
    ),
    createElement('button', 'kin-plus', attributes, icon(isFull ? 'check' : 'plus')),
  );
}

export function createTreePage(lineage: LineageView, side: Side, actions: TreeActions): HTMLElement[] {
  const tree = lineage.trees[side];
  const free = freePoints(tree, lineage.level, side);
  const places = BRANCHES_OF[side].length * BRANCH_POINTS;
  const isFull = allPoints(lineage.level, side) >= places;
  const branches = BRANCHES_OF[side].map((branch) =>
    createBranch(branch, pointsIn(tree, branch), free > 0, () => actions.grow(branch)),
  );
  const takeBack = lineage.open[side]
    ? carefulButton('lineage.takeBack', 'lineage.takeBackSure', actions.takeBack, 'link kin-back')
    : paragraph('lineage.takeBackLater');
  return [
    ...(isChild() ? [] : [createSides(lineage, side, actions)]),
    createFree(free, isFull, actions.spread),
    createElement('ul', 'kin-tree', {}, ...branches),
    ...(spentPoints(tree, side) ? [takeBack] : []),
  ];
}
