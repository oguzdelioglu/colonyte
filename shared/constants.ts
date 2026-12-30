// Oyunun bütün ayar değerleri. 1 birim = 1 cm.
export const TICK = 30, DT = 1 / TICK, SNAP_EVERY = 2;
export const WORLD_HALF = 2000, WORLD_SEED = 20260;

/** Girdi düğmeleri (bit). */
export const Btn = { up: 1, down: 2, sprint: 4, use: 8, attack: 16, guard: 32, warm: 64, dance: 128, vision: 256 } as const;

export const Kind = { bee: 0, hornet: 1, queen: 2, spider: 3, frog: 4, bird: 5 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

export interface MoveSpec { cruise: number; sprint: number; walk: number; run: number; accel: number; radius: number; stand: number; scale: number; hop: number }
export const MOVE: Record<number, MoveSpec> = {
  [Kind.bee]: { cruise: 45, sprint: 80, walk: 4.4, run: 8, accel: 3.6, radius: 0.5, stand: 0.38, scale: 0.4, hop: 15 },
  [Kind.hornet]: { cruise: 50, sprint: 95, walk: 5.4, run: 10, accel: 2.5, radius: 0.92, stand: 0.68, scale: 0.74, hop: 20 },
  [Kind.queen]: { cruise: 30, sprint: 30, walk: 1.6, run: 2.4, accel: 2, radius: 0.6, stand: 0.45, scale: 0.47, hop: 10 },
};

// ---- zaman ----
export const DAY_S = 720, YEAR_S = 14400;
/** Mevsim süreleri (sn): kış, ilkbahar, yaz, sonbahar. Kış UTC 02:00'den itibaren her 4 saatte bir başlar (TR 05, 09, 13, 17, 21, 01). */
export const WINTER_S = 1200, SPRING_S = 4200, SUMMER_S = 5400, AUTUMN_S = 3600;

// ---- ömür ----
/** 1 arı günü = 4 dakika etkin oyun; ömür 42 gün = 168 dakika. */
export const BEE_DAY_S = 240, LIFE_DAYS = 42;

// ---- beden ----
/** Kursak (nektar birimi) ve polen sepeti (polen birimi) kapasitesi. */
export const CROP = 8, BASKET = 5;
/** Göğüs ısısı eşikleri (°C): kalkış ve havada kalma. */
export const HEAT = { takeoff: 30, sustain: 25.5 } as const;
/** Isı topu: denge = base + per × arı. 7 arı 43,85 °C'de kalır; 8 arı ölümcül 44 °C'yi aşar. */
export const BALL = { base: 33, per: 1.55, tau: 14, lethal: 44, ground: 5, max: 18 } as const;
export const TRAITS = ['wings', 'sting', 'crop', 'warm', 'wise'] as const;
export type Trait = (typeof TRAITS)[number];
export const JOBS = ['cleaner', 'nurse', 'builder', 'guard', 'forager'] as const;
export type Job = (typeof JOBS)[number];
/** Mesleğin doğal yaş aralığı (arı günü). Kilit değil, verim. */
export const JOB_AGE: Record<Job, [number, number]> = { cleaner: [0, 3], nurse: [3, 12], builder: [12, 18], guard: [18, 21], forager: [21, 60] };

// ---- nüfus ----
export const MIN_BEES = 28, MAX_PLAYERS = 80, HORNET_RATIO = 7;
/** Eşek arısı kotası: tam 7 arıya bir. */
export const hornetCap = (bees: number) => Math.floor(bees / HORNET_RATIO);
/** Feromon çarkı: gel, besin var, tehlike, burası boş, teşekkürler, beni izle. */
export const SIGNALS = ['come', 'food', 'danger', 'empty', 'thanks', 'follow'] as const;
/** Yaralı kalma süresi (sn): oyuncu ve bot. */
export const DOWN_S = 60, DOWN_BOT_S = 20;
