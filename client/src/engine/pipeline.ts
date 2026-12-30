// Oyunun kare hattı: gölge kademeleri → HDR sahne (MSAA) → alan derinliği → bloom → renk.

import { TONE } from '../bee/shaders.ts';
import type { Atmosphere } from '../world/sky.ts';
import {
  bindTarget,
  canvas,
  editTex,
  FULL,
  frame,
  fullscreen,
  gl,
  Program,
  resolveTarget,
  type Target,
  target,
  texture,
} from './gl.ts';
import { clamp, invert, lookMat, type Mat4, mul, ortho, perspective, V3 } from './math.ts';
import type { Quality } from './quality.ts';

export class Camera {
  pos = new V3();
  fwd = new V3(0, 0, -1);
  up = new V3(0, 1, 0);
  fov = 0.95;
  near = 0.08;
  far = 5200;
  aspect = 1;
  focus = 5; /** diyafram: 0 kapalı */
  aperture = 1;
  view: Mat4 = [];
  proj: Mat4 = [];
  vp: Mat4 = [];
  private pl = new Float32Array(24);
  update() {
    this.view = lookMat(new V3(), this.fwd, this.up);
    this.proj = perspective(this.fov, this.aspect, this.near, this.far);
    this.vp = mul(this.proj, this.view);
    const m = this.vp;
    const p = this.pl;
    for (let i = 0; i < 6; i++) {
      const s = i & 1 ? -1 : 1;
      const r = i >> 1;
      const a = [0, 1, 2, 3].map((k) => m[k * 4 + 3]! + s * m[k * 4 + r]!);
      const l = 1 / Math.hypot(a[0]!, a[1]!, a[2]!);
      for (let k = 0; k < 4; k++) p[i * 4 + k] = a[k]! * l;
    }
  }
  /** Kamera göreli küre görünür mü? */
  sees(x: number, y: number, z: number, r: number) {
    const p = this.pl;
    for (let i = 0; i < 24; i += 4) if (p[i]! * x + p[i + 1]! * y + p[i + 2]! * z + p[i + 3]! < -r) return false;
    return true;
  }
  seesWorld(x: number, y: number, z: number, r: number) {
    return this.sees(x - this.pos.x, y - this.pos.y, z - this.pos.z, r);
  }
  /** Ekran koordinatından (u: 0..1) dünya yönüne 3x3 matris. */
  rays(): number[] {
    const t = Math.tan(this.fov / 2);
    const v = this.view;
    const ax = t * this.aspect;
    return [v[0]! * ax, v[4]! * ax, v[8]! * ax, v[1]! * t, v[5]! * t, v[9]! * t, -v[2]!, -v[6]!, -v[10]!];
  }
  /** Dünya noktasını piksele izdüşürür; arkadaysa null. */
  project(x: number, y: number, z: number, w: number, h: number): [number, number, number] | null {
    const m = this.vp;
    const a = x - this.pos.x;
    const b = y - this.pos.y;
    const c = z - this.pos.z;
    const W = m[3]! * a + m[7]! * b + m[11]! * c + m[15]!;
    if (W <= 0.01) return null;
    return [
      (((m[0]! * a + m[4]! * b + m[8]! * c + m[12]!) / W) * 0.5 + 0.5) * w,
      (0.5 - ((m[1]! * a + m[5]! * b + m[9]! * c + m[13]!) / W) * 0.5) * h,
      W,
    ];
  }
}

const DOWN_F = `in vec2 u;layout(location=0)out vec4 o;uniform sampler2D uC,uD;uniform vec4 uP;/* odak, güç, yakın, uzak */uniform vec2 uPx;
float lin(float z){return 2.*uP.z*uP.w/(uP.w+uP.z-(z*2.-1.)*(uP.w-uP.z));}
float coc(float d){return clamp((d-uP.x)/d*uP.y,-1.,1.);}
void main(){vec3 c=vec3(0.);float m=0.,wS=0.;for(int i=0;i<4;i++){vec2 q=u+(vec2(i&1,i>>1)-.5)*uPx;vec3 s=min(texture(uC,q).rgb,vec3(14.));float k=coc(lin(texture(uD,q).r));float w=1./(1.+max(s.r,max(s.g,s.b))*.4);c+=s*w;wS+=w;m=abs(k)>abs(m)?k:m;}o=vec4(c/wS,m);}`;
const BOKEH_F = `in vec2 u;out vec4 o;uniform sampler2D uC;uniform vec2 uPx;uniform float uR;uniform int uN;
void main(){vec4 c=texture(uC,u);float own=c.a;vec3 s=c.rgb;float t=1.;float fg=0.;const float G=2.39996323;float seed=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)*.9;
 for(int i=1;i<=uN;i++){float r=sqrt(float(i)/float(uN)),a=float(i)*G+seed;vec4 q=texture(uC,u+vec2(cos(a),sin(a))*r*uR*uPx);float k=abs(q.a);
  /* arka plan odaktaki nesnenin üstüne taşmaz, ön plan taşar */ float lim=q.a>0.?min(k,max(own,0.)+.02):k;float w=smoothstep(r-.12,r+.02,lim);w*=1.+2.2*smoothstep(1.2,5.,dot(q.rgb,vec3(.3,.5,.2)));s+=q.rgb*w;t+=w;if(q.a<0.)fg+=w;}
 o=vec4(s/t,max(smoothstep(.06,.24,abs(own)),clamp(fg/float(uN)*3.2,0.,1.)));}`;
const COMP_F = `in vec2 u;out vec4 o;uniform sampler2D uC,uDof;void main(){vec4 d=texture(uDof,u);o=vec4(mix(texture(uC,u).rgb,d.rgb,d.a),1.);}`;
const BLOOM_D = `in vec2 u;out vec4 o;uniform sampler2D t;uniform vec2 uPx;uniform float uFirst;vec3 g(vec2 q){vec3 c=texture(t,q).rgb;return uFirst>.5?min(c,vec3(12.))*smoothstep(.75,2.2,max(c.r,max(c.g,c.b))):c;}
void main(){vec3 c=g(u)*4.;c+=g(u+uPx*vec2(-1.,-1.))+g(u+uPx*vec2(1.,-1.))+g(u+uPx*vec2(-1.,1.))+g(u+uPx*vec2(1.,1.));o=vec4(c/8.,1.);}`;
const BLOOM_U = `in vec2 u;out vec4 o;uniform sampler2D t;uniform vec2 uPx;void main(){vec3 c=texture(t,u).rgb*4.;c+=(texture(t,u+uPx*vec2(-1.,0.)).rgb+texture(t,u+uPx*vec2(1.,0.)).rgb+texture(t,u+uPx*vec2(0.,-1.)).rgb+texture(t,u+uPx*vec2(0.,1.)).rgb)*2.;c+=texture(t,u+uPx).rgb+texture(t,u-uPx).rgb+texture(t,u+uPx*vec2(1.,-1.)).rgb+texture(t,u+uPx*vec2(-1.,1.)).rgb;o=vec4(c/16.,1.);}`;
const SHAFT_F = `in vec2 u;out vec4 o;uniform sampler2D uD;uniform vec3 uSunUv;uniform float uAsp;void main(){vec2 d=(uSunUv.xy-u)/22.;vec2 q=u;float s=0.,w=1.;float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);q+=d*j;for(int i=0;i<22;i++){float z=texture(uD,q).r;s+=step(.99999,z)*w;w*=.94;q+=d;}vec2 k=(u-uSunUv.xy)*vec2(uAsp,1.);o=vec4(vec3(s/13.)*exp(-dot(k,k)*1.6)*uSunUv.z,1.);}`;
const FINAL_F = `in vec2 u;out vec4 o;uniform sampler2D uC,uBloom,uShaft;uniform vec4 uK;/* -, bloom, shaft, exposure */uniform vec3 uShaftCol,uTint;uniform vec4 uFx;/* arı görüşü, acı, doygunluk, zaman */uniform vec4 uHit;/* darbenin geldiği yön (ekran), gücü, düşük can nabzı */uniform vec2 uVig;/* karartma, en-boy */${TONE}
/** Petek gözünün merkezi: ağır darbede görüş, bileşik gözün gözlerine ayrılır. */
vec2 facet(vec2 p){const vec2 s=vec2(1.,1.7320508);vec4 h=floor(vec4(p,p-vec2(.5,1.))/s.xyxy)+.5,d=vec4(p-h.xy*s,p-(h.zw+.5)*s);return dot(d.xy,d.xy)<dot(d.zw,d.zw)?h.xy*s:(h.zw+.5)*s;}
float hexE(vec2 p){p=abs(p);return max(dot(p,vec2(.5,.8660254)),p.x);}
void main(){vec2 v=u-.5,q=u;vec3 c;float dl=dot(v,v),fk=0.,cell=0.;
 if(uHit.z+uHit.w>0.){vec2 as=vec2(uVig.y,1.);vec2 n=normalize(v*as+1e-5);float rim=smoothstep(.10,.46,dl),side=smoothstep(-.15,.95,dot(n,uHit.xy));fk=clamp(rim*(uHit.z*(.25+1.2*side)+uHit.w*.75),0.,1.);vec2 g=u*as*15.,f=facet(g);cell=smoothstep(.40,.5,hexE(g-f));q=mix(u,f/15./as,fk*.8);q-=uHit.xy/as*uHit.z*.010*(1.-dl*2.);}
 if(uFx.y>0.){vec2 e=v*uFx.y*.014+uHit.xy*uHit.z*.004;c=vec3(texture(uC,q+e).r,texture(uC,q).g,texture(uC,q-e).b);}else c=texture(uC,q).rgb;c*=1.-fk*cell*.75;
 c+=texture(uBloom,u).rgb*uK.y;c+=uShaftCol*texture(uShaft,u).r*uK.z;c*=uK.w*uTint;
 if(uFx.x>0.){/* arı üçrenkli görüşü: morötesi→mavi, mavi→yeşil, yeşil→kırmızı */float l=dot(c,vec3(.2,.7,.1));vec3 b=vec3(c.g*1.05+c.b*.1,c.b*.95+c.g*.25,c.b*.75+c.r*.12+l*.1);c=mix(c,b*vec3(.92,1.02,1.32),uFx.x*.82);}
 c=aces(c*1.05);float l=dot(c,vec3(.25,.65,.1));c=mix(vec3(l),c,uFx.z);c*=1.-uVig.x*dl*1.5;c=mix(c,vec3(.45,.02,.0)*l*1.6,uFx.y*smoothstep(.12,.62,dl*2.)*.75);c+=fk*(1.-cell)*vec3(.30,.045,.012)*(.35+l);c=srgb(clamp(c,0.,1.));c+=(grain(gl_FragCoord.xy+fract(uFx.w)*61.)-.5)/170.;o=vec4(c,1.);}`;

const NONE: [number, number, number, number] = [0, 0, 0, 0];
export interface SceneDraw {
  shadow(lightVP: Mat4, cascade: number, center: V3, radius: number): void;
  opaque(): void;
  background(): void;
  transparent(): void;
}
export interface PostFx {
  vision: number;
  hurt: number;
  sat: number;
  vignette: number;
  tint: [number, number, number];
  interior: number;
  bloom: number /** oyuncunun parlaklık ayarı */;
  light?: number /** darbenin ekrandaki yönü ve gücü, düşük can nabzı */;
  hit?: [number, number, number, number] /** görev bölgesi: dünya konumu, yarıçap; renk, güç */;
  goal?: [number, number, number, number];
  goalC?: [number, number, number, number];
}

export class Pipeline {
  hdr!: Target;
  w = 0;
  h = 0;
  q: Quality;
  shadowTex!: WebGLTexture;
  private shadowFbo!: WebGLFramebuffer;
  radii = [4.5, 34, 260];
  private half: Target | null = null;
  private dofT: Target | null = null;
  private comp: Target | null = null;
  private compFbo: WebGLFramebuffer | null = null;
  private bloom: Target[] = [];
  private shaftT: Target | null = null;
  private pDown = new Program('dof-down', FULL, DOWN_F);
  private pBokeh = new Program('bokeh', FULL, BOKEH_F);
  private pComp = new Program('dof-comp', FULL, COMP_F);
  private pBD = new Program('bloom-d', FULL, BLOOM_D);
  private pBU = new Program('bloom-u', FULL, BLOOM_U);
  private pShaft = new Program('shaft', FULL, SHAFT_F);
  private pFinal = new Program('final', FULL, FINAL_F);
  private black = texture(1, 1, new Uint8Array([0, 0, 0, 255]));
  private anchors = [new V3(), new V3(), new V3()];
  lightMats: Mat4[] = [[], [], []];
  constructor(q: Quality) {
    this.q = q;
    this.makeShadow();
  }
  private makeShadow() {
    const n = this.q.cascades;
    const s = this.q.shadow;
    if (this.shadowTex) {
      gl.deleteTexture(this.shadowTex);
      gl.deleteFramebuffer(this.shadowFbo);
    }
    const t = gl.createTexture()!;
    editTex(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, s * n, s);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    this.shadowTex = t;
    this.shadowFbo = f;
  }
  setQuality(q: Quality) {
    this.q = q;
    this.makeShadow();
    this.w = 0;
  }
  resize(w: number, h: number) {
    w = Math.max(2, w | 0);
    h = Math.max(2, h | 0);
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.hdr?.free();
    this.half?.free();
    this.dofT?.free();
    this.comp?.free();
    if (this.compFbo) {
      gl.deleteFramebuffer(this.compFbo);
      this.compFbo = null;
    }
    this.shaftT?.free();
    this.bloom.forEach((b) => b.free());
    this.hdr = target(w, h, { samples: this.q.msaa, depth: 'texture', filter: 'linear' });
    const hw = Math.max(1, w >> 1);
    const hh = Math.max(1, h >> 1);
    this.half = target(hw, hh, { filter: 'linear' });
    this.dofT = this.q.dof ? target(hw, hh, { filter: 'linear' }) : null;
    this.shaftT = target(Math.max(1, w >> 2), Math.max(1, h >> 2), { fmt: gl.R16F, filter: 'linear' });
    this.comp = null;
    if (this.q.dof) {
      this.comp = target(w, h, { filter: 'linear' });
      this.compFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.compFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.comp.tex, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.hdr.depth!, 0);
    }
    this.bloom = [];
    let bw = hw;
    let bh = hh;
    for (let i = 0; i < 5; i++) {
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
      this.bloom.push(target(bw, bh, { fmt: gl.R11F_G11F_B10F, filter: 'linear' }));
    }
  }
  render(
    cam: Camera,
    at: Atmosphere,
    focus: V3,
    time: number,
    wind: [number, number, number, number],
    sc: SceneDraw,
    fx: PostFx,
    wet = 0,
  ) {
    cam.aspect = this.w / this.h;
    cam.update();
    const expo = at.exposure * (fx.light ?? 1);
    const n = this.q.cascades;
    const size = this.q.shadow;
    const L = at.light;
    const split = [0, 0, 0, n];
    // ---- gölge kademeleri: odak çevresinde, teksele oturtulmuş küreler ----
    const right = new V3().crossVectors(new V3(0, 1, 0), L).normalize();
    const up = new V3().crossVectors(L, right);
    const outside = fx.interior < 0.999;
    for (let i = 0; i < n; i++) {
      const R = this.radii[n === 1 ? 1 : i]! * (n === 1 ? 0.7 : 1);
      const tex = (2 * R) / size;
      const c = focus.clone().addScaled(cam.fwd, i ? R * 0.55 : 0);
      const a = Math.round(c.dot(right) / tex) * tex;
      const b = Math.round(c.dot(up) / tex) * tex;
      const d = c.dot(L);
      split[i] = tex;
      const center = right.clone().scale(a).addScaled(up, b).addScaled(L, d);
      this.anchors[i]!.copy(center);
      const depth = R * 2 + 220;
      const eye = center
        .clone()
        .sub(cam.pos)
        .addScaled(L, depth * 0.5);
      const m = mul(ortho(-R, R, R, -R, 0, depth), lookMat(eye, L.clone().scale(-1), up));
      this.lightMats[i] = m;
      frame.set('uShadow', mul([0.5 / n, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, (i + 0.5) / n, 0.5, 0.5, 1], m), i * 16);
    }
    const rim = new V3(-L.x, 0, -L.z)
      .normalize()
      .addScaled(cam.fwd, 0.9)
      .add(new V3(0, 0.72, 0))
      .normalize();
    frame.set('uView', cam.view);
    frame.set('uProj', cam.proj);
    frame.set('uVP', cam.vp);
    frame.set('uCam', [cam.pos.x, cam.pos.y, cam.pos.z, time % 3600]);
    frame.set('uSunDir', [L.x, L.y, L.z, at.night]);
    frame.set('uSunCol', [...at.sunCol, at.sky[3]!]);
    frame.set('uRimDir', [rim.x, rim.y, rim.z, 0]);
    frame.set('uRimCol', [...at.rimCol, 0]);
    frame.set('uFogCol', [...at.fog, 0]);
    frame.set('uFogP', [at.fogDensity, 0.012, 30, 0.97]);
    frame.set('uWind', wind);
    frame.set('uMisc', [fx.vision, wet, 0.42, 1 / size]);
    frame.set('uSplit', split);
    frame.set('uAmb', [...at.amb, 0]);
    frame.set('uEnvK', [at.envK, 0.26 + 0.74 * fx.interior, expo, 0]);
    frame.set('uGoal', fx.goal ?? NONE);
    frame.set('uGoalC', fx.goalC ?? NONE); /* dışarıdaki göz kovanın içini karanlık görür */
    frame.upload();
    if (outside) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, size * n, size);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.6, 3);
      for (let i = 0; i < n; i++) {
        gl.viewport(i * size, 0, size, size);
        sc.shadow(this.lightMats[i]!, i, this.anchors[i]!, this.radii[n === 1 ? 1 : i]!);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    // ---- sahne ----
    bindTarget(this.hdr);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const dof = this.comp && cam.aperture > 0;
    sc.opaque();
    sc.background();
    if (!dof) sc.transparent();
    resolveTarget(this.hdr);
    // ---- son işlem ----
    gl.disable(gl.BLEND);
    this.pDown.set({
      uC: this.hdr.tex,
      uD: this.hdr.depth!,
      uP: [cam.focus, dof ? cam.aperture : 0, cam.near, cam.far],
      uPx: [1 / this.w, 1 / this.h],
    });
    fullscreen(this.pDown, this.half);
    if (dof) {
      this.pBokeh.set({
        uC: this.half!.tex,
        uPx: [1 / this.half!.w, 1 / this.half!.h],
        uR: this.h * 0.0135,
        uN: this.q.dof === 2 ? 40 : 18,
      });
      fullscreen(this.pBokeh, this.dofT);
      this.pComp.set({ uC: this.hdr.tex, uDof: this.dofT!.tex });
      fullscreen(this.pComp, this.comp); /* saydamlar bulanıklıktan sonra: kanatlar arka planla birlikte bulanmaz */
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.compFbo);
      gl.viewport(0, 0, this.w, this.h);
      gl.enable(gl.DEPTH_TEST);
      sc.transparent();
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
    if (this.q.bloom) {
      let src = this.half!;
      this.bloom.forEach((b, i) => {
        this.pBD.set({ t: src.tex, uPx: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 });
        fullscreen(this.pBD, b);
        src = b;
      });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = this.bloom.length - 1; i > 0; i--) {
        const s = this.bloom[i]!;
        this.pBU.set({ t: s.tex, uPx: [1 / s.w, 1 / s.h] });
        fullscreen(this.pBU, this.bloom[i - 1]!);
      }
      gl.disable(gl.BLEND);
    }
    const sp = cam.project(cam.pos.x + at.sun.x * 1000, cam.pos.y + at.sun.y * 1000, cam.pos.z + at.sun.z * 1000, 1, 1);
    let shaft = 0;
    if (sp && outside && this.q.dof && at.night < 0.5) {
      const e = Math.max(Math.abs(sp[0] - 0.5), Math.abs(sp[1] - 0.5));
      shaft = clamp(1.6 - e * 1.6) * (1 - fx.interior);
      if (shaft > 0.01) {
        this.pShaft.set({ uD: this.hdr.depth!, uSunUv: [sp[0], 1 - sp[1], 1], uAsp: cam.aspect });
        fullscreen(this.pShaft, this.shaftT);
      } else shaft = 0;
    }
    this.pFinal.set({
      uC: dof ? this.comp!.tex : this.hdr.tex,
      uBloom: this.q.bloom ? this.bloom[0]!.tex : this.black,
      uShaft: shaft ? this.shaftT!.tex : this.black,
      uK: [0, 0.055 * fx.bloom, shaft * 0.09, expo],
      uShaftCol: at.sunCol,
      uTint: fx.tint,
      uFx: [fx.vision, fx.hurt, fx.sat, time],
      uHit: fx.hit ?? NONE,
      uVig: [fx.vignette, this.w / this.h],
    });
    fullscreen(this.pFinal, null);
    void canvas;
    void invert;
  }
}
