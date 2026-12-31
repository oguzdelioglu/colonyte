// The surge: every few tasks a drop of royal jelly is ready. Taken at the right moment, it makes strong for a short time.

export const SURGE = {
  /** Tasks for one drop. Lessons do not count. */
  tasks: 5,
  seconds: 20,
  /** Factor on the speed of flight. */
  speed: 1.2,
  /** Factor on the damage taken. */
  damage: 0.75,
} as const;
