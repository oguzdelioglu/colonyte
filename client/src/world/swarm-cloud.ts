// The many bees of a swarm, each a small picture: a cloud around the queen, and a beard on the bark where she rests. Those
// near the camera are models, see `game/swarm.ts`, which also decides where all of them are.
import { drawVerts, gl, Program, type UniVal } from '../engine/gl.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { SWARM_FRAGMENT, SWARM_VERTEX, TRAIL_POINTS } from './swarm-cloud/shader.ts';

type Vec3 = readonly [x: number, y: number, z: number];

/** The beard on the bark: its middle, the directions out of the bark, up and to the side, and its half sizes. */
export interface Beard {
  middle: Vec3;
  out: Vec3;
  up: Vec3;
  side: Vec3;
  /** to the side, upwards, and out of the bark (cm) */
  size: Vec3;
}

/** Bees at full quality. */
const BEES = 1200;
/** Further away than this the swarm is not drawn (cm). */
const VIEW_DISTANCE = 1900;
const NOWHERE: Beard = { middle: [0, 0, 0], out: [0, 0, 1], up: [0, 1, 0], side: [1, 0, 0], size: [1, 1, 1] };

export class SwarmCloud {
  private readonly program = new Program('swarm', SWARM_VERTEX, SWARM_FRAGMENT);
  private readonly count: number;
  /** Size of the beard compared with the one at full quality. */
  readonly beardScale: number;
  /** share of the bees that have come out, and of those that sit in the beard, 0..1 */
  share = 0;
  settled = 0;
  /** radius of the cloud (cm) */
  spread = 16;
  /** where the queen was in the last seconds, in the world: x, y, z, the newest first */
  readonly trail = new Float32Array(TRAIL_POINTS * 3);
  /** direction away from the bark on which the swarm gathers, or zeros */
  away: Vec3 = [0, 0, 0];
  beard: Beard = NOWHERE;
  private readonly relativeTrail = new Float32Array(TRAIL_POINTS * 3);

  constructor(q: Quality) {
    this.count = Math.round(BEES * q.particles);
    this.beardScale = Math.sqrt(q.particles);
  }

  draw(cam: Camera, u: Record<string, UniVal>) {
    if (this.share < 0.01) return;
    const { pos } = cam;
    const { trail, relativeTrail, beard } = this;
    if (Math.hypot(trail[0]! - pos.x, trail[1]! - pos.y, trail[2]! - pos.z) > VIEW_DISTANCE) return;
    for (let i = 0; i < trail.length; i += 3) {
      relativeTrail[i] = trail[i]! - pos.x;
      relativeTrail[i + 1] = trail[i + 1]! - pos.y;
      relativeTrail[i + 2] = trail[i + 2]! - pos.z;
    }
    const [x, y, z] = beard.middle;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.program.set({
      ...u,
      uTrail: relativeTrail,
      uCount: this.count,
      uShare: this.share,
      uSettled: this.settled,
      uSpread: this.spread,
      uAway: this.away,
      uBeard: [x - pos.x, y - pos.y, z - pos.z],
      uOut: beard.out,
      uUp: beard.up,
      uSide: beard.side,
      uSize: beard.size,
    });
    drawVerts(4, this.count, gl.TRIANGLE_STRIP);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
