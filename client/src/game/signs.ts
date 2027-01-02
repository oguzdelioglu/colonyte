// Glowing signs in the world: area of the task, rings, beam of light, trail, aim of the landing and halos of enemies.

import { Mode } from '../../../shared/actions.ts';
import type { Body } from '../../../shared/move.ts';
import { toLinear } from '../bee/looks.ts';
import { clamp, smooth, V3 } from '../engine/math.ts';
import { BLUE, GOLD, RED } from '../world/effects.ts';
import type { GameClient } from './game.ts';
import type { Ring } from './guide.ts';
import type { Spot } from './landing.ts';
import { relativeSize } from './pose.ts';
import { type Step, Tone } from './step-parts.ts';
import type { Threat, ThreatKind } from './threat.ts';

type Color = readonly [number, number, number];
type Point = [number, number, number];

const LATER_RING_COLOR: Color = [1, 0.8, 0.5];
const FREE_LANDING_COLOR: Color = [1, 0.93, 0.76];
const GOLDEN: Color = [1, 0.86, 0.36];
const NEXT_FLOWER_COLOR: Color = [1, 0.78, 0.3];
/** Seconds between two sparkles of the golden dew, and how far they are visible. */
const SPARKLE_SECONDS = 0.45;
const SPARKLE_RANGE = 160;
/** The beam of light and flowers of the task are visible from / up to this distance. */
const BEAM_RANGE = 22;
const FLOWER_RANGE = 120;

/** So many arrows lead around a comb: the turn has to be seen from the middle of its side. */
const ARROWS_AROUND_COMB = 20;

const HALO_RADIUS: Partial<Record<ThreatKind, number>> = { web: 4, frog: 9, bird: 12, lizard: 7, mantis: 7, mouse: 7 };
const AIM_RADIUS: Partial<Record<ThreatKind, number>> = {
  bee: 1.5,
  ant: 1.5,
  moth: 1.5,
  mantis: 3.6,
  lizard: 3.6,
  mouse: 3.6,
};
const DEFAULT_AIM_RADIUS = 2.3;

const colorOf = (step: Step | null): Color => {
  if (step?.tone === Tone.urgent) return RED;
  return step?.tone === Tone.water ? BLUE : GOLD;
};

export class Signs {
  private readonly game: GameClient;
  /** Slow blinking, 0..1. */
  private blink = 0;
  private nextSparkleAt = 0;

  constructor(game: GameClient) {
    this.game = game;
  }

  draw(isOutside: boolean) {
    const { game } = this;
    const { self, predictor, guide, assist, threats } = game;
    game.fx.goalColor = undefined;
    if (!self || !predictor.ready || self.hp <= 0 || self.mode === Mode.dead) return;
    this.blink = 0.5 + 0.5 * Math.sin(game.time * 4.2);
    const player = predictor.view;
    const isCaught = self.mode === Mode.held || self.mode === Mode.cling;
    const { step } = guide;
    const rings = isOutside && !isCaught ? guide.rings() : [];
    if (guide.gold >= 0 && isOutside) this.drawGold(guide.gold, player);
    if (guide.wayOn.flower >= 0 && isOutside) this.drawNextFlower(guide.wayOn.flower, player);
    if (rings.length) this.drawRings(rings);
    // a ring is a sign of its own; somebody who has to stay near the other one sees the rings of the other one
    const isAtRing = rings.length > 0 && step?.targetId === undefined;
    if (step?.target && !isCaught) this.drawStep(step, step.target, player, isOutside, isAtRing);
    if (assist.spot && player.mode === Mode.fly && !isCaught) this.drawLandingAim(assist.spot, step, player);
    for (const threat of threats.list) this.drawThreatHalo(threat);
    if (assist.foe && !isCaught) this.drawAttackAim(assist.foe);
  }

  // ---- the step of the task ----

  private drawStep(step: Step, target: Point, player: Body, isOutside: boolean, isAtRing: boolean) {
    const { effects, guide, world } = this.game;
    const [x, y, z] = target;
    const { far } = guide;
    const color = colorOf(step);
    const hasArea = isOutside && !isAtRing;
    if (hasArea && step.radius > 0) this.lightArea(step, target, color);
    if (hasArea && far > BEAM_RANGE && !step.shines) this.drawBeam(step, target, color);
    if (step.targetId !== undefined) {
      const radius = step.tone === Tone.urgent ? 3.4 : 1.9;
      const nearness = 0.2 + 0.8 * smooth(20, 60, far); // from near, the animal itself has to be seen
      effects.halo(x, y, z, radius, color, (0.5 + 0.5 * this.blink) * smooth(140, 60, far) * nearness);
    }
    if (step.flower !== undefined && far < FLOWER_RANGE) this.drawFlowerAim(step.flower, far, GOLD);

    const from = new V3(player.x + player.nx * 0.5, player.y + player.ny * 0.5, player.z + player.nz * 0.5);
    const to = new V3(x, y, z);
    const opacity = this.game.wayArrows.strength;
    if (!opacity) return;
    if (isOutside) {
      const aboveGround = (px: number, py: number, pz: number) => Math.max(py, world.height(px, pz) + 2.4);
      effects.trail([from, to], clamp(far * 0.05, 3.2, 7), color, 0.85 * opacity, aboveGround);
    } else {
      const turns = (guide.way?.corners ?? []).map(([cx, cy, cz]) => new V3(cx, cy, cz));
      const spacing = player.mode === Mode.fly ? 2.4 : 1.15;
      const mostArrows = turns.length ? ARROWS_AROUND_COMB : undefined;
      effects.trail([from, ...turns, to], spacing, color, 0.8 * opacity, (_x, py) => py, mostArrows);
    }
  }

  /** Inside the area the ground calms down: there the target has its own sign. */
  private lightArea(step: Step, [x, y, z]: Point, color: Color) {
    const { fx, guide } = this.game;
    const strength =
      (step.tone === Tone.urgent ? 1.2 : 1) * (0.42 + 0.58 * smooth(step.radius * 0.7, step.radius * 1.7, guide.far));
    fx.goal = [x, y, z, step.radius];
    fx.goalColor = [color[0], color[1], color[2], strength];
  }

  /** The own ring is golden and blinks when it is due. Those of the other one of two have the colour of that player. */
  private drawRings(rings: readonly Ring[]) {
    const { effects, guide, party, time } = this.game;
    const rotation = time * 0.25;
    const mate = guide.duty?.mate === undefined ? undefined : party.mateOf(guide.duty.mate);
    rings.forEach(({ x, y, z, radius, dx, dy, dz, isOwn, isDue }, index) => {
      if (isDue && isOwn) {
        effects.ring(x, y, z, dx, dy, dz, radius * (1 + 0.04 * this.blink), GOLD, 1.15 + 0.5 * this.blink, rotation);
        effects.halo(x, y, z, radius * 0.55, GOLD, 0.28 * this.blink);
      } else if (!isOwn && mate) {
        effects.ring(x, y, z, dx, dy, dz, radius * 0.94, toLinear(mate.color), isDue ? 0.95 : 0.3 / index, rotation);
      } else {
        // whoever waits has to be there when the turn comes
        const isNext = index === 1 && guide.duty?.part === 'wait';
        effects.ring(x, y, z, dx, dy, dz, radius * 0.94, LATER_RING_COLOR, isNext ? 0.75 : 0.32 / index, rotation);
      }
    });
  }

  private drawBeam(step: Step, [x, y, z]: Point, color: Color) {
    const { effects, guide, world } = this.game;
    const { far } = guide;
    const ground = Math.max(world.height(x, z), world.water(x, z));
    const foot = step.flower !== undefined || step.targetId !== undefined ? y : ground;
    const width = clamp(far * 0.04, 1.6, 44);
    const opacity = smooth(BEAM_RANGE, 48, far) * (0.62 + 0.38 * this.blink);
    effects.beam(x, foot, z, 46 + far * 0.4, width, color, opacity);
  }

  /** The flower with the golden dew: a slender beam from afar, a glitter from near. */
  private drawGold(id: number, player: Body) {
    const { effects, world, time } = this.game;
    const flower = world.flowers[id];
    if (!flower) return;
    const { x, y, z, nx, ny, nz, radius } = flower;
    const far = Math.hypot(x - player.x, y - player.y, z - player.z);
    effects.beam(x, y, z, 30 + far * 0.25, clamp(far * 0.02, 1.2, 9), GOLDEN, smooth(14, 40, far) * 0.9);
    effects.aim(x, y, z, nx, ny, nz, Math.max(1.6, radius * 1.15), GOLDEN, 0.7 + 0.5 * this.blink);
    effects.halo(x + nx, y + ny, z + nz, Math.max(1.4, radius * 0.7), GOLDEN, 0.7 + 0.4 * this.blink);
    if (time < this.nextSparkleAt || far > SPARKLE_RANGE) return;
    this.nextSparkleAt = time + SPARKLE_SECONDS;
    effects.burst('done', x + nx, y + ny, z + nz, nx, ny, nz, 0.35, 0.8);
  }

  private drawFlowerAim(id: number, far: number, color: Color, strength = 1) {
    const { effects, world } = this.game;
    const flower = world.flowers[id];
    if (!flower) return;
    const { x, y, z, nx, ny, nz } = flower;
    const opacity = (0.55 + 0.6 * this.blink) * smooth(FLOWER_RANGE, 80, far) * strength;
    effects.aim(x, y, z, nx, ny, nz, Math.max(1.6, flower.radius * 1.15), color, opacity);
  }

  /** The flower after the one that has run dry lights up for a moment, when the task does not lead to one. */
  private drawNextFlower(id: number, player: Body) {
    const { effects, guide, world } = this.game;
    const { x, y, z, nx, ny, nz, radius } = world.flowers[id]!;
    const far = Math.hypot(x - player.x, y - player.y, z - player.z);
    const { strength } = guide.wayOn;
    const beam = smooth(BEAM_RANGE, BEAM_RANGE * 2, far) * (0.5 + 0.3 * this.blink) * strength;
    effects.beam(x, y, z, 30 + far * 0.3, clamp(far * 0.025, 1.2, 12), NEXT_FLOWER_COLOR, beam);
    effects.halo(x + nx, y + ny, z + nz, Math.max(1.6, radius), NEXT_FLOWER_COLOR, (0.4 + 0.3 * this.blink) * strength);
    this.drawFlowerAim(id, far, NEXT_FLOWER_COLOR, strength);
  }

  // ---- landing and enemies ----

  private drawLandingAim(spot: Spot, step: Step | null, player: Body) {
    const { effects, assist } = this.game;
    const isLanding = assist.busy === 'land';
    const radius = spot.markerRadius * (isLanding ? 1.05 : 1) * relativeSize(player.kind);
    const color = isLanding || spot.id === step?.flower ? GOLD : FREE_LANDING_COLOR;
    const opacity = (isLanding ? 1.5 : 0.7) * smooth(52, 30, spot.distance);
    effects.aim(spot.x, spot.y, spot.z, spot.nx, spot.ny, spot.nz, radius, color, opacity);
  }

  /** An enemy nearby is easy to see: the halo must not cover it. */
  private drawThreatHalo(threat: Threat) {
    const { kind, x, y, z, distance } = threat;
    if (threat.id === this.game.guide.step?.targetId) return; // it already has the sign of the task
    const strength = this.haloStrength(threat);
    if (!(strength > 0.01)) return;
    const visibility = smooth(kind === 'hornet' ? 300 : 110, 40, distance);
    const radius = HALO_RADIUS[kind] ?? 2.6 + distance * 0.012;
    const color = kind === 'bee' || threat.isHarmless ? GOLD : RED;
    const opacity = strength * visibility * (0.2 + 0.8 * smooth(5, 26, distance));
    this.game.effects.halo(x, y, z, radius, color, opacity);
  }

  private haloStrength({ kind, isHunting, id }: Threat) {
    if (kind === 'web') return 0.5;
    if (isHunting) return 0.95 + 0.4 * Math.sin(this.game.time * 9);
    if (kind !== 'bee') return 0.6;
    return id === this.game.assist.foe?.id ? 0.8 : 0;
  }

  private drawAttackAim({ x, y, z, kind }: Threat) {
    const { effects, cam, assist } = this.game;
    const eye = cam.cam.pos;
    const radius = AIM_RADIUS[kind] ?? DEFAULT_AIM_RADIUS;
    effects.aim(x, y, z, eye.x - x, eye.y - y, eye.z - z, radius, RED, assist.busy === 'foe' ? 1.5 : 0.85);
  }
}
