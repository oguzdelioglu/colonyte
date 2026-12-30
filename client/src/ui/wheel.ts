// Feromon çarkı: altı hazır koku iletisi. Masaüstünde T basılı tutulur, fareyle seçilir, bırakınca salınır.
import { h, icon } from './dom.ts';
import { t } from '../i18n/index.ts';
import { SIG } from './hud.ts';

const KEYS = ['1', '2', '3', '4', '5', '6'];
export class Wheel {
  private root: HTMLElement | null = null;
  private items: HTMLButtonElement[] = [];
  private x = 0;
  private y = 0;
  private sel = -1;
  private send: (k: number) => void;
  private at = -9;
  onOpen: (open: boolean) => void = () => {};
  constructor(send: (k: number) => void) {
    this.send = send;
  }
  get open() {
    return this.root !== null;
  }
  show(touch: boolean) {
    if (this.root) return;
    this.x = this.y = 0;
    this.sel = -1;
    const R = Math.min(150, innerHeight * 0.29, innerWidth * 0.33);
    this.items = SIG.map(([k, ic], i) => {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2,
        b = h(
          'button',
          '',
          {
            type: 'button',
            tabindex: -1,
            style: `transform:translate(${(Math.cos(a) * R).toFixed(1)}px,${(Math.sin(a) * R).toFixed(1)}px)`,
            onclick: () => {
              this.fire(i);
              this.hide();
            },
          },
          icon(ic),
          h('span', '', {}, t(k)),
          touch ? null : h('small', '', {}, KEYS[i]!),
        );
      return b;
    });
    this.root = h(
      'div',
      'wheel',
      {
        onpointerdown: (e: Event) => {
          if (e.target === this.root) this.hide();
        },
      },
      ...this.items,
    );
    this.root.style.pointerEvents = touch ? 'auto' : 'none';
    document.body.append(this.root);
    this.onOpen(true);
  }
  /** Fare hareketi sanal imleci iter; yönü seçimi belirler. */
  move(dx: number, dy: number) {
    this.x += dx;
    this.y += dy;
    const l = Math.hypot(this.x, this.y),
      m = 70;
    if (l > m) {
      this.x *= m / l;
      this.y *= m / l;
    }
    this.pick(l < 24 ? -1 : (Math.round((Math.atan2(this.y, this.x) + Math.PI / 2) / (Math.PI / 3)) + 6) % 6);
  }
  private pick(i: number) {
    if (i === this.sel) return;
    this.sel = i;
    this.items.forEach((b, k) => b.classList.toggle('on', k === i));
  }
  fire(k: number) {
    if (performance.now() - this.at < 1250) return;
    this.at = performance.now();
    this.send(k);
  }
  /** Bırakılınca seçili ileti gider. */
  release() {
    if (!this.root) return;
    if (this.sel >= 0) this.fire(this.sel);
    this.hide();
  }
  hide() {
    if (!this.root) return;
    this.root.remove();
    this.root = null;
    this.onOpen(false);
  }
}
