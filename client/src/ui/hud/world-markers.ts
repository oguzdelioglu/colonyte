// Markers in the world: goal, hive, food, alarms, signals of other bees and colony events.
import { Mode } from '../../../../shared/actions.ts';
import { Kind } from '../../../../shared/constants.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import type { Mark, MarkKind } from '../../game/guide.ts';
import { distance, eventText, t } from '../../i18n/index.ts';
import { CELL, createElement, type IconName, icon, setText, setVisible } from '../dom.ts';
import { type Area, place, pointsUp, type ScreenSpot } from '../place.ts';
import { settings } from '../store.ts';
import type { HudContext } from './context.ts';
import { DUTY_ICON, isPlaced, markIcon, SIGNAL_LOOKS } from './symbols.ts';

/** These markers always move to the edge of the screen instead of disappearing. */
const KEPT_AT_EDGE = new Set<MarkKind>(['goal', 'sos', 'alarm', 'signal', 'food', 'gold', 'corner']);
/** Closer than this the player has arrived. */
const ARRIVED_DISTANCE = 1.6;
/** Markers beyond this distance are small. */
const FAR_DISTANCE = 900;
const MIN_SHOWN_DISTANCE = 3;
/** Nearer than this the name above a member of the party is enough. */
const NAME_TAG_DISTANCE = 90;
/** Value of Step.tone for an urgent step. */
const URGENT_TONE = 1;

interface MarkerPin {
  root: HTMLElement;
  symbol: HTMLElement;
  arrow: HTMLElement;
  label: HTMLElement;
  distance: HTMLElement;
  icon: IconName;
  className: string;
}

function createPin(symbolName: IconName): MarkerPin {
  const arrow = createElement('i', 'ar');
  const symbol = createElement('div', 'd');
  symbol.innerHTML = CELL;
  symbol.append(icon(symbolName), arrow);
  const distanceLabel = createElement('span', 'sh');
  const label = createElement('span', 'l sh');
  const root = createElement('div', '', {}, createElement('div', '', {}, label, symbol, distanceLabel));
  return { root, symbol, arrow, label, distance: distanceLabel, icon: symbolName, className: '' };
}

/** The goal gets its place first; the others make way. */
const goalFirst = (a: Mark, b: Mark) => Number(b.kind === 'goal') - Number(a.kind === 'goal');

function labelOf(mark: Mark, isHornet: boolean): string {
  if (mark.kind === 'signal') return t(SIGNAL_LOOKS[Number(mark.icon)]?.name ?? 'signals.come');
  if (mark.kind === 'event') return eventText(mark.icon ?? '', undefined, isHornet).title;
  return mark.label;
}

/** Whether the mark moves to the edge of the screen instead of disappearing. */
function isKeptAtEdge({ kind, icon: symbol, id }: Mark): boolean {
  // of the party only the wounded are shown at the edge: the list has an arrow to everyone
  if (kind === 'mate') return symbol === 'sos';
  // an event that is about somebody moves around with that one
  if (kind === 'event') return id !== undefined;
  return KEPT_AT_EDGE.has(kind);
}

export class WorldMarkers {
  readonly root = createElement('div');
  private readonly context: HudContext;
  private readonly pins = new Map<string, MarkerPin>();

  constructor(context: HudContext) {
    this.context = context;
  }

  clear() {
    for (const pin of this.pins.values()) pin.root.remove();
    this.pins.clear();
  }

  update(self: SelfState, hide: boolean, area: Area) {
    const { game } = this.context;
    const seen = new Set<string>();
    if (!hide && settings.marks) {
      for (const mark of [...game.guide.marks.values()].sort(goalFirst)) {
        if (!mark.world || !isPlaced(mark)) continue;
        const range = Math.hypot(mark.x - self.x, mark.y - self.y, mark.z - self.z);
        if (this.isNeedless(mark, self, range)) continue;
        const atEdge = isKeptAtEdge(mark) ? 'withRoom' : 'never';
        const spot = place(game, area, mark.x, mark.y, mark.z, atEdge);
        if (!spot) continue;
        seen.add(mark.key);
        this.updatePin(mark, spot, range);
      }
    }
    for (const [key, pin] of this.pins) {
      if (seen.has(key)) continue;
      pin.root.remove();
      this.pins.delete(key);
    }
  }

  /** Whether the player is already there, already in the fight, or sees the prey by its own marker. */
  private isNeedless(mark: Mark, self: SelfState, range: number): boolean {
    const { guide, threats } = this.context.game;
    if (mark.kind === 'alarm') return self.mode === Mode.cling || self.clingers > 0 || !!threats.hunter;
    if (mark.kind === 'mate') return mark.icon !== 'sos' && settings.names && range < NAME_TAG_DISTANCE;
    if (mark.kind === 'event') return threats.list.some(({ id }) => id === mark.id);
    if (mark.kind !== 'goal') return false;
    if (range < ARRIVED_DISTANCE) return true;
    const { step } = guide;
    return !!step?.foe && threats.list.some((threat) => threat.id === step.targetId);
  }

  private updatePin(mark: Mark, spot: ScreenSpot, range: number) {
    const pin = this.pinOf(mark);
    const isGoal = mark.kind === 'goal';
    const isUrgent = isGoal && this.context.game.guide.step?.tone === URGENT_TONE;
    const isHurt = mark.kind === 'mate' && mark.icon === 'sos';
    const className = `mk ${mark.kind}${isHurt ? ' hurt' : ''}${range > FAR_DISTANCE && !isGoal ? ' far' : ''}${isUrgent ? ' hot' : ''}${pointsUp(spot.arrowAngle) ? ' up' : ''}`;
    if (pin.className !== className) {
      pin.className = className;
      pin.root.className = className;
    }
    if (mark.color) pin.root.style.setProperty('--k', mark.color);
    pin.root.style.transform = `translate(${spot.x.toFixed(1)}px,${spot.y.toFixed(1)}px)`;
    // at the edge the goal is an arrow like those on the way, and comes and goes with them
    const isWayArrow = isGoal && !isUrgent && spot.arrowAngle !== null;
    pin.root.style.opacity = isWayArrow ? this.context.game.wayArrows.strength.toFixed(2) : '';
    setVisible(pin.arrow, spot.arrowAngle !== null);
    if (spot.arrowAngle !== null) pin.arrow.style.transform = `rotate(${spot.arrowAngle}rad)`;
    setText(pin.label, labelOf(mark, this.context.session.kind === Kind.hornet));
    setText(pin.distance, range > MIN_SHOWN_DISTANCE ? distance(range) : '');
  }

  private pinOf(mark: Mark): MarkerPin {
    const dutyIcon = DUTY_ICON[this.context.game.guide.duty?.k ?? ''] ?? 'come';
    const symbolName = markIcon(mark, dutyIcon);
    let pin = this.pins.get(mark.key);
    if (!pin) {
      pin = createPin(symbolName);
      this.pins.set(mark.key, pin);
      this.root.append(pin.root);
    } else if (pin.icon !== symbolName) {
      pin.icon = symbolName;
      pin.symbol.querySelector('.iw')!.replaceWith(icon(symbolName));
    }
    return pin;
  }
}
