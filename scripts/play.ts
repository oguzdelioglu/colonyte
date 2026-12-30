// The version that everybody plays. The code is copied to .play/ and runs from there, so that changes to the files in
// the repository do not disturb the players.
//   npm run play          builds a version if there is none, opens the server to the local network and Tailscale, and
//                         starts it again when it crashes
//   npm run play:update   builds and tries a new version; the running server changes to it within a few seconds, and the
//                         bees go on where they were
//   node scripts/play.ts pack        only builds and tries a version, and prints its directory (for tests and deploy)
//   node scripts/play.ts use <dir>   makes a packed version the current one
// Environment: PORT (several are separated by commas, the first one is the main address), DB, PLAY_DIR
import { type ChildProcess, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { build } from 'vite';
import { addresses } from '../server/net.ts';

const ROOT = resolve(import.meta.dirname, '..');
const PLAY_DIR = resolve(ROOT, process.env.PLAY_DIR ?? '.play');
/** Holds the name of the version that is played. */
const CURRENT_FILE = resolve(PLAY_DIR, 'current');
const PORT = process.env.PORT ?? '8787,5173';
const [MAIN_PORT, ...EXTRA_PORTS] = PORT.split(',').map(Number) as [number, ...number[]];

/** What a version needs besides the built client. */
const PACKED_FILES = ['server', 'shared', 'package.json'];
/** Older versions that stay on the disk. */
const OLD_VERSIONS_KEPT = 2;
const TRIAL_CHECKS = 60;
const TRIAL_CHECK_MS = 150;
const PORT_CHECK_MS = 400;
/** An extra port that is still taken after this many checks is left out. */
const EXTRA_PORT_CHECKS = 25;
const UPDATE_CHECK_MS = 700;
/** A server that ran for less than this is started again after a longer pause. */
const QUICK_CRASH_MS = 5000;
const RESTART_MS = 50;
const RESTART_AFTER_QUICK_CRASH_MS = 2000;

const sleep = (milliseconds: number) => new Promise<void>((done) => setTimeout(done, milliseconds));

/** Name of the version that is played, or '' if there is none. */
const currentVersion = () => (existsSync(CURRENT_FILE) ? readFileSync(CURRENT_FILE, 'utf8').trim() : '');

/** Environment for a server: that of this process without the settings for development. */
function serverEnv(values: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...values };
  delete env.DEV;
  delete env.TIME_OFFSET;
  return env;
}

// ---- making a version ----

async function answersCorrectly(port: string): Promise<boolean> {
  const address = `http://127.0.0.1:${port}`;
  const checkHealth = async () => (await fetch(`${address}/api/health`)).ok;
  const checkPage = async () => {
    const response = await fetch(`${address}/`);
    return response.ok && (await response.text()).includes('/assets/main-');
  };
  try {
    const results = await Promise.all([checkHealth(), checkPage()]);
    return results.every(Boolean);
  } catch {
    return false;
  }
}

/** Starts a version with an empty database in memory and checks whether it answers. */
async function tryVersion(directory: string): Promise<boolean> {
  const port = String(30000 + (process.pid % 20000));
  const child = spawn(process.execPath, ['server/main.ts'], {
    cwd: directory,
    env: serverEnv({ PORT: port, HOST: '127.0.0.1', DB: ':memory:' }),
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  let works = false;
  for (let check = 0; check < TRIAL_CHECKS && !works && child.exitCode === null; check++) {
    await sleep(TRIAL_CHECK_MS);
    works = await answersCorrectly(port);
  }
  child.kill('SIGTERM');
  return works;
}

/** Builds, copies and tries a version. If it does not work, the version that is played stays as it is. */
async function makeVersion(): Promise<string> {
  const timestamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const name = `r-${timestamp}`;
  const directory = resolve(PLAY_DIR, name);
  mkdirSync(directory, { recursive: true });
  await build({
    configFile: resolve(ROOT, 'vite.config.ts'),
    logLevel: 'warn',
    build: { outDir: resolve(directory, 'dist'), emptyOutDir: true },
  });
  for (const file of PACKED_FILES) cpSync(resolve(ROOT, file), resolve(directory, file), { recursive: true });
  if (!(await tryVersion(directory))) {
    rmSync(directory, { recursive: true, force: true });
    throw new Error('the new version did not start; the version that is played has not changed');
  }
  return name;
}

/** Makes a version the current one and deletes the oldest ones. A running server notices the change by itself. */
function activate(name: string) {
  // Renaming is atomic: nobody reads a half-written name.
  writeFileSync(`${CURRENT_FILE}.tmp`, name);
  renameSync(`${CURRENT_FILE}.tmp`, CURRENT_FILE);
  const others = readdirSync(PLAY_DIR).filter((entry) => /^r-\d+$/.test(entry) && entry !== name);
  for (const old of others.sort().slice(0, -OLD_VERSIONS_KEPT))
    rmSync(resolve(PLAY_DIR, old), { recursive: true, force: true });
}

/** tests/e2e/update.ts waits for this line. */
const printCurrentVersion = () => console.log('version in play:', currentVersion());

// ---- running the server ----

const canListen = (port: number, host: string) =>
  new Promise<boolean>((done) => {
    const probe = createServer();
    probe.once('error', () => done(false));
    probe.listen(port, host, () => probe.close(() => done(true)));
  });
/** macOS allows 0.0.0.0 while 127.0.0.1 is taken. Both are checked, so that two servers never open the same database. */
const isFree = async (port: number) => (await canListen(port, '127.0.0.1')) && (await canListen(port, '0.0.0.0'));

let child: ChildProcess | null = null;
let runningVersion = '';
let isStopping = false;
let hasReportedTakenPort = false;

async function waitForPorts() {
  while (!(await isFree(MAIN_PORT))) {
    if (!hasReportedTakenPort) console.log(`port ${MAIN_PORT} is taken, waiting for it`);
    hasReportedTakenPort = true;
    await sleep(PORT_CHECK_MS);
  }
  for (const port of EXTRA_PORTS)
    for (let check = 0; check < EXTRA_PORT_CHECKS && !(await isFree(port)); check++) await sleep(PORT_CHECK_MS);
}

function printAddresses() {
  const lines = addresses().map(({ net, ip }) => {
    const network = net === 'lan' ? 'Local network' : 'Tailscale    ';
    return `  ${network}  http://${ip}:${MAIN_PORT}`;
  });
  // tests/e2e/update.ts reads the version from this line.
  console.log(`version ${runningVersion}\n${lines.join('\n')}`);
}

async function startServer() {
  await waitForPorts();
  if (isStopping) return;
  runningVersion = currentVersion();
  const startedAt = Date.now();
  child = spawn(process.execPath, ['server/main.ts'], {
    cwd: resolve(PLAY_DIR, runningVersion),
    env: serverEnv({
      PORT,
      HOST: '0.0.0.0',
      LAN: '1',
      DB: process.env.DB ?? resolve(ROOT, 'data/colonyte.db'),
    }),
    stdio: 'inherit',
  });
  printAddresses();
  child.on('exit', (code) => {
    child = null;
    if (isStopping) process.exit(0);
    // After an update the server was ended on purpose.
    const hasCrashed = runningVersion === currentVersion();
    if (hasCrashed) console.log(`the server has stopped (${code}), starting it again`);
    const isQuickCrash = hasCrashed && Date.now() - startedAt < QUICK_CRASH_MS;
    setTimeout(() => void startServer(), isQuickCrash ? RESTART_AFTER_QUICK_CRASH_MS : RESTART_MS);
  });
}

function stop() {
  isStopping = true;
  if (child) child.kill('SIGTERM');
  else process.exit(0);
}

/** Runs the current version until this process is ended, and changes to a new version when there is one. */
async function serve() {
  if (!currentVersion()) activate(await makeVersion());
  setInterval(() => {
    if (child && runningVersion && currentVersion() !== runningVersion) child.kill('SIGTERM');
  }, UPDATE_CHECK_MS);
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await startServer();
}

// ---- command line ----

const command = process.argv[2] ?? '';
if (command === '') {
  await serve();
} else if (command === 'pack') {
  // deploy/deploy.ts reads the directory from the last line.
  console.log(resolve(PLAY_DIR, await makeVersion()));
} else if (command === 'use') {
  activate(process.argv[3]!.split('/').pop()!);
  printCurrentVersion();
} else if (command === 'update') {
  activate(await makeVersion());
  printCurrentVersion();
} else {
  console.log(`unknown command: ${command}`);
  process.exit(1);
}
if (command) process.exit(0);
