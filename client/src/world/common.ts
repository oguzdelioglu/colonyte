// Dünyadaki bütün yüzeylerin paylaştığı dokular (gürültü, yükseklik, bölge örtüsü) ve GLSL parçaları.

import { clamp, smooth } from '../../../shared/rng.ts';
import { GARDEN, HIVE, HM_HALF, HM_N, NEST, POND, Surf, type World } from '../../../shared/world.ts';
import {
  bindTarget,
  caps,
  editTex,
  FULL,
  fullscreen,
  gl,
  Program,
  target,
  texture,
  type UniVal,
} from '../engine/gl.ts';
import { NOISE } from '../engine/light.ts';

/** Ortak uniform ve yardımcılar. uSea: tazelik, sonbahar, kar, ıslaklık. */
export const WORLD = `
uniform sampler2D uNoise,uHeight,uBiome;uniform vec4 uSea;
vec3 hTex(ivec2 i){vec4 t=texelFetch(uHeight,clamp(i,ivec2(0),ivec2(1023)),0);return vec3(t.x+t.y,t.zw);}
/** yükseklik, nx, nz */
vec3 groundAt(vec2 w){vec2 g=(w+2048.)*.25-.5;ivec2 i=ivec2(floor(g));vec2 f=g-vec2(i);return mix(mix(hTex(i),hTex(i+ivec2(1,0)),f.x),mix(hTex(i+ivec2(0,1)),hTex(i+ivec2(1,1)),f.x),f.y);}
vec4 biomeAt(vec2 w){return textureLod(uBiome,(w+2048.)/4096.,0.);}
vec4 nz(vec2 p){return texture(uNoise,p);}
vec4 tri(vec3 p,vec3 n){vec3 a=pow(abs(n),vec3(4.));a/=a.x+a.y+a.z;return texture(uNoise,p.zy)*a.x+texture(uNoise,p.xz)*a.y+texture(uNoise,p.xy)*a.z;}
/** Çayırın ortalama rengi: hem yapraklar hem uzaktaki zemin kullanır. */
vec3 meadow(vec2 w){vec4 a=textureLod(uNoise,w*.0021,0.),b=textureLod(uNoise,w*.0113+.3,0.);vec3 c=mix(vec3(.040,.078,.010),vec3(.098,.140,.022),clamp(a.r*1.5-.25+(b.g-.5)*.6,0.,1.));c=mix(c,vec3(.17,.155,.045),clamp((1.-uSea.x)*.55+(b.r-.55)*.5,0.,.8));return mix(c,vec3(.17,.105,.032)*(.7+.6*b.g),uSea.y*.72);}
`;
export const WIND = `
vec2 swayAt(vec2 p){float t=uCam.w;vec2 d=uWind.xz;float g=sin(dot(p,vec2(.021,.017))-t*1.9)+.6*sin(dot(p,vec2(-.043,.037))-t*2.7+1.3),f=sin(p.x*.31+t*5.1+p.y*.27)*.35;return d*(.45+.4*g+f*.5)+vec2(-d.y,d.x)*f*.6;}
`;
/** swayAt'ın istemci karşılığı: çiçeğe konmuş arılar çiçekle birlikte sallanır. */
export function swayAt(x: number, z: number, t: number, wx: number, wz: number, o: number[]) {
  const g = Math.sin(x * 0.021 + z * 0.017 - t * 1.9) + 0.6 * Math.sin(-x * 0.043 + z * 0.037 - t * 2.7 + 1.3);
  const f = Math.sin(x * 0.31 + t * 5.1 + z * 0.27) * 0.35;
  const k = 0.45 + 0.4 * g + f * 0.5;
  o[0] = wx * k - wz * f * 0.6;
  o[1] = wz * k + wx * f * 0.6;
}

const NOISE_F = `in vec2 u;out vec4 o;
uint uhh(uvec2 q,uint s){q=q*uvec2(1597334673U,3812015801U);return((q.x^q.y)+s*2654435769U)*1597334673U;}
float hh(ivec2 p,int per,uint s){p=((p%per)+per)%per;uint n=uhh(uvec2(p),s);n^=n>>15;n*=2246822519U;n^=n>>13;return float(n)*(1./4294967295.);}
float vn(vec2 p,int per,uint s){ivec2 i=ivec2(floor(p));vec2 f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hh(i,per,s),hh(i+ivec2(1,0),per,s),f.x),mix(hh(i+ivec2(0,1),per,s),hh(i+ivec2(1,1),per,s),f.x),f.y);}
float fb(vec2 p,int per,uint s){float a=.5,r=0.,w=0.;for(int i=0;i<6;i++){r+=a*vn(p,per,s+uint(i));w+=a;p*=2.;per*=2;a*=.55;}return r/w;}
float cell(vec2 p,int per,uint s){ivec2 i=ivec2(floor(p));vec2 f=fract(p);float d=9.,e=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 q=i+ivec2(x,y);vec2 r=vec2(x,y)+vec2(hh(q,per,s),hh(q,per,s+7u))-f;float l=dot(r,r);if(l<d){e=d;d=l;}else e=min(e,l);}return sqrt(e)-sqrt(d);}
void main(){float a=fb(u*8.,8,1u),b=fb(u*8.+vec2(a*1.2,0.),8,21u);float c=cell(u*12.,12,5u);float d=hh(ivec2(u*512.),512,3u)*.55+.45*fb(u*64.,64,9u);
 o=vec4(smoothstep(.16,.84,a),smoothstep(.16,.84,b),clamp(c*1.3,0.,1.),d);}`;

const HEIGHT_F = `in vec2 u;out vec4 o;uniform sampler2D uHm;
vec4 w3(float f){return vec4((1.-f)*(1.-f)*(1.-f),3.*f*f*f-6.*f*f+4.,-3.*f*f*f+3.*f*f+3.*f+1.,f*f*f)/6.;}
vec4 d3(float f){float a=-(1.-f)*(1.-f)*.5,d=f*f*.5,b=(3.*f*f-4.*f)*.5;return vec4(a,b,-a-b-d,d);}
void main(){vec2 g=clamp(u*4096./8.,vec2(1.),vec2(${HM_N - 3}.));ivec2 i=ivec2(floor(g));vec2 f=g-vec2(i);vec4 X=w3(f.x),Z=w3(f.y),DX=d3(f.x),DZ=d3(f.y);float h=0.,gx=0.,gz=0.;
 for(int j=0;j<4;j++){vec4 r=vec4(texelFetch(uHm,i+ivec2(-1,j-1),0).r,texelFetch(uHm,i+ivec2(0,j-1),0).r,texelFetch(uHm,i+ivec2(1,j-1),0).r,texelFetch(uHm,i+ivec2(2,j-1),0).r);float a=dot(r,X);h+=a*Z[j];gx+=dot(r,DX)*Z[j];gz+=a*DZ[j];}
 gx/=8.;gz/=8.;float l=1./sqrt(gx*gx+gz*gz+1.);o=vec4(floor(h),h-floor(h),-gx*l,-gz*l);}`;

/** Kamera ile arının arasına giren yapraklar noktalı biçimde erir; merceğe değecek kadar yakın olanlar da. */
export const CLEAR = `uniform vec4 uFocus;/* kameradan arıya, beden ölçeği */
void clearView(vec3 p){float t=clamp(dot(p,uFocus.xyz)/max(dot(uFocus.xyz,uFocus.xyz),1e-4),0.,1.),r=1.9*uFocus.w*(1.-smoothstep(.45,.93,t)),f=smoothstep(.35,1.1,length(p));if(r>.01)f=min(f,smoothstep(r*.55,r,length(p-uFocus.xyz*t)));if(f<fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;}`;

export const BIO = 512;
/** Bölge örtüsü: r çimen boyu, g çıplak toprak, b orman altı döküntüsü, a kum/çamur. */
function biome(world: World): Uint8Array {
  const o = new Uint8Array(BIO * BIO * 4);
  const S = 4096 / BIO;
  const put = (x: number, z: number, k: number, r: number, v: number, soft = 0.5) => {
    const R = r * (1 + soft);
    const i0 = Math.floor((x - R + HM_HALF) / S);
    const i1 = Math.ceil((x + R + HM_HALF) / S);
    const j0 = Math.floor((z - R + HM_HALF) / S);
    const j1 = Math.ceil((z + R + HM_HALF) / S);
    for (let j = Math.max(0, j0); j <= Math.min(BIO - 1, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(BIO - 1, i1); i++) {
        const d = Math.hypot((i + 0.5) * S - HM_HALF - x, (j + 0.5) * S - HM_HALF - z);
        const a = smooth(R, r * 0.7, d);
        const q = (j * BIO + i) * 4 + k;
        o[q] = Math.round(o[q]! + (v * 255 - o[q]!) * a);
      }
  };
  for (let j = 0; j < BIO; j++)
    for (let i = 0; i < BIO; i++) {
      const x = (i + 0.5) * S - HM_HALF;
      const z = (j + 0.5) * S - HM_HALF;
      const q = (j * BIO + i) * 4;
      let g = 0.62 + 0.3 * Math.sin(x * 0.0061 + Math.sin(z * 0.004) * 2) * Math.cos(z * 0.0053 + 1);
      let soil = 0;
      let forest = smooth(1500, 2300, x - z) * 0.9;
      let sand = 0;
      const dh = Math.hypot(x - HIVE.x, z - HIVE.z);
      forest = Math.max(forest, smooth(210, 90, dh) * 0.85);
      soil = Math.max(soil, smooth(84, 66, dh) * 0.5);
      const dc = Math.hypot(x, z + 230);
      g = g + (0.34 - g) * smooth(480, 330, dc); // yonca düzlüğü kısa ot
      const u = (x + 780) * 0.94 + (z - 280) * 0.34;
      const v = -(x + 780) * 0.34 + (z - 280) * 0.94;
      const dl = Math.hypot(u, v);
      if (dl < 430) {
        const row = Math.abs(((((v / 58) % 1) + 1.5) % 1) - 0.5);
        const a = smooth(430, 360, dl);
        soil = Math.max(soil, a * smooth(0.42, 0.24, row) * 0.85);
        g = g + (0.26 - g) * a;
      } // lavanta sıraları
      const ds = Math.hypot(x + 240, z - 1250);
      {
        const a = smooth(400, 300, ds);
        soil = Math.max(soil, a * 0.72);
        g = g + (0.3 - g) * a;
      }
      const dg = Math.max(Math.abs(x - GARDEN.x), Math.abs(z - GARDEN.z));
      g = g + (0.2 - g) * smooth(330, 250, dg); // biçilmiş bahçe
      const dp = Math.hypot(x - POND.x, z - POND.z);
      const h = world.height(x, z);
      if (dp < 520) {
        sand = smooth(POND.level + 9, POND.level + 1.5, h);
        g *= 1 - smooth(POND.level + 4, POND.level + 0.5, h);
        g += (0.95 - g) * smooth(POND.level + 5, POND.level + 9, h) * smooth(POND.level + 24, POND.level + 12, h) * 0.7;
      }
      g *= 1 - forest * 0.62;
      g *= 1 - soil * 0.7;
      o[q] = Math.round(clamp(g) * 255);
      o[q + 1] = Math.round(clamp(soil) * 255);
      o[q + 2] = Math.round(clamp(forest) * 255);
      o[q + 3] = Math.round(clamp(sand) * 255);
    }
  for (const t of world.trees) {
    put(t.x, t.z, 2, t.r * 2.4, 0.9);
    put(t.x, t.z, 0, t.r * 1.5, 0.05);
  }
  put(HIVE.x, HIVE.z, 0, 82, 0.02, 0.35);
  put(NEST.x, NEST.z, 0, 46, 0.25);
  put(NEST.x, NEST.z, 2, 90, 0.8);
  for (const p of world.prims)
    if (p.tag === Surf.stone && p.draw!.type === 'stone') {
      put(p.draw!.cx, p.draw!.cz, 0, p.draw!.rx * 0.9, 0.12, 0.3);
    }
  // yuva kütüğünün altı çıplak: ot ve yonca kütüğün içine uzanmaz
  for (let j = 0; j < BIO; j++)
    for (let i = 0; i < BIO; i++) {
      const x = (i + 0.5) * S - HM_HALF - NEST.x;
      const z = (j + 0.5) * S - HM_HALF - NEST.z;
      if (Math.abs(x) + Math.abs(z) > 240) continue;
      const u = Math.abs(x * NEST.ax + z * NEST.az);
      const v = Math.abs(z * NEST.ax - x * NEST.az);
      const q = (j * BIO + i) * 4;
      o[q] = Math.round(o[q]! * (1 - smooth(44, 31, v) * smooth(NEST.half + 26, NEST.half + 12, u)));
    }
  return o;
}

export class Shared {
  u: Record<string, UniVal> = {};
  world: World;
  private heightT = target(1024, 1024, { fmt: gl.RGBA16F });
  constructor(world: World) {
    this.world = world;
    gl.disable(gl.BLEND);
    const hm = texture(HM_N, HM_N, world.hm, { fmt: gl.R32F, filter: 'nearest' });
    const pH = new Program('height', FULL, HEIGHT_F);
    pH.set({ uHm: hm });
    fullscreen(pH, this.heightT);
    gl.deleteTexture(hm);
    editTex(gl.TEXTURE_2D, this.heightT.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // döşenebilir gürültü dokusu (mip'li: uzakta titremez)
    const n = gl.createTexture()!;
    editTex(gl.TEXTURE_2D, n);
    gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA8, 512, 512);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (caps.aniso) gl.texParameterf(gl.TEXTURE_2D, 0x84fe, Math.min(4, caps.aniso));
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, n, 0);
    const pN = new Program('noise', FULL, NOISE_F);
    pN.use();
    gl.viewport(0, 0, 512, 512);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    drawFull();
    gl.deleteFramebuffer(f);
    editTex(gl.TEXTURE_2D, n);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.u.uNoise = n;
    this.u.uHeight = this.heightT.tex;
    this.u.uBiome = texture(BIO, BIO, biome(world), { filter: 'linear' });
    this.u.uSea = [1, 0, 0, 0];
    bindTarget(null);
  }
}
function drawFull() {
  gl.bindVertexArray((fullVao ??= gl.createVertexArray()!));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
let fullVao: WebGLVertexArrayObject | null = null;
void NOISE;
