import type { Messages } from '../../types.ts';

export const adventures: Messages['adventures'] = {
  title: 'Maceralar',
  note: 'Her hikâye dört bölüm. Her bölümden sonra ara verip başka bir gün sürdürebilirsiniz.',
  heading: '{adventure} · Bölüm {n}/{total}',
  next: '{n}. bölüm: {title}',
  begin: 'Başla',
  goOn: 'Devam et',
  again: 'Yeniden oyna',
  prize: 'Sonunda ikinize: {flower}',
  finished: '{date} tarihinde bitti',
  chapterDone: 'Bölüm {n}/{total} tamam',
  done: 'Macerayı bitirdiniz',
  newFlower: 'Yeni çiçek: {flower}',
  newPage: 'Albümünde yeni bir sayfa',
};

export const stories: Messages['stories'] = {
  sister: {
    title: 'Kayıp Kardeş',
    about: 'Kız kardeşlerinizden biri çayırdan dönmedi. Onu bulun ve eve getirin.',
    chapters: [
      {
        title: 'Son dansı',
        text: 'Biriniz onun en son uçtuğu çiçekleri biliyor. Yolu dansla anlatsın, orada kokusunun izini sürün.',
        end: 'İki iz de aynı yerde bitiyor. Çok yakında olmalı.',
      },
      {
        title: 'Yoldaki avcı',
        text: 'Ona giden yolda bir avcı pusuda bekliyor. Biriniz oyalasın, öteki vursun.',
        end: 'Ona giden yol açıldı.',
      },
      {
        title: 'Bir yudum nektar',
        text: 'Devrilmiş kütüğün üstünde yatıyor, üşümüş ve bitkin. Biriniz beslesin, öteki ısıtsın.',
        end: 'Kanatları yeniden kıpırdıyor.',
      },
      {
        title: 'Eve dönüş',
        text: 'Yeniden uçabiliyor ama çabuk yoruluyor. Biriniz yolu göstersin, öteki yanından ayrılmasın.',
        end: 'Kardeşiniz evinde, bütün kovan sevinçten vızıldıyor.',
      },
    ],
  },
  winter: {
    title: 'Uzun Kış',
    about: 'Son hasattan ilk ışığa dek koloniyi soğuktan geçirin.',
    chapters: [
      {
        title: 'Son hasat',
        text: 'Günler kısalıyor, yağmacılar da bunu biliyor. Biriniz toplasın, öteki nöbet tutsun.',
        end: 'Ambarlar doldu, kış gelebilir.',
      },
      {
        title: 'Fırtınadan sonra',
        text: 'Fırtına, girişin önüne bir dal savurdu. Birer ucundan tutup birlikte uzaklaştırın.',
        end: 'Giriş yeniden açık.',
      },
      {
        title: 'Üşüyen üç kardeş',
        text: 'Üç arı sıcak salkımdan ayrı düşüp uyuştu. Onları ancak ikinizin sıcaklığı uyandırır.',
        end: 'Üçü de yeniden sıcak salkımda.',
      },
      {
        title: 'İlk ışık',
        text: 'Yılın ilk çiçekleri gece açtı. Biriniz ışığı taşısın, öteki o ışıkta toplasın.',
        end: 'Kış bitti, yılın ilk nektarı kovanda.',
      },
    ],
  },
  home: {
    title: 'Yeni Yuva',
    about: 'Kovan herkese dar geliyor. Oyuk bir ağaç bulun, gençleri oraya götürün.',
    chapters: [
      {
        title: 'Oyuk ağaç',
        text: 'Keşif ikinizde: halkalardan sırayla geçerek oyuk ağaca kadar uçun.',
        end: 'Oyuk kuru ve geniş, herkes sığar.',
      },
      {
        title: 'Kapalı kapı',
        text: 'Ağacın deliğini bir dal kapatmış. Birer ucundan tutup birlikte uzaklaştırın.',
        end: 'Yeni yuvanın kapısı açık.',
      },
      {
        title: 'Çağrı',
        text: 'Kovanın önünde sırayla kanat çırpın. Kokunuz, gelmek isteyenleri çağırır.',
        end: 'Altı genç arı sizinle gelmek istiyor.',
      },
      {
        title: 'Taşınma günü',
        text: 'Biriniz altı genç arıya yolu göstersin, öteki yolunu şaşıranları geri getirsin.',
        end: 'Yaşlı ağaç yeniden canlandı, artık ikinci bir yuvanız var.',
      },
    ],
  },
};
