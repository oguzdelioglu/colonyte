// The window that asks for how long, why, and whether the network is banned as well.
import { type AdminCommand, MAX_REASON_LENGTH } from '../../../shared/admin.ts';
import { createElement } from '../ui/dom.ts';
import { text } from './texts.ts';

const DURATIONS = [
  ['hour', 1],
  ['day', 24],
  ['week', 24 * 7],
  ['month', 24 * 30],
  ['forGood', 0],
] as const;
const USUAL_HOURS = 24;

export interface BanTarget {
  /** the connection, for somebody who is online */
  id?: number;
  /** the account, or '' */
  key: string;
  name: string;
  /** how many other connections come from the same network */
  others: number;
  /** whether the address is known; always so for somebody who is online */
  hasNetwork: boolean;
}

export function askForBan(target: BanTarget, onBan: (command: AdminCommand) => void) {
  const { id, key, name, others, hasNetwork } = target;
  const isOnline = id !== undefined;
  const hours = createElement(
    'select',
    '',
    { name: 'hours' },
    ...DURATIONS.map(([label, value]) =>
      createElement('option', '', { value, selected: value === USUAL_HOURS }, text(`ban.${label}`)),
    ),
  );
  // an innocent neighbour must not be banned by accident
  const network = createElement('input', '', {
    type: 'checkbox',
    name: 'network',
    checked: !key || (isOnline && others === 0),
    disabled: !key,
  });
  const reason = createElement('input', '', { type: 'text', name: 'reason', maxlength: MAX_REASON_LENGTH });
  const networkNote = key ? text('ban.networkNote') : text('ban.networkOnly');
  const networkField = createElement(
    'div',
    'field',
    {},
    createElement('label', 'check', {}, network, text('ban.network')),
    createElement('small', '', {}, networkNote),
    others > 0 ? createElement('small', 'warn', {}, text('ban.networkShared', { n: others })) : null,
  );
  const cancel = createElement('button', '', { type: 'button', onclick: () => dialog.close() }, text('ban.cancel'));
  const form = createElement(
    'form',
    '',
    { method: 'dialog' },
    createElement('h2', '', {}, text('ban.title', { name: name || text('ban.visitor') })),
    createElement('label', 'field', {}, text('ban.duration'), hours),
    hasNetwork ? networkField : null,
    createElement(
      'label',
      'field',
      {},
      text('ban.reason'),
      reason,
      createElement('small', '', {}, text('ban.reasonNote')),
    ),
    createElement(
      'div',
      'buttons',
      {},
      cancel,
      createElement('button', 'danger', { type: 'submit' }, text('ban.confirm')),
    ),
  );
  const dialog = createElement('dialog', 'ban', { onclose: () => dialog.remove() }, form);
  form.addEventListener('submit', () => {
    const who = isOnline ? { id } : { key };
    onBan({
      t: 'ban',
      ...who,
      network: hasNetwork && network.checked,
      hours: Number(hours.value),
      reason: reason.value,
    });
  });
  document.body.append(dialog);
  dialog.showModal();
}
