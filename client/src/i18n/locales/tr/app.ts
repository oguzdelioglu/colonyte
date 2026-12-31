import type { Messages } from '../../types.ts';

export const app: Messages['app'] = {
  loading: 'Kovan uyanıyor',
  loadingPercent: 'Kovan uyanıyor %{percent}',
  noWebgl: 'Bu tarayıcı WebGL 2 desteklemiyor. Güncel bir Chrome, Safari ya da Firefox ile dene.',
  serverFull: 'Çayır dolu. Birazdan yeniden dene.',
  networkCrowded: 'Bulunduğun ağdan çok fazla oyuncu bağlı. Diğer sekmeleri kapat ya da daha sonra dene.',
  networkBanned: 'Bulunduğun ağdan bozuk paketler geldi. {n} dk sonra yeniden bağlanabilirsin.',
  tooManyLives: 'Bulunduğun ağdan kısa sürede çok fazla yeni arı doğdu. Birkaç dakika sonra yeniden dene.',
  connectionLost: 'Bağlantı koptu. Yeniden bağlanılıyor…',
  openedElsewhere: 'Arın başka bir sekmede açıldı.',
  continueHere: 'Burada devam et',
  updated: 'Oyun güncellendi. Sayfa yenileniyor…',
  clickToLook: 'Etrafa bakmak için tıkla',
};
