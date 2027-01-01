// The weather: soft transitions between regimes chosen by season. It drives both the rules of the game (wetness, heat,
// flight) and the picture.
import { clamp, type Rng, smoothStep } from '../shared/rng.ts';
import { airTemp, type Calendar, calendar } from '../shared/seasons.ts';

interface Regime {
  cloud: number;
  rain: number;
  fog: number;
  wind: number;
  /** Shortest and longest duration (s). */
  seconds: [number, number];
}

const REGIMES: Record<string, Regime> = {
  clear: { cloud: 0.12, rain: 0, fog: 0, wind: 0.6, seconds: [150, 320] },
  fair: { cloud: 0.42, rain: 0, fog: 0, wind: 0.9, seconds: [120, 260] },
  overcast: { cloud: 0.86, rain: 0, fog: 0.1, wind: 1, seconds: [80, 170] },
  drizzle: { cloud: 0.9, rain: 0.34, fog: 0.25, wind: 0.8, seconds: [60, 110] },
  rain: { cloud: 1, rain: 0.72, fog: 0.35, wind: 1.3, seconds: [55, 110] },
  storm: { cloud: 1, rain: 1, fog: 0.45, wind: 2.1, seconds: [40, 75] },
  mist: { cloud: 0.5, rain: 0, fog: 1, wind: 0.25, seconds: [60, 120] },
  windy: { cloud: 0.5, rain: 0, fog: 0, wind: 1.9, seconds: [70, 150] },
  /** a dry wall of clouds, only for the colony event */
  front: { cloud: 0.96, rain: 0, fog: 0.2, wind: 2.1, seconds: [160, 160] },
  snow: { cloud: 0.9, rain: 0.6, fog: 0.3, wind: 0.7, seconds: [80, 170] },
};

/** How likely each regime is, by season: spring, summer, autumn, winter. */
const REGIME_WEIGHTS: [string, number][][] = [
  [
    ['clear', 5],
    ['fair', 5],
    ['overcast', 2],
    ['drizzle', 2],
    ['rain', 1.5],
    ['mist', 1],
    ['windy', 1.2],
  ],
  [
    ['clear', 8],
    ['fair', 5],
    ['overcast', 1],
    ['storm', 1.1],
    ['drizzle', 0.6],
    ['windy', 0.8],
  ],
  [
    ['clear', 4],
    ['fair', 4],
    ['overcast', 3],
    ['drizzle', 2],
    ['rain', 1.8],
    ['mist', 1.5],
    ['windy', 1.6],
  ],
  [
    ['clear', 2],
    ['fair', 2],
    ['overcast', 3],
    ['snow', 5],
  ],
];

/** Time constant of the transition between two regimes (s). */
const TRANSITION_SECONDS = 14;
/** The same for the cold of a night of frost (s). */
const FROST_SECONDS = 10;

const roundToQuarter = (value: number) => Math.round(4 * value) / 4;
const roundToHundredth = (value: number) => +value.toFixed(2);

export class Sky {
  cloud = 0.2;
  rain = 0;
  fog = 0;
  wind = 0.8;
  /** Snow on the ground, 0..1. */
  snow = 0;
  /** Air temperature (°C). */
  temp = 18;
  /** Name of the current regime. */
  name = 'fair';
  calendar: Calendar;
  windX = 0;
  windZ = 0;
  /** So much colder it gets in a night of frost, and how much of that has come (°C). */
  frost = 0;
  private chill = 0;
  /** Fixed regime, for tests. */
  force: string | null = null;
  /** The next regime, when an event decides about it. */
  private wished: string | null = null;
  /** A new regime has begun: the game sends it to the players and clears the flag. */
  changed = true;
  /** 0 day, 1 night. */
  night = 0;
  /** What of the sun reaches the meadow: 1 at noon under a clear sky. */
  sunshine = 0;
  /** Time at which the current regime ends (s, epoch). */
  private until = 0;
  private rng: Rng;

  constructor(rng: Rng, now: number) {
    this.rng = rng;
    this.calendar = calendar(now);
    if (this.calendar.season >= 3.1 && this.calendar.season < 3.85) this.snow = 0.8;
    this.until = now + 90;
  }

  step(dt: number, now: number) {
    this.calendar = calendar(now);
    if (now > this.until || (this.force && this.force !== this.name)) this.startRegime(now);
    this.approachRegime(dt);
    const { day, season } = this.calendar;
    this.chill += (this.frost - this.chill) * (1 - Math.exp(-dt / FROST_SECONDS));
    this.temp = airTemp(day, season, this.cloud, this.rain) - this.chill;
    this.updateSnow(dt, season);
    const sunHeight = Math.sin((day - 0.25) * Math.PI * 2);
    this.night = 1 - smoothStep(-0.2, 0.06, sunHeight);
    this.sunshine = Math.max(0, sunHeight) * (1 - this.cloud);
    this.windX = roundToQuarter(this.wind * (6 * Math.sin(now / 37) + 3 * Math.sin(now / 11)));
    this.windZ = roundToQuarter(this.wind * (4 * Math.cos(now / 43) + 2 * Math.sin(now / 7)));
  }

  /** Begins a certain regime now. */
  begin(name: string, now: number) {
    this.wished = name;
    this.until = now - 1;
  }

  private startRegime(now: number) {
    const { season } = this.calendar;
    this.name = this.chooseRegime(season);
    // winter begins with snow
    if (season >= 3 && season < 3.1) this.name = 'snow';
    if (this.wished) this.name = this.wished;
    this.wished = null;
    if (this.force) this.name = this.force;
    const [shortest, longest] = REGIMES[this.name]!.seconds;
    this.until = now + this.rng.range(shortest, longest);
    this.changed = true;
  }

  private chooseRegime(season: number): string {
    const weights = REGIME_WEIGHTS[Math.floor(season)]!;
    let rest = this.rng.next() * weights.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [name, weight] of weights) {
      rest -= weight;
      if (rest <= 0) return name;
    }
    return weights[0]![0];
  }

  private approachRegime(dt: number) {
    const regime = REGIMES[this.name]!;
    const share = 1 - Math.exp(-dt / TRANSITION_SECONDS);
    this.cloud += (regime.cloud - this.cloud) * share;
    this.rain += (regime.rain - this.rain) * share;
    this.fog += (regime.fog - this.fog) * share;
    this.wind += (regime.wind - this.wind) * share;
  }

  private updateSnow(dt: number, season: number) {
    if (this.temp < 2 && this.rain > 0.1 && season >= 2.95) this.snow = clamp(this.snow + dt * 0.012 * this.rain);
    else if (this.temp > 3 || season < 2.9) this.snow = clamp(this.snow - dt * 0.006 * Math.max(0.4, this.temp - 2));
  }

  /** How much the weather wets the wings, which prevents flying. Snow wets less than rain. */
  get wetness() {
    return this.temp < 2 ? this.rain * 0.25 : this.rain;
  }

  message() {
    const regime = REGIMES[this.name]!;
    return {
      t: 'wx',
      n: this.name,
      cloud: roundToHundredth(regime.cloud),
      rain: roundToHundredth(regime.rain),
      fog: roundToHundredth(regime.fog),
      snow: roundToHundredth(this.snow),
      windX: this.windX,
      windZ: this.windZ,
      temp: roundToHundredth(this.temp),
    };
  }
}
