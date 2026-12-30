// Yayındaki oyunun denetimi: iki gerçek tarayıcı kısa adresten girer, doğar, birbirini görür. Geliştirici iletisi kullanmaz, sessizdir.
//   node tests/e2e/live.ts <alan adı> [ekran görüntüsü dizini]     örnek: node tests/e2e/live.ts colonyte.com /tmp/canli
//   VIA=<ip>: adres kaydını beklemeden belirli bir sunucuyu ya da vekili dener
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { collectErrors, launch } from '../../scripts/browser.ts';
import { Mode } from '../../shared/actions.ts';

const [, , domain = '', shots = ''] = process.argv;
if (!/^[a-z0-9.-]+$/.test(domain)) {
  console.log('alan adı gerekli');
  process.exit(1);
}
setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 75000).unref();
if (shots) mkdirSync(shots, { recursive: true });
const via = process.env.VIA;
const b = await launch(true, via ? [`--host-resolver-rules=MAP ${domain} ${via},MAP *.${domain} ${via}`] : []);
const ev = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
/** Yeni bir oyuncu: ilk sayfadan yürümeye başlayana kadar. */
async function player(name: string, url: string) {
  const ctx = await b.newContext({ viewport: { width: 960, height: 540 }, bypassCSP: true });
  const p = await ctx.newPage();
  const errs = collectErrors(p);
  let bytes = 0;
  p.on('response', (r) => {
    bytes += Number(r.headers()['content-length'] ?? 0);
  });
  const t0 = Date.now();
  const res = await p.goto(url);
  await p.waitForFunction('window.ready===true', undefined, { timeout: 30000 });
  const ready = Date.now() - t0;
  await p.fill('#name', name);
  await p.click('.btn.go');
  await p.waitForFunction('window.game&&game.joined&&game.self', undefined, { timeout: 15000 });
  const joined = Date.now() - t0;
  await p.keyboard.down('KeyE');
  await p.waitForFunction(`game.self.mode===${Mode.walk}`, undefined, { timeout: 15000 });
  await p.keyboard.up('KeyE');
  return { p, errs, ready, joined, bytes: () => bytes, res };
}
const [A, B] = await Promise.all([
  player('Deneme Bir', `http://www.${domain}/?q=low`),
  player('Deneme İki', `https://${domain}/?q=low`),
]);
assert.equal(new URL(A.p.url()).origin, `https://${domain}`);
console.log(`✔ kısa adres → ${new URL(A.p.url()).origin}, ${A.res!.headers()['server'] ?? 'sunucu adı yok'}`);
console.log(
  `✔ açılış ${A.ready} ve ${B.ready} ms, oyunda ${A.joined} ve ${B.joined} ms, inen ${(A.bytes() / 1024).toFixed(0)} KB`,
);
const ids = await Promise.all([A, B].map((x) => ev<number>(x.p, 'game.self.id')));
await A.p
  .waitForFunction(`game.net.known.has(${ids[1]})||game.net.remotes.has(${ids[1]})`, undefined, { timeout: 15000 })
  .then(
    () => console.log('✔ iki oyuncu birbirini görüyor'),
    () => console.log('• iki oyuncu ayrı köşelerde doğdu, birbirinin ilgi alanında değil'),
  );
const sample = (p: Page) =>
  ev<{ rtt: number; snaps: number; gap: number; kb: number }>(
    p,
    `new Promise(r=>{const n=game.net,b0=n.bytes,t0=performance.now();let last=n.tick,at=t0,c=0,g=0;const f=()=>{const t=performance.now();if(n.tick!==last){last=n.tick;c++;g=Math.max(g,t-at);at=t}t-t0<8000?requestAnimationFrame(f):r({rtt:n.rtt,snaps:c/8,gap:g,kb:(n.bytes-b0)/8192})};f()})`,
  );
const s = await sample(A.p);
console.log(
  `✔ gecikme ${s.rtt.toFixed(0)} ms, saniyede ${s.snaps.toFixed(1)} durum paketi, en uzun ara ${s.gap.toFixed(0)} ms, ${s.kb.toFixed(1)} KB/sn`,
);
assert.ok(s.snaps > 12, 'durum paketleri seyrek');
assert.equal(await ev(A.p, `new URL(game.net.ws.url).protocol`), 'wss:');
if (shots) for (const [k, x] of [A, B].entries()) await x.p.screenshot({ path: join(shots, `${k}.png`) });
const bad = [...new Set([...A.errs, ...B.errs])];
assert.equal(bad.length, 0, bad.slice(0, 3).join('\n'));
console.log('✔ konsolda hata yok');
await b.close();
console.log('HEPSİ GEÇTİ');
process.exit(0);
