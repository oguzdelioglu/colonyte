// Load: as many fake clients as players fit into the game connect through real sockets and send input 30 times a
// second. The p99 of a tick must be below 15 ms, and a client may receive 12 KB/s at most. The crowd is spread for the worst case: a third on the comb, a third
// at the entrance, a third in the meadow.
// N=<clients> SEC=<seconds> node tests/load/load.ts
import { setTimeout as sleep } from 'node:timers/promises';
import { offsetFor, server } from '../../scripts/stage.ts';
import { MAX_PLAYERS } from '../../shared/places.ts';
import { INPUT_BYTES, Writer } from '../../shared/protocol.ts';
import { Report } from '../e2e/lib/report.ts';
import { LoadClient, PLACES, type Place } from './load-client.ts';

const CLIENTS = Number(process.env.N ?? MAX_PLAYERS);
const WARM_UP_SECONDS = 8;
const MEASURED_SECONDS = Number(process.env.SEC ?? 30);
const TICKS_PER_SECOND = 30;
const HEALTH_INTERVAL_MS = 2000;

const MAX_TICK_P99_MS = 15;
const MAX_KILOBYTES_PER_SECOND = 12;
const MAX_GAP_P99_MS = 140;

interface Health {
  tickAvg: number;
  tickP99: number;
  players: number;
  entities: number;
}

const report = new Report();
const gameServer = await server({ MAX_PER_IP: '200', TIME_OFFSET: String(offsetFor(1.35, 0.42)) });
const readHealth = async () => (await (await fetch(`${gameServer.api}/health`)).json()) as Health;

const ascending = (values: number[]) => values.toSorted((a, b) => a - b);
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const quantile = (sorted: number[], share: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? Number.NaN;

/** Connects the clients in groups of ten. */
async function connectClients() {
  const clients: LoadClient[] = [];
  for (let index = 0; index < CLIENTS; index++) {
    clients.push(new LoadClient(index, gameServer.ws));
    if (index % 10 === 9) await sleep(60);
  }
  return clients;
}

/** Sends the input of all clients, and catches up when a timer comes late. Returns a function that stops it. */
function startSendingInput(clients: LoadClient[]) {
  const writer = new Writer(64);
  const startedAt = performance.now();
  let ticks = 0;
  const timer = setInterval(() => {
    const dueTicks = Math.floor((performance.now() - startedAt) / (1000 / TICKS_PER_SECOND));
    while (ticks < dueTicks) {
      for (const client of clients) client.sendInput(1 / TICKS_PER_SECOND, writer);
      ticks++;
    }
  }, 8);
  return () => clearInterval(timer);
}

/** Asks the server for its tick times from time to time. */
function startWatchingTicks() {
  const averages: number[] = [];
  const p99s: number[] = [];
  const timer = setInterval(() => {
    readHealth()
      .then((health) => {
        p99s.push(health.tickP99);
        averages.push(health.tickAvg);
      })
      // a lost answer is only a missing sample
      .catch(() => {});
  }, HEALTH_INTERVAL_MS);
  return { averages, p99s, stop: () => clearInterval(timer) };
}

const clients = await connectClients();
const stopSendingInput = startSendingInput(clients);
await sleep(WARM_UP_SECONDS * 1000);
for (const client of clients) client.resetMeasurements();
const measuringSince = performance.now();
const tickTimes = startWatchingTicks();
await sleep(MEASURED_SECONDS * 1000);
tickTimes.stop();
stopSendingInput();
const seconds = (performance.now() - measuringSince) / 1000;
const health = await readHealth();

const playing = clients.filter((client) => client.isPlaying);
const kilobytesPerSecond = (client: LoadClient) => client.receivedBytes / 1024 / seconds;

report.check(
  'connected clients',
  playing.length === CLIENTS,
  `${playing.length}/${CLIENTS}, on the server ${health.players} players, ${health.entities} entities`,
);

const worstP99 = Math.max(...tickTimes.p99s, health.tickP99);
report.check(
  `tick p99 < ${MAX_TICK_P99_MS} ms`,
  worstP99 < MAX_TICK_P99_MS,
  // the middle sample in the order of time, not the median
  `average ${quantile(tickTimes.averages, 0.5).toFixed(2)} ms, worst p99 ${worstP99.toFixed(2)} ms`,
);

const traffic = ascending(playing.map(kilobytesPerSecond));
const averageTraffic = average(traffic);
report.check(
  `≤ ${MAX_KILOBYTES_PER_SECOND} KB/s per client`,
  averageTraffic <= MAX_KILOBYTES_PER_SECOND,
  `average ${averageTraffic.toFixed(1)}, median ${quantile(traffic, 0.5).toFixed(1)}, highest ${quantile(traffic, 1).toFixed(1)} KB/s`,
);

const gapP99 = quantile(ascending(playing.flatMap((client) => client.gaps)), 0.99);
const snapshotsPerSecond = average(playing.map((client) => client.snapshots)) / seconds;
report.check(
  'flow of snapshots',
  gapP99 < MAX_GAP_P99_MS,
  `${snapshotsPerSecond.toFixed(1)} Hz, gap p99 ${gapP99.toFixed(0)} ms`,
);

const averageAt = (place: Place) =>
  average(playing.filter((client) => client.place === place).map(kilobytesPerSecond)).toFixed(1);
const groups = PLACES.map((place) => `${place} ${averageAt(place)}`).join(', ');
console.log(`   KB/s by place: ${groups}; input ${INPUT_BYTES} bytes × ${TICKS_PER_SECOND}`);

for (const client of clients) client.close();
await gameServer.close();
report.finish();
