// Çimen ve yonca örtüsü. Yerleşim köşe shader'ında üretilir; CPU yalnızca görünen karoları seçer.
// Uzaklaştıkça yaprak sayısı sürekli azalır, kalanlar genişler: kademe geçişi görünmez.
import { drawMesh, gl, type Mesh, mesh, Program, type UniVal } from '../engine/gl.ts';
import { FOG, PBR, SHADOW } from '../engine/light.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { WIND, WORLD } from './common.ts';

const TILE = 16;
const CAP = 6144;
const HEAD = `layout(location=0)in vec3 aB;layout(location=1)in vec2 aT;uniform int uK;uniform vec4 uG;/* en çok yaprak, tam yoğunluk uzaklığı, menzil, irtifa² */uniform vec4 uBee;/* kamera göreli arı, itme yarıçapı */uniform vec4 uFocus;/* kameradan arıya açık tutulan hat, yarı genişliği */
${WORLD}${WIND}
uint uh1(uint x){x^=x>>16;x*=0x7feb352dU;x^=x>>15;x*=0x846ca68bU;x^=x>>16;return x;}
uint gH;float rnd(){gH=uh1(gH+0x9e3779b9U);return float(gH>>8)*(1./16777216.);}
/** Yaprağın dünya konumu ve uzaklığa göre küçülme katsayısı. */
vec2 scatter(float fi,out float d,out float s){uvec2 q=uvec2(ivec2(aT)+16384);uint th=uh1(q.x*73856093U^q.y*19349663U);vec2 o=vec2(float(th&65535U),float(th>>16))/65536.;vec2 w=aT+fract(o+(fi+.5)*vec2(.7548776662,.5698402910))*${TILE}.;gH=uh1(th^uint(fi)*2654435761U);
 d=sqrt(dot(w-uCam.xz,w-uCam.xz)+uG.w);float k=uG.x*min(1.,uG.y/d);s=smoothstep(k,k*.76,fi)*smoothstep(uG.z,uG.z*.55,d);return w;}
/** Görüş hattı: kamera ile arı arasına giren yaprak, hattın altına inene ya da ucu dışarı çıkana kadar kısalır. b: kök, lean: birim boydaki yatma. */
float clearTop(vec3 b,float H,vec2 lean){float R=uFocus.w,l2=max(dot(uFocus.xz,uFocus.xz),1e-3),d=R/sqrt(l2),f=1.;if(dot(b.xz,b.xz)>l2*2.+500.)return H;
 for(int i=0;i<3;i++){float s=.4+.3*float(i);vec2 q=b.xz+lean*(H*s*s);float t=clamp(dot(q,uFocus.xz)/l2,0.,1.),k=smoothstep(.5*R,1.9*R,length(q-uFocus.xz*t)*mix(1.5,1.,t)),room=uFocus.y*(uFocus.y<0.?min(t+d,1.):max(t-d,0.))-.75*R-b.y;f=min(f,mix(1.,max(clamp(room/H,.1,1.),s-.3),(1.-k)*smoothstep(0.,.5*R,H*s-room)));}
 return H*f;}
`;
const BLADE_V =
  HEAD +
  `
out vec3 vP,vN,vC;out float vT;
#ifdef DEPTH
uniform mat4 uLight;
#endif
void main(){float d,s;int id=gl_InstanceID%uK;vec2 w=scatter(float(id),d,s);gl_Position=vec4(2.,2.,2.,1.);if(s<=.01)return;vec4 B=biomeAt(w);float dens=smoothstep(.02,.14,B.r);float r0=rnd(),r1=rnd(),r2=rnd(),r3=rnd();if(r0>dens)return;
 vec4 cl=textureLod(uNoise,w*.0171,0.),c2=textureLod(uNoise,w*.071,0.);vec3 g=groundAt(w);float stalk=step(.972,r1)*step(.3,B.r),bud=step(.935,r1)*(1.-step(.972,r1))*step(.16,B.r)*step(uSea.y+uSea.z,.4)*step(.45,cl.b+cl.r*.6);
 float H=(5.5+8.5*r2)*(.35+.9*B.r)*(.55+.9*cl.g)*mix(1.,1.9,stalk)*mix(1.,1.25,bud)*(1.-.45*uSea.z)*mix(1.,.8,uSea.y);H*=s;
 vec3 base=vec3(w.x-uCam.x,g.x-uCam.y,w.y-uCam.z);
 float an=(c2.r*2.+r3*.9)*6.2831853+cl.r*4.;vec2 dir=vec2(cos(an),sin(an));float lean=(.18+.55*r1*r1+.25*uSea.y+.35*uSea.z)*mix(1.,.35,stalk);
 vec2 sw=swayAt(w)*(.30+.25*r2);vec3 bp=base-uBee.xyz;float pu=uBee.w>0.?smoothstep(uBee.w,0.,length(vec2(length(bp.xz),max(-bp.y-H,0.)*.8))):0.;vec2 rel=dir*lean+sw+normalize(bp.xz+1e-3)*pu*1.1;H=clearTop(base,H,rel);
 vec2 tip=rel*H;float drop=1.-min(dot(tip,tip)/(H*H+1e-3)*.42,.6);float t=aB.y;vec3 p1=vec3(0.,H*.62,0.)+vec3(tip.x,0.,tip.y)*.16,p2=vec3(tip.x,H*drop,tip.y);
 vec3 p=2.*t*(1.-t)*p1+t*t*p2,T=normalize(2.*(1.-t)*p1+2.*t*(p2-p1)+vec3(0.,1e-3,0.));
 float wd=(.13+.16*r3)*mix(1.,.30,stalk)*mix(.35,1.,smoothstep(1.5,9.,d))*pow(uG.x/max(uG.x*min(1.,uG.y/d),1.),.62);float prof=bud>.5?(t>.84?mix(1.1,2.6,r2)*sqrt(max(sin((t-.84)/.16*3.1416),0.))+.05:.32):stalk>.5?(t>.72?2.3*sin((t-.72)/.28*3.1416)+.12:.5):min(1.,(1.-t)*1.9)*(.72+.5*t);
 vec3 V=normalize(base+p),W0=normalize(cross(T,vec3(dir.x,.0,dir.y)+1e-3)),W1=normalize(cross(T,V)),W=normalize(mix(W0,W1*sign(dot(W0,W1)+1e-4),.45));
 vec3 q=base+p+W*aB.x*wd*prof;q.y-=.25;vP=q;vec3 N=normalize(cross(W,T));vN=normalize(N+W*aB.x*.75);vN=normalize(mix(vN,vec3(0.,1.,0.),.55*smoothstep(25.,170.,d)));vT=t;
 vec3 m=meadow(w);vec3 col=m*(.72+.62*r2);col=mix(col,vec3(.205,.165,.062)*(.7+.6*r1),step(.86-.35*uSea.y-.12*(1.-uSea.x),r3)*.85);col=mix(col,vec3(.24,.185,.085),stalk*.75*smoothstep(.45,.8,t));col=mix(col,col*vec3(.75,.95,.8),B.b*.6);if(bud>.5&&t>.82)col=mix(mix(vec3(.62,.60,.56),vec3(.70,.46,.02),step(.45,c2.g)),vec3(.30,.20,.62),step(.62,cl.g+r3*.2-.1))*.9;
 col*=mix(.26+.25*smoothstep(30.,160.,d),1.18,smoothstep(0.,.75,t));col=mix(col,vec3(.72,.78,.86),uSea.z*smoothstep(.25,.8,t+cl.b*.3-.1));vC=col*(1.-.25*uSea.w);
#ifdef DEPTH
 gl_Position=uLight*vec4(q,1.);
#else
 gl_Position=uVP*vec4(q,1.);
#endif
}`;
const BLADE_F = `in vec3 vP,vN,vC;in float vT;out vec4 o;${SHADOW}${FOG}${PBR}
void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=-normalize(vP),L=uSunDir.xyz;float sh=sunShadow(vP,vec3(0.,1.,0.)),nl=dot(N,L);vec3 tr=vC*vec3(1.35,1.2,.42);
 vec3 c=uSunCol.rgb*sh/PI*(vC*max(nl,0.)*1.05+tr*max(-nl,0.)*.85+tr*pow(max(dot(-V,L),0.),5.)*.9);c+=uAmb.rgb*vC*(.62+.55*N.y)*mix(.55,1.15,vT)*1.25;
 vec3 h=normalize(L+V);c+=uSunCol.rgb*sh*pow(max(dot(N,h),0.),38.)*.045*(1.+2.*uMisc.y);
 if(uMisc.x>0.){float l=dot(c,vec3(.3,.6,.1));c=mix(c,vec3(l*.52,l*.62,l*.42),uMisc.x*.8);}o=vec4(applyFog(c,vP),1.);}`;

const CLOVER_V =
  HEAD +
  `
out vec3 vP,vN,vC;out vec2 vU;out float vT;
void main(){float d,s;int id=gl_InstanceID%uK;vec2 w=scatter(float(id)+uG.x*3.,d,s);d=max(d,1.);{float k=uG.x*min(1.,uG.y/d);s=smoothstep(k,k*.7,float(id))*smoothstep(uG.z,uG.z*.7,d);}gl_Position=vec4(2.,2.,2.,1.);if(s<=.01)return;
 vec4 B=biomeAt(w),cl=textureLod(uNoise,w*.0093+.4,0.);float want=smoothstep(.50,.72,cl.r+.45*smoothstep(.55,.3,B.r))*step(B.g,.45)*step(B.a,.3)*smoothstep(.04,.14,B.r);float r0=rnd(),r1=rnd(),r2=rnd(),r3=rnd();if(r0>want)return;
 vec3 g=groundAt(w);float H=(1.6+3.6*r1)*(.6+.7*B.r)*(1.-.75*uSea.z);vec3 base=vec3(w.x-uCam.x,g.x-uCam.y,w.y-uCam.z);H=clearTop(base,H,vec2(0.));float sz=(.62+.5*r2)*s,an=r3*6.2831853+aB.z*2.0943951;vec2 dir=vec2(cos(an),sin(an)),sw=swayAt(w)*.35;vec3 bp=base-uBee.xyz;if(uBee.w>0.)sw+=normalize(bp.xz+1e-3)*smoothstep(uBee.w,0.,length(vec2(length(bp.xz),max(-bp.y-H,0.))))*.8;
 vec3 top=vec3((r1-.5)*2.2+sw.x,H,(r2-.5)*2.2+sw.y),p,N;
 if(aB.z>2.5){float t=aB.y;p=mix(vec3(0.),top,t);p.xz-=top.xz*(t-t*t)*.7;vec3 W=normalize(cross(vec3(0.,1.,0.),base));p+=W*aB.x*.055;N=-normalize(base);vU=vec2(9.);vT=t;}
 else{float x=aB.x*.62*sz*1.5,l=aB.y*sz*1.5;float up=.34*l-.16*l*l+abs(aB.x)*.13*sz;vec2 sd=vec2(-dir.y,dir.x);p=top+vec3(dir.x*l+sd.x*x,up,dir.y*l+sd.y*x);N=normalize(vec3(-dir.x*.3-sd.x*aB.x*.25,1.,-dir.y*.3-sd.y*aB.x*.25));vU=vec2(aB.x,aB.y);vT=1.;}
 vP=base+p;vN=N;vC=mix(vec3(.040,.105,.016),vec3(.082,.155,.026),r2)*mix(vec3(1.),vec3(1.5,.8,.6),uSea.y*r1)*(1.-.3*uSea.w)*(.75+.5*r1);vC=mix(vC,vec3(.7,.76,.84),uSea.z*.7);gl_Position=uVP*vec4(vP,1.);}`;
const CLOVER_F = `in vec3 vP,vN,vC;in vec2 vU;in float vT;out vec4 o;${SHADOW}${FOG}${PBR}
void main(){vec3 al=vC;if(vU.x<8.){float y=vU.y,x=abs(vU.x),w=sqrt(clamp(y*1.25,0.,1.))*sqrt(clamp((1.04-y)*2.6,0.,1.))*.96-.10*smoothstep(.12,0.,x)*smoothstep(.86,1.,y);if(x>w)discard;float ch=smoothstep(.09,.0,abs(y-.52-.24*(1.-x*1.6)*.5+x*.22));al=mix(al,al*1.9+vec3(.05,.07,.04),ch*.6);al*=.86+.25*smoothstep(.05,.0,x)+.12*sin((y*3.+x*2.)*22.)*.4;}
 vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=-normalize(vP),L=uSunDir.xyz;float sh=sunShadow(vP,vec3(0.,1.,0.)),nl=dot(N,L);vec3 c=uSunCol.rgb*sh/PI*(al*max(nl,0.)+al*vec3(1.3,1.2,.4)*max(-nl,0.)*.8)+uAmb.rgb*al*(.7+.5*N.y)*mix(.4,1.1,vT);
 vec3 h=normalize(L+V);c+=uSunCol.rgb*sh*pow(max(dot(N,h),0.),24.)*.035;if(uMisc.x>0.){float l=dot(c,vec3(.3,.6,.1));c=mix(c,vec3(l*.5,l*.6,l*.42),uMisc.x*.8);}o=vec4(applyFog(c,vP),1.);}`;

interface Lod {
  K: number;
  far: number;
  m: Mesh;
  buf: WebGLBuffer;
  n: number;
  arr: Float32Array;
}
export class Grass {
  private blade = new Program('grass', BLADE_V, BLADE_F);
  private depth = new Program('grass-depth', BLADE_V, 'void main(){}', '#define DEPTH\n');
  private clover = new Program('clover', CLOVER_V, CLOVER_F);
  private lods: Lod[] = [];
  private M: number;
  private d0: number;
  private range: number;
  private cl: Lod[] = [];
  private g4 = [0, 0, 0, 0];
  private bee = [0, 0, 0, 0];
  private focus = [0, 0, 0, 0];
  private on = false;
  constructor(q: Quality) {
    const M = (this.M = Math.round(1100 * q.grass));
    this.d0 = 15;
    this.range = 950 * q.grassDist;
    const blade = (seg: number) => {
      const v: number[] = [];
      const ix: number[] = [];
      for (let i = 0; i < seg; i++) v.push(-1, i / seg, 0, 1, i / seg, 0);
      v.push(0, 1, 0);
      for (let i = 0; i < seg - 1; i++) {
        const a = i * 2;
        ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const a = (seg - 1) * 2;
      ix.push(a, a + 1, a + 2);
      return { v: new Float32Array(v), ix };
    };
    const mk = (g: { v: Float32Array; ix: number[] }, K: number, far: number): Lod => {
      const buf = gl.createBuffer()!;
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, CAP * 8, gl.DYNAMIC_DRAW);
      return {
        K,
        far,
        buf,
        n: 0,
        arr: new Float32Array(CAP * 2),
        m: mesh({ 0: { data: g.v, size: 3 }, 1: { data: buf, size: 2, type: gl.FLOAT, div: K } }, g.ix),
      };
    };
    const need = (d: number) => Math.max(4, Math.ceil(M * Math.min(1, this.d0 / d)) + 1);
    this.lods = [
      mk(blade(5), M, 26),
      mk(blade(4), need(26), 48),
      mk(blade(3), need(48), 95),
      mk(blade(2), need(95), 185),
      mk(blade(1), need(185), 420),
      mk(blade(1), need(420), 1e9),
    ];
    const c: number[] = [];
    const ci: number[] = [];
    for (let l = 0; l < 3; l++) {
      const o = c.length / 3;
      c.push(-1, 0, l, 1, 0, l, -1, 0.55, l, 1, 0.55, l, -1, 1.05, l, 1, 1.05, l);
      ci.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4);
    }
    {
      const o = c.length / 3;
      c.push(-1, 0, 3, 1, 0, 3, -1, 0.5, 3, 1, 0.5, 3, -1, 1, 3, 1, 1, 3);
      ci.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4);
    }
    const g = { v: new Float32Array(c), ix: ci };
    const C = Math.round(150 * Math.max(0.35, q.grass));
    this.cl = [mk(g, C, 30), mk(g, Math.ceil(C * 0.52) + 1, 62), mk(g, Math.ceil(C * 0.26) + 1, 120)];
  }
  /** Görünen karoları kademelere dağıtır. bee: kamera göreli konum. */
  select(cam: Camera, ground: number, bee: [number, number, number], push: number, wide: number) {
    const alt = Math.max(0, cam.pos.y - ground);
    const R = this.range;
    const a2 = alt * alt;
    this.g4 = [this.M, this.d0, R, a2];
    this.bee = [...bee, push];
    this.focus = [...bee, wide];
    for (const l of [...this.lods, ...this.cl]) l.n = 0;
    this.on = alt < R;
    if (!this.on) return;
    const r = Math.sqrt(R * R - a2);
    const B = TILE * 4;
    const u0 = Math.floor((cam.pos.x - r) / B);
    const u1 = Math.floor((cam.pos.x + r) / B);
    const v0 = Math.floor((cam.pos.z - r) / B);
    const v1 = Math.floor((cam.pos.z + r) / B);
    const far = this.lods[this.lods.length - 1]!;
    for (let v = v0; v <= v1; v++)
      for (let q = u0; q <= u1; q++) {
        // önce 64'lük bloklar, sonra karolar
        const bx = (q + 0.5) * B - cam.pos.x;
        const bz = (v + 0.5) * B - cam.pos.z;
        const ex = Math.max(0, Math.abs(bx) - B / 2);
        const ez = Math.max(0, Math.abs(bz) - B / 2);
        const bd = Math.sqrt(ex * ex + ez * ez + a2);
        if (bd > R) continue;
        if (!cam.sees(bx, ground - cam.pos.y + 6, bz, 62 + bd * 0.16)) continue;
        if (bd > 420) {
          for (let k = 0; k < 16 && far.n < CAP; k++) {
            far.arr[far.n * 2] = (q * 4 + (k & 3)) * TILE;
            far.arr[far.n * 2 + 1] = (v * 4 + (k >> 2)) * TILE;
            far.n++;
          }
          continue;
        }
        for (let j = v * 4; j < v * 4 + 4; j++)
          for (let i = q * 4; i < q * 4 + 4; i++) {
            const x = i * TILE;
            const z = j * TILE;
            const cx = x + TILE / 2 - cam.pos.x;
            const cz = z + TILE / 2 - cam.pos.z;
            const dx = Math.max(0, Math.abs(cx) - TILE / 2);
            const dz = Math.max(0, Math.abs(cz) - TILE / 2);
            const d = Math.sqrt(dx * dx + dz * dz + a2);
            if (d > R) continue;
            const slack = 6 + d * 0.16;
            if (!cam.sees(cx, ground - cam.pos.y + 6, cz, 14 + slack)) continue;
            put(this.lods, d, x, z);
            if (d < 120) put(this.cl, d, x, z);
          }
      }
    for (const l of [...this.lods, ...this.cl])
      if (l.n) {
        gl.bindBuffer(gl.ARRAY_BUFFER, l.buf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.arr, 0, l.n * 2);
      }
  }
  draw(u: Record<string, UniVal>) {
    if (!this.on) return;
    gl.disable(gl.CULL_FACE);
    this.blade.set({ ...u, uG: this.g4, uBee: this.bee, uFocus: this.focus });
    for (const l of this.lods)
      if (l.n) {
        this.blade.set({ uK: l.K });
        drawMesh(l.m, l.n * l.K);
      }
    this.clover.set({ ...u, uG: [this.cl[0]!.K, 16, 120, this.g4[3]!], uBee: this.bee, uFocus: this.focus });
    for (const l of this.cl)
      if (l.n) {
        this.clover.set({ uK: l.K });
        drawMesh(l.m, l.n * l.K);
      }
  }
  /** Yakın kademelerin gölgesi. */
  shadow(light: ArrayLike<number>, i: number, u: Record<string, UniVal>) {
    if (!this.on || i > 1) return;
    gl.disable(gl.CULL_FACE);
    this.depth.set({
      uNoise: u.uNoise,
      uHeight: u.uHeight,
      uBiome: u.uBiome,
      uSea: u.uSea,
      uG: this.g4,
      uBee: this.bee,
      uFocus: this.focus,
      uLight: light,
    });
    for (const l of this.lods.slice(0, i ? 2 : 1))
      if (l.n) {
        this.depth.set({ uK: l.K });
        drawMesh(l.m, l.n * l.K);
      }
  }
}
function put(ls: Lod[], d: number, x: number, z: number) {
  for (const l of ls)
    if (d < l.far) {
      if (l.n < CAP) {
        l.arr[l.n * 2] = x;
        l.arr[l.n * 2 + 1] = z;
        l.n++;
      }
      return;
    }
}
