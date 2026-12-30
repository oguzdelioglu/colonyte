// README görselleri: logolu üst resim ve oyunun içinden kısa bir hareketli kayıt. Sessizdir, pencere açmaz.
// node scripts/readme-media.ts [banner,clip]   → .github/media/ (cwebp, img2webp ve ffmpeg gerekir)
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { logo } from '../client/src/ui/dom.ts';
import { Kind } from '../shared/constants.ts';
import { collectErrors, launch } from './browser.ts';
import { offsetFor, stage } from './stage.ts';

const only = (process.argv[2] ?? 'banner,clip').split(','),
  OUT = '.github/media',
  RAW = '.shots/readme';
mkdirSync(OUT, { recursive: true });
mkdirSync(RAW, { recursive: true });
setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 100000).unref();
const run = (c: string, a: string[]) => {
  const r = spawnSync(c, a, { maxBuffer: 1 << 26 });
  if (r.status) {
    console.log(c, String(r.stderr).slice(-600));
    process.exit(1);
  }
};
const b = await launch(true);

if (only.includes('banner')) {
  const p = await b.newPage({ viewport: { width: 1600, height: 640 } }),
    font = readFileSync('client/public/fonts/rubik-latin.woff2').toString('base64'),
    pic = readFileSync('client/src/guide/img/hero.webp').toString('base64');
  await p.setContent(
    `<style>@font-face{font-family:Rubik;src:url(data:font/woff2;base64,${font});font-weight:300 900}body{margin:0;width:1600px;height:640px;position:relative;overflow:hidden;background:#14160b;font-family:Rubik;color:#fff4d9}img{position:absolute;width:1700px;left:0;top:-90px}i{position:absolute;inset:0;background:linear-gradient(90deg,rgb(13 15 6/.9),rgb(13 15 6/.55) 36%,transparent 62%)}div{position:absolute;left:84px;top:218px;width:560px}.logo{display:block;width:560px;fill:none;stroke:#fff4d9;stroke-width:7;stroke-linecap:round;stroke-linejoin:round;overflow:visible}.logo .o{stroke:#f5b335}.logo .lq{fill:#f5b335;stroke:none;opacity:.5}p{margin:34px 0 0;font-size:36px;font-weight:500;letter-spacing:-.01em}</style><img src="data:image/webp;base64,${pic}"><i></i><div>${logo()}<p>Live the life of a bee</p></div>`,
  );
  await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
  await p.screenshot({ path: `${RAW}/banner.png` });
  run('cwebp', ['-quiet', '-q', '84', '-m', '6', '-sharp_yuv', `${RAW}/banner.png`, '-o', `${OUT}/banner.webp`]);
  await p.close();
}

if (only.includes('clip')) {
  const W = 800,
    H = 450,
    FPS = 11,
    S = await stage({ TIME_OFFSET: String(offsetFor(1.38, 0.56)) }),
    errs: string[] = [];
  /** Kamera: G oyundur, t çekimin başından beri geçen süre. Boş görünüm oyunun kendi kamerasıdır. */
  const near = (kind: number, d: number, up: number, turn: number, fov: number) =>
    `(()=>{const v=G.pred.view;let q=null,bd=1e9;for(const [i,o] of G.net.remotes){if(o.net.kind!==${kind})continue;const s=G.seen(i);if(!s)continue;const l=Math.hypot(s.x-v.x,s.y-v.y,s.z-v.z);if(l<bd){bd=l;q=s}}if(!q)return null;const a=Math.atan2(q.hz,q.hx)+${turn}+t*.12;return [q.x+Math.cos(a)*${d},q.y+${up},q.z+Math.sin(a)*${d},q.x,q.y,q.z,${fov}]})()`;
  /** Uçan arının önünden ve yanından: yön oyuncunun baktığı açıdır, sağ ya da sol tarafı seçilir. */
  const side = (yaw: number, k: number) => {
    const f = [-Math.sin(yaw), -Math.cos(yaw)],
      r = [-f[1]! * k, f[0]! * k];
    return `(()=>{const v=G.pred.view,a=3.1-t*.5,b=2.5+t*.25;return [v.x+${f[0]!.toFixed(3)}*a+${r[0]!.toFixed(3)}*b,v.y+.7,v.z+${f[1]!.toFixed(3)}*a+${r[1]!.toFixed(3)}*b,v.x,v.y,v.z,.6]})()`;
  };
  const cuts: {
    name: string;
    s: number;
    tp?: number[];
    cell?: number;
    yaw?: number;
    keys?: string[];
    dev?: object[];
    view?: string;
    settle: number /** kayıttan önce akan süre */;
    lead?: number;
  }[] = [
    { name: 'ucus', s: 3, tp: [40, 44, -60], yaw: -2.5, keys: ['w'], view: side(-2.5, 1), settle: 900 },
    {
      name: 'kralice',
      s: 2.4,
      cell: 17130,
      view: `(()=>{for(const [i,o] of G.net.remotes){if(o.net.kind!==2)continue;const s=G.seen(i);if(s)return [s.x+s.nx*4.6,s.y+.4+t*.1,s.z+1.1-t*.25,s.x,s.y,s.z,.6]}return null})()`,
      settle: 1500,
    },
    { name: 'lavanta', s: 2.8, tp: [-780, 52, 330], yaw: 0.6, keys: ['w'], view: side(0.6, -1), settle: 900 },
    {
      name: 'esek',
      s: 2.6,
      tp: [260, 60, -420],
      dev: [{ hornet: [6, 1, -10], still: 1 }],
      view: near(Kind.hornet, 5.6, 0.8, 0.5, 0.6),
      settle: 900,
      lead: 900,
    },
  ];
  const clips = await Promise.all(
      cuts.map(async (c, n) => {
        const p = await (await b.newContext({ viewport: { width: W, height: H }, locale: 'en-US' })).newPage();
        errs.push(...collectErrors(p));
        await p.goto(`${S.url}/?auto=Mira&manual&q=high`);
        await p.waitForFunction('window.ready===true&&game.joined&&game.net.self', undefined, { timeout: 40000 });
        const ev = (js: string) => p.evaluate(js),
          dev = (o: object) => ev(`game.net.send(${JSON.stringify({ t: 'dev', ...o })})`);
        await ev(
          `(()=>{window.run=true;window.shot=null;window.t0=0;const G=game;G.effects.mark=()=>{};G.rim=()=>undefined;G.crew.clear=()=>1;const C=G.cam,real=C.update.bind(C);C.update=(...a)=>{const t=(performance.now()-window.t0)/1000,s=window.shot&&window.shot(G,t);real(...a);if(!s)return;const c=C.cam,q=[s[3]-s[0],s[4]-s[1],s[5]-s[2]],l=Math.hypot(...q);c.pos.set(s[0],s[1],s[2]);c.fwd.set(q[0]/l,q[1]/l,q[2]/l);c.up.set(0,1,0);c.fov=s[6];c.focus=l;c.near=.08;C.hide=0};let l=performance.now();const f=n=>{requestAnimationFrame(f);const dt=Math.min(.1,(n-l)/1000);l=n;if(window.run)step(dt)};requestAnimationFrame(f)})()`,
        );
        await dev({ set: { age: 22, energy: 92, hp: 100, heat: 36, nectar: 0, pollen: 0.6 }, duty: 'free' });
        if (c.cell) await dev({ cell: c.cell });
        if (c.tp) {
          const [x, y, z] = c.tp as [number, number, number];
          await dev({
            tp: [
              x,
              y + ((await ev(`Math.max(game.world.height(${x},${z}),game.world.water(${x},${z}))`)) as number),
              z,
            ],
          });
        }
        if (c.yaw !== undefined) await ev(`game.input.yaw=${c.yaw};game.input.pitch=-.04`);
        await p.waitForTimeout(700);
        for (const d of c.dev ?? []) await dev(d);
        await ev(`window.t0=performance.now();window.shot=${c.view ? `(G,t)=>${c.view}` : 'null'}`);
        for (const k of c.keys ?? []) await p.keyboard.down(k);
        await p.waitForTimeout(c.settle);
        return { p, c, n, ev };
      }),
    ),
    frames: string[] = [];
  // Çekim teker teker yapılır: aynı anda çizen sekmeler kareleri düşürmesin
  for (const q of clips) await q.ev('window.run=false');
  for (const { p, c, ev } of clips) {
    await p.bringToFront();
    await ev('window.run=true;window.t0=performance.now()');
    await p.waitForTimeout(c.lead ?? 700);
    const data = (await ev(
      `(async()=>{const r=new MediaRecorder(document.querySelector('#c').captureStream(30),{mimeType:'video/webm;codecs=vp9',videoBitsPerSecond:24e6}),d=[];r.ondataavailable=e=>d.push(e.data);const end=new Promise(k=>r.onstop=k);r.start();await new Promise(k=>setTimeout(k,${c.s * 1000}));r.stop();await end;const f=new FileReader();return new Promise(k=>{f.onload=()=>k(f.result.split(',')[1]);f.readAsDataURL(new Blob(d))})})()`,
    )) as string;
    await ev('window.run=false');
    writeFileSync(`${RAW}/${c.name}.webm`, Buffer.from(data, 'base64'));
    for (const f of readdirSync(RAW)) if (f.startsWith(`${c.name}-`)) rmSync(`${RAW}/${f}`);
    run('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      `${RAW}/${c.name}.webm`,
      '-vf',
      `fps=${FPS},scale=720:-2:flags=lanczos`,
      `${RAW}/${c.name}-%03d.png`,
    ]);
    frames.push(
      ...readdirSync(RAW)
        .filter((f) => f.startsWith(`${c.name}-`))
        .sort()
        .map((f) => `${RAW}/${f}`),
    );
  }
  run('img2webp', [
    '-loop',
    '0',
    '-min_size',
    '-lossy',
    '-q',
    '50',
    '-m',
    '4',
    '-d',
    String(Math.round(1000 / FPS)),
    ...frames,
    '-o',
    `${OUT}/play.webp`,
  ]);
  console.log('kare', frames.length);
  await S.close();
  if (errs.length) console.log('KONSOL', errs.slice(0, 3));
}
await b.close();
console.log('tamam');
process.exit(0);
