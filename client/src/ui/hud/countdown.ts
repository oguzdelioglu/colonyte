// Before a contest: three, two, one, go. Large and in the middle, and for both in the same moment.
import { t } from '../../i18n/index.ts';
import { createElement, setText, setVisible } from '../dom.ts';
import type { HudContext } from './context.ts';

/** How long "Go!" stays, in seconds. */
const GO_SECONDS = 0.9;
/** The word of the server that it begins is late by so much at most. After that there is nothing to wait for (s). */
const LATE_SECONDS = 2;

export class Countdown {
  readonly root = createElement('div', 'countdown sh', { role: 'status' });
  private readonly context: HudContext;
  private stage: 'off' | 'counting' | 'go' = 'off';
  private secondsLeft = 0;
  private shown = '';

  constructor(context: HudContext) {
    this.context = context;
    setVisible(this.root, false);
  }

  start(seconds: number) {
    // what the contest is about, nobody reads in the middle of it
    this.context.fest.drop('duty');
    this.stage = 'counting';
    this.secondsLeft = seconds;
    this.shown = '';
    this.update(0);
  }

  go() {
    this.stage = 'go';
    this.secondsLeft = GO_SECONDS;
    this.show(t('joint.go'));
    this.context.cue('go');
  }

  stop() {
    this.stage = 'off';
    setVisible(this.root, false);
  }

  /** Nothing else has the middle of the picture then. */
  get isOn(): boolean {
    return this.stage !== 'off';
  }

  /** Runs in every frame. */
  update(dt: number) {
    if (this.stage === 'off') return;
    this.secondsLeft -= dt;
    if (this.secondsLeft <= (this.stage === 'go' ? 0 : -LATE_SECONDS)) {
      this.stop();
      return;
    }
    const number = String(Math.max(1, Math.ceil(this.secondsLeft)));
    if (this.stage === 'go' || number === this.shown) return;
    this.show(number);
    this.context.cue('count');
  }

  private show(text: string) {
    this.shown = text;
    setText(this.root, text);
    setVisible(this.root, this.context.isShown);
    this.root.classList.remove('on');
    // Reading the layout restarts the animation.
    void this.root.offsetWidth;
    this.root.classList.add('on');
  }
}
