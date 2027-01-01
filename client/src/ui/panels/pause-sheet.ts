// The pause menu: who the player is, how the bee is doing right now, and the ways to everything else. The game goes on
// meanwhile, the bee waits where it is.
import { jobForAge, Kind, LIFE_DAYS } from '../../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { BOARD_SIZE } from '../../../../shared/ranking.ts';
import type { GameClient } from '../../game/game.ts';
import { pads } from '../../game/pads.ts';
import type { Session } from '../../game/session.ts';
import { jobName, languageInfo, type MessageKey, t } from '../../i18n/index.ts';
import {
  createElement,
  HEXAGON_PATH,
  hexSvg,
  type IconName,
  icon,
  keycap,
  setText,
  setVisible,
  usesPad,
} from '../dom.ts';
import { tierClass } from '../league/badge.ts';
import { honeyCell } from '../league/parts.ts';
import { hasFlag } from '../player-state.ts';
import { settings } from '../store.ts';
import { controlsSheet } from './controls-sheet.ts';
import { deviceSheet } from './device-sheets.ts';
import { guideSheet } from './guide-sheet.ts';
import { partySheet } from './party-sheet.ts';
import { settingsSheet } from './settings-sheet.ts';
import { closeSheet, sheet } from './sheet.ts';

const REFRESH_MS = 250;
/** Below these shares of energy and health the value stands out. */
const LOW = 0.3;
/** Body temperature in °C that is shown as empty and as full, and the range in which a bee feels well. */
const HEAT_SCALE = [14, 46] as const;
const HEAT_COMFORT = [30, 42] as const;

const CELL = hexSvg(`<path d="${HEXAGON_PATH}"/>`);

/** In full screen Escape belongs to the game, where the browser allows it: it closes the chat instead of the picture. */
interface KeyboardLock {
  lock?: (keys: string[]) => Promise<void>;
}

async function switchFullScreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await document.documentElement.requestFullscreen();
      await (navigator as { keyboard?: KeyboardLock }).keyboard?.lock?.(['Escape']);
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
  quit: () => void;
  /** The pause began because the gamepad in use was switched off. */
  isPadLost: boolean;
}

/** A symbol in a comb cell. */
function createHexagon(symbol: IconName) {
  const cell = createElement('span', 'pz-hex');
  cell.innerHTML = CELL;
  cell.append(icon(symbol));
  return cell;
}

const tileContent = (symbol: IconName, label: MessageKey) => [
  createHexagon(symbol),
  createElement('span', '', {}, t(label)),
];

const tile = (symbol: IconName, label: MessageKey, onclick: () => void, className = '') =>
  createElement(
    'button',
    `pz-tile ${className}`.trim(),
    { type: 'button', 'data-tile': symbol, onclick: () => onclick() },
    ...tileContent(symbol, label),
  );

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
function createHead(session: Session, self: SelfState | null) {
  const place = session.ranking?.week.me?.place ?? 0;
  return createElement(
    'header',
    `pz-head ${tierClass(place || BOARD_SIZE + 1)}`,
    {},
    place
      ? honeyCell(place, self ? Math.min(1, self.age / LIFE_DAYS) : 0)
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
  if (!document.fullscreenEnabled) return [];
  const label = t(document.fullscreenElement ? 'pause.window' : 'pause.fullScreen');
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

  /** With a gamepad nobody can use another tab. */
  const openGuide = (event: Event) => {
    if (!usesPad()) return;
    event.preventDefault();
    guideSheet(reopen);
  };
  const createTiles = () => {
    const guideLink = { href: languageInfo().guidePath, target: '_blank', rel: 'noopener', onclick: openGuide };
    return createElement(
      'nav',
      'pz-tiles',
      { 'aria-label': t('pause.title') },
      tile('friend', 'party.open', () => partySheet(session, game, reopen)),
      // a touch screen has a button for each of these two
      settings.chat ? tile('chat', 'chat.title', closeAnd(actions.openChat), 'off-touch') : null,
      tile('queen', 'league.title', closeAnd(actions.openLeague), 'off-touch'),
      tile('gear', 'pause.settings', () => settingsSheet(reopen, true)),
      tile('keys', 'pause.controls', () => controlsSheet(reopen)),
      createElement('a', 'pz-tile', guideLink, ...tileContent('book', 'menu.guide')),
      tile('eye', 'pause.tour', closeAnd(actions.tour)),
      tile('key', 'account.devices', () => deviceSheet(session, reopen)),
    );
  };

  const createLeave = (self: SelfState | null) => {
    const isInside = !!self && hasFlag(self, Flag.inside);
    return createElement(
      'button',
      'pz-leave',
      { type: 'button', onclick: closeAnd(actions.quit) },
      icon('moon'),
      createElement('span', '', {}, t('pause.leave')),
      createElement('small', '', {}, t(isInside ? 'pause.leaveInside' : 'pause.leaveOutside')),
    );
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
      createElement('div', 'pz-main', {}, createHead(session, self), vitals.root, lostNote, createResume()),
      createTiles(),
      createLeave(self),
      createElement('p', 'pz-note', {}, t('pause.goesOn')),
      ...createFullScreenButton(),
    ];
  };

  const { dialog } = sheet(build, actions.resume, { className: 'pause' });
  const refreshing = setInterval(() => refresh(), REFRESH_MS);
  dialog.addEventListener('close', () => clearInterval(refreshing));
}
