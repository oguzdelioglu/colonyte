import type { Messages } from '../../types.ts';

export const tasks: Messages['tasks'] = {
  lessons: [
    {
      title: 'Hücrenden çık',
      text: '{use} basılı tut, mum kapağı kemir.',
    },
    {
      title: 'İlk uçuş',
      text: '{up} ile havalan, parlayan girişten dışarı uç.',
    },
    {
      title: 'Yön bulma uçuşu',
      text: 'Genç arılar kovanın yerini böyle öğrenir. Parlayan halkaların içinden sırayla geç.',
    },
    {
      title: 'İlk nektar',
      text: 'Bir çiçeğe yaklaş, bak ve {use} basılı tut. Arın konar ve içmeye başlar.',
    },
    {
      title: 'Eve taşı',
      text: 'Kovana dön, peteğe kon ve nektarı {use} ile boşalt.',
    },
    {
      title: 'Bakıcıdan besin',
      text: 'Uçmak acıktırır. Petekteki bir bakıcıya dön ve {use} basılı tut.',
    },
    {
      title: 'Kirli hücreler',
      text: 'Koyu tabanlı hücreler kirli. İşaretli olanın üstünde {use} basılı tut, halka parlak bölüme girince bırak.',
    },
    {
      title: 'Aç larvalar',
      text: 'Kıvrık beyaz larvalara yürü. Her biri için yeniden bas, parlak bölümde bırak.',
    },
  ],
  hornetLessons: [
    {
      title: 'Kanatlan',
      text: '{up} basılı tutup havalan, kütüğün ağzından dışarı çık.',
    },
    {
      title: 'İlk av',
      text: 'Kovana uç. Bir arıya bakıp {guard} basılı tut: yetişir ve yakalarsın. Avını bırakma.',
    },
    {
      title: 'Yuvanı doyur',
      text: 'Avını yuvaya götür. {use} basılı tutunca konar, larvaları beslersin.',
    },
    {
      title: 'Ödülün',
      text: 'Larvaların şekerli salgısını {use} ile iç. Enerjin böyle dolar.',
    },
  ],
  duties: {
    escort: {
      title: 'Yoldaşının yanında',
      text: 'Bu işi onun yerine kimse yapamaz. Yanında kal: bitince ikiniz de ödül alırsınız.',
    },
    clean: {
      title: 'Hücre temizliği',
      text: 'Kuluçka için hücreleri parlat.',
    },
    feed: {
      title: 'Larva bakımı',
      text: 'Aç larvaları arı sütüyle besle.',
    },
    queen: {
      title: 'Kraliçeyi besle',
      text: 'Orta petekte kraliçeyi bul.',
    },
    build: {
      title: 'Petek ör',
      text: 'Peteğin alt kenarında mumla yeni hücre ör.',
    },
    honey: {
      title: 'Balı olgunlaştır',
      text: 'Nektar hücresinin üstünde kanat çırp.',
    },
    guard: {
      title: 'Nöbet tut',
      text: 'Girişte {guard} basılı tutup bekle.',
    },
    resin: {
      title: 'Girişi daralt',
      text: 'Ağaçtan reçine al, giriş ağzına sür. Eşek arısını yavaşlatır.',
    },
    nectar: {
      title: 'Nektar taşı',
      text: 'Çiçeklerden topla, peteğe boşalt.',
    },
    pollen: {
      title: 'Polen taşı',
      text: 'Sepetlerini doldur, kuluçkanın çevresine yerleştir.',
    },
    dance: {
      title: 'Yerini anlat',
      text: 'İyi bir çiçek yeri bul, petekte {dance} ile dans et.',
    },
    water: {
      title: 'Su taşı',
      text: 'Göletten ya da kuş banyosundan su al, peteğe yay.',
    },
    warm: {
      title: 'Salkımı ısıt',
      text: 'Peteğin ortasında {warm} basılı tutup titre. Koloni üşümesin.',
    },
    repair: {
      title: 'Peteği onar',
      text: 'Kırılan gözleri taze mumla kapat.',
    },
    royal: {
      title: 'Kraliçe yetiştir',
      text: 'Kraliçe adaylarını gözlerinde arı sütüyle besle.',
    },
    uncap: {
      title: 'Bal gözlerini aç',
      text: 'Kovanı ısıtan arılara sırlı baldan pay aç.',
    },
    snow: {
      title: 'Kar temizliği',
      text: 'Kar kovan ağzını kapatıyor, içerisi nemleniyor. Karı dışarı it.',
    },
    thaw: {
      title: 'Uyuşan arılar',
      text: 'Salkımdan ayrılan arılar soğuktan uyuştu. Yanlarına git, ısıt.',
    },
    airing: {
      title: 'Kış uçuşu',
      text: 'Arılar kışın dışarı çıkmak için ılık bir saat bekler. Bir tur at, oyalanmadan dön.',
    },
    groom: {
      title: 'Kardeşlerini temizle',
      text: 'Farklı arıların tozunu al. Temizlenen arı iyileşir.',
    },
    give: {
      title: 'Nektarını paylaş',
      text: 'Kovandaki arılara ağızdan nektar ya da bal ver.',
    },
    patrol: {
      title: 'Kovanı kolaçan et',
      text: 'Ağacın çevresindeki beş halkadan sırayla geç.',
    },
    flowers: {
      title: 'Çiçekten çiçeğe',
      text: 'Farklı çiçeklere kon. Konduğun her çiçek tozlaşır.',
    },
    taste: {
      title: 'Üç ayrı tat',
      text: 'Üç farklı tür çiçekten nektar ya da polen al.',
    },
    visit: {
      title: 'Keşif: {place}',
      text: 'Işık sütununun olduğu yere uç, çevreyi öğren.',
    },
    follow: {
      title: 'Dansı izle',
      text: 'Dans eden arı, besinin yönünü ve uzaklığını anlatır. Ardından yürü.',
    },
    orient: {
      title: 'Yön bulma uçuşu',
      text: 'Parlayan halkaların içinden sırayla geç.',
    },
    defend: {
      title: 'Kovanı savun!',
      text: 'Eşek arısı kovanın önünde. İki kez sok ya da sarıl.',
    },
    rescue: {
      title: 'Bir arı yaralandı!',
      text: 'Süre dolmadan yanına git ve besleyerek hayata döndür.',
    },
    bite: {
      title: 'Arıları yıprat',
      text: 'Kovanın önündeki arıları ısır. Yaralı arıyı yakalamak kolaydır.',
    },
    trash: {
      title: 'Çöpü dışarı at',
      text: 'Kirli gözden mum kırıntısını al, kovandan uzağa bırak.',
    },
    moth: {
      title: 'Güve avı',
      text: 'Mum güvesi peteği kemirir. Bul ve sok.',
    },
    ant: {
      title: 'Karınca akını',
      text: 'Bal peşindeki karıncaları durdur.',
    },
    crab: {
      title: 'Çiçekteki pusu',
      text: 'Çiçeğin renginde gizlenen yengeç örümceğini yen.',
    },
    dodge: {
      title: 'Avcıyı atlat',
      text: 'Bir avcıya yaklaş, saldırılarından sıyrıl.',
    },
    field: {
      title: 'Tarla turu: {place}',
      text: 'Bu tarlada farklı çiçekleri tozlaştır.',
    },
    race: {
      title: 'Halka yarışı',
      text: 'Altı halkayı 28 saniyede geç, kendi rekorunu kır.',
    },
    dew: {
      title: 'Çam balı',
      text: 'Orman kenarındaki çamların gövdesinden tatlı çiy topla.',
    },
    trip: {
      title: 'Sefer: {place}',
      text: 'Uzak tarlaya uç, yükünü al, sağ salim dön.',
    },
    mantis: {
      title: 'Peygamberdevesi avı',
      text: 'Üst üste vur ya da öldür. Kollarının önünde durma.',
    },
    lizard: {
      title: 'Kertenkele avı',
      text: 'Üst üste vur ya da öldür. Zıplayınca sıyrıl.',
    },
    dragonfly: {
      title: 'Yusufçuk düellosu',
      text: 'Havada üst üste vur ya da öldür.',
    },
    grub: {
      title: 'Tırtıl avı',
      text: 'Çiçeklerdeki tırtılı ısır, yuvana et kazandır.',
    },
    loot: {
      title: 'Bal baskını',
      text: 'Arı kovanına gir, gözlerden bal çal.',
    },
    prey: {
      title: 'Avlan',
      text: 'Kovan girişinde bir arı yakala: {guard}.',
    },
    nestfood: {
      title: 'Yuvayı besle',
      text: 'Avını kâğıt yuvaya götür, {use} basılı tut. Yuva onunla büyür.',
    },
    emerge: {
      title: 'Yeniden doğ',
      text: '{use} basılı tut, mum kapağı kemir.',
    },
    free: {
      title: 'Serbest',
      text: 'Kovanı dolaş.',
    },
    ask: {
      title: 'Karnını doyur',
      text: 'Bir bakıcıdan {use} ile besin iste.',
    },
    exit: {
      title: 'Dışarı uç',
      text: 'Çıkıştan dışarı uç.',
    },
    sip: {
      title: 'Nektar bul',
      text: 'Bir çiçeğe kon, {use} basılı tut.',
    },
    relay: {
      title: 'Bayrak yarışı',
      text: '45 saniyede altı halka. Sırayla geçersiniz.',
    },
    mouth: {
      title: 'Ağızdan ağıza',
      text: 'Biriniz nektar getirir, öteki petekte ağzından alıp depolar.',
    },
    find: {
      title: 'Dansın izinde',
      text: 'Biriniz dans eder, öteki yolu okur. Sonra orada birlikte toplarsınız.',
    },
    decoy: {
      title: 'Oyala ve vur',
      text: 'Güçlü bir hayvan birinizin peşindeyken öteki vurur.',
    },
    cluster: {
      title: 'İki kişilik salkım',
      text: 'Yan yana 20 saniye titreyin, yuvanızı ısıtın.',
    },
    harvest: {
      title: 'Nöbet ve hasat',
      text: 'Biriniz toplar, öteki nöbet tutar. Bir yağmacı gelecek.',
    },
    carry: {
      title: 'Ağır yük',
      text: 'Bir dal parçası girişi kapatıyor. İki ucundan tutun, yan yana uçup uzağa taşıyın.',
    },
    lantern: {
      title: 'Fener',
      text: 'Gece biriniz ışık taşır, öteki o ışıkta toplar. Yarısında yer değiştirirsiniz.',
    },
    convoy: {
      title: 'Yavru kafilesi',
      text: 'Dört genç arı ilk kez uçuyor. Biriniz önden uçar, öteki dağılanları toplar.',
    },
    duet: {
      title: 'Kanat düeti',
      text: 'Girişte sırayla kanat çırpıp kovanı serinletin. Ritim giderek hızlanır.',
    },
    ringrace: {
      title: 'Halka düellosu',
      text: 'Aynı halkalar, aynı anda. Son halkadan önce geçen kazanır.',
    },
    pollenrace: {
      title: 'Polen düellosu',
      text: '90 saniye. Kim daha çok polen toplar?',
    },
    tag: {
      title: 'Ebelemece',
      text: '60 saniye. Dokunulan ebe olur. Ebe olmadığın her saniye sana yazılır.',
    },
  },
  events: {
    flow: {
      title: 'Nektar akını',
      text: '{place} bal damlatıyor. Orada topladığın her öz sayılır.',
    },
    ants: {
      title: 'Karınca akını',
      text: 'Karıncalar kovandan bal çalıyor. Girişte durdurun.',
    },
    moths: {
      title: 'Güve gecesi',
      text: 'Mum güveleri petekte. Hepsini temizleyin.',
    },
    swarm: {
      title: 'Yusufçuk sürüsü',
      text: '{place} üstünde yusufçuklar avlanıyor. Vur ya da sıyrıl.',
    },
    robbers: {
      title: 'Yağmacı arılar',
      text: 'Başka bir koloninin arıları balın peşinde. Girişte durdurun.',
    },
    storm: {
      title: 'Fırtına cephesi',
      text: 'Fırtına her yandan yaklaşıyor. Geldiğinde kovanda ol. O zamana dek uçuş primi iki kat.',
    },
    exodus: {
      title: 'Oğul çıkıyor',
      text: 'Eski kraliçe arıların yarısıyla bir ağaç kovuğuna taşınıyor. Yanında uç, eşek arılarını ondan uzak tut.',
    },
    frost: {
      title: 'Ayaz gecesi',
      text: 'Salkım üşüyor. Petekte {warm} basılı tut, yan yana daha çok ısıtır. Uyuşmuş arıları da ısıt.',
    },
    mouse: {
      title: 'Kovanda fare var',
      text: 'Bal yiyor ve peteği kırıyor. Arkasından sok, doğrulunca uzaklaş.',
    },
  },
  hornetEvents: {
    exodus: {
      title: 'Havada oğul var',
      text: 'Bir kraliçe arılarıyla yolda. Ağaç kovuğuna varmadan onu ısır.',
    },
  },
};

export const steps: Messages['steps'] = {
  leaveHive: 'Kovandan çık: parlayan ağızdan dışarı uç',
  goHome: 'Kovana dön: parlayan ağızdan gir',
  goToHive: 'Arı kovanına uç',
  emerge: '{use} basılı tut ve kapağı kemir',
  flower: 'Yanıp sönen çiçeğe uç, yakınında {use} basılı tut',
  flowerPollen: 'Polenli çiçeğe uç, yakınında {use} basılı tut',
  tasteNew: 'Tatmadığın bir türe kon: {use} basılı tut',
  findFlower: 'İyi bir çiçek bul: kon ve nektar iç',
  store: 'Yanıp sönen göze boşalt: {use} basılı tut',
  cell: 'Yanıp sönen göze yürü, {use} basılı tut',
  build: 'Peteğin yanıp sönen kenarına yürü, {use} basılı tut',
  larva: 'Yanıp sönen aç larvaya yürü, {use} basılı tut',
  needJelly: 'Arı sütün bitti. Önce yanıp sönen gözden polen ye',
  queen: 'Kraliçeye yaklaş, {use} basılı tut',
  nurse: 'Işıldayan bakıcıya yaklaş, {use} basılı tut',
  repair: 'Yanıp sönen kırık göze yürü, {use} basılı tut',
  royal: 'Yanıp sönen kraliçe gözüne yürü, {use} basılı tut',
  uncap: 'Yanıp sönen sırlı bal gözüne yürü, {use} basılı tut',
  draw: 'Yanıp sönen gözden bal al: {use} basılı tut',
  snow: 'Kovan ağzındaki kara kon, {use} basılı tut',
  thaw: 'Işıldayan uyuşmuş arıya yürü, {use} basılı tut',
  airing: 'Işık sütununa uç',
  groom: 'Işıldayan arıya yaklaş, {use} basılı tut',
  give: 'Işıldayan arıya yaklaş, {use} ile nektar ver',
  guard: 'Kovan ağzına kon, {guard} basılı tut',
  ring: 'Parlak halkanın içinden geç',
  visit: 'Işık sütununa uç: {place}',
  water: 'Su kenarına kon, {use} basılı tut',
  spreadWater: 'Suyu yanıp sönen gözlere yay: {use}',
  resin: 'Reçineye kon, {use} basılı tut',
  seal: 'Kovan ağzına kon, reçineyi {use} ile sür',
  dance: 'Peteğin ortasında {dance} ile dansa başla',
  dancing: 'Dansı sürdür. Arkandaki arılar yolu senden öğreniyor',
  followDance: 'Dans eden arının ardından yürü',
  waitDance: 'Bekle, birazdan bir arı dansa başlar',
  warm: 'Peteğin ortasında {warm} basılı tut',
  prey: 'Arıya bak, {guard} basılı tut: yetişip yakalar',
  bite: 'Arıya bak, {attack} basılı tut',
  goToNest: 'Yuvana uç: ağaçtaki oyuk kütük',
  feedNest: 'Peteğin üstüne kon, {use} basılı tut',
  secretion: 'Peteğin üstünde {use} basılı tut, salgıyı iç',
  leaveNest: 'Kütüğün ağzından dışarı uç',
  rescue: 'Yaralı arının yanına kon, {use} basılı tut',
  defend: 'Eşek arısına bak, {attack} basılı tut',
  rest: 'Uçacak gücün yok. {use} basılı tut: çiy yala, dinlen',
  takeWaste: 'Yanıp sönen kirli gözde {use} basılı tut, çöpü yüklen',
  carryWaste: 'Çöpü dışarı taşı: parlayan ağızdan çık',
  dropWaste: 'Işık sütununa uç, çöp kendiliğinden düşer',
  hunt: 'Işıldayan {animal}: bak ve {attack} basılı tut',
  seek: 'Işık sütununa uç, {animal} orada',
  dodge: '{animal} saldırırken {dash} ile yana sıyrıl',
  race: 'Süre dolmadan halkalardan geç, {dash} hız verir',
  honeydew: 'Işıldayan çam gövdesine kon, {use} basılı tut',
  loot: 'Yanıp sönen ballı gözde {use} basılı tut',

  goToMate: 'Git ve {name} ile buluş',
  escort: 'Yakınında kal: {name} işini bitirince ikiniz de ödül alırsınız',
  escortCell: '{name} hücresinden çıkıyor. Yanında bekle',
  escortExit: '{name} dışarı çıkıyor. Birlikte uç',
  visitWait: 'Sen burayı gördün. Şimdi {name} de gelmeli',
  meetAtHome: 'Eve dön, {name} ile orada buluş',
  relayFly: 'Sıra sende: altın halkanın içinden geç',
  relayWait: 'Şimdi {name} uçuyor. Sıran gelince sonraki altın halkada ol',
  relayEnd: 'Son halkadan {name} geçiyor',
  mouthDrink: 'Kursağının yarısını doldur: yanıp sönen çiçekte {use} basılı tut',
  waitForMate: 'Yuvada bekle, {name} yolda',
  mouthGive: '{name} ile yüz yüze dur, {use} basılı tut',
  mouthTake: '{name} ile yüz yüze dur, sana nektar verecek',
  mouthStay: 'Yanında kal: {name} nektarı boşaltıyor',
  findDance: 'Peteğin ortasında dans et: {dance}. Seni {name} izleyecek',
  findDancing: 'Dansı sürdür. {name} ardından yürüyüp yolu öğrenecek',
  findFollow: '{name} dans ederken hemen ardından yürü',
  findSeek: 'Dansın anlattığı yere, ışık sütununa uç',
  findGather: 'Burada ikiniz de toplayın: yanıp sönen çiçekte {use} basılı tut',
  findRest: 'Senin payın tamam. {name} bitirene dek yanında kal',
  decoyNear: '{name} ile birlikte ara: {animal}',
  decoyLure: 'Senin peşinde! Oyala, {animal} saldırırken {dash} ile sıyrıl',
  decoyStrike: 'Şimdi vur: {animal} {name} ile meşgul, {attack}',
  clusterNear: 'Petekte {name} ile yan yana dur',
  clusterWarm: '{name} ile yan yana {warm} basılı tut',
  harvestGather: '{use} ile topla, nöbeti {name} tutuyor',
  harvestAlone: 'Nöbetçisiz toplanan sayılmaz. {name} ile yan yana kal',
  harvestHide: 'Yağmacı geldi! {name} ilgileniyor, sen uzak dur',
  harvestGuard: 'Nöbet tut: {name} toplarken yanından ayrılma',
  harvestReturn: 'Nöbetçisiz toplanan sayılmaz. {name} seni bekliyor',
  harvestDefend: 'Yağmacıyı kov: ona bak, {attack} basılı tut',
  waitHere: 'Burada bekle, {name} yolda',
  carryTake: 'İniş tahtasındaki dalın parlayan ucuna git',
  carryHold: 'Ucunu bırakma: {name} öteki ucu tutana dek bekle',
  carryCatch: 'Yükü {name} tek başına tutuyor: altına uç, sarkan ucu yakala',
  carryBring: 'Altın halkadan geçirin, {name} ile yan yana kal',
  carryDrop: 'Işık sütununa götürün, yük orada kendiliğinden düşer',
  lanternPick: '{use} ile topla, ışığı {name} tutuyor',
  lanternDark: 'Karanlıkta toplanan sayılmaz. Işığa git: {name} taşıyor',
  lanternShine: 'Işık sende: {name} toplarken yanından ayrılma',
  lanternNear: '{name} karanlıkta kaldı, ışığı götür',
  convoyMeet: 'Kovanın önünde {name} ile buluş',
  convoyLead: 'Önden uç, altın halkadan geç. Acele etme, yavrular ardında',
  convoyPause: 'Burada bekle, hepsi henüz yanında değil',
  convoyFollow: 'En arkadan uç, yavruları gözle. En önde {name} var',
  convoyFetch: 'Biri yolunu şaşırdı: yanına uçup dokun, geri dönsün',
  duetMeet: 'Kovan ağzının önündeki tahtaya kon',
  duetBeat: 'Vuruş sende: {use} basılı tut, parlak bölgede bırak',
  duetListen: 'Bu vuruş {name} için, sonraki senin',
  contestStart: 'Başlangıca uç, {name} ile orada buluş',
  contestReady: 'Hazır ol ve burada kal, birazdan başlıyor',
  ringraceFly: '{name} ile yarış: altın halkadan geç, {dash} hız verir',
  pollenracePick: 'Toplayabildiğin kadar polen topla: yanıp sönen çiçekte {use} basılı tut',
  tagChase: 'Ebe sensin! {name} kaçıyor, ona dokun',
  tagFlee: 'Ebe {name}: uzak dur, {dash} ile sıyrıl',
  tagOutside: 'Çok uzaktasın, burada saniyelerin sayılmaz. Işık sütununa dön',
};

export const work: Messages['work'] = {
  nectar: 'Nektar iç',
  pollen: 'Polen topla',
  water: 'Su al',
  resin: 'Reçine kopar',
  eat: 'Bal ye',
  storeNectar: 'Nektarı boşalt',
  storePollen: 'Poleni yerleştir',
  clean: 'Hücreyi temizle',
  feedLarva: 'Larvayı besle',
  build: 'Petek ör',
  ripen: 'Balı olgunlaştır',
  give: '{name} adlı arıyı besle',
  giveUnnamed: 'Bu arıyı besle',
  ask: 'Besin iste',
  rescue: 'Hayata döndür',
  propolis: 'Girişi sıva',
  feedQueen: 'Kraliçeyi besle',
  groom: '{name} adlı arıyı temizle',
  groomUnnamed: 'Bu arıyı temizle',
  feedNest: 'Larvaları besle',
  secretion: 'Larva salgısı iç',
  cool: 'Suyu peteğe yay',
  eatPollen: 'Polen ye',
  emerge: 'Kapağı kemir',
  drinkSap: 'Özsu iç',
  rest: 'Çiy yala, dinlen',
  dew: 'Çam balı yala',
  take: 'Çöpü yüklen',
  loot: 'Bal çal',
  repair: 'Gözü onar',
  royal: 'Kraliçe adayını besle',
  uncap: 'Bal gözünü aç',
  snow: 'Karı temizle',
  thaw: '{name} adlı arıyı ısıt',
  thawUnnamed: 'Bu arıyı ısıt',
  draw: 'Bal al',
  warm: '{name} üşümüş, ısıt',
  fan: 'Kanat çırp',
  aBee: 'Bir arı',
};
