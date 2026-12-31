import type { Messages } from '../../types.ts';

export const league: Messages['league'] = {
  title: 'Bal Ligi',
  week: 'Bu hafta',
  all: 'Tüm zamanlar',
  period: 'Sıralama dönemi',
  podium: 'İlk üç',
  nextWeekDays: 'Yeni yarış: {d} gün {h} sa sonra',
  nextWeekHours: 'Yeni yarış: {h} sa {m} dk sonra',
  players: 'Sıralamada {n} oyuncu var',
  free: 'Boş',
  points: '{n} puan',
  place: '{place}. sıra',
  you: 'Sen',
  online: 'Şu an oyunda',
  life: '{n}. ömür',
  empty: 'Taht boş',
  emptyNote: '{n} puana ilk ulaşan arı oturur.',
  yourPlace: '{place}. sıradasın',
  notYet: 'Henüz sıralamada değilsin',
  pass: '{name} oyuncusunu geçmene {n} puan kaldı',
  enter: '{n} puan daha topla, adın buraya yazılsın',
  lead: 'Lidersin! {name} {n} puan geride',
  alone: 'Lidersin! Şimdi yerini koru',
  wayCurrent: 'Elindeki görevi bitir, öne geç',
  wayRisky: 'Tek bir riskli görev yeter',
  wayDeadly: 'Tek bir ölümcül görev yeter',
  wayTasks: 'Yaklaşık {n} görev daha',
  wayHunt: 'Her av seni yaklaştırır',
  visit: 'Bu oyunda +{n}',
  visitPlaces: '{n} sıra yukarı',
  nextTitle: '{title} unvanına {n} puan',
  lastTitle: 'En yüksek unvan senin',
  close: 'Kapat',
  invite: 'Zirveye çıkabilir misin?',
  inviteNote: 'Her görev puan kazandırır. Girmek için {n} puan yeter.',
  range: '{from}–{to}',
  toTier: '{tier} için {n} sıra kaldı',
  freePlaces: '{from}. sıradan 100. sıraya kadar yerler boş',
  showAll: 'Tüm sıralamayı göster ({n})',
  scroll: 'Fare tekerleği: diğer sıralar',
};

export const tiers: Messages['tiers'] = {
  throne: 'Taht',
  crown: 'Taç sahipleri',
  royal: 'Kraliyet halkası',
  gold: 'Altın petek',
  silver: 'Gümüş petek',
  bronze: 'Bronz petek',
};

export const titles: Messages['titles'] = {
  list: ['Yumurta', 'Larva', 'Pupa', 'İşçi', 'Kâşif', 'Muhafız', 'Kraliçe muhafızı', 'Efsane'],
};

export const deeds: Messages['deeds'] = {
  duty: 'görev',
  flowers: 'çiçek',
  feed: 'besleme',
  build: 'örülen hücre',
  hunt: 'av',
  rescue: 'kurtarma',
  dance: 'dans',
  nestfood: 'yuvaya av',
};
