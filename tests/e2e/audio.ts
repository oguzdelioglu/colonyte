// Ses motoru: susturulmuş Chrome'da (--mute-audio) bütün sahneleri ve efektleri dolaşır, seviyeleri sayıyla ölçer. Dışarı ses vermez.
import { collectErrors, launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';

setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 60000).unref();
const S = await stage({ TIME_OFFSET: String(offsetFor(1.35, 0.42)) });
const b = await launch(true);
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = collectErrors(p);
let bad = 0;
const check = (n: string, ok: boolean, d = '') => {
  console.log(ok ? '✔' : '✖', n, d);
  if (!ok) bad++;
};
await p.addInitScript(() => localStorage.setItem('colonyte.vol.dev', '0.8'));
await p.goto(`${S.url}/?auto=Ses&sound&q=low`);
await p.waitForFunction('window.ready===true&&game.joined&&game.pred.ready', undefined, { timeout: 30000 });
await p.mouse.click(300, 200);
await p.waitForFunction(`sound.ctx&&sound.ctx.state==='running'`, undefined, { timeout: 5000 }).catch(() => {});
check('ses bağlamı çalışıyor', (await p.evaluate(`sound.ctx?.state`)) === 'running');
await p.evaluate(
  `(()=>{const c=sound.ctx,an=new AnalyserNode(c,{fftSize:2048}),d=new Float32Array(2048);sound.out.connect(an);window.level=async(ms)=>{let peak=0,sum=0,n=0;const t0=performance.now();while(performance.now()-t0<ms){an.getFloatTimeDomainData(d);for(const v of d){const a=Math.abs(v);if(!(a<9))return {peak:NaN,rms:NaN};if(a>peak)peak=a;sum+=v*v;n++}await new Promise(r=>setTimeout(r,20))}return {peak:+peak.toFixed(3),rms:+Math.sqrt(sum/n).toFixed(4)}}})()`,
);
const lv = (ms = 900) => p.evaluate(`level(${ms})`) as Promise<{ peak: number; rms: number }>;
const dev = (o: unknown) => p.evaluate(`game.net.send(${JSON.stringify({ t: 'dev', ...(o as object) })})`);
const scene = async (name: string, lo: number, hi: number) => {
  await p.waitForTimeout(900);
  const l = await lv();
  check(name, l.rms >= lo && l.peak <= hi, `rms ${l.rms}, tepe ${l.peak}`);
  return l;
};
await dev({ cell: 17130, set: { heat: 36, energy: 90 } });
await scene('kovan içi', 0.004, 1.2);
await dev({ tp: [0, 60, -300] });
const fly = await scene('çayırda uçuş', 0.004, 1.2);
await dev({ hornet: [0, 0, -5], still: 1 });
const near = await scene('yanında eşek arısı', 0.004, 1.3);
check('eşek arısı duyuluyor', near.rms > fly.rms * 1.08, `${fly.rms} → ${near.rms}`);
await dev({ wx: 'rain' });
await p.waitForTimeout(2500);
await scene('yağmur', 0.004, 1.3);
const src = (await import('node:fs')).readFileSync('client/src/audio/engine.ts', 'utf8');
const names = [...new Set([...src.slice(src.indexOf('cue(name')).matchAll(/case '(\w+)'/g)].map((m) => m[1]!))];
const quiet: string[] = [];
const loud: string[] = [];
for (const n of names) {
  const r = (await p.evaluate(`(sound.cue('${n}',20),level(200))`)) as { peak: number };
  if (!(r.peak > 0.01)) quiet.push(n);
  if (r.peak > 1.4) loud.push(`${n} ${r.peak}`);
}
check(
  `${names.length} efekt çalıyor`,
  !quiet.length && !loud.length,
  [...quiet.map((q) => `${q} sessiz`), ...loud].join(', '),
);
await p.evaluate(`(async()=>{const m=await import('/src/ui/store.ts');m.change({vol:0})})()`);
await p.waitForTimeout(300);
check('ses kısılınca bağlam duruyor', (await p.evaluate('sound.ctx.state')) === 'suspended');
check('konsol temiz', errs.length === 0, errs.slice(0, 2).join('\n'));
await b.close();
await S.close();
console.log(bad ? `${bad} BAŞARISIZ` : 'HEPSİ GEÇTİ');
process.exit(bad ? 1 : 0);
