// Arı shader'ları. GOLDEN tanımı, orijinal sahnenin gölge ve ortam yolunu aynen kullanır.

import { FOG, PBR, SHADOW } from '../engine/light.ts';
import { ATLAS } from '../engine/pmrem.ts';
import { ROW } from './rig.ts';

const P = ROW.params;
export const SKIN = `
uniform sampler2D uBees;
vec4 bt(int x,int row){return texelFetch(uBees,ivec2(x,row),0);}
void boneAt(int row,uvec4 sk,out vec4 a,out vec4 b,out vec4 c){int i=int(sk.x)*3;a=bt(i,row);b=bt(i+1,row);c=bt(i+2,row);
 if(sk.z>0u){int j=int(sk.y)*3;float w=float(sk.z)/255.;a=mix(a,bt(j,row),w);b=mix(b,bt(j+1,row),w);c=mix(c,bt(j+2,row),w);}}
vec3 xp(vec4 a,vec4 b,vec4 c,vec3 p){vec4 q=vec4(p,1.);return vec3(dot(a,q),dot(b,q),dot(c,q));}
vec3 xn(vec4 a,vec4 b,vec4 c,vec3 n){return vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n));}
#define P_BODY ${P}
#define P_AIR ${P + 1}
#define P_DUST ${P + 2}
#define P_TINT ${P + 3}
#define P_WING ${P + 4}
#define P_WING2 ${P + 5}
#define P_BASKET ${P + 6}
#define P_MISC ${P + 7}
#define P_EXT ${P + 8}
`;

const GOLDEN_SHADOW_V = `out vec4 vG;void putShadow(vec3 w,vec3 n){vG=uShadow[0]*vec4(w+normalize(n)*.02,1.);}`;
const GOLDEN_SHADOW_F = `uniform sampler2D uGolden;in vec4 vG;
float gk(vec2 q,float z){return step(z,texture(uGolden,q).r);}
float shadowAt(vec3 p,vec3 n){vec3 s=vG.xyz/vG.w;s.z-=.002;if(s.x<0.||s.x>1.||s.y<0.||s.y>1.||s.z>1.)return 1.;
 float d=1./2048.;vec2 q=s.xy,f=fract(q*2048.+.5);q-=f*d;float t=0.;
 #define G(a,b) gk(q+vec2(a,b)*d,s.z)
 t=G(0.,0.)+G(1.,0.)+G(0.,1.)+G(1.,1.)+mix(G(-1.,0.),G(2.,0.),f.x)+mix(G(-1.,1.),G(2.,1.),f.x)+mix(G(0.,-1.),G(0.,2.),f.y)+mix(G(1.,-1.),G(1.,2.),f.y)+mix(mix(G(-1.,-1.),G(2.,-1.),f.x),mix(G(-1.,2.),G(2.,2.),f.x),f.y);
 return t/9.;}`;
const GAME_F = `${SHADOW + FOG}\nflat in float vIn;float shadowAt(vec3 p,vec3 n){return vIn>.5?0.:sunShadow(p,n);}`;

export const BODY_V =
  SKIN +
  `
layout(location=0)in vec3 aPos;layout(location=1)in vec3 aNrm;layout(location=2)in vec2 aUv;layout(location=3)in vec3 aCol;layout(location=4)in uvec4 aSkin;layout(location=7)in int iRow;
out vec3 vP,vN,vC,vL;out vec2 vU;flat out int vM;flat out int vRow;
#ifdef GOLDEN
${GOLDEN_SHADOW_V}
#else
flat out float vIn;
#endif
void main(){vec4 a,b,c;boneAt(iRow,aSkin,a,b,c);vec3 q=aPos;
#ifndef GOLDEN
 vec4 ms=bt(P_MISC,iRow);if(aSkin.x>=2u&&aSkin.x<=7u){float k=ms.x*smoothstep(.62,1.1,aPos.x)*smoothstep(2.7,1.7,aPos.x);q+=aNrm*k*.13;}
 vIn=bt(P_AIR,iRow).w;
#endif
 vec3 w=xp(a,b,c,q);vP=w;vN=xn(a,b,c,aNrm);vC=aCol;vU=aUv;vL=aPos;vM=int(aSkin.w);vRow=iRow;gl_Position=uVP*vec4(w,1.);
#ifdef GOLDEN
 putShadow(w,vN);
#endif
}`;

export const BODY_F =
  SKIN +
  PBR +
  ATLAS +
  `
uniform vec4 uMat[12];uniform vec2 uBump[12];uniform sampler2DArray uBumpTex;uniform sampler2D uEnv,uEnvHive;uniform int uDouble,uPollenMat;uniform vec4 uFur;/* rgb ortalama kürk rengi, a uzak LOD'da boyama oranı */
in vec3 vP,vN,vC,vL;in vec2 vU;flat in int vM;flat in int vRow;layout(location=0)out vec4 o;
#ifdef GOLDEN
${GOLDEN_SHADOW_F}
#define ENVK 1.
vec3 envS(vec3 d,float r){return envRead(uEnv,d,r);}
#else
${GAME_F}
vec3 envS(vec3 d,float r){return vIn>.5?envRead(uEnvHive,d,r)*uEnvK.y:envRead(uEnv,d,r)*uEnvK.x;}
float hv(vec3 p){return fract(sin(dot(floor(p),vec3(127.1,311.7,74.7)))*43758.5453);}
#endif
vec3 refl(vec3 V,vec3 N,float r){vec3 R=normalize(mix(reflect(-V,N),N,r*r));return envS(R,r)*uMat[vM].w;}
void main(){float face=gl_FrontFacing?1.:-1.;vec3 N=normalize(vN);if(uDouble==1)N*=face;vec3 N0=N;vec4 M=uMat[vM];vec2 B=uBump[vM];vec3 alb=vC;float rough=M.x,coat=M.y,coatR=M.z;
#ifndef GOLDEN
 vec4 pb=bt(P_BODY,vRow),pt=bt(P_TINT,vRow),pd=bt(P_DUST,vRow),pk=bt(P_BASKET,vRow),pm=bt(P_MISC,vRow),pe=bt(P_EXT,vRow);float blood=0.;
 if(vM==uPollenMat){alb=mix(alb,pk.yzw*(.30+1.0*vC.r),pk.x);}else{
  if(uFur.a>0.&&(vM==0||vM==3)){float fk=uFur.a*(.55+.75*hv(vL*31.));alb=mix(alb,uFur.rgb*(1.-.5*pb.z),fk*(vM==0?1.:.6));rough=mix(rough,.9,fk);coat*=1.-fk;}
  alb*=pt.rgb;alb=mix(alb,alb*.55+vec3(.004,.002,.001),pb.z*.6);
  float dn=smoothstep(.55,.9,hv(vL*46.)+pd.w*.55-.25*step(.0,-pd.w+.01));alb=mix(alb,pd.rgb*.75,dn*pd.w*.8);rough=mix(rough,.95,dn*pd.w);
  if(pe.x>.02&&vM!=uPollenMat){/* yaralar: kabukta çatlak, çevresinde kehribar kan */vec3 h3=vL*vec3(5.2,7.,7.)+pm.z*3.7;float w1=sin(h3.x+1.7*sin(h3.y*1.3))*sin(h3.y+1.3*sin(h3.z*1.1))*sin(h3.z+1.9*sin(h3.x*.9))+.22*hv(vL*37.),cut=1.02-pe.x*.62;float gash=smoothstep(cut,cut+.05,w1);blood=smoothstep(cut-.22,cut-.02,w1)*(1.-gash*.6);alb=mix(alb,vec3(.30,.115,.012),blood*.8);alb=mix(alb,vec3(.03,.008,.004),gash);rough=mix(rough,.12,blood);coat=max(coat,blood);}}
 rough=mix(rough,.16,pb.w*.7);coat=mix(coat,1.,pb.w*.8);
#endif
#ifndef NOBUMP
 if(B.x>0.){vec2 dx=dFdx(vU),dy=dFdy(vU);float h=B.x*texture(uBumpTex,vec3(vU,B.y)).x;vec2 e=vec2(B.x*texture(uBumpTex,vec3(vU+dx,B.y)).x-h,B.x*texture(uBumpTex,vec3(vU+dy,B.y)).x-h);
  vec3 sx=normalize(dFdx(vP)),sy=normalize(dFdy(vP)),r1=cross(sy,N),r2=cross(N,sx);float d=dot(sx,r1)*face;N=normalize(abs(d)*N-sign(d)*(e.x*r1+e.y*r2));}
#endif
 vec3 nv0=mat3(uView)*N0,dn=max(abs(dFdx(nv0)),abs(dFdy(nv0)));float gp=max(max(dn.x,dn.y),dn.z),r=min(max(rough,.0525)+gp,1.),rc=min(max(coatR,.0525)+gp,1.);
 vec3 V=-normalize(vP),dif=vec3(0.),spc=vec3(0.),cl=vec3(0.);float g=shadowAt(vP,N0);
 for(int i=0;i<2;i++){vec3 L=i==0?uSunDir.xyz:uRimDir.xyz,c=i==0?uSunCol.rgb*g:uRimCol.rgb,e=sat(dot(N,L))*c;
#ifndef GOLDEN
  if(i==1)e*=vIn>.5?uMisc.z:1.;
#endif
  dif+=e*alb/PI;spc+=e*ggx(L,V,N,r);if(coat>0.)cl+=sat(dot(N0,L))*c*ggx(L,V,N0,rc);}
 vec3 isi=envS(N,1.)*M.w;vec2 f=dfg(N,V,r);float tek=.04*f.x+f.y,Em=1.-(f.x+f.y),Fo=.04+.96*.047619,cok=tek*Fo/(1.-Em*Fo)*Em;
 spc+=refl(V,N,r)*tek+cok*isi;dif+=alb*(1.-(tek+cok))*isi;vec3 c=dif+spc;
 if(coat>0.){vec2 k=dfg(N0,V,rc);cl+=refl(V,N0,rc)*(.04*k.x+k.y);c=c*(1.-coat*fresnel(sat(dot(N0,V))))+cl*coat;}
#ifndef GOLDEN
 c+=pt.w*mix(vec3(1.7,.30,.10),vec3(2.2,1.5,.95),sat(pt.w-.55))*(.35+.65*pow(1.-sat(dot(N,V)),2.));if(pe.y>0.){float rk=pow(1.-sat(dot(N0,V)),2.2);c+=pe.y*mix(vec3(2.6,.20,.05),vec3(1.9,1.05,.20),pe.z)*(rk+.05)/max(uEnvK.z,.2);}c+=pm.y*vec3(1.5,.42,.06)*(.2+.8*pow(1.-sat(dot(N,V)),1.5));
 if(vIn<.5)c=fogOnly(c,vP);
#endif
 o=vec4(c,1.);}`;

export const HAIR_V =
  SKIN +
  `
layout(location=0)in vec3 aT;layout(location=1)in vec3 iP;layout(location=2)in vec3 iN;layout(location=3)in vec3 iD;layout(location=4)in vec3 iB;layout(location=5)in vec3 iC;layout(location=6)in vec4 iS;layout(location=8)in uvec4 iSkin;
uniform int uRow;uniform float uHairW;
out vec3 vT,vN,vC,vP;out float vH,vR;
#ifdef GOLDEN
${GOLDEN_SHADOW_V}
#else
flat out float vIn;
#endif
void main(){vec4 a,b0,c;boneAt(uRow,iSkin,a,b0,c);float t=aT.x,L=iS.x,wd=iS.y;vec3 b=iB*iS.z,P0=iP,D=iD,C=iC;
 b+=.05*vec3(sin(iS.w*40.),cos(iS.w*60.),0.)*step(.12,L);
#ifndef GOLDEN
 vec4 pb=bt(P_BODY,uRow),air=bt(P_AIR,uRow),dust=bt(P_DUST,uRow),tint=bt(P_TINT,uRow),ms=bt(P_MISC,uRow);vIn=air.w;
 if(iSkin.x>=2u&&iSkin.x<=7u)P0+=iN*ms.x*smoothstep(.62,1.1,iP.x)*smoothstep(2.7,1.7,iP.x)*.13;
 float id=fract(iS.w*71.3+iP.x*13.7),top=iSkin.x==0u?smoothstep(-.1,.45,iP.y):.45;L*=step(pb.z*(.35+.6*top),id)*pb.y;
 float aw=length(air.xyz);b+=air.xyz*(.55+.3*sin(uCam.w*(31.+iS.w*17.)+iS.w*90.)*min(aw,1.))*(1.-.5*pb.w);
 b=mix(b,vec3(b.x*.3,-.75,b.z*.3)+.45*sin(floor(iP*7.)*4.),pb.w*.8);L*=1.-.25*pb.w;wd*=1.+.6*pb.w;
 C=mix(C*tint.rgb,C*tint.rgb*.35,pb.w*.7);C=mix(C,dust.rgb,dust.w*smoothstep(.35,1.,t)*step(id*.8,dust.w)*.85);C=mix(C,vec3(dot(C,vec3(.3,.5,.2)))*vec3(.75,.7,.62),pb.z*.45);
#endif
 vec3 p=P0+D*L*t+b*L*t*t,T=normalize(D+2.*b*t),w=xp(a,b0,c,p);
 vT=normalize(xn(a,b0,c,T));vN=normalize(xn(a,b0,c,iN));vec3 V=-normalize(w);vP=w;float sc=length(a.xyz);
 vec3 sd=normalize(cross(vT,V));vec3 q=w+sd*aT.y*wd*uHairW*sc*(1.-.85*t*t);if(L<=0.)q=vec3(0.);
 vH=t;vR=iS.w;vC=C;gl_Position=uVP*vec4(q,1.);
#ifdef GOLDEN
 putShadow(w,vN);
#endif
}`;

export const HAIR_F = `in vec3 vT,vN,vC,vP;in float vH,vR;out vec4 o;
#ifdef GOLDEN
${GOLDEN_SHADOW_F}
#define HL vec3(.10,.11,.05)
#define HH vec3(.50,.55,.58)
#else
${GAME_F}
#define HL (vIn>.5?uAmb.rgb*.35:uAmb.rgb*.42)
#define HH (vIn>.5?uAmb.rgb*1.1:mix(uAmb.rgb,uFogCol.rgb,.35)*1.25)
#endif
void main(){vec3 T=normalize(vT),N=normalize(vN),V=-normalize(vP);
 float ao=mix(.07,1.,smoothstep(0.,.85,vH)),sh=mix(.35,1.,shadowAt(vP,N));
 float hemi=.5+.5*dot(normalize(N+T*.4),vec3(0.,1.,0.));vec3 c=vC*mix(HL,HH,hemi)*ao;
 for(int i=0;i<2;i++){vec3 L=i==0?uSunDir.xyz:uRimDir.xyz,lc=(i==0?uSunCol.rgb:uRimCol.rgb)/3.14159;
#ifndef GOLDEN
  if(i==0&&vIn>.5)lc*=0.;if(i==1&&vIn>.5)lc*=uMisc.z;
#endif
  float tl=dot(T,L),d=sqrt(max(0.,1.-tl*tl)),wr=clamp((dot(N,L)+.45)/1.45,0.,1.);
  vec3 h=normalize(L+V);float th=dot(T,h),s=pow(max(0.,1.-th*th),60.),s2=pow(max(0.,1.-th*th),14.),m=i==0?sh:1.;
  c+=lc*m*ao*(vC*d*wr*1.35+wr*(s*.22+vC*s2*.35));
  float bk=pow(max(0.,dot(-V,L)*.5+.5),3.)*smoothstep(.25,1.,vH)*pow(1.-abs(dot(N,V)),1.5);
#ifndef GOLDEN
  bk*=i==0?sh:1.;
#endif
  c+=lc*vC*bk*2.2;}
 c*=.72+.56*vR;
#ifndef GOLDEN
 if(vIn<.5)c=fogOnly(c,vP);
#endif
 o=vec4(c,1.);}`;

export const WING_V =
  SKIN +
  `
layout(location=2)in vec2 aUv;layout(location=7)in ivec4 iW;/* satır, kanat (0..3), alt örnek, örnek sayısı */
uniform vec3 uWingPos[4];uniform float uJit;uniform vec3 uWingK;/* boy, en, katlanınca en */
out vec2 vU;out vec3 vN,vP;out float vA;flat out int vHind;flat out float vWear;
#ifndef GOLDEN
flat out float vIn;
#endif
float S,Hi,Fold,Amp,Tilt,Ph;
vec3 wpos(vec2 u){float sp=u.x,ch=u.y,ph=Ph-sp*sp*.42-ch*sp*.35;
 float L=mix(2.0,1.42,Hi),Cw=mix(.74,.58,Hi);
#ifndef GOLDEN
 L*=uWingK.x;Cw*=mix(uWingK.y,uWingK.z,Fold);
#endif
 float x=(ch-mix(.33,.32,Hi))*Cw,z=sp*L;
 float cam=.05*sin(3.14159*ch)*sp+.012*sin(ch*26.)*(1.-sp)*sp*3.,y=cam;
 float pit=.18+.62*cos(ph)*(.35+.65*sp),sw=mix(.40,.66,Hi)+.20*cos(ph),fl=.52+.70*sin(ph);
#ifndef GOLDEN
 pit=(.18+Tilt*.5)+(pit-.18)*mix(.6,1.,Amp);sw+=Tilt*.25;fl=.52+(fl-.52)*Amp;
 pit=mix(pit,mix(.10,-.06,Hi)+.05*sin(sp*3.)*(1.-Hi),Fold);sw=mix(sw,mix(1.27,1.36,Hi),Fold);fl=mix(fl,mix(.17,.10,Hi)-.05*sp,Fold);
#endif
 float c=cos(pit),s=sin(pit);vec3 p=vec3(x*c+y*s,-x*s+y*c,z);c=cos(sw);s=sin(sw);p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);
 c=cos(fl);s=sin(fl);p=vec3(p.x,p.y*c+p.z*s,-p.y*s+p.z*c);p.z*=S;return p;}
void main(){int row=iW.x;vec4 a=bt(0,row),b=bt(1,row),c=bt(2,row),w=bt(P_WING,row);vec3 o0=uWingPos[iW.y];Hi=(iW.y&1)==0?1.:0.;S=iW.y<2?-1.:1.;
 float k=(float(iW.z)+.5+uJit)/float(iW.w)-.5;Ph=w.x+w.y*k-Hi*.18;Fold=w.z;Amp=w.w;Tilt=0.;vWear=0.;
#ifndef GOLDEN
 vec4 w2=bt(P_WING2,row);Amp*=S>0.?w2.x:w2.y;Tilt=w2.z;vWear=w2.w;vIn=bt(P_AIR,row).w;float see=bt(P_MISC,row).w;
#else
 float see=1.;
#endif
 vU=aUv;vec3 p=wpos(aUv);float e=.004;vec3 da=wpos(aUv+vec2(e,0.))-p,db=wpos(aUv+vec2(0.,e))-p;
 vN=normalize(xn(a,b,c,cross(da,db)));vP=xp(a,b,c,p+o0);vA=see/float(iW.w);vHind=int(Hi);gl_Position=uVP*vec4(vP,1.);}`;

export const WING_F = `uniform sampler2DArray uWing;in vec2 vU;in vec3 vN,vP;in float vA;flat in int vHind;flat in float vWear;out vec4 o;
#ifdef GOLDEN
vec3 env(vec3 d){vec3 c=mix(vec3(.10,.13,.045),vec3(.42,.47,.30),smoothstep(-.5,.35,d.y));return mix(c,vec3(.9,1.02,1.12),smoothstep(.2,.9,d.y));}
#define SUNK 1.
#define RIMK 1.
#else
${ATLAS}
${SHADOW}
${FOG}
flat in float vIn;uniform sampler2D uEnv,uEnvHive;uniform vec3 uWingTint;
vec3 env(vec3 d){return vIn>.5?envRead(uEnvHive,d,.45)*uEnvK.y:envRead(uEnv,d,.45)*uEnvK.x;}
#define SUNK (vIn>.5?0.:sunShadow(vP,vec3(0.))*min(uSunCol.g*.22,1.3))
#define RIMK (vIn>.5?.35:min(uRimCol.g*.3,1.))
#endif
void main(){vec3 t=texture(uWing,vec3(vU,float(vHind))).rgb;float mem=smoothstep(.4,.6,t.b);if(mem+t.r<.02)discard;
#ifndef GOLDEN
 if(vWear>0.){float n=.5+.5*sin(vU.y*37.+sin(vU.y*91.)*1.7+float(vHind)*2.);if(vU.x>1.02-vWear*(.10+.26*n)-.05*vWear*sin(vU.y*210.))discard;}
#endif
 vec3 N=normalize(vN),V=-normalize(vP);if(dot(N,V)<0.)N=-N;N=normalize(N+(vec3(t.g,fract(t.g*7.),t.g)-.5)*.10);
 float nv=max(dot(N,V),0.02),F=.04+.96*pow(1.-nv,5.);vec3 R=reflect(-V,N);
 float th=(.55+.9*t.g+.35*vU.y)*sqrt(1.-(1.-nv*nv)/2.4);vec3 ir=.5+.5*cos(6.2831*(th*vec3(1.55,1.85,2.25)*1.7+vec3(.5)));
 vec3 sp=env(R)*(F*1.3+.10)*mix(vec3(1.),ir*1.7,.55);
 sp+=vec3(1.,.95,.85)*2.4*SUNK*pow(max(dot(R,uSunDir.xyz),0.),45.)*mix(vec3(1.),ir*1.6,.5);
 sp+=vec3(1.,.82,.52)*2.4*RIMK*pow(max(dot(R,uRimDir.xyz),0.),30.)*mix(vec3(1.),ir*1.6,.4);
 float trans=pow(max(dot(-V,uRimDir.xyz),0.),2.);float am=(.17+.11*t.g+.25*F)*mem;vec3 mc=vec3(.50,.40,.24)*(.55+trans*1.6);
 float va=clamp(t.r*1.6,0.,1.)*.95;vec3 vc=vec3(.045,.018,.006)+vec3(.26,.10,.025)*(.08+trans*.4);
#ifndef GOLDEN
 vec3 lit=vIn>.5?uAmb.rgb*1.4:(uAmb.rgb*1.1+uSunCol.rgb*.12);mc*=uWingTint*lit;vc*=lit;am=mix(am,min(am*2.2,.8)*mem,uWingTint.r>1.01?.5:0.);
#endif
 vec3 c=mc*am+sp*mem;float a=am;c=c*(1.-va)+(vc+sp*.35)*va;a=a*(1.-va)+va;
#ifndef GOLDEN
 if(vIn<.5)c=fogOnly(c,vP);
#endif
 o=vec4(c,a)*vA;}`;

/** Gölge geçişi: yalnız gövde. */
export const DEPTH_V =
  SKIN +
  `layout(location=0)in vec3 aPos;layout(location=4)in uvec4 aSkin;layout(location=7)in int iRow;uniform mat4 uLight;void main(){vec4 a,b,c;boneAt(iRow,aSkin,a,b,c);gl_Position=uLight*vec4(xp(a,b,c,aPos),1.);}`;
export const DEPTH_F = `void main(){}`;

// ---- açılış sahnesi arka planı ve son birleştirme (orijinal) ----
export const MEADOW_F = `in vec2 u;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float g(vec2 p,vec2 c,vec2 r){p=(p-c)/r;return exp(-dot(p,p));}
void main(){vec2 p=vec2(u.x*1.7778,u.y);
 vec3 c=mix(vec3(.016,.030,.010),vec3(.040,.066,.020),smoothstep(0.,1.,u.y));
 c+=vec3(.42,.36,.085)*g(p,vec2(1.52,.86),vec2(.62,.50))*.85;c+=vec3(.16,.20,.040)*g(p,vec2(1.05,.55),vec2(.55,.55))*.42;c+=vec3(.05,.085,.022)*g(p,vec2(.25,1.0),vec2(.65,.35))*.7;
 c*=.72+.56*n(p*1.7+3.)*.6+.28*n(p*3.1);
 for(int i=0;i<7;i++){float f=float(i);float x0=.95+f*.135+.05*h(vec2(f,2.));float x=x0+(u.y-.0)*(h(vec2(f,5.))-.5)*.5;float w=.018+.03*h(vec2(f,9.));float e=smoothstep(w+.05,w-.02,abs(p.x-x))*smoothstep(.75*h(vec2(f,1.))+.45,.0,u.y);c=mix(c,vec3(.075,.115,.024)*(.6+h(vec2(f,3.))),e*.42);}
 for(int i=0;i<26;i++){float f=float(i);vec2 q=vec2(.72+1.1*h(vec2(f,11.)),.30+.75*h(vec2(f,17.)));float r=.028+.052*h(vec2(f,23.));float d=length(p-q);
  float k=smoothstep(r,r-.013,d)*(.72+.28*smoothstep(r*.55,r,d));float fade=smoothstep(.70,1.35,q.x)*(.25+.75*h(vec2(f,29.)));c+=mix(vec3(.30,.26,.06),vec3(.14,.22,.05),h(vec2(f,31.)))*k*fade*.42;}
 c=mix(c,vec3(.36,.20,.022),.75*g(p,vec2(1.60,.03),vec2(.17,.085)));c=mix(c,vec3(.50,.32,.045),.7*g(p,vec2(1.36,-.02),vec2(.12,.07)));c+=vec3(.20,.11,.015)*g(p,vec2(1.74,.17),vec2(.08,.05));
 c*=.62*mix(.95,1.,smoothstep(.0,.55,u.x));c=mix(vec3(dot(c,vec3(.25,.65,.1))),c,.88);vec2 v=(u-vec2(.62,.55))*vec2(1.0,.95);c*=1.-.75*dot(v,v);o=vec4(c,1.);}`;
export const TONE = `vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float grain(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}`;
export const FINAL_F = `in vec2 u;out vec4 o;uniform sampler2D a,b;${TONE}
void main(){vec4 s=texture(a,u);vec3 c=s.rgb+texture(b,u).rgb*(1.-clamp(s.a,0.,1.));c=srgb(aces(c*1.05));c+=(grain(gl_FragCoord.xy)-.5)/200.;o=vec4(c,1.);}`;
export const ACCUM_F = `in vec2 u;out vec4 o;uniform sampler2D t;uniform float k;void main(){vec4 c=texture(t,u);c.rgb=min(c.rgb,vec3(7.));o=c*k;}`;
/** Orijinal sahnenin çevre ışığı. */
export const STUDIO_SKY = `vec3 sky(vec3 d){vec3 c=mix(vec3(.10,.13,.045),vec3(.42,.47,.30),smoothstep(-.5,.35,d.y));c=mix(c,vec3(.85,1.0,1.12),smoothstep(.25,.9,d.y));
 float k=max(dot(d,normalize(vec3(.55,.62,-.55))),0.);c+=vec3(1.,.80,.48)*(smoothstep(.90,.97,k)*16.+pow(k,6.)*1.2);
 float q=max(dot(d,normalize(vec3(-.55,.62,.62))),0.);c+=vec3(1.,.96,.88)*smoothstep(.91,.965,q)*6.;c*=.8+.4*smoothstep(-.3,.6,sin(d.x*9.)*sin(d.z*8.+1.)*sin(d.y*7.));return c;}`;
