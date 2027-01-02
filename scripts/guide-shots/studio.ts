// Where the pictures of the guide are taken: one game at one moment of the year, and the pages that play it.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import type { Browser, BrowserContextOptions, Page } from 'playwright-core';
import { collectErrors } from '../browser.ts';
import { installFilm } from '../film.ts';

/** The finished pictures, and the big ones from which they are made. */
export const OUTPUT = process.env.OUTPUT ?? 'client/src/guide/img';
export const RAW = '.shots/guide';

export type Size = readonly [width: number, height: number];
/** Pictures of the whole display. */
export const DISPLAY_SIZE = [1600, 900] as const;

const LOAD_TIMEOUT_MS = 40_000;
/** With this class only the scene is to be seen. */
const ONLY_SCENE = '.photo body>*:not(#c){visibility:hidden!important}';

/** A picture of the guide. Its name is also the name of the file. */
export interface Picture {
  name: string;
  take: (studio: Studio) => Promise<void>;
}

export class Studio {
  private readonly browser: Browser;
  readonly url: string;
  private readonly errorLists: string[][] = [];
  /** Pages with the game that no picture uses right now. */
  private readonly idlePages: { locale: string; page: Page }[] = [];

  constructor(browser: Browser, url: string) {
    this.browser = browser;
    this.url = url;
  }

  /** What the consoles of the pages have complained about. */
  get errors(): string[] {
    return [...new Set(this.errorLists.flat())];
  }

  async newPage(options: BrowserContextOptions): Promise<Page> {
    const page = await (await this.browser.newContext(options)).newPage();
    this.errorLists.push(collectErrors(page));
    return page;
  }

  /** A page on which this player has joined the game. `token`: the key of an account that already exists. */
  async openPlayer(locale: string, name: string, query: string, token?: string): Promise<Page> {
    const page = await this.newPage({ locale });
    if (token) await page.addInitScript(`localStorage.setItem('colonyte.token','${token}')`);
    await page.goto(`${this.url}/?auto=${name}${query}`);
    const hasJoined = 'window.ready===true&&game.joined&&game.net.self';
    await page.waitForFunction(hasJoined, undefined, { timeout: LOAD_TIMEOUT_MS });
    return page;
  }

  /** A page whose camera and animals the script can control. */
  async openGame(locale: string, query = '', token?: string): Promise<Page> {
    const page = await this.openPlayer(locale, 'Mira', `&manual&q=high${query}`, token);
    await page.addStyleTag({ content: ONLY_SCENE });
    await page.evaluate(installFilm);
    return page;
  }

  /** Lends such a page, so that several pictures can use the same one in turn. */
  async withGame(locale: string, take: (page: Page) => Promise<void>) {
    const index = this.idlePages.findIndex((idle) => idle.locale === locale);
    const page = index < 0 ? await this.openGame(locale) : this.idlePages.splice(index, 1)[0]!.page;
    try {
      await take(page);
    } finally {
      this.idlePages.push({ locale, page });
    }
  }

  async save(page: Page, name: string) {
    await page.screenshot({ path: rawOf(name) });
    convert(name, page.viewportSize()!.width > 1000 ? 80 : 78);
  }

  /** A canvas of the page instead of what the window shows, in this size. */
  async saveDrawing(page: Page, selector: string, name: string, [width, height]: Size) {
    const drawing = await page.locator(selector).evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
    writeFileSync(rawOf(name), Buffer.from(drawing.split(',')[1]!, 'base64'));
    convert(name, 82, '-resize', String(width), String(height));
  }
}

const rawOf = (name: string) => `${RAW}/${name}.png`;

function convert(name: string, quality: number, ...more: string[]) {
  const options = ['-quiet', '-q', String(quality), '-m', '6', '-sharp_yuv', ...more];
  const result = spawnSync('cwebp', [...options, rawOf(name), '-o', `${OUTPUT}/${name}.webp`]);
  if (result.status !== 0) console.log(name, String(result.stderr ?? result.error));
}

/** Shows only the scene, seen through a camera of `film.ts`. */
export async function showScene(page: Page, [width, height]: Size) {
  await page.setViewportSize({ width, height });
  await page.evaluate(`document.documentElement.classList.add('photo')`);
}
