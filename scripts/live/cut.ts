// Cuts the live videos: node scripts/live/cut.ts [--format=wide] [--language=en] [--draft] [party|raid|squad …]
// Without options it makes all of them. They need the recordings of record.ts, and from the trailer its finished videos
// (the last picture) and its music with --stems. The finished videos lie in .shots/live/finished.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { Page } from 'playwright-core';
import { launch } from '../browser.ts';
import { exitAfter } from '../timeout.ts';
import { SCENES as TRAILER } from '../trailer/timeline.ts';
import { drawLabel, type Label } from './labels.ts';
import { SCENES, type SceneName } from './scenes.ts';
import { BADGE, CAPTIONS, HORNET, type Language } from './texts.ts';

const LENGTH = 30;
/** The last picture of the trailer appears. */
const CARD_AT = 26;
const CARD_FADE = 0.3;
/** In the trailer the picture before it fades out for this long. */
const CARD_DELAY = 0.5;
/** The music of the trailer runs along, so that its last picture and its finale come together. */
const MUSIC_FROM = TRAILER.end - CARD_AT;
const INSTRUMENTS = ['drums', 'low', 'strings', 'guitar', 'melody'];
/** Loudness of the parts and of the whole (LUFS). */
const [GAME_LOUDNESS, MUSIC_LOUDNESS, LOUDNESS] = [-17, -25, -15];
const DIRECTORY = '.shots/live';
const FINISHED = `${DIRECTORY}/finished`;
const PARTS = `${DIRECTORY}/parts`;

type Format = 'wide' | 'tall';
interface Layout {
  width: number;
  height: number;
  caption: { size: number; y: number };
  badge: { size: number; x: number | null; y: number };
}
/** Captions stand between the bee and the display of the game. `x` null: in the middle. */
const LAYOUTS: Record<Format, Layout> = {
  wide: { width: 1920, height: 1080, caption: { size: 58, y: 965 }, badge: { size: 24, x: null, y: 1048 } },
  tall: { width: 1080, height: 1920, caption: { size: 68, y: 640 }, badge: { size: 26, x: 28, y: 1886 } },
};

interface Recording {
  /** Time of the first picture of each screen, ms since 1970. */
  starts: number[];
  cues: Record<string, number>;
  paths: string[];
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { format: { type: 'string' }, language: { type: 'string' }, draft: { type: 'boolean', default: false } },
});
const names = (positionals.length ? positionals : Object.keys(SCENES)) as SceneName[];
const formats = (values.format ? [values.format] : ['wide', 'tall']) as Format[];
const languages = (values.language ? [values.language] : ['en', 'tr']) as Language[];

/** Returns what ffmpeg reports. */
const ffmpeg = (...options: string[]) =>
  new Promise<string>((resolve, reject) => {
    const process = spawn('ffmpeg', ['-hide_banner', '-nostats', '-y', ...options]);
    let report = '';
    process.stderr.on('data', (text) => {
      report += text;
    });
    process.on('close', (status) => (status ? reject(new Error(report.slice(-900))) : resolve(report)));
  });

/** Loudness of a sound in LUFS, after these filters. */
async function loudnessOf(file: string, ...options: string[]) {
  const report = await ffmpeg(...options, '-i', file, '-t', String(CARD_AT), '-af', 'ebur128', '-f', 'null', '-');
  return Number([...report.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)?.[1]);
}

/** The sounds of the game with quiet music below; the finale belongs to the music alone. */
async function mixSound(recording: string, offset: number, name: string) {
  const file = `${PARTS}/${name}.wav`;
  const bed = `${PARTS}/${name}-music.wav`;
  const stems = INSTRUMENTS.flatMap((instrument) => [
    '-ss',
    String(MUSIC_FROM),
    '-i',
    `.shots/trailer/stems/${instrument}.wav`,
  ]);
  const joined = `amix=inputs=${INSTRUMENTS.length}:normalize=0,volume=-14dB`;
  await ffmpeg(...stems, '-filter_complex', joined, '-t', String(LENGTH), '-c:a', 'pcm_f32le', bed);
  const [game, music] = await Promise.all([loudnessOf(recording, '-ss', String(offset)), loudnessOf(bed)]);
  const filter = [
    `[0:a]aresample=48000,volume=${GAME_LOUDNESS - game}dB,acompressor=threshold=-16dB:ratio=3:attack=4:release=120,` +
      `afade=in:d=0.4,afade=out:st=${CARD_AT - 0.2}:d=0.6[game]`,
    `[1:a]aresample=48000,volume=${MUSIC_LOUDNESS - music}dB,afade=out:st=${CARD_AT - 0.1}:d=0.4[bed]`,
    `[2:a]aresample=48000,afade=in:st=${CARD_AT - 0.1}:d=0.3,afade=out:st=${LENGTH - 0.7}:d=0.7[finale]`,
    '[game][bed][finale]amix=inputs=3:normalize=0:duration=longest[mix]',
  ];
  const inputs = ['-ss', String(offset), '-i', recording, '-i', bed];
  const finale = ['-ss', String(MUSIC_FROM), '-i', '.shots/trailer/score.wav'];
  const output = ['-map', '[mix]', '-t', String(LENGTH), '-c:a', 'pcm_f32le', file];
  await ffmpeg(...inputs, ...finale, '-filter_complex', filter.join(';'), ...output);
  return { file, gain: LOUDNESS - (await loudnessOf(file)) };
}

interface Overlay extends Label {
  /** Middle of the picture, in pixels; `left` instead of the middle for a badge in the corner. */
  x: number;
  y: number;
  isLeft?: boolean;
  from: number;
  until: number;
}

function overlaysOf(name: SceneName, format: Format, language: Language, cues: Record<string, number>): Overlay[] {
  const { width, height, caption, badge } = LAYOUTS[format];
  const { stars } = SCENES[name];
  const isGrid = stars.length > 1;
  const captions = CAPTIONS[name];
  const ranking = format === 'tall' ? captions.find(({ isRanking }) => isRanking) : undefined;
  const y = isGrid ? height / 2 : caption.y;
  const overlays: Overlay[] = captions
    .filter((other) => other !== ranking)
    .map(({ cue, delay = 0, seconds = 3, text }) => {
      const from = (cue === 'start' ? 0 : cues[cue]!) + delay;
      return {
        text: text[language],
        look: 'caption',
        size: caption.size,
        x: width / 2,
        y,
        from,
        until: from + seconds,
      };
    });
  // two captions never stand on the screen at the same time
  for (const [index, overlay] of overlays.entries())
    overlay.until = Math.min(overlay.until, CARD_AT - 0.1, (overlays[index + 1]?.from ?? CARD_AT) - 0.05);
  const always = { from: 0, until: ranking ? cues[ranking.cue]! : CARD_AT };
  const source = { text: BADGE[language], size: badge.size, ...always };
  // between four screens it stands where they meet, and the captions cover it
  if (isGrid) overlays.unshift({ ...source, look: 'plate', x: width / 2, y: height / 2 });
  else overlays.push({ ...source, look: 'badge', x: badge.x ?? width / 2, y: badge.y, isLeft: badge.x !== null });
  if (isGrid)
    for (const [index, { name: player, kind }] of stars.entries())
      overlays.push({
        text: kind ? `*${player}*  ·  ${HORNET[language]}` : player,
        look: 'plate',
        size: 26,
        x: width * (index % 2 ? 0.75 : 0.25),
        y: (height / 2) * Math.floor(index / 2) + (format === 'wide' ? 486 : 800),
        ...always,
      });
  return overlays;
}

async function cut(page: Page, name: SceneName, format: Format, language: Language) {
  const startedAt = performance.now();
  const take = `${name}-${format}-${language}`;
  const { starts, cues, paths } = JSON.parse(readFileSync(`${DIRECTORY}/${take}.json`, 'utf8')) as Recording;
  // the screens begin together with the last of them
  const offsets = starts.map((start) => (Math.max(...starts) - start) / 1000);
  const { width, height } = LAYOUTS[format];
  const inputs: string[] = [];
  const chain: string[] = [];
  let count = 0;
  const input = (...options: string[]) => {
    inputs.push(...options);
    return count++;
  };

  const isGrid = paths.length > 1;
  const [tileWidth, tileHeight] = isGrid ? [width / 2, height / 2] : [width, height];
  for (const [index, path] of paths.entries()) {
    const source = input('-ss', offsets[index]!.toFixed(3), '-i', path);
    chain.push(
      `[${source}:v]fps=60,setpts=PTS-STARTPTS,scale=${tileWidth}:${tileHeight}:flags=lanczos,format=yuv420p,setsar=1[screen${index}]`,
    );
  }
  if (isGrid) {
    const line = (options: string) => `drawbox=${options}:color=0x14160b:t=fill`;
    chain.push(
      `[screen0][screen1][screen2][screen3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0,` +
        `${line(`x=${width / 2 - 3}:y=0:w=6:h=${height}`)},${line(`x=0:y=${height / 2 - 3}:w=${width}:h=6`)}[footage]`,
    );
  } else chain.push('[screen0]null[footage]');

  let last = 'footage';
  for (const [index, overlay] of overlaysOf(name, format, language, cues).entries()) {
    const picture = await drawLabel(page, overlay, `${PARTS}/${take}-${index}.png`);
    const { from, until, isLeft, x, y, look } = overlay;
    const seconds = until - from;
    const source = input('-loop', '1', '-framerate', '60', '-t', seconds.toFixed(3), '-i', picture.file);
    const fades =
      look === 'caption' ? `fade=in:d=0.2:alpha=1,fade=out:st=${(seconds - 0.2).toFixed(3)}:d=0.2:alpha=1,` : '';
    chain.push(`[${source}:v]format=rgba,${fades}setpts=PTS+${from.toFixed(3)}/TB[label${index}]`);
    const left = Math.round(isLeft ? x : x - picture.width / 2);
    const top = Math.round(y - picture.height / 2);
    // a caption rises to its place
    const rise = look === 'caption' ? `+26*pow(1-min((t-${from.toFixed(3)})/0.35\\,1)\\,3)` : '';
    chain.push(`[${last}][label${index}]overlay=x=${left}:y=${top}${rise}:eval=frame:eof_action=pass[with${index}]`);
    last = `with${index}`;
  }
  const card = input(
    '-ss',
    String(TRAILER.end + CARD_DELAY),
    '-i',
    `.shots/trailer/finished/colonyte-trailer-${format}-${language}.mp4`,
  );
  chain.push(`[${card}:v]fps=60,setpts=PTS-STARTPTS,format=yuv420p,setsar=1,settb=AVTB[card]`);
  chain.push(`[${last}]fps=60,settb=AVTB[live]`);
  // players and platforms expect the usual marks for the colours
  const colors = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';
  chain.push(`[live][card]xfade=fade:duration=${CARD_FADE}:offset=${CARD_AT},${colors},format=yuv420p[video]`);

  const { file, gain } = await mixSound(paths[0]!, offsets[0]!, take);
  const sound = input('-i', file);
  chain.push(`[${sound}:a]volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:level=disabled:attack=2:release=60[sound]`);
  const quality = values.draft ? ['-preset', 'veryfast', '-crf', '24'] : ['-preset', 'slow', '-crf', '17'];
  const output = `${FINISHED}/colonyte-live-${take}.mp4`;
  await ffmpeg(
    ...inputs,
    ...['-filter_complex', chain.join(';'), '-map', '[video]', '-map', '[sound]', '-t', String(LENGTH), '-r', '60'],
    ...['-c:v', 'libx264', ...quality, '-maxrate', '26M', '-bufsize', '44M', '-profile:v', 'high'],
    ...['-x264-params', 'aq-mode=3:keyint=120', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000'],
    ...['-movflags', '+faststart', output],
  );
  const seconds = (performance.now() - startedAt) / 1000;
  console.log(`${output}: ${(statSync(output).size / 1e6).toFixed(1)} MB, ${seconds.toFixed(0)} s`);
}

exitAfter(900_000);
for (const directory of [FINISHED, PARTS]) mkdirSync(directory, { recursive: true });
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 300 } });
try {
  for (const name of names)
    for (const format of formats) for (const language of languages) await cut(page, name, format, language);
} catch (error) {
  console.log((error as Error).message);
  process.exitCode = 1;
}
await browser.close();
process.exit();
