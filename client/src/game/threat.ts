// Sense of danger: finds enemies and prey around the player, who of them is after the player and when it will strike.
// The markers, the warning to dodge and the attack aid use this.

import { Mode } from '../../../shared/actions.ts';
import { Kind, ROBBER } from '../../../shared/constants.ts';
import { EntFlag, Flag } from '../../../shared/protocol.ts';
import { WILD, type WildKey } from '../../../shared/wild.ts';
import type { Web } from '../../../shared/world.ts';
import type { ServerMessages } from '../net/messages.ts';
import type { MovingSample, Remote } from '../net/net.ts';
import { isChild } from '../ui/people.ts';
import type { GameClient } from './game.ts';

/** All animals that hurt somebody, or can be hurt. */
type Opponent = Exclude<WildKey, 'beetle' | 'butterfly'>;
export type ThreatKind = 'hornet' | 'spider' | 'frog' | 'bird' | 'web' | 'bee' | 'robber' | 'queen' | Opponent;
export interface Threat {
  id: number;
  kind: ThreatKind;
  x: number;
  y: number;
  z: number;
  /** Distance. */
  distance: number;
  /** It is after the player. */
  isHunting: boolean;
  /** Health 0..1, or -1 when it is unknown. */
  hp: number;
  name: string;
  bot: boolean;
  /** Can be caught or stung. */
  prey: boolean;
  /** Harmless prey. */
  isHarmless: boolean;
}
/** Warning before a blow: it lands when `t` reaches `s` seconds. */
export interface Aim {
  id: number;
  kind: ThreatKind;
  elapsed: number;
  seconds: number;
}

/** Largest distance at which something is shown. Hidden animals (crab spider, grub, ant) are seen only from near. */
const SIGHT: Record<ThreatKind, number> = {
  hornet: 420,
  spider: 60,
  frog: 150,
  bird: 430,
  web: 75,
  bee: 130,
  robber: 140,
  queen: 260,
  crab: 26,
  mantis: 120,
  lizard: 130,
  dragonfly: 260,
  ant: 40,
  moth: 60,
  grub: 45,
  mouse: 60,
};
/** The animals of the task are seen from at least this far. */
const QUARRY_SIGHT = 170;
/** With bee vision or as a scout, animals are seen from further away. */
const KEEN_SIGHT = { least: 90, factor: 1.4 } as const;

export const KIND_OF: Record<number, ThreatKind> = {
  [Kind.hornet]: 'hornet',
  [Kind.spider]: 'spider',
  [Kind.frog]: 'frog',
  [Kind.bird]: 'bird',
  [Kind.crab]: 'crab',
  [Kind.mantis]: 'mantis',
  [Kind.dragonfly]: 'dragonfly',
  [Kind.lizard]: 'lizard',
  [Kind.moth]: 'moth',
  [Kind.ant]: 'ant',
  [Kind.grub]: 'grub',
  [Kind.mouse]: 'mouse',
  [ROBBER]: 'robber',
};
const MEEK_KINDS = new Set<ThreatKind>(['moth', 'grub', 'queen']);
/** They leave new players alone. */
const SPARING_KINDS = new Set<ThreatKind>(['hornet', 'robber']);
/** What can get into the hive. */
const INTRUDERS = new Set<ThreatKind>(['hornet', 'bee', 'robber', 'moth', 'ant', 'mouse']);

/** Kinds that a task is looking for. */
export const QUARRY: Record<string, ThreatKind[]> = {
  crab: ['crab'],
  mantis: ['mantis'],
  lizard: ['lizard'],
  dragonfly: ['dragonfly'],
  ant: ['ant'],
  moth: ['moth'],
  grub: ['grub'],
  dodge: ['mantis', 'lizard', 'dragonfly'],
  defend: ['hornet'],
  decoy: ['mantis', 'lizard', 'dragonfly'],
  harvest: ['robber'],
};

/** Messages about an attacker, and for how many seconds it counts as being after the player. */
const HOT_SECONDS = { hunt: 6, chase: 2.6, frog: 4, bird: 5, hurt: 4, stalk: 5, aim: 3.5 } as const;
/** The warning stays a little longer than the blow takes. */
const AIM_GRACE_SECONDS = 0.25;
const MAX_HEALTH_LEVEL = 250;
/** A hornet sees only the nearest bees. */
const MAX_BEES_FOR_HORNET = 5;

/** What the player perceives in this frame. */
interface Senses {
  isBee: boolean;
  isInside: boolean;
  isKeen: boolean;
  /** New players are protected. */
  isSpared: boolean;
  /** Hornet players leave a child alone, and the other way round. */
  isChild: boolean;
  quarry: ThreatKind[];
}

export class Threats {
  /** Everything in sight, the nearest first. */
  list: Threat[] = [];
  /** The nearest and most dangerous one: the light at the edge of the screen follows it. */
  worst: Threat | null = null;
  /** The attack that is aimed at the player right now. */
  aim: Aim | null = null;
  private readonly game: GameClient;
  /** Until when somebody is after the player, by id. */
  private readonly hotUntil = new Map<number, number>();
  private readonly senses: Senses = {
    isBee: true,
    isInside: false,
    isKeen: false,
    isSpared: false,
    isChild: false,
    quarry: [],
  };
  private time = 0;

  constructor(game: GameClient) {
    this.game = game;
    this.listen();
  }

  private listen() {
    const { net } = this.game;
    for (const name of Object.keys(HOT_SECONDS) as (keyof typeof HOT_SECONDS)[]) {
      net.listen(name, (message: { id?: number }) => {
        if (message.id) this.hotUntil.set(message.id, this.time + HOT_SECONDS[name]);
      });
    }
    net.listen('aim', (message) => this.startAim(message));
    const endAim = (message: { id?: number }) => {
      if (!message.id || message.id === this.aim?.id) this.aim = null;
    };
    net.listen('unaim', endAim);
    net.listen('dodge', endAim);
    net.listen('hurt', endAim);
    net.listen('welcome', () => {
      this.hotUntil.clear();
      this.list = [];
      this.worst = null;
      this.aim = null;
    });
  }

  private startAim({ id, k, s }: ServerMessages['aim']) {
    const travelSeconds = Math.min(0.12, this.game.net.rtt / 2000);
    this.aim = { id, kind: KIND_OF[k] ?? 'hornet', elapsed: 0, seconds: Math.max(0.2, s - travelSeconds) };
  }

  update(dt: number) {
    this.time += dt;
    this.stepAim(dt);
    const { game } = this;
    const { self } = game;
    this.list = [];
    this.worst = null;
    if (!self || self.mode === Mode.dead) {
      this.aim = null;
      return;
    }
    const { x, y, z } = game.predictor.view;
    const { senses } = this;
    senses.isBee = self.kind !== Kind.hornet;
    senses.isInside = game.world.inHive(x, y, z) > 0.5;
    senses.isKeen = game.vision > 0.5 || game.has('scout');
    senses.isSpared = (self.flags & Flag.spared) !== 0;
    senses.isChild = isChild();
    senses.quarry = QUARRY[game.guide.duty?.k ?? ''] ?? [];
    for (const [id, remote] of game.net.remotes) this.addAnimal(id, remote);
    if (!senses.isInside) this.addWebs();
    this.list.sort((a, b) => a.distance - b.distance);
    if (!senses.isBee) this.keepNearestBees();
    this.findWorst();
  }

  private stepAim(dt: number) {
    const { aim } = this;
    if (!aim) return;
    aim.elapsed += dt;
    if (aim.elapsed > aim.seconds + AIM_GRACE_SECONDS) this.aim = null;
  }

  private addAnimal(id: number, { net }: Remote) {
    const { senses } = this;
    const kind = threatKind(net.kind, senses.isBee, !!(net.flags & EntFlag.rival));
    if (!kind || (senses.isChild && kind === 'hornet' && !(net.flags & EntFlag.bot))) return;
    if (kind === 'grub' && senses.isBee && !senses.quarry.includes('grub')) return;
    const place = this.game.seen(id);
    if (!place || isOutOfPlay(net.kind, place.mode)) return;
    const headHeight = WILD[net.kind]?.head ?? 0;
    const x = place.x + place.nx * headHeight;
    const y = place.y + place.ny * headHeight;
    const z = place.z + place.nz * headHeight;
    const { view } = this.game.predictor;
    const distance = Math.hypot(x - view.x, y - view.y, z - view.z);
    const isHot = (this.hotUntil.get(id) ?? 0) > this.time;
    if (distance > sightOf(kind, net.kind, senses) && !isHot) return;
    if ((kind === 'bee' || kind === 'queen') && this.isSafeBee(net.flags, place)) return;
    if (senses.isInside && !INTRUDERS.has(kind)) return;
    if (!senses.isInside && kind === 'moth') return;
    const hasHealth = net.kind <= Kind.queen || net.kind === Kind.spider || net.kind >= Kind.crab;
    this.list.push({
      id,
      kind,
      x,
      y,
      z,
      distance,
      isHunting: isHot,
      hp: hasHealth ? net.hp / MAX_HEALTH_LEVEL : -1,
      name: net.name,
      bot: !!(net.flags & EntFlag.bot),
      prey: net.kind !== Kind.frog && net.kind !== Kind.bird,
      isHarmless: MEEK_KINDS.has(kind),
    });
  }

  /** A hornet cannot hunt its friends, new players, bees that are held already, or bees in the hive. */
  private isSafeBee(flags: number, place: MovingSample) {
    if (flags & (EntFlag.friend | EntFlag.spared) || place.mode === Mode.held) return true;
    return this.game.world.inHive(place.x, place.y, place.z) > 0.5;
  }

  private addWebs() {
    const { webs } = this.game.world;
    for (let index = 0; index < webs.length; index++) this.addWeb(webs[index]!, index);
  }

  /** A web is shown on its own only when its spider is not in sight. */
  private addWeb(web: Web, index: number) {
    const { game, list } = this;
    if (!game.scene.critters.activeWebs[index]) return;
    const { view } = game.predictor;
    const distance = Math.hypot(web.x - view.x, web.y - view.y, web.z - view.z);
    if (!(distance < SIGHT.web)) return;
    const hasSpider = list.some((q) => q.kind === 'spider' && Math.hypot(q.x - web.x, q.z - web.z) < web.r + 3);
    if (hasSpider) return;
    list.push({
      id: -1 - index,
      kind: 'web',
      x: web.x,
      y: web.y,
      z: web.z,
      distance,
      isHunting: false,
      hp: -1,
      name: '',
      bot: true,
      prey: false,
      isHarmless: false,
    });
  }

  private keepNearestBees() {
    const { list } = this;
    for (let i = list.length - 1; i >= MAX_BEES_FOR_HORNET; i--) if (list[i]!.kind === 'bee') list.splice(i, 1);
  }

  private findWorst() {
    let highest = 0;
    for (const threat of this.list) {
      if (threat.kind === 'bee' || threat.kind === 'web' || threat.isHarmless) continue;
      if (this.senses.isSpared && SPARING_KINDS.has(threat.kind) && !threat.isHunting) continue;
      const nearness = 1 - threat.distance / alarmDistance(threat);
      const danger = Math.max(0, nearness) * (threat.isHunting ? 1 : 0.55);
      if (danger > highest) {
        highest = danger;
        this.worst = threat;
      }
    }
  }

  /** The nearest enemy that is after the player. */
  get hunter() {
    return this.list.find((threat) => threat.isHunting && threat.kind !== 'web' && !threat.isHarmless) ?? null;
  }
}

/**
 * Bees fear hornets and the robbers of another colony. Hornets hunt all bees, and the queen of a swarm that is on its way.
 * The rest of the meadow is a threat to both.
 */
function threatKind(entityKind: number, isBee: boolean, isRival: boolean): ThreatKind | null {
  if (entityKind === Kind.hornet) return isBee ? 'hornet' : null;
  if (entityKind === Kind.queen) return isBee ? null : 'queen';
  if (entityKind === Kind.bee && isBee) return isRival ? 'robber' : null;
  if (entityKind === Kind.bee) return 'bee';
  return KIND_OF[entityKind] ?? null;
}

const isOutOfPlay = (entityKind: number, mode: number) =>
  mode === Mode.dead || mode === Mode.cell || (entityKind === Kind.hornet && mode === Mode.down);

function sightOf(kind: ThreatKind, entityKind: number, senses: Senses): number {
  const sight = SIGHT[kind];
  if (senses.quarry.includes(kind)) return Math.max(QUARRY_SIGHT, sight);
  if (senses.isKeen && entityKind >= Kind.crab) return Math.max(KEEN_SIGHT.least, sight * KEEN_SIGHT.factor);
  return sight;
}

/** They are slow, or busy with something else: only from near they are a danger. */
const SHORT_ALARM = new Set<ThreatKind>(['ant', 'crab', 'mouse']);

/** From this distance on a threat begins to show at the edge of the screen. */
function alarmDistance(threat: Threat): number {
  if (threat.kind === 'robber') return threat.isHunting ? 90 : 40;
  if (threat.isHunting) return 420;
  if (threat.kind === 'hornet') return 130;
  return SHORT_ALARM.has(threat.kind) ? 24 : 80;
}
