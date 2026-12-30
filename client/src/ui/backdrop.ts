// Açılış ekranı ve Yaşam Kartı için orijinal makro sahne. Modeller oyunla ortaktır; yalnız çizici ayrıdır.

import type { Crew } from '../bee/crew.ts';
import { hoverBones, hoverMatrix } from '../bee/hover.ts';
import { drawMeadow, HERO_SHOT, Portrait, type Shot } from '../bee/portrait.ts';
import { BeeRenderer } from '../bee/renderer.ts';
import { FINAL_F, MEADOW_F } from '../bee/shaders.ts';
import { bindTarget, canvas, FULL, fullscreen, gl, Program, target, texture } from '../engine/gl.ts';
import { V3 } from '../engine/math.ts';
import type { Quality } from '../engine/quality.ts';

const HAIRS = 57000;
const ease = (k: number) => 1 - (1 - k) ** 3;
/** Modeller hazırlanırken orijinal sahnenin bulanık çayırı görünür. */
export function meadowOnly() {
  const w = (canvas.width = Math.max(2, Math.round(innerWidth * Math.min(devicePixelRatio, 1.5))));
  const h = (canvas.height = Math.max(2, Math.round(innerHeight * Math.min(devicePixelRatio, 1.5))));
  const back = target(w, h);
  const none = texture(1, 1, new Uint8Array(4));
  const m = new Program('meadow', FULL, MEADOW_F);
  const f = new Program('final', FULL, FINAL_F);
  gl.disable(gl.BLEND);
  drawMeadow(m, back);
  f.set({ a: none, b: back.tex });
  fullscreen(f, null);
  back.free();
  gl.deleteTexture(none);
}
export class Backdrop {
  private crew: Crew;
  private q: Quality;
  private r: BeeRenderer | null = null;
  private p: Portrait | null = null;
  private t = 0;
  private n: number;
  private acc = 0;
  private cnt = 0;
  private cap = 1;
  species = 0;
  private next = 0; /** sahneye giriş (0..1) ve taraf değişince çıkış */
  private enter = 0;
  private leave = 0;
  constructor(crew: Crew, q: Quality) {
    this.crew = crew;
    this.q = q;
    this.n = q.portraitN;
  }
  /** Taraf seçilince öteki böcek uçarak gelir. */
  pick(sp: number) {
    this.next = sp;
    if (this.enter <= 0) this.species = sp;
  }
  private renderer() {
    if (!this.r) {
      this.r = new BeeRenderer(4, this.crew.bump, true);
      this.r.species = this.crew.r.species;
    }
    return this.r;
  }
  /** Dikey ekranda arı üst yarıya, metin alt yarıya oturur. */
  private shot(w: number, h: number): Shot {
    const a = w / h;
    const big = this.species === 1 ? 1.16 : 1;
    if (a > 1.25) {
      const k = Math.max(0, 1.7778 - a);
      return { ...HERO_SHOT, target: new V3(-1.45 + k * 1.2, 0.17, 0), fov: HERO_SHOT.fov * big * (1 + k * 0.35) };
    }
    return {
      target: new V3(-0.15, -1.72, 0),
      camera: new V3(-6.6, 2.35, 11.2),
      fov: (21 / Math.max(0.42, Math.min(1, a))) * 0.82 * big,
      lens: 0.04,
      focus: new V3(-0.35, 0, 0.35),
    };
  }
  private size() {
    const k = Math.min(devicePixelRatio, 2) * this.cap;
    const w = innerWidth * k;
    const h = innerHeight * k;
    const m = Math.min(1, (this.q.name === 'high' ? 1440 : this.q.name === 'mid' ? 1080 : 900) / Math.min(w, h));
    return [Math.max(2, Math.round(w * m)), Math.max(2, Math.round(h * m))] as const;
  }
  private setup(p: Portrait) {
    const n = this.crew.r.species[this.species]!.hair?.count ?? 0;
    p.species = this.species;
    p.lod = 0;
    p.hairs = Math.min(n, this.q.heroHair);
    p.hairW = this.species === 0 ? Math.min(2.6, Math.sqrt(HAIRS / Math.max(1, p.hairs))) : 1;
  }
  draw(dt: number) {
    if (this.next !== this.species) {
      this.leave += dt / 0.42;
      if (this.leave >= 1) {
        this.species = this.next;
        this.leave = 0;
        this.enter = 0;
      }
    } else if (this.leave > 0) this.leave = Math.max(0, this.leave - dt / 0.3);
    this.enter = Math.min(1, this.enter + dt / 1.5);
    const [w, h] = this.size();
    if (!this.p || this.p.W !== w || this.p.H !== h) {
      this.p?.free();
      this.p = new Portrait(this.renderer(), w, h, Math.max(2, this.q.msaa));
      canvas.width = w;
      canvas.height = h;
    }
    this.setup(this.p);
    this.p.shot = this.shot(w, h);
    const a = 1 - ease(this.enter);
    const b = this.leave * this.leave;
    this.p.poser = (t, cam, pose) => {
      hoverBones(t, pose);
      const m = [...(hoverMatrix(t, cam) as ArrayLike<number> as number[])];
      m[12] = m[12]! + a * 7.5 - b * 9;
      m[13] = m[13]! + a * 1.6 + b * 1.4;
      m[14] = m[14]! - a * 2.4 + b * 1.2;
      return m;
    };
    this.t += dt;
    this.p.draw(this.t, this.n, 0.016);
    if (dt < 0.2 && dt > 0) {
      this.acc += dt;
      if (++this.cnt >= 24) {
        const a = this.acc / this.cnt;
        this.acc = this.cnt = 0;
        if (a > 0.027) {
          if (this.n > 2) this.n >>= 1;
          else if (this.cap > 0.55) this.cap *= 0.82;
        }
      }
    }
  }
  /** Yaşam Kartı için yüksek kaliteli tek kare. */
  photo(kind: number, w: number, h: number): HTMLCanvasElement {
    const s = this.species;
    this.species = kind;
    const p = new Portrait(this.renderer(), w, h, Math.max(2, this.q.msaa));
    const out = target(w, h, { fmt: gl.RGBA8 });
    this.setup(p);
    const tall = h > w;
    p.shot = {
      ...HERO_SHOT,
      target: tall ? new V3(-0.2, -1.12, 0) : new V3(-0.28, 0.02, 0),
      fov: tall ? (kind === 1 ? 32 : 27.5) : kind === 1 ? 21 : 18.2,
    };
    p.draw(0.72, this.q.name === 'high' ? 32 : 12, 0.012, out);
    const px = new Uint8Array(w * h * 4);
    bindTarget(out);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d')!;
    const d = x.createImageData(w, h);
    for (let y = 0; y < h; y++) d.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255;
    x.putImageData(d, 0, 0);
    out.free();
    p.free();
    this.species = s;
    return c;
  }
  free() {
    this.p?.free();
    this.p = null;
  }
}
