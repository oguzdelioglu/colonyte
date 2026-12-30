// Duvar saatinden gün ve mevsim. Sunucu ile istemci aynı işlevi kullanır.
import { AUTUMN_S, DAY_S, SPRING_S, SUMMER_S, WINTER_S, YEAR_S } from './constants.ts';
import { clamp, smooth } from './rng.ts';

export const Season = { spring: 0, summer: 1, autumn: 2, winter: 3 } as const;
export const SEASON_TR = ['İlkbahar', 'Yaz', 'Sonbahar', 'Kış'],
  SEASON_EN = ['Spring', 'Summer', 'Autumn', 'Winter'];
export interface Calendar {
  /** 0 gece yarısı, 0.5 öğle */ day: number /** 0..4: ilkbahar, yaz, sonbahar, kış (kesirli) */;
  season: number;
  year: number /** mevsimin kalan saniyesi */;
  left: number;
  dayIndex: number;
}
/** t: saniye (epoch). */
export function calendar(t: number): Calendar {
  const y = t - 7200;
  const yearT = ((y % YEAR_S) + YEAR_S) % YEAR_S;
  const year = Math.floor(y / YEAR_S);
  let season = 0;
  let left = 0;
  if (yearT < WINTER_S) {
    season = 3 + yearT / WINTER_S;
    left = WINTER_S - yearT;
  } else if (yearT < WINTER_S + SPRING_S) {
    season = (yearT - WINTER_S) / SPRING_S;
    left = WINTER_S + SPRING_S - yearT;
  } else if (yearT < WINTER_S + SPRING_S + SUMMER_S) {
    season = 1 + (yearT - WINTER_S - SPRING_S) / SUMMER_S;
    left = WINTER_S + SPRING_S + SUMMER_S - yearT;
  } else {
    season = 2 + (yearT - WINTER_S - SPRING_S - SUMMER_S) / AUTUMN_S;
    left = YEAR_S - yearT;
  }
  return {
    day: (((t / DAY_S) % 1) + 1) % 1,
    season: Math.min(season, 3.9999),
    year,
    left,
    dayIndex: Math.floor(t / DAY_S),
  };
}
/** Çiçeğin açma oranı. bloom: [başlangıç, bitiş] mevsim ekseninde; başlangıç > bitiş ise yılı sarar. */
export function bloomAt(bloom: readonly [number, number], season: number): number {
  let s = season;
  const [a, b0] = bloom;
  const b = b0 < a ? b0 + 4 : b0;
  if (s < a - 0.12) s += 4;
  if (s > b + 0.12 && s - 4 >= a - 0.12) s -= 4;
  return smooth(a - 0.1, a + 0.08, s) * smooth(b + 0.1, b - 0.06, s);
}
/** Güneşin yönü. day: 0 = gece yarısı, 0.5 = öğle. */
export function sunDir(day: number): [number, number, number] {
  const a = (day - 0.25) * Math.PI * 2;
  const el = Math.sin(a) * 1.02;
  const x = Math.cos(a) * 0.86;
  const y = el * 0.9 + 0.05;
  const z = 0.5 - 0.22 * el;
  const l = Math.sqrt(x * x + y * y + z * z);
  return [x / l, y / l, z / l];
}
/** Pusula açısı: kuzey (-z) 0, doğu (+x) +90°. */
export const bearing = (x: number, z: number) => Math.atan2(x, -z);
/** Dış sıcaklık (°C): mevsim + günün saati + bulut. */
export function airTemp(day: number, season: number, cloud: number, rain: number): number {
  const base = [
    [0, 13],
    [0.6, 18],
    [1.4, 26],
    [2, 22],
    [2.7, 13],
    [3.05, 4],
    [3.5, 0],
    [3.95, 5],
    [4, 6],
  ];
  let t = 13;
  for (let i = 0; i < base.length - 1; i++) {
    const [x0, y0] = base[i]!;
    const [x1, y1] = base[i + 1]!;
    if (season >= x0! && season <= x1!) {
      t = y0! + ((y1! - y0!) * (season - x0!)) / (x1! - x0!);
      break;
    }
  }
  const sun = Math.sin((day - 0.29) * Math.PI * 2);
  return t + (sun > 0 ? 6 : 7) * sun * (1 - 0.45 * clamp(cloud)) - 4 * clamp(rain);
}
