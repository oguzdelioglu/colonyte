// What the parts of the server that answer requests over HTTP have in common.
import type { IncomingMessage, ServerResponse } from 'node:http';

/** Whether the page was opened over HTTPS. The proxy in front of us says so. */
export const isSecure = ({ headers }: IncomingMessage) =>
  String(headers['x-forwarded-proto'] ?? '').startsWith('https');

/** The value of a cookie, or ''. */
export function readCookie({ headers }: IncomingMessage, name: string): string {
  for (const part of (headers.cookie ?? '').split(';')) {
    const [key, value = ''] = part.trim().split('=');
    if (key === name) return value;
  }
  return '';
}

export function sendJson(response: ServerResponse, value: unknown, status = 200) {
  response.statusCode = status;
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(value));
}

/** The text of a request, or null when it is too long or breaks off. */
export async function readText(request: IncomingMessage, maxBytes: number): Promise<string | null> {
  const parts: Buffer[] = [];
  let size = 0;
  try {
    for await (const part of request) {
      size += part.length;
      if (size > maxBytes) return null;
      parts.push(part);
    }
  } catch {
    return null;
  }
  return Buffer.concat(parts).toString('utf8');
}

/** A small JSON object, or null. */
export async function readObject(request: IncomingMessage, maxBytes: number): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = JSON.parse((await readText(request, maxBytes)) ?? 'null');
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
