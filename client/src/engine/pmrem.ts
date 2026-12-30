// Pürüzlülüğe göre önceden bulanıklaştırılmış çevre atlası (three.js r160 PMREM düzeni, MIT).
import { bindTarget, drawVerts, gl, Program, type Target, target, type UniVal } from './gl.ts';
import { V3 } from './math.ts';

const DIRS = `vec3 dirOf(vec2 q,int f){q=2.*q-1.;if(f==0)return vec3(1.,q.y,q.x);if(f==1)return vec3(-q.x,1.,-q.y);if(f==2)return vec3(-q.x,q.y,1.);if(f==3)return vec3(-1.,q.y,-q.x);if(f==4)return vec3(-q.x,-1.,q.y);return vec3(q.x,q.y,-1.);}`;
export const ATLAS = `
vec3 cubeRead(sampler2D t,vec3 d,float mip){vec3 a=abs(d);float f;vec2 q;
 if(a.x>a.z?a.x>a.y:false){f=d.x>0.?0.:3.;q=vec2(d.x>0.?d.z:-d.z,d.y)/a.x;}
 else if(a.x<=a.z&&a.z>a.y){f=d.z>0.?2.:5.;q=vec2(d.z>0.?-d.x:d.x,d.y)/a.z;}
 else{f=d.y>0.?1.:4.;q=vec2(-d.x,d.y>0.?-d.z:d.z)/a.y;}
 float ek=max(4.-mip,0.);mip=max(mip,4.);float s=exp2(mip);q=.5*(q+1.)*(s-2.)+1.;
 if(f>2.){q.y+=s;f-=3.;}q.x+=f*s+ek*48.;q.y+=4.*(256.-s);return textureLod(t,q/vec2(768.,1024.),0.).rgb;}
float mipOf(float r){if(r>=.8)return(1.-r)/.2-2.;if(r>=.4)return(.8-r)*3./.4-1.;if(r>=.305)return(.4-r)/.095+2.;if(r>=.21)return(.305-r)/.095+3.;return-2.*log2(1.16*r);}
vec3 envRead(sampler2D t,vec3 d,float r){float m=clamp(mipOf(r),-2.,8.),i=floor(m);return mix(cubeRead(t,d,i),cubeRead(t,d,i+1.),m-i);}`;

const VS = `uniform float edge;flat out int face;out vec2 q;void main(){int f=gl_VertexID/6,k=gl_VertexID%6;vec2 c=vec2(k==1||k==2||k==4,k==2||k==4||k==5);face=f;q=mix(vec2(-edge),vec2(1.+edge),c);
 gl_Position=vec4((float(f%3)+c.x)*2./3.-1.,(f>2?0.:-1.)+c.y,0.,1.);}`;
let blur: Program | null = null;
const blurProg = () =>
  (blur ??= new Program(
    'pmrem-blur',
    `${DIRS}uniform float edge;out vec3 d;void main(){int f=gl_VertexID/6,k=gl_VertexID%6;vec2 c=vec2(k==1||k==2||k==4,k==2||k==4||k==5);d=dirOf(mix(vec2(-edge),vec2(1.+edge),c),f);
 gl_Position=vec4((float(f%3)+c.x)*2./3.-1.,(f>2?0.:-1.)+c.y,0.,1.);}`,
    ATLAS +
      `in vec3 d;out vec4 o;uniform sampler2D t;uniform int say;uniform float w[20],adim,mip;uniform bool enlem;uniform vec3 kutup;
 vec3 al(float a,vec3 e){float c=cos(a);return cubeRead(t,d*c+cross(e,d)*sin(a)+e*dot(e,d)*(1.-c),mip);}
 void main(){vec3 e=enlem?kutup:cross(kutup,d);if(all(equal(e,vec3(0.))))e=vec3(d.z,0.,-d.x);e=normalize(e);vec3 c=w[0]*al(0.,e);
  for(int i=1;i<20;i++){if(i>=say)break;float a=adim*float(i);c+=w[i]*(al(-a,e)+al(a,e));}o=vec4(c,1.);}`,
  ));

const LODS: { size: number; sigma: number }[] = [];
{
  let lod = 8;
  const EK = [0.125, 0.215, 0.35, 0.446, 0.526, 0.582];
  for (let i = 0; i < 11; i++) {
    const s = 2 ** lod;
    LODS.push({ size: s, sigma: i > 4 ? EK[i - 5]! : i === 0 ? 0 : 1 / s });
    if (lod > 4) lod--;
  }
}
const PHI = (1 + Math.sqrt(5)) / 2;
const INV = 1 / PHI;
const POLES = [
  [1, 1, 1],
  [-1, 1, 1],
  [1, 1, -1],
  [-1, 1, -1],
  [0, PHI, INV],
  [0, PHI, -INV],
  [INV, 0, PHI],
  [-INV, 0, PHI],
  [PHI, INV, 0],
  [-PHI, INV, 0],
].map((a) => new V3(a[0], a[1], a[2]));

/** Gökyüzü GLSL'inden (vec3 sky(vec3 d)) yansıma atlası. bake() 11 adıma bölünebilir. */
export class EnvMap {
  private first: Program;
  private a: Target;
  private b: Target;
  private front: Target;
  private step = 0;
  constructor(sky: string) {
    this.first = new Program(
      'pmrem-sky',
      VS,
      `${DIRS}flat in int face;in vec2 q;out vec4 o;${sky}void main(){o=vec4(sky(normalize(dirOf(q,face))),1.);}`,
    );
    this.a = target(768, 1024, { filter: 'linear' });
    this.b = target(768, 1024, { filter: 'linear' });
    this.front = target(768, 1024, { filter: 'linear' });
  }
  get tex() {
    return this.front.tex;
  }
  bake(u: Record<string, UniVal> = {}) {
    this.step = 0;
    while (!this.advance(u));
  }
  /** Bir adım ilerler; atlas tamamlanınca true döner ve yeni atlas görünür olur. */
  advance(u: Record<string, UniVal> = {}): boolean {
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    if (this.step === 0) {
      bindTarget(this.a, 0, 0, 768, 512);
      this.first.set({ edge: 0, ...u });
      drawVerts(36);
      this.pass(0, 0, 0.01, new V3(0, 1, 0));
    } else
      this.pass(
        this.step - 1,
        this.step,
        Math.sqrt(LODS[this.step]!.sigma ** 2 - LODS[this.step - 1]!.sigma ** 2),
        POLES[(this.step - 1) % 10]!,
      );
    if (++this.step < 11) return false;
    this.step = 0;
    const t = this.front;
    this.front = this.a;
    this.a = t;
    return true;
  }
  private pass(i: number, o: number, s: number, k: V3) {
    this.half(this.a, this.b, i, o, s, true, k);
    this.half(this.b, this.a, o, o, s, false, k);
  }
  private half(g: Target, c: Target, i: number, o: number, s: number, lat: boolean, k: V3) {
    const px = LODS[i]!.size - 1;
    const adim = Math.PI / (2 * px);
    const sp = s / adim;
    const say = 1 + Math.floor(3 * sp);
    const w: number[] = [];
    let t = 0;
    for (let j = 0; j < 20; j++) {
      const x = j / sp;
      const v = Math.exp((-x * x) / 2);
      w.push(v);
      t += j === 0 ? v : j < say ? 2 * v : 0;
    }
    const b = LODS[o]!.size;
    bindTarget(c, 3 * b * (o > 4 ? o - 4 : 0), 4 * (256 - b), 3 * b, 2 * b);
    blurProg().set({
      t: g.tex,
      say,
      w: w.map((v) => v / t),
      adim,
      mip: 8 - i,
      enlem: lat,
      kutup: k,
      edge: 1 / (b - 2),
    });
    drawVerts(36);
  }
}
