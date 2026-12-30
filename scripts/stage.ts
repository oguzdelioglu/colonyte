// Testler için geçici sahne: kendi kapılarında oyun sunucusu + vite. Kapanınca iz bırakmaz (veritabanı bellekte).
import { spawn } from 'node:child_process';
import { createServer, type Plugin } from 'vite';
import { DAY_S } from '../shared/constants.ts';
import { calendar } from '../shared/seasons.ts';

/** Sunucu saatini istenen mevsime (0..4) ve gün saatine (0..1) getiren ileri sarma, saniye. */
export function offsetFor(season: number, day: number) {
  const now = Date.now() / 1000;
  let best = 0,
    bd = 1e9;
  for (let k = 0; k <= 20; k++) {
    const o = k * DAY_S + ((((day - calendar(now).day) % 1) + 1) % 1) * DAY_S,
      d = Math.abs(calendar(now + o).season - season);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

/** Yalnız oyun sunucusu: rastgele kapı, bellekte veritabanı, DEV iletileri açık. RELEASE=dizin paketlenmiş sürümü açar. */
export async function server(env: Record<string, string> = {}) {
  const PORT = String(20000 + (process.pid % 20000)),
    srv = spawn(process.execPath, ['server/main.ts'], {
      cwd: process.env.RELEASE ?? '.',
      env: { ...process.env, PORT, DB: ':memory:', DEV: '1', ...env },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  process.on('exit', () => srv.kill('SIGKILL'));
  await new Promise<void>((r) =>
    srv.stdout.on('data', (d) => {
      if (String(d).includes('hazır')) r();
    }),
  );
  return {
    port: Number(PORT),
    ws: `ws://127.0.0.1:${PORT}/ws`,
    api: `http://127.0.0.1:${PORT}/api`,
    close: async () => {
      if (srv.exitCode !== null) return;
      const end = new Promise((r) => srv.once('exit', r));
      srv.kill('SIGTERM');
      await Promise.race([end, new Promise((r) => setTimeout(r, 2500))]);
    },
  };
}
/** Sunucu + vite: tarayıcı testleri için. */
export async function stage(env: Record<string, string> = {}, plugins: Plugin[] = []) {
  const up = server(env),
    port = 40000 + (process.pid % 20000),
    target = `127.0.0.1:${20000 + (process.pid % 20000)}`,
    vite = await createServer({
      configFile: 'vite.config.ts',
      plugins,
      cacheDir: 'node_modules/.vite',
      server: {
        port,
        strictPort: true,
        hmr: false,
        host: '127.0.0.1',
        proxy: { '/ws': { target: `ws://${target}`, ws: true }, '/api': `http://${target}` },
      },
      logLevel: 'silent',
    });
  await vite.listen();
  const s = await up;
  return {
    ...s,
    url: `http://127.0.0.1:${port}`,
    close: async () => {
      await vite.close().catch(() => {});
      await s.close();
    },
  };
}
