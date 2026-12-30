// Small things in the air: pollen, dandelion seeds, rain, snow, falling leaves, fireflies. They move in the shader.
import { drawVerts, gl, Program, type UniVal } from '../engine/gl.ts';
import type { Quality } from '../engine/quality.ts';
import { MOTES_FRAGMENT, MOTES_VERTEX } from './motes/shader.ts';

/** How much of each kind is in the air, 0..1. */
export interface MoteAmounts {
  pollen: number;
  seeds: number;
  rain: number;
  snow: number;
  leaves: number;
  flies: number;
}

interface MoteKind {
  amount: keyof MoteAmounts;
  /** x and z: distance per second for each unit of wind; y: speed upwards */
  drift: [number, number, number];
  /** side of the box around the camera that the kind fills */
  boxSize: number;
  /** number of pieces in the box at full quality */
  count: number;
}

/** The position in this list is the number of the kind in the shader. */
const KINDS: MoteKind[] = [
  { amount: 'pollen', drift: [3, 0.15, 3], boxSize: 30, count: 420 },
  { amount: 'seeds', drift: [9, -1.1, 9], boxSize: 130, count: 60 },
  { amount: 'rain', drift: [26, -190, 26], boxSize: 60, count: 2600 },
  { amount: 'snow', drift: [11, -11, 11], boxSize: 48, count: 3200 },
  { amount: 'leaves', drift: [15, -13, 15], boxSize: 260, count: 220 },
  { amount: 'flies', drift: [1, 0, 1], boxSize: 190, count: 130 },
];

/** The distance travelled starts again here, so that it stays exact in the shader. */
const FLOW_PERIOD = 4800;

export class Motes {
  private readonly program = new Program('motes', MOTES_VERTEX, MOTES_FRAGMENT);
  /** distance that each kind has travelled */
  private readonly flows = KINDS.map(() => [0, 0, 0]);
  private readonly density: number;
  amt: MoteAmounts = { pollen: 0.6, seeds: 0, rain: 0, snow: 0, leaves: 0, flies: 0 };

  constructor(q: Quality) {
    this.density = q.particles;
  }

  tick(dt: number, wind: ArrayLike<number>) {
    for (let kind = 0; kind < KINDS.length; kind++) {
      const flow = this.flows[kind]!;
      const drift = KINDS[kind]!.drift;
      flow[0] = (flow[0]! + wind[0]! * drift[0] * dt) % FLOW_PERIOD;
      flow[1] = (flow[1]! + drift[1] * dt) % FLOW_PERIOD;
      flow[2] = (flow[2]! + wind[2]! * drift[2] * dt) % FLOW_PERIOD;
    }
  }

  draw(u: Record<string, UniVal>, leaf: WebGLTexture) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.program.set({ ...u, uLeaf: leaf });
    for (let number = 0; number < KINDS.length; number++) {
      const kind = KINDS[number]!;
      const amount = this.amt[kind.amount];
      if (amount < 0.01) continue;
      this.program.set({
        uKind: number,
        uAmt: amount,
        uBox: kind.boxSize,
        uFlow: this.flows[number]!,
        uCount: kind.count,
      });
      drawVerts(4, Math.round(kind.count * this.density), gl.TRIANGLE_STRIP);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
