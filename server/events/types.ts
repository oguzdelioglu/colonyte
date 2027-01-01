// What all events of the meadow have in common. Each kind is a class of its own in this folder.
import type { Job } from '../../shared/constants.ts';
import type { EventKind } from '../../shared/notebook.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { Zone } from '../zones.ts';

/** A place: x, y, z and radius. */
export type Place = [number, number, number, number];

/** What the game reports to the event that is going on. */
export type Deed = 'sip' | 'kill' | 'dodge' | 'hit' | 'warm';

/** Something that the whole colony does together. */
export abstract class MeadowEvent {
  abstract readonly k: EventKind;
  /** how long it lasts, in seconds */
  abstract readonly seconds: number;
  /** what everybody who helps learns from it, and how much */
  readonly job: Job = 'guard';
  readonly xp: number = 14;
  /** the animals that come with it carry honey away */
  readonly hasThieves: boolean = false;
  /** hornets of players have the opposite goal, so that they have to hear of it as well */
  readonly isContested: boolean = false;
  protected readonly game: Game;
  /** progress towards the goal */
  n = 0;
  goal = 1;
  /** game time at which it ends */
  until = 0;
  zone: number = Zone.hive;
  at: Place;
  /** contribution of each player, by account: a new life or a lost connection does not cost the reward */
  readonly who = new Map<string, number>();
  /** honey levels that the animals have carried away */
  lost = 0;

  constructor(game: Game) {
    this.game = game;
    this.at = [...game.world.gate(6), 60];
  }

  /** Once, when it starts. */
  begin(_helpers: number) {}
  /** Once per second. */
  step() {}
  /** Whether a deed counts. `target`: the zone for 'sip', otherwise the kind of animal. */
  counts(_deed: Deed, _target: number): boolean {
    return false;
  }
  /** A player has done something: if it counts, it adds to the progress. */
  take(entity: Entity, deed: Deed, target: number, amount: number) {
    if (!this.counts(deed, target)) return;
    this.n = Math.min(this.goal, this.n + amount);
    this.credit(entity, amount);
  }
  /** What becomes of everything that came with it. */
  end(_isWon: boolean) {}

  /** Remembers that a player has helped. */
  protected credit({ owner }: Entity, amount: number) {
    if (owner) this.who.set(owner.id, (this.who.get(owner.id) ?? 0) + amount);
  }

  // ---- the outcome ----
  get isDone(): boolean {
    return this.n >= this.goal - 1e-6;
  }
  /** Whether nothing can save it any more. */
  get isFailed(): boolean {
    return false;
  }
  /** Whether it is won although the time is up before the goal was reached. */
  get isGoodEnough(): boolean {
    return false;
  }
  /** Whether this player is on the side that has won. */
  isWonBy(entity: Entity, isWon: boolean): boolean {
    return entity.isBee && isWon;
  }

  // ---- what the players are told ----
  /** Changes whenever there is something to tell. */
  get news(): string {
    return `${this.n}/${this.goal}`;
  }
  /** What the page has to know besides the progress. */
  details(): Record<string, unknown> {
    return {};
  }
}

/** A kind of event, as the schedule sees it. */
export interface EventRules {
  new (game: Game): MeadowEvent;
  /** whether the season, the hour and the weather suit it */
  isPossible(game: Game): boolean;
}

/** Warm, dry and light enough for work outside. `night`: how dark it may be, 0..1. */
export function isFlyingWeather({ sky }: Game, night = 0.35, firstSeason = 0.1): boolean {
  const { season } = sky.calendar;
  return season > firstSeason && season < 2.8 && sky.rain < 0.25 && sky.temp > 11 && sky.night < night;
}

/** Chance per second that one more animal arrives while some are missing. */
const REINFORCEMENT_CHANCE = 0.4;

/** Whether another animal should come: with those that are present the goal could not be reached. */
export const needsMore = ({ n, goal }: MeadowEvent, present: number, game: Game) =>
  n + present < goal && game.rng.chance(REINFORCEMENT_CHANCE);
