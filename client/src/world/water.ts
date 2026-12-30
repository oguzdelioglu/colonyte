// Gölet ve kuş banyosu: dalga, gökyüzü yansıması, derinliğe göre renk, kıyı köpüğü, yağmur halkaları.

import { POND, type World } from '../../../shared/world.ts';
import { drawVerts, gl, Program, type UniVal } from '../engine/gl.ts';
import { ENV, FOG, NOISE, PBR, SHADOW } from '../engine/light.ts';
import type { Camera } from '../engine/pipeline.ts';
import { WORLD } from './common.ts';

const VS = `uniform vec4 uDisc;/* merkez, yarıçap */out vec3 vP;out vec2 vW;void main(){int s=gl_VertexID/6,k=gl_VertexID%6;float ring=float(s/96),a0=float(s%96),da=float(k==1||k==2||k==4),dr=float(k==2||k==4||k==5);float a=(a0+da)/96.*6.2831853,r=uDisc.w*pow((ring+dr)/6.,.8);vec3 w=uDisc.xyz+vec3(cos(a)*r,0.,sin(a)*r);vW=w.xz;vP=w-uCam.xyz;gl_Position=uVP*vec4(vP,1.);}`;
const FS = `in vec3 vP;in vec2 vW;out vec4 o;uniform vec4 uRip[8];/* xz, başlangıç, güç */uniform float uDeep,uIce;${NOISE}${WORLD}${SHADOW}${FOG}${PBR}${ENV}
vec2 wave(vec2 p,float t){float w=.35+.65*uWind.y;vec4 a=nz(p*.011+t*vec2(.006,.004)),b=nz(p*.037-t*vec2(.011,.007)),c=nz(p*.13+t*vec2(.02,-.014));return((a.rg-.5)*.10+(b.rg-.5)*.13+(c.rg-.5)*.07)*w;}
void main(){float t=uCam.w,dist=length(vP);vec3 V=-vP/dist;vec2 s=wave(vW,t)*mix(1.,.35,smoothstep(60.,700.,dist));
 if(uSea.w>.02){vec2 g=vW*.16;vec2 id=floor(g),f=fract(g)-.5;float h=hash2(id+floor(t*1.3+hash2(id)*9.)*7.),ph=fract(t*1.3+hash2(id));float r=length(f-(h-.5)*.4)-ph*.42;s+=normalize(f+1e-4)*sin(r*60.)*exp(-r*r*900.)*(1.-ph)*.5*uSea.w*(1.-smoothstep(40.,120.,dist));}
 for(int i=0;i<8;i++){float q=t-uRip[i].z;if(q<0.||q>3.||uRip[i].w<=0.)continue;vec2 d=vW-uRip[i].xy;float l=length(d),r=l-q*9.;s+=d/max(l,.01)*sin(r*3.2)*exp(-r*r*.5)*uRip[i].w*exp(-q*1.4)*.22;}
 vec3 N=normalize(vec3(-s.x,1.,-s.y)),L=uSunDir.xyz;float nv=max(dot(N,V),.02),F=.02+.98*pow(1.-nv,5.);vec3 R=reflect(-V,N);R.y=abs(R.y);float sh=sunShadow(vP,vec3(0.,1.,0.));
 float bed=uDeep>.5?groundAt(vW).x:uCam.y+vP.y-2.4;float dep=max(uCam.y+vP.y-bed,0.),path=dep/max(nv,.25);vec3 ab=exp(-path*vec3(.16,.075,.085));float a=1.-ab.g*.96;
 vec3 deep=vec3(.010,.028,.020)*(uAmb.g*1.6+.2)+uSunCol.rgb*sh*vec3(.004,.011,.007);vec3 c=deep*(1.-ab);vec3 sky=envAt(R,.06,0.);c+=sky*F;vec3 h=normalize(L+V);c+=uSunCol.rgb*sh*pow(max(dot(N,h),0.),900.)*26.*F*4.;c+=uSunCol.rgb*sh*pow(max(dot(N,h),0.),90.)*.10;
 float al=clamp(1.-ab.g+F,0.,1.);float foam=smoothstep(.9,.0,dep+nz(vW*.09+t*.01).r*.8-.3)*uDeep*.35;c=mix(c,(uSunCol.rgb*.2*sh+uAmb.rgb)*.6,foam);al=max(al,foam);
 if(uIce>.01){vec4 n=nz(vW*.012),m=nz(vW*.06);vec3 ic=mix(vec3(.34,.44,.50),vec3(.70,.76,.80),n.r*.6+smoothstep(.12,.0,m.b)*.5);vec3 ci=ic*(uSunCol.rgb*sh*max(L.y,0.)/PI+uAmb.rgb*1.2)+envAt(R,.25,0.)*F*.8;c=mix(c,ci,uIce);al=mix(al,1.,uIce);}
 if(uMisc.x>0.)c=mix(c,c*vec3(.7,.8,1.3),uMisc.x*.6);vec3 q=applyFog(c/max(al,.02),vP);o=vec4(q*al,al);}`;
export class Water {
  private p = new Program('water', VS, FS);
  private rip = new Float32Array(32);
  private k = 0;
  private bath: [number, number, number, number];
  ice = 0;
  constructor(world: World) {
    this.bath = world.birdbath;
    this.rip.fill(-99);
    for (let i = 0; i < 8; i++) this.rip[i * 4 + 3] = 0;
  }
  ripple(x: number, z: number, t: number, s = 1) {
    this.rip.set([x, z, t % 3600, s], (this.k++ % 8) * 4);
  }
  draw(cam: Camera, u: Record<string, UniVal>) {
    const a = cam.seesWorld(POND.x, POND.level, POND.z, POND.r * 1.3);
    const b =
      cam.seesWorld(this.bath[0], this.bath[1], this.bath[2], 30) &&
      Math.hypot(cam.pos.x - this.bath[0], cam.pos.z - this.bath[2]) < 700;
    if (!a && !b) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    this.p.set({ ...u, uRip: this.rip, uIce: this.ice });
    if (a) {
      this.p.set({ uDisc: [POND.x, POND.level, POND.z, POND.r * 1.24], uDeep: 1 });
      drawVerts(96 * 6 * 6);
    }
    if (b) {
      this.p.set({ uDisc: this.bath, uDeep: 0 });
      drawVerts(96 * 6 * 6);
    }
    gl.disable(gl.BLEND);
  }
}
