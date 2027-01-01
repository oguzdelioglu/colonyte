// A temporary stage for tests: game server and Vite on ports of their own. It leaves nothing behind (the database is in memory).
import { spawn } from 'node:child_process';
import { createServer, type Plugin } from 'vite';
import { DAY_S } from '../shared/constants.ts';
import { calendar } from '../shared/seasons.ts';

/**
 * The ports depend on the process, so that several tests can run at the same time. They stay below 49152: from there on
 * the system gives ports to outgoing connections, and one of them may have just the number that a test wants.
 */
const SERVER_PORT = 20000 + (process.pid % 20000);
const VITE_PORT = 40000 + (process.pid % 9000);
/** Where Vite serves the pages. */
export const PAGE_ORIGIN = `http://127.0.0.1:${VITE_PORT}`;
/** Where the game server is, for a page that does not ask the server from which it comes. */
export const SERVER_ORIGIN = `http://127.0.0.1:${SERVER_PORT}`;
/** The server prints this word when it accepts connections. */
const READY_WORD = 'server ready';
/** How long the server may take to save and exit. */
const EXIT_TIMEOUT_MS = 2500;
/** More days than a year has. */
const MAX_DAYS_AHEAD = 20;

/** Seconds to add to the clock of the server to reach a season (0..4) and a time of day (0..1). */
export function offsetFor(season: number, day: number) {
  const now = Date.now() / 1000;
  const untilTimeOfDay = ((((day - calendar(now).day) % 1) + 1) % 1) * DAY_S;
  let best = 0;
  let smallestError = 1e9;
  for (let days = 0; days <= MAX_DAYS_AHEAD; days++) {
    const offset = days * DAY_S + untilTimeOfDay;
    const error = Math.abs(calendar(now + offset).season - season);
    if (error < smallestError) {
      smallestError = error;
      best = offset;
    }
  }
  return best;
}

/** Only the game server, with the messages for development. RELEASE=<directory> starts another version instead. */
export async function server(env: Record<string, string> = {}) {
  // scripts often watch for minutes without touching anything
  const usual = { PORT: String(SERVER_PORT), DB: ':memory:', DEV: '1', AWAY_LIMIT: '0' };
  const settings: NodeJS.ProcessEnv = { ...process.env, ...usual, ...env };
  const child = spawn(process.execPath, ['server/main.ts'], {
    cwd: settings.RELEASE ?? '.',
    env: settings,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  process.on('exit', () => child.kill('SIGKILL'));
  await new Promise<void>((resolve, reject) => {
    child.once('exit', () => reject(new Error('The server stopped before it was ready')));
    child.stdout.on('data', (output) => {
      if (String(output).includes(READY_WORD)) resolve();
    });
  });
  const close = async () => {
    if (child.exitCode !== null) return;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGTERM');
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, EXIT_TIMEOUT_MS))]);
  };
  return {
    port: SERVER_PORT,
    ws: `ws://127.0.0.1:${SERVER_PORT}/ws`,
    api: `${SERVER_ORIGIN}/api`,
    close,
  };
}

/** Game server and Vite, for tests in the browser. */
export async function stage(env: Record<string, string> = {}, plugins: Plugin[] = []) {
  const starting = server(env);
  const target = `127.0.0.1:${SERVER_PORT}`;
  const vite = await createServer({
    configFile: 'vite.config.ts',
    plugins,
    cacheDir: 'node_modules/.vite',
    server: {
      port: VITE_PORT,
      strictPort: true,
      hmr: false,
      host: '127.0.0.1',
      proxy: { '/ws': { target: `ws://${target}`, ws: true }, '/api': { target: `http://${target}`, ws: true } },
    },
    logLevel: 'silent',
  });
  await vite.listen();
  let gameServer = await starting;
  return {
    ...gameServer,
    /**
     * Like a new version: for some seconds there is no server. `meanwhile` can change the database of the next one, and
     * `changes` its settings.
     */
    restart: async (pauseMs: number, meanwhile?: () => void, changes: Record<string, string> = {}) => {
      await gameServer.close();
      meanwhile?.();
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
      gameServer = await server({ ...env, ...changes });
    },
    url: PAGE_ORIGIN,
    close: async () => {
      await vite.close().catch(() => {});
      await gameServer.close();
    },
  };
}
