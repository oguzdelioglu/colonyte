// Derlenmiş istemciyi sunar. Metin dosyaları bir kez sıkıştırılıp bellekte tutulur; ilk açılış bu yüzden hızlıdır.

import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const TEXT = new Set(['.html', '.js', '.css', '.svg', '.webmanifest', '.txt']);
const br = promisify(brotliCompress);
const gz = promisify(gzip);
/** Yalnız kendi kaynağımızdan yükleme; sayfa başka siteye gömülemez. */
const CSP =
  "default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'";
interface Entry {
  tag: string;
  raw: Buffer;
  br?: Buffer;
  gz?: Buffer;
}

export function serveStatic(root: string) {
  const cache = new Map<string, Promise<Entry>>();
  const load = async (p: string, tag: string): Promise<Entry> => {
    const raw = await readFile(p);
    if (!TEXT.has(extname(p)) || raw.length < 900) return { tag, raw };
    const [b, g] = await Promise.all([
      br(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 10 } }),
      gz(raw, { level: 9 }),
    ]);
    return { tag, raw, br: b, gz: g };
  };
  return async (req: IncomingMessage, res: ServerResponse) => {
    const end = (code: number, text: string) => {
      res.statusCode = code;
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.end(text);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      end(405, 'yöntem yok');
      return;
    }
    let path: string;
    try {
      path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    } catch {
      end(400, 'bozuk adres');
      return;
    }
    let p = normalize(join(root, path));
    if (p !== root && !p.startsWith(root + sep)) {
      end(403, 'yasak');
      return;
    }
    let s = await stat(p).catch(() => null);
    if (s?.isDirectory()) {
      p = join(p, 'index.html');
      s = await stat(p).catch(() => null);
    }
    if (!s) {
      end(404, 'bulunamadı');
      return;
    }
    const ext = extname(p);
    const page = ext === '.html';
    const tag = `"${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}"`;
    let q = cache.get(p);
    if (!q || (await q).tag !== tag) {
      q = load(p, tag);
      cache.set(p, q);
      q.catch(() => cache.delete(p));
    }
    const e = await q;
    let body = e.raw;
    res.setHeader('content-type', TYPES[ext] ?? 'application/octet-stream');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'same-origin');
    res.setHeader(
      'cache-control',
      path.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : page
          ? 'no-cache, no-transform'
          : 'public, max-age=3600',
    );
    if (page) {
      // paylaşım önizlemesi tam adres ister; no-transform: vekil sayfaya kendi betiğini eklemesin
      res.setHeader('content-security-policy', CSP);
      const host = req.headers.host ?? '';
      const proto = String(req.headers['x-forwarded-proto'] ?? 'http')
        .split(',')[0]!
        .trim();
      if (proto === 'https') res.setHeader('strict-transport-security', 'max-age=15552000');
      if (/^[\w.:-]+$/.test(host) && /^https?$/.test(proto))
        body = Buffer.from(
          body.toString('utf8').replaceAll('content="/og.jpg"', `content="${proto}://${host}/og.jpg"`),
        );
      const ae = String(req.headers['accept-encoding'] ?? '');
      if (/\bbr\b/.test(ae)) {
        body = await br(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
        res.setHeader('content-encoding', 'br');
      } else if (/\bgzip\b/.test(ae)) {
        body = await gz(body);
        res.setHeader('content-encoding', 'gzip');
      }
      res.setHeader('vary', 'accept-encoding');
      res.setHeader('content-length', body.length);
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    res.setHeader('etag', tag);
    if (e.br) res.setHeader('vary', 'accept-encoding');
    if (req.headers['if-none-match'] === tag) {
      res.statusCode = 304;
      res.end();
      return;
    }
    const ae = String(req.headers['accept-encoding'] ?? '');
    if (e.br && /\bbr\b/.test(ae)) {
      body = e.br;
      res.setHeader('content-encoding', 'br');
    } else if (e.gz && /\bgzip\b/.test(ae)) {
      body = e.gz;
      res.setHeader('content-encoding', 'gzip');
    }
    res.setHeader('content-length', body.length);
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}
