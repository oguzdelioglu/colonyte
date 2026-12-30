// Arı stüdyosu: bütün hareketler, LOD'lar ve kalabalık testi tek sayfada. ?golden ise orijinalle karşılaştırma kipi.
import { initGL, caps, canvas as cv, gl, Program, drawVerts, stats } from './engine/gl.ts';
import { buildModel, buildWing, buildBump } from './bee/assets.ts';
import { BeeRenderer } from './bee/renderer.ts';
import { Portrait } from './bee/portrait.ts';
import { Crew, SP, type Actor } from './bee/crew.ts';
import { Camera, Pipeline } from './engine/pipeline.ts';
import { detectQuality } from './engine/quality.ts';
import { EnvMap } from './engine/pmrem.ts';
import { ENV, FOG, NOISE, PBR, SHADOW } from './engine/light.ts';
import { Sky, atmosphere, envSky } from './world/sky.ts';
import { HIVE_SKY } from './world/hive-light.ts';
import { V3, TAU, clamp } from './engine/math.ts';
import { Act, ACT_NAMES, Mode } from '../../shared/actions.ts';
import type { AnimInput } from './bee/animator.ts';

const canvas = document.getElementById('c') as HTMLCanvasElement,
  q = new URLSearchParams(location.search),
  $ = (id: string) => document.getElementById(id)!;
async function golden() {
  $('load').remove();
  canvas.width = 1920;
  canvas.height = 1080;
  initGL(canvas, { preserveDrawingBuffer: true });
  const t0 = performance.now();
  const [bee, fore, hind, bump] = await Promise.all([
    buildModel('bee', { q: 1, hair: 1 }),
    buildWing(false, 2048, 1024, true),
    buildWing(true, 2048, 1024, true),
    buildBump(),
  ]);
  const r = new BeeRenderer(4, bump, true);
  r.addSpecies([bee], [fore, hind], [2048, 1024], 8, [1, 1, 1]);
  const p = new Portrait(r, 1920, 1080);
  Object.assign(window, {
    goldenDraw: (t: number, N: number, s: number) => p.draw(t, N, s),
    goldenInfo: {
      buildMs: performance.now() - t0,
      hairs: bee.hair?.count,
      tris: bee.mesh.index.length / 3,
      renderer: caps.renderer,
    },
  });
  p.draw(0, 8, 0.016);
}

const HILL = 'float hill(vec2 p){return uK*(.30*sin(p.x*.55)*cos(p.y*.47)+.11*sin(p.x*1.7+p.y*1.3));}';
const hill = (x: number, z: number, k: number) =>
  k * (0.3 * Math.sin(x * 0.55) * Math.cos(z * 0.47) + 0.11 * Math.sin(x * 1.7 + z * 1.3));
const FLOOR_V = `uniform float uK;out vec3 vP,vW;${HILL}void main(){int c=gl_VertexID/6,k=gl_VertexID%6;vec2 g=vec2(c%240,c/240)+vec2(k==1||k==2||k==4,k==2||k==4||k==5);vec2 p=(g-120.)*.25;p*=1.+step(28.,max(abs(p.x),abs(p.y)))*30.;float y=hill(p);vW=vec3(p.x,y,p.y);vP=vW-uCam.xyz;gl_Position=uVP*vec4(vP,1.);}`;
const FLOOR_F = `in vec3 vP,vW;out vec4 o;uniform float uK;${NOISE}${SHADOW}${FOG}${PBR}${ENV}${HILL}
void main(){vec2 p=vW.xz;float e=.02;vec3 N=normalize(vec3(hill(p-vec2(e,0.))-hill(p+vec2(e,0.)),2.*e,hill(p-vec2(0.,e))-hill(p+vec2(0.,e))));float n=fbm2(p*2.3),m=fbm2(p*11.);
 vec3 a=mix(vec3(.050,.034,.017),vec3(.115,.078,.036),n);a=mix(a,vec3(.040,.066,.012),smoothstep(.40,.60,fbm2(p*.9+4.)));a*=.6+.8*m;float b=.35;N=normalize(N+b*vec3(vnoise(p*17.)-.5,0.,vnoise(p*17.+9.)-.5));
 vec3 c=a*(uSunCol.rgb*max(dot(N,uSunDir.xyz),0.)*sunShadow(vP,vec3(0.,1.,0.))/PI+envAt(N,1.,0.)*.9);o=vec4(applyFog(c,vP),1.);}`;

interface Cell {
  a: Actor;
  act: number;
  mode: number;
  x: number;
  z: number;
  name: string;
  path: 'none' | 'eight' | 'walk' | 'dive' | 'roam';
  seed: number;
}
const TITLES: Record<string, string> = {
  none: 'Dinlenme',
  drink: 'Nektar içme',
  pollen: 'Polen toplama',
  pack: 'Polen paketleme',
  groom: 'Temizlenme',
  sting: 'Sokma',
  bite: 'Isırma',
  waggle: 'Salınım dansı',
  fan: 'Yelpazeleme',
  shiver: 'Isınma titremesi',
  feed: 'Ağızdan besleme',
  build: 'Petek örme',
  clean: 'Hücre temizliği',
  emerge: 'Hücreden çıkış',
  guard: 'Bekçi duruşu',
  struggle: 'Çırpınma',
  carry: 'Taşıma',
  sleep: 'Uyku',
  nurse: 'Larva besleme',
  danceTurn: 'Dans dönüşü',
  sniff: 'Koklama',
  hawk: 'Pusuda asılma',
};

async function studio() {
  initGL(canvas);
  const quality = detectQuality(q.get('q')),
    crew = await Crew.load(quality, (d, n) => {
      $('load').textContent = `Arı hazırlanıyor… %${Math.round((d / n) * 100)}`;
    });
  const pipe = new Pipeline(quality),
    sky = new Sky(),
    env = new EnvMap(envSky),
    hive = new EnvMap(HIVE_SKY),
    floor = new Program('floor', FLOOR_V, FLOOR_F),
    cam = new Camera();
  const S = {
    view: 'tek' as 'tek' | 'galeri' | 'kalabalik',
    sp: 0 as number,
    act: 0,
    mode: Mode.fly as number,
    path: 'none' as Cell['path'],
    day: 0.4,
    cloud: 0.15,
    hill: 1,
    age: 0,
    wet: 0,
    pollen: 0.7,
    nectar: 0,
    dust: 0.2,
    slow: 1,
    yaw: 0.65,
    pitch: 0.28,
    dist: 6.2,
    aperture: 1,
    inside: 0,
    heat: 0,
    wear: 0,
    count: 40,
    auto: true,
    res: Math.min(devicePixelRatio, quality.dpr),
  };
  let cells: Cell[] = [],
    time = 0,
    gpu = 0;
  const labels = $('labels');
  const cell = (
    sp: number,
    act: number,
    mode: number,
    x: number,
    z: number,
    name: string,
    path: Cell['path'],
    seed: number,
  ): Cell => ({ a: crew.actor(sp, seed), act, mode, x, z, name, path, seed });
  const rebuild = () => {
    cells = [];
    labels.replaceChildren();
    crew.hero = null;
    let at = atmosphere(S.day, S.cloud, S.wet, 1, 0);
    env.bake({ uSky: at.sky });
    hive.bake({ uHiveSky: [0.8, 0.85, 0.8, 0.6] });
    if (S.view === 'tek') {
      cells.push(cell(S.sp, S.act, S.mode, 0, 0, '', S.path, 1));
      crew.hero = cells[0]!.a;
      if (S.act === Act.feed) cells.push(cell(0, Act.drink, S.mode, -1.86, 0, '', 'none', 5));
    } else if (S.view === 'galeri') {
      const list: [string, number, number, Cell['path']][] = [
        ['Asılı kalma', 0, Mode.fly, 'none'],
        ['Seyir uçuşu', 0, Mode.fly, 'eight'],
        ['Yürüyüş', 0, Mode.walk, 'walk'],
        ...ACT_NAMES.filter((n) => !['none', 'danceTurn', 'nurse', 'hawk'].includes(n)).map(
          (n): [string, number, number, Cell['path']] => [
            TITLES[n]!,
            Act[n],
            n === 'sting' || n === 'struggle' ? (n === 'struggle' ? Mode.held : Mode.fly) : Mode.walk,
            'none',
          ],
        ),
        ['Yaralı', 0, Mode.down, 'none'],
        ['Ölü', 0, Mode.dead, 'none'],
        ['Isı topu', 0, Mode.cling, 'none'],
      ];
      list.forEach(([n, act, mode, path], i) => {
        const c = cell(S.sp, act, mode, ((i % 6) - 2.5) * 3.4, (Math.floor(i / 6) - 1.5) * 3.1, n, path, i + 1);
        cells.push(c);
        const e = document.createElement('div');
        e.className = 'lb';
        e.textContent = n;
        labels.append(e);
      });
    } else {
      for (let i = 0; i < S.count; i++) {
        const h = i % 9 === 8 ? 1 : 0,
          w = i % 3 === 2;
        const c = cell(h, 0, w ? Mode.walk : Mode.fly, 0, 0, '', w ? 'walk' : 'roam', i * 1.37 + 0.5);
        cells.push(c);
      }
      crew.hero = cells[0]!.a;
    }
  };
  const ground = (x: number, _y: number, z: number, o: number[]) => {
    const k = S.view === 'galeri' ? 0 : S.hill,
      e = 0.02;
    o[0] = x;
    o[1] = hill(x, z, k);
    o[2] = z;
    let nx = hill(x - e, z, k) - hill(x + e, z, k),
      nz = hill(x, z - e, k) - hill(x, z + e, k);
    const l = 1 / Math.hypot(nx, 2 * e, nz);
    o[3] = nx * l;
    o[4] = 2 * e * l;
    o[5] = nz * l;
  };
  const g = [0, 0, 0, 0, 1, 0];
  const place = (c: Cell, i: AnimInput, t: number, dt: number) => {
    i.act = c.act;
    i.mode = c.mode;
    i.actT = c.act === Act.sting ? t % 1.6 : c.act === Act.bite ? t % 0.8 : t;
    i.age = S.age;
    i.wet = S.wet;
    i.pollen = S.pollen;
    i.nectar = S.nectar;
    i.dust = S.dust;
    i.inside = S.inside;
    i.heat = S.heat;
    i.wear = S.wear;
    i.pollenColor = [0.72, 0.36, 0.03];
    i.ttc = 9;
    if (dt <= 0) return;
    const ox = i.x,
      oy = i.y,
      oz = i.z,
      sc = c.a.anim.plan.scale,
      st = c.a.anim.plan.stand * sc;
    let x = c.x,
      y = 0,
      z = c.z,
      fx = -1,
      fz = 0,
      fy = 0;
    const s = c.seed;
    if (c.path === 'walk') {
      const R = S.view === 'galeri' ? 0.9 : S.view === 'tek' ? 2.6 : 3 + ((s * 2.7) % 9),
        v = 3.6,
        a = (t * v) / R + s;
      x += Math.cos(a) * R;
      z += Math.sin(a) * R;
      fx = -Math.sin(a);
      fz = Math.cos(a);
    } else if (c.path === 'eight') {
      const R = S.view === 'galeri' ? 0.75 : 26,
        w = S.view === 'galeri' ? 2.6 : 1.55,
        a = t * w;
      x += Math.sin(a) * R;
      z += Math.sin(a * 2) * R * 0.45;
      y = Math.sin(a * 1.3) * R * 0.12;
      const dx = Math.cos(a),
        dz = Math.cos(a * 2) * 0.9,
        l = Math.hypot(dx, dz);
      fx = dx / l;
      fz = dz / l;
    } else if (c.path === 'dive') {
      const a = (t % 5) / 5;
      y = 7 * (1 - clamp(a * 1.6)) ** 2;
      x += 10 * (1 - clamp(a * 1.6)) ** 1.5;
      if (a > 0.625) i.mode = Mode.walk;
      i.ttc = a < 0.625 ? (0.625 - a) * 5 : 0;
    } else if (c.path === 'roam') {
      const a = t * (0.5 + (s % 1) * 0.5) + s * 9;
      x = Math.sin(a) * (6 + ((s * 3.1) % 14));
      z = Math.sin(a * 1.31 + s) * (6 + ((s * 5.7) % 14));
      y = 1.5 + 2.6 * (1 + Math.sin(a * 0.9 + s * 2));
      const b = a + 0.02,
        dx = Math.sin(b) * (6 + ((s * 3.1) % 14)) - x,
        dz = Math.sin(b * 1.31 + s) * (6 + ((s * 5.7) % 14)) - z,
        l = Math.hypot(dx, dz) || 1;
      fx = dx / l;
      fz = dz / l;
    }
    if (i.mode === Mode.fly || i.mode === Mode.held) {
      i.x = x;
      i.y = 1.35 + y + (S.view === 'galeri' ? -0.35 : 0) + hill(x, z, 0);
      i.z = z;
      i.fx = fx;
      i.fy = fy;
      i.fz = fz;
      i.ux = 0;
      i.uy = 1;
      i.uz = 0;
    } else {
      ground(x, 0, z, g);
      i.ux = g[3]!;
      i.uy = g[4]!;
      i.uz = g[5]!;
      const d = fx * i.ux + fz * i.uz;
      fx -= i.ux * d;
      fy = -i.uy * d;
      fz -= i.uz * d;
      const l = Math.hypot(fx, fy, fz);
      i.fx = fx / l;
      i.fy = fy / l;
      i.fz = fz / l;
      i.x = g[0]! + i.ux * st;
      i.y = g[1]! + i.uy * st;
      i.z = g[2]! + i.uz * st;
    }
    if (time < 0.1) {
      i.vx = i.vy = i.vz = 0;
    } else {
      i.vx = (i.x - ox) / dt;
      i.vy = (i.y - oy) / dt;
      i.vz = (i.z - oz) / dt;
    }
  };
  const focus = new V3(),
    render = (dt: number) => {
      time += dt * S.slow;
      const w = Math.round(innerWidth * S.res),
        h = Math.round(innerHeight * S.res);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      pipe.resize(w, h);
      for (const c of cells) place(c, c.a.input, time, dt * S.slow);
      const hero = cells[0]!.a.input;
      if (S.view === 'tek') focus.set(hero.x, hero.y, hero.z);
      else if (S.view === 'galeri') focus.set(0, 0.2, 0.2);
      else focus.set(0, 2.4, 0);
      if (S.view === 'tek' && S.path === 'dive') focus.set(0, 1, 0);
      const D = S.view === 'galeri' ? 15 : S.view === 'kalabalik' ? 24 : S.dist * (S.sp === 1 ? 1.75 : 1),
        pit = S.view === 'galeri' ? 0.86 : S.pitch,
        yaw = S.view === 'galeri' ? 0 : S.yaw;
      cam.pos.set(
        focus.x + Math.sin(yaw) * Math.cos(pit) * D,
        focus.y + Math.sin(pit) * D,
        focus.z + Math.cos(yaw) * Math.cos(pit) * D,
      );
      const gy = hill(cam.pos.x, cam.pos.z, S.hill) + 0.3;
      if (cam.pos.y < gy) cam.pos.y = gy;
      cam.fwd.copy(focus).sub(cam.pos).normalize();
      cam.fov = S.view === 'tek' ? 0.42 : 0.8;
      cam.focus = focus.clone().sub(cam.pos).length();
      cam.aperture = S.view === 'tek' ? S.aperture * 2.4 : 0.4;
      cam.aspect = w / h;
      cam.update();
      const at = atmosphere(S.day, S.cloud, S.wet, 1, time);
      crew.begin(cam, h);
      for (const c of cells) crew.add(c.a, dt * S.slow, time, ground);
      crew.finish();
      const u = { uShadowMap: pipe.shadowTex, uEnv: env.tex, uEnvHive: hive.tex };
      stats.calls = stats.tris = 0;
      pipe.render(
        cam,
        at,
        focus,
        time,
        [1, 0, 0.4, 1],
        {
          shadow: (m, _i, c, R) => crew.shadow(m, c, R),
          opaque: () => {
            crew.opaque(u);
            gl.disable(gl.CULL_FACE);
            floor.set({ ...u, uK: S.view === 'galeri' ? 0 : S.hill });
            drawVerts(240 * 240 * 6);
          },
          background: () => sky.draw(at, cam.rays()),
          transparent: () => crew.transparent(u),
        },
        { vision: 0, hurt: 0, sat: 1.06, vignette: 0.55, tint: [1, 1, 1], interior: S.inside, bloom: 1 },
        S.wet,
      );
      const ls = labels.children;
      if (ls.length)
        cells.forEach((c, k) => {
          const p = cam.project(c.x, 0, c.z + 1.15, innerWidth, innerHeight);
          if (p) (ls[k] as HTMLElement).style.cssText = `left:${p[0]}px;top:${p[1]}px`;
        });
    };

  // ---- panel ----
  const panel = $('p');
  const group = (title: string, items: [string, () => boolean, () => void][]) => {
    const h = document.createElement('h2');
    h.textContent = title;
    const g = document.createElement('div');
    g.className = 'g';
    for (const [n, on, go] of items) {
      const b = document.createElement('button');
      b.textContent = n;
      b.onclick = () => {
        go();
        rebuild();
        sync();
      };
      syncs.push(() => b.classList.toggle('on', on()));
      g.append(b);
    }
    panel.append(h, g);
  };
  const syncs: (() => void)[] = [],
    sync = () => syncs.forEach((f) => f()),
    slider = (
      name: string,
      key: 'day' | 'age' | 'wet' | 'pollen' | 'nectar' | 'slow' | 'aperture' | 'dust' | 'wear' | 'cloud' | 'heat',
      min: number,
      max: number,
    ) => {
      const l = document.createElement('label'),
        r = document.createElement('input');
      r.type = 'range';
      r.min = String(min);
      r.max = String(max);
      r.step = '0.01';
      r.value = String(S[key]);
      r.oninput = () => {
        S[key] = +r.value;
        if (key === 'day' || key === 'cloud') env.bake({ uSky: atmosphere(S.day, S.cloud, S.wet, 1, 0).sky });
      };
      l.append(name, r);
      panel.append(l);
    };
  {
    const h = document.createElement('h1');
    h.textContent = 'Arı stüdyosu';
    panel.append(h);
  }
  group('Görünüm', [
    [
      'Tek arı',
      () => S.view === 'tek',
      () => {
        S.view = 'tek';
      },
    ],
    [
      'Bütün hareketler',
      () => S.view === 'galeri',
      () => {
        S.view = 'galeri';
      },
    ],
    [
      '40 arı',
      () => S.view === 'kalabalik',
      () => {
        S.view = 'kalabalik';
      },
    ],
  ]);
  group('Tür', [
    [
      'Bal arısı',
      () => S.sp === 0,
      () => {
        S.sp = SP.bee;
      },
    ],
    [
      'Eşek arısı',
      () => S.sp === 1,
      () => {
        S.sp = SP.hornet;
      },
    ],
    [
      'Kraliçe',
      () => S.sp === 2,
      () => {
        S.sp = SP.queen;
      },
    ],
  ]);
  const go = (mode: number, act: number, path: Cell['path']) => () => {
      S.view = 'tek';
      S.mode = mode;
      S.act = act;
      S.path = path;
    },
    is = (mode: number, act: number, path: Cell['path']) => () =>
      S.view === 'tek' && S.mode === mode && S.act === act && S.path === path;
  group(
    'Hareket',
    (
      [
        ['Asılı kalma', Mode.fly, 0, 'none'],
        ['Uçuş', Mode.fly, 0, 'eight'],
        ['Konma', Mode.fly, 0, 'dive'],
        ['Yürüyüş', Mode.walk, 0, 'walk'],
        ['Yaralı', Mode.down, 0, 'none'],
        ['Ölü', Mode.dead, 0, 'none'],
        ['Isı topu', Mode.cling, 0, 'none'],
      ] as const
    ).map(([n, m, a, p]): [string, () => boolean, () => void] => [n, is(m, a, p), go(m, a, p)]),
  );
  group(
    'Eylem',
    ACT_NAMES.map((n): [string, () => boolean, () => void] => {
      const m = n === 'struggle' ? Mode.held : n === 'sting' || n === 'hawk' ? Mode.fly : Mode.walk;
      return [TITLES[n]!, is(m, Act[n], 'none'), go(m, Act[n], 'none')];
    }),
  );
  slider('Saat', 'day', 0, 1);
  slider('Bulut', 'cloud', 0, 1);
  slider('Ağır çekim', 'slow', 0.02, 1);
  slider('Yaş', 'age', 0, 1);
  slider('Kanat yıpranması', 'wear', 0, 1);
  slider('Islaklık', 'wet', 0, 1);
  slider('Polen yükü', 'pollen', 0, 1);
  slider('Polen tozu', 'dust', 0, 1);
  slider('Nektar', 'nectar', 0, 1);
  slider('Isı', 'heat', 0, 1);
  slider('Diyafram', 'aperture', 0, 2);
  let drag: [number, number] | null = null;
  canvas.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    S.yaw -= (e.clientX - drag[0]) * 0.006;
    S.pitch = clamp(S.pitch + (e.clientY - drag[1]) * 0.006, -0.35, 1.45);
    drag = [e.clientX, e.clientY];
  };
  canvas.onpointerup = () => {
    drag = null;
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    S.dist = clamp(S.dist * Math.exp(e.deltaY * 0.001), 2, 40);
  };
  rebuild();
  sync();
  $('load').remove();
  if (!q.has('bare')) {
    panel.hidden = false;
    $('s').hidden = false;
  }
  const px = new Uint8Array(4),
    bench = (n: number) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const t = performance.now();
      let cpu = 0;
      for (let i = 0; i < n; i++) {
        const a = performance.now();
        render(1 / 60);
        cpu += performance.now() - a;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      }
      return { ms: (performance.now() - t) / n, cpu: cpu / n, calls: stats.calls, tris: stats.tris };
    };
  Object.assign(window, {
    studio: {
      S,
      rebuild,
      render,
      bench,
      step: (n: number, dt = 1 / 60) => {
        for (let i = 0; i < n; i++) render(dt);
      },
      reset: () => {
        time = 0;
        rebuild();
      },
      slip: () =>
        Math.max(
          ...cells.map((c) => {
            const s = c.a.anim.slip;
            c.a.anim.slip = 0;
            return s;
          }),
        ),
      cells: () => cells,
    },
  });
  let last = performance.now(),
    fps = 0,
    n = 0,
    t0 = last,
    cpu = 0;
  const loop = (now: number) => {
    if (S.auto) {
      const dt = Math.min(0.05, (now - last) / 1000),
        a = performance.now();
      render(dt);
      cpu += performance.now() - a;
    }
    last = now;
    n++;
    if (now - t0 > 500) {
      fps = (n * 1000) / (now - t0);
      $('s').textContent =
        `${fps.toFixed(0)} FPS   CPU ${(cpu / n).toFixed(1)} ms\n${cv.width}×${cv.height}  kalite: ${quality.name}\n${(stats.tris / 1e6).toFixed(2)} M üçgen  ${stats.calls} çağrı\nayak kayması ${Math.max(...cells.map((c) => c.a.anim.slip)).toFixed(4)}`;
      n = 0;
      cpu = 0;
      t0 = now;
    }
    requestAnimationFrame(loop);
  };
  void gpu;
  void TAU;
  requestAnimationFrame(loop);
}
(q.has('golden') ? golden() : studio()).then(
  () => {
    (window as any).ready = true;
  },
  (e) => {
    console.error(e);
    $('load').textContent = String(e);
  },
);
