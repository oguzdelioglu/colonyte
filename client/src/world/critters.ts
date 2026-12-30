// Örümcek, kurbağa, arıkuşu ve yabanın öteki canlılarının canlandırılıp çizilmesi; örümcek ağları ve bahçedeki ilaç bulutu.

import { Act, Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import { clamp, lerp, Rng, smooth, TAU } from '../../../shared/rng.ts';
import { FLOWERS, GARDEN, type World } from '../../../shared/world.ts';
import { canvas, drawMesh, drawVerts, gl, type Mesh, mesh, Program, type UniVal } from '../engine/gl.ts';
import { ENV, FOG, PBR, SHADOW } from '../engine/light.ts';
import { type Quat, qAxis, qMul } from '../engine/math.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { WIND, WORLD } from './common.ts';
import {
  ANT_LEGS,
  ant,
  bird,
  CRAB_LEGS,
  crab,
  crumb,
  dragonfly,
  frog,
  grub,
  type Leg,
  lizard,
  MANTIS_ARMS,
  MANTIS_LEGS,
  mantis,
  moth,
  type Rig,
  type Skin,
  SPIDER_LEGS,
  spider,
} from './critter-mesh.ts';

const BONES = 28;
/** Canlı değil: arının taşıdığı çöp de aynı çiziciden geçer. */
export const CRUMB = 13;
const VS = `layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec4 aC;layout(location=3)in uvec4 aB;uniform vec4 uB[${BONES * 3}];out vec3 vP,vN,vQ;out vec4 vC;
#ifdef DEPTH
uniform mat4 uLight;
#endif
void main(){int a=int(aB.x)*3,b=int(aB.y)*3;float w=float(aB.z)/255.;vec4 p=vec4(aP,1.),r=mix(uB[b],uB[a],w),s=mix(uB[b+1],uB[a+1],w),t=mix(uB[b+2],uB[a+2],w);vP=vec3(dot(r,p),dot(s,p),dot(t,p));vN=vec3(dot(r.xyz,aN),dot(s.xyz,aN),dot(t.xyz,aN));vQ=aP;vC=aC;
#ifdef DEPTH
 gl_Position=uLight*vec4(vP,1.);gl_Position.z=max(gl_Position.z,-gl_Position.w);
#else
 gl_Position=uVP*vec4(vP,1.);
#endif
}`;
const FS = `in vec3 vP,vN,vQ;in vec4 vC;out vec4 o;uniform vec4 uK;/* doku sıklığı, kabartı, tüy, saydamlık */uniform vec4 uTint;/* renk, payı */uniform vec4 uGlow;/* kenar ışığı */${WORLD}${SHADOW}${FOG}${PBR}${ENV}
void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=-normalize(vP),L=uSunDir.xyz;vec4 n=tri(vQ*uK.x,normalize(abs(vN)+.01)),m=tri(vQ*uK.x*3.7,normalize(abs(vN)+.01));float ro=vC.a;vec3 A=mix(vC.rgb,vC.rgb*uTint.rgb*1.15,uTint.a)*(.72+.36*n.r+.22*m.a);if(ro>.1)N=normalize(N+(vec3(n.g,m.g,n.b)-.5)*uK.y);
 float sh=sunShadow(vP,N*.4),nl=dot(N,L),nv=max(dot(N,V),0.),ao=.62+.38*smoothstep(-.9,.5,normalize(vN).y);vec3 c=A*(uSunCol.rgb*sh*(max(nl,0.)+uK.w*max(-nl,0.)*.8)/PI+envAt(N,1.,0.)*ao);vec2 d=dfg(N,V,ro);c+=(uSunCol.rgb*sh*max(nl,0.)*ggx(L,V,N,ro)+envAt(reflect(-V,N),ro,0.)*(.04*d.x+d.y))*ao;
 float f=pow(1.-nv,3.)*uK.z;c+=A*f*(uSunCol.rgb*sh*.35+uAmb.rgb*1.4);if(uMisc.x>0.){float l=dot(c,vec3(.3,.6,.1));c=mix(c,vec3(l*.8,l*.75,l*.6),uMisc.x*.7);}c+=uGlow.rgb*(pow(1.-nv,2.2)*1.5+.16)*uGlow.a;o=vec4(applyFog(c,vP),1.);}`;
/** Yusufçuğun saydam kanadı: damar ağı, kanat ucu lekesi ve yanardöner parıltı. */
const WING = `in vec3 vP,vN,vQ;in vec4 vC;out vec4 o;${SHADOW}${FOG}
void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=-normalize(vP),L=uSunDir.xyz;float u=vC.r,v=vC.g,nv=abs(dot(N,V)),q=v*(4.+2.*u),w=fwidth(q)+.02,a=1.-smoothstep(.05,.05+w,abs(fract(q)-.5)*.5+.0),x=u*(26.+10.*floor(q))+floor(q)*.37,z=fwidth(x)+.03,b=(1.-smoothstep(.06,.06+z,abs(fract(x)-.5)))*step(.12,v),e=1.-smoothstep(.02,.07,v),st=smoothstep(.80,.815,u)*smoothstep(.90,.885,u)*step(v,.17),vein=max(max(a*.8,b*.55),e);vec3 ir=.5+.5*cos(6.2832*(nv*1.6+u*.7+vec3(0.,.33,.67)));float sp=pow(max(dot(reflect(-L,N),V),0.),40.),sh=sunShadow(vP,vec3(0.));vec3 c=mix(vec3(.62,.66,.62),vec3(.05,.035,.02),vein);c=mix(c,vec3(.20,.09,.02),st);c*=uAmb.rgb*1.2+uSunCol.rgb*sh*.26;c+=ir*(uAmb.rgb*.5+uSunCol.rgb*sh*.1)*pow(1.-nv,2.)*.6+uSunCol.rgb*sh*sp*.8;float al=clamp(.13+vein*.62+st*.8+pow(1.-nv,3.)*.3+sp*.5,0.,.95);o=vec4(applyFog(c,vP)*al,al);}`;

/** Ağ telleri: ekranda en az bir pikselden ince olamaz, inceldikçe saydamlaşır. */
const WEB_V = `layout(location=0)in vec4 aA;layout(location=1)in vec4 aE;/* yerel u,v; sıra; tür */layout(location=2)in vec4 aW;layout(location=3)in vec4 aX;uniform vec4 uPull;uniform float uPxW,uMinW;uniform float uGrow[10];${WIND}
out vec3 vP;out vec2 vS;flat out vec4 vI;
vec3 at(vec2 q,out float k){float r=length(q)/aW.w;k=max(0.,1.-r*r);vec3 N=vec3(aX.x,0.,aX.y),T=vec3(-aX.y,0.,aX.x);vec3 c=aW.xyz+T*q.x+vec3(0.,q.y,0.);vec2 s=swayAt(aW.xz);c+=N*(dot(s,aX.xy)*.55*k+.12*sin(uCam.w*2.3+q.x*.6+q.y*.4)*k);float pd=length(c-uPull.xyz);c+=N*uPull.w*exp(-pd*pd*.12)*(.5+.6*sin(uCam.w*31.))*.45;c.y-=.05*k*uPull.w*exp(-pd*pd*.05)*3.;return c;}
void main(){float side=float(gl_VertexID&1)*2.-1.,e=float(gl_VertexID>>1),k;int w=int(aX.z);float ord=aA.z;vI=vec4(aA.w,ord,aX.w,0.);vS=vec2(side,e);if(ord>uGrow[w]){gl_Position=vec4(2.,2.,2.,1.);return;}
 vec3 a=at(aA.xy,k)-uCam.xyz,b=at(aE.xy,k)-uCam.xyz,p=mix(a,b,e);vec4 A=uVP*vec4(a,1.),B=uVP*vec4(b,1.),C=mix(A,B,e);if(min(A.w,B.w)<.05){gl_Position=vec4(2.,2.,2.,1.);return;}vec2 d=(B.xy/B.w-A.xy/A.w)*vec2(uPxW,1.);d=normalize(d+1e-6);float want=.026*uProj[1][1]/C.w,wd=max(want,uMinW);vI.w=clamp(want/wd,.2,1.);C.xy+=vec2(-d.y/uPxW,d.x)*side*wd*C.w;vP=p;gl_Position=C;}`;
const WEB_F = `in vec3 vP;in vec2 vS;flat in vec4 vI;out vec4 o;uniform float uDew;${SHADOW}${FOG}
void main(){float d=length(vP);vec3 V=-vP/d,L=uSunDir.xyz;float sh=sunShadow(vP,vec3(0.)),g=pow(max(dot(-V,L),0.),10.),h=fract(vI.y*91.7+vI.z*7.3+floor(vS.y*9.)*.37),spark=step(.86,h)*smoothstep(.5,.0,abs(fract(vS.y*9.)-.5));float a=(vI.x>.5?.34:.52)*vI.w*(1.-vS.x*vS.x*.6);
 vec3 c=vec3(.75,.8,.86)*(uAmb.rgb*1.1+uSunCol.rgb*sh*(.10+1.3*g))+uSunCol.rgb*sh*spark*(uDew*1.7+.12);a+=spark*uDew*.45+g*sh*.3;if(uMisc.x>0.){c=mix(c,vec3(.75,.85,1.5),uMisc.x*.8);a=mix(a,min(1.,a*1.9),uMisc.x);}
 a*=smoothstep(420.,240.,d);if(a<.004)discard;c=applyFog(c,vP);o=vec4(c*a,a);}`;

const FOG_V = `uniform float uAmt;${WORLD}out vec2 vU;out vec3 vP;flat out float vA;flat out float vR;float h1(float n){return fract(sin(n*127.1)*43758.5453);}
void main(){float id=float(gl_InstanceID),t=uCam.w;vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vU=c;float a=h1(id)*6.2832+t*.02*(h1(id+.4)-.5),r=sqrt(h1(id+.7))*255.,s=46.+44.*h1(id+.2);vec3 p=vec3(${GARDEN.x.toFixed(1)}+cos(a)*r+12.*sin(t*.3+id),0.,${GARDEN.z.toFixed(1)}+sin(a)*r+12.*cos(t*.23+id));p.y=groundAt(p.xz).x+10.+72.*h1(id+.9);vR=h1(id+.55)*40.;vec3 q=p-uCam.xyz;float d=length(q);vA=uAmt*smoothstep(14.,70.,d)*(.5+.5*h1(id+.33));vec3 D=q/max(d,.01),X=normalize(cross(D,vec3(0.,1.,.001))),Y=cross(X,D);vP=q+X*c.x*s+Y*c.y*s*.72;gl_Position=uVP*vec4(vP,1.);}`;
const FOG_F = `in vec2 vU;in vec3 vP;flat in float vA;flat in float vR;out vec4 o;uniform sampler2D uNoise;${FOG}
void main(){float r=length(vU);if(r>1.)discard;float n=texture(uNoise,vU*.13+vR+uCam.w*.004).r,m=texture(uNoise,vU*.31-vR+uCam.w*.007).g,a=smoothstep(1.,.15,r)*smoothstep(.25,.8,n*.65+m*.45)*vA*.34;if(a<.003)discard;vec3 c=vec3(.80,.86,.58)*(uAmb.rgb*1.15+uSunCol.rgb*.16);o=vec4(applyFog(c,vP)*a,a);}`;

type M = Float32Array;
/** o = P · T(p+t) · R(q) · S(s) · T(-p) */
function bone(P: M, p: ArrayLike<number>, q: Quat, s: number, t: ArrayLike<number> | null, o: M, k: number) {
  const [x, y, z, w] = q;
  const r = [
    1 - 2 * (y * y + z * z),
    2 * (x * y - w * z),
    2 * (x * z + w * y),
    2 * (x * y + w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z - w * x),
    2 * (x * z - w * y),
    2 * (y * z + w * x),
    1 - 2 * (x * x + y * y),
  ];
  const T = [0, 1, 2].map(
    (i) => p[i]! + (t ? t[i]! : 0) - s * (r[i * 3]! * p[0]! + r[i * 3 + 1]! * p[1]! + r[i * 3 + 2]! * p[2]!),
  );
  for (let i = 0; i < 3; i++) {
    const a = P[i * 4]!;
    const b = P[i * 4 + 1]!;
    const c = P[i * 4 + 2]!;
    for (let j = 0; j < 3; j++) o[k + i * 4 + j] = (a * r[j]! + b * r[3 + j]! + c * r[6 + j]!) * s;
    o[k + i * 4 + 3] = a * T[0]! + b * T[1]! + c * T[2]! + P[i * 4 + 3]!;
  }
}
const ID: Quat = [0, 0, 0, 1];
const sub = (m: M, b: number) => m.subarray(b * 12, b * 12 + 12) as M;
/** x ekseni a→b olan çubuk çerçevesi; y ekseni up'a yakın. sx: boyuna ölçek. */
function strut(
  o: M,
  k: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  ux: number,
  uy: number,
  uz: number,
  sx = 1,
  s = 1,
) {
  let x = bx - ax;
  let y = by - ay;
  let z = bz - az;
  const l = Math.hypot(x, y, z) || 1;
  x /= l;
  y /= l;
  z /= l;
  let wx = y * uz - z * uy;
  let wy = z * ux - x * uz;
  let wz = x * uy - y * ux;
  const m = Math.hypot(wx, wy, wz) || 1;
  wx /= m;
  wy /= m;
  wz /= m;
  const vx = wy * z - wz * y;
  const vy = wz * x - wx * z;
  const vz = wx * y - wy * x;
  o.set([x * sx, vx * s, wx * s, ax, y * sx, vy * s, wy * s, ay, z * sx, vz * s, wz * s, az], k);
}

export interface CritterIn {
  id: number;
  kind: number /** kondukları çiçeğin türü: rengi oradan gelir */;
  sp?: number /** kenar ışığı: r, g, b, güç */;
  glow?: number[];
  hurt?: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  nx: number;
  ny: number;
  nz: number;
  hx: number;
  hy: number;
  hz: number;
  mode: number;
  act: number;
  actT: number;
}
interface Beast {
  kind: number;
  m: M;
  x: number;
  y: number;
  z: number;
  r: number;
  phase: number;
  gait: number;
  yaw: number;
  bank: number;
  hop: number;
  fx: number;
  fy: number;
  fz: number;
  tx: number;
  ty: number;
  tz: number;
  seen: number;
  aim: number;
  seed: number;
  tint: number[];
  glow: number[];
  wing: number;
}
export class Critters {
  private p = new Program('critter', VS, FS);
  private dp = new Program('critter-depth', VS, 'void main(){}', '#define DEPTH\n');
  private wp = new Program('web', WEB_V, WEB_F);
  private fp = new Program('spray', FOG_V, FOG_F);
  private vp = new Program('critter-wing', VS, WING);
  private kinds: { m: Mesh; rig: Rig; k: number[]; w: Mesh | null }[] = [];
  private list = new Map<number, Beast>();
  private vis: Beast[] = [];
  private web: Mesh;
  private segs: number;
  private frameN = 0;
  private root = new Float32Array(12);
  /** Ağların istenen ve görünen hâli. */ webOn: number[];
  private grow: Float32Array;
  pull = [0, -9999, 0, 0];
  spray = 0;
  sprayOn = false;
  private world: World;
  private k: number;
  private t = 0;
  constructor(world: World, q: Quality) {
    this.world = world;
    this.k = q.particles;
    const d = q.heroLod > 1 ? 0.62 : 1;
    const net = (g: Skin) =>
      mesh(
        {
          0: { data: g.pos, size: 3 },
          1: { data: g.nrm, size: 3 },
          2: { data: g.col, size: 4 },
          3: { data: g.bone, size: 4, int: true },
        },
        g.index,
      );
    const up = (s: { skin: Skin; rig: Rig; wing?: Skin }, k: number[]) => {
      this.kinds.push({ rig: s.rig, k, m: net(s.skin), w: s.wing ? net(s.wing) : null });
    };
    up(spider(d), [0.55, 0.5, 1.6, 0.15]);
    up(frog(d), [0.2, 0.22, 0.25, 0.1]);
    up(bird(d), [0.09, 0.34, 0.7, 0.35]);
    up(crab(d), [0.7, 0.2, 0.5, 0.35]);
    up(mantis(d), [0.3, 0.22, 0.4, 0.3]);
    up(dragonfly(d), [0.28, 0.2, 0.3, 0.1]);
    up(lizard(d), [0.24, 0.5, 0.2, 0.08]);
    up(moth(d), [0.7, 0.4, 1.4, 0.3]);
    up(ant(d), [0.9, 0.25, 0.5, 0.05]);
    up(grub(d), [0.5, 0.35, 0.9, 0.45]);
    up(crumb(d), [0.8, 0.5, 0.3, 0.2]); /* sıra Kind ile aynı */
    this.webOn = world.webs.map(() => 1);
    this.grow = new Float32Array(10).fill(1.01);
    const A: number[] = [];
    const E: number[] = [];
    const W: number[] = [];
    const X: number[] = [];
    const R = new Rng(515);
    world.webs.forEach((w, i) => {
      const n = 27;
      const ang = Array.from({ length: n }, (_, k) => ((k + R.range(-0.18, 0.18)) / n) * TAU);
      const rim = ang.map((a) => w.r * R.range(0.93, 1.05) * (1 + 0.1 * Math.abs(Math.sin(a * 2.5 + i))));
      const cy = w.r * 0.1;
      const P = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r + cy * (1 - r / w.r)];
      const seg = (p: number[], q2: number[], ord: number, kind: number) => {
        A.push(p[0]!, p[1]!, ord, kind);
        E.push(q2[0]!, q2[1]!, 0, 0);
        W.push(w.x, w.y, w.z, w.r);
        X.push(w.nx, w.nz, i, R.next());
      };
      const far4 = new Map<number, number>();
      for (const [a, len] of [
        [0.42, 0],
        [Math.PI - 0.42, 0],
        [Math.PI + 0.42, 0],
        [TAU - 0.42, 0],
        [1.5 * Math.PI, w.y - world.height(w.x, w.z)],
      ] as const) {
        const k = Math.round((a / TAU) * n) % n;
        far4.set(k, (len || (w.r * 1.5) / Math.abs(Math.cos(ang[k]!))) / rim[k]!);
      } // sap ve yere bağlanan teller
      for (let k = 0; k < n; k++) {
        const far = far4.get(k) ?? 1;
        const e = P(ang[k]!, rim[k]!);
        const o = R.next() * 0.18;
        seg(P(ang[k]!, 0.35), e, o, 0);
        if (far > 1) seg(e, [Math.cos(ang[k]!) * rim[k]! * far, Math.sin(ang[k]!) * rim[k]! * far], o * 0.3, 0);
        const j = (k + 1) % n;
        seg(e, P(ang[j]!, rim[j]!), 0.18 + R.next() * 0.05, 0);
      }
      const turns = Math.round(w.r * 2.1);
      for (let s = 0; s < turns; s++)
        for (let k = 0; k < n; k++) {
          const j = (k + 1) % n;
          const r = (u: number, q2: number) => {
            const f = 0.2 + (0.76 * (s + u)) / turns;
            return rim[q2]! * f * (1 + 0.012 * Math.sin(s * 7 + q2 * 3));
          };
          if (R.chance(0.025)) continue;
          seg(P(ang[k]!, r(k / n, k)), P(ang[j]!, r((k + 1) / n, j)), 0.25 + (0.75 * (turns - s - k / n)) / turns, 1);
        }
      for (let s = 0; s < 4; s++)
        for (let k = 0; k < n; k++) {
          const j = (k + 1) % n;
          seg(P(ang[k]!, 0.35 + s * 0.28), P(ang[j]!, 0.35 + s * 0.28), 0.2, 0);
        }
    });
    this.segs = A.length / 4;
    const f = (a: number[]) => ({ data: new Float32Array(a), size: 4, div: 1 });
    this.web = mesh({ 0: f(A), 1: f(E), 2: f(W), 3: f(X) });
  }
  begin(dt: number) {
    this.frameN++;
    this.t += dt;
    this.vis.length = 0;
    this.webOn.forEach((v, i) => {
      const g = this.grow;
      g[i] = v ? Math.min(1.01, g[i]! + dt / 7) : Math.max(0.1, g[i]! - dt * 6);
    });
    this.spray += ((this.sprayOn ? 1 : 0) - this.spray) * (1 - Math.exp(-dt * 0.35));
    this.pull[3]! *= Math.exp(-dt * 3);
  }
  /** Bir canlının pozunu kurar. prey: dilin ya da bakışın yöneldiği nokta. */
  add(e: CritterIn, cam: Camera, dt: number, prey: { x: number; y: number; z: number } | null) {
    let b = this.list.get(e.id);
    if (!b) {
      b = {
        kind: e.kind,
        m: new Float32Array(BONES * 12),
        x: e.x,
        y: e.y,
        z: e.z,
        r: 4,
        phase: (e.id * 2.4) % TAU,
        gait: 0,
        yaw: 0,
        bank: 0,
        hop: 1,
        fx: e.x,
        fy: e.y,
        fz: e.z,
        tx: e.x,
        ty: e.y,
        tz: e.z,
        seen: 0,
        aim: 0,
        seed: e.id * 1.7,
        tint: [1, 1, 1, 0],
        glow: [0, 0, 0, 0],
        wing: 0,
      };
      this.list.set(e.id, b);
    }
    b.seen = this.frameN;
    const f = e.sp === undefined ? null : FLOWERS[e.sp];
    if (f && (e.kind === Kind.crab || e.kind === Kind.grub)) {
      const c = f.color;
      const k = e.kind === Kind.crab ? 1 : 0.35;
      b.tint = [lerp(0.2, 1, c[0]), lerp(0.2, 1, c[1]), lerp(0.2, 1, c[2]), k];
    }
    const G = e.glow;
    const h = e.hurt ?? 0;
    b.glow = h > 0.02 ? [1.6, 0.5 + 0.5 * h, 0.3, h * 1.4] : (G ?? [0, 0, 0, 0]);
    switch (e.kind) {
      case Kind.frog:
        this.frog(b, e, cam, dt, prey);
        break;
      case Kind.bird:
        this.bird(b, e, cam, dt);
        break;
      case Kind.mantis:
        this.mantis(b, e, cam, dt);
        break;
      case Kind.dragonfly:
        this.dragonfly(b, e, cam, dt);
        break;
      case Kind.lizard:
        this.lizard(b, e, cam, dt);
        break;
      case Kind.moth:
        this.moth(b, e, cam, dt);
        break;
      case Kind.ant:
        this.ant(b, e, cam, dt);
        break;
      case Kind.grub:
        this.grub(b, e, cam, dt);
        break;
      case CRUMB:
        bone(this.stand(b, e, cam, 1, 1), [0, 0, 0], ID, 1, null, b.m, 0);
        break;
      default:
        this.spider(b, e, cam, dt);
    }
    const far = (b.x - cam.pos.x) ** 2 + (b.y - cam.pos.y) ** 2 + (b.z - cam.pos.z) ** 2;
    if (far < (b.r * 240) ** 2 && cam.seesWorld(b.x, b.y, b.z, b.r + 6)) this.vis.push(b);
  }
  end() {
    for (const [id, b] of this.list) if (b.seen < this.frameN - 30) this.list.delete(id);
  }
  /** Kök çerçeve: x ileri, y yukarı, z = x × y. */
  private frame(cam: Camera, x: number, y: number, z: number, f: number[], u: number[], s: number) {
    const [a, b, c] = f as [number, number, number];
    const d = a * u[0]! + b * u[1]! + c * u[2]!;
    let X = a - u[0]! * d;
    let Y = b - u[1]! * d;
    let Z = c - u[2]! * d;
    const l = Math.hypot(X, Y, Z) || 1;
    X /= l;
    Y /= l;
    Z /= l;
    const wx = Y * u[2]! - Z * u[1]!;
    const wy = Z * u[0]! - X * u[2]!;
    const wz = X * u[1]! - Y * u[0]!;
    this.root.set([
      X * s,
      u[0]! * s,
      wx * s,
      x - cam.pos.x,
      Y * s,
      u[1]! * s,
      wy * s,
      y - cam.pos.y,
      Z * s,
      u[2]! * s,
      wz * s,
      z - cam.pos.z,
    ]);
    return this.root;
  }
  /** Kendi eklemleriyle basan bacaklar: kalça, diz ve bilek ters kinematikle bulunur. */
  private legs(
    b: Beast,
    m0: M,
    L: Leg[],
    first: number,
    o: {
      foot: number;
      reach: number;
      knee: number;
      mv: number;
      dead: boolean;
      ph: (i: number, side: number) => number;
      up?: (i: number) => number;
      stride: number;
      turn?: (i: number, a: number) => number;
    },
  ) {
    L.forEach((q, i) => {
      const [l0, l1, l2] = q.len;
      const all = l0 + l1 + l2;
      const side = Math.sign(q.hip[2]);
      const reach = all * (o.dead ? 0.34 : o.reach);
      const ph = o.ph(i, side);
      const up = o.up?.(i) ?? 0;
      const a0 = q.dir + 0.04 * Math.sin(this.t * 1.3 + i * 2 + b.seed);
      const a = o.turn ? o.turn(i, a0) : a0;
      const fx = q.hip[0] + Math.cos(a) * reach + o.stride * all * Math.cos(ph) * o.mv;
      const fz = q.hip[2] + Math.sin(a) * reach;
      const fy = (o.dead ? all * 0.23 : o.foot) + Math.max(0, Math.sin(ph)) * 0.11 * all * o.mv + up;
      const dx = fx - q.hip[0];
      const dz = fz - q.hip[2];
      const h = Math.hypot(dx, dz) || 1;
      const cx = dx / h;
      const cz = dz / h;
      const e0 = o.dead ? 1.25 : o.knee + (up / all) * 0.6;
      const kx = q.hip[0] + cx * l0 * Math.cos(e0);
      const ky = q.hip[1] + l0 * Math.sin(e0);
      const kz = q.hip[2] + cz * l0 * Math.cos(e0);
      const ux = (fx - kx) * cx + (fz - kz) * cz;
      const uy = fy - ky;
      const D = clamp(Math.hypot(ux, uy), 0.1 * all, (l1 + l2) * 0.995);
      const ba = Math.acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1));
      const g = Math.atan2(uy, ux) + ba;
      const jx = kx + cx * l1 * Math.cos(g);
      const jy = ky + l1 * Math.sin(g);
      const jz = kz + cz * l1 * Math.cos(g);
      const t = this.tmp;
      const P: P3[] = [q.hip, [kx, ky, kz], [jx, jy, jz], [fx, fy, fz]];
      for (let j = 0; j < 3; j++) {
        const p = P[j]!;
        const r = P[j + 1]!;
        strut(t, 0, p[0], p[1], p[2], r[0], r[1], r[2], 0, 1, 0.001);
        mulM(m0, t, b.m, (first + i * 3 + j) * 12);
      }
    });
  }
  /** Yüzeyde duran küçük canlının kök çerçevesi: gövde sunucudaki yerindedir, ölünce ters döner. */
  private stand(b: Beast, e: CritterIn, cam: Camera, S: number, r: number, bob = 0, f: number[] = [e.hx, e.hy, e.hz]) {
    const dead = e.mode === Mode.dead || e.mode === Mode.down;
    const k = dead ? -1 : 1;
    b.x = e.x;
    b.y = e.y;
    b.z = e.z;
    b.r = r;
    return this.frame(cam, e.x + e.nx * bob, e.y + e.ny * bob, e.z + e.nz * bob, f, [e.nx * k, e.ny * k, e.nz * k], S);
  }
  /** Vuruşun ileri geri eğrisi. */
  private jab(e: CritterIn, sec: number) {
    return e.act === Act.bite ? Math.sin(Math.PI * clamp(e.actT / sec) ** 0.6) : 0;
  }
  private ease(b: Beast, e: CritterIn, dt: number, k = 7) {
    b.aim += ((e.act === Act.guard ? 1 : 0) - b.aim) * (1 - Math.exp(-dt * k));
    return b.aim;
  }
  private mantis(b: Beast, e: CritterIn, cam: Camera, dt: number) {
    const S = 1.45;
    const R = this.kinds[4]!.rig;
    const m = b.m;
    const Z: P3 = [0, 0, 1];
    const Y: P3 = [0, 1, 0];
    const X: P3 = [1, 0, 0];
    const T = this.t;
    const fly = e.mode === Mode.fly;
    const dead = e.mode === Mode.dead;
    const sp = Math.hypot(e.vx, e.vy, e.vz);
    const aim = this.ease(b, e, dt, 6);
    const hit = this.jab(e, 0.34);
    const sway = Math.sin(T * 1.5 + b.seed) * (1 - hit) * (0.05 + 0.05 * aim);
    b.gait += dt * sp * 1.5;
    const r = this.stand(b, e, cam, S, 6, fly ? 0.8 : 0.05 * Math.sin(T * 1.5 + b.seed));
    bone(r, R.pivot[0]!, qMul(qAxis(...Z, 0.1 + 0.14 * aim - 0.12 * hit), qAxis(...X, sway)), 1, null, m, 0);
    const m0 = sub(m, 0);
    bone(m0, R.pivot[1]!, qAxis(...Z, -0.12 + 0.2 * aim + 0.03 * Math.sin(T * 2.1 + b.seed)), 1, null, m, 12);
    this.legs(b, m0, MANTIS_LEGS, 2, {
      foot: fly ? -0.5 : -1.1,
      reach: fly ? 0.45 : 0.74,
      knee: 0.75,
      mv: clamp(sp / 4) * (fly ? 0 : 1),
      dead,
      stride: 0.16,
      ph: (i, s) => b.gait + (i % 2) * Math.PI + (s > 0 ? 0 : Math.PI),
    });
    const lift = dead ? 0.1 : lerp(0.66, 0.5, hit) + 0.2 * aim * (1 - hit);
    bone(m0, R.pivot[14]!, qMul(qAxis(...Z, lift), qAxis(...Y, sway * 1.4)), 1, null, m, 14 * 12);
    const p = sub(m, 14);
    bone(
      p,
      R.pivot[15]!,
      qMul(qAxis(...Z, -lift * 0.75 - 0.25), qAxis(...X, 0.35 * Math.sin(T * 0.6 + b.seed) * (1 - aim))),
      1,
      null,
      m,
      15 * 12,
    );
    MANTIS_ARMS.forEach((A, i) => {
      const s = i ? -1 : 1;
      const spl = lerp(lerp(0.12, 0.85, aim), 0.16, hit);
      const a0 = lerp(lerp(-1.05, 0.5, aim), -0.15, hit);
      const a1 = lerp(lerp(1.05, 1.45, aim), -0.3, hit);
      const a2 = lerp(lerp(3.95, 3.3, aim), -0.45, hit);
      const c = Math.cos(spl);
      const w = Math.sin(spl) * s;
      const q: P3 = [...A.hip];
      const t = this.tmp;
      [a0, a1, a2].forEach((a, j) => {
        const l = A.len[j]!;
        const n: P3 = [q[0] + Math.cos(a) * l * c, q[1] + Math.sin(a) * l, q[2] + Math.cos(a) * l * w];
        strut(t, 0, q[0], q[1], q[2], n[0], n[1], n[2], 0, 0.02, 1);
        mulM(p, t, m, (16 + i * 3 + j) * 12);
        q[0] = n[0];
        q[1] = n[1];
        q[2] = n[2];
      });
    });
    const open = fly ? 1 : clamp(aim * 1.15 - 0.15) * (1 - 0.6 * hit);
    const flap = fly ? Math.sin(T * 58 + b.seed) * 0.75 : 0.06 * Math.sin(T * 24) * open;
    for (const s of [1, -1])
      bone(
        m0,
        R.pivot[s > 0 ? 22 : 23]!,
        qMul(qAxis(...X, -s * (0.55 * open + flap)), qAxis(...Y, s * 1.2 * open)),
        1,
        null,
        m,
        (s > 0 ? 22 : 23) * 12,
      );
  }
  private dragonfly(b: Beast, e: CritterIn, cam: Camera, dt: number) {
    const R = this.kinds[5]!.rig;
    const m = b.m;
    const X: P3 = [1, 0, 0];
    const Y: P3 = [0, 1, 0];
    const Z: P3 = [0, 0, 1];
    const T = this.t;
    const dead = e.mode === Mode.dead;
    const yaw = Math.atan2(e.hz, e.hx);
    const v = Math.hypot(e.vx, e.vz);
    let dy = yaw - b.yaw;
    dy -= Math.round(dy / TAU) * TAU;
    b.yaw = yaw;
    if (dt > 0) b.bank += (clamp((dy / dt) * 0.22, -0.8, 0.8) - b.bank) * (1 - Math.exp(-dt * 6));
    const aim = this.ease(b, e, dt, 8);
    const hit = this.jab(e, 0.4);
    const pitch = clamp(e.vy / 90, -0.7, 0.5) - 0.1 * clamp(v / 90) + 0.22 * aim;
    const c = Math.cos(b.bank);
    const s0 = Math.sin(b.bank);
    const rx = -e.hz;
    const rz = e.hx;
    b.x = e.x;
    b.y = e.y;
    b.z = e.z;
    b.r = 7;
    const jit = 0.12 * Math.sin(T * 9 + b.seed);
    const r = this.frame(
      cam,
      e.x,
      e.y + jit,
      e.z,
      [e.hx * Math.cos(pitch), Math.sin(pitch), e.hz * Math.cos(pitch)],
      dead ? [0, -1, 0] : [rx * s0, c, rz * s0],
      1.05,
    );
    bone(r, R.pivot[0]!, ID, 1, null, m, 0);
    const m0 = sub(m, 0);
    const cv = 0.05 * Math.sin(T * 2.3 + b.seed);
    bone(
      m0,
      R.pivot[1]!,
      qMul(qAxis(...Z, cv + 0.12 * aim), qAxis(...Y, clamp((-dy / Math.max(dt, 0.01)) * 0.05, -0.25, 0.25))),
      1,
      null,
      m,
      12,
    );
    bone(sub(m, 1), R.pivot[2]!, qAxis(...Z, cv * 1.4 + 0.3 * aim + 0.5 * hit), 1, null, m, 24);
    bone(m0, R.pivot[3]!, qMul(qAxis(...X, -b.bank * 0.7), qAxis(...Z, -pitch * 0.5)), 1, null, m, 36);
    bone(m0, R.pivot[8]!, qAxis(...Z, 0.9 * Math.max(aim, hit) - 0.5), 1, null, m, 96);
    b.phase += dt * TAU * (dead ? 0 : 15);
    for (const i of [0, 1, 2, 3]) {
      const hind = i > 1;
      const s = i % 2 ? -1 : 1;
      const a = Math.sin(b.phase + (hind ? 2.4 : 0)) * (hind ? 0.5 : 0.56) + 0.12;
      bone(
        m0,
        R.pivot[4 + i]!,
        qMul(qAxis(...X, -s * a), qAxis(...Y, s * (hind ? 0.14 : -0.16) + s * 0.1 * Math.cos(b.phase))),
        1,
        null,
        m,
        (4 + i) * 12,
      );
    }
  }
  private lizard(b: Beast, e: CritterIn, cam: Camera, dt: number) {
    const R = this.kinds[6]!.rig;
    const m = b.m;
    const X: P3 = [1, 0, 0];
    const Y: P3 = [0, 1, 0];
    const Z: P3 = [0, 0, 1];
    const T = this.t;
    const sp = Math.hypot(e.vx, e.vz);
    const mv = clamp(sp / 16);
    const leap = e.act === Act.bite && Math.abs(e.vy) > 6 ? 1 : 0;
    const aim = this.ease(b, e, dt, 7);
    const hit = this.jab(e, 0.5);
    const pitch = leap ? clamp(e.vy / 80, -0.7, 0.8) : 0;
    b.gait += dt * Math.min(sp, 42) * 0.62;
    const g = b.gait;
    const r = this.stand(
      b,
      e,
      cam,
      1.06,
      12,
      0,
      leap ? [e.hx * Math.cos(pitch), Math.sin(pitch), e.hz * Math.cos(pitch)] : [e.hx, e.hy, e.hz],
    );
    const A = 0.2 * mv;
    const br = 1 + 0.012 * Math.sin(T * 3.1 + b.seed);
    if (leap) {
      const u = [-e.hx * Math.sin(pitch), Math.cos(pitch), -e.hz * Math.sin(pitch)];
      this.frame(cam, e.x, e.y, e.z, [e.hx * Math.cos(pitch), Math.sin(pitch), e.hz * Math.cos(pitch)], u, 1.06);
    }
    bone(
      r,
      R.pivot[0]!,
      qMul(qAxis(...Y, A * Math.sin(g)), qAxis(...Z, 0.07 * aim + 0.03 * Math.sin(T * 0.7 + b.seed) * (1 - mv))),
      br,
      null,
      m,
      0,
    );
    const m0 = sub(m, 0);
    bone(m0, R.pivot[1]!, qMul(qAxis(...Y, -2 * A * Math.sin(g + 0.4)), qAxis(...Z, -0.05 * aim)), 1, null, m, 12);
    const m1 = sub(m, 1);
    const look =
      0.4 * Math.sin(T * 0.45 + b.seed) * smooth(0.3, 0.8, Math.sin(T * 0.27 + b.seed * 2)) * (1 - aim) * (1 - mv);
    bone(
      m0,
      R.pivot[2]!,
      qMul(qAxis(...Y, -A * Math.sin(g) + look), qAxis(...Z, 0.16 + 0.12 * aim - 0.16 * hit)),
      1,
      null,
      m,
      24,
    );
    bone(sub(m, 2), R.pivot[3]!, qAxis(...Z, -0.62 * hit - 0.04 * (1 + Math.sin(T * 3.1))), 1, null, m, 36);
    let par: M = m1;
    for (let i = 0; i < 4; i++) {
      const w = i < 3 ? 0.06 : 0.12 + 0.35 * aim;
      const a = -A * 1.1 * Math.sin(g - 0.9 * (i + 1)) + w * Math.sin(T * (aim > 0.3 ? 11 : 1.1) - i * 0.9 + b.seed);
      bone(par, R.pivot[4 + i]!, qMul(qAxis(...Y, a), qAxis(...Z, i === 0 ? 0.03 : 0)), 1, null, m, (4 + i) * 12);
      par = sub(m, 4 + i);
    }
    for (const i of [0, 1]) {
      const s = i ? -1 : 1;
      const ph = g + (i ? Math.PI : 0);
      const sw = (p: number) => s * (0.55 * mv * Math.cos(p)) + (leap ? s * 0.8 : 0);
      const up = (p: number) => -s * 0.32 * mv * Math.max(0, Math.sin(p));
      bone(m0, R.pivot[8 + i]!, qMul(qAxis(...Y, sw(ph)), qAxis(...X, up(ph))), 1, null, m, (8 + i) * 12);
      bone(sub(m, 8 + i), R.pivot[10 + i]!, qAxis(...Y, -sw(ph) * 0.6), 1, null, m, (10 + i) * 12);
      bone(
        m1,
        R.pivot[12 + i]!,
        qMul(qAxis(...Y, sw(ph + Math.PI) * 1.1), qAxis(...X, up(ph + Math.PI))),
        1,
        null,
        m,
        (12 + i) * 12,
      );
      bone(sub(m, 12 + i), R.pivot[14 + i]!, qAxis(...Y, -sw(ph + Math.PI) * 0.7), 1, null, m, (14 + i) * 12);
    }
  }
  private moth(b: Beast, e: CritterIn, cam: Camera, dt: number) {
    const R = this.kinds[7]!.rig;
    const m = b.m;
    const busy = e.act === Act.clean;
    const sp = Math.hypot(e.vx, e.vy, e.vz);
    const r = this.stand(b, e, cam, 1.15, 2, 0.02 * Math.sin(this.t * 14 + b.seed) * (sp > 0.5 ? 1 : 0));
    const fl = 0.03 + 0.1 * clamp(sp / 5) + (busy ? 0.05 : 0);
    void dt;
    bone(
      r,
      R.pivot[0]!,
      qMul(qAxis(0, 1, 0, 0.07 * Math.sin(this.t * (busy ? 17 : 9) + b.seed)), qAxis(0, 0, 1, busy ? -0.12 : 0)),
      1,
      null,
      m,
      0,
    );
    const m0 = sub(m, 0);
    for (const s of [1, -1])
      bone(
        m0,
        R.pivot[s > 0 ? 1 : 2]!,
        qMul(qAxis(1, 0, 0, -s * fl * (1 + Math.sin(this.t * 31 + b.seed))), qAxis(0, 1, 0, s * fl)),
        1,
        null,
        m,
        (s > 0 ? 1 : 2) * 12,
      );
  }
  private ant(b: Beast, e: CritterIn, cam: Camera, dt: number) {
    const R = this.kinds[8]!.rig;
    const m = b.m;
    const T = this.t;
    const Z: P3 = [0, 0, 1];
    const sp = Math.hypot(e.vx, e.vy, e.vz);
    const dead = e.mode === Mode.dead;
    const aim = this.ease(b, e, dt, 12);
    const hit = this.jab(e, 0.3);
    b.gait += dt * sp * 5.2;
    const r = this.stand(b, e, cam, 1.1, 2, 0.05);
    bone(r, R.pivot[0]!, qAxis(...Z, 0.16 * aim), 1, null, m, 0);
    const m0 = sub(m, 0);
    bone(m0, R.pivot[1]!, qAxis(...Z, -0.35 * aim + 0.05 * Math.sin(T * 2 + b.seed)), 1, null, m, 12);
    bone(
      m0,
      R.pivot[2]!,
      qMul(qAxis(...Z, 0.2 * aim - 0.3 * hit), qAxis(0, 1, 0, 0.2 * Math.sin(T * 3.3 + b.seed) * (1 - aim))),
      1,
      null,
      m,
      24,
    );
    this.legs(b, m0, ANT_LEGS, 3, {
      foot: -0.19,
      reach: 0.72,
      knee: 0.85,
      mv: clamp(sp / 2),
      dead,
      stride: 0.17,
      ph: (i, s) => b.gait + ((i + (s < 0 ? 1 : 0)) % 2) * Math.PI,
    });
    const h = sub(m, 2);
    const j = 0.12 + 0.55 * aim * (1 - hit);
    bone(h, R.pivot[21]!, qAxis(0, 1, 0, -j), 1, null, m, 21 * 12);
    bone(h, R.pivot[22]!, qAxis(0, 1, 0, j), 1, null, m, 22 * 12);
    const full = e.act === Act.carry;
    if (full) bone(h, R.pivot[23]!, ID, 1 + 0.06 * Math.sin(T * 9), null, m, 23 * 12);
    else m.fill(0, 23 * 12, 24 * 12);
  }
  private grub(b: Beast, e: CritterIn, cam: Camera, dt: number) {
    const R = this.kinds[9]!.rig;
    const m = b.m;
    const sp = Math.hypot(e.vx, e.vy, e.vz);
    const mv = clamp(sp / 0.4);
    b.gait += dt * (1.2 + sp * 5);
    let par: M = this.stand(b, e, cam, 1, 2.4);
    for (let i = 0; i < 6; i++) {
      const w = Math.sin(b.gait - i * 1.15);
      const a = (i === 5 ? 0.18 : 0.24) * w * mv + 0.03 * Math.sin(this.t * 1.7 + i + b.seed);
      bone(
        par,
        R.pivot[i]!,
        qMul(qAxis(0, 0, 1, a), qAxis(0, 1, 0, 0.09 * Math.sin(this.t * 0.8 + i * 0.7 + b.seed))),
        1 + 0.03 * Math.sin(b.gait - i),
        i ? null : [0, 0.05 * mv * Math.max(0, w), 0],
        m,
        i * 12,
      );
      par = sub(m, i);
    }
  }
  private spider(b: Beast, e: CritterIn, cam: Camera, dt: number) {
    if (e.kind === Kind.crab) {
      const S = 1.25;
      const R = this.kinds[3]!.rig;
      const sp = Math.hypot(e.vx, e.vy, e.vz);
      const aim = this.ease(b, e, dt, 6);
      const hit = this.jab(e, 0.28);
      const dead = e.mode === Mode.dead;
      b.gait += dt * sp * 3;
      const r = this.stand(b, e, cam, S, 2.2, 0.02 * Math.sin(this.t * 1.7 + b.seed));
      bone(r, R.pivot[0]!, qAxis(0, 0, 1, 0.2 * aim - 0.1 * hit), 1, [0.35 * hit, 0.12 * hit, 0], b.m, 0);
      const m0 = sub(b.m, 0);
      bone(m0, R.pivot[1]!, qAxis(0, 0, 1, 0.04 * Math.sin(this.t * 1.1 + b.seed) - 0.12 * aim), 1, null, b.m, 12);
      this.legs(b, m0, CRAB_LEGS, 2, {
        foot: -0.24,
        reach: 0.8,
        knee: 0.55,
        mv: clamp(sp / 1.2),
        dead,
        stride: 0.12,
        ph: (i, s) => b.gait + (i % 2) * Math.PI + (s > 0 ? 0 : Math.PI / 2),
        up: (i) =>
          i % 4 < 2 ? (0.12 + 0.62 * aim * (1 - hit) + 0.05 * Math.sin(this.t * 5 + i) * aim) * (dead ? 0 : 1) : 0,
        turn: (i, a) => (i % 4 < 2 ? a * lerp(lerp(1, 1.25, aim), 0.3, hit) : a),
      });
      const bite = 0.05 + 0.5 * hit;
      bone(m0, [0.4, -0.02, 0.05], qAxis(1, 0, 0, bite), 1, null, b.m, 26 * 12);
      bone(m0, [0.4, -0.02, -0.05], qAxis(1, 0, 0, -bite), 1, null, b.m, 27 * 12);
      return;
    }
    const S = 1.18;
    const R = this.kinds[0]!.rig;
    const dead = e.mode === Mode.dead || e.mode === Mode.down;
    const sp = Math.hypot(e.vx, e.vy, e.vz);
    const lift = 0.3 + (e.act === Act.guard ? 0.1 : 0) + 0.015 * Math.sin(this.t * 1.7 + b.seed);
    const n = [e.nx, e.ny, e.nz];
    const r = this.frame(
      cam,
      e.x + n[0]! * lift,
      e.y + n[1]! * lift,
      e.z + n[2]! * lift,
      [e.hx, e.hy, e.hz],
      dead ? [-n[0]!, -n[1]!, -n[2]!] : n,
      S,
    );
    b.x = e.x;
    b.y = e.y;
    b.z = e.z;
    b.r = 2.6;
    b.gait += dt * sp * 2.4;
    bone(r, R.pivot[0]!, qAxis(0, 0, 1, e.act === Act.guard ? 0.16 : 0), 1, null, b.m, 0);
    const m0 = sub(b.m, 0);
    bone(
      m0,
      R.pivot[1]!,
      qMul(qAxis(0, 0, 1, 0.05 * Math.sin(this.t * 1.1 + b.seed)), qAxis(0, 1, 0, 0.05 * Math.sin(this.t * 0.7))),
      1,
      null,
      b.m,
      12,
    );
    this.legs(b, m0, SPIDER_LEGS, 2, {
      foot: -0.26,
      reach: 0.7,
      knee: 0.95,
      mv: clamp(sp / 1.2),
      dead,
      stride: 0.13,
      ph: (i, s) => b.gait + (i % 2) * Math.PI + (s > 0 ? 0 : Math.PI / 2),
      up: (i) => (i % 4 === 0 && e.act === Act.guard ? 0.75 + 0.12 * Math.sin(this.t * 7 + i) : 0),
    });
    const bite = e.act === Act.bite ? 0.35 + 0.35 * Math.sin(this.t * 22) : 0.05;
    bone(m0, R.pivot[26]!, qAxis(1, 0, 0, bite), 1, null, b.m, 26 * 12);
    bone(m0, R.pivot[27]!, qAxis(1, 0, 0, -bite), 1, null, b.m, 27 * 12);
  }
  private tmp = new Float32Array(12);
  private frog(b: Beast, e: CritterIn, cam: Camera, dt: number, prey: { x: number; y: number; z: number } | null) {
    const S = 1.25;
    const R = this.kinds[1]!.rig;
    const m = b.m;
    const Z: P3 = [0, 0, 1];
    const X: P3 = [1, 0, 0];
    if (Math.hypot(e.x - b.tx, e.z - b.tz) > 3) {
      b.fx = b.tx;
      b.fy = b.ty;
      b.fz = b.tz;
      b.hop = 0;
    }
    b.tx = e.x;
    b.ty = e.y;
    b.tz = e.z;
    b.hop = Math.min(1, b.hop + dt / 0.62);
    const u = b.hop;
    const air = Math.sin(Math.PI * u) * (u < 1 ? 1 : 0);
    const dist = Math.hypot(b.tx - b.fx, b.tz - b.fz);
    b.x = lerp(b.fx, b.tx, u);
    b.z = lerp(b.fz, b.tz, u);
    b.y = lerp(b.fy, b.ty, u) + air * Math.min(40, dist * 0.32);
    b.r = 4;
    let f = [e.hx, 0, e.hz];
    if (u < 1 && dist > 1) f = [(b.tx - b.fx) / dist, 0.5 * Math.cos(Math.PI * u), (b.tz - b.fz) / dist];
    const up = u < 1 ? [-f[0]! * f[1]!, 1, -f[2]! * f[1]!] : [0, 1, 0];
    const ul = Math.hypot(...(up as P3));
    const aim = e.act === Act.guard ? 1 : 0;
    b.aim += (aim - b.aim) * (1 - Math.exp(-dt * 6));
    const st = e.act === Act.bite ? clamp(e.actT / 0.26) : 1;
    const ex = st < 1 ? Math.sin(Math.PI * st ** 0.7) : 0;
    const r = this.frame(
      cam,
      b.x + f[0]! * ex * 0.8,
      b.y + 0.25 + ex * 0.35,
      b.z + f[2]! * ex * 0.8,
      f,
      up.map((v) => v / ul),
      S,
    );
    const br = Math.sin(this.t * 1.9 + b.seed);
    const th = Math.sin(this.t * 11 + b.seed) * (0.5 + 0.5 * Math.sin(this.t * 0.8 + b.seed));
    bone(r, R.pivot[0]!, qAxis(...Z, 0.1 * b.aim + 0.12 * ex), 1 + 0.012 * br, null, m, 0);
    const m0 = sub(m, 0);
    bone(m0, R.pivot[1]!, qAxis(...Z, 0.1 * b.aim + 0.28 * ex), 1, null, m, 12);
    const m1 = sub(m, 1);
    bone(m1, R.pivot[2]!, qAxis(...Z, -0.75 * ex), 1 + 0.05 * th, [0, -0.04 * th, 0], m, 24);
    for (const i of [0, 1]) {
      const s = i ? -1 : 1;
      const leg = 2.05 * air + 0.35 * ex;
      bone(
        m0,
        R.pivot[3 + i]!,
        qMul(qAxis(...Z, 0.9 * air - 0.12 * b.aim), qAxis(...X, s * 0.05 * br)),
        1,
        null,
        m,
        (3 + i) * 12,
      );
      bone(sub(m, 3 + i), R.pivot[5 + i]!, qAxis(...Z, 0.2 * air), 1, null, m, (5 + i) * 12);
      bone(
        m0,
        R.pivot[7 + i]!,
        qMul(qAxis(...Z, -leg * 0.95), qAxis(0, 1, 0, s * leg * 0.32)),
        1,
        null,
        m,
        (7 + i) * 12,
      );
      bone(sub(m, 7 + i), R.pivot[9 + i]!, qAxis(...Z, leg * 1.35), 1, null, m, (9 + i) * 12);
    }
    // dil: ağızdan ava uzanır
    const mx = m1[0]! * 1.72 + m1[1]! * 1.42 + m1[3]!;
    const my = m1[4]! * 1.72 + m1[5]! * 1.42 + m1[7]!;
    const mz = m1[8]! * 1.72 + m1[9]! * 1.42 + m1[11]!;
    if (ex > 0.02) {
      let tx = mx + f[0]! * 12;
      let ty = my + 1;
      let tz = mz + f[2]! * 12;
      if (prey) {
        tx = prey.x - cam.pos.x;
        ty = prey.y - cam.pos.y;
        tz = prey.z - cam.pos.z;
      }
      const L = Math.min(18, Math.hypot(tx - mx, ty - my, tz - mz)) * ex;
      const l = Math.hypot(tx - mx, ty - my, tz - mz) || 1;
      const dx = (tx - mx) / l;
      const dy = (ty - my) / l;
      const dz = (tz - mz) / l;
      const t = this.tmp;
      strut(t, 0, mx, my, mz, tx, ty, tz, 0, 1, 0.01, L / 0.72, S);
      const off = (o: M, k: number, px: number) => {
        for (let i = 0; i < 3; i++) {
          m[k + i * 4] = o[i * 4]!;
          m[k + i * 4 + 1] = o[i * 4 + 1]!;
          m[k + i * 4 + 2] = o[i * 4 + 2]!;
          m[k + i * 4 + 3] = o[i * 4 + 3]! - o[i * 4]! * px - o[i * 4 + 1]! * 1.42;
        }
      };
      off(t, 11 * 12, 1.7);
      strut(
        t,
        0,
        mx + dx * L,
        my + dy * L,
        mz + dz * L,
        mx + dx * (L + 1),
        my + dy * (L + 1),
        mz + dz * (L + 1),
        0,
        1,
        0.01,
        S,
        S,
      );
      off(t, 12 * 12, 2.5);
    } else m.fill(0, 11 * 12, 13 * 12);
  }
  private bird(b: Beast, e: CritterIn, cam: Camera, dt: number) {
    const R = this.kinds[2]!.rig;
    const m = b.m;
    const X: P3 = [1, 0, 0];
    const Z: P3 = [0, 0, 1];
    const v = Math.hypot(e.vx, e.vy, e.vz);
    const f = v > 5 ? [e.vx / v, e.vy / v, e.vz / v] : [e.hx, 0, e.hz];
    const yaw = Math.atan2(f[2]!, f[0]!);
    let dy = yaw - b.yaw;
    dy -= Math.round(dy / TAU) * TAU;
    b.yaw = yaw;
    if (dt > 0) b.bank += (clamp((dy / dt) * 0.45, -1.1, 1.1) - b.bank) * (1 - Math.exp(-dt * 4));
    const c = Math.cos(b.bank);
    const s = Math.sin(b.bank);
    const hl = Math.hypot(f[0]!, f[2]!) || 1;
    const rx = -f[2]! / hl;
    const rz = f[0]! / hl;
    const up = [rx * s, c, rz * s];
    const ul = Math.hypot(...(up as P3));
    b.x = e.x;
    b.y = e.y;
    b.z = e.z;
    b.r = 20;
    const r = this.frame(
      cam,
      e.x,
      e.y,
      e.z,
      f,
      up.map((q) => q / ul),
      1,
    );
    const glide = smooth(0.1, 0.6, Math.sin(this.t * 0.9 + b.seed)) * smooth(0.35, 0, f[1]!);
    b.phase += dt * TAU * lerp(6.4, 2, glide);
    const k = 1 - 0.93 * glide;
    const w = Math.sin(b.phase);
    const o = Math.sin(b.phase - 1);
    const bite = e.act === Act.bite ? smooth(0.45, 0.1, e.actT) : 0;
    bone(r, R.pivot[0]!, ID, 1, [0, -0.5 * w * k, 0], m, 0);
    const m0 = sub(m, 0);
    bone(m0, R.pivot[1]!, qMul(qAxis(...Z, -0.08 - 0.3 * bite), qAxis(...X, -b.bank * 0.6)), 1, null, m, 12);
    bone(sub(m, 1), R.pivot[2]!, qAxis(...Z, 0.12 * bite), 1, null, m, 24);
    bone(sub(m, 1), R.pivot[3]!, qAxis(...Z, -0.4 * bite), 1, null, m, 36);
    for (const i of [0, 1]) {
      const q = i ? 1 : -1;
      const a = q * (0.14 + 0.62 * w * k);
      const a2 = q * (-0.1 + 0.55 * o * k);
      const sw = q * 0.18 * k * Math.cos(b.phase);
      bone(m0, R.pivot[4 + i]!, qMul(qAxis(...X, a), qAxis(0, 1, 0, sw)), 1, null, m, (4 + i) * 12);
      bone(
        sub(m, 4 + i),
        R.pivot[6 + i]!,
        qMul(qAxis(...X, a2), qAxis(0, 1, 0, q * (0.12 + 0.3 * Math.max(0, w) * k))),
        1,
        null,
        m,
        (6 + i) * 12,
      );
    }
    bone(m0, R.pivot[8]!, qMul(qAxis(...Z, 0.06 + 0.05 * w * k), qAxis(...X, b.bank * 0.3)), 1, null, m, 96);
  }
  opaque(u: Record<string, UniVal>, /** kovanın içinde yalnız petekteki güveler */ hive = false) {
    let on = false;
    for (const b of this.vis) {
      if (hive && b.kind !== Kind.moth && b.kind !== CRUMB) continue;
      if (!on) {
        this.p.set(u);
        gl.disable(gl.CULL_FACE);
        on = true;
      }
      const K = this.kinds[b.kind - Kind.spider]!;
      this.p.set({ uB: b.m, uK: K.k, uTint: b.tint, uGlow: b.glow });
      drawMesh(K.m);
    }
  }
  shadow(light: ArrayLike<number>, i: number, c: { x: number; y: number; z: number }, R: number) {
    if (!this.vis.length) return;
    let on = false;
    for (const b of this.list.values()) {
      if (
        Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z) > R * 1.6 + b.r ||
        (i === 0 && (b.kind === Kind.frog || b.kind === Kind.bird)) ||
        b.kind === Kind.moth
      )
        continue;
      if (!on) {
        this.dp.set({ uLight: light });
        gl.disable(gl.CULL_FACE);
        on = true;
      }
      this.dp.set({ uB: b.m });
      const K = this.kinds[b.kind - Kind.spider]!;
      drawMesh(K.m);
      if (K.w && i < 2) drawMesh(K.w);
    }
  }
  transparent(cam: Camera, u: Record<string, UniVal>, day: number) {
    const near = this.world.webs.some(
      (w) => cam.seesWorld(w.x, w.y, w.z, w.r * 2) && Math.hypot(w.x - cam.pos.x, w.z - cam.pos.z) < 430,
    );
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    {
      let on = false;
      for (const b of this.vis) {
        const w = this.kinds[b.kind - Kind.spider]!.w;
        if (!w) continue;
        if (!on) {
          this.vp.set(u);
          on = true;
        }
        this.vp.set({ uB: b.m });
        drawMesh(w);
      }
    }
    if (near) {
      this.wp.set({
        ...u,
        uGrow: this.grow,
        uPull: this.pull,
        uPxW: cam.aspect,
        uMinW: 1.15 / canvas.height,
        uDew: smooth(0.2, 0.27, day) * smooth(0.46, 0.34, day),
      });
      drawVerts(4, this.segs, gl.TRIANGLE_STRIP, this.web.vao);
    }
    if (this.spray > 0.01 && Math.hypot(cam.pos.x - GARDEN.x, cam.pos.z - GARDEN.z) < 1700) {
      this.fp.set({ ...u, uAmt: this.spray });
      drawVerts(4, Math.round(150 * Math.max(0.5, this.k)), gl.TRIANGLE_STRIP);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
type P3 = [number, number, number];
function mulM(a: M, b: M, o: M, k: number) {
  for (let i = 0; i < 3; i++) {
    const x = a[i * 4]!;
    const y = a[i * 4 + 1]!;
    const z = a[i * 4 + 2]!;
    for (let j = 0; j < 4; j++)
      o[k + i * 4 + j] = x * b[j]! + y * b[4 + j]! + z * b[8 + j]! + (j === 3 ? a[i * 4 + 3]! : 0);
  }
}
