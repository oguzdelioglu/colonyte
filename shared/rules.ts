// Görev ve dinlenme sayıları: sunucu bunlarla oynatır, oyun rehberi bunları yazar.
/** 1 sakin, 2 riskli, 3 ölümcül. */
export type Risk = 1 | 2 | 3;
/** Biten görevin ödülü: enerji ve can. Aç kalan oyuncu iş yaparak da toparlanır. */
export const REWARD = { energy: 10, hp: 6, xp: 4 } as const;
/** Tehlikeye göre ödül: riskli iş daha çok kazandırır. */
export const REWARDS = { 1: REWARD, 2: { energy: 15, hp: 10, xp: 9 }, 3: { energy: 25, hp: 16, xp: 18 } } as const;
/** Yazılmayan görev sakindir. */
export const DUTY_RISK: Record<string, Risk> = {
  mantis: 3,
  lizard: 3,
  dragonfly: 3,
  crab: 2,
  ant: 2,
  dodge: 2,
  dew: 2,
  defend: 2,
  prey: 2,
  bite: 2,
  loot: 3,
  water: 2,
};
/** Dinlenerek ve su içerek varılabilen enerji. Tok karnına değil, eve ya da çiçeğe yetecek kadar. */
export const REST = 45,
  SIP = 60;

// ---- timed work ----
/** Seconds one unit of timed work takes at skill 1. A unit needs its own key press. */
export const WORK = {
  clean: 2.4,
  take: 1.8,
  feed: 2,
  build: 2.4,
  ripen: 3.6,
  groom: 2.6,
  queen: 2.2,
  give: 2.2,
  rescue: 4,
  nest: 2.6,
  loot: 2.4,
} as const;
/** The bright zone: where it may start (fraction of the ring), how long it stays open (s) and its size limits.
 *  Past the zone the work slows down to `drag`. `grace` forgives a release that is this close to either edge. */
export const ZONE = { from: 0.5, to: 0.68, open: 0.44, min: 0.14, max: 0.26, drag: 0.35, grace: 0.025 } as const;
/** Experience for a well-timed release and for work that was merely held to the end; energy for good timing. */
export const GRADE = { fine: 1.4, plain: 0.7, energy: 1.5 } as const;
