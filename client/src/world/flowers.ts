// Besin çiçekleri: konumlar dünyadan, görünüm ağlardan, durum (nektar, polen, mevsim) küçük bir dokudan gelir.

import { clamp } from '../../../shared/rng.ts';
import { bloomAt } from '../../../shared/seasons.ts';
import { F, FLOWERS, type World } from '../../../shared/world.ts';
import { drawMesh, gl, type Mesh, mesh, Program, texture, type UniVal, updateTexture } from '../engine/gl.ts';
import { ENV, FOG, PBR, SHADOW } from '../engine/light.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { CLEAR, swayAt, WIND, WORLD } from './common.ts';
import { flowerMesh } from './flower-mesh.ts';

/** Baş kısmın yatay salınım genliği: boy × bu katsayı × türün esnekliği. */
const SWAY = 0.03;
const VS = `layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aC;layout(location=3)in vec4 aQ;/* açılma, morötesi, sap t, tür */layout(location=7)in int iId;
uniform sampler2D uFl,uFs;uniform vec4 uSp;/* esneklik, düz sap, mutlak ölçü, taç yaprağın tutunduğu yarıçap */uniform float uPx;${WORLD}${WIND}
out vec3 vP,vN,vC;out float vTr,vUv,vH;flat out float vPart,vNec;
#ifdef DEPTH
uniform mat4 uLight;
#endif
void main(){vec4 A=texelFetch(uFl,ivec2(0,iId),0),Hd=texelFetch(uFl,ivec2(1,iId),0),Nm=texelFetch(uFl,ivec2(2,iId),0),St=texelFetch(uFs,ivec2(0,iId),0);float bl=St.b,sd=Nm.w,r=Hd.w,h=Hd.y-A.y;vec3 n=Nm.xyz;
 vec2 sw=swayAt(A.xz)*uSp.x*h*${SWAY};vec3 dis=vec3(sw.x,0.,sw.y);n=normalize(n+dis/h*1.6);vec3 head=Hd.xyz+dis-uCam.xyz,base=A.xyz-uCam.xyz;float gone=1.-smoothstep(0.,.12,bl);head.y-=gone*h*.12;
 float an=sd*6.2831853;vec3 X=normalize(cross(n,vec3(cos(an),.2,sin(an)))),Z=cross(X,n);int part=int(aQ.w+.5);vec3 q=aP,nn=aN.xyz,p,N;float dist=length(head);
 if(part>=3){float t=aQ.z,u=1.-t;vec3 E=uSp.y>.5?head-n*2.5-vec3(0.,1.5,0.):head-n*r*.02,p1=base+vec3(0.,h*.5,0.),p2=E-n*h*.30;vec3 c=uSp.y>.5?mix(base,E,t):u*u*u*base+3.*u*u*t*p1+3.*u*t*t*p2+t*t*t*E;vec3 T=uSp.y>.5?normalize(E-base):normalize(3.*u*u*(p1-base)+6.*u*t*(p2-p1)+3.*t*t*(E-p2));vec3 U=normalize(cross(T,vec3(.31,.17,.94))),W=cross(U,T);
  if(part==4){float k=max(1.,dist*uPx*.0009/max(length(aP),.02));p=c+(U*aP.x+W*aP.z)*k;N=U*nn.x+W*nn.z;}else{q*=h;float a2=sd*17.;q.xz=mat2(cos(a2),sin(a2),-sin(a2),cos(a2))*q.xz;nn.xz=mat2(cos(a2),sin(a2),-sin(a2),cos(a2))*nn.xz;q.y-=dot(sw,sw)*0.;p=c+q*(1.-.85*uSea.z);N=nn;}}
 else{float S=uSp.z>.5?r/1.4:r;if(part==0&&bl<.995&&uSp.z<.5){/* yarı açık çiçek: yapraklar kendi diplerinden kapanır */float th=(1.-bl)*mix(1.25,1.5,step(.1,uSp.w))*smoothstep(0.,.35,aQ.x),ct=cos(th),st=sin(th),rr=length(q.xz),l=max(rr-uSp.w,0.);vec2 e=q.xz/max(rr,1e-4);float r2=min(rr,uSp.w)+l*ct-q.y*st*.4,nr=dot(nn.xz,e);q=vec3(e.x*r2,l*st+q.y*ct,e.y*r2);nn.xz+=e*(nr*ct-nn.y*st-nr);nn.y=nr*st+nn.y*ct;}
  float k=mix(1.,.42,gone)*(1.+.0*uPx);float g2=max(1.,1.1*dist*uPx/max(r*2.,.01)*.5);S*=k*min(g2,2.2);if(uSp.z>.5&&uSea.z>0.)S*=1.-.4*uSea.z;p=head+(X*q.x+n*q.y+Z*q.z)*S;N=X*nn.x+n*nn.y+Z*nn.z;}
 vC=aC.rgb*aC.rgb*(.62+.22*fract(sd*7.31));if(part<=1)vC*=mix(.42,1.,smoothstep(.05,.62,length(aP.xz)+max(aP.y,0.)*.6));if(part<=1){vC=mix(vC,vec3(.10,.062,.024),gone*.92);if(part==1)vC=mix(vC,vC*.55,(1.-St.g)*.5);}else vC=mix(vC,vec3(.13,.095,.035),max(uSea.y*.55,uSea.z*.8));vC=mix(vC,vec3(.72,.78,.86),uSea.z*smoothstep(.2,.8,N.y)*.8);
 vP=p;vN=N;vTr=aN.w;vUv=aQ.y;vPart=aQ.w;vNec=St.r*(1.-gone);vH=part>=3?aQ.z:1.;
#ifdef DEPTH
 gl_Position=uLight*vec4(p,1.);
#else
 gl_Position=uVP*vec4(p,1.);
#endif
}`;
const FS = `in vec3 vP,vN,vC;in float vTr,vUv,vH;flat in float vPart,vNec;out vec4 o;${CLEAR}${SHADOW}${FOG}${PBR}${ENV}
void main(){clearView(vP);vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=-normalize(vP),L=uSunDir.xyz;float nl=dot(N,L),/* taç yaprak ince: gölge, güneşe bakan yüzünden sorulur; arkadan ışık alan yaprak kendini karartmaz */sh=sunShadow(vP,N*(nl<0.?-1.:1.)*(.5+1.1*(1.-abs(nl)))),ao=mix(.45,1.,smoothstep(0.,.5,vH));vec3 tr=vC*mix(vec3(1.),vec3(1.25,1.12,.7),step(1.5,vPart));
 vec3 c=uSunCol.rgb*sh/PI*(vC*mix(max(nl,0.),max(nl*.7+.3,0.),vTr*.5)+tr*max(-nl,0.)*vTr*.95+tr*vTr*pow(max(dot(-V,L),0.),4.)*.55);c+=vC*envAt(N,1.,0.)*ao*(1.+.25*vTr);
 float ro=vPart<.5?.55:.62;vec2 d=dfg(N,V,ro);c+=(uSunCol.rgb*sh*max(nl,0.)*ggx(L,V,N,ro)+envAt(reflect(-V,N),ro,0.)*(.04*d.x+d.y)*.55)*ao;
 if(uMisc.x>0.){vec3 b=vPart<1.5?mix(vec3(.10,.05,.16),vec3(.62,.72,1.5),vUv)*(dot(c,vec3(.33))*1.3+.1):vec3(dot(c,vec3(.3,.6,.1)))*vec3(.5,.6,.42);b+=vec3(.95,.75,.10)*vNec*(vPart>.5&&vPart<1.5?1.5:.22*(1.-vUv))*step(vPart,1.5);c=mix(c,b,uMisc.x*.9);}
 o=vec4(applyFog(c,vP),1.);}`;

interface FLod {
  m: Mesh;
  ids: Int32Array;
  n: number;
  buf: WebGLBuffer;
}
export class Flowers {
  private p = new Program('flower', VS, FS);
  private dp = new Program('flower-depth', VS, 'void main(){}', '#define DEPTH\n');
  private tex: WebGLTexture;
  private st: WebGLTexture;
  private state: Uint8Array;
  private lods: FLod[][] = [];
  private world: World;
  private counts: number[] = [];
  private px = 0.001;
  private stT = 0;
  dirty = true;
  private season = -9;
  q: Quality;
  constructor(world: World, q: Quality) {
    this.world = world;
    this.q = q;
    const N = world.flowers.length;
    const d = new Float32Array(N * 12);
    this.state = new Uint8Array(N * 4);
    world.flowers.forEach((f, i) => {
      d.set([f.bx, f.by, f.bz, f.sp, f.x, f.y, f.z, f.r, f.nx, f.ny, f.nz, f.seed], i * 12);
      this.state[i * 4] = 255;
      this.state[i * 4 + 1] = 255;
      this.counts[f.sp] = (this.counts[f.sp] ?? 0) + 1;
    });
    this.tex = texture(3, N, d, { fmt: gl.RGBA32F, filter: 'nearest' });
    this.st = texture(1, N, this.state, { filter: 'nearest' });
    FLOWERS.forEach((_s, sp) => {
      const c = this.counts[sp] ?? 0;
      this.lods.push(
        [0, 1, 2].map((l) => {
          const g = flowerMesh(sp, l);
          const buf = gl.createBuffer()!;
          gl.bindVertexArray(null);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, c * 4, gl.DYNAMIC_DRAW);
          return {
            buf,
            n: 0,
            ids: new Int32Array(c),
            m: mesh(
              {
                0: { data: g.pos, size: 3 },
                1: { data: g.nrm, size: 4, norm: true },
                2: { data: g.col, size: 4, norm: true },
                3: { data: g.par, size: 4 },
                7: { data: buf, size: 1, type: gl.INT, int: true, div: 1 },
              },
              g.ix,
            ),
          };
        }),
      );
    });
  }
  /** Sunucudan gelen bayt: alt 4 bit nektar, üst 4 bit polen. */
  sync(bytes: Uint8Array | null, season: number, dt: number) {
    this.stT -= dt;
    if (this.stT > 0 || (!this.dirty && Math.abs(season - this.season) < 0.004)) return;
    this.stT = 0.25;
    this.dirty = false;
    this.season = season;
    const s = this.state;
    for (const f of this.world.flowers) {
      const i = f.id * 4;
      const b = bytes?.[f.id] ?? 255;
      s[i] = (b & 15) * 17;
      s[i + 1] = (b >> 4) * 17;
      s[i + 2] = Math.round(255 * bloomAt(FLOWERS[f.sp]!.bloom, clamp(season + (f.seed - 0.5) * 0.14, 0, 3.999)));
    }
    updateTexture(this.st, 0, 0, 1, this.world.flowers.length, s, gl.RGBA8);
  }
  /** Çiçeğin görsel salınımı: üstündeki arılar da birlikte kayar. */
  sway(id: number, time: number, wind: ArrayLike<number>, o: number[]) {
    if (!this.world.flowers[id]) {
      o[0] = o[1] = 0;
      return;
    }
    const f = this.world.flowers[id]!;
    const k = FLOWERS[f.sp]!.sway * (f.y - f.by) * SWAY;
    swayAt(f.bx, f.bz, time % 3600, wind[0]!, wind[2]!, o);
    o[0]! *= k;
    o[1]! *= k;
  }
  select(cam: Camera, h: number) {
    const k = h / (2 * Math.tan(cam.fov / 2));
    const near = this.q.heroLod > 1 ? 1.7 : 1; /* zayıf cihazda ayrıntılı ağ yalnız konulan çiçekte */
    this.px = 1 / k;
    for (const a of this.lods) for (const l of a) l.n = 0;
    const c = cam.pos;
    for (const f of this.world.flowers) {
      const x = f.x - c.x;
      const y = f.y - c.y;
      const z = f.z - c.z;
      const d = Math.sqrt(x * x + y * y + z * z);
      if (d > 1700 && f.sp !== F.sunflower) continue;
      if ((f.r * k) / d < 0.9) continue;
      const hh = f.y - f.by;
      if (!cam.sees(x, y - hh * 0.5, z, hh * 0.62 + f.r * (f.sp === F.lavender ? 6 : 1.2)) && d > 40) continue;
      const px = (f.r * k) / Math.max(d, 0.5);
      const l = this.lods[f.sp]![px > (f.sp === F.sunflower ? 90 : 34) * near ? 0 : px > 8 ? 1 : 2]!;
      l.ids[l.n++] = f.id;
    }
    for (const a of this.lods)
      for (const l of a)
        if (l.n) {
          gl.bindBuffer(gl.ARRAY_BUFFER, l.buf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.ids, 0, l.n);
        }
  }
  private each(p: Program, from: number, only = -1) {
    this.lods.forEach((a, sp) => {
      if (only >= 0 && sp !== only) return;
      const s = FLOWERS[sp]!;
      a.forEach((l, i) => {
        if (!l.n || i > from) return;
        p.set({
          uSp: [
            s.sway,
            sp === F.sunflower ? 1 : 0,
            sp === F.lavender ? 1 : 0,
            sp === F.sunflower ? 0.56 : sp === F.daisy ? s.dome * 0.8 : 0,
          ],
        });
        drawMesh(l.m, l.n);
      });
    });
  }
  draw(u: Record<string, UniVal>, focus: number[]) {
    gl.disable(gl.CULL_FACE);
    this.p.set({ ...u, uFocus: focus, uFl: this.tex, uFs: this.st, uPx: this.px });
    this.each(this.p, 2);
  }
  shadow(light: ArrayLike<number>, i: number, u: Record<string, UniVal>) {
    gl.disable(gl.CULL_FACE);
    this.dp.set({
      uFl: this.tex,
      uFs: this.st,
      uPx: this.px,
      uLight: light,
      uNoise: u.uNoise,
      uSea: u.uSea,
      uHeight: u.uHeight,
      uBiome: u.uBiome,
    });
    if (i === 2) this.each(this.dp, 2, F.sunflower);
    else this.each(this.dp, i === 0 ? 0 : 1);
  }
}
