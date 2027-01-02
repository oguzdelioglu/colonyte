// Day and season from the wall clock. The server and the client use the same functions.
import { AUTUMN_S, DAY_S, SPRING_S, SUMMER_S, WINTER_S, YEAR_S } from './constants.ts';
import { clamp, smoothStep } from './rng.ts';

export const Season = { spring: 0, summer: 1, autumn: 2, winter: 3 } as const;

export interface Calendar {
  /** Time of day: 0 is midnight, 0.5 is noon. */
  day: number;
  /** 0..4 with fractions: spring, summer, autumn, winter. */
  season: number;
  year: number;
  /** Seconds left in this season. */
  left: number;
  dayIndex: number;
}

/** The year in the game begins with winter at 02:00 UTC. */
const YEAR_START_S = 7200;
/** The season stays below 4, where the next spring would begin. */
const MAX_SEASON = 3.9999;

/** Sunrise and sunset, as a time of day: 0 is midnight, 0.5 is noon. */
const SUNRISE = 0.25;
const SUNSET = 1 - SUNRISE;
/** Share of a whole day from sunset to sunrise. The night is shorter than the day, so the sun is faster below the horizon. */
export const NIGHT_SHARE = 1 / 3;
const DAWN = NIGHT_SHARE / 2;

/** The time of day when this share of a whole day has passed since midnight. */
function timeOfDay(share: number): number {
  if (share < DAWN) return (share / DAWN) * SUNRISE;
  if (share > 1 - DAWN) return 1 - ((1 - share) / DAWN) * SUNRISE;
  return SUNRISE + ((share - DAWN) / (1 - NIGHT_SHARE)) * (SUNSET - SUNRISE);
}

/** The other way round: the share of a whole day that has passed since midnight at this time of day. */
export function shareOfDay(time: number): number {
  if (time < SUNRISE) return (time / SUNRISE) * DAWN;
  if (time > SUNSET) return 1 - ((1 - time) / SUNRISE) * DAWN;
  return DAWN + ((time - SUNRISE) / (SUNSET - SUNRISE)) * (1 - NIGHT_SHARE);
}

const shareAt = (time: number) => (((time / DAY_S) % 1) + 1) % 1;
/** Seconds from this moment until the next time it is as late as this. */
export const secondsUntil = (time: number, later: number) =>
  ((((shareOfDay(later) - shareAt(time)) % 1) + 1) % 1) * DAY_S;

/** @param time seconds since 1970 */
export function calendar(time: number): Calendar {
  const sinceStart = time - YEAR_START_S;
  const yearTime = ((sinceStart % YEAR_S) + YEAR_S) % YEAR_S;
  const year = Math.floor(sinceStart / YEAR_S);
  let season = 0;
  let left = 0;
  if (yearTime < WINTER_S) {
    season = 3 + yearTime / WINTER_S;
    left = WINTER_S - yearTime;
  } else if (yearTime < WINTER_S + SPRING_S) {
    season = (yearTime - WINTER_S) / SPRING_S;
    left = WINTER_S + SPRING_S - yearTime;
  } else if (yearTime < WINTER_S + SPRING_S + SUMMER_S) {
    season = 1 + (yearTime - WINTER_S - SPRING_S) / SUMMER_S;
    left = WINTER_S + SPRING_S + SUMMER_S - yearTime;
  } else {
    season = 2 + (yearTime - WINTER_S - SPRING_S - SUMMER_S) / AUTUMN_S;
    left = YEAR_S - yearTime;
  }
  return {
    day: timeOfDay(shareAt(time)),
    season: Math.min(season, MAX_SEASON),
    year,
    left,
    dayIndex: Math.floor(time / DAY_S),
  };
}

/** How much of the year in the game is over, and how long it is, in seconds. */
export const secondsOfYear = (time: number) => ({
  passed: (((time - YEAR_START_S) % YEAR_S) + YEAR_S) % YEAR_S,
  total: YEAR_S,
});

/** The part of the year in which the bees stay together in the cluster: from the first frost to the first warm days. */
export const isWinter = (season: number) => season >= 2.95 || season < 0.05;

/** How far a flower is open, 0..1. bloom: [start, end] in seasons; a start after the end spans the turn of the year. */
export function bloomAt(bloom: readonly [number, number], season: number): number {
  const [start, endInYear] = bloom;
  const end = endInYear < start ? endInYear + 4 : endInYear;
  let s = season;
  if (s < start - 0.12) s += 4;
  if (s > end + 0.12 && s - 4 >= start - 0.12) s -= 4;
  return smoothStep(start - 0.1, start + 0.08, s) * smoothStep(end + 0.1, end - 0.06, s);
}

/** Direction of the sun. day: 0 is midnight, 0.5 is noon. */
export function sunDir(day: number): [number, number, number] {
  const angle = (day - 0.25) * Math.PI * 2;
  const elevation = Math.sin(angle) * 1.02;
  const x = Math.cos(angle) * 0.86;
  const y = elevation * 0.9 + 0.05;
  const z = 0.5 - 0.22 * elevation;
  const length = Math.sqrt(x * x + y * y + z * z);
  return [x / length, y / length, z / length];
}

/** Compass angle: north (-z) is 0, east (+x) is +90°. */
export const bearing = (x: number, z: number) => Math.atan2(x, -z);

const YEAR_END_TEMPERATURE = 10;
/** Average temperature (°C) by season: [season, temperature]. The year ends as warm as the next one begins. */
const SEASON_TEMPERATURES: readonly (readonly [number, number])[] = [
  [0, YEAR_END_TEMPERATURE],
  [0.15, 13],
  [0.6, 18],
  [1.4, 26],
  [2, 22],
  [2.7, 13],
  [3.05, 6],
  [3.5, 3],
  [3.8, 6],
  [4, YEAR_END_TEMPERATURE],
];

function seasonTemperature(season: number): number {
  for (let i = 0; i < SEASON_TEMPERATURES.length - 1; i++) {
    const [from, fromTemperature] = SEASON_TEMPERATURES[i]!;
    const [to, toTemperature] = SEASON_TEMPERATURES[i + 1]!;
    if (season >= from && season <= to)
      return fromTemperature + ((toTemperature - fromTemperature) * (season - from)) / (to - from);
  }
  return YEAR_END_TEMPERATURE;
}

/** Temperature outside (°C) from the season, the time of day, clouds and rain (both 0..1). */
export function airTemp(day: number, season: number, cloud: number, rain: number): number {
  const base = seasonTemperature(season);
  const sun = Math.sin((day - 0.29) * Math.PI * 2);
  return base + (sun > 0 ? 6 : 7) * sun * (1 - 0.45 * clamp(cloud)) - 4 * clamp(rain);
}
