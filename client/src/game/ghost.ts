// The own best flight of a race, flown again by a see-through bee: it waits at the first ring and starts with the player.
import { Mode } from '../../../shared/actions.ts';
import { type Flight, flightAt, GHOST_RATE, unpackPath } from '../../../shared/ghost.ts';
import type { Actor } from '../bee/crew.ts';
import { SPECIES } from '../bee/crew.ts';
import { damp, smooth } from '../engine/math.ts';
import type { GameClient } from './game.ts';

const OPACITY = 0.62;
const SEED = 77;
/** News from the server is this much older than half the way of a message, in seconds. */
const NEWS_AGE_SECONDS = 0.05;
/** After the last ring the ghost fades. */
const FADE_SECONDS = 0.9;
/** Below this speed it keeps its direction. */
const MIN_TURN_SPEED = 6;
const HALO: readonly [number, number, number] = [0.62, 0.82, 1];

type Phase = 'none' | 'waiting' | 'flying';

export class Ghost {
  /** Best time in this course in ms, 0 when there is none yet. */
  best = 0;
  /** Where the ghost is drawn, and how visible it is. */
  readonly place: Flight = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  opacity = 0;
  private readonly game: GameClient;
  private actor: Actor | null = null;
  private path: Float32Array = new Float32Array();
  private phase: Phase = 'none';
  private seconds = 0;
  private readonly heading = { x: 0, z: 1 };

  constructor(game: GameClient) {
    this.game = game;
    const { net } = game;
    net.listen('ghost', ({ ms, path }) => {
      this.best = ms;
      this.path = unpackPath(path);
      this.phase = 'none';
      this.opacity = 0;
    });
    // the first task message of a race comes right after its ghost
    net.listen('duty', ({ k, n }) => this.follow(k === 'race', n));
    net.listen('welcome', () => {
      this.phase = 'none';
      this.opacity = 0;
    });
  }

  private follow(isRace: boolean, rings: number) {
    if (!isRace) {
      if (this.phase === 'waiting') this.phase = 'none';
      return;
    }
    if (!this.path.length) return;
    if (rings < 1) {
      this.phase = 'waiting';
      this.seconds = 0;
      this.pointAhead();
    } else if (this.phase === 'waiting') {
      this.phase = 'flying';
      this.seconds = this.game.net.rtt / 1000 + NEWS_AGE_SECONDS;
    }
  }

  /** At the start it looks into the direction in which it is going to fly. */
  private pointAhead() {
    const { place } = this;
    flightAt(this.path, 1 / GHOST_RATE, place);
    this.turn();
    flightAt(this.path, 0, place);
  }

  private turn() {
    const { vx, vz } = this.place;
    const speed = Math.hypot(vx, vz);
    if (speed < MIN_TURN_SPEED) return;
    this.heading.x = vx / speed;
    this.heading.z = vz / speed;
  }

  update(dt: number) {
    const { path, place, phase } = this;
    const duration = path.length / 3 / GHOST_RATE;
    if (phase === 'flying') {
      this.seconds += dt;
      if (this.seconds > duration + FADE_SECONDS) this.phase = 'none';
    }
    const isVisible = phase === 'waiting' || (phase === 'flying' && this.seconds < duration);
    this.opacity += ((isVisible ? OPACITY : 0) - this.opacity) * damp(5, dt);
    if (phase === 'none' || this.opacity < 0.01) return;
    flightAt(path, this.seconds, place);
    if (phase === 'waiting') {
      place.vx = 0;
      place.vy = 0;
      place.vz = 0;
      place.y += Math.sin(this.game.time * 2.1) * 0.35;
    } else this.turn();
    this.draw(dt);
  }

  private draw(dt: number) {
    const { game, place, heading } = this;
    const { crew, effects, predictor } = game;
    this.actor ??= crew.actor(SPECIES.bee, SEED);
    const { input } = this.actor;
    Object.assign(input, place, { mode: Mode.fly, fx: heading.x, fy: 0, fz: heading.z, ux: 0, uy: 1, uz: 0 });
    // it flies where the player flies: up close it must not cover the rings
    const { x, y, z } = predictor.view;
    const distance = Math.hypot(place.x - x, place.y - y, place.z - z);
    this.actor.opacity = this.opacity * (0.35 + 0.65 * smooth(1.5, 7, distance));
    crew.add(this.actor, dt, game.time, null);
    effects.halo(place.x, place.y, place.z, 2.2 + distance * 0.012, HALO, 0.5 * this.opacity * smooth(4, 14, distance));
  }
}
