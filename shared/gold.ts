/** Rules of the golden dew: the server plays by them, the guide prints them. */
export const GOLD = {
  /** Different flowers between two drops: from the first number on there is a chance, at the last one it is certain. */
  earliest: 5,
  latest: 14,
  chance: 0.09,
  /** Distance from the player, in cm. */
  nearest: 60,
  farthest: 280,
  seconds: 70,
  xp: 12,
  energy: 25,
  hp: 10,
} as const;
