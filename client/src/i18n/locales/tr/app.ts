import type { Messages } from '../../types.ts';

export const app: Messages['app'] = {
  loading: 'Kovan uyanıyor',
  loadingPercent: 'Kovan uyanıyor %{percent}',
  noWebgl: 'Bu tarayıcı WebGL 2 desteklemiyor. Güncel bir Chrome, Safari ya da Firefox ile dene.',
  serverFull: 'Çayır dolu. Birazdan yeniden dene.',
  networkCrowded: 'Bulunduğun ağdan çok fazla oyuncu bağlı. Diğer sekmeleri kapat ya da daha sonra dene.',
  networkBanned: 'Bulunduğun ağdan bozuk paketler geldi. {n} dk sonra yeniden bağlanabilirsin.',
  tooManyLives: 'Bulunduğun ağdan kısa sürede çok fazla yeni arı doğdu. Birkaç dakika sonra yeniden dene.',
  excluded: '{time} tarihine kadar oyundan yasaklandın.',
  excludedForGood: 'Oyundan yasaklandın.',
  reason: 'Neden: {reason}',
  kicked: 'Oyundan çıkarıldın. Bir dakika sonra geri dönebilirsin.',
  connectionLost: 'Bağlantı koptu. Yeniden bağlanılıyor…',
  openedElsewhere: 'Arın başka bir sekmede açıldı.',
  continueHere: 'Burada devam et',
  updated: 'Oyun güncellendi. Sayfa yenileniyor…',
  updateTitle: 'Yeni sürüm hazır',
  updateText:
    'Çayır yenilendi, oyunun bu sürümü artık oraya giremiyor. Arın, soyun ve arkadaşların yeni sürümde seni bekliyor.',
  update: 'Oyunu güncelle',
  updateNote: 'Oynamaya devam etmek için oyunu güncelle.',
  unknown: 'Yeni bir şey',
  unknownNote: 'Oyunun bu sürümü bunu henüz tanımıyor. Bir sonraki güncelleme getirecek.',
  unknownReason: 'Bu kez olmadı. Oyunu güncellemek işe yarayabilir.',
  clickToLook: 'Etrafa bakmak için tıkla',
};
