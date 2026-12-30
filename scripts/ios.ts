// Opens the game in Safari of the iOS simulator, to find problems with shaders and layout that only WebKit has.
// It makes no sound: development addresses are silent, and nothing touches the screen.
// UDID=… node scripts/ios.ts <name> '<js>' <milliseconds> …   (name '-': no screenshot)
//   The expressions can use tp(x, y, z, yaw, pitch).
// Environment: UDID (simulator, by default the running one), URLQ (more of the query), MENU=1 (stays in the menu),
//   SEASON (0..4), DAY (0..1), LIMIT (seconds)
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { offsetFor, stage } from './stage.ts';
import { exitAfter } from './timeout.ts';

const { env } = process;
const device = env.UDID ?? 'booted';
const isMenu = !!env.MENU;
const DEFAULT_WAIT_MS = 500;

const simulator = (...args: string[]) =>
  execFileSync('xcrun', ['simctl', ...args], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();

// ---- commands to the page ----
// Safari has no remote control here. The page asks for the next command and sends back the result.

interface Command {
  code: string;
  /** Receives the result as JSON. */
  finish: (result: string) => void;
}
const queue: Command[] = [];
/** Requests of the page that wait for a command. */
const waitingRequests: ((command: string) => void)[] = [];
const running = new Map<number, Command['finish']>();
let lastId = 0;

function deliver() {
  while (queue.length && waitingRequests.length) {
    const { code, finish } = queue.shift()!;
    const answer = waitingRequests.shift()!;
    lastId++;
    running.set(lastId, finish);
    answer(JSON.stringify({ id: lastId, js: code }));
  }
}

/** Runs an expression in the page. */
const evaluate = (code: string) =>
  new Promise<string>((finish) => {
    queue.push({ code, finish });
    deliver();
  });

/** Runs in the page: reports errors and carries out the commands one after the other. */
function pageAgent() {
  const post = (url: string, body: unknown) =>
    fetch(url, { method: 'POST', body: JSON.stringify(body) }).catch(() => {});
  addEventListener('error', (event) => post('/__log', ['error', event.message, event.filename, event.lineno]));
  addEventListener('unhandledrejection', ({ reason }) => post('/__log', ['rejected', String(reason?.stack || reason)]));
  for (const level of ['error', 'warn'] as const) {
    const original = console[level];
    console[level] = (...args: unknown[]) => {
      post('/__log', [level, ...args.map(String)]);
      original.apply(console, args);
    };
  }
  const runCommand = async (code: string) => {
    try {
      // biome-ignore lint/security/noGlobalEval: the commands are expressions from the command line of this tool
      return await globalThis.eval(code);
    } catch (error) {
      return `ERROR ${error}`;
    }
  };
  const work = async () => {
    for (;;) {
      try {
        const command = await (await fetch('/__cmd')).json();
        const result = await runCommand(command.js);
        await post('/__done', { id: command.id, r: result === undefined ? null : result });
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
  };
  work();
}

function receive(url: string, body: string) {
  const message = JSON.parse(body);
  if (url === '/__log') {
    console.log('  [safari]', message.join(' ').slice(0, 1500));
    return;
  }
  running.get(message.id)?.(JSON.stringify(message.r));
  running.delete(message.id);
}

function handleRequest(request: IncomingMessage, response: ServerResponse, next: () => void) {
  const url = request.url ?? '';
  if (!url.startsWith('/__')) {
    next();
    return;
  }
  if (url === '/__cmd') {
    waitingRequests.push((command) => response.end(command));
    deliver();
    return;
  }
  let body = '';
  request.on('data', (chunk) => {
    body += chunk;
  });
  request.on('end', () => {
    response.end('{}');
    receive(url, body);
  });
}

const agentPlugin: Plugin = {
  name: 'ios-agent',
  transformIndexHtml: () => [{ tag: 'script', children: `(${pageAgent})()`, injectTo: 'head-prepend' }],
  configureServer(server) {
    server.middlewares.use(handleRequest);
  },
};

// ---- functions that run in the page ----

/** Waits until the game is open and returns what WebKit offers. */
function waitForGame(isMenu: boolean) {
  const page = window as any;
  const isOpen = () => page.ready === true && (isMenu || (page.game?.joined && page.game.predictor.ready));
  const describe = () => {
    const gl = (document.getElementById('c') as HTMLCanvasElement).getContext('webgl2')!;
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      bootMs: Math.round(page.bootMs),
      gpu: debugInfo && gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL),
      float: !!gl.getExtension('EXT_color_buffer_float'),
      half: !!gl.getExtension('EXT_color_buffer_half_float'),
      blend: !!gl.getExtension('EXT_float_blend'),
      shaderErrors: page.checkPrograms ? page.checkPrograms() : [],
      screen: [innerWidth, innerHeight, devicePixelRatio],
    };
  };
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      if (!isOpen()) return;
      clearInterval(timer);
      resolve(describe());
    }, 150);
  });
}

function installTeleport() {
  const page = window as any;
  page.tp = (x: number, y: number, z: number, yaw?: number, pitch?: number) => {
    const { game } = page;
    game.net.send({ t: 'dev', tp: [x, y, z] });
    if (yaw !== undefined) game.input.yaw = yaw;
    if (pitch !== undefined) game.input.pitch = pitch;
    setTimeout(() => game.cam.snap(), 60);
  };
}

// ---- scenario ----

const args = process.argv.slice(2);
mkdirSync('.shots', { recursive: true });
exitAfter(Number(env.LIMIT ?? 70) * 1000);
const timeOffset = offsetFor(Number(env.SEASON ?? 1.35), Number(env.DAY ?? 0.42));
const game = await stage({ TIME_OFFSET: String(timeOffset) }, [agentPlugin]);
simulator('openurl', device, `${game.url}/?${isMenu ? '' : 'auto=iPhone&'}${env.URLQ ?? ''}`);
console.log('ready', await evaluate(`(${waitForGame})(${isMenu})`));
await evaluate(`(${installTeleport})()`);
for (let i = 0; i < args.length; i += 3) {
  const name = args[i];
  const result = await evaluate(args[i + 1] || 'null');
  await new Promise((resolve) => setTimeout(resolve, Number(args[i + 2] ?? DEFAULT_WAIT_MS)));
  if (name !== '-') simulator('io', device, 'screenshot', `.shots/${name}.png`);
  if (result !== 'null') console.log(name, result);
}
await game.close();
process.exit(0);
