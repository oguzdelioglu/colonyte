// Yaprak kümeleri: ağaç taçları, çam iğneleri ve gövdedeki sarmaşık. Atlas tarayıcıda çizilir (dosya yok).

import { clamp, hash, lerp, Rng, TAU } from '../../../shared/rng.ts';
import { F, HIVE, oakRadius, treeRadius, type World } from '../../../shared/world.ts';
import { drawMesh, gl, type Mesh, mesh, Program, texture, type UniVal } from '../engine/gl.ts';
import { FOG, PBR, SHADOW } from '../engine/light.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { CLEAR, WIND, WORLD } from './common.ts';

/** Atlas: r parlaklık, g 1 yaprak / 0 dal, b renk sapması, a örtü. 2×2 hücre: meşe, çam, sarmaşık, tek yaprak. */
export function leafAtlas(size = 1024): WebGLTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const S = size / 2;
  const R = new Rng(77);
  g.clearRect(0, 0, size, size);
  const at = (i: number, f: () => void) => {
    g.save();
    g.beginPath();
    g.rect((i & 1) * S, (i >> 1) * S, S, S);
    g.clip();
    g.translate((i & 1) * S + S / 2, (i >> 1) * S + S / 2);
    f();
    g.restore();
  };
  const twig = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    g.strokeStyle = 'rgb(105,0,128)';
    g.lineWidth = w;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2 + (y1 - y0) * 0.12, (y0 + y1) / 2 - (x1 - x0) * 0.12, x1, y1);
    g.stroke();
  };
  const oak = (x: number, y: number, a: number, l: number, br: number, hue: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const p = new Path2D();
    const W = l * 0.3;
    p.moveTo(0, 0);
    const lob = 4;
    for (const s of [1, -1]) {
      const pts: [number, number][] = [];
      for (let i = 0; i <= lob * 2; i++) {
        const t = i / (lob * 2);
        const w = Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.08)) * W * (i % 2 ? 1.12 : 0.62);
        pts.push([t * l, s * w]);
      }
      if (s < 0) pts.reverse();
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i]!;
        const r = pts[Math.min(pts.length - 1, i + 1)]!;
        p.quadraticCurveTo(q[0], q[1], (q[0] + r[0]) / 2, (q[1] + r[1]) / 2);
      }
      if (s > 0) p.quadraticCurveTo(l * 1.04, 0, l, 0);
    }
    p.closePath();
    const gr = g.createLinearGradient(0, -W, 0, W);
    const v = (k: number) => `rgb(${Math.round(clamp(br * k) * 255)},255,${Math.round(hue * 255)})`;
    gr.addColorStop(0, v(0.78));
    gr.addColorStop(0.48, v(1));
    gr.addColorStop(0.5, v(1.25));
    gr.addColorStop(0.52, v(0.86));
    gr.addColorStop(1, v(0.66));
    g.fillStyle = gr;
    g.fill(p);
    g.strokeStyle = v(1.22);
    g.lineWidth = l * 0.014;
    for (let i = 1; i < 5; i++)
      for (const s of [1, -1]) {
        g.beginPath();
        g.moveTo(l * i * 0.17, 0);
        g.lineTo(l * (i * 0.17 + 0.13), s * W * 0.72);
        g.stroke();
      }
    g.restore();
  };
  at(0, () => {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + R.range(-0.2, 0.2);
      const l = S * R.range(0.24, 0.4);
      twig(0, 0, Math.cos(a) * l, Math.sin(a) * l, S * 0.013);
    }
    const L: [number, number, number, number][] = [];
    for (let i = 0; i < 46; i++) {
      const a = i * 2.4;
      const d = S * 0.36 * Math.sqrt((i + 0.5) / 46);
      L.push([Math.cos(a) * d, Math.sin(a) * d, a + R.range(-0.9, 0.9), S * R.range(0.13, 0.19)]);
    }
    L.reverse().forEach((q, i) => oak(q[0], q[1], q[2], q[3], lerp(0.36, 0.78, i / 46) * R.range(0.85, 1.1), R.next()));
  });
  at(1, () => {
    for (let b = 0; b < 7; b++) {
      const a = -Math.PI / 2 + (b - 3) * 0.42 + R.range(-0.1, 0.1);
      const l = S * (0.44 - Math.abs(b - 3) * 0.035);
      const x1 = Math.cos(a) * l;
      const y1 = S * 0.42 + Math.sin(a) * l * 1.55;
      twig(0, S * 0.45, x1, y1, S * 0.016);
      for (let i = 0; i < 90; i++) {
        const t = R.range(0.12, 1);
        const x = x1 * t;
        const y = lerp(S * 0.45, y1, t);
        const q = a + (R.chance(0.5) ? 1 : -1) * R.range(0.35, 1.15);
        const nl = S * R.range(0.06, 0.11) * (1.15 - 0.4 * t);
        const br = R.range(0.35, 0.95);
        g.strokeStyle = `rgb(${Math.round(br * 200)},255,${R.int(255)})`;
        g.lineWidth = S * 0.0075;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(q) * nl, y + Math.sin(q) * nl);
        g.stroke();
      }
    }
  });
  const ivy = (x: number, y: number, a: number, l: number, br: number, hue: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const v = (k: number) => `rgb(${Math.round(clamp(br * k) * 255)},255,${Math.round(hue * 255)})`;
    g.fillStyle = v(1);
    g.beginPath();
    g.moveTo(0, 0);
    for (const [px, py] of [
      [-0.1, -0.42],
      [0.18, -0.62],
      [0.42, -0.34],
      [0.62, -0.3],
      [1, 0],
      [0.62, 0.3],
      [0.42, 0.34],
      [0.18, 0.62],
      [-0.1, 0.42],
    ] as const)
      g.lineTo(px * l, py * l);
    g.closePath();
    g.fill();
    g.lineJoin = 'round';
    g.lineWidth = l * 0.1;
    g.strokeStyle = v(0.92);
    g.stroke();
    g.strokeStyle = v(1.55);
    g.lineWidth = l * 0.028;
    for (const [px, py] of [
      [0.92, 0],
      [0.4, -0.3],
      [0.4, 0.3],
      [0.14, -0.5],
      [0.14, 0.5],
    ] as const) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(px * l, py * l);
      g.stroke();
    }
    g.restore();
  };
  at(2, () => {
    twig(-S * 0.42, S * 0.3, S * 0.4, -S * 0.32, S * 0.016);
    twig(-S * 0.1, 0, S * 0.25, S * 0.34, S * 0.011);
    const L: [number, number][] = [];
    for (let i = 0; i < 15; i++) L.push([R.range(-0.33, 0.33) * S, R.range(-0.33, 0.33) * S]);
    L.forEach((q, i) => ivy(q[0], q[1], R.range(0, TAU), S * R.range(0.12, 0.18), lerp(0.34, 0.66, i / 15), R.next()));
  });
  at(3, () => {
    oak(-S * 0.42, 0, 0, S * 0.84, 0.68, 0.5);
  });
  // çarpılmamış alfa için doldurma: kenar rengi siyaha kaymasın
  const im = g.getImageData(0, 0, size, size);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3]! < 8) {
      d[i] = 110;
      d[i + 1] = 255;
      d[i + 2] = 128;
    }
  return texture(size, size, new Uint8Array(d.buffer), { filter: 'mip' });
}
export const ATLAS_CELL = `vec2 cellUv(vec2 u,float k){return (clamp(u,.004,.996)+vec2(mod(k,2.),floor(k*.5)))*.5;}`;
const VS = `layout(location=0)in vec2 aC;layout(location=1)in vec4 iP;/* konum, boy */layout(location=2)in vec4 iN;/* taç normali, tohum */layout(location=3)in vec4 iK;/* hücre, dönme, sabit mi, iç örtme */${WORLD}${WIND}${ATLAS_CELL}
out vec3 vP,vN;out vec2 vU;flat out vec4 vK;out vec2 vC;
#ifdef DEPTH
uniform mat4 uLight;uniform vec3 uSide,uTop;
#endif
void main(){vec3 c=iP.xyz-uCam.xyz;float sd=iN.w,dec=step(iK.x,.5),grow=mix(1.,smoothstep(-.02,.30,uSea.w>-1.?1.:1.),dec);vec2 sw=swayAt(iP.xz+iP.y*.3)*iP.w*.055;c+=vec3(sw.x,sw.x*.25,sw.y);vec3 X,Y,D=normalize(c);
#ifdef DEPTH
 X=uSide;Y=uTop;
#else
 X=normalize(cross(D,vec3(0.,1.,.001)));Y=cross(X,D);
#endif
 if(iK.z>.5){vec3 n=normalize(iN.xyz);X=normalize(cross(vec3(0.,1.,0.),n));Y=normalize(cross(n,X)+n*.35);}else if(iK.x>.5&&iK.x<1.5){vec3 o=normalize(vec3(iN.x,0.,iN.z)+1e-4);Y=normalize(-o*.85+vec3(0.,.32,0.));X=normalize(cross(Y,D)+1e-4);}
 float a=iK.y+(iK.x<.5?sin(uCam.w*.9+sd*30.)*.03:0.),co=cos(a),si=sin(a);vec2 q=mat2(co,si,-si,co)*aC*iP.w*grow;if(iK.x>.5&&iK.x<1.5)q=aC*iP.w*vec2(1.,-1.);vec3 p=c+X*q.x+Y*q.y;vP=p;vN=normalize(iN.xyz+(X*aC.x+Y*aC.y)*.55);vU=cellUv(aC*.5+.5,iK.x);vK=vec4(sd,iK.x,iK.w,fract(sd*91.7));vC=aC;
#ifdef DEPTH
 gl_Position=uLight*vec4(p,1.);gl_Position.z=max(gl_Position.z,-gl_Position.w);
#else
 gl_Position=uVP*vec4(p,1.);
#endif
}`;
const FALL = `uniform sampler2D uLeaf;uniform float uFall;in vec2 vU;flat in vec4 vK;in vec2 vC;
float cover(vec4 t){float dec=step(vK.y,.5),gone=dec*step(1.-uFall,fract(vK.w*7.3+floor(vC.x*3.+3.)*.37+floor(vC.y*3.+3.)*.61));return t.a*(1.-gone*step(.4,t.g));}`;
const FS = `in vec3 vP,vN;out vec4 o;${CLEAR}${WORLD}${SHADOW}${FOG}${PBR}${FALL}
void main(){vec4 t=texture(uLeaf,vU);float a=cover(t);a=(a-.45)/max(fwidth(a),.02)+.5;if(a<.3)discard;clearView(vP);vec3 al;float leaf=smoothstep(.3,.7,t.g);
 vec3 gr=vK.y<.5?mix(vec3(.060,.110,.016),vec3(.135,.180,.030),vK.w*.6+t.b*.4):vK.y<1.5?mix(vec3(.022,.052,.020),vec3(.060,.100,.034),t.b):mix(vec3(.026,.066,.016),vec3(.060,.115,.026),t.b);
 if(vK.y<.5){vec3 au=mix(vec3(.34,.105,.014),vec3(.42,.27,.03),fract(vK.w*3.7+t.b*.3));gr=mix(gr,au,smoothstep(vK.w*.55,vK.w*.55+.4,uSea.y*1.1));gr=mix(gr,gr*vec3(1.25,1.18,.8),max(uSea.x-.8,0.)*2.);}
 al=mix(vec3(.085,.062,.042),gr*(t.r*1.9),leaf);al=mix(al,vec3(.72,.77,.84),uSea.z*smoothstep(-.1,.75,vN.y+t.r*.3-.2)*(vK.y>.5?.8:.5));
 vec3 N=normalize(vN),V=-normalize(vP),L=uSunDir.xyz;float sh=sunShadow(vP,N*2.),nl=dot(N,L);vec3 tr=al*vec3(1.35,1.2,.5);vec3 c=uSunCol.rgb*sh/PI*(al*max(nl*.8+.2,0.)+tr*max(-nl*.6+.25,0.)*leaf+tr*leaf*pow(max(dot(-V,L),0.),6.)*1.6)*vK.z+uAmb.rgb*al*(.65+.5*N.y)*vK.z*1.2;
 c+=uSunCol.rgb*sh*leaf*pow(max(dot(N,normalize(L+V)),0.),18.)*.02;if(uMisc.x>0.){float l=dot(c,vec3(.3,.6,.1));c=mix(c,vec3(l*.5,l*.6,l*.42),uMisc.x*.8);}o=vec4(applyFog(c,vP),clamp(a,0.,1.));}`;
interface Group {
  x: number;
  y: number;
  z: number;
  r: number;
  o: number;
  n: number;
}
export class Foliage {
  private p = new Program('leaf', VS, FS);
  private dp = new Program(
    'leaf-depth',
    VS,
    `out vec4 o;${FALL}void main(){vec4 t=texture(uLeaf,vU);if(cover(t)<.5)discard;o=vec4(1.);}`,
    '#define DEPTH\n',
  );
  atlas: WebGLTexture;
  private groups: Group[] = [];
  private data: Float32Array;
  private buf: WebGLBuffer;
  private m: Mesh;
  private out: Float32Array;
  private n = 0;
  fall = 0;
  private side = [1, 0, 0];
  private top = [0, 1, 0];
  constructor(world: World, q: Quality) {
    this.atlas = leafAtlas(q.heroLod > 1 ? 512 : 1024);
    const d: number[] = [];
    const K = q.heroLod > 1 ? 0.45 : q.name === 'mid' ? 0.7 : 1;
    const group = (x: number, y: number, z: number, r: number, f: () => void) => {
      const o = d.length / 12;
      f();
      this.groups.push({ x, y, z, r, o, n: d.length / 12 - o });
    };
    const card = (
      x: number,
      y: number,
      z: number,
      s: number,
      n: [number, number, number],
      seed: number,
      cell: number,
      rot: number,
      fixed: number,
      ao: number,
    ) => {
      d.push(x, y, z, s, n[0], n[1], n[2], seed, cell, rot, fixed, ao);
    };
    const crown = (tree: number, cx: number, cy: number, cz: number, R: number, count: number, size: number) => {
      const L = world.limbs.filter((l) => l.tree === tree);
      const rg = new Rng(hash(tree + 3, 17));
      group(cx, cy, cz, R * 1.35, () => {
        const n = Math.round(count * K);
        for (let i = 0; i < n; i++) {
          const l = L[i % L.length]!;
          const t = rg.next() ** 0.55 * 0.75 + 0.27;
          const k = Math.min(l.pts.length - 2, Math.floor(t * (l.pts.length - 1)));
          const f = t * (l.pts.length - 1) - k;
          const a = l.pts[k]!;
          const b = l.pts[k + 1]!;
          const sp = size * 0.85;
          const x = lerp(a[0], b[0], f) + rg.range(-sp, sp);
          const y = lerp(a[1], b[1], f) + rg.range(-sp * 0.6, sp * 0.9);
          const z = lerp(a[2], b[2], f) + rg.range(-sp, sp);
          const nx = x - cx;
          const ny = (y - cy) * 1.2 + R * 0.25;
          const nz = z - cz;
          const q2 = Math.hypot(nx, ny, nz) || 1;
          card(
            x,
            y,
            z,
            (size * rg.range(0.7, 1.2)) / Math.sqrt(K),
            [nx / q2, ny / q2, nz / q2],
            rg.next(),
            0,
            rg.range(0, TAU),
            0,
            0.45 + 0.55 * clamp(q2 / R),
          );
        }
      });
    };
    crown(-1, HIVE.x, world.hiveY - HIVE.chamberY + 520, HIVE.z, 340, 760, 62);
    world.trees.forEach((t, i) => {
      const rg = new Rng(hash(i, 23));
      if (!t.pine) crown(i, t.x, t.y + t.h * 0.78, t.z, t.h * 0.36, 170, t.h * 0.085);
      else
        group(t.x, t.y + t.h * 0.62, t.z, t.h * 0.5, () => {
          const n = Math.round(190 * K);
          for (let k = 0; k < n; k++) {
            const u = (k + 0.5) / n;
            const y = t.h * lerp(0.24, 1.0, u ** 0.92);
            const a = k * 2.399963 + rg.range(-0.3, 0.3);
            const w = t.h * 0.2 * (1 - u * 0.93) ** 0.85 * rg.range(0.75, 1.1);
            const rr = treeRadius(t.r, t.h, y) + w * 0.52;
            const c = Math.cos(a);
            const s = Math.sin(a);
            card(
              t.x + c * rr,
              t.y + y - w * 0.16,
              t.z + s * rr,
              (w * 0.62) / Math.sqrt(K),
              [c * 0.75, 0.65, s * 0.75],
              rg.next(),
              1,
              0,
              0,
              0.55 + 0.45 * u,
            );
          }
        });
    });
    // sarmaşık yaprakları: çiçek kümelerinin çevresinde, gövdeye yapışık
    const shelves = world.prims
      .filter((p) => p.draw?.type === 'fungus')
      .map((p) => [(p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, (p.z0 + p.z1) / 2, (p.x1 - p.x0) / 2] as const);
    const iv = world.flowers.filter((f) => f.sp === F.ivy);
    const seen = new Map<string, typeof iv>();
    for (const f of iv) {
      const k = `${Math.round(f.bx / 150)},${Math.round(f.bz / 150)}`;
      (seen.get(k) ?? seen.set(k, []).get(k)!).push(f);
    }
    for (const fs of seen.values()) {
      const rg = new Rng(hash(fs[0]!.id, 5));
      const t = world.trees
        .filter((q2) => !q2.pine)
        .find((q2) => Math.hypot(q2.x - fs[0]!.bx, q2.z - fs[0]!.bz) < q2.r * 2);
      const tx = t ? t.x : HIVE.x;
      const tz = t ? t.z : HIVE.z;
      const gy = world.height(tx, tz);
      const mx = fs.reduce((a, f) => a + f.x, 0) / fs.length;
      const my = fs.reduce((a, f) => a + f.y, 0) / fs.length;
      const mz = fs.reduce((a, f) => a + f.z, 0) / fs.length;
      group(mx, my, mz, 95, () => {
        for (const f of fs)
          for (let i = 0; i < Math.round(16 * K); i++) {
            const a = Math.atan2(f.bz - tz, f.bx - tx) + rg.range(-0.24, 0.24) * (t ? 1.6 : 1);
            const y = f.y - gy + rg.range(-15, 11);
            if (y < 0.5) continue;
            const R = (t ? treeRadius(t.r, t.h, y) : oakRadius(y)) + rg.range(0.35, 1.5);
            const c = Math.cos(a);
            const s = Math.sin(a);
            if (!t && Math.hypot(tx + c * R - HIVE.x, gy + y - world.hiveY - HIVE.mouthY) < 13 && s > 0) continue;
            if (
              !t &&
              shelves.some(
                (q) => Math.abs(gy + y - q[1]) < 5 && Math.hypot(tx + c * R - q[0], tz + s * R - q[2]) < q[3] + 4,
              )
            )
              continue;
            card(
              tx + c * R,
              gy + y,
              tz + s * R,
              rg.range(3.2, 5.4),
              [c, 0.25, s],
              rg.next(),
              2,
              rg.range(-0.6, 0.6),
              1,
              0.85,
            );
          }
      });
    }
    this.data = new Float32Array(d);
    this.out = new Float32Array(d.length);
    this.buf = gl.createBuffer()!;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const st = 48;
    this.m = mesh(
      {
        0: { data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), size: 2 },
        1: { data: this.buf, size: 4, stride: st, offset: 0, div: 1, type: gl.FLOAT },
        2: { data: this.buf, size: 4, stride: st, offset: 16, div: 1, type: gl.FLOAT },
        3: { data: this.buf, size: 4, stride: st, offset: 32, div: 1, type: gl.FLOAT },
      },
      [0, 1, 2, 1, 3, 2],
    );
  }
  /** Görünen (ya da yakında gölge düşüren) taçları sıkıştırır; uzaktaki ağaçların kartları seyrelir. */
  select(cam: Camera, sun: { x: number; y: number; z: number }) {
    let n = 0;
    for (const g of this.groups) {
      const x = g.x - cam.pos.x;
      const y = g.y - cam.pos.y;
      const z = g.z - cam.pos.z;
      const d = Math.hypot(x, z);
      if (!cam.sees(x, y, z, g.r) && d > g.r + 500) continue;
      this.out.set(this.data.subarray(g.o * 12, (g.o + g.n) * 12), n * 12);
      n += g.n;
    }
    this.n = n;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.out, 0, n * 12);
    const l = Math.hypot(sun.x, sun.z) || 1;
    this.side = [-sun.z / l, 0, sun.x / l];
    const s = this.side;
    this.top = [sun.y * s[2]! - sun.z * s[1]!, sun.z * s[0]! - sun.x * s[2]!, sun.x * s[1]! - sun.y * s[0]!];
  }
  draw(u: Record<string, UniVal>, focus: number[]) {
    if (!this.n) return;
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    this.p.set({ ...u, uFocus: focus, uLeaf: this.atlas, uFall: this.fall });
    drawMesh(this.m, this.n);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
  shadow(light: ArrayLike<number>, i: number, u: Record<string, UniVal>) {
    if (!this.n || !i) return;
    gl.disable(gl.CULL_FACE);
    this.dp.set({
      uLeaf: this.atlas,
      uFall: this.fall,
      uLight: light,
      uSide: this.side,
      uTop: this.top,
      uNoise: u.uNoise,
      uHeight: u.uHeight,
      uBiome: u.uBiome,
      uSea: u.uSea,
    });
    drawMesh(this.m, this.n);
  }
}
