import type { GuideMessages } from '../types.ts';

export const tr: GuideMessages = {
  page: {
    skip: 'İçeriğe geç',
    chapters: 'Bölümler',
    search: 'Rehberde ara',
    noResults: 'Sonuç yok',
    play: 'Oyna',
    title: 'Oyun rehberi',
    subtitle: 'Kovanda ve çayırda bilmen gereken her şey: görevler, hayvanlar, mevsimler ve hayatta kalmanın yolları.',
    back: 'Kovana dön ve oyna',
    metaTitle: 'COLONYTE Rehberi: görevler, hayvanlar, harita',
    metaDescription:
      'COLONYTE oyun rehberi: kontroller, bütün görevler, bölgeler, çiçek takvimi, avcılar, yetenekler, eşek arısı ve hayatta kalma.',
  },
  labels: {
    where: 'Yeri',
    damage: 'Darbesi',
    warning: 'Uyarı payı',
    health: 'Canı',
    skill: 'Ustalık',
    task: 'Görev',
    whatToDo: 'Ne yapılır',
    danger: 'Tehlike',
  },
  units: {
    seconds: 'sn',
    minutes: 'dk',
  },
  chapters: {
    start: 'Başlangıç',
    hive: 'Kovan',
    meadow: 'Çayır',
    tasks: 'Görevler ve gelişim',
    danger: 'Tehlikeler',
    hornet: 'Eşek arısı',
    more: 'Diğer',
  },
  sections: {
    start: 'İlk üç dakika',
    screen: 'Ekranda ne var',
    couch: 'Tek ekranda iki kişi',
    survive: 'Hayatta kalmak',
    life: 'Ömür ve meslekler',
    way: 'Kovanda yön bulmak',
    cells: 'Petek gözleri',
    queen: 'Kraliçe, kuluçka ve bal',
    year: 'Koloninin yılı',
    dance: 'Dans ve işaretler',
    map: 'Harita ve bölgeler',
    flowers: 'Çiçekler',
    seasons: 'Gün, hava ve mevsimler',
    tasks: 'Bütün görevler',
    abilities: 'Düzey ve yetenekler',
    lineage: 'Soy',
    together: 'Birlikte oynamak',
    family: 'Aileler ve haftalık hedefler',
    league: 'Bal Ligi',
    events: 'Koloni olayları',
    creatures: 'Avcılar ve avlar',
    combat: 'Dövüş',
    death: 'Yaralanma, ölüm ve yeniden doğuş',
    hornet: 'Eşek arısı olarak oynamak',
    questions: 'Sık sorulanlar',
    source: 'Kaynak kodu',
    chat: 'Sohbet',
    news: 'Yenilikler',
  },
  start: {
    intro:
      'Üyelik yok. Ad yazıp doğarsın ve bir petek gözünün içinde uyanırsın. Oyun ilk işleri sırayla öğretir. Birini kendiliğinden yaparsan ders sonrakine geçer.',
    work: 'İşler {use} ile yapılır ve her iş yeni bir basış ister. Tuşu basılı tut, halka parlak bölüme girince bırak: iş hemen biter, daha çok ustalık ve biraz enerji kazanırsın. Bırakmazsan iş yavaş biter ve az kazandırır, erken bırakırsan boşa gider. Çiçekte olduğu gibi halkada parlak bölüm yoksa dolana kadar bırakma. Çiçeğe ya da göze kendin gidersin; son adımda {use} arını kondurur.',
    protectionTitle: 'Yeni oyuncu koruması',
    protection:
      'Oyunda geçirdiğin ilk {hours} saatte eşek arıları ve yağmacı arılar sana dokunmaz, onları kim yönetirse yönetsin. Derslerin bitmediyse koruma biraz daha sürer. Birini sokarsan {minutes} boyunca sana karşılık verebilir. Çayırın hayvanları seni baştan avlar, ama önce {share} güçle vururlar; {hours} saat içinde tam güçlerine çıkarlar.',
  },
  controls: {
    action: 'İş',
    keyboard: 'Klavye ve fare',
    touch: 'Dokunmatik',
    gamepad: 'Oyun kolu',
    or: 'ya da',
    hold: 'basılı tut',
    leftThumb: 'Sol başparmak',
    rightThumb: 'Sağ başparmak',
    twoFingers: 'İki parmak',
    onScreen: 'Ekrandaki düğme',
    inPause: 'Mola menüsü',
    note: 'Klavye tuşlarını Ayarlar → Kontrol bölümünden değiştirebilirsin. Fare tekerleği ya da ekranın sağında iki parmak kamerayı yakınlaştırır.',
    pause:
      '{pause} mola menüsünü açar: enerjin, canın ve ısın, parti, ayarlar, kontroller, bu rehber, başka cihazların ve ikinci oyuncunun yeri orada. Çayırda hayat bu sırada sürer, önce güvenli bir yere kon. Sohbet, harita ya da Bal Ligi açıkken Esc yalnız onu kapatır.',
    pad: 'Bir oyun kolu bağla ve herhangi bir tuşuna bas. Ondan sonra bütün yazılar kolun tuşlarını gösterir, klavyeye ya da fareye dokununca klavye tuşları geri gelir. Menülerde {continue} seçer, {close} geri döner, üst kenardaki tuşlar sekme değiştirir. Yazı yazmak için ekranda bir klavye açılır. Görev ve yetenek kartlarını yön tuşunun solu, üstü ve sağıyla seçersin.',
    padSettings:
      'Ayarlar → Kontrol içinde kolun kendi bölümü var: iki tuşun yerini değiştir, bakış hızını ve çubukların ölü bölgesini ayarla, çubukları değiş tokuş et, tuş resimlerini seç. Kolun ekranda yazandan farklı iş yapıyorsa “Tuşları tanıt” her tuşu bir kez sorar. Kolun bağlantısı koparsa oyun molaya geçer.',
  },
  screen: {
    card: 'Görev kartı',
    cardNote: 'Ne yapacağın, ne kadarının bittiği ve hedefin uzaklığı.',
    compassNote: 'Görevin ve kovanın yönü. Yolu gösteren oklar da ara sıra belirir, {vision} açıkken hep görünür.',
    colony: 'Koloni',
    colonyNote: 'Mevsim, saat, nüfus, bal, çevredeki eşek arıları ve Bal Ligi’ndeki yerin.',
    mapNote: 'Çevrenin, kovanda da üç peteğin kuş bakışı görünümü. {map} bütün bölgeleriyle çayırın haritasını açar.',
    gauges: 'Beden göstergeleri',
    gaugesNote:
      'Enerji, can, ısı; üstte kursak ve polen sepeti. Damla, sıradaki arı sütüne kaç görev kaldığını sayar. Yeteneklerinin arkasındaki hücre, yenisine giderken dolar.',
    dash: 'Atılma',
    dashNote: 'Hücre dolunca yeniden atılabilirsin.',
    marker: 'Hedef işareti',
    markerNote:
      'Yapılacak yeri gösterir. Çiçek ya da hücre de yanıp söner. İçi boş işaret, yolun peteği dolaştığı yerde durur.',
    prompt: 'Yapabileceğin iş',
    promptNote: 'Yakınındaki şeyle ne yapacağın ve hangi tuşa basacağın.',
    alt: 'Oyun ekranı',
  },
  couch: {
    intro:
      'İki kişi aynı ekranda oynayabilir: başlangıç ekranında “İki kişi oyna”yı ya da mola menüsünde “İkinci oyuncuyu ekle”yi seç. Ekran sol ve sağ yarıya ayrılır. Her yarının kendi arısı ve menüleri vardır, yani biriniz haritaya bakarken öteki dövüşebilir. İkinci oyuncu birincinin yanında başlar ve hemen partisine girer.',
    shared:
      'Görevleriniz ortaktır: iki yarının arasındaki bant ne yaptığınızı gösterir, birinizin yaptığı ikiniz için de sayılır. Birlikte yapabileceğiniz her şeyi {together} gösterir.',
    alt: 'İkiye ayrılmış ekran: solda çayırın üstünde uçan bir arı, sağda peteğin üstünde bir arı, ortada ikisinin görevini gösteren bant',
    caption:
      'İkinize tek görev: biriniz nektar toplar, öteki peteğe boşaltır. Her yarı, önündeki oyuncunun tuşlarını gösterir.',
    devicesTitle: 'Kim neyle oynuyor',
    devices:
      'Biriniz klavye ve fareyi, öteki oyun kolunu alır ya da ikiniz de oyun koluyla oynarsınız. Boştaki bir kolun tuşuna basınca kol, oyuncu bekleyen yarıya geçer. Ayarlar → İki kişi bölümünde cihazlar el, yarılar yer değiştirir. Bir kolun bağlantısı koparsa yalnız onun yarısı molaya geçer. Biriniz çıkınca öteki yarı bütün ekrana yayılır ve oyun sürer.',
    earsTitle: 'Herkese bir kulak',
    ears: 'Bir çift kulaklığı paylaşın: sol kulak yalnız sol yarıyı, sağ kulak yalnız sağ yarıyı duyar. İki hoparlörde de böyledir. Ayarlar → İki kişi bölümünde kulakları tek tek dinleyebilir, yerlerini değiştirebilir ya da ikisinde de her şeyi duyabilirsiniz.',
    peopleTitle: 'Bir tarayıcıda birkaç kişi',
    people:
      'Bir tarayıcıyı en çok {n} kişi paylaşabilir. Herkesin kendi hayatı, adı ve ayarları olur. Başlangıç ekranının üstündeki ad, burada oynayanların listesini açar. Misafir, pencere kapanınca unutulur.',
    childTitle: 'Çocuk profili',
    child:
      'Yanında oynayan küçük çocuklar için: sohbet ve sıralama yok, yabancılar çağıramaz, ad listeden seçilir ve çocuk hep arı olur. Düşmanlar yarı hasar verir, oyuncuların yönettiği eşek arıları onu avlayamaz. Profili yalnız bir büyük kapatabilir: oyun bir çarpma sorusu sorar.',
    tvTitle: 'Televizyonda',
    tv: 'Bilgisayarı HDMI kablosuyla bağla ve televizyonun oyun modunu aç, yoksa her hareketi geç görürsün. Sonra Ayarlar → İki kişi bölümünde “Televizyon”u aç: her şey büyür ve kenarlardan uzaklaşır. Televizyonun kendi tarayıcısı ve kablosuz yansıtma iki görüntü için fazla yavaştır.',
  },
  survive: {
    intro: 'Bir arının üç derdi vardır: yakıtı, ısısı ve kanatları.',
    symptom: 'Belirti',
    why: 'Neden',
    energyWhy: 'Uçmak enerji yakar, hızlanmak yaklaşık üç kat fazla yakar. Yük de tüketimi artırır.',
    energyDo:
      'Çiçekten nektar iç, kovanda bal ye ya da bir bakıcıdan besin iste. Hiçbiri yakında değilse kon ve {use} basılı tut: arın çiy yalayıp {limit} enerjiye kadar toparlanır. Bu {seconds} saniye kadar sürer.',
    cold: 'Üşüme',
    coldWhy: 'Göğüs {takeoff} °C altındaysa kalkamazsın, {sustain} °C altında havada kalamazsın.',
    coldDo:
      'Bir kez {up} yeter: ısınana kadar titrer, sonra kalkarsın. {warm} uçmadan ısıtır. Çiçekte çalışmak, güneş ve uçmak kuru bir arıyı sıcak tutar. Gece, kış ve yağmur üşütür.',
    hot: 'Aşırı ısınma',
    hotWhy: 'Sıcak günde uzun süre hızlı uçmak.',
    hotDo: 'Konup dinlen ya da su al. Kursağındaki su seni soğutur.',
    wet: 'Islanma',
    wetWhy: 'Yağmur ve göl. Çok ıslanan arı uçamaz.',
    wetDo:
      'Bir kez {up} yeter: kanatlarındaki suyu silkelersin. Yağmurda çabuk ıslanırsın, ağaç altına ya da kovana sığın.',
    healthWhy: 'Saldırı, zehir, soğuk ve aşırı ısı.',
    healthDo: 'Kovanda hızla iyileşirsin. Başka bir arının seni temizlemesi ya da beslemesi de can verir.',
    wings: 'Kanat yıpranması',
    wingsWhy: 'Uçtukça birikir, geri gelmez. Hızlı uçuş ve erken yaşta tarlacılık hızlandırır.',
    wingsDo: 'Gerekmedikçe hızlanma. Yaşlı arı daha yavaş uçar.',
    hungerNote:
      'Açlık tek başına oyuncuyu öldürmez. Canın 15’in altına açlıktan inmez, konup dinlenerek her zaman toparlanabilirsin.',
    takeoffTitle: 'Arın kalkmıyorsa',
    takeoff:
      'Bir kez {up} yeter. Arın ya kalkar ya da oyun onu yerde tutan şeyi hemen yazar. Üşüyen, ıslanan ya da sersemleyen arı hazır olunca kendiliğinden kalkar, yeniden basman gerekmez. Havadayken aynı sözler seni inmek zorunda kalmadan önce uyarır.',
    message: 'Ekranda yazan',
    outcome: 'Sonra ne olur',
    coldThen: 'Arın yeterince ısınana kadar titrer. Birkaç saniye sürer.',
    wetThen: 'Kanatlarındaki suyu silkeler, bu da birkaç saniye sürer.',
    stunnedThen: 'Sert bir darbeden sonra kendine gelir.',
    tiredThen: 'Enerjisi bitmiştir. {use} basılı tut: üstünde durduğu çiçekten içer ya da dinlenir.',
    clungThen: 'Yalnız eşek arısında: gövdene tutunan arılar seni yerde tutar. {dash} ile silkelen.',
  },
  hive: {
    days: '{from}–{to}. gün',
    life: 'Bir arı günü {day}, bütün ömür {n} arı günü, yani {total} etkin oyundur. Çıkınca arın hücresinde uyur ve yaşlanmaz.',
    age: 'Yaş işleri kilitlemez, verimi belirler. Yaşına uygun işi tam hızda, diğerlerini dörtte üç hızda yaparsın. İlk dakikandan itibaren uçabilirsin.',
  },
  way: {
    intro:
      'Kovanda yan yana üç petek asılıdır ve arılar her birinin iki yüzünde de çalışır. Peteğinin arka yüzü yalnız bir mum kalınlığı uzaktadır, ama oraya varmak için kenardan dolaşman gerekir.',
    alt: 'Petekte bir arı. Peteğin kenarında, üstünde “Arka yüzde” yazan içi boş bir işaret duruyor',
    caption:
      'Hedef bu peteğin arka yüzünde. Kenardaki işaret nereden dolaşacağını, küçük harita da o yüzü altın rengiyle gösteriyor.',
    mark: 'Altın işarete dümdüz gidebilirsin, arada petek yoktur. İçi boş ve kenarı kesik işaret, yolun dolaştığı kenarda durur. Hedef kendi peteğinin arkasındaysa üstünde “{behind}” yazar. Başka bir petekteyse “{left}”, “{middle}” ya da “{right}” yazar; adlar, kovana girerken gördüğün sıraya göredir.',
    map: 'Küçük harita kovanda üç peteği yukarıdan gösterir, giriş alttadır. Hedefin bulunduğu yüz altın rengi parlar; kendini, arkadaşlarını ve kraliçeyi de görürsün. Görev kartı aynı yeri yazıyla söyler.',
  },
  cells: {
    alt: 'Kuluçka gözleri: yumurtalar, kıvrık larvalar ve kapalı gözler',
    caption:
      'Kuluçka: küçük beyaz yumurtalar, kıvrık larvalar, mumla kapanmış gözler. Sarı çerçeve görevinin gösterdiği gözdür.',
    cell: 'Göz',
    looks: 'Nasıl görünür',
    use: 'Ne yapılır',
    clean: 'Temiz',
    cleanLooks: 'Boş ve parlak.',
    cleanUse: 'Nektar ya da polen boşalt. Kraliçe buraya yumurtlar.',
    dirty: 'Kirli',
    dirtyLooks: 'Koyu taban, mum kırıntısı.',
    dirtyUse: 'Temizle ya da çöpünü dışarı taşı.',
    egg: 'Yumurta',
    eggLooks: 'Küçük beyaz çubuk.',
    eggUse: '{time} sonra larva olur.',
    larva: 'Larva',
    larvaLooks: 'Kıvrık ve beyaz. Aç olan küçülür.',
    larvaUse: 'Arı sütüyle besle. {time} sürer, bakımsız kalan ölür.',
    capped: 'Kapalı kuluçka',
    cappedLooks: 'Mat mum kapak.',
    cappedUse: '{time} sonra yeni bir arı çıkar.',
    royal: 'Kraliçe gözü',
    royalLooks: 'Uzun ve iri. Petekten yer fıstığı gibi sarkar.',
    royalUse: 'İçindeki kraliçe adayını arı sütüyle besle.',
    pollenLooks: 'Renkli, taneli.',
    pollenUse: 'Ye: arı sütü üretirsin.',
    nectarLooks: 'Parlak ve sıvı.',
    nectarUse: 'Üstünde kanat çırp, bala dönsün. Açsan iç.',
    honeyLooks: 'Sırlı, altın rengi.',
    honeyUse: 'Koloninin kışlığı. Açsan ye.',
    worn: 'Kırık',
    wornLooks: 'Mumu çatlak, içinde koyu delikler var.',
    wornUse: 'Mumla onar, bu hâliyle içine bir şey konmaz. Gözler eskidikçe ve ayazda kırılır.',
  },
  queen: {
    alt: 'Kraliçe bir göze yumurtluyor',
    caption: 'Kraliçe orta petekte gezer ve temiz gözlere yumurtlar.',
    hunger:
      'Kraliçe ne kadar iyi beslenirse o kadar çok yumurtlar. Hiç acıkmayan bir kraliçe, aç bir kraliçenin neredeyse iki katı yumurta bırakır. Onu arı sütüyle besle.',
    death: 'Kraliçe ölürse koloni yenisini yetiştirene kadar yumurta olmaz. Buna sen de yardım edebilirsin.',
    warmth: 'Kuluçka 34–35 °C ister. Yazın peteğe su yay, kışın titreyerek ısıt.',
    raised: 'Beslediğin larvadan doğan oyuncu daha güçlü başlar ve seni tanır.',
    panel:
      '{colony} koloninin durumunu Bal Ligi ile yan yana gösterir: nüfus, bal, polen, kuluçka, sıcaklık, giriş sıvası ve kraliçenin bakımı.',
  },
  year: {
    intro:
      'Koloni yıla göre yaşar. İlkbaharda büyür, kovan dar gelince bölünür. Yazın ve sonbaharda depolarını doldurur, kışın çiçekler dönene kadar ısınmaya çalışır. Bir yıl {n} saat sürer.',
    season: 'Mevsim',
    hive: 'Kovanda',
    outside: 'Dışarıda',
    winterHive: 'Arılar bir araya toplanır ve balla yaşar. Kışın ilk haftalarında kraliçe hiç yumurtlamaz.',
    winterOutside: 'İlk çiğdemler açana kadar çiçek yoktur. Eşek arılarının yuvası boştur.',
    springHive: 'Kraliçe en çok bu mevsimde yumurtlar. Mevsimin ortasından sonra kalabalık bir kovan bölünmek ister.',
    springOutside: 'Çiçekler birbiri ardına açar. Genç bir eşek arısı kraliçesi yuvasını kurar.',
    summerHive: 'Kovan en kalabalık hâlindedir, iş de en çok şimdi olur.',
    summerOutside: 'Hemen her çiçek açıktır. Eşek arılarının yuvası avla büyür.',
    autumnHive: 'Kraliçe giderek daha az yumurtlar. Şimdi biriken bal bütün kışa yetmelidir.',
    autumnOutside: 'Ayçiçekleri solar, en son sarmaşık açar. Don, eşek arılarının yuvasını bitirir.',
    swarmTitle: 'Oğul',
    swarm:
      'Arılar kovana sığmaz olunca koloni bölünmek ister. Bu, ilkbaharın ortasıyla yazın ortası arasında olur. Petekte kraliçe adayları büyür, oğulun hazır olup olmadığını {colony} gösterir.',
    leaving:
      'Güneşli bir sabah eski kraliçe, arıların neredeyse yarısıyla yola çıkar. Arılar kovan ağzından dökülür, ağacın gövdesinde sakal gibi toplanır, sonra kovanın arkasındaki bir ağaç kovuğuna uçar.',
    beardAlt: 'Kovan ağzının yanında, ağacın kabuğunda asılı duran yüzlerce arı',
    beardCaption: 'Arılar kraliçelerinin çevresinde toplanır. Birazdan yola çıkarlar, yakınlarında kal.',
    swarmAlt: 'Uçan kraliçenin çevresinde bir arı bulutu, arkada kovan ağacı',
    swarmCaption: 'Kraliçe, arılarının ortasında uçar. Nerede olduğunu pusulan gösterir, kovuğun yolunu o bilir.',
    escort:
      'Kraliçe ancak bir metre yakınında biri varken ilerler. Yalnız kalırsa havada bekler, süre dolunca geri döner ve daha sonra yeniden dener.',
    raiders:
      'Yolda eşek arıları ona üç kez saldırır. Biri yakındayken oğul yarı hızla uçar. Onları sokup kraliçeden uzaklaştır.',
    lost: 'Kraliçe ölürse arıları onsuz eve döner ve o yıl bir daha oğul çıkmaz.',
    won: 'Oğul kovuğa yerleşince kovanda yine yer açılır. Başa genç bir kraliçe geçer, oğulla birlikte uçan herkes 30 ustalık kazanır.',
    ofHornets: 'Oğul çıkınca eşek arısı olan oyunculara da haber gider. Onlar kraliçeyi düşürünce kazanır.',
    queenTitle: 'Yeni kraliçe',
    queenAlt: 'Petekten sarkan bir kraliçe gözü ve yanında arılar',
    queenCaption: 'Kraliçe adayı kendine ait büyük bir gözde büyür. Aday geliştikçe göz uzar.',
    queen:
      'Eski kraliçe gittiyse ya da öldüyse, genç bir kraliçe çıkana kadar yumurta olmaz. Orta petekte aynı anda en çok dört aday büyür. Kimse yardım etmezse bu sekiz dakika sürer. Verdiğin her arı sütü süreyi bir dakikaya yakın kısaltır, en son beslenen aday kraliçe olur.',
    winterTitle: 'Kışı atlatmak',
    winterAlt: 'Kovan ağzında kar',
    winterCaption: 'Kovan ağzına kar dolar. Birinin onu dışarı itmesi gerekir.',
    winter:
      'Kış başladığında depolar dolu olmalı, kalabalık bir koloniye daha çok bal gerekir. Yeterli olup olmadığını {colony} gösterir. Soğukta arılar salkım olur ve titrer. Her salkım ısı kaybeder, en çok da küçük olanı. Deposu boşalan arılar hiç ısıtamaz. Kışın başına gelebilecekler ve yapabileceklerin:',
    snow: 'Kar',
    snowNote: 'Kovan ağzını doldurur, içerisi soğur ve nemlenir. Üstüne konup karı dışarı it.',
    numb: 'Uyuşmuş arılar',
    numbNote: 'Bazı arılar salkımdan ayrılır ve kımıldayamaz hâle gelir. Birinin yanına gidip onu ısıt.',
    sealed: 'Sırlı bal',
    sealedNote: 'Ötekiler için dolu bal gözlerini aç. Açılan her göz salkımı bir süre ısıtır.',
    mild: 'Ilık saatler',
    mildNote: 'Ilık bir günde arılar temizlenmek için uçuşa çıkar. Kuru ve tok olan kışın da uçabilir.',
    frostNote:
      'Hava birden 9 °C soğur. Petekte titre: yan yana titreyenlerin her saniyesi bir buçuk sayılır. Salkımı ısıtan az olursa arılar ve yavrular donar, gözler kırılır.',
    mouseNote:
      'Bal ve polen için içeri girer, gözleri kırar. Dar bir kovan ağzından geçemez, bu yüzden sonbaharda reçine taşı.',
  },
  dance: {
    intro: 'Arılar gibi dansla ve kokuyla anlaşırsınız. Söz gerekince sohbet var.',
    diagram: 'Salınım dansı şeması',
    up: 'Yukarı = güneşin yönü',
    find: 'Verimli bir çiçek yeri bul, kovana dön.',
    begin: 'Peteğin ortasında {dance} ile başla.',
    read: 'Sallanarak yürünen çizginin yönü güneşe göre besinin yönünü, süresi uzaklığını anlatır.',
    follow: 'Arkanda yürüyen oyuncunun haritasında o yer işaretlenir.',
    earn: 'Bir yer için ilk üç tur ve yolu senden öğrenen her arı ustalık kazandırır. Çiçeklere yeniden gidip dönünce dansın yine kazandırır.',
    wheel: '{wheel} çarkı açar. Seçtiğin işaret yakındaki herkese kendi dilinde görünür.',
  },
  map: {
    alt: 'Çayırın haritası',
    honeydew: 'Çam balı',
    north: 'K',
    caption:
      'Harita oyundaki dünyanın kendisinden çizildi. Noktalar gerçek çiçekler, beyaz noktalar örümcek ağları. Bir bölgeye dokununca açıklamasına gidersin.',
    size: 'Dünya {size} × {size} metre. Arı 1,4 santimetre olduğu için bir uçtan bir uca uçmak yaklaşık bir buçuk dakika sürer.',
  },
  zones: {
    clover: 'Kovanın önü. Nektar için en güvenli yer.',
    lavender: 'Bol nektar, ama çiçeklerin arasında peygamberdeveleri bekler.',
    poppy: 'Nektarı yok, poleni çok. Kertenkele alçaktan uçanı kapar.',
    sunflower: 'En verimli çiçekler. Boyları uzun, yolu uzak.',
    daisy: 'Hem nektar hem polen. Yengeç örümceklerine dikkat.',
    garden: 'Saksılar, çit ve kuş banyosu. Bazı sabahlar ilaçlanır.',
    pond: 'Su burada. Üstüne konabileceğin sazlar var. Kurbağalar nilüferlerde, yusufçuklar havada.',
    forest: 'Reçine, çam balı ve sarmaşık. Ağlar, karıncalar ve eşek arısı yuvası da burada.',
  },
  flowers: {
    none: 'yok',
    calendar: 'Çiçek takvimi',
    flower: 'Çiçek',
    intro:
      'Her çiçek kendi mevsiminde açar. Boşalan çiçek birkaç dakikada yeniden dolar. {vision} arı görüşünü açar: dolu çiçeklerin morötesi izleri parlar.',
    gold: 'Ara sıra yakınındaki bir çiçekte altın çiy parlar, onu yalnız sen görürsün. En geç {n} farklı çiçekte bir çıkar ve ona ulaşmak için {seconds} saniyen olur. {xp} ustalık, {energy} enerji ve {hp} can verir.',
    haul: 'Bir uçuşta {from} farklı çiçekten sonra prim başlar ve {full} çiçeğe kadar her yeni çiçekte daha hızlı büyür. Yükünü kovana bırakınca ödenir. Yolda yere düşersen primi ve yükünün yarısını kaybedersin. Baştaki derslerde bu kural geçmez.',
  },
  gathering: {
    title: 'Toplamak ve boşaltmak',
    flower:
      'Bir çiçeğe kon ve {use} basılı tut. Tuşun çevresindeki halka dolar, aldığın her yudum göstergesine uçar. Halka dolup onay işareti çıkınca çiçekte sana göre bir şey kalmamıştır: “{empty}”. Gitmeye değer sıradaki çiçek kısa süre parlar.',
    full: 'Yerin kalmayınca “{nectar}” ya da “{pollen}” yazar ve kovanın işareti dönüş yolunu gösterir.',
    store:
      'Petekte tek basış nektarı da poleni de boşaltır, biraz ötedeki boş gözlere de. Su, reçine, çam balı, yemek ve dinlenmek de aynı şekilde biter.',
  },
  seasons: {
    length:
      'Bir gün {day} sürer, {night} kadarı gecedir. Bir yıl {n} saattir ve herkes için aynıdır. Kış Türkiye saatiyle 01, 05, 09, 13, 17 ve 21’de başlar.',
    night:
      'Gece serindir ama yalnız durduğunda üşürsün. Ay ve açık çiçekler yolunu aydınlatır, ateş böcekleri seni nektar dolu çiçeklere götürür, güveler kovana gelir. Öteki toplama işleri sabahı bekler, bir arkadaşın sana fener tutmadıkça.',
    rain: 'Yağmur kanatları ağırlaştırır. Gökyüzü kararınca dönmeye başla.',
    winter: 'Kışın ilk çiğdemler açana kadar çiçek olmaz. Kuru ve toksan yine de uçabilirsin.',
    colony: 'Mevsimlerin kovan için ne anlama geldiği “Koloninin yılı” bölümünde yazılı.',
  },
  tasks: {
    farZone: 'uzak bölge',
    byZone: 'Bölgeye göre',
    intro:
      'Görev bitince üç seçenek gelir. Rakam tuşuyla ya da dokunarak seçersin; seçmezsen ilki başlar. Görevler yaşına, mevsime, havaya ve koloninin ihtiyacına göre değişir.',
    streak:
      'Art arda görev bitirmek seri yapar, her halka ödülü {share} artırır (en çok 5). Görev atlamak ya da yere düşmek seriyi sıfırlar. Beğenmediğin görevi {skip} ile değiştir.',
    levels: 'Her meslekte 5 düzey vardır ({levels} ustalık), her düzey o işi {share} hızlandırır.',
    abilities:
      'Yetenekler bu ömürde kazandığın ustalıkla gelir, hangi işten olursa olsun: {at} ustalıkta üç yetenekten birini seçersin. Miras aldığın yetenek ilkinin yerini tutar. Bir ömürde {n} yeteneğe yer vardır, soy seviyen {more} yer daha açar.',
  },
  lively: {
    title: 'Hareketli görevler',
    intro:
      'On görevin yedisi kovanın dışındadır, gündüz de gece de. Sıradaki görev senden hep bir öncekinden başka bir şey ister. En sık buradakiler gelir. Her birinin kendi hayvanı, arısı ya da yeri vardır. Hepsini tek başına da partinle birlikte de yapabilirsin.',
    home: 'Kovandaki hareketli görevler',
    outside: 'Çayırdaki hareketli görevler',
    night: 'Gece görevleri',
    youngAlt: 'Altın halkaya uçan bir arı ve yanında üç genç arı',
    youngCaption: 'Yavruların ilk uçuşu: yanında uçarlar, halka hepsi yanındayken sayılır.',
    lightsAlt: 'Gece bir ateş böceğini izleyen arı, çevrelerinde parlayan çiçekler',
    lightsCaption: 'Ateş böceği yolu: ışık önden gider ve seni bekler, çiçekler karanlıkta parlar.',
  },
  synergies: {
    title: 'Birlikte çalışan yetenekler',
    intro:
      'Birbirine uyan iki yetenek ek bir etki açar. Yeni yeteneğin kartı bir çifti tamamlıyorsa bunu yazar; miras aldığın yetenek de sayılır.',
  },
  lineage: {
    intro:
      'Arı ölür, soyu kalır. Bal arısı ve eşek arısı olarak yaşadığın bütün ömürlerin puanı toplanır ve hiç düşmeyen bir seviye olur. Soy penceresi başlangıç ekranından, mola menüsünden ve Yaşam Kartı’nın yanından açılır.',
    alt: 'Dallarıyla miras ağacı',
    caption: 'Her dal, puanlarının şu anda ne işe yaradığını yazar. İki büyük hücre dalın armağanlarıdır.',
    level: 'Seviye',
    points: 'Puan',
    places: 'Bir ömürde {n} yeteneğe yer vardır. {first}. seviye bir yer daha açar, {second}. seviye bir tane daha.',
    treeTitle: 'Miras ağacı',
    tree: 'Her seviye hem arının hem eşek arının ağacına birer puan getirir, ta ki bütün dallar dolana kadar: arının ağacı {bee}. seviyede, üç dallı eşek arısı ağacı {hornet}. seviyede dolar. Puanları istediğin zaman dağıtırsın. İki ömür arasında, yani Yaşam Kartı’nda ve ilk hücrenden çıkana kadar hepsini geri alıp başka bir yol deneyebilirsin.',
    strength:
      'Dolu bir ağaç arını dövüşte yaklaşık dörtte bir güçlendirir. Tam zamanında bir sıyrılış yine de daha çok iş görür.',
    fair: 'Soyu seninkinden {n} seviyeden fazla düşük olan bir oyuncuyu yenmek puan getirmez.',
    notebook:
      'Defter, ilk kez gördüğün ve yaptığın her şeyi tutar, toplam {n} kayıt. Her kayıt soyuna puan kazandırır ama Bal Ligi’nde sayılmaz. Eksik kalan özel anlara nasıl ulaşacağını da söyler.',
    page: 'Sayfa',
    entries: 'Kayıt',
    each: 'Kayıt başına puan',
    album: 'Bitirdiğin her ömrün kartı albüme girer: son {latest} ömrün ve en iyi {best} ömrün.',
    looks: 'Bazı seviyeler arına ve eşek arına yeni bir görünüm açar. Herkes görür, kimseye üstünlük sağlamaz.',
    opens: 'Açıldığı seviye',
  },
  together: {
    intro:
      'Partide yan yana oynayan iki oyuncu arasında bir bağ büyür. Bağ arılarınıza değil, ikinize aittir: her ömürden sonra kalır, aylarca oynamasanız da azalmaz.',
    alt: 'Altın bir halkanın önünde yan yana iki arı',
    caption:
      'Bayrak yarışı: altın halkadan sen, kendi rengindeki halkalardan öteki oyuncu geçer. Adın altındaki beş küçük hücre bağın gücünü gösterir.',
    grow: 'Aranızda en çok {metres} metre varken geçen her dakika 1, iki kişilik etkinlik {task}, ortak görev {shared}, kurtarma {rescue}, ötekini ısıtmak {warmth} puan getirir. Birinizin hiçbir şey yapmadığı dakika sayılmaz.',
    step: 'Basamak',
    points: 'Puan',
    gift: 'Ne kazandırır',
    sharedTitle: 'Ortak görevler',
    shared:
      'Aynı ekranda baştan itibaren göreviniz aynıdır. Hanginiz ne yaparsa ikiniz için de sayılır, yani biriniz toplarken öteki boşaltabilir. İki oyuncuda çoğu hedef, tek oyuncudakinin {n} katıdır: her birinize daha az iş düşer. Sonunda yardım eden herkes ödülün tamamını alır. Yardım edenin en çok {metres} metre yakınında olan ve son {seconds} saniyede bir şey yapmış olan da alır.',
    sharedStrip:
      'İki yarının arasındaki bant görevi gösterir. Her biriniz çubuğu kendi tarafından doldurursunuz, iki renk buluşunca görev biter.',
    sharedParty:
      'Ayrı ekranlarda oynayan bir parti de bunu yapabilir: “Birlikte” penceresinde “{share}” seçeneğini açın. Biriniz oyunda yeniyse ilk dersleri birlikte yaparsınız. Hücreden çıkmak gibi, kimsenin başkasının yerine yapamayacağı bir iş ötekilerin kartında “{escort}” adıyla durur: ödül için yanında kalmak yeter.',
    warmingTitle: 'Arkadaşını ısıtmak',
    warming:
      'Partinden biri uçamayacak kadar üşüyünce parti listesinde “{cold}” yazar. Yanına konup {use} basılı tut: ikiniz de titrersiniz, birkaç saniye sonra arkadaşın yeniden uçabilir. Ondan sonraki {seconds} saniye boyunca ikiniz de çok daha yavaş soğursunuz; birbirine sokulan arkadaşlar da öyle. Eşek arıları da bunu yapabilir.',
    tasksTitle: 'İki kişilik etkinlikler',
    tasks:
      '{together} “Birlikte” penceresini açar. İkinizin şu an yapabileceği her şey orada durur, ötekilerin neyi beklediği de yazar. Kolda işaret çarkının ortası, her cihazda mola menüsü aynı pencereyi açar. Aynı ekranda etkinlik biriniz seçer seçmez başlar, ayrı ekranlarda önce ötekine sorulur. İkiniz de aynı görevin birer bölümünü alırsınız, kendi görevleriniz o sırada bekler, sonunda ödülün tamamı ikinize de verilir. Yan yana geçen {time} sonunda oyun kendiliğinden bir etkinlik önerir.',
    loadAlt: 'İki arı papatyaların üstünde yan yana uçuyor, bir dalı iki ucundan tutuyor',
    loadCaption: 'Ağır yük: her biriniz bir ucundan tutarsınız, dal ancak birlikte uçarsanız eve varır.',
    end: 'Bunun için {time} süreniz var. {skip} etkinliği ikiniz için de bitirir. Biriniz ölürse ya da bağlantısı uzun süre koparsa etkinlik yine sona erer.',
    contestsTitle: 'Dostça yarışlar',
    contests:
      'Bunlarda birbirinize karşı oynarsınız. Arılarınızın gücü ne olursa olsun ikiniz de eşit hızda uçarsınız, kim kazanırsa kazansın ödülün tamamını ikiniz de alırsınız. Skorunuz bağ penceresinde durur.',
    who: 'Kimler için',
    relay:
      'Süre ilk halkada başlar. Biriniz uçarken öteki, ondan sonraki halkaya doğru yola çıkmış olur. En iyi süreniz bağınızda saklanır.',
    mouth: 'Kursağını ilk yarılayan verir. Petekte yüz yüze durursunuz, veren {use} basılı tutar.',
    find: 'Birinizin iyi bir çiçek yeri bilmesi gerekir. Dansın {n} turundan sonra ikiniz de oraya uçup toplarsınız.',
    decoy: 'Vuruş ancak hayvan ötekinin peşindeyken sayılır. Hayvanın peşine düştüğü kişi {dash} ile sıyrılır.',
    cluster: 'Kış, gece ve yağmur için. Petekte yan yana durun, ikiniz de {warm} basılı tutun.',
    harvest: 'Nöbetçi {distance} cm’den uzaktayken toplananlar sayılmaz. Yağmacıyı {n} iğne kovar.',
    carry:
      'Yük sizi yavaşlatır, ötekinden uzaklaşan daha da yavaşlar. Aranız {distance} cm’yi geçerse biriniz dalı elinden kaçırır ve o ucun yeniden yakalanması gerekir.',
    lantern: 'Gece içindir. Işık {distance} cm uzağa yeter, dışında toplanan sayılmaz.',
    convoy:
      'Halka ancak yavruların hepsi yanınızdayken sayılır. {n} kez biri yolunu şaşırır: en arkadaki yanına uçup ona dokunur.',
    duet: 'Toplam {n} vuruş. Kaçan vuruş sayılmaz ve sıra ötekine geçer.',
    ringrace: 'Ötekinin renginde parlayan halka, onun ne kadar ilerlediğini gösterir.',
    pollenrace: 'Sepetlerin dolması kimseyi durdurmaz: toplanan hemen tartılır.',
    tag: 'Bir dokunuştan sonraki {n} saniyede kimse yakalanamaz. Alan, ışık sütununun {distance} cm çevresidir: daha uzakta saniyelerin sayılmaz.',
    adventures:
      'Macera, iki arının dört bölümlük hikâyesidir ve her bölümü iki kişilik bir etkinliktir. “Birlikte” penceresinde kendi sayfaları var. Bir bölüm bitince oyun sürdürmek isteyip istemediğinizi sorar. Orada bırakıp haftalar sonra da sürdürebilirsiniz: her hikâyede kaldığınız yer ikinizin kaydında durur.',
    adventuresEnd:
      'Hikâyenin sonunda ikiniz de başka hiçbir yerde bulunmayan bir çiçek takabilirsiniz, bağınız {n} puan daha kazanır ve ikinizin albümüne iki arının resmi olan bir sayfa eklenir. Her hikâye yeniden oynanabilir.',
    storyAlt: '“{story}” hikâyesinin albüm sayfası: aynı çiçeği takmış iki arı, altlarında dört bölüm',
    story: 'Hikâye',
    chapters: 'Konusu ve bölümleri',
    flower: 'İkinize gelen çiçek',
    storyTasks:
      'Bölümlerin çoğu bildiğiniz etkinliklerdir, yalnız başka bir yerde ya da başka kurallarla. Şu üçü ise yalnız hikâyelerde var:',
    trail:
      'Her birinizin {n} izi var. Bir ize {distance} cm’den yakın kısa bir süre dur, sıradakinin yerini kokudan anlarsın.',
    care: 'Kursağını ilk yarılayan besler. Öteki, kardeşin en çok {distance} cm yanında durup titrer.',
    wake: 'İkinizin de aynı arıyı ısıtması gerekir, ikinciniz en geç {n} saniye sonra.',
  },
  family: {
    intro:
      'Parti, oyundan çıkınca biter. Aile kalır: bir ay sonra da yerindedir, onun için yaptığınız her şeyle birlikte. Bir ailede en çok {n} oyuncu olur, bal arısı da eşek arısı da aynı ailede yer alabilir.',
    alt: 'Petekte bir mum mühür, çevresinde parlayan hücreler ve yanında uyuyan arılar',
    caption:
      'Bir ailenin petekteki köşesi: mührü, her seviye için parlayan bir hücre ve o sırada oynamayan üyeler, yan yana uykuda.',
    foundTitle: 'Aile nasıl kurulur',
    byHand:
      'Mola menüsünde “{family}”yi seç, aileye bir ad ve bir mühür ver. Aynı pencereden partindekileri, arkadaşlarını, aynı evdekileri ve kendi tarafındakileri çağırabilirsin. Kabul etmek için {seconds} saniyeleri var.',
    byOffer:
      'Kendiliğinden de başlar: aynı evde {home}, başka yerdeki biriyle {apart} yan yana oynadığınızda oyun ikinize de bir aile olmak isteyip istemediğinizi sorar. Her birinizin tek tuşa basması yeter.',
    head: 'Aileyi kuran kişi aile büyüğüdür, adı ve mührü o değiştirir. Aile büyüğü ayrılırsa yerine ailede en uzun süredir bulunan kişi geçer. Çocuğu aileye aynı evden biri alır. Çocuk tek başına ayrılamaz, onu aileden ancak aile büyüğü çıkarabilir.',
    cornerTitle: 'Petekteki köşeniz',
    corner:
      'Ailenin mührü kovandaki petekte asılıdır. O sırada oynamayan herkes çevresinde uyur, döndüğünde de orada uyanır. Aile penceresinde “{show}” düğmesine basınca bir işaret seni oraya götürür. Eşek arılarının kendi yuvası olduğu için köşede yalnız bal arıları uyur.',
    levelTitle: 'Ailenin seviyesi',
    levels:
      'Bir üyenin lig için kazandığı her puan aileye de yazılır ve seviye hiç düşmez. Her seviye mührün çevresinde bir hücre daha yakar, en çok {n} hücre. Bazı seviyelerde mührün kenarı daha gösterişli olur:',
    rim: 'Mührün kenarı',
    wax: 'Düz mum',
    leaves: 'Yapraklar',
    silver: 'Gümüş',
    gold: 'Altın',
    light: 'Işık çelenginde altın',
    goalsTitle: 'Haftanın hedefleri',
    goals:
      'Her pazartesi 00.00’da (UTC) sana {n}, ailene bir hedef gelir. Hedefler zaten yaptığın işleri sayar. Kendi hedeflerinin her biri soyuna {points} puan kazandırır. Ailen hedefine ulaşınca yardım eden herkesin soyuna {lineage}, ailenin kendisine {family} puan yazılır. Soy seviyen {level} olana kadar hedefler yarı büyüklüktedir.',
    goalList: 'Ailenin hedefi üye sayısıyla büyür. Kendi üç hedefin bu listeden gelir:',
    goal: 'Hedef',
    who: 'Kimler için',
    everybody: 'Herkes',
    away: 'Bir saatten uzun bir aradan sonra döndüğünde bir kart, sen yokken ailede neler olduğunu anlatır. Ailenin günlüğünde kimin katıldığı, kimin oynadığı ve birlikte neye ulaştığınız yazılıdır.',
  },
  howTo: {
    clean: 'Koyu tabanlı gözler kirlidir. Her göz için yeniden bas, parlak bölümde bırak.',
    groom: 'Işıldayan arıya yaklaşman yeter, o da seni bekler.',
    trash: 'Çöpü al, ağızdan çık, ışık sütununa uç. Kendiliğinden düşer.',
    moth: 'Güve petekte gezer. Üstüne yürüyüp saldırı tuşunu basılı tut.',
    feed: 'Arı sütü gerekir. Bittiyse önce polen gözünden ye.',
    queen: 'Orta petekteki kraliçeye yaklaş. Yakınındayken başka hücre işi araya girmez.',
    give: 'Kursağında nektar varken aç bir arının yanına git. Her basış bir yudum verir.',
    warm: 'Kışın ve soğukta çıkar. Peteğin ortasında titre.',
    royal: 'Yalnız kraliçe adayları büyürken gelir. Büyük gözleri orta petekte asılıdır.',
    thaw: 'Ötekilerden uzakta, kımıldamadan dururlar. Isınan arı salkıma döner.',
    build: 'Örülmüş gözlerin bittiği kenarda çalışılır.',
    repair: 'Mum gerekir. Kırık gözler koyu ve çatlaktır.',
    honey: 'Yarıdan dolu nektar gözünün üstünde kanat çırp.',
    uncap: 'Yalnız kışın gelir. Dolu, altın rengi gözleri ara.',
    snow: 'Kar yağınca gelir. Her basış bir yük karı dışarı iter.',
    airing: 'Ilık kış günlerinde gelir. Işık sütununa uç ve hemen eve dön.',
    guard: 'Kovan ağzına kon ve bekle.',
    resin: 'Orman kenarındaki reçineyi al, kovan ağzına sür.',
    ant: 'İki iğne bir karıncaya yeter.',
    crab: 'Arı görüşünü aç, çiçekteki kızıl izi ara.',
    dodge: 'Uyarı halkası daralırken atıl. İki kez başar.',
    mantis: 'Arkasından yaklaş, sıyrıldıktan sonra vur.',
    lizard: 'Yüksekten yaklaş, zıplayınca sıyrıl.',
    dragonfly: 'Üstüne gelmesini bekle, sıyrıl, peşinden vur.',
    nectar: 'En çok nektar ayçiçeğinde, sarmaşıkta ve lavantada.',
    pollen: 'En çok polen gelincikte ve ayçiçeğinde.',
    trip: 'Kursağın ya da sepetlerin dolunca yük tamamdır.',
    race: 'İlk halkayı geçince süre başlar. Üç parkur var; her birindeki en iyi uçuşun yarı saydam bir arı olarak yanında uçar. Onu geçersen fazladan ustalık kazanırsın.',
    dew: 'Çam gövdesine konulur, çiçek açmasa da bulunur.',
    dance: 'Önce verimli bir çiçek yeri bulmuş olmalısın.',
    water: 'Kuş banyosu insan bahçesindedir.',
    defend: 'Kovana saldırı olunca kendiliğinden gelir.',
    rescue: 'Yakında biri yaralanınca gelir. Süre {n} saniyedir.',
    breeze: '{n} vuruş yeter, her biri öncekinden hızlıdır. Erken ya da geç gelen vuruş sayılmaz.',
    hungry: 'Daha çok parlayan anten yönü gösterir. Koku güçlendikçe larva yakınlaşır.',
    shift:
      'Peteğin girişe yakın alt kenarına konarlar, her biri {n} saniye bekler. Kursağın dolunca önce nektarı depola.',
    inspect: 'Kesin olan yalnız kokudur, ama yağmacı ötekiler gibi yerinde duramaz. Onu kaçırmaya iki iğne yeter.',
    beetle:
      'Senden kaçar. Peteğin kenarına sür, soluklanmak için durmasını bekle ve hemen yanında {use} bas. Uzaktan uzanırsan yalnız ürkütürsün.',
    young:
      'Yanında uçarlar, acele etme. Halka yalnız hepsi yanındayken sayılır. Uzaklaşan yavruya dokununca geri gelir.',
    stray:
      '{n} mor koku bulutunun her birinde bir an kal. İzin sonunda bir taşın üstünde oturur: kursağından nektar ver ya da yanında {warm} basılı tut.',
    scout: 'Burada da yolu antenlerin gösterir. Sonra eve dön ve peteğin ortasında {dance} ile dans et.',
    butterfly: 'Tuş gerekmez, üstüne uçman yeter. Durmadan yön değiştirir: peşinden gitme, önünü kes.',
    cobweb: 'Onu {n} ip tutar, her birine bir kez {use} yeter. Yaklaşınca örümcek yola çıkar. Ağ seni de tutar, değme.',
    skim: 'Sazlar göründükleri kadar katıdır, üstlerine konup dinlenebilirsin. Yolun yanındaki nilüferlerde kurbağalar oturur.',
    lights: 'Seni {n} yerde bekler. Yolun sonundaki çiçek karanlıkta parlar.',
    mothhunt: 'Girişin önünde nöbet tut, karanlıktan çıkan her güvenin üstüne uç. {n} güve yeter.',
  },
  league: {
    intro:
      'Ustalık kazandıran her iş sıralama için puan da kazandırır: 1 ustalık {points} puandır. Yarışa yalnız oyuncular katılır, botlar katılmaz.',
    week: 'Her pazartesi 00.00’da (UTC) sıfırdan başlar, yeni gelen de kazanabilir.',
    all: 'Arı ve eşek arısı olarak yaşadığın bütün ömürleri toplar. Ölünce puan kaybetmezsin.',
    families:
      'Bir ailenin bütün üyelerinin bu hafta kazandıkları. Ailenin {members} üyesi ve {points} puanı olmalıdır. Kötü bir adı oradan şikâyet edebilirsin: birkaç şikâyetten sonra, biri bakana kadar gizlenir.',
    champions:
      'Geçen haftanın birincisi, son {weeks} haftanın ve koloninin son {years} yılının ilk üçü, bir de senin kazandığın kupalar.',
    enter:
      'Sıralamaya {n} puanla girersin. Açılış sayfasında bir oyuncuya dokununca unvanını, mesleğini ve başarılarını görürsün.',
    panel:
      'Oyunda {colony} sıralamayı açar: yerin, sırada kimi geçeceğin ve bunun için hangi görevin yettiği. Sayfalar 1–4 tuşlarıyla değişir. Haftanın ilk yüz oyuncusu adının yanında rozet taşır: üç taç, sonra mor, altın, gümüş ve bronz.',
    tiers: 'İlk yüz oyuncu altı kademededir. Adının yanındaki rozet kademenin rengini taşır:',
    tier: 'Kademe',
    places: 'Sıralar',
    titles: 'Unvanın tüm zamanlardaki puanına göre yükselir:',
    title: 'Unvan',
    resultsTitle: 'Hafta bitince',
    results:
      'Haftanın sıralaması pazartesi kayda geçer. Kaçıncı olduğunu hemen ya da bir sonraki girişinde öğrenirsin, ilk on oyuncu soy puanı kazanır. Haftanın birincisi yedi gün altın bir taç takar ve onu herkes görür. Taç bu sürede çiçeğin yerini alır.',
    crownAlt: 'Bir papatyanın yanında, başında küçük altın taç olan bir bal arısı',
    crownCaption: 'Haftanın tacı. Aynı anda yalnız bir oyuncu takar.',
    championsAlt: 'Şampiyonlar sayfası: geçen haftanın birincisi, önceki haftalar ve koloninin yılları',
    championsCaption: '“Şampiyonlar” sayfası kazananları saklar. Sağda, bu yılın senin için nasıl gittiği yazar.',
    year: 'Koloninin her yılında ikinci bir yarış sürer. {n} saatte bir, kış başlarken biter. O zaman herkes koloninin yılını öğrenir: arıları, balı, oğulları, başarılan olayları ve eşek arılarının yuvasını. Bu yarışta yer almak için {points} puan gerekir.',
    prizes: 'En iyilerin kazandığı soy puanları:',
    prizeOfWeek: 'Hafta',
    prizeOfYear: 'Koloninin yılı',
  },
  surge: {
    title: 'Arı sütü',
    text: 'Her {n} görevde bir damla arı sütü hazır olur. Dersler sayılmaz, görev atlamak da bir şey eksiltmez. {surge} ile içersin: {seconds} saniye boyunca {speed} daha hızlı uçarsın, uçmak enerji harcamaz ve darbeler {damage} daha az acıtır. Yanında tek damla taşırsın, o yüzden anını iyi seç. Diğerleri arkandaki altın kıvılcımları görür.',
  },
  events: {
    intro:
      'Birkaç dakikada bir bütün koloninin ortak işi başlar. Hedef oyuncu sayısına göre büyür. Başarıya katkın varsa ödülü alırsın: +30 enerji, +25 can, +14 ustalık, oğulda +30 ustalık. Arın olay bitmeden ölse bile katkın sayılır.',
    event: 'Olay',
    what: 'Ne olur',
    time: 'Süre',
    flow: 'Bir tarla bal damlatıyor. Orada topladığın her öz sayılır.',
    swarm: 'Bir tarla üstünde yusufçuklar avlanıyor. Vur ya da sıyrıl.',
    storm:
      'Fırtına her yandan kovana yaklaşır, {warning} saniye önce haber verilir. Dışarıda kalanın canı yavaşça azalır ama son {floor} cana dokunmaz. Sonunda kovanda olan ödülü alır, o zamana dek uçuş primi iki kat sayılır. Haritadaki çember nereye kadar geldiğini gösterir. Derslerdeki yeni oyuncular etkilenmez.',
  },
  creatures: {
    dragonflySwarm: 'yusufçuk sürüsü olayı',
    intro:
      'Saldırıya hazırlanan her hayvanın üstünde daralan bir halka belirir. Halka kapanmadan {dash} ile sıyrıl. Kırmızı işaretli olan senin peşindedir.',
    hornetWhere: 'Kovan girişi, çayır',
    perSecond: 'saniyede 13',
    birdWhere: '2,3 metrenin üstü, gündüz',
    moth: 'Peteği kemirir, sana saldırmaz. Yaklaşınca kaçar. Gece başkaları da girişe uçar.',
    mothWhere: 'Kovan, çoğunlukla gece',
    beetle: 'Balın peşindedir. Kabuğuna iğne işlemez: yakalayıp dışarı taşımak gerekir.',
    beetleWhere: 'Petek, görevi başlayınca',
    butterfly: 'Zararsız ve hızlıdır. Zikzak çizerek kaçar, {n} dokunuştan sonra pes eder.',
    butterflyName: 'Kelebek',
    butterflyWhere: 'Çayır, gündüz',
    robberWhere: 'Kovan girişi, en çok yaz sonunda',
    mouse:
      'Bal yer ve peteği kırar. Öldürülemeyecek kadar büyüktür ama yeterince iğne onu kaçırır. Arkasından sok. Doğrulunca baktığı yerdeki herkesi ısırmak üzeredir, hemen uzaklaş.',
    mouseWhere: 'Kovan, sonbaharın sonundan ilkbaharın başına kadar',
    grub: 'Eşek arılarının avı. Arılar ona dokunmaz.',
    spray: 'İlaç bulutu',
    sprayNote:
      'İnsan bahçesi bazı sabahlar ilaçlanır. 12 saniye önce uyarı gelir, bulut bir buçuk dakikaya yakın kalır. İçindeysen yüksel ya da bahçeden çık.',
  },
  combat: {
    safe: 'dokunulmazlık penceresi',
    cooldown: 'atılma beklemesi',
    counter: 'karşı vuruş gücü',
    counterWindow: 'karşı vuruş fırsatı',
    attack: '{attack} basılı tut: arın baktığın düşmana yönelir ve menzile girince vurur.',
    dodge: 'Tam zamanında {dash}: saldırı boşa gider ve kısa bir süre daha sert vurursun.',
    guard: 'Yürürken {guard} basılı tutmak nöbettir. Isırık {share} az acıtır.',
    behind:
      'Her böceğin sert plakaları vardır. Arkadan sokulan iğne aralarına girer ve {factor} kat hasar verir; önden gelen iğne savuşturulur.',
    breakFree: 'Yakalanırsan ya da ağa düşersen tuşlara art arda bas.',
    ball: 'Tek arı eşek arısını zor yener. {guard} ile ona sarıl; sekiz arı olunca topun içi {degrees} °C’yi aşar ve eşek arısı ölür. Yedi arı yetmez. Sarılıyken {warm} basılı tutmak ısınmayı hızlandırır. Eşek arısı silkelenip bazılarınızı atabilir, yeniden sarılın.',
  },
  duel: {
    title: 'Arıya karşı arı',
    circle:
      'Yağmacı arı çevrende döner ve birden atılıp sokar. Onunla birlikte dön, atılışından {dash} ile sıyrıl, sonra karşılık ver.',
    clasp:
      '{guard} ile yağmacıyı kavrarsın. Birlikte havada yuvarlanırsınız; üste çıkmak için art arda {attack} bas. Kazanan son iğneyi sokar.',
    venom: 'Zehir sokulanı yavaşlatır. Birkaç saniyede geçer.',
  },
  death: {
    down: 'Canın bitince {n} saniye yaralı kalırsın. Başka bir arı yanında {use} basılı tutup seni 4 saniyede kaldırır ya da {guard} ile taşıyıp kovana götürür. O zamana dek düştüğün yerde yatarsın, kımıldayamazsın.',
    call: 'Yaralıyken {use} ile yardım çağırırsın. Yakındaki oyunculara yerin görev olarak gider, yakında bot varsa en çok ikisi yola çıkar. Seni yerde, çiçeğin üstünde, suda ve peteğin her yüzünde bulurlar.',
    first:
      'Yaralı biri bütün işlerden önce gelir: yanındayken {use} hep yardım demektir, nektar dolu bir çiçeğin üstünde bile.',
    reward: 'Birini kurtarmak 14 ustalık kazandırır, aynı arıyı kurtarmak beş dakikada bir.',
    end: 'Kurtulmazsan ömrün biter ve Yaşam Kartın çıkar. Kartı görsel olarak kaydedebilirsin. Yanında hangi rekorunu kırdığın ya da rekoruna ne kaldığı yazar.',
    reborn:
      'Yeni yumurtadan doğarsın. Ustalığının yarısı ve seçtiğin bir yetenek yavruna geçer. Her meslekte bugüne dek bıraktığın en iyi değer sayılır, kısa bir ömür mirasını azaltmaz. Arın ve eşek arın ayrı miras bırakır. Oyunu bilen arı girişte, uçmaya hazır başlar; hava kötüyse petekte.',
    disconnect: 'Bağlantın dışarıda koparsa arın kendi başına eve uçar, yolda ona hiçbir şey zarar veremez.',
  },
  hornet: {
    intro:
      'Girişte eşek arısını seçebilirsin. Çayırdaki her {players} oyuncu için eşek arılarına bir yer daha açılır; botlar her birine {n} arı düşmesini sağlar. Arın ve eşek arın ayrı karakterlerdir, ikisi de saklanır.',
    shield: 'Adının yanında kalkan olan arı yeni bir oyuncudur. Bir eşek arısını sokmadıkça onu avlayamazsın.',
    nestAlt: 'Devrik kütükteki eşek arısı yuvası',
    nestCaption: 'Yuva orman kenarındaki devrik kütüğün içinde.',
    hunt: 'Avlan',
    huntNote:
      'Kovan girişinde bir arıya bakıp {guard} basılı tut. Yaralı arı daha kolay yakalanır; önce {attack} ile ısır.',
    hold: 'Bırakma',
    holdNote: 'Avın çırpınır. On saniye tutarsan av senindir.',
    feed: 'Yuvayı doyur',
    feedNote: 'Avını larvalara götür. Karşılığında salgılarını içersin: en hızlı enerji kaynağın budur.',
    steal: 'Bal çal',
    stealNote: 'Kovana girip bal gözlerinde çalış. En ölümcül işin bu.',
    clinging:
      'Sana sarılan arılar seni sokar ve ısıtır. {dash} ile silkelenip birkaçını birden at, {attack} ile tek tek ısır. {degrees} °C üstünde her saniye can kaybedersin.',
    spider: 'Ağlar seni de tutar. Ağdaki örümceğe saldırabilirsin ama o da karşılık verir: {dash} ile sıyrıl.',
    resin: 'Arılar girişi reçineyle daraltır. Sıva arttıkça içeri girerken yavaşlarsın.',
    energy: 'Uzaktaysan ağaç özsuyu ya da çiçek de enerji verir.',
    tasksTitle: 'Eşek arısının görevleri',
    tasks:
      'Arının görevleri gibi ustalık ve puan kazandırırlar, tehlikeli olanı daha çok. Her avdan sonra sıradaki görev yuvayı doyurmaktır.',
    nestTitle: 'Yuvanın yılı',
    combAlt: 'Eşek arılarının yuvarlak kâğıt peteği, gözlerinde beyaz larvalar',
    combCaption: 'Kütüğün içindeki petek. Her katta genişler, gözlerden daha çok larva bakar.',
    nest: 'Yuvayı ilkbaharda genç bir kraliçe kurar, ilk işçiler yaklaşık on dakika sonra çıkar. Yedirilen her av yuvayı büyütür, seninki bir botunkinin {n} katı sayılır. Biten kat kalır. Sonbaharın sonunda don yuvayı bitirir, yuva bahara dek boş durur.',
    storey: 'Kat',
    prey: 'Gereken av',
    juice: 'En çok salgı',
    nestGain:
      'Her katta daha çok işçi çıkar, larvalar da daha çok salgı verir. Kat bitince onun için av getiren herkes {xp} ustalık kazanır. Ölen işçinin yeri en küçük yuvada {slow}, en büyüğünde {fast} sonra dolar.',
    winter: 'Kışın yuva sana bir şey vermez. Ilık bir saatte kovandan bal çal.',
  },
  chat: {
    intro:
      '{chat} ile, dokunmatik ekranda konuşma balonuyla açılır. Tab kanalı değiştirir, Enter gönderir, Esc kapatır. Sen yazarken arın olduğu yerde bekler.',
    channel: 'Kanal',
    who: 'Kim okur',
    any: 'Bütün kanallar bir arada. Buraya yazdığın “{all}” kanalına gider.',
    all: 'Çayırdaki herkes.',
    side: 'Yalnız kendi tarafın. Bal arıları ile eşek arıları burada birbirini okuyamaz.',
    party: 'Yalnız partin.',
    family: 'Yalnız ailen. Bal arıları ile eşek arıları burada birbirini okuyabilir.',
    news: 'Olup bitenler: gelenler, ölenler, yeni unvanlar, koloni olayları. Buraya kimse yazmaz.',
    name: 'Bir isme basınca o oyuncuyu arkadaş ekleyebilir, partine çağırabilir, şikâyet edebilir ya da engelleyebilirsin.',
    rules:
      'İlk mesajından önce oyun hangi yıl doğduğunu sorar ve sohbetin kurallarını gösterir. Yalnız yaş grubun saklanır. Sohbet {age} yaşından itibaren, bazı ülkelerde daha sonra açılır. Liste gizlilik politikasında.',
    reports:
      'Oyunun sahibi her şikâyete bakar, mümkünse {hours} saat içinde. Adlar da şikâyet edilebilir: Bal Ligi’nde ve “{friends}” penceresinde.',
    manners: 'Birkaç oyuncunun şikâyet ettiği kişi bir süre yazamaz. Bağlantılar gönderilmez, küfürler gizlenir.',
    off: 'Sohbeti Ayarlar → Arayüz bölümünden kapatabilirsin.',
  },
  news: {
    intro: 'Oyundaki son değişiklikler, en yenisi üstte.',
    january: 'Ocak 2027',
    lively:
      'Kendi hayvanı, arısı ve yeri olan on üç yeni görev. Yavru arıları ilk uçuşlarına çıkar, kayıp kardeşinin kokusunu izle, ağa takılan arıyı kurtar, gelenlerin arasındaki yağmacıyı bul.',
    outside: 'On görevin yedisi artık dışarıda, gündüz de gece de. Petekteki işler de kısaldı.',
    nights:
      'Geceler kısaldı, artık {night} sürüyor. Ay ve açık çiçekler yolunu aydınlatıyor, geceye özel görevler de var.',
    reeds: 'Göldeki sazlar: aralarından uç ya da üstlerine kon.',
    shared:
      'Aynı ekranda oynayan iki kişinin görevleri artık ortak. Birinin yaptığı ikisi için de sayılıyor, ödülün tamamını ikisi de alıyor.',
    window:
      '“Birlikte” penceresi: iki kişinin şu an birlikte yapabileceği her şey orada, ötekilerin neyi beklediği de yazıyor.',
    activities: 'İki kişilik dört yeni etkinlik: ağır yük, gece için fener, yavru kafilesi ve kanat düeti.',
    contests: 'Dostça yarışlar: halka düellosu, polen düellosu ve ebelemece.',
    adventures:
      'Maceralar: iki arı için dörder bölümlük üç hikâye. Sonunda ikisi de aynı çiçeği takıyor ve albümlerine bir sayfa giriyor.',
    takeoff:
      'Uçma tuşuna bir kez basmak yetiyor: arın hazır olunca kendiliğinden kalkıyor, onu yerde tutan şeyi de oyun yazıyor. Soğuk artık uçuşu yalnız birkaç saniye geciktiriyor.',
    way: 'Kovanda işaret, görev kartı ve küçük harita, hedefin hangi peteğin hangi yüzünde olduğunu gösteriyor.',
    gathering:
      'Toplarken ne kadar kaldığını görüyorsun. Çiçek boşalınca, yükün dolunca ve hepsi peteğe girince oyun söylüyor.',
    warming: 'Partideki arkadaşlar birbirini ısıtabiliyor.',
    ears: 'Aynı ekranda oynayan iki kişi kendi yarısını duyuyor: herkese bir kulak.',
    privacy: 'Sade bir dille yazılmış gizlilik politikası ve kullanım şartları.',
    erase: 'Hesabını ona bağlı her şeyle birlikte silebilirsin: ayarlardan ya da kendi sayfasından.',
    rules:
      'Sohbet ilk mesajdan önce yaşını soruyor ve kurallarını gösteriyor. Adlar da şikâyet edilebiliyor ve her şikâyete bakılıyor.',
    words: 'Küfür süzgeci artık zararsız sözlere ve adlara dokunmuyor.',
    champions:
      'Her hafta ve koloninin her yılı artık özetle ve ödüllerle bitiyor. Haftanın birincisi yedi gün boyunca taç takıyor.',
    swarm:
      'Oğul: kalabalık bir ilkbaharda eski kraliçe arıların yarısıyla taşınıyor, sen de ona ağaç kovuğuna kadar eşlik ediyorsun.',
    queens: 'Kraliçe adayları kendi gözlerinde büyüyor, onları sen yetiştiriyorsun.',
    winter: 'Gerçek bir kış geldi: kovan ağzında kar, uyuşan arılar, ayaz geceleri ve bir fare.',
    nest: 'Eşek arılarının yuvası ilkbaharda küçük başlıyor ve her avla büyüyor. Eşek arısının görevleri artık puan kazandırıyor.',
    worn: 'Petek gözleri eskidikçe ve ayazda kırılıyor, mumcular onarıyor.',
    family: 'Aileler: kalıcı olarak bir arada olan en çok on iki oyuncu. Adı, mührü, seviyesi ve ligde bir yeri var.',
    corner: 'Her ailenin petekte bir köşesi var. Oynamayanlar orada ötekilerin yanında uyuyor.',
    goals: 'Her hafta sana üç hedef, bir de bütün ailenin birlikte ulaştığı bir hedef.',
    bond: 'Yan yana oynayan iki oyuncu arasında büyüyen bir bağ. Beş basamağının her biri ikisine de bir şey kazandırıyor.',
    tasksForTwo:
      'İki kişilik altı etkinlik: bayrak yarışı, ağızdan ağıza nektar, ötekine yol gösteren dans, oyala ve vur, salkım ve nöbetli hasat.',
    lineage:
      'Soy: bütün ömürlerinden oluşan, hiç düşmeyen bir seviye ve her yeni arını biraz daha güçlendiren bir ağaç.',
    notebook: 'İlk kez gördüğün ve yaptığın her şey için bir defter, ömürlerinin kartları için bir albüm.',
    looks: 'Takılacak amblemler, parıldayan kanatlar, çiçekler ve izler. Hepsi soy seviyenle açılıyor.',
    abilities: 'Yetenekler artık bütün ömre yayılıyor, yavruna da ustalığının dörtte biri yerine yarısı kalıyor.',
    young: 'Genç arılar dışarıda daha çok görev alıyor, her yaşa kendi işi daha sık geliyor.',
    couch: 'Aynı ekranda, yan yana iki kişi: biri klavyeyle öteki oyun koluyla ya da ikisi de oyun koluyla.',
    people: 'Bir tarayıcıda herkesin kendi hayatıyla oynadığı birkaç kişi ve çocuklar için sohbetsiz bir profil.',
    tv: 'Televizyon ayarı: her şey koltuktan okunacak kadar büyük.',
    gamepad:
      'Oyun koluyla oyna: her hareket, her menü ve sohbet kolla yapılıyor. Yazılar da kolunun tuşlarını gösteriyor.',
    protection: 'Yeni oyuncular korunuyor: ilk {hours} saatte eşek arıları ve yağmacı arılar onlara dokunmuyor.',
    devices: 'Arın birden çok cihazda. Hepsini kaybedersen arını geri getiren bir kod da var.',
    connection:
      'Kopan bağlantı artık can almıyor: arın eve zarar görmeden uçuyor. Sen yokken biten ömrün kartı da seni bekliyor.',
    inheritance: 'Arın ve eşek arın ayrı miras bırakıyor. Kısa bir ömür, uzun bir ömürden kalanı artık azaltmıyor.',
    stores: 'Depo hedefi koloniyle büyüyor. Çok sayıda iyi bakıcı artık kışın açlık demek değil.',
    fair: 'Dans ilk üç turda ve yolu öğrenen her arıda ustalık kazandırıyor, aynı arıyı kurtarmak beş dakikada bir.',
    helpers: 'Yardımcılar yaralıyı peteğin her yüzünde buluyor.',
    december: 'Aralık 2026',
    help: 'Yardımcı arılar artık yaralının etrafında dönmüyor. Çiçeğin üstünde ve suda da kurtarıyorlar, yaralı arı da olduğu yerde yatıyor.',
    pause: 'Yeni mola menüsü. Esc artık yalnız açık olanı kapatıyor.',
    surge: 'Arı sütü: birkaç görevde bir gelen damla seni kısa süre hızlı ve dayanıklı yapar.',
    storm: 'Fırtına, yeni koloni olayı: gelmeden evde ol.',
    chat: 'Herkes, kendi tarafın ve partin için kanalları olan sohbet.',
    league: 'Bal Ligi’nde yüz sıra, altı kademe ve adların yanında rozetler var.',
    synergies: 'Birlikte ek etki veren yetenek çiftleri.',
    flowers: 'Altın çiy ve bir uçuşta farklı çiçeklere uğramanın primi.',
    death: 'Yaşam Kartı seni kendi rekorlarınla karşılaştırır, yarışta da en iyi uçuşuna karşı uçarsın.',
    away: 'Başından daha uzun kalkabilirsin: oyun ancak {minutes} dakika sonra sorar.',
  },
  settings: {
    intro: 'Ayarlar oyun içinde açılınca oyun görüntüsü yanda kalır, değişikliği anında görürsün.',
    tab: 'Sekme',
    what: 'Neler var',
    camera: 'Uzaklık, görüş açısı, yükseklik, omuz kayması, takip yumuşaklığı, bakış hızları, sarsıntı ve yana yatma.',
    graphics: 'Kalite, çözünürlük, gölge, çimen, tüy, alan derinliği, kare hızı sınırı ve ölçer.',
    controls: 'Tuş atama, oyun kolu, konma ve saldırı yardımı, hızlanma kilidi, düğme boyu, solak düzen.',
    players: 'İkinci oyuncu, kimin neyle oynadığı, yarıların yeri, kimin neyi duyduğu ve televizyon.',
    sound: 'Efekt, vızıltı, doğa ve arayüz sesleri ayrı ayrı.',
    interface:
      'Gösterge boyu, hedefe götüren oklar, adlar, sohbet, hasar sayıları, pusula, ipuçları, renk körlüğü renkleri, az hareket.',
  },
  questions: {
    account: 'Ücretli mi, üyelik gerekir mi?',
    accountAnswer:
      'Hayır. Hemen başlarsın, arın oynadığın tarayıcıya bağlıdır. Başka cihazda da oynamak için mola menüsünden “Başka cihaz”ı seç, oradaki resmi okut ya da kodu yaz. Arın hep en son açtığın cihazdadır. Aynı pencere sana bir yere yazacağın bir kod da verir. Bütün cihazlarını kaybetsen bile hesabını o kodla geri alırsın.',
    login: 'Giriş yaparak ilerlememi nasıl korurum?',
    loginAnswer:
      'Başlangıç ekranında “Giriş yap” görünüyorsa oradaki yollardan birini seç; sonradan ayarların “Hesap” sayfasından da yapabilirsin. Hiçbir şey kaybolmaz: giriş, elindeki arıya eklenir. Başka cihazda aynı yolla giriş yapınca soyun, albümün, arkadaşların ve ayarların orada olur. Bir giriş en çok {n} oyuncu açar, yani bütün aile paylaşabilir; çocuklar hep bir büyükle birlikte gelir. Parola hiç yoktur, girişi istediğin zaman kaldırabilirsin.',
    takeoff: 'Arım neden kalkmıyor?',
    takeoffAnswer:
      'Bir kez {up} bas ve ekranda yazanı oku. Çoğunlukla kanatların soğuk ya da ıslaktır ve arın birkaç saniye sonra kendiliğinden kalkar. Enerjisi bittiyse önce bir şey içmesi ya da dinlenmesi gerekir.',
    connection: 'Bağlantım koparsa ne olur?',
    connectionAnswer:
      'Dışarıdaysan arın kendi başına eve uçar ve yolda ona hiçbir şey zarar veremez. Bir dakika içinde dönersen olduğu yerden sürdürürsün, daha geç dönersen evde uyuyordur. Kopmadan önce yaralandıysa ya da yakalandıysa o durum sürer, yardımcılar yine gelir. Sen yokken ölürse kartını bir sonraki girişinde görür, yavrusuna ne kalacağını yine sen seçersin.',
    gamepad: 'Oyun koluyla oynanır mı?',
    gamepadAnswer:
      'Evet, başlangıç ekranındaki isimden ömrün sonuna ve bir sonraki ömre kadar. Bilinen konsolların kolları tanınır, başkaları bir dakikada tanıtılır. Kolu kabloyla ya da Bluetooth ile bağla, sonra bir tuşuna bas: tarayıcılar kolu ancak o zaman gösterir. Bilgisayarda, tablette ve telefonda çalışır.',
    couch: 'Bir bilgisayarda iki kişi oynayabilir miyiz?',
    couchAnswer:
      'Evet. Başlangıç ekranında “İki kişi oyna”yı seç: ekran ikiye ayrılır, her birinizin kendi arısı olur ve görevleri birlikte yaparsınız. En az bir oyun kolu gerekir, çünkü klavye ve fare yalnız birinizindir. İki oyun bir oyundan daha çok güç ister. Görüntü takılıyorsa Ayarlar → Görüntü bölümünde kaliteyi düşür.',
    duo: 'İki kişi birlikte ne yapabiliriz?',
    duoAnswer:
      'Aynı ekranda görevleriniz zaten ortak. Gerisi J tuşuyla açılan “Birlikte” penceresinde: iki kişilik {activities} etkinlik, {contests} dostça yarış ve dörder bölümlük {adventures} macera. O an yapılabilenler tek tuşla başlar, ayrı ekranlarda öteki kabul edince.',
    child: 'Çocuğum oynayabilir mi?',
    childAnswer:
      'Sohbet {age} yaşından itibaren, bazı ülkelerde daha sonra açılır. Yanında oynayan daha küçük bir çocuk için sohbetsiz bir profil var: başlangıç ekranının üstündeki ada bas ve “Çocuk”u seç. O zaman düşmanlar yarı hasar verir, yabancılar onu çağıramaz, oyuncuların yönettiği eşek arıları da arısını avlayamaz.',
    strength: 'Eskiden beri oynayanlar benden güçlü mü?',
    strengthAnswer:
      'Biraz. Dolu bir miras ağacı arıyı yaklaşık dörtte bir güçlendirir ve dolması pek çok ömür sürer. Yeni oyuncular başta korunur, kendinden {n} seviyeden fazla düşük bir oyuncuyu yenen de puan alamaz. Bal Ligi’ndeki yarış her pazartesi herkes için sıfırdan başlar.',
    friend: 'Arkadaşımla nasıl oynarım?',
    friendAnswer:
      '“Parti ve arkadaşlar” penceresini aç (Y tuşu ya da mola ekranı). Bağlantıyı gönder: bağlantıyla gelen, komşu hücrende doğar ve hemen partine girer. O sırada çayırda olan oyuncular listede görünür, oradan da çağırabilirsin. Aynı taraftan altı kişiye kadar parti kurulur. Üyeler birbirini her yerde görür: ekranda adı, canı ve uzaklığıyla, ayrıca pusulada ve haritada. J tuşu birlikte yapabileceğiniz her şeyi gösterir: ortak görevler, iki kişilik etkinlikler, yarışlar ve maceralar. Parti akşamla birlikte biter; kalıcı olarak bir arada olmak isterseniz aile kurun.',
    block: 'Nasıl arkadaş eklerim, davetleri nasıl durdururum?',
    blockAnswer:
      'Aynı pencerede, ismin yanındaki artılı kişi simgesine bas. Karşı taraf kabul edince ikiniz de birbirinizi arkadaş listesinde görür, arkadaşın oyuna girince haber alırsın. Seni partiye herkes, yalnız arkadaşların ya da hiç kimse çağırabilir; bunu sen seçersin. Engellediğin oyuncu seni çağıramaz, arkadaşlık da isteyemez; engellendiği ona söylenmez.',
    players: 'Kaç kişi oynayabilir?',
    playersAnswer:
      'Aynı anda en çok {n} kişi. Çayır oyuncularla birlikte büyür: her yeni gelen iki tarafta da yeni yer açar, yani bir arkadaşa hep yer vardır. Boşlukları botlar doldurur; dünyada genellikle en az {bees} arı bulunur. Botların adının yanında “bot” yazar.',
    away: 'Cihazın başından kalkarsam ne olur?',
    awayAnswer:
      '{minutes} dakika boyunca hiçbir şey yapmazsan oyun hâlâ orada olup olmadığını sorar. {seconds} saniye içinde yanıt gelmezse arın uyumak için eve gider ve yerini başkasına bırakır. Hiçbir şey kaybolmaz: döndüğünde arını uyandırman yeter. Çayır dolmak üzereyse oyun daha erken sorar.',
    slow: 'Takılıyor, ne yapayım?',
    slowAnswer: 'Ayarlar → Görüntü bölümünde kaliteyi düşür. Çimen ve tüy ayarı en çok kazandırandır.',
    lost: 'Görevin yerini bulamıyorum.',
    lostAnswer:
      'Pusuladaki simgeyi izle. Uzaktaysa ışık sütunu, yakındaysa yanıp sönen çiçek ya da göz görürsün. Kovanda işaret, hangi peteğin hangi yüzünde olduğunu da yazar. Bir türlü olmuyorsa başka görev iste.',
    privacy: 'Oyunu işletenler neleri görür?',
    privacyAnswer:
      'Adını, arını ve başardığı her şeyi, arkadaşlarını, partini ve aileni, sohbette yazdıklarını; her girişin için de zamanını, internet adresini (IP), ülkeni ve cihazının türünü. Giriş yaptıysan hangi hizmetle yaptığını görürler, orada kim olduğunu görmezler. E-posta adresin saklanmaz, parola ve reklam yoktur. Her birinin neye yaradığı ve ne zaman silindiği gizlilik politikasında yazıyor.',
    erase: 'Hesabımı nasıl silerim?',
    eraseAnswer:
      'Ayarların “Hesap” sayfasından ya da “Hesap silme” sayfasından; ikincisi oyunu açmadan da çalışır. Hesaba bağlı her şey hemen ve bütün cihazlarda silinir, kimse geri getiremez.',
    browsers: 'Hangi tarayıcılar çalışır?',
    browsersAnswer: 'WebGL 2 destekleyen güncel Chrome, Safari, Firefox ve Edge.',
  },
  source: {
    public:
      'COLONYTE’nin kaynak kodu GitHub’da herkese açık. İnceleyebilir, kendi bilgisayarında çalıştırabilir ve geliştirme önerebilirsin.',
    license:
      'Lisans kaynağı açık ama ticari olmayan bir lisanstır: oyunun kopyası yayımlanamaz, satılamaz ve gelir için kullanılamaz.',
    licenseLink: 'Lisans',
    contribute: 'Nasıl katkı yapılır',
    notices: 'Üçüncü taraf bildirimleri',
  },
};
