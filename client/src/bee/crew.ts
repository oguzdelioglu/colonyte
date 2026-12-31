// All bees of the game: loads their models, animates every actor, chooses the detail by its distance and draws it.
import type { UniVal } from '../engine/gl.ts';
import { clamp, damp, smooth } from '../engine/math.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { Animator, AnimInput, type Ground } from './animator.ts';
import { FULL_HAIR, loadSpecies, PLANS, SPECIES } from './crew/species.ts';
import type { BeeRenderer } from './renderer.ts';
import { BONES, PARAM, ROW } from './rig.ts';

export { QUEEN_PLAN, SPECIES } from './crew/species.ts';

/** One animal with its animation. */
export class Actor {
  anim: Animator;
  input = new AnimInput();
  /** species, see SP */
  sp: number;
  /** its row of the data texture, relative to its own position */
  row = new Float32Array(ROW.width * 4);
  /** size on the screen in pixels and distance to the camera */
  px = 0;
  dist = 0;
  /** within the view of the camera */
  seen = false;
  /** visibility 0..1: falls when the animal is right at the camera or in the line of sight */
  see = 1;
  /** a ghost stays below 1 */
  opacity = 1;
  /** time and frames since the last update of the animation */
  private waitingTime = 0;
  private waitingFrames = 99;

  constructor(crew: Crew, sp: number, seed: number) {
    this.sp = sp;
    this.anim = new Animator(crew.renderer.species[sp]!.sk, PLANS[sp]!, seed);
  }

  /** Animates only in each `every`-th frame; the position is always up to date. */
  tick(dt: number, time: number, ground: Ground | null, every: number) {
    this.waitingTime += dt;
    this.waitingFrames++;
    if (this.waitingFrames < every) return;
    const { input } = this;
    this.anim.update(input, this.waitingTime, time, input.x, input.y, input.z, this.row, 0, ground);
    this.waitingTime = 0;
    this.waitingFrames = 0;
  }
}

/** Size of a body in body space, for its size on the screen. */
const BODY_SIZE = 3.6;
const MIN_DISTANCE = 0.3;
/** Animals below this visibility or size (pixels) are not drawn. */
const MIN_VISIBILITY = 0.03;
const MIN_PIXELS = 2.2;
/** Almost visible animals are drawn opaque, which is faster. */
const OPAQUE_VISIBILITY = 0.97;
/** Range of the shadows, for animals inside and outside of the view. */
const SHADOW_DISTANCE = 90;
const UNSEEN_SHADOW_DISTANCE = 25;
/** The wide shadow cascade is only for large things. */
const MAX_SHADOW_RADIUS = 100;
const DETAILED_SHADOW_RADIUS = 10;

/** Frames between two updates of the animation, by the size on the screen. */
function framesPerUpdate(pixels: number): number {
  if (pixels > 70) return 1;
  return pixels > 24 ? 2 : 3;
}

function levelOfDetail(pixels: number, quality: Quality): number {
  if (pixels > 430) return quality.heroLod;
  return pixels > 105 ? 2 : 3;
}

/** Copies of each wing for the blur of the beat. */
function wingCopies(pixels: number, quality: Quality): number {
  if (pixels > 330) return quality.wings;
  if (pixels > 120) return Math.ceil(quality.wings * 0.45);
  return pixels > 40 ? 3 : 2;
}

/** Number of hairs an animal should get, as if it had the full fur of a honey bee. */
function wantedHairs(pixels: number, distance: number, isHero: boolean, quality: Quality): number {
  if (distance >= quality.hairDist * (isHero ? 9 : 2.2)) return 0;
  const nearLimit = Math.max(quality.nearHair, pixels > 300 ? quality.heroHair * 0.5 : 0);
  return Math.min(isHero ? quality.heroHair : nearLimit, Math.round(FULL_HAIR * (pixels / 620) ** 1.7));
}

export class Crew {
  renderer: BeeRenderer;
  quality: Quality;
  /** relief texture; the renderer of the start screen uses the same one */
  bump: Uint8Array[];
  /** the camera is inside the player's bee: it is not drawn but stays animated */
  blind = false;
  /** the player's bee */
  hero: Actor | null = null;
  private cam!: Camera;
  private screenHeight = 1080;
  /** animals and hairs in this frame */
  private count = 0;
  private hairsWanted = 0;

  private constructor(r: BeeRenderer, q: Quality, bump: Uint8Array[]) {
    this.renderer = r;
    this.quality = q;
    this.bump = bump;
  }

  /** `max`: number of animals that can be drawn at once. */
  static async load(q: Quality, onStep: (done: number, total: number) => void = () => {}, max = 256): Promise<Crew> {
    const { renderer, bump } = await loadSpecies(q, onStep, max);
    return new Crew(renderer, q, bump);
  }

  actor(sp: number, seed: number) {
    return new Actor(this, sp, seed);
  }

  // ---- the list of a frame ----

  begin(cam: Camera, pixelH: number) {
    this.cam = cam;
    this.screenHeight = pixelH;
    this.count = 0;
    this.hairsWanted = 0;
    this.renderer.begin();
  }

  /** Animates an actor and, if it is visible, adds it to the list of this frame. */
  add(actor: Actor, dt: number, time: number, ground: Ground | null) {
    const { cam } = this;
    const { input } = actor;
    const { scale } = PLANS[actor.sp]!;
    const isHero = actor === this.hero;
    const x = input.x + input.sx - cam.pos.x;
    const y = input.y + input.sy - cam.pos.y;
    const z = input.z + input.sz - cam.pos.z;
    const distance = Math.max(MIN_DISTANCE, Math.hypot(x, y, z));
    const pixels = ((BODY_SIZE * scale) / distance) * (this.screenHeight / (2 * Math.tan(cam.fov / 2)));
    actor.dist = distance;
    actor.px = pixels;
    const visibility = isHero ? 1 : this.clear(x, y, z, distance, scale / PLANS[SPECIES.bee]!.scale);
    actor.see += (visibility * actor.opacity - actor.see) * damp(11, dt);
    if (actor.see < MIN_VISIBILITY) {
      actor.tick(dt, time, ground, 2);
      return;
    }
    actor.seen = cam.sees(x, y, z, 3 * scale);
    const isDrawn = actor.seen || distance < UNSEEN_SHADOW_DISTANCE;
    if (!isDrawn || (isHero && this.blind)) {
      if (isHero) actor.tick(dt, time, ground, 1);
      return;
    }
    if (pixels < MIN_PIXELS || this.count >= this.renderer.max) return;
    actor.tick(dt, time, ground, isHero ? 1 : framesPerUpdate(pixels));
    this.submit(actor, x, y, z);
  }

  /** Adds an animated actor at a position relative to the camera to the list of the renderer. */
  private submit(actor: Actor, x: number, y: number, z: number) {
    const { quality, renderer } = this;
    const { px: pixels, dist: distance, seen } = actor;
    const { fx, fy, fz, ux, uy, uz } = actor.input;
    const row = this.count++;
    const alpha = actor.see > OPAQUE_VISIBILITY ? 1 : actor.see;
    this.writeRow(actor, row * ROW.width * 4, alpha);
    const hairs = seen ? wantedHairs(pixels, distance, actor === this.hero, quality) : 0;
    this.hairsWanted += hairs;
    // left direction = up x forward
    const leftX = uy * fz - uz * fy;
    const leftY = uz * fx - ux * fz;
    const leftZ = ux * fy - uy * fx;
    renderer.submit({
      row,
      sp: actor.sp,
      lod: levelOfDetail(pixels, quality),
      hairs,
      hairW: 1,
      wings: seen ? wingCopies(pixels, quality) : 0,
      side: -(x * leftX + y * leftY + z * leftZ),
      dist: distance,
      shadow: distance < SHADOW_DISTANCE,
      x,
      y,
      z,
      alpha,
    });
  }

  /** Copies the row of an actor to the data of the renderer and makes its matrices relative to the camera. */
  private writeRow({ row, input }: Actor, offset: number, alpha: number) {
    const { data } = this.renderer;
    const { pos } = this.cam;
    data.set(row, offset);
    for (let bone = 0; bone < BONES; bone++) {
      const matrix = offset + bone * 12;
      data[matrix + 3]! += input.x - pos.x;
      data[matrix + 7]! += input.y - pos.y;
      data[matrix + 11]! += input.z - pos.z;
    }
    data[offset + (ROW.params + PARAM.misc) * 4 + 3] = alpha;
  }

  /**
   * How visible an animal may be: one that almost touches the lens or comes between the camera and the player's bee
   * does not block the view but fades like a ghost. `size`: factor compared with a worker bee.
   */
  private clear(x: number, y: number, z: number, distance: number, size: number) {
    const near = smooth(1.3 * size, 2.9 * size, distance);
    const hero = this.hero?.input;
    if (!hero || this.blind) return near;
    const { pos } = this.cam;
    const heroX = hero.x - pos.x;
    const heroY = hero.y - pos.y;
    const heroZ = hero.z - pos.z;
    // nearest point on the line from the camera (0) to the player's bee (1)
    const t = (x * heroX + y * heroY + z * heroZ) / Math.max(1e-3, heroX * heroX + heroY * heroY + heroZ * heroZ);
    if (t <= 0 || t > 0.9) return near;
    const fromLine = Math.hypot(x - heroX * t, y - heroY * t, z - heroZ * t);
    return near * (1 - 0.88 * (1 - smooth(0.5 * size, 1.1 * size, fromLine)) * (1 - smooth(0.62, 0.88, t)));
  }

  /** Shares the hairs of the frame among the animals and uploads their data. */
  finish() {
    const { renderer } = this;
    const limit = this.quality.heroHair * 2.4;
    const share = Math.min(1, limit / Math.max(1, this.hairsWanted));
    for (const draw of renderer.draws) {
      const available = renderer.species[draw.sp]!.hair?.count ?? 0;
      // Species with thin fur get fewer hairs.
      const density = available / FULL_HAIR > 0.5 ? 1 : (available / FULL_HAIR) * 1.6;
      draw.hairs = Math.min(available, Math.floor(draw.hairs * share * density));
      // Fewer hairs are drawn wider, so that the fur looks equally dense.
      const full = draw.sp === SPECIES.bee ? FULL_HAIR : available;
      if (draw.hairs) draw.hairW = clamp(Math.sqrt(full / draw.hairs), 1, 5.5);
    }
    renderer.upload();
  }

  // ---- drawing ----

  /** Draws the shadow cascade with the given centre and radius. */
  shadow(light: ArrayLike<number>, c: { x: number; y: number; z: number }, radius: number) {
    if (radius > MAX_SHADOW_RADIUS) return;
    const { pos } = this.cam;
    this.renderer.drawDepth(light, {
      x: c.x - pos.x,
      y: c.y - pos.y,
      z: c.z - pos.z,
      r: radius * 1.5 + 3,
      min: radius < DETAILED_SHADOW_RADIUS ? this.quality.heroLod : 2,
    });
  }

  opaque(u: Record<string, UniVal>) {
    this.renderer.drawBodies(u);
    this.renderer.drawHairs(u);
  }

  transparent(u: Record<string, UniVal>, jitter = 0) {
    this.renderer.drawFaded(u);
    this.renderer.drawWings(u, jitter);
  }
}
