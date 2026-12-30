// Düşman göstergeleri: uzaktan seçilen işaret, uzaklık, can çubuğu, kadraj dışındakiler için kenar oku, peşindekinin yönünden vuran kızıl ışık.
// Vuruşların sayıları da burada uçar.
import { bearing } from '../../../shared/seasons.ts';
import { clamp } from '../engine/math.ts';
import type { GameClient } from '../game/game.ts';
import type { Threat, ThreatKind } from '../game/threat.ts';
import { distance, type MessageKey, t } from '../i18n/index.ts';
import { HEX, h, type IconName, show, svg, text } from './dom.ts';
import { type Area, place } from './place.ts';
import { settings } from './store.ts';

export const FOE: Record<ThreatKind, [IconName, MessageKey, number]> = {
  hornet: ['hornet', 'creatures.hornet', 2.2],
  spider: ['web', 'creatures.spider', 1.6],
  frog: ['frog', 'creatures.frog', 5],
  bird: ['bird', 'creatures.bird', 5],
  web: ['web', 'creatures.web', 3],
  bee: ['sting', 'creatures.bee', 1.1],
  queen: ['queen', 'creatures.queen', 1.4],
  crab: ['crab', 'creatures.crab', 1.2],
  mantis: ['mantis', 'creatures.mantis', 3.4],
  dragonfly: ['dragonfly', 'creatures.dragonfly', 2.4],
  lizard: ['lizard', 'creatures.lizard', 3.2],
  moth: ['moth', 'creatures.moth', 1],
  ant: ['ant', 'creatures.ant', 0.9],
  grub: ['grub', 'creatures.grub', 1.1],
};
const BIG = new Set<ThreatKind>(['hornet', 'bird', 'mantis', 'lizard', 'dragonfly']);
interface Pin {
  el: HTMLElement;
  l: HTMLElement;
  far: HTMLElement;
  hb: HTMLElement;
  ar: HTMLElement;
  cls: string;
  seen: boolean;
}
interface Num {
  el: HTMLElement;
  x: number;
  y: number;
  z: number;
  t: number;
  dx: number;
}
export class FoeMarks {
  root = h('div', 'foes');
  private g: GameClient;
  private pins = new Map<number, Pin>();
  private nums: Num[] = [];
  private peril = h('i', 'peril'); /** son vurulan ve kalan canı: ağdaki değer gelene kadar */
  private last = { id: 0, hp: 1, at: -9 };
  private t = 0;
  constructor(g: GameClient) {
    this.g = g;
    this.root.append(this.peril);
  }
  clear() {
    for (const p of this.pins.values()) p.el.remove();
    this.pins.clear();
    for (const n of this.nums) n.el.remove();
    this.nums = [];
    this.peril.style.opacity = '0';
  }
  hit(id: number, d: number, hp: number | undefined, end: boolean, crit = false) {
    const s = this.g.seen(id);
    if (hp !== undefined) this.last = { id, hp: hp / 100, at: this.t };
    if (s) this.num(`${d}`, s.x, s.y + 0.8, s.z, crit ? 'crit' : end ? 'kill' : '');
  }
  num(m: string, x: number, y: number, z: number, cls = '') {
    if (!settings.nums) return;
    const el = h('b', `num ${cls}`, {}, m);
    this.root.append(el);
    this.nums.push({ el, x, y, z, t: 0, dx: (Math.random() - 0.5) * 40 });
    if (this.nums.length > 12) this.nums.shift()!.el.remove();
  }
  private pin(id: number, q: Threat): Pin {
    let p = this.pins.get(id);
    if (!p) {
      const l = h('span', 'l sh');
      const far = h('span', 'fa sh');
      const hb = h('div', 'hb', {}, h('i'));
      const ar = h('i', 'ar');
      const d = h('div', 'd');
      d.innerHTML = `<svg class="h" viewBox="0 0 52 60" aria-hidden="true"><path class="f" d="${HEX}"/></svg>${svg(FOE[q.kind][0])}`;
      d.append(ar);
      p = { el: h('div', '', {}, h('div', '', {}, l, hb, d, far)), l, far, hb, ar, cls: '', seen: false };
      this.pins.set(id, p);
      this.root.append(p.el);
    }
    p.seen = true;
    return p;
  }
  update(dt: number, a: Area, hide: boolean) {
    this.t += dt;
    const g = this.g;
    const v = g.pred.view;
    const T = g.threats;
    const foe = g.assist.foe;
    for (const p of this.pins.values()) p.seen = false;
    let hornets = 0;
    let small = 0;
    let bees = 0;
    if (!hide)
      for (const q of T.list) {
        const lock = q.id === foe?.id;
        const big = BIG.has(q.kind);
        const near = q.id === T.aim?.id;
        if (q.kind === 'bee' ? ++bees > 5 && !lock : big ? ++hornets > 5 && !q.hot : ++small > 3 && !q.hot) continue;
        if (q.kind === 'bird' && !q.hot && q.d > 260) continue;
        if (q.kind === 'frog' && !q.hot && q.d > 90) continue;
        const w = place(
          g,
          a,
          q.x,
          q.y + FOE[q.kind][2],
          q.z,
          near || q.hot || lock || (q.kind === 'hornet' && q.d < 170) || q.id === g.guide.step?.who,
        );
        if (!w) continue;
        const p = this.pin(q.id, q);
        const hp = this.last.id === q.id && this.t - this.last.at < 1.2 ? this.last.hp : q.hp;
        const wide = q.hot || lock || q.d < 60;
        const bar = hp >= 0 && (lock || hp < 0.995) && w.ang === null && q.d < 60;
        const cls = `th ${q.kind}${near ? ' aim' : ''}${q.meek ? ' meek' : ''}${q.hot ? ' hot' : ''}${lock ? ' lock' : ''}${wide ? '' : ' far'}`;
        if (p.cls !== cls) {
          p.cls = cls;
          p.el.className = cls;
        }
        p.el.style.transform = `translate(${w.x.toFixed(1)}px,${w.y.toFixed(1)}px)`;
        show(p.ar, w.ang !== null);
        if (w.ang !== null) p.ar.style.transform = `rotate(${w.ang}rad)`;
        show(p.hb, bar);
        if (bar) p.hb.style.setProperty('--v', clamp(hp).toFixed(3));
        const name = near
          ? t('creatures.stalking')
          : q.hot && q.kind !== 'crab' && q.kind !== 'ant' && !q.meek
            ? t('creatures.hunting')
            : q.bot || !q.name
              ? t(FOE[q.kind][1])
              : q.name;
        text(p.l, name);
        show(p.l, wide && (q.kind !== 'bee' || lock));
        text(p.far, q.d > 3 ? distance(q.d) : '');
        show(p.far, q.kind !== 'bee' || lock);
      }
    for (const [id, p] of this.pins)
      if (!p.seen) {
        p.el.remove();
        this.pins.delete(id);
      }
    // peşindekinin geldiği yönden ekranın kenarı kızarır
    const W = hide ? null : T.worst;
    const k = W
      ? (() => {
          const n = clamp(1 - W.d / (W.hot ? 300 : 120));
          return n * (W.hot ? 0.9 : 0.42) * (W.hot ? 0.78 + 0.22 * Math.sin(this.t * 9) : 1);
        })()
      : 0;
    if (W && k > 0.01) {
      const b = bearing(W.x - v.x, W.z - v.z) + g.input.yaw;
      this.peril.style.transform = `translate(${(a.w / 2 + Math.sin(b) * a.w * 0.54).toFixed(0)}px,${(a.h / 2 - Math.cos(b) * a.h * 0.56).toFixed(0)}px)`;
    }
    this.peril.style.opacity = k.toFixed(3);
    let j = 0;
    for (const n of this.nums) {
      n.t += dt;
      if (n.t > 0.95) {
        n.el.remove();
        continue;
      }
      const q = g.project(n.x, n.y, n.z);
      const u = n.t / 0.95;
      if (q) {
        n.el.style.transform = `translate(${(q[0] + n.dx * u).toFixed(1)}px,${(q[1] - 14 - 62 * (1 - (1 - u) ** 2)).toFixed(1)}px) scale(${(u < 0.14 ? 0.5 + u * 5 : 1.2 - 0.25 * u).toFixed(3)})`;
        n.el.style.opacity = clamp((1 - u) * 2.6).toFixed(2);
      } else n.el.style.opacity = '0';
      this.nums[j++] = n;
    }
    this.nums.length = j;
  }
}
