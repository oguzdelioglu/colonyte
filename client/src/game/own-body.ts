// The body of the player: animation input, wounds, and effects of landing, healing and bleeding.

import { Act, type Load, Mode } from '../../../shared/actions.ts';
import { Button, Kind, MOVE } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';
import { Surface } from '../../../shared/world.ts';
import type { AnimInput } from '../bee/animator.ts';
import type { Actor } from '../bee/crew.ts';
import { clamp, damp, type V3, wrapPi } from '../engine/math.ts';
import type { GameClient } from './game.ts';
import { flowOf, stockOf, worldColorOf } from './loads.ts';
import { dartAt, isAttack } from './lunge.ts';
import { FlowerSway, modelOf, pollenColorOf, relativeSize, setPose, setTimeToLanding, wear } from './pose.ts';

/** Normal temperature of the thorax and the range until it glows, in °C. */
const WARM_THORAX = 38;
const OVERHEAT_RANGE = 6;
/** Age in days at which a bee looks old. */
const OLD_AGE_DAYS = 42;
/** Health below which the body bleeds. */
const BLEEDING_HEALTH = 36;
/** Regained health for one burst of the healing effect. */
const HEALING_PER_BURST = 5;
const UNKNOWN_MODE = -1;
/** An attack that the server has not confirmed after this long is taken back. */
const CONFIRMATION_SECONDS = 0.25;
const DART_RANGE = 5;
/** Drops fly off wings that are wetter than this, so often (s). */
const DRIPPING = 0.12;
const SHAKE_SECONDS = 0.09;
/** Grains of what the bee gathers float around its head, so often (s), this far in front of its middle and this large. */
const GRAIN_SECONDS = 0.14;
const HEAD = 0.55;
const GRAIN_SIZE = 0.5;
/** Seconds between two attacks, as on the server. */
const pauseAfter = (kind: number) => (kind === Kind.hornet ? 0.75 : 1.05);

export class OwnBody {
  private readonly game: GameClient;
  private actor: Actor | null = null;
  private kind = -1;
  /** The action that is shown: an attack begins before the server confirms it. */
  act = 0;
  private actSeconds = 0;
  /** Seconds in which the server still has to confirm an attack. */
  private unconfirmed = 0;
  /** Seconds until the next attack can begin. */
  private attackPause = 0;
  private wasAttackHeld = false;
  private readonly sway = new FlowerSway();
  /** State in the last frame, with the normal of the last surface. */
  private readonly last = { hp: 100, mode: UNKNOWN_MODE, swim: 0, nx: 0, ny: 1, nz: 0 };
  private healed = 0;
  private nextDropIn = 0;
  private nextShakeIn = 0;
  private nextGrainIn = 0;

  constructor(game: GameClient) {
    this.game = game;
    game.net.listen('load', ({ k: load, e: end, more }) => {
      if (!(end === 'empty' && more)) this.showEnd(load);
    });
  }

  /** A work with a load has ended. */
  private showEnd(load: Load) {
    const { net, predictor, effects } = this.game;
    if (!net.self || !predictor.ready) return;
    const { x, y, z, nx, ny, nz, kind } = predictor.view;
    const size = relativeSize(kind);
    const color = worldColorOf(stockOf(load), net.self.pollenSp);
    effects.puff(x + nx * 0.4 * size, y + ny * 0.4 * size, z + nz * 0.4 * size, color, size);
  }

  reset() {
    this.actor = null;
    this.last.mode = UNKNOWN_MODE;
  }

  get anim() {
    return this.actor?.anim ?? null;
  }

  /** The action of a new snapshot. */
  follow(self: SelfState) {
    if (self.act === this.act) {
      this.unconfirmed = 0;
      return;
    }
    if (this.unconfirmed > 0) return;
    this.act = self.act;
    if (isAttack(self.act)) this.attackPause = Math.max(this.attackPause, pauseAfter(self.kind) - self.actAge);
    this.actSeconds = self.actAge;
  }

  passTime(dt: number) {
    this.actSeconds += dt;
    this.unconfirmed = Math.max(0, this.unconfirmed - dt);
    this.attackPause = Math.max(0, this.attackPause - dt);
  }

  /** The attack key shows its effect at once, without the way to the server and back. */
  watchAttack(isHeld: boolean, self: SelfState, body: Body) {
    const isPressed = isHeld && !this.wasAttackHeld;
    this.wasAttackHeld = isHeld;
    const canAttack =
      self.hp > 0 && (body.mode === Mode.fly || body.mode === Mode.walk) && !(self.flags & Flag.holding);
    if (!isPressed || !canAttack || this.attackPause > 0) return;
    this.act = self.kind === Kind.hornet ? Act.bite : Act.sting;
    this.actSeconds = 0;
    this.attackPause = pauseAfter(self.kind);
    this.unconfirmed = CONFIRMATION_SECONDS + this.game.net.rtt / 1000;
  }

  /** motion: measured speed of the drawn body, which a dance needs. */
  add(self: SelfState, body: Body, motion: V3, inside: number, dt: number) {
    const { game } = this;
    const { crew, impacts } = game;
    const actor = this.actorFor(self);
    const { input } = actor;
    setPose(input, body, body.mode === Mode.dance ? motion : undefined);
    input.act = this.act;
    input.actT = this.actSeconds;
    this.setCondition(input, self, dt);
    input.inside = inside > 0.5 ? 1 : 0;
    setTimeToLanding(input, game.world, (MOVE[body.kind] ?? MOVE[0]!).stand);
    this.setGaze(input);
    const flower = body.mode === Mode.walk && body.tag === Surface.flower ? body.ref : -1;
    this.sway.apply(input, game.scene, game.time, flower, dt);
    const { foe } = this.game.assist;
    const canDart = isAttack(this.act) && body.mode !== Mode.cling;
    if (foe && canDart && foe.distance < DART_RANGE) dartAt(input, foe, relativeSize(body.kind));
    this.showWounds(input, body.mode, self.hp, dt);
    this.showChanges(body, self.hp, inside);
    this.bleed(body, self.hp, dt);
    if (this.act === Act.shiver && body.mode === Mode.walk && self.wet > DRIPPING) this.shakeWater(body, self.wet, dt);
    this.showGathering(body, self, dt);
    this.remember(body, self.hp);
    crew.add(actor, impacts.animationTime(dt), game.time, body.mode === Mode.cling ? null : game.ground);
  }

  private actorFor(self: SelfState): Actor {
    if (this.actor && this.kind === self.kind) return this.actor;
    const { crew } = this.game;
    const actor = crew.actor(modelOf(self.kind), self.id);
    this.actor = actor;
    this.kind = self.kind;
    crew.hero = actor;
    return actor;
  }

  private setCondition(input: AnimInput, self: SelfState, dt: number) {
    input.pollen = self.pollen;
    input.nectar = self.nectar;
    input.age = clamp(self.age / OLD_AGE_DAYS);
    input.wet = self.wet;
    input.heat = clamp((self.heat - WARM_THORAX) / OVERHEAT_RANGE);
    input.wear = self.wear;
    input.dust += (self.pollen * 0.7 - input.dust) * damp(1, dt);
    input.pollenColor = pollenColorOf(self.pollenSp);
    wear(input, this.game.kin.style);
  }

  /** The head follows the view of the player. */
  private setGaze(input: AnimInput) {
    const { yaw, pitch } = this.game.input;
    const bodyYaw = Math.atan2(-input.fx, -input.fz);
    input.lookYaw = clamp(wrapPi(yaw - bodyYaw), -0.9, 0.9);
    input.lookPitch = clamp(pitch, -0.7, 0.7) * 0.6;
  }

  private showWounds(input: AnimInput, mode: number, hp: number, dt: number) {
    const { impacts } = this.game;
    const { kick } = impacts;
    impacts.flash *= Math.exp(-7.5 * dt);
    kick.step(dt);
    // whoever clings to a hornet is only shaken together with it
    if (mode !== Mode.cling) {
      input.sx += kick.x;
      input.sy += kick.y;
      input.sz += kick.z;
    }
    input.hurt = impacts.flash;
    input.wound = clamp((68 - hp) / 62);
    input.rim = 0;
  }

  /** Effects of healing, landing, taking off and falling into water. */
  private showChanges(body: Body, hp: number, inside: number) {
    const { last } = this;
    if (last.mode === UNKNOWN_MODE) return;
    const { effects } = this.game;
    const size = relativeSize(body.kind);
    if (hp > last.hp && body.mode !== Mode.dead) this.showHealing(body, hp - last.hp, size);
    if (last.mode === Mode.fly && body.mode === Mode.walk) {
      const x = body.x - body.nx * 0.35 * size;
      const y = body.y - body.ny * 0.35 * size;
      const z = body.z - body.nz * 0.35 * size;
      effects.burst('dust', x, y, z, body.nx, body.ny, body.nz, inside > 0.5 ? 0.5 : 1, size);
    } else if (last.mode === Mode.walk && body.mode === Mode.fly) {
      const x = body.x - last.nx * 0.5 * size;
      const y = body.y - last.ny * 0.5 * size;
      const z = body.z - last.nz * 0.5 * size;
      effects.burst('dust', x, y, z, last.nx, last.ny, last.nz, 0.5, size);
    }
    if (body.swim > 0.05 && last.swim <= 0.05) effects.burst('splash', body.x, body.y, body.z, 0, 1, 0, 1, size);
  }

  private showHealing(body: Body, gained: number, size: number) {
    this.healed += gained;
    if (this.healed <= HEALING_PER_BURST) return;
    this.healed = 0;
    this.game.effects.burst('heal', body.x, body.y, body.z, 0, 1, 0, 0.55, size);
  }

  /** The worse the wounds, the faster it drips. */
  private bleed(body: Body, hp: number, dt: number) {
    const isBleeding = hp > 0 && hp < BLEEDING_HEALTH && body.mode !== Mode.cell;
    if (!isBleeding) return;
    this.nextDropIn -= dt;
    if (this.nextDropIn >= 0) return;
    this.nextDropIn = 0.35 + hp * 0.03;
    this.game.effects.bleed(body.x, body.y, body.z, body.vx, body.vy, body.vz, relativeSize(body.kind));
  }

  /** A shivering bee throws the water off its wings. */
  private shakeWater(body: Body, wet: number, dt: number) {
    this.nextShakeIn -= dt;
    if (this.nextShakeIn > 0) return;
    this.nextShakeIn = SHAKE_SECONDS;
    const { x, y, z, nx, ny, nz } = body;
    this.game.effects.burst('shake', x, y, z, nx, ny, nz, 0.5 + wet, relativeSize(body.kind));
  }

  /** What the bee gathers or gives away floats around its head in its colour. */
  private showGathering({ x, y, z, hx, hy, hz, kind }: Body, { hint, workProgress, pollenSp }: SelfState, dt: number) {
    const { input, effects } = this.game;
    const flow = input.buttons & Button.use && workProgress > 0 ? flowOf(hint) : undefined;
    if (!flow) return;
    this.nextGrainIn -= dt;
    if (this.nextGrainIn > 0) return;
    this.nextGrainIn = GRAIN_SECONDS;
    const size = relativeSize(kind);
    const stock = flow.stocks[Math.floor(Math.random() * flow.stocks.length)]!;
    const reach = HEAD * size;
    effects.grain(
      x + hx * reach,
      y + hy * reach,
      z + hz * reach,
      worldColorOf(stock, pollenSp),
      GRAIN_SIZE * size,
      false,
    );
  }

  private remember(body: Body, hp: number) {
    const { last } = this;
    last.hp = hp;
    last.mode = body.mode;
    last.swim = body.swim;
    if (body.mode !== Mode.walk) return;
    last.nx = body.nx;
    last.ny = body.ny;
    last.nz = body.nz;
  }
}
