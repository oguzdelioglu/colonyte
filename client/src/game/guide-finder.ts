// Finds the nearest suitable cell, flower or bee for the current task.

import { Mode } from '../../../shared/actions.ts';
import type { Body } from '../../../shared/move.ts';
import { CELLS_PER_SIDE, FLOWERS, NEST, type Resin, Surface, type World } from '../../../shared/world.ts';
import type { Net, Remote, Sample } from '../net/net.ts';

export type Vec3 = [number, number, number];

/** What to collect: `any` takes whatever the bee still has room for. */
export type Food = 'nectar' | 'pollen' | 'any';
export type SkipFlower = (id: number, species: number) => boolean;

/** A flower with fewer levels is not worth the way. */
const MIN_FLOWER_LEVEL = 5;
/** Flowers higher up are out of sight. */
const MAX_FLOWER_HEIGHT = 90;
/** The current target seems nearer than it is, so that the marker does not jump between two that are equally far. */
const KEEP_TARGET_FACTOR = 0.6;
const MARKER_HEIGHT = 0.6;
const FAR_AWAY = 1e9;

export const latestSample = (remote: Remote | undefined): Sample | undefined =>
  remote?.samples[remote.samples.length - 1];

/** Point just above the back of a bee or an animal. */
export const aboveBack = (place: Sample): Vec3 => [
  place.x + place.nx * MARKER_HEIGHT,
  place.y + place.ny * MARKER_HEIGHT,
  place.z + place.nz * MARKER_HEIGHT,
];

export class Finder {
  /** A full basket shows no pollen, a full crop no nectar. */
  hasRoomForNectar = true;
  hasRoomForPollen = true;
  /** Flower and bee of the current step. */
  currentFlower = -1;
  currentBee: number | undefined;
  private readonly world: World;
  private readonly net: Net;

  constructor(world: World, net: Net) {
    this.world = world;
    this.net = net;
  }

  /** The nearest cell with a value above 0; a higher value is worth a longer way. Returns -1 when there is none. */
  cell(body: Body, rate: (cell: number, id: number) => number): number {
    const { comb } = this.net;
    const isOnComb = body.tag === Surface.comb && body.mode !== Mode.fly;
    const currentSide = isOnComb ? body.ref * 2 + (body.nx > 0 ? 1 : 0) : -1;
    let best = -1;
    let lowestCost = FAR_AWAY;
    const place: number[] = [];
    for (let id = 0; id < comb.length; id++) {
      const value = rate(comb[id]!, id);
      if (value <= 0) continue;
      this.world.cell(id, place);
      const cost =
        Math.hypot(place[1]! - body.y, place[2]! - body.z) + sideCost(body, place, id, currentSide) - value * 3;
      if (cost < lowestCost) {
        lowestCost = cost;
        best = id;
      }
    }
    return best;
  }

  /** Point in front of a cell. */
  cellPoint(id: number): Vec3 | null {
    if (id < 0) return null;
    const place = this.world.cell(id);
    return [place[0]! + place[3]! * 0.7, place[1]!, place[2]!];
  }

  /** The nearest open flower with enough food. Returns -1 when there is none. */
  flower(body: Body, food: Food, skip: SkipFlower = () => false): number {
    let best = -1;
    let lowestCost = FAR_AWAY;
    for (const flower of this.world.flowers) {
      const level = this.flowerLevel(flower.id, flower.species, food);
      const isInReach = this.world.open[flower.species] && !(flower.y > MAX_FLOWER_HEIGHT);
      if (level < MIN_FLOWER_LEVEL || !isInReach || skip(flower.id, flower.species)) continue;
      const richness = food === 'any' ? 1 : 1.25 - 0.25 * Math.min(1.5, FLOWERS[flower.species]![food]);
      const cost =
        Math.hypot(flower.x - body.x, flower.y - body.y, flower.z - body.z) *
        richness *
        (flower.id === this.currentFlower ? KEEP_TARGET_FACTOR : 1);
      if (cost < lowestCost) {
        lowestCost = cost;
        best = flower.id;
      }
    }
    return best;
  }

  /** The nearest open flowers with at least `minNectar` levels of nectar: at most `count`, not further than `reach`. */
  fullFlowers(body: Body, reach: number, count: number, minNectar: number): number[] {
    const found: { id: number; distance: number }[] = [];
    for (const { id, species, x, y, z } of this.world.flowers) {
      if (!this.world.open[species] || this.flowerLevel(id, species, 'nectar') < minNectar) continue;
      const distance = Math.hypot(x - body.x, y - body.y, z - body.z);
      if (distance <= reach) found.push({ id, distance });
    }
    return found
      .sort((a, b) => a.distance - b.distance)
      .slice(0, count)
      .map(({ id }) => id);
  }

  /** Where a flower stands. */
  place(id: number): { x: number; z: number } {
    return this.world.flowers[id]!;
  }

  /** What a flower has left, in levels from 0 to 15. */
  levelsOf(id: number): { nectar: number; pollen: number } {
    const { species } = this.world.flowers[id]!;
    return { nectar: this.flowerLevel(id, species, 'nectar'), pollen: this.flowerLevel(id, species, 'pollen') };
  }

  private flowerLevel(id: number, species: number, food: Food): number {
    const { flowers } = this.net;
    const packed = flowers ? flowers[id]! : 255;
    const nectar = FLOWERS[species]!.nectar ? packed & 15 : 0;
    const pollen = FLOWERS[species]!.pollen ? packed >> 4 : 0;
    if (food === 'nectar') return nectar;
    if (food === 'pollen') return pollen;
    return Math.max(this.hasRoomForNectar ? nectar : 0, this.hasRoomForPollen ? pollen : 0);
  }

  /** The nearest suitable bee or animal that is alive. */
  entity(
    body: Body,
    isSuitable: (remote: Remote, id: number, place: Sample) => boolean,
  ): { id: number; point: Vec3 } | null {
    let nearest = FAR_AWAY;
    let found: { id: number; point: Vec3 } | null = null;
    for (const [id, remote] of this.net.remotes) {
      const place = latestSample(remote);
      if (!place || place.mode === Mode.dead || !isSuitable(remote, id, place)) continue;
      const distance =
        Math.hypot(place.x - body.x, place.y - body.y, place.z - body.z) *
        (id === this.currentBee ? KEEP_TARGET_FACTOR : 1);
      if (distance < nearest) {
        nearest = distance;
        found = { id, point: aboveBack(place) };
      }
    }
    return found;
  }

  resin(body: Body): Vec3 | null {
    let nearest = FAR_AWAY;
    let found: Vec3 | null = null;
    for (const resin of this.world.resins) {
      const distance = Math.hypot(resin.x - body.x, resin.y - body.y, resin.z - body.z);
      if (distance < nearest) {
        nearest = distance;
        found = resinPoint(resin);
      }
    }
    return found;
  }

  /** Mouth of the hornet nest. */
  nest(): Vec3 {
    const { x, z, ax, ay, az, half } = NEST;
    return [x + ax * half, this.world.nestY + ay * half, z + az * half];
  }
}

/** The way to another comb side. Walking bees have to go around, flying ones have to cross over. */
function sideCost(body: Body, place: number[], cell: number, currentSide: number): number {
  if (currentSide < 0) return Math.abs(place[0]! + place[3]! * 4 - body.x) * 0.8;
  return Math.floor(cell / CELLS_PER_SIDE) === currentSide ? 0 : 30;
}

export const resinPoint = (resin: Resin): Vec3 => [resin.x + resin.nx * 1.5, resin.y, resin.z + resin.nz * 1.5];
