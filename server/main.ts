// Oyun sunucusu: WebSocket + üretimde derlenmiş istemcinin statik dosyaları.
import { createServer, type IncomingMessage } from 'node:http';
import { resolve } from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { Client } from './client.ts';
import { Game } from './game.ts';
import { addresses, isLocal, isLoopback } from './net.ts';
import { Store } from './persist.ts';
import { serveStatic } from './static.ts';

/** Birden çok kapı virgülle verilir; ilki asıl adrestir. */
const PORTS = (process.env.PORT ?? '8787').split(',').map(Number);
const HOST = process.env.HOST ?? '127.0.0.1';
const DIST = resolve(import.meta.dirname, '../dist');
const MAX_PER_IP = Number(process.env.MAX_PER_IP ?? 12);
/** önümüzdeki güvenilir vekil sayısı; adres listenin sonundan okunur, istemci başa sahte adres ekleyemez */
const HOPS = Number(process.env.TRUST_PROXY ?? 0);
/** LAN=1: yalnız bu bilgisayar, yerel ağ ve Tailscale bağlanabilir */
const LAN = process.env.LAN === '1';
const store = new Store(process.env.DB ?? resolve(import.meta.dirname, '../data/colonyte.db'));
store.prune();
const game = new Game({ store });
game.start();
const files = serveStatic(DIST);
const json = (o: unknown) => JSON.stringify(o);
const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
const perIp = new Map<string, number>();
/** Tarayıcılar yalnız oyunun kendi sayfasından bağlanabilir. */
const ours = (req: IncomingMessage) => {
  const o = req.headers.origin;
  if (!o) return true;
  try {
    return new URL(o).host === req.headers.host;
  } catch {
    return false;
  }
};
const upgrade = (req: IncomingMessage, sock: Duplex, head: Buffer) => {
  const ip =
    (HOPS &&
      String(req.headers['x-forwarded-for'] ?? '')
        .split(',')
        .at(-HOPS)
        ?.trim()) ||
    req.socket.remoteAddress ||
    '?';
  const n = perIp.get(ip) ?? 0;
  if ((req.url ?? '').split('?')[0] !== '/ws' || !ours(req) || (n >= MAX_PER_IP && !isLoopback(ip))) {
    sock.destroy();
    return;
  }
  wss.handleUpgrade(req, sock, head, (ws) => {
    perIp.set(ip, n + 1);
    ws.on('close', () => {
      const k = (perIp.get(ip) ?? 1) - 1;
      if (k) perIp.set(ip, k);
      else perIp.delete(ip);
    });
    game.clients.add(new Client(ws, game, ip));
  });
};
const servers = PORTS.map((port, i) => {
  const http = createServer((req, res) => {
    if (req.url === '/api/health' || req.url === '/api/addr') {
      res.setHeader('content-type', 'application/json');
      res.end(
        req.url === '/api/health'
          ? json({ ok: true, ...game.stats() })
          : json(
              LAN && isLoopback(req.socket.remoteAddress ?? '')
                ? addresses().map((a) => ({ net: a.net, url: `http://${a.ip}:${PORTS[0]}` }))
                : [],
            ),
      );
      return;
    }
    files(req, res).catch(() => {
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    });
  });
  if (LAN)
    http.on('connection', (s) => {
      if (!isLocal(s.remoteAddress ?? '')) s.destroy();
    });
  http.on('upgrade', upgrade);
  http.on('error', (e) => {
    console.log(`kapı ${port} açılamadı: ${e.message}`);
    if (!i) process.exit(1);
  }); // yan kapı doluysa oyun yine açılır
  http.listen(port, HOST, () => console.log(`COLONYTE sunucusu hazır: ${HOST}:${port}`));
  return http;
});
setInterval(() => {
  for (const c of game.clients) {
    if (!c.alive) {
      c.ws.terminate();
      continue;
    }
    c.alive = false;
    c.ws.ping();
  }
}, 15000).unref();
/** Yedek: açılıştan 10 dakika sonra ve her 6 saatte bir. */
if (process.env.BACKUP_DIR) {
  const save = () => {
    try {
      store.backup(process.env.BACKUP_DIR!);
    } catch (e) {
      console.error('yedek alınamadı:', (e as Error).message);
    }
  };
  setTimeout(save, 600_000).unref();
  setInterval(save, 6 * 3600_000).unref();
}
let quitting = false;
const quit = () => {
  if (quitting) return;
  quitting = true;
  game.stop();
  game.saveAll(true);
  for (const c of game.clients) c.ws.close(1001, 'sunucu yeniden başlıyor');
  for (const h of servers) h.close();
  setTimeout(() => {
    store.close();
    process.exit(0);
  }, 300);
};
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
