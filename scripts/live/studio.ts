// A game server of its own, and players whose screens are recorded.
import type { Browser, Page } from 'playwright-core';
import { Mode } from '../../shared/actions.ts';
import type { SelfState } from '../../shared/protocol.ts';
import { collectErrors } from '../browser.ts';
import { offsetFor, stage } from '../stage.ts';
import type { Role } from '../trailer/cast.ts';
import { Crew, FIT, type Player, type Spot } from './crew.ts';
import { Pilot } from './pilot.ts';
import { prepareRecording, tapSound } from './tab-recorder.ts';

const OPEN_TIMEOUT_MS = 40_000;
const WATCH_INTERVAL_MS = 30;
/** After a new level the player soon takes one of the offered abilities. */
const CHOICE_INTERVAL_MS = 1200;
/** Late spring, in the morning. */
const [SEASON, DAY] = [1.38, 0.42];

/** These have been explained to the player before. */
const KNOWN_ENEMIES = ['hornet', 'spiderWeb', 'frog', 'bird', 'crab', 'mantis', 'dragonfly', 'lizard', 'robber'];

/** Runs before the page: it belongs to somebody who knows the game and needs no explanations. */
function playedBefore(enemies: string[]) {
  localStorage.setItem('colonyte.tour', '1');
  localStorage.setItem('colonyte.tips', enemies.map((name) => `creatures.${name}`).join(','));
  localStorage.setItem('colonyte.settings', JSON.stringify({ tips: false }));
  // the greeting of the server tells the number of the body
  const parse = JSON.parse;
  JSON.parse = (...args: Parameters<typeof parse>) => {
    const value = parse(...args);
    if (value?.t === 'welcome') (window as any).bodyId = value.id;
    return value;
  };
}

export interface Screen {
  /** Size of the recording in pixels. */
  width: number;
  height: number;
  /** Pixels of the recording per pixel of the page. */
  density: number;
  isTouch?: boolean;
}

/** A player whose screen is recorded. */
export class Star implements Player {
  readonly page: Page;
  readonly pilot: Pilot;
  readonly errors: string[];
  /** Number of the body in the world. */
  readonly id: number;
  self: SelfState | null = null;
  /** Only for players whom the crew moves; the others have their pilot. */
  role: Role = () => ({ x: 0, y: 0, z: 0 });
  private seconds = 0;
  private isMoving = false;
  readonly name: string;
  readonly isTouch: boolean;
  /** Whether the bee holds on to a hornet. */
  isClinging = false;
  private seen: (Spot & { at: number; yaw: number }) | null = null;
  private readonly timers: NodeJS.Timeout[] = [];

  private constructor(page: Page, pilot: Pilot, errors: string[], id: number, name: string, isTouch: boolean) {
    this.page = page;
    this.pilot = pilot;
    this.errors = errors;
    this.id = id;
    this.name = name;
    this.isTouch = isTouch;
  }

  static async open(
    browser: Browser,
    url: string,
    { name, screen, locale, kind = 0, quality = 'high' }: StarOptions,
  ): Promise<Star> {
    const { width, height, density, isTouch = false } = screen;
    const context = await browser.newContext({
      viewport: { width: Math.round(width / density), height: Math.round(height / density) },
      deviceScaleFactor: density,
      hasTouch: isTouch,
      isMobile: isTouch,
      locale,
    });
    await context.addInitScript(tapSound);
    await context.addInitScript(playedBefore, KNOWN_ENEMIES);
    const page = await context.newPage();
    const errors = collectErrors(page);
    await page.goto(`${url}/?auto=${name}&q=${quality}&kind=${kind}&sound`);
    await page.waitForFunction('window.ready===true&&game.joined&&game.net.self', undefined, {
      timeout: OPEN_TIMEOUT_MS,
    });
    const pilot = await Pilot.install(page);
    // the sound begins with the first touch of the player
    if (isTouch) await page.touchscreen.tap(width / density / 2, height / density / 3);
    else await page.mouse.click(width / density / 2, height / density / 2);
    const id = (await page.evaluate('bodyId')) as number;
    const star = new Star(page, pilot, errors, id, name, isTouch);
    await star.command({ set: FIT, duty: 'free' });
    star.watch();
    return star;
  }

  send(message: object) {
    return this.page.evaluate((value) => (window as any).game.net.send(value), message);
  }

  command(options: object) {
    return this.send({ t: 'dev', ...options });
  }

  signal(number: number) {
    return this.send({ t: 'sig', k: number });
  }

  /** Lets the role go on. */
  play(seconds: number) {
    this.seconds += seconds;
    if (!this.self || this.isMoving) return;
    this.isMoving = true;
    const done = () => {
      this.isMoving = false;
    };
    this.pilot.follow(this.role(this.seconds, this.self)).then(done, done);
  }

  leave() {}

  /** Where the player is now: the last known place, carried on with the speed. */
  readonly place = (): Spot | null => {
    if (!this.seen) return null;
    const { x, y, z, vx = 0, vy = 0, vz = 0, at } = this.seen;
    const seconds = (performance.now() - at) / 1000;
    return { x: x + vx * seconds, y: y + vy * seconds, z: z + vz * seconds, vx, vy, vz };
  };

  readonly yaw = () => this.seen?.yaw ?? 0;

  /** The answer to an invitation. */
  accept() {
    return this.isTouch ? this.page.tap('.party .yes') : this.page.keyboard.press('KeyY');
  }

  /** Shows the league of the players. */
  openRanking() {
    return this.page.evaluate(() => (window as any).hud.toggleBoard());
  }

  prepare() {
    return prepareRecording(this.page);
  }

  async close() {
    for (const timer of this.timers) clearInterval(timer);
    await this.page.context().close();
  }

  private watch() {
    let isAsking = false;
    const look = async () => {
      if (isAsking) return;
      isAsking = true;
      const news = (await this.page
        .evaluate(
          '({self:{...game.self},yaw:game.input.yaw,place:(({x,y,z,vx,vy,vz})=>({x,y,z,vx,vy,vz}))(game.predictor.body)})',
        )
        .catch(() => null)) as { self: SelfState; yaw: number; place: Spot } | null;
      if (news) {
        this.self = news.self;
        this.seen = { ...news.place, yaw: news.yaw, at: performance.now() };
        this.isClinging = news.self.mode === Mode.cling;
      }
      isAsking = false;
    };
    const choose = () => this.page.evaluate(() => (window as any).hud.choice.take(0)).catch(() => {});
    this.timers.push(setInterval(look, WATCH_INTERVAL_MS), setInterval(choose, CHOICE_INTERVAL_MS));
  }
}

export interface StarOptions {
  name: string;
  screen: Screen;
  locale: string;
  kind?: number;
  quality?: 'low' | 'mid' | 'high';
}

export class Studio {
  readonly crew: Crew;
  readonly stars: Star[] = [];
  private readonly game: Awaited<ReturnType<typeof stage>>;
  private readonly browser: Browser;

  private constructor(game: Awaited<ReturnType<typeof stage>>, browser: Browser) {
    this.game = game;
    this.browser = browser;
    this.crew = new Crew(game.ws);
  }

  static async open(browser: Browser) {
    const game = await stage({
      TIME_OFFSET: String(offsetFor(SEASON, DAY)),
      MAX_PER_IP: '99',
      MAX_PLAYERS_PER_IP: '99',
    });
    return new Studio(game, browser);
  }

  async addStar(options: StarOptions) {
    const star = await Star.open(this.browser, this.game.url, options);
    this.stars.push(star);
    return star;
  }

  async close() {
    this.crew.leave();
    await Promise.all(this.stars.map((star) => star.close()));
    await this.game.close();
  }
}
