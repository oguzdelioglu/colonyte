// Short effects (blows, blood, fluff, venom, healing, celebration) and glowing marks (rings of a task, beam of light,
// trail, aim of a landing). One program draws them all as instanced quads.
import { buffer, drawVerts, gl, type Mesh, mesh, Program } from '../engine/gl.ts';
import { smooth, type V3 } from '../engine/math.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { RGB } from './effects/palette.ts';
import { type Burst, type Particle, Particles } from './effects/particles.ts';
import { EFFECTS_FRAGMENT, EFFECTS_VERTEX, Shape } from './effects/shader.ts';

export { Kick } from './effects/kick.ts';
export { BLUE, CREAM, GOLD, GREEN, palette, RED } from './effects/palette.ts';
export type { Burst } from './effects/particles.ts';

/** Most marks at the same time. */
const MARK_CAPACITY = 160;

/** Per instance: four attributes with four numbers each. */
const ATTRIBUTE_COUNT = 4;
const INSTANCE_FLOATS = ATTRIBUTE_COUNT * 4;
const INSTANCE_BYTES = INSTANCE_FLOATS * 4;

/** Radius of the drawn ring in the quad, as a share of its half side. */
const RING_RADIUS = 0.84;

/** Speed of the air for each unit of wind. */
const WIND_SPEED = 5;

/** The trail to a target has at most this many arrows. */
const MAX_TRAIL_ARROWS = 11;

/** Lights closer to the camera than this fade, in cm. */
const LENS_NEAR = 2;
const LENS_FAR = 7;

/** Opacity of a particle by its age. progress: 0 new … 1 at its end. */
function particleOpacity(particle: Particle, progress: number): number {
  if (particle.shape === Shape.glow) return particle.strength * (smooth(0, 0.15, progress) * smooth(1, 0.4, progress));
  return particle.cover ? particle.strength * smooth(1, 0.7, progress) : particle.strength;
}

/** A light right in front of the camera would fill the picture. */
function lensFade(particle: Particle, place: Float32Array, offset: number): number {
  if (particle.shape !== Shape.glow) return 1;
  return smooth(LENS_NEAR, LENS_FAR, Math.hypot(place[offset]!, place[offset + 1]!, place[offset + 2]!));
}

/** Half length of stretched shapes, rotation of the others. */
function lengthOrRotation(particle: Particle, speed: number): number {
  if (particle.shape === Shape.drop) return particle.size * (1.15 + speed * 0.055);
  return particle.shape === Shape.streak ? particle.length : particle.rotation;
}

export class Effects {
  private readonly program = new Program('effects', EFFECTS_VERTEX, EFFECTS_FRAGMENT);
  private readonly quads: Mesh;
  private readonly instanceBuffer: WebGLBuffer;
  private readonly instances: Float32Array;
  private readonly instanceCapacity: number;
  private instanceCount = 0;
  private readonly particles: Particles;
  /** marks of this frame; each has the numbers of one instance, the shape at index 7 */
  private marks: number[][] = [];
  /** marks that are also visible through leaves and walls */
  private seen: number[][] = [];
  time = 0;

  constructor(low: boolean) {
    this.particles = new Particles(low);
    this.instanceCapacity = this.particles.capacity + MARK_CAPACITY;
    this.instances = new Float32Array(this.instanceCapacity * INSTANCE_FLOATS);
    this.instanceBuffer = buffer(this.instances.byteLength, gl.DYNAMIC_DRAW);
    const attribute = (index: number) => ({
      data: this.instanceBuffer,
      size: 4,
      type: gl.FLOAT,
      stride: INSTANCE_BYTES,
      offset: index * 16,
      div: 1,
    });
    this.quads = mesh({ 0: attribute(0), 1: attribute(1), 2: attribute(2), 3: attribute(3) });
  }

  /** dx, dy, dz: direction of the blow. force: 1 is normal. scale: size of the body. */
  burst(kind: Burst, x: number, y: number, z: number, dx = 0, dy = 1, dz = 0, force = 1, scale = 1) {
    this.particles.burst(kind, x, y, z, dx, dy, dz, force, scale);
  }

  /** What a bee has got or given lights up around it in its colour. */
  puff(x: number, y: number, z: number, color: RGB, scale: number) {
    this.particles.puff(x, y, z, color, scale);
  }

  /** Blood that drips from a badly wounded bee. */
  bleed(x: number, y: number, z: number, vx: number, vy: number, vz: number, scale = 1) {
    this.particles.bleed(x, y, z, vx, vy, vz, scale);
  }

  /** One grain of the coloured trail behind a flying bee. */
  grain(x: number, y: number, z: number, color: RGB, scale: number, isStar: boolean) {
    this.particles.grain(x, y, z, color, scale, isStar);
  }

  /** Moves the particles and removes the marks of the last frame. */
  tick(dt: number, wind: ArrayLike<number>, ground: (x: number, z: number) => number) {
    this.time += dt;
    this.particles.tick(dt, wind[0]! * WIND_SPEED, wind[2]! * WIND_SPEED, ground);
    this.marks.length = 0;
    this.seen.length = 0;
  }

  /** Adds a mark for this frame. (dx, dy, dz): its direction or the normal of the surface. */
  private mark(
    shape: number,
    x: number,
    y: number,
    z: number,
    size: number,
    dx: number,
    dy: number,
    dz: number,
    color: RGB,
    opacity: number,
    rotationOrLength = 0,
    throughWalls = false,
    cover = 0,
  ) {
    if (opacity <= 0.004) return;
    const marks = throughWalls ? this.seen : this.marks;
    const [red, green, blue] = color;
    marks.push([x, y, z, size, dx, dy, dz, shape, red, green, blue, opacity, 0, 0.5, rotationOrLength, cover]);
  }

  /** Ring to fly through. */
  ring(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    radius: number,
    color: RGB,
    opacity: number,
    rotation = 0,
  ) {
    this.mark(Shape.ring, x, y, z, radius / RING_RADIUS, nx, ny, nz, color, opacity, rotation);
  }

  /** Aim of a landing, on a surface with the normal (nx, ny, nz). It is also visible behind leaves, but weaker. */
  aim(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    radius: number,
    color: RGB,
    opacity: number,
  ) {
    const px = x + nx * 0.12;
    const py = y + ny * 0.12;
    const pz = z + nz * 0.12;
    const rotation = this.time * 0.8;
    this.mark(Shape.aim, px, py, pz, radius, nx, ny, nz, color, opacity, rotation);
    this.mark(Shape.aim, px, py, pz, radius, nx, ny, nz, color, opacity * 0.55, rotation, true, 0.25);
  }

  /** Beam of light that is visible from far away, with its foot at (x, y, z). */
  beam(x: number, y: number, z: number, height: number, width: number, color: RGB, opacity: number) {
    const halfHeight = height / 2;
    const centerY = y + halfHeight;
    this.mark(Shape.beam, x, centerY, z, width, 0, 1, 0, color, opacity, halfHeight, false, 0.95);
    this.mark(Shape.beam, x, centerY, z, width, 0, 1, 0, color, opacity * 0.22, halfHeight, true, 0.95);
  }

  /** Soft light of something small that shines by itself. */
  glow(x: number, y: number, z: number, radius: number, color: RGB, opacity: number) {
    this.mark(Shape.glow, x, y, z, radius, 0, 1, 0, color, opacity);
  }

  /** Glow around a creature, also visible behind leaves. */
  halo(x: number, y: number, z: number, radius: number, color: RGB, opacity: number) {
    this.mark(Shape.halo, x, y, z, radius, 0, 1, 0, color, opacity * 0.45, 0, true);
    this.mark(Shape.halo, x, y, z, radius, 0, 1, 0, color, opacity * 0.6, 0);
  }

  /**
   * Arrows that flow along a way with any number of turns. spacing: distance between them. lift: lowest height at a
   * place. mostArrows: how far ahead they can be seen.
   */
  trail(
    way: readonly V3[],
    spacing: number,
    color: RGB,
    opacity: number,
    lift: (x: number, y: number, z: number) => number,
    mostArrows = MAX_TRAIL_ARROWS,
  ) {
    const legs = way.slice(1).map((to, i) => {
      const from = way[i]!;
      const direction = to.clone().sub(from);
      const length = direction.length();
      return { from, direction: direction.scale(1 / (length || 1)), length };
    });
    const distance = legs.reduce((sum, { length }) => sum + length, 0);
    if (distance < spacing * 2.2) return;
    const arrowCount = Math.min(mostArrows, Math.floor(distance / spacing - 0.6));
    const flow = (this.time * 0.9) % 1;
    let leg = 0;
    /** Length of the legs that are behind the arrow. */
    let passed = 0;
    for (let i = 0; i < arrowCount; i++) {
      const along = (i + 1.1 + flow) * spacing;
      if (along > distance - spacing * 0.6) break;
      while (leg < legs.length - 1 && along - passed > legs[leg]!.length) passed += legs[leg++]!.length;
      const { from, direction } = legs[leg]!;
      const x = from.x + direction.x * (along - passed);
      const z = from.z + direction.z * (along - passed);
      const y = lift(x, from.y + direction.y * (along - passed), z);
      const fade = smooth(0, 1.4, i + flow) * smooth(arrowCount, arrowCount - 3, i + flow);
      const size = spacing * 0.2;
      this.mark(Shape.arrow, x, y, z, size, direction.x, direction.y, direction.z, color, opacity * fade, size);
    }
  }

  /** Writes a mark into the instance buffer, relative to the camera. */
  private writeMark(mark: number[], eye: V3) {
    if (this.instanceCount >= this.instanceCapacity) return;
    const offset = this.instanceCount * INSTANCE_FLOATS;
    this.instanceCount++;
    this.instances.set(mark, offset);
    this.instances[offset] = mark[0]! - eye.x;
    this.instances[offset + 1] = mark[1]! - eye.y;
    this.instances[offset + 2] = mark[2]! - eye.z;
  }

  private writeParticle(particle: Particle, eye: V3) {
    if (this.instanceCount >= this.instanceCapacity) return;
    const out = this.instances;
    const offset = this.instanceCount * INSTANCE_FLOATS;
    this.instanceCount++;
    const progress = particle.age / particle.life;
    const speed = Math.hypot(particle.vx, particle.vy, particle.vz);
    const isMoving = speed > 0.05;
    out[offset] = particle.x - eye.x;
    out[offset + 1] = particle.y - eye.y;
    out[offset + 2] = particle.z - eye.z;
    out[offset + 3] = particle.size;
    out[offset + 4] = isMoving ? particle.vx : 0;
    out[offset + 5] = isMoving ? particle.vy : 1;
    out[offset + 6] = isMoving ? particle.vz : 0;
    out[offset + 7] = particle.shape;
    out[offset + 8] = particle.color[0];
    out[offset + 9] = particle.color[1];
    out[offset + 10] = particle.color[2];
    out[offset + 11] = particleOpacity(particle, progress) * lensFade(particle, out, offset);
    out[offset + 12] = progress;
    out[offset + 13] = particle.seed;
    out[offset + 14] = lengthOrRotation(particle, speed);
    out[offset + 15] = particle.cover;
  }

  /** Drawn together with the transparent things. */
  draw(cam: Camera) {
    this.instanceCount = 0;
    for (const mark of this.seen) this.writeMark(mark, cam.pos);
    const throughWallsCount = this.instanceCount;
    for (const mark of this.marks) this.writeMark(mark, cam.pos);
    for (const particle of this.particles.pool) this.writeParticle(particle, cam.pos);
    if (!this.instanceCount) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instances, 0, this.instanceCount * INSTANCE_FLOATS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.program.use();
    if (throughWallsCount) {
      gl.disable(gl.DEPTH_TEST);
      drawVerts(4, throughWallsCount, gl.TRIANGLE_STRIP, this.quads.vao);
      gl.enable(gl.DEPTH_TEST);
    }
    if (this.instanceCount > throughWallsCount) this.drawFrom(throughWallsCount);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /** Draws the instances from `first` on. WebGL 2 has no first instance, so the attributes are moved instead. */
  private drawFrom(first: number) {
    this.pointAttributesAt(first);
    drawVerts(4, this.instanceCount - first, gl.TRIANGLE_STRIP, this.quads.vao);
    this.pointAttributesAt(0);
  }

  private pointAttributesAt(first: number) {
    gl.bindVertexArray(this.quads.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    for (let i = 0; i < ATTRIBUTE_COUNT; i++)
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, INSTANCE_BYTES, first * INSTANCE_BYTES + i * 16);
  }

  /** Number of living particles. */
  get live() {
    return this.particles.pool.length;
  }
}
