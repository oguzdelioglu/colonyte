/** Spring constant and damping of the body, per unit of mass. */
const STIFFNESS = 240;
const DAMPING = 21;

/** Longest step of the simulation in seconds; longer ones would make the spring unstable. */
const MAX_STEP = 0.012;

/** Body thrown back by a blow: a damped spring that pulls it back to its place. */
export class Kick {
  /** offset of the body */
  x = 0;
  y = 0;
  z = 0;
  private velocityX = 0;
  private velocityY = 0;
  private velocityZ = 0;

  /** Pushes the body in the direction (x, y, z). */
  push(x: number, y: number, z: number, speed: number) {
    const length = Math.hypot(x, y, z) || 1;
    this.velocityX += (x / length) * speed;
    this.velocityY += (y / length) * speed;
    this.velocityZ += (z / length) * speed;
  }

  step(dt: number) {
    const stepCount = Math.max(1, Math.ceil(dt / MAX_STEP));
    const step = dt / stepCount;
    for (let i = 0; i < stepCount; i++) {
      this.velocityX += (-STIFFNESS * this.x - DAMPING * this.velocityX) * step;
      this.velocityY += (-STIFFNESS * this.y - DAMPING * this.velocityY) * step;
      this.velocityZ += (-STIFFNESS * this.z - DAMPING * this.velocityZ) * step;
      this.x += this.velocityX * step;
      this.y += this.velocityY * step;
      this.z += this.velocityZ * step;
    }
  }
}
