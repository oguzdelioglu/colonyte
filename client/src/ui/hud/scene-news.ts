// What happens in the middle of a livelier task: a word and a sound for each event, see shared/scenes.ts.
import type { SceneEvent } from '../../../../shared/scenes.ts';
import type { HudContext } from './context.ts';
import type { ServerMessages } from './server-messages.ts';

interface EventLook {
  cue: string;
}
const EVENTS: Partial<Record<SceneEvent, EventLook>> = {
  beat: { cue: 'note' },
  missed: { cue: 'offbeat' },
};

export function tellSceneEvent({ cue }: HudContext, { e: event, n = 0 }: ServerMessages['scene']) {
  // a newer server may have events that this page does not know
  const look = EVENTS[event];
  if (look) cue(look.cue, n);
}
