// Mercek birikimli "fotoğraf" çizimi: orijinal draw(t, N, obturator). Açılış ekranı ve Yaşam Kartı bunu kullanır.
import {
  bindTarget,
  caps,
  drawVerts,
  editTex,
  FULL,
  frame,
  fullscreen,
  gl,
  Program,
  resolveTarget,
  type Target,
  target,
} from '../engine/gl.ts';
import { Color, frustum, lookMat, mul, ortho, TAU, V3 } from '../engine/math.ts';
import { EnvMap } from '../engine/pmrem.ts';
import { hoverBones, hoverMatrix, hoverPhase } from './hover.ts';
import type { BeeRenderer } from './renderer.ts';
import { PARAM, Pose, ROW } from './rig.ts';
import { ACCUM_F, FINAL_F, MEADOW_F, STUDIO_SKY } from './shaders.ts';

const KEY = new V3(-3.2, 6.2, 4.2);
const RIM = new V3(5, 5.2, -5.5);
const halton = (i: number, b: number) => {
  let f = 1;
  let r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
const ORIGIN = new V3();

/** Bulanık çayır 16:9 için çizilmiştir: başka oranlarda esnetilmez, sağ tarafı ağırlıklı kırpılır. */
export function drawMeadow(p: Program, t: Target) {
  const a = t.w / t.h;
  const k = 16 / 9;
  if (Math.abs(a - k) < 0.01) {
    fullscreen(p, t);
    return;
  }
  const w = a < k ? Math.round(t.h * k) : t.w;
  const h = a < k ? t.h : Math.round(t.w / k);
  p.use();
  bindTarget(t, -Math.round((w - t.w) * 0.74), -Math.round((h - t.h) * 0.5), w, h);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  drawVerts(3);
}
export interface Shot {
  target: V3;
  camera: V3;
  fov: number;
  lens: number;
  focus: V3;
}
export const HERO_SHOT: Shot = {
  target: new V3(-1.45, 0.17, 0),
  camera: new V3(-6.6, 2.35, 11.2),
  fov: 22.5,
  lens: 0.04,
  focus: new V3(-0.35, 0, 0.35),
};

export class Portrait {
  W: number;
  H: number;
  shot: Shot = HERO_SHOT;
  hairs = Infinity;
  hairW = 1;
  lod = 0;
  species = 0;
  pose = new Pose();
  private env: EnvMap;
  private meadow: Program;
  private final: Program;
  private accum: Program;
  private back: Target;
  private scene: Target;
  private sum: Target;
  private shadow: { fbo: WebGLFramebuffer; tex: WebGLTexture };
  private r: BeeRenderer;
  private lightVP: number[];
  private lightTex: number[];
  /** Pozu değiştirmek için: varsayılan orijinal asılı kalma. Kök matrisi döndürür. */
  poser: (t: number, cam: V3, pose: Pose, data: Float32Array, off: number) => ArrayLike<number> = (t, cam, pose) => {
    hoverBones(t, pose);
    return hoverMatrix(t, cam);
  };
  phase = hoverPhase;
  constructor(r: BeeRenderer, W: number, H: number, samples = 4) {
    this.r = r;
    this.W = W;
    this.H = H;
    this.env = new EnvMap(STUDIO_SKY);
    this.env.bake();
    this.meadow = new Program('meadow', FULL, MEADOW_F);
    this.final = new Program('final', FULL, FINAL_F);
    this.accum = new Program('accum', FULL, ACCUM_F);
    this.back = target(W, H);
    this.scene = target(W, H, { depth: 'buffer', samples });
    this.sum = target(W, H, { fmt: caps.floatColor && caps.floatBlend ? gl.RGBA32F : gl.RGBA16F });
    const t = gl.createTexture()!;
    editTex(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT32F, 2048, 2048);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    this.shadow = { fbo: f, tex: t };
    this.lightVP = mul(ortho(-3, 3, 3, -3, 1, 16), lookMat(KEY, KEY.clone().scale(-1))) as number[];
    this.lightTex = mul([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1], this.lightVP) as number[];
    gl.disable(gl.BLEND);
    drawMeadow(this.meadow, this.back);
  }
  private place(t: number, cam: V3, side = 1) {
    const r = this.r;
    const sp = r.species[this.species]!;
    const d = r.data;
    d.fill(0, 0, ROW.width * 4);
    const root = this.poser(t, cam, this.pose, d, 0);
    this.pose.solve(sp.sk, root, 1, d, 0);
    const P = (ROW.params + PARAM.wing) * 4;
    d[P] = this.phase(t);
    d[P + 3] = 1;
    r.begin();
    r.submit({
      row: 0,
      sp: this.species,
      lod: this.lod,
      hairs: Math.min(this.hairs, sp.hair?.count ?? 0),
      hairW: this.hairW,
      wings: 1,
      side,
      dist: 1,
      shadow: true,
    });
    r.upload();
  }
  draw(t: number, N: number, shutter: number, out: Target | null = null) {
    const { W, H, shot, r } = this;
    const kr = new Color(0xfff0d8).scale(3.3);
    const rr = new Color(0xffd089).scale(4.3);
    this.place(t, ORIGIN);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fbo);
    gl.viewport(0, 0, 2048, 2048);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    r.drawDepth(this.lightVP);
    bindTarget(this.sum);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const D = shot.target.clone().sub(shot.camera).normalize();
    const R = new V3().crossVectors(D, new V3(0, 1, 0)).normalize();
    const U = new V3().crossVectors(R, D);
    const th = Math.tan((shot.fov * Math.PI) / 360);
    const hh = th * shot.focus.clone().sub(shot.camera).dot(D);
    for (let i = 0; i < N; i++) {
      const rad = shot.lens * Math.sqrt(halton(i + 1, 2));
      const an = TAU * halton(i + 1, 3);
      const lx = rad * Math.cos(an);
      const ly = rad * Math.sin(an);
      const eye = shot.camera.clone().addScaled(R, lx).addScaled(U, ly);
      const ox = ((-lx / hh) * H) / 2 + halton(i + 1, 5) - 0.5;
      const oy = ((ly / hh) * H) / 2 + halton(i + 1, 7) - 0.5;
      const top = th - (oy * 2 * th) / H;
      const left = (-th * W) / H + (ox * 2 * th) / H;
      this.place(t + ((i + 0.5) / N - 0.5) * shutter, eye);
      const view = lookMat(ORIGIN, D);
      const proj = frustum(left, left + (2 * th * W) / H, top, top - 2 * th, 1, 60);
      frame.set('uView', view);
      frame.set('uProj', proj);
      frame.set('uVP', mul(proj, view));
      frame.set('uShadow', mul(this.lightTex, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, eye.x, eye.y, eye.z, 1]));
      frame.set('uCam', [eye.x, eye.y, eye.z, t]);
      frame.set('uSunDir', KEY.clone().normalize().arr());
      frame.set('uSunCol', kr.arr());
      frame.set('uRimDir', RIM.clone().normalize().arr());
      frame.set('uRimCol', rr.arr());
      frame.upload();
      bindTarget(this.scene);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const u = { uGolden: this.shadow.tex, uEnv: this.env.tex, uEnvHive: this.env.tex };
      r.drawBodies(u);
      r.drawHairs(u);
      r.drawWings(u);
      resolveTarget(this.scene);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.accum.set({ t: this.scene.tex, k: 1 / N });
      fullscreen(this.accum, this.sum);
    }
    gl.disable(gl.BLEND);
    this.final.set({ a: this.sum.tex, b: this.back.tex });
    fullscreen(this.final, out);
  }
  free() {
    this.back.free();
    this.scene.free();
    this.sum.free();
    gl.deleteTexture(this.shadow.tex);
    gl.deleteFramebuffer(this.shadow.fbo);
  }
}
