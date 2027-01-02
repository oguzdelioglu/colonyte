// What the two antennae of the bee smell in a task in which no mark leads to the goal: the nearer the source is the more, and
// the one that points to it smells more than the other one. See SMELLS in shared/scenes.ts.
import { Mode } from '../../../shared/actions.ts';
import { type Body, wishFrom } from '../../../shared/move.ts';
import { clamp, damp } from '../engine/math.ts';
import type { Step } from './step-parts.ts';

/** So far each antenna points to its side, in radians. */
const SPREAD = 0.87;
/** What an antenna that points to the source smells at the edge of the range (0..1). */
const FAINT = 0.35;
/** So many steps lead from the edge of the range to the source. */
export const SMELL_LEVELS = 4;
/** How fast the antennae follow (1/s). */
const FOLLOWING = 9;

const ahead: number[] = [];
const aside: number[] = [];
const along = (x: number, y: number, z: number, direction: number[]) =>
  x * direction[0]! + y * direction[1]! + z * direction[2]!;

export class Smell {
  /** Whether there is something to smell out. */
  isOn = false;
  /** What the antennae smell, 0..1. */
  left = 0;
  right = 0;
  /** The player has come nearer than ever before: 1 to SMELL_LEVELS. */
  onNearer: (level: number) => void = () => {};
  /** The source, and how near the player has come to it. */
  private source = '';
  private best = 0;

  /** yaw and pitch: where the player looks. */
  update(dt: number, step: Step | null, body: Body, yaw: number, pitch: number) {
    const smell = step?.smell;
    this.isOn = smell !== undefined;
    if (!smell) return;
    const [x, y, z] = smell.source;
    const toX = x - body.x;
    const toY = y - body.y;
    const toZ = z - body.z;
    const nearness = clamp(1 - Math.hypot(toX, toY, toZ) / smell.range);
    // in the air only the direction over the ground counts
    const tilt = body.mode === Mode.fly ? 0 : pitch;
    wishFrom(body, 1, 0, 0, yaw, tilt, ahead);
    wishFrom(body, 0, 1, 0, yaw, tilt, aside);
    const angle = Math.atan2(along(toX, toY, toZ, aside), along(toX, toY, toZ, ahead));
    const strength = FAINT + (1 - FAINT) * nearness;
    const smelled = (side: number) => strength * (0.5 + 0.5 * Math.cos(angle - side * SPREAD));
    const following = damp(FOLLOWING, dt);
    this.left += (smelled(-1) - this.left) * following;
    this.right += (smelled(1) - this.right) * following;
    this.noteLevel(smell.source.join(), Math.floor(nearness * SMELL_LEVELS));
  }

  private noteLevel(source: string, level: number) {
    if (source !== this.source) {
      this.source = source;
      this.best = level;
      return;
    }
    if (level <= this.best) return;
    this.best = level;
    this.onNearer(level);
  }
}
