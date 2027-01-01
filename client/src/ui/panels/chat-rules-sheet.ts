// The window before the first message: the year of birth, the rules of the chat, and a yes to them. Only the age group
// leaves the page, see shared/chat-rules.ts.
import { type AgeGroup, groupOfBirth } from '../../../../shared/chat-rules.ts';
import type { Chat } from '../../game/chat.ts';
import { CHAT_RULES } from '../../i18n/chat-rules.ts';
import { languageInfo, type MessageKey, t } from '../../i18n/index.ts';
import { createElement, setText, setVisible } from '../dom.ts';
import { focusOn } from '../focus.ts';
import { chatOpensAt } from '../people.ts';
import { pageLink } from './account-rows.ts';
import { choiceRow, settingLabel, subheading } from './setting-rows.ts';
import { backButton, closeSheet, heading, type OpenSheet, rebuildSheet, sheet } from './sheet.ts';

/** Nobody who plays was born earlier. */
const OLDEST = 120;
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** "Jan", "Şub" and so on. */
const monthName = (month: number) =>
  new Intl.DateTimeFormat(languageInfo().locale, { month: 'short' }).format(new Date(2000, month - 1, 1));

/** onOpen: the chat is open from now on. onClose: the window has closed, whatever the answer was. */
export function chatRulesSheet(chat: Chat, onOpen: () => void, onClose: () => void) {
  const today = new Date();
  let typed = '';
  let month: number | undefined;
  let error: MessageKey | null = null;

  /** The year in the field, or null when it cannot be one. */
  const readYear = () => {
    const year = /^\d{4}$/.test(typed) ? Number(typed) : 0;
    return year <= today.getFullYear() && year > today.getFullYear() - OLDEST ? year : null;
  };
  const needsMonth = () => {
    const year = readYear();
    return year !== null && groupOfBirth(today, year) === null;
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
    const onsubmit = (event: Event) => {
      event.preventDefault();
      accept();
    };
    show(error);
    return [
      heading('chat.rulesFirst'),
      createElement(
        'form',
        'birth',
        { onsubmit },
        createElement('label', 'set', {}, settingLabel('chat.birthYear', 'chat.birthYearNote'), input),
        monthRow,
        note,
        subheading('chat.rulesTitle'),
        createElement('ul', 'chat-rules', {}, ...CHAT_RULES.map((rule) => createElement('li', '', {}, t(rule)))),
        createElement('button', 'btn go', { type: 'submit' }, t('chat.rulesAccept')),
      ),
      createElement('p', 'pages', {}, pageLink('terms', 'account.terms'), pageLink('privacy', 'account.privacy')),
      backButton(),
    ];
  }

  const createRefusal = () => [
    heading('chat.closedTitle'),
    createElement('p', '', {}, t('chat.closed', { n: chatOpensAt() })),
    backButton(),
  ];

  const opened: OpenSheet = sheet(() => (chat.gate === 'closed' ? createRefusal() : createQuestion()), onClose, {
    className: 'rules-window',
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
