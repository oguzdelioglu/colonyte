// The temperature of the brood nest: what heat and cold outside do to it, and how the bees hold against them.
import { clamp } from '../../shared/rng.ts';

/** What the colony feels of the world outside. */
export interface ColonyEnv {
  /** 0..4: spring, summer, autumn, winter. */
  season: number;
  /** 0..1 */
  night: number;
  /** 0..1 */
  rain: number;
  /** Temperature (°C). */
  air: number;
  /** 0..1: how much snow lies in the entrance. */
  snow?: number;
}

/** What the brood likes best (°C). */
export const NEST_TEMPERATURE = 34.6;

/** From this temperature outside on the hive heats up, by this share of every further degree. */
const SUMMER_HEAT_FROM = 29;
const SUMMER_HEAT_SHARE = 0.42;

/** Below this temperature outside the bees draw together into the winter cluster (°C). It bites fully so much below. */
const CLUSTER_BELOW = 14;
const COLD_SPAN = 20;
/** What a handful of bees loses in the hardest frost (°C), and the number of bees that lose only half of that. */
const GREATEST_LOSS = 9;
const HALVING_BEES = 2500;
/** Behind a wall of snow the air gets damp and cold (°C). */
const DAMP_LOSS = 1.5;
/** Whoever has nothing to eat cannot heat (°C). */
const HUNGRY_FOOD = 60;
const HUNGRY_LOSS = 12;

/** How much warmer the nest gets on a hot day (°C). */
export const summerHeat = (air: number) => Math.max(0, air - SUMMER_HEAT_FROM) * SUMMER_HEAT_SHARE;

/** How much the winter cluster loses to the cold (°C). Every cluster feels it, a large one the least. */
export function winterLoss({ air, snow = 0 }: ColonyEnv, bees: number, food: number): number {
  const chill = clamp((CLUSTER_BELOW - air) / COLD_SPAN);
  if (!chill) return 0;
  const frost = (chill * GREATEST_LOSS * HALVING_BEES) / (bees + HALVING_BEES);
  return frost + snow * DAMP_LOSS + (food < HUNGRY_FOOD ? HUNGRY_LOSS : 0);
}
