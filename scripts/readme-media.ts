// Makes the pictures of the README: the banner with the logo and a short clip from the game. No sound, no window.
// node scripts/readme-media.ts [banner,clip]   → .github/media/ (needs cwebp, img2webp and ffmpeg)
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { Browser } from 'playwright-core';
import { logo } from '../client/src/ui/dom.ts';
import { Kind } from '../shared/constants.ts';
import { collectErrors, launch } from './browser.ts';
import { BROOD_CELL, creatureView, director, HEALTHY_FORAGER, inPage, installFilm, queenView } from './film.ts';
import { offsetFor, stage } from './stage.ts';
import { exitAfter } from './timeout.ts';

const OUTPUT = '.github/media';
const RAW = '.shots/readme';
const TIME_LIMIT_MS = 100_000;

function runTool(command: string, args: string[]) {
  const result = spawnSync(command, args, { maxBuffer: 1 << 26 });
  if (result.status) {
    console.log(command, String(result.stderr).slice(-600));
    process.exit(1);
  }
}

// ---- banner ----

const BANNER_SIZE = { width: 1600, height: 640 };
const bannerStyle = (font: string) => `
  @font-face { font-family: Rubik; src: url(data:font/woff2;base64,${font}); font-weight: 300 900 }
  body {
    margin: 0; width: 1600px; height: 640px; position: relative; overflow: hidden;
    background: #14160b; font-family: Rubik; color: #fff4d9;
  }
  img { position: absolute; width: 1700px; left: 0; top: -90px }
  i {
    position: absolute; inset: 0;
    background: linear-gradient(90deg, rgb(13 15 6/.9), rgb(13 15 6/.55) 36%, transparent 62%);
  }
  div { position: absolute; left: 84px; top: 218px; width: 560px }
  .logo {
    display: block; width: 560px; fill: none; stroke: #fff4d9; stroke-width: 7;
    stroke-linecap: round; stroke-linejoin: round; overflow: visible;
  }
  .logo .o { stroke: #f5b335 }
  .logo .lq { fill: #f5b335; stroke: none; opacity: .5 }
  p { margin: 34px 0 0; font-size: 36px; font-weight: 500; letter-spacing: -.01em }`;

async function makeBanner(browser: Browser) {
  const page = await browser.newPage({ viewport: BANNER_SIZE });
  const font = readFileSync('client/public/fonts/rubik-latin.woff2').toString('base64');
  const picture = readFileSync('client/src/guide/img/hero.webp').toString('base64');
  const image = `<img src="data:image/webp;base64,${picture}">`;
  await page.setContent(
    `<style>${bannerStyle(font)}</style>${image}<i></i><div>${logo()}<p>Live the life of a bee</p></div>`,
  );
  await page.evaluate(() =>
    Promise.all([document.fonts.ready, ...[...document.images].map((picture) => picture.decode())]),
  );
  await page.screenshot({ path: `${RAW}/banner.png` });
  const files = [`${RAW}/banner.png`, '-o', `${OUTPUT}/banner.webp`];
  runTool('cwebp', ['-quiet', '-q', '84', '-m', '6', '-sharp_yuv', ...files]);
  await page.close();
}

// ---- clip ----

const CLIP_SIZE = { width: 800, height: 450 };
const FRAMES_PER_SECOND = 11;
/** Late summer, early afternoon. */
const SEASON = 1.38;
const TIME_OF_DAY = 0.56;
const DEFAULT_LEAD_MS = 700;

interface Cut {
  name: string;
  seconds: number;
  /** Where the player goes: [x, height above the surface, z], or a cell of the comb. */
  position?: [number, number, number];
  cell?: number;
  yaw?: number;
  /** Keys that stay pressed. */
  keys?: string[];
  /** Development commands before the shot. */
  commands?: object[];
  /** Camera for every frame, made by `inPage`. */
  view: string;
  /** Time after which the scene has calmed down. */
  settleMs: number;
  /** Time that runs before the recording. */
  leadMs?: number;
}

/** Runs in the page: beside and in front of the flying bee, while the camera falls back. */
function flightView(game: any, seconds: number, ahead: [number, number], beside: [number, number]) {
  const { x, y, z } = game.predictor.view;
  const forward = 3.1 - seconds * 0.5;
  const sideways = 2.5 + seconds * 0.25;
  const cameraX = x + ahead[0] * forward + beside[0] * sideways;
  const cameraZ = z + ahead[1] * forward + beside[1] * sideways;
  return [cameraX, y + 0.7, cameraZ, x, y, z, 0.6];
}

/** @param side 1 is the right side of the bee, -1 the left */
function besideFlight(yaw: number, side: number): string {
  const rounded = (value: number) => Number(value.toFixed(3));
  const ahead = [-Math.sin(yaw), -Math.cos(yaw)] as const;
  const beside = [-ahead[1] * side, ahead[0] * side] as const;
  return inPage(flightView, [rounded(ahead[0]), rounded(ahead[1])], [rounded(beside[0]), rounded(beside[1])]);
}

const CUTS: Cut[] = [
  {
    name: 'flight',
    seconds: 3,
    position: [40, 44, -60],
    yaw: -2.5,
    keys: ['w'],
    view: besideFlight(-2.5, 1),
    settleMs: 900,
  },
  {
    name: 'queen',
    seconds: 2.4,
    cell: BROOD_CELL,
    view: inPage(queenView, Kind.queen, { distance: 4.6, side: 1.1, riseRate: 0.1, sideRate: -0.25 }),
    settleMs: 1500,
  },
  {
    name: 'lavender',
    seconds: 2.8,
    position: [-780, 52, 330],
    yaw: 0.6,
    keys: ['w'],
    view: besideFlight(0.6, -1),
    settleMs: 900,
  },
  {
    name: 'hornet',
    seconds: 2.6,
    position: [260, 60, -420],
    commands: [{ hornet: [6, 1, -10], still: 1 }],
    view: inPage(creatureView, {
      kind: Kind.hornet,
      distance: 5.6,
      height: 0.8,
      fov: 0.6,
      angle: 0.5,
      turnRate: 0.12,
    }),
    settleMs: 900,
    leadMs: 900,
  },
];

/** Runs in the page: records the canvas and returns the video (WebM) in base64. */
async function recordCanvas(milliseconds: number): Promise<string> {
  const canvas = document.querySelector('#c') as HTMLCanvasElement;
  const recorder = new MediaRecorder(canvas.captureStream(30), {
    mimeType: 'video/webm;codecs=vp9',
    videoBitsPerSecond: 24e6,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const stopped = new Promise((resolve) => {
    recorder.onstop = resolve;
  });
  recorder.start();
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
  recorder.stop();
  await stopped;
  const reader = new FileReader();
  return new Promise((resolve) => {
    reader.onload = () => resolve((reader.result as string).split(',')[1]!);
    reader.readAsDataURL(new Blob(chunks));
  });
}

/** Opens the game and sets the scene of a cut. */
async function openCut(browser: Browser, url: string, cut: Cut) {
  const page = await (await browser.newContext({ viewport: CLIP_SIZE, locale: 'en-US' })).newPage();
  const errors = collectErrors(page);
  await page.goto(`${url}/?auto=Mira&manual&q=high`);
  await page.waitForFunction('window.ready===true&&game.joined&&game.net.self', undefined, { timeout: 40000 });
  const { evaluate, command, teleport } = director(page);
  await page.evaluate(installFilm);
  // All bees stay visible, even when they are close to the camera.
  await evaluate('game.crew.clear=()=>1');
  await command({ set: { ...HEALTHY_FORAGER, pollen: 0.6 }, duty: 'free' });
  if (cut.cell) await command({ cell: cut.cell });
  if (cut.position) await teleport(...cut.position);
  if (cut.yaw !== undefined) await evaluate(`game.input.yaw=${cut.yaw};game.input.pitch=-.04`);
  await page.waitForTimeout(700);
  for (const options of cut.commands ?? []) await command(options);
  await evaluate(`film.startedAt=performance.now();film.view=${cut.view}`);
  for (const key of cut.keys ?? []) await page.keyboard.down(key);
  await page.waitForTimeout(cut.settleMs);
  return { page, cut, errors };
}

/** Splits a video into single pictures and returns their paths. */
function extractFrames(name: string): string[] {
  const isFrame = (file: string) => file.startsWith(`${name}-`);
  for (const file of readdirSync(RAW).filter(isFrame)) rmSync(`${RAW}/${file}`);
  const filter = `fps=${FRAMES_PER_SECOND},scale=720:-2:flags=lanczos`;
  runTool('ffmpeg', ['-v', 'error', '-y', '-i', `${RAW}/${name}.webm`, '-vf', filter, `${RAW}/${name}-%03d.png`]);
  return readdirSync(RAW)
    .filter(isFrame)
    .sort()
    .map((file) => `${RAW}/${file}`);
}

async function makeClip(browser: Browser) {
  const game = await stage({ TIME_OFFSET: String(offsetFor(SEASON, TIME_OF_DAY)) });
  const scenes = await Promise.all(CUTS.map((cut) => openCut(browser, game.url, cut)));
  // One at a time: pages that draw at the same time would make each other drop frames.
  for (const { page } of scenes) await page.evaluate('film.running=false');
  const frames: string[] = [];
  for (const { page, cut } of scenes) {
    await page.bringToFront();
    await page.evaluate('film.running=true;film.startedAt=performance.now()');
    await page.waitForTimeout(cut.leadMs ?? DEFAULT_LEAD_MS);
    const video = await page.evaluate(recordCanvas, cut.seconds * 1000);
    await page.evaluate('film.running=false');
    writeFileSync(`${RAW}/${cut.name}.webm`, Buffer.from(video, 'base64'));
    frames.push(...extractFrames(cut.name));
  }
  const frameMs = String(Math.round(1000 / FRAMES_PER_SECOND));
  const options = ['-loop', '0', '-min_size', '-lossy', '-q', '50', '-m', '4', '-d', frameMs];
  runTool('img2webp', [...options, ...frames, '-o', `${OUTPUT}/play.webp`]);
  console.log('frames', frames.length);
  await game.close();
  const errors = scenes.flatMap((scene) => scene.errors);
  if (errors.length) console.log('console:', errors.slice(0, 3));
}

const only = (process.argv[2] ?? 'banner,clip').split(',');
mkdirSync(OUTPUT, { recursive: true });
mkdirSync(RAW, { recursive: true });
exitAfter(TIME_LIMIT_MS);
const browser = await launch(true);
if (only.includes('banner')) await makeBanner(browser);
if (only.includes('clip')) await makeClip(browser);
await browser.close();
console.log('done');
process.exit(0);
