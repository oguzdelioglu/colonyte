// Herkesin oynadığı sabit sürüm. Kodun o anki hâli .play/ altına kopyalanır ve oradan çalışır; depoda dosya değişince oynayanlar etkilenmez.
//   npm run play          sürüm yoksa hazırlar, sunucuyu yerel ağa ve Tailscale'e açar, çökerse yeniden başlatır
//   npm run play:update   yeni sürüm hazırlar ve dener; açık sunucu birkaç saniye içinde ona geçer, arılar kaldığı yerden sürer
import { type ChildProcess, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { build } from 'vite';
import { addresses } from '../server/net.ts';

const ROOT = resolve(import.meta.dirname, '..');
const PLAY = resolve(ROOT, process.env.PLAY_DIR ?? '.play');
const CUR = resolve(PLAY, 'current');
const PORT = process.env.PORT ?? '8787,5173';
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const current = () => (existsSync(CUR) ? readFileSync(CUR, 'utf8').trim() : '');
const env = (o: Record<string, string>) => {
  const e: NodeJS.ProcessEnv = { ...process.env, ...o };
  if (!o.DEV) delete e.DEV;
  delete e.TIME_OFFSET;
  return e;
};

/** Derler, kopyalar, bellekte açıp yoklar. Sorunluysa oynanan sürüme dokunulmaz. */
async function release(): Promise<string> {
  const name = `r-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`;
  const dir = resolve(PLAY, name);
  mkdirSync(dir, { recursive: true });
  await build({
    configFile: resolve(ROOT, 'vite.config.ts'),
    logLevel: 'warn',
    build: { outDir: resolve(dir, 'dist'), emptyOutDir: true },
  });
  for (const d of ['server', 'shared', 'package.json']) cpSync(resolve(ROOT, d), resolve(dir, d), { recursive: true });
  const port = String(30000 + (process.pid % 20000));
  const kid = spawn(process.execPath, ['server/main.ts'], {
    cwd: dir,
    env: env({ PORT: port, HOST: '127.0.0.1', DB: ':memory:' }),
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  let ok = false;
  for (let i = 0; i < 60 && !ok && kid.exitCode === null; i++) {
    await sleep(150);
    ok = await Promise.all([
      fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok),
      fetch(`http://127.0.0.1:${port}/`).then(async (r) => r.ok && (await r.text()).includes('/assets/main-')),
    ]).then(
      (l) => l.every(Boolean),
      () => false,
    );
  }
  kid.kill('SIGTERM');
  if (!ok) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error('yeni sürüm açılmadı, oynanan sürüm değişmedi');
  }
  return name;
}
const activate = (name: string) => {
  writeFileSync(`${CUR}.tmp`, name);
  renameSync(`${CUR}.tmp`, CUR);
  for (const old of readdirSync(PLAY)
    .filter((d) => /^r-\d+$/.test(d) && d !== name)
    .sort()
    .slice(0, -2))
    rmSync(resolve(PLAY, old), { recursive: true, force: true });
};
const bind = (port: number, host: string) =>
  new Promise<boolean>((r) => {
    const s = createServer();
    s.once('error', () => r(false));
    s.listen(port, host, () => s.close(() => r(true)));
  });
/** macOS, 127.0.0.1 doluyken 0.0.0.0'a izin verir; iki adres de yoklanır ki veritabanını iki sunucu birden açmasın. */
const free = async (port: number) => (await bind(port, '127.0.0.1')) && (await bind(port, '0.0.0.0'));

const cmd = process.argv[2] ?? '';
if (cmd === 'pack')
  console.log(resolve(PLAY, await release())); // yalnız paketle: testler bunun üstünde koşar
else if (cmd === 'use') {
  activate(process.argv[3]!.split('/').pop()!);
  console.log('oynanan sürüm:', current());
} else if (cmd === 'update') {
  activate(await release());
  console.log('oynanan sürüm:', current());
} else {
  if (!current()) activate(await release());
  let kid: ChildProcess | null = null;
  let run = '';
  let stop = false;
  let tries = 0;
  const start = async () => {
    while (!(await free(Number(PORT.split(',')[0])))) {
      if (!tries++) console.log(`kapı ${PORT.split(',')[0]} dolu, boşalması bekleniyor`);
      await sleep(400);
    }
    for (const p of PORT.split(',').slice(1).map(Number))
      for (let i = 0; i < 25 && !(await free(p)); i++) await sleep(400);
    if (stop) return;
    run = current();
    const at = Date.now();
    kid = spawn(process.execPath, ['server/main.ts'], {
      cwd: resolve(PLAY, run),
      env: env({ PORT, HOST: '0.0.0.0', LAN: '1', DB: process.env.DB ?? resolve(ROOT, 'data/colonyte.db') }),
      stdio: 'inherit',
    });
    console.log(
      `sürüm ${run}\n${addresses()
        .map((a) => `  ${a.net === 'lan' ? 'Yerel ağ ' : 'Tailscale'}  http://${a.ip}:${PORT.split(',')[0]}`)
        .join('\n')}`,
    );
    kid.on('exit', (code) => {
      kid = null;
      if (stop) process.exit(0);
      const crash = run === current();
      if (crash) console.log(`sunucu durdu (${code}), yeniden açılıyor`);
      setTimeout(() => void start(), crash && Date.now() - at < 5000 ? 2000 : 50);
    });
  };
  setInterval(() => {
    if (kid && run && current() !== run) kid.kill('SIGTERM');
  }, 700);
  const quit = () => {
    stop = true;
    if (kid) kid.kill('SIGTERM');
    else process.exit(0);
  };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
  await start();
}
if (cmd) process.exit(0);
