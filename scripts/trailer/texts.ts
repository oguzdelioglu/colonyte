// All texts of the trailer in both languages. Words between asterisks are honey-coloured. `wide` has room for long lines,
// `tall` breaks them.
import { MAX_PLAYERS } from '../../shared/places.ts';
import type { Language } from './script.ts';

type Text = Record<Language, string>;
type Lines = Record<'wide' | 'tall', Record<Language, string[]>>;

const same = (lines: Record<Language, string[]>): Lines => ({ wide: lines, tall: lines });

export const QUESTION = same({
  en: ['What if you', 'woke up', 'as a *bee?*'],
  tr: ['Bir sabah', '*arı* olarak', 'uyansaydın?'],
});

/** The work of each age, as in the game: day of the life, name of the stage, and what to do. */
export const LIFE: Record<
  'hatch' | 'nurse' | 'builder' | 'guard' | 'takeoff',
  { day: number; name: Text; verb: Text }
> = {
  hatch: { day: 1, name: { en: 'Cleaner', tr: 'Temizlikçi' }, verb: { en: 'Be *born*', tr: '*Doğ*' } },
  nurse: { day: 5, name: { en: 'Nurse', tr: 'Bakıcı' }, verb: { en: '*Feed*', tr: '*Besle*' } },
  builder: { day: 14, name: { en: 'Builder', tr: 'Mumcu' }, verb: { en: '*Build*', tr: '*İnşa et*' } },
  guard: { day: 19, name: { en: 'Guard', tr: 'Bekçi' }, verb: { en: '*Protect*', tr: '*Koru*' } },
  takeoff: { day: 22, name: { en: 'Forager', tr: 'Tarlacı' }, verb: { en: '*Fly*', tr: '*Uç*' } },
};
export const DAY: Text = { en: 'DAY', tr: 'GÜN' };

export const KIND: Text = { en: '*ONLINE* BEE SIMULATOR', tr: '*ONLINE* ARI SİMÜLATÖRÜ' };

export const BROWSER = same({ en: ['Right in your *browser*'], tr: ['Doğrudan *tarayıcında*'] });

export const SEASONS_LABEL: Text = { en: 'FOUR SEASONS', tr: 'DÖRT MEVSİM' };
export const SEASONS: { name: Text; color: string }[] = [
  { name: { en: 'Spring', tr: 'İlkbahar' }, color: '#c4e88a' },
  { name: { en: 'Summer', tr: 'Yaz' }, color: '#ffd76a' },
  { name: { en: 'Autumn', tr: 'Sonbahar' }, color: '#ffa748' },
  { name: { en: 'Winter', tr: 'Kış' }, color: '#e4f3ff' },
];

export const DANCE = same({
  en: ['*Dance*', 'to show', 'the way'],
  tr: ['*Dans et,*', 'yolu', 'göster'],
});

export const PLAYERS: Lines = {
  wide: { en: ['Every bee can be a *real player*'], tr: ['Her arı *gerçek bir oyuncu* olabilir'] },
  tall: { en: ['Every bee can be', 'a *real player*'], tr: ['Her arı', '*gerçek bir oyuncu*', 'olabilir'] },
};
/** `#` is the number that counts up. */
export const WORLD: Lines = {
  wide: { en: ['Up to *# players* in one world'], tr: ['Aynı dünyada *# oyuncuya* kadar'] },
  tall: { en: ['Up to *# players*', 'in one world'], tr: ['Aynı dünyada', '*# oyuncuya* kadar'] },
};
export const PLAYER_LIMIT = MAX_PLAYERS;

export const SURVIVE: Text = { en: 'Stay *alive*', tr: '*Hayatta* kal' };
export const CREATURES: Record<'mantis' | 'frog' | 'dragonfly' | 'web', Text> = {
  mantis: { en: 'MANTIS', tr: 'PEYGAMBERDEVESİ' },
  frog: { en: 'FROG', tr: 'KURBAĞA' },
  dragonfly: { en: 'DRAGONFLY', tr: 'YUSUFÇUK' },
  web: { en: 'SPIDER', tr: 'ÖRÜMCEK' },
};

export const SIEGE: Lines = {
  wide: { en: ['A *hornet*', 'is at', 'the gate'], tr: ['Kapıda', '*eşek*', '*arısı* var'] },
  tall: { en: ['A *hornet*', 'is at the gate'], tr: ['Kapıda', '*eşek arısı* var'] },
};
export const BALL = same({ en: ['Fight back', '*together*'], tr: ['*Birlikte*', 'karşı koy'] });
export const HORNET: Lines = {
  wide: { en: ['Or *be*', 'the hornet'], tr: ['Ya da', 'eşek arısı', '*sen ol*'] },
  tall: { en: ['Or *be*', 'the hornet'], tr: ['Ya da eşek arısı', '*sen ol*'] },
};

export const START = same({ en: ['Type a name, *be born*'], tr: ['Adını yaz, *doğ*'] });

export const ADDRESS = 'colonyte.com';
export const INVITATION: Lines = {
  wide: { en: ['Play *free*', 'in your browser'], tr: ['Tarayıcında', '*ücretsiz* oyna'] },
  tall: { en: ['Play *free* in your browser'], tr: ['Tarayıcında *ücretsiz* oyna'] },
};
export const CONDITIONS: Text = { en: 'No download  ·  No sign-up', tr: 'İndirme yok  ·  Üyelik yok' };
