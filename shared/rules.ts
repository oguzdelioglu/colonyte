// Görev ve dinlenme sayıları: sunucu bunlarla oynatır, oyun rehberi bunları yazar.
/** 1 sakin, 2 riskli, 3 ölümcül. */
export type Risk = 1 | 2 | 3;
/** Biten görevin ödülü: enerji ve can. Aç kalan oyuncu iş yaparak da toparlanır. */
export const REWARD = { energy: 10, hp: 6, xp: 4 } as const;
/** Tehlikeye göre ödül: riskli iş daha çok kazandırır. */
export const REWARDS = { 1: REWARD, 2: { energy: 15, hp: 10, xp: 9 }, 3: { energy: 25, hp: 16, xp: 18 } } as const;
/** Yazılmayan görev sakindir. */
export const DUTY_RISK: Record<string, Risk> = { mantis: 3, lizard: 3, dragonfly: 3, crab: 2, ant: 2, dodge: 2, dew: 2, defend: 2, prey: 2, bite: 2, loot: 3, water: 2 };
/** Dinlenerek ve su içerek varılabilen enerji. Tok karnına değil, eve ya da çiçeğe yetecek kadar. */
export const REST = 45, SIP = 60;
