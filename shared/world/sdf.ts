// Signed distance functions of the basic bodies. Each function returns a body with its bounding box and its distance.
import { clamp } from '../rng.ts';
import type { DrawMeasures, Hit, NewPrim } from './surfaces.ts';

/** Stands in for a length of zero before a division. */
const TINY = 1e-9;

// ---- combining ----

/** Joins two surfaces with a rounded transition of the given width. The result is written to `target`. */
export function smoothUnion(target: Hit, other: Hit, width: number) {
  const share = clamp(0.5 + (0.5 * (other.d - target.d)) / width);
  const nx = other.nx + (target.nx - other.nx) * share;
  const ny = other.ny + (target.ny - other.ny) * share;
  const nz = other.nz + (target.nz - other.nz) * share;
  const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
  target.d = other.d + (target.d - other.d) * share - width * share * (1 - share);
  if (length > 1e-6) {
    target.nx = nx / length;
    target.ny = ny / length;
    target.nz = nz / length;
  }
}

/** Turns a body inside out. */
export function invert(hit: Hit) {
  hit.d = -hit.d;
  hit.nx = -hit.nx;
  hit.ny = -hit.ny;
  hit.nz = -hit.nz;
}

/** Cuts a cavity out of a body, with a rounded edge of the given width. */
export function carve(body: Hit, cavity: Hit, width: number) {
  invert(body);
  smoothUnion(body, cavity, width);
  invert(body);
}

// ---- box ----

/** Distance to a box around the origin. hx, hy, hz are the half sizes without the rounding. */
export function boxDistance(
  x: number,
  y: number,
  z: number,
  hx: number,
  hy: number,
  hz: number,
  round: number,
  out: Hit,
) {
  const qx = Math.abs(x) - hx;
  const qy = Math.abs(y) - hy;
  const qz = Math.abs(z) - hz;
  const signX = x < 0 ? -1 : 1;
  const signY = y < 0 ? -1 : 1;
  const signZ = z < 0 ? -1 : 1;
  if (qx > 0 || qy > 0 || qz > 0) {
    const ox = Math.max(qx, 0);
    const oy = Math.max(qy, 0);
    const oz = Math.max(qz, 0);
    const length = Math.sqrt(ox * ox + oy * oy + oz * oz) || TINY;
    out.d = length - round;
    out.nx = (ox / length) * signX;
    out.ny = (oy / length) * signY;
    out.nz = (oz / length) * signZ;
  } else if (qx > qy && qx > qz) {
    out.d = qx - round;
    out.nx = signX;
    out.ny = 0;
    out.nz = 0;
  } else if (qy > qz) {
    out.d = qy - round;
    out.nx = 0;
    out.ny = signY;
    out.nz = 0;
  } else {
    out.d = qz - round;
    out.nx = 0;
    out.ny = 0;
    out.nz = signZ;
  }
}

export interface BoxMeasures {
  /** Middle. */
  cx: number;
  cy: number;
  cz: number;
  /** Half sizes. */
  hx: number;
  hy: number;
  hz: number;
  /** Turn around the vertical axis (radians). */
  yaw: number;
  /** Radius of the edges. */
  round: number;
}

export function box(tag: number, ref: number, measures: BoxMeasures, draw?: DrawMeasures): NewPrim {
  const { cx, cy, cz, hx, hy, hz, yaw, round } = measures;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const extentX = Math.abs(cos) * hx + Math.abs(sin) * hz;
  const extentZ = Math.abs(sin) * hx + Math.abs(cos) * hz;
  const innerX = hx - round;
  const innerY = hy - round;
  const innerZ = hz - round;
  return {
    tag,
    ref,
    x0: cx - extentX,
    x1: cx + extentX,
    y0: cy - hy,
    y1: cy + hy,
    z0: cz - extentZ,
    z1: cz + extentZ,
    draw: draw ?? { type: 'box', ...measures },
    distance(x, y, z, out) {
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      const localX = cos * dx - sin * dz;
      const localZ = sin * dx + cos * dz;
      boxDistance(localX, dy, localZ, innerX, innerY, innerZ, round, out);
      const nx = out.nx;
      const nz = out.nz;
      out.nx = cos * nx + sin * nz;
      out.nz = -sin * nx + cos * nz;
    },
  };
}

// ---- ellipsoid ----

export interface EllipsoidMeasures {
  /** Middle. */
  cx: number;
  cy: number;
  cz: number;
  /** Radii. */
  rx: number;
  ry: number;
  rz: number;
  /** Turn around the vertical axis (radians). */
  yaw: number;
}

/** @param lowerRy vertical radius of the lower half, for example for the flat underside of a mushroom cap */
export function ellipsoid(
  tag: number,
  ref: number,
  measures: EllipsoidMeasures,
  draw?: DrawMeasures,
  lowerRy = measures.ry,
): NewPrim {
  const { cx, cy, cz, rx, ry: upperRy, rz, yaw } = measures;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const extent = Math.max(rx, rz);
  return {
    tag,
    ref,
    x0: cx - extent,
    x1: cx + extent,
    y0: cy - lowerRy,
    y1: cy + upperRy,
    z0: cz - extent,
    z1: cz + extent,
    draw: draw ?? { type: 'stone', ...measures },
    distance(x, y, z, out) {
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      const ry = dy < 0 ? lowerRy : upperRy;
      const localX = cos * dx - sin * dz;
      const localZ = sin * dx + cos * dz;
      const ax = localX / rx;
      const ay = dy / ry;
      const az = localZ / rz;
      // Relative distance from the middle: 1 on the surface.
      const relative = Math.sqrt(ax * ax + ay * ay + az * az);
      if (relative < 0.02) {
        out.d = -Math.min(rx, ry, rz);
        out.nx = 0;
        out.ny = 1;
        out.nz = 0;
        return;
      }
      const gx = ax / rx;
      const gy = ay / ry;
      const gz = az / rz;
      const gradient = Math.sqrt(gx * gx + gy * gy + gz * gz) || TINY;
      out.d = (relative * (relative - 1)) / gradient;
      const nx = gx / gradient;
      const nz = gz / gradient;
      out.nx = cos * nx + sin * nz;
      out.ny = gy / gradient;
      out.nz = -sin * nx + cos * nz;
    },
  };
}

// ---- capsule ----

export interface CapsuleMeasures {
  /** Ends of the axis. */
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  /** Radius at each end. */
  ra: number;
  rb: number;
}

export function capsule(tag: number, ref: number, measures: CapsuleMeasures, draw?: DrawMeasures): NewPrim {
  const { ax, ay, az, bx, by, bz, ra, rb } = measures;
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const lengthSquared = ux * ux + uy * uy + uz * uz;
  const extent = Math.max(ra, rb);
  return {
    tag,
    ref,
    x0: Math.min(ax, bx) - extent,
    x1: Math.max(ax, bx) + extent,
    y0: Math.min(ay, by) - extent,
    y1: Math.max(ay, by) + extent,
    z0: Math.min(az, bz) - extent,
    z1: Math.max(az, bz) + extent,
    draw: draw ?? { type: 'capsule', ...measures },
    distance(x, y, z, out) {
      const along = clamp(((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / lengthSquared);
      const dx = x - ax - ux * along;
      const dy = y - ay - uy * along;
      const dz = z - az - uz * along;
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz) || TINY;
      out.d = length - (ra + (rb - ra) * along);
      out.nx = dx / length;
      out.ny = dy / length;
      out.nz = dz / length;
    },
  };
}

// ---- dish ----

export interface DishMeasures {
  /** Middle. */
  cx: number;
  cy: number;
  cz: number;
  /** Direction the dish faces. */
  nx: number;
  ny: number;
  nz: number;
  radius: number;
  /** Height of the rim above the middle, as a fraction of the radius. 0: a flat disc, below 0: a dome. */
  curve: number;
  halfThickness: number;
}

/** A round dish: the surface rises with the square of the distance from the middle. */
export function dish(tag: number, ref: number, measures: DishMeasures, draw?: DrawMeasures): NewPrim {
  const { cx, cy, cz, nx, ny, nz, radius, curve, halfThickness } = measures;
  const k = curve / radius;
  const rimHeight = curve * radius;
  return {
    tag,
    ref,
    x0: cx - radius - 1,
    x1: cx + radius + 1,
    y0: cy - radius - 1,
    y1: cy + radius + 1,
    z0: cz - radius - 1,
    z1: cz + radius + 1,
    ...(draw && { draw }),
    distance(x, y, z, out) {
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      const height = dx * nx + dy * ny + dz * nz;
      // Unit vector from the axis to the point.
      let rx = dx - nx * height;
      let ry = dy - ny * height;
      let rz = dz - nz * height;
      const fromAxis = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (fromAxis > 1e-6) {
        rx /= fromAxis;
        ry /= fromAxis;
        rz /= fromAxis;
      } else {
        rx = 0;
        ry = 0;
        rz = 0;
      }
      if (fromAxis > radius) {
        const beyond = fromAxis - radius;
        const above = height - rimHeight;
        const length = Math.sqrt(beyond * beyond + above * above) || TINY;
        out.d = length - halfThickness;
        out.nx = (rx * beyond + nx * above) / length;
        out.ny = (ry * beyond + ny * above) / length;
        out.nz = (rz * beyond + nz * above) / length;
        return;
      }
      const above = height - k * fromAxis * fromAxis;
      const slope = 2 * k * fromAxis;
      const scale = 1 / Math.sqrt(1 + slope * slope);
      const signedScale = above < 0 ? -scale : scale;
      out.d = Math.abs(above) * scale - halfThickness;
      out.nx = (nx - slope * rx) * signedScale;
      out.ny = (ny - slope * ry) * signedScale;
      out.nz = (nz - slope * rz) * signedScale;
    },
  };
}

// ---- outline of a body of revolution ----

/**
 * Distance of a point to an outline, a row of points [distance from the axis, height]. The direction away from it is
 * written to `out` and `up`.
 * @param isSolid the outline goes from the axis back to the axis and is filled: the distance is negative inside
 */
export function outlineDistance(
  outline: readonly (readonly number[])[],
  fromAxis: number,
  height: number,
  isSolid: boolean,
  result: { distance: number; out: number; up: number },
) {
  let nearest = Number.POSITIVE_INFINITY;
  let isInside = false;
  let edgeOut = 0;
  let edgeUp = 0;
  for (let i = 1; i < outline.length; i++) {
    const [ar, ah] = outline[i - 1]! as [number, number];
    const [br, bh] = outline[i]! as [number, number];
    const dr = br - ar;
    const dh = bh - ah;
    const along = clamp(((fromAxis - ar) * dr + (height - ah) * dh) / (dr * dr + dh * dh));
    const r = fromAxis - ar - dr * along;
    const h = height - ah - dh * along;
    const squared = r * r + h * h;
    if (squared < nearest) {
      nearest = squared;
      result.out = r;
      result.up = h;
      edgeOut = -dh;
      edgeUp = dr;
    }
    if (isSolid && ah > height !== bh > height && fromAxis < ar + ((height - ah) / dh) * dr) isInside = !isInside;
  }
  const distance = Math.sqrt(nearest);
  result.distance = isInside ? -distance : distance;
  // exactly on the outline the direction is that of the edge
  const length = distance > 1e-7 ? result.distance : Math.hypot(edgeOut, edgeUp);
  result.out = (distance > 1e-7 ? result.out : edgeOut) / length;
  result.up = (distance > 1e-7 ? result.up : edgeUp) / length;
}

// ---- cylinder ----

export interface CylinderMeasures {
  /** Middle. */
  cx: number;
  cy: number;
  cz: number;
  /** Radius and half the height. */
  R: number;
  hh: number;
}

/** An upright cylinder, `round` is the radius of its edges. */
export function cylinder(
  tag: number,
  ref: number,
  measures: CylinderMeasures,
  round: number,
  draw?: DrawMeasures,
): NewPrim {
  const { cx, cy, cz, R, hh } = measures;
  return {
    tag,
    ref,
    x0: cx - R,
    x1: cx + R,
    y0: cy - hh,
    y1: cy + hh,
    z0: cz - R,
    z1: cz + R,
    draw: draw ?? { type: 'cylinder', ...measures, round },
    distance(x, y, z, out) {
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      const fromAxis = Math.sqrt(dx * dx + dz * dz) || TINY;
      const beyondSide = fromAxis - R + round;
      const beyondEnd = Math.abs(dy) - hh + round;
      const signY = dy < 0 ? -1 : 1;
      if (beyondSide > 0 && beyondEnd > 0) {
        const length = Math.sqrt(beyondSide * beyondSide + beyondEnd * beyondEnd);
        out.d = length - round;
        out.nx = ((dx / fromAxis) * beyondSide) / length;
        out.ny = (signY * beyondEnd) / length;
        out.nz = ((dz / fromAxis) * beyondSide) / length;
      } else if (beyondSide > beyondEnd) {
        out.d = beyondSide - round;
        out.nx = dx / fromAxis;
        out.ny = 0;
        out.nz = dz / fromAxis;
      } else {
        out.d = beyondEnd - round;
        out.nx = 0;
        out.ny = signY;
        out.nz = 0;
      }
    },
  };
}
