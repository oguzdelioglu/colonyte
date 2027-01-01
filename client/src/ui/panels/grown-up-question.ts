// The question that only grown-ups can answer, see grown-ups.ts.
import { t } from '../../i18n/index.ts';
import { createElement } from '../dom.ts';
import type { Sum } from './grown-ups.ts';

/** isWrong: the last answer was wrong, and this is another sum. */
export const createQuestion = ({ a, b, answers }: Sum, isWrong: boolean, onAnswer: (value: number) => void) =>
  createElement(
    'div',
    'set wide ask-adult',
    { role: 'group' },
    createElement(
      'span',
      '',
      {},
      t('people.question', { a, b }),
      isWrong ? createElement('small', 'err', { role: 'status' }, t('people.wrong')) : null,
    ),
    createElement(
      'div',
      'seg',
      {},
      ...answers.map((value) =>
        createElement('button', '', { type: 'button', onclick: () => onAnswer(value) }, String(value)),
      ),
    ),
  );
