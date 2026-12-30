// Opens the game with a real server in headless Chrome, plays a scenario and takes screenshots.
// node scripts/play-shots.ts <name> '<js>' <milliseconds> …   (name '-': no screenshot)
//   The expressions can use run, tp, avg and near, see `installHelpers`.
// Environment: W, H (size), Q (quality), URLQ (more of the query), TOUCH=1, MENU=1 (stays in the menu),
//   SEASON (0..4), DAY (0..1), DB (database file), LIMIT (seconds)
// The frames are advanced by the script, because an unlimited frame rate would choke the graphics card.
import { mkdirSync } from 'node:fs';
import { collectErrors, launch } from './browser.ts';
import { offsetFor, stage } from './stage.ts';
import { exitAfter } from './timeout.ts';

const { env } = process;
const DEFAULT_RUN_MS = 350;

/** Runs in the page: adds the helpers for the expressions of the scenario. */
function installHelpers() {
  const page = window as any;
  const { game } = page;

  /** Lets the game run. */
  page.run = async (milliseconds: number) => {
    const start = performance.now();
    let last = start;
    do {
      const now = performance.now();
      page.step(Math.min(0.1, Math.max(0.008, (now - last) / 1000)));
      last = now;
      await new Promise((resolve) => setTimeout(resolve, 10));
    } while (performance.now() - start < milliseconds);
  };

  /** Moves the player and, if given, turns the view. */
  page.tp = (x: number, y: number, z: number, yaw?: number, pitch?: number) => {
    game.net.send({ t: 'dev', tp: [x, y, z] });
    if (yaw !== undefined) game.input.yaw = yaw;
    if (pitch !== undefined) game.input.pitch = pitch;
    setTimeout(() => game.cam.snap(), 60);
  };

  /** Average color of a part of the picture (0..1 from the upper left corner) and the deviation of its green. */
  page.avg = (x0: number, y0: number, x1: number, y1: number) => {
    const gl = (document.getElementById('c') as HTMLCanvasElement).getContext('webgl2')!;
    game.frame(0.016);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const width = Math.round((x1 - x0) * gl.drawingBufferWidth);
    const height = Math.round((y1 - y0) * gl.drawingBufferHeight);
    const left = Math.round(x0 * gl.drawingBufferWidth);
    const bottom = Math.round((1 - y1) * gl.drawingBufferHeight);
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(left, bottom, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let red = 0;
    let green = 0;
    let blue = 0;
    let greenSquared = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      red += pixels[i]!;
      green += pixels[i + 1]!;
      blue += pixels[i + 2]!;
      greenSquared += pixels[i + 1]! * pixels[i + 1]!;
    }
    const count = width * height;
    const deviation = Math.sqrt(Math.max(0, greenSquared / count - (green / count) ** 2));
    return [red / count, green / count, blue / count, deviation].map((value) => Number(value.toFixed(1)));
  };

  /** Goes to a flower of a species, at an offset from its head. */
  page.near = (
    species: number,
    dx: number,
    dy: number,
    dz: number,
    yaw?: number,
    pitch?: number,
    season = 1.3,
    index = 7,
  ) => {
    const flower = game.world.flowers.filter((candidate: any) => candidate.species === species)[index];
    game.scene.force = { day: 0.42, season };
    page.tp(flower.x + dx, flower.y + dy, flower.z + dz, yaw, pitch);
    return [flower.x, flower.y, flower.z, flower.radius].map((value) => Number(value.toFixed(1)));
  };
}

const args = process.argv.slice(2);
const isMenu = !!env.MENU;
mkdirSync('.shots', { recursive: true });
exitAfter(Number(env.LIMIT ?? 55) * 1000);
const [game, browser] = await Promise.all([
  stage({
    ...(env.DB ? { DB: env.DB } : {}),
    TIME_OFFSET: String(offsetFor(Number(env.SEASON ?? 1.3), Number(env.DAY ?? 0.42))),
  }),
  launch(),
]);
try {
  const page = await browser.newPage({
    viewport: { width: Number(env.W ?? 1280), height: Number(env.H ?? 720) },
    hasTouch: !!env.TOUCH,
    isMobile: !!env.TOUCH,
  });
  const errors = collectErrors(page);
  const query = [isMenu ? '' : 'auto=Test', 'manual', `q=${env.Q ?? 'high'}`, env.URLQ ?? ''];
  await page.goto(`${game.url}/?${query.filter(Boolean).join('&')}`);
  const isOpen = isMenu ? 'window.ready===true' : 'window.ready===true&&game.joined&&game.net.self';
  await page.waitForFunction(isOpen, undefined, { timeout: 30000 }).catch(() => {
    throw new Error(`the game did not open:\n${errors.join('\n')}`);
  });
  const brokenShaders = (await page.evaluate('checkPrograms()')) as string[];
  if (brokenShaders.length) throw new Error(`SHADER ERROR:\n${brokenShaders.join('\n---\n')}`);
  console.log('started in', Math.round((await page.evaluate('bootMs')) as number), 'ms');
  await page.evaluate(installHelpers);

  for (let i = 0; i < args.length; i += 3) {
    const name = args[i];
    const code = args[i + 1] || 'void 0';
    const result = await page.evaluate(code.startsWith('{') ? `(()=>${code})()` : code);
    await page.evaluate(`run(${Number(args[i + 2] ?? DEFAULT_RUN_MS)})`);
    if (name !== '-') await page.screenshot({ path: `.shots/${name}.png` });
    if (result !== undefined) console.log(name, JSON.stringify(result));
  }
  if (errors.length) console.log('console:', [...new Set(errors)].slice(0, 8).join('\n'));
} catch (error) {
  console.log(String((error as Error).message).slice(0, 3000));
  process.exitCode = 1;
} finally {
  await browser.close();
  await game.close();
}
process.exit();
