// Anlık efektler ve ışıklı işaretler: darbe, kan, tüy, zehir, iyileşme, kutlama; görev halkaları, ışık sütunu, iz ve konma nişanı.
// Tek programla, örneklenmiş dörtgenler hâlinde çizilir. Renkler ekrandaki parlaklığa göredir; pozlama shader'da geri alınır.
import { buffer, drawVerts, gl, type Mesh, mesh, Program } from '../engine/gl.ts';
import { clamp, smooth, V3 } from '../engine/math.ts';
import type { Camera } from '../engine/pipeline.ts';

type RGB = readonly [number, number, number];
export const GOLD: RGB = [1, 0.62, 0.13],
  RED: RGB = [1, 0.17, 0.05],
  BLUE: RGB = [0.3, 0.72, 1],
  GREEN: RGB = [0.62, 0.9, 0.25],
  CREAM: RGB = [1, 0.9, 0.66];
/** Renk körlüğü: kızıl tehlike mora, yeşil maviye döner. Diziler yerinde değişir, kullananlar aynı kalır. */
export function palette(cb: boolean) {
  Object.assign(RED, cb ? [0.85, 0.12, 1] : [1, 0.17, 0.05]);
  Object.assign(GREEN, cb ? [0.25, 0.65, 1] : [0.62, 0.9, 0.25]);
}
const BLOOD: RGB = [0.62, 0.27, 0.03];
const FLUFF: RGB = [0.5, 0.32, 0.1];
/** Biçimler. 0-9 kameraya döner, 10-19 yönü boyunca uzar, 20+ yüzeye yatar. */
const K = {
  fluff: 1,
  flash: 2,
  wave: 3,
  glow: 4,
  hex: 5,
  dust: 6,
  halo: 7,
  drop: 10,
  streak: 11,
  arrow: 12,
  beam: 13,
  ring: 20,
  aim: 21,
} as const;
const VS = `layout(location=0)in vec4 iA;/* konum, boy */layout(location=1)in vec4 iB;/* yön, biçim */layout(location=2)in vec4 iC;/* renk, güç */layout(location=3)in vec4 iD;/* yaş, tohum, dönüş ya da yarı uzunluk, örtme */
out vec2 vU;out vec4 vC;flat out vec4 vK;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vU=c;vC=iC;vK=vec4(iB.w,iD.xy,iD.w);int k=int(iB.w+.5);vec3 p=iA.xyz,X,Y;float s=iA.w;
 if(k>=20){vec3 n=normalize(iB.xyz),a=abs(n.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.),x=normalize(cross(a,n)),y=cross(n,x);float q=cos(iD.z),w=sin(iD.z);X=(x*q+y*w)*s;Y=(y*q-x*w)*s;}
 else if(k==12){/* ok: hep kameraya bakar, ekranda gidiş yönüne döner */vec3 v=normalize(p),d=normalize(iB.xyz),e=d-v*dot(d,v);float l=length(e);e=l>.03?e/l:vec3(uView[0][1],uView[1][1],uView[2][1]);Y=e*iD.z*mix(.72,1.,l);X=normalize(cross(e,v))*s;}
 else if(k>=10){vec3 d=normalize(iB.xyz+vec3(1e-5));X=normalize(cross(d,p+vec3(1e-4,0.,0.)))*s;Y=d*iD.z;}
 else{vec3 R=vec3(uView[0][0],uView[1][0],uView[2][0]),U=vec3(uView[0][1],uView[1][1],uView[2][1]);float q=cos(iD.z),w=sin(iD.z);X=(R*q+U*w)*s;Y=(U*q-R*w)*s;if(k==5)X*=cos(iD.x*(9.+9.*iD.y)+iD.y*20.);}
 gl_Position=uVP*vec4(p+X*c.x+Y*c.y,1.);}`;
const FS = `in vec2 vU;in vec4 vC;flat in vec4 vK;out vec4 o;float hexD(vec2 p){p=abs(p);return max(p.x,p.x*.5+p.y*.8660254);}float g(float x,float w){return exp(-x*x/(w*w));}
void main(){int k=int(vK.x+.5);float r=length(vU),t=vK.y,a=0.,e=1./max(uEnvK.z,.12),T=uCam.w;vec3 c=vC.rgb;
 if(k==1){a=smoothstep(.16,.02,abs(vU.x-.5*vU.y*vU.y+.2))*smoothstep(1.,.6,abs(vU.y));c*=.8;}
 else if(k==2){float an=atan(vU.y,vU.x);a=g(r,.34)*1.6+pow(abs(cos(an*3.)),30.)*smoothstep(1.,.05,r)*.9+g(hexD(vU)-.62*(.35+t),.05)*.6;a*=(1.-t)*(1.-t);}
 else if(k==3){a=g(hexD(vU)-.86,.045+.05*t)*(1.-t);}
 else if(k==4){a=(g(r,.22)*1.2+g(r,.5)*.35)*smoothstep(1.,.8,r);}
 else if(k==5){float d=hexD(vU);a=smoothstep(.86,.80,d);c*=(.62+.5*smoothstep(-.6,.7,vU.y+vU.x*.5))+.35*smoothstep(.12,.0,abs(d-.7));}
 else if(k==6){a=pow(max(1.-r,0.),1.5)*(1.-t)*.55;}
 else if(k==7){a=g(r-.74,.07)*.55+g(r,.52)*.30;a*=smoothstep(1.,.9,r);}
 else if(k==10){float y=vU.y*.5+.5,w=mix(.12,1.,sqrt(y))*sqrt(max(1.-pow(max(vU.y,0.),2.),0.));float d=abs(vU.x)/max(w,.02);a=smoothstep(1.,.75,d)*smoothstep(-1.,-.6,vU.y);c*=.55+.75*d*d;c+=vec3(1.,.85,.55)*g(length(vU-vec2(-.25,.42)),.2)*1.3;}
 else if(k==11){a=g(vU.x,.32)*smoothstep(1.,.2,abs(vU.y))*(1.-t);}
 else if(k==12){float d=abs(vU.x)*.72+vU.y;a=smoothstep(.05,.16,d+.42)*smoothstep(.42,.30,d+.10)*smoothstep(1.,.86,abs(vU.x));}
 else if(k==13){float y=vU.y*.5+.5,x=vU.x;a=(g(x,.50)*.50+g(x,.20)*.62)*smoothstep(1.,.15,y)*smoothstep(.0,.03,y);a=min(a*(.86+.24*sin((y*9.-T*2.4)*6.2832*.5)),1.);c=mix(c,vec3(1.,.93,.66),g(x,.13)*.6);}
 else if(k==20){float d=hexD(vU);a=g(d-.84,.022)*1.25+g(d-.84,.085)*.42;float an=atan(vU.y,vU.x)/6.2832;a*=.72+.42*smoothstep(.30,.0,abs(fract(an*3.-T*.5)-.5));a+=smoothstep(.84,.0,d)*.05*(1.+sin(T*4.2));}
 else if(k==21){float q=1.-.16*(.5+.5*sin(T*6.)),an=atan(vU.y,vU.x);a=g(r-.62*q,.045)*smoothstep(.18,.30,abs(fract(an/6.2832*3.+.25)-.5))*1.2+g(r,.09)*.9+g(r-.62*q,.16)*.2;a*=smoothstep(1.,.9,r);}
 a*=vC.a;if(a<.002)discard;o=vec4(c*a*e,a*vK.w);}`;

interface P {
  k: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  s: number;
  grow: number;
  c: RGB;
  a: number;
  cover: number;
  t: number;
  life: number;
  g: number;
  drag: number;
  rot: number;
  spin: number;
  seed: number;
  len: number;
}
export type Burst = 'hit' | 'bite' | 'venom' | 'heal' | 'dust' | 'done' | 'level' | 'splash' | 'fall';
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export class Effects {
  private p = new Program('effects', VS, FS);
  private m: Mesh;
  private buf: WebGLBuffer;
  private data: Float32Array;
  private n = 0;
  private xn = 0;
  private pool: P[] = [];
  private cap: number;
  private marks: number[][] = [];
  private seen: number[][] = [];
  private at = new V3();
  private wind = [0, 0, 0];
  time = 0;
  constructor(low: boolean) {
    this.cap = low ? 180 : 460;
    this.data = new Float32Array((this.cap + 160) * 16);
    this.buf = buffer(this.data.byteLength, gl.DYNAMIC_DRAW);
    const a = (o: number) => ({ data: this.buf, size: 4, type: gl.FLOAT, stride: 64, offset: o * 4, div: 1 });
    this.m = mesh({ 0: a(0), 1: a(4), 2: a(8), 3: a(12) });
  }
  private put(k: number, x: number, y: number, z: number, o: Partial<P>) {
    if (this.pool.length >= this.cap) this.pool.shift();
    this.pool.push({
      k,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      s: 0.2,
      grow: 0,
      c: GOLD,
      a: 1,
      cover: 1,
      t: 0,
      life: 1,
      g: 0,
      drag: 1.5,
      rot: rnd(0, 6.28),
      spin: rnd(-5, 5),
      seed: Math.random(),
      len: 0,
      ...o,
    });
  }
  /** dx,dy,dz: darbenin gittiği yön. k: şiddet (1 olağan). s: beden ölçeği. */
  burst(kind: Burst, x: number, y: number, z: number, dx = 0, dy = 1, dz = 0, k = 1, s = 1) {
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    const low = this.cap < 200 ? 0.5 : 1;
    const n = (v: number) => Math.round(v * low * clamp(k, 0.4, 2));
    const cone = (v: number, w: number) => ({
      vx: dx * v + rnd(-w, w),
      vy: dy * v + rnd(-w, w) + w * 0.35,
      vz: dz * v + rnd(-w, w),
    });
    if (kind === 'hit' || kind === 'bite') {
      this.put(K.flash, x, y, z, {
        s: (kind === 'bite' ? 0.8 : 1.05) * s * (0.7 + 0.5 * k),
        c: [1, 0.86, 0.6],
        a: kind === 'bite' ? 0.62 : 1.1,
        cover: 0,
        life: 0.17,
        rot: rnd(0, 3),
      });
      this.put(K.wave, x, y, z, {
        s: 0.35 * s,
        grow: 7.5 * s * (0.7 + 0.3 * k),
        c: kind === 'bite' ? RED : [1, 0.6, 0.25],
        a: 0.9,
        cover: 0,
        life: 0.3,
        spin: 0,
      });
      for (let i = 0; i < 3; i++)
        this.put(K.streak, x, y, z, {
          ...cone(26 * s, 9),
          s: 0.05 * s,
          len: rnd(0.6, 1.3) * s,
          c: CREAM,
          a: 1,
          cover: 0,
          life: 0.16,
          drag: 5,
        });
      for (let i = 0; i < n(12); i++)
        this.put(K.drop, x, y, z, {
          ...cone(rnd(4, 13) * s, 5.5),
          s: rnd(0.035, 0.085) * s,
          c: BLOOD,
          life: rnd(0.45, 0.95),
          g: 34,
          drag: 0.9,
        });
      for (let i = 0; i < n(8); i++)
        this.put(K.fluff, x, y, z, {
          ...cone(rnd(2, 7) * s, 4),
          s: rnd(0.1, 0.22) * s,
          c: FLUFF,
          a: 0.9,
          life: rnd(0.8, 1.7),
          g: 3,
          drag: 3.4,
        });
    } else if (kind === 'venom')
      for (let i = 0; i < n(9); i++)
        this.put(K.drop, x, y, z, {
          ...cone(rnd(2, 8) * s, 3.5),
          s: rnd(0.03, 0.06) * s,
          c: [0.75, 0.86, 0.35],
          life: rnd(0.35, 0.7),
          g: 26,
        });
    else if (kind === 'heal')
      for (let i = 0; i < n(12); i++)
        this.put(K.glow, x + rnd(-0.7, 0.7) * s, y + rnd(-0.4, 0.4) * s, z + rnd(-0.7, 0.7) * s, {
          vx: rnd(-0.4, 0.4),
          vy: rnd(0.7, 2),
          vz: rnd(-0.4, 0.4),
          s: rnd(0.08, 0.2) * s,
          c: [1, 0.74, 0.3],
          a: 0.9,
          cover: 0,
          life: rnd(0.8, 1.5),
          drag: 0.4,
        });
    else if (kind === 'dust') {
      for (let i = 0; i < n(7); i++) {
        const a = (i / 7) * 6.28 + rnd(0, 0.6);
        this.put(K.dust, x + dx * 0.1, y + dy * 0.1, z + dz * 0.1, {
          vx: Math.cos(a) * 3.2 * s,
          vy: 0.5 + dy,
          vz: Math.sin(a) * 3.2 * s,
          s: rnd(0.16, 0.3) * s,
          grow: 1.1 * s,
          c: [0.72, 0.58, 0.32],
          a: 0.75,
          life: rnd(0.35, 0.65),
          drag: 5,
        });
      }
      this.put(K.wave, x, y, z, { s: 0.2 * s, grow: 4 * s, c: CREAM, a: 0.22, cover: 0, life: 0.28 });
    } else if (kind === 'done' || kind === 'level') {
      const N = kind === 'level' ? 34 : 24;
      this.put(K.wave, x, y, z, { s: 0.3 * s, grow: 6.5 * s, c: GOLD, a: 0.9, cover: 0, life: 0.6, rot: 0, spin: 0.8 });
      if (kind === 'level')
        this.put(K.wave, x, y, z, {
          s: 0.1 * s,
          grow: 5 * s,
          c: CREAM,
          a: 0.7,
          cover: 0,
          life: 0.9,
          rot: 0.5,
          spin: -0.8,
        });
      for (let i = 0; i < n(N); i++) {
        const a = rnd(0, 6.28);
        const v = rnd(4, 10) * s;
        this.put(i % 3 ? K.hex : K.glow, x, y + 0.3 * s, z, {
          vx: Math.cos(a) * v,
          vy: rnd(5, 13) * s,
          vz: Math.sin(a) * v,
          s: (i % 3 ? rnd(0.09, 0.19) : rnd(0.1, 0.22)) * s,
          c: i % 4 === 0 ? [1, 0.86, 0.45] : i % 3 ? [0.95, 0.52, 0.07] : GOLD,
          a: 1,
          cover: i % 3 ? 1 : 0,
          life: rnd(0.9, 1.7),
          g: i % 3 ? 15 : 5,
          drag: 1.8,
        });
      }
    } else if (kind === 'splash')
      for (let i = 0; i < n(12); i++)
        this.put(K.drop, x, y, z, {
          vx: rnd(-6, 6),
          vy: rnd(7, 15),
          vz: rnd(-6, 6),
          s: rnd(0.04, 0.1) * s,
          c: [0.55, 0.75, 0.85],
          a: 0.8,
          life: rnd(0.4, 0.8),
          g: 38,
        });
    else if (kind === 'fall')
      for (let i = 0; i < n(16); i++)
        this.put(K.fluff, x, y, z, {
          vx: rnd(-6, 6),
          vy: rnd(-1, 7),
          vz: rnd(-6, 6),
          s: rnd(0.12, 0.26) * s,
          c: FLUFF,
          a: 0.85,
          life: rnd(1, 2.2),
          g: 4,
          drag: 2.6,
        });
  }
  /** Ağır yaralı arıdan damlayan kan. */
  bleed(x: number, y: number, z: number, vx: number, vy: number, vz: number, s = 1) {
    this.put(K.drop, x + rnd(-0.3, 0.3) * s, y - 0.3 * s, z + rnd(-0.3, 0.3) * s, {
      vx: vx * 0.3,
      vy: vy * 0.3 - 1,
      vz: vz * 0.3,
      s: rnd(0.035, 0.06) * s,
      c: BLOOD,
      life: 0.9,
      g: 30,
    });
  }
  tick(dt: number, w: ArrayLike<number>, ground: (x: number, z: number) => number) {
    this.time += dt;
    this.wind = [w[0]! * 5, 0, w[2]! * 5];
    let j = 0;
    for (const p of this.pool) {
      p.t += dt;
      if (p.t >= p.life) continue;
      const q = Math.exp(-p.drag * dt);
      const air = p.k === K.fluff || p.k === K.dust ? 1 - q : 0;
      p.vx = p.vx * q + this.wind[0]! * air;
      p.vy = (p.vy - p.g * dt) * q;
      p.vz = p.vz * q + this.wind[2]! * air;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.s += p.grow * dt * (1 - p.t / p.life);
      p.rot += p.spin * dt;
      if (p.g > 10) {
        const h = ground(p.x, p.z);
        if (p.y < h + 0.05 && p.y > h - 1.5) {
          p.y = h + 0.05;
          p.vx *= 0.3;
          p.vz *= 0.3;
          p.vy = 0;
          p.g = 0;
          p.t = Math.max(p.t, p.life - 0.3);
        }
      }
      this.pool[j++] = p;
    }
    this.pool.length = j;
    this.marks.length = this.seen.length = 0;
  }

  // ---- kare başına işaretler ----
  private mark(
    k: number,
    x: number,
    y: number,
    z: number,
    s: number,
    dx: number,
    dy: number,
    dz: number,
    c: RGB,
    a: number,
    rot = 0,
    through = false,
    cover = 0,
  ) {
    if (a > 0.004)
      (through ? this.seen : this.marks).push([x, y, z, s, dx, dy, dz, k, c[0], c[1], c[2], a, 0, 0.5, rot, cover]);
  }
  /** Uçulacak halka. */
  ring(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, c: RGB, a: number, rot = 0) {
    this.mark(K.ring, x, y, z, r / 0.84, nx, ny, nz, c, a, rot);
  }
  /** Yüzeyde konma nişanı. */
  aim(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, c: RGB, a: number) {
    this.mark(
      K.aim,
      x + nx * 0.12,
      y + ny * 0.12,
      z + nz * 0.12,
      r,
      nx,
      ny,
      nz,
      c,
      a,
      this.time * 0.8,
    ); /* yaprakların arkasında kalan kısmı da seçilsin */
    this.mark(
      K.aim,
      x + nx * 0.12,
      y + ny * 0.12,
      z + nz * 0.12,
      r,
      nx,
      ny,
      nz,
      c,
      a * 0.55,
      this.time * 0.8,
      true,
      0.25,
    );
  }
  /** Uzaktan görülen ışık sütunu; dibi (x,y,z). */
  beam(x: number, y: number, z: number, h: number, w: number, c: RGB, a: number) {
    this.mark(K.beam, x, y + h / 2, z, w, 0, 1, 0, c, a, h / 2, false, 0.95);
    this.mark(K.beam, x, y + h / 2, z, w, 0, 1, 0, c, a * 0.22, h / 2, true, 0.95);
  }
  /** Bir varlığın çevresindeki ışıltı; yaprakların arkasından da seçilir. */
  halo(x: number, y: number, z: number, r: number, c: RGB, a: number) {
    this.mark(K.halo, x, y, z, r, 0, 1, 0, c, a * 0.45, 0, true);
    this.mark(K.halo, x, y, z, r, 0, 1, 0, c, a * 0.6, 0);
  }
  /** Arıdan hedefe akan oklar. unit: aralık. lift: noktanın en az yüksekliği. */
  trail(a: V3, b: V3, unit: number, c: RGB, k: number, lift: (x: number, y: number, z: number) => number) {
    const d = b.clone().sub(a);
    const L = d.length();
    if (L < unit * 2.2) return;
    d.scale(1 / L);
    const N = Math.min(11, Math.floor(L / unit - 0.6));
    const f = (this.time * 0.9) % 1;
    for (let i = 0; i < N; i++) {
      const s = (i + 1.1 + f) * unit;
      if (s > L - unit * 0.6) break;
      const x = a.x + d.x * s;
      const z = a.z + d.z * s;
      const y = lift(x, a.y + d.y * s, z);
      const e = smooth(0, 1.4, i + f) * smooth(N, N - 3, i + f);
      this.mark(K.arrow, x, y, z, unit * 0.2, d.x, d.y, d.z, c, k * e, unit * 0.2);
    }
  }
  /** Saydamlarla birlikte çizilir. */
  draw(cam: Camera) {
    const D = this.data;
    const C = cam.pos;
    const max = D.length / 16;
    let n = 0;
    const put = (m: ArrayLike<number>) => {
      if (n >= max) return;
      const o = n++ * 16;
      for (let i = 0; i < 16; i++) D[o + i] = m[i]!;
      D[o] = m[0]! - C.x;
      D[o + 1] = m[1]! - C.y;
      D[o + 2] = m[2]! - C.z;
    };
    for (const m of this.seen) put(m);
    this.xn = n;
    for (const m of this.marks) put(m);
    for (const p of this.pool) {
      const u = p.t / p.life;
      const a = p.a * (p.cover ? smooth(1, 0.7, u) : p.k === K.glow ? smooth(0, 0.15, u) * smooth(1, 0.4, u) : 1);
      const v = Math.hypot(p.vx, p.vy, p.vz);
      const long = p.k === K.drop ? p.s * (1.15 + v * 0.055) : p.k === K.streak ? p.len : p.rot;
      put([
        p.x,
        p.y,
        p.z,
        p.s,
        v > 0.05 ? p.vx : 0,
        v > 0.05 ? p.vy : 1,
        v > 0.05 ? p.vz : 0,
        p.k,
        p.c[0],
        p.c[1],
        p.c[2],
        a,
        u,
        p.seed,
        long,
        p.cover,
      ]);
    }
    this.n = n;
    if (!n) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * 16);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.p.use();
    if (this.xn) {
      gl.disable(gl.DEPTH_TEST);
      drawVerts(4, this.xn, gl.TRIANGLE_STRIP, this.m.vao);
      gl.enable(gl.DEPTH_TEST);
    }
    if (n > this.xn) this.rest(this.xn, n - this.xn);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  /** WebGL 2'de örnek başlangıcı verilemez: kalan bölüm için köşe dizisi kaydırılır. */
  private rest(from: number, n: number) {
    gl.bindVertexArray(this.m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (let i = 0; i < 4; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, from * 64 + i * 16);
    drawVerts(4, n, gl.TRIANGLE_STRIP, this.m.vao);
    gl.bindVertexArray(this.m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (let i = 0; i < 4; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16);
  }
  get live() {
    return this.pool.length;
  }
}
/** Darbeyle savrulan bedenin yayı. */
export class Kick {
  x = 0;
  y = 0;
  z = 0;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  push(x: number, y: number, z: number, v: number) {
    const l = Math.hypot(x, y, z) || 1;
    this.vx += (x / l) * v;
    this.vy += (y / l) * v;
    this.vz += (z / l) * v;
  }
  step(dt: number) {
    const n = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vx += (-240 * this.x - 21 * this.vx) * h;
      this.vy += (-240 * this.y - 21 * this.vy) * h;
      this.vz += (-240 * this.z - 21 * this.vz) * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
      this.z += this.vz * h;
    }
  }
}
