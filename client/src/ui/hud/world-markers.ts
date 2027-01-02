// Markers in the world: goal, hive, food, alarms, signals of other bees and colony events.
import { Mode } from '../../../../shared/actions.ts';
import { Kind } from '../../../../shared/constants.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import type { CombWay } from '../../game/comb-way.ts';
import type { Detour, Mark, MarkKind } from '../../game/guide.ts';
import { combPlaceName, distance, eventText, t } from '../../i18n/index.ts';
import { CELL, createElement, type IconName, icon, setText, setVisible } from '../dom.ts';
import { type Area, place, pointsDown, pointsUp, type ScreenSpot } from '../place.ts';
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

const nameOf = (place: Detour['place'] | undefined) => (place ? combPlaceName(place.comb, place.isFarSide) : '');

/** Everybody knows the goal: it only says where it is. The others also say what they are. */
function labelOfDetour({ kind, label }: Mark, { place }: Detour, isLeaving: boolean): string {
  if (kind !== 'goal') return [label, nameOf(place)].filter(Boolean).join(' · ');
  return nameOf(place) || (isLeaving ? t('status.exit') : '');
}

function labelOf(mark: Mark, isHornet: boolean, way: CombWay | null): string {
  // in the hive: on another comb, which may be behind the player
  if (mark.kind === 'goal') return nameOf(way?.place);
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

/** The classes of a detour. Its arrow points to the edge around which the way leads. */
function turnOf({ edge, place }: Detour, spot: ScreenSpot, area: Area): string {
  if (!place) return ' around';
  if (edge === 'bottom') return ' around turn-down';
  return spot.x < area.w / 2 ? ' around turn-left' : ' around';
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
        const { detour } = mark;
        const range = detour?.length ?? Math.hypot(mark.x - self.x, mark.y - self.y, mark.z - self.z);
        if (this.isNeedless(mark, self, range)) continue;
        const { x, y, z } = detour ?? mark;
        const spot = place(game, area, x, y, z, isKeptAtEdge(mark) || this.isDue(mark) ? 'withRoom' : 'never');
        if (!spot) continue;
        seen.add(mark.key);
        this.updatePin(mark, spot, range, detour ? turnOf(detour, spot, area) : '');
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

  /** turn: class of a mark that stands where the way around a comb turns. */
  private updatePin(mark: Mark, spot: ScreenSpot, range: number, turn: string) {
    const pin = this.pinOf(mark);
    const isGoal = mark.kind === 'goal';
    const isUrgent = isGoal && this.context.game.guide.step?.tone === URGENT_TONE;
    const className = `mk ${mark.kind}${this.urgencyOf(mark)}${range > FAR_DISTANCE && !isGoal ? ' far' : ''}${isUrgent ? ' hot' : ''}${pointsUp(spot.arrowAngle) ? ' up' : ''}${pointsDown(spot.arrowAngle) ? ' points-down' : ''}${turn}`;
    if (pin.className !== className) {
      pin.className = className;
      pin.root.className = className;
    }
    if (mark.color) pin.root.style.setProperty('--k', mark.color);
    pin.root.style.transform = `translate(${spot.x.toFixed(1)}px,${spot.y.toFixed(1)}px)`;
    pin.root.style.setProperty('--x', `${Math.round(spot.x)}px`);
    pin.root.style.opacity = spot.arrowAngle !== null && !isUrgent ? this.strengthAtEdge(mark) : '';
    setVisible(pin.arrow, spot.arrowAngle !== null);
    if (spot.arrowAngle !== null) pin.arrow.style.transform = `rotate(${spot.arrowAngle}rad)`;
    const label = mark.detour
      ? labelOfDetour(mark, mark.detour, this.isLeaving)
      : labelOf(mark, this.context.session.kind === Kind.hornet, this.context.game.guide.way);
    setText(pin.label, label);
    setText(pin.distance, range > MIN_SHOWN_DISTANCE && mark.kind !== 'guest' ? distance(range) : '');
  }

  /** At the edge the goal is an arrow like those on the way, and comes and goes with them. */
  private strengthAtEdge(mark: Mark): string {
    const { wayArrows, guide } = this.context.game;
    if (mark.kind === 'goal') return wayArrows.strength.toFixed(2);
    return this.isDue(mark) ? guide.wayOn.strength.toFixed(2) : '';
  }

  /** The hive, when the bee can carry no more. */
  private isDue({ kind }: Mark): boolean {
    return kind === 'hive' && this.context.game.guide.wayOn.full !== null;
  }

  /** A wounded friend, a friend who freezes, and the hive for a bee with a full load. */
  private urgencyOf(mark: Mark): string {
    const { kind, icon: symbol } = mark;
    if (this.isDue(mark)) return ' due';
    if (kind !== 'mate') return '';
    if (symbol === 'sos') return ' hurt';
    return symbol === 'cold' ? ' chill' : '';
  }

  /** The goal is the way out of the hive, or of the nest. */
  private get isLeaving(): boolean {
    const step = this.context.game.guide.step?.messageKey;
    return step === 'steps.leaveHive' || step === 'steps.leaveNest';
  }

  private pinOf(mark: Mark): MarkerPin {
    const dutyIcon = DUTY_ICON[this.context.game.guide.duty?.k ?? ''] ?? 'come';
    const goalIcon = this.isLeaving ? 'exit' : dutyIcon;
    const symbolName = mark.detour?.place ? 'around' : markIcon(mark, goalIcon);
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
