import type { Messages } from '../../types.ts';

export const flight: Messages['flight'] = {
  cold: 'Kanatların soğuk',
  coldHelp: 'Isınıyorsun, birazdan kalkarsın',
  wet: 'Kanatların ıslak',
  wetHelp: 'Silkeleniyorsun, birazdan kalkarsın',
  wetRainHelp: 'Silkelenip kalkarsın ama yağmurda uzağa uçamazsın',
  tired: 'Uçacak gücün yok',
  tiredHelp: 'Dinlen ya da içecek bir şey bul',
  tiredWaterHelp: 'Kıyıya yüz',
  clung: 'Üstünde {n} arı var',
  clungHelp: '{dash} ile silkelen',
  stunned: 'Sersemledin',
  stunnedHelp: 'Birazdan geçer',

  coldSoon: 'Üşüyorsun',
  coldSoonHelp: 'Kon ve ısın ya da yuvana dön',
  wetSoon: 'Yağmur kanatlarını ıslatıyor',
  wetSoonHelp: 'Yaprakların altına ya da yuvana sığın',
  tiredSoon: 'Gücün bitiyor',
  tiredSoonHelp: 'Kon, dinlen ya da bir şeyler iç',

  coldAir: 'Kanatların çok soğudu',
  coldAirHelp: 'Yere inince çabuk ısınırsın',
  wetAir: 'Kanatların çok ıslandı',
  wetAirHelp: 'Yere inince silkelenip kurursun',
  tiredAir: 'Gücün bitti',
  tiredAirHelp: 'Yere inince dinlenebilirsin',
  clungAir: 'Üstündeki {n} arı seni aşağı çekiyor',
};
