// Oyun sunucusu: WebSocket + üretimde derlenmiş istemcinin statik dosyaları.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { Game } from './game.ts';
import { Client } from './client.ts';
import { Store } from './persist.ts';

const PORT = Number(process.env.PORT ?? 8787), HOST = process.env.HOST ?? '127.0.0.1', DIST = resolve(import.meta.dirname, '../dist'), MAX_PER_IP = Number(process.env.MAX_PER_IP ?? 12), TRUST = process.env.TRUST_PROXY === '1';
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
const store = new Store(process.env.DB ?? resolve(import.meta.dirname, '../data/colonyte.db')); store.prune(); const game = new Game({ store }); game.start();
const http = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x'); if (url.pathname === '/api/health') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ok: true, ...game.stats() })); return; }
  let p = normalize(join(DIST, decodeURIComponent(url.pathname))); if (!p.startsWith(DIST)) { res.statusCode = 403; res.end(); return; } if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html'); if (!existsSync(p)) { res.statusCode = 404; res.end('bulunamadı'); return; }
  res.setHeader('content-type', TYPES[extname(p)] ?? 'application/octet-stream'); res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('cache-control', url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'); createReadStream(p).pipe(res);
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false }), perIp = new Map<string, number>();
http.on('upgrade', (req, sock, head) => {
  const ip = (TRUST && String(req.headers['x-forwarded-for'] ?? '').split(',')[0]!.trim()) || req.socket.remoteAddress || '?', n = perIp.get(ip) ?? 0; if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws' || n >= MAX_PER_IP) { sock.destroy(); return; }
  wss.handleUpgrade(req, sock, head, (ws) => { perIp.set(ip, n + 1); ws.on('close', () => { const k = (perIp.get(ip) ?? 1) - 1; if (k) perIp.set(ip, k); else perIp.delete(ip); }); game.clients.add(new Client(ws, game, ip)); });
});
setInterval(() => { for (const c of game.clients) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; c.ws.ping(); } }, 15000).unref();
http.listen(PORT, HOST, () => console.log(`COLONYTE sunucusu hazır: ${HOST}:${PORT}`));
let quitting = false; const quit = () => { if (quitting) return; quitting = true; game.stop(); game.saveAll(); for (const c of game.clients) c.ws.close(1001, 'sunucu yeniden başlıyor'); http.close(); setTimeout(() => { store.close(); process.exit(0); }, 300); }; process.on('SIGINT', quit); process.on('SIGTERM', quit);
