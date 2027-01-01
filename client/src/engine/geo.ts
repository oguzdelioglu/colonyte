// Geometry of the generated bodies: triangle mesh, sphere and limb tube.
import { Curve } from './curve.ts';
import { lerp, smooth, TAU, V3 } from './math.ts';

export { Curve } from './curve.ts';
export { fbm, latticeNoise, noise } from './noise.ts';

/** Multiplies a vector by a 3x3 matrix (column by column), in place. */
const transformBy = (v: V3, m: number[]) =>
  v.set(
    m[0]! * v.x + m[3]! * v.y + m[6]! * v.z,
    m[1]! * v.x + m[4]! * v.y + m[7]! * v.z,
    m[2]! * v.x + m[5]! * v.y + m[8]! * v.z,
  );

/** Triangle mesh that is built and shaped on the processor. */
export class Geo {
  /** positions, xyz per vertex */
  positions: Float32Array;
  uv: Float32Array;
  /** vertex indexes, three per triangle */
  indices: number[];
  /** normals, xyz per vertex */
  normalData: Float32Array;
  /** linear colours, rgb per vertex */
  colors: Float32Array;
  /** Vertices per row of a closed surface, in which the last one lies on the first one; 0 for an open surface. */
  private readonly rowLength: number;

  /** Without `n` the normals are calculated from the triangles. */
  constructor(
    p: ArrayLike<number>,
    uv: ArrayLike<number> | null,
    ix: number[],
    n: ArrayLike<number> | null,
    rowLength = 0,
  ) {
    this.rowLength = rowLength;
    this.positions = new Float32Array(p);
    this.uv = uv ? new Float32Array(uv) : new Float32Array((p.length / 3) * 2);
    this.indices = ix;
    this.colors = new Float32Array(p.length).fill(1);
    this.normalData = n ? new Float32Array(n) : new Float32Array(p.length);
    if (!n) this.normals();
  }

  /** Number of vertices. */
  get count() {
    return this.positions.length / 3;
  }

  /** Calculates smooth normals: every triangle counts by its area. */
  normals() {
    const { positions, indices } = this;
    const n = new Float32Array(positions.length);
    this.normalData = n;
    const a = new V3();
    const b = new V3();
    const c = new V3();
    const v = new V3();
    for (let i = 0; i < indices.length; i += 3) {
      const ia = indices[i]!;
      const ib = indices[i + 1]!;
      const ic = indices[i + 2]!;
      a.from(positions, ia);
      b.from(positions, ib);
      c.from(positions, ic).sub(b);
      a.sub(b);
      c.cross(a);
      v.from(n, ia).add(c).to(n, ia);
      v.from(n, ib).add(c).to(n, ib);
      v.from(n, ic).add(c).to(n, ic);
    }
    this.closeSeam(n);
    for (let i = 0; i < this.count; i++) v.from(n, i).normalize().to(n, i);
    return this;
  }

  /** Where the two edges of a closed surface meet, the triangles of both sides count. Otherwise one sees an edge there. */
  private closeSeam(n: Float32Array) {
    const { rowLength } = this;
    if (!rowLength) return;
    const sum = new V3();
    const other = new V3();
    for (let first = 0; first < this.count; first += rowLength) {
      const last = first + rowLength - 1;
      sum.from(n, first).add(other.from(n, last));
      sum.to(n, first);
      sum.to(n, last);
    }
  }

  /** Applies a 3x3 matrix (column by column); normals are turned by its cofactors. */
  transform(m: number[]) {
    const [a, b, c, d, e, f, g, h, k] = m as [number, number, number, number, number, number, number, number, number];
    const cofactors = [
      e * k - f * h,
      f * g - d * k,
      d * h - e * g,
      c * h - b * k,
      a * k - c * g,
      b * g - a * h,
      b * f - c * e,
      c * d - a * f,
      a * e - b * d,
    ];
    const v = new V3();
    for (let i = 0; i < this.count; i++) {
      transformBy(v.from(this.positions, i), m).to(this.positions, i);
      transformBy(v.from(this.normalData, i), cofactors).normalize().to(this.normalData, i);
    }
    return this;
  }

  scale(x: number, y: number, z: number) {
    return this.transform([x, 0, 0, 0, y, 0, 0, 0, z]);
  }

  rotateX(angle: number) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return this.transform([1, 0, 0, 0, c, s, 0, -s, c]);
  }

  rotateY(angle: number) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return this.transform([c, 0, -s, 0, 1, 0, s, 0, c]);
  }

  rotateZ(angle: number) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return this.transform([c, s, 0, -s, c, 0, 0, 0, 1]);
  }

  translate(x: number, y: number, z: number) {
    const p = this.positions;
    for (let i = 0; i < p.length; i += 3) {
      p[i]! += x;
      p[i + 1]! += y;
      p[i + 2]! += z;
    }
    return this;
  }

  /** Turns the +x axis to the unit vector `direction`. */
  aim(direction: V3) {
    // quaternion from +x to the direction; its x part is zero
    let y = -direction.z;
    let z = direction.y;
    let w = direction.x + 1;
    const scale = 1 / Math.hypot(y, z, w);
    y *= scale;
    z *= scale;
    w *= scale;
    return this.transform([
      1 - 2 * (y * y + z * z),
      2 * w * z,
      -2 * w * y,
      -2 * w * z,
      1 - 2 * z * z,
      2 * y * z,
      2 * w * y,
      2 * y * z,
      1 - 2 * y * y,
    ]);
  }

  /** Lets `move` change every vertex and calculates the normals again. */
  displace(move: (v: V3, i: number) => void) {
    const v = new V3();
    for (let i = 0; i < this.count; i++) {
      move(v.from(this.positions, i), i);
      v.to(this.positions, i);
    }
    return this.normals();
  }

  /** Turns the triangles inside out. */
  flip() {
    const ix = this.indices;
    for (let i = 0; i < ix.length; i += 3) {
      const first = ix[i]!;
      ix[i] = ix[i + 1]!;
      ix[i + 1] = first;
    }
    return this;
  }
}

/** Shift of the texture at the poles, where all vertices of a row meet in one point. */
function poleOffset(row: number, columns: number, rows: number): number {
  if (row === 0) return 0.5 / columns;
  return row === rows ? -0.5 / columns : 0;
}

export function sphere(radius: number, columns: number, rows: number) {
  const p: number[] = [];
  const n: number[] = [];
  const uv: number[] = [];
  const ix: number[] = [];
  const vertex = new V3();
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const offset = poleOffset(row, columns, rows);
    for (let column = 0; column <= columns; column++) {
      const u = column / columns;
      vertex.set(
        -radius * Math.cos(u * TAU) * Math.sin(t * Math.PI),
        radius * Math.cos(t * Math.PI),
        radius * Math.sin(u * TAU) * Math.sin(t * Math.PI),
      );
      p.push(vertex.x, vertex.y, vertex.z);
      vertex.normalize();
      n.push(vertex.x, vertex.y, vertex.z);
      uv.push(u + offset, 1 - t);
    }
  }
  const rowLength = columns + 1;
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const a = row * rowLength + column + 1;
      const b = row * rowLength + column;
      const c = b + rowLength;
      const d = a + rowLength;
      if (row !== 0) ix.push(a, b, d);
      if (row !== rows - 1) ix.push(b, c, d);
    }
  return new Geo(p, uv, ix, n, rowLength);
}

/** Triangles of a tube of `rings` + 1 rings with `sides` + 1 vertices each. */
export function tubeIndex(rings: number, sides: number): number[] {
  const ix: number[] = [];
  for (let ring = 0; ring < rings; ring++)
    for (let side = 0; side < sides; side++) {
      const a = ring * (sides + 1) + side;
      const b = a + sides + 1;
      ix.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return ix;
}

/** Radius along a limb with closed ends, from its values at the root, in the middle and at the tip. */
export const bulge = (root: number, middle: number, tip: number) => (t: number) => {
  const cap = Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 7));
  const radius = t < 0.5 ? lerp(root, middle, smooth(0, 0.5, t)) : lerp(middle, tip, smooth(0.5, 1, t));
  return cap * radius + 0.0005;
};

/** Tube along a curve, with `seg` pieces and `sides` sides. `flat` < 1 presses it flat. Its normals always point outwards. */
export function limb(points: V3[], radius: (t: number) => number, seg = 60, sides = 18, flat = 1) {
  const curve = new Curve(points);
  const frames = curve.frames(seg);
  const p: number[] = [];
  const uv: number[] = [];
  for (let ring = 0; ring <= seg; ring++) {
    const t = ring / seg;
    const center = curve.pointAt(t);
    const r = radius(t);
    for (let side = 0; side <= sides; side++) {
      const angle = (side / sides) * Math.PI * 2;
      const vertex = center
        .clone()
        .addScaled(frames.normals[ring]!, Math.cos(angle) * r)
        .addScaled(frames.binormals[ring]!, Math.sin(angle) * r * flat);
      p.push(vertex.x, vertex.y, vertex.z);
      uv.push(t * 0.6, (side / sides) * 0.3);
    }
  }
  const tube = new Geo(p, uv, tubeIndex(seg, sides), null, sides + 1);
  // A vertex in the middle shows whether the triangles face outwards.
  const middleRing = Math.round(seg / 2);
  const probe = middleRing * (sides + 1);
  const normal = new V3().from(tube.normalData, probe);
  const outwards = new V3().from(tube.positions, probe).sub(curve.pointAt(middleRing / seg));
  if (normal.dot(outwards) < 0) tube.flip().normals();
  return tube;
}
