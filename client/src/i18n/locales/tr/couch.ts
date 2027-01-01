import type { Messages } from '../../types.ts';

export const couch: Messages['couch'] = {
  play: 'İki kişi oyna',
  playNote: 'Aynı ekranda',
  add: 'İkinci oyuncuyu ekle',
  addNote: 'Aynı ekranda, oyun koluyla ya da klavyeyle.',
  arrange: 'İki kişilik ekran',
  arrangeNote: 'Kollar, taraflar ya da tek kişi devam.',
  closeHalf: 'Tek kişi devam et',
  closeHalfNote: 'Bu yarıyı kapatır',

  player: '{n}. oyuncu',
  pressPad: 'Katılmak için oyun kolunda bir tuşa bas',
  pressAny: 'Katılmak için oyun kolunda ya da klavyede bir tuşa bas',
  connectNote: 'Oyun kolu kabloyla ya da Bluetooth ile bağlanır.',

  about:
    'İki kişi yan yana oynar. Herkesin kendi arısı, adı ve ayarları olur. Biri klavye ve fareyi alabilir ya da ikiniz de oyun koluyla oynarsınız.',
  devices: 'Kim neyle oynuyor',
  keyboard: 'Klavye ve fare',
  untouched: 'Kullanmak için bir tuşuna bas',
  left: 'Sol',
  right: 'Sağ',
  sound: 'Kim nereden duyuyor',
  earsApart: 'Herkese bir kulak',
  earsTogether: 'Birlikte',
  earsNote:
    'Bir kulaklığı paylaşın: herkes bir tekini takar ve yalnız kendi arısını duyar. Hoparlörde soldaki oyuncu soldan, sağdaki sağdan gelir.',
  earsTogetherNote: 'İki kulak da iki oyuncuyu duyar.',
  leftEar: 'Sol kulak: {name}',
  rightEar: 'Sağ kulak: {name}',
  swapEars: 'Kulakları değiştir',
  swap: 'Tarafları değiştir',
  closeOther: 'Öteki yarıyı kapat',
  closeOtherSure: 'Şimdi kapansın mı?',
  tooNarrow: 'Bu pencere iki kişi için dar. Genişlet ya da tam ekrana geç.',
  tv: 'Televizyon',
  tvNote: 'Her şeyi büyütür ve kenarlarda pay bırakır. Bilgisayarı HDMI kablosuyla bağla, televizyonun oyun modunu aç.',
};

export const people: Messages['people'] = {
  who: 'Kim oynuyor?',
  note: 'Herkesin kendi hayatı, adı ve ayarları var.',
  inUse: 'Burada oynuyor',
  beside: 'Öteki yarıda oynuyor',
  child: 'Çocuk profili',
  newPlayer: 'Yeni oyuncu',
  newPlayerNote: 'Kendi hayatı olur',
  newChild: 'Çocuk',
  newChildNote: 'Sohbetsiz ve daha güvenli',
  guest: 'Misafir',
  guestNote: 'Sonra unutulur',
  remove: '{name} listeden çıksın',
  removeSure: 'Yazılı bir kodu yoksa bu hayat kaybolur.',
  removeNow: 'Çıkar',
  full: 'Liste dolu. Yer açmak için birini listeden çıkar.',
  isChild: 'Bu bir çocuk profili',
  isChildNote:
    'Sohbet ve sıralama yok, ad listeden seçilir. Düşmanlar yarı hasar verir, eşek arısı oyuncuları bu arıyı avlayamaz.',
  question: 'Büyüklere bir soru: {a} × {b} kaç eder?',
  wrong: 'Bu doğru değil.',
  childHint: 'Çocuk profili: sohbet yok, düşmanlar yarı hasar verir.',
};
