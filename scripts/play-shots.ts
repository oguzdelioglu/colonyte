// Oyunu gerçek sunucuyla başsız Chrome'da açar, senaryoyu yürütür ve ekran görüntüsü alır.
// node scripts/play-shots.ts isim '<js>' bekleme_ms [isim js ms ...]   (URLQ ek sorgu, W/H boyut)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import { launch, collectErrors } from './browser.ts';
const [, , ...args] = process.argv, W = Number(process.env.W ?? 1280), H = Number(process.env.H ?? 720), PORT = '8799'; mkdirSync('.shots', { recursive: true });
const srv = spawn(process.execPath, ['server/main.ts'], { env: { ...process.env, PORT, DB: process.env.DB ?? ':memory:', DEV: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise<void>((r) => srv.stdout.on('data', (d) => { if (String(d).includes('hazır')) r(); }));
const vite = await createServer({ configFile: 'vite.config.ts', server: { port: 5197, strictPort: true, host: '127.0.0.1', proxy: { '/ws': { target: `ws://127.0.0.1:${PORT}`, ws: true }, '/api': `http://127.0.0.1:${PORT}` } }, logLevel: 'error' }); await vite.listen(); const b = await launch();
try {
  const p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH }), errs = collectErrors(p); await p.goto(`http://127.0.0.1:5197/?auto=Deneme&q=${process.env.Q ?? 'high'}${process.env.URLQ ? '&' + process.env.URLQ : ''}`);
  await p.waitForFunction('window.ready===true&&game.joined&&game.pred.ready', undefined, { timeout: 60000 }).catch(() => { throw new Error('açılmadı:\n' + errs.join('\n')); }); console.log('açılış', Math.round(await p.evaluate('bootMs') as number), 'ms');
  for (let i = 0; i < args.length; i += 3) { const r = await p.evaluate(args[i + 1] || 'void 0'); await p.waitForTimeout(Number(args[i + 2] ?? 500)); if (args[i] !== '-') await p.screenshot({ path: `.shots/${args[i]}.png` }); console.log(args[i], r === undefined ? '' : JSON.stringify(r)); }
  if (errs.length) console.log('KONSOL:', [...new Set(errs)].slice(0, 8).join('\n'));
} finally { await b.close(); await vite.close(); srv.kill('SIGTERM'); }
