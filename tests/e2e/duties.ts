// Görev, konma ve saldırı kolaylıkları, düşman göstergeleri, yaralanma efektleri: gerçek sunucu ve gerçek tuşlarla denenir. Sessizdir.
// Dört sayfa aynı anda çalışır; her biri kendi adımlarını sırayla yürütür.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { collectErrors, launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';
import { Hint, Mode } from '../../shared/actions.ts';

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
          `JSON.stringify({duty:game.guide.duty&&game.guide.duty.k,step:game.guide.step&&game.guide.step.say,far:game.guide.far,mode:game.self&&game.self.mode,hint:game.self&&game.self.hint,busy:game.assist.busy,spot:game.assist.spot&&game.assist.spot.id,foe:game.assist.foe&&game.assist.foe.d,thr:game.threats.list.length,energy:game.self&&game.self.energy})`,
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
const flower = `(()=>{const F=game.net.flowers,W=game.world,f=W.flowers.find(f=>W.open[f.sp]&&f.sp===2&&f.y<60&&(F[f.id]>>4)>8);return f&&[f.id,f.x,f.y,f.z]})()`;

/** One well-timed press: holds E and lets go when the ring says so. */
const press = async (p: Page) => {
  await p.keyboard.down('KeyE');
  try {
    await until(p, `document.querySelector('.prompt.now')`, 9000);
  } finally {
    await p.keyboard.up('KeyE');
  }
};
const land = async (p: Page) => {
  await step('konma: yakındaki çiçeğe bakıp E basılı tutmak yeter', p, async () => {
    await until(p, 'game.net.flowers');
    const f = await ev<number[]>(p, flower);
    assert.ok(f, 'açık gelincik yok');
    await dev(p, { tp: [f[1]! + 4, f[2]! + 7, f[3]! + 15], set: fit });
    await ev(p, `game.input.yaw=0.1;game.input.pitch=-0.25`);
    await until(p, 'game.assist.spot&&game.assist.spot.id>=0');
    const id = await ev<number>(p, 'game.assist.spot.id');
    await until(p, `document.querySelector('.prompt').textContent.includes('Kon')`);
    await p.keyboard.down('KeyE');
    await until(p, `game.self.mode===${Mode.walk}`, 6000);
    await p.keyboard.up('KeyE');
    const d = await ev<number>(
      p,
      `(()=>{const f=game.world.flowers[${id}],s=game.self;return Math.hypot(f.x-s.x,f.y-s.y,f.z-s.z)})()`,
    );
    assert.ok(d < 5, `seçilen çiçeğe değil, ${d.toFixed(1)} uzağa kondu`);
  });
  await step('comb: each cell needs its own press, a release in the bright zone pays more', p, async () => {
    await dev(p, { cell: 17130, duty: 'clean', set: fit });
    await until(p, 'game.guide.duty.k==="clean"&&game.guide.step&&game.guide.step.cell!==undefined');
    await ev(p, `(()=>{window.__q=[];game.net.listen('work',m=>window.__q.push(m.q))})()`);
    const go = async () => {
      await dev(p, { cell: await ev<number>(p, 'game.guide.step.cell') });
      await until(p, `game.guide.far<3&&game.self.hint===${Hint.clean}`);
    };
    await go();
    await press(p);
    await until(p, 'game.guide.duty.n>=1', 3000);
    assert.deepEqual(await ev(p, 'window.__q'), [2]);
    await until(p, `document.querySelector('.grade.g2')`, 2000);
    if (process.env.SHOT) await p.screenshot({ path: '.shots/work-fine.png' });
    await p.waitForTimeout(500);
    await go();
    await p.keyboard.down('KeyE');
    await until(p, 'game.guide.duty.n>=2', 9000);
    await p.waitForTimeout(3500);
    assert.equal(await ev(p, 'game.guide.duty.n'), 2, 'holding E went on to another cell');
    assert.ok(await ev(p, `!!document.querySelector('.prompt.spent')||game.self.hint===0`));
    await p.keyboard.up('KeyE');
    assert.deepEqual(await ev(p, 'window.__q'), [2, 1]);
  });
  await step('açlık: bal yokken peteğe tutunup dinlenmek enerjiyi geri getirir', p, async () => {
    await dev(p, { cell: 17130, set: { ...fit, energy: 9 } });
    await until(p, 'game.self.energy<12');
    await p.keyboard.down('KeyE');
    await until(p, 'game.self.energy>13', 12000).finally(() => p.keyboard.up('KeyE'));
  });
};
const fight = async (p: Page) => {
  await step('düşman: arkadan gelen eşek arısı kenar oku ve “Peşinde” yazısıyla gösterilir', p, async () => {
    await ev(
      p,
      `window.__hot=0;setInterval(()=>{if([...document.querySelectorAll('.th.hornet.hot')].some(e=>e.textContent.includes('Peşinde')&&!e.querySelector('.ar').hidden))window.__hot++},30)`,
    );
    await dev(p, { tp: [260, 50, -420], set: fit });
    await ev(p, 'game.input.yaw=0;game.input.pitch=0');
    await p.waitForTimeout(250);
    await dev(p, { hornet: [10, 6, 60], chase: 8 });
    await until(p, 'game.threats.hunter&&window.__hot>0', 6000);
    assert.ok((await ev<number>(p, `Number(document.querySelector('.peril').style.opacity)`)) > 0.05, 'yön ışığı yok');
  });
  await step('yaralanma: ekran darbesi, sayı ve yara izi', p, async () => {
    await ev(
      p,
      `window.__fx=0;window.__num=0;setInterval(()=>{if(game.fx.hit)window.__fx=Math.max(window.__fx,game.fx.hit[2]);if(document.querySelector('.num'))window.__num=1},8)`,
    );
    await dev(p, { set: { hp: 90 }, hurt: 30 });
    await until(p, 'window.__fx>0.2&&window.__num', 4000);
    await until(p, 'game.self.hp<70');
  });
  await step('saldırı: düşmana bakıp basılı tutmak yetişir ve sokar', p, async () => {
    await dev(p, { tp: [-300, 60, 300], set: fit });
    await ev(p, `window.__hit=0;game.net.listen('hit',()=>window.__hit++);game.input.yaw=0;game.input.pitch=0`);
    await p.waitForTimeout(250);
    await dev(p, { hornet: [5, 3, -24], still: 1 });
    await until(p, 'game.assist.foe', 5000);
    const y0 = await ev<number>(p, 'game.assist.foe.d');
    await ev(p, `game.input.touchBtn|=16`);
    await until(p, `game.assist.busy==='foe'`, 3000);
    await until(p, 'window.__hit>1', 9000);
    await ev(p, `game.input.touchBtn&=~16`);
    assert.ok(y0 > 14, `başlangıç uzaklığı ${y0}`);
  });
};
const quest = async (p: Page) => {
  await step('görev: bölge yanıp söner, uzaktan ışık sütunu, yakından halka görülür', p, async () => {
    await dev(p, { tp: [230, 110, 330], duty: 'visit', set: fit });
    await until(p, `game.guide.duty.k==='visit'&&game.fx.goalC&&game.fx.goalC[3]>0`);
    const at = await ev<number[]>(p, 'game.guide.duty.at');
    assert.ok(at[3]! > 5);
    await until(
      p,
      `game.effects.marks.some(m=>m[7]===13)`,
      3000,
    ); /* bölgenin ortasındaki piksel altınla karışır: aynı karede bölge kapatılıp açılarak ölçülür */
    const d = await ev<number>(
      p,
      `(()=>{const a=game.guide.duty.at,W=game.world,x=a[0],z=a[2],y=W.height(x,z);game.net.send({t:'dev',tp:[x,y+30,z]});return 0})()`,
    );
    assert.equal(d, 0);
  });
  await step('görev biter: ödül duyurusu çıkar, seçilen yeni iş tanıtılır', p, async () => {
    await until(p, `document.querySelector('.fest.f-done')`, 7000);
    assert.match(
      await ev<string>(p, `document.querySelector('.fest.f-done').textContent`),
      /Görev tamam.*Keşif.*enerji/s,
    );
    await until(p, `document.querySelectorAll('.choice.offer .cc').length===3`, 9000);
    const w = await ev<string>(p, `document.querySelectorAll('.choice.offer .cc b')[1].textContent`);
    await p.keyboard.press('Digit2');
    await until(p, `document.querySelector('.fest.f-duty h2')?.textContent===${JSON.stringify(w)}`, 9000);
    assert.equal(await ev(p, `document.querySelector('.duty h2').textContent`), w);
    assert.equal(await ev(p, `document.querySelector('.choice.offer:not([hidden])')`), null);
  });
  await step('görev değiştirme: N tuşu yeni görev getirir, hemen ardından yinelenmez', p, async () => {
    await p.waitForTimeout(400);
    const k = await ev<string>(p, 'game.guide.duty.k');
    await p.keyboard.press('KeyN');
    await until(p, `game.guide.duty.k!=='${k}'`, 6000);
    const k2 = await ev<string>(p, 'game.guide.duty.k');
    await p.keyboard.press('KeyN');
    await p.waitForTimeout(500);
    assert.equal(await ev<string>(p, 'game.guide.duty.k'), k2);
  });
  await step('uçuş halkaları: sıradaki halkanın içinden geçmek sayılır', p, async () => {
    await dev(p, { duty: 'orient', set: fit });
    await until(p, `game.guide.duty.k==='orient'&&game.guide.rings().length>0`);
    const r = await ev<number[]>(p, 'game.guide.rings()[0]');
    await dev(p, { tp: [r[0]! + r[4]! * -9, r[1]!, r[2]! + r[6]! * -9] });
    await ev(p, `game.input.yaw=Math.atan2(${-r[4]!},${-r[6]!});game.input.pitch=0`);
    await p.waitForTimeout(150);
    await p.keyboard.down('KeyW');
    await until(p, 'game.guide.duty.n>=1', 6000).finally(() => p.keyboard.up('KeyW'));
  });
};
const phone = async (p: Page) => {
  await step('telefon: işaretler kartın ve düğmelerin altına girmez', p, async () => {
    await dev(p, { tp: [300, 60, 100], duty: 'nectar', set: { ...fit, nectar: 0 } });
    await until(p, `game.guide.step&&game.guide.duty.k==='nectar'`);
    await dev(p, { hornet: [-40, 10, 30], still: 1 });
    let bad = '';
    for (let i = 0; i < 14 && !bad; i++) {
      await ev(p, `game.input.yaw+=0.45`);
      await p.waitForTimeout(420);
      bad = await ev<string>(
        p,
        `(()=>{const B=[...document.querySelectorAll('.duty,#touch .tb')].map(e=>e.getBoundingClientRect()).filter(r=>r.width>8);for(const e of document.querySelectorAll('.th .d,.pin .d,.mark .d')){const r=e.getBoundingClientRect();if(!r.width||getComputedStyle(e).visibility==='hidden')continue;const x=r.left+r.width/2,y=r.top+r.height/2;for(const q of B)if(x>q.left+4&&x<q.right-4&&y>q.top+4&&y<q.bottom-4)return e.parentElement.parentElement.className+' '+Math.round(x)+','+Math.round(y)}return ''})()`,
      );
    }
    assert.equal(bad, '');
  });
  await step('telefon: “Başka görev” düğmesi sayacın üstüne binmez ve çalışır', p, async () => {
    const o = await ev<number>(
      p,
      `(()=>{const a=document.querySelector('.duty .skip').getBoundingClientRect(),b=document.querySelector('.duty .n').getBoundingClientRect();return Math.min(a.right,b.right)-Math.max(a.left,b.left)})()`,
    );
    assert.ok(o <= 1, `örtüşme ${o}px`);
    const k = await ev<string>(p, 'game.guide.duty.k');
    await p.locator('.duty .skip').tap();
    await until(p, `game.guide.duty.k!=='${k}'`, 6000);
  });
};
const D = { width: 960, height: 540 };
const pages = await Promise.all([open(D), open(D), open(D), open({ width: 390, height: 844, touch: true })]);
await Promise.all([land(pages[0]!), fight(pages[1]!), quest(pages[2]!), phone(pages[3]!)]);
const all = [...new Set(errs.flat())].filter((e) => !/WebSocket|pointer ?lock/i.test(e));
if (all.length) {
  failed++;
  console.log('✖ konsol', all.slice(0, 3).join(' | '));
} else console.log('✔ konsol temiz');
await b.close();
await S.close();
console.log(failed ? `${failed} ADIM KALDI` : 'HEPSİ GEÇTİ', `${((Date.now() - T0) / 1000).toFixed(0)} sn`);
process.exit(failed ? 1 : 0);
