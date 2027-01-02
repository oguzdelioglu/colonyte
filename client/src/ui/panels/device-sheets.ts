// One account on several devices. One window gives codes: a short one for the device at hand, and one to write down. The
// other window accepts them.
import type { Session } from '../../game/session.ts';
import { t } from '../../i18n/index.ts';
import { addressWithCode } from '../../net/account-keys.ts';
import { serverAddress } from '../../platform/addresses.ts';
import { createElement, icon, setText, setVisible } from '../dom.ts';
import { focusOn } from '../focus.ts';
import { WAY_NAMES } from '../login/ways.ts';
import { hasRoomForPeople } from '../people.ts';
import { qrSvg } from '../qr.ts';
import { copyText } from './clipboard.ts';
import { createLoginOffer } from './login-rows.ts';
import { loadServerAddresses } from './server-addresses.ts';
import { actionButton, backButton, carefulButton, closeSheet, divider, heading, paragraph, sheet } from './sheet.ts';

const NO_CODE = '····-····';
/** Longest text the field for a code takes: the code with its dash and some spaces. */
const MAX_INPUT = 16;
/** The good news stays readable for a moment. */
const CLOSE_AFTER_MS = 1100;

function createCopyButton(textToCopy: () => string): HTMLButtonElement {
  const label = createElement('span', '', {}, t('account.copy'));
  const copy = async () => {
    if (await copyText(textToCopy())) setText(label, t('account.copied'));
  };
  return createElement('button', 'btn', { type: 'button', onclick: () => void copy() }, icon('copy'), label);
}

/** Shows the codes of this player, and on how many devices the account is open. */
export function deviceSheet(session: Session, onClose: () => void) {
  const known = { code: '', written: '', devices: 1, hasWritten: false };
  let origin = serverAddress();
  let renewal = 0;
  let refresh = () => {};

  const build = () => {
    const picture = createElement('div', 'qr');
    const code = createElement('output', 'code');
    const written = createElement('output', 'code');
    const copy = createCopyButton(() => known.written);
    const writeLabel = createElement('span');
    const onWrite = () => session.manageAccount('backup');
    const write = createElement('button', 'btn', { type: 'button', onclick: onWrite }, icon('key'), writeLabel);
    const devices = createElement('p');
    const logins = createElement('p', 'note');
    const signOut = carefulButton('account.signOut', 'account.signOutSure', () => session.manageAccount('signout'));
    refresh = () => {
      setText(code, known.code || NO_CODE);
      picture.innerHTML = known.code ? qrSvg(addressWithCode(origin, known.code)) : '';
      setText(written, known.written);
      for (const element of [written, copy]) setVisible(element, !!known.written);
      setVisible(write, !known.written);
      setText(writeLabel, t(known.hasWritten ? 'account.writeAnew' : 'account.write'));
      const isAlone = known.devices < 2;
      setText(devices, isAlone ? t('account.onlyHere') : t('account.openOn', { n: known.devices }));
      setVisible(signOut, !isAlone);
      const ways = session.logins.map(({ way }) => t(WAY_NAMES[way])).join(', ');
      setText(logins, ways && t('login.stays', { ways }));
      setVisible(logins, !!ways);
    };
    refresh();
    return [
      heading('account.title'),
      ...createLoginOffer(session, () => deviceSheet(session, onClose)),
      paragraph('account.note'),
      createElement('div', 'transfer', {}, picture, createElement('div', '', {}, code, paragraph('account.lasts'))),
      divider(),
      createElement('h3', '', {}, t('account.keepTitle')),
      paragraph('account.keepNote'),
      written,
      copy,
      write,
      divider(),
      createElement('div', 'signed-in', {}, devices, signOut),
      logins,
      backButton(),
    ];
  };

  session.onAccount = ({ do: request, code = '', s = 0, devices, backup }) => {
    Object.assign(known, { devices, hasWritten: backup === 1 });
    if (request === 'transfer') known.code = code;
    else if (request === 'backup') known.written = code;
    // signing out has ended the codes as well
    else Object.assign(known, { code: '', written: '' });
    refresh();
    if (request === 'signout') session.manageAccount('transfer');
    if (!s) return;
    clearTimeout(renewal);
    renewal = window.setTimeout(() => session.manageAccount('transfer'), s * 1000);
  };
  session.manageAccount('transfer');
  void loadServerAddresses().then(([address]) => {
    if (address) origin = address.url;
    refresh();
  });
  sheet(
    build,
    () => {
      clearTimeout(renewal);
      session.onAccount = () => {};
      onClose();
    },
    { className: 'devices' },
  );
}

/** Asks for the code from another device. `code`: it has come with the address. */
export function recoverSheet(session: Session, code = '') {
  const input = createElement('input', 'inp', {
    maxlength: MAX_INPUT,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    enterkeyhint: 'go',
    value: code,
  });
  const note = createElement('p', 'm-note', { role: 'status' });
  const submit = () => {
    if (input.value.trim()) session.recover(input.value);
  };
  const onsubmit = (event: Event) => {
    event.preventDefault();
    submit();
  };
  /** Somebody plays in this browser already. Only when its list is full, the account of the code takes their place. */
  const createNote = () => {
    const name = session.peek?.me?.name;
    if (!name) return [];
    if (hasRoomForPeople())
      return [createElement('p', 'replaces', {}, icon('friend'), t('account.staysToo', { name }))];
    return [
      createElement('p', 'replaces', {}, icon('alarm'), t('account.replaces', { name })),
      actionButton('key', 'account.keepOther', () => deviceSheet(session, () => recoverSheet(session, input.value))),
    ];
  };
  sheet(
    () => {
      for (const name of ['placeholder', 'aria-label']) input.setAttribute(name, t('account.code'));
      return [
        heading('account.enter'),
        paragraph('account.enterNote'),
        ...createNote(),
        createElement(
          'form',
          'm-form',
          { onsubmit },
          input,
          note,
          createElement('button', 'btn go', { type: 'submit' }, t('account.submit')),
        ),
        backButton(),
      ];
    },
    () => {
      session.onRecover = () => {};
    },
  );
  session.onRecover = (ok) => {
    note.className = `m-note${ok ? '' : ' err'}`;
    setText(note, t(ok ? 'account.done' : 'account.failed'));
    if (ok) setTimeout(() => closeSheet(), CLOSE_AFTER_MS);
  };
  // nobody plays in this browser yet: there is nothing to ask
  if (code && !session.token) submit();
  else focusOn(input);
}
