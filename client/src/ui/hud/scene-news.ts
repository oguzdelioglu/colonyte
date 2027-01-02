// What happens in the middle of a livelier task: a word and a sound for each event, see shared/scenes.ts.
import type { SceneEvent } from '../../../../shared/scenes.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import type { IconName } from '../dom.ts';
import type { HudContext } from './context.ts';
import type { ServerMessages } from './server-messages.ts';
import type { ToastTone } from './toasts.ts';

interface EventLook {
  cue: string;
  /** What is said about it, with a symbol. */
  text?: MessageKey;
  /** The same when somebody else has done it, with the {name}. */
  textOfOther?: MessageKey;
  icon?: IconName;
  tone?: ToastTone;
}
const EVENTS: Partial<Record<SceneEvent, EventLook>> = {
  beat: { cue: 'note' },
  missed: { cue: 'offbeat' },
  came: { cue: 'offer' },
  left: { cue: 'late', text: 'scenes.left', icon: 'drop', tone: 'bad' },
  friendly: { cue: 'soft', text: 'scenes.friendly', icon: 'check', tone: 'good' },
  robber: { cue: 'warn', text: 'scenes.robber', icon: 'alarm', tone: 'bad' },
  driven: { cue: 'ring', text: 'scenes.driven', icon: 'guard', tone: 'good' },
  slipped: { cue: 'late', text: 'scenes.slipped', icon: 'alarm', tone: 'bad' },
  grabbed: { cue: 'lift', text: 'scenes.grabbed', textOfOther: 'scenes.grabbedBy', icon: 'beetle', tone: 'good' },
  escaped: { cue: 'whoosh', text: 'scenes.escaped', icon: 'beetle', tone: 'bad' },
  touched: { cue: 'tag' },
  caught: { cue: 'tag' },
  flewin: { cue: 'late', text: 'scenes.flewin', icon: 'moth', tone: 'bad' },
  strayed: { cue: 'warn', text: 'joint.strayed', icon: 'young', tone: 'bad' },
  fetched: { cue: 'soft', text: 'joint.fetched', icon: 'young', tone: 'good' },
  traced: { cue: 'ring' },
  helped: { cue: 'lift', text: 'scenes.helped', icon: 'heart', tone: 'good' },
  cut: { cue: 'snap' },
  freed: { cue: 'lift', text: 'scenes.freed', icon: 'web', tone: 'good' },
  taken: { cue: 'late', text: 'scenes.taken', icon: 'web', tone: 'bad' },
  discovered: {
    cue: 'ring',
    text: 'scenes.discovered',
    textOfOther: 'scenes.discoveredBy',
    icon: 'flower',
    tone: 'good',
  },
  lit: { cue: 'note' },
  bloomed: { cue: 'gathered', text: 'scenes.bloomed', icon: 'flower', tone: 'good' },
};
const NOTICE = 'sceneevent';
const NOTICE_SECONDS = 3.5;

export function tellSceneEvent(
  { cue, toasts, game }: HudContext,
  { e: event, n = 0, id = 0 }: ServerMessages['scene'],
) {
  // a newer server may have events that this page does not know
  const look = EVENTS[event];
  if (!look) return;
  const { self, remotes } = game.net;
  const text = (id !== self?.id && look.textOfOther) || look.text;
  if (text && look.icon) {
    const name = remotes.get(id)?.net.name ?? '';
    // the newest one counts
    toasts.remove(NOTICE);
    toasts.show(t(text, { n, name }), look.icon, { tone: look.tone ?? '', seconds: NOTICE_SECONDS, key: NOTICE });
  }
  cue(look.cue, n);
}
