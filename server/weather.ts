// Hava durumu: mevsime göre seçilen rejimler arasında yumuşak geçiş. Oynanışı (ıslanma, ısı, uçuş) ve görüntüyü birlikte sürer.

import { clamp, type Rng, smooth } from '../shared/rng.ts';
import { airTemp, type Calendar, calendar } from '../shared/seasons.ts';

interface Regime {
  cloud: number;
  rain: number;
  fog: number;
  wind: number;
  len: [number, number];
}
const R: Record<string, Regime> = {
  clear: { cloud: 0.12, rain: 0, fog: 0, wind: 0.6, len: [150, 320] },
  fair: { cloud: 0.42, rain: 0, fog: 0, wind: 0.9, len: [120, 260] },
  overcast: { cloud: 0.86, rain: 0, fog: 0.1, wind: 1, len: [80, 170] },
  drizzle: { cloud: 0.9, rain: 0.34, fog: 0.25, wind: 0.8, len: [60, 110] },
  rain: { cloud: 1, rain: 0.72, fog: 0.35, wind: 1.3, len: [55, 110] },
  storm: { cloud: 1, rain: 1, fog: 0.45, wind: 2.1, len: [40, 75] },
  mist: { cloud: 0.5, rain: 0, fog: 1, wind: 0.25, len: [60, 120] },
  windy: { cloud: 0.5, rain: 0, fog: 0, wind: 1.9, len: [70, 150] },
  snow: { cloud: 0.9, rain: 0.6, fog: 0.3, wind: 0.7, len: [80, 170] },
};
/** Mevsim başına rejim ağırlıkları. */
const P: [string, number][][] = [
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
export class Sky {
  cloud = 0.2;
  rain = 0;
  fog = 0;
  wind = 0.8;
  snow = 0;
  temp = 18;
  name = 'fair';
  private until = 0;
  cal: Calendar;
  windX = 0;
  windZ = 0; /** testler için sabit rejim */
  force: string | null = null;
  private rng: Rng;
  changed = true;
  night = 0;
  constructor(rng: Rng, now: number) {
    this.rng = rng;
    this.cal = calendar(now);
    if (this.cal.season >= 3.1 && this.cal.season < 3.85) this.snow = 0.8;
    this.until = now + 90;
  }
  step(dt: number, now: number) {
    const c = (this.cal = calendar(now));
    if (now > this.until || (this.force && this.force !== this.name)) {
      const list = P[Math.floor(c.season)]!;
      let w = this.rng.next() * list.reduce((s, x) => s + x[1], 0);
      let pick = list[0]![0];
      for (const [n, q] of list) {
        w -= q;
        if (w <= 0) {
          pick = n;
          break;
        }
      }
      if (c.season >= 3 && c.season < 3.1) pick = 'snow';
      if (this.force) pick = this.force;
      this.name = pick;
      const l = R[pick]!.len;
      this.until = now + this.rng.range(l[0], l[1]);
      this.changed = true;
    }
    const r = R[this.name]!;
    const k = 1 - Math.exp(-dt / 14);
    this.cloud += (r.cloud - this.cloud) * k;
    this.rain += (r.rain - this.rain) * k;
    this.fog += (r.fog - this.fog) * k;
    this.wind += (r.wind - this.wind) * k;
    this.temp = airTemp(c.day, c.season, this.cloud, this.rain);
    if (this.temp < 2 && this.rain > 0.1 && c.season >= 2.95) this.snow = clamp(this.snow + dt * 0.012 * this.rain);
    else if (this.temp > 3 || c.season < 2.9) this.snow = clamp(this.snow - dt * 0.006 * Math.max(0.4, this.temp - 2));
    const s = Math.sin((c.day - 0.25) * Math.PI * 2);
    this.night = 1 - smooth(-0.2, 0.06, s);
    const q = (v: number) => Math.round(4 * v) / 4;
    this.windX = q(this.wind * (6 * Math.sin(now / 37) + 3 * Math.sin(now / 11)));
    this.windZ = q(this.wind * (4 * Math.cos(now / 43) + 2 * Math.sin(now / 7)));
  }
  /** Uçmaya engel ıslaklık kaynağı (kar daha az ıslatır). */
  get wetness() {
    return this.temp < 2 ? this.rain * 0.25 : this.rain;
  }
  message() {
    const f = (v: number) => +v.toFixed(2);
    const r = R[this.name]!;
    return {
      t: 'wx',
      n: this.name,
      cloud: f(r.cloud),
      rain: f(r.rain),
      fog: f(r.fog),
      snow: f(this.snow),
      windX: this.windX,
      windZ: this.windZ,
      temp: f(this.temp),
    };
  }
}
