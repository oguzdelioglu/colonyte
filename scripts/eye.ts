// A free camera: takes pictures from any place in the world, without the display, to check shapes and materials.
// node scripts/eye.ts <sheet> <columns> "<name>|<x,y,z of the camera>|<x,y,z of the target>" …
//   A y such as '+12' is a height above the ground.
// Environment: W, H (size), Q (quality), SEASON (0..4), DAY (0..1)
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { collectErrors, launch } from './browser.ts';
import { offsetFor, stage } from './stage.ts';
import { exitAfter } from './timeout.ts';

/** Runs in the page: holds the camera at a place and draws enough frames for the scene to settle. */
async function lookFrom([from, to]: [string, string]) {
  const { game } = window as any;
  const readPoint = (text: string): [number, number, number] => {
    const [xText, yText, zText] = text.split(',') as [string, string, string];
    const x = Number(xText);
    const z = Number(zText);
    const y = yText.startsWith('+') ? game.world.height(x, z) + Number(yText.slice(1)) : Number(yText);
    return [x, y, z];
  };
  const [x, y, z] = readPoint(from);
  const [targetX, targetY, targetZ] = readPoint(to);
  const distance = Math.hypot(targetX - x, targetY - y, targetZ - z);
  const lens = game.cam.cam;
  game.cam.update = () => {
    lens.pos.set(x, y, z);
    lens.fwd.set((targetX - x) / distance, (targetY - y) / distance, (targetZ - z) / distance);
    lens.up.set(0, 1, 0);
    lens.fov = 0.8;
    lens.near = 0.08;
    lens.focus = distance;
  };
  // The details of the world follow the player, so the player is at the camera while a frame is drawn.
  const player = game.predictor.view;
  for (let frame = 0; frame < 14; frame++) {
    const real = [player.x, player.y, player.z];
    player.x = x;
    player.y = y;
    player.z = z;
    game.predictor.ready = false;
    game.frame(0.033);
    player.x = real[0];
    player.y = real[1];
    player.z = real[2];
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
}

const [, , sheetName = 'eye', columns = '3', ...views] = process.argv;
const season = Number(process.env.SEASON ?? 1.3);
const day = Number(process.env.DAY ?? 0.42);
mkdirSync('.shots', { recursive: true });
exitAfter(80_000);
const [game, browser] = await Promise.all([stage({ TIME_OFFSET: String(offsetFor(season, day)) }), launch()]);
const names: string[] = [];
try {
  const viewport = { width: Number(process.env.W ?? 900), height: Number(process.env.H ?? 560) };
  const page = await browser.newPage({ viewport });
  const errors = collectErrors(page);
  await page.goto(`${game.url}/?auto=Test&manual&q=${process.env.Q ?? 'high'}`);
  await page.waitForFunction('window.ready===true&&game.joined&&game.net.self', undefined, { timeout: 30000 });
  await page.addStyleTag({ content: 'body>*:not(#c){visibility:hidden!important}' });
  for (const view of views) {
    const [name, from, to] = view.split('|') as [string, string, string];
    names.push(name);
    await page.evaluate(lookFrom, [from, to] as [string, string]);
    await page.screenshot({ path: `.shots/${name}.png` });
  }
  if (errors.length) console.log('console:', [...new Set(errors)].slice(0, 5).join('\n'));
} catch (error) {
  console.log(String((error as Error).message).slice(0, 2000));
  process.exitCode = 1;
} finally {
  await browser.close();
  await game.close();
}
spawnSync('node', ['scripts/sheet.ts', sheetName, columns, ...names], { stdio: 'inherit' });
process.exit();
