// Hands the milestones of players who have not turned the counting off on to PostHog. The page sends them to its own site,
// because many browsers block every request to a counting service, also when the player has said yes.
// Works only where USAGE_URL is set. Nothing is stored or logged here.
import type { IncomingMessage, ServerResponse } from 'node:http';

/** This key can only send events. It is set here, so nobody can use the server to reach another project. */
const PROJECT_KEY = 'phc_v7xcrC9oVqBj93B2CtWLbncNgddzWFgStpfMFX7SZDfB';
const PREFIX = 'colonyte_';
const EVENT_NAME = /^[a-z][a-z_]{1,39}$/;
const PROPERTY_NAME = /^\$?[a-z][a-z_]{0,39}$/;
const VISITOR = /^[0-9a-f-]{36}$/;
const MAX_BODY_BYTES = 8192;
const MAX_PROPERTIES = 40;
const MAX_TEXT_LENGTH = 500;
const MAX_PER_MINUTE = 60;
const MINUTE_MS = 60_000;
/** More open requests than this mean that PostHog does not answer. Further events are dropped. */
const MAX_OPEN = 50;
const TIMEOUT_MS = 8000;

type Values = Record<string, string | number | boolean>;

export interface UsageEvent {
  event: string;
  distinct_id: string;
  timestamp: string;
  properties: Values;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Only plain values with ordinary names, and texts of limited length. */
function cleanProperties(properties: Record<string, unknown>): Values {
  const clean: Values = {};
  for (const [name, value] of Object.entries(properties).slice(0, MAX_PROPERTIES)) {
    if (!PROPERTY_NAME.test(name)) continue;
    if (typeof value === 'string') clean[name] = value.slice(0, MAX_TEXT_LENGTH);
    else if (typeof value === 'number' || typeof value === 'boolean') clean[name] = value;
  }
  return clean;
}

/** The event in a message of the page, or null when it is not one of ours. */
export function readEvent(body: string): UsageEvent | null {
  let message: unknown;
  try {
    message = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isRecord(message) || !isRecord(message.properties)) return null;
  const { event, distinct_id, timestamp, properties } = message;
  if (typeof event !== 'string' || !EVENT_NAME.test(event)) return null;
  if (typeof distinct_id !== 'string' || !VISITOR.test(distinct_id)) return null;
  if (typeof timestamp !== 'string' || Number.isNaN(Date.parse(timestamp))) return null;
  return { event, distinct_id, timestamp, properties: cleanProperties(properties) };
}

/** The text of a request, or null when it is too long or breaks off. */
async function readBody(request: IncomingMessage): Promise<string | null> {
  const parts: Buffer[] = [];
  let size = 0;
  try {
    for await (const part of request) {
      size += part.length;
      if (size > MAX_BODY_BYTES) return null;
      parts.push(part);
    }
  } catch {
    return null;
  }
  return Buffer.concat(parts).toString('utf8');
}

/** A request handler that passes events on to `url`. */
export function forwardUsage(url: string) {
  const countPerIp = new Map<string, number>();
  let minute = 0;
  let open = 0;

  const isOverLimit = (ip: string) => {
    const now = Math.floor(Date.now() / MINUTE_MS);
    if (now !== minute) countPerIp.clear();
    minute = now;
    const count = (countPerIp.get(ip) ?? 0) + 1;
    countPerIp.set(ip, count);
    return count > MAX_PER_MINUTE;
  };

  const forward = async ({ event, properties, ...rest }: UsageEvent, ip: string) => {
    open++;
    try {
      // PostHog finds the country with the address of the player; without it every player would be where the server is
      const body = { api_key: PROJECT_KEY, event: PREFIX + event, ...rest, properties: { ...properties, $ip: ip } };
      const answer = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await answer.body?.cancel();
    } catch {
      // PostHog cannot be reached: the game does not depend on it.
    } finally {
      open--;
    }
  };

  return async (request: IncomingMessage, response: ServerResponse, ip: string) => {
    const answer = (status: number) => {
      response.statusCode = status;
      response.end();
    };
    if (request.method !== 'POST') return answer(405);
    if (isOverLimit(ip)) return answer(429);
    const body = await readBody(request);
    const event = body === null ? null : readEvent(body);
    if (!event) return answer(400);
    answer(204);
    if (open < MAX_OPEN) await forward(event, ip);
  };
}
