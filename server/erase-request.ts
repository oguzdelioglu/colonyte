// The page /delete-account/ deletes an account without the game: with a key that its browser has, or with a code from
// another device. The first request tells whose account it is, the second one deletes it.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { EraseAnswer } from '../shared/people.ts';
import { eraseAccount } from './game/erase.ts';
import type { Game } from './game.ts';
import { readToken } from './keys.ts';
import { levelOf } from './lineage.ts';
import { readObject } from './request.ts';

export const ERASE_PATH = '/api/erase';
const MAX_BODY_BYTES = 512;

/** `{token}` or `{code}`, and with `sure: 1` the account is gone. `address`: of the browser, because codes can be guessed. */
export async function answerErase(game: Game, request: IncomingMessage, response: ServerResponse, address: string) {
  response.setHeader('cache-control', 'no-store');
  const end = (status: number, answer?: EraseAnswer) => {
    response.statusCode = status;
    if (answer) response.setHeader('content-type', 'application/json');
    response.end(answer && JSON.stringify(answer));
  };
  const body = request.method === 'POST' ? await readObject(request, MAX_BODY_BYTES) : null;
  const code = typeof body?.code === 'string' ? body.code : '';
  const token = readToken(body?.token);
  if (!code && !token) return end(400);
  if (code && game.guard && !game.guard.allowsCode(address)) return end(429);
  const { keys } = game.store;
  const id = code ? keys.accountOfCode(code) : keys.accountOf(token);
  const profile = id ? game.profileOf(id) : null;
  if (!profile) return end(404);
  if (body?.sure !== 1) return end(200, { name: profile.name, lives: profile.meta.lives + 1, level: levelOf(profile) });
  eraseAccount(game, id);
  return end(200, { done: 1 });
}
