// Bees that hold on to a hornet stay on its body, on the screen of the bee as well as on the one of the hornet, while it
// flies fast turns and the news arrive late. Silent, opens no window.
import type { Page } from 'playwright-core';
import { Mode } from '../../shared/actions.ts';
import { HAS_JOINED, inMode, PAGE_IS_READY } from './lib/conditions.ts';
import { evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { FIT, type Screen, TestGame } from './lib/test-game.ts';

const LATENCY_MS = 120;
/** Bees that hold on besides the player. More of them would force the hornet to the ground. */
const HELPERS = 3;
const FLIGHT_MS = 3500;
const SETTLING_MS = 300;
/** Distance of a bee from the middle axis of the hornet (cm): its body touches the one of the hornet. */
const LARGEST_DISTANCE = 1;
/** How far a place on the hornet may shift, while the bees move their bodies (cm): in nearly all frames, and in one that is late. */
const USUAL_SHIFT = 0.12;
const LARGEST_SHIFT = 0.25;

limitTime(60);
const report = new Report();
const testGame = await TestGame.start();
const SCREEN: Screen = { width: 640, height: 360 };

declare const game: any;

async function join(name: string, kind: number, latency: number) {
  const page = await testGame.openPage(SCREEN);
  await page.goto(`${testGame.stage.url}/?q=low&lag=${latency}`);
  await waitUntil(page, PAGE_IS_READY, 30_000);
  await evaluate(page, `session.play('${name}',${kind})`);
  await waitUntil(page, HAS_JOINED, 30_000);
  await sendDev(page, { set: FIT });
  return page;
}

/** Looks at every frame of a flight: where each bee is on the drawn hornet, and where the news alone would put it. */
const measureFlight = (page: Page, milliseconds: number) =>
  page.evaluate(
    ({ milliseconds, cling, settling }) =>
      new Promise<{ bees: number; frames: number; distance: number; shifts: number[]; news: number; speed: number }>(
        (resolve) => {
          const until = performance.now() + milliseconds;
          /** first place of a bee on its seat, and when it was taken: the bee needs a moment to settle there */
          const first = new Map<string, { since: number; place?: [number, number, number] }>();
          const seen = new Set<number>();
          const result = { bees: 0, frames: 0, distance: 0, shifts: [] as number[], news: 0, speed: 0 };
          const drawnFrame = (anim: any) => {
            const { x, y, z, sx, sy, sz, ux, uy, uz, fx, fy, fz } = anim.moment.input;
            const frame = { x: x + sx, y: y + sy, z: z + sz, nx: ux, ny: uy, nz: uz, hx: fx, hy: fy, hz: fz };
            anim.lean(frame);
            return frame;
          };
          const placesOnHornet = () => {
            const isHornet = game.self.kind === 1;
            const bodies = [...game.others.all()];
            const hornet = isHornet
              ? { state: game.predictor.view, anim: game.own.anim }
              : bodies.map(({ kind, state, actor }) => ({ kind, state, anim: actor?.anim })).find((b) => b.kind === 1);
            if (!hornet) return;
            const { x, y, z, vx, vy, vz } = hornet.state;
            const middle = drawnFrame(hornet.anim);
            const side = [
              middle.hy * middle.nz - middle.hz * middle.ny,
              middle.hz * middle.nx - middle.hx * middle.nz,
              middle.hx * middle.ny - middle.hy * middle.nx,
            ] as [number, number, number];
            result.speed = Math.max(result.speed, Math.hypot(vx, vy, vz));
            const look = (id: number, seat: number, anim: any) => {
              const key = `${id}|${seat}`;
              if (!first.has(key)) first.set(key, { since: performance.now() });
              const known = first.get(key)!;
              if (performance.now() - known.since < settling) return;
              seen.add(id);
              const drawn = drawnFrame(anim);
              const [px, py, pz] = [drawn.x - middle.x, drawn.y - middle.y, drawn.z - middle.z];
              const place: [number, number, number] = [
                px * middle.hx + py * middle.hy + pz * middle.hz,
                px * middle.nx + py * middle.ny + pz * middle.nz,
                px * side[0] + py * side[1] + pz * side[2],
              ];
              known.place ??= place;
              const [fx, fy, fz] = known.place;
              result.shifts.push(Math.hypot(place[0] - fx, place[1] - fy, place[2] - fz));
              result.distance = Math.max(result.distance, Math.hypot(place[1], place[2]));
            };
            if (!isHornet && game.self.mode === cling) {
              look(game.self.id, game.self.seat, game.own.anim);
              const { body } = game.predictor;
              result.news = Math.max(result.news, Math.hypot(body.x - x, body.y - y, body.z - z));
            }
            for (const [id, { net }] of game.net.remotes)
              if (net.mode === cling && net.carrier) look(id, net.seat, game.others.get(id).actor.anim);
            result.bees = seen.size;
            result.frames++;
          };
          const frame = () => {
            placesOnHornet();
            if (performance.now() < until) requestAnimationFrame(frame);
            else resolve(result);
          };
          requestAnimationFrame(frame);
        },
      ),
    { milliseconds, cling: Mode.cling, settling: SETTLING_MS },
  );

const [bee, hornet] = await Promise.all([join('Ada', 0, LATENCY_MS), join('Vespa', 1, 0)]);
const height = await evaluate<number>(bee, 'game.world.height(300,100)+70');

await report.step('a bee holds on to a hornet in reach', async () => {
  await sendDev(hornet, { tp: [300, height, 100], set: { ...FIT, energy: 100 } });
  await waitUntil(hornet, 'Math.abs(game.self.x-300)<10');
  await sendDev(bee, { tp: [301.5, height, 100], set: FIT });
  await waitUntil(bee, 'Math.abs(game.self.x-301.5)<10&&[...game.others.all()].some(b=>b.kind===1)');
  await holdKey(bee, 'KeyF', inMode(Mode.cling));
  await sendDev(hornet, { ball: HELPERS });
  await waitUntil(bee, `[...game.net.remotes.values()].filter(r=>r.net.mode===${Mode.cling}).length>=${HELPERS}`);
  await bee.waitForTimeout(400);
});

const { keyboard } = hornet;
await keyboard.down('KeyW');
await keyboard.down('ShiftLeft');
const steering = evaluate(
  hornet,
  `new Promise(done=>{const from=performance.now();const turn=()=>{const t=performance.now()-from;
   game.input.yaw=Math.sin(t/350)*1.6;t<${FLIGHT_MS + 400}?requestAnimationFrame(turn):done()};turn()})`,
);
const [byBee, byHornet] = await Promise.all([measureFlight(bee, FLIGHT_MS), measureFlight(hornet, FLIGHT_MS)]);
await steering;

for (const [who, seen, bees] of [
  ['bee', byBee, 3],
  ['hornet', byHornet, 3],
] as const) {
  const { distance, news, speed, frames } = seen;
  const shifts = seen.shifts.sort((a, b) => a - b);
  const usual = shifts[Math.floor(shifts.length * 0.95)] ?? Number.POSITIVE_INFINITY;
  const largest = shifts.at(-1) ?? Number.POSITIVE_INFINITY;
  const detail = `${seen.bees} bees, ${frames} frames, ${speed.toFixed(0)} cm/s: ${distance.toFixed(2)} cm from the axis, shift ${usual.toFixed(3)} cm (once ${largest.toFixed(3)})${news ? `, without the correction ${news.toFixed(1)} cm away` : ''}`;
  report.check(
    `screen of the ${who}: everybody stays on the body of the hornet`,
    seen.bees >= bees && speed > 15 && distance < LARGEST_DISTANCE && usual < USUAL_SHIFT && largest < LARGEST_SHIFT,
    detail,
  );
}
await Promise.all([
  bee.screenshot({ path: '.shots/cling-bee.png' }),
  hornet.screenshot({ path: '.shots/cling-hornet.png' }),
]);
report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
