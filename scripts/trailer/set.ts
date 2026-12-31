// A film set: the game with its own server, both on the slow clock, a camera that a script controls, and a cast.
import type { Browser, Page } from 'playwright-core';
import { collectErrors } from '../browser.ts';
import { director, HEALTHY_FORAGER, installFilm } from '../film.ts';
import { offsetFor, stage } from '../stage.ts';
import { Actor } from './cast.ts';
import type { Format } from './formats.ts';
import { installOptics } from './optics.ts';
import { recordTake, type Take, type TakeReport } from './recorder.ts';
import { installSlowClock } from './slow-clock.ts';

const CLOCK_MODULE = new URL('./server-clock.ts', import.meta.url).href;
const CLOCK_PORT = 10_000 + (process.pid % 5000);
const OPEN_TIMEOUT_MS = 40_000;
/** Milliseconds between two moves of the cast. */
const CAST_INTERVAL_MS = 8;

export type Stage = Awaited<ReturnType<typeof stage>>;

/** Server and Vite for all sets of this process. */
export const openStage = (season: number, day: number): Promise<Stage> =>
  stage({
    TIME_OFFSET: String(offsetFor(season, day)),
    CLOCK_PORT: String(CLOCK_PORT),
    NODE_OPTIONS: `--import=${CLOCK_MODULE}`,
  });

export interface SetOptions {
  format: Format;
  /** Pixels of the recording per pixel of the finished video. */
  detail: number;
  locale?: string;
  /** Shows the display of the game. */
  withDisplay?: boolean;
  /** Side of the player: 0 bee, 1 hornet. */
  kind?: number;
  /** Width of the page in CSS pixels, when the display should be larger or smaller. */
  pageWidth?: number;
  /** In tall formats the page is that of a phone with this width. */
  phoneWidth?: number;
  /** Stays on the start screen. */
  isStartScreen?: boolean;
}

export class FilmSet {
  readonly page: Page;
  readonly errors: string[];
  readonly evaluate: (expression: string) => Promise<any>;
  readonly command: (options: object) => Promise<unknown>;
  readonly teleport: (x: number, height: number, z: number) => Promise<void>;
  readonly cast: Actor[] = [];
  readonly isTall: boolean;
  private readonly game: Stage;
  private rate = 1;
  private castTimer: NodeJS.Timeout | undefined;

  private constructor(page: Page, errors: string[], game: Stage, isTall: boolean) {
    this.page = page;
    this.errors = errors;
    this.game = game;
    this.isTall = isTall;
    const { evaluate, command, teleport } = director(page);
    this.evaluate = evaluate;
    this.command = command;
    this.teleport = teleport;
  }

  static async open(browser: Browser, game: Stage, options: SetOptions): Promise<FilmSet> {
    const { format, detail, locale = 'en-US', kind = 0, phoneWidth, isStartScreen = false } = options;
    const isTouch = !!phoneWidth && format.height > format.width;
    const zoom = format.width / ((isTouch ? phoneWidth : options.pageWidth) ?? format.width);
    const context = await browser.newContext({
      viewport: { width: Math.round(format.width / zoom), height: Math.round(format.height / zoom) },
      deviceScaleFactor: detail * zoom,
      hasTouch: isTouch,
      isMobile: isTouch,
      locale,
    });
    await context.addInitScript(installSlowClock);
    const page = await context.newPage();
    const errors = collectErrors(page);
    await page.goto(`${game.url}/?manual&q=high&kind=${kind}${isStartScreen ? '' : '&auto=Mira'}`);
    const isReady = `window.ready===true${isStartScreen ? '' : '&&game.joined&&game.net.self'}`;
    await page.waitForFunction(isReady, undefined, { timeout: OPEN_TIMEOUT_MS });
    const set = new FilmSet(page, errors, game, format.height > format.width);
    await page.evaluate(installOptics);
    await page.evaluate(installFilm);
    // the picture is as fine as asked for, and all bees stay visible, even close to the camera
    await set.evaluate(`game.quality.dpr=${detail * zoom};game.crew.clear=()=>1`);
    if (!options.withDisplay) await page.addStyleTag({ content: 'body>*:not(#c){visibility:hidden!important}' });
    if (!isStartScreen) await set.command({ set: { ...HEALTHY_FORAGER, pollen: 0.6 }, duty: 'free' });
    return set;
  }

  /** Lets the game run, in real seconds. */
  wait(seconds: number) {
    return this.page.waitForTimeout(seconds * 1000);
  }

  /** Slows the server, the page and the cast down together. */
  async setRate(rate: number) {
    this.rate = rate;
    await Promise.all([fetch(`http://127.0.0.1:${CLOCK_PORT}/${rate}`), this.evaluate(`slowClock.setRate(${rate})`)]);
  }

  /** Adds named players. They play their roles until the set is closed. */
  async addActors(names: string[], kind = 0): Promise<Actor[]> {
    const actors = await Promise.all(names.map((name) => Actor.enter(name, this.game.ws, kind)));
    this.cast.push(...actors);
    let last = performance.now();
    this.castTimer ??= setInterval(() => {
      const now = performance.now();
      for (const actor of this.cast) actor.play(((now - last) / 1000) * this.rate);
      last = now;
    }, CAST_INTERVAL_MS);
    return actors;
  }

  /** Sets the camera (made by `inPage`) and starts its time. */
  async setView(view: string) {
    await this.evaluate(`film.startedAt=performance.now();film.view=${view}`);
  }

  record(take: Take): Promise<TakeReport> {
    return this.page.evaluate(recordTake, take);
  }

  async close() {
    clearInterval(this.castTimer);
    for (const actor of this.cast) actor.leave();
    await this.page.context().close();
  }
}
