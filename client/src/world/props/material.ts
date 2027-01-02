/** Materials of the solid things. The number is a vertex attribute, the shader paints by it. */
export const Material = {
  oak: 0,
  pine: 1,
  plank: 2,
  stone: 3,
  clay: 4,
  soil: 5,
  /** paper comb of the hornets */
  paper: 6,
  /** stem of a mushroom */
  stem: 7,
  /** cap of a mushroom */
  cap: 8,
  lily: 9,
  fungus: 10,
  /** wall of the room in the hive */
  hive: 11,
  /** inside of the hornet log */
  rot: 12,
  log: 13,
  /** blossom of the water lily */
  petal: 14,
  limb: 15,
  /** entrance of the hive: lip and tunnel */
  gate: 16,
  /** hole in a tree where a branch broke off */
  knot: 17,
  /** stalk, head and leaves of the reeds in the pond */
  reed: 18,
} as const;
