// Finding the way: the current step of the task with its place in the world, and the marks for hive, food, alarms and
// calls for help.

import { Mode } from '../../../shared/actions.ts';
import { Cell, cellType } from '../../../shared/comb.ts';
import { Kind } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import { MateState } from '../../../shared/party.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';
import { RINGS, ringAt, wayStart } from '../../../shared/rings.ts';
import { Surface, type World } from '../../../shared/world.ts';
import { t } from '../i18n/index.ts';
import type { Duty, MeadowEvent } from '../net/messages.ts';
import type { Net } from '../net/net.ts';
import type { Sample } from '../net/samples.ts';
import { type CombEdge, type CombPlace, type CombWay, findCombWay } from './comb-way.ts';
import { aboveBack, Finder, latestSample, resinPoint, type Vec3 } from './guide-finder.ts';
import { planStep } from './guide-steps.ts';
import { goToMate } from './mate-steps.ts';
import type { Mate, Party } from './party.ts';
import { type Step, type StepContext, Tone } from './step-parts.ts';
import { WayOn } from './way-on.ts';

export type { Duty } from '../net/messages.ts';
export type { Step } from './step-parts.ts';

export type MarkKind =
  | 'goal'
  | 'hive'
  | 'nest'
  | 'exit'
  | 'site'
  | 'food'
  | 'dance'
  | 'alarm'
  | 'sos'
  | 'signal'
  | 'friend'
  | 'mate'
  | 'event'
  | 'gold'
  | 'corner'
  | 'guest';

export interface Mark {
  key: string;
  kind: MarkKind;
  x: number;
  y: number;
  z: number;
  label: string;
  /** Time of the guide at which the mark disappears. */
  until: number;
  /** Also show it in the world, not only on the compass. */
  world: boolean;
  /** Bee that the mark follows. */
  id?: number;
  icon?: string;
  /** A colour of its own, instead of that of its kind. */
  color?: string;
  /** In the hive, while there is wax between the player and its place. */
  detour?: Detour | undefined;
}

/** Instead of behind the comb the mark stands where the way around it turns, and says where its place is. */
export interface Detour {
  x: number;
  y: number;
  z: number;
  edge: CombEdge;
  /** Null: it is not on a comb. */
  place: CombPlace | null;
  /** Length of the whole way. */
  length: number;
}

/** A ring to fly through, and the direction of the flight. */
export interface Ring {
  x: number;
  y: number;
  z: number;
  radius: number;
  dx: number;
  dy: number;
  dz: number;
  /** The player flies through it, not the other one of two. */
  isOwn: boolean;
  /** Somebody has to fly through it now. */
  isDue: boolean;
}

/** How long the marks of messages stay, in seconds. */
const DANCE_SECONDS = 260;
const ALARM_SECONDS = 10;
const SOS_SECONDS = 60;
const SIGNAL_SECONDS = 9;
const DANGER_SIGNAL_SECONDS = 14;
const FRIEND_SECONDS = 1e9;
const FOREVER = 1e12;
/** Number of the signal for danger, see SIGNALS. */
const DANGER_SIGNAL = 2;
/** A mark at this height is not shown: its bee is out of sight. */
const HIDDEN_Y = -9999;
/** On a comb the mark of a body stands above it, as the player sees it, and not on top of it (cm). */
const ABOVE_HEAD = 1.5;

/** Marks that lead somewhere. In the hive they show the way around the combs. */
const LEADING_MARKS = new Set<MarkKind>(['goal', 'food', 'sos', 'corner']);
/** Where the way turns so near to the player, the next turn is shown (cm). */
const AT_TURN = 2;
/** A mark that has moved further than this since the last frame stands for something else (cm). */
const SAME_PLACE = 3;

const HIVE_ZONE = 8;
/** The dance leads to a patch, not to a point: near it the mark is no longer needed. */
const PATCH_RADIUS = 70;
const PLAN_INTERVAL_SECONDS = 0.3;
const MAX_VISITED_FLOWERS = 24;
/** Food is shown below the first value and until the second one is reached. */
const HUNGRY_ENERGY = 30;
const FED_ENERGY = 45;
const EXHAUSTED_ENERGY = 12;
const VISIBLE_RINGS = 3;
/** Parts of flights through rings that are about something else. */
const PARTS_WITHOUT_RINGS = new Set<Duty['part']>([
  'start',
  'await',
  'ready',
  'meet',
  'fetch',
  'take',
  'hold',
  'catch',
]);
/** Whoever has come this near to a friend who calls has arrived. */
const BESIDE_CALLER = 30;
/** The way to the corner of the family is shown for so long at most, or until the player is this near (s, cm). */
const CORNER_SECONDS = 180;
const AT_CORNER = 5;

const horizontalDistance = (body: Body, x: number, z: number) => Math.hypot(x - body.x, z - body.z);

/** Number of the ring that is due, or -1 while a task with rings has something else to do. */
function dueRing({ k, n, part, at }: Duty): number {
  if (!at || (part && PARTS_WITHOUT_RINGS.has(part))) return -1;
  const passed = Math.floor(n + 1e-6);
  // the load has to be lifted before the first ring
  return k === 'carry' ? passed - 1 : passed;
}

/** In some tasks of several there are rings for another one. `ahead`: how many rings come before this one. */
function isOwnRing({ k, part, rival }: Duty, ring: number, ahead: number): boolean {
  if (k === 'relay') return ahead % 2 === Number(part === 'wait');
  if (k === 'convoy') return part !== 'follow';
  if (k === 'young') return part !== 'escort';
  // in a contest both fly through all of them: the ring that the other one has reached shows how far ahead they are
  return k !== 'ringrace' || !ahead || ring !== rival;
}

/** The next turn of a way, or nothing when its end is in sight. */
function detourOf({ corners, edge, place, length }: CombWay, body: Body): Detour | undefined {
  const turn = corners.find(([x, y, z]) => Math.hypot(x - body.x, y - body.y, z - body.z) > AT_TURN) ?? corners.at(-1);
  if (!turn || !edge) return undefined;
  const [x, y, z] = turn;
  return { x, y, z, edge, place, length };
}

const mateKey = ({ n }: Mate) => `mate${n}`;
const guestKey = (id: number) => `guest${id}`;
const isMarked = ({ id, isPlaced, state }: Mate) => id > 0 && isPlaced && state !== MateState.dead;
function iconOf({ state, isCold }: Mate): string {
  if (state === MateState.down) return 'sos';
  return isCold ? 'cold' : 'friend';
}

export class Guide {
  marks = new Map<string, Mark>();
  duty: Duty | null = null;
  step: Step | null = null;
  /** Flower patch the player can dance for. */
  site: { x: number; z: number; sp: number } | null = null;
  /** Flower with golden dew, or -1. */
  gold = -1;
  /** Length of the way to the place of the step. */
  far = 0;
  /** In the hive: the way there, around the combs. */
  way: CombWay | null = null;
  /** Seconds without progress in the task. */
  idle = 0;
  private readonly world: World;
  private readonly net: Net;
  private readonly party: Party;
  /** Where another body is drawn. What the net has heard of it last is a moment ahead of the picture. */
  private readonly drawn: (id: number) => Sample | null;
  readonly finder: Finder;
  /** What comes after the work that has just ended. */
  readonly wayOn: WayOn;
  private time = 0;
  private planIn = 0;
  private isHungry = false;
  /** Flowers visited during this task. */
  private visited: number[] = [];
  /** Task, lesson and count of the last message. */
  private lastProgress = '';
  /** In the hive: where the ways led a moment ago, and around which edges. By mark. */
  private readonly lastWays = new Map<string, { edge: CombEdge; to: Vec3 }>();
  /** A friend has called: the body, and until when the way there is shown. */
  private call: { id: number; until: number } | null = null;

  constructor(world: World, net: Net, party: Party, drawn: (id: number) => Sample | null) {
    this.world = world;
    this.net = net;
    this.party = party;
    this.drawn = drawn;
    this.finder = new Finder(world, net);
    this.wayOn = new WayOn(net, this.finder);
    this.listenToTasks();
    this.listenToMeadow();
    this.listenToBees();
  }

  // ---- messages ----

  private listenToTasks() {
    const { net } = this;
    net.listen('welcome', () => {
      this.marks.clear();
      this.gold = -1;
      this.duty = null;
      this.step = null;
      this.site = null;
      this.finder.currentFlower = -1;
      this.visited = [];
      this.call = null;
    });
    net.listen('duty', (duty) => {
      const progress = `${duty.k}|${duty.step}|${duty.n}`;
      if (progress !== this.lastProgress) this.idle = 0;
      this.lastProgress = progress;
      if (this.duty?.k !== duty.k) this.visited = [];
      this.duty = duty;
      this.planIn = 0;
    });
    net.listen('me', ({ site }) => {
      this.site = site || null;
    });
  }

  private listenToMeadow() {
    const { net } = this;
    net.listen('event', (event) => this.markEvent(event));
    net.listen('evend', () => this.marks.delete('event'));
    net.listen('gold', ({ i: id, s: seconds }) => {
      const flower = this.world.flowers[id];
      if (!flower) return;
      this.gold = id;
      this.addMark('gold', 'gold', flower.x, flower.y + 5, flower.z, t('markers.gold'), seconds);
    });
    net.listen('goldgot', () => this.marks.delete('gold'));
    net.listen('death', () => this.marks.delete('gold'));
    net.listen('alarm', ({ x, y, z }) =>
      this.addMark('alarm', 'alarm', x, y + 3, z, t('markers.alarm'), ALARM_SECONDS),
    );
  }

  private markEvent({ at, zone, s, k, id }: MeadowEvent) {
    const [x, y, z] = at;
    const mark = this.addMark('event', 'event', x, zone === HIVE_ZONE ? y : y + 14, z, '', s);
    mark.icon = k;
    if (id) mark.id = id;
  }

  private listenToBees() {
    const { net, world } = this;
    net.listen('dance', ({ x, z, by }) => {
      const label = t('markers.dance', { name: by || t('menu.bee') });
      this.addMark('dance', 'dance', x, world.height(x, z) + 34, z, label, DANCE_SECONDS);
    });
    net.listen('sos', ({ id, by, x, y, z }) => {
      this.addMark(`sos${id}`, 'sos', x, y + 2, z, t('markers.hurt', { name: by }), SOS_SECONDS).id = id;
    });
    net.listen('rescued', () => {
      for (const key of this.marks.keys()) if (key.startsWith('sos')) this.marks.delete(key);
    });
    net.listen('sig', ({ id, k, x, y, z }) => {
      if (id === net.self?.id) return;
      const seconds = k === DANGER_SIGNAL ? DANGER_SIGNAL_SECONDS : SIGNAL_SECONDS;
      const mark = this.addMark(`sig${id}`, 'signal', x, y + 3, z, '', seconds);
      mark.id = id;
      mark.icon = String(k);
    });
    net.listen('call', ({ id, s }) => {
      this.call = { id, until: this.time + s };
      this.planIn = 0;
    });
    net.listen('friend', ({ id, by }) => {
      const label = t('status.friend', { name: by });
      this.addMark('friend', 'friend', 0, HIDDEN_Y, 0, label, FRIEND_SECONDS).id = id;
    });
  }

  private addMark(key: string, kind: MarkKind, x: number, y: number, z: number, label: string, seconds: number): Mark {
    const mark: Mark = { key, kind, x, y, z, label, until: this.time + seconds, world: true };
    this.marks.set(key, mark);
    return mark;
  }

  /** Leads to the corner of the family on the comb. The player has asked for it. */
  leadToCorner([x, y, z]: Vec3, family: string, color: string) {
    this.addMark('corner', 'corner', x, y, z, family, CORNER_SECONDS).color = color;
  }

  // ---- every frame ----

  /** yaw: where the player looks. */
  update(dt: number, body: Body, inside: boolean, self: SelfState, yaw: number) {
    this.time += dt;
    this.finder.hasRoomForNectar = self.nectar + self.water < 0.97;
    this.finder.hasRoomForPollen = self.pollen < 0.97 && self.resin <= 0;
    if (self.mode !== Mode.dead) this.idle += dt;
    this.markGuests();
    this.updateMarks(body);
    if (!this.marks.has('gold')) this.gold = -1;
    this.markMates();
    this.rememberFlower(body, self);
    this.planIn -= dt;
    if (this.planIn <= 0) this.planAgain(body, inside, self);
    this.followTarget();
    this.wayOn.update(dt, body, self, !inside && !this.leadsElsewhere, yaw);
    this.leadAroundCombs(body);
    const target = this.step?.target;
    this.far =
      this.way?.length ?? (target ? Math.hypot(target[0] - body.x, target[1] - body.y, target[2] - body.z) : 0);
  }

  /** The task itself leads to a flower, home, through rings, or to something that cannot wait. */
  private get leadsElsewhere(): boolean {
    const { step, duty } = this;
    if (step?.flower !== undefined || step?.messageKey === 'steps.goHome') return true;
    return step?.tone === Tone.urgent || (duty?.k ?? '') in RINGS;
  }

  private planAgain(body: Body, inside: boolean, self: SelfState) {
    this.planIn = PLAN_INTERVAL_SECONDS;
    const isHornet = self.kind === Kind.hornet;
    if (isHornet) this.markHornetHomes(body, inside);
    else this.markBeeHome(body, inside);
    this.step = this.plan(body, inside, self);
    this.setMark('goal', this.step?.target ?? null, t('markers.task'));
    // marks at the same place as the goal are left out
    this.mergeWithGoal('hive', 24);
    this.mergeWithGoal('nest', 6);
    if (this.step?.targetId !== undefined) this.marks.delete(`sos${this.step.targetId}`);
    this.isHungry = self.energy < (this.isHungry ? FED_ENERGY : HUNGRY_ENERGY);
    this.setMark('food', this.isHungry ? this.nearestFood(body, inside, isHornet) : null, t('markers.food'));
    this.mergeWithGoal('food', 6);
    const needsExit = inside && !isHornet && !this.marks.has('goal') && body.mode === Mode.fly;
    this.setMark('exit', needsExit ? this.world.gate(-8) : null, t('status.exit'));
  }

  /** In the hive most targets are behind wax: then their marks show where the way turns. */
  private leadAroundCombs(body: Body) {
    const isInHive = this.world.inHive(body.x, body.y, body.z) > 0.5;
    this.way = null;
    if (!isInHive) this.lastWays.clear();
    for (const [key, mark] of this.marks) {
      if (!LEADING_MARKS.has(mark.kind)) continue;
      const way = isInHive ? this.wayTo(key, mark, body) : null;
      mark.detour = way ? detourOf(way, body) : undefined;
      if (key === 'goal') this.way = way;
    }
  }

  private wayTo(key: string, { x, y, z }: Mark, body: Body): CombWay {
    const last = this.lastWays.get(key);
    const isSamePlace = last && Math.hypot(x - last.to[0], y - last.to[1], z - last.to[2]) < SAME_PLACE;
    const way = findCombWay(body, [x, y, z], this.world.hiveY, isSamePlace ? last.edge : null);
    if (way.edge) this.lastWays.set(key, { edge: way.edge, to: [x, y, z] });
    return way;
  }

  /** Marks expire, and follow their bees. */
  private updateMarks(body: Body) {
    for (const [key, mark] of this.marks) {
      if (mark.until < this.time) {
        this.marks.delete(key);
        continue;
      }
      if (mark.id !== undefined) this.followBee(mark, mark.id);
      if (mark.kind === 'dance' && horizontalDistance(body, mark.x, mark.z) < PATCH_RADIUS) this.marks.delete(key);
      const range = Math.hypot(mark.x - body.x, mark.y - body.y, mark.z - body.z);
      if (mark.kind === 'corner' && range < AT_CORNER) this.marks.delete(key);
    }
  }

  /** Those who wait until somebody looks after them. The one whose turn it is has the mark of the goal. */
  private markGuests() {
    const { marks, duty, step } = this;
    const waiting = (duty?.guests ?? []).filter((id) => id !== step?.targetId);
    for (const { key, kind, id } of marks.values()) {
      if (kind === 'guest' && !waiting.includes(id!)) marks.delete(key);
    }
    for (const id of waiting) {
      if (marks.has(guestKey(id))) continue;
      const mark = this.addMark(guestKey(id), 'guest', 0, HIDDEN_Y, 0, '', FOREVER);
      Object.assign(mark, { id, icon: duty!.k });
    }
  }

  /** The other members of the party, wherever they are. */
  private markMates() {
    const { party, marks } = this;
    for (const [key, mark] of marks) {
      if (mark.kind === 'mate' && !party.mates.some((mate) => isMarked(mate) && key === mateKey(mate)))
        marks.delete(key);
    }
    for (const mate of party.mates) {
      if (!isMarked(mate)) continue;
      const key = mateKey(mate);
      if (this.step?.mate === mate.id) {
        // the mark of the goal is there already
        marks.delete(key);
        continue;
      }
      const mark = marks.get(key) ?? this.addMark(key, 'mate', 0, 0, 0, mate.name, FOREVER);
      const { x, y, z } = this.placeOf(mate.id) ?? mate;
      Object.assign(mark, { x, y: y + 1.6, z, label: mate.name, color: mate.color });
      mark.icon = iconOf(mate);
      // one mark for each bee
      marks.delete(`sos${mate.id}`);
      if (marks.get('friend')?.id === mate.id) marks.delete('friend');
    }
  }

  private placeOf = (id: number) => this.drawn(id) ?? latestSample(this.net.remotes.get(id));

  private followBee(mark: Mark, id: number) {
    const place = this.placeOf(id);
    if (!place) {
      if (mark.kind === 'friend') mark.y = HIDDEN_Y;
      return;
    }
    mark.x = place.x;
    mark.y = place.y + 1.6;
    mark.z = place.z;
    const isStillHurt = place.mode === Mode.down || place.mode === Mode.held;
    if (mark.kind === 'sos' && !isStillHurt) this.marks.delete(mark.key);
  }

  private rememberFlower(body: Body, self: SelfState) {
    const isOnFlower = body.mode === Mode.walk && body.tag === Surface.flower && body.ref >= 0;
    if (!isOnFlower || this.visited.includes(body.ref)) return;
    if (!(self.pollen > 0.02 || self.nectar > 0.02)) return;
    this.visited.push(body.ref);
    if (this.visited.length > MAX_VISITED_FLOWERS) this.visited.shift();
  }

  /** A moving target is followed in every frame. */
  private followTarget() {
    const { step } = this;
    if (step?.targetId === undefined) return;
    const place = this.placeOf(step.targetId);
    if (!place) return;
    const [x, y, z] = aboveBack(place);
    step.target = [x, y - (step.below ?? 0), z];
    const goal = this.marks.get('goal');
    if (!goal) return;
    [goal.x, goal.y, goal.z] = step.target;
    if (Math.abs(place.ny) < 0.5) goal.y += ABOVE_HEAD;
  }

  // ---- marks ----

  /** Places a mark that stays until its point is null. The key is also its kind. */
  private setMark(key: MarkKind, point: Vec3 | null, label: string, world = true) {
    if (!point) {
      this.marks.delete(key);
      return;
    }
    const [x, y, z] = point;
    const mark = this.marks.get(key);
    if (mark) Object.assign(mark, { x, y, z, label, world });
    else this.marks.set(key, { key, kind: key, x, y, z, label, until: FOREVER, world });
  }

  private mergeWithGoal(key: MarkKind, distance: number) {
    const goal = this.marks.get('goal');
    const mark = this.marks.get(key);
    if (!goal || !mark) return;
    if (Math.hypot(goal.x - mark.x, goal.y - mark.y, goal.z - mark.z) < distance) this.marks.delete(key);
  }

  private markHornetHomes(body: Body, inside: boolean) {
    const gate = this.world.gate(10);
    const toHive = Math.hypot(body.x - gate[0], body.z - gate[2]);
    this.setMark('nest', inside ? null : this.finder.nest(), t('status.nest'), toHive > 0);
    this.setMark('hive', inside && toHive > 200 ? null : gate, t('status.hive'), toHive > 60);
  }

  private markBeeHome(body: Body, inside: boolean) {
    const gate = this.world.gate(10);
    const toHive = Math.hypot(body.x - gate[0], body.z - gate[2]);
    this.setMark('hive', inside ? null : gate, t('status.hive'), toHive > 45);
    this.setMark('site', inside ? null : this.patchPoint(body), t('markers.yourPatch'));
  }

  private patchPoint(body: Body): Vec3 | null {
    const { site } = this;
    if (!site || !(horizontalDistance(body, site.x, site.z) > 160)) return null;
    return [site.x, this.world.height(site.x, site.z) + 30, site.z];
  }

  // ---- the step ----

  private plan(body: Body, isInside: boolean, self: SelfState): Step | null {
    const { duty, world, net, finder, visited } = this;
    finder.currentBee = this.step?.targetId;
    if (!duty) return null;
    const mate = this.companionOf(duty);
    const hasPatch = this.site !== null;
    const context = { duty, body, self, isInside, world, net, finder, visited, hasPatch, mate };
    const step = this.wayToCaller(context) ?? planStep(context);
    const isExhausted = !(self.flags & Flag.canFly) && self.energy < EXHAUSTED_ENERGY && self.mode === Mode.walk;
    if (step && isExhausted && body.mode !== Mode.fly && !isInside)
      return { messageKey: 'steps.rest', target: null, radius: 0 };
    return step;
  }

  /** Who the task is about, besides the player: the other one of two, or whoever still has to come to the same place. */
  private companionOf({ k, mate, with: friend, team, seen = [] }: Duty): Mate | undefined {
    const { party, net } = this;
    const id = mate ?? friend;
    if (id !== undefined) return party.mateOf(id);
    const isWaiting = k === 'visit' && !!team && seen.includes(net.self?.id ?? -1);
    return isWaiting ? party.mates.find((other) => other.id > 0 && !seen.includes(other.id)) : undefined;
  }

  /** A friend has called with the signal "come here": for a while the way leads there, unless there is something urgent. */
  private wayToCaller(context: StepContext): Step | null {
    const { call, duty } = this;
    if (!call) return null;
    const mate = this.party.mateOf(call.id);
    const isBusy = duty?.who !== undefined || duty?.mate !== undefined;
    const isCalling = mate && !isBusy && this.time < call.until && context.self.mode !== Mode.cell;
    const step = isCalling ? goToMate('steps.goToMate')({ ...context, mate }) : null;
    const { x, y, z } = context.body;
    const range =
      step?.mate && step.target ? Math.hypot(...step.target.map((value, i) => value - [x, y, z][i]!)) : Infinity;
    if (step && range > BESIDE_CALLER) return step;
    this.call = null;
    return null;
  }

  /** The next rings to fly through. The first one is due now. */
  rings(): Ring[] {
    const { duty, world } = this;
    const rings: Ring[] = [];
    const count = duty ? RINGS[duty.k] : 0;
    const due = duty && count ? dueRing(duty) : -1;
    if (!duty || !count || due < 0) return rings;
    const start = wayStart(world, duty.k, duty.course);
    for (let i = due; i < count && rings.length < VISIBLE_RINGS; i++) {
      const [x, y, z, radius] = ringAt(world, duty.k, i, duty.course);
      const previous = i > 0 ? ringAt(world, duty.k, i - 1, duty.course) : start;
      const dx = x - previous[0];
      const dy = (y - previous[1]) * 0.4;
      const dz = z - previous[2];
      const length = Math.hypot(dx, dy, dz) || 1;
      const isOwn = isOwnRing(duty, i, i - due);
      const isDue = i === due || (duty.k === 'ringrace' && !isOwn);
      rings.push({ x, y, z, radius, dx: dx / length, dy: dy / length, dz: dz / length, isOwn, isDue });
    }
    return rings;
  }

  /**
   * The nearest food: a cell with honey or nectar in the hive, a flower outside.
   * A hornet also takes tree sap, and the secretion of the larvae in its nest.
   */
  private nearestFood(body: Body, inside: boolean, isHornet: boolean): Vec3 | null {
    const { finder, world } = this;
    if (inside) {
      if (isHornet) return null;
      const isFood = (cell: number) => cellType(cell) === Cell.honey || cellType(cell) === Cell.nectar;
      return finder.cellPoint(finder.cell(body, (cell) => (isFood(cell) ? 1 : 0)));
    }
    const flower = world.flowers[finder.flower(body, 'nectar')];
    const flowerPoint: Vec3 | null = flower ? [flower.x, flower.y + flower.radius * 0.3 + 1.5, flower.z] : null;
    if (!isHornet) return flowerPoint ?? world.gate(10);

    const distanceTo = ([x, y, z]: Vec3) => Math.hypot(x - body.x, y - body.y, z - body.z);
    let nearest = flowerPoint;
    let lowestCost = flowerPoint ? distanceTo(flowerPoint) : Infinity;
    for (const resin of world.resins) {
      const point = resinPoint(resin);
      const cost = distanceTo(point);
      if (cost < lowestCost) {
        lowestCost = cost;
        nearest = point;
      }
    }
    const nest = finder.nest();
    return distanceTo(nest) * 0.8 < lowestCost ? nest : nearest;
  }
}
