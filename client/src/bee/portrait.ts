// A "photo" of one animal: many pictures through different points of the lens are added up, as in the original bee
// scene. The start screen and the life card use it.

import {
  bindTarget,
  caps,
  drawVerts,
  FULLSCREEN_VERTEX,
  frame,
  fullscreen,
  gl,
  Program,
  resolveTarget,
  type Target,
  target,
  texture,
} from '../engine/gl.ts';
import { Color, frustum, lookMat, mul, ortho, TAU, V3 } from '../engine/math.ts';
import { EnvMap } from '../engine/pmrem.ts';
import { hoverBones, hoverMatrix, hoverPhase } from './hover.ts';
import { wornLook } from './looks.ts';
import type { BeeRenderer } from './renderer.ts';
import { PARAM, Pose, ROW } from './rig.ts';
import { ACCUM_F, FINAL_F, MEADOW_F, STUDIO_SKY } from './shaders.ts';

/** Main light and the light from behind: position and colour. */
const KEY_LIGHT = new V3(-3.2, 6.2, 4.2);
const RIM_LIGHT = new V3(5, 5.2, -5.5);
const KEY_COLOR = new Color(0xfff0d8).scale(3.3);
const RIM_COLOR = new Color(0xffd089).scale(4.3);
const SHADOW_SIZE = 2048;
const NEAR = 1;
const FAR = 60;
const ORIGIN = new V3();

/** The main light throws shadows so far around the middle of the picture. */
const SHADOW_REACH = 3;

/** From clip space (-1..1) to texture space (0..1). */
const CLIP_TO_TEXTURE = [0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1];

/** Number `index` (from 1) of the Halton sequence, which fills 0..1 evenly. */
function halton(index: number, base: number): number {
  let fraction = 1;
  let result = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    fraction /= base;
    result += fraction * (i % base);
  }
  return result;
}

/**
 * The blurred meadow is made for 16:9. With other proportions it is not stretched but cropped, mostly on the right.
 */
export function drawMeadow(p: Program, t: Target) {
  const aspect = t.w / t.h;
  const madeFor = 16 / 9;
  if (Math.abs(aspect - madeFor) < 0.01) {
    fullscreen(p, t);
    return;
  }
  const isNarrow = aspect < madeFor;
  const width = isNarrow ? Math.round(t.h * madeFor) : t.w;
  const height = isNarrow ? t.h : Math.round(t.w / madeFor);
  p.use();
  bindTarget(t, -Math.round((width - t.w) * 0.74), -Math.round((height - t.h) * 0.5), width, height);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  drawVerts(3);
}

export interface Shot {
  /** point in the middle of the picture */
  target: V3;
  camera: V3;
  /** vertical field of view in degrees */
  fov: number;
  /** radius of the lens; larger: more blur */
  lens: number;
  /** a point that is sharp */
  focus: V3;
}
export const HERO_SHOT: Shot = {
  target: new V3(-1.45, 0.17, 0),
  camera: new V3(-6.6, 2.35, 11.2),
  fov: 22.5,
  lens: 0.04,
  focus: new V3(-0.35, 0, 0.35),
};

/** Sets the pose at time t and returns the matrix of the body relative to the camera. */
export type Poser = (t: number, cam: V3, pose: Pose, data: Float32Array, off: number) => ArrayLike<number>;
/** A second animal of the same species. */
export interface Companion {
  /** what it wears, packed as in shared/lineage.ts */
  style: number;
  poser: Poser;
  /** it is so many seconds ahead, so that the two do not move as one */
  ahead: number;
}

/** Axes and dimensions of a shot. */
interface View {
  forward: V3;
  right: V3;
  up: V3;
  /** half the height of the picture at distance 1 and in the focal plane */
  halfHeight: number;
  focalHalfHeight: number;
}

function viewOf({ target: middle, camera, fov, focus }: Shot): View {
  const forward = middle.clone().sub(camera).normalize();
  const right = new V3().crossVectors(forward, new V3(0, 1, 0)).normalize();
  const up = new V3().crossVectors(right, forward);
  const halfHeight = Math.tan((fov * Math.PI) / 360);
  return { forward, right, up, halfHeight, focalHalfHeight: halfHeight * focus.clone().sub(camera).dot(forward) };
}

export class Portrait {
  W: number;
  H: number;
  shot: Shot = HERO_SHOT;
  hairs = Infinity;
  hairW = 1;
  lod = 0;
  species = 0;
  /** What a player wears, packed as in shared/lineage.ts. */
  style = 0;
  companion: Companion | null = null;
  pose = new Pose();
  private r: BeeRenderer;
  private env: EnvMap;
  private meadow: Program;
  private final: Program;
  private accum: Program;
  private back: Target;
  private scene: Target;
  private sum: Target;
  private shadow: { fbo: WebGLFramebuffer; tex: WebGLTexture };
  /** matrices of the main light: to clip space and to the shadow texture */
  private lightClip: number[];
  private lightTexture: number[];
  /** By default the hovering of the original scene. */
  poser: Poser = (t, cam, pose) => {
    hoverBones(t, pose);
    return hoverMatrix(t, cam);
  };
  phase = hoverPhase;

  /** reach: how far around the middle the animals throw shadows on themselves and on each other. */
  constructor(r: BeeRenderer, W: number, H: number, samples = 4, reach = SHADOW_REACH) {
    this.r = r;
    this.W = W;
    this.H = H;
    this.env = new EnvMap(STUDIO_SKY);
    this.env.bake();
    this.meadow = new Program('meadow', FULLSCREEN_VERTEX, MEADOW_F);
    this.final = new Program('final', FULLSCREEN_VERTEX, FINAL_F);
    this.accum = new Program('accum', FULLSCREEN_VERTEX, ACCUM_F);
    this.back = target(W, H);
    this.scene = target(W, H, { depth: 'buffer', samples });
    this.sum = target(W, H, { fmt: caps.floatColor && caps.floatBlend ? gl.RGBA32F : gl.RGBA16F });
    this.shadow = this.createShadow();
    const lightView = lookMat(KEY_LIGHT, KEY_LIGHT.clone().scale(-1));
    this.lightClip = mul(ortho(-reach, reach, reach, -reach, 1, 16), lightView) as number[];
    this.lightTexture = mul(CLIP_TO_TEXTURE, this.lightClip) as number[];
    gl.disable(gl.BLEND);
    drawMeadow(this.meadow, this.back);
  }

  private createShadow() {
    const tex = texture(SHADOW_SIZE, SHADOW_SIZE, null, { fmt: gl.DEPTH_COMPONENT32F, filter: 'nearest' });
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    return { fbo, tex };
  }

  /** Calculates the poses at time t, seen from a camera position, and puts nothing else into the renderer. */
  private place(t: number, cam: V3) {
    const { r, companion } = this;
    r.begin();
    this.placeAnimal(0, t, cam, this.poser, this.style);
    if (companion) this.placeAnimal(1, t + companion.ahead, cam, companion.poser, companion.style);
    r.upload();
  }

  private placeAnimal(row: number, t: number, cam: V3, poser: Poser, style: number) {
    const { r } = this;
    const { data } = r;
    const species = r.species[this.species]!;
    const offset = row * ROW.width * 4;
    data.fill(0, offset, offset + ROW.width * 4);
    const root = poser(t, cam, this.pose, data, offset);
    this.pose.solve(species.sk, root, 1, data, offset);
    const wing = offset + (ROW.params + PARAM.wing) * 4;
    data[wing] = this.phase(t);
    data[wing + 3] = 1;
    const look = offset + (ROW.params + PARAM.look) * 4;
    data[look] = wornLook(style, 'shimmer');
    data[look + 1] = wornLook(style, 'flower');
    r.submit({
      row,
      sp: this.species,
      lod: this.lod,
      hairs: Math.min(this.hairs, species.hair?.count ?? 0),
      hairW: this.hairW,
      wings: 1,
      side: 1,
      dist: 1,
      shadow: true,
    });
  }

  /**
   * Draws the picture at time t with N samples. `shutter`: exposure time in seconds.
   * Without `out` it goes to the canvas.
   */
  draw(t: number, N: number, shutter: number, out: Target | null = null) {
    this.place(t, ORIGIN);
    this.drawShadow();
    bindTarget(this.sum);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const view = viewOf(this.shot);
    for (let i = 0; i < N; i++) {
      this.placeCamera(view, i, t, t + ((i + 0.5) / N - 0.5) * shutter);
      this.drawScene();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.accum.set({ t: this.scene.tex, k: 1 / N });
      fullscreen(this.accum, this.sum);
    }
    gl.disable(gl.BLEND);
    this.final.set({ a: this.sum.tex, b: this.back.tex });
    fullscreen(this.final, out);
  }

  private drawShadow() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.r.drawDepth(this.lightClip);
  }

  /** Sets the camera to a point of the lens and places the animal at the time of this sample. */
  private placeCamera(view: View, sample: number, time: number, sampleTime: number) {
    const { W, H, shot } = this;
    const { forward, right, up, halfHeight, focalHalfHeight } = view;
    const radius = shot.lens * Math.sqrt(halton(sample + 1, 2));
    const angle = TAU * halton(sample + 1, 3);
    const lensX = radius * Math.cos(angle);
    const lensY = radius * Math.sin(angle);
    const eye = shot.camera.clone().addScaled(right, lensX).addScaled(up, lensY);
    // Shift of the picture in pixels: the focal plane stays in place, plus a random part of a pixel for smooth edges.
    const shiftX = ((-lensX / focalHalfHeight) * H) / 2 + halton(sample + 1, 5) - 0.5;
    const shiftY = ((lensY / focalHalfHeight) * H) / 2 + halton(sample + 1, 7) - 0.5;
    const top = halfHeight - (shiftY * 2 * halfHeight) / H;
    const left = (-halfHeight * W) / H + (shiftX * 2 * halfHeight) / H;
    this.place(sampleTime, eye);
    const viewMatrix = lookMat(ORIGIN, forward);
    const projection = frustum(left, left + (2 * halfHeight * W) / H, top, top - 2 * halfHeight, NEAR, FAR);
    const fromCamera = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, eye.x, eye.y, eye.z, 1];
    frame.set('uView', viewMatrix);
    frame.set('uProj', projection);
    frame.set('uVP', mul(projection, viewMatrix));
    frame.set('uShadow', mul(this.lightTexture, fromCamera));
    frame.set('uCam', [eye.x, eye.y, eye.z, time]);
    frame.set('uSunDir', KEY_LIGHT.clone().normalize().arr());
    frame.set('uSunCol', KEY_COLOR.arr());
    frame.set('uRimDir', RIM_LIGHT.clone().normalize().arr());
    frame.set('uRimCol', RIM_COLOR.arr());
    frame.upload();
  }

  private drawScene() {
    const { r } = this;
    bindTarget(this.scene);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const uniforms = { uGolden: this.shadow.tex, uEnv: this.env.tex, uEnvHive: this.env.tex };
    r.drawBodies(uniforms);
    r.drawHairs(uniforms);
    r.drawWings(uniforms);
    resolveTarget(this.scene);
  }

  free() {
    this.back.free();
    this.scene.free();
    this.sum.free();
    gl.deleteTexture(this.shadow.tex);
    gl.deleteFramebuffer(this.shadow.fbo);
  }
}
