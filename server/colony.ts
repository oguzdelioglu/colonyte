// Koloni: 28.800 petek hücresi gerçek durumdur. Sanal işçiler (nüfus) temel düzeni ayakta tutar,
// oyuncular ve botlar aynı hücrelerde elle çalışır. Ekonomi mevsime bağlıdır ve kendini dengeler.
import { BROOD, CELLS, Cell, cLevel, cPack, cRow, cSide, cType, neighbors, nestZone } from '../shared/comb.ts';
import { Msg, rle, unrle, Writer } from '../shared/protocol.ts';
import { clamp, lerp, type Rng, smooth } from '../shared/rng.ts';

export interface ColonyEnv {
  season: number;
  night: number;
  rain: number;
  air: number;
}
const curve = (p: [number, number][], x: number) => {
  for (let i = 1; i < p.length; i++)
    if (x <= p[i]![0]) {
      const [a, b] = [p[i - 1]!, p[i]!];
      return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
    }
  return p[p.length - 1]![1];
};
/** Çiçek bolluğu ve yumurtlama temposu (mevsim ekseninde). */
export const BLOOM: [number, number][] = [
  [0, 0.3],
  [0.45, 0.95],
  [1, 1],
  [1.7, 0.75],
  [2.1, 0.5],
  [2.7, 0.12],
  [2.95, 0],
  [3.8, 0],
  [4, 0.3],
];
const LAY: [number, number][] = [
  [0, 0.35],
  [0.4, 1],
  [1.3, 1],
  [1.9, 0.6],
  [2.4, 0.2],
  [2.75, 0],
  [3.7, 0],
  [4, 0.35],
];
const MORT: [number, number][] = [
  [0, 1 / 3600],
  [0.6, 1 / 2700],
  [1.8, 1 / 2700],
  [2.4, 1 / 6000],
  [3, 1 / 13000],
  [3.8, 1 / 9000],
  [4, 1 / 3600],
];
export const POP_START = 2400,
  HONEY_GOAL = 2600;

export class Colony {
  cells = new Uint8Array(CELLS);
  since = new Float64Array(CELLS);
  care = new Uint8Array(CELLS);
  zone = new Float32Array(CELLS);
  count = new Int32Array(16);
  sum = new Float64Array(16);
  private lists: Int32Array[] = [];
  private pos = new Int32Array(CELLS);
  T = 0;
  pop = POP_START;
  temp = 34.5;
  gate = 0;
  cool = 0;
  heatWork = 0;
  generation = 1;
  year = 0;
  private rng: Rng;
  private scan = 0;
  private acc = { nectar: 0, pollen: 0, eat: 0, lay: 0, build: 0 };
  dirtySet = new Set<number>();
  private w = new Writer(8192); /** kraliçe yoksa geri sayım */
  queenless = 0;
  swarmed = -1;
  onEvent: (e: string) => void = () => {};
  private nb: number[] = [];
  /** Toplam katkılar (gösterge için). */ made = { bees: 0, honey: 0 };
  constructor(rng: Rng) {
    this.rng = rng;
    for (let t = 0; t < 16; t++) this.lists.push(new Int32Array(CELLS));
    for (let i = 0; i < CELLS; i++) this.zone[i] = nestZone(i);
    this.found();
  }

  // ---- hücre erişimi ----
  type(i: number) {
    return this.cells[i]! & 15;
  }
  level(i: number) {
    return this.cells[i]! >> 4;
  }
  set(i: number, t: number, l = 0, fresh = true) {
    const o = this.cells[i]!;
    const ot = o & 15;
    const n = cPack(t, l);
    if (o === n && !fresh) return;
    this.sum[ot]! -= o >> 4;
    this.sum[t]! += n >> 4;
    if (ot !== t) {
      const L = this.lists[ot]!;
      const p = this.pos[i]!;
      const last = L[--this.count[ot]!]!;
      L[p] = last;
      this.pos[last] = p;
      this.pos[i] = this.count[t]!;
      this.lists[t]![this.count[t]!++] = i;
      if (t !== Cell.larva && t !== Cell.brood && t !== Cell.egg) this.care[i] = 0;
    }
    if (fresh) this.since[i] = this.T;
    if (o !== n) {
      this.cells[i] = n;
      this.dirtySet.add(i);
    }
  }
  /** Türün rastgele hücreleri arasından puanı en iyi olanı. */
  pick(t: number, tries: number, score: (i: number) => number): number {
    const n = this.count[t]!;
    const L = this.lists[t]!;
    let best = -1;
    let bs = -1e9;
    if (!n) return -1;
    for (let k = 0; k < tries; k++) {
      const i = L[(this.rng.next() * n) | 0]!;
      const s = score(i);
      if (s > bs) {
        bs = s;
        best = i;
      }
    }
    return bs <= -1e8 ? -1 : best;
  }
  /** Yeni koloni: orta petek yarı örülmüş, küçük kuluçka, biraz bal. */
  found(keep = false) {
    this.cells.fill(0);
    this.count.fill(0);
    this.sum.fill(0);
    for (let i = 0; i < CELLS; i++) {
      this.pos[i] = i;
      this.lists[0]![i] = i;
    }
    this.count[0] = CELLS;
    this.care.fill(0);
    const R = this.rng;
    for (let i = 0; i < CELLS; i++) {
      const s = cSide(i);
      const r = cRow(i);
      const edge =
        (s === 2 || s === 3 ? 24 : s === 1 || s === 4 ? 55 : 64) + Math.sin((i % 60) * 0.21 + s) * 3 + R.range(-1, 1);
      this.dirtySet.add(i);
      if (r < edge) continue;
      const z = this.zone[i]!;
      const q = R.next();
      let t: number = Cell.clean;
      let l = 0;
      let age = R.next();
      if (z < 0.62 && q < 0.82) {
        const p = R.next() * 2520;
        if (p < BROOD.egg) {
          t = Cell.egg;
          age = p;
        } else if (p < BROOD.egg + BROOD.larva) {
          t = Cell.larva;
          l = 9 + R.int(6);
          age = p - BROOD.egg;
        } else {
          t = Cell.brood;
          age = p - BROOD.egg - BROOD.larva;
        }
        if (keep) {
          t = Cell.clean;
        }
      } else if (z < 0.62) t = R.chance(0.3) ? Cell.dirty : Cell.clean;
      else if (z < 0.92 && q < 0.42) {
        t = Cell.pollen;
        l = 4 + R.int(11);
      } else if (z > 1.02 && q < 0.5) {
        t = R.chance(0.72) ? Cell.honey : Cell.nectar;
        l = t === Cell.honey ? 15 : 3 + R.int(11);
      } else if (q > 0.97) t = Cell.dirty;
      this.set(i, t, l);
      this.since[i] = this.T - (t === Cell.egg || t === Cell.larva || t === Cell.brood ? age : 0);
    }
    this.pop = POP_START;
    this.queenless = 0;
    this.temp = 34.5;
    this.gate = 0;
  }
  // ---- depolar (birim: hücre düzeyi) ----
  get honey() {
    return this.sum[Cell.honey]!;
  }
  get nectar() {
    return this.sum[Cell.nectar]!;
  }
  get pollen() {
    return this.sum[Cell.pollen]!;
  }
  get brood() {
    return this.count[Cell.egg]! + this.count[Cell.larva]! + this.count[Cell.brood]!;
  }
  get built() {
    return CELLS - this.count[Cell.none]!;
  }
  put(t: number, units: number): number {
    let left = units;
    for (let k = 0; k < 12 && left >= 1; k++) {
      let i = this.pick(t, 10, (c) => (this.level(c) >= 15 ? -1e9 : this.level(c)));
      if (i < 0) {
        i = this.pick(Cell.clean, 14, (c) =>
          t === Cell.pollen ? -Math.abs(this.zone[c]! - 0.85) : Math.min(this.zone[c]!, 1.6),
        );
        if (i < 0) break;
        this.set(i, t, 0);
      }
      const q = Math.min(Math.floor(left), 15 - this.level(i));
      if (q <= 0) continue;
      this.set(i, t, this.level(i) + q, true);
      left -= q;
    }
    return units - left;
  }
  take(t: number, units: number): number {
    let got = 0;
    for (let k = 0; k < 40 && got < units; k++) {
      const i = this.pick(t, 6, (c) => -this.level(c));
      if (i < 0) break;
      const q = Math.min(this.level(i), Math.ceil(units - got));
      got += q;
      if (this.level(i) - q <= 0) this.set(i, Cell.clean, 0);
      else this.set(i, t, this.level(i) - q, false);
    }
    return got;
  }
  /** Bal, bitince nektar. */
  eat(units: number) {
    let g = this.take(Cell.nectar, units * 0.35);
    g += this.take(Cell.honey, units - g);
    if (g < units) g += this.take(Cell.nectar, units - g);
    return g;
  }
  /** Örülmeye uygun mu: örülü bir komşusu olan boş yer. */
  frontier(i: number) {
    if (this.type(i) !== Cell.none) return false;
    for (const n of neighbors(i, this.nb)) if (this.type(n) !== Cell.none) return true;
    return cRow(i) === 79;
  }

  // ---- sanal işçiler ----
  step(dt: number, v: ColonyEnv) {
    this.T += dt;
    const s = v.season;
    const A = this.acc;
    const R = this.rng;
    const day = 1 - v.night;
    const larvae = this.count[Cell.larva]!;
    const food = this.honey + this.nectar;
    // hücrelerin sıralı taranması: tam tur 12 sn
    const n = Math.min(CELLS, Math.ceil((CELLS * dt) / 12));
    const nurse = this.pollen > 15 && food > 60 ? clamp((this.pop * 0.35 * 2.6) / Math.max(1, larvae)) : 0.12;
    const hot = clamp((this.temp - 36.6) / 3);
    const chill = clamp((31.5 - this.temp) / 5);
    for (let k = 0; k < n; k++) {
      const i = this.scan;
      this.scan = (this.scan + 1) % CELLS;
      const b = this.cells[i]!;
      const t = b & 15;
      if (t === 0 || t === 1 || t === 6) continue;
      const a = this.T - this.since[i]!;
      const l = b >> 4;
      if (t === Cell.larva) {
        if (a > BROOD.larva) {
          this.set(i, Cell.brood, 0);
          continue;
        }
        let q = l - 2;
        if (R.next() < nurse * 0.36) {
          q = 15;
          A.eat += 0.09;
          if (R.next() < 0.085) this.take(Cell.pollen, 1);
        }
        if (q <= 0) {
          q = 0;
          if (R.next() < 0.16) {
            this.set(i, Cell.dirty, 0);
            continue;
          }
        }
        if ((hot || chill) && R.next() < (hot + chill) * 0.05) {
          this.set(i, Cell.dirty, 0);
          continue;
        }
        const vis = q >= 12 ? 15 : q >= 7 ? 9 : q >= 3 ? 5 : q;
        if (Math.abs(vis - l) >= 3 || q === 0) this.setQuiet(i, t, q, vis);
        else this.setQuiet(i, t, q, l);
      } else if (t === Cell.egg) {
        if (a > BROOD.egg) this.set(i, Cell.larva, 9);
      } else if (t === Cell.brood) {
        if (a > BROOD.pupa + (i % 97)) {
          this.pop += 1 + this.care[i]! * 0.25;
          this.made.bees++;
          this.set(i, Cell.dirty, 0);
        }
      } else if (t === Cell.dirty) {
        if (this.count[Cell.dirty]! > 70 && R.next() < 0.22) this.set(i, Cell.clean, 0);
      } else if (t === Cell.nectar) {
        if (a > 200 && R.next() < 0.1 * (l > 7 ? 1 : 0.35)) {
          this.set(i, Cell.honey, l);
          this.made.honey += l;
        }
      } else if (t === Cell.honey && l < 15 && a > 260 && R.next() < 0.1) {
        const j = this.pick(Cell.honey, 5, (c) => (c === i || this.level(c) >= 15 ? -1e9 : this.level(c)));
        if (j >= 0) {
          const q = Math.min(l, 15 - this.level(j));
          this.set(j, Cell.honey, this.level(j) + q);
          if (l - q <= 0) this.set(i, Cell.clean, 0);
          else this.set(i, Cell.honey, l - q);
        }
      } // balı birleştir
    }
    // akışlar
    const forage = this.pop * 0.38 * day * (1 - 0.9 * v.rain) * smooth(8, 14, v.air) * curve(BLOOM, s);
    const cold = clamp((14 - v.air) / 16);
    const built = this.built;
    A.nectar += forage * 0.031 * clamp((66000 - food) / 24000, 0.12, 1.25) * dt;
    A.pollen += forage * 0.0072 * dt * (this.pollen < 2500 ? 1.5 : this.pollen > 6500 ? 0.1 : 0.8);
    A.eat += this.pop * (0.0014 + 0.0054 * cold) * dt;
    const lay =
      this.queenless > 0
        ? 0
        : 1.3 *
          curve(LAY, s) *
          clamp(this.pop / 1200, 0.3, 1.2) *
          clamp(food / 5000, 0.1, 1) *
          (this.temp > 38 || this.temp < 30 ? 0.3 : 1);
    A.lay += lay * dt;
    if (A.nectar >= 4) {
      const q = Math.floor(A.nectar);
      A.nectar -= q;
      this.put(Cell.nectar, q);
    }
    if (A.pollen >= 3) {
      const q = Math.floor(A.pollen);
      A.pollen -= q;
      this.put(Cell.pollen, q);
    }
    let starve = 0;
    if (A.eat >= 2) {
      const q = Math.floor(A.eat);
      A.eat -= q;
      if (this.eat(q) < q * 0.5) starve = 1;
    }
    while (A.lay >= 1) {
      A.lay--;
      const i = this.pick(Cell.clean, 12, (c) => (this.zone[c]! < 0.92 ? -this.zone[c]! : -1e9));
      if (i >= 0) this.set(i, Cell.egg, 0);
    }
    if (this.count[Cell.clean]! < built * 0.16 && food > 9000 && v.air > 14 && this.count[Cell.none]! > 0)
      A.build += dt * clamp(this.pop / 3000) * 0.5;
    if (A.build >= 1) {
      A.build--;
      const i = this.pick(Cell.none, 30, (c) =>
        this.frontier(c) ? cRow(c) * 0.02 + (cSide(c) === 2 || cSide(c) === 3 ? 1 : 0) + R.next() : -1e9,
      );
      if (i >= 0) {
        this.eat(3);
        this.set(i, Cell.clean, 0);
      }
    }
    // nüfus
    const mort = curve(MORT, s) * (1 + chill * 5 + hot * 2);
    this.pop = Math.max(0, this.pop - this.pop * (mort + (starve ? 0.006 : 0)) * dt);
    // ısı: yazın su ve yelpaze, kışın salkım
    this.cool = Math.max(0, this.cool - dt * 0.02);
    this.heatWork = Math.max(0, this.heatWork - dt * 0.12);
    const target =
      34.6 +
      Math.max(0, v.air - 29) * 0.42 -
      Math.min(this.cool, 3) * 0.9 -
      (v.air < 14
        ? Math.max(0, clamp((1100 - this.pop) / 1100) * 9 + (food < 60 ? 12 : 0) - Math.min(4, this.heatWork))
        : 0);
    this.temp += (Math.max(target, v.air + 4) - this.temp) * (1 - Math.exp(-dt / 40));
    this.gate = Math.max(0, this.gate - dt / 5400);
    if (this.queenless > 0) {
      this.queenless = Math.max(0, this.queenless - dt);
      if (this.queenless === 0) this.onEvent('newqueen');
    }
    // oğul verme: kalabalık ve dolu koloni ilkbaharda bölünür (büyümenin doğal tavanı)
    const yr = Math.floor(this.T / 14400);
    if (this.pop > 5200 && s > 0.45 && s < 1.6 && this.swarmed !== yr && this.count[Cell.clean]! < built * 0.12) {
      this.swarmed = yr;
      this.pop *= 0.55;
      this.eat(Math.min(6000, food * 0.25));
      this.generation++;
      this.onEvent('swarm');
    }
    if (this.pop < 150) {
      this.onEvent('collapse');
      this.generation++;
      this.found();
    }
  }
  /** Görünen düzey yalnız basamak değişince yayılır; gerçek düzey ayrıca tutulur. */
  private setQuiet(i: number, t: number, q: number, vis: number) {
    const o = this.cells[i]!;
    const n = cPack(t, q);
    if (o === n) return;
    this.sum[t]! += q - (o >> 4);
    this.cells[i] = n;
    if (vis !== o >> 4) this.dirtySet.add(i);
  }

  // ---- elle çalışma ----
  feed(i: number): boolean {
    if (this.type(i) !== Cell.larva || this.level(i) > 11) return false;
    this.set(i, Cell.larva, 15, false);
    this.care[i] = Math.min(12, this.care[i]! + 1);
    return true;
  }
  clean(i: number) {
    if (this.type(i) !== Cell.dirty) return false;
    this.set(i, Cell.clean, 0);
    return true;
  }
  /** Örmeyi `k` düzey ilerletir; bittiğinde true. */
  build(i: number, k: number) {
    if (!this.frontier(i)) return false;
    const l = this.level(i) + k;
    if (l >= 15) {
      this.set(i, Cell.clean, 0);
      return true;
    }
    this.set(i, Cell.none, l, false);
    return false;
  }
  /** Hücreye düzey ekler; konan miktarı döndürür. */
  store(i: number, t: number, units: number) {
    const c = this.type(i);
    if (c !== Cell.clean && c !== t && !(t === Cell.nectar && c === Cell.honey && this.level(i) < 15)) return 0;
    const to = c === Cell.honey ? Cell.honey : t;
    const l = c === Cell.clean ? 0 : this.level(i);
    const q = Math.min(units, 15 - l);
    if (q <= 0) return 0;
    this.set(i, to, l + q);
    return q;
  }
  draw(i: number, units: number) {
    const t = this.type(i);
    const q = Math.min(units, this.level(i));
    if (q <= 0) return 0;
    if (this.level(i) - q <= 0) this.set(i, Cell.clean, 0);
    else this.set(i, t, this.level(i) - q, false);
    return q;
  }
  ripen(i: number) {
    if (this.type(i) !== Cell.nectar) return false;
    const l = this.level(i);
    this.made.honey += l;
    this.set(i, Cell.honey, l);
    return true;
  }
  /** Fiziksel bir arının ölümü sanal nüfusa da yansır. */
  lose(k: number) {
    this.pop = Math.max(0, this.pop - k);
  }

  // ---- ağ ve kayıt ----
  all(): Uint8Array {
    return this.w.reset().u8(Msg.comb).bytes(rle(this.cells)).done();
  }
  delta(): Uint8Array | null {
    if (!this.dirtySet.size) return null;
    const w = this.w.reset().u8(Msg.combDelta);
    let n = 0;
    for (const i of this.dirtySet) {
      w.u16(i).u8(this.cells[i]!);
      this.dirtySet.delete(i);
      if (++n >= 700) break;
    }
    return w.done();
  }
  /** Oyuncuya gösterilen özet. */
  summary() {
    return {
      pop: Math.round(this.pop),
      honey: Math.round(this.honey),
      nectar: Math.round(this.nectar),
      pollen: Math.round(this.pollen),
      brood: this.brood,
      larva: this.count[Cell.larva]!,
      dirty: this.count[Cell.dirty]!,
      clean: this.count[Cell.clean]!,
      built: this.built,
      temp: +this.temp.toFixed(1),
      gate: +this.gate.toFixed(2),
      gen: this.generation,
      queen: this.queenless > 0 ? 0 : 1,
    };
  }
  save() {
    return {
      cells: Buffer.from(rle(this.cells)).toString('base64'),
      ages: Buffer.from(
        new Uint8Array(
          Uint16Array.from(this.since, (t) => Math.min(65535, Math.max(0, Math.round((this.T - t) * 10)))).buffer,
        ),
      ).toString('base64'),
      T: this.T,
      pop: this.pop,
      temp: this.temp,
      gate: this.gate,
      gen: this.generation,
      queenless: this.queenless,
      swarmed: this.swarmed,
      made: this.made,
    };
  }
  load(o: any) {
    const c = unrle(new Uint8Array(Buffer.from(o.cells, 'base64')), CELLS);
    const ab = Buffer.from(o.ages, 'base64');
    const a = new Uint16Array(ab.buffer.slice(ab.byteOffset, ab.byteOffset + ab.length));
    this.T = o.T;
    this.count.fill(0);
    this.sum.fill(0);
    for (let i = 0; i < CELLS; i++) {
      const t = c[i]! & 15;
      this.cells[i] = c[i]!;
      this.sum[t]! += c[i]! >> 4;
      this.pos[i] = this.count[t]!;
      this.lists[t]![this.count[t]!++] = i;
      this.since[i] = o.T - (a[i] ?? 0) / 10;
      this.dirtySet.add(i);
    }
    this.pop = o.pop;
    this.temp = o.temp;
    this.gate = o.gate;
    this.generation = o.gen;
    this.queenless = o.queenless;
    this.swarmed = o.swarmed;
    this.made = o.made;
  }
}
void cLevel;
void cType;
