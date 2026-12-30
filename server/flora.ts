// Çiçeklerin nektar ve polen durumu: içildikçe boşalır, zamanla dolar. İstemciye yalnızca belirgin değişiklikler gider.

import { Msg, rle, Writer } from '../shared/protocol.ts';
import { bloomAt } from '../shared/seasons.ts';
import { FLOWERS, type World } from '../shared/world.ts';

export class Flora {
  nectar: Float32Array;
  pollen: Float32Array;
  private sent: Uint8Array;
  private dirty = new Set<number>();
  private at = 0;
  private w = new Writer(4096);
  world: World;
  bloom: number[] = FLOWERS.map(() => 0); /** nektar akını olan bölge */
  boost = -1;
  constructor(world: World) {
    this.world = world;
    const n = world.flowers.length;
    this.nectar = new Float32Array(n).fill(1);
    this.pollen = new Float32Array(n).fill(1);
    this.sent = new Uint8Array(n).fill(255);
  }
  private byte(id: number) {
    const q = (v: number) => (v <= 0.02 ? 0 : v >= 0.98 ? 15 : Math.max(1, Math.min(14, Math.round(v * 15))));
    return q(this.nectar[id]!) | (q(this.pollen[id]!) << 4);
  }
  private mark(id: number) {
    const a = this.byte(id);
    const b = this.sent[id]!;
    const d = Math.max(Math.abs((a & 15) - (b & 15)), Math.abs((a >> 4) - (b >> 4)));
    if (d >= 3 || (d > 0 && (a === 0 || a === 255 || (a & 15) === 0 || a >> 4 === 0))) this.dirty.add(id);
  }
  /** Her tikte çiçeklerin 1/30'u tazelenir. night: 0..1, rain: 0..1. */
  step(season: number, night: number, rain: number) {
    if (this.at === 0) this.bloom = FLOWERS.map((f) => bloomAt(f.bloom, season));
    const F = this.world.flowers;
    const n = F.length;
    const k = Math.ceil(n / 30);
    const rate = (1 - 0.65 * night) * (1 - 0.5 * rain);
    for (let i = 0; i < k && this.at < n; i++, this.at++) {
      const id = this.at;
      const sp = F[id]!.sp;
      const s = FLOWERS[sp]!;
      const b = this.bloom[sp]!;
      if (b < 0.05) {
        this.nectar[id] = this.pollen[id] = 0;
      } else {
        const q = (rate * b * (F[id]!.zone === this.boost ? 7 : 1)) / s.refill;
        this.nectar[id] = Math.min(b, this.nectar[id]! + q);
        this.pollen[id] = Math.min(b, this.pollen[id]! + q * 0.8);
      }
      this.mark(id);
    }
    if (this.at >= n) this.at = 0;
  }
  /** Çiçekteki özün en çok `want` birimini alır; alınanı döndürür (birim: çiçek türünün değeri). */
  sip(id: number, want: number) {
    const v = FLOWERS[this.world.flowers[id]!.sp]!.nectar;
    if (!v) return 0;
    const got = Math.min(want, this.nectar[id]! * v);
    this.nectar[id]! -= got / v;
    this.mark(id);
    return got;
  }
  gather(id: number, want: number) {
    const v = FLOWERS[this.world.flowers[id]!.sp]!.pollen;
    if (!v) return 0;
    const got = Math.min(want, this.pollen[id]! * v);
    this.pollen[id]! -= got / v;
    this.mark(id);
    return got;
  }
  all(): Uint8Array {
    const n = this.sent.length;
    const a = new Uint8Array(n);
    for (let i = 0; i < n; i++) a[i] = this.byte(i);
    return this.w.reset().u8(Msg.flowers).u16(n).bytes(rle(a)).done();
  }
  /** Birikmiş değişiklikler; yoksa null. */
  delta(): Uint8Array | null {
    if (!this.dirty.size) return null;
    const w = this.w.reset().u8(Msg.flowerDelta);
    let n = 0;
    for (const id of this.dirty) {
      const b = this.byte(id);
      this.sent[id] = b;
      w.u16(id).u8(b);
      this.dirty.delete(id);
      if (++n >= 400) break;
    }
    return w.done();
  }
}
