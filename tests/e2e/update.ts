// The permanent game server (scripts/play.ts): while somebody plays, an update is published and the server crashes; the
// player goes on by itself from the same place. Runs with a port, package directory and database of its own and does not
// touch a game server that is running.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from '../../scripts/browser.ts';
import { PAGE_IS_READY } from './lib/conditions.ts';
import { evaluate, PATIENCE_MS, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { joinFromMenu, leaveCell, openPage } from './lib/test-game.ts';

// Words that scripts/play.ts and the server print.
const READY_WORD = 'server ready';
const RELEASE_PATTERN = /version (r-\d+)/;
const PLAYED_RELEASE = 'version in play';

const POLLING_MS = 50;
/** The game is built before it starts, and again for the update. */
const BUILDING_MS = 2 * PATIENCE_MS;
/** Farthest the bee may be from its old place after an update, in cm. */
const MAX_SHIFT = 1.5;

limitTime();
const report = new Report();
const temporaryDirectory = mkdtempSync(join(tmpdir(), 'colonyte-'));
const packageDirectory = `.play/test-${process.pid}`;
const port = 20000 + (process.pid % 20000);
const env = {
  ...process.env,
  PLAY_DIR: packageDirectory,
  DB: join(temporaryDirectory, 'game.db'),
  PORT: `${port},${port + 1}`,
};

const supervisor = spawn(process.execPath, ['scripts/play.ts'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
let supervisorOutput = '';
supervisor.stdout.on('data', (output) => {
  supervisorOutput += output;
});
process.on('exit', () => {
  try {
    supervisor.kill('SIGTERM');
  } catch {
    // it has already ended
  }
  for (const directory of [temporaryDirectory, packageDirectory]) rmSync(directory, { recursive: true, force: true });
});

/** Waits for a condition and returns how long it took, in ms. */
async function waitFor(condition: () => boolean | Promise<boolean>, failure: string, timeout = PATIENCE_MS) {
  const startedAt = Date.now();
  while (!(await condition())) {
    if (Date.now() - startedAt > timeout) throw new Error(failure);
    await new Promise((resolve) => setTimeout(resolve, POLLING_MS));
  }
  return Date.now() - startedAt;
}

/** Process id of the game server that the supervisor runs. */
function findServerProcess() {
  const children = execFileSync('pgrep', ['-P', String(supervisor.pid)], { encoding: 'utf8' });
  return Number(children.trim().split('\n')[0]);
}

await waitFor(() => supervisorOutput.includes(READY_WORD), 'the server did not start', BUILDING_MS);
const browser = await launch(true);
const { page, errors } = await openPage(browser, { width: 640, height: 360 }, { bypassCSP: true });
await page.goto(`http://127.0.0.1:${port}/?q=low`);
await waitUntil(page, PAGE_IS_READY);
await joinFromMenu(page, 'Stayer');
await leaveCell(page);
await page.waitForTimeout(400);

const isOnline = () => evaluate<boolean>(page, `session.status==='online'&&!!game.self&&game.predictor.ready`);
const readBee = () =>
  evaluate<{ x: number; y: number; z: number; age: number; token: string }>(
    page,
    '({x:game.self.x,y:game.self.y,z:game.self.z,age:game.self.age,token:session.token})',
  );

/** Follows the player through a break of the connection. Returns how far the bee was moved, in cm. */
async function surviveBreak(name: string, cause: () => void) {
  const before = await readBee();
  const oldProcess = findServerProcess();
  cause();
  await waitFor(async () => !(await isOnline()), `${name}: the connection did not break`, BUILDING_MS);
  const offlineMs = await waitFor(isOnline, `${name}: the player did not come back`);
  const after = await readBee();
  const shift = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z);
  assert.notEqual(findServerProcess(), oldProcess);
  assert.equal(after.token, before.token);
  assert.ok(after.age >= before.age - 0.02, `age ${before.age} → ${after.age}`);
  console.log(`✔ ${name}: back after ${(offlineMs / 1000).toFixed(1)} s, moved by ${shift.toFixed(1)} cm`);
  return shift;
}

const firstRelease = RELEASE_PATTERN.exec(supervisorOutput)![1]!;
let updateOutput = '';
const update = spawn(process.execPath, ['scripts/play.ts', 'update'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
update.stdout.on('data', (output) => {
  updateOutput += output;
});
assert.ok((await surviveBreak('update', () => {})) < MAX_SHIFT, 'the bee lost its place');
assert.ok(updateOutput.includes(PLAYED_RELEASE) && !updateOutput.includes(firstRelease), updateOutput);
await page.waitForTimeout(500);
await surviveBreak('crash', () => process.kill(findServerProcess(), 'SIGKILL'));

// a request can fall into the moment in which there is no server
report.checkConsole([...new Set(errors)].filter((error) => !/WebSocket|ERR_CONNECTION_REFUSED/i.test(error)));
await browser.close();
report.finish();
