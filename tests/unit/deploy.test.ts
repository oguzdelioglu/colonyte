// Yayın güvenceleri: çalışırken yedek, yabancı sayfadan bağlanmama, vekil arkasında gerçek adres.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { WebSocket } from 'ws';
import { server } from '../../scripts/stage.ts';
import { Store } from '../../server/persist.ts';
import { serveStatic } from '../../server/static.ts';

const tmp = mkdtempSync(join(tmpdir(), 'colonyte-test-'));
const S = await server({ TRUST_PROXY: '2', MAX_PER_IP: '2' });
after(async () => {
  await S.close();
  rmSync(tmp, { recursive: true, force: true });
});
const dial = (headers: Record<string, string>) =>
  new Promise<WebSocket | null>((r) => {
    const w = new WebSocket(S.ws, { headers });
    w.once('open', () => r(w));
    w.once('error', () => r(null));
  });

test('yedek: açık veritabanından okunur kopya alınır, en yeniler kalır, başka dosyaya dokunulmaz', async () => {
  const s = new Store(join(tmp, 'a.db'));
  const dir = join(tmp, 'yedek');
  const p = {
    name: 'Ada',
    bee: null,
    hornet: null,
    meta: { lives: 1, best: 0, heir: null, trait: '', seen: 0, inv: 'X', card: null },
  };
  s.put('anahtar', p);
  s.setWorld('colony', { a: 1 });
  let last = '';
  for (let i = 0; i < 4; i++) {
    last = s.backup(dir, 2);
    if (!i) writeFileSync(join(dir, 'not.txt'), 'benim');
    await new Promise((r) => setTimeout(r, 5));
  }
  s.close();
  const l = readdirSync(dir).sort();
  assert.equal(l.filter((f) => f.endsWith('.db')).length, 2);
  assert.ok(l.includes('not.txt'));
  const k = new Store(last);
  assert.equal(k.get('anahtar')?.name, 'Ada');
  assert.deepEqual(k.world('colony'), { a: 1 });
  k.close();
});
test('soket yalnız kendi sayfamızdan ya da tarayıcı dışından açılır', async () => {
  const own = await dial({ origin: `http://127.0.0.1:${S.port}` });
  const none = await dial({ 'x-forwarded-for': '9.9.9.1, 1.1.1.1' });
  assert.ok(own);
  assert.ok(none);
  assert.equal(await dial({ origin: 'https://baska.example' }), null);
  assert.equal(await dial({ origin: 'null' }), null);
  own.terminate();
  none.terminate();
});
test('vekil arkasında sınır oyuncunun kendi adresine uygulanır; başa eklenen sahte adres işe yaramaz', async () => {
  const a = await dial({ 'x-forwarded-for': '5.5.5.5, 1.1.1.1' });
  const b = await dial({ 'x-forwarded-for': '7.7.7.7, 5.5.5.5, 1.1.1.1' });
  assert.ok(a);
  assert.ok(b);
  assert.equal(await dial({ 'x-forwarded-for': '8.8.8.8, 5.5.5.5, 1.1.1.1' }), null);
  const c = await dial({ 'x-forwarded-for': '6.6.6.6, 1.1.1.1' });
  assert.ok(c);
  for (const w of [a, b, c]) w.terminate();
});
test('sayfalar tam adresle, sıkıştırılmış ve vekilin değiştiremeyeceği biçimde gider', async () => {
  const d = join(tmp, 'site');
  mkdirSync(d);
  writeFileSync(join(d, 'index.html'), `<meta property="og:image" content="/og.jpg">${'arı '.repeat(400)}`);
  const f = serveStatic(d);
  const w = createServer((a, b) => void f(a, b));
  await new Promise<void>((r) => w.listen(0, '127.0.0.1', r));
  after(() => {
    w.close();
  });
  const u = `http://127.0.0.1:${(w.address() as AddressInfo).port}/`;
  for (const enc of ['br', 'gzip', 'identity']) {
    const r = await fetch(u, { headers: { 'accept-encoding': enc, 'x-forwarded-proto': 'https' } });
    const t = await r.text();
    assert.equal(r.headers.get('content-encoding'), enc === 'identity' ? null : enc);
    assert.match(r.headers.get('cache-control')!, /no-transform/);
    assert.ok(t.includes(`content="https://127.0.0.1:`) && t.includes('/og.jpg"'));
    if (enc !== 'identity') assert.ok(Number(r.headers.get('content-length')) < 500);
  }
});
