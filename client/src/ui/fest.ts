// Duyuru sahnesi: biten görev, yeni görev, acil görev, ilk kez görülen düşman, yeni ustalık düzeyi.
// Sırayla gösterilir, üst üste binmez. Yeni görev küçülerek görev kartına uçar: göz nereye bakacağını öğrenir.
import { HEX, h, type IconName, svg } from './dom.ts';
import { calm } from './store.ts';

export type FestKind = 'done' | 'duty' | 'urgent' | 'enemy' | 'level' | 'event';
export interface Fest {
  kind: FestKind;
  small: string;
  title: string /** hazır HTML (tuş kutuları için) */;
  sub: string;
  icon: IconName;
  sec: number /** kapanırken uçacağı yer */;
  to?: () => DOMRect | null;
}
const HUES = ['#f5b335', '#ffd76a', '#fff4d9', '#c97a12', '#b9d66b'];
export class FestStage {
  root = h('div', 'fests', { role: 'status', 'aria-live': 'polite' });
  private q: Fest[] = [];
  private cur: Fest | null = null;
  private el: HTMLElement | null = null;
  private t = 0; /** tehlike anı: yalnız acil görev ve düşman tanıtımı gösterilir, ötekiler bekler */
  hold = false; /** sahnede bir duyuru var ya da yok */
  onBusy: (on: boolean) => void = () => {}; /** duyuru görünürken */
  onShow: (f: Fest) => void = () => {};
  get busy() {
    return this.cur !== null;
  }
  push(f: Fest) {
    this.q = this.q.filter((x) => x.kind !== f.kind && !(f.kind === 'urgent' && x.kind === 'duty')); // aynı türden bekleyenin yerini yenisi alır
    if (f.kind === 'urgent') {
      this.q.unshift(f);
      this.t = Math.min(this.t, 0.05);
    } else this.q.push(f);
    if (this.q.length > 3) this.q.shift();
    if (this.q.length > 1) this.t = Math.min(this.t, 0.9);
  }
  clear() {
    this.q = [];
    this.cur = null;
    this.root.replaceChildren();
    this.el = null;
    this.onBusy(false);
  }
  private open(f: Fest) {
    const e = (this.el = h('div', `fest f-${f.kind}`));
    const big = f.kind === 'done' || f.kind === 'level' || (f.kind === 'event' && f.icon === 'star');
    e.innerHTML = `<div class="fh"><svg class="h" viewBox="0 0 52 60" aria-hidden="true"><path class="g" d="${HEX}"/><path class="f" d="${HEX}"/>${f.kind === 'done' ? '<path class="ck" pathLength="1" d="M15.500 31 23 38.500 37 22.500"/>' : ''}</svg>${f.kind === 'done' ? '' : svg(f.icon)}</div><div class="ft"><small></small><h2></h2><p>${f.sub}</p></div>`;
    e.querySelector('small')!.textContent = f.small;
    e.querySelector('h2')!.textContent = f.title;
    if (big && !calm())
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
        const d = 70 + Math.random() * 90;
        e.firstElementChild!.append(
          h('i', 'cf', {
            style: `--x:${(Math.cos(a) * d * 1.35).toFixed(0)}px;--y:${(Math.sin(a) * d - 26).toFixed(0)}px;--r:${Math.round(Math.random() * 540 - 270)}deg;--s:${(7 + Math.random() * 8).toFixed(1)}px;--k:${HUES[i % HUES.length]};--l:${(0.8 + Math.random() * 0.6).toFixed(2)}s`,
          }),
        );
      }
    this.root.replaceChildren(e);
    this.cur = f;
    this.t = f.sec;
    this.onBusy(true);
    this.onShow(f);
  }
  private shut() {
    const e = this.el;
    const f = this.cur;
    this.cur = null;
    this.el = null;
    if (!e || !f) return;
    const to = f.to?.();
    if (to && !calm()) {
      const r = e.getBoundingClientRect();
      const k = Math.max(0.2, Math.min(1, to.width / Math.max(1, r.width)));
      e.animate(
        [
          { transform: 'none', opacity: 1 },
          {
            transform: `translate(${to.left + to.width / 2 - r.left - r.width / 2}px,${to.top + to.height / 2 - r.top - r.height / 2}px) scale(${k * 0.72})`,
            opacity: 0.1,
          },
        ],
        { duration: 460, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' },
      ).finished.then(
        () => e.remove(),
        () => e.remove(),
      );
    } else {
      e.classList.add('bye');
      setTimeout(() => e.remove(), 360);
    }
    if (this.next() < 0) this.onBusy(false);
  }
  private next() {
    return this.q.findIndex((f) => !this.hold || f.kind === 'urgent' || f.kind === 'enemy');
  }
  update(dt: number) {
    if (this.cur) {
      if (this.hold && this.cur.kind !== 'urgent' && this.cur.kind !== 'enemy') this.t = Math.min(this.t, 0.05);
      if ((this.t -= dt) <= 0) this.shut();
      return;
    }
    const i = this.next();
    if (i >= 0) this.open(this.q.splice(i, 1)[0]!);
  }
}
