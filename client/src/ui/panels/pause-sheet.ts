// The pause menu. The game goes on meanwhile, the bee waits where it is.
import type { Session } from '../../game/session.ts';
import { languageInfo, t } from '../../i18n/index.ts';
import { createElement, icon } from '../dom.ts';
import { controlsSheet } from './controls-sheet.ts';
import { inviteSheet } from './invite-sheet.ts';
import { codeSheet } from './recovery-sheets.ts';
import { settingsSheet } from './settings-sheet.ts';
import { actionButton, closeSheet, heading, paragraph, sheet } from './sheet.ts';

function enterFullScreen() {
  document.documentElement.requestFullscreen().catch(() => {
    // The browser refused, and the game goes on in the window.
  });
  closeSheet();
}

export interface PauseActions {
  resume: () => void;
  /** Starts the tour of the screen. */
  tour: () => void;
  quit: () => void;
}

export function pauseSheet(session: Session, actions: PauseActions) {
  const reopen = () => pauseSheet(session, actions);
  const closeAnd = (action: () => void) => () => {
    closeSheet(true);
    action();
  };
  const build = () => {
    const canEnterFullScreen = document.fullscreenEnabled && !document.fullscreenElement;
    const guideLink = { href: languageInfo().guidePath, target: '_blank', rel: 'noopener' };
    return [
      heading('pause.title'),
      createElement(
        'div',
        'list',
        {},
        actionButton('play', 'pause.resume', () => closeSheet(), 'btn go'),
        actionButton('friend', 'pause.invite', () => inviteSheet(session, reopen)),
        actionButton('gear', 'pause.settings', () => settingsSheet(reopen, true)),
        actionButton('hex', 'pause.controls', () => controlsSheet(reopen)),
        actionButton('eye', 'pause.tour', closeAnd(actions.tour)),
        actionButton('key', 'pause.recoveryCode', () => codeSheet(session, reopen)),
        createElement('a', 'btn', guideLink, icon('book'), t('menu.guide')),
        canEnterFullScreen ? actionButton('exit', 'pause.fullScreen', enterFullScreen) : null,
        actionButton('home', 'pause.leave', closeAnd(actions.quit)),
      ),
      paragraph('pause.leaveNote'),
    ];
  };
  sheet(build, actions.resume);
}
