// Havadaki küçük şeyler: polen, toz, karahindiba tohumu, yağmur, kar, düşen yaprak, ateşböceği. Hepsi GPU'da canlanır.
import { Program, drawVerts, gl, type UniVal } from '../engine/gl.ts';
import { FOG, SHADOW } from '../engine/light.ts';
import { WIND, WORLD } from './common.ts';
import { ATLAS_CELL } from './foliage.ts';
import type { Quality } from '../engine/quality.ts';

const VS = `uniform float uKind,uBox,uAmt,uCount;uniform vec3 uFlow;${WORLD}${WIND}
out vec3 vP;out vec2 vU;flat out vec4 vS;flat out float vA;
float h1(float n){return fract(sin(n*127.1+uKind*31.7)*43758.5453);}
void main(){float id=float(gl_InstanceID);vec3 r=vec3(h1(id),h1(id+.37),h1(id+.71));float t=uCam.w,sd=h1(id+.13);vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vU=c;gl_Position=vec4(2.,2.,2.,1.);vA=1.;if(h1(id+.91)>uAmt)return;
 vec3 o=r*uBox+uFlow*(.75+.5*sd);if(uKind<1.5)o+=vec3(sin(t*.7+sd*40.),sin(t*.9+sd*70.)*.7,cos(t*.6+sd*50.))*1.6;if(uKind>3.5&&uKind<4.5)o+=vec3(sin(t*1.3+sd*40.),0.,cos(t*1.1+sd*50.))*5.;if(uKind>4.5)o+=vec3(sin(t*.8+sd*40.),sin(t*1.3+sd*70.),cos(t*.7+sd*50.))*7.;
 vec3 p=mod(o-uCam.xyz,uBox)-uBox*.5;float d=length(p),e=smoothstep(.5,.36,max(abs(p.x),max(abs(p.y),abs(p.z)))/uBox);vec3 w=p+uCam.xyz;float g=groundAt(w.xz).x;vS=vec4(sd,h1(id+.53),d,0.);vec3 D=p/d,X=normalize(cross(D,vec3(0.,1.,.001))),Y=cross(X,D);float s=.05;vec3 q=p;
 if(uKind<.5){s=.012+.018*sd*sd;vA=e*smoothstep(1.8,5.,d)*smoothstep(0.,2.,w.y-g);}
 else if(uKind<1.5){s=.42+.2*sd;vA=e*smoothstep(5.,12.,d)*smoothstep(0.,2.,w.y-g);}
 else if(uKind<2.5){vec3 dir=normalize(uFlow+vec3(0.,-1e-3,0.));vec3 S=normalize(cross(dir,D));vA=e*smoothstep(2.,7.,d)*.5*step(g,w.y);q=p+S*c.x*(.02+d*.0009)+dir*c.y*2.6;vP=q;gl_Position=uVP*vec4(q,1.);return;}
 else if(uKind<3.5){s=.10+.13*sd;vA=e*smoothstep(1.5,5.,d)*step(g,w.y);}
 else if(uKind<4.5){s=3.2+1.6*sd;float a=t*(1.+sd*2.)+sd*40.;X=vec3(cos(a),sin(a*.7)*.5,sin(a));Y=normalize(cross(X,vec3(sin(a*.6),1.,cos(a*.8))));vA=e*step(g+.5,w.y);}
 else{float bl=pow(max(sin(t*(1.1+sd)+sd*60.),0.),6.);s=.9;vA=e*bl*smoothstep(1.,6.,w.y-g)*smoothstep(110.,40.,w.y-g);}
 s*=max(1.,d*.012/s*.12);q=p+X*c.x*s+Y*c.y*s;vP=q;gl_Position=uVP*vec4(q,1.);}`;
const FS = `uniform float uKind;uniform sampler2D uLeaf;in vec3 vP;in vec2 vU;flat in vec4 vS;flat in float vA;out vec4 o;${SHADOW}${FOG}${ATLAS_CELL}uniform vec4 uSea;
void main(){float r=length(vU),a=0.;vec3 c=vec3(1.);float sh=sunShadow(vP,vec3(0.));vec3 V=normalize(vP),lit=uAmb.rgb*1.3+uSunCol.rgb*sh*(.12+.75*pow(max(dot(V,uSunDir.xyz),0.),5.));
 if(uKind<.5){a=smoothstep(1.,.2,r)*.8;c=mix(vec3(1.,.82,.42),vec3(1.),vS.y)*lit;}
 else if(uKind<1.5){float an=atan(vU.y,vU.x),f=smoothstep(.16,.0,abs(fract(an*22./6.2832+vS.x)-.5)*r*.8);a=(vU.y>-.1?f*smoothstep(1.,.75,r)*.55:0.)+smoothstep(.05,.0,abs(vU.x))*step(-.9,vU.y)*step(vU.y,.05)*.7+smoothstep(.13,.06,length(vU*vec2(1.6,.7)+vec2(0.,.62)))*.9;c=lit*vec3(1.,.98,.92);}
 else if(uKind<2.5){a=smoothstep(1.,.0,abs(vU.x))*smoothstep(1.,.3,abs(vU.y))*.34;c=lit*vec3(.85,.93,1.)+.04;}
 else if(uKind<3.5){float an=atan(vU.y,vU.x);a=smoothstep(1.,.25,r*(1.+.35*abs(sin(an*3.+vS.x*6.))))*.9;c=(uAmb.rgb*1.7+uSunCol.rgb*sh*.22);}
 else if(uKind<4.5){vec4 t=texture(uLeaf,cellUv(vU*.5+.5,3.));a=smoothstep(.4,.6,t.a);c=mix(vec3(.32,.10,.014),vec3(.44,.28,.03),vS.y)*t.r*1.7*(uAmb.rgb*1.2+uSunCol.rgb*sh*.3);}
 else{float g=exp(-r*r*9.)+exp(-r*r*2.2)*.3;a=0.;o=vec4(vec3(.72,1.,.16)*g*1.9*vA*(1.-smoothstep(.85,1.,r)),0.);return;}
 a*=vA;if(a<.003)discard;c=applyFog(c,vP);o=vec4(c*a,a);}`;
export interface MoteAmounts {
  pollen: number;
  seeds: number;
  rain: number;
  snow: number;
  leaves: number;
  flies: number;
}
export class Motes {
  private p = new Program('motes', VS, FS);
  private flow = Array.from({ length: 6 }, () => [0, 0, 0]);
  private k: number;
  amt: MoteAmounts = { pollen: 0.6, seeds: 0, rain: 0, snow: 0, leaves: 0, flies: 0 };
  constructor(q: Quality) {
    this.k = q.particles;
  }
  tick(dt: number, w: ArrayLike<number>) {
    const v = [
      [3, 0.15, 3],
      [9, -1.1, 9],
      [26, -190, 26],
      [11, -11, 11],
      [15, -13, 15],
      [1, 0, 1],
    ];
    for (let i = 0; i < 6; i++) {
      const f = this.flow[i]!,
        s = v[i]!;
      f[0] = (f[0]! + w[0]! * s[0]! * dt) % 4800;
      f[1] = (f[1]! + s[1]! * dt) % 4800;
      f[2] = (f[2]! + w[2]! * s[2]! * dt) % 4800;
    }
  }
  draw(u: Record<string, UniVal>, leaf: WebGLTexture) {
    const a = this.amt,
      L: [number, number, number, number][] = [
        [0, a.pollen, 30, 420],
        [1, a.seeds, 130, 60],
        [2, a.rain, 60, 2600],
        [3, a.snow, 48, 3200],
        [4, a.leaves, 260, 220],
        [5, a.flies, 190, 130],
      ];
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.p.set({ ...u, uLeaf: leaf });
    for (const [k, amt, box, n] of L) {
      if (amt < 0.01) continue;
      const f = this.flow[k]!;
      this.p.set({ uKind: k, uAmt: amt, uBox: box, uFlow: k === 2 ? [f[0]!, f[1]!, f[2]!] : f, uCount: n });
      drawVerts(4, Math.round(n * this.k), gl.TRIANGLE_STRIP);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
