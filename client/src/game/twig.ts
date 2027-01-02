// The twig of the task "Heavy load". The server tells who has an end of it, and where it is seen follows from that: it lies
// on the landing board or across the hole of a tree, is carried by the two, hangs from the one who still holds it, and falls
// where it is dropped.
import { Act, Mode } from '../../../shared/actions.ts';
import { CARRY } from '../../../shared/joint.ts';
import type { Body } from '../../../shared/move.ts';
import { loadHandle } from '../../../shared/rings.ts';
import { clamp, damp, V3 } from '../engine/math.ts';
import type { Duty } from '../net/messages.ts';
import type { MovingSample } from '../net/net.ts';
import { TWIG } from '../world/critters.ts';
import type { GameClient } from './game.ts';

/** In `Critters` animals have the numbers of the server, and crumbs those below this one. */
const ID = -99;
/** It lies so high above the landing board, and the feet hold it so far below the middle of a bee, in cm. */
const RADIUS = 0.3;
const FEET = 0.62;
/** Two who are farther apart than the load is long pull at it: so much longer it can look. */
const MOST_STRETCH = 1.35;
/** Whoever holds it alone has it so far from its end, in cm. */
const GRIP = 0.3;
/** The loose end lags behind by so many seconds, and swings to and fro. */
const TRAILING_SECONDS = 0.07;
const SWING = { angle: 0.16, pace: 2.6 } as const;
/** An end that somebody takes or loses moves there, unless it is farther away than this, in cm. */
const JUMP = 16;
const SETTLING = 7;
const GRAVITY = 420;
/** It lies there for so long after it has been dropped, in seconds. */
const GONE_AFTER = 6;

type Holder = Body | MovingSample;
/** The ends: first the one of the player who has the left end. */
type Ends = readonly [V3, V3];

export class Twig {
  private readonly game: GameClient;
  private readonly ends: Ends = [new V3(), new V3()];
  private readonly targets: Ends = [new V3(), new V3()];
  /** How far the ends still are from where they belong, after somebody has taken or lost one. */
  private readonly lags: Ends = [new V3(), new V3()];
  private readonly up = new V3(0, 1, 0);
  private readonly along = new V3();
  /** Who has it. '': it is not there. */
  private state = '';
  /** The end that belongs to the player. */
  private seat: 0 | 1 = 0;
  private falling = { speed: 0, seconds: 0 };

  constructor(game: GameClient) {
    this.game = game;
    game.net.listen('welcome', () => {
      this.state = '';
    });
  }

  update(dt: number, player: Body) {
    const { duty } = this.game.guide;
    const state = duty?.k === 'carry' ? this.place(duty, player) : this.afterwards();
    if (!state) {
      this.state = '';
      return;
    }
    if (state === 'falls') this.fall(dt);
    else this.follow(state, dt);
    this.state = state;
    this.draw(dt);
  }

  // ---- where it belongs ----

  /** Writes the places of both ends and returns who has them. */
  private place(duty: Duty, player: Body): string {
    const { world } = this.game;
    const [own, other] = [this.targets[this.seat], this.targets[this.seat ? 0 : 1]];
    if (duty.n < 1) {
      const handles = [loadHandle(world, 0, duty.course), loadHandle(world, 1, duty.course)] as const;
      if (duty.at) this.seat = Math.abs(duty.at[0] - handles[0][0]) < 1 ? 0 : 1;
      for (const seat of [0, 1] as const) this.targets[seat].set(...handles[seat]).y += RADIUS;
      return 'lies';
    }
    const mate = this.game.seen(duty.mate ?? -1);
    if (duty.part === 'catch') {
      if (mate) this.hang(mate, other, own);
      return mate ? 'other' : '';
    }
    if (duty.part === 'hold' || !mate) {
      this.hang(player, own, other);
      return 'own';
    }
    // between the two: exactly at the feet of the player, and as far towards the other one as it reaches
    atFeet(player, own);
    atFeet(mate, other).sub(own);
    const distance = other.length();
    const length = clamp(distance, CARRY.length, CARRY.length * MOST_STRETCH);
    other.scale(length / (distance || 1)).add(own);
    return 'both';
  }

  private hang(holder: Holder, held: V3, loose: V3) {
    const angle = Math.sin(this.game.time * SWING.pace) * SWING.angle;
    atFeet(holder, held);
    loose.set(
      Math.sin(angle) * CARRY.length - holder.vx * TRAILING_SECONDS,
      -Math.cos(angle) * CARRY.length,
      -holder.vz * TRAILING_SECONDS,
    );
    loose.normalize();
    held.addScaled(loose, -GRIP);
    loose.scale(CARRY.length).add(held);
  }

  /** The task is over. What was carried falls, and lies there for a while. */
  private afterwards(): string {
    if (this.state !== 'falls') {
      if (this.state !== 'both' && this.state !== 'own' && this.state !== 'other') return '';
      this.falling = { speed: 0, seconds: 0 };
      return 'falls';
    }
    return this.falling.seconds < GONE_AFTER ? 'falls' : '';
  }

  // ---- how it gets there ----

  private follow(state: string, dt: number) {
    const { ends, targets, lags } = this;
    const isNew = state !== this.state;
    const isFar = !this.state || ends[0].clone().sub(targets[0]).length() > JUMP;
    for (const seat of [0, 1] as const) {
      const lag = lags[seat];
      if (isNew && isFar) lag.set(0, 0, 0);
      else if (isNew) lag.copy(ends[seat]).sub(targets[seat]);
      lag.scale(1 - damp(SETTLING, dt));
      ends[seat].copy(targets[seat]).add(lag);
    }
  }

  private fall(dt: number) {
    const { ends, falling, game } = this;
    const wasInAir = falling.speed >= 0;
    falling.seconds += dt;
    if (!wasInAir) return;
    falling.speed += GRAVITY * dt;
    let isDown = true;
    for (const [index, end] of ends.entries()) {
      const ground = game.world.height(end.x, end.z) + RADIUS;
      // the thick end is heavier
      end.y = Math.max(ground, end.y - falling.speed * dt * (index ? 0.86 : 1));
      if (end.y > ground) isDown = false;
    }
    if (!isDown) return;
    falling.speed = -1;
    const [{ x, y, z }, other] = ends;
    game.effects.burst('dust', (x + other.x) / 2, (y + other.y) / 2, (z + other.z) / 2, 0, 1, 0, 1.6, 2);
  }

  private draw(dt: number) {
    const { ends, along, up, game } = this;
    const [one, two] = ends;
    along.copy(two).sub(one);
    const length = along.length();
    along.scale(1 / (length || 1));
    // the leaves point up, and when it hangs they stay where they were
    up.y += damp(5, dt);
    up.addScaled(along, -up.dot(along)).normalize();
    game.scene.critters.add(
      {
        id: ID,
        kind: TWIG,
        stretch: length / CARRY.length,
        x: (one.x + two.x) / 2,
        y: (one.y + two.y) / 2,
        z: (one.z + two.z) / 2,
        vx: 0,
        vy: 0,
        vz: 0,
        nx: up.x,
        ny: up.y,
        nz: up.z,
        hx: along.x,
        hy: along.y,
        hz: along.z,
        mode: Mode.walk,
        act: Act.none,
        actionTime: 0,
      },
      game.cam.cam,
      dt,
      null,
    );
  }
}

/** Where the legs of a bee hold something. */
const atFeet = ({ x, y, z, nx, ny, nz }: Holder, out: V3) => out.set(x - nx * FEET, y - ny * FEET, z - nz * FEET);
