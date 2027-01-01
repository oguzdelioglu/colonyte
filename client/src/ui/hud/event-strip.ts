// The strip of a colony event: its name, the common progress and the time left. For a swarm a line below tells what is
// going on.
import { Kind } from '../../../../shared/constants.ts';
import { clamp } from '../../engine/math.ts';
import { eventText, percent, t } from '../../i18n/index.ts';
import type { MeadowEvent } from '../../net/messages.ts';
import { createElement, icon, setText, setVisible } from '../dom.ts';
import type { HudContext } from './context.ts';
import { eventIcon } from './symbols.ts';

/** In the last seconds the clock stands out. */
const RUSH_SECONDS = 20;
/** The progress of these events is no number of things that could be counted. */
const IN_PERCENT: ReadonlySet<string> = new Set(['exodus', 'frost', 'mouse']);
/** With less than this the queen of a swarm is in danger (%). */
const BADLY_HURT = 35;

interface Note {
  text: string;
  isBad?: boolean;
}

const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** What the escort of a swarm has to know right now. To hornets only the health of the queen matters. */
function swarmNote({ hp = 100, stage, alone }: MeadowEvent, isHornet: boolean): Note {
  const health = percent(hp / 100);
  if (isHornet) return { text: t('play.swarmHealth', { n: health }) };
  if (hp < BADLY_HURT) return { text: t('play.swarmHurt', { n: health }), isBad: true };
  if (stage === 'leaving' || stage === 'gathering') return { text: t('play.swarmGathers') };
  return alone ? { text: t('play.swarmWaits'), isBad: true } : { text: t('play.swarmHealth', { n: health }) };
}

export class EventStrip {
  readonly root = createElement('div', 'evt');
  private readonly context: HudContext;
  private readonly count = createElement('b', 'n');
  private readonly clock = createElement('span', 's');
  private readonly note = createElement('span', 'd');
  private event: MeadowEvent | null = null;
  /** Time of the HUD at which it ends. */
  private endsAt = 0;

  constructor(context: HudContext) {
    this.context = context;
  }

  show(event: MeadowEvent) {
    this.event = event;
    this.endsAt = this.context.time + event.s;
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
    const hud = this.context.root.classList;
    setVisible(root, !!event);
    hud.toggle('has-ev', !!event);
    if (!event) {
      hud.remove('has-note');
      root.replaceChildren();
      return;
    }
    const isHornet = this.context.session.kind === Kind.hornet;
    if (root.dataset.k !== event.k || !root.childElementCount) this.fill(event, isHornet);
    const secondsLeft = Math.max(0, Math.ceil(this.endsAt - this.context.time));
    const share = clamp(event.n / event.goal);
    setText(this.count, IN_PERCENT.has(event.k) ? percent(share) : `${Math.floor(event.n)}/${event.goal}`);
    setText(this.clock, formatClock(secondsLeft));
    root.style.setProperty('--v', share.toFixed(3));
    root.classList.toggle('rush', secondsLeft < RUSH_SECONDS);
    const note = event.k === 'exodus' ? swarmNote(event, isHornet) : null;
    setVisible(this.note, !!note);
    setText(this.note, note?.text ?? '');
    this.note.classList.toggle('bad', !!note?.isBad);
    hud.toggle('has-note', !!note);
  }

  private fill(event: MeadowEvent, isHornet: boolean) {
    this.root.dataset.k = event.k;
    this.root.replaceChildren(
      icon(eventIcon(event.k)),
      createElement('span', 'a', {}, eventText(event.k, undefined, isHornet).title),
      this.count,
      this.clock,
      this.note,
      createElement('div', 'bar', {}, createElement('i')),
    );
  }
}
