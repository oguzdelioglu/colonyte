// Nectar and pollen of the flowers: visits empty them, time refills them. The clients only get noticeable changes.
import { encodeRuns, Msg, Writer } from '../shared/protocol.ts';
import { bloomAt } from '../shared/seasons.ts';
import { FLOWERS, type World } from '../shared/world.ts';

/** Every flower is refilled once in this many ticks. */
const ROUND_TICKS = 30;
/** Refill factor in the zone with a nectar flow. */
const FLOW_FACTOR = 7;
/** Below this share of open blossoms a species gives nothing. */
const MIN_BLOOM = 0.05;
/** Most flowers in one network message. */
const DELTA_FLOWERS = 400;
/** Smallest change of the sent value (0..15) that is worth a message. */
const NOTICEABLE_CHANGE = 3;

/** 0..1 as four bits; 0 and 15 mean really empty and really full. */
function toNibble(amount: number): number {
  if (amount <= 0.02) return 0;
  if (amount >= 0.98) return 15;
  return Math.max(1, Math.min(14, Math.round(amount * 15)));
}

export class Flora {
  /** Fill level of each flower, 0..1. */
  nectar: Float32Array;
  pollen: Float32Array;
  world: World;
  /** Share of open blossoms by species, 0..1. */
  bloom: number[] = FLOWERS.map(() => 0);
  /** Zone with a nectar flow; -1 = none. */
  boost = -1;
  /** What the clients know: nectar in the lower four bits, pollen in the upper ones. */
  private sent: Uint8Array;
  private changed = new Set<number>();
  /** The next flower to refill. */
  private nextFlower = 0;
  private writer = new Writer(4096);

  constructor(world: World) {
    this.world = world;
    const count = world.flowers.length;
    this.nectar = new Float32Array(count).fill(1);
    this.pollen = new Float32Array(count).fill(1);
    this.sent = new Uint8Array(count).fill(255);
  }

  private packed(id: number) {
    return toNibble(this.nectar[id]!) | (toNibble(this.pollen[id]!) << 4);
  }

  /** Remembers the flower for the next message if the players would notice the difference. */
  private noteChange(id: number) {
    const now = this.packed(id);
    const known = this.sent[id]!;
    const change = Math.max(Math.abs((now & 15) - (known & 15)), Math.abs((now >> 4) - (known >> 4)));
    const isEmptyOrFull = now === 255 || (now & 15) === 0 || now >> 4 === 0;
    if (change >= NOTICEABLE_CHANGE || (change > 0 && isEmptyOrFull)) this.changed.add(id);
  }

  /** Refills 1/30 of the flowers in every tick. night: 0..1, rain: 0..1. */
  step(season: number, night: number, rain: number) {
    if (this.nextFlower === 0) this.bloom = FLOWERS.map((species) => bloomAt(species.bloom, season));
    const count = this.world.flowers.length;
    const rate = (1 - 0.65 * night) * (1 - 0.5 * rain);
    const end = Math.min(count, this.nextFlower + Math.ceil(count / ROUND_TICKS));
    for (let id = this.nextFlower; id < end; id++) {
      this.refill(id, rate);
      this.noteChange(id);
    }
    this.nextFlower = end >= count ? 0 : end;
  }

  private refill(id: number, rate: number) {
    const { species, zone } = this.world.flowers[id]!;
    const bloom = this.bloom[species]!;
    if (bloom < MIN_BLOOM) {
      this.nectar[id] = 0;
      this.pollen[id] = 0;
      return;
    }
    const amount = (rate * bloom * (zone === this.boost ? FLOW_FACTOR : 1)) / FLOWERS[species]!.refill;
    this.nectar[id] = Math.min(bloom, this.nectar[id]! + amount);
    this.pollen[id] = Math.min(bloom, this.pollen[id]! + amount * 0.8);
  }

  /** Gives the flower all that it can hold in this season. */
  fill(id: number) {
    const bloom = this.bloom[this.world.flowers[id]!.species]!;
    this.nectar[id] = bloom;
    this.pollen[id] = bloom;
    this.noteChange(id);
  }

  /** Takes at most `want` units of nectar; returns the amount (a full flower holds the value of its species). */
  sip(id: number, want: number) {
    return this.harvest(this.nectar, FLOWERS[this.world.flowers[id]!.species]!.nectar, id, want);
  }

  /** The same for pollen. */
  gather(id: number, want: number) {
    return this.harvest(this.pollen, FLOWERS[this.world.flowers[id]!.species]!.pollen, id, want);
  }

  private harvest(store: Float32Array, capacity: number, id: number, want: number) {
    if (!capacity) return 0;
    const harvested = Math.min(want, store[id]! * capacity);
    store[id]! -= harvested / capacity;
    this.noteChange(id);
    return harvested;
  }

  // ---- network ----
  all(): Uint8Array {
    const count = this.sent.length;
    const flowers = new Uint8Array(count);
    for (let id = 0; id < count; id++) flowers[id] = this.packed(id);
    return this.writer.reset().u8(Msg.flowers).u16(count).bytes(encodeRuns(flowers)).done();
  }

  /** The changes since the last call, as many as fit into one message; null if there are none. */
  delta(): Uint8Array | null {
    if (!this.changed.size) return null;
    const message = this.writer.reset().u8(Msg.flowerDelta);
    let written = 0;
    for (const id of this.changed) {
      const packed = this.packed(id);
      this.sent[id] = packed;
      message.u16(id).u8(packed);
      this.changed.delete(id);
      written++;
      if (written >= DELTA_FLOWERS) break;
    }
    return message.done();
  }
}
