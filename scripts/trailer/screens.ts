// Films the whole page, with the display of the game or the start screen: one picture per frame. The animations of the
// style sheets follow the time of the video.
import { mkdir, writeFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import type { SlowClock } from './slow-clock.ts';

export interface ScreenTake {
  /** Directory for the pictures, 0000.jpg … */
  directory: string;
  frames: number;
  /** Seconds of the game per second of the video. */
  speed: number;
  /** Runs in the page before each frame, with the seconds of the video. */
  actionScript?: string;
}

/** Runs in the page: draws the next frame and leaves the clock stopped, so that the picture can be taken. */
async function drawScreen({ seconds, speed, dt }: { seconds: number; speed: number; dt: number }) {
  const page = window as any;
  const clock: SlowClock = page.slowClock;
  clock.release();
  if (seconds === 0) {
    page.screenTime = performance.now();
    page.film.startedAt = page.screenTime;
    page.animationStarts = new WeakMap();
  }
  const time = page.screenTime + seconds * speed * 1000;
  while (performance.now() < time) await clock.rest(1);
  clock.hold(time);
  page.screenAction?.(seconds);
  page.step(dt * speed);
  for (const animation of document.getAnimations()) {
    const start = page.animationStarts.get(animation) ?? seconds;
    page.animationStarts.set(animation, start);
    const milliseconds = (seconds - start) * 1000;
    const end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
    if (milliseconds >= end) animation.finish();
    else {
      animation.pause();
      animation.currentTime = milliseconds;
    }
  }
}

/** Returns the milliseconds per frame. */
export async function takeScreens(page: Page, take: ScreenTake): Promise<number> {
  const { directory, frames, speed, actionScript = 'null' } = take;
  await mkdir(directory, { recursive: true });
  const devtools = await page.context().newCDPSession(page);
  await page.evaluate(`window.screenAction=${actionScript}`);
  // with this scale the pictures have all pixels of the screen
  const scale = (await page.evaluate('devicePixelRatio')) as number;
  const picture = { format: 'jpeg', quality: 96, clip: { x: 0, y: 0, ...page.viewportSize()!, scale } } as const;
  const startedAt = performance.now();
  const writing: Promise<void>[] = [];
  for (let frame = 0; frame < frames; frame++) {
    await page.evaluate(drawScreen, { seconds: frame / 60, speed, dt: 1 / 60 });
    const { data } = await devtools.send('Page.captureScreenshot', picture);
    const file = `${directory}/${String(frame).padStart(4, '0')}.jpg`;
    writing.push(writeFile(file, Buffer.from(data, 'base64')));
  }
  await Promise.all(writing);
  return (performance.now() - startedAt) / frames;
}
