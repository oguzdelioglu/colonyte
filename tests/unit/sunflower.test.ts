// The solid body of a sunflower and its picture: a bee must stand on what the player sees.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Part } from '../../client/src/world/flower-mesh/builder.ts';
import { flowerMesh } from '../../client/src/world/flower-mesh.ts';
import { stemEnd } from '../../shared/world/sunflower.ts';
import { FLOWERS, Hit, Species, World } from '../../shared/world.ts';

const world = new World();
const { pos, parameters } = flowerMesh(Species.sunflower, 0);
const hit = new Hit();

/** Places of the drawn points in still air, as the vertex shader calculates them. */
function* drawnPoints(flower: (typeof world.flowers)[number]) {
  const { x, y, z, nx, ny, nz, radius, rootX, rootY, rootZ, seed } = flower;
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
  const [endX, endY, endZ] = stemEnd(flower);
  const [cos, sin] = [Math.cos(seed * 17), Math.sin(seed * 17)];
  for (let i = 0; i < pos.length / 3; i++) {
    const [px, py, pz] = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
    const part = Math.round(parameters[i * 4 + 3]!);
    if (part >= 3) {
      const t = parameters[i * 4 + 2]!;
      const cx = rootX + (endX - rootX) * t;
      const cy = rootY + (endY - rootY) * t;
      const cz = rootZ + (endZ - rootZ) * t;
      if (part === Part.stem) continue;
      yield {
        part,
        x: cx + (cos * px - sin * pz) * height,
        y: cy + py * height,
        z: cz + (sin * px + cos * pz) * height,
      };
    } else
      yield {
        part,
        x: x + (ux * px + nx * py + wx * pz) * radius,
        y: y + (uy * px + ny * py + wy * pz) * radius,
        z: z + (uz * px + nz * py + wz * pz) * radius,
      };
  }
}

test('The head and the leaves of a sunflower are solid where they are drawn', () => {
  world.setSeason(1.8);
  const flowers = world.flowers.filter((flower) => flower.species === Species.sunflower).slice(0, 3);
  assert.equal(flowers.length, 3);
  for (const flower of flowers) {
    const worst: Record<number, number> = {};
    const sum: Record<number, [number, number]> = {};
    for (const point of drawnPoints(flower)) {
      world.nearest(point.x, point.y, point.z, hit);
      const error = Math.abs(hit.d);
      worst[point.part] = Math.max(worst[point.part] ?? 0, error);
      const [total, count] = sum[point.part] ?? [0, 0];
      sum[point.part] = [total + error, count + 1];
    }
    for (const [part, [total, count]] of Object.entries(sum)) {
      const mean = total / count;
      assert.ok(mean < 0.75, `part ${part}: on average ${mean.toFixed(2)} cm beside the surface`);
      assert.ok(
        worst[Number(part)]! < 3,
        `part ${part}: up to ${worst[Number(part)]!.toFixed(2)} cm beside the surface`,
      );
    }
  }
});

test('The thick stem of a sunflower hardly moves in the wind', () => {
  const { sway, heightRange } = FLOWERS[Species.sunflower]!;
  assert.ok(sway * heightRange[1] * 0.03 < 0.5);
});

test('The leaves of a sunflower are gone when it has withered', () => {
  world.setSeason(3.5);
  assert.ok(world.prims.filter((prim) => prim.flower !== undefined).every((prim) => prim.off));
  world.setSeason(1.8);
  assert.ok(world.prims.filter((prim) => prim.flower !== undefined).every((prim) => !prim.off));
});
