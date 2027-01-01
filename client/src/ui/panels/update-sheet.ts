// The window of an app that is too old for the server. Only its store can bring the new version.
import { t } from '../../i18n/index.ts';
import { shell } from '../../platform/shell.ts';
import { createElement, icon } from '../dom.ts';
import { backButton, heading, paragraph, sheet } from './sheet.ts';

export function updateSheet(onClose: () => void = () => {}) {
  const openStore = () => shell?.openStore();
  sheet(
    () => [
      createElement('div', 'rest-mark', { 'aria-hidden': 'true' }, icon('flower')),
      heading('app.updateTitle'),
      paragraph('app.updateText'),
      createElement('button', 'btn go', { type: 'button', onclick: openStore }, t('app.update')),
      backButton(),
    ],
    onClose,
    { className: 'rest' },
  );
}
