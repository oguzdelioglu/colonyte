// The greeting for a player who has been away for so long that the bee has gone to rest.
import { t } from '../../i18n/index.ts';
import { createElement, icon } from '../dom.ts';
import { closeSheet, sheet } from './sheet.ts';

const HORNET = 1;

/** `onWake`: back into the same life. `onClose`: the player stays on the start page. */
export function restSheet(name: string, kind: number, onWake: () => void, onClose: () => void) {
  const isHornet = kind === HORNET;
  const wake = () => {
    closeSheet(true);
    onWake();
  };
  sheet(
    () => [
      createElement('div', 'rest-mark', { 'aria-hidden': 'true' }, icon('moon')),
      createElement('h2', '', {}, t(isHornet ? 'away.hornetRests' : 'away.beeRests', { name })),
      createElement('p', '', {}, t(isHornet ? 'away.hornetRestsNote' : 'away.beeRestsNote')),
      createElement('p', '', {}, t('away.nothingLost')),
      createElement(
        'button',
        'btn go',
        { type: 'button', onclick: wake },
        t(isHornet ? 'menu.playHornet' : 'menu.wakeUp'),
      ),
      createElement('button', 'link', { type: 'button', onclick: () => closeSheet() }, t('away.toStart')),
    ],
    onClose,
    { className: 'rest' },
  );
}
