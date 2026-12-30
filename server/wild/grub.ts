// The caterpillar: crawls about slowly around its home and harms nobody.
import type { Wild } from '../wild.ts';
import type { Beast } from './beast.ts';
import { crawl, standStill } from './movement.ts';

export function crawlLikeGrub(wild: Wild, beast: Beast, dt: number) {
  const { world, rng } = wild.g;
  const { e: animal } = beast;
  if (beast.t <= 0) {
    beast.t = rng.range(4, 14);
    if (rng.chance(0.4)) {
      beast.st = 'rest';
      standStill(animal.body);
    } else {
      beast.st = 'go';
      beast.px = beast.hx + rng.range(-3, 3);
      beast.pz = beast.hz + rng.range(-3, 3);
      beast.py = animal.body.y;
    }
  }
  if (beast.st !== 'go') return;
  const speed = beast.s.speed * (beast.mad > 0 ? 2.5 : 1);
  if (crawl(world, animal, beast.px, animal.body.y, beast.pz, speed, dt) < 0.4) beast.st = 'rest';
}
