// The solid body of a sunflower and its picture: in every season a bee must stand on what the player sees.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Part } from '../../client/src/world/flower-mesh/builder.ts';
import { flowerMesh } from '../../client/src/world/flower-mesh.ts';
import { bloomAt } from '../../shared/seasons.ts';
import { closedShare, PETAL_CLOSED_ANGLE, witheredShare } from '../../shared/world/flowers.ts';
import { PETAL_HINGE, STEM_DEPTH } from '../../shared/world/sunflower.ts';
import { FLOWERS, Hit, Species, Surface, World } from '../../shared/world.ts';

const world = new World();
const spec = FLOWERS[Species.sunflower]!;
const sunflowers = world.flowers.filter((flower) => flower.species === Species.sunflower);
const { pos, parameters } = flowerMesh(Species.sunflower, 0);
const hit = new Hit();

type Flower = (typeof world.flowers)[number];

/** Places of the drawn points in still air, as the vertex shader calculates them. */
function* drawnPoints(flower: Flower, bloom: number) {
  const { x, y, z, nx, ny, nz, rootX, rootY, rootZ, seed } = flower;
  const turn = seed * Math.PI * 2;
  // X = normal × (cos, 0.2, sin), Z = X × normal
  const [ax, ay, az] = [Math.cos(turn), 0.2, Math.sin(turn)];
  let [ux, uy, uz] = [ny * az - nz * ay, nz * ax - nx * az, nx * ay - ny * ax];
  const length = Math.hypot(ux, uy, uz);
  ux /= length;
  uy /= length;
  uz /= length;
  const [wx, wy, wz] = [uy * nz - uz * ny, uz * nx - ux * nz, ux * ny - uy * nx];
  const height = y - rootY;
  const withered = witheredShare(bloom);
  const headY = y - withered * height * 0.12;
  const radius = flower.radius * (1 - withered * 0.58);
  const [endX, endY, endZ] = [nx, ny, nz].map((n, i) => [x, headY, z][i]! - n * radius * STEM_DEPTH) as [
    number,
    number,
    number,
  ];
  const [cos, sin] = [Math.cos(seed * 17), Math.sin(seed * 17)];
  const angle = closedShare(bloom) * PETAL_CLOSED_ANGLE;
  for (let i = 0; i < pos.length / 3; i++) {
    let [px, py, pz] = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
    const part = Math.round(parameters[i * 4 + 3]!);
    if (part === Part.stem) continue;
    if (part === Part.leaf) {
      const t = parameters[i * 4 + 2]!;
      yield {
        part,
        x: rootX + (endX - rootX) * t + (cos * px - sin * pz) * height,
        y: rootY + (endY - rootY) * t + py * height,
        z: rootZ + (endZ - rootZ) * t + (sin * px + cos * pz) * height,
      };
      continue;
    }
    if (part === Part.petal) {
      const fromAxis = Math.hypot(px, pz);
      const beyond = Math.max(fromAxis - PETAL_HINGE, 0);
      const r = Math.min(fromAxis, PETAL_HINGE) + beyond * Math.cos(angle) - py * Math.sin(angle) * 0.4;
      px *= r / fromAxis;
      pz *= r / fromAxis;
      py = beyond * Math.sin(angle) + py * Math.cos(angle);
    }
    yield {
      part,
      x: x + (ux * px + nx * py + wx * pz) * radius,
      y: headY + (uy * px + ny * py + wy * pz) * radius,
      z: z + (uz * px + nz * py + wz * pz) * radius,
    };
  }
}

const SEASONS = { spring: 0.5, opening: 1.21, 'half open': 1.25, bloom: 1.8, fading: 2.47, autumn: 2.8, winter: 3.4 };

for (const [name, season] of Object.entries(SEASONS))
  test(`A sunflower is solid where it is drawn: ${name}`, () => {
    world.setSeason(season);
    const bloom = bloomAt(spec.bloom, season);
    for (const flower of sunflowers.slice(0, 4)) {
      const parts: Record<number, { sum: number; count: number; outside: number }> = {};
      for (const point of drawnPoints(flower, bloom)) {
        world.nearest(point.x, point.y, point.z, hit);
        parts[point.part] ??= { sum: 0, count: 0, outside: 0 };
        const part = parts[point.part]!;
        part.sum += Math.abs(hit.d);
        part.count++;
        part.outside = Math.max(part.outside, hit.d);
      }
      for (const [part, { sum, count, outside }] of Object.entries(parts)) {
        const mean = sum / count;
        assert.ok(mean < 0.5, `part ${part}: on average ${mean.toFixed(2)} cm beside the surface`);
        // the tips of the petals curl, and the leaves have teeth
        const limit = { [Part.petal]: 1.5, [Part.leaf]: 1.35 }[Number(part)] ?? 0.8;
        assert.ok(outside < limit, `part ${part}: reaches ${outside.toFixed(2)} cm out of the solid body`);
      }
    }
  });

test('A bee cannot fly through the head of a sunflower in any season', () => {
  for (const season of Object.values(SEASONS)) {
    world.setSeason(season);
    const withered = witheredShare(bloomAt(spec.bloom, season));
    for (const flower of sunflowers) {
      const { x, z, nx, ny, nz, y, rootY } = flower;
      const headY = y - withered * 0.12 * (y - rootY);
      const radius = flower.radius * (1 - withered * 0.58);
      const start = radius + 4;
      const free = world.march(x + nx * start, headY + ny * start, z + nz * start, -nx, -ny, -nz, start * 2, 0.2, hit);
      assert.ok(Math.abs(free - (start - radius * 0.045)) < 0.6, `season ${season}: stopped after ${free}`);
    }
  }
});

test('Only a sunflower in bloom counts as a flower', () => {
  const heads = () => world.prims.filter((prim) => prim.tag === Surface.flower && !prim.off).map((prim) => prim.ref);
  world.setSeason(3.4);
  assert.ok(!heads().some((id) => world.flowers[id]!.species === Species.sunflower));
  world.setSeason(1.8);
  const open = new Set(heads());
  assert.ok(sunflowers.every((flower) => open.has(flower.id)));
});

test('The thick stem of a sunflower hardly moves in the wind', () => {
  assert.ok(spec.sway * spec.heightRange[1] * 0.03 < 0.5);
});
