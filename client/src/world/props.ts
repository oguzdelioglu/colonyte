// Durağan cisimler: gövdeler, taşlar, kütükler, bahçe, mantarlar, eşek arısı yuvası ve kovanın iç duvarları.
// Ağlar dünya verisindeki (SDF) ölçülerden kurulur; bölümlere ayrılıp görüşe göre elenir.

import { clamp, hash, lerp, Rng, rand, smooth, TAU, vnoise } from '../../../shared/rng.ts';
import {
  GARDEN,
  HIVE,
  Hit,
  type Limb,
  limbR,
  NEST,
  oakRadius,
  POND,
  treeRadius,
  type World,
} from '../../../shared/world.ts';
import { drawMesh, gl, type Mesh, mesh, Program, type UniVal } from '../engine/gl.ts';
import { ENV, FOG, NOISE, PBR, SHADOW } from '../engine/light.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { WORLD } from './common.ts';

export const Mat = {
  oak: 0,
  pine: 1,
  plank: 2,
  stone: 3,
  clay: 4,
  soil: 5,
  paper: 6,
  stem: 7,
  cap: 8,
  lily: 9,
  fungus: 10,
  hive: 11,
  rot: 12,
  log: 13,
  petal: 14,
  limb: 15,
  gate: 16,
} as const;
const VS = `layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec3 aQ;layout(location=3)in uvec4 aM;/* malzeme, tohum, ton, iç */
out vec3 vP,vN,vQ;out float vAo;flat out int vM;flat out vec3 vS;
#ifdef DEPTH
uniform mat4 uLight;
#endif
void main(){vP=aP-uCam.xyz;vN=aN.xyz;vAo=aN.w;vQ=aQ;vM=int(aM.x);vS=vec3(aM.yzw)/255.;
#ifdef DEPTH
 gl_Position=uLight*vec4(vP,1.);gl_Position.z=max(gl_Position.z,-gl_Position.w);
#else
 gl_Position=uVP*vec4(vP,1.);
#endif
}`;
const FS = `in vec3 vP,vN,vQ;in float vAo;flat in int vM;flat in vec3 vS;out vec4 o;uniform vec3 uGate;/* giriş ağzı */${NOISE}${WORLD}${SHADOW}${FOG}${PBR}${ENV}
float H;vec3 A;float R;
void bark(vec2 q,float k,vec3 c0,vec3 c1){vec4 a=nz(q*vec2(.030,.0085)*k),b=nz(q*vec2(.085,.022)*k+a.rg*.12),c=nz(q*.31+3.);float r=1.-abs(b.r*2.-1.),fur=smoothstep(.62,.98,r);H=-(fur*1.1)+c.r*.35+b.b*.35+a.g*.3;A=mix(c1,c0,clamp(fur*1.2+(.5-c.r)*.6,0.,1.));A*=.75+.5*c.a;}
vec3 bumped(vec3 N,vec3 p,float h,float k){vec3 sx=dFdx(p),sy=dFdy(p);float hx=dFdx(h)*k,hy=dFdy(h)*k;vec3 r1=cross(sy,N),r2=cross(N,sx);float d=dot(sx,r1);vec3 g=sign(d)*(hx*r1+hy*r2);return normalize(abs(d)*N-g);}
/* Eşek arısı kütüğünün içi: gündüz yalnız ağızdan girer, derinlikle azalır; duvarlardan sıcak bir yansıma kalır. */
uniform vec4 uNest;uniform vec3 uNestAx;/* merkez + yarı boy, ağza bakan eksen */uniform vec4 uBlob[8];/* üstünde duran arılar */
vec4 nestLight(vec3 W,vec3 n){vec3 q=W-uNest.xyz,M=uNestAx*uNest.w-q;float D=length(M),dep=max(uNest.w-dot(q,uNestAx),0.);vec3 m=M/max(D,1e-3);float ff=462./(462.+D*D),wr=max(dot(n,m)*.75+.25,0.);vec3 in1=envAt(n,1.,1.);in1=mix(vec3(dot(in1,vec3(.3,.6,.1))),in1,.62)*vec3(1.04,1.,.94);
 return vec4(envAt(uNestAx,1.,0.)*ff*wr*3.4+in1*(.42+.58*exp(-dep*.018)),ff);}
/* Kovan tüneli: ağza yakın gün ışığı, derinde kovanın amber ışığı. w: gökyüzü yansımasının görünen payı */
vec4 gateLight(vec3 W,vec3 n,vec3 rf){vec3 M=vec3(uGate.xy,uGate.z-1.2)-W;float r=length(M.xy),dep=max(M.z,0.)*max(smoothstep(8.4,5.6,r),step(20.,M.z)),D=max(length(M),1e-3);vec3 m=M/D;float ff=26./(26.+D*D),wr=max(dot(n,m)*.65+.35,0.),k=smoothstep(.4,5.,dep);
 vec3 c=mix(envAt(n,1.,0.),envAt(vec3(0.,.28,.96),1.,0.)*ff*wr*2.4,k)+envAt(n,1.,1.)*smoothstep(1.5,22.,dep);return vec4(c,mix(1.,smoothstep(-.22,.12,dot(rf,m)-D/sqrt(D*D+21.)),k));}
/* güneş ışını kütüğün ağzından mı giriyor */
float mouthSun(vec3 q,vec3 ax,float hf,float r,vec3 L){float a=dot(q,ax),la=dot(L,ax),o=smoothstep(hf,hf+1.2,a);/* ağzın önü: engel yok */if(la<.02)return max(o,smoothstep(hf-1.,hf+1.,a));vec3 h=q+L*(max(hf-a,0.)/la);return max(o,smoothstep(r*1.05,r*.95,length(h-ax*dot(h,ax))));}
/* kâğıt petek: altıgen gözler, içlerinde yumurta, larva ve ipek kapaklı pupalar */
float hexD6(vec2 p){p=abs(p);return max(p.x,dot(p,vec2(.5,.8660254)));}
void brood(vec3 q,vec3 d,float R0,float up,inout vec3 A,inout float R,inout vec3 N,inout float occ,out float tr){const float K=1.02;tr=0.;vec2 h=q.xz*K,s=vec2(1.,1.7320508),p1=mod(h,s)-s*.5,p2=mod(h-s*.5,s)-s*.5,g=dot(p1,p1)<dot(p2,p2)?p1:p2,id=h-g;float e=hexD6(g),rr=length(id)/K/R0,fw=fwidth(h.x)+fwidth(h.y),rn=hash2(id*3.+vS.x*50.+7.),r2=hash2(id*5.+vS.x*31.+90.);if(rr>.90)return;
 float ring=rr+(rn-.5)*.30;int t=ring<.24?0:ring<.52?3:ring<.80?2:1;/* göbek boş, çevresi pupa, sonra larva, kenarda yumurta */
 float wall=smoothstep(.415-fw*.6,.455+fw*.6,e);vec3 rd=vec3(d.x*K,abs(d.y)*K,d.z*K);rd/=length(rd);vec2 o=g;vec3 ia=A*.5,n=vec3(0.,1.,0.);float ao=1.,ir=.9,z=0.;
 float te=1e9;vec2 wn=vec2(0.);for(int k=0;k<6;k++){float a=float(k)*1.0471976;vec2 v=vec2(cos(a),sin(a));float dn=dot(v,rd.xz);if(dn>1e-4){float tt=(.44-dot(v,o))/dn;if(tt<te){te=max(tt,0.);wn=v;}}}
 float D=t==3?.0:1.25,tf=D/max(rd.y,.05);z=min(te,tf)*rd.y;if(te<tf)n=vec3(-wn.x,.15,-wn.y);ao=mix(1.,.10,sat(z*1.05));
 if(t==3){float k=max(1.-dot(g,g)*4.6,0.);n=normalize(vec3(g.x*2.3,1.,g.y*2.3)+vec3(nz(h*.9).r-.5,0.,nz(h*.9).g-.5)*.8);ia=mix(vec3(.38,.335,.255),vec3(.60,.555,.455),k)*(.86+.24*r2);ao=.72+.28*k;tr=.10;ir=.75;}
 else if(t==2){float L=mix(.34,.62,r2),rad=mix(.33,.40,rn);vec3 c=vec3((r2-.5)*.10,L+rad*.55,(rn-.5)*.10),oc=vec3(o.x,0.,o.y)-c;float b=dot(oc,rd),q2=b*b-dot(oc,oc)+rad*rad;if(q2>0.){float tt=-b-sqrt(q2);if(tt<min(te,tf)+.02&&tt>0.){vec3 hp=oc+rd*tt;vec3 m=hp/rad;m.y=-m.y;n=normalize(m);float an=rn*6.2831853,ca=cos(an),sa=sin(an);vec2 fc=mat2(ca,sa,-sa,ca)*m.xz+vec2(0.,.14);float l=length(fc*vec2(1.,1.18)),hd=smoothstep(.50,.44,l);ia=vec3(.70,.60,.42)*(.86+.14*sin(length(m.xz)*17.));ia=mix(ia*mix(1.,.55,smoothstep(.62,.48,l)),mix(vec3(.50,.30,.13),vec3(.66,.45,.22),smoothstep(-.3,.4,fc.y)),hd);/* iki çene, alın çizgisi */vec2 mn=vec2(abs(fc.x)-.13,fc.y+.20);ia=mix(ia,vec3(.10,.035,.014),smoothstep(.115,.075,length(mn*vec2(1.35,.8)))*hd);ia*=1.-.25*hd*smoothstep(.03,.0,abs(fc.x))*step(0.,fc.y);ir=.5;ao=mix(1.,.42,sat((c.y+hp.y)*1.1));tr=.16;}}}
 else if(t==1){vec3 a=vec3(.18*(rn-.5),1.1,.0);vec2 cl=o+rd.xz*(1.1/max(rd.y,.05))-a.xz;if(length(cl*vec2(1.,.55))<.085&&te>tf-.4){ia=vec3(.84,.80,.70);ao=.45;n=vec3(0.,1.,0.);}}
 vec3 rim=mix(A*1.05,vec3(.50,.42,.31),.35)*(.86+.28*nz(h*.33).r);A=mix(ia,rim,wall);R=mix(ir,.9,wall);n=normalize(mix(n,vec3(-g.x*.8,1.,-g.y*.8),wall));n.y*=up;N=normalize(n);occ*=mix(ao,1.,wall);tr*=1.-wall;
 float far=smoothstep(.22,.7,fw);if(far>0.){vec3 mc=t==3?vec3(.47,.43,.35):t==2?vec3(.34,.28,.20):vec3(.10,.075,.05);A=mix(A,mix(mc,rim,.35),far);N=normalize(mix(N,vec3(0.,up,0.),far));occ=mix(occ,.8,far);}}
void chamber(vec3 W,vec3 n){vec4 a=tri(W*.035,n),b=tri(W*vec3(.16,.05,.16),n),c=tri(W*.4,n);A=mix(vec3(.105,.052,.020),vec3(.26,.150,.066),a.r*.5+b.r*.5);float pr=smoothstep(.52,.72,a.g+b.b*.25);A=mix(A,vec3(.105,.046,.014),pr*.7);R=mix(.78,.52,pr);H=b.r*.7+c.r*.15+pr*.35;}
void main(){vec3 W=vP+uCam.xyz,N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 N0=N;float dist=length(vP),fine=1.-smoothstep(10.,60.,dist),K=1.;H=0.;R=.85;float inn=0.,moss=0.,trans=0.,seam=0.;
 if(vM==${Mat.oak}){vec3 g=W-uGate;if(g.z>-30.&&g.z<14.&&length(g.xy)<14.6&&g.y>-6.2)discard;/* ağız çevresi ayrı ağ */bark(vQ.xy,1.,vec3(.030,.021,.014),vec3(.165,.120,.080));
  moss=smoothstep(.45,.75,nz(vQ.xy*.012+.2).g+.45*smoothstep(70.,0.,vQ.y)+.28*(-N0.z)-.12);K=1.15;}
 else if(vM==${Mat.gate}){/* dudak ve tünel: dışta gövdenin kabuğu, dudakta kapanmış düz kabuk, içeride propolis cilası */if(vQ.z>.64)discard;seam=smoothstep(.02,.5,vQ.z);vec3 g=W-uGate;float r=length(g.xy),cal=smoothstep(12.2,8.8,r+nz(vQ.xy*.09).r*1.6),deep=smoothstep(-20.,-24.,g.z),tun=max(smoothstep(8.2,5.4,r)*smoothstep(-.6,-4.5,g.z),deep);cal=max(cal,deep);bark(vQ.xy,1.,vec3(.030,.021,.014),vec3(.165,.120,.080));moss=smoothstep(.45,.75,nz(vQ.xy*.012+.2).g+.45*smoothstep(70.,0.,vQ.y)+.28*(-N0.z)-.12)*(1.-cal);
  vec4 b=tri(W*.15,N0),c=tri(W*.47,N0),e=tri(vec3(W.xy*.21,W.z*.062),N0);float rg=.5+.5*sin(r*2.7+b.g*7.);vec3 lp=mix(vec3(.085,.060,.040),vec3(.235,.176,.122),rg*.3+b.r*.7)*(.82+.32*c.r);A=mix(A,lp,cal);H=mix(H,rg*.20+b.r*.34+c.r*.10,cal);
  float dr=smoothstep(.45,.75,e.r+b.b*.25);vec3 pr=mix(vec3(.205,.118,.054),vec3(.088,.036,.012),dr)*(.78+.4*b.r);A=mix(A,pr,tun);H=mix(H,e.r*.5+b.r*.22+c.r*.06,tun);R=mix(.85,mix(.72,.54,dr),tun);if(deep>0.&&r>5.){vec3 a1=A;float h1=H,r1=R,q=smoothstep(5.2,8.4,r)*deep;chamber(W,N0);A=mix(a1,A,q);H=mix(h1,H,q);R=mix(r1,R,q);}K=1.;}
 else if(vM==${Mat.pine}){vec4 a=nz(vQ.xy*vec2(.045,.016)),c=nz(vQ.xy*.27);float cr=smoothstep(.0,.22,nz(vQ.xy*vec2(.062,.024)+a.rg*.08).b);H=cr*1.2+c.r*.3;A=mix(vec3(.045,.022,.012),mix(vec3(.21,.105,.052),vec3(.26,.15,.09),c.r),cr)*(.75+.5*c.a);moss=smoothstep(.62,.8,a.g+.35*smoothstep(50.,0.,vQ.y))*.7;K=1.2;}
 else if(vM==${Mat.limb}){vec4 c=nz(vQ.xy*vec2(.12,.03));A=mix(vec3(.05,.036,.024),vec3(.15,.112,.078),c.r);H=c.r;}
 else if(vM==${Mat.plank}){vec4 a=nz(vec2(vQ.x*.0065+vS.x*7.,vQ.y*.16+vS.x*3.)),b=nz(vec2(vQ.x*.03,vQ.y*.62+vS.x));float gr=a.r*.6+b.r*.5;H=gr*.5+b.a*.1;A=mix(vec3(.105,.082,.060),vec3(.265,.225,.175),gr);if(vS.y>.4){vec3 pt=mix(vec3(.60,.62,.58),vec3(.36,.47,.50),step(.7,vS.y));A=mix(A,pt*(.85+.2*b.r),smoothstep(.36,.46,nz(vQ.xy*vec2(.012,.03)+vS.x).g+.12));}moss=smoothstep(.7,.85,nz(W.xz*.02).g+.2*N0.y)*.5;}
 else if(vM==${Mat.stone}){vec4 a=tri(W*.021+vS.x,N0),b=tri(W*.12,N0),c=tri(W*.62,N0);A=mix(vec3(.115,.112,.105),vec3(.30,.285,.255),a.r*.6+b.r*.45);A=mix(A,vec3(.42,.40,.36),smoothstep(.7,.9,b.g)*.5);A*=.72+.5*c.a;float li=smoothstep(.70,.78,tri(W*.075+5.,N0).g);A=mix(A,mix(vec3(.38,.36,.13),vec3(.33,.37,.30),step(.5,a.b)),li*.75);H=a.r*1.4+b.r*.6+c.r*.18;R=.82;moss=smoothstep(.52,.78,a.g+N0.y*.22-.02*(W.y-vQ.y))*.9;}
 else if(vM==${Mat.clay}){vec4 a=tri(W*.03+vS.x,N0),b=tri(W*.25,N0);A=mix(vec3(.30,.115,.050),vec3(.46,.205,.105),a.r)*(.85+.3*b.r);A=mix(A,vec3(.55,.50,.42),smoothstep(.62,.85,a.g)*.35);H=b.r*.25+.25*sin(vQ.y*2.6);R=.8;}
 else if(vM==${Mat.soil}){vec4 a=tri(W*.05,N0),b=tri(W*.31,N0);A=mix(vec3(.030,.019,.010),vec3(.095,.062,.034),a.r*.4+b.r*.6);H=b.r*1.2+a.r;R=.95;}
 else if(vM==${Mat.paper}){vec4 a=nz(vQ.xz*.05);float r=length(vQ.xz),band=.5+.5*sin(r*3.4+a.r*7.+nz(vQ.xz*.21).r*2.);A=mix(vec3(.150,.104,.062),vec3(.335,.262,.176),band*.55+a.r*.45);H=band*.25+nz(vQ.xz*.6).r*.2;R=.92;}
 else if(vM==${Mat.stem}){vec4 a=nz(vQ.xy*vec2(.2,.05));A=mix(vec3(.46,.40,.31),vec3(.66,.61,.50),a.r);H=a.r*.3;R=.7;trans=.25;}
 else if(vM==${Mat.cap}){float u=N0.y,rr=length(vQ.xz),an=atan(vQ.z,vQ.x);vec4 a=nz(vQ.xz*.07+vS.x),b=nz(vQ.xz*.21+vS.x*3.),f=nz(vec2(an*2.5464791,rr*.06)+vS.x),c=nz(vQ.xz*.83);vec3 top=vS.y>.5?mix(vec3(.40,.022,.008),vec3(.56,.050,.012),a.r):mix(vec3(.20,.092,.036),vec3(.40,.24,.11),a.r*.7+f.r*.3);A=top*(.72+.34*f.r+.22*c.r);H=f.r*.22+c.r*.14;R=.36+.2*c.r;
  if(vS.y>.5){vec2 g=vQ.xz*(1.+.5*(1.-max(u,0.)))*.60+vS.x*9.;vec2 i0=floor(g);float w=0.,hh=0.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 id=i0+vec2(i,j);float r1=hash2(id*3.1+1.),r2=hash2(id*5.3+7.);if(r2<.30)continue;vec2 q=id+.5+(vec2(r1,fract(r1*57.))-.5)*.62;float rad=mix(.13,.36,fract(r2*31.)),d=length(g-q+(b.rg-.5)*.22);float k=smoothstep(rad,rad*.66,d);w=max(w,k);hh=max(hh,k*(1.25-.6*d/rad));}A=mix(A,vec3(.60,.55,.44)*(.8+.4*c.r),w);H=mix(H,hh*1.1+c.r*.2,w);R=mix(R,.85,w);}
  if(u<-.05){float gl=.5+.5*sin(an*78.);A=mix(vec3(.22,.165,.11),vec3(.60,.53,.41),gl)*(.8+.3*b.r);H=.42*gl;R=.8;}trans=.2;}
 else if(vM==${Mat.lily}){float an=atan(vQ.z,vQ.x),r=length(vQ.xz);float v=abs(sin(an*9.+vS.x*6.));A=mix(vec3(.060,.135,.030),vec3(.105,.190,.045),smoothstep(.0,.12,v)*.5+nz(vQ.xz*.05).r*.5);A=mix(A,vec3(.17,.20,.055),smoothstep(.12,.0,v)*.5);A=mix(A,vec3(.22,.09,.035),smoothstep(.86,1.,r/max(vS.z*60.,1.))*.6);R=.28;H=-smoothstep(.1,.0,v)*.15;trans=.3;if(N0.y<0.)A*=.5;}
 else if(vM==${Mat.fungus}){/* vQ.y: yüzeydeki mantar payı; gövdeye kaynaştığı yerde iki ağ aynı koyu kabuk rengine iner */if(vQ.y<(N0.y<-.35||length(W.xy-uGate.xy)>13.6?.04:.48))discard;float r=length(vQ.xz)/max(vS.z*30.,.1);float b=.5+.5*sin(r*26.+nz(vQ.xz*.05).r*5.);A=mix(vec3(.115,.060,.028),vec3(.33,.215,.115),b*.7+.3*nz(vQ.xz*.1).r);A=mix(A,vec3(.40,.325,.225),smoothstep(.84,.99,r));if(N0.y<-.1)A=vec3(.38,.31,.21);H=b*.4;R=.6;seam=smoothstep(1.02,.66,vQ.y);}
 else if(vM==${Mat.hive}){{vec3 g=W-uGate;if(g.z>-34.&&length(g.xy)<9.6)discard;}/* oda duvarında çıkış deliği */inn=smoothstep(27.,3.,W.z-uGate.z+${(62 - 36).toFixed(1)}+0.);chamber(W,N0);}
 else if(vM==${Mat.rot}){vec4 a=nz(vQ.xy*vec2(.018,.005)),b=nz(vQ.xy*vec2(.095,.016)+a.rg*.1),c=tri(W*.17,N0);float cr=smoothstep(.40,.62,b.r);A=mix(vec3(.120,.072,.038),vec3(.320,.205,.112),cr*.55+a.g*.45)*(.72+.5*c.r);A=mix(A,vec3(.36,.30,.20),smoothstep(.68,.84,c.g+a.b*.12)*.32);H=cr*.9+c.r*.4;R=.9;K=.85;}
 else if(vM==${Mat.log}){bark(vQ.xy,1.5,vec3(.036,.026,.018),vec3(.17,.135,.100));{vec4 mg=nz(vQ.xy*.017+vS.x),mh=nz(vQ.xy*.09);moss=smoothstep(.62,.84,mg.g*.75+N0.y*.24+mh.r*.22)*.92;}K=1.35;}
 else {/* nilüfer: dibi yeşilimsi, içi pembe, ucu beyaz; erkek organlar sarı */float g=.5+.5*cos(vQ.x*13.);A=mix(vec3(.40,.42,.20),mix(vec3(.60,.27,.40),vec3(.66,.60,.63),smoothstep(.12,.85,vQ.y+(vS.x-.5)*.3)),smoothstep(0.,.2,vQ.y))*(.86+.14*g);H=g*.06;R=.48;trans=.85;if(vS.y>.5){A=mix(vec3(.55,.30,.02),vec3(.78,.50,.04),smoothstep(.3,1.2,vQ.y));trans=.2;}}
 if(seam>.004){float s=seam*(.8+.35*nz(W.xz*.13).r);A=mix(A,vec3(.092,.056,.030)*(.7+.6*nz(W.xz*.31).r),clamp(s,0.,1.)*.86);H*=1.-seam*.6;R=mix(R,.86,seam);moss*=1.-seam;K=mix(K,1.,seam);}
 vec4 mz=tri(W*.33,N0);if(moss>.01){A=mix(A,mix(vec3(.020,.034,.009),vec3(.078,.098,.024),mz.r*.6+mz.a*.5),moss);H=mix(H,mz.r*1.1+mz.a*.5,moss);R=mix(R,.95,moss);}
 float snow=uSea.z*smoothstep(.42,.70,N0.y+mz.r*.35-.1)*(1.-step(.5,float(vM==${Mat.hive}||vM==${Mat.rot}||vM==${Mat.paper})));if(vM==${Mat.gate})snow*=smoothstep(5.6,8.,length(W.xy-uGate.xy));A=mix(A,vec3(.72,.77,.84),snow);H*=1.-snow*.8;N=bumped(N,vP,H,K*mix(.10,.5,fine));
 bool nest=vM==${Mat.rot}||vM==${Mat.paper},hole=vM==${Mat.hive}||vM==${Mat.gate};float wet=nest?0.:uSea.w*(1.-snow)*(1.-inn),occ=vAo*(1.-.45*max(0.,-H)*.6)*(1.-.42*seam);if(vM==${Mat.paper}&&abs(N0.y)>.9)brood(vQ,vP/dist,vS.z*30.,sign(N0.y),A,R,N,occ,trans);vec3 V=-vP/dist,rf=reflect(-V,N);vec4 nL=nest?nestLight(W,N):hole?gateLight(W,N,rf):vec4(0.,0.,0.,1.);if(vM==${Mat.gate})inn=smoothstep(4.,24.,uGate.z-W.z)*smoothstep(9.,6.,length(W.xy-uGate.xy));A*=1.-.35*wet;R=mix(R,.3,wet*.7);vec3 L=uSunDir.xyz;float sh=inn>.98?0.:sunShadow(vP,N0)*(1.-inn),nl=dot(N,L);if(hole||(vM==${Mat.fungus}&&seam>0.))sh*=length(W.xy-uGate.xy)>7.2&&W.z>uGate.z-20.?1.:mouthSun(W-uGate,vec3(0.,0.,1.),-1.6,4.7,L);if(nest){sh*=mouthSun(W-uNest.xyz,uNestAx,uNest.w,21.5,L);if(vM==${Mat.paper})for(int i=0;i<8;i++){vec4 B=uBlob[i];if(B.w<=0.)break;vec3 r=B.xyz-vP;float h=dot(r,N0);if(h<-.2||h>4.)continue;vec3 lt=r-N0*h;occ*=1.-.62*exp(-dot(lt,lt)/(B.w*B.w*(1.+h*.4))*1.4)*smoothstep(4.,.3,h);}}
 vec3 amb=nest||hole?nL.rgb:mix(envAt(N,1.,0.),envAt(N,1.,1.),inn);vec3 c=A*(uSunCol.rgb*(max(nl,0.)+trans*max(-nl,0.)*.6)*sh/PI+amb*occ);vec2 d=dfg(N,V,R);c+=(uSunCol.rgb*sh*max(nl,0.)*ggx(L,V,N,R)+mix(envAt(rf,R,0.),envAt(rf,R,1.),inn)*(.04*d.x+d.y)*occ*nL.a*(vM==${Mat.gate}?mix(1.,.35,max(smoothstep(1.,5.,uGate.z-W.z)*smoothstep(8.4,5.6,length(W.xy-uGate.xy)),smoothstep(20.,24.,uGate.z-W.z))):1.));if(nest)c+=A*nL.rgb*trans*.8;
 if(uMisc.x>0.){float l=dot(c,vec3(.3,.6,.1));c=mix(c,vec3(l*.6,l*.62,l*.66),uMisc.x*.7);}o=vec4(inn>.5?c:applyFog(c,vP),1.);}`;

class Builder {
  p: number[] = [];
  n: number[] = [];
  q: number[] = [];
  m: number[] = [];
  ix: number[] = [];
  x0 = 1e9;
  x1 = -1e9;
  y0 = 1e9;
  y1 = -1e9;
  z0 = 1e9;
  z1 = -1e9;
  v(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    ao: number,
    qx: number,
    qy: number,
    qz: number,
    mat: number,
    seed = 0,
    tint = 0,
    w = 0,
  ) {
    this.p.push(x, y, z);
    const l = Math.hypot(nx, ny, nz) || 1;
    this.n.push(
      Math.round((nx / l) * 127),
      Math.round((ny / l) * 127),
      Math.round((nz / l) * 127),
      Math.round(clamp(ao) * 127),
    );
    this.q.push(qx, qy, qz);
    this.m.push(mat, Math.round(seed * 255), Math.round(clamp(tint) * 255), Math.round(clamp(w) * 255));
    if (x < this.x0) this.x0 = x;
    if (x > this.x1) this.x1 = x;
    if (y < this.y0) this.y0 = y;
    if (y > this.y1) this.y1 = y;
    if (z < this.z0) this.z0 = z;
    if (z > this.z1) this.z1 = z;
    return this.p.length / 3 - 1;
  }
  grid(nu: number, nv: number, f: (i: number, j: number) => number, flip = false) {
    const o: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) o.push(f(i, j));
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = o[j * (nu + 1) + i]!;
        const b = o[j * (nu + 1) + i + 1]!;
        const c = o[(j + 1) * (nu + 1) + i]!;
        const d = o[(j + 1) * (nu + 1) + i + 1]!;
        if (flip) this.ix.push(a, b, c, b, d, c);
        else this.ix.push(a, c, b, b, c, d);
      }
  }
  /** Yuvarlatılmış kutu. seg: düz bölümlerin bölünme sayısı. */
  box(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    r: number,
    yaw: number,
    mat: number,
    seed = 0,
    tint = 0,
    seg = 1,
    grain = 0,
    inward = false,
    ao = 1,
    disp: (x: number, y: number, z: number) => number = () => 0,
  ) {
    const h = [hx, hy, hz];
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const axis = (k: number) => {
      const e = h[k]!;
      const o = [-e, -e + r * 0.3, -e + r];
      for (let i = 1; i < seg; i++) o.push(lerp(-e + r, e - r, i / seg));
      o.push(e - r, e - r * 0.3, e);
      return o;
    };
    for (let f = 0; f < 6; f++) {
      const a = f >> 1;
      const sg = f & 1 ? 1 : -1;
      const u = (a + 1) % 3;
      const w = (a + 2) % 3;
      const U = axis(u);
      const V = axis(w);
      this.grid(
        U.length - 1,
        V.length - 1,
        (i, j) => {
          const q = [0, 0, 0];
          q[a] = sg * h[a]!;
          q[u] = U[i]!;
          q[w] = V[j]!;
          const inn = q.map((v, k) => clamp(v, -h[k]! + r, h[k]! - r));
          let nx = q[0]! - inn[0]!;
          let ny = q[1]! - inn[1]!;
          let nz = q[2]! - inn[2]!;
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l;
          ny /= l;
          nz /= l;
          const D = disp(q[0]!, q[1]!, q[2]!);
          const x = inn[0]! + nx * (r + D);
          const y = inn[1]! + ny * (r + D);
          const z = inn[2]! + nz * (r + D);
          const k = inward ? -1 : 1;
          const g = grain === 0 ? [x, y + z * 0.7, z] : grain === 1 ? [y, x + z * 0.7, z] : [z, y + x * 0.7, x];
          return this.v(
            cx + c * x + s * z,
            cy + y,
            cz - s * x + c * z,
            (c * nx + s * nz) * k,
            ny * k,
            (-s * nx + c * nz) * k,
            ao,
            g[0]!,
            g[1]!,
            g[2]!,
            mat,
            seed,
            tint,
          );
        },
        sg > 0 !== inward,
      );
    }
  }
  /** a→b ekseni çevresinde dönel yüzey. prof: [eksen konumu, yarıçap] */
  lathe(
    a: [number, number, number],
    ax: [number, number, number],
    prof: [number, number][],
    nu: number,
    mat: number,
    seed: number,
    tint: number,
    o: {
      ao?: (i: number) => number;
      disp?: (ang: number, t: number, r: number) => number;
      flip?: boolean;
      w?: number;
      local?: boolean;
    } = {},
  ) {
    const h: [number, number, number] = Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const sx = ax[1] * h[2] - ax[2] * h[1];
    const sy = ax[2] * h[0] - ax[0] * h[2];
    const sz = ax[0] * h[1] - ax[1] * h[0];
    const sl = Math.hypot(sx, sy, sz);
    const S = [sx / sl, sy / sl, sz / sl];
    const T = [ax[1] * S[2]! - ax[2] * S[1]!, ax[2] * S[0]! - ax[0] * S[2]!, ax[0] * S[1]! - ax[1] * S[0]!];
    this.grid(
      nu,
      prof.length - 1,
      (i, j) => {
        const an = (i / nu) * TAU;
        const c = Math.cos(an);
        const s = Math.sin(an);
        const [t, r0] = prof[j]!;
        const p0 = prof[Math.max(0, j - 1)]!;
        const p1 = prof[Math.min(prof.length - 1, j + 1)]!;
        const dt = p1[0] - p0[0];
        const dr = p1[1] - p0[1];
        const D = o.disp ? o.disp(an, t, r0) : 0;
        const r = r0 - D;
        const k = o.flip ? -1 : 1;
        const rx = S[0]! * c + T[0]! * s;
        const ry = S[1]! * c + T[1]! * s;
        const rz = S[2]! * c + T[2]! * s;
        const l = Math.hypot(dt, dr) || 1;
        const nr = dt / l;
        const na = -dr / l;
        return this.v(
          a[0] + ax[0] * t + rx * r,
          a[1] + ax[1] * t + ry * r,
          a[2] + ax[2] * t + rz * r,
          (rx * nr + ax[0] * na) * k,
          (ry * nr + ax[1] * na) * k,
          (rz * nr + ax[2] * na) * k,
          o.ao ? o.ao(j) * (1 - D * 0.45) : 1 - D * 0.45,
          o.local ? rx * r : an * Math.max(r0, 1),
          o.local ? ry * r + ax[1] * t : t,
          o.local ? rz * r : r,
          mat,
          seed,
          tint,
          o.w ?? 0,
        );
      },
      !o.flip,
    );
  }
  ellipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    yaw: number,
    nu: number,
    nv: number,
    mat: number,
    seed: number,
    tint: number,
    disp = 0,
    ys = cy,
    low = ry,
  ) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const sd = Math.floor(seed * 9999);
    this.grid(
      nu,
      nv,
      (i, j) => {
        const u = (i / nu) * TAU;
        const v = (j / nv) * Math.PI;
        const x = Math.cos(u) * Math.sin(v);
        const y = Math.cos(v);
        const z = Math.sin(u) * Math.sin(v);
        const iu = i % nu;
        const D = disp
          ? disp * (vnoise(Math.cos((iu / nu) * TAU) * 2 + 9, y * 2 + Math.sin((iu / nu) * TAU) * 2 + 9, sd) - 0.7)
          : 0;
        const k = 1 + D;
        const e = y < 0 ? low : ry;
        const X = x * rx * k;
        const Y = y * e * k;
        const Z = z * rz * k;
        const nx = x / rx;
        const ny = y / e;
        const nz = z / rz;
        return this.v(
          cx + c * X + s * Z,
          cy + Y,
          cz - s * X + c * Z,
          c * nx + s * nz,
          ny,
          -s * nx + c * nz,
          0.55 + 0.45 * smooth(-0.6, 0.4, y),
          X,
          ys,
          Z,
          mat,
          seed,
          tint,
        );
      },
      true,
    );
  }
  /** Kenarı l'den uzun üçgenleri atar: ışınla taranan ağ, öndeki cismin kenarından arkadakine perde germesin. */
  cut(l: number) {
    const p = this.p;
    const far = (a: number, b: number) =>
      Math.hypot(p[a * 3]! - p[b * 3]!, p[a * 3 + 1]! - p[b * 3 + 1]!, p[a * 3 + 2]! - p[b * 3 + 2]!) > l;
    const o: number[] = [];
    for (let i = 0; i < this.ix.length; i += 3) {
      const [a, b, c] = [this.ix[i]!, this.ix[i + 1]!, this.ix[i + 2]!];
      if (!far(a, b) && !far(b, c) && !far(c, a)) o.push(a, b, c);
    }
    this.ix = o;
  }
  get empty() {
    return this.ix.length === 0;
  }
  mesh(): Mesh {
    return mesh(
      {
        0: { data: new Float32Array(this.p), size: 3 },
        1: { data: new Int8Array(this.n), size: 4, norm: true },
        2: { data: new Float32Array(this.q), size: 3 },
        3: { data: new Uint8Array(this.m), size: 4, int: true },
      },
      this.ix,
    );
  }
}
interface Chunk {
  m: Mesh;
  x: number;
  y: number;
  z: number;
  r: number;
  inside: boolean;
}
/** Kabuk yarıklarının derinliği: arının ayağı çarpışma yüzeyine basar, daha derin yarıkta ayak boşta kalırdı; kalan derinliği doku verir. */
const BARK = 0.7;

export class Props {
  private p = new Program('props', VS, FS);
  private dp = new Program('props-depth', VS, 'void main(){}', '#define DEPTH\n');
  chunks: Chunk[] = [];
  private vis: Chunk[] = [];
  private gate: number[];
  private nest: number[];
  private buf = new Float32Array(32);
  constructor(world: World, q: Quality) {
    const D = q.heroLod > 1 ? 0.55 : q.name === 'mid' ? 0.8 : 1;
    const N = (v: number) => Math.max(5, Math.round(v * D));
    const grid = new Map<string, Builder>();
    const at = (x: number, z: number) => {
      const k = `${Math.floor(x / 420)},${Math.floor(z / 420)}`;
      let b = grid.get(k);
      if (!b) grid.set(k, (b = new Builder()));
      return b;
    };
    const out: { b: Builder; inside: boolean }[] = [];
    const G0 = world.hiveY - HIVE.chamberY;
    this.gate = [HIVE.x, world.hiveY + HIVE.mouthY, HIVE.z + 62];
    this.nest = [NEST.x, world.nestY, NEST.z, NEST.half];
    const barkD = (seed: number, k: number, depth: number) => (a: number, y: number, r: number) => {
      const u = a / TAU;
      const per = Math.round((r * TAU) / (13 * k));
      const f = (s: number, vy: number) => {
        const x = u * per;
        const i = Math.floor(x);
        const fr = x - i;
        const w = fr * fr * (3 - 2 * fr);
        return lerp(vnoise(((i % per) + per) % per, vy, s), vnoise((((i + 1) % per) + per) % per, vy, s), w);
      };
      const n = f(seed, y / (30 * k));
      const m = f(seed + 5, y / (11 * k));
      const rg = 1 - Math.abs(n * 1.4 + m * 0.6 - 1);
      return depth * smooth(0.55, 0.98, rg);
    };
    // ---- kovan ağacı ----
    {
      const b = new Builder();
      const bd = barkD(11, 1, BARK);
      const gy = world.hiveY + HIVE.mouthY;
      const ring = (ys: number[], nu: number) =>
        b.lathe(
          [HIVE.x, G0, HIVE.z],
          [0, 1, 0],
          ys.map((y) => [y, oakRadius(y)] as [number, number]),
          nu,
          Mat.oak,
          0.3,
          0,
          {
            disp: (a, y, r) => {
              const d = bd(a, y, r);
              const hx = Math.sin(a) * r;
              const hz = Math.cos(a) * r;
              void hx;
              void hz;
              return d;
            },
          },
        );
      const ys: number[] = [];
      for (let y = -26; y < 150; y += (y < 20 ? 2.2 : 3) / D) ys.push(y);
      ys.push(150);
      ring(ys, N(230));
      const y2: number[] = [];
      for (let y = 150; y <= HIVE.top; y += 16) y2.push(y);
      ring(y2, N(72));
      void gy;
      out.push({ b, inside: false });
    }
    // ---- kovan içi: oda + tünel ----
    {
      const b = new Builder();
      const dn = (x: number, y: number, z: number) =>
        0.45 * vnoise(x / 7 + 40, y / 9 + z / 8 + 40, 5) + 0.25 * vnoise(x / 2.6 + z / 3 + 40, y / 3 + 40, 6);
      b.box(
        HIVE.x,
        world.hiveY,
        HIVE.z,
        HIVE.hx,
        HIVE.hy,
        HIVE.hz,
        HIVE.round,
        0,
        Mat.hive,
        0.2,
        0,
        N(16),
        0,
        true,
        0.8,
        dn,
      );
      out.push({ b, inside: true });
    }
    // ---- kovan ağzı: dudak, tünel ve odaya açılış. Çarpışma yüzeyinden ışınla çıkarılır: arının bastığı yer görünen yerdir ----
    {
      const b = new Builder();
      const sd = world.prims.find((p) => p.draw?.type === 'oak')!.sd;
      const H = new Hit();
      const bd = barkD(11, 1, BARK);
      const cy = world.hiveY + HIVE.mouthY;
      const S: [number, number, number][] = [];
      const ray = (n: number, z: number, a0: number, a1: number) => {
        for (let i = 0; i <= n; i++) S.push([z, lerp(a0, a1, i / n), 0]);
      };
      /* halka sıklığı kaliteden bağımsız: seyrekleşirse cut(3) tünelin gerçek duvarını da siler */ ray(
        12,
        26,
        1.13,
        0.42,
      );
      for (let z = 38; z < 56; z += 1.75) S.push([z, TAU / 4, 0]);
      ray(32, 68, Math.PI - 0.38, Math.PI - 0.88);
      ray(
        20,
        80,
        Math.PI - 0.44,
        Math.PI - 0.64,
      ); /* dış halka uzaktan taranır: yakından bakan ışın gövdenin yanından kaçar */
      S[0]![2] = S[S.length - 1]![2] = 1;
      b.grid(N(104), S.length - 1, (i, j) => {
        const an = (i / N(104)) * TAU;
        const [z0, th, sink] = S[j]!;
        const dx = Math.cos(an) * Math.sin(th);
        const dy = Math.sin(an) * Math.sin(th);
        const dz = Math.cos(th);
        let t = 0;
        for (let k = 0; k < 120; k++) {
          sd(HIVE.x + dx * t, cy + dy * t, HIVE.z + z0 + dz * t, H);
          if (H.d < 0.003 || t > 90) break;
          t += H.d * 0.9;
        }
        const x = dx * t;
        const y = cy + dy * t;
        const z = z0 + dz * t;
        const r = Math.hypot(x, dy * t);
        const T = y - G0;
        const a = Math.PI + Math.atan2(x, z);
        const R0 = oakRadius(T);
        const share = z > 50 ? world.shelfShare(HIVE.x + x, y, HIVE.z + z) : 0;
        const rough = z > 50 ? smooth(9, 11.4, r) * (1 - smooth(0, 0.3, share)) : 0;
        const d =
          bd(a, T, R0) * rough +
          (1 - rough) *
            (1 - smooth(0, 0.4, share)) *
            0.16 *
            vnoise(Math.cos(an) * 3 + 9, Math.sin(an) * 3 + z * 0.4 + 9, 8) +
          sink * 1.3;
        return b.v(
          HIVE.x + x - H.nx * d,
          y - H.ny * d,
          HIVE.z + z - H.nz * d,
          H.nx,
          H.ny,
          H.nz,
          1 - (d - sink * 1.3) * 0.45,
          a * R0,
          T,
          share,
          Mat.gate,
          0.4,
        );
      });
      b.cut(3);
      out.push({ b, inside: true });
    }
    // ---- eşek arısı kütüğü ----
    {
      const b = new Builder();
      const ax: [number, number, number] = [NEST.ax, NEST.ay, NEST.az];
      const c: [number, number, number] = [NEST.x, world.nestY, NEST.z];
      const h = NEST.half;
      const bd = barkD(23, 0.8, 0.55);
      const P: [number, number][] = [
        [-h, 0.1],
        [-h, NEST.R * 0.5],
        [-h, NEST.R - 2],
        [-h + 0.6, NEST.R - 0.5],
      ];
      for (let t = -h + 2; t <= h - 2; t += 3.5) P.push([t, NEST.R]);
      P.push([h - 0.6, NEST.R - 0.5], [h, NEST.R - 2], [h, NEST.r]);
      b.lathe(c, ax, P, N(72), Mat.log, 0.4, 0, { disp: (a, t, r) => (r < NEST.R ? 0 : bd(a, t, r)) });
      const I: [number, number][] = [[h, NEST.r]];
      for (let t = h - 2; t > -h + 9; t -= 5) I.push([t, NEST.r]);
      I.push([-h + 6.8, NEST.r - 1], [-h + 6, NEST.r - 3], [-h + 6, 0.1]);
      b.lathe(c, ax, I, N(44), Mat.rot, 0.2, 0);
      out.push({ b, inside: false });
    }
    // ---- ağaçlar ----
    world.trees.forEach((t, k) => {
      const b = at(t.x, t.z);
      const ys: [number, number][] = [];
      for (let y = -14; y < 60; y += (y > -8 && y < 22 ? 2.6 : 6) / D) ys.push([y, treeRadius(t.r, t.h, y)]);
      for (let y = 60; y <= t.h; y += (y < 200 ? 18 : 46) / D) ys.push([y, treeRadius(t.r, t.h, y)]);
      b.lathe([t.x, t.y, t.z], [0, 1, 0], ys, N(34), t.pine ? Mat.pine : Mat.oak, t.seed, 0, {
        disp: barkD(100 + k, 0.8, Math.min(BARK, t.r * 0.026)),
      });
    });
    {
      const own = new Builder();
      for (const l of world.limbs) {
        const t = world.trees[l.tree];
        this.branch(t ? at(t.x, t.z) : own, l, N(13));
      }
      out.push({ b: own, inside: false });
    }
    const R = new Rng(4711);
    // ---- örümcek ağlarının tutunduğu kuru saplar ----
    for (const w of world.webs)
      for (const s of [-1, 1]) {
        const x = w.x - w.nz * s * w.r * 1.5;
        const z = w.z + w.nx * s * w.r * 1.5;
        const y = world.height(x, z) - 3;
        const h = w.y + w.r * R.range(1.05, 1.5) - y;
        const lean = R.range(0.02, 0.07) * s;
        const b = at(x, z);
        const ax: [number, number, number] = [w.nz * lean, 1, -w.nx * lean];
        const P: [number, number][] = [];
        for (let i = 0; i <= 12; i++) P.push([(h * i) / 12, lerp(0.62, 0.14, i / 12) * (1 + 0.12 * Math.sin(i * 2.7))]);
        b.lathe([x - w.nz * lean * h * 0.5, y, z + w.nx * lean * h * 0.5], ax, P, 7, Mat.limb, R.next(), 0);
        for (let k = 0; k < 5; k++) {
          const t = R.range(0.3, 0.95);
          const a = R.range(0, TAU);
          const up = R.range(0.5, 1.1);
          const L = R.range(5, 13) * (1.2 - t);
          b.lathe(
            [x + w.nz * lean * h * (t - 0.5), y + h * t, z - w.nx * lean * h * (t - 0.5)],
            [Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)],
            [
              [0, 0.17],
              [L * 0.35, 0.12],
              [L * 0.7, 0.08],
              [L, 0.02],
            ],
            6,
            Mat.limb,
            R.next(),
            0,
          );
        }
      }
    for (const pr of world.prims) {
      const d = pr.draw;
      if (!d || d.type === 'limb') continue;
      const cx = d.cx ?? (pr.x0 + pr.x1) / 2;
      const cz = d.cz ?? (pr.z0 + pr.z1) / 2;
      const b = at(cx, cz);
      const sd = rand(pr.id, 3, 1);
      switch (d.type) {
        case 'stone':
          b.ellipsoid(
            d.cx,
            d.cy,
            d.cz,
            d.rx,
            d.ry,
            d.rz,
            d.yaw,
            N(d.rx > 16 ? 34 : 22),
            N(d.rx > 16 ? 20 : 13),
            Mat.stone,
            sd,
            0,
            0.05,
            world.height(d.cx, d.cz),
          );
          break;
        case 'capsule': {
          const l = Math.hypot(d.bx - d.ax, d.by - d.ay, d.bz - d.az);
          const ax: [number, number, number] = [(d.bx - d.ax) / l, (d.by - d.ay) / l, (d.bz - d.az) / l];
          const P: [number, number][] = [
            [-d.ra, 0.05],
            [-d.ra * 0.86, d.ra * 0.5],
            [-d.ra * 0.5, d.ra * 0.86],
          ];
          for (let t = 0; t <= l; t += 3.5) P.push([t, lerp(d.ra, d.rb, t / l)]);
          P.push([l + d.rb * 0.5, d.rb * 0.86], [l + d.rb * 0.86, d.rb * 0.5], [l + d.rb, 0.05]);
          b.lathe([d.ax, d.ay, d.az], ax, P, N(26), Mat.log, sd, 0, {
            disp: (a, t, r) => 0.4 * smooth(0.5, 0.9, vnoise(((a / TAU) * 14) % 14, t / 9, pr.id)) * (r > 3 ? 1 : 0),
          });
          break;
        }
        case 'plank':
          b.box(
            d.cx,
            d.cy,
            d.cz,
            d.hx,
            d.hy,
            d.hz,
            Math.min(0.8, d.hy * 0.4, d.hx * 0.4, d.hz * 0.4),
            d.yaw,
            Mat.plank,
            sd,
            d.cy - world.height(d.cx, d.cz) > 14 ? 0.55 : 0,
            2,
            d.hy > d.hx && d.hy > d.hz ? 1 : d.hz > d.hx ? 2 : 0,
          );
          break;
        case 'soil':
          b.box(d.cx, d.cy, d.cz, d.hx, d.hy, d.hz, 1, 0, Mat.soil, sd, 0, 12, 0, false, 0.9, (_x, y) =>
            y > 0 ? -0.12 : 0,
          );
          break;
        case 'pot': {
          const P: [number, number][] = [
            [-d.hh, 0.1],
            [-d.hh, d.R * 0.9],
            [-d.hh + 1.2, d.R - 0.25],
            [d.hh * 0.55, d.R - 0.1],
            [d.hh * 0.58, d.R],
            [d.hh - 1.3, d.R],
            [d.hh - 0.35, d.R - 0.5],
            [d.hh, d.R - 1.6],
            [d.hh - 0.5, d.R - 2.4],
          ];
          b.lathe([d.cx, d.cy, d.cz], [0, 1, 0], P, N(48), Mat.clay, d.seed, 0);
          b.lathe(
            [d.cx, d.cy, d.cz],
            [0, 1, 0],
            [
              [d.hh - 0.5, d.R - 2.4],
              [d.hh - 0.28, d.R * 0.6],
              [d.hh - 0.2, 0.05],
            ],
            N(24),
            Mat.soil,
            d.seed,
            0,
            { local: true },
          );
          break;
        }
        case 'bathstem':
          b.lathe(
            [d.cx, d.cy, d.cz],
            [0, 1, 0],
            [
              [-d.hh, d.R + 1],
              [-d.hh + 5, d.R + 0.6],
              [-d.hh + 6, d.R],
              [0, d.R - 0.4],
              [d.hh, d.R],
            ],
            N(32),
            Mat.stone,
            0.4,
            0,
          );
          break;
        case 'bath': {
          const S = (r: number) => (0.12 * r * r) / d.R;
          const P: [number, number][] = [];
          P.push([-1.4, 0.05]);
          for (let i = 1; i <= 8; i++) P.push([S((d.R * i) / 8) - 1.4, (d.R * i) / 8]);
          P.push([S(d.R), d.R + 1.4]);
          for (let i = 8; i >= 1; i--) P.push([S((d.R * i) / 8) + 1.4, (d.R * i) / 8]);
          P.push([1.4, 0.05]);
          b.lathe([d.cx, d.cy, d.cz], [0, 1, 0], P, N(48), Mat.stone, 0.7, 0);
          break;
        }
        case 'shroomstem':
          b.lathe(
            [d.cx, d.cy, d.cz],
            [0, 1, 0],
            [
              [-1, d.r * 0.27],
              [0.6, d.r * 0.25],
              [d.h * 0.5, d.r * 0.2],
              [d.h * 0.62, d.r * 0.2],
              [d.h, d.r * 0.18],
            ],
            N(16),
            Mat.stem,
            sd,
            0,
          );
          break;
        case 'shroomcap': {
          const red = d.cx > 400 ? 1 : 0;
          b.ellipsoid(
            d.cx,
            d.cy,
            d.cz,
            d.r,
            d.r * 0.55,
            d.r,
            0,
            N(34),
            N(18),
            Mat.cap,
            d.seed,
            red,
            0,
            d.cy,
            d.r * 0.17,
          );
          break;
        }
        case 'lily': {
          const P: [number, number][] = [
            [-0.12, 0.05],
            [-0.12, d.r * 0.6],
            [0.0, d.r * 0.97],
            [0.1, d.r],
            [0.13, d.r * 0.96],
            [0.1, d.r * 0.5],
            [0.12, 0.05],
          ];
          this.lily(b, d, P, N(44));
          break;
        }
        case 'lotus':
          this.lotus(b, d, D >= 1);
          break;
        case 'paper':
          b.lathe(
            [pr.x0 + (pr.x1 - pr.x0) / 2, (pr.y0 + pr.y1) / 2, pr.z0 + (pr.z1 - pr.z0) / 2],
            [0, 1, 0],
            ((r: number) =>
              [
                [-0.8, 0.05],
                [-0.8, r * 0.5],
                [-0.8, r],
                [-0.4, r + 0.7],
                [0.3, r + 0.75],
                [0.8, r + 0.1],
                [0.8, r * 0.5],
                [0.8, 0.05],
              ] as [number, number][])((pr.x1 - pr.x0) / 2 - 1),
            N(44),
            Mat.paper,
            sd,
            0,
            { local: true, w: (pr.x1 - pr.x0) / 60 },
          );
          break;
        case 'pedicel': {
          const L = d.y1 - d.y0;
          const r = d.r;
          b.lathe(
            [d.cx, d.y0, d.cz],
            [0, 1, 0],
            [
              [0, r * 2.6],
              [0.35, r * 1.9],
              [1, r * 1.3],
              [L * 0.3, r],
              [L * 0.7, r],
              [L - 1, r * 1.3],
              [L - 0.35, r * 1.9],
              [L, r * 2.6],
            ],
            N(16),
            Mat.paper,
            sd,
            0,
            { disp: (a, t) => 0.18 * vnoise(Math.abs(((a / TAU) * 8) % 8), t * 1.3, pr.id) },
          );
          break;
        }
        case 'fungus': {
          const r = (pr.x1 - pr.x0) / 2 - 1;
          const board = pr.ref === 0;
          const from = b.p.length / 3;
          const P: [number, number][] = [
            [-0.9, 0.05],
            [-0.85, r * 0.6],
            [-0.7, r],
            [-0.2, r + 0.75],
            [0.35, r + 0.7],
            [0.75, r * 0.95],
            [0.85, r * 0.5],
            [0.95, 0.05],
          ];
          const fine: [number, number][] = P.slice(0, 1);
          if (board)
            for (let k = 1; k < P.length; k++) {
              const p = P[k - 1]!;
              const q = P[k]!;
              const n = Math.max(1, Math.round((Math.abs(q[1] - p[1]) / 0.62) * D));
              for (let i = 1; i <= n; i++) fine.push([lerp(p[0], q[0], i / n), lerp(p[1], q[1], i / n)]);
            }
          b.lathe(
            [(pr.x0 + pr.x1) / 2, (pr.y0 + pr.y1) / 2, (pr.z0 + pr.z1) / 2],
            d.n,
            board ? fine : P,
            N(board ? 112 : 44),
            Mat.fungus,
            sd,
            0,
            { local: true, w: r / 30 },
          );
          // konma tahtası gövdeyle kaynaşır: köşeler birleşik çarpışma yüzeyine oturtulur, ağacın içinde kalanlar gizlenir
          const oak = world.prims.find((q) => q.draw?.type === 'oak')!.sd;
          const H = new Hit();
          for (let i = from; i < b.p.length / 3; i++) {
            let [x, y, z] = [b.p[i * 3]!, b.p[i * 3 + 1]!, b.p[i * 3 + 2]!];
            let w = 1;
            if (board) {
              oak(x, y, z, H);
              if (H.d > -1.1) {
                for (let k = 0; k < 5; k++) {
                  x -= H.nx * H.d;
                  y -= H.ny * H.d;
                  z -= H.nz * H.d;
                  oak(x, y, z, H);
                }
                b.p.splice(i * 3, 3, x, y, z);
                b.n.splice(i * 4, 3, Math.round(H.nx * 127), Math.round(H.ny * 127), Math.round(H.nz * 127));
                w = world.shelfShare(x, y, z);
              } else w = 0;
            }
            b.q[i * 3 + 1] = w;
          }
          break;
        }
      }
    }
    void R;
    void GARDEN;
    void POND;
    void hash;
    for (const b of grid.values()) out.push({ b, inside: false });
    for (const { b, inside } of out)
      if (!b.empty)
        this.chunks.push({
          m: b.mesh(),
          x: (b.x0 + b.x1) / 2,
          y: (b.y0 + b.y1) / 2,
          z: (b.z0 + b.z1) / 2,
          r: Math.hypot(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0) / 2,
          inside,
        });
  }
  /** Nilüfer yaprağı (çentikli) ve gerekiyorsa çiçeği. */
  private lily(b: Builder, d: any, P: [number, number][], nu: number) {
    const a0 = d.seed * TAU;
    b.grid(nu, P.length - 1, (i, j) => {
      const u = i / nu;
      const a = a0 + 0.055 + u * (TAU - 0.11);
      const [y, r] = P[j]!;
      const top = j >= 3;
      return b.v(
        d.cx + Math.cos(a) * r,
        d.cy + y + (top ? 0.05 * Math.sin(a * 7) * (r / d.r) : 0),
        d.cz + Math.sin(a) * r,
        j === 3 ? Math.cos(a) : 0,
        top ? 1 : -1,
        j === 3 ? Math.sin(a) : 0,
        1,
        Math.cos(a) * r,
        y,
        Math.sin(a) * r,
        Mat.lily,
        d.seed,
        0,
        d.r / 60,
      );
    });
  }
  /** Nilüfer çiçeği: üç kat, iki yüzlü taç yaprak ve sarı erkek organlar. Orta kat çarpışma çanağını izler. */
  private lotus(b: Builder, d: any, hi: boolean) {
    const W = [
      [9, 4.7, 0.16, 0.5, 1.05, 0],
      [8, 4.35, 0.42, 0.95, 1, 0.4],
      [6, 3.3, 0.85, 0.75, 0.8, 0.15],
    ] as const;
    const R = new Rng(Math.floor(d.seed * 9999) + 3);
    const nu = hi ? 6 : 4;
    const nv = hi ? 9 : 5;
    W.forEach(([n, len, up, curl, wid, off], L) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + off) / n) * TAU + R.range(-0.07, 0.07);
        const l = len * R.range(0.94, 1.04);
        const u0 = up + R.range(-0.05, 0.05);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const path: [number, number][] = [[0.25, L * 0.1]];
        for (let j = 1; j <= nv; j++) {
          const q = path[j - 1]!;
          const el = u0 + curl * ((j - 0.5) / nv);
          path.push([q[0] + (Math.cos(el) * l) / nv, q[1] + (Math.sin(el) * l) / nv]);
        }
        const at = (q: number, j: number): [number, number, number] => {
          const v = j / nv;
          const w = wid * Math.sin(Math.PI * clamp(0.1 + 0.9 * v ** 0.9)) ** 0.8 * q;
          const [r, y] = path[j]!;
          const cup = q * q * 0.42 * (1 - 0.5 * v) * wid;
          return [ca * (r - cup * 0.5) - sa * w, y + cup, sa * (r - cup * 0.5) + ca * w];
        };
        for (const flip of [false, true])
          b.grid(
            nu,
            nv,
            (i2, j) => {
              const q = (i2 / nu) * 2 - 1;
              const p = at(q, j);
              const A = at(Math.max(-1, q - 0.2), j);
              const B = at(Math.min(1, q + 0.2), j);
              const C = at(q, Math.max(0, j - 1));
              const D = at(q, Math.min(nv, j + 1));
              const ux = B[0] - A[0];
              const uy = B[1] - A[1];
              const uz = B[2] - A[2];
              const vx = D[0] - C[0];
              const vy = D[1] - C[1];
              const vz = D[2] - C[2];
              const k = flip ? 1 : -1;
              const z = j === nv ? 1e-3 : 1;
              const nx = uy * vz - uz * vy;
              const ny = uz * vx - ux * vz;
              const nz = ux * vy - uy * vx;
              return b.v(
                d.cx + p[0],
                d.cy + p[1],
                d.cz + p[2],
                nx * k + z * 1e-6,
                ny * k + 1e-6,
                nz * k,
                0.55 + 0.45 * (j / nv),
                q,
                j / nv,
                L,
                Mat.petal,
                d.seed,
                0,
              );
            },
            flip,
          );
      }
    });
    for (let i = 0; i < (hi ? 46 : 20); i++) {
      const q = Math.sqrt((i + 0.5) / 46);
      const a = i * 2.4;
      const r = 0.2 + q * 0.95;
      const h = 1.5 - q * 0.45 + R.range(-0.1, 0.1);
      const lean = 0.12 + q * 0.3;
      b.lathe(
        [d.cx + Math.cos(a) * r * 0.6, d.cy + 0.15, d.cz + Math.sin(a) * r * 0.6],
        [Math.cos(a) * lean, 1, Math.sin(a) * lean],
        [
          [0, 0.05],
          [h * 0.7, 0.045],
          [h * 0.8, 0.09],
          [h, 0.07],
          [h + 0.05, 0.005],
        ],
        5,
        Mat.petal,
        d.seed,
        1,
      );
    }
  }
  /** Gövdeden çıkan ana dallar. */
  private branch(b: Builder, l: Limb, sides: number) {
    const { pts, len, seed } = l;
    const S = pts.length - 1;
    b.grid(
      sides,
      S,
      (q, j) => {
        const p = pts[j]!;
        const e = pts[Math.min(S, j + 1)]!;
        const f = pts[Math.max(0, j - 1)]!;
        const dx = e[0] - f[0];
        const dy = e[1] - f[1];
        const dz = e[2] - f[2];
        const L = Math.hypot(dx, dy, dz);
        const sx = -dz;
        const sz = dx;
        const sl = Math.hypot(sx, sz) || 1;
        const ux = (dy * sz) / L / sl;
        const uy = (dz * sx - dx * sz) / L / sl;
        const uz = (-dy * sx) / L / sl;
        const an = (q / sides) * TAU;
        const c = Math.cos(an);
        const s = Math.sin(an);
        const rad = limbR(l, j);
        const nx = (sx / sl) * c + ux * s;
        const ny = uy * s;
        const nz = (sz / sl) * c + uz * s;
        return b.v(
          p[0] + nx * rad,
          p[1] + ny * rad,
          p[2] + nz * rad,
          nx,
          ny,
          nz,
          1,
          an * rad,
          (j / S) * len,
          0,
          Mat.limb,
          seed,
        );
      },
      true,
    );
  }
  /** Görünen parçalar. Kovanın içindeyken dışarısı yalnız ağızdan görünür: ağız kadrajda değilse true döner ve dış dünya hiç çizilmez. */
  select(cam: Camera, inside: number): boolean {
    const g = this.gate;
    const shut = inside >= 1 && !cam.seesWorld(g[0]!, g[1]!, g[2]! - 14, 18);
    this.vis = this.chunks.filter(
      (c) =>
        (c.inside ? Math.hypot(c.x - cam.pos.x, c.y - cam.pos.y, c.z - cam.pos.z) < 420 : !shut) &&
        cam.seesWorld(c.x, c.y, c.z, c.r),
    );
    return shut;
  }
  draw(u: Record<string, UniVal>, blobs: number[]) {
    this.buf.fill(0);
    for (let i = 0; i < Math.min(32, blobs.length); i++) this.buf[i] = blobs[i]!;
    this.p.set({ ...u, uGate: this.gate, uNest: this.nest, uBlob: this.buf, uNestAx: [NEST.ax, NEST.ay, NEST.az] });
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    for (const c of this.vis) drawMesh(c.m);
    gl.disable(gl.CULL_FACE);
  }
  shadow(light: ArrayLike<number>, i: number, c: { x: number; y: number; z: number }, R: number) {
    if (!i) return;
    this.dp.set({ uLight: light });
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    for (const k of this.chunks) {
      if (k.inside || Math.hypot(k.x - c.x, k.z - c.z) > k.r + R * 1.5 + 60) continue;
      drawMesh(k.m);
    }
    gl.disable(gl.CULL_FACE);
  }
}
