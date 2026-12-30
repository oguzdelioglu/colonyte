// Centripetal Catmull-Rom curve, sampled by arc length.
import { V3 } from './math.ts';

/** Number of straight pieces that measure the arc length. */
const LENGTH_SAMPLES = 200;
/** Points closer than this count as the same point. */
const MIN_KNOT_DISTANCE = 1e-4;
/** Half the parameter step of the numerical derivative. */
const TANGENT_STEP = 1e-4;

/** Distance between two knots of a centripetal curve: the square root of the distance in space. */
const knotDistance = (a: V3, b: V3) => {
  const x = a.x - b.x;
  const y = a.y - b.y;
  const z = a.z - b.z;
  return (x * x + y * y + z * z) ** 0.25;
};

/** The point after `to` on the straight line that comes from `from`. */
const extrapolate = (from: V3, to: V3) => to.clone().sub(from).add(to);

/** Finds an axis that is far from parallel to v. */
function leastAlignedAxis(v: V3): V3 {
  const x = Math.abs(v.x);
  const y = Math.abs(v.y);
  const z = Math.abs(v.z);
  const axis = new V3(1, 0, 0);
  let smallest = x;
  if (y <= smallest) {
    smallest = y;
    axis.set(0, 1, 0);
  }
  if (z <= smallest) axis.set(0, 0, 1);
  return axis;
}

export class Curve {
  /** The points that the curve passes through. */
  n: V3[];
  /** Arc length up to every sample; calculated when it is needed first. */
  len?: number[];

  constructor(n: V3[]) {
    this.n = n;
  }

  /** The point at the curve parameter t (0..1). */
  at(t: number) {
    const points = this.n;
    const count = points.length;
    const position = (count - 1) * t;
    let i = Math.floor(position);
    let w = position - i;
    if (w === 0 && i === count - 1) {
      i = count - 2;
      w = 1;
    }
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p0 = i > 0 ? points[i - 1]! : extrapolate(points[1]!, points[0]!);
    const p3 = i + 2 < count ? points[i + 2]! : extrapolate(points[count - 2]!, points[count - 1]!);
    let d01 = knotDistance(p0, p1);
    let d12 = knotDistance(p1, p2);
    let d23 = knotDistance(p2, p3);
    if (d12 < MIN_KNOT_DISTANCE) d12 = 1;
    if (d01 < MIN_KNOT_DISTANCE) d01 = d12;
    if (d23 < MIN_KNOT_DISTANCE) d23 = d12;
    const interpolate = (x0: number, x1: number, x2: number, x3: number) => {
      const slope1 = ((x1 - x0) / d01 - (x2 - x0) / (d01 + d12) + (x2 - x1) / d12) * d12;
      const slope2 = ((x2 - x1) / d12 - (x3 - x1) / (d12 + d23) + (x3 - x2) / d23) * d12;
      return (
        x1 +
        slope1 * w +
        (-3 * x1 + 3 * x2 - 2 * slope1 - slope2) * w * w +
        (2 * x1 - 2 * x2 + slope1 + slope2) * w * w * w
      );
    };
    return new V3(
      interpolate(p0.x, p1.x, p2.x, p3.x),
      interpolate(p0.y, p1.y, p2.y, p3.y),
      interpolate(p0.z, p1.z, p2.z, p3.z),
    );
  }

  private measure(): number[] {
    const lengths = [0];
    let total = 0;
    let previous = this.at(0);
    for (let i = 1; i <= LENGTH_SAMPLES; i++) {
      const point = this.at(i / LENGTH_SAMPLES);
      total += point.clone().sub(previous).length();
      lengths.push(total);
      previous = point;
    }
    return lengths;
  }

  /** The curve parameter at the share u (0..1) of the arc length. */
  param(u: number) {
    this.len ??= this.measure();
    const lengths = this.len;
    const wanted = u * lengths[LENGTH_SAMPLES]!;
    let low = 0;
    let high = LENGTH_SAMPLES;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (lengths[middle]! < wanted) low = middle + 1;
      else if (lengths[middle]! > wanted) high = middle - 1;
      else {
        high = middle;
        break;
      }
    }
    if (lengths[high] === wanted) return high / LENGTH_SAMPLES;
    const share = (wanted - lengths[high]!) / (lengths[high + 1]! - lengths[high]!);
    return (high + share) / LENGTH_SAMPLES;
  }

  pointAt(u: number) {
    return this.at(this.param(u));
  }

  tangent(u: number) {
    const t = this.param(u);
    return this.at(Math.min(1, t + TANGENT_STEP))
      .sub(this.at(Math.max(0, t - TANGENT_STEP)))
      .normalize();
  }

  /** Two axes across the curve at `seg` + 1 places, carried along without twisting. */
  frames(seg: number) {
    const tangents: V3[] = [];
    for (let i = 0; i <= seg; i++) tangents.push(this.tangent(i / seg));
    const first = tangents[0]!;
    const axis = new V3().crossVectors(first, leastAlignedAxis(first)).normalize();
    const normals = [new V3().crossVectors(first, axis)];
    const binormals = [new V3().crossVectors(first, normals[0]!)];
    for (let i = 1; i <= seg; i++) {
      const before = tangents[i - 1]!;
      const tangent = tangents[i]!;
      const normal = normals[i - 1]!.clone();
      axis.crossVectors(before, tangent);
      if (axis.length() > Number.EPSILON) {
        // turn the previous normal by the angle between the tangents (Rodrigues)
        axis.normalize();
        const angle = Math.acos(Math.min(1, Math.max(-1, before.dot(tangent))));
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const across = new V3().crossVectors(axis, normal);
        const along = axis.dot(normal) * (1 - c);
        normal.scale(c).addScaled(across, s).addScaled(axis, along);
      }
      normals.push(normal);
      binormals.push(new V3().crossVectors(tangent, normal));
    }
    return { normals, binormals };
  }
}
