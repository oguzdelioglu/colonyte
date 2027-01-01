// World events: every few minutes the whole colony shares a task, see events/ for the kinds. They start only while
// players are present. All contributions add up, and everyone who helped is rewarded.
import { EVENT_KINDS, type EventKind } from '../shared/notebook.ts';
import type { Client } from './client.ts';
import type { Entity } from './entity.ts';
import { Ants } from './events/ants.ts';
import { Dragonflies } from './events/dragonflies.ts';
import { Exodus } from './events/exodus.ts';
import { Flow } from './events/flow.ts';
import { Frost } from './events/frost.ts';
import { helpersIn } from './events/helpers.ts';
import { Moths } from './events/moths.ts';
import { MouseVisit } from './events/mouse.ts';
import { RobberBees } from './events/robbers.ts';
import { StormFront } from './events/storm.ts';
import type { Deed, EventRules, MeadowEvent } from './events/types.ts';
import { countGoal } from './game/goals.ts';
import { note } from './game/notebook.ts';
import type { Game } from './game.ts';

const KINDS: Record<EventKind, EventRules> = {
  flow: Flow,
  ants: Ants,
  moths: Moths,
  swarm: Dragonflies,
  robbers: RobberBees,
  storm: StormFront,
  exodus: Exodus,
  frost: Frost,
  mouse: MouseVisit,
};
/** Range of the pause before the first event and between two events, in seconds. */
const FIRST_PAUSE = [100, 160] as const;
const PAUSE = [210, 380] as const;
/** Pause after no event was possible, and after a time without players, in seconds. */
const RETRY_SECONDS = 15;
const EMPTY_WORLD_SECONDS = 40;
/** The same kind comes back only after this time, in seconds. */
const SAME_KIND_SECONDS = 420;
/** A swarm that is ready does not wait for its turn, only for a moment of rest, in seconds. */
const REST_SECONDS = 30;
/** What a helper gets for a won event, besides the experience. */
const REWARD = { energy: 30, hp: 25 } as const;

export class Events {
  game: Game;
  current: MeadowEvent | null = null;
  /** game time of the next event */
  next = 0;
  /** game time at which the last one ended, and the last one of each kind */
  private lastEnd = 0;
  private readonly lastOfKind = new Map<EventKind, number>();
  /** what the players were last told */
  private announced = '';

  constructor(game: Game) {
    this.game = game;
  }

  get isStorm() {
    return this.current?.k === 'storm';
  }

  /** Once per second. */
  step() {
    const { rng, time } = this.game;
    if (!this.next) this.next = time + rng.range(...FIRST_PAUSE);
    if (this.current) {
      this.continueEvent(this.current);
      return;
    }
    if (!helpersIn(this.game).length) {
      this.next = Math.max(this.next, time + EMPTY_WORLD_SECONDS);
      return;
    }
    const isSwarmReady = time > this.lastEnd + REST_SECONDS && Exodus.isPossible(this.game);
    if (isSwarmReady) this.start('exodus');
    else if (time >= this.next) this.startNext();
  }

  /** One of those that have been away for longest. */
  private startNext() {
    const { rng, time } = this.game;
    // whoever has never come yet was there longest ago, in no certain order
    const lastTime = new Map(EVENT_KINDS.map((kind) => [kind, this.lastOfKind.get(kind) ?? -1e6 * (1 + rng.next())]));
    const possible = EVENT_KINDS.filter(
      (kind) => time - lastTime.get(kind)! > SAME_KIND_SECONDS && KINDS[kind].isPossible(this.game),
    ).sort((a, b) => lastTime.get(a)! - lastTime.get(b)!);
    if (possible.length) this.start(rng.pick(possible.slice(0, Math.ceil(possible.length / 2))));
    else this.next = time + RETRY_SECONDS;
  }

  private continueEvent(event: MeadowEvent) {
    event.step();
    if (this.current !== event) return;
    if (event.isDone) this.end(true);
    else if (event.isFailed) this.end(false);
    else if (this.game.time > event.until) this.end(event.isGoodEnough);
    else if (this.announced !== event.news) this.announce();
  }

  start(kind: EventKind) {
    const event = new KINDS[kind](this.game);
    event.until = this.game.time + event.seconds;
    event.begin(Math.max(1, helpersIn(this.game).length));
    this.current = event;
    this.announce(1);
    this.game.chat.tell('event', kind);
  }

  /** Honey levels that an animal has carried away. */
  stolen(levels: number) {
    if (this.current?.hasThieves) this.current.lost += levels;
  }

  /** Something a player has done: nectar that was gathered, or an animal that was hit, killed or dodged.
   *  `target` is the zone for 'sip' and the kind of animal otherwise. */
  contribute(entity: Entity, deed: Deed, target: number, amount: number) {
    const event = this.current;
    if (!event || !entity.owner || entity.bot || !isConcerned(event, entity)) return;
    event.take(entity, deed, target, amount);
    if (event.isDone) this.end(true);
  }

  end(isWon: boolean) {
    const event = this.current;
    if (!event) return;
    const { rng, time } = this.game;
    this.current = null;
    this.lastEnd = time;
    this.lastOfKind.set(event.k, time);
    this.next = time + rng.range(...PAUSE);
    this.game.wild.sendGuestsAway();
    event.end(isWon);
    this.game.chat.tell(isWon ? 'won' : 'lost', event.k);
    this.game.year.count(isWon ? 'won' : 'lost');
    for (const client of this.game.clients) this.finishFor(client, event, isWon);
  }

  private finishFor(client: Client, event: MeadowEvent, isWon: boolean) {
    const player = client.entity;
    if (!player?.owner || !isConcerned(event, player)) return;
    const hasWon = event.isWonBy(player, isWon);
    const isRewarded = hasWon && (event.who.get(player.owner.id) ?? 0) > 0;
    // whoever still reads the life card gets the points
    if (isRewarded) {
      this.game.gain(player, event.job, event.xp);
      note(player, 'event', event.k);
      countGoal(this.game, player, 'event', 1);
    }
    if (isRewarded && player.alive) {
      player.energy = Math.min(100, player.energy + REWARD.energy);
      if (player.hp > 0) player.hp = Math.min(100, player.hp + REWARD.hp);
      player.stat.event = (player.stat.event ?? 0) + 1;
    }
    client.event({
      t: 'evend',
      k: event.k,
      ok: hasWon ? 1 : 0,
      mine: isRewarded ? 1 : 0,
      xp: isRewarded ? event.xp : undefined,
      lost: event.lost || undefined,
    });
  }

  /** What this being is told about the current event, if it has anything to do with it. */
  stateFor(entity: Entity) {
    return this.current && isConcerned(this.current, entity) ? this.state(this.current) : null;
  }

  /** `fresh` is 1 when it has just begun. */
  private state(event: MeadowEvent, fresh = 0) {
    return {
      t: 'event',
      k: event.k,
      n: +event.n.toFixed(1),
      goal: event.goal,
      s: Math.round(event.until - this.game.time),
      zone: event.zone,
      at: event.at.map(Math.round),
      ...event.details(),
      fresh,
    };
  }

  private announce(fresh = 0) {
    const event = this.current;
    if (!event) return;
    this.announced = event.news;
    const message = this.state(event, fresh);
    for (const client of this.game.clients) {
      if (client.entity && isConcerned(event, client.entity)) client.event(message);
    }
  }
}

/** Whether the event is any business of this being. */
const isConcerned = ({ isContested }: MeadowEvent, { isBee, isHornet }: Entity) => isBee || (isContested && isHornet);
