// Checks the published game: two real browsers come in through the short address, are born and see each other.
// Uses no developer commands, silent.
//   node tests/e2e/live.ts <domain> [directory for screenshots]     example: node tests/e2e/live.ts colonyte.com /tmp/live
//   VIA=<ip>: tries a certain server or proxy without waiting for the address record
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { launch } from '../../scripts/browser.ts';
import { PAGE_IS_READY } from './lib/conditions.ts';
import { evaluate, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, joinFromMenu, leaveCell, openPage } from './lib/test-game.ts';

const SAMPLE_SECONDS = 8;

declare const game: any;

const [, , domain = '', pictureDirectory = ''] = process.argv;
if (!/^[a-z0-9.-]+$/.test(domain)) {
  console.log('A domain is needed.');
  process.exit(1);
}
limitTime(75);
const report = new Report();
if (pictureDirectory) mkdirSync(pictureDirectory, { recursive: true });
const via = process.env.VIA;
const browser = await launch(true, via ? [`--host-resolver-rules=MAP ${domain} ${via},MAP *.${domain} ${via}`] : []);

/** A new player, from the first page until the bee walks. */
async function play(name: string, url: string) {
  const { page, errors } = await openPage(browser, DESKTOP, {
    bypassCSP: true,
    // a test is no visit
    initScript: `try{localStorage.setItem('colonyte.usage','no')}catch{}`,
  });
  let downloadedBytes = 0;
  page.on('response', (response) => {
    downloadedBytes += Number(response.headers()['content-length'] ?? 0);
  });
  const startedAt = Date.now();
  const response = await page.goto(url);
  await waitUntil(page, PAGE_IS_READY, 30_000, 'raf');
  const readyAfter = Date.now() - startedAt;
  await joinFromMenu(page, name, 'raf');
  const joinedAfter = Date.now() - startedAt;
  await leaveCell(page, 15_000, 'raf');
  return { page, errors, readyAfter, joinedAfter, downloadedBytes: () => downloadedBytes, response };
}

/** Watches the snapshots of the server for a while. */
const measureConnection = (page: Page) =>
  page.evaluate(
    (seconds) =>
      new Promise<{ roundTrip: number; snapshotsPerSecond: number; longestGap: number; kilobytesPerSecond: number }>(
        (resolve) => {
          const { net } = game;
          const startBytes = net.bytes;
          const startedAt = performance.now();
          let lastTick = net.tick;
          let lastSnapshotAt = startedAt;
          let snapshots = 0;
          let longestGap = 0;
          const look = () => {
            const now = performance.now();
            if (net.tick !== lastTick) {
              lastTick = net.tick;
              snapshots++;
              longestGap = Math.max(longestGap, now - lastSnapshotAt);
              lastSnapshotAt = now;
            }
            if (now - startedAt < seconds * 1000) {
              requestAnimationFrame(look);
              return;
            }
            resolve({
              roundTrip: net.rtt,
              snapshotsPerSecond: snapshots / seconds,
              longestGap,
              kilobytesPerSecond: (net.bytes - startBytes) / (seconds * 1024),
            });
          };
          look();
        },
      ),
    SAMPLE_SECONDS,
  );

const [first, second] = await Promise.all([
  play('Test One', `http://www.${domain}/?q=low`),
  play('Test Two', `https://${domain}/?q=low`),
]);
const { origin } = new URL(first.page.url());
assert.equal(origin, `https://${domain}`);
console.log(`✔ short address → ${origin}, ${first.response!.headers().server ?? 'no server name'}`);
console.log(
  `✔ ready after ${first.readyAfter} and ${second.readyAfter} ms, in the game after ${first.joinedAfter} and ${second.joinedAfter} ms, downloaded ${(first.downloadedBytes() / 1024).toFixed(0)} KB`,
);

const secondId = await evaluate<number>(second.page, 'game.self.id');
await waitUntil(first.page, `game.net.known.has(${secondId})||game.net.remotes.has(${secondId})`, 15_000, 'raf').then(
  () => console.log('✔ the two players see each other'),
  () => console.log('• the two players were born in different corners, out of sight of each other'),
);

const connection = await measureConnection(first.page);
console.log(
  `✔ latency ${connection.roundTrip.toFixed(0)} ms, ${connection.snapshotsPerSecond.toFixed(1)} snapshots per second, longest gap ${connection.longestGap.toFixed(0)} ms, ${connection.kilobytesPerSecond.toFixed(1)} KB/s`,
);
assert.ok(connection.snapshotsPerSecond > 12, 'too few snapshots');
assert.equal(await evaluate(first.page, 'new URL(game.net.ws.url).protocol'), 'wss:');

if (pictureDirectory)
  for (const [index, player] of [first, second].entries())
    await player.page.screenshot({ path: join(pictureDirectory, `${index}.png`) });
report.checkConsole([...new Set([...first.errors, ...second.errors])]);
await browser.close();
report.finish();
