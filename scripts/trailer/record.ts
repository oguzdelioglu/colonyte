// Films the shots of the trailer: node scripts/trailer/record.ts [--draft] [--format=wide] [shot ...]
// A draft is small and rough, and gets a sheet with a few of its frames.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { parseArgs } from 'node:util';
import type { Browser } from 'playwright-core';
import { launch } from '../browser.ts';
import { exitAfter } from '../timeout.ts';
import { FORMATS, type FormatName } from './formats.ts';
import { FRAMES_PER_SECOND } from './recorder.ts';
import { takeScreens } from './screens.ts';
import { FilmSet, openStage, type Stage } from './set.ts';
import { SHOTS, type Shot, type ShotName } from './shots.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { draft: { type: 'boolean' }, format: { type: 'string', default: 'wide' }, lanes: { type: 'string' } },
});
const isDraft = values.draft ?? false;
const formatName = values.format as FormatName;
const directory = `.shots/trailer/${formatName}${isDraft ? '-draft' : ''}`;
const UPLOAD_PORT = 15_000 + (process.pid % 5000);
/** Pixels of the recording per pixel of the video, speed of the game while filming, and bits per second. */
const [DETAIL, RATE, BITRATE] = isDraft ? [0.6, 0.6, 12e6] : [2, 0.22, 160e6];
const LANES = Number(values.lanes ?? (isDraft ? 5 : 2));
const SHEET_FRAMES = 8;
const LIGHT_SECONDS = 0.25;
/** Speed of the game while the whole page is filmed: a picture takes longer than a frame of the video. */
const SCREEN_RATE = 0.08;
/** The stage: late spring, around noon. The shots choose their own light. */
const [SEASON, DAY] = [1.38, 0.56];

/** Receives the recordings from the pages. */
function receiveFiles() {
  const receiver = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on('data', (part) => parts.push(part));
    request.on('end', () => {
      writeFileSync(`${directory}/${request.url!.slice(1)}`, Buffer.concat(parts));
      response.end();
    });
  });
  receiver.listen(UPLOAD_PORT, '127.0.0.1');
  return receiver;
}

/** One picture with frames from the whole length of a recording. */
function makeSheet(name: string, frames: number, source = `${directory}/${name}.h264`) {
  const every = Math.max(1, Math.floor(frames / SHEET_FRAMES));
  const columns = formatName === 'wide' ? 4 : 8;
  const filter = `select='not(mod(n,${every}))',scale=${formatName === 'wide' ? 480 : 240}:-2`;
  const tile = `tile=${columns}x${SHEET_FRAMES / columns}:padding=4`;
  const input = ['-framerate', String(FRAMES_PER_SECOND), '-i', source];
  const output = ['-frames:v', '1', '-q:v', '3', `${directory}/${name}.jpg`];
  spawnSync('ffmpeg', ['-v', 'error', '-y', ...input, '-vf', `${filter},${tile}`, ...output], { stdio: 'inherit' });
}

async function film(browser: Browser, stage: Stage, name: ShotName) {
  const shot: Shot = SHOTS[name];
  const frames = Math.round(shot.seconds * FRAMES_PER_SECOND);
  const set = await FilmSet.open(browser, stage, { format: FORMATS[formatName], detail: DETAIL, ...shot.set });
  await shot.prepare(set);
  // the light of the shot needs a few frames
  await set.setView(shot.view);
  await set.wait(LIGHT_SECONDS);
  await set.evaluate('film.running=false');
  await set.setRate(shot.screenAction ? SCREEN_RATE : RATE);
  await shot.cue?.(set);
  if (shot.screenAction) {
    const take = { directory: `${directory}/${name}`, frames, speed: shot.speeds?.[0] ?? 1 };
    const milliseconds = await takeScreens(set.page, { ...take, actionScript: shot.screenAction });
    console.log(`${name}: ${frames} pictures, ${Math.round(milliseconds)} ms per picture`);
    if (set.errors.length) console.log(set.errors.slice(0, 3).join('\n'));
    await set.close();
    if (isDraft) makeSheet(name, frames, `${directory}/${name}/%04d.jpg`);
    return;
  }
  const upload = `http://127.0.0.1:${UPLOAD_PORT}/${name}`;
  const { late, milliseconds, megabytes } = await set.record({
    upload,
    frames,
    speeds: shot.speeds ?? [1],
    bitrate: BITRATE,
  });
  const { errors } = set;
  await set.close();
  if (isDraft) makeSheet(name, frames);
  const speed = `${Math.round(milliseconds / frames)} ms per frame`;
  console.log(`${name}: ${frames} frames, ${late} late, ${speed}, ${megabytes.toFixed(1)} MB`);
  if (errors.length) console.log(errors.slice(0, 3).join('\n'));
}

/** Films one shot in this process, with a server and a browser of its own. */
async function filmAlone(name: ShotName) {
  const receiver = receiveFiles();
  const [browser, stage] = await Promise.all([launch(true), openStage(SEASON, DAY)]);
  await film(browser, stage, name);
  await browser.close();
  await stage.close();
  receiver.close();
}

/** Films several shots at the same time: every shot changes the speed of its server, so each gets a process. */
async function filmTogether(names: string[]) {
  const waiting = [...names];
  const options = [`--format=${formatName}`, ...(isDraft ? ['--draft'] : [])];
  const work = async () => {
    for (let name = waiting.shift(); name; name = waiting.shift()) {
      const child = spawn(process.execPath, [import.meta.filename, ...options, name], { stdio: 'inherit' });
      await new Promise((resolve) => child.on('exit', resolve));
    }
  };
  await Promise.all(Array.from({ length: LANES }, work));
}

/** The feed format shows the page of the tall one on a phone. */
const isNeeded = (name: string) => formatName !== 'feed' || !(SHOTS as Record<string, Shot>)[name]!.screenAction;
const names = positionals.length ? positionals : Object.keys(SHOTS).filter(isNeeded);
exitAfter((isDraft ? 60_000 : 200_000) * Math.ceil(names.length / LANES));
mkdirSync(directory, { recursive: true });
const [first] = names;
try {
  if (names.length === 1) await filmAlone(first as ShotName);
  else await filmTogether(names);
} catch (error) {
  console.log(`${names.join(' ')}: ${String((error as Error).message).slice(0, 500)}`);
}
process.exit(0);
