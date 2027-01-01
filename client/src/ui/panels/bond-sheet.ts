// The window of the bond with a member of the party: how strong it is, what it gives, what comes next, and what the two
// have done together so far.
import { BOND_POINTS, BOND_STEPS, type BondInfo, bondExtra, bondStep, wayToBondStep } from '../../../../shared/bond.ts';
import type { GameClient } from '../../game/game.ts';
import type { Mate } from '../../game/party.ts';
import { amount, longDate, type MessageKey, percent, raceTime, t } from '../../i18n/index.ts';
import { bondName, giftIcon, giftText } from '../bond.ts';
import { createElement, icon } from '../dom.ts';
import { honeyCell, honeyLevel } from '../league/parts.ts';
import { actionButton, backButton, closeSheet, rebuildSheet, sheet } from './sheet.ts';

const REFRESH_MS = 200;
const HOUR_MINUTES = 60;
/** Two who have just met. */
const NO_BOND: BondInfo = { points: 0, minutes: 0, tasks: 0, relay: 0, since: 0 };

interface BondSheetOptions {
  /** Number of the member in the party. */
  n: number;
  /** The side that the two play. */
  kind: number;
  /** Back to where the window was opened. */
  onBack: () => void;
  /** Back to the game. */
  onLeave: () => void;
}

function timeText(minutes: number): string {
  const hours = Math.floor(minutes / HOUR_MINUTES);
  if (!hours) return t('bond.minutes', { n: minutes });
  return t('bond.hours', { hours: amount(hours), minutes: minutes % HOUR_MINUTES });
}

/** Who it is, the step as a comb cell that fills until the next one, and how far away that is. */
function createHead(name: string, points: number): HTMLElement {
  const step = bondStep(points);
  const way = wayToBondStep(points);
  const place = step ? ` · ${t('bond.place', { n: step, total: BOND_STEPS.length })}` : '';
  const next = way ? t('bond.missing', { n: way.missing, step: bondName(step + 1) }) : t('bond.full');
  return createElement(
    'header',
    'bond-head',
    {},
    honeyCell(step, honeyLevel(way?.share ?? 1)),
    createElement(
      'div',
      '',
      {},
      createElement('h2', '', {}, t('bond.you', { name })),
      createElement('p', '', {}, createElement('b', '', {}, bondName(step)), place),
      createElement('p', '', {}, next),
    ),
  );
}

/** What every step gives. Those that are not reached yet are locked. */
function createGifts(reached: number, kind: number): HTMLElement {
  const gifts = BOND_STEPS.map((_, index) => {
    const step = index + 1;
    const isReached = step <= reached;
    return createElement(
      'li',
      isReached ? 'on' : '',
      {},
      icon(isReached ? giftIcon(step) : 'lock'),
      createElement('b', '', {}, bondName(step)),
      createElement('small', '', {}, giftText(step, kind)),
    );
  });
  return createElement('ol', 'bond-gifts', {}, ...gifts);
}

function createFacts({ points, minutes, tasks, relay, since }: BondInfo): HTMLElement {
  const facts: [MessageKey, string][] = [
    ['bond.extra', percent(bondExtra(bondStep(points)))],
    ['bond.time', timeText(minutes)],
    ['bond.tasks', amount(tasks)],
  ];
  if (relay) facts.push(['bond.relay', raceTime(relay)]);
  if (since) facts.push(['bond.since', longDate(new Date(since * 1000))]);
  const rows = facts.map(([label, value]) =>
    createElement('div', '', {}, createElement('dt', '', {}, t(label)), createElement('dd', '', {}, value)),
  );
  return createElement('dl', 'bond-facts', {}, ...rows);
}

export function bondSheet(game: GameClient, { n, kind, onBack, onLeave }: BondSheetOptions) {
  const mateNow = () => game.party.mates.find((mate) => mate.n === n);
  let mate: Mate | undefined = mateNow();
  let shown = '';
  const askForTask = () => {
    if (mate) game.together.ask(mate.id);
    closeSheet(true);
    onLeave();
  };
  const build = () => {
    const { name = '', id = 0, bond = NO_BOND } = mate ?? {};
    const isHere = id > 0;
    return [
      createHead(name, bond.points),
      createElement(
        'div',
        'sbody',
        {},
        createGifts(bondStep(bond.points), kind),
        createElement('p', '', {}, t('bond.ways', { ...BOND_POINTS })),
        createFacts(bond),
      ),
      createElement(
        'div',
        'sfoot',
        {},
        isHere ? actionButton('flag', 'bond.ask', askForTask, 'btn go') : null,
        backButton(),
      ),
    ];
  };
  const opened = sheet(build, onBack, { className: 'sets bond-window' });
  // the bond grows while the window is open, and the other one may leave
  const refresh = () => {
    mate = mateNow();
    if (!mate) {
      closeSheet();
      return;
    }
    const state = JSON.stringify([mate.name, mate.id, mate.bond]);
    if (shown && state !== shown) rebuildSheet(opened);
    shown = state;
  };
  refresh();
  const refreshing = setInterval(refresh, REFRESH_MS);
  opened.dialog.addEventListener('close', () => clearInterval(refreshing));
}
