// The settings window: a bar with tabs, the rows of the open tab, and a button that restores its defaults.
import { t } from '../../i18n/index.ts';
import { createElement, icon, setVisible } from '../dom.ts';
import { reset, settings } from '../store.ts';
import { createSettingsPage, TABS, type Tab } from './settings-pages.ts';
import { actionButton, backButton, heading, sheet } from './sheet.ts';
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

/** Chooses the tab with which the window opens. */
export function selectSettingsTab(tab: Tab) {
  openTab = tab;
}

function tabForKey(key: string): Tab | null {
  const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
  const step = steps[key];
  if (!step) return null;
  const current = TABS.findIndex(({ name }) => name === openTab);
  return TABS[(current + step + TABS.length) % TABS.length]!.name;
}

function createReloadBox(): HTMLElement {
  const reload = () => location.reload();
  return createElement(
    'div',
    'reload',
    {},
    createElement('p', '', {}, t('settings.qualityNote')),
    actionButton('reset', 'settings.reload', reload),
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
    reloadBox = createReloadBox();
    const rows = createElement('div', 'sbody', { role: 'tabpanel' });
    const tabBar = createElement('div', 'tabs', { role: 'tablist' });

    const markTab = (button: HTMLElement, isOpen: boolean, focus: boolean) => {
      button.setAttribute('aria-selected', String(isOpen));
      button.tabIndex = isOpen ? 0 : -1;
      if (!isOpen) return;
      if (focus) button.focus();
      button.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    };
    const open = (tab: Tab, focus = false) => {
      stopWaiting();
      openTab = tab;
      page.classList.toggle('dock-hud', live && tab === 'hud');
      for (const button of tabBar.children as HTMLCollectionOf<HTMLElement>)
        markTab(button, button.dataset.k === tab, focus);
      rows.setAttribute('aria-label', t(TABS.find(({ name }) => name === tab)!.label));
      rows.replaceChildren(...createSettingsPage(tab, { onChange: updateReloadBox, reopen }));
      rows.scrollTop = 0;
    };
    const onkeydown = (event: Event) => {
      const tab = tabForKey((event as KeyboardEvent).key);
      if (!tab) return;
      event.preventDefault();
      open(tab, true);
    };
    const restoreDefaults = () => {
      reset(openTab);
      open(openTab);
      updateReloadBox();
    };

    for (const { name, icon: symbol, label } of TABS) {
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
      createElement('div', 'sfoot', {}, actionButton('reset', 'settings.reset', restoreDefaults), backButton()),
    ];
  };

  sheet(build, onClose, { className: `sets${live ? ' dock' : ''}`, followsDevice: true });
  page.classList.toggle('docked', live);
}
