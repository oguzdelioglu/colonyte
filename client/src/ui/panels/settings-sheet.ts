// The settings window: a bar with tabs, the rows of the open tab, and a button that restores its defaults.
import { onSeat, reloadPage } from '../../game/seat.ts';
import type { Session } from '../../game/session.ts';
import { t } from '../../i18n/index.ts';
import { createElement, setVisible } from '../dom.ts';
import { reset, settings } from '../store.ts';
import { createSettingsPage, listTabs, type Tab } from './settings-pages.ts';
import { actionButton, backButton, heading, type OpenSheet, rebuildSheet, sheet } from './sheet.ts';
import { createTabBar } from './tabs.ts';
import { stopWaiting } from './waiting.ts';

/** Values with which the game was loaded. Changing them needs a reload, because the models are built from them. */
const LOADED_WITH = { quality: settings.quality, grass: settings.grass, hair: settings.hair };
const NOTICEABLE_CHANGE = 0.02;
const needsReload = () =>
  settings.quality !== LOADED_WITH.quality ||
  Math.abs(settings.grass - LOADED_WITH.grass) > NOTICEABLE_CHANGE ||
  Math.abs(settings.hair - LOADED_WITH.hair) > NOTICEABLE_CHANGE;

/** The tab stays open for the next time. */
let openTab: Tab = 'camera';
let opened: OpenSheet | null = null;
/** Gamepads come and go, and the other player joins or leaves. */
onSeat(() => {
  if (opened && openTab === 'players') rebuildSheet(opened);
});

/** Chooses the tab with which the window opens. */
export function selectSettingsTab(tab: Tab) {
  openTab = tab;
}

function createReloadBox(): HTMLElement {
  return createElement(
    'div',
    'reload',
    {},
    createElement('p', '', {}, t('settings.qualityNote')),
    actionButton('reset', 'settings.reload', reloadPage),
  );
}

/**
 * onClose: runs when the window closes. live: the game goes on behind it. Then the window stands at the edge without
 * darkening the picture, so that every change is visible at once.
 */
export function settingsSheet(session: Session, onClose: () => void = () => {}, live = false) {
  const page = document.documentElement;
  let reloadBox = createReloadBox();
  const updateReloadBox = () => setVisible(reloadBox, needsReload());

  const reopen = () => settingsSheet(session, onClose, live);

  const build = () => {
    stopWaiting();
    const tabs = listTabs();
    if (!tabs.some(({ name }) => name === openTab)) openTab = tabs[0]!.name;
    reloadBox = createReloadBox();
    const rows = createElement('div', 'sbody', { role: 'tabpanel' });

    const open = (tab: Tab) => {
      stopWaiting();
      openTab = tab;
      page.classList.toggle('dock-hud', live && tab === 'hud');
      tabBar.mark(tab);
      rows.setAttribute('aria-label', t(tabs.find(({ name }) => name === tab)!.label));
      rows.replaceChildren(...createSettingsPage(tab, session, { onChange: updateReloadBox, reopen }));
      rows.scrollTop = 0;
      // who plays with what has no defaults, and neither has the account
      setVisible(resetButton, tab !== 'players' && tab !== 'account');
    };
    const tabBar = createTabBar(tabs, open);
    const restoreDefaults = () => {
      if (openTab !== 'players' && openTab !== 'account') reset(openTab);
      open(openTab);
      updateReloadBox();
    };
    const resetButton = actionButton('reset', 'settings.reset', restoreDefaults);

    open(openTab);
    updateReloadBox();
    return [
      heading('pause.settings'),
      tabBar.root,
      rows,
      reloadBox,
      createElement('div', 'sfoot', {}, resetButton, backButton()),
    ];
  };

  opened = sheet(build, onClose, { className: `sets${live ? ' dock' : ''}`, followsDevice: true });
  page.classList.toggle('docked', live);
}
