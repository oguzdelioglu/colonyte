// The way to the server for signing in, see shared/login.ts. The page leaves for the provider and comes back with a mark
// at the end of its address; who has signed in stands in a cookie that no script can read.
import {
  LOGIN_MARK,
  LOGIN_PATH,
  type LoginEnd,
  type LoginEndAnswer,
  type LoginStart,
  type LoginStartAnswer,
} from '../../../shared/login.ts';

/** The server asks the provider meanwhile. */
const PATIENCE_MS = 20_000;
/** Other pages of the game lead to the window for signing in with this end of the address. */
export const SIGN_IN_MARK = '#sign-in';

async function post<Answer extends object>(step: string, body: object): Promise<Answer | { problem: 'failed' }> {
  try {
    const response = await fetch(`${LOGIN_PATH}/${step}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    return response.ok ? ((await response.json()) as Answer) : { problem: 'failed' };
  } catch {
    return { problem: 'failed' };
  }
}

export const startLogin = (start: LoginStart) => post<LoginStartAnswer>('start', start) as Promise<LoginStartAnswer>;
export const endLogin = (end: LoginEnd) => post<LoginEndAnswer>('end', end) as Promise<LoginEndAnswer>;

/** Takes the mark out of the address: back from a provider, or on the way to the window. */
export function takeLoginFromAddress(): 'back' | 'wanted' | null {
  const { hash, pathname, search } = location;
  const isBack = hash.startsWith(LOGIN_MARK);
  if (!isBack && hash !== SIGN_IN_MARK) return null;
  history.replaceState(history.state, '', pathname + search);
  return isBack ? 'back' : 'wanted';
}
