// The strip of a colony event: its name, the common progress and the time left.
import { clamp } from '../../engine/math.ts';
import { eventText } from '../../i18n/index.ts';
import { createElement, icon, setText, setVisible } from '../dom.ts';
import type { HudContext } from './context.ts';
import { eventIcon } from './symbols.ts';

interface ColonyEvent {
  name: string;
  progress: number;
  goal: number;
  /** Time of the HUD at which it ends. */
  endsAt: number;
}

/** In the last seconds the clock stands out. */
const RUSH_SECONDS = 20;

const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export class EventStrip {
  readonly root = createElement('div', 'evt');
  private readonly context: HudContext;
  private readonly count = createElement('b', 'n');
  private readonly clock = createElement('span', 's');
  private event: ColonyEvent | null = null;

  constructor(context: HudContext) {
    this.context = context;
  }

  start(event: ColonyEvent) {
    this.event = event;
    this.update();
  }

  stop() {
    this.event = null;
    this.update();
  }

  /** Creates the texts again, after a change of the language. */
  rebuild() {
    this.root.replaceChildren();
    this.update();
  }

  update() {
    const { event, root } = this;
    setVisible(root, !!event);
    this.context.root.classList.toggle('has-ev', !!event);
    if (!event) {
      root.replaceChildren();
      return;
    }
    if (root.dataset.k !== event.name || !root.childElementCount) this.fill(event);
    const secondsLeft = Math.max(0, Math.ceil(event.endsAt - this.context.time));
    setText(this.count, `${Math.floor(event.progress)}/${event.goal}`);
    setText(this.clock, formatClock(secondsLeft));
    root.style.setProperty('--v', clamp(event.progress / event.goal).toFixed(3));
    root.classList.toggle('rush', secondsLeft < RUSH_SECONDS);
  }

  private fill(event: ColonyEvent) {
    this.root.dataset.k = event.name;
    this.root.replaceChildren(
      icon(eventIcon(event.name)),
      createElement('span', 'a', {}, eventText(event.name).title),
      this.count,
      this.clock,
      createElement('div', 'bar', {}, createElement('i')),
    );
  }
}
