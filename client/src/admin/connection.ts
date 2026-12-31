// The live connection of the admin page to the server, and the requests before it: session, sign in and out.
import type { AdminCommand, AdminMessage } from '../../../shared/admin.ts';

const PATH = '/api/admin/';
const RETRY_MS = 2000;

export type LoginResult = 'ok' | 'wrong' | 'wait' | 'off' | 'unreachable';
const RESULTS: Record<number, LoginResult> = { 200: 'ok', 401: 'wrong', 429: 'wait', 404: 'off' };

const post = (name: string, body: unknown) => fetch(PATH + name, { method: 'POST', body: JSON.stringify(body) });

/**
 * Whether there is a session; null when the admin page is closed. While a new version starts, somebody else answers for
 * the server with an error: that says nothing about the session, so this asks until the server itself answers.
 */
export async function hasSession(): Promise<boolean | null> {
  for (;;) {
    const answer = await fetch(`${PATH}session`)
      .then((response) => response.json())
      .catch(() => null);
    if (typeof answer?.open === 'boolean') return answer.open;
    if (answer?.why === 'off') return null;
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
}

export async function logIn(password: string): Promise<LoginResult> {
  try {
    return RESULTS[(await post('login', { password })).status] ?? 'unreachable';
  } catch {
    return 'unreachable';
  }
}
export const logOut = () => post('logout', {});

export class Connection {
  onMessage: (message: AdminMessage) => void = () => {};
  onStatus: (isLive: boolean) => void = () => {};
  /** The session has ended. */
  onEnd: () => void = () => {};
  private socket: WebSocket | null = null;
  private isClosed = false;

  open() {
    this.socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}${PATH}live`);
    this.socket.addEventListener('open', () => this.onStatus(true));
    this.socket.addEventListener('message', ({ data }) => this.onMessage(JSON.parse(data)));
    this.socket.addEventListener('close', () => {
      if (this.isClosed) return;
      this.onStatus(false);
      setTimeout(() => void this.retry(), RETRY_MS);
    });
  }

  private async retry() {
    if (this.isClosed) return;
    const isOpen = await hasSession();
    if (this.isClosed) return;
    if (isOpen) this.open();
    else this.onEnd();
  }

  send(command: AdminCommand) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(command));
  }

  close() {
    this.isClosed = true;
    this.socket?.close();
  }
}
