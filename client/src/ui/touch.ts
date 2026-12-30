// Dokunmatik düğmeler: sağ altta petek dizilişi. Bağlam dışı düğmeler gizlenir, küçük ekran boğulmaz.

import { Mode } from '../../../shared/actions.ts';
import { Btn, Kind } from '../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';
import type { Input } from '../game/input.ts';
import { type MessageKey, t } from '../i18n/index.ts';
import { HEX, h, type IconName, show, svg } from './dom.ts';
import { onSettings, settings } from './store.ts';

interface Def {
  k: string;
  ic: IconName;
  bit: number /** petek konumu: sağdan sütun, alttan satır */;
  x: number;
  y: number;
  label: MessageKey;
}
const DEFS: Def[] = [
  { k: 'down', ic: 'down', bit: Btn.down, x: 0, y: 0, label: 'controls.down' },
  { k: 'use', ic: 'use', bit: Btn.use, x: 1, y: 0, label: 'controls.use' },
  { k: 'up', ic: 'up', bit: Btn.up, x: 0.5, y: 1, label: 'controls.up' },
  { k: 'sprint', ic: 'sprint', bit: Btn.sprint, x: 0, y: 2, label: 'controls.sprint' },
  { k: 'attack', ic: 'sting', bit: Btn.attack, x: 1.5, y: 1, label: 'controls.attack' },
  { k: 'guard', ic: 'guard', bit: Btn.guard, x: 2, y: 0, label: 'controls.guard' },
  { k: 'dash', ic: 'dash', bit: Btn.dash, x: 1, y: 2, label: 'controls.dash' },
  { k: 'dance', ic: 'dance', bit: Btn.dance, x: 2, y: 2, label: 'controls.dance' },
  { k: 'warm', ic: 'warm', bit: Btn.warm, x: 2, y: 2, label: 'controls.warm' },
];
const hex = `<svg class="h" viewBox="0 0 52 60" aria-hidden="true"><path class="f" d="${HEX}"/></svg>`;
export class TouchPad {
  root = h('div', '', { id: 'touch' });
  private b = new Map<string, HTMLButtonElement>();
  private stick = h('div', 'stick');
  private knob = h('i');
  private ghost = h('div', 'ghost');
  private input: Input;
  private used = false;
  onVision: () => void = () => {};
  onWheel: () => void = () => {};
  onPause: () => void = () => {};
  onColony: () => void = () => {};
  constructor(input: Input) {
    this.input = input;
    const S = 64;
    const P = 68;
    const Q = 59;
    this.stick.innerHTML = hex;
    this.stick.append(this.knob);
    this.ghost.innerHTML = hex;
    this.root.append(this.ghost, this.stick);
    for (const d of DEFS) {
      const e = this.button(d.ic, `--x:${d.x * P}px;--y:${d.y * Q}px;--s:calc(${S}px*var(--pk,1))`, t(d.label));
      e.classList.add('big');
      const up = () => {
        if (d.k === 'sprint') return;
        input.touchBtn &= ~d.bit;
        e.classList.remove('on');
      };
      e.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        try {
          e.setPointerCapture(ev.pointerId);
        } catch {
          /* sentetik olay */
        }
        if (d.k === 'sprint') {
          input.touchBtn ^= d.bit;
          e.classList.toggle('on', !!(input.touchBtn & d.bit));
        } else if (d.k === 'dash') {
          input.dash();
          e.classList.add('on');
        } else {
          input.touchBtn |= d.bit;
          e.classList.add('on');
        }
      });
      e.addEventListener('pointerup', up);
      e.addEventListener('pointercancel', up);
      e.addEventListener('lostpointercapture', up);
      this.b.set(d.k, e);
    }
    const small = (k: string, ic: IconName, i: number, label: MessageKey, f: () => void) => {
      const e = this.button(ic, `--i:${i + 1};--s:44px`, t(label));
      e.classList.add('sm');
      e.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        f();
      });
      this.b.set(k, e);
    };
    small('wheel', 'wheel', 0, 'controls.wheel', () => this.onWheel());
    small('vision', 'eye', 1, 'controls.vision', () => this.onVision());
    small('colony', 'hex', 2, 'controls.colony', () => this.onColony());
    const p = this.button('pause', '--i:0;--s:44px', t('controls.pause'));
    p.classList.add('sm');
    p.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.onPause();
    });
    document.body.append(this.root);
    show(this.root, false);
    onSettings(() => {
      const s = this.root.style;
      s.setProperty('--pk', String(settings.pad));
      s.setProperty('--pa', String(settings.padA));
      document.documentElement.classList.toggle('lefty', settings.lefty);
    });
    input.onStick = (x, y, ox, oy, on) => {
      if (on && !this.used) {
        this.used = true;
        show(this.ghost, false);
      }
      this.stick.classList.toggle('on', on);
      if (on) {
        this.stick.style.left = `${ox}px`;
        this.stick.style.top = `${oy}px`;
        this.knob.style.transform = `translate(${x * 34}px,${y * 34}px)`;
      }
    };
  }
  private button(ic: IconName, style: string, label: string) {
    const e = h('button', 'tb', { type: 'button', tabindex: -1, 'aria-label': label, style });
    e.innerHTML = hex + svg(ic);
    this.root.append(e);
    e.addEventListener('contextmenu', (x) => x.preventDefault());
    return e;
  }
  show(on: boolean) {
    show(this.root, on);
    if (!on) for (const e of this.b.values()) e.classList.remove('on');
  }
  update(
    s: SelfState,
    foe: boolean,
    hurt: boolean,
    land: boolean,
    vision: boolean,
    lift = false,
    warm = false,
    aim = false,
    cool = 0,
  ) {
    const B = (k: string) => this.b.get(k)!;
    const free = s.hp > 0 && s.mode !== Mode.held && s.mode !== Mode.dead;
    const fly = s.mode === Mode.fly;
    const hornet = s.kind === Kind.hornet;
    for (const k of ['use', 'up', 'sprint', 'wheel', 'vision', 'colony']) show(B(k), free || k === 'colony');
    show(B('down'), free && fly);
    show(B('attack'), free && (foe || hornet));
    show(B('guard'), free && (foe || hurt || hornet || !!(s.flags & Flag.holding) || !!(s.flags & Flag.guard)));
    show(B('dash'), free && (!!(s.flags & Flag.dash) || cool > 0));
    B('dash').classList.toggle('lit', aim && cool <= 0);
    B('dash').classList.toggle('dim', cool > 0);
    const dance = free && !hornet && (s.mode === Mode.dance || !!(s.flags & Flag.danceReady));
    show(B('dance'), dance);
    show(B('warm'), free && !dance && s.mode !== Mode.fly && (warm || s.heat < 33.5 || s.mode === Mode.cling));
    B('use').classList.toggle('lit', s.hint > 1 || land);
    B('dance').classList.toggle('lit', dance);
    B('up').classList.toggle('lit', lift);
    B('warm').classList.toggle('lit', warm);
    B('vision').classList.toggle('lit', vision);
    if (!(this.input.touchBtn & Btn.sprint)) B('sprint').classList.remove('on');
  }
}
