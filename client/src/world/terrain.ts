// Arazi: kamera çevresinde iç içe halkalar (clipmap). Halka geçişleri köşe kaydırmayla sürekli kalır.
import { drawMesh, gl, type Mesh, mesh, Program, type UniVal } from '../engine/gl.ts';
import { ENV, FOG, PBR, SHADOW } from '../engine/light.ts';
import type { Camera } from '../engine/pipeline.ts';
import { WORLD } from './common.ts';

const N = 64;
const STEP = 1.5;
const LEVELS = 7;
const VS = `layout(location=0)in vec2 aG;uniform vec4 uLv;/* köken xz, adım, - */uniform vec4 uHole;/* iç halka merkezi, yarı boyu, var mı */${WORLD}
out vec3 vP;out vec2 vW;void main(){float s=uLv.z;vec2 p=uLv.xy+aG*s,d=abs(p-uCam.xz)/(s*${N / 2}.);float a=smoothstep(.70,.93,max(d.x,d.y));vec2 odd=mod(round(p/s),2.);p-=odd*s*a;
 float h=groundAt(p).x;if(uHole.w>0.&&max(abs(p.x-uHole.x),abs(p.y-uHole.y))<uHole.z-s*1.02)h-=6.+s*2.;vW=p;vP=vec3(p.x-uCam.x,h-uCam.y,p.y-uCam.z);gl_Position=uVP*vec4(vP,1.);}`;
const FS = `in vec3 vP;in vec2 vW;out vec4 o;${WORLD}${SHADOW}${FOG}${PBR}${ENV}
void main(){vec2 w=vW;float dist=length(vP),near=1.-smoothstep(14.,90.,dist);vec3 g=texture(uHeight,(w+2048.)/4096.).xyw;vec4 T=texture(uHeight,(w+2048.)/4096.);vec3 N=vec3(T.z,sqrt(max(1.-dot(T.zw,T.zw),0.)),T.w);vec4 B=texture(uBiome,(w+2048.)/4096.);
 vec4 a=nz(w*.0137),b=nz(w*.061+a.rg*.05),c=nz(w*.27);float under=step(vP.y+uCam.y,23.6);
 // toprak: kuru kabuk, küçük taneler, nemli çukurlar
 vec3 soil=mix(vec3(.048,.031,.017),vec3(.135,.092,.050),b.r*.8+c.a*.35-.1);soil=mix(soil,vec3(.17,.14,.10),smoothstep(.55,.9,c.b)*smoothstep(.5,.8,b.g)*.5);
 vec3 litter=mix(vec3(.052,.030,.014),vec3(.150,.082,.030),c.r*.7+b.g*.5-.15);litter=mix(litter,vec3(.030,.052,.012),smoothstep(.55,.75,a.g+b.r*.3-.12)*.8);
 vec3 sand=mix(vec3(.15,.115,.070),vec3(.29,.235,.150),c.r*.6+c.a*.5);sand=mix(sand,vec3(.055,.052,.028),under*.7);
 vec3 thatch=mix(soil*.8,meadow(w)*.55,.42+.3*b.r);vec4 tf=nz(w*.105),tg=nz(w*.031+.5);vec3 field=meadow(w)*(.30+.34*tf.r+.22*tg.g)*(.78+.44*nz(w*.9).a);field=mix(field,field*vec3(1.35,1.1,.9),smoothstep(.55,.8,tg.r)*.5)*mix(vec3(.47,.44,.95),vec3(.86,.68,1.05),smoothstep(150.,750.,dist));
 vec3 al=mix(field,thatch,near*.85);al=mix(al,soil,smoothstep(.12,.7,B.g+(b.r-.5)*.5));al=mix(al,litter,smoothstep(.15,.75,B.b+(b.g-.5)*.5));al=mix(al,sand,smoothstep(.2,.7,B.a+(b.r-.5)*.4));
 float bump=mix(.9,.25,smoothstep(20.,240.,dist));vec4 e=nz(w*.27+vec2(.004,0.)),f=nz(w*.27+vec2(0.,.004));vec3 dn=vec3((c.r-e.r)+(c.a-e.a)*.7,0.,(c.r-f.r)+(c.a-f.a)*.7)*bump*2.2;N=normalize(N+dn);
 float snow=uSea.z*smoothstep(.35,.62,b.r*.4+c.r*.25+N.y*.55);al=mix(al,vec3(.72,.77,.84),snow);float wet=max(uSea.w*(1.-snow),B.a*.8*(1.-under));al*=1.-.42*wet;float ro=mix(.95,.34,wet*smoothstep(.45,.75,b.g));
 float occ=mix(1.,.42,near*B.r*(1.-uSea.z*.7))*(.75+.4*c.r);vec3 V=-vP/dist,L=uSunDir.xyz;float sh=sunShadow(vP,vec3(0.,1.,0.)),nl=max(dot(N,L),0.);
 vec3 col=al*(uSunCol.rgb*nl*sh/PI*mix(1.,.55,near*B.r)+envAt(N,1.,0.)*occ);if(wet>.02||snow>.02){vec2 d=dfg(N,V,ro);col+=(envAt(reflect(-V,N),ro,0.)*occ*(.04*d.x+d.y)+uSunCol.rgb*sh*nl*ggx(L,V,N,ro))*max(wet,snow*.35);}
 if(snow>.1){vec3 q=normalize(vec3(nz(w*1.7).a,nz(w*1.7+.37).a,nz(w*1.7+.71).a)*2.-1.);col+=uSunCol.rgb*sh*pow(max(dot(reflect(-V,q),L),0.),60.)*.7*snow*near;}
 float k=under*smoothstep(24.,4.,vP.y+uCam.y);col*=mix(vec3(1.),vec3(.35,.55,.42),k);o=vec4(applyFog(col,vP),1.);}`;

export class Terrain {
  private p = new Program('terrain', VS, FS);
  private m: Mesh;
  constructor() {
    const v: number[] = [];
    const ix: number[] = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) v.push(i - N / 2, j - N / 2);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        const b = a + 1;
        const c = a + N + 1;
        const d = c + 1;
        if ((i + j) & 1) ix.push(a, c, b, b, c, d);
        else ix.push(a, c, d, a, d, b);
      }
    this.m = mesh({ 0: { data: new Float32Array(v), size: 2 } }, ix);
  }
  draw(cam: Camera, u: Record<string, UniVal>) {
    this.p.set(u);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    let hx = 0;
    let hz = 0;
    let hs = 0;
    const alt = Math.max(0, cam.pos.y - 160);
    const first = alt > 220 ? 2 : alt > 60 ? 1 : 0;
    for (let l = first; l < LEVELS; l++) {
      const s = STEP * 2 ** l;
      const ox = Math.round(cam.pos.x / (2 * s)) * 2 * s;
      const oz = Math.round(cam.pos.z / (2 * s)) * 2 * s;
      this.p.set({ uLv: [ox, oz, s, 0], uHole: [hx, hz, hs, l > first ? 1 : 0] });
      drawMesh(this.m);
      hx = ox;
      hz = oz;
      hs = (N / 2) * s;
    }
    gl.disable(gl.CULL_FACE);
  }
}
