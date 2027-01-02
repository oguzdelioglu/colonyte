import type { Messages } from '../../types.ts';

export const joint: Messages['joint'] = {
  against: '{name} ile yarış',
  go: 'Başla!',
  halt: 'İkiniz de başlangıçta olunca başlar',
  caughtYou: 'Yakalandın, şimdi ebe sensin',
  caughtOther: 'Şimdi ebe {name}, uzaklaş!',
  won: 'Kazandın',
  lost: '{name} kazandı',
  draw: 'Berabere',
  rings: '{n} : {rival} halka',
  grains: '{n} : {rival} polen tanesi',
  seconds: 'Yakalanmadan {n} : {rival} saniye',
  tally: 'Aranızdaki skor {n} : {rival}',

  slippedYou: 'Yük elinden kaydı',
  slippedOther: '{name} yükü düşürdü, sen bırakma',
  lightYou: 'Şimdi ışık sende, {name} toplayacak',
  lightOther: 'Şimdi sen topla, ışığı {name} taşıyacak',
  strayed: 'Yavrulardan biri yolunu şaşırdı',
  fetched: 'Yavruların hepsi yeniden bir arada',

  sisterStrayed: 'Kardeşiniz geride kaldı',
  sisterFetched: 'Kardeşiniz yeniden yanınızda',
  found: 'İz bulundu: {n}/{total}',
  woken: 'Kardeşlerden biri daha uyandı',
};
