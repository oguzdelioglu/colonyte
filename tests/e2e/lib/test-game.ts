// Everything a browser test needs: a server of its own, a silent browser and players in it.
import type { Browser, Page } from 'playwright-core';
import { collectErrors, launch } from '../../../scripts/browser.ts';
import { offsetFor, stage } from '../../../scripts/stage.ts';
import { Mode } from '../../../shared/actions.ts';
import { HAS_JOINED, inMode, PAGE_IS_READY, VEIL_IS_GONE } from './conditions.ts';
import { evaluate, holdKey, sendDev, type View, waitUntil } from './page.ts';
import { ENGLISH } from './texts.ts';

/** Season (0..4, 1 is the start of summer) and time of day (0..1) of the tests. */
const SUMMER = 1.35;
const MORNING = 0.4;

/** Several pages of a test load at once, on a computer that may have other work to do. */
const LOADING_MS = 30_000;

/** The page remembers that the player has seen the tour. An empty page has no storage. */
const SKIP_TOUR = `try{localStorage.setItem('colonyte.tour','1')}catch{}`;

/** A grown bee in good health. */
export const FIT = { energy: 90, hp: 100, heat: 36, age: 22 };

export interface Screen {
  width: number;
  height: number;
  touch?: boolean;
  /** Device pixels per CSS pixel. */
  density?: number;
}
export const DESKTOP: Screen = { width: 960, height: 540 };
export const PHONE: Screen = { width: 390, height: 844, touch: true };
/** The same phone on its side. */
export const LANDSCAPE: Screen = { width: 844, height: 390, touch: true, density: 2 };

export interface PageOptions {
  /** Language of the browser. */
  locale?: string;
  /** Lets the test run its own code in pages with a content security policy. */
  bypassCSP?: boolean;
  /** Runs before the scripts of the page. */
  initScript?: string;
  /** A new player gets the tour of the screen. Other tests skip it. */
  hasTour?: boolean;
}
export interface PlayerOptions extends PageOptions {
  quality?: 'low' | 'mid' | 'high';
}

/** An empty page in a browser session of its own, as a different person would have it. */
export async function openPage(browser: Browser, screen: Screen, options: PageOptions = {}) {
  const context = await browser.newContext({
    viewport: { width: screen.width, height: screen.height },
    locale: options.locale ?? ENGLISH,
    hasTouch: !!screen.touch,
    isMobile: !!screen.touch,
    deviceScaleFactor: screen.density ?? 1,
    bypassCSP: options.bypassCSP ?? false,
  });
  const page = await context.newPage();
  // the limit that a test sets for its steps does not count for this
  page.setDefaultNavigationTimeout(LOADING_MS);
  const errors = collectErrors(page);
  if (!options.hasTour) await page.addInitScript(SKIP_TOUR);
  if (options.initScript !== undefined) await page.addInitScript(options.initScript);
  return { page, errors };
}

/** Types a name in the menu and starts to play. */
export async function joinFromMenu(page: View, name: string, polling?: number | 'raf') {
  await page.fill('#name', name);
  await page.click('.btn.go');
  await waitUntil(page, HAS_JOINED, 15_000, polling);
}

/** Chews through the cap of the cell until the bee walks on the comb. */
export const leaveCell = (page: Page, timeout?: number, polling?: number | 'raf') =>
  holdKey(page, 'KeyE', inMode(Mode.walk), timeout, polling);

/** A place where nothing is in the way. */
const OPEN_MEADOW = { x: 300, z: 100 };

/** Lifts the bee above the meadow, away from everything. */
export async function hoverAboveMeadow(page: View, { x, z } = OPEN_MEADOW) {
  const y = await evaluate<number>(page, `game.world.height(${x},${z})+45`);
  await sendDev(page, { set: { heat: 37, energy: 95, hp: 100 }, tp: [x, y, z] });
  await waitUntil(page, `${inMode(Mode.fly)}&&Math.abs(game.self.x-(${x}))<20`);
}

export class TestGame {
  readonly stage: Awaited<ReturnType<typeof stage>>;
  readonly browser: Browser;
  private readonly errorsByPage: string[][] = [];

  private constructor(gameStage: Awaited<ReturnType<typeof stage>>, browser: Browser) {
    this.stage = gameStage;
    this.browser = browser;
  }

  /** Starts server and browser. `env`: settings of the server, `browserArguments`: further ones for Chrome. */
  static async start(env: Record<string, string> = {}, browserArguments: string[] = []) {
    const [gameStage, browser] = await Promise.all([
      stage({ TIME_OFFSET: String(offsetFor(SUMMER, MORNING)), ...env }),
      launch(true, browserArguments),
    ]);
    return new TestGame(gameStage, browser);
  }

  async openPage(screen: Screen, options?: PageOptions) {
    const { page, errors } = await openPage(this.browser, screen, options);
    this.errorsByPage.push(errors);
    return page;
  }

  /** A player who skips the menu and is in the game. */
  async openPlayer(screen: Screen, options: PlayerOptions = {}) {
    const page = await this.openPage(screen, options);
    await page.goto(`${this.stage.url}/?auto=Tester&q=${options.quality ?? 'low'}`);
    await waitUntil(page, `${PAGE_IS_READY}&&game.joined&&game.self`, 30_000);
    return page;
  }

  /** A player with a grown bee who sees the game. */
  async openFitPlayer(screen: Screen) {
    const page = await this.openPlayer(screen);
    await sendDev(page, { set: FIT });
    await waitUntil(page, VEIL_IS_GONE);
    return page;
  }

  /** Different messages in the consoles of all pages. */
  consoleErrors(expected?: RegExp) {
    return [...new Set(this.errorsByPage.flat())].filter((error) => !expected?.test(error));
  }

  async close() {
    await this.browser.close();
    await this.stage.close();
  }
}
