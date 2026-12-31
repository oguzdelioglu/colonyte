// The captions of the live videos in both languages. Words between asterisks are honey-coloured.
import type { SceneName } from './scenes.ts';

export type Language = 'en' | 'tr';
type Text = Record<Language, string>;

export interface Caption {
  /** The moment of the scene at which it appears, see `cue` in scenes.ts. */
  cue: string;
  /** Seconds after that moment. */
  delay?: number;
  seconds?: number;
  text: Text;
  /** From here on the ranking fills the whole screen of a phone, and nothing may cover it. */
  isRanking?: boolean;
}

/** `start` is the beginning of the recording. */
export const CAPTIONS: Record<SceneName, Caption[]> = {
  party: [
    { cue: 'start', delay: 0.8, text: { en: 'Play *with friends*', tr: '*Arkadaşlarınla* oyna' } },
    { cue: 'ambush', delay: 0.3, text: { en: 'A *hornet* attacks your party', tr: '*Eşek arısı* partine saldırdı' } },
    { cue: 'ball', delay: 0.6, seconds: 3.4, text: { en: 'Hold on *together*', tr: '*Birlikte* tutunun' } },
    { cue: 'victory', delay: 0.5, text: { en: 'Your party *wins*', tr: 'Partin *kazandı*' } },
  ],
  raid: [
    { cue: 'start', delay: 0.5, text: { en: 'Now *you* are the hornet', tr: 'Bu kez eşek arısı *sensin*' } },
    { cue: 'catch', delay: 0.3, seconds: 2.6, text: { en: 'Catch a *bee*', tr: 'Bir arı *yakala*' } },
    {
      cue: 'fight',
      delay: 0.6,
      seconds: 3.2,
      text: { en: 'One against *eleven*', tr: '*On bir* arıya karşı tek başına' },
    },
    {
      cue: 'league',
      delay: 0.6,
      text: { en: 'Race for *first place*', tr: '*Birincilik* için yarış' },
      isRanking: true,
    },
  ],
  squad: [
    {
      cue: 'start',
      delay: 0.4,
      seconds: 3.4,
      text: { en: '*Four screens*, one world', tr: '*Dört ekran*, tek dünya' },
    },
    { cue: 'ambush', delay: 0.3, text: { en: '*Three bees*, one hornet', tr: '*Üç arı*, bir eşek arısı' } },
    { cue: 'ball', delay: 0.6, seconds: 3.4, text: { en: 'Hold on *together*', tr: '*Birlikte* tutunun' } },
    { cue: 'victory', delay: 0.5, text: { en: 'The bees *win*', tr: 'Arılar *kazandı*' } },
  ],
};

export const BADGE: Text = { en: 'In-game footage  ·  colonyte.com', tr: 'Oyun içi görüntü  ·  colonyte.com' };
export const HORNET: Text = { en: 'hornet', tr: 'eşek arısı' };
