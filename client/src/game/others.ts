// The other bees, hornets and animals: smooth movement between the snapshots, wounds, and the glow of enemies.

import { Act, Mode } from '../../../shared/actions.ts';
import { Kind, MOVE } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import { EntFlag, unpackLook } from '../../../shared/protocol.ts';
import { Hit, Surface } from '../../../shared/world.ts';
import type { AnimInput } from '../bee/animator.ts';
import type { Actor } from '../bee/crew.ts';
import { clamp, damp, smooth } from '../engine/math.ts';
import type { MovingSample, Remote } from '../net/net.ts';
import { sampleAt } from '../net/net.ts';
import { newMovingSample } from '../net/samples.ts';
import { CRUMB } from '../world/critters.ts';
import { Kick } from '../world/effects.ts';
import type { GameClient } from './game.ts';
import { dartAt, isAttack } from './lunge.ts';
import {
  FlowerSway,
  isAnimal,
  modelOf,
  NOT_LANDING,
  relativeSize,
  setLook,
  setPose,
  setRobberLook,
  setTimeToLanding,
  wear,
} from './pose.ts';
import { type Carrier, isCarried, Ride } from './ride.ts';
import { Tone } from './step-parts.ts';

export interface OtherBody {
  readonly id: number;
  readonly kind: number;
  /** A robber bee of another colony. */
  isRival: boolean;
  /** Null for animals: the critters animate them. */
  readonly actor: Actor | null;
  /** As drawn in this frame. */
  readonly state: MovingSample;
  readonly sway: FlowerSway;
  /** How far the drawn state lies behind the newest snapshot (s). */
  delay: number;
  act: number;
  /** Seconds since the action began. */
  actSeconds: number;
  /** Last known health. */
  hp?: number;
  /** It was hit and lights up, 0..1. */
  flash: number;
  /** Thrown by a blow. */
  kick: Kick | null;
  /** Time of the last blow. */
  hitAt: number;
  /** Moves it with whoever carries it. */
  readonly ride: Ride;
}

const START_DELAY_SECONDS = 0.12;
const LONG_AGO = -9;
/** A blow of the player has already shown its effects: the loss of health that follows is not shown again. */
const SECONDS_BETWEEN_HITS = 0.35;
/** Smaller losses of health are not shown as a blow. */
const VISIBLE_DAMAGE = 6;
/** Bees further away get no exact feet, landing and flower. */
const DETAIL_RANGE = 90;
const LANDED_DISTANCE = 1.4;
/** A frog snaps only at what is closer than this. */
const FROG_RANGE = 20;
const CARGO_RANGE = 60;
/** What bees carry between their jaws: a crumb of waste or a beetle. How far in front of them it hangs, and how low. */
const CARGO = {
  crumb: { kind: CRUMB, ahead: 0.8, below: 0.13, act: Act.none, firstId: -100 },
  beetle: { kind: Kind.beetle, ahead: 0.98, below: 0.08, act: Act.struggle, firstId: -200 },
} as const;
type Cargo = (typeof CARGO)[keyof typeof CARGO];
/** How far a blow throws an animal: the light ones farther, the mouse hardly at all. */
const LIGHTNESS: Partial<Record<number, number>> = { [Kind.ant]: 1.2, [Kind.moth]: 1.2, [Kind.mouse]: 0.12 };
const USUAL_LIGHTNESS = 0.55;

/** Distance along the axes, cheaper than the true one. */
export const axisDistance = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z);

/** The one that is attacked is not further away than this. */
const DART_RANGE = 5.5;
/** Bees of the colony, robbers, hornets and the animals of the meadow fight each other. */
function sideOf(kind: number, isRival: boolean): number {
  if (isRival) return -1;
  return kind === Kind.queen ? Kind.bee : Math.min(kind, Kind.spider);
}

const hit = new Hit();

export class Others {
  private readonly game: GameClient;
  private readonly bodies = new Map<number, OtherBody>();
  /** The animals of this frame. */
  readonly animals: OtherBody[] = [];
  private frogPrey: { x: number; y: number; z: number } | null = null;
  private frogPreyDistance = 0;
  /** Time of the server in this frame (s). One for all: a moment later everybody would be somewhere else. */
  private time = 0;

  constructor(game: GameClient) {
    this.game = game;
  }

  get size() {
    return this.bodies.size;
  }
  get(id: number) {
    return this.bodies.get(id);
  }
  all() {
    return this.bodies.values();
  }
  entries() {
    return this.bodies.entries();
  }
  clear() {
    this.bodies.clear();
  }

  /** Forgets those that are out of sight. */
  forgetGone() {
    const { remotes } = this.game.net;
    for (const id of this.bodies.keys()) if (!remotes.has(id)) this.bodies.delete(id);
  }

  /** Before anybody is moved: decides which moment this frame shows. */
  beginFrame(dt: number) {
    const { net } = this.game;
    this.time = net.serverTickTime();
    const share = damp(1.5, dt);
    for (const [id, body] of this.bodies) {
      const gap = net.remotes.get(id)?.gap;
      // the more irregular the snapshots, the longer the delay
      if (gap !== undefined && !isAnimal(body.kind))
        body.delay += (clamp(gap * 1.3 + 0.04, 0.1, 0.4) - body.delay) * share;
    }
  }

  /** Moves everybody to the state of this frame. Bees are handed to the crew, animals wait for `addAnimals`. */
  update(dt: number) {
    const { net } = this.game;
    this.animals.length = 0;
    for (const [id, remote] of net.remotes) {
      if (isAnimal(remote.net.kind)) this.updateAnimal(id, remote, dt);
      else if (!isCarried(remote.net)) this.updateBee(id, remote, dt);
    }
    // those that are carried come after their carriers
    for (const [id, remote] of net.remotes) if (isCarried(remote.net)) this.updateBee(id, remote, dt);
  }

  /** The body that carries others, as it is drawn in this frame. Also before `update`, for the player. */
  carrier = (id: number): Carrier | null => {
    const { net, predictor, own } = this.game;
    if (id === net.self?.id) return { state: predictor.view, anim: own.anim, push: this.game.impacts.kick };
    const body = this.bodies.get(id);
    const remote = net.remotes.get(id);
    if (!body || !remote || !sampleAt(remote.samples, this.time - body.delay, body.state)) return null;
    return { state: body.state, anim: body.actor?.anim ?? null, push: body.kick };
  };

  private newBody(id: number, kind: number, actor: Actor | null): OtherBody {
    const body: OtherBody = {
      id,
      kind,
      isRival: false,
      actor,
      state: newMovingSample(),
      sway: new FlowerSway(),
      delay: START_DELAY_SECONDS,
      act: 0,
      actSeconds: 0,
      flash: 0,
      kick: null,
      hitAt: LONG_AGO,
      ride: new Ride(),
    };
    this.bodies.set(id, body);
    return body;
  }

  private wasJustHit(body: OtherBody) {
    return !(this.game.time - body.hitAt > SECONDS_BETWEEN_HITS);
  }

  // ---- bees, hornets and queens ----

  private updateBee(id: number, remote: Remote, dt: number) {
    const { crew, world, predictor, impacts, wrestle, time: gameTime, ground } = this.game;
    const { kind, act, look, hp, flags } = remote.net;
    let body = this.bodies.get(id);
    if (!body || body.kind !== kind) body = this.newBody(id, kind, crew.actor(modelOf(kind), id));
    if (!sampleAt(remote.samples, this.time - body.delay, body.state)) return;
    const { state } = body;
    body.isRival = (flags & EntFlag.rival) !== 0;
    if (wrestle.isWith(id, predictor.view)) wrestle.placeOpposite(state, predictor.view);
    body.ride.update(state, remote.net, this.carrier, dt);
    const actor = body.actor!;
    const { input } = actor;
    setPose(input, state);
    input.act = act;
    input.actT = Math.max(0, this.time - body.delay - remote.actStartedAt);
    setLook(input, look);
    wear(input, remote.net.style);
    if (body.isRival) setRobberLook(input);
    const inside = Math.max(world.inHive(state.x, state.y, state.z), world.inNest(state.x, state.y, state.z));
    input.inside = inside > 0.5 ? 1 : 0;
    const isNear = axisDistance(state, predictor.view) < DETAIL_RANGE;
    if (isNear) setTimeToLanding(input, world, (MOVE[kind] ?? MOVE[0]!).stand);
    else input.secondsToLanding = NOT_LANDING;
    const flower = isNear && state.mode === Mode.walk ? this.flowerBelow(state) : -1;
    body.sway.apply(input, this.game.scene, gameTime, flower, dt);
    if (isNear && isAttack(act) && state.mode !== Mode.cling) this.dart(body, input);
    this.showBlow(body, hp, isNear, dt);
    this.showWounds(body, hp, input, dt);
    this.setGlow(body, input);
    // the ground below a hornet is no hold for the feet of those that cling to it
    const hasGround = isNear && state.mode !== Mode.cling;
    crew.add(actor, impacts.animationTime(dt, id), gameTime, hasGround ? ground : null);
  }

  /** Shoots toward the nearest one of another side: that is the one it attacks. */
  private dart(attacker: OtherBody, input: AnimInput) {
    const { view } = this.game.predictor;
    let target: { x: number; y: number; z: number } | null = null;
    let targetKind = 0;
    let nearest = DART_RANGE * DART_RANGE;
    const side = sideOf(attacker.kind, attacker.isRival);
    const consider = (kind: number, isRival: boolean, place: { x: number; y: number; z: number }) => {
      if (sideOf(kind, isRival) === side) return;
      const squared = (place.x - input.x) ** 2 + (place.y - input.y) ** 2 + (place.z - input.z) ** 2;
      if (squared >= nearest) return;
      nearest = squared;
      target = place;
      targetKind = kind;
    };
    consider(view.kind, false, view);
    for (const { kind, isRival, state } of this.bodies.values()) consider(kind, isRival, state);
    if (target) dartAt(input, target, relativeSize(attacker.kind), relativeSize(targetKind));
  }

  private flowerBelow(state: MovingSample) {
    this.game.world.nearest(state.x, state.y, state.z, hit);
    return hit.tag === Surface.flower && hit.d < LANDED_DISTANCE ? hit.ref : -1;
  }

  /** A sudden loss of health: the body lights up and is thrown in a random direction. */
  private showBlow(body: OtherBody, hp: number, isNear: boolean, dt: number) {
    const lastHp = body.hp ?? hp;
    body.hp = hp;
    body.flash *= Math.exp(-8 * dt);
    if (!isNear || !(hp < lastHp - VISIBLE_DAMAGE) || this.wasJustHit(body)) return;
    const { effects } = this.game;
    const { state, kind } = body;
    const size = relativeSize(kind);
    body.hitAt = this.game.time;
    body.flash = 0.9;
    const x = Math.random() - 0.5;
    const z = Math.random() - 0.5;
    body.kick ??= new Kick();
    body.kick.push(x, 0.6, z, 8);
    effects.burst(kind === Kind.hornet ? 'hit' : 'bite', state.x, state.y + 0.1, state.z, x, 0.7, z, 0.7, size);
    if (hp === 0) effects.burst('fall', state.x, state.y, state.z, 0, 1, 0, 1, size);
  }

  private showWounds({ kick, flash, state }: OtherBody, hp: number, input: AnimInput, dt: number) {
    kick?.step(dt);
    // whoever clings to a hornet is only shaken together with it
    if (kick && state.mode !== Mode.cling) {
      input.sx += kick.x;
      input.sy += kick.y;
      input.sz += kick.z;
    }
    input.hurt = flash;
    if (hp > 0) input.wound = clamp((170 - hp) / 155);
    else input.wound = state.mode === Mode.down ? 0.8 : 0.5;
  }

  /** The bee of the task glows in the colour of honey, an enemy glows red. */
  private setGlow({ id, kind }: OtherBody, input: AnimInput) {
    const { guide, threats, time } = this.game;
    const { step } = guide;
    input.rim = 0;
    if (step?.targetId === id) {
      input.rim = 0.75 + 0.35 * Math.sin(time * 4.2);
      input.rimK = step.tone === Tone.urgent && kind === Kind.hornet ? 0 : 1;
      return;
    }
    const enemy = threats.list.find(
      (threat) => threat.id === id && (threat.kind === 'hornet' || threat.kind === 'robber'),
    );
    if (!enemy) return;
    const strength = enemy.isHunting ? 0.8 + 0.4 * Math.sin(time * 9) : 0.5;
    input.rim = strength * smooth(200, 60, enemy.distance) * (0.3 + 0.7 * smooth(3, 30, enemy.distance));
    input.rimK = 0;
  }

  // ---- animals ----

  private updateAnimal(id: number, remote: Remote, dt: number) {
    const { kind, hp, act } = remote.net;
    let body = this.bodies.get(id);
    if (!body || body.kind !== kind) body = this.newBody(id, kind, null);
    if (!sampleAt(remote.samples, this.time - body.delay, body.state)) return;
    this.animals.push(body);
    body.flash *= Math.exp(-8 * dt);
    if (hp < (body.hp ?? 0) - VISIBLE_DAMAGE && !this.wasJustHit(body) && body.kind >= Kind.crab)
      this.showAnimalBlow(body, hp);
    body.hp = hp;
    if (body.kick) this.throwAnimal(body, body.kick, dt);
    body.act = act;
    body.actSeconds = Math.max(0, this.time - body.delay - remote.actStartedAt);
  }

  private showAnimalBlow(body: OtherBody, hp: number) {
    const { effects, time } = this.game;
    const { x, y, z } = body.state;
    body.hitAt = time;
    // many bees sting a mouse at the same time: it must not glow all the while
    body.flash = body.kind === Kind.mouse ? 0.4 : 0.8;
    effects.burst('hit', x, y + 0.4, z, 0, 1, 0, 0.6, 1.1);
    // a mouse runs away, all others fall
    if (!hp && body.kind !== Kind.mouse) effects.burst('fall', x, y, z, 0, 1, 0, 1, 1.2);
  }

  private throwAnimal({ state, kind }: OtherBody, kick: Kick, dt: number) {
    kick.step(dt);
    const lightness = LIGHTNESS[kind] ?? USUAL_LIGHTNESS;
    state.x += kick.x * lightness;
    state.y += kick.y * lightness * 0.5;
    state.z += kick.z * lightness;
  }

  /** Hands the animals of this frame to the critters. */
  addAnimals(dt: number) {
    const { game } = this;
    const { cam } = game.cam;
    this.frogPrey = null;
    this.frogPreyDistance = FROG_RANGE * FROG_RANGE;
    for (const body of this.animals) {
      const { id, kind, state, act, actSeconds, flash } = body;
      if (kind === Kind.frog && act === Act.bite) this.findFrogPrey(state);
      game.scene.critters.add(
        {
          id,
          kind,
          x: state.x,
          y: state.y,
          z: state.z,
          vx: state.vx,
          vy: state.vy,
          vz: state.vz,
          nx: state.nx,
          ny: state.ny,
          nz: state.nz,
          hx: state.hx,
          hy: state.hy,
          hz: state.hz,
          mode: state.mode,
          act,
          actionTime: actSeconds,
          hurt: flash,
          speed: unpackLook(game.net.remotes.get(id)!.net.look).pollenSp,
          glow: game.rim(body),
        },
        cam,
        dt,
        this.frogPrey,
      );
    }
  }

  /** The tongue of a frog aims at the nearest bee in front of it. */
  private findFrogPrey(frog: MovingSample) {
    this.considerFrogPrey(frog, this.game.predictor.view);
    for (const { kind, state } of this.bodies.values()) if (!isAnimal(kind)) this.considerFrogPrey(frog, state);
  }

  private considerFrogPrey(frog: MovingSample, prey: { x: number; y: number; z: number }) {
    const x = prey.x - frog.x;
    const y = prey.y - frog.y;
    const z = prey.z - frog.z;
    const squaredDistance = x * x + y * y + z * z;
    const isInFront = x * frog.hx + z * frog.hz > 0;
    if (!(squaredDistance < this.frogPreyDistance) || !isInFront) return;
    this.frogPreyDistance = squaredDistance;
    this.frogPrey = prey;
  }

  // ---- what bees carry out of the hive ----

  /** Between the jaws of the bees that carry something. Whoever hunts beetles with the player carries one of those. */
  addCargo(player: Body, isPlayerCarrying: boolean, dt: number) {
    const { net, guide, party } = this.game;
    const isHunt = guide.duty?.k === 'beetle';
    let count = 0;
    if (isPlayerCarrying)
      this.addLoad(count++, isHunt ? CARGO.beetle : CARGO.crumb, player, relativeSize(player.kind), dt);
    for (const [id, { net: other }] of net.remotes) {
      if (other.kind !== Kind.bee || !(other.flags & EntFlag.cargo)) continue;
      const state = this.bodies.get(id)?.state;
      if (!state || Math.abs(state.x - player.x) + Math.abs(state.z - player.z) >= CARGO_RANGE) continue;
      const isHunter = isHunt && party.mates.some((mate) => mate.id === id);
      this.addLoad(count++, isHunter ? CARGO.beetle : CARGO.crumb, state, 1, dt);
    }
  }

  /** It lies across the jaws. */
  private addLoad(index: number, cargo: Cargo, carrier: Body | MovingSample, size: number, dt: number) {
    const { x, y, z, nx, ny, nz, hx, hy, hz } = carrier;
    const ahead = cargo.ahead * size;
    const below = cargo.below * size;
    this.game.scene.critters.add(
      {
        id: cargo.firstId - index,
        kind: cargo.kind,
        x: x - nx * below + hx * ahead,
        y: y - ny * below + hy * ahead,
        z: z - nz * below + hz * ahead,
        vx: 0,
        vy: 0,
        vz: 0,
        nx,
        ny,
        nz,
        hx: ny * hz - nz * hy,
        hy: nz * hx - nx * hz,
        hz: nx * hy - ny * hx,
        mode: Mode.walk,
        act: cargo.act,
        actionTime: 0,
      },
      this.game.cam.cam,
      dt,
      null,
    );
  }
}

const MOONLIT = [0.8, 0.95, 1.3] as const;

/**
 * Glow at the edge of an animal as [red, green, blue, strength]: the one that aims at the player flashes red, prey
 * shines in the colour of honey, and bee vision reveals hidden animals.
 */
export function animalGlow(game: GameClient, { id, kind, state }: OtherBody): number[] | undefined {
  const { threats, time, vision } = game;
  const { aim } = threats;
  const player = game.predictor.view;
  const distance = Math.hypot(state.x - player.x, state.y - player.y, state.z - player.z);
  if (aim && aim.id === id) {
    const progress = clamp(aim.elapsed / aim.seconds);
    const flicker = 0.5 + 0.5 * Math.sin(aim.elapsed * (14 + 30 * progress));
    return [2.2, 0.35 + 0.5 * progress, 0.12, 0.22 + 0.5 * flicker];
  }
  // moths on their way to the entrance: their wings are pale in the light of the moon
  if (kind === Kind.moth && state.mode === Mode.fly) return [...MOONLIT, 0.13 * game.scene.atmosphere.night];
  if (game.guide.step?.targetId === id) {
    const pulse = 0.55 + 0.35 * Math.sin(time * 4.2);
    // on the golden comb the beetle is easiest to see when it stays dark, with a red edge
    if (kind === Kind.beetle) return [1.2, 0.1, 0.02, 0.14 * pulse];
    return [1.5, 0.85, 0.2, pulse * smooth(12, 40, distance) + 0.08];
  }
  const threat = threats.list.find((candidate) => candidate.id === id);
  if (!threat) {
    const isRevealed = vision > 0.02 && kind >= Kind.crab;
    return isRevealed ? [0.9, 0.5, 2.2, 0.7 * vision * smooth(160, 60, distance)] : undefined;
  }
  if (threat.id === game.assist.foe?.id) return [2, 0.6, 0.2, 0.42];
  if (threat.isHarmless) return [1.4, 0.9, 0.3, 0.2];
  if (threat.isHunting) return [2, 0.3, 0.1, 0.35 + 0.25 * Math.sin(time * 9)];
  return [1.6, 0.4, 0.16, 0.22 * smooth(3, 16, distance) + vision * 0.4];
}
