// Sabit oyun sunucusu (scripts/play.ts): biri oynarken güncelleme yayınlanır ve sunucu çöker; oyuncu kendiliğinden, yerinden sürdürür.
// Kendi kapısı, paket dizini ve veritabanıyla koşar; açık oyun sunucusuna dokunmaz.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectErrors, launch } from '../../scripts/browser.ts';
import { Mode } from '../../shared/actions.ts';

setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 75000).unref();
const tmp = mkdtempSync(join(tmpdir(), 'colonyte-')),
  pack = `.play/test-${process.pid}`,
  port = 20000 + (process.pid % 20000),
  env = { ...process.env, PLAY_DIR: pack, DB: join(tmp, 'oyun.db'), PORT: `${port},${port + 1}` };
const boss = spawn(process.execPath, ['scripts/play.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
let log = '';
boss.stdout.on('data', (d) => {
  log += d;
});
process.on('exit', () => {
  try {
    boss.kill('SIGTERM');
  } catch {
    /* kapandı */
  }
  for (const d of [tmp, pack]) rmSync(d, { recursive: true, force: true });
});
const until = async (f: () => boolean | Promise<boolean>, ms: number, what: string) => {
    const t = Date.now();
    while (!(await f())) {
      if (Date.now() - t > ms) throw new Error(`olmadı: ${what}`);
      await new Promise((r) => setTimeout(r, 50));
    }
    return Date.now() - t;
  },
  kid = () =>
    Number(
      execFileSync('pgrep', ['-P', String(boss.pid)], { encoding: 'utf8' })
        .trim()
        .split('\n')[0],
    );
await until(() => log.includes('hazır'), 15000, 'sunucu açılmadı');
const b = await launch(true),
  p = await (await b.newContext({ viewport: { width: 640, height: 360 }, bypassCSP: true })).newPage(),
  errs = collectErrors(p),
  ev = <T>(js: string) => p.evaluate(js) as Promise<T>,
  online = () => ev<boolean>(`session.status==='online'&&!!game.self&&game.pred.ready`);
await p.goto(`http://127.0.0.1:${port}/?q=low`);
await p.waitForFunction('window.ready===true', undefined, { timeout: 25000 });
await p.fill('#name', 'Kalıcı');
await p.click('.btn.go');
await p.waitForFunction('window.game&&game.joined&&game.self', undefined, { timeout: 15000 });
await p.keyboard.down('KeyE');
await p.waitForFunction(`game.self.mode===${Mode.walk}`, undefined, { timeout: 12000 });
await p.keyboard.up('KeyE');
await p.waitForTimeout(400);
const state = () =>
    ev<{ x: number; y: number; z: number; age: number; token: string }>(
      `({x:game.self.x,y:game.self.y,z:game.self.z,age:game.self.age,token:session.token})`,
    ),
  gap = async (what: string, act: () => void) => {
    const s = await state(),
      old = kid();
    act();
    await until(async () => !(await online()), 20000, `${what}: bağlantı kesilmedi`);
    const ms = await until(online, 12000, `${what}: geri dönülmedi`),
      n = await state(),
      d = Math.hypot(n.x - s.x, n.y - s.y, n.z - s.z);
    assert.notEqual(kid(), old);
    assert.equal(n.token, s.token);
    assert.ok(n.age >= s.age - 0.02, `yaş ${s.age} → ${n.age}`);
    console.log(`✔ ${what}: ${(ms / 1000).toFixed(1)} sn sonra döndü, yerinden ${d.toFixed(1)} cm oynadı`);
    return d;
  };
const r0 = log.match(/sürüm (r-\d+)/)![1]!;
let out = '';
const upd = spawn(process.execPath, ['scripts/play.ts', 'update'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
upd.stdout.on('data', (d) => {
  out += d;
});
assert.ok((await gap('güncelleme', () => {})) < 1.5, 'yer korunmadı');
assert.ok(out.includes('oynanan sürüm') && !out.includes(r0), out);
await p.waitForTimeout(500);
await gap('çökme', () => process.kill(kid(), 'SIGKILL'));
const bad = [...new Set(errs)].filter((e) => !/WebSocket/i.test(e));
assert.equal(bad.length, 0, bad.slice(0, 2).join('\n'));
await b.close();
console.log('HEPSİ GEÇTİ');
process.exit(0);
