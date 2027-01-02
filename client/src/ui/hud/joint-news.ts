// What becomes of a question or of a task for two, and what happens in the middle of it: words, sounds and the countdown.
import type { JointEvent, JointNews } from '../../../../shared/joint.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import type { IconName } from '../dom.ts';
import type { HudContext } from './context.ts';
import type { Countdown } from './countdown.ts';
import type { ServerMessages } from './server-messages.ts';
import type { ToastTone } from './toasts.ts';

/** That the other one is ready, the question itself shows. */
const NEWS: Partial<Record<JointNews, MessageKey>> = {
  asked: 'bond.newsAsked',
  busy: 'bond.newsBusy',
  declined: 'bond.newsDeclined',
  silent: 'bond.newsSilent',
  wait: 'bond.newsWait',
  left: 'bond.newsLeft',
  gone: 'bond.newsGone',
  over: 'bond.newsOver',
  impossible: 'bond.newsImpossible',
};
/** After these there is nothing more to count down. */
const ENDS = new Set<JointNews>(['left', 'gone', 'over', 'impossible']);

interface EventLook {
  /** own: it is about the player, or about both. other: it is about the other one. */
  own?: MessageKey;
  other?: MessageKey;
  icon?: IconName;
  tone?: ToastTone;
  cue: string;
}
const EVENTS: Partial<Record<JointEvent, EventLook>> = {
  halt: { own: 'joint.halt', icon: 'flag', cue: 'late' },
  caught: { own: 'joint.caughtYou', other: 'joint.caughtOther', icon: 'tag', cue: 'tag' },
  lifted: { cue: 'lift' },
  slipped: { own: 'joint.slippedYou', other: 'joint.slippedOther', icon: 'twig', tone: 'bad', cue: 'late' },
  changed: { own: 'joint.lightYou', other: 'joint.lightOther', icon: 'lantern', tone: 'good', cue: 'offer' },
  strayed: { own: 'joint.strayed', icon: 'young', tone: 'bad', cue: 'warn' },
  fetched: { own: 'joint.fetched', icon: 'young', tone: 'good', cue: 'soft' },
  beat: { cue: 'note' },
  missed: { cue: 'offbeat' },
};
const NOTICE = 'jointevent';

export class JointHerald {
  private readonly context: HudContext;
  private readonly countdown: Countdown;

  constructor(context: HudContext, countdown: Countdown) {
    this.context = context;
    this.countdown = countdown;
  }

  tellNews({ k, by }: ServerMessages['jointnews']) {
    const { toasts, cue } = this.context;
    const text = NEWS[k];
    if (text) toasts.show(t(text, { name: by }), 'bond', { seconds: 6, key: 'joint' });
    if (ENDS.has(k)) this.countdown.stop();
    cue('soft');
  }

  tellEvent({ e: event, id, n = 0, s: seconds = 0 }: ServerMessages['jointevent']) {
    const { game, toasts, cue } = this.context;
    if (event === 'ready') this.countdown.start(seconds);
    if (event === 'go') this.countdown.go();
    if (event === 'halt') this.countdown.stop();
    const look = EVENTS[event];
    if (!look) return;
    const isAboutOther = id !== undefined && id !== game.net.self?.id;
    const text = isAboutOther && look.other ? look.other : look.own;
    if (text && look.icon) {
      // the newest one counts
      toasts.remove(NOTICE);
      const name = game.guide.duty?.by ?? '';
      toasts.show(t(text, { name }), look.icon, { tone: look.tone ?? '', seconds: 3.5, key: NOTICE });
    }
    cue(look.cue, n);
  }
}
