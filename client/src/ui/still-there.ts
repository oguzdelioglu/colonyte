// The question to a player who has not moved for a while. It lies above everything else, also above other windows, and
// whatever the player does is an answer (see main/attendance.ts).
import { hasKeyboard } from '../game/seat.ts';
import { t } from '../i18n/index.ts';
import { createElement, HEXAGON_PATH, hexSvg, setText } from './dom.ts';
import { openDialog } from './focus.ts';

const HORNET = 1;
/** Length of the animation that closes it. Until then it catches the rest of the press. */
const CLOSE_MS = 220;
const UPDATE_MS = 200;
/** From here on the countdown is red, in seconds. */
const LAST_SECONDS = 10;

export class StillThere {
  /** Called for every second that is left. */
  onCount: (seconds: number) => void = () => {};
  private dialog: HTMLDialogElement | null = null;
  private timer = 0;

  get isOpen() {
    return this.dialog !== null;
  }

  /** `kind`: 0 for a bee, 1 for a hornet. */
  ask(seconds: number, kind: number) {
    this.close();
    const number = createElement('span', '', { role: 'timer' });
    const countdown = createElement('div', 'count');
    countdown.innerHTML = hexSvg(
      `<path class="a" d="${HEXAGON_PATH}"/><path class="p" pathLength="1" d="${HEXAGON_PATH}"/>`,
    );
    countdown.append(number);
    const dialog = createElement(
      'dialog',
      'modal still-there',
      // every key is an answer, so no button needs the focus
      { 'aria-labelledby': 'still-title', autofocus: hasKeyboard() },
      createElement(
        'div',
        'still-box',
        {},
        countdown,
        createElement('h2', '', { id: 'still-title' }, t('away.question')),
        createElement('p', 'on-keys', {}, t('away.answerKeys')),
        createElement('p', 'on-touch', {}, t('away.answerTouch')),
        createElement('p', 'on-pad', {}, t('away.answerPad')),
        createElement('p', 'note', {}, t(kind === HORNET ? 'away.hornetWillRest' : 'away.beeWillRest')),
        createElement('button', 'btn go', { type: 'button' }, t('away.answer')),
      ),
    );
    // the key itself is the answer, Esc must not close the window behind it as well
    dialog.addEventListener('cancel', (event) => event.preventDefault());
    this.dialog = dialog;
    document.body.append(dialog);
    openDialog(dialog);
    this.startCounting(seconds, dialog, countdown, number);
  }

  private startCounting(total: number, dialog: HTMLElement, countdown: HTMLElement, number: HTMLElement) {
    const endsAt = performance.now() + total * 1000;
    let shown = -1;
    const update = () => {
      const left = Math.max(0, (endsAt - performance.now()) / 1000);
      const seconds = Math.ceil(left);
      countdown.style.setProperty('--v', (left / total).toFixed(3));
      if (seconds === shown) return;
      shown = seconds;
      setText(number, String(seconds));
      dialog.classList.toggle('last', seconds <= LAST_SECONDS);
      this.onCount(seconds);
    };
    update();
    this.timer = window.setInterval(update, UPDATE_MS);
  }

  close() {
    const { dialog } = this;
    if (!dialog) return;
    this.dialog = null;
    clearInterval(this.timer);
    dialog.classList.add('out');
    setTimeout(() => {
      dialog.close();
      dialog.remove();
    }, CLOSE_MS);
  }
}
