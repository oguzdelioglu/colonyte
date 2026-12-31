// The bonus of this flight: how many different flowers, and what they are worth once the load is home.
import { HAUL_FROM } from '../../../../shared/haul.ts';
import { t } from '../../i18n/index.ts';
import { createElement, flash, icon, setText, setVisible } from '../dom.ts';

export class HaulChip {
  readonly root = createElement('div', 'haul');
  private readonly count = createElement('b');
  private readonly bonus = createElement('span');
  private flowers = 0;
  private points = 0;

  constructor() {
    this.root.append(icon('flower'), this.count, this.bonus);
    setVisible(this.root, false);
  }

  show(flowers: number, points: number) {
    const isPaid = flowers >= HAUL_FROM;
    setVisible(this.root, flowers > 0);
    setText(this.count, isPaid ? String(flowers) : `${flowers}/${HAUL_FROM}`);
    setText(this.bonus, isPaid ? t('play.rewardPoints', { n: points }) : '');
    this.root.classList.toggle('paid', isPaid);
    if (flowers > this.flowers) flash(this.root);
    this.flowers = flowers;
    this.points = points;
  }

  /** Writes the text again, after a change of the language. */
  rebuild() {
    this.show(this.flowers, this.points);
  }
}
