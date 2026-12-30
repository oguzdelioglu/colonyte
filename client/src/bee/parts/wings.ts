// Places where the wings are fixed to the thorax. The wings themselves are drawn from textures.
import type { Builder } from '../builder.ts';

type Root = readonly [x: number, y: number];

/** `z`: distance from the middle. Order: right hind, right front, left hind, left front. */
export function placeWings(B: Builder, hindRoot: Root, frontRoot: Root, z: number) {
  for (const side of [-1, 1])
    for (const hind of [true, false]) {
      const [x, y] = hind ? hindRoot : frontRoot;
      B.sk.wings.push({ pos: [x, y, side * z], hind, side });
    }
}
