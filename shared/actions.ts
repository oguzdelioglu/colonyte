// Ağ üzerinden taşınan hareket ve eylem kodları. Animasyonlar bunlardan istemcide üretilir.
export const Mode = { fly: 0, walk: 1, held: 2, down: 3, dead: 4, cell: 5, cling: 6, /** hız alanları dansı taşır: vx açı, vy evre (sn), vz sallanma süresi */ dance: 7 } as const;
export type Mode = (typeof Mode)[keyof typeof Mode];
export const Act = {
  none: 0, drink: 1, pollen: 2, pack: 3, groom: 4, sting: 5, bite: 6, waggle: 7, fan: 8, shiver: 9, feed: 10, build: 11, clean: 12,
  emerge: 13, guard: 14, struggle: 15, carry: 16, sleep: 17, nurse: 18, danceTurn: 19, sniff: 20, hawk: 21, lay: 22,
} as const;
export type Act = (typeof Act)[keyof typeof Act];
export const ACT_NAMES = Object.keys(Act) as (keyof typeof Act)[];
/** Bağlama göre "Kullan" (E) eylemleri. Sunucu seçer, istemci metnini gösterir. */
export const Hint = {
  none: 0, land: 1, nectar: 2, pollen: 3, water: 4, resin: 5, eat: 6, storeNectar: 7, storePollen: 8, clean: 9, feedLarva: 10, build: 11, ripen: 12, give: 13, ask: 14, rescue: 15, inspect: 16, propolis: 17, dance: 18, feedQueen: 19, groom: 20, prey: 21, feedNest: 22, secretion: 23, cool: 24, eatPollen: 25, cap: 26, emerge: 27, drinkSap: 28, /** çiy yalayıp dinlenme: enerji bitince her yüzeyde */ rest: 29, /** çam balı */ dew: 30, /** çöpü yüklenme */ take: 31, /** eşek arısı: petekten bal çalma */ loot: 32,
} as const;
export type Hint = (typeof Hint)[keyof typeof Hint];
