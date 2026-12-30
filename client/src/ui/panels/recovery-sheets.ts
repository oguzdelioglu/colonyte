// The recovery code moves a bee to another device: one window shows it, the other accepts it.
import type { Session } from '../../game/session.ts';
import { t } from '../../i18n/index.ts';
import { createElement, setText } from '../dom.ts';
import { backButton, closeSheet, heading, paragraph, sheet } from './sheet.ts';

const CODE_LENGTH = 14;
/** The good news stays readable for a moment. */
const CLOSE_AFTER_MS = 900;

/** Shows the code of this player. */
export function codeSheet(session: Session, onClose: () => void) {
  let code = '';
  const field = createElement('div', 'code', { 'aria-live': 'polite' }, '· · ·');
  session.onCode = (received) => {
    code = received;
    setText(field, received);
  };
  session.code();
  sheet(
    () => {
      if (code) setText(field, code);
      return [heading('pause.recoveryCode'), paragraph('pause.recoveryCodeNote'), field, backButton()];
    },
    () => {
      session.onCode = () => {};
      onClose();
    },
  );
}

/** Asks for the code from the other device. */
export function recoverSheet(session: Session) {
  const input = createElement('input', 'inp', {
    maxlength: CODE_LENGTH,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    placeholder: t('pause.recoverPlaceholder'),
    'aria-label': t('pause.recoverPlaceholder'),
  });
  const note = createElement('p', 'm-note', { role: 'status' });
  session.onRecover = (ok) => {
    note.className = `m-note${ok ? '' : ' err'}`;
    setText(note, t(ok ? 'pause.recoverDone' : 'pause.recoverFailed'));
    if (ok) setTimeout(() => closeSheet(), CLOSE_AFTER_MS);
  };
  const onsubmit = (event: Event) => {
    event.preventDefault();
    if (input.value.trim()) session.recover(input.value);
  };
  sheet(
    () => [
      heading('pause.recover'),
      createElement(
        'form',
        'm-form',
        { onsubmit },
        input,
        note,
        createElement('button', 'btn go', { type: 'submit' }, t('pause.recoverSubmit')),
      ),
      backButton(),
    ],
    () => {
      session.onRecover = () => {};
    },
  );
  input.focus();
}
