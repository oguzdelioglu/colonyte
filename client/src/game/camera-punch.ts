// Blows to the picture: a spring that throws the view aside and brings it back.

const SPRING_STIFFNESS = 210;
const SPRING_DAMPING = 19;
/** A longer frame is computed in several steps, otherwise the spring becomes unstable. */
const MAX_STEP_SECONDS = 0.012;
const REST_THRESHOLD = 1e-3;

export class PunchSpring {
  /** Deflection to the side, upwards and forwards. */
  readonly offset = [0, 0, 0];
  private readonly velocity = [0, 0, 0];

  push(x: number, y: number, z: number, strength: number) {
    this.velocity[0]! += x * strength;
    this.velocity[1]! += y * strength;
    this.velocity[2]! += z * strength;
  }

  /** Returns false while the spring is at rest. */
  step(dt: number): boolean {
    const { offset, velocity } = this;
    if (!this.isMoving()) return false;
    const steps = Math.max(1, Math.ceil(dt / MAX_STEP_SECONDS));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      for (let axis = 0; axis < 3; axis++) {
        velocity[axis]! += (-SPRING_STIFFNESS * offset[axis]! - SPRING_DAMPING * velocity[axis]!) * h;
        offset[axis]! += velocity[axis]! * h;
      }
    }
    return true;
  }

  private isMoving() {
    let sum = 0;
    for (const value of this.offset) sum += Math.abs(value);
    for (const value of this.velocity) sum += Math.abs(value);
    return sum > REST_THRESHOLD;
  }
}
