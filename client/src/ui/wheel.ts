// The pheromone wheel with six ready messages. On a computer its key is held, the mouse selects, and letting go sends.
import { t } from '../i18n/index.ts';
import { createElement, icon } from './dom.ts';
import { SIGNAL_LOOKS } from './hud/symbols.ts';

/** The virtual pointer stays within this distance of the middle, in pixels. */
const POINTER_RANGE = 70;
/** Closer to the middle nothing is selected. */
const DEAD_ZONE = 24;
/** The server accepts one signal in 1.2 seconds. */
const SEND_INTERVAL_MS = 1250;
/** From the middle of the wheel to the middle of a message, in pixels. */
const MAX_RADIUS = 134;
const NOTHING = -1;
const UP = -Math.PI / 2;

export class Wheel {
  private root: HTMLElement | null = null;
  private items: HTMLButtonElement[] = [];
  private pointerX = 0;
  private pointerY = 0;
  private selected = NOTHING;
  private readonly send: (k: number) => void;
  private sentAt = -9;
  onOpen: (open: boolean) => void = () => {};

  constructor(send: (k: number) => void) {
    this.send = send;
  }

  get open() {
    return this.root !== null;
  }

  show(touch: boolean) {
    if (this.root) return;
    this.pointerX = 0;
    this.pointerY = 0;
    this.selected = NOTHING;
    const radius = Math.min(MAX_RADIUS, innerHeight * 0.3, innerWidth * 0.33);
    this.items = SIGNAL_LOOKS.map((_, index) => this.createItem(index, radius, touch));
    this.root = createElement(
      'div',
      'wheel',
      {
        onpointerdown: (event) => {
          if (event.target === this.root) this.hide();
        },
      },
      ...this.items,
    );
    this.root.style.setProperty('--radius', `${radius}px`);
    this.root.style.pointerEvents = touch ? 'auto' : 'none';
    document.body.append(this.root);
    this.onOpen(true);
  }

  private createItem(index: number, radius: number, touch: boolean): HTMLButtonElement {
    const signal = SIGNAL_LOOKS[index]!;
    const angle = (index / 6) * Math.PI * 2 + UP;
    const x = (Math.cos(angle) * radius).toFixed(1);
    const y = (Math.sin(angle) * radius).toFixed(1);
    const send = () => {
      this.fire(index);
      this.hide();
    };
    return createElement(
      'button',
      '',
      { type: 'button', tabindex: -1, style: `transform:translate(${x}px,${y}px)`, onclick: send },
      icon(signal.icon),
      createElement('span', '', {}, t(signal.name)),
      touch ? null : createElement('small', '', {}, String(index + 1)),
    );
  }

  /** A movement of the mouse moves the virtual pointer. Its direction selects the message. */
  move(dx: number, dy: number) {
    this.pointerX += dx;
    this.pointerY += dy;
    const length = Math.hypot(this.pointerX, this.pointerY);
    if (length > POINTER_RANGE) {
      this.pointerX *= POINTER_RANGE / length;
      this.pointerY *= POINTER_RANGE / length;
    }
    this.select(length < DEAD_ZONE ? NOTHING : this.itemAtPointer());
  }

  private itemAtPointer(): number {
    const angle = Math.atan2(this.pointerY, this.pointerX) - UP;
    return (Math.round(angle / (Math.PI / 3)) + 6) % 6;
  }

  private select(index: number) {
    if (index === this.selected) return;
    this.selected = index;
    this.items.forEach((item, other) => {
      item.classList.toggle('on', other === index);
    });
  }

  fire(index: number) {
    if (performance.now() - this.sentAt < SEND_INTERVAL_MS) return;
    this.sentAt = performance.now();
    this.send(index);
  }

  /** Letting go of the key sends the selected message. */
  release() {
    if (!this.root) return;
    if (this.selected >= 0) this.fire(this.selected);
    this.hide();
  }

  hide() {
    if (!this.root) return;
    this.root.remove();
    this.root = null;
    this.onOpen(false);
  }
}
