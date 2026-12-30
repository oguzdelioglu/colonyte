// The caterpillar: crawls about slowly around its home and harms nobody.
import type { Wild } from '../wild.ts';
import type { Beast } from './beast.ts';
import { crawl, standStill } from './movement.ts';

export function crawlLikeGrub(wild: Wild, beast: Beast, dt: number) {
  const { world, rng } = wild.game;
  const { animal } = beast;
  if (beast.stateTimeLeft <= 0) {
    beast.stateTimeLeft = rng.range(4, 14);
    if (rng.chance(0.4)) {
      beast.state = 'rest';
      standStill(animal.body);
    } else {
      beast.state = 'go';
      beast.goalX = beast.homeX + rng.range(-3, 3);
      beast.goalZ = beast.homeZ + rng.range(-3, 3);
      beast.goalY = animal.body.y;
    }
  }
  if (beast.state !== 'go') return;
  const speed = beast.spec.speed * (beast.angerLeft > 0 ? 2.5 : 1);
  if (crawl(world, animal, beast.goalX, animal.body.y, beast.goalZ, speed, dt) < 0.4) beast.state = 'rest';
}
