// The window "Together": everything that the player can do with a member of the party right now, what the rest is waiting
// for, and the switch for tasks that all of them share. Whatever is chosen begins at once for two at one screen; otherwise
// the other one is asked first.
import { bondStep, wayToBondStep } from '../../../../shared/bond.ts';
import { Kind } from '../../../../shared/constants.ts';
import { COMMON_TASKS, CONTESTS, HORNET_JOINT_TASKS, type JointTask } from '../../../../shared/joint.ts';
import { addPlayer, hasRoomBeside } from '../../couch/entrance.ts';
import type { GameClient } from '../../game/game.ts';
import { colorOf, type Mate } from '../../game/party.ts';
import type { Session } from '../../game/session.ts';
import type { Wish } from '../../game/together.ts';
import { dutyText, type MessageKey, t } from '../../i18n/index.ts';
import { bondName } from '../bond.ts';
import { createElement, type IconName, icon, setText, usesKeys } from '../dom.ts';
import { focusOn } from '../focus.ts';
import { createBadge, mateNote } from '../hud/party-panel.ts';
import { honeyCell, honeyLevel } from '../league/parts.ts';
import { isChild } from '../people.ts';
import { bondSheet } from './bond-sheet.ts';
import { inviteSheet } from './invite-sheet.ts';
import { switchRow } from './setting-rows.ts';
import { backButton, closeSheet, closeWithKey, renew, sheet } from './sheet.ts';
import { createTabBar, type TabLook } from './tabs.ts';
import { createHexagon, wideTile } from './tiles.ts';
import { createAdventures } from './together/adventures.ts';
import { type Company, createCards } from './together/cards.ts';

const ASK_INTERVAL_MS = 2500;
const REFRESH_MS = 200;

type Tab = 'activities' | 'adventures' | 'contests';
const TABS: readonly TabLook<Tab>[] = [
  { name: 'activities', icon: 'duo', label: 'together.activities' },
  { name: 'adventures', icon: 'book', label: 'adventures.title' },
  { name: 'contests', icon: 'flag', label: 'together.contests' },
];
/** The stories are about bees. */
const tabsFor = (kind: number) => TABS.filter(({ name }) => kind === Kind.bee || name !== 'adventures');
/** The tab stays open for the next time. */
let lastTab: Tab | null = null;
/** Two in the middle of a story want to go on with it. */
const firstTab = (mate: Mate | undefined): Tab =>
  Object.values(mate?.bond?.tales ?? {}).some(([next]) => next > 0) ? 'adventures' : 'activities';

export interface TogetherSheetOptions {
  /** The member it is about. Without one it is whoever sits at the same screen, or is the nearest. */
  mate?: number;
  /** Back to where the window was opened. */
  onClose: () => void;
  /** Back to the game. */
  onLeave: () => void;
  openParty: (onClose: () => void) => void;
}

export function togetherSheet(session: Session, game: GameClient, options: TogetherSheetOptions) {
  const { party, together } = game;
  const { onClose, onLeave, openParty } = options;
  /** The body of the member whom the player has picked. */
  let picked = options.mate ?? 0;
  let shown = '';
  let hasFocus = false;
  const head = createElement('header', 'tg-head');
  const body = createElement('div', 'sbody', { role: 'tabpanel' });
  const foot = createElement('div', 'sfoot');
  /** Where the other one is. It changes all the time. */
  const place = createElement('span');

  const reopen = () => togetherSheet(session, game, { ...options, mate: picked });
  const company = () => party.mates.filter(({ id }) => id > 0);
  const mateNow = (): Mate | undefined => {
    const here = company();
    return here.find((mate) => mate.id === picked) ?? here[0];
  };
  /** The answer of the server, if it is about this member. */
  const answerFor = (mate: Mate | undefined) => (together.possible?.id === mate?.id ? together.possible : null);

  /** Until somebody is picked, the server chooses. */
  const ask = () => together.askForList(picked || undefined);
  /** Without a wish the game chooses. */
  const begin = (wish?: Wish) => {
    const mate = mateNow();
    if (!mate) return;
    together.start(mate.id, wish);
    closeSheet(true);
    onLeave();
  };
  const possibleTabs = tabsFor(session.kind);
  const isPossible = (tab: Tab | null) => possibleTabs.some(({ name }) => name === tab);
  let tab = isPossible(lastTab) ? lastTab! : firstTab(mateNow());

  // ---- who ----

  const createHead = (mate: Mate | undefined) => {
    if (!mate) {
      const absent = party.mates.find(({ id }) => !id);
      return [
        createHexagon('duo'),
        createElement(
          'div',
          '',
          {},
          createElement('h2', '', {}, t('together.title')),
          createElement('p', '', {}, absent ? t('together.absent', { name: absent.name }) : t('together.alone')),
        ),
      ];
    }
    const points = mate.bond?.points ?? 0;
    const step = bondStep(points);
    const way = wayToBondStep(points);
    const pair = createElement(
      'span',
      'tg-pair',
      {},
      createBadge(session.name, colorOf(party.me)),
      honeyCell(step, honeyLevel(way?.share ?? 1)),
      createBadge(mate.name, mate.color),
    );
    return [
      pair,
      createElement(
        'div',
        '',
        {},
        createElement('small', '', {}, t('together.title')),
        createElement('h2', '', {}, t('bond.you', { name: mate.name })),
        createElement('p', '', {}, createElement('b', '', {}, bondName(step)), ' · ', place),
      ),
    ];
  };

  /** One of several members. */
  const createChip = (mate: Mate, isChosen: boolean) => {
    const pick = () => {
      picked = mate.id;
      ask();
      refresh();
    };
    return createElement(
      'button',
      'tg-chip',
      { type: 'button', 'data-key': `m${mate.n}`, 'aria-pressed': String(isChosen), onclick: pick },
      createBadge(mate.name, mate.color),
      mate.name,
    );
  };
  const createChips = (chosen: Mate) => {
    const here = company();
    if (here.length < 2) return null;
    const chips = here.map((mate) => createChip(mate, mate === chosen));
    return createElement('div', 'tg-chips', { role: 'group', 'aria-label': t('together.choose') }, ...chips);
  };

  // ---- what ----

  /** Why nothing can begin. An activity that is going on can be ended here. */
  const createHindrance = (mate: Mate) => {
    const answer = answerFor(mate);
    if (!answer?.w) return null;
    const { duty } = game.guide;
    const isOther = answer.o === 1;
    const text = (own: MessageKey, other: MessageKey) => t(isOther ? other : own, { name: mate.name });
    if (answer.w === 'new') return createNote('exit', text('together.ownNew', 'together.otherNew'));
    // also for a reason that only a newer server knows
    if (answer.w !== 'going') return createNote('bolt', text('together.ownBusy', 'together.otherBusy'));
    if (isOther || !duty) return createNote('flag', t('together.otherGoing', { name: mate.name }));
    const end = () => {
      together.end();
      closeSheet(true);
      onLeave();
    };
    const button = createElement(
      'button',
      'btn',
      { type: 'button', 'data-key': 'end', onclick: end },
      t('bond.giveUp'),
    );
    return createNote('flag', t('together.going', { task: dutyText(duty).title }), button);
  };

  const createCardsOf = (company: Company) => {
    if (tab === 'adventures') return createAdventures(company);
    const tasks: readonly JointTask[] = tab === 'contests' ? CONTESTS : COMMON_TASKS;
    const possible = tasks.filter((task) => session.kind === Kind.bee || HORNET_JOINT_TASKS.includes(task));
    return createCards(possible, company);
  };
  const noteOf = ({ mate, answer }: Company) => {
    if (tab === 'adventures') return t('adventures.note');
    if (tab === 'contests') return t('together.contestsNote');
    return mate ? beginNote(mate, answer?.s === 1) : t('together.aloneNote');
  };
  const createPage = (company: Company) => {
    const cards = createCardsOf(company);
    cards.querySelector('button:enabled')?.setAttribute('data-pad', 'first');
    return createElement('section', '', {}, createElement('p', '', {}, noteOf(company)), cards);
  };

  const createSharing = () =>
    switchRow('together.shareTitle', {
      isOn: () => party.isSharing,
      set: (isOn) => party.share(isOn),
      note: 'together.shareNote',
    });

  // ---- the ways to somebody, and to everything else about the two ----

  const openPartyWindow = () => openParty(reopen);
  const createWays = (mate: Mate | undefined) => {
    const toParty = wideTile('friend', 'party.open', 'together.partyNote', openPartyWindow);
    if (mate) {
      const openBond = () => bondSheet(session, game, { n: mate.n, onBack: reopen, openTogether: () => reopen() });
      const toBond = wideTile('bond', 'together.bond', 'together.bondNote', openBond);
      return createElement('div', 'tg-ways', {}, toBond, toParty);
    }
    const invite = () => inviteSheet(session, reopen);
    const ways = [
      hasRoomBeside() ? wideTile('gamepad', 'couch.add', 'couch.addNote', addPlayer) : null,
      isChild() ? null : wideTile('share', 'party.link', 'together.linkNote', invite),
      toParty,
    ].filter((way) => way !== null);
    ways[0]?.setAttribute('data-pad', 'first');
    return createElement('div', 'tg-ways', {}, ...ways);
  };

  const draw = () => {
    const mate = mateNow();
    const answer = answerFor(mate);
    const canBegin = !!mate && !!answer && !answer.w && answer.l.some(([, missing]) => !missing);
    const surprise = createElement(
      'button',
      'btn go',
      { type: 'button', 'data-key': 'go', disabled: !canBegin, onclick: () => begin() },
      icon('dice'),
      t('together.surprise'),
    );
    renew(head, createHead(mate));
    renew(body, [
      ...(mate ? [createChips(mate), createHindrance(mate)] : [createWays(mate)]),
      createPage({ mate, answer, begin }),
      party.mates.length ? createSharing() : null,
      mate ? createWays(mate) : null,
    ]);
    renew(foot, [mate ? surprise : null, backButton()]);
  };
  /** The keyboard begins with what can be chosen, as soon as there is something. */
  const focusOnFirst = () => {
    const first = body.querySelector<HTMLElement>('[data-pad=first]');
    if (hasFocus || !first?.isConnected) return;
    hasFocus = true;
    if (usesKeys()) focusOn(first);
  };
  const refresh = () => {
    picked ||= together.possible?.id ?? 0;
    const mate = mateNow();
    const own = party.ownPlace;
    const isAtScreen = answerFor(mate)?.s === 1;
    const range = mate && own ? Math.hypot(mate.x - own.x, mate.y - own.y, mate.z - own.z) : 0;
    if (mate) setText(place, isAtScreen ? t('together.atScreen') : mateNote(mate, range, session.kind));
    const state = JSON.stringify([together.possible, picked, party.members, party.isSharing, game.guide.duty?.mate]);
    if (state === shown) return;
    shown = state;
    draw();
    focusOnFirst();
  };

  const createTabs = () => {
    const tabs = createTabBar(possibleTabs, (next) => {
      tabs.mark(next);
      tab = next;
      lastTab = next;
      draw();
      body.scrollTop = 0;
    });
    tabs.mark(tab);
    return tabs.root;
  };

  together.possible = null;
  ask();
  const opened = sheet(
    () => {
      shown = '';
      refresh();
      return [head, createTabs(), body, foot];
    },
    onClose,
    { className: 'sets together-window' },
  );
  focusOnFirst();
  closeWithKey(opened, 'together');
  const refreshing = setInterval(refresh, REFRESH_MS);
  const asking = setInterval(ask, ASK_INTERVAL_MS);
  opened.dialog.addEventListener('close', () => {
    clearInterval(refreshing);
    clearInterval(asking);
  });
}

const beginNote = ({ name }: Mate, isAtScreen: boolean) =>
  isAtScreen ? t('together.beginsAtOnce') : t('together.asksFirst', { name });

const createNote = (symbol: IconName, text: string, button: HTMLElement | null = null) =>
  createElement('p', 'tg-why', { role: 'status' }, icon(symbol), createElement('span', '', {}, text), button);
