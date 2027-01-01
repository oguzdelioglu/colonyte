import type { Messages } from '../../types.ts';

export const away: Messages['away'] = {
  question: 'Hâlâ orada mısın?',
  answer: 'Buradayım',
  answerKeys: 'Fareyi oynat ya da bir tuşa bas.',
  answerTouch: 'Ekrana dokun.',
  answerPad: 'Kolda bir tuşa bas.',
  beeWillRest: 'Yoksa arın uyumak için eve gider ve yerini başkasına bırakır. Hiçbir şey kaybolmaz.',
  hornetWillRest: 'Yoksa eşek arın yuvaya döner ve yerini başkasına bırakır. Hiçbir şey kaybolmaz.',
  tabQuestion: '({n}) Hâlâ orada mısın?',
  tabRest: '{name} uyuyor · COLONYTE',
  beeRests: '{name} uyuyor',
  beeRestsNote: 'Bir süredir yoktun. Arın hücresine çekildi ve yerini başkasına bıraktı.',
  hornetRests: '{name} dinleniyor',
  hornetRestsNote: 'Bir süredir yoktun. Eşek arın yuvaya döndü ve yerini başkasına bıraktı.',
  nothingLost: 'Yaşın, ustalıkların, yeteneklerin ve puanların duruyor. Kaldığın yerden devam edersin.',
  toStart: 'Başlangıç sayfasına dön',
};
