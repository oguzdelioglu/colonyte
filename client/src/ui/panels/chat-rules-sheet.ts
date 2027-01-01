// The window before the first message: the year of birth, the rules of the chat, and a yes to them. Only the age group
// leaves the page, see shared/chat-rules.ts. An app asks the device first, and then nobody has to type a year.
import { type AgeGroup, groupOf, groupOfBirth } from '../../../../shared/chat-rules.ts';
import type { Chat } from '../../game/chat.ts';
import { CHAT_RULES } from '../../i18n/chat-rules.ts';
import { languageInfo, type MessageKey, t } from '../../i18n/index.ts';
import { shell } from '../../platform/shell.ts';
import { createElement, setText, setVisible } from '../dom.ts';
import { focusOn } from '../focus.ts';
import { pageLink } from '../page-link.ts';
import { chatOpensAt } from '../people.ts';
import { choiceRow, settingLabel, subheading } from './setting-rows.ts';
import { backButton, closeSheet, heading, type OpenSheet, rebuildSheet, sheet } from './sheet.ts';

/** Nobody who plays was born earlier. */
const OLDEST = 120;
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** "Jan", "Şub" and so on. */
const monthName = (month: number) =>
  new Intl.DateTimeFormat(languageInfo().locale, { month: 'short' }).format(new Date(2000, month - 1, 1));

/** The age group from the account of the device, or null when nobody knows it there. */
async function askDevice(gate: AgeGroup): Promise<AgeGroup | null> {
  try {
    const age = await shell?.age?.(gate);
    return typeof age === 'number' ? groupOf(age) : null;
  } catch {
    return null;
  }
}

/** onOpen: the chat is open from now on. onClose: the window has closed, whatever the answer was. */
export function chatRulesSheet(chat: Chat, onOpen: () => void, onClose: () => void) {
  const today = new Date();
  let typed = '';
  let month: number | undefined;
  let error: MessageKey | null = null;
  /** From the device. It counts more than what somebody would type. */
  let known: AgeGroup | null = null;

  /** The year in the field, or null when it cannot be one. */
  const readYear = () => {
    const year = /^\d{4}$/.test(typed) ? Number(typed) : 0;
    return year <= today.getFullYear() && year > today.getFullYear() - OLDEST ? year : null;
  };
  const needsMonth = () => {
    const year = readYear();
    return year !== null && groupOfBirth(today, year) === null;
  };

  /** The rules with the button that accepts them. above: what the player has to answer first. */
  const createRules = (onAccept: () => void, ...above: HTMLElement[]): HTMLElement[] => {
    const onsubmit = (event: Event) => {
      event.preventDefault();
      onAccept();
    };
    return [
      heading('chat.rulesFirst'),
      createElement(
        'form',
        'birth',
        { onsubmit },
        ...above,
        subheading('chat.rulesTitle'),
        createElement('ul', 'chat-rules', {}, ...CHAT_RULES.map((rule) => createElement('li', '', {}, t(rule)))),
        createElement('button', 'btn go', { type: 'submit' }, t('chat.rulesAccept')),
      ),
      createElement('p', 'pages', {}, pageLink('terms'), pageLink('privacy')),
      backButton(),
    ];
  };

  function createQuestion(): HTMLElement[] {
    const monthRow = choiceRow(
      'chat.birthMonth',
      month ?? 0,
      MONTHS.map((number) => [number, monthName(number)]),
      (chosen) => {
        month = chosen;
        show(null);
      },
    );
    monthRow.classList.add('months');
    const note = createElement('p', 'm-note err', { role: 'status' });
    const show = (next: MessageKey | null) => {
      error = next;
      setText(note, error ? t(error) : '');
      setVisible(note, !!error);
      setVisible(monthRow, needsMonth());
    };
    const input = createElement('input', 'inp', {
      type: 'text',
      inputmode: 'numeric',
      maxlength: 4,
      autocomplete: 'off',
      enterkeyhint: 'done',
      value: typed,
      placeholder: '····',
      'aria-label': t('chat.birthYear'),
      'data-key': 'year',
      'data-pad': 'first',
    });
    input.addEventListener('input', () => {
      typed = input.value.trim();
      show(null);
    });
    const accept = () => {
      const year = readYear();
      const group: AgeGroup | null = year === null ? null : groupOfBirth(today, year, needsMonth() ? month : undefined);
      if (group !== null) {
        chat.acceptRules(group);
        return;
      }
      show(year === null ? 'chat.birthYearWrong' : 'chat.birthMonthMissing');
      if (year === null) focusOn(input);
    };
    show(error);
    const year = createElement('label', 'set', {}, settingLabel('chat.birthYear', 'chat.birthYearNote'), input);
    return createRules(accept, year, monthRow, note);
  }

  const createRefusal = () => [
    heading('chat.closedTitle'),
    createElement('p', '', {}, t('chat.closed', { n: chatOpensAt() })),
    backButton(),
  ];

  const build = () => {
    if (chat.gate === 'closed') return createRefusal();
    const age = known;
    if (age === null) return createQuestion();
    return createRules(() => chat.acceptRules(age), createElement('p', 'm-note', {}, t('chat.ageKnown')));
  };
  const opened: OpenSheet = sheet(build, onClose, { className: 'rules-window' });
  void askDevice(chat.opensAt).then((age) => {
    if (age === null || !opened.dialog.isConnected) return;
    known = age;
    rebuildSheet(opened);
  });
  chat.onGate = () => {
    if (!opened.dialog.isConnected) return;
    if (chat.gate !== 'open') {
      rebuildSheet(opened);
      return;
    }
    closeSheet();
    onOpen();
  };
}
