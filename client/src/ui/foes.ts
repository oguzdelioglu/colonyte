// Shows the enemies: a marker that is visible from afar, distance, health bar, an arrow at the edge for those outside the
// picture, and a red glow from the direction of the pursuer. The numbers of hits fly up here, too.
import { bearing } from '../../../shared/seasons.ts';
import { clamp } from '../engine/math.ts';
import type { GameClient } from '../game/game.ts';
import type { Threat, ThreatKind } from '../game/threat.ts';
import { distance, type MessageKey, t } from '../i18n/index.ts';
import { CELL, createElement, type IconName, setText, setVisible, svg } from './dom.ts';
import { type Area, type AtEdge, place, pointsUp, type ScreenSpot } from './place.ts';
import { settings } from './store.ts';

interface FoeLook {
  icon: IconName;
  name: MessageKey;
  /** How far the marker is above the animal. */
  height: number;
}
export const FOE_LOOKS: Record<ThreatKind, FoeLook> = {
  hornet: { icon: 'hornet', name: 'creatures.hornet', height: 2.2 },
  spider: { icon: 'web', name: 'creatures.spider', height: 1.6 },
  frog: { icon: 'frog', name: 'creatures.frog', height: 5 },
  bird: { icon: 'bird', name: 'creatures.bird', height: 5 },
  web: { icon: 'web', name: 'creatures.web', height: 3 },
  bee: { icon: 'sting', name: 'creatures.bee', height: 1.1 },
  robber: { icon: 'sting', name: 'creatures.robber', height: 1.1 },
  queen: { icon: 'queen', name: 'creatures.queen', height: 1.4 },
  crab: { icon: 'crab', name: 'creatures.crab', height: 1.2 },
  mantis: { icon: 'mantis', name: 'creatures.mantis', height: 3.4 },
  dragonfly: { icon: 'dragonfly', name: 'creatures.dragonfly', height: 2.4 },
  lizard: { icon: 'lizard', name: 'creatures.lizard', height: 3.2 },
  moth: { icon: 'moth', name: 'creatures.moth', height: 1 },
  ant: { icon: 'ant', name: 'creatures.ant', height: 0.9 },
  grub: { icon: 'grub', name: 'creatures.grub', height: 1.1 },
  mouse: { icon: 'mouse', name: 'creatures.mouse', height: 2.6 },
};

const LARGE_KINDS = new Set<ThreatKind>(['hornet', 'bird', 'mantis', 'lizard', 'dragonfly', 'mouse', 'queen']);
/** They are after food and not after the player, even when they have just struck. */
const NO_HUNTERS = new Set<ThreatKind>(['crab', 'ant', 'mouse']);
/** Most markers at the same time, without those that chase the player. */
const MAX_BEES = 5;
const MAX_LARGE = 5;
const MAX_SMALL = 3;
/** From here on birds and frogs are marked although they do not chase the player. */
const BIRD_DISTANCE = 260;
const FROG_DISTANCE = 90;
/** Closer hornets keep a marker at the edge of the screen. */
const HORNET_EDGE_DISTANCE = 170;
/** Closer enemies show their name and health. */
const DETAIL_DISTANCE = 60;
/** Until the server sends the health after a hit, the value of the hit itself is shown. */
const HIT_HEALTH_SECONDS = 1.2;
const MAX_NUMBERS = 12;
const NUMBER_SECONDS = 0.95;

interface FoePin {
  root: HTMLElement;
  name: HTMLElement;
  distance: HTMLElement;
  health: HTMLElement;
  arrow: HTMLElement;
  className: string;
  isSeen: boolean;
}

/** A number that flies up from a point in the world. */
interface FlyingNumber {
  element: HTMLElement;
  x: number;
  y: number;
  z: number;
  age: number;
  /** How far it drifts to the side, in pixels. */
  drift: number;
}

function createPin(kind: ThreatKind): FoePin {
  const name = createElement('span', 'l sh');
  const distanceLabel = createElement('span', 'fa sh');
  const health = createElement('div', 'hb', {}, createElement('i'));
  const arrow = createElement('i', 'ar');
  const symbol = createElement('div', 'd');
  symbol.innerHTML = `${CELL}${svg(FOE_LOOKS[kind].icon)}`;
  symbol.append(arrow);
  const root = createElement('div', '', {}, createElement('div', '', {}, name, health, symbol, distanceLabel));
  return { root, name, distance: distanceLabel, health, arrow, className: '', isSeen: false };
}

export class FoeMarks {
  root = createElement('div', 'foes');
  private readonly game: GameClient;
  private readonly pins = new Map<number, FoePin>();
  private numbers: FlyingNumber[] = [];
  /** The red glow at the edge of the screen. */
  private readonly glow = createElement('i', 'peril');
  /** The last enemy hit and the health it has left, 0..1. */
  private lastHit = { id: 0, health: 1, at: -9 };
  private time = 0;
  /** Markers of this frame. */
  private readonly count = { bees: 0, large: 0, small: 0 };

  constructor(game: GameClient) {
    this.game = game;
    this.root.append(this.glow);
  }

  clear() {
    for (const pin of this.pins.values()) pin.root.remove();
    this.pins.clear();
    for (const number of this.numbers) number.element.remove();
    this.numbers = [];
    this.glow.style.opacity = '0';
  }

  /** The player hit an enemy. `health` is in percent. */
  hit(id: number, damage: number, health: number | undefined, isEnd: boolean, isStrong = false) {
    const target = this.game.seen(id);
    if (health !== undefined) this.lastHit = { id, health: health / 100, at: this.time };
    if (!target) return;
    const endClass = isEnd ? 'kill' : '';
    this.showNumber(`${damage}`, target.x, target.y + 0.8, target.z, isStrong ? 'crit' : endClass);
  }

  /** Lets a number fly up from a point in the world. */
  showNumber(label: string, x: number, y: number, z: number, className = '') {
    if (!settings.nums) return;
    const element = createElement('b', `num ${className}`, {}, label);
    this.root.append(element);
    this.numbers.push({ element, x, y, z, age: 0, drift: (Math.random() - 0.5) * 40 });
    if (this.numbers.length > MAX_NUMBERS) this.numbers.shift()!.element.remove();
  }

  update(dt: number, area: Area, hide: boolean) {
    this.time += dt;
    for (const pin of this.pins.values()) pin.isSeen = false;
    if (!hide) this.updatePins(area);
    this.removeUnseenPins();
    this.updateGlow(area, hide ? null : this.game.threats.worst);
    this.updateNumbers(dt);
  }

  private updatePins(area: Area) {
    const { game, count } = this;
    count.bees = 0;
    count.large = 0;
    count.small = 0;
    const targetId = game.assist.foe?.id;
    const attackerId = game.threats.aim?.id;
    for (const threat of game.threats.list) {
      // the opponent in a wrestling match fills the middle of the picture anyway
      if (game.wrestle.isWith(threat.id, game.predictor.view)) continue;
      const isTarget = threat.id === targetId;
      const isAttacking = threat.id === attackerId;
      if (this.isSurplus(threat, isTarget)) continue;
      if (threat.kind === 'bird' && !threat.isHunting && threat.distance > BIRD_DISTANCE) continue;
      if (threat.kind === 'frog' && !threat.isHunting && threat.distance > FROG_DISTANCE) continue;
      const atEdge = isAttacking || threat.isHunting ? 'always' : this.atEdge(threat, isTarget);
      const spot = place(game, area, threat.x, threat.y + FOE_LOOKS[threat.kind].height, threat.z, atEdge);
      if (spot) this.updatePin(threat, spot, isTarget, isAttacking);
    }
  }

  /** Enemies that matter although they do not chase the player keep a marker at the edge if there is room. */
  private atEdge(threat: Threat, isTarget: boolean): AtEdge {
    const isNearHornet = threat.kind === 'hornet' && threat.distance < HORNET_EDGE_DISTANCE;
    const { step, marks } = this.game.guide;
    const isWanted = threat.id === step?.targetId || threat.id === marks.get('event')?.id;
    return isTarget || isNearHornet || isWanted ? 'withRoom' : 'never';
  }

  /** Counts the threat and says whether its group already has enough markers. */
  private isSurplus(threat: Threat, isTarget: boolean): boolean {
    const { count } = this;
    if (threat.kind === 'bee') {
      count.bees++;
      return count.bees > MAX_BEES && !isTarget;
    }
    if (LARGE_KINDS.has(threat.kind)) {
      count.large++;
      return count.large > MAX_LARGE && !threat.isHunting;
    }
    count.small++;
    return count.small > MAX_SMALL && !threat.isHunting;
  }

  private updatePin(threat: Threat, spot: ScreenSpot, isTarget: boolean, isAttacking: boolean) {
    const pin = this.pinOf(threat);
    const isBee = threat.kind === 'bee';
    const hasDetails = threat.isHunting || isTarget || threat.distance < DETAIL_DISTANCE;
    const className = `th ${threat.kind}${isAttacking ? ' aim' : ''}${threat.isHarmless ? ' meek' : ''}${threat.isHunting ? ' hot' : ''}${isTarget ? ' lock' : ''}${hasDetails ? '' : ' far'}${pointsUp(spot.arrowAngle) ? ' up' : ''}`;
    if (pin.className !== className) {
      pin.className = className;
      pin.root.className = className;
    }
    pin.root.style.transform = `translate(${spot.x.toFixed(1)}px,${spot.y.toFixed(1)}px)`;
    setVisible(pin.arrow, spot.arrowAngle !== null);
    if (spot.arrowAngle !== null) pin.arrow.style.transform = `rotate(${spot.arrowAngle}rad)`;

    const health = this.healthOf(threat);
    const showHealth =
      health >= 0 && (isTarget || health < 0.995) && spot.arrowAngle === null && threat.distance < DETAIL_DISTANCE;
    setVisible(pin.health, showHealth);
    if (showHealth) pin.health.style.setProperty('--v', clamp(health).toFixed(3));

    setText(pin.name, this.labelOf(threat, isAttacking));
    setVisible(pin.name, hasDetails && (!isBee || isTarget));
    setText(pin.distance, threat.distance > 3 ? distance(threat.distance) : '');
    setVisible(pin.distance, !isBee || isTarget);
  }

  private pinOf(threat: Threat): FoePin {
    let pin = this.pins.get(threat.id);
    if (!pin) {
      pin = createPin(threat.kind);
      this.pins.set(threat.id, pin);
      this.root.append(pin.root);
    }
    pin.isSeen = true;
    return pin;
  }

  private healthOf(threat: Threat): number {
    const { id, health, at } = this.lastHit;
    return id === threat.id && this.time - at < HIT_HEALTH_SECONDS ? health : threat.hp;
  }

  private labelOf(threat: Threat, isAttacking: boolean): string {
    if (isAttacking) return t('creatures.stalking');
    if (threat.isHunting && !NO_HUNTERS.has(threat.kind) && !threat.isHarmless) return t('creatures.hunting');
    return threat.bot || !threat.name ? t(FOE_LOOKS[threat.kind].name) : threat.name;
  }

  private removeUnseenPins() {
    for (const [id, pin] of this.pins) {
      if (pin.isSeen) continue;
      pin.root.remove();
      this.pins.delete(id);
    }
  }

  /** The edge of the screen turns red in the direction the most dangerous enemy comes from. */
  private updateGlow(area: Area, worst: Threat | null) {
    const strength = worst ? this.glowStrength(worst) : 0;
    if (worst && strength > 0.01) {
      const { view } = this.game.predictor;
      const angle = bearing(worst.x - view.x, worst.z - view.z) + this.game.input.yaw;
      const x = area.w / 2 + Math.sin(angle) * area.w * 0.54;
      const y = area.h / 2 - Math.cos(angle) * area.h * 0.56;
      this.glow.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
    }
    this.glow.style.opacity = strength.toFixed(3);
  }

  private glowStrength(threat: Threat): number {
    if (!threat.isHunting) return clamp(1 - threat.distance / 120) * 0.42;
    const pulse = 0.78 + 0.22 * Math.sin(this.time * 9);
    return clamp(1 - threat.distance / 300) * 0.9 * pulse;
  }

  private updateNumbers(dt: number) {
    let kept = 0;
    for (const number of this.numbers) {
      number.age += dt;
      if (number.age > NUMBER_SECONDS) {
        number.element.remove();
        continue;
      }
      this.moveNumber(number);
      this.numbers[kept] = number;
      kept++;
    }
    this.numbers.length = kept;
  }

  private moveNumber(number: FlyingNumber) {
    const { style } = number.element;
    const point = this.game.project(number.x, number.y, number.z);
    if (!point) {
      style.opacity = '0';
      return;
    }
    const progress = number.age / NUMBER_SECONDS;
    const x = point[0] + number.drift * progress;
    const y = point[1] - 14 - 62 * (1 - (1 - progress) ** 2);
    const scale = progress < 0.14 ? 0.5 + progress * 5 : 1.2 - 0.25 * progress;
    style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${scale.toFixed(3)})`;
    style.opacity = clamp((1 - progress) * 2.6).toFixed(2);
  }
}
