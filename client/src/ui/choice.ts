// Seçim kartları: biten işin ardından sıradaki iş, düzey atlayınca yeni yetenek. Oyunu durdurmaz.
// Klavyede 1-3, dokunmatikte dokunuş. İş seçenekleri süresi dolunca kapanır, yetenek seçilene kadar bekler.

import type { Risk } from '../../../shared/rules.ts';
import { jobName, type MessageKey, NO_LESSON, onLanguageChange, t, taskText } from '../i18n/index.ts';
import { RISK_KEYS } from '../i18n/keys.ts';
import { HEX, h, type IconName, icon, show, svg, text, touch } from './dom.ts';
import { DUTY_ICON } from './hud.ts';

export interface Offer {
  k: string;
  goal: number;
  job: string;
  zone?: number;
  risk?: 1 | 2 | 3;
  xp: number;
  e: number;
}
export const PERK: Record<string, [MessageKey, MessageKey, IconName]> = {
  wings: ['abilities.wings', 'abilities.wingsNote', 'wing'],
  sting: ['abilities.sting', 'abilities.stingNote', 'sting'],
  crop: ['abilities.crop', 'abilities.cropNote', 'drop'],
  warm: ['abilities.warm', 'abilities.warmNote', 'warm'],
  wise: ['abilities.wise', 'abilities.wiseNote', 'book'],
  armor: ['abilities.armor', 'abilities.armorNote', 'guard'],
  quick: ['abilities.quick', 'abilities.quickNote', 'dash'],
  thrift: ['abilities.thrift', 'abilities.thriftNote', 'bolt'],
  scout: ['abilities.scout', 'abilities.scoutNote', 'eye'],
  healer: ['abilities.healer', 'abilities.healerNote', 'heart'],
  swift: ['abilities.swift', 'abilities.swiftNote', 'sprint'],
};
/** Tehlike petekleri: 1 sakin, 2 riskli, 3 ölümcül. */
export const pips = (n: Risk) =>
  `<span class="pips r${n}" role="img" aria-label="${t(RISK_KEYS[n])}">${`<svg viewBox="0 0 52 60"><path d="${HEX}"/></svg>`.repeat(3)}</span>`;
export class Choice {
  root = h('section', 'choice', { 'aria-live': 'polite' });
  private head = h('h3');
  private sub = h('small');
  private bar = h('div', 'bar', {}, h('i'));
  private list = h('div', 'cl');
  private offers: Offer[] = [];
  private cur = -1;
  private left = 0;
  private all = 16;
  private perks: string[] = [];
  private n = 0;
  private mode: '' | 'offer' | 'perk' = '';
  onTake: (i: number) => void = () => {};
  onPick: (k: string) => void = () => {}; /** iş seçimi kapandı; same: şimdiki işte kalındı */
  onShut: (same: boolean) => void = () => {};
  onOpen: (kind: 'offer' | 'perk') => void = () => {};
  constructor() {
    this.root.append(h('div', 'ch', {}, this.head, this.sub), this.bar, this.list);
    show(this.root, false);
    onLanguageChange(() => this.draw());
  }
  get open() {
    return this.mode;
  }
  offer(l: Offer[], cur: number, sec: number) {
    this.offers = l;
    this.cur = cur;
    this.left = this.all = sec;
    this.next(true);
  }
  perk(l: string[], n: number) {
    this.perks = l;
    this.n = n;
    this.next();
  }
  /** Yetenek seçimi sunucuda işlendi. */
  picked() {
    this.perks = [];
    this.n = 0;
    this.next();
  }
  clear() {
    this.offers = [];
    this.perks = [];
    this.left = 0;
    this.mode = '';
    show(this.root, false);
  }
  /** Görev kendiliğinden değişti ya da bitti: eski seçenekler kalkar. */
  drop() {
    if (!this.offers.length) return;
    this.offers = [];
    this.next();
  }
  private next(fresh = false) {
    const m = this.offers.length ? 'offer' : this.perks.length ? 'perk' : '';
    if (m === this.mode && !fresh && m !== 'perk') return;
    const was = this.mode;
    this.mode = m;
    this.draw();
    if (m && (m !== was || fresh)) this.onOpen(m);
  }
  /** i. seçenek: klavye ya da dokunuş. */
  take(i: number): boolean {
    if (this.mode === 'offer') {
      if (i >= this.offers.length) return false;
      const same = i === this.cur;
      this.offers = [];
      if (!same) this.onTake(i);
      this.next();
      this.onShut(same);
      return true;
    }
    if (this.mode === 'perk') {
      const k = this.perks[i];
      if (!k) return false;
      this.perks = [];
      this.onPick(k);
      this.next();
      return true;
    }
    return false;
  }
  private card(i: number, ic: IconName, title: string, sub: string, tail: string, on: boolean) {
    const e = h('button', `cc${on ? ' on' : ''}`, { type: 'button', tabindex: -1, onclick: () => this.take(i) });
    const d = h('div', 'di');
    const b = h('div', 'cb', {}, h('b', '', {}, title), h('span', '', {}, sub));
    d.innerHTML = `<svg class="h" viewBox="0 0 52 60" aria-hidden="true"><path class="f" d="${HEX}"/></svg>${svg(ic)}`;
    e.append(d, b);
    const x = h('div', 'ce');
    x.innerHTML = tail;
    e.append(x);
    if (!touch()) e.append(h('kbd', '', {}, String(i + 1)));
    return e;
  }
  private draw() {
    show(this.root, !!this.mode);
    this.root.className = `choice ${this.mode}`;
    show(this.bar, this.mode === 'offer');
    if (this.mode === 'offer') {
      text(this.head, t('play.chooseTask'));
      text(this.sub, '');
      this.list.replaceChildren(
        ...this.offers.map((o, i) => {
          const now = i === this.cur;
          return this.card(
            i,
            DUTY_ICON[o.k] ?? 'come',
            taskText(o.k, NO_LESSON, o.zone).title,
            [
              now ? t('play.chooseTaskCurrent') : '',
              t('play.rewardEnergy', { n: o.e }),
              o.xp ? `+${o.xp} ${jobName(o.job)}` : '',
            ]
              .filter(Boolean)
              .join(' · '),
            pips(o.risk ?? 1),
            now,
          );
        }),
      );
    } else if (this.mode === 'perk') {
      text(this.head, t('play.chooseAbility'));
      text(this.sub, this.n > 1 ? t('play.choicesLeft', { n: this.n }) : '');
      this.list.replaceChildren(
        ...this.perks.map((k, i) => {
          const p = PERK[k] ?? PERK.wings!;
          return this.card(i, p[2], t(p[0]), t(p[1]), '', false);
        }),
      );
    } else this.list.replaceChildren();
  }
  update(dt: number) {
    if (this.mode !== 'offer') return;
    this.left -= dt;
    this.bar.style.setProperty('--v', Math.max(0, this.left / this.all).toFixed(3));
    if (this.left <= 0) {
      this.offers = [];
      this.next();
      this.onShut(true);
    }
  }
}
/** Sahip olunan yetenekler: küçük simge sırası. */
export const perkRow = (l: string[]) =>
  l
    .map((k) => PERK[k])
    .filter((p) => !!p)
    .map((p) => {
      const e = icon(p![2]);
      e.title = `${t(p![0])}: ${t(p![1])}`;
      return e;
    });
