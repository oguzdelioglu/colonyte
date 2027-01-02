// The window for signing in, with all ways that the server offers. From the start screen a login opens what belongs to it.
// From the account, the card of a life and the window for other devices it is added to the one who plays.
import { LOGIN_AGE, type LoginProblem, type LoginWay } from '../../../../shared/login.ts';
import { MAX_PEOPLE } from '../../../../shared/people.ts';
import { couch, leaveTab, seat } from '../../game/seat.ts';
import type { Session } from '../../game/session.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import { startLogin } from '../../net/login.ts';
import { createElement, setText } from '../dom.ts';
import { loginButton } from '../login/buttons.ts';
import { pageLink } from '../page-link.ts';
import { recoverSheet } from './device-sheets.ts';
import { mailSheet } from './login-mail.ts';
import { backButton, heading, linkButton, paragraph, sheet } from './sheet.ts';

export interface LoginOptions {
  /** The login is for the one who plays here. Otherwise it opens whoever belongs to it. */
  saves?: boolean;
  onClose?: () => void;
}

const PROBLEMS: Record<LoginProblem, MessageKey> = {
  refused: 'login.refused',
  late: 'login.late',
  failed: 'login.failed',
  address: 'login.badAddress',
  code: 'login.noTries',
  often: 'login.often',
  busy: 'login.busy',
  child: 'login.child',
  full: 'login.full',
};
/** tries: how often a code can still be typed. */
export const problemText = (problem: LoginProblem, tries = 0) =>
  problem === 'code' && tries ? t('login.badCode', { n: tries }) : t(PROBLEMS[problem], { n: MAX_PEOPLE });

/** What goes with every beginning of a login. */
export const startOf = (session: Session, { saves }: LoginOptions) => ({
  ...(saves && session.token ? { for: [session.token] } : {}),
  ...(couch && seat ? { half: seat } : {}),
});

/** problem: a login has just come to nothing. */
export function loginSheet(session: Session, options: LoginOptions = {}, problem?: LoginProblem) {
  const note = createElement('p', `m-note${problem ? ' err' : ''}`, { role: 'status' });
  if (problem) setText(note, problemText(problem));
  let isBusy = false;
  const buttons: HTMLButtonElement[] = [];
  const setBusy = (isOne: boolean) => {
    isBusy = isOne;
    for (const button of buttons) button.disabled = isOne;
  };

  const begin = async (way: LoginWay) => {
    if (isBusy) return;
    if (way === 'mail') {
      mailSheet(session, options);
      return;
    }
    setBusy(true);
    note.className = 'm-note';
    setText(note, t('login.checking'));
    const answer = await startLogin({ way, ...startOf(session, options) });
    if ('url' in answer) {
      leaveTab(answer.url);
      return;
    }
    setBusy(false);
    note.className = 'm-note err';
    setText(note, problemText('problem' in answer ? answer.problem : 'failed'));
  };

  sheet(
    () => {
      buttons.splice(0, buttons.length, ...session.loginWays.map((way) => loginButton(way, () => void begin(way))));
      const { saves } = options;
      return [
        heading(saves ? 'login.saveTitle' : 'login.title'),
        saves ? createElement('p', '', {}, t('login.saveNote', { name: session.name })) : paragraph('login.note'),
        createElement('div', 'sign-ins', {}, ...buttons),
        note,
        createElement(
          'p',
          'small-print',
          {},
          t('login.age', { age: LOGIN_AGE }),
          ' ',
          t('login.stored'),
          ' ',
          pageLink('privacy'),
        ),
        ...(saves ? [] : [linkButton('login.otherWay', () => recoverSheet(session))]),
        backButton(),
      ];
    },
    options.onClose,
    { className: 'login-window' },
  );
}
