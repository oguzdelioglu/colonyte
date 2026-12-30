// Ağ üzerinden taşınan hareket ve eylem kodları. Animasyonlar bunlardan istemcide üretilir.
export const Mode = { fly: 0, walk: 1, held: 2, down: 3, dead: 4, cell: 5, cling: 6 } as const;
export type Mode = (typeof Mode)[keyof typeof Mode];
export const Act = {
  none: 0, drink: 1, pollen: 2, pack: 3, groom: 4, sting: 5, bite: 6, waggle: 7, fan: 8, shiver: 9, feed: 10, build: 11, clean: 12,
  emerge: 13, guard: 14, struggle: 15, carry: 16, sleep: 17, nurse: 18, danceTurn: 19, sniff: 20, hawk: 21,
} as const;
export type Act = (typeof Act)[keyof typeof Act];
export const ACT_NAMES = Object.keys(Act) as (keyof typeof Act)[];
