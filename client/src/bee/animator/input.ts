// The state of an animal that the game gives to the animation in every frame.
import { Act, Mode } from '../../../../shared/actions.ts';

export class AnimInput {
  /** position in the world */
  x = 0;
  y = 0;
  z = 0;
  /** forward direction */
  fx = -1;
  fy = 0;
  fz = 0;
  /** up direction */
  ux = 0;
  uy = 1;
  uz = 0;
  /** velocity */
  vx = 0;
  vy = 0;
  vz = 0;
  mode: number = Mode.fly;
  act: number = Act.none;
  /** seconds since the action began */
  actT = 0;
  /** gaze relative to the body, in radians */
  lookYaw = 0;
  lookPitch = 0;
  nectar = 0;
  pollen = 0;
  pollenColor: [number, number, number] = [0.62, 0.33, 0.03];
  dust = 0;
  age = 0;
  wet = 0;
  hurt = 0;
  heat = 0;
  inside = 0;
  wear = 0;
  tint: [number, number, number] = [1, 1, 1];
  /** wounds, 0..1 */
  wound = 0;
  /** strength of the aura and its colour (0 danger, 1 friend) */
  rim = 0;
  rimK = 0;
  /** what a player wears: numbers of the shimmer and of the flower, 0 for none */
  shimmer = 0;
  flower = 0;
  /** shift that is carried along with the surface, such as a swaying flower */
  sx = 0;
  sy = 0;
  sz = 0;
  /** estimated seconds until landing; large if it is far away */
  secondsToLanding = 9;
  /** how far a young bee has climbed out of its cell, 0..1 */
  emerged = 0.4;
  id = 0;
}
