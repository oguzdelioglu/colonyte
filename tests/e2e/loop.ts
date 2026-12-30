// Oyun döngüsü: çöp, av, pusu, sıyrılma, yarış, çam balı, yetenek ve koloni olayı gerçek tuşlarla oynanır. Sessizdir.
// Dört sayfa aynı anda çalışır; her biri kendi adımlarını sırayla yürütür.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { collectErrors, launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';

setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 90000).unref();
const T0 = Date.now();
const [S, b] = await Promise.all([stage({ TIME_OFFSET: String(offsetFor(1.35, 0.4)) }), launch(true)]);
const errs: string[][] = [];
let failed = 0;
const step = async (name: string, p: Page, f: () => Promise<void>) => {
  const t = Date.now();
  try {
    await f();
    console.log(`✔ ${name} (${((Date.now() - t) / 1000).toFixed(1)} sn)`);
  } catch (e) {
    failed++;
    console.log(
      `✖ ${name}: ${String((e as Error).message)
        .split('\n')
        .slice(0, 4)
        .join(' | ')}`,
    );
    console.log(
      '   durum',
      await p
        .evaluate(
          `JSON.stringify({duty:game.guide.duty&&game.guide.duty.k,step:game.guide.step&&game.guide.step.say,far:game.guide.far,mode:game.self&&game.self.mode,yer:[game.pred.body.tag,game.pred.body.ref,game.guide.step&&game.guide.step.flower],yuk:game.self&&[game.self.nectar,game.self.water,game.self.pollen,game.self.resin,game.self.flags,game.self.act],hint:game.self&&game.self.hint,busy:game.assist.busy,spot:game.assist.spot&&game.assist.spot.id,foe:game.assist.foe&&game.assist.foe.d,thr:game.threats.list.length,energy:game.self&&game.self.energy})`,
        )
        .catch(() => '?'),
    );
  }
};
const ev = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
const until = (p: Page, js: string, ms = 9000) => p.waitForFunction(js, undefined, { timeout: ms, polling: 30 });
const dev = (p: Page, o: object) => ev(p, `game.net.send(${JSON.stringify({ t: 'dev', ...o })})`);
const fit = { energy: 90, hp: 100, heat: 36, age: 22 };
const open = async (o: { width: number; height: number; touch?: boolean }) => {
  const c = await b.newContext({
    viewport: { width: o.width, height: o.height },
    locale: 'tr-TR',
    hasTouch: !!o.touch,
    isMobile: !!o.touch,
  });
  const p = await c.newPage();
  errs.push(collectErrors(p));
  await p.goto(`${S.url}/?auto=Deneme&q=low`);
  await until(p, 'window.ready===true&&game.joined&&game.self', 30000);
  await dev(p, { set: fit });
  await until(p, `!document.getElementById('veil').classList.contains('on')`);
  return p;
};
const near = (p: Page, x: number, y: number, z: number) => dev(p, { set: fit, tp: [x, y, z] });
const aimAt = (p: Page) =>
  ev(
    p,
    `(()=>{const s=game.guide.step&&game.guide.step.p,v=game.pred.view;if(!s)return;const x=s[0]-v.x,y=s[1]-v.y,z=s[2]-v.z;game.input.yaw=Math.atan2(-x,-z);game.input.pitch=Math.atan2(y,Math.hypot(x,z))})()`,
  );
/** Görevin gösterdiği avın yanına gider, ona bakar ve görev sayılana dek vurur. Yalnız yol ışınlanarak kısalır. */
const hunt = async (p: Page, k: string, need = 1) => {
  await dev(p, { duty: k, set: fit });
  await until(p, `game.guide.duty&&game.guide.duty.k==='${k}'&&game.guide.step&&game.guide.step.p`, 12000);
  await p.mouse.move(480, 270);
  await p.mouse.down();
  await p.mouse.up();
  await until(p, 'game.input.locked', 3000).catch(() => {});
  await p.mouse.down();
  try {
    const t = Date.now();
    let r = { n: 0, k, d: 0, q: [0, 0, 0] };
    while (Date.now() - t < 22000) {
      r = await ev(
        p,
        `(()=>{const S=game.guide.step,v=game.pred.view,s=S&&S.who!==undefined&&game.seen(S.who),q=s?[s.x,s.y,s.z]:S&&S.p||[0,0,0],x=q[0]-v.x,y=q[1]-v.y,z=q[2]-v.z;game.input.yaw=Math.atan2(-x,-z);game.input.pitch=Math.atan2(y,Math.hypot(x,z));const D=game.guide.duty;return {n:D?D.n:99,k:D?D.k:'',d:Math.hypot(x,y,z),q}})()`,
      );
      if (r.k !== k || r.n >= need) return;
      await dev(p, { set: { hp: 100, energy: 90 }, ...(r.d > 20 ? { tp: [r.q[0]!, r.q[1]! + 6, r.q[2]! + 9] } : {}) });
      await p.waitForTimeout(r.d > 20 ? 350 : 100);
    }
    throw new Error(`${k} ilerlemedi: ${r.n}/${need}, uzaklık ${r.d.toFixed(1)}`);
  } finally {
    await p.mouse.up();
  }
};
const out = async (p: Page, x = 300, z = 100) => {
  const y = await ev<number>(p, `game.world.height(${x},${z})+40`);
  await near(p, x, y, z);
  await until(p, `Math.abs(game.self.x-(${x}))<8&&Math.abs(game.self.z-(${z}))<8`);
};

const work = async (p: Page) => {
  await step('çöp: kirli gözden alınır, ağızdan çıkıp uzağa bırakılır', p, async () => {
    await dev(p, { cell: 17130, duty: 'trash', set: fit });
    await until(p, `game.guide.duty.k==='trash'&&game.guide.step&&game.guide.step.cell!==undefined`);
    await dev(p, { cell: await ev<number>(p, 'game.guide.step.cell') });
    await until(p, 'game.guide.far<3');
    await p.keyboard.down('KeyE');
    await until(p, 'game.self.flags&32768', 14000).finally(() => p.keyboard.up('KeyE'));
    const g = await ev<number[]>(p, 'game.world.gate(95)');
    const n = await ev<number>(p, 'game.guide.duty.n');
    await near(p, g[0]!, g[1]! + 5, g[2]! + 30);
    await until(p, `game.guide.duty.k!=='trash'||game.guide.duty.n>${n}`, 6000);
    assert.equal(await ev<number>(p, 'game.self.flags&32768'), 0);
  });
  await step('yetenek: düzey atlayınca üç seçenekten biri alınır ve göstergeye eklenir', p, async () => {
    await dev(p, { perk: 1 });
    await until(p, `document.querySelectorAll('.choice.perk .cc').length===3`);
    await p.keyboard.press('Digit1');
    await until(
      p,
      `game.perks.length===1&&document.querySelectorAll('.pk .iw').length===1&&document.querySelector('.choice').hidden`,
    );
  });
  await step('yarış: ilk halkadan sonra süre işler', p, async () => {
    const g = await ev<number[]>(p, 'game.world.gate(60)');
    await near(p, g[0]!, g[1]! + 8, g[2]!);
    await dev(p, { duty: 'race' });
    await until(p, `game.guide.duty.k==='race'&&game.guide.rings().length>0`);
    const r = await ev<number[]>(p, 'game.guide.rings()[0]');
    await dev(p, { tp: r.slice(0, 3) });
    await until(p, `document.querySelector('.duty .n').textContent.startsWith('1/6 · ')`, 5000);
  });
  await step('koloni olayı: duyurulur ve şeritte sayılır', p, async () => {
    await dev(p, { event: 'flow' });
    await until(
      p,
      `document.querySelector('.fest.f-event')&&!document.querySelector('.evt').hidden&&document.querySelector('.evt .n').textContent.includes('/')`,
      12000,
    );
  });
};
const prey = async (p: Page) => {
  await out(p, 100, -300);
  for (const [k, n, need] of [
    ['ant', 'karınca', 1],
    ['lizard', 'kertenkele', 2],
    ['crab', 'yengeç örümceği', 1],
  ] as const)
    await step(`av: ${n} bulunur ve vurulur`, p, () => hunt(p, k, need));
  await step('a kill never covers the screen', p, async () => {
    // the kill marks once shared a class with the death screen
    await out(p, 100, -300);
    await ev(
      p,
      `(()=>{window.__big=[];window.__end=0;game.net.listen('hit',m=>{if(m.end)window.__end++});const look=()=>{for(const e of document.querySelectorAll('.tick,.num')){const r=e.getBoundingClientRect(),s=getComputedStyle(e);if(s.position==='fixed'||r.width>innerWidth*.3||r.height>innerHeight*.3)window.__big.push(e.className)}requestAnimationFrame(look)};look()})()`,
    );
    await dev(p, { beast: Kind.ant, at: [0, -3, -5] });
    await p.waitForTimeout(500);
    await dev(p, { slay: Kind.ant });
    await until(p, `window.__end>0&&document.querySelector('.num.kill')`, 5000);
    await p.waitForTimeout(600);
    assert.deepEqual(await ev(p, 'window.__big'), []);
  });
};
/** Görevdeki avcının burnunun dibinde durur. */
const beside = async (p: Page) => {
  const q = await ev<number[] | null>(
    p,
    `(()=>{const S=game.guide.step,s=S&&S.who!==undefined&&game.seen(S.who);return s?[s.x+s.hx*2.4,s.y+1.8,s.z+s.hz*2.4]:S&&S.p?[S.p[0],S.p[1]+3,S.p[2]+4]:null})()`,
  );
  if (q) await dev(p, { tp: q, set: { hp: 100, energy: 90 } });
};
const duel = async (p: Page) => {
  await out(p, -780, 280);
  await step('av: peygamberdevesi bulunur ve vurulur', p, () => hunt(p, 'mantis', 1));
  await out(p, -780, 280);
  await step('nişan alınca sıyrılmak hasarı önler ve sayılır', p, async () => {
    await dev(p, { duty: 'mantis' });
    await until(p, `game.guide.duty.k==='mantis'&&game.guide.step&&game.guide.step.p`);
    await ev(p, `(()=>{window.ev=[];for(const k of ['dodge','hurt'])game.net.listen(k,m=>ev.push(k))})()`);
    let ok = false;
    for (let i = 0; i < 5 && !ok; i++) {
      for (let k = 0; k < 30 && !(await ev(p, '!!game.threats.aim')); k++) {
        await beside(p);
        await p.waitForTimeout(220);
      }
      await until(p, 'game.threats.aim&&game.threats.aim.s-game.threats.aim.t<0.24&&game.pred.body.dash<=0', 9000);
      await p.keyboard.press('KeyV');
      await p.waitForTimeout(500);
      ok = await ev<boolean>(p, `ev.includes('dodge')`);
    }
    assert.ok(ok, 'sıyrılma sayılmadı');
  });
  await step('kaçmayan yaralanır', p, async () => {
    await ev(p, 'ev.length=0');
    for (let k = 0; k < 40 && !(await ev(p, `ev.includes('hurt')`)); k++) {
      if (!(await ev(p, '!!game.threats.aim'))) await beside(p);
      await p.waitForTimeout(250);
    }
    assert.ok(await ev(p, `ev.includes('hurt')`));
  });
};
const far = async (p: Page) => {
  await out(p, -200, 200);
  await step('çam balı: gövdeye konup içilir', p, async () => {
    await dev(p, { duty: 'dew', set: { ...fit, nectar: 0, water: 0 } });
    await until(p, `game.guide.duty.k==='dew'&&game.guide.step&&game.guide.step.p`);
    const a = await ev<number[]>(p, 'game.guide.duty.at');
    const T = await ev<number[]>(
      p,
      `(()=>{const [x,y,z]=game.guide.duty.at,t=game.world.trees.filter(t=>t.pine).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0];return [t.x,t.z]})()`,
    );
    const dx = a[0]! - T[0]!;
    const dz = a[2]! - T[1]!;
    const l = Math.hypot(dx, dz) || 1;
    await dev(p, { tp: [a[0]! + (dx / l) * 9, a[1], a[2]! + (dz / l) * 9] });
    await p.waitForTimeout(250);
    await aimAt(p);
    await p.keyboard.down('KeyE');
    await until(p, `game.guide.duty.k!=='dew'||game.guide.duty.n>0.05`, 12000).finally(() => p.keyboard.up('KeyE'));
  });
  await step('sefer: uzak tarlada yük alınır, eve dönünce biter', p, async () => {
    await dev(p, { duty: 'trip', set: { ...fit, nectar: 0 } });
    await until(p, `game.guide.duty.k==='trip'&&game.guide.duty.at`);
    const a = await ev<number[]>(p, 'game.guide.duty.at');
    await dev(p, { tp: [a[0], a[1]! + 10, a[2]] });
    await until(p, 'game.guide.duty.n>=1&&game.guide.step.flower!==undefined', 6000);
    for (let k = 0; k < 14 && (await ev<number>(p, 'game.guide.duty.n')) < 2; k++) {
      // every flower: fly there, land, drink, let go
      const id = await ev<number>(p, 'game.guide.step.flower');
      const f = await ev<number[]>(p, `(()=>{const f=game.world.flowers[${id}];return [f.x,f.y,f.z]})()`);
      await dev(p, { tp: [f[0]!, f[1]! + 6, f[2]! + 6], set: { energy: 90, hp: 100 } });
      await p.waitForTimeout(200);
      await aimAt(p);
      await p.keyboard.down('KeyE');
      await until(p, `game.self.mode===${Mode.walk}&&game.self.hint>1`, 6000)
        .then(() => until(p, 'game.guide.duty.n>=2||game.self.hint===0', 6000))
        .catch(() => {})
        .finally(() => p.keyboard.up('KeyE'));
    }
    assert.ok((await ev<number>(p, 'game.guide.duty.n')) >= 2, 'load not collected');
    await dev(p, { cell: 17130 });
    await until(p, `document.querySelector('.fest.f-done')||game.guide.duty.k!=='trip'`, 6000);
  });
};
const D = { width: 960, height: 540 };
const pages = await Promise.all([open(D), open(D), open(D), open(D)]);
await Promise.all([work(pages[0]!), prey(pages[1]!), duel(pages[2]!), far(pages[3]!)]);
const bad = [...new Set(errs.flat())];
if (bad.length) {
  failed++;
  console.log('KONSOL', bad.slice(0, 5).join('\n'));
} else console.log('✔ konsol temiz');
await b.close();
await S.close();
console.log(failed ? `${failed} ADIM KALDI` : 'GEÇTİ', Math.round((Date.now() - T0) / 1000), 'sn');
process.exit(failed ? 1 : 0);
