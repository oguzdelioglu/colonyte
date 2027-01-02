// The steps of a frame: shadow cascades, HDR scene (MSAA), depth of field, bloom, light shafts, final colours.
import type { Atmosphere } from '../world/sky.ts';
import {
  bindForEditing,
  bindTarget,
  FULLSCREEN_VERTEX,
  frame,
  fullscreen,
  gl,
  Program,
  resolveTarget,
  type Target,
  target,
  texture,
} from './gl.ts';
import { clamp, lookMat, type Mat4, mul, ortho, V3 } from './math.ts';
import type { Camera } from './pipeline/camera.ts';
import * as shaders from './pipeline/shaders.ts';
import type { Quality } from './quality.ts';

export { Camera } from './pipeline/camera.ts';

// ---- shadow ----

/** Room for objects between the sun and the area that a cascade covers. */
const SHADOW_DEPTH_MARGIN = 220;
/** With a single cascade the middle one is used, a little smaller. */
const SINGLE_CASCADE_INDEX = 1;
const SINGLE_CASCADE_SCALE = 0.7;
/** The outer cascades are moved forward, where the camera looks. */
const CASCADE_FORWARD_SHARE = 0.55;

// ---- fog and light ----

const FOG_HEIGHT_FALLOFF = 0.012;
const FOG_BASE_HEIGHT = 30;
const FOG_MAX = 0.97;
/** An eye outside sees the inside of the hive dark; this is what remains of its light. */
const HIVE_LIGHT_FROM_OUTSIDE = 0.26;
/** Strength of the rim light on bees inside the hive. */
const HIVE_RIM_LIGHT = 0.42;
/** Clock of the shaders: starts again every hour, so that it stays exact. */
const SHADER_CLOCK_PERIOD_SECONDS = 3600;

// ---- effects ----

/** Largest radius of the blur as a share of the picture height. */
const BOKEH_RADIUS = 0.0135;
const BLOOM_LEVELS = 5;
const BLOOM_STRENGTH = 0.055;
const SHAFT_STRENGTH = 0.09;
const MIN_SHAFT = 0.01;
/** Distance of the point that stands for the sun when it is projected. */
const SUN_DISTANCE = 1000;

const NONE: [number, number, number, number] = [0, 0, 0, 0];

/** Draws the contents of the scene; the pipeline calls the parts at the right time. */
export interface SceneDraw {
  shadow(lightVP: Mat4, cascade: number, center: V3, radius: number): void;
  opaque(): void;
  background(): void;
  transparent(): void;
}

/** Effects of the state of the player on the picture. */
export interface PostFx {
  /** colours as a bee sees them, 0..1 */
  vision: number;
  hurt: number;
  /** ice at the rim of the picture, 0..1 */
  frost?: number;
  /** saturation */
  sat: number;
  vignette: number;
  tint: [number, number, number];
  /** 1: the camera is inside the hive */
  interior: number;
  bloom: number;
  /** brightness setting of the player */
  light?: number;
  /** direction of a hit on the screen (x, y), its strength, heartbeat at low health */
  hit?: [number, number, number, number];
  /** area of the task: position in the world and radius */
  goal?: [number, number, number, number];
  /** the storm front: radius of the free area around the hive, and visibility of the wall */
  front?: [number, number];
  /** colour and strength of its highlight */
  goalColor?: [number, number, number, number];
  /** a lamp in the night: position in the world and radius, and how many times brighter it makes red, green and blue */
  lamp?: [number, number, number, number];
  lampColor?: [number, number, number, number];
}

const half = (pixels: number) => Math.max(1, pixels >> 1);
const pixelSize = (t: Target) => [1 / t.w, 1 / t.h];

export class Pipeline {
  hdr!: Target;
  w = 0;
  h = 0;
  q: Quality;
  shadowTex!: WebGLTexture;
  /** radius that each cascade covers */
  radii = [4.5, 34, 260];
  lightMats: Mat4[] = [[], [], []];
  private shadowFramebuffer!: WebGLFramebuffer;
  private cascadeCenters = [new V3(), new V3(), new V3()];

  /** Halved scene with the circle of confusion; also the source of the bloom. */
  private halfScene: Target | null = null;
  private blurredScene: Target | null = null;
  /** Scene with depth of field. Transparent objects are drawn on top, with the depth of the scene. */
  private composite: Target | null = null;
  private compositeFramebuffer: WebGLFramebuffer | null = null;
  private bloomLevels: Target[] = [];
  private shafts: Target | null = null;

  private downsampleProgram = new Program('dof-down', FULLSCREEN_VERTEX, shaders.DOF_DOWNSAMPLE);
  private bokehProgram = new Program('bokeh', FULLSCREEN_VERTEX, shaders.DOF_BOKEH);
  private compositeProgram = new Program('dof-comp', FULLSCREEN_VERTEX, shaders.DOF_COMPOSITE);
  private bloomDownProgram = new Program('bloom-d', FULLSCREEN_VERTEX, shaders.BLOOM_DOWN);
  private bloomUpProgram = new Program('bloom-u', FULLSCREEN_VERTEX, shaders.BLOOM_UP);
  private shaftProgram = new Program('shaft', FULLSCREEN_VERTEX, shaders.LIGHT_SHAFTS);
  private finalProgram = new Program('final', FULLSCREEN_VERTEX, shaders.FINAL);
  private black = texture(1, 1, new Uint8Array([0, 0, 0, 255]));

  constructor(q: Quality) {
    this.q = q;
    this.createShadowMap();
  }

  private createShadowMap() {
    const { cascades, shadow: size } = this.q;
    if (this.shadowTex) {
      gl.deleteTexture(this.shadowTex);
      gl.deleteFramebuffer(this.shadowFramebuffer);
    }
    this.shadowTex = gl.createTexture()!;
    bindForEditing(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size * cascades, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFramebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
  }

  /** Takes effect with the next `resize`. */
  setQuality(q: Quality) {
    this.q = q;
    this.createShadowMap();
    this.w = 0;
  }

  /** Creates the render targets again if the size of the picture has changed. */
  resize(width: number, height: number) {
    const w = Math.max(2, width | 0);
    const h = Math.max(2, height | 0);
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.freeTargets();
    this.hdr = target(w, h, { samples: this.q.msaa, depth: 'texture', filter: 'linear' });
    this.halfScene = target(half(w), half(h), { filter: 'linear' });
    this.blurredScene = this.q.dof ? target(half(w), half(h), { filter: 'linear' }) : null;
    this.shafts = target(Math.max(1, w >> 2), Math.max(1, h >> 2), { fmt: gl.R16F, filter: 'linear' });
    this.composite = null;
    if (this.q.dof) this.createComposite(w, h);
    this.bloomLevels = [];
    let bloomWidth = half(w);
    let bloomHeight = half(h);
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      bloomWidth = half(bloomWidth);
      bloomHeight = half(bloomHeight);
      this.bloomLevels.push(target(bloomWidth, bloomHeight, { fmt: gl.R11F_G11F_B10F, filter: 'linear' }));
    }
  }

  private freeTargets() {
    this.hdr?.free();
    this.halfScene?.free();
    this.blurredScene?.free();
    this.composite?.free();
    if (this.compositeFramebuffer) {
      gl.deleteFramebuffer(this.compositeFramebuffer);
      this.compositeFramebuffer = null;
    }
    this.shafts?.free();
    for (const level of this.bloomLevels) level.free();
  }

  private createComposite(w: number, h: number) {
    this.composite = target(w, h, { filter: 'linear' });
    this.compositeFramebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.compositeFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.composite.tex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.hdr.depth!, 0);
  }

  render(
    cam: Camera,
    atmosphere: Atmosphere,
    focus: V3,
    time: number,
    wind: [number, number, number, number],
    scene: SceneDraw,
    fx: PostFx,
    wetness = 0,
  ) {
    cam.aspect = this.w / this.h;
    cam.update();
    const exposure = atmosphere.exposure * (fx.light ?? 1);
    const isOutside = fx.interior < 0.999;
    const texelSizes = this.placeCascades(cam, atmosphere.light, focus);
    this.uploadFrame(cam, atmosphere, time, wind, fx, wetness, exposure, texelSizes);
    if (isOutside) this.drawShadows(scene);

    const hasDepthOfField = this.composite !== null && cam.aperture > 0;
    this.drawScene(scene, hasDepthOfField);
    gl.disable(gl.BLEND);
    this.downsample(cam, hasDepthOfField ? cam.aperture : 0);
    if (hasDepthOfField) this.applyDepthOfField(scene);
    if (this.q.bloom) this.drawBloom();
    const shaftStrength = isOutside ? this.drawShafts(cam, atmosphere, fx.interior) : 0;

    this.finalProgram.set({
      uC: hasDepthOfField ? this.composite!.tex : this.hdr.tex,
      uBloom: this.q.bloom ? this.bloomLevels[0]!.tex : this.black,
      uShaft: shaftStrength ? this.shafts!.tex : this.black,
      uK: [fx.frost ?? 0, BLOOM_STRENGTH * fx.bloom, shaftStrength * SHAFT_STRENGTH, exposure],
      uShaftCol: atmosphere.sunColor,
      uTint: fx.tint,
      uFx: [fx.vision, fx.hurt, fx.sat, time],
      uHit: fx.hit ?? NONE,
      uVig: [fx.vignette, this.w / this.h],
    });
    fullscreen(this.finalProgram, null);
  }

  /** Radius that is drawn into cascade i. */
  private cascadeRadius(i: number): number {
    return this.radii[this.q.cascades === 1 ? SINGLE_CASCADE_INDEX : i]!;
  }

  /**
   * Places the cascades around the focus. Their centres snap to whole texels, so that shadows do not shimmer when
   * the camera moves. Returns the value of uSplit: the size of a texel for each cascade, and their number.
   */
  private placeCascades(cam: Camera, light: V3, focus: V3): number[] {
    const count = this.q.cascades;
    const texelSizes = [0, 0, 0, count];
    const right = new V3().crossVectors(new V3(0, 1, 0), light).normalize();
    const up = new V3().crossVectors(light, right);
    for (let i = 0; i < count; i++) {
      const radius = this.cascadeRadius(i) * (count === 1 ? SINGLE_CASCADE_SCALE : 1);
      const texel = (2 * radius) / this.q.shadow;
      const wanted = focus.clone().addScaled(cam.fwd, i ? radius * CASCADE_FORWARD_SHARE : 0);
      const alongRight = Math.round(wanted.dot(right) / texel) * texel;
      const alongUp = Math.round(wanted.dot(up) / texel) * texel;
      const alongLight = wanted.dot(light);
      texelSizes[i] = texel;
      const center = right.clone().scale(alongRight).addScaled(up, alongUp).addScaled(light, alongLight);
      this.cascadeCenters[i]!.copy(center);
      const depth = radius * 2 + SHADOW_DEPTH_MARGIN;
      const eye = center
        .clone()
        .sub(cam.pos)
        .addScaled(light, depth * 0.5);
      const lightMatrix = mul(
        ortho(-radius, radius, radius, -radius, 0, depth),
        lookMat(eye, light.clone().scale(-1), up),
      );
      this.lightMats[i] = lightMatrix;
      // from clip space to the part of the atlas that belongs to this cascade
      const toAtlas = [0.5 / count, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, (i + 0.5) / count, 0.5, 0.5, 1];
      frame.set('uShadow', mul(toAtlas, lightMatrix), i * 16);
    }
    return texelSizes;
  }

  private uploadFrame(
    cam: Camera,
    atmosphere: Atmosphere,
    time: number,
    wind: number[],
    fx: PostFx,
    wetness: number,
    exposure: number,
    texelSizes: number[],
  ) {
    const { light } = atmosphere;
    // a second light from behind, opposite to the sun, that lines the edges of the bees
    const rim = new V3(-light.x, 0, -light.z)
      .normalize()
      .addScaled(cam.fwd, 0.9)
      .add(new V3(0, 0.72, 0))
      .normalize();
    const hiveLight = HIVE_LIGHT_FROM_OUTSIDE + 0.74 * fx.interior;
    frame.set('uView', cam.view);
    frame.set('uProj', cam.proj);
    frame.set('uVP', cam.viewProjection);
    frame.set('uCam', [cam.pos.x, cam.pos.y, cam.pos.z, time % SHADER_CLOCK_PERIOD_SECONDS]);
    frame.set('uSunDir', [light.x, light.y, light.z, atmosphere.night]);
    frame.set('uSunCol', [...atmosphere.sunColor, atmosphere.sky[3]!]);
    frame.set('uRimDir', [rim.x, rim.y, rim.z, 0]);
    frame.set('uRimCol', [...atmosphere.rimColor, 0]);
    const [frontRadius, frontStrength] = fx.front ?? [0, 0];
    frame.set('uFogCol', [...atmosphere.fog, frontRadius]);
    frame.set('uFogP', [atmosphere.fogDensity, FOG_HEIGHT_FALLOFF, FOG_BASE_HEIGHT, FOG_MAX]);
    frame.set('uWind', wind);
    frame.set('uMisc', [fx.vision, wetness, HIVE_RIM_LIGHT, 1 / this.q.shadow]);
    frame.set('uSplit', texelSizes);
    frame.set('uAmb', [...atmosphere.ambient, 0]);
    frame.set('uEnvK', [atmosphere.reflectionStrength, hiveLight, exposure, frontStrength]);
    frame.set('uGoal', fx.goal ?? NONE);
    frame.set('uGoalC', fx.goalColor ?? NONE);
    frame.set('uLamp', fx.lamp ?? NONE);
    frame.set('uLampC', fx.lampColor ?? NONE);
    frame.upload();
  }

  private drawShadows(scene: SceneDraw) {
    const { cascades, shadow: size } = this.q;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFramebuffer);
    gl.viewport(0, 0, size * cascades, size);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 3);
    for (let i = 0; i < cascades; i++) {
      gl.viewport(i * size, 0, size, size);
      scene.shadow(this.lightMats[i]!, i, this.cascadeCenters[i]!, this.cascadeRadius(i));
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  private drawScene(scene: SceneDraw, hasDepthOfField: boolean) {
    bindTarget(this.hdr);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    scene.opaque();
    scene.background();
    if (!hasDepthOfField) scene.transparent();
    resolveTarget(this.hdr);
  }

  private downsample(cam: Camera, aperture: number) {
    this.downsampleProgram.set({
      uC: this.hdr.tex,
      uD: this.hdr.depth!,
      uP: [cam.focus, aperture, cam.near, cam.far],
      uPx: [1 / this.w, 1 / this.h],
    });
    fullscreen(this.downsampleProgram, this.halfScene);
  }

  private applyDepthOfField(scene: SceneDraw) {
    this.bokehProgram.set({
      uC: this.halfScene!.tex,
      uPx: pixelSize(this.halfScene!),
      uR: this.h * BOKEH_RADIUS,
      uN: this.q.dof === 2 ? 40 : 18,
    });
    fullscreen(this.bokehProgram, this.blurredScene);
    this.compositeProgram.set({ uC: this.hdr.tex, uDof: this.blurredScene!.tex });
    fullscreen(this.compositeProgram, this.composite);
    // Transparent objects come after the blur: wings do not get blurred together with the background.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.compositeFramebuffer);
    gl.viewport(0, 0, this.w, this.h);
    gl.enable(gl.DEPTH_TEST);
    scene.transparent();
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }

  /** Shrinks the bright parts step by step, then adds every level to the next larger one. */
  private drawBloom() {
    const levels = this.bloomLevels;
    let source = this.halfScene!;
    for (let i = 0; i < levels.length; i++) {
      this.bloomDownProgram.set({ t: source.tex, uPx: pixelSize(source), uFirst: i ? 0 : 1 });
      fullscreen(this.bloomDownProgram, levels[i]!);
      source = levels[i]!;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = levels.length - 1; i > 0; i--) {
      const smaller = levels[i]!;
      this.bloomUpProgram.set({ t: smaller.tex, uPx: pixelSize(smaller) });
      fullscreen(this.bloomUpProgram, levels[i - 1]!);
    }
    gl.disable(gl.BLEND);
  }

  /** Draws light shafts if the sun is near the view by day. Returns their strength, 0 if there are none. */
  private drawShafts(cam: Camera, atmosphere: Atmosphere, interior: number): number {
    const { sun } = atmosphere;
    const sunOnScreen = cam.project(
      cam.pos.x + sun.x * SUN_DISTANCE,
      cam.pos.y + sun.y * SUN_DISTANCE,
      cam.pos.z + sun.z * SUN_DISTANCE,
      1,
      1,
    );
    if (!sunOnScreen || !this.q.dof || atmosphere.night >= 0.5) return 0;
    const [x, y] = sunOnScreen;
    const fromCenter = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5));
    const strength = clamp(1.6 - fromCenter * 1.6) * (1 - interior);
    if (strength <= MIN_SHAFT) return 0;
    this.shaftProgram.set({ uD: this.hdr.depth!, uSunUv: [x, 1 - y, 1], uAsp: cam.aspect });
    fullscreen(this.shaftProgram, this.shafts);
    return strength;
  }
}
