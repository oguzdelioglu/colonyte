// Loaded into the game server before it starts (node --import): gives it the slow clock, and a small address to set the
// speed: GET /0.25
import { createServer } from 'node:http';
import { installSlowClock, type SlowClock } from './slow-clock.ts';

installSlowClock();
const { slowClock } = globalThis as unknown as { slowClock: SlowClock };
createServer((request, response) => {
  slowClock.setRate(Number(request.url!.slice(1)));
  response.end();
})
  .listen(Number(process.env.CLOCK_PORT), '127.0.0.1')
  .unref();
