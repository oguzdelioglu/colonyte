// A single living being on the server: a player, a bot, the queen or a predator.

import { Mode } from '../shared/actions.ts';
import { BOND_GIFTS, bondExtra, twinStyle } from '../shared/bond.ts';
import { DASH, DOWN_BOT_S, DOWN_S, DT, JOB_AGE, JOBS, type Job, Kind, LIFE_DAYS, ROBBER } from '../shared/constants.ts';
import type { Grounding } from '../shared/grounding.ts';
import {
  BOON,
  BRANCH_POINTS,
  type Branch,
  GIFT,
  GIFT_AT,
  pointsIn,
  type Tree,
  wayToAbility,
} from '../shared/lineage.ts';
import { type Body, newBody } from '../shared/move.ts';
import {
  EntFlag,
  type NetEntity,
  type NetInput,
  packAngle,
  packDirection,
  packLook,
  packPosition,
  surfaceBasis,
} from '../shared/protocol.ts';
import { crownStyle } from '../shared/results.ts';
import { clamp } from '../shared/rng.ts';
import { SYNERGIES, SYNERGY, type SynergyName } from '../shared/synergy.ts';
import { WILD } from '../shared/wild.ts';
import type { GoldenDew } from './acts/golden-dew.ts';
import type { Brain } from './bots.ts';
import type { Client } from './client.ts';
import type { Grapple } from './combat/grapple.ts';
import type { RaceRun } from './duty/race.ts';
import { adopt, type Duty } from './duty.ts';
import { isNewcomer } from './game/newcomers.ts';
import { lineagePoints } from './lineage.ts';
import type { Profile } from './persist.ts';

/** The last productive source of food, which a dance describes. */
export interface Site {
  x: number;
  z: number;
  /** species of the flower */
  sp: number;
  /** how much was gathered there */
  q: number;
}

/**
 * The player to whom a body belongs, also while the connection is lost. After a change of the side an account has two
 * bodies for a while, which share the profile.
 */
export interface Owner {
  /** of the account */
  id: string;
  profile: Profile;
}

/** Mastery that goes with the experience in a job, 0..5. */
export const levelFor = (experience: number) =>
  Math.min(MAX_JOB_LEVEL, Math.floor(Math.sqrt(experience / FIRST_LEVEL_XP)));

export const neutral = (): NetInput => ({ seq: 0, wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 });

/** Number of past ticks whose positions are kept. */
export const HISTORY_TICKS = 32;

/** How fast the usual delay of a player follows the current one, per tick, and the largest correction (ticks). */
const OWED_SHARE = 0.05;
const MAX_OWED = 3;

/** Fields that are stored with the life of a player. */
const SAVED_FIELDS = [
  'energy',
  'heat',
  'hp',
  'wear',
  'wet',
  'age',
  'nectar',
  'pollen',
  'pollenSp',
  'water',
  'resin',
  'wax',
  'jelly',
  'dust',
  'prey',
  'trait',
  'site',
  'born',
  'perks',
  'picks',
  'haul',
  'sinceGold',
  'surge',
  'surgeSeconds',
  'streak',
  'choice',
  'inherited',
] as const;
type SavedField = (typeof SAVED_FIELDS)[number];

/** A life in the database. Older entries may lack fields. */
export type SavedLife = Partial<Pick<Entity, SavedField | 'stat' | 'duty'>> & { xp?: Partial<Record<Job, number>> };

/** Full health of each kind. Those not listed have 100. */
export const MAX_HP: Record<number, number> = {
  [Kind.queen]: 260,
  [Kind.spider]: 60,
  ...Object.fromEntries(Object.entries(WILD).map(([kind, spec]) => [kind, spec.hp])),
};

/** Up to this age of the first life nobody asks a player for help in a fight, in bee days. */
const ROOKIE_DAYS = 3;
const ROBBER_HP = 60;
const MAX_JOB_LEVEL = 5;
/** Experience for the first level. Level n needs n² times as much. */
const FIRST_LEVEL_XP = 12;
const SPEEDUP_PER_LEVEL = 0.1;
/** The jobs inside the hive, which the branch of that name makes faster. */
const HIVE_JOBS: ReadonlySet<Job> = new Set<Job>(['cleaner', 'nurse', 'builder']);
/** Work rate outside the natural age of a job. */
const UNSUITED_AGE_RATE = 0.72;
/** A bee that was fed for this long hears by whom. */
const FED_NOTICE_SECONDS = 0.6;
/** Distance is added to the statistics in portions of this size, in cm. */
const TRAVEL_PORTION = 500;
/** Food gathered at a site before it is worth a dance. */
export const MIN_SITE_YIELD = 1.5;
const HUNGRY_ENERGY = 28;

function restoreField<Field extends SavedField>(entity: Entity, saved: SavedLife, field: Field) {
  const value = saved[field];
  if (value !== undefined) entity[field] = value as Entity[Field];
}

export class Entity {
  id: number;
  kind: number;
  /** a robber bee from another colony: looks like a bee, but nobody here counts it as one */
  isRival = false;
  /** comes and goes with a task, like a young bee on its first flight: nobody counts it, and nobody can touch it */
  isGuest = false;
  name = '';
  /** seed of the individual looks */
  looksSeed = 0;
  body: Body;
  client: Client | null = null;
  bot: Brain | null = null;
  /** removed from the world */
  gone = false;

  // ---- input ----
  input: NetInput = neutral();
  prevBtn = 0;
  lastBtn = 0;
  /** the tick in which the use key was last pressed: several inputs can arrive in one tick, or none */
  usedAt = -1;
  queue: NetInput[] = [];
  /** number of the last input that was applied */
  ack = 0;
  /** input steps the player may still take, which prevents speed cheats */
  budget = 4;
  /** Ticks without input minus surplus inputs: the inputs of a player do not arrive evenly. And its usual value. */
  private owed = 0;
  private usuallyOwed = 0;
  /** seconds without input */
  idle = 0;

  // ---- current action ----
  act = 0;
  actSeconds = 0;
  actUntil = 0;

  // ---- vital values ----
  energy = 85;
  heat = 36;
  hp = 100;
  wear = 0;
  wet = 0;
  age = 0;
  speed = 1;
  /** the same as the body alone allows it, and what a task for two makes of it: both are factors */
  ownSpeed = 1;
  handicap = 1;
  canFly = true;
  /** why it cannot */
  grounding: Grounding | null = null;
  /** 0 outside … 1 inside the hive or the nest */
  inside = 0;
  sheltered = false;
  /** no wind blows here: whoever waits at the start of a contest stays there */
  isInLee = false;
  /** Share of every blow that gets through: less for a queen among her swarm and for a guest whom many fight. */
  shield = 1;

  // ---- loads (0..1) ----
  nectar = 0;
  /** part of it that was taken out of the stores, which earns nothing when it goes back there */
  drawn = 0;
  pollen = 0;
  pollenSp = 0;
  water = 0;
  resin = 0;
  wax = 0;
  jelly = 0;
  dust = 0;

  // ---- display ----
  hint = 0;
  hintTarget = 0;
  workProgress = 0;
  meter = 0;
  alarm = 0;
  flags = 0;

  // ---- interaction ----
  holder: Entity | null = null;
  holding: Entity | null = null;
  cling: Entity | null = null;
  clingers = new Set<Entity>();
  struggle = 0;
  /** seconds left while wounded, or until the body disappears */
  downSeconds = 0;
  lastHurt = -99;
  /** the last time that saving it was rewarded */
  savedAt = -1e9;
  attackCooldown = 0;
  /** an attack on its way: seconds until it touches, and whom it was aimed at */
  strikeIn = 0;
  strikeTarget: Entity | null = null;
  /** the wrestling match it is in */
  grapple: Grapple | null = null;
  stun = 0;
  /** temperature in the middle of a heat ball, °C */
  ballTemperature = 33;
  /** seconds until the next sting out of the ball, the next damage by its heat, and the next time it can shake bees off */
  ballStingIn = 0;
  ballHeatIn = 0;
  shakeCooldown = 0;
  /** a bee that was thrown off, or has just wrestled, cannot hold on again before this game time */
  clingPauseEnds = 0;
  prey = 0;
  preyId = 0;
  /** poison of stings in the body, 0..1: it slows down */
  venom = 0;
  lastBy: Entity | null = null;
  /** number of the web that holds it, or -1 */
  web = -1;
  warned = false;
  /** the last time a bot hunter went after it */
  hunted = -1e9;
  /** a new player who has attacked a hornet or a robber: seconds until the protection returns */
  provoked = 0;
  heldSeconds = 0;
  clingSeconds = 0;
  /** its place on the hornet it clings to */
  seat = 0;

  // ---- dash, counter strike, perks ----
  /** cooldown of the dash; 0: cannot dash now */
  dash = 0;
  /** strikes are powerful until this time */
  riposte = -1;
  perks: string[] = [];
  /** perks still to be chosen */
  picks = 0;
  /** perks on offer */
  choice: string[] = [];

  // ---- lineage of the player, see lineage.ts ----
  /** points in the branches of this side */
  tree: Tree = {};
  /** level of the lineage; 0 for bots */
  kin = 0;
  /** the chosen look, as others are told */
  style = 0;
  /** experience with which this life began */
  inherited: Partial<Record<Job, number>> = {};
  /** the last time a sting made the dash ready again */
  sprungAt = -99;
  /** works faster until this time, next to somebody who carries the others along */
  cheeredUntil = -1;

  // ---- warmth of a friend ----
  /** somebody presses against it and shivers: until this time, and as fast as its own shivering or faster */
  warmedUntil = -1;
  warmedBy = 1;
  /** loses its warmth more slowly until this time */
  cosyUntil = -1;

  // ---- company, see game/bond.ts ----
  /** step of the strongest bond with somebody of the party who is beside it now, and with one who is anywhere here */
  bondBeside = 0;
  /** its player was the best one of last week (see game/weeks.ts) */
  isChampion = false;
  bondAnywhere = 0;

  // ---- duties ----
  /** duties finished in a row */
  streak = 0;
  /** tasks collected for a drop of royal jelly, and seconds that one still works, see acts/surge.ts */
  surge = 0;
  surgeSeconds = 0;
  /** no message about the storm before this game time */
  nextStormWarning = 0;
  offers: Duty[] = [];
  offerEndsAt = 0;
  cargo = 0;
  /** who hit it and when: they share the reward of the hunt */
  hitters = new Map<Entity, number>();

  // ---- timed work ----
  /** start of the bright zone; 0: no timed work */
  zoneStart = 0;
  /** width of the bright zone */
  zoneWidth = 0;
  /** speed of the ring, per second */
  pace = 0;
  /** well-timed releases in a row */
  wellTimedInRow = 0;
  /** the key has to be released before the next unit */
  mustRelease = false;
  /** what the current press is working on and for how long: hint, target, seconds */
  currentPress: [number, number, number] | null = null;
  work = 0;
  flow = 0;
  /** continuous work: how much there was to do when it began, 0 before that */
  workFrom = 0;

  // ---- work, duty and identity ----
  lastFlower = -1;
  /** the flowers that it has just emptied: they have to refill before it is worth drinking or collecting there again */
  drained = { nectar: -1, pollen: -1 };
  /** different flowers visited since the last delivery, see acts/haul.ts */
  haul: number[] = [];
  /** a flower nearby with golden dew, and the flowers visited since the last one, see acts/golden-dew.ts */
  gold: GoldenDew | null = null;
  sinceGold: number[] = [];
  /** the race that is going on, and the one whose record the player has been told */
  race: RaceRun | null = null;
  toldRace: Duty | null = null;
  stat: Record<string, number> = {};
  duty: Duty | null = null;
  /** how long the duty has been impossible, in seconds */
  impossibleSeconds = 0;
  /** the last duties that were given, newest first */
  recentDuties: string[] = [];
  /** the last zone a duty led to */
  lastZone = -1;
  /** when each kind of urgent duty was last given */
  called: Record<string, number> = {};
  trait = '';
  owner: Owner | null = null;
  /** without its player: seconds until it leaves the world, wherever it is */
  orphan = 0;
  cell = -1;
  circuits = 0;
  private fedSeconds = 0;
  private fedById = -1;
  private lastSummary = '';
  private untoldDistance = 0;
  /** animation that belongs to the current work */
  busy = 0;
  /** an exhausted player: the comb offers nothing but food and rest */
  weak = false;
  cause = '';
  site: Site | null = null;
  xp: Record<Job, number> = { cleaner: 0, nurse: 0, builder: 0, guard: 0, forager: 0 };
  /** positions of the last ticks: x, y, z */
  positionHistory = new Float32Array(HISTORY_TICKS * 3);
  net: NetEntity;
  born = Date.now();

  constructor(id: number, kind: number) {
    this.id = id;
    this.kind = kind;
    this.body = newBody(kind);
    this.looksSeed = (id * 37) & 255;
    this.net = {
      id,
      kind,
      name: '',
      looksSeed: this.looksSeed,
      px: 0,
      py: 0,
      pz: 0,
      mode: 0,
      act: 0,
      actAge: 0,
      carrier: 0,
      seat: 0,
      o0: 0,
      o1: 0,
      o2: 0,
      look: 0,
      hp: 0,
      flags: 0,
      kin: 0,
      style: 0,
    };
  }

  // ---- state ----
  /** A bee of this colony. */
  get isBee() {
    return this.kind === Kind.bee && !this.isRival;
  }
  /** What the players are told it is. */
  get foeKind() {
    return this.isRival ? ROBBER : this.kind;
  }
  get isHornet() {
    return this.kind === Kind.hornet;
  }
  get alive() {
    return this.body.mode !== Mode.dead;
  }
  /** Alive and not wounded. */
  get isOnFeet() {
    return this.body.mode !== Mode.dead && this.body.mode !== Mode.down;
  }
  /** Held, trapped, wrestling, surrounded or wounded. */
  get isInTrouble() {
    return this.hp <= 0 || !!this.holder || this.web >= 0 || !!this.grapple || this.clingers.size > 0;
  }
  /**
   * On the way home while its player is away: nobody can touch it, and the way does it no harm. What had begun before
   * takes its course.
   */
  get isUntouchable() {
    return this.isGuest || (!!this.owner && !!this.bot && !this.isInTrouble);
  }
  /** A player in the first days of the first life who has never used the sting: nobody counts on such a bee in a fight. */
  get rookie() {
    return !!this.owner && this.owner.profile.meta.lives === 0 && this.age < ROOKIE_DAYS && !this.stat.sting;
  }
  /** The bee of a new player: hornets and robbers leave it alone, unless it has just attacked one of them. */
  get isProtected() {
    return this.provoked <= 0 && isNewcomer(this);
  }
  /** Belongs to the profile of a child, see game/children.ts. */
  get isChild() {
    return !!this.owner?.profile.meta.child;
  }
  get maxHp() {
    return this.isRival ? ROBBER_HP : (MAX_HP[this.kind] ?? 100);
  }
  /** Factor on the size of the crop, and on that of the baskets. */
  get cropFactor() {
    return (this.has('crop') ? 1.2 : 1) * this.basketFactor;
  }
  get basketFactor() {
    return 1 + BOON.honey.load * this.boon('honey');
  }
  get dashCool() {
    return this.has('quick') ? DASH.quick : DASH.cool;
  }
  get canDashTwice() {
    return this.hasGift('wing', 1);
  }
  /** Natural length of this life, in bee days. */
  get lifeDays() {
    return LIFE_DAYS + (this.hasGift('endurance', 1) ? GIFT.days : 0);
  }
  /** Time for a rescue when it lies wounded, in seconds. */
  get rescueSeconds() {
    if (!this.owner) return DOWN_BOT_S;
    const { step, seconds } = BOND_GIFTS.care;
    return DOWN_S + (this.hasGift('endurance', 0) ? GIFT.wounded : 0) + (this.bondAnywhere >= step ? seconds : 0);
  }
  /** The branch of the inheritance that counts in a fight. */
  private get fightingBranch() {
    return this.isHornet ? 'claw' : 'sting';
  }
  /** Inherited factor on the damage of its own blows, and on that of the blows it takes. */
  get strength() {
    return 1 + BOON[this.fightingBranch].damage * this.boon(this.fightingBranch);
  }
  get toughness() {
    return 1 - BOON[this.fightingBranch].wounds * this.boon(this.fightingBranch);
  }
  /** Prey that a hornet can carry at once. */
  get preyLimit() {
    return this.hasGift('claw', 1) ? GIFT.prey : 1;
  }
  /** Factor on the experience of every work. */
  get learning() {
    return (
      (this.has('wise') ? 1.15 : 1) + (this.combines('insight') ? SYNERGY.insight : 0) + bondExtra(this.bondBeside)
    );
  }
  /** Beside the other one of the strongest bond both look alike. */
  private get isTwin() {
    return this.bondBeside >= BOND_GIFTS.twins.step;
  }
  /** What everybody sees. The crown of the best player of last week takes the place of a flower. */
  private get shownStyle() {
    const style = this.isTwin ? twinStyle(this.style) : this.style;
    return this.isChampion ? crownStyle(style) : style;
  }

  /** Whether a button was pressed in this step. */
  pressed(button: number) {
    return (this.input.btn & button) !== 0 && (this.prevBtn & button) === 0;
  }
  held(button: number) {
    return (this.input.btn & button) !== 0;
  }
  /** Whether it was born with the perk or has chosen it. */
  has(perk: string) {
    return this.trait === perk || this.perks.includes(perk);
  }
  /** How far a branch of the inheritance has grown, 0..1. */
  boon(branch: Branch) {
    return pointsIn(this.tree, branch) / BRANCH_POINTS;
  }
  /** Whether the first (0) or the second gift (1) of a branch works. */
  hasGift(branch: Branch, index: 0 | 1) {
    return pointsIn(this.tree, branch) >= GIFT_AT[index];
  }
  /** Whether it has both perks of a pair. */
  combines(synergy: SynergyName) {
    const [first, second] = SYNERGIES[synergy];
    return this.has(first) && this.has(second);
  }

  // ---- progress ----
  /** Counts food from another mouth. Who gives it is told once. */
  fedBy(feeder: Entity, dt: number) {
    this.fedSeconds += dt;
    if (this.fedSeconds > FED_NOTICE_SECONDS && this.fedById !== feeder.id) {
      this.fedById = feeder.id;
      this.fedSeconds = 0;
      this.client?.event({ t: 'fed', by: feeder.name });
    }
  }
  /** Adds the way covered to the statistics, which are kept in metres. */
  travel(dt: number) {
    const { vx, vy, vz } = this.body;
    this.untoldDistance += Math.hypot(vx, vy, vz) * dt;
    if (this.untoldDistance > TRAVEL_PORTION) {
      this.stat.dist = (this.stat.dist ?? 0) + this.untoldDistance / 100;
      this.untoldDistance = 0;
    }
  }
  /** Mastery of a job, 0..5. */
  level(job: Job) {
    return levelFor(this.xp[job]);
  }
  /** What this life has added to the inherited experience in a job. */
  private earned(job: Job) {
    return Math.max(0, this.xp[job] - (this.inherited[job] ?? 0));
  }
  /** Experience of this life in all jobs. */
  get experience() {
    return JOBS.reduce((sum, job) => sum + this.earned(job), 0);
  }
  /** Mastery in a fight, 0..5: only what was learned in this life counts, so that no opponent is born a master. */
  get fighting() {
    return levelFor(this.earned('guard'));
  }
  /** Work rate: a job that suits the age goes faster, and so do mastery and a grown branch of the inheritance. */
  skill(job: Job) {
    const [from, to] = JOB_AGE[job];
    const suitability = this.age >= from - 0.5 && this.age <= to + 0.5 ? 1 : UNSUITED_AGE_RATE;
    return suitability * (1 + SPEEDUP_PER_LEVEL * this.level(job)) * this.boonOn(job);
  }
  private boonOn(job: Job) {
    if (HIVE_JOBS.has(job)) return 1 + BOON.hive.work * this.boon('hive');
    return job === 'forager' ? 1 + BOON.honey.gathering * this.boon('honey') : 1;
  }

  // ---- storage ----
  /** The life as it is stored. The names of the fields are those in the database. */
  save(): SavedLife {
    const saved: Record<string, unknown> = { xp: this.xp, stat: this.stat, duty: this.duty };
    for (const field of SAVED_FIELDS) saved[field] = this[field];
    return saved;
  }
  load(saved: SavedLife) {
    for (const field of SAVED_FIELDS) restoreField(this, saved, field);
    this.xp = { ...this.xp, ...saved.xp };
    this.stat = { ...saved.stat };
    this.duty = saved.duty ?? null;
    adopt(this);
  }

  // ---- messages ----
  /**
   * Once per second: tells the player about mastery, food site, streak and lineage when something has changed.
   * isNewPage: nothing has been told yet, even if the bee was there before the page.
   */
  sendSummary(isNewPage = false) {
    if (!this.client) return;
    const { site, owner } = this;
    const hasPerks = this.perks.length + this.picks;
    const message = {
      t: 'me',
      xp: Object.values(this.xp).map((points) => Math.round(points)),
      trait: this.trait,
      perks: this.perks,
      picks: this.picks,
      streak: this.streak,
      site: site && site.q > MIN_SITE_YIELD ? { x: Math.round(site.x), z: Math.round(site.z), sp: site.sp } : 0,
      next: +wayToAbility(this.experience, this.kin, hasPerks).toFixed(2),
      kin: this.kin,
      pts: owner ? lineagePoints(owner.profile) : 0,
      tree: this.tree,
      style: this.shownStyle,
      days: this.lifeDays,
    };
    const summary = JSON.stringify(message);
    if (summary === this.lastSummary && !isNewPage) return;
    this.lastSummary = summary;
    this.client.event(message);
  }

  // ---- movement ----
  setAct(act: number, until = 0) {
    if (this.act !== act) {
      this.act = act;
      this.actSeconds = 0;
    }
    this.actUntil = until;
  }
  /** The one that moves this body along: the hornet it clings to, or whoever holds it. */
  get carrier(): Entity | null {
    return this.cling ?? this.holder;
  }
  /** Squared distance to a point. */
  distanceSquaredTo(point: { x: number; y: number; z: number }) {
    const x = this.body.x - point.x;
    const y = this.body.y - point.y;
    const z = this.body.z - point.z;
    return x * x + y * y + z * z;
  }
  record(tick: number) {
    const offset = (tick % HISTORY_TICKS) * 3;
    this.positionHistory[offset] = this.body.x;
    this.positionHistory[offset + 1] = this.body.y;
    this.positionHistory[offset + 2] = this.body.z;
  }
  /** Lag compensation: the position at an earlier tick. */
  positionAt(tick: number, now: number): [number, number, number] {
    const recorded = Math.max(now - HISTORY_TICKS + 1, Math.min(now, Math.round(tick)));
    const offset = (recorded % HISTORY_TICKS) * 3;
    return [this.positionHistory[offset]!, this.positionHistory[offset + 1]!, this.positionHistory[offset + 2]!];
  }

  // ---- network view ----
  /** Counts how many inputs of the player were used in this tick. */
  countInputs(applied: number) {
    this.owed += 1 - applied;
    this.usuallyOwed += (this.owed - this.usuallyOwed) * OWED_SHARE;
  }
  /**
   * Seconds by which the body is behind an even movement. Its player is right to be there, but the others would see it
   * stop and jump whenever the network delivers late.
   */
  get secondsBehind(): number {
    if (!this.client || (this.body.mode !== Mode.fly && this.body.mode !== Mode.walk)) return 0;
    return Math.max(-MAX_OWED, Math.min(MAX_OWED, this.owed - this.usuallyOwed)) * DT;
  }
  /** Refreshes what other players see, once per snapshot. */
  refresh() {
    const { net, body } = this;
    net.name = this.name;
    net.looksSeed = this.looksSeed;
    const behind = this.secondsBehind;
    net.px = packPosition(body.x + body.vx * behind);
    net.py = packPosition(body.y + body.vy * behind);
    net.pz = packPosition(body.z + body.vz * behind);
    net.mode = body.mode;
    net.act = this.act;
    net.actAge = Math.min(255, Math.round(this.actSeconds * 15));
    net.carrier = this.carrier?.id ?? 0;
    net.seat = this.seat;
    this.refreshOrientation();
    net.look = packLook(
      this.pollen,
      this.pollenSp,
      this.nectar,
      clamp(this.age / this.lifeDays),
      this.wet,
      this.kind === Kind.hornet ? clamp((this.ballTemperature - 34) / 12) : clamp((this.heat - 38) / 6),
      this.dust,
      this.wear,
    );
    net.hp = Math.round(clamp(this.hp / this.maxHp) * 250);
    net.kin = this.kin;
    net.style = this.shownStyle;
    net.flags =
      (this.bot ? EntFlag.bot : 0) |
      (this.alarm > 0 ? EntFlag.alarm : 0) |
      (this.holding || this.prey > 0 ? EntFlag.carrying : 0) |
      (this.energy < HUNGRY_ENERGY && this.isBee ? EntFlag.hungry : 0) |
      (this.cargo > 0 ? EntFlag.cargo : 0) |
      (this.isUntouchable || this.isProtected || this.isChild ? EntFlag.spared : 0) |
      (this.isRival ? EntFlag.rival : 0);
  }
  /** In flight only the yaw is sent, on a surface its normal and the direction on it. */
  private refreshOrientation() {
    const { net, body } = this;
    if (body.mode === Mode.fly) {
      net.o0 = packAngle(Math.atan2(-body.hx, -body.hz));
      net.o1 = 0;
      net.o2 = 0;
      return;
    }
    const [normalU, normalV] = packDirection(body.nx, body.ny, body.nz);
    const [ux, uy, uz, vx, vy, vz] = surfaceBasis(body.nx, body.ny, body.nz);
    const alongU = body.hx * ux + body.hy * uy + body.hz * uz;
    const alongV = body.hx * vx + body.hy * vy + body.hz * vz;
    net.o0 = packAngle(Math.atan2(alongV, alongU));
    net.o1 = normalU & 255;
    net.o2 = normalV & 255;
  }
}
