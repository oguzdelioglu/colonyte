// The pause menu: who the player is, how the bee is doing right now, and the ways to everything else. The game goes on
// meanwhile, the bee waits where it is.
import { HEAT, jobForAge, Kind } from '../../../../shared/constants.ts';
import { freePoints, sideOf } from '../../../../shared/lineage.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { BOARD_SIZE } from '../../../../shared/ranking.ts';
import { addPlayer, hasRoomBeside } from '../../couch/entrance.ts';
import type { GameClient } from '../../game/game.ts';
import { pads } from '../../game/pads.ts';
import { isHalf, topWindow } from '../../game/seat.ts';
import type { Session } from '../../game/session.ts';
import { jobName, languageInfo, type MessageKey, t } from '../../i18n/index.ts';
import { createElement, type IconName, icon, keycap, setText, setVisible } from '../dom.ts';
import { tierClass } from '../league/badge.ts';
import { honeyCell } from '../league/parts.ts';
import { createLineageWay } from '../lineage/way.ts';
import { isChild, mayChat } from '../people.ts';
import { hasFlag } from '../player-state.ts';
import { controlsSheet } from './controls-sheet.ts';
import { deviceSheet } from './device-sheets.ts';
import { familySheet, mayHaveFamily } from './family-sheet.ts';
import { openGuideHere } from './guide-sheet.ts';
import { selectSettingsTab, settingsSheet } from './settings-sheet.ts';
import { closeSheet, sheet } from './sheet.ts';
import { createHexagon, tile, tileContent, wideTile } from './tiles.ts';

const REFRESH_MS = 250;
/** Below these shares of energy and health the value stands out. */
const LOW = 0.3;
/** Body temperature in °C that is shown as empty and as full, and the range in which a bee feels well. */
const HEAT_SCALE = [14, 46] as const;
const HEAT_COMFORT = [HEAT.takeoff, 42] as const;

/** In full screen Escape belongs to the game, where the browser allows it: it closes the chat instead of the picture. */
interface KeyboardLock {
  lock?: (keys: string[]) => Promise<void>;
}

/** With two halves the page around them fills the screen. */
async function switchFullScreen() {
  const { document: page, navigator: browser } = topWindow;
  try {
    if (page.fullscreenElement) await page.exitFullscreen();
    else {
      await page.documentElement.requestFullscreen();
      await (browser as { keyboard?: KeyboardLock }).keyboard?.lock?.(['Escape']);
    }
  } catch {
    // The browser refused, and the game goes on as it is.
  }
  closeSheet();
}

export interface PauseActions {
  resume: () => void;
  /** Starts the tour of the screen. */
  tour: () => void;
  openChat: () => void;
  openLeague: () => void;
  /** onClose opens the pause again. */
  openLineage: (onClose: () => void) => void;
  openParty: (onClose: () => void) => void;
  openTogether: (onClose: () => void) => void;
  quit: () => void;
  /** The pause began because the gamepad in use was switched off. */
  isPadLost: boolean;
}

/** Says why the game pauses, until the gamepad is back. */
const createLostNote = () =>
  createElement(
    'p',
    'pz-lost',
    { role: 'status' },
    icon('gamepad'),
    createElement('b', '', {}, t('pad.lost')),
    createElement('span', '', {}, t('pad.lostNote')),
  );

/** One value of the body: symbol, number and a bar. */
function createVital(symbol: IconName, label: MessageKey, className: string) {
  const value = createElement('b');
  const root = createElement('li', className, { title: t(label) }, icon(symbol), value, createElement('i'));
  return {
    root,
    set(share: number, text: string, isBad: boolean) {
      setText(value, text);
      root.style.setProperty('--v', Math.min(1, Math.max(0, share)).toFixed(3));
      root.classList.toggle('bad', isBad);
    },
  };
}

function describeLife(self: SelfState): string {
  const day = t('status.day', { day: Math.floor(self.age) + 1 });
  return `${day} · ${self.kind === Kind.hornet ? t('menu.hornet') : jobName(jobForAge(self.age))}`;
}

/** Name, place and life of the player. */
function createHead(session: Session, self: SelfState | null, lifeDays: number) {
  const place = session.ranking?.week.me?.place ?? 0;
  return createElement(
    'header',
    `pz-head ${tierClass(place || BOARD_SIZE + 1)}`,
    {},
    place
      ? honeyCell(place, self ? Math.min(1, self.age / lifeDays) : 0)
      : createHexagon(session.kind === Kind.hornet ? 'hornet' : 'wing'),
    createElement(
      'div',
      '',
      {},
      createElement('h2', '', {}, t('pause.title')),
      createElement('p', '', {}, createElement('b', '', {}, session.name), self ? ` · ${describeLife(self)}` : ''),
    ),
  );
}

/** Stands in the corner, but comes last for the keyboard. */
function createFullScreenButton() {
  const { fullscreenEnabled, fullscreenElement } = topWindow.document;
  if (!fullscreenEnabled) return [];
  const label = t(fullscreenElement ? 'pause.window' : 'pause.fullScreen');
  const attributes = { type: 'button', title: label, 'aria-label': label, onclick: () => void switchFullScreen() };
  return [createElement('button', 'pz-full', attributes, icon('screen'))];
}

/** The body goes on living: the values keep changing while the window is open. */
function createVitals(game: GameClient) {
  const energy = createVital('bolt', 'status.energy', 'en');
  const health = createVital('heart', 'status.health', 'hp');
  const heat = createVital('therm', 'status.heat', 'ht');
  const root = createElement('ul', 'pz-vitals', {}, energy.root, health.root, heat.root);
  const refresh = () => {
    const { self } = game.net;
    if (!self) return;
    const [coldest, hottest] = HEAT_SCALE;
    const [least, most] = HEAT_COMFORT;
    energy.set(self.energy / 100, String(Math.round(self.energy)), self.energy < LOW * 100);
    health.set(self.hp / 100, String(Math.ceil(self.hp)), self.hp < LOW * 100);
    const warmth = (self.heat - coldest) / (hottest - coldest);
    heat.set(warmth, `${Math.round(self.heat)}°`, self.heat < least || self.heat > most);
  };
  refresh();
  return { root, refresh };
}

export function pauseSheet(session: Session, game: GameClient, actions: PauseActions) {
  const reopen = () => pauseSheet(session, game, actions);
  const closeAnd = (action: () => void) => () => {
    closeSheet(true);
    action();
  };
  let refresh = () => {};

  const createResume = () => {
    const button = createElement(
      'button',
      'btn go',
      { type: 'button', onclick: () => closeSheet() },
      icon('play'),
      createElement('span', '', {}, t('pause.resume')),
    );
    button.insertAdjacentHTML('beforeend', keycap('close'));
    return button;
  };

  const createLineage = () => {
    const { points, level, tree } = game.kin;
    const way = createLineageWay(() => actions.openLineage(reopen));
    const free = freePoints(tree, level, sideOf(session.kind));
    const goalsLeft = game.goals.own.filter(({ n, c }) => c < n).length;
    // points that wait to be given come first, then what the week still asks for
    way.show({ points, free, note: !free && goalsLeft ? t('goals.moreLeft', { n: goalsLeft }) : undefined });
    return way.root;
  };

  const createTiles = () => {
    const openGuide = (event: Event) => openGuideHere(event, reopen);
    const guideLink = { href: languageInfo().guidePath, target: '_blank', rel: 'noopener', onclick: openGuide };
    return createElement(
      'nav',
      'pz-tiles',
      { 'aria-label': t('pause.title') },
      tile('friend', 'party.open', () => actions.openParty(reopen)),
      mayHaveFamily(game) ? tile('seal', 'family.title', () => familySheet(session, game, { onClose: reopen })) : null,
      // a touch screen has a button for each of these two
      mayChat() ? tile('chat', 'chat.title', closeAnd(actions.openChat), { className: 'off-touch' }) : null,
      isChild() ? null : tile('queen', 'league.title', closeAnd(actions.openLeague), { className: 'off-touch' }),
      tile('gear', 'pause.settings', () => settingsSheet(session, reopen, true)),
      tile('keys', 'pause.controls', () => controlsSheet(session, reopen)),
      createElement('a', 'pz-tile', guideLink, ...tileContent('book', 'menu.guide')),
      tile('eye', 'pause.tour', closeAnd(actions.tour)),
      tile('key', 'account.devices', () => deviceSheet(session, reopen)),
    );
  };

  /** The way to a second player, or to the settings of both. */
  const createPlayers = () => {
    if (isHalf()) {
      const open = () => {
        selectSettingsTab('players');
        settingsSheet(session, reopen, true);
      };
      return [wideTile('gamepad', 'couch.arrange', 'couch.arrangeNote', open)];
    }
    return hasRoomBeside() ? [wideTile('gamepad', 'couch.add', 'couch.addNote', addPlayer)] : [];
  };

  const createLeave = (self: SelfState | null) => {
    const isInside = !!self && hasFlag(self, Flag.inside);
    const note = isInside ? 'pause.leaveInside' : 'pause.leaveOutside';
    return wideTile('moon', 'pause.leave', note, closeAnd(actions.quit), 'pz-leave');
  };

  const build = () => {
    const { self } = game.net;
    const vitals = createVitals(game);
    const lostNote = actions.isPadLost ? createLostNote() : null;
    refresh = () => {
      vitals.refresh();
      if (lostNote) setVisible(lostNote, !pads.raw);
    };
    return [
      createElement(
        'div',
        'pz-main',
        {},
        createHead(session, self, game.lifeDays),
        vitals.root,
        lostNote,
        createResume(),
        wideTile('duo', 'together.title', 'together.note', () => actions.openTogether(reopen), 'pz-duo'),
        createLineage(),
      ),
      createTiles(),
      createElement('div', 'pz-ways', {}, ...createPlayers(), createLeave(self)),
      createElement('p', 'pz-note', {}, t('pause.goesOn')),
      ...createFullScreenButton(),
    ];
  };

  const { dialog } = sheet(build, actions.resume, { className: 'pause' });
  const refreshing = setInterval(() => refresh(), REFRESH_MS);
  dialog.addEventListener('close', () => clearInterval(refreshing));
}
