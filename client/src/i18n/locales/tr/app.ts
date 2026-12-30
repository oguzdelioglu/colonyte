import type { Messages } from '../../types.ts';

export const app: Messages['app'] = {
  loading: 'Kovan uyanıyor',
  loadingPercent: 'Kovan uyanıyor %{percent}',
  noWebgl: 'Bu tarayıcı WebGL 2 desteklemiyor. Güncel bir Chrome, Safari ya da Firefox ile dene.',
  serverFull: 'Kovan dolu (80 oyuncu). Birazdan yeniden dene.',
  connectionLost: 'Bağlantı koptu. Yeniden bağlanılıyor…',
  openedElsewhere: 'Arın başka bir sekmede açıldı.',
  continueHere: 'Burada devam et',
  updated: 'Oyun güncellendi. Sayfa yenileniyor…',
  clickToLook: 'Etrafa bakmak için tıkla',
};
