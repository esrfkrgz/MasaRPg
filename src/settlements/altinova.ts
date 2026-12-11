import type { ApproachProfile } from './types';
import {
  DAY,
  HUMAN_FEMALE_NAMES,
  HUMAN_LIFE,
  HUMAN_MALE_NAMES,
  clamp,
  type ChainDef,
  type ConcernDef,
  type QuestTemplate,
  type SettlementContent,
} from './types';

/**
 * Altınova: surlu insan şehri, Halvard Hanedanı'nın lordluğu. Tuz, tahıl ve kervan ticaretiyle
 * yaşar; doğunun en kalabalık pazarı ve maceracı loncası buradadır.
 */

// ---------------------------------------------------------------------------
// Kişi ayarları
// ---------------------------------------------------------------------------

const NPCS: SettlementContent['npcs'] = {
  thorvald: { landmark: 'streets', wealth: 55, short: 'Usta Thorvald', given: 'Thorvald', race: 'cüce', tags: ['#usta', '#dükkân', '#kavgacı'] },
  hild: { landmark: 'saltmine', wealth: 35, female: true, short: 'Hild Usta', given: 'Hild', race: 'cüce', tags: ['#usta'] },
  grazka: { landmark: 'tavern', wealth: 30, female: true, short: 'Çavuş Grazka', given: 'Grazka', race: 'ork', tags: ['#yolcu', '#kavgacı'] },
  morug: { landmark: 'caravanyard', wealth: 6, short: 'Morug', given: 'Morug', race: 'ork', tags: ['#dar-gelir'] },
  ulfrik: { landmark: 'caravanyard', wealth: 25, short: 'Ulfrik', given: 'Ulfrik', race: 'kuzeyli', tags: ['#yolcu', '#gezgin', '#sevdalı'] },
  aldric: { landmark: 'manor', wealth: 85 },
  elise: { landmark: 'infirmary', wealth: 80, female: true },
  roland: { landmark: 'walls', wealth: 70, short: 'Yüzbaşı Roland', tags: ['#yolcu', '#sevdalı'] },
  liora: { landmark: 'manor', wealth: 75, female: true, tags: ['#yadigar', '#sevdalı'] },
  cedric: { landmark: 'manor', wealth: 90, tags: ['#alacaklı'] },
  haldor: { wealth: 55, given: 'Haldor', tags: ['#yolcu', '#dükkân', '#aile', '#dar-gelir', '#yadigar', '#kavgacı', '#usta'] },
  selene: { wealth: 35, female: true, short: 'Selene', tags: ['#aile', '#dar-gelir', '#yadigar', '#sevdalı'] },
  corin: { wealth: 15, given: 'Corin', tags: ['#aile', '#dar-gelir', '#sevdalı'] },
  brom: { wealth: 60, short: 'Usta Brom', given: 'Brom', tags: ['#dükkân', '#aile', '#yadigar', '#kavgacı', '#usta'] },
  tibb: { wealth: 3, tags: ['#yetim'] },
  silas: { wealth: 92, short: 'Silas', tags: ['#dükkân', '#alacaklı'] },
  ninne: { wealth: 40, female: true, short: 'Fırıncı Ninne', tags: ['#dükkân', '#aile', '#dar-gelir', '#yadigar', '#kavgacı'] },
  hendrick: { wealth: 30, given: 'Hendrick', tags: ['#yolcu', '#aile', '#dar-gelir', '#yadigar', '#kavgacı'] },
  annika: { wealth: 25, female: true, given: 'Annika', tags: ['#aile', '#yadigar'] },
  dorran: { wealth: 22, given: 'Dorran', tags: ['#aile', '#dar-gelir', '#kavgacı', '#usta'] },
  malek: { wealth: 95, short: 'Kervanbaşı Malek', given: 'Malek', tags: ['#yolcu', '#yadigar', '#alacaklı', '#gezgin'] },
  perrin: { wealth: 35, short: 'Haritacı Perrin', given: 'Perrin', tags: ['#yolcu', '#sevdalı', '#gezgin'] },
  gwen: { wealth: 15, female: true, given: 'Gwen', tags: ['#aile', '#sevdalı', '#dar-gelir'] },
};

// ---------------------------------------------------------------------------
// Altınova'ya özgü dertler
// ---------------------------------------------------------------------------

const CONCERNS: ConcernDef[] = [
  {
    key: 'pahali_ekmek',
    who: ['ninne', 'tibb', 'annika', 'elise'],
    source: 'dünya',
    trigger: (w) => (w.food >= 1.45 ? clamp((w.food - 1.3) / 1.2, 0, 1) : 0),
    stillValid: (w) => w.food >= 1.25,
    cooldownDays: 20,
    selfSolve: 0.03,
    questDelay: 1,
    quests: [
      {
        kind: 'getir',
        title: 'Köyden un getir',
        text: '{kisi}: "Silas tahılın fiyatını uçurdu. Başakbükü değirmeninden 20 çuval un getirebilirsen ekmeği ucuza satarım, halk da bir nefes alır."',
        days: 10,
        gold: [35, 60],
        where: 'pano',
      },
      {
        kind: 'ikna',
        title: 'Aşevine bağış topla',
        text: '{kisi}: "Aşevinin kazanları boş kalmak üzere. Pazardaki tüccarlardan bağış sözü alabilir misin? Kibar ol ama kolay bırakma."',
        days: 8,
        gold: [20, 40],
      },
    ],
    onExpire: { mood: -8, wealth: -4, note: 'Pahalı ekmek yüzünden kemerleri sıktı.' },
  },
  {
    key: 'karaborsa_firsati',
    who: ['silas', 'cedric'],
    source: 'dünya',
    trigger: (w) => (w.crises.has('black_market') || w.food >= 1.6 ? 0.8 : 0),
    stillValid: (w) => w.food >= 1.3,
    cooldownDays: 25,
    selfSolve: 0.05,
    questDelay: 1,
    quests: [
      {
        kind: 'karanlık',
        title: 'Gece taşıması',
        text: '{kisi}, sesini alçaltarak: "Bu gece kapı muhafızları değişirken pazar avlusundan depoma birkaç araba tahıl taşınacak. Kimse görmeyecek, kimse sormayacak. İyi öderim."',
        days: 4,
        gold: [80, 140],
        dark: true,
        minTrust: 10,
      },
      {
        kind: 'karanlık',
        title: 'Fırıncıyı sustur',
        text: '{kisi}: "Fırıncı Ninne pazarda halkı kışkırtıyor. Onu korkut, gerekirse fırınına bir kaza gelsin. Adım hiçbir yerde geçmeyecek."',
        days: 6,
        gold: [100, 160],
        dark: true,
        minTrust: 25,
      },
    ],
    solvedNote: 'Depolar sessizce doldu; pazarda tahıl daha da azaldı.',
    onExpire: { mood: -3, goal: -3 },
  },
  {
    key: 'salgin',
    who: ['annika', 'elise'],
    source: 'dünya',
    trigger: (w) => (w.crises.has('plague') ? 1 : w.s.illnessRatePct >= 0.85 && w.herbFill < 0.35 ? 0.6 : 0),
    stillValid: (w) => w.crises.has('plague') || w.herbFill < 0.45,
    cooldownDays: 20,
    selfSolve: 0.02,
    questDelay: 0,
    quests: [
      {
        kind: 'av',
        title: 'Gümüş Yaprak topla',
        text: '{kisi}: "Şifahanede ot kalmadı. Kuzey ormanlarının gölgeli derelerinde Gümüş Yaprak biter. En az otuz demet lazım, kurtlara dikkat et."',
        days: 7,
        gold: [40, 70],
        where: 'pano',
      },
      {
        kind: 'ulak',
        title: 'Yeşilkoru\'ya mühürlü mektup',
        text: '{kisi}: "Bu mektubu Çamlıyuva üzerinden Yeşilkoru şifahanesine ulaştır. Kimseye gösterme, kimin yazdığını söyleme."',
        days: 10,
        gold: [50, 80],
        minTrust: 20,
      },
    ],
    onExpire: { mood: -12, health: -10, note: 'Şifahanede yatakları dolduran hastalar için yeterince ilaç bulunamadı.' },
  },
  {
    key: 'direk_eksik',
    who: ['dorran'],
    source: 'dünya',
    trigger: (w) => (w.s.stocks.odun < w.s.reserveFloor.odun * 1.4 ? 0.7 : 0),
    stillValid: (w) => w.s.stocks.odun < w.s.reserveFloor.odun * 1.8,
    cooldownDays: 25,
    selfSolve: 0.05,
    questDelay: 2,
    quests: [
      {
        kind: 'getir',
        title: 'Maden direği getir',
        text: '{kisi}: "Galerilerde çürüyen direkleri değiştiremezsek tavan çöker. Söğütçay\'dan kalın çam direkleri getirtmemiz lazım, acil."',
        days: 9,
        gold: [40, 70],
        where: 'pano',
      },
    ],
    onExpire: { mood: -10, health: -6, note: 'Galerilerden birinde tavan çöktü; iki madenci yaralandı.' },
  },
  {
    key: 'demir_eksik',
    who: ['brom'],
    source: 'dünya',
    trigger: (w) => (w.s.stocks.demir < w.s.reserveFloor.demir * 1.4 ? 0.6 : 0),
    stillValid: (w) => w.s.stocks.demir < w.s.reserveFloor.demir * 1.8,
    cooldownDays: 25,
    selfSolve: 0.06,
    questDelay: 2,
    quests: [
      {
        kind: 'ikna',
        title: 'Kervanbaşıyla pazarlık',
        text: '{kisi}: "Doğu kervanının çeliği hem pahalı hem kötü. Kervanbaşı Malek ile benim adıma konuş; fiyatı yarıya indirirsen sana bir kılıç dövüm."',
        days: 8,
        gold: [25, 45],
        rewardNote: 'Usta işi bir kılıç',
      },
    ],
    onExpire: { mood: -6, wealth: -5 },
  },
  {
    key: 'isyan_elebasi',
    who: ['hendrick', 'aldric'],
    source: 'dünya',
    trigger: (w) => (w.crises.has('riot') ? 0.9 : 0),
    cooldownDays: 40,
    selfSolve: 0.03,
    questDelay: 1,
    quests: [
      {
        kind: 'araştır',
        title: 'İsyanın elebaşını bul',
        text: '{kisi}: "Kalabalığı biri topladı. Pazardaki esnafla konuş, kim kışkırttı öğren. Konak bir isim istiyor."',
        days: 10,
        gold: [50, 90],
      },
      {
        kind: 'arabulucu',
        title: 'Esnafı yatıştır',
        text: '{kisi}: "Halk konağa küs. Pazar esnafının dertlerini dinle, divana getirilecek dilekçeleri topla. Belki öfke yatışır."',
        days: 8,
        gold: [30, 60],
      },
    ],
    onExpire: { mood: -5, note: 'Elebaşı bulunamadı; pazarda sessiz bir öfke sürüyor.' },
  },
  {
    key: 'kis_hazirligi',
    who: ['haldor', 'annika', 'elise'],
    source: 'dünya',
    trigger: (w) => (w.cal.season === 'autumn' ? 0.04 : 0),
    cooldownDays: 200,
    selfSolve: 0.06,
    questDelay: 3,
    quests: [
      {
        kind: 'getir',
        title: 'Kış için kuru ot',
        text: '{kisi}: "Kış gelmeden merhemlik ot kurutmalıyız. Çamlıyuva\'dan dağ adaçayı ve ardıç getirebilir misin?"',
        days: 12,
        gold: [25, 45],
      },
    ],
    onExpire: { mood: -4 },
  },
];

// ---------------------------------------------------------------------------
// Hedefler
// ---------------------------------------------------------------------------

/** Her kişinin hedefine hizmet eden görevler. */
const GOAL_QUESTS: Record<string, QuestTemplate[]> = {
  grazka: [
    {
      kind: 'ikna',
      title: 'Kızıl Ağızlar loncaya',
      text: 'Çavuş Grazka, masaya bir kese bırakarak: "Lonca kâtibi orkları kayda almıyor, \'goblin akrabası\' diye güldüler. Sen onların dilinden anlarsın. Kâtibi ikna et, ekibim kayda girsin; payını veririm."',
      days: 10,
      gold: [60, 100],
      minTrust: 10,
    },
  ],
  morug: [
    {
      kind: 'koru',
      title: 'İlk kervan nöbeti',
      text: 'Morug, kervansarayda yük indirirken: "Ulfrik beni bir kervana muhafız yazacak, ama yalnız gidersem gülerler. Yanımda dur, bir yolculuk boyunca. Sonra adımla anarlar, belki."',
      days: 8,
      gold: [20, 40],
    },
  ],
  thorvald: [
    {
      kind: 'getir',
      title: 'Dağ çeliği için kömür',
      text: 'Usta Thorvald: "Brom\'un ocağı sıradan odun kömürü yakar. Benim çeliğim için Söğütçay\'ın yaşlı meşelerinden yapılmış katı kömür lazım. İki çuval getir; Brom bu kılıcı görünce sakalını yolacak."',
      days: 10,
      gold: [35, 60],
    },
  ],
  ulfrik: [
    {
      kind: 'ulak',
      title: 'Kuzeye bir mektup',
      text: 'Ulfrik, sesini alçaltıp: "Annem kuzey kıyısında, Buzulgeçit\'in ötesinde. Bu mektubu Söğütçay\'daki kervancıya ver; kuzeye giden ilk kervanla gider. Mektubu açma, içinde ağlayan bir adam var."',
      days: 8,
      gold: [20, 35],
    },
  ],
  haldor: [
    {
      kind: 'koru',
      title: 'Toy bir maceracıya göz kulak ol',
      text: 'Usta Haldor: "Bugün kayıt olan çocuk ilk görevine yalnız gitmek istiyor. Yanında ol, ama ona belli etme. Benim gibi olmasın."',
      days: 6,
      gold: [30, 50],
    },
  ],
  selene: [
    {
      kind: 'araştır',
      title: 'Sahte ilanın peşinde',
      text: 'Selene: "Panoya benim mührüm olmadan bir ilan asılmış. Biri maceracıları bir yere çekmek istiyor. Kim, neden?"',
      days: 8,
      gold: [40, 70],
    },
    {
      kind: 'araştır',
      title: 'Kasadaki eksik altın',
      text: 'Selene, etrafına bakınarak: "Ödül kasasından altın eksiliyor ve hepsi konağın imzasıyla. Bunu kimseye söyleyemem... sana söyleyebilir miyim?"',
      days: 15,
      gold: [20, 40],
      minTrust: 30,
    },
  ],
  corin: [
    {
      kind: 'getir',
      title: 'Destan için kanıt',
      text: 'Ozan Corin: "Bir hobgoblinin dişini ya da bir kurt reisinin postunu getir; seni şarkılarımla bütün bölgeye tanıtayım!"',
      days: 20,
      gold: [10, 20],
      rewardNote: 'Ün: şarkın bütün hanlarda söylenir',
    },
  ],
  brom: [
    {
      kind: 'getir',
      title: 'Alt galeriden cevher',
      text: 'Usta Brom, kapıyı kapatıp: "Tuz galerilerinin en alt katından bir parça kızıl taş getir. Dorran sana yolu gösterir. Konak bilmeyecek."',
      days: 10,
      gold: [40, 70],
      minTrust: 25,
    },
  ],
  tibb: [
    {
      kind: 'koru',
      title: 'Beni de götür',
      text: 'Tibb: "Bir dahaki görevine beni de al! Çanta taşırım, iz bulurum, kimse beni fark etmez. Lütfen!"',
      days: 10,
      gold: [0, 0],
      rewardNote: 'Sadık bir çırak',
    },
  ],
  silas: [
    {
      kind: 'karanlık',
      title: 'Rakibin defteri',
      text: 'Silas: "Tüccar Loncası\'nın seçiminden önce rakibimin hesap defterini görmem gerek. Deposunun arka penceresi gece açık kalır."',
      days: 7,
      gold: [90, 150],
      dark: true,
      minTrust: 20,
    },
  ],
  ninne: [
    {
      kind: 'ulak',
      title: 'Muhtara teklif',
      text: 'Fırıncı Ninne: "Bu mektubu Başakbükü Muhtarı Godric\'e götür. Unu bana doğrudan satarsa Silas aradan çıkar, ekmek ucuzlar."',
      days: 8,
      gold: [20, 35],
    },
  ],
  hendrick: [
    {
      kind: 'ulak',
      title: 'Irmak kıyısında bir kulübe',
      text: 'Çavuş Hendrick: "Söğütçay\'daki Garrett\'a bu keseyi götür. Kıyıdaki eski balıkçı kulübesini bana ayırsın; emekli olunca orada öleceğim."',
      days: 10,
      gold: [15, 25],
    },
  ],
  annika: [
    {
      kind: 'av',
      title: 'Kar zambağı',
      text: 'Şifacı Annika: "Kuzey dağlarının karlı yamaçlarında kar zambağı açar. Bulabilirsen elf özüne muhtaç kalmadan ateş ilacı yapabilirim."',
      days: 14,
      gold: [40, 70],
      where: 'pano',
    },
  ],
  dorran: [
    {
      kind: 'ikna',
      title: 'Madencilerin dilekçesi',
      text: 'Ustabaşı Dorran: "Madencilerin dilekçesini divana götürecek, Lord\'un yüzüne okuyacak biri lazım. Benim sözümü artık dinlemiyorlar."',
      days: 10,
      gold: [20, 40],
    },
  ],
  malek: [
    {
      kind: 'karanlık',
      title: 'Galerilerin haritası',
      text: 'Kervanbaşı Malek: "Tuz galerilerinin bir haritasını getir. Neden istediğimi sorma; sormazsan iki kat öderim."',
      days: 12,
      gold: [120, 200],
      dark: true,
      minTrust: 15,
    },
  ],
  aldric: [
    {
      kind: 'koru',
      title: 'Gece görüşmesine eşlik',
      text: 'Lord Aldric: "Bu gece kervan meydanında biriyle görüşeceğim. Yanımda muhafız istemiyorum, söz yayılır. Sen gel, sessiz ol."',
      days: 3,
      gold: [60, 100],
      minTrust: 40,
    },
  ],
  elise: [
    {
      kind: 'ikna',
      title: 'Aşevi için hami',
      text: 'Leydi Elise: "Zengin tüccarlar aşevine bağış sözü verip unutuyor. Onlara sözlerini hatırlat; gerekirse herkesin önünde."',
      days: 10,
      gold: [30, 50],
    },
  ],
  roland: [
    {
      kind: 'araştır',
      title: 'Goblin İni\'nin girişi',
      text: 'Yüzbaşı Roland: "Babam sefer için kanıt istiyor. Goblin İni\'nin girişlerini ve nöbet düzenini haritaya geçir. Tehlikeli; o yüzden sana soruyorum."',
      days: 14,
      gold: [80, 140],
      where: 'pano',
    },
  ],
  liora: [
    {
      kind: 'aile',
      title: 'Gizlice bir gruba katıl',
      text: 'Leydi Liora: "Bir maceracı grubunda bana yer bul. Adımı söyleme; babam öğrenirse beni kuleye kapatır."',
      days: 12,
      gold: [30, 60],
    },
    {
      kind: 'araştır',
      title: 'İkinci defter',
      text: 'Leydi Liora: "Amcamın hazine odasında saklı ikinci bir defter var, eminim. Onu bulmama yardım et."',
      days: 15,
      gold: [40, 70],
      minTrust: 30,
    },
  ],
  cedric: [
    {
      kind: 'karanlık',
      title: 'Sahte goblin izleri',
      text: 'Hazinedar Cedric, gülümseyerek: "Yeğenim Roland bir sefer istiyor. Ona bir sebep verelim: Söğütçay yolunda goblin izleri bırak, bir de yağmalanmış bir araba."',
      days: 8,
      gold: [120, 180],
      dark: true,
      minTrust: 20,
    },
  ],
};

/** Hedefe ulaşan kişinin dünyaya yansıyan sonucu. */
const GOAL_REACHED: Record<string, string> = {
  silas: 'Silas Crane, Tüccar Loncası\'nın başına seçildi. Pazarda fiyatları artık o belirliyor.',
  dorran: 'Lord, madencilerin ücretini artırdı; Ustabaşı Dorran galerilerde omuzlarda taşındı.',
  ninne: 'Fırıncı Ninne, Başakbükü ile doğrudan un anlaşması yaptı; ekmek biraz ucuzladı.',
  roland: 'Lord Aldric, Goblin İni\'ne bir keşif seferini onayladı. Yüzbaşı Roland hazırlık yapıyor.',
  cedric: 'Hazinedar Cedric konakta gücünü artırdı; Lordun kararlarını artık o yazıyor.',
  liora: 'Leydi Liora bir gece konaktan kayboldu; bir maceracı grubuyla yola çıktığı fısıldanıyor.',
  annika: 'Şifacı Annika kendi ateş ilacını üretmeyi başardı; şifahane elflerden bağımsız.',
  malek: 'Kervanbaşı Malek, Lordun borcuna karşılık tuz galerilerinden birinin gelirini aldı.',
};

// ---------------------------------------------------------------------------
// Hikâye zincirleri
// ---------------------------------------------------------------------------

const CHAINS: ChainDef[] = [
  {
    id: 'ikinci-defter',
    title: 'Hazinedarın İkinci Defteri',
    settlementId: 'altinova',
    stages: [
      {
        id: 'tanik',
        summary: 'Tibb, karaborsa gecelerinde Silas\'ın deposuna gizlice tahıl taşındığını görür.',
        chance: (w) => ((w.state.settlements.altinova.crises ?? []).some((c) => c.kind === 'black_market') ? 1 / 6 : 0),
        onEnter: (w) => {
          w.mem('tibb', 'Gece Silas\'ın deposuna çuval çuval tahıl taşındığını gördü.', 2);
        },
      },
      {
        id: 'rusvet',
        summary: 'Çavuş Hendrick, kapı nöbetçilerinin Silas\'ın arabalarını aramadan geçirdiğini kendi gözüyle görür.',
        chance: () => 1 / 45,
        quest: {
          giverId: 'tibb',
          template: {
            kind: 'araştır',
            title: 'Gece görülenler',
            text: 'Tibb, etrafına bakınarak: "Geceleri Silas\'ın deposuna çuval taşınıyor. Bir bakır daha verirsen hangi kapıdan girdiklerini, arabaları kimin geçirdiğini de söylerim."',
            days: 10,
            gold: [3, 8],
            rewardNote: 'Karaborsanın ilk ipucu',
          },
        },
        onEnter: (w) => {
          w.mem('hendrick', 'Kapı nöbetçilerinin Silas\'ın arabalarını aramadan geçirdiğini kendi gözüyle gördü.', 2);
          w.addRel('hendrick', 'silas', -15);
        },
      },
      {
        id: 'kasa',
        summary: 'Lonca kâtibi Selene, ödül kasasından çekilen altınların Hazinedar Cedric\'in imzasıyla gittiğini kesinleştirir.',
        chance: () => 1 / 50,
        quest: {
          giverId: 'hendrick',
          template: {
            kind: 'araştır',
            title: 'Rüşvet alan nöbetçiler',
            text: 'Çavuş Hendrick, sesini alçaltarak: "Gece nöbetinde iki adamım Silas\'ın arabalarını aramadan geçiriyor. Kim para veriyor, para kime gidiyor, öğren. Yüzbaşıya kanıtsız gidemem."',
            days: 12,
            gold: [30, 50],
            minTrust: 15,
          },
        },
        onEnter: (w) => {
          w.mem('selene', 'Ödül kasasından eksilen altınların Hazinedar Cedric\'in imzasıyla çekildiğini kesinleştirdi.', 2);
        },
      },
      {
        id: 'defter',
        summary: 'Leydi Liora, Selene\'nin uyarısıyla amcası Cedric\'in hazine odasında sakladığı ikinci defteri bulur.',
        chance: (w) => (w.rel('selene', 'liora') >= 30 ? 1 / 60 : 1 / 200),
        quest: {
          giverId: 'selene',
          template: {
            kind: 'ulak',
            title: 'Kasa defterini Leydi Liora\'ya götür',
            text: 'Selene: "Bu sayfaları kimse görmeden konağa, Leydi Liora\'nın eline ulaştır. Hazinedarın adamlarına yakalanırsan beni tanımıyorsun."',
            days: 8,
            gold: [20, 40],
            minTrust: 25,
          },
        },
        onEnter: (w) => {
          w.mem('liora', 'Amcası Cedric\'in hazine odasında sakladığı ikinci defteri buldu.', 3);
          w.addRel('liora', 'cedric', -40);
        },
      },
      {
        id: 'yuzlesme',
        summary: 'Defter Lord\'un önüne gelir ya da Cedric davranıp tanıkları susturur.',
        chance: () => 1 / 30,
        quest: {
          giverId: 'liora',
          template: {
            kind: 'koru',
            title: 'Defteri babama ulaştır',
            text: 'Leydi Liora: "Amcam defterin kaybolduğunu fark etti. Divandan önce beni ve defteri babamın odasına kadar koru. Konaktaki herkes onun adamı olabilir."',
            days: 6,
            gold: [60, 100],
            minTrust: 30,
          },
        },
        onEnter: (w) => {
          const pExpose = clamp(
            0.55 + (w.rel('liora', 'aldric') + w.rel('elise', 'aldric')) / 400 - w.rel('cedric', 'aldric') / 300,
            0.2,
            0.85
          );
          if (w.rand() < pExpose) {
            w.flag('cedric', 'Hazinedarlıktan alındı; konakta göz hapsinde', true);
            const silas = w.npc('silas');
            if (silas) silas.wealth = clamp(silas.wealth - 40, 0, 100);
            w.flag('silas', 'Karaborsadan ağır para cezasına çarptırıldı');
            w.addRel('aldric', 'cedric', -80);
            w.addRel('liora', 'aldric', 15);
            w.addRel('selene', 'liora', 15);
            if (w.state.npcSocial) delete w.state.npcSocial.secret['cedric|silas'];
            const s = w.state.settlements.altinova;
            s.unrest = Math.max(0, (s.unrest ?? 0) - 10);
            w.state.lastAlertAt['bm-end:altinova'] = w.now + 120 * DAY;
            w.mem('aldric', 'Kardeşi Cedric\'in ihanetini kendi kızının getirdiği defterden öğrendi.', 3, true);
            w.mem('liora', 'Amcasının ihanetini divanda babasına kanıtladı.', 3, true);
            w.mem('cedric', 'Hazinedarlıktan alındı; ağabeyi yüzüne bile bakmıyor.', 3, true);
            w.push(
              'Hazinedar Cedric\'in hesapları ortaya çıktı',
              'Leydi Liora\'nın divana getirdiği ikinci defter, hazinedarın karaborsacı tüccarları koruyup kârdan pay aldığını gösterdi. Lord Aldric kardeşini görevden aldı; tahıl tüccarı Silas ağır bir cezaya çarptırıldı. Pazarda insanlar günlerce bunu konuştu.'
            );
            return;
          }
          w.flag('selene', 'Lonca kâtipliğinden uzaklaştırıldı');
          w.flag('tibb', 'Ortadan kayboldu', true);
          w.addRel('liora', 'cedric', -30);
          w.addRel('selene', 'cedric', -50);
          w.mem('liora', 'Defter konaktan kayboldu; amcası her şeyi biliyor ama gülümsemeye devam ediyor.', 3);
          w.mem('selene', 'Hazinedarın emriyle lonca masasından uzaklaştırıldı.', 3, true);
          w.mem('annika', 'Aşevine her sabah gelen Tibb artık gelmiyor.', 3, true);
          w.push(
            'Lonca kâtibi Selene görevden alındı',
            'Hazinedarlık, lonca kasasında "düzensizlik" bulunduğunu ilan edip kâtip Selene\'yi görevden aldı. Aynı hafta pazarın sokak çocuklarından Tibb ortadan kayboldu. Kimse ikisini birbirine bağlamaya cesaret edemiyor.'
          );
        },
      },
    ],
  },
  {
    id: 'alt-galeri',
    title: 'Alt Galerideki Kapı',
    settlementId: 'altinova',
    stages: [
      {
        id: 'sesler',
        summary: 'Madenciler en alt galerideki taş örülü kapının ardından geceleri sesler duyar.',
        chance: () => 1 / 150,
        onEnter: (w) => {
          w.mem('dorran', 'En alt galerideki örülü kapının ardından gelen sesler yüzünden tüneli kapattırdı.', 2, true);
          w.push(
            'Madenciler alt galeriden korkuyor',
            'Ustabaşı Dorran en alt galerideki taşla örülü eski kapının önünü kapattırdı. Madenciler geceleri oradan gelen tıkırtılardan ve soğuk bir esintiden söz ediyor.'
          );
        },
      },
      {
        id: 'cevher',
        summary: 'Dorran kapının dibinden aldığı kızıl taşı Brom\'a götürür: saf demir cevheri.',
        chance: (w) => (w.rel('brom', 'dorran') >= 40 ? 1 / 60 : 1 / 180),
        quest: {
          giverId: 'dorran',
          template: {
            kind: 'araştır',
            title: 'Örülü kapının ardındaki ses',
            text: 'Ustabaşı Dorran: "En alt galerideki örülü kapının ardından geceleri tıkırtı geliyor. Adamlarım oraya inmiyor. Bir bakıp gelecek yürekli biri lazım; fener ve ip benden."',
            days: 10,
            gold: [40, 70],
            where: 'pano',
          },
        },
        onEnter: (w) => {
          w.mem('brom', 'Dorran\'ın alt galeriden getirdiği kızıl taşı inceledi: saf demir cevheri.', 2);
          w.addRel('brom', 'dorran', 5);
        },
      },
      {
        id: 'koku',
        summary: 'Kervanbaşı Malek, meyhanede dili çözülen bir madenciden demir damarını öğrenir.',
        chance: () => 1 / 70,
        quest: {
          giverId: 'brom',
          template: {
            kind: 'ulak',
            title: 'Kızıl taşın sırrı',
            text: 'Usta Brom: "Bu numuneyi Lord\'a değil, Leydi Elise\'ye götür. Hazinedarın eline geçmeden konakta bilmesi gereken biri bilsin."',
            days: 8,
            gold: [25, 45],
            minTrust: 25,
          },
        },
        onEnter: (w) => {
          w.mem('malek', 'Madencilerden birinin ağzından galerideki demir damarını öğrendi.', 2);
          w.addRel('malek', 'dorran', -10);
        },
      },
      {
        id: 'kapi',
        summary: 'Kapı açılır: ya Malek\'in adamları gece zorla girer ya da Lordun muhafızlarıyla açılır.',
        chance: () => 1 / 45,
        quest: {
          giverId: 'malek',
          template: {
            kind: 'karanlık',
            title: 'Ustabaşını bir gece oyala',
            text: 'Kervanbaşı Malek: "Alt galerideki kapıyı benim adamlarım açacak. Sen sadece Ustabaşı Dorran\'ı bir gece meyhanede oyala. Kimse yaralanmayacak... büyük ihtimalle."',
            days: 7,
            gold: [90, 150],
            dark: true,
            minTrust: 15,
          },
        },
        onEnter: (w) => {
          const malek = w.npc('malek');
          const pMalek = 0.35 + (malek?.goal ?? 0) / 250;
          if (w.rand() < pMalek) {
            const d = w.npc('dorran');
            if (d) d.mood = clamp(d.mood - 25, 0, 100);
            if (malek) malek.goal = clamp(malek.goal + 30, 0, 100);
            w.addRel('dorran', 'malek', -50);
            w.mem('dorran', 'Malek\'in adamları alt galeriye girdi; bir madencisi o gece öldü.', 3, true);
            w.mem('aldric', 'Malek demir damarının hakkını borca karşılık istedi.', 3);
            w.push(
              'Yabancılar alt galeriye indi',
              'Gece yarısı galerilere giren yabancılar örülü kapıyı kırdı. Sabah bir madenci ölü bulundu. Ertesi gün Kervanbaşı Malek, damarın işletme hakkını Lordun borcuna karşılık istedi.'
            );
            return;
          }
          const b = w.npc('brom');
          if (b) b.goal = clamp(b.goal + 30, 0, 100);
          const d = w.npc('dorran');
          if (d) d.mood = clamp(d.mood + 15, 0, 100);
          w.mem('brom', 'Alt galerideki demir damarı konağın izniyle açıldı.', 3, true);
          w.mem('dorran', 'Örülü kapı muhafızlar eşliğinde açıldı; ardında yüzyıllık tüneller çıktı.', 3, true);
          w.push(
            'Alt galerideki kapı açıldı',
            'Lordun muhafızları eşliğinde açılan kapının ardında yüzyıllar önce terk edilmiş dar tüneller, paslı kazmalar ve insana ait olmayan kemikler bulundu. Tüneller daha derine iniyor; bir şeylerin yakın zamanda oradan geçtiği belli. Usta Brom damardaki demirin bölgenin en iyisi olduğunu söylüyor.'
          );
        },
      },
    ],
  },
  {
    id: 'eski-hesap',
    title: 'Eski Bir Hesap',
    settlementId: 'altinova',
    stages: [
      {
        id: 'tanidi',
        summary: 'Usta Haldor, kervan meydanında Malek\'i tanır: yıllar önce onu mağarada yaralı bırakan eski grup arkadaşı.',
        chance: (w) => (w.cal.season === 'spring' || w.cal.season === 'summer' ? 1 / 120 : 0),
        onEnter: (w) => {
          w.mem('haldor', 'Kervan meydanında Malek\'i tanıdı: yıllar önce onu mağarada yaralı bırakan adam.', 3);
          w.addRel('haldor', 'malek', -20);
        },
      },
      {
        id: 'itiraf',
        summary: 'Haldor, handa sık oturan Yüzbaşı Roland\'a Malek\'in geçmişini anlatır.',
        chance: () => 1 / 60,
        quest: {
          giverId: 'haldor',
          template: {
            kind: 'ikna',
            title: 'Kara Mağara\'yı hatırlat',
            text: 'Usta Haldor, bir süre susup: "Kervanbaşına git ve ona Kara Mağara\'yı hatırlat. Ne der, nasıl bakar, bana anlat. Sadece bu."',
            days: 10,
            gold: [20, 40],
            minTrust: 20,
          },
        },
        onEnter: (w) => {
          w.mem('roland', 'Usta Haldor ona alacaklıları Malek\'in eski bir ihanetini anlattı.', 2);
          w.addRel('roland', 'malek', -25);
          w.addRel('roland', 'haldor', 10);
        },
      },
      {
        id: 'senetler',
        summary: 'Roland, babasının borç senetlerinin izini sürer ve Lord\'a Malek\'in geçmişini anlatır.',
        chance: () => 1 / 60,
        quest: {
          giverId: 'roland',
          template: {
            kind: 'araştır',
            title: 'Senetlerin izi',
            text: 'Yüzbaşı Roland: "Babamın Malek\'e borcu ne kadar, senetler nerede? Hazinedar amcam bana defterleri göstermiyor. Kervan meydanındaki kâtiplerden biri bir şey biliyor olabilir."',
            days: 12,
            gold: [40, 70],
            minTrust: 25,
          },
        },
        onEnter: (w) => {
          w.mem('aldric', 'Oğlu Roland, alacaklısı Malek\'in eski bir ihanetini anlattı.', 2);
        },
      },
      {
        id: 'yuzlesme',
        summary: 'Lord, Malek ile yüzleşir. Malek ya adını korumak için borcun bir kısmını siler ya da borcu tahsile girişir.',
        chance: () => 1 / 40,
        quest: {
          giverId: 'aldric',
          template: {
            kind: 'koru',
            title: 'Kervanbaşıyla yüzleşme',
            text: 'Lord Aldric: "Bu gece Malek\'le kervan meydanında, onun çadırında görüşeceğim. Yanımda muhafız istemiyorum. Sen gel; Haldor\'un anlattıklarını sen de duymuşsun."',
            days: 4,
            gold: [60, 100],
            minTrust: 40,
          },
        },
        onEnter: (w) => {
          const aldric = w.npc('aldric');
          const malek = w.npc('malek');
          if (w.rand() < 0.5) {
            if (aldric) aldric.wealth = clamp(aldric.wealth + 10, 0, 100);
            if (malek) malek.wealth = clamp(malek.wealth - 10, 0, 100);
            const h = w.npc('haldor');
            if (h) h.mood = clamp(h.mood + 20, 0, 100);
            w.addRel('aldric', 'malek', -30);
            w.addRel('haldor', 'roland', 15);
            w.mem('haldor', 'Malek, Kara Mağara\'yı duyunca borcun bir kısmını sildi; yıllar sonra içi rahatladı.', 3, true);
            w.push(
              'Lord, Kervanbaşı Malek\'le yüzleşti',
              'Kervan meydanındaki gece görüşmesinden sonra Doğu Kervanı, Lordun borcunun bir kısmını sildiğini duyurdu. Hanın müdavimleri, Usta Haldor\'un o akşam yıllardır ilk kez şarkı söylediğini anlatıyor.'
            );
            return;
          }
          if (malek) malek.goal = clamp(malek.goal + 25, 0, 100);
          const s = w.state.settlements.altinova;
          s.unrest = clamp((s.unrest ?? 0) + 12, 0, 100);
          w.addRel('aldric', 'malek', -40);
          w.mem('aldric', 'Malek suçlamaları gülerek karşıladı ve borcun tamamını istedi.', 3, true);
          w.push(
            'Kervanbaşı Malek borcunu istiyor',
            'Doğu Kervanı, Lordun borcunun taksitlerini hemen istedi. Konak, ödemeyi yetiştirmek için kapı vergisini artırdı; pazarda homurdanmalar başladı.'
          );
        },
      },
    ],
  },
];

/** Yaklaşırken: işaretler, devriye sıklığı, yalnız dolaşan yerliler */
const APPROACH: ApproachProfile = {
  radiusKm: 8,
  patrolBoost: 1.5,
  localsPerHour: 35,
  signs: [
    { maxKm: 8, text: 'Yerde tekerlek izleri ve at nalı izleri var; buradan sık sık araba geçiyor.' },
    { maxKm: 6, text: 'Yol kenarında yontulmuş bir mil taşı duruyor; üstündeki ok {yon} yönünü gösteriyor.', stop: true },
    { maxKm: 4, text: 'Rüzgâr {yon} yönünden uzak bir çan sesi ve köpek havlamaları getiriyor.' },
    { maxKm: 2.5, text: 'Ufukta, {yon} yönünde, birçok bacadan yükselen duman ve surların gri çizgisi seçiliyor.' },
  ],
  locals: [
    { id: 'ins_oduncu', race: 'insan', occupation: 'odun taşıyan bir köylü', look: 'Omzunda balta, sırtında bağlanmış bir yük odun.', traits: ['çalışkan', 'temkinli'], axes: { cesaret: 0, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: 0, sadakat: 1 }, goal: 'Akşama kadar odunu şehre satmak.', goalHint: 'İşinde gücünde biri.', role: 'yardımcı', weight: 3 },
    { id: 'ins_arabaci', race: 'insan', occupation: 'eşek arabasıyla şehre giden bir satıcı', look: 'Arabasında çuvallar ve sepetler, kendisi güneşten yanmış.', traits: ['konuşkan', 'hesapçı'], axes: { cesaret: -1, merhamet: 0, hirs: 1, durustluk: 0, sosyallik: 2, sadakat: 0 }, goal: 'Malını pazara yetiştirmek.', goalHint: 'Satacak bir şeyleri var gibi.', role: 'yolcu', weight: 3 },
    { id: 'ins_coban', race: 'insan', occupation: 'koyun güden bir çoban', look: 'Elinde değnek, omzunda heybe, yanında bir köpek.', traits: ['sakin', 'az konuşan'], axes: { cesaret: 0, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: 0, sadakat: 1 }, goal: 'Sürüyü otlatıp akşam ağıla döndürmek.', goalHint: 'Sürüsüne göz kulak oluyor.', role: 'yardımcı', weight: 2 },
  ],
};

export const ALTINOVA: SettlementContent = {
  id: 'altinova',
  race: 'insan',
  governance: 'lordluk',
  scale: 'şehir',
  stranger: {
    stance: 'açık',
    summary:
      'Altınova açık bir ticaret şehridir: kapıdan günde yüzlerce yolcu, tüccar ve kervan geçer, yabancı kimsenin dikkatini çekmez. İnsanların yanında cüceler, elfler, hayvan-soylular, orklar ve kuzeyliler (iki metreye varan iri insanlar) yaşar; küçük sürtüşmeler, pazarlık kavgaları ve meyhane laf atmaları dışında herkes rahattır. Lordun konağına ise işi ya da ünü olmayan alınmaz.',
    gate: 'Kapıdaki muhafızlar yalnızca yükü olanlardan geçiş vergisi ister; elleri boş bir yolcuyu sorgusuz geçirirler.',
    gateMinutes: 5,
    places: { manor: 15 },
    fullAt: 0,
    refuseBelow: -50,
    faction: 'tuccarlar',
    sponsor: 10,
    races: 'Karışık bir şehir: cüce demirciler, elf tüccarlar, hayvan-soylu hamallar, ork paralı askerler ve kuzeyli kervan muhafızları gündelik hayatın parçası. Irk yüzünden kapı kapatılmaz; olsa olsa pazarda fiyat biraz artar.',
  },
  maxOpenQuests: 14,
  life: HUMAN_LIFE,
  names: { female: HUMAN_FEMALE_NAMES, male: HUMAN_MALE_NAMES },
  words: {
    divanTo: 'Lordun divanına',
    healer: 'Şifacı Annika',
    remedy: 'Yeşilkoru merhemi ya da dağ otu',
    marketAt: 'Pazarda',
    gambling: 'Kervan meydanındaki çadırlarda',
    wedding: "{a} ile {b} evlendi. Altın Başak Hanı'nda sabaha kadar çalgı çalındı, yamaç şarabı su gibi aktı.",
    wilds: 'ormana',
  },
  npcs: NPCS,
  concerns: CONCERNS,
  goalQuests: GOAL_QUESTS,
  goalReached: GOAL_REACHED,
  pairs: [
    ['haldor', 'selene', 60],
    ['haldor', 'malek', -25, true],
    ['selene', 'liora', 45],
    ['corin', 'silas', 20, true],
    ['brom', 'dorran', 55],
    ['brom', 'cedric', -30],
    ['tibb', 'annika', 55],
    ['tibb', 'silas', -30],
    ['silas', 'cedric', 50, true],
    ['silas', 'malek', 35],
    ['ninne', 'silas', -55],
    ['hendrick', 'roland', 45],
    ['hendrick', 'silas', -25],
    ['annika', 'elise', 60],
    ['dorran', 'cedric', -45],
    ['malek', 'aldric', -5],
    ['malek', 'cedric', 40, true],
    ['haldor', 'corin', 20],
    ['ninne', 'annika', 30],
  ],
  chains: CHAINS,
  approach: APPROACH,
};
