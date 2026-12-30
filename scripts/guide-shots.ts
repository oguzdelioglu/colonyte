// Rehberin oyun kareleri: gerçek sunucu ve gerçek motorla, göstergesiz çekilir. Sessizdir, pencere açmaz.
// node scripts/guide-shots.ts [ad,ad,…]   → client/src/guide/img/<ad>.webp (cwebp gerekir)
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { Kind } from '../shared/constants.ts';
import { AREAS } from '../shared/wild.ts';
import { collectErrors, launch } from './browser.ts';
import { offsetFor, stage } from './stage.ts';

const only = (process.argv[2] ?? '').split(',').filter(Boolean);
const OUT = 'client/src/guide/img';
const RAW = '.shots/guide';
mkdirSync(OUT, { recursive: true });
mkdirSync(RAW, { recursive: true });
setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 110000).unref();
interface Shot {
  name: string;
  w: number;
  h: number /** oyuncunun duracağı yer */;
  tp?: number[];
  cell?: number;
  dev?: object[] /** her karede kamera: [x,y,z, hedef x,y,z, görüş açısı]; G oyundur */;
  view: string;
  wait?: number;
  hud?: boolean /** önce bu görevin gösterdiği yere gidilir */;
  seek?: string /** sahneye eklenen canlı: her karede çizilecek kayıt */;
  fake?: string;
}
/** Türün en yakın canlısı: S = {x,y,z,hx,hz}. Kamera onun önünden çapraz bakar. */
const beast = (kind: number, dist: number, high: number, up = 0, fov = 0.62, turn = 0.75) =>
  `(()=>{const v=G.pred.view;let b=null,bd=1e9;for(const [i,o] of G.net.remotes){if(o.net.kind!==${kind})continue;const s=G.seen(i);if(!s)continue;const d=Math.hypot(s.x-v.x,s.y-v.y,s.z-v.z);if(d<bd){bd=d;b=s}}if(!b)return null;const a=Math.atan2(b.hz,b.hx)+${turn};return [b.x+Math.cos(a)*${dist},b.y+${high},b.z+Math.sin(a)*${dist},b.x,b.y+${up},b.z,${fov}]})()`;
const area = (z: number, back: number, high: number, look = 6, turn = 0) => {
  const a = AREAS[z]!;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return `(()=>{const W=G.world,x=${a.x},z=${a.z},px=x+${(s * back).toFixed(1)},pz=z+${(c * back).toFixed(1)};return [px,Math.max(W.height(px,pz),W.water(px,pz))+${high},pz,x,Math.max(W.height(x,z),W.water(x,z))+${look},z,.86]})()`;
};
const me = (dx: number, dy: number, dz: number, fov = 0.6) =>
  `(()=>{const v=G.pred.view;return [v.x+${dx},v.y+${dy},v.z+${dz},v.x,v.y,v.z,${fov}]})()`;
const P = [720, 480] as const;
const Z = [800, 500] as const;
const SHOTS: Shot[] = [
  { name: 'hero', w: 1920, h: 900, tp: [-690, 74, 250], view: me(-5.4, 0.5, 3.4, 0.52) },
  {
    name: 'queen',
    w: 960,
    h: 600,
    cell: 17130,
    view: `(()=>{for(const [i,o] of G.net.remotes){if(o.net.kind!==2)continue;const s=G.seen(i);if(s)return [s.x+s.nx*4.4,s.y+.4,s.z+.9,s.x,s.y,s.z,.6]}return null})()`,
    wait: 1600,
  },
  {
    name: 'hud-tr',
    w: 1600,
    h: 900,
    tp: [150, 40, -170],
    view: '',
    hud: true,
    dev: [{ duty: 'nectar', set: { nectar: 0.35, pollen: 0.4 } }],
  },
  {
    name: 'hud-en',
    w: 1600,
    h: 900,
    tp: [150, 40, -170],
    view: '',
    hud: true,
    dev: [{ duty: 'nectar', set: { nectar: 0.35, pollen: 0.4 } }],
  },
  ...AREAS.slice(0, 8).map(
    (a, z): Shot => ({
      name: `zone${z}`,
      w: Z[0],
      h: Z[1],
      tp: [a.x, 0, a.z],
      view: area(
        z,
        [70, 80, 90, 190, 70, 230, 330, 260][z]!,
        [26, 48, 58, 150, 36, 120, 60, 90][z]!,
        [2, 26, 24, 104, 14, 50, 2, 60][z]!,
        [0.4, 2.4, -0.6, 2.7, 0.9, 0.7, 0.8, -0.5][z]!,
      ),
    }),
  ),
  {
    name: 'nest',
    w: Z[0],
    h: Z[1],
    tp: [1300, 80, -1000],
    view: `(()=>{const W=G.world,y=W.height(1300,-1090);return [1230,y+62,-960,1300,y+24,-1090,.8]})()`,
  },
  {
    name: 'crab',
    w: P[0],
    h: P[1],
    tp: [330, 40, 560],
    dev: [{ beast: Kind.crab, at: [0, 0, -6] }],
    view: beast(Kind.crab, 3.2, 1.5, 0.1),
    wait: 1800,
  },
  {
    name: 'mantis',
    w: P[0],
    h: P[1],
    tp: [-780, 60, 280],
    dev: [{ beast: Kind.mantis, at: [0, 0, -9] }],
    view: beast(Kind.mantis, 10, 4.5, 2),
    wait: 1800,
  },
  {
    name: 'dragonfly',
    w: P[0],
    h: P[1],
    tp: [950, 30, 800],
    dev: [{ beast: Kind.dragonfly, at: [0, 6, -20] }],
    view: beast(Kind.dragonfly, 8, 3, 0),
    wait: 700,
  },
  {
    name: 'lizard',
    w: P[0],
    h: P[1],
    tp: [720, 40, -160],
    dev: [{ beast: Kind.lizard, at: [0, 0, -30] }],
    view: beast(Kind.lizard, 13, 5, 0.6),
    wait: 1500,
  },
  { name: 'frog', w: P[0], h: P[1], tp: [950, 40, 800], view: beast(Kind.frog, 12, 4.5, 1), wait: 1800 },
  {
    name: 'spider',
    w: P[0],
    h: P[1],
    tp: [0, 0, 0],
    view: `(()=>{const w=G.world.webs[0];return [w.x+w.nx*21+4,w.y-2,w.z+w.nz*21+4,w.x,w.y,w.z,.66]})()`,
  },
  { name: 'ant', w: P[0], h: P[1], tp: [900, 60, -900], seek: 'ant', view: beast(Kind.ant, 2.4, 1.3, 0), wait: 1500 },
  {
    name: 'moth',
    w: P[0],
    h: P[1],
    cell: 17130,
    fake: `(()=>{const c=G.world.cell(17130+124);return {kind:10,x:c[0]+c[3]*.3,y:c[1],z:c[2],nx:c[3],ny:0,nz:0,hx:0,hy:.5,hz:.86}})()`,
    view: `(()=>{const c=G.world.cell(17130+124);return [c[0]+c[3]*3.8,c[1]+.6,c[2]+1.4,c[0],c[1],c[2],.62]})()`,
    wait: 900,
  },
  {
    name: 'bird',
    w: P[0],
    h: P[1],
    tp: [100, 250, 0],
    fake: '{kind:5,mode:0,x:140,y:330,z:-60,vx:90,vy:6,vz:20,hx:.97,hy:.06,hz:.22}',
    view: '[168,322,-22,140,330,-60,.62]',
  },
  {
    name: 'cells',
    w: 960,
    h: 600,
    cell: 17130,
    view: `(()=>{const c=G.world.cell(17130);return [c[0]+c[3]*5.2,c[1]+.6,c[2]+.4,c[0],c[1],c[2],.62]})()`,
    wait: 1500,
  },
  {
    name: 'grub',
    w: P[0],
    h: P[1],
    tp: [0, 40, -230],
    dev: [{ beast: Kind.grub, at: [0, 0, -4] }],
    view: beast(Kind.grub, 2.8, 1.2, 0),
    wait: 1500,
  },
  {
    name: 'hornet',
    w: P[0],
    h: P[1],
    tp: [260, 60, -420],
    dev: [{ hornet: [6, 1, -10], still: 1 }],
    view: beast(Kind.hornet, 5.8, 0.9, -0.2, 0.6, 1.1),
    wait: 900,
  },
];
const [S, b] = await Promise.all([
  stage({ TIME_OFFSET: String(offsetFor(1.38, Number(process.env.DAY ?? 0.38))) }),
  launch(true),
]);
const errs: string[][] = [];
async function take(p: Page, s: Shot) {
  const ev = (js: string) => p.evaluate(js);
  const dev = (o: object) => ev(`game.net.send(${JSON.stringify({ t: 'dev', ...o })})`);
  await p.setViewportSize({ width: s.w, height: s.h });
  await ev(`document.documentElement.classList.toggle('foto',${!s.hud});window.shot=window.fake=null`);
  await dev({ set: { age: 22, energy: 92, hp: 100, heat: 36, nectar: 0, pollen: 0.5 }, duty: 'free' });
  if (s.name === 'spider')
    s.tp = (await ev('(()=>{const w=game.world.webs[0];return [w.x+w.nx*60,w.y+16,w.z+w.nz*60]})()')) as number[];
  if (s.cell) await dev({ cell: s.cell });
  else if (s.tp) {
    const [x, y, z] = s.tp as [number, number, number];
    await dev({
      tp: [
        x,
        (y || 70) + ((await ev(`Math.max(game.world.height(${x},${z}),game.world.water(${x},${z}))`)) as number),
        z,
      ],
    });
  }
  if (s.seek) {
    await p.waitForTimeout(400);
    await dev({ beast: Kind.ant, zone: 7 });
    await dev({ duty: s.seek });
    await p.waitForFunction(`game.guide.duty&&game.guide.duty.k==='${s.seek}'&&game.guide.duty.at`, undefined, {
      timeout: 5000,
    });
    const q = (await ev('game.guide.duty.at')) as number[];
    await dev({ tp: [q[0]! + 14, q[1]! + 5, q[2]! + 6] });
  }
  await p.waitForTimeout(700);
  for (const d of s.dev ?? []) await dev(d);
  await ev(`window.fake=${s.fake ? `(G)=>(${s.fake})` : 'null'};window.shot=${s.view ? `(G)=>${s.view}` : 'null'}`);
  await p.waitForTimeout(s.wait ?? 1100);
  if (s.hud) await ev('hud.fest.clear()');
  await ev('window.run=false');
  await p.screenshot({ path: `${RAW}/${s.name}.png` });
  await ev('window.run=true');
  const r = spawnSync('cwebp', [
    '-quiet',
    '-q',
    s.w > 1000 ? '80' : '78',
    '-m',
    '6',
    '-sharp_yuv',
    `${RAW}/${s.name}.png`,
    '-o',
    `${OUT}/${s.name}.webp`,
  ]);
  if (r.status) console.log(s.name, String(r.stderr));
}
try {
  const all = SHOTS.filter((s) => !only.length || only.includes(s.name));
  const en = all.filter((s) => s.name.endsWith('-en'));
  const tr = all.filter((s) => !en.includes(s));
  const m = Math.min(3, tr.length);
  await Promise.all(
    Array.from({ length: m + (en.length ? 1 : 0) }, async (_, w) => {
      const list = w < m ? tr : en;
      const [k, n] = w < m ? [w, m] : [0, 1];
      const p = await (await b.newContext({ locale: list === en ? 'en-US' : 'tr-TR' })).newPage();
      errs.push(collectErrors(p));
      await p.goto(`${S.url}/?auto=Mira&manual&q=high`);
      await p.waitForFunction('window.ready===true&&game.joined&&game.net.self', undefined, { timeout: 40000 });
      await p.addStyleTag({ content: '.foto body>*:not(#c){visibility:hidden!important}' });
      await p.evaluate(
        `(()=>{window.run=true;const G=game;G.effects.mark=()=>{};G.rim=()=>undefined;const C=G.cam,real=C.update.bind(C);C.update=(...a)=>{const s=window.shot&&window.shot(G);real(...a);if(!s)return;const c=C.cam,q=[s[3]-s[0],s[4]-s[1],s[5]-s[2]],l=Math.hypot(...q);c.pos.set(s[0],s[1],s[2]);c.fwd.set(q[0]/l,q[1]/l,q[2]/l);c.up.set(0,1,0);c.fov=s[6];c.focus=l;c.near=.08;C.hide=0};const K=G.scene.critters,bg=K.begin.bind(K);K.begin=(dt)=>{bg(dt);const q=window.fake&&window.fake(G);if(q)K.add({id:9001,vx:0,vy:0,vz:0,nx:0,ny:1,nz:0,hx:1,hy:0,hz:0,mode:1,act:0,actT:0,sp:0,...q},C.cam,.033,null)};let l=performance.now();const f=n=>{requestAnimationFrame(f);const dt=Math.min(.1,(n-l)/1000);l=n;if(window.run)step(dt)};requestAnimationFrame(f)})()`,
      );
      for (let i = k; i < list.length; i += n)
        await take(p, list[i]!).catch((e) => console.log(list[i]!.name, String(e.message).split('\n')[0]));
    }),
  );
} finally {
  await b.close();
  await S.close();
}
const bad = [...new Set(errs.flat())];
if (bad.length) console.log('KONSOL', bad.slice(0, 4).join('\n').slice(0, 800));
console.log('tamam');
process.exit(0);
