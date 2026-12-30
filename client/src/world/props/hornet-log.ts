import { NEST, type World } from '../../../../shared/world.ts';
import { barkRelief } from './bark.ts';
import type { MeshDetail } from './detail.ts';
import { Material } from './material.ts';
import { SolidBuilder, type Vec3 } from './mesh-builder.ts';
import { addTurnedBody, type Profile } from './shapes.ts';

/** The hollow log with the nest of the hornets, open at one end. */
export function buildHornetLog(world: World, detail: MeshDetail): SolidBuilder {
  const builder = new SolidBuilder();
  const origin: Vec3 = [NEST.x, world.nestY, NEST.z];
  const axis: Vec3 = [NEST.ax, NEST.ay, NEST.az];
  const halfLength = NEST.half;
  const { R: outerRadius, r: innerRadius } = NEST;

  const outside: Profile = [
    [-halfLength, 0.1],
    [-halfLength, outerRadius * 0.5],
    [-halfLength, outerRadius - 2],
    [-halfLength + 0.6, outerRadius - 0.5],
  ];
  for (let position = -halfLength + 2; position <= halfLength - 2; position += 3.5)
    outside.push([position, outerRadius]);
  outside.push([halfLength - 0.6, outerRadius - 0.5], [halfLength, outerRadius - 2], [halfLength, innerRadius]);
  const bark = barkRelief(23, 0.8, 0.55);
  addTurnedBody(builder, {
    origin,
    axis,
    profile: outside,
    sides: detail.sides(72),
    material: Material.log,
    seed: 0.4,
    // no bark on the cut ends
    relief: (angle, position, radius) => (radius < outerRadius ? 0 : bark(angle, position, radius)),
  });

  const inside: Profile = [[halfLength, innerRadius]];
  for (let position = halfLength - 2; position > -halfLength + 9; position -= 5) inside.push([position, innerRadius]);
  inside.push([-halfLength + 6.8, innerRadius - 1], [-halfLength + 6, innerRadius - 3], [-halfLength + 6, 0.1]);
  addTurnedBody(builder, { origin, axis, profile: inside, sides: detail.sides(44), material: Material.rot, seed: 0.2 });
  return builder;
}
