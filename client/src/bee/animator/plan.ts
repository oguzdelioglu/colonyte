// Dimensions and habits of a species that the animation needs.

export interface BodyPlan {
  /** factor from body space to the world */
  scale: number;
  /** height of the body above the ground while standing, in body space */
  stand: number;
  /** resting place of the feet of the left front, middle and hind leg, in body space */
  homes: [number, number, number][];
  /** half the distance that a foot stays on the ground, in body space */
  stride: number;
  /** beats of the wings per second, as far as the eye should see them */
  wingHz: number;
  /** angle of the body while hovering, in radians */
  hoverPitch: number;
  /** usual flight speed in world units per second */
  cruise: number;
}

export const BEE_PLAN: BodyPlan = {
  scale: 0.4,
  stand: 0.95,
  homes: [
    [-0.8, -0.95, 0.66],
    [0.06, -0.95, 1.04],
    [1.0, -0.95, 0.9],
  ],
  stride: 0.33,
  wingHz: 29,
  hoverPitch: -0.27,
  cruise: 45,
};

export const HORNET_PLAN: BodyPlan = {
  scale: 0.74,
  stand: 0.92,
  homes: [
    [-0.92, -0.92, 0.78],
    [0.02, -0.92, 1.2],
    [1.12, -0.92, 1.04],
  ],
  stride: 0.4,
  wingHz: 21,
  hoverPitch: -0.3,
  cruise: 50,
};
