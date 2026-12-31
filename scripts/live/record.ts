// Records scenes from the screens of players: node scripts/live/record.ts [--format=wide] [--language=en] [--sheet] scene
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { launch } from '../browser.ts';
import { exitAfter } from '../timeout.ts';
import { SCENES, type SceneName } from './scenes.ts';
import { type Screen, Studio } from './studio.ts';
import { openReceiver, RECORDING_ARGS, startRecording, stopRecording } from './tab-recorder.ts';

const SCREENS: Record<string, Screen> = {
  wide: { width: 1920, height: 1080, density: 1.5 },
  tall: { width: 1080, height: 1920, density: 2.6, isTouch: true },
};
/** One of four screens in the picture. */
const TILES: Record<string, Screen> = {
  wide: { width: 1280, height: 720, density: 1 },
  tall: { width: 720, height: 1280, density: 1.8, isTouch: true },
};
const LOCALES: Record<string, string> = { en: 'en-US', tr: 'tr-TR' };

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    format: { type: 'string', default: 'wide' },
    language: { type: 'string', default: 'en' },
    /** Puts a picture with frames of the whole scene beside the recording. */
    sheet: { type: 'boolean', default: false },
  },
});
const { format, language } = values;
const name = positionals[0] as SceneName;
const scene = SCENES[name];
const directory = '.shots/live';
mkdirSync(directory, { recursive: true });
exitAfter(110_000);

const browser = await launch(true, RECORDING_ARGS);
const studio = await Studio.open(browser);
const receiver = await openReceiver();
const stars = await Promise.all(
  scene.stars.map((star) =>
    studio.addStar({
      ...star,
      screen: (scene.stars.length > 1 ? TILES : SCREENS)[format]!,
      locale: LOCALES[language]!,
    }),
  ),
);
const play = await scene.prepare(studio, stars);
await Promise.all(stars.map((star) => star.prepare()));
const starts = await Promise.all(stars.map((star) => startRecording(star.page)));

const startedAt = performance.now();
const secondsNow = () => (performance.now() - startedAt) / 1000;
const observer = setInterval(() => {
  const everybody = new Set([...studio.crew.actors.values(), ...stars]);
  const states = [...everybody].map(
    ({ name: who, self }) =>
      self && `${who} ${Math.round(self.hp)}/${self.mode}${self.clingers ? `*${self.clingers}` : ''}`,
  );
  console.log(secondsNow().toFixed(0).padStart(3), states.join('  '));
}, 1000);
const until = async (isTrue: () => unknown, most: number) => {
  const end = secondsNow() + most;
  while (!isTrue() && secondsNow() < end) await new Promise((resolve) => setTimeout(resolve, 20));
};
const at = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, (seconds - secondsNow()) * 1000));
const cues: Record<string, number> = {};
const cue = (moment: string) => {
  cues[moment] = secondsNow();
};
await play({ at, until, now: secondsNow, cue });
await at(scene.seconds);
clearInterval(observer);

const base = `${directory}/${name}-${format}-${language}`;
const paths = stars.map((star) => `${base}${stars.length > 1 ? `-${star.name}` : ''}.mp4`);
await Promise.all(stars.map((star, index) => stopRecording(star.page, receiver.addressFor(paths[index]!))));
writeFileSync(`${base}.json`, JSON.stringify({ starts, cues, paths }));
for (const { errors } of stars) if (errors.length) console.log([...new Set(errors)].slice(0, 4).join('\n'));
await studio.close();
await browser.close();
receiver.close();

if (values.sheet) {
  for (const path of paths) {
    const [width, columns] = format === 'wide' ? [640, 5] : [300, 10];
    const filter = `fps=1,scale=${width}:-2,tile=${columns}x${Math.ceil(scene.seconds / columns)}:padding=4`;
    const output = path.replace('.mp4', '.jpg');
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', path, '-vf', filter, '-frames:v', '1', '-q:v', '3', output]);
    console.log(output);
  }
}
process.exit(0);
