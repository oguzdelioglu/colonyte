// Serves the built client. Text files are compressed once and kept in memory, which makes the first visit fast.

import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const CONTENT_TYPES: Record<string, string> = {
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
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.webmanifest', '.txt']);
/** Smaller files are not worth compressing. */
const MIN_COMPRESSED_BYTES = 900;
/** Files are compressed once, so they get more effort than pages, which are compressed for every request. */
const FILE_BROTLI_QUALITY = 10;
const PAGE_BROTLI_QUALITY = 5;
const HSTS = 'max-age=15552000';
/** Google Analytics, which the page uses until the player turns it off. PostHog is reached through usage.ts. */
const ANALYTICS_SCRIPTS = 'https://*.googletagmanager.com';
const ANALYTICS_SERVERS = `${ANALYTICS_SCRIPTS} https://*.google-analytics.com https://*.analytics.google.com`;
/** Everything else comes from our own origin, and no other site can embed the page. */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' ${ANALYTICS_SCRIPTS}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${ANALYTICS_SERVERS}`,
  `connect-src 'self' ws: wss: ${ANALYTICS_SERVERS}`,
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join('; ');

const brotli = promisify(brotliCompress);
const gzipped = promisify(gzip);
const brotliWith = (content: Buffer, quality: number) =>
  brotli(content, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } });

interface CachedFile {
  tag: string;
  raw: Buffer;
  br?: Buffer;
  gz?: Buffer;
}

async function loadFile(file: string, tag: string): Promise<CachedFile> {
  const raw = await readFile(file);
  if (!COMPRESSIBLE.has(extname(file)) || raw.length < MIN_COMPRESSED_BYTES) return { tag, raw };
  const [br, gz] = await Promise.all([brotliWith(raw, FILE_BROTLI_QUALITY), gzipped(raw, { level: 9 })]);
  return { tag, raw, br, gz };
}

const statOrNull = (file: string) => stat(file).catch(() => null);

function sendText(response: ServerResponse, status: number, text: string) {
  response.statusCode = status;
  response.setHeader('content-type', 'text/plain; charset=utf-8');
  response.end(text);
}

function sendBody(request: IncomingMessage, response: ServerResponse, body: Buffer) {
  response.setHeader('content-length', body.length);
  response.end(request.method === 'HEAD' ? undefined : body);
}

/** The path of the requested address, or null when the address is malformed. */
function requestedPath(request: IncomingMessage): string | null {
  try {
    return decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname);
  } catch {
    return null;
  }
}

function cacheControl(path: string, isPage: boolean): string {
  // the names of built files contain a hash, so they never change
  if (path.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  // no-transform: a proxy must not add a script of its own to the page
  if (isPage) return 'no-cache, no-transform';
  return 'public, max-age=3600';
}

/** The preview of a shared link needs a complete address. */
function withAbsolutePreviewImage(page: Buffer, protocol: string, host: string): Buffer {
  if (!/^[\w.:-]+$/.test(host) || !/^https?$/.test(protocol)) return page;
  return Buffer.from(page.toString('utf8').replaceAll('content="/og.jpg"', `content="${protocol}://${host}/og.jpg"`));
}

async function sendPage(request: IncomingMessage, response: ServerResponse, page: Buffer) {
  response.setHeader('content-security-policy', CONTENT_SECURITY_POLICY);
  const host = request.headers.host ?? '';
  const protocol = String(request.headers['x-forwarded-proto'] ?? 'http')
    .split(',')[0]!
    .trim();
  if (protocol === 'https') response.setHeader('strict-transport-security', HSTS);
  let body = withAbsolutePreviewImage(page, protocol, host);
  const accepted = String(request.headers['accept-encoding'] ?? '');
  if (/\bbr\b/.test(accepted)) {
    body = await brotliWith(body, PAGE_BROTLI_QUALITY);
    response.setHeader('content-encoding', 'br');
  } else if (/\bgzip\b/.test(accepted)) {
    body = await gzipped(body);
    response.setHeader('content-encoding', 'gzip');
  }
  response.setHeader('vary', 'accept-encoding');
  sendBody(request, response, body);
}

function sendFile(request: IncomingMessage, response: ServerResponse, file: CachedFile) {
  response.setHeader('etag', file.tag);
  if (file.br) response.setHeader('vary', 'accept-encoding');
  if (request.headers['if-none-match'] === file.tag) {
    response.statusCode = 304;
    response.end();
    return;
  }
  let body = file.raw;
  const accepted = String(request.headers['accept-encoding'] ?? '');
  if (file.br && /\bbr\b/.test(accepted)) {
    body = file.br;
    response.setHeader('content-encoding', 'br');
  } else if (file.gz && /\bgzip\b/.test(accepted)) {
    body = file.gz;
    response.setHeader('content-encoding', 'gzip');
  }
  sendBody(request, response, body);
}

/** A request handler for the files below `root`. */
export function serveStatic(root: string) {
  const cache = new Map<string, Promise<CachedFile>>();

  const cachedFile = async (file: string, tag: string): Promise<CachedFile> => {
    let entry = cache.get(file);
    if (!entry || (await entry).tag !== tag) {
      entry = loadFile(file, tag);
      cache.set(file, entry);
      entry.catch(() => cache.delete(file));
    }
    return entry;
  };

  return async (request: IncomingMessage, response: ServerResponse) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      sendText(response, 405, 'method not allowed');
      return;
    }
    const path = requestedPath(request);
    if (path === null) {
      sendText(response, 400, 'malformed address');
      return;
    }
    let file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) {
      sendText(response, 403, 'forbidden');
      return;
    }
    let info = await statOrNull(file);
    if (info?.isDirectory()) {
      file = join(file, 'index.html');
      info = await statOrNull(file);
    }
    if (!info) {
      sendText(response, 404, 'not found');
      return;
    }

    const extension = extname(file);
    const isPage = extension === '.html';
    const tag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const content = await cachedFile(file, tag);
    response.setHeader('content-type', CONTENT_TYPES[extension] ?? 'application/octet-stream');
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('referrer-policy', 'same-origin');
    response.setHeader('cache-control', cacheControl(path, isPage));
    if (path.startsWith('/admin')) response.setHeader('x-robots-tag', 'noindex, nofollow');
    if (isPage) await sendPage(request, response, content.raw);
    else sendFile(request, response, content);
  };
}
