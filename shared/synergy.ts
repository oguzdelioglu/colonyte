// Pairs of abilities that open an extra effect together. Every ability has a partner, so no choice is a dead end.

export const SYNERGIES = {
  /** sprinting uses less energy */
  gale: ['wings', 'swift'],
  /** wounds heal faster outside of the hive, too */
  hearth: ['warm', 'healer'],
  /** more time to strike back after a dodge */
  flurry: ['sting', 'quick'],
  /** nectar and pollen are gathered faster */
  harvest: ['crop', 'thrift'],
  /** skills grow faster still */
  insight: ['wise', 'scout'],
  /** venom wears off faster */
  bulwark: ['armor', 'warm'],
} as const;
export type SynergyName = keyof typeof SYNERGIES;

export const SYNERGY = {
  /** Factor on the energy of a sprint. */
  gale: 0.75,
  /** Health per second outside of the hive, and the energy it takes. */
  hearth: 0.5,
  hearthEnergy: 40,
  /** Factor on the time to strike back. */
  flurry: 1.5,
  /** Factor on what is gathered per second. */
  harvest: 1.2,
  /** Added to the factor on experience. */
  insight: 0.1,
  /** Factor on how fast venom wears off. */
  bulwark: 2,
} as const;

const NAMES = Object.keys(SYNERGIES) as SynergyName[];

/** The pairs that these abilities contain. */
export const synergiesOf = (perks: readonly string[]): SynergyName[] =>
  NAMES.filter((name) => SYNERGIES[name].every((perk) => perks.includes(perk)));

/** The pairs that would be complete with this ability. */
export const completedBy = (perks: readonly string[], perk: string): SynergyName[] => {
  const before = synergiesOf(perks);
  return synergiesOf([...perks, perk]).filter((name) => !before.includes(name));
};
