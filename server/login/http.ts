// Questions of the server to a provider. Whoever answers late, too much or with another address is not listened to.
const PATIENCE_MS = 8000;
const MAX_ANSWER_BYTES = 65536;

export interface Answer {
  status: number;
  text: string;
}

export async function ask(address: string, init: RequestInit = {}): Promise<Answer> {
  const response = await fetch(address, { ...init, redirect: 'error', signal: AbortSignal.timeout(PATIENCE_MS) });
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body ?? []) {
    size += part.length;
    if (size > MAX_ANSWER_BYTES) throw new Error('the answer is too long');
    parts.push(part);
  }
  return { status: response.status, text: Buffer.concat(parts).toString('utf8') };
}

/** Sends a form and returns the JSON object that comes back. Throws when the provider does not agree. */
export async function askWithForm(address: string, form: Record<string, string>): Promise<Record<string, unknown>> {
  const { status, text } = await ask(address, { method: 'POST', body: new URLSearchParams(form) });
  if (status !== 200) throw new Error(`the provider answers with ${status}`);
  return objectIn(text);
}

export function objectIn(text: string): Record<string, unknown> {
  const value: unknown = JSON.parse(text);
  if (typeof value !== 'object' || value === null) throw new Error('not an object');
  return value as Record<string, unknown>;
}
