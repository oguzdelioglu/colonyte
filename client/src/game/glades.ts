// Small animals would disappear in the meadow. Around those that the player looks for or is close to, the grass is shorter:
// lowest at the animal and higher with the distance, so that it can also be seen from the side.
import { Kind } from '../../../shared/constants.ts';
import { damp, smooth } from '../engine/math.ts';
import { type Glade, MAX_GLADES } from '../world/grass/shader.ts';
import { KIND_OF, QUARRY, type ThreatKind } from './threat.ts';

/** Animals on the ground or on flowers, with the radius of the clearing (cm). */
const RADIUS: Partial<Record<ThreatKind, number>> = {
  grub: 24,
  crab: 20,
  ant: 18,
  mantis: 24,
  lizard: 30,
};
/** The animals of the task get a clearing from the first distance on, all others only close to the player (cm). */
const QUARRY_DISTANCE = 170;
const NEAR_DISTANCE = 45;
/** The clearing grows with the last part of the way, so that it does not appear all at once. */
const GROWTH_SHARE = 0.7;
const FADE_RATE = 2.5;
const INVISIBLE = 0.01;

interface Animal {
  readonly id: number;
  readonly kind: number;
  readonly state: { readonly x: number; readonly y: number; readonly z: number };
}
interface Clearing {
  glade: Glade;
  /** What `strength` tends to. */
  wanted: number;
}

export class Glades {
  /** At most as many as the shader takes; the strongest come first. */
  list: Glade[] = [];
  private readonly clearings = new Map<number, Clearing>();

  /** `task` is the key of the current task. */
  update(dt: number, animals: readonly Animal[], player: { x: number; y: number; z: number }, task: string) {
    const quarry = QUARRY[task] ?? [];
    for (const clearing of this.clearings.values()) clearing.wanted = 0;
    for (const { id, kind, state } of animals) {
      if (kind < Kind.crab) continue;
      const name = KIND_OF[kind]!;
      const radius = RADIUS[name];
      if (!radius) continue;
      const reach = quarry.includes(name) ? QUARRY_DISTANCE : NEAR_DISTANCE;
      const distance = Math.hypot(state.x - player.x, state.y - player.y, state.z - player.z);
      if (distance >= reach) continue;
      const glade = this.clearings.get(id)?.glade ?? { x: 0, y: 0, z: 0, radius, strength: 0 };
      glade.x = state.x;
      glade.y = state.y;
      glade.z = state.z;
      this.clearings.set(id, { glade, wanted: smooth(reach, reach * GROWTH_SHARE, distance) });
    }
    const share = damp(FADE_RATE, dt);
    for (const [id, { glade, wanted }] of this.clearings) {
      glade.strength += (wanted - glade.strength) * share;
      if (!wanted && glade.strength < INVISIBLE) this.clearings.delete(id);
    }
    this.list = [...this.clearings.values()]
      .map(({ glade }) => glade)
      .sort((a, b) => b.strength - a.strength)
      .slice(0, MAX_GLADES);
  }
}
