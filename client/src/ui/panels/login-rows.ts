// The logins of an account in other windows: the list of them in the settings, and the offer beside the codes.
import type { LoginNote } from '../../../../shared/login.ts';
import type { Session } from '../../game/session.ts';
import { longDate, t } from '../../i18n/index.ts';
import { createElement } from '../dom.ts';
import { WAY_NAMES } from '../login/ways.ts';
import { loginSheet } from './login-sheet.ts';
import { subheading } from './setting-rows.ts';
import { actionButton, carefulButton, divider, paragraph } from './sheet.ts';

/** With a window that comes back when the one for signing in is closed. */
export function createLogins(session: Session, reopen: () => void): HTMLElement[] {
  if (!session.token || !session.loginWays.length) return [];
  const list = createElement('div', 'logins');
  let hasRemoved = false;
  const remove = (id: number) => {
    hasRemoved = true;
    session.unlink(id);
  };
  const createRow = ({ id, way, at }: LoginNote) =>
    createElement(
      'div',
      'set',
      {},
      createElement(
        'span',
        '',
        {},
        t(WAY_NAMES[way]),
        createElement('small', '', {}, t('login.since', { date: longDate(new Date(at)) })),
      ),
      carefulButton('login.remove', 'login.removeSure', () => remove(id), 'btn'),
    );
  const button = actionButton('key', 'login.saveTitle', () => loginSheet(session, { saves: true, onClose: reopen }));
  const label = button.lastChild!;
  const show = () => {
    const { logins } = session;
    label.textContent = t(logins.length ? 'login.addMore' : 'login.saveTitle');
    const rows = logins.length ? logins.map(createRow) : [paragraph('login.none')];
    list.replaceChildren(...rows, ...(hasRemoved ? [paragraph('login.removed')] : []));
  };
  show();
  session.onLogins = show;
  session.manageAccount('logins');
  return [subheading('login.heading'), list, button];
}

/** A login is the simpler way to other devices, so it stands above the codes until there is one. */
export function createLoginOffer(session: Session, reopen: () => void): HTMLElement[] {
  if (!session.loginWays.length || session.isSigned) return [];
  return [
    paragraph('login.note'),
    actionButton('key', 'login.saveTitle', () => loginSheet(session, { saves: true, onClose: reopen }), 'btn go'),
    divider(),
  ];
}
