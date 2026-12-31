// What a place offers: shelter from the rain, and the temperature at home.
import { clamp, lerp } from '../../shared/rng.ts';
import { HIVE, NEST } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Radius of the crowns that keep the rain off, in cm. */
const PINE_CROWN = 70;
const LEAFY_CROWN = 120;
const HIVE_TREE_CROWN = 190;
const NEST_TEMPERATURE = 30;
/** Below this outside temperature the bees form a cluster, °C. */
const CLUSTER_BELOW = 12;

/** How deep a being is in the home of its own kind, 0..1: a hornet in the hive is not at home. */
export function depthAtHome({ world }: Game, { body, isHornet }: Entity): number {
  return isHornet ? world.inNest(body.x, body.y, body.z) : world.inHive(body.x, body.y, body.z);
}

/** Whether the crown of a tree keeps the rain off. */
export function isUnderTree({ world }: Game, x: number, y: number, z: number): boolean {
  for (const tree of world.trees) {
    const radius = tree.pine ? PINE_CROWN : LEAFY_CROWN;
    if ((tree.x - x) ** 2 + (tree.z - z) ** 2 < radius ** 2 && y < tree.y + tree.h * 0.5) return true;
  }
  const dx = x - HIVE.x;
  const dz = z - HIVE.z;
  return dx * dx + dz * dz < HIVE_TREE_CROWN * HIVE_TREE_CROWN;
}

/** Temperature in the hive or the nest. The winter cluster is warm in the middle and cold at its edge. */
export function temperatureAtHome({ colony, sky, world }: Game, entity: Entity): number {
  const { body } = entity;
  const hiveTemperature = colony.temp - 1;
  if (entity.isHornet) {
    const isInNest = entity.inside > 0.5 && Math.abs(body.x - NEST.x) < 90;
    return isInNest ? NEST_TEMPERATURE : hiveTemperature;
  }
  const clustering = clamp((CLUSTER_BELOW - sky.temp) / 10);
  if (clustering <= 0) return hiveTemperature;
  const distance = Math.hypot(body.x - HIVE.x, body.y - world.hiveY - 8, body.z - HIVE.z);
  const inCluster = Math.max(sky.temp + 7, hiveTemperature - Math.max(0, distance - 5) * 1.15);
  return lerp(hiveTemperature, inCluster, clustering);
}
