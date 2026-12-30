// Gökyüzü, güneş ve günün saatine göre ışık. Aynı GLSL hem yansıma atlasını hem görünen arka planı üretir.

import { sunDir } from '../../../shared/seasons.ts';
import { drawVerts, FULL, gl, Program } from '../engine/gl.ts';
import { FOG, NOISE } from '../engine/light.ts';
import { clamp, lerp, smooth, V3 } from '../engine/math.ts';

export const SKY_GLSL = `
uniform vec4 uSky[8];/* 0 tepe+bulut 1 ufuk+pus 2 yer 3 güneş yönü+gece 4 güneş rengi 5 uzak ağaç+zaman 6 yakın ağaç 7 ay yönü */
vec3 skyBase(vec3 d){vec3 S=uSky[3].xyz;float up=max(d.y,0.),h=pow(1.-up,3.6);vec3 c=mix(uSky[0].rgb,uSky[1].rgb,h);float g=max(dot(d,S),0.);
 c+=uSky[4].rgb*(.10*pow(g,5.)+.22*pow(g,40.))*(1.-.5*uSky[0].w);return c;}`;
const ENV_SKY = `${SKY_GLSL}
vec3 sky(vec3 d){vec3 S=uSky[3].xyz,c=skyBase(vec3(d.x,abs(d.y)*.9+.02,d.z)*1.);float day=1.-uSky[3].w;
 vec3 low=uSky[2].rgb,mid=mix(uSky[6].rgb*2.2,uSky[1].rgb,.45);c=mix(low,mid,smoothstep(-.5,.16,d.y))*step(d.y,.16)+step(.16,d.y)*mix(mid,c,smoothstep(.16,.5,d.y));
 float k=max(dot(d,S),0.);c+=uSky[4].rgb*(smoothstep(.90,.975,k)*4.6+pow(k,6.)*.34)*smoothstep(-.12,.05,S.y+.02);
 vec3 O=normalize(vec3(-S.x,max(S.y,.45),-S.z));c+=uSky[0].rgb*smoothstep(.88,.965,dot(d,O))*4.5*day;
 c+=vec3(.10,.13,.20)*smoothstep(.93,.99,dot(d,uSky[7].xyz))*5.*uSky[3].w;c*=.82+.36*smoothstep(-.3,.6,sin(d.x*9.)*sin(d.z*8.+1.)*sin(d.y*7.));return c;}`;
export const envSky = ENV_SKY;

const VIEW_F = `in vec2 u;out vec4 o;uniform mat3 uRay;uniform float uTree;${NOISE}${SKY_GLSL}${FOG}
float ridge(float a,float s,float f){return fbm2(vec2(a*f+s*7.3,s*3.1));}
void main(){vec3 d=normalize(uRay*vec3(u*2.-1.,1.));vec3 c=skyBase(d);float day=1.-uSky[3].w,t=uSky[5].w;vec3 S=uSky[3].xyz;
 if(d.y>.02){vec2 q=d.xz/(d.y+.16)*1.15+t*vec2(.0042,.0021);float n=fbm2(q*1.6),m=fbm2(q*4.7+3.);float cov=uSky[0].w,a=smoothstep(.86-cov*.62,1.02-cov*.40,n+.26*m);
  float lit=smoothstep(.2,.9,fbm2(q*1.6+S.xz*.25)-n+.5);vec3 cl=mix(uSky[1].rgb*.72,uSky[1].rgb*.65+uSky[4].rgb*.22+vec3(.05),lit);c=mix(c,cl,a*smoothstep(.02,.22,d.y)*.92);
  float st=step(.9975,hash3(floor(d*190.)))*uSky[3].w*(1.-a);c+=st*vec3(.7,.8,1.)*(.3+.7*hash3(floor(d*190.)+9.))*.55*(.6+.4*sin(t*3.+hash3(floor(d*190.)+4.)*40.));}
 float g=dot(d,S);c+=uSky[4].rgb*(smoothstep(.99955,.9998,g)*26.+pow(max(g,0.),900.)*2.4)*smoothstep(-.06,.02,S.y);
 float mo=dot(d,uSky[7].xyz);c+=vec3(.75,.85,1.)*(smoothstep(.99945,.99965,mo)*1.6+pow(max(mo,0.),300.)*.16)*uSky[3].w;
 float az=atan(d.z,d.x);if(uTree>0.){for(int i=0;i<3;i++){float f=float(i),base=mix(.115,.045,f*.5)*uTree,h=base*(.55+1.1*ridge(az,f+2.,5.+f*3.))+.012*uTree*vnoise(vec2(az*(42.+f*30.),f*9.+1.));float e=smoothstep(h+.018,h-.018,d.y);vec3 tc=mix(uSky[5].rgb,uSky[6].rgb,f*.5);tc*=.75+.6*vnoise(vec2(az*(26.+f*20.),d.y*60.+f*7.));tc+=uSky[4].rgb*.05*pow(max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(S.x,1e-3,S.z))),0.),4.);tc=mix(tc,fogColor(d),1.-exp(-uFogP.x*mix(2300.,1000.,f*.5)));c=mix(c,tc,e);}}
 c=mix(c,fogColor(d),(1.-smoothstep(-.02,.10,d.y))*.35*uFogP.w);o=vec4(c,1.);}`;

type RGB = [number, number, number];
const mix3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a: RGB, s: number): RGB => [a[0] * s, a[1] * s, a[2] * s];

/** Güneşin yönü. day: 0 = gece yarısı, 0.5 = öğle. */
export function sunDirection(day: number): V3 {
  const [x, y, z] = sunDir(day);
  return new V3(x, y, z);
}

export interface Atmosphere {
  sun: V3;
  light: V3;
  sunCol: RGB;
  rimCol: RGB;
  amb: RGB;
  fog: RGB;
  fogDensity: number;
  sky: Float32Array;
  night: number;
  envK: number;
  exposure: number;
}
/** cloud 0..1 kapalılık, wet 0..1 yağış, season: 0 ilkbahar 1 yaz 2 sonbahar 3 kış (kesirli). */
export function atmosphere(day: number, cloud: number, wet: number, season: number, time: number): Atmosphere {
  const sun = sunDirection(day);
  const e = sun.y;
  const up = smooth(-0.08, 0.16, e);
  const gold = smooth(-0.1, 0.06, e) * smooth(0.52, 0.1, e);
  const night = 1 - smooth(-0.2, 0.06, e);
  const over = clamp(cloud * 1.15 - 0.35);
  const autumn = smooth(1.4, 2.2, season) * smooth(3.4, 2.7, season);
  const winter = smooth(2.75, 3.05, season);
  let sunCol: RGB = mix3([5.4, 4.6, 3.4], [6.0, 3.1, 1.3], gold);
  sunCol = mul3(sunCol, up * lerp(1.1, 0.12, over));
  let zen: RGB = mix3(mix3([0.2, 0.4, 0.78], [0.24, 0.34, 0.6], gold), [0.38, 0.43, 0.48], over);
  let hor: RGB = mix3(mix3([0.7, 0.8, 0.86], [1.12, 0.76, 0.42], gold), [0.6, 0.63, 0.64], over);
  const dim = lerp(1, 0.6, over) * lerp(1, 0.8, wet);
  zen = mix3(mul3(zen, dim), [0.017, 0.029, 0.066], night);
  hor = mix3(mul3(hor, dim), [0.046, 0.068, 0.112], night);
  const leaf: RGB =
    winter > 0
      ? mix3([0.1, 0.145, 0.04], [0.3, 0.31, 0.32], winter)
      : mix3([0.1, 0.145, 0.04], [0.22, 0.13, 0.035], autumn);
  const k = lerp(0.1, 1, 1 - night) * dim;
  const treeFar = mix3(mul3(leaf, k * 1.5), hor, 0.22);
  const treeNear = mul3(leaf, k * 1.05);
  const ground = mul3(leaf, k * 0.95);
  const moon = new V3(-sun.x * 0.8, Math.max(0.42, -sun.y * 0.9), -sun.z).normalize();
  const lightDir = night > 0.72 ? moon : sun.y < 0.07 ? new V3(sun.x, 0.07, sun.z).normalize() : sun;
  if (night > 0.72) sunCol = mul3([0.42, 0.58, 0.9], smooth(0.72, 1, night) * lerp(1, 0.3, over));
  else if (night > 0.45) sunCol = mul3(sunCol, smooth(0.72, 0.45, night));
  const K = 0.6;
  const amb: RGB = [
    (zen[0] * 0.55 + hor[0] * 0.38 + ground[0] * 0.3) * K,
    (zen[1] * 0.55 + hor[1] * 0.38 + ground[1] * 0.3) * K,
    (zen[2] * 0.55 + hor[2] * 0.34 + ground[2] * 0.2) * K,
  ];
  const fog = mul3(mix3(mix3(hor, [hor[0] * 0.7, hor[1] * 0.84, hor[2] * 0.8], 0.7), treeFar, 0.3), 0.86);
  const sky = new Float32Array(32);
  sky.set([...zen, clamp(cloud)], 0);
  sky.set([...hor, wet], 4);
  sky.set([...ground, 0], 8);
  sky.set([sun.x, sun.y, sun.z, night], 12);
  sky.set([...mul3(sunCol, night > 0.72 ? 0 : 0.62), 0], 16);
  sky.set([...treeFar, time % 3600], 20);
  sky.set([...treeNear, 0], 24);
  sky.set([moon.x, moon.y, moon.z, 0], 28);
  const rimCol = mix3(
    mul3(mix3([3.1, 2.5, 1.65], [3.6, 2.1, 1.0], gold), up * lerp(1, 0.35, over)),
    [0.16, 0.23, 0.4],
    night,
  );
  return {
    sun,
    light: lightDir,
    sunCol,
    rimCol,
    amb,
    fog,
    fogDensity: lerp(0.00032, 0.0024, clamp(wet * 0.8 + smooth(0.24, 0.29, day) * smooth(0.36, 0.3, day) * 0.7)),
    sky,
    night,
    envK: K,
    exposure: lerp(0.86, 1.9, smooth(0.4, 1, night)),
  };
}

export class Sky {
  private p = new Program('sky', FULL.replace('0.,1.)', '1.,1.)'), VIEW_F);
  /** Opak geçişin sonunda, en uzak derinlikte çizilir. */
  draw(at: Atmosphere, ray: number[], tree = 1) {
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    this.p.set({ uSky: at.sky, uRay: ray, uTree: tree });
    drawVerts(3);
    gl.depthMask(true);
  }
}
