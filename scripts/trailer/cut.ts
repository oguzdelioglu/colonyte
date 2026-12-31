// Cuts the trailer from the recordings: node scripts/trailer/cut.ts [--format=wide] [--language=en] [--still=1.5,20]
// Without a format or a language it makes all of them. The finished videos lie in .shots/trailer/finished.
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Browser } from 'playwright-core';
import { createServer, type Plugin } from 'vite';
import { collectErrors, launch } from '../browser.ts';
import { exitAfter } from '../timeout.ts';
import { FORMATS, type FormatName } from './formats.ts';
import { FRAMES_PER_SECOND } from './recorder.ts';
import type { Language } from './script.ts';
import { DURATION } from './timeline.ts';

const { values } = parseArgs({
  options: {
    format: { type: 'string' },
    language: { type: 'string' },
    /** Moments (seconds) for pictures instead of a video. */
    still: { type: 'string' },
    /** 2: twice as many pixels, for YouTube. */
    scale: { type: 'string', default: '1' },
    draft: { type: 'boolean' },
  },
});
const FOOTAGE = resolve('.shots/trailer');
const FINISHED = `${FOOTAGE}/finished`;
const PARTS = `${FOOTAGE}/parts`;
const PORT = 30_000 + (process.pid % 9000);
const scale = Number(values.scale);
const formats = (values.format ? [values.format] : Object.keys(FORMATS)) as FormatName[];
const languages = (values.language ? [values.language] : ['en', 'tr']) as Language[];
/** Bits per second between the editor and the final compression. */
const PART_BITRATE = 180e6 * scale;
/** The video is cut in several pages at the same time. */
const LANES = 3;

/** Gives the recordings to the page, and takes the finished parts. */
const footage: Plugin = {
  name: 'footage',
  configureServer({ middlewares }) {
    middlewares.use('/takes', (request: IncomingMessage, response: ServerResponse) => {
      const file = join(FOOTAGE, decodeURIComponent(request.url!.split('?')[0]!));
      if (request.method === 'POST') {
        const parts: Buffer[] = [];
        request.on('data', (part) => parts.push(part));
        request.on('end', () => {
          writeFileSync(file, Buffer.concat(parts));
          response.end();
        });
        return;
      }
      const isInside = file.startsWith(FOOTAGE);
      // the pictures of a filmed page are described by their number
      const pictures = file.replace(/\.json$/, '');
      if (isInside && existsSync(file)) createReadStream(file).pipe(response);
      else if (isInside && existsSync(pictures)) response.end(JSON.stringify({ length: readdirSync(pictures).length }));
      else response.writeHead(404).end();
    });
  },
};

async function openEditor(browser: Browser, format: FormatName, language: Language) {
  const page = await browser.newPage();
  const errors = collectErrors(page);
  await page.goto(`http://127.0.0.1:${PORT}/?format=${format}&language=${language}&scale=${scale}`);
  try {
    await page.waitForFunction('window.editor', undefined, { timeout: 20_000 });
  } catch (error) {
    throw new Error(errors.join('\n') || String(error));
  }
  return { page, errors };
}

async function takeStills(browser: Browser, format: FormatName, language: Language, times: number[]) {
  const { page, errors } = await openEditor(browser, format, language);
  for (const time of times) {
    const picture = (await page.evaluate(`editor.still(${time})`)) as string;
    writeFileSync(`${FINISHED}/${format}-${language}-${time.toFixed(2)}.png`, Buffer.from(picture, 'base64'));
  }
  if (errors.length) console.log(errors.slice(0, 3).join('\n'));
  await page.close();
}

const ffmpeg = (...options: string[]) => {
  const { status, stderr } = spawnSync('ffmpeg', ['-v', 'error', '-y', ...options], { encoding: 'utf8' });
  if (status) throw new Error(stderr.slice(0, 600));
};

async function cut(browser: Browser, format: FormatName, language: Language) {
  const startedAt = performance.now();
  const name = `colonyte-trailer-${format}-${language}${scale > 1 ? '-4k' : ''}`;
  const frames = DURATION * FRAMES_PER_SECOND;
  // every part begins with a complete picture, so they can be joined
  const length = Math.ceil(frames / LANES / FRAMES_PER_SECOND) * FRAMES_PER_SECOND;
  const parts = Array.from({ length: Math.ceil(frames / length) }, (_, index) => ({
    file: `${name}-${index}.h264`,
    first: index * length,
    count: Math.min(length, frames - index * length),
  }));
  await Promise.all(
    parts.map(async ({ file, first, count }) => {
      const { page, errors } = await openEditor(browser, format, language);
      await page.evaluate(`editor.render(${first},${count},${PART_BITRATE},'/takes/parts/${file}')`);
      if (errors.length) console.log(errors.slice(0, 3).join('\n'));
      await page.close();
    }),
  );
  const cutSeconds = (performance.now() - startedAt) / 1000;
  // the browser marks its videos as sRGB, but players and platforms expect the usual marks
  const colors = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';
  const quality = values.draft ? ['-preset', 'veryfast', '-crf', '23'] : ['-preset', 'slow', '-crf', '16.5'];
  const limits = scale > 1 ? ['-maxrate', '68M', '-bufsize', '120M'] : ['-maxrate', '26M', '-bufsize', '44M'];
  ffmpeg(
    ...[
      '-framerate',
      String(FRAMES_PER_SECOND),
      '-i',
      `concat:${parts.map(({ file }) => `${PARTS}/${file}`).join('|')}`,
    ],
    ...['-i', `${FOOTAGE}/score.wav`, '-map', '0:v', '-map', '1:a', '-t', String(DURATION)],
    ...['-vf', colors, '-c:v', 'libx264', ...quality, ...limits, '-profile:v', 'high', '-pix_fmt', 'yuv420p'],
    ...['-x264-params', 'aq-mode=3:keyint=120', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000'],
    ...['-movflags', '+faststart', `${FINISHED}/${name}.mp4`],
  );
  const megabytes = statSync(`${FINISHED}/${name}.mp4`).size / 1e6;
  const seconds = (performance.now() - startedAt) / 1000;
  console.log(
    `${name}.mp4: ${megabytes.toFixed(1)} MB, ${cutSeconds.toFixed(0)} s to cut, ${seconds.toFixed(0)} s in all`,
  );
}

exitAfter(1200_000);
for (const directory of [FINISHED, PARTS]) mkdirSync(directory, { recursive: true });
const vite = await createServer({
  configFile: false,
  root: resolve(import.meta.dirname, 'edit'),
  publicDir: resolve('client/public'),
  cacheDir: resolve('node_modules/.vite-trailer'),
  plugins: [footage],
  server: { host: '127.0.0.1', port: PORT, strictPort: true, hmr: false, fs: { allow: [resolve('.')] } },
  logLevel: 'error',
});
await vite.listen();
const browser = await launch();
try {
  for (const format of formats) {
    if (values.still) {
      const times = values.still.split(',').map(Number);
      await Promise.all(languages.map((language) => takeStills(browser, format, language, times)));
    } else for (const language of languages) await cut(browser, format, language);
  }
} catch (error) {
  console.log(String((error as Error).message).slice(0, 900));
  process.exitCode = 1;
}
await browser.close();
await vite.close();
process.exit();
