// Draws the wild animals (spider, frog, bird and so on), the spider webs and the cloud of pesticide in the garden.
import { Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import { lerp, smoothStep } from '../../../shared/rng.ts';
import { FLOWERS, GARDEN, type World } from '../../../shared/world.ts';
import { canvas, drawMesh, drawVerts, gl, type Mesh, mesh, Program, type UniVal } from '../engine/gl.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import type { Rig, Skin } from './critter-mesh.ts';
import { type Beast, type CritterIn, createBeast, type Place } from './critters/beast.ts';
import { HeldWeb } from './critters/held-web.ts';
import { CRITTER_KINDS, CRUMB, kindIndex } from './critters/kinds.ts';
import { Poser } from './critters/poser.ts';
import { CRITTER_FRAGMENT, CRITTER_VERTEX, WING_FRAGMENT } from './critters/shader.ts';
import { SPRAY_FRAGMENT, SPRAY_VERTEX } from './critters/spray-shader.ts';
import { WEB_FRAGMENT, WEB_VERTEX } from './critters/web-shader.ts';
import { webMesh } from './critters/webs.ts';

export type { CritterIn } from './critters/beast.ts';
export { CRUMB, TWIG } from './critters/kinds.ts';

/** Highest number of webs, as in the shader. */
const MAX_WEBS = 10;

/** A web is finished when its growth is above 1. */
const FULL_GROWTH = 1.01;

/** Seconds that a spider needs to spin a web. */
const SPIN_TIME = 7;

const WEB_VIEW_DISTANCE = 430;
const SPRAY_VIEW_DISTANCE = 1700;

/** Puffs of the cloud of pesticide at full quality. */
const SPRAY_PUFFS = 150;

/** An animal is visible up to its radius × this factor. */
const VIEW_FACTOR = 240;

/** What lives on the comb or comes in from outside; nothing else is drawn inside the hive. */
const SEEN_INSIDE: ReadonlySet<number> = new Set([Kind.moth, Kind.mouse, Kind.beetle, CRUMB]);
/** What lives on the comb casts no shadow: the sun does not get there. */
const WITHOUT_SHADOW: ReadonlySet<number> = new Set([Kind.moth, Kind.beetle]);

/** Number of frames after which an animal that the game no longer reports is forgotten. */
const FORGET_FRAMES = 30;

const NO_GLOW = [0, 0, 0, 0];

interface KindMeshes {
  body: Mesh;
  /** transparent wings */
  wings: Mesh | null;
  rig: Rig;
  surface: number[];
}

const skinToMesh = (skin: Skin): Mesh =>
  mesh(
    {
      0: { data: skin.pos, size: 3 },
      1: { data: skin.nrm, size: 3 },
      2: { data: skin.col, size: 4 },
      3: { data: skin.bone, size: 4, int: true },
    },
    skin.index,
  );

/** Orange, blue, yellow and red, in linear light: they stand out from the grass and from the white flowers. */
const BUTTERFLY_COLORS = [
  [1, 0.2, 0.01],
  [0.03, 0.17, 1],
  [1, 0.6, 0.01],
  [0.9, 0.05, 0.03],
] as const;

/** A moth in the air is easy to see at night. */
const PALE_MOTH = [2, 1.95, 2.05, 1];
const NO_TINT = [1, 1, 1, 0];

/** A crab spider takes the colour of the flower on which it sits, and every butterfly has one of its own. */
function updateTint(beast: Beast, state: CritterIn) {
  if (state.kind === Kind.butterfly) beast.tint = [...BUTTERFLY_COLORS[state.id % BUTTERFLY_COLORS.length]!, 1];
  if (state.kind === Kind.moth) beast.tint = state.mode === Mode.fly ? PALE_MOTH : NO_TINT;
  if (state.kind !== Kind.crab || state.speed === undefined) return;
  const flower = FLOWERS[state.speed];
  if (!flower) return;
  const [red, green, blue] = flower.color;
  beast.tint = [lerp(0.2, 1, red), lerp(0.2, 1, green), lerp(0.2, 1, blue), 1];
}

/** Rim light; a hit shows as a red flash. */
function updateGlow(beast: Beast, state: CritterIn) {
  const hurt = state.hurt ?? 0;
  const share = CRITTER_KINDS[kindIndex(state.kind)]!.glow ?? 1;
  const [red, green, blue, strength] = hurt > 0.02 ? [1.6, 0.5 + 0.5 * hurt, 0.3, hurt * 1.4] : (state.glow ?? NO_GLOW);
  beast.glow = [red!, green! * share, blue! * share, strength! * share];
}

export class Critters {
  private readonly program = new Program('critter', CRITTER_VERTEX, CRITTER_FRAGMENT);
  private readonly depthProgram = new Program('critter-depth', CRITTER_VERTEX, 'void main(){}', '#define DEPTH\n');
  private readonly webProgram = new Program('web', WEB_VERTEX, WEB_FRAGMENT);
  private readonly sprayProgram = new Program('spray', SPRAY_VERTEX, SPRAY_FRAGMENT);
  private readonly wingProgram = new Program('critter-wing', CRITTER_VERTEX, WING_FRAGMENT);
  private readonly kinds: KindMeshes[];
  private readonly beasts = new Map<number, Beast>();
  private readonly visible: Beast[] = [];
  private readonly webs: { mesh: Mesh; threadCount: number };
  private readonly poser = new Poser();
  private frameNumber = 0;
  /** which webs are intact, 0 or 1 */
  activeWebs: number[];
  /** progress of the spinning of every web, 0..1 */
  private readonly webGrowth = new Float32Array(MAX_WEBS).fill(FULL_GROWTH);
  /** place where a prisoner pulls at a web, and strength */
  pull = [0, -9999, 0, 0];
  readonly heldWeb = new HeldWeb();
  /** density of the cloud of pesticide, 0..1 */
  spray = 0;
  isSpraying = false;
  private readonly world: World;
  /** share of the particles that is drawn at this quality */
  private readonly particleDensity: number;

  constructor(world: World, q: Quality) {
    this.world = world;
    this.particleDensity = q.particles;
    const detail = q.heroLod > 1 ? 0.62 : 1;
    this.kinds = CRITTER_KINDS.map(({ build, surface }) => {
      const { skin, rig, wing } = build(detail);
      return { rig, surface, body: skinToMesh(skin), wings: wing ? skinToMesh(wing) : null };
    });
    this.activeWebs = world.webs.map(() => 1);
    this.webs = webMesh(world);
  }

  /** Begins a frame; then `add` reports every animal, and `end` closes it. */
  begin(dt: number) {
    this.frameNumber++;
    this.poser.time += dt;
    this.visible.length = 0;
    this.heldWeb.update(dt, this.activeWebs);
    this.activeWebs.forEach((isOn, web) => {
      if (this.heldWeb.isFalling(web)) return;
      const growth = this.webGrowth[web]!;
      this.webGrowth[web] = isOn ? Math.min(FULL_GROWTH, growth + dt / SPIN_TIME) : Math.max(0.1, growth - dt * 6);
    });
    this.spray += ((this.isSpraying ? 1 : 0) - this.spray) * (1 - Math.exp(-dt * 0.35));
    this.pull[3]! *= Math.exp(-dt * 3);
  }

  /** Poses an animal. prey: the point at which the tongue of a frog aims. */
  add(state: CritterIn, cam: Camera, dt: number, prey: Place | null) {
    let beast = this.beasts.get(state.id);
    if (!beast) {
      beast = createBeast(state);
      this.beasts.set(state.id, beast);
    }
    beast.lastFrame = this.frameNumber;
    updateTint(beast, state);
    updateGlow(beast, state);
    const index = kindIndex(state.kind);
    this.poser.start(beast, state, this.kinds[index]!.rig, cam, dt);
    CRITTER_KINDS[index]!.pose(this.poser, prey);
    const eye = cam.pos;
    const distanceSquared = (beast.x - eye.x) ** 2 + (beast.y - eye.y) ** 2 + (beast.z - eye.z) ** 2;
    const isNear = distanceSquared < (beast.radius * VIEW_FACTOR) ** 2;
    if (isNear && cam.seesWorld(beast.x, beast.y, beast.z, beast.radius + 6)) this.visible.push(beast);
  }

  end() {
    for (const [id, beast] of this.beasts)
      if (beast.lastFrame < this.frameNumber - FORGET_FRAMES) this.beasts.delete(id);
  }

  private meshesOf(beast: Beast): KindMeshes {
    return this.kinds[kindIndex(beast.kind)]!;
  }

  /** insideHive: only what belongs there is drawn. */
  opaque(u: Record<string, UniVal>, insideHive = false) {
    let isPrepared = false;
    for (const beast of this.visible) {
      if (insideHive && !SEEN_INSIDE.has(beast.kind)) continue;
      if (!isPrepared) {
        this.program.set(u);
        gl.disable(gl.CULL_FACE);
        isPrepared = true;
      }
      const { body, surface } = this.meshesOf(beast);
      const inside = this.world.inHive(beast.x, beast.y, beast.z);
      this.program.set({ uB: beast.matrices, uK: surface, uTint: beast.tint, uGlow: beast.glow, uInside: inside });
      drawMesh(body);
    }
  }

  /** center and radius: sphere that the shadow cascade covers. */
  shadow(light: ArrayLike<number>, cascade: number, center: Place, radius: number) {
    if (!this.visible.length) return;
    let isPrepared = false;
    for (const beast of this.beasts.values()) {
      const distance = Math.hypot(beast.x - center.x, beast.y - center.y, beast.z - center.z);
      if (distance > radius * 1.6 + beast.radius) continue;
      // large animals cast no shadow in the finest cascade
      if (cascade === 0 && (beast.kind === Kind.frog || beast.kind === Kind.bird)) continue;
      if (WITHOUT_SHADOW.has(beast.kind)) continue;
      if (!isPrepared) {
        this.depthProgram.set({ uLight: light });
        gl.disable(gl.CULL_FACE);
        isPrepared = true;
      }
      this.depthProgram.set({ uB: beast.matrices });
      const { body, wings } = this.meshesOf(beast);
      drawMesh(body);
      if (wings && cascade < 2) drawMesh(wings);
    }
  }

  /** Wings, webs and the cloud of pesticide. day: time of day, for the dew on the webs. */
  transparent(cam: Camera, u: Record<string, UniVal>, day: number) {
    const seesWeb = this.world.webs.some(
      (web) =>
        cam.seesWorld(web.x, web.y, web.z, web.r * 2) &&
        Math.hypot(web.x - cam.pos.x, web.z - cam.pos.z) < WEB_VIEW_DISTANCE,
    );
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.drawWings(u);
    if (seesWeb) this.drawWebs(cam, u, day);
    this.drawSpray(cam, u);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  private drawWings(u: Record<string, UniVal>) {
    let isPrepared = false;
    for (const beast of this.visible) {
      const { wings } = this.meshesOf(beast);
      if (!wings) continue;
      if (!isPrepared) {
        this.wingProgram.set(u);
        isPrepared = true;
      }
      this.wingProgram.set({ uB: beast.matrices });
      drawMesh(wings);
    }
  }

  private drawWebs(cam: Camera, u: Record<string, UniVal>, day: number) {
    const dew = smoothStep(0.2, 0.27, day) * smoothStep(0.46, 0.34, day);
    this.webProgram.set({
      ...u,
      ...this.heldWeb.uniforms,
      uGrow: this.webGrowth,
      uPull: this.pull,
      uPxW: cam.aspect,
      uMinW: 1.15 / canvas.height,
      uDew: dew,
    });
    drawVerts(4, this.webs.threadCount, gl.TRIANGLE_STRIP, this.webs.mesh.vao);
  }

  private drawSpray(cam: Camera, u: Record<string, UniVal>) {
    const distance = Math.hypot(cam.pos.x - GARDEN.x, cam.pos.z - GARDEN.z);
    if (this.spray <= 0.01 || distance >= SPRAY_VIEW_DISTANCE) return;
    this.sprayProgram.set({ ...u, uAmt: this.spray });
    drawVerts(4, Math.round(SPRAY_PUFFS * Math.max(0.5, this.particleDensity)), gl.TRIANGLE_STRIP);
  }
}
