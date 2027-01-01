// The window that deletes the account for good. It says what goes before it asks. What is deleted: server/game/erase.ts.
import type { Session } from '../../game/session.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement } from '../dom.ts';
import { isChild } from '../people.ts';
import { createQuestion } from './grown-up-question.ts';
import { createSum } from './grown-ups.ts';
import { backButton, carefulButton, heading, type OpenSheet, paragraph, rebuildSheet, sheet } from './sheet.ts';

const LOSSES: readonly MessageKey[] = ['account.eraseLives', 'account.eraseOthers', 'account.eraseTraces'];

export function eraseSheet(session: Session, onClose: () => void) {
  /** A child does not delete the account alone. */
  let sum = isChild() ? createSum() : null;
  let isWrong = false;

  const answer = (value: number) => {
    isWrong = value !== sum?.result;
    sum = isWrong ? createSum() : null;
    rebuildSheet(opened);
  };
  // the page hears that the account is gone, and goes back to the start screen (see Session.loseAccount)
  const erase = () => session.manageAccount('delete');

  const opened: OpenSheet = sheet(
    () => [
      heading('account.eraseTitle'),
      createElement('p', '', {}, t('account.eraseWho', { name: session.name || t('people.newPlayer') })),
      createElement('ul', 'losses', {}, ...LOSSES.map((loss) => createElement('li', '', {}, t(loss)))),
      paragraph('account.eraseFinal'),
      sum
        ? createQuestion(sum, isWrong, answer)
        : carefulButton('account.eraseNow', 'account.eraseSure', erase, 'btn danger'),
      backButton(),
    ],
    onClose,
    { className: 'erase-window' },
  );
}
