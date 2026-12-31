// Entrance of the admin page: the sign-in, and behind it the panel.
import { MIN_PASSWORD_LENGTH } from '../../shared/admin.ts';
import { createLogo } from './admin/card.ts';
import { hasSession, logIn } from './admin/connection.ts';
import { createLanguageButton, Panel } from './admin/panel.ts';
import { text } from './admin/texts.ts';
import { language, onLanguageChange } from './i18n/index.ts';
import { createElement, setText } from './ui/dom.ts';

const root = document.getElementById('admin')!;
let panel: Panel | null = null;

function showPanel() {
  panel?.close();
  panel = new Panel();
  panel.onEnd = () => showLogin();
  root.replaceChildren(panel.root);
}

function showLogin(isClosed = false) {
  panel?.close();
  panel = null;
  document.title = 'COLONYTE Admin';
  const password = createElement('input', '', {
    type: 'password',
    name: 'password',
    autocomplete: 'current-password',
    required: true,
  });
  const note = createElement('p', 'note', { role: 'alert' });
  if (isClosed) note.textContent = text('login.off', { n: MIN_PASSWORD_LENGTH });
  const enter = createElement('button', 'main', { type: 'submit', disabled: isClosed }, text('login.enter'));
  const form = createElement(
    'form',
    'login card',
    {},
    createLogo(),
    createElement('h1', '', {}, text('login.title')),
    createElement('label', 'field', {}, text('login.password'), password),
    enter,
    note,
    createLanguageButton(),
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    enter.disabled = true;
    const result = await logIn(password.value);
    enter.disabled = false;
    if (result === 'ok') showPanel();
    else setText(note, text(`login.${result}`, { n: MIN_PASSWORD_LENGTH }));
  });
  root.replaceChildren(form);
  password.focus();
}

async function start() {
  document.documentElement.lang = language();
  const isOpen = await hasSession().catch(() => false);
  if (isOpen) showPanel();
  else showLogin(isOpen === null);
}
onLanguageChange(() => void start());
void start();
