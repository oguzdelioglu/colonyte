// Basic shapes from which the solid things are put together.
import { clamp, lerp, smoothStep, TAU, valueNoise } from '../../../../shared/rng.ts';
import type { SolidBuilder, Vec3 } from './mesh-builder.ts';

/** How much darker a groove gets per unit of depth. */
export const GROOVE_SHADE = 0.45;

export const UP: Vec3 = [0, 1, 0];

interface Look {
  /** number in Mat */
  material: number;
  seed: number;
  tint?: number;
}

/** Direction of the wood grain in a box. */
export const Grain = { x: 0, y: 1, z: 2 } as const;

interface RoundedBox extends Look {
  center: Vec3;
  halfSize: Vec3;
  /** radius of the edges */
  round: number;
  yaw?: number;
  /** divisions of the flat part of every side */
  segments?: number;
  /** a value of Grain */
  grain?: number;
  /** seen from inside, like a room */
  isInward?: boolean;
  openness?: number;
  /** moves the surface outwards; the point is relative to the centre */
  relief?: (x: number, y: number, z: number) => number;
}

/** Pattern coordinates: first along the grain, then across it. */
function grainPattern(grain: number, x: number, y: number, z: number): Vec3 {
  if (grain === Grain.x) return [x, y + z * 0.7, z];
  return grain === Grain.y ? [y, x + z * 0.7, z] : [z, y + x * 0.7, x];
}

/** Positions of the grid lines along a side; the edges get two lines more. */
function boxGridLines(halfSize: number, round: number, segments: number): number[] {
  const lines = [-halfSize, -halfSize + round * 0.3, -halfSize + round];
  for (let i = 1; i < segments; i++) lines.push(lerp(-halfSize + round, halfSize - round, i / segments));
  lines.push(halfSize - round, halfSize - round * 0.3, halfSize);
  return lines;
}

export function addRoundedBox(builder: SolidBuilder, box: RoundedBox) {
  const { center, halfSize, round, yaw = 0, segments = 1, grain = Grain.x, isInward = false } = box;
  const { openness = 1, relief, material, seed, tint } = box;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const facing = isInward ? -1 : 1;

  const addSide = (axis: number, sign: number) => {
    const columnAxis = (axis + 1) % 3;
    const rowAxis = (axis + 2) % 3;
    const columnLines = boxGridLines(halfSize[columnAxis]!, round, segments);
    const rowLines = boxGridLines(halfSize[rowAxis]!, round, segments);
    const vertexAt = (column: number, row: number) => {
      const point: Vec3 = [0, 0, 0];
      point[axis] = sign * halfSize[axis]!;
      point[columnAxis] = columnLines[column]!;
      point[rowAxis] = rowLines[row]!;
      // the edges are round around a smaller box
      const inner = point.map((value, i) => clamp(value, -halfSize[i]! + round, halfSize[i]! - round));
      let nx = point[0] - inner[0]!;
      let ny = point[1] - inner[1]!;
      let nz = point[2] - inner[2]!;
      const length = Math.hypot(nx, ny, nz) || 1;
      nx /= length;
      ny /= length;
      nz /= length;
      const distance = round + (relief ? relief(point[0], point[1], point[2]) : 0);
      const x = inner[0]! + nx * distance;
      const y = inner[1]! + ny * distance;
      const z = inner[2]! + nz * distance;
      return builder.addVertex({
        position: [center[0] + cos * x + sin * z, center[1] + y, center[2] - sin * x + cos * z],
        normal: [(cos * nx + sin * nz) * facing, ny * facing, (-sin * nx + cos * nz) * facing],
        openness,
        pattern: grainPattern(grain, x, y, z),
        material,
        seed,
        tint,
      });
    };
    const isPositive = sign > 0;
    builder.addGrid(columnLines.length - 1, rowLines.length - 1, vertexAt, isPositive !== isInward);
  };

  for (let axis = 0; axis < 3; axis++) {
    addSide(axis, -1);
    addSide(axis, 1);
  }
}

/** Outline of a turned body: [position along the axis, radius]. */
export type Profile = [number, number][];

interface Turned extends Look {
  origin: Vec3;
  axis: Vec3;
  profile: Profile;
  sides: number;
  /** depth of the grooves at an angle and a place of the profile */
  relief?: (angle: number, position: number, radius: number) => number;
  extra?: number;
  /** The pattern lies across the axis (like on a plate) instead of around it. */
  hasFlatPattern?: boolean;
}

/** Body that is turned around an axis. */
export function addTurnedBody(builder: SolidBuilder, body: Turned) {
  const { origin, axis, profile, sides, relief, hasFlatPattern, material, seed, tint, extra } = body;
  const helper: Vec3 = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = axis[1] * helper[2] - axis[2] * helper[1];
  const y = axis[2] * helper[0] - axis[0] * helper[2];
  const z = axis[0] * helper[1] - axis[1] * helper[0];
  const length = Math.hypot(x, y, z);
  const across: Vec3 = [x / length, y / length, z / length];
  const side: Vec3 = [
    axis[1] * across[2] - axis[2] * across[1],
    axis[2] * across[0] - axis[0] * across[2],
    axis[0] * across[1] - axis[1] * across[0],
  ];

  const vertexAt = (column: number, row: number) => {
    const angle = (column / sides) * TAU;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const outX = across[0] * cos + side[0] * sin;
    const outY = across[1] * cos + side[1] * sin;
    const outZ = across[2] * cos + side[2] * sin;
    const [position, profileRadius] = profile[row]!;
    const depth = relief ? relief(angle, position, profileRadius) : 0;
    const radius = profileRadius - depth;
    // slope of the profile
    const before = profile[Math.max(0, row - 1)]!;
    const after = profile[Math.min(profile.length - 1, row + 1)]!;
    const rise = after[0] - before[0];
    const widening = after[1] - before[1];
    const slopeLength = Math.hypot(rise, widening) || 1;
    const normalOut = rise / slopeLength;
    const normalAlong = -widening / slopeLength;
    return builder.addVertex({
      position: [
        origin[0] + axis[0] * position + outX * radius,
        origin[1] + axis[1] * position + outY * radius,
        origin[2] + axis[2] * position + outZ * radius,
      ],
      normal: [
        outX * normalOut + axis[0] * normalAlong,
        outY * normalOut + axis[1] * normalAlong,
        outZ * normalOut + axis[2] * normalAlong,
      ],
      openness: 1 - depth * GROOVE_SHADE,
      pattern: hasFlatPattern
        ? [outX * radius, outY * radius + axis[1] * position, outZ * radius]
        : [angle * Math.max(profileRadius, 1), position, radius],
      material,
      seed,
      tint,
      extra,
    });
  };
  builder.addGrid(sides, profile.length - 1, vertexAt, true);
}

interface Ellipsoid extends Look {
  center: Vec3;
  radii: Vec3;
  /** vertical radius of the lower half, if it is another one */
  lowerRadius?: number;
  yaw?: number;
  columns: number;
  rows: number;
  /** height of the bumps as a share of the radius */
  roughness?: number;
  /** height that the shader gets with the pattern, the centre without it */
  patternY?: number;
}

export function addEllipsoid(builder: SolidBuilder, body: Ellipsoid) {
  const { center, radii, yaw = 0, columns, rows, roughness = 0, material, seed, tint } = body;
  const { lowerRadius = radii[1], patternY = center[1] } = body;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const noiseSeed = Math.floor(seed * 9999);

  const bump = (column: number, height: number) => {
    // the last column lies on the first one
    const angle = ((column % columns) / columns) * TAU;
    const noise = valueNoise(Math.cos(angle) * 2 + 9, height * 2 + Math.sin(angle) * 2 + 9, noiseSeed);
    return roughness * (noise - 0.7);
  };
  const vertexAt = (column: number, row: number) => {
    const longitude = (column / columns) * TAU;
    const latitude = (row / rows) * Math.PI;
    const unitX = Math.cos(longitude) * Math.sin(latitude);
    const unitY = Math.cos(latitude);
    const unitZ = Math.sin(longitude) * Math.sin(latitude);
    const scale = 1 + (roughness ? bump(column, unitY) : 0);
    const radiusY = unitY < 0 ? lowerRadius : radii[1];
    const x = unitX * radii[0] * scale;
    const y = unitY * radiusY * scale;
    const z = unitZ * radii[2] * scale;
    const nx = unitX / radii[0];
    const ny = unitY / radiusY;
    const nz = unitZ / radii[2];
    return builder.addVertex({
      position: [center[0] + cos * x + sin * z, center[1] + y, center[2] - sin * x + cos * z],
      normal: [cos * nx + sin * nz, ny, -sin * nx + cos * nz],
      openness: 0.55 + 0.45 * smoothStep(-0.6, 0.4, unitY),
      pattern: [x, patternY, z],
      material,
      seed,
      tint,
    });
  };
  builder.addGrid(columns, rows, vertexAt, true);
}
