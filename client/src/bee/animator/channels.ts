// The channels of the animation: every one follows its target like a critically damped spring.

export const Ch = {
  pitch: 0,
  roll: 1,
  yaw: 2,
  lift: 3,
  side: 4,
  headP: 5,
  headY: 6,
  headR: 7,
  /** opening of the mandibles */
  mand: 8,
  /** stretching of the proboscis */
  prob: 9,
  /** antennae: elevation, spread and bend */
  antE: 10,
  antS: 11,
  antC: 12,
  /** abdomen: pitch, curl, yaw and extension */
  abdP: 13,
  abdC: 14,
  abdY: 15,
  abdX: 16,
  /** 1: wings folded */
  fold: 17,
  /** amplitude of the wing beat and tilt of its stroke */
  amp: 18,
  tilt: 19,
  /** how much the feet follow the ground */
  ground: 20,
  /** legs stretched forward for landing or grabbing */
  reach: 21,
  /** legs drawn up in fast flight */
  tuck: 22,
  sting: 23,
  legF: 24,
  count: 25,
} as const;

const DEFAULT_RATE = 14;
/** Speed of the springs, per second. */
const RATE = new Float32Array(Ch.count).fill(DEFAULT_RATE);
RATE[Ch.fold] = 16;
RATE[Ch.ground] = 20;
RATE[Ch.headP] = 18;
RATE[Ch.headY] = 18;
RATE[Ch.headR] = 18;
RATE[Ch.mand] = 26;
RATE[Ch.prob] = 9;
RATE[Ch.abdP] = 9;
RATE[Ch.abdC] = 11;
RATE[Ch.pitch] = 9;
RATE[Ch.roll] = 10;
RATE[Ch.sting] = 40;
RATE[Ch.amp] = 30;
RATE[Ch.legF] = 12;

/** Speed of the springs in an attack. Channels without a value keep theirs. */
const URGENT_RATE = new Float32Array(Ch.count);
URGENT_RATE[Ch.abdP] = 46;
URGENT_RATE[Ch.abdC] = 50;
URGENT_RATE[Ch.pitch] = 34;
URGENT_RATE[Ch.headP] = 46;
URGENT_RATE[Ch.headY] = 60;
URGENT_RATE[Ch.reach] = 40;
URGENT_RATE[Ch.mand] = 85;
URGENT_RATE[Ch.sting] = 75;
URGENT_RATE[Ch.tuck] = 34;
URGENT_RATE[Ch.antE] = 30;

export class Channels {
  readonly value = new Float32Array(Ch.count);
  readonly target = new Float32Array(Ch.count);
  private velocity = new Float32Array(Ch.count);

  /** Jumps to the targets. */
  snap() {
    this.value.set(this.target);
    this.velocity.fill(0);
  }

  /** urgency: 0 for calm movement, 1 for an attack, in which body, legs and mouth move as fast as they can. */
  follow(dt: number, urgency = 0) {
    const { value, target, velocity } = this;
    for (let k = 0; k < Ch.count; k++) {
      const rate = RATE[k]! + (Math.max(RATE[k]!, URGENT_RATE[k]!) - RATE[k]!) * urgency;
      const distance = value[k]! - target[k]!;
      const decay = Math.exp(-rate * dt);
      const change = (velocity[k]! + rate * distance) * dt;
      velocity[k] = (velocity[k]! - rate * change) * decay;
      value[k] = target[k]! + (distance + change) * decay;
    }
  }
}
