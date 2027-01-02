// Signing in with an e-mail address: first the address, then the code that has arrived there.
import { CODE_DIGITS, CODE_MINUTES, MAIL_PAUSE, MAX_ADDRESS_LENGTH } from '../../../../shared/login.ts';
import type { Session } from '../../game/session.ts';
import { language, t } from '../../i18n/index.ts';
import { endLogin, startLogin } from '../../net/login.ts';
import { createElement, setText } from '../dom.ts';
import { focusOn } from '../focus.ts';
import { browserKeys } from '../people.ts';
import { resultSheet } from './login-result.ts';
import { type LoginOptions, loginSheet, problemText, startOf } from './login-sheet.ts';
import { backButton, heading, linkButton, paragraph, sheet } from './sheet.ts';

const SECOND_MS = 1000;

const createNote = () => {
  const element = createElement('p', 'm-note', { role: 'status' });
  const say = (text: string, isBad = false) => {
    element.className = `m-note${isBad ? ' err' : ''}`;
    setText(element, text);
  };
  return { element, say };
};

const form = (onsubmit: () => void, ...parts: HTMLElement[]) =>
  createElement(
    'form',
    'm-form',
    {
      novalidate: true,
      onsubmit: (event: Event) => {
        event.preventDefault();
        onsubmit();
      },
    },
    ...parts,
  );
const submitButton = () => createElement('button', 'btn go', { type: 'submit' });

/** address: typed before. */
export function mailSheet(session: Session, options: LoginOptions, address = '') {
  const input = createElement('input', 'inp plain', {
    type: 'email',
    name: 'email',
    autocomplete: 'email',
    inputmode: 'email',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'send',
    maxlength: MAX_ADDRESS_LENGTH,
    value: address,
  });
  const note = createNote();
  const button = submitButton();
  const send = async () => {
    const typed = input.value.trim();
    if (!typed || button.disabled) return;
    button.disabled = true;
    note.say(t('login.checking'));
    const answer = await startLogin({ way: 'mail', address: typed, lang: language(), ...startOf(session, options) });
    // somebody has closed the window meanwhile
    if (!input.isConnected) return;
    button.disabled = false;
    if ('sent' in answer) codeSheet(session, options, typed, !!answer.few);
    else note.say(problemText('problem' in answer ? answer.problem : 'failed'), true);
  };
  sheet(
    () => {
      for (const name of ['placeholder', 'aria-label']) input.setAttribute(name, t('login.address'));
      setText(button, t('login.send'));
      return [
        heading(options.saves ? 'login.saveTitle' : 'login.title'),
        paragraph('login.mailNote'),
        form(() => void send(), input, note.element, button),
        linkButton('login.otherWays', () => loginSheet(session, options)),
        backButton(),
      ];
    },
    options.onClose,
    { className: 'login-window' },
  );
  focusOn(input);
}

/** isScarce: today only addresses that have a login already get a code. */
function codeSheet(session: Session, options: LoginOptions, address: string, isScarce: boolean) {
  const input = createElement('input', 'inp digits', {
    name: 'code',
    autocomplete: 'one-time-code',
    inputmode: 'numeric',
    enterkeyhint: 'go',
    // with a space in the middle, as some people type it
    maxlength: CODE_DIGITS + 1,
  });
  const note = createNote();
  const button = submitButton();
  const again = createElement('button', 'link', { type: 'button', onclick: () => void resend() });
  let wait = MAIL_PAUSE;
  const showWait = () => {
    again.disabled = wait > 0;
    setText(again, wait > 0 ? t('login.againIn', { s: wait }) : t('login.again'));
  };
  const timer = window.setInterval(() => {
    if (wait > 0) wait--;
    showWait();
  }, SECOND_MS);

  const confirm = async () => {
    const code = input.value.replace(/\D/g, '');
    if (code.length !== CODE_DIGITS || button.disabled) return;
    button.disabled = true;
    note.say(t('login.checking'));
    const answer = await endLogin({ code, ...browserKeys(session.token) });
    if (!input.isConnected) return;
    button.disabled = false;
    if ('problem' in answer && answer.problem === 'code') {
      note.say(problemText('code', answer.tries), true);
      input.value = '';
      focusOn(input);
      return;
    }
    clearInterval(timer);
    resultSheet(session, answer, options);
  };
  const resend = async () => {
    wait = MAIL_PAUSE;
    showWait();
    const answer = await startLogin({ way: 'mail', address, lang: language(), ...startOf(session, options) });
    if ('problem' in answer) note.say(problemText(answer.problem), true);
    else note.say('few' in answer && !isScarce ? t('login.fewNote', { address, n: CODE_MINUTES }) : '');
  };
  // the last digit is enough, also when the phone fills in the code by itself
  input.addEventListener('input', () => {
    if (input.value.replace(/\D/g, '').length === CODE_DIGITS) void confirm();
  });

  sheet(
    () => {
      input.setAttribute('aria-label', t('login.code'));
      input.placeholder = '·'.repeat(CODE_DIGITS);
      setText(button, t('login.confirm'));
      showWait();
      return [
        heading('login.codeTitle'),
        createElement('p', '', {}, t(isScarce ? 'login.fewNote' : 'login.codeNote', { address, n: CODE_MINUTES })),
        form(() => void confirm(), input, note.element, button),
        paragraph('login.codeLook'),
        createElement(
          'div',
          'login-ways',
          {},
          again,
          linkButton('login.otherAddress', () => {
            clearInterval(timer);
            mailSheet(session, options, address);
          }),
        ),
        backButton(),
      ];
    },
    () => {
      clearInterval(timer);
      options.onClose?.();
    },
    { className: 'login-window' },
  );
  focusOn(input);
}
