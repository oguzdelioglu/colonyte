// The settings window: a bar with tabs, the rows of the open tab, and a button that restores its defaults.
import { onSeat, reloadPage } from '../../game/seat.ts';
import { t } from '../../i18n/index.ts';
import { createElement, icon, setVisible } from '../dom.ts';
import { focusOn } from '../focus.ts';
import { reset, settings } from '../store.ts';
import { createSettingsPage, listTabs, type Tab } from './settings-pages.ts';
import { actionButton, backButton, heading, type OpenSheet, rebuildSheet, sheet } from './sheet.ts';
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

function tabForKey(key: string): Tab | null {
  const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
  const step = steps[key];
  if (!step) return null;
  const tabs = listTabs();
  const current = tabs.findIndex(({ name }) => name === openTab);
  return tabs[(current + step + tabs.length) % tabs.length]!.name;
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
export function settingsSheet(onClose: () => void = () => {}, live = false) {
  const page = document.documentElement;
  let reloadBox = createReloadBox();
  const updateReloadBox = () => setVisible(reloadBox, needsReload());

  const reopen = () => settingsSheet(onClose, live);

  const build = () => {
    stopWaiting();
    const tabs = listTabs();
    if (!tabs.some(({ name }) => name === openTab)) openTab = tabs[0]!.name;
    reloadBox = createReloadBox();
    const rows = createElement('div', 'sbody', { role: 'tabpanel' });
    const tabBar = createElement('div', 'tabs', { role: 'tablist' });

    const markTab = (button: HTMLElement, isOpen: boolean, focus: boolean) => {
      button.setAttribute('aria-selected', String(isOpen));
      button.tabIndex = isOpen ? 0 : -1;
      if (!isOpen) return;
      if (focus) focusOn(button);
      button.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    };
    const open = (tab: Tab, focus = false) => {
      stopWaiting();
      openTab = tab;
      page.classList.toggle('dock-hud', live && tab === 'hud');
      for (const button of tabBar.children as HTMLCollectionOf<HTMLElement>)
        markTab(button, button.dataset.k === tab, focus);
      rows.setAttribute('aria-label', t(tabs.find(({ name }) => name === tab)!.label));
      rows.replaceChildren(...createSettingsPage(tab, { onChange: updateReloadBox, reopen }));
      rows.scrollTop = 0;
      // who plays with what has no defaults
      setVisible(resetButton, tab !== 'players');
    };
    const onkeydown = (event: Event) => {
      const tab = tabForKey((event as KeyboardEvent).key);
      if (!tab) return;
      event.preventDefault();
      open(tab, true);
    };
    const restoreDefaults = () => {
      if (openTab !== 'players') reset(openTab);
      open(openTab);
      updateReloadBox();
    };
    const resetButton = actionButton('reset', 'settings.reset', restoreDefaults);

    for (const { name, icon: symbol, label } of tabs) {
      const attributes = { type: 'button', role: 'tab', 'data-k': name, onclick: () => open(name), onkeydown };
      tabBar.append(createElement('button', 'tab', attributes, icon(symbol), createElement('span', '', {}, t(label))));
    }
    open(openTab);
    updateReloadBox();
    return [
      heading('pause.settings'),
      tabBar,
      rows,
      reloadBox,
      createElement('div', 'sfoot', {}, resetButton, backButton()),
    ];
  };

  opened = sheet(build, onClose, { className: `sets${live ? ' dock' : ''}`, followsDevice: true });
  page.classList.toggle('docked', live);
}
