// The camera of the game. The world is drawn relative to it, which keeps the numbers small and exact.
import { lookMat, type Mat4, mul, perspective, V3 } from '../math.ts';

const FRUSTUM_PLANES = 6;
/** Points closer than this to the plane of the eye cannot be projected. */
const MIN_PROJECTED_DEPTH = 0.01;

export class Camera {
  pos = new V3();
  fwd = new V3(0, 0, -1);
  up = new V3(0, 1, 0);
  /** vertical field of view in radians */
  fov = 0.95;
  near = 0.08;
  far = 5200;
  aspect = 1;
  /** distance that is in focus */
  focus = 5;
  /** opening of the lens; 0: everything is sharp */
  aperture = 1;
  view: Mat4 = [];
  proj: Mat4 = [];
  viewProjection: Mat4 = [];
  /** a, b, c, d of the six planes that bound the view */
  private planes = new Float32Array(FRUSTUM_PLANES * 4);

  /** Calculates the matrices from position, direction and lens. */
  update() {
    this.view = lookMat(new V3(), this.fwd, this.up);
    this.proj = perspective(this.fov, this.aspect, this.near, this.far);
    this.viewProjection = mul(this.proj, this.view);
    this.updatePlanes();
  }

  private updatePlanes() {
    const m = this.viewProjection;
    const planes = this.planes;
    for (let i = 0; i < FRUSTUM_PLANES; i++) {
      // two opposite planes for each of x, y and z
      const sign = i & 1 ? -1 : 1;
      const row = i >> 1;
      const a = m[3]! + sign * m[row]!;
      const b = m[7]! + sign * m[4 + row]!;
      const c = m[11]! + sign * m[8 + row]!;
      const d = m[15]! + sign * m[12 + row]!;
      const scale = 1 / Math.hypot(a, b, c);
      planes[i * 4] = a * scale;
      planes[i * 4 + 1] = b * scale;
      planes[i * 4 + 2] = c * scale;
      planes[i * 4 + 3] = d * scale;
    }
  }

  /** Is a sphere visible? Its centre is relative to the camera. */
  sees(x: number, y: number, z: number, radius: number) {
    const p = this.planes;
    for (let i = 0; i < p.length; i += 4)
      if (p[i]! * x + p[i + 1]! * y + p[i + 2]! * z + p[i + 3]! < -radius) return false;
    return true;
  }

  seesWorld(x: number, y: number, z: number, radius: number) {
    return this.sees(x - this.pos.x, y - this.pos.y, z - this.pos.z, radius);
  }

  /** 3x3 matrix from a point on the screen to a direction in the world. */
  rays(): number[] {
    const halfHeight = Math.tan(this.fov / 2);
    const halfWidth = halfHeight * this.aspect;
    const v = this.view;
    return [
      v[0]! * halfWidth,
      v[4]! * halfWidth,
      v[8]! * halfWidth,
      v[1]! * halfHeight,
      v[5]! * halfHeight,
      v[9]! * halfHeight,
      -v[2]!,
      -v[6]!,
      -v[10]!,
    ];
  }

  /** Projects a point of the world to [pixel x, pixel y, depth]; null if it is behind the camera. */
  project(x: number, y: number, z: number, width: number, height: number): [number, number, number] | null {
    const m = this.viewProjection;
    const dx = x - this.pos.x;
    const dy = y - this.pos.y;
    const dz = z - this.pos.z;
    const depth = m[3]! * dx + m[7]! * dy + m[11]! * dz + m[15]!;
    if (depth <= MIN_PROJECTED_DEPTH) return null;
    return [
      (((m[0]! * dx + m[4]! * dy + m[8]! * dz + m[12]!) / depth) * 0.5 + 0.5) * width,
      (0.5 - ((m[1]! * dx + m[5]! * dy + m[9]! * dz + m[13]!) / depth) * 0.5) * height,
      depth,
    ];
  }
}
