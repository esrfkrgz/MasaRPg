import type { ApproachProfile } from './types';
import {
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
 * Söğütçay: ırmak kıyısında balıkçılık ve tomrukla geçinen orman köyü. İhtiyarlar yönetir.
 * Dertleri ırmağa (taşkın, balık), ormana (tomruk siparişi, elf sınırı) ve köyün doğusundaki
 * goblin izlerine bağlıdır. Oswin Dede'nin eski goblin pazarlığı köyün en derin sırrıdır.
 */

const NPCS: SettlementContent['npcs'] = {
  oswin: { landmark: 'market', wealth: 50, short: 'Oswin Dede' },
  garrett: { landmark: 'manor', wealth: 55, short: 'Garrett Usta', tags: ['#yolcu', '#usta', '#kavgacı'] },
  hilda: { landmark: 'market', wealth: 45, female: true, short: 'Hilda Hanım', tags: ['#dükkân', '#yadigar'] },
  arlo: { landmark: 'grove', wealth: 5, short: 'Arlo' },
  rafe: { wealth: 55, short: 'Hancı Rafe', given: 'Rafe', tags: ['#dükkân', '#dar-gelir', '#yolcu', '#alacaklı', '#sevdalı', '#gezgin'] },
  maud: { wealth: 25, female: true, short: 'Maud Teyze', given: 'Maud', tags: ['#aile', '#dar-gelir', '#yadigar', '#kavgacı'] },
  edwin: { wealth: 20, short: 'Edwin', tags: ['#aile', '#sevdalı', '#dar-gelir'] },
  lark: { wealth: 15, female: true, short: 'Gözcü Lark', given: 'Lark', tags: ['#sevdalı', '#yolcu'] },
  corwin: { wealth: 35, short: 'Salcı Corwin', given: 'Corwin', tags: ['#yolcu', '#aile'] },
  ivy: { wealth: 20, female: true, short: 'Ivy', given: 'Ivy', tags: ['#sevdalı', '#dükkân'] },
};

const CONCERNS: ConcernDef[] = [
  {
    key: 'irmak_taskini',
    who: ['oswin', 'maud', 'rafe', 'hilda'],
    source: 'hayat',
    trigger: (w) => (w.cal.season === 'spring' ? 1 / 70 : 0),
    cooldownDays: 200,
    selfSolve: 0.05,
    questDelay: 1,
    quests: [
      {
        kind: 'koru',
        title: 'Seddi güçlendir',
        text: '{kisi}: "Karlar eriyor, ırmak her gün bir karış yükseliyor. Kıyıdaki toprak seddi kum torbalarıyla yükseltmezsek iskele de tütsühane de gider. Kürek tutabilen her ele ihtiyaç var."',
        days: 5,
        gold: [25, 45],
        where: 'pano',
      },
    ],
    onExpire: { mood: -10, wealth: -6, note: 'Irmak taştı; iskelenin yarısı ve iki kayık sürüklenip gitti.' },
  },
  {
    key: 'balik_az',
    who: ['maud', 'hilda'],
    source: 'hayat',
    trigger: (w) => (w.riverFish < 0.6 ? 0.1 : w.cal.season === 'summer' ? 1 / 160 : 1 / 500),
    cooldownDays: 90,
    selfSolve: 0.06,
    questDelay: 2,
    quests: [
      {
        kind: 'araştır',
        title: 'Ağlar neden boş?',
        text: '{kisi}: "Bir haftadır ağlar boş çıkıyor. Yukarıda biri dereyi mi kesti, su mu bozuldu, bilmiyorum. Dere boyunca yürü, ne gördüğünü söyle."',
        days: 8,
        gold: [20, 40],
      },
    ],
    onExpire: { mood: -6, wealth: -5 },
  },
  {
    key: 'direk_siparisi',
    who: ['garrett', 'edwin'],
    source: 'dünya',
    trigger: (w) => {
      const a = w.state.settlements.altinova;
      return a && a.stocks.odun < a.reserveFloor.odun * 1.5 ? 0.6 : 0;
    },
    stillValid: (w) => {
      const a = w.state.settlements.altinova;
      return Boolean(a) && a.stocks.odun < a.reserveFloor.odun * 1.9;
    },
    cooldownDays: 40,
    selfSolve: 0.05,
    questDelay: 1,
    quests: [
      {
        kind: 'koru',
        title: 'Tomruk arabalarına eşlik',
        text: '{kisi}: "Altınova tuz galerileri için direk istiyor, hem de acele. Üç araba tomruk yarın yola çıkıyor; yol ormanın kenarından geçiyor, yanında kılıçlı biri olsun."',
        days: 5,
        gold: [40, 70],
        where: 'pano',
      },
      {
        kind: 'getir',
        title: 'Fazladan kesim için el',
        text: '{kisi}: "Siparişi yetiştirmek için iki haftada iki aylık kesim lazım. Baltayı tutabilen herkese yevmiye veriyorum. Ama doğu çamlığının derinine girmiyoruz, orası yasak."',
        days: 10,
        gold: [25, 45],
        where: 'pano',
      },
    ],
    onExpire: { mood: -6, wealth: -4, note: 'Tomruk siparişi yetişmedi; Altınova direkleri başka yerden almaya başladı.' },
  },
  {
    key: 'goblin_izleri',
    who: ['lark', 'arlo', 'garrett'],
    source: 'dünya',
    trigger: (w) => (w.sneakCampsNear > 0 ? clamp(0.3 + w.sneakCampsNear * 0.2, 0, 0.9) : 0),
    stillValid: (w) => w.sneakCampsNear > 0 || w.raidCampsNear > 0,
    cooldownDays: 30,
    selfSolve: 0.04,
    questDelay: 1,
    quests: [
      {
        kind: 'araştır',
        title: 'Çamlıktaki izleri sür',
        text: '{kisi}: "Doğu çamlığının kenarında yeni goblin izleri var. Eski kampınkilerden değil, daha büyük ayaklar. Nereden geldiklerini ve kaç kişi olduklarını öğren."',
        days: 7,
        gold: [35, 60],
        where: 'pano',
      },
      {
        kind: 'koru',
        title: 'Tütsühaneye gece nöbeti',
        text: '{kisi}: "Geceleri tütsühanenin çevresinde ayak sesleri var. Balık kokusu onları çekiyor olmalı. Bu gece orada bekle; ben de çatıda olurum."',
        days: 4,
        gold: [25, 45],
      },
    ],
    onExpire: { mood: -8, wealth: -3, note: 'Tütsühaneden bir gece iki sepet balık çalındı; kapıda küçük pençe izleri vardı.' },
  },
];

const GOAL_QUESTS: Record<string, QuestTemplate[]> = {
  oswin: [
    {
      kind: 'ulak',
      title: 'Sonbahar sepeti',
      text: 'Oswin Dede, uzun bir sessizlikten sonra: "Bu sepeti ormandaki eski meşe kütüğünün dibine bırak. Bakma, bekleme, arkana dönme. Kimseye de söyleme, oğluma bile."',
      days: 6,
      gold: [20, 40],
      minTrust: 30,
    },
  ],
  garrett: [
    {
      kind: 'ikna',
      title: 'Kalıcı direk anlaşması',
      text: 'Garrett Usta: "Altınova\'nın tuz galerileri her yıl direk alıyor ama her seferinde pazarlık baştan başlıyor. Ustabaşı Dorran ile konuş; on yıllık bir anlaşma köyü kurtarır."',
      days: 12,
      gold: [35, 60],
    },
  ],
  hilda: [
    {
      kind: 'araştır',
      title: 'Kayınpederin gece yürüyüşleri',
      text: 'Hilda Hanım, kaşlarını çatarak: "Her sonbahar kayınpederim gece yarısı balık sepetiyle ormana gidiyor ve eli boş dönüyor. Peşine düş, kime gittiğini söyle. Kocam bilmesin."',
      days: 10,
      gold: [20, 40],
      minTrust: 10,
    },
  ],
  arlo: [
    {
      kind: 'koru',
      title: 'İlk gözcülük',
      text: 'Arlo, sapanını göstererek: "Lark bana tek başıma gözcülük yaptırmıyor. Benimle doğu çamlığına gel; bir gece yeter, annem de bilmesin!"',
      days: 8,
      gold: [0, 5],
      rewardNote: 'Arlo\'nun hayranlığı',
    },
  ],
  rafe: [
    {
      kind: 'karanlık',
      title: 'Gece kayığı',
      text: 'Hancı Rafe, göz kırparak: "Bu gece aşağı ırmağa birkaç çuval tuz inecek. Altınova kapısından geçmemiş tuz, anlıyorsun ya. Kayığa sen bin, ben handa kalırım."',
      days: 5,
      gold: [70, 120],
      dark: true,
      minTrust: 15,
    },
  ],
  maud: [
    {
      kind: 'getir',
      title: 'Balık Dönümü sepetleri',
      text: 'Dul Maud: "Sonbaharda ilk tütsülenmiş balık suya geri bırakılır; dere bize bunu bağışlasın diye. Benim kollarım artık ağ çekmiyor. Bana üç sepet taze balık getir, tütsüyü ben yaparım."',
      days: 8,
      gold: [20, 40],
    },
    {
      kind: 'arabulucu',
      title: 'Kızıma bir koca',
      text: 'Maud Teyze: "Kızımın gözü oduncu Edwin\'de, Edwin\'in gözü de kızımda; ama ikisi de ağzını açmıyor! Şu çocukla bir konuş, artık bir adım atsın."',
      days: 12,
      gold: [10, 25],
      rewardNote: 'Tütsü balığı ömür boyu',
    },
  ],
  edwin: [
    {
      kind: 'aile',
      title: 'Uyutmayan sır',
      text: 'Edwin, baltasına bakarak: "Bir şey yaptım, daha doğrusu birinin yapmasına yardım ettim. Elflerin bundan haberi olursa... Bana ne yapmam gerektiğini söyle. Önce dinle."',
      days: 10,
      gold: [5, 15],
      minTrust: 25,
    },
  ],
  lark: [
    {
      kind: 'araştır',
      title: 'Sınırdaki kesik kütükler',
      text: 'Gözcü Lark: "Elf sınırına yakın yaşlı çamlarda balta izleri buldum. Elfler görürse köyün başı yanar. Kim kesti, nereye taşıdı, öğren; ama yüksek sesle sorma."',
      days: 10,
      gold: [30, 55],
      minTrust: 15,
    },
    {
      kind: 'koru',
      title: 'Lonca sınavı için eşlik',
      text: 'Gözcü Lark: "Loncaya kaydolmak için bir goblin kampının yerini kanıtla birlikte getirmem lazım. Yalnız gidecek kadar aptal değilim; sen gelir misin?"',
      days: 12,
      gold: [30, 55],
      where: 'pano',
    },
  ],
};

const GOAL_REACHED: Record<string, string> = {
  garrett: 'Garrett Usta, Altınova tuz galerileriyle on yıllık bir direk anlaşması imzaladı; köyün kesesi doldu.',
  rafe: 'Hancı Rafe ırmaktaki bütün kayıkları kendi adına topladı; aşağı ırmağa inen her yük artık ondan geçiyor.',
  maud: 'Maud Teyze\'nin kızı ile oduncu Edwin\'in sözü kesildi; iskelede bütün gece balık kızartıldı.',
  lark: 'Gözcü Lark, Altınova loncasına kaydoldu; köyün ilk maceracısı oldu.',
  arlo: 'Arlo, Gözcü Lark\'ın yanında ilk resmî nöbetini tuttu.',
};

const CHAINS: ChainDef[] = [
  {
    id: 'sonbahar-sepetleri',
    title: 'Sonbahar Sepetleri',
    settlementId: 'sogutcay',
    stages: [
      {
        id: 'eksik',
        summary: 'Hilda, tütsühaneden her sonbahar balık sepetlerinin eksildiğini hesaplar.',
        chance: (w) => (w.cal.season === 'autumn' ? 1 / 25 : 0),
        onEnter: (w) => {
          w.mem('hilda', 'Bu sonbahar da tütsühaneden dört sepet eksildi.', 2);
          w.addRel('hilda', 'oswin', -10);
        },
      },
      {
        id: 'arlo',
        summary: 'Arlo, dedesini ormanda goblinlerle konuşurken gördüğünü Gözcü Lark\'a anlatır.',
        chance: (w) => (w.rel('arlo', 'lark') >= 40 ? 1 / 45 : 1 / 100),
        quest: {
          giverId: 'hilda',
          template: {
            kind: 'araştır',
            title: 'Gece yarısı sepetleri',
            text: 'Hilda Hanım: "Tütsühaneden her sonbahar sepet eksiliyor ve her seferinde kayınpederim ormandan dönüyor. Bu gece peşine düş. Ne görürsen gör, önce bana söyle."',
            days: 8,
            gold: [20, 40],
            minTrust: 10,
          },
        },
        onEnter: (w) => {
          w.mem('arlo', 'Dedesini goblinlerle konuşurken gördüğünü Lark\'a anlattı.', 3);
          w.mem('lark', 'Arlo\'nun dedesi hakkında anlattıklarını duydu.', 3);
        },
      },
      {
        id: 'yeni-kamp',
        summary: 'Eski pazarlığı tanımayan yeni bir goblin sürüsü köyün tütsühanesine saldırır.',
        chance: (w) => (w.state.goblinCamps.some((c) => (c.stage ?? 'raid') === 'raid') || w.state.goblinCamps.length > 2 ? 1 / 40 : 1 / 120),
        quest: {
          giverId: 'lark',
          template: {
            kind: 'araştır',
            title: 'Pazarlığı bilen goblin',
            text: 'Gözcü Lark: "Oswin Dede\'nin yıllardır sepet bıraktığı goblinler eski bir kampın. Ama yeni izler başka. Eski kampın şefi hâlâ yaşıyor mu, öğren. Konuşabilecek biri varsa o."',
            days: 10,
            gold: [40, 70],
            minTrust: 15,
          },
        },
        onEnter: (w) => {
          w.mem('oswin', 'Yeni goblinler tütsühaneye saldırdı; eski pazarlık artık kimseyi korumuyor.', 3, true);
          const s = w.settlement('sogutcay');
          s.unrest = Math.min(100, (s.unrest ?? 0) + 8);
          w.push(
            'Söğütçay tütsühanesine goblin baskını',
            'Bir gece küçük bir goblin sürüsü Söğütçay tütsühanesinin kapısını kırdı. Yıllardır baskın görmemiş köy şaşkın. Oswin Dede ise kimseyle konuşmuyor.'
          );
        },
      },
      {
        id: 'ihtiyarlar',
        summary: 'Oswin ya ihtiyarlara itiraf eder, ya ormana tek başına yeni bir pazarlığa gider.',
        chance: () => 1 / 35,
        quest: {
          giverId: 'oswin',
          template: {
            kind: 'koru',
            title: 'Son pazarlık',
            text: 'Oswin Dede, ilk kez gözlerini kaçırmadan: "Ormana gideceğim, eskisi gibi konuşmaya. Bu sefer yalnız değil. Arkamda dur, kılıcını çekme; çekmen gerekirse de tereddüt etme."',
            days: 6,
            gold: [50, 90],
            minTrust: 30,
          },
        },
        onEnter: (w) => {
          const pConfess = clamp(0.4 + w.rel('oswin', 'garrett') / 300 + w.rel('oswin', 'arlo') / 400, 0.2, 0.8);
          if (w.rand() < pConfess) {
            w.flag('oswin', 'Goblin pazarlığını ihtiyarlara itiraf etti; sözü artık eskisi gibi geçmiyor');
            w.flag('garrett', 'Köyün savunmasını üstlendi');
            w.addRel('oswin', 'garrett', 10);
            w.addRel('oswin', 'hilda', 10);
            w.mem('oswin', 'Kırk yıllık pazarlığını ihtiyarlar meclisinde anlattı.', 3, true);
            w.mem('garrett', 'Babasının sırrını herkesle aynı anda öğrendi ve köyün savunmasını üstlendi.', 3, true);
            w.push(
              'Oswin Dede\'nin kırk yıllık pazarlığı',
              'Söğütçay ihtiyarlar meclisinde Oswin Fenwick, kırk yıldır her sonbahar goblinlere balık bırakarak köyü koruduğunu itiraf etti. Kimisi ona hain dedi, kimisi kurtarıcı. Köyün savunması artık oğlu Garrett\'te; iskeleye ilk kez gece nöbeti kondu.'
            );
            return;
          }
          if (w.rand() < 0.55) {
            w.flag('oswin', 'Goblinlerle yeni bir pazarlık yaptı; kimse bilmiyor');
            w.mem('oswin', 'Ormana gitti ve yeni sürünün şefiyle yeni bir pazarlık yaptı.', 3);
            w.mem('arlo', 'Dedesi bir gece ormandan sağ döndü; bir daha baskın olmadı.', 3);
            w.push(
              'Söğütçay\'da baskınlar durdu',
              'Tütsühaneye yapılan baskından sonra köy nöbetler kurmaya hazırlanırken goblin izleri bir gecede kayboldu. Kimse nedenini bilmiyor. Oswin Dede\'nin o hafta bir gece eve geç döndüğünü yalnızca Hilda Hanım fark etti.'
            );
            return;
          }
          w.flag('oswin', 'Bir sonbahar gecesi ormana gitti ve dönmedi', true);
          w.flag('garrett', 'Köyün ihtiyarı oldu');
          w.setRuler('sogutcay', 'garrett', 'ihtiyarlar');
          w.mem('garrett', 'Babası ormandan dönmedi; köy ona baktı.', 3, true);
          w.mem('arlo', 'Dedesinin ormandan dönmeyeceğini herkesten önce anladı.', 3, true);
          w.mem('hilda', 'Kayınpederinin sepetleri kime götürdüğünü çok geç anladı.', 3, true);
          w.push(
            'Oswin Dede ormandan dönmedi',
            'Söğütçay\'ın en yaşlı ihtiyarı Oswin Fenwick bir sonbahar gecesi elinde bir balık sepetiyle doğu çamlığına girdi ve geri dönmedi. Arayıcılar yalnızca boş sepeti buldu. Köyün sözü artık oğlu Garrett\'te.'
          );
        },
      },
    ],
  },
  {
    id: 'yasli-camlar',
    title: 'Yaşlı Çamlar',
    settlementId: 'sogutcay',
    stages: [
      {
        id: 'kutuk',
        summary: 'Yeşilkoru muhafızları elf sınırına yakın yaşlı çamların kütüklerini bulur.',
        chance: () => 1 / 80,
        onEnter: (w) => {
          w.mem('caeryth', 'Sınıra yakın üç yaşlı çamın kesildiğini gördü; kütükler insan baltası işi.', 3);
          w.addRel('caeryth', 'garrett', -20);
        },
      },
      {
        id: 'elci',
        summary: 'Yeşilkoru\'dan bir elf heyeti köye gelir ve suçluyu ister.',
        chance: () => 1 / 50,
        quest: {
          giverId: 'edwin',
          template: {
            kind: 'arabulucu',
            title: 'Elf heyetinden önce',
            text: 'Edwin, sesini alçaltarak: "Elfler gelecek, biliyorum. Kesilen çamları Garrett Usta ile ben kestik. Onlarla benden önce biri konuşsun; savaş çıkmasın yeter."',
            days: 8,
            gold: [30, 55],
            minTrust: 20,
          },
        },
        onEnter: (w) => {
          w.mem('garrett', 'Yeşilkoru heyeti kesilen çamların hesabını sormaya geldi.', 3, true);
          w.mem('edwin', 'Elf heyetini görünce elleri titredi.', 2);
        },
      },
      {
        id: 'karar',
        summary: 'Garrett ya suçunu kabul edip fidan diker, ya da Konsey sınırda Söğütçay kerestesini yasaklar.',
        chance: () => 1 / 35,
        quest: {
          giverId: 'caeryth',
          template: {
            kind: 'araştır',
            title: 'Kütüklerin sahibi',
            text: 'Komutan Caeryth: "Söğütçay\'daki baltalardan hangisinin bu kesiği yaptığını öğren. İnsanlarla kavga istemem; ama yalan da istemem."',
            days: 10,
            gold: [40, 70],
            minTrust: 15,
          },
        },
        onEnter: (w) => {
          const pAmends = clamp(0.5 + w.rel('garrett', 'oswin') / 400 + w.rel('caelen', 'caeryth') / 500 - (w.flagged('vaeryn') ? 0.1 : 0), 0.25, 0.85);
          if (w.rand() < pAmends) {
            w.flag('garrett', 'Kesilen çamlar için Yeşilkoru\'ya yüz fidan dikti');
            w.addRel('garrett', 'caeryth', 30);
            w.mem('garrett', 'Elf sınırına kendi elleriyle yüz fidan dikti.', 3, true);
            w.mem('caeryth', 'İnsan ustanın suçunu kabul edip fidan dikmesine şaşırdı.', 3, true);
            w.push(
              'Söğütçay ile Yeşilkoru arasında fidan barışı',
              'Garrett Fenwick, elf sınırındaki yaşlı çamları kestiğini Yeşilkoru heyetine kendisi söyledi ve bir bahar boyunca sınıra yüz çam fidanı dikti. Komutan Caeryth fidanları tek tek saydı ve ilk kez bir insanın elini sıktı.'
            );
            return;
          }
          w.flag('garrett', 'Yeşilkoru sınırında kesim yasağına uğradı');
          w.addRel('garrett', 'caeryth', -20);
          const s = w.settlement('sogutcay');
          s.unrest = Math.min(100, (s.unrest ?? 0) + 10);
          w.mem('garrett', 'Konsey, Söğütçay oduncularını elf sınırının bir günlük yakınından yasakladı.', 3, true);
          w.push(
            'Yeşilkoru, Söğütçay oduncularına sınırı kapattı',
            'Kesilen yaşlı çamlar yüzünden Yeşilkoru Konseyi, Söğütçay oduncularının doğu çamlığına girmesini yasakladı. Köyün en iyi kerestesi o ormandan çıkıyordu; Garrett Usta\'nın siparişleri yarıya düştü.'
          );
        },
      },
    ],
  },
];

/** Yaklaşırken: işaretler, devriye sıklığı, yalnız dolaşan yerliler */
const APPROACH: ApproachProfile = {
  radiusKm: 5,
  patrolBoost: 1.5,
  localsPerHour: 30,
  signs: [
    { maxKm: 5, text: 'Söğütlerin bazısı budanmış, dalları sepet örmek için kesilmiş.' },
    { maxKm: 3, text: 'Su kenarında kurumaya serilmiş ağlar ve kıyıya çekilmiş bir sandal var.' },
    { maxKm: 1.5, text: '{yon} yönünden balık tütsüsü kokusu ve çocuk sesleri geliyor.' },
  ],
  locals: [
    { id: 'sc_balikci', race: 'insan', occupation: 'ağlarını toplayan bir balıkçı', look: 'Paçaları sıvalı, omzunda ıslak bir ağ, sepetinde birkaç balık.', traits: ['sakin', 'pratik'], axes: { cesaret: 0, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: 1, sadakat: 1 }, goal: 'Avını köye götürmek.', goalHint: 'Haber sormak istiyor gibi.', role: 'yardımcı', weight: 3 },
    { id: 'sc_sepetci', race: 'insan', occupation: 'söğüt dalı kesen bir sepetçi', look: 'Kucağında bir demet ince söğüt dalı, elinde küçük bir bıçak.', traits: ['konuşkan', 'meraklı'], axes: { cesaret: 0, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: 2, sadakat: 0 }, goal: 'Pazara yetişecek sepetleri örmek.', goalHint: 'İşinde gücünde.', role: 'yardımcı', weight: 2 },
  ],
};

export const SOGUTCAY: SettlementContent = {
  id: 'sogutcay',
  race: 'insan',
  governance: 'ihtiyarlar',
  scale: 'köy',
  stranger: {
    stance: 'temkinli',
    summary:
      'Söğütçay ihtiyarların yönettiği bir balıkçı ve oduncu köyüdür. Yabancıya kötü davranılmaz ama ona da hemen güvenilmez: köprüde biri nereden geldiğini sorar, handa göz üstünde tutulur. İskele, han ve köy yolu açıktır; tomruk ve maden direği deposuna ise tanınmayan sokulmaz, çünkü orada köyün kışlık geliri durur.',
    gate: 'Kuzey dere köprüsünde oturan bir yaşlı ya da oduncu yabancıyı selamlayıp nereden geldiğini, kime geldiğini sorar; cevap yeterse geçirir.',
    gateMinutes: 5,
    places: { manor: 10 },
    fullAt: 10,
    refuseBelow: -30,
    services: { ev: 'kabul' },
    sponsor: 10,
    races: 'Az yabancı görür; elfleri ırmak yukarısından tanır, hayvan-soylularla kürk ve balık takası yapar.',
  },
  maxOpenQuests: 6,
  life: HUMAN_LIFE,
  names: { female: HUMAN_FEMALE_NAMES, male: HUMAN_MALE_NAMES },
  words: {
    divanTo: 'ihtiyarlar meclisine',
    healer: 'Hilda Hanım',
    remedy: 'söğüt kabuğu ya da Çamlıyuva\'dan dağ otu',
    marketAt: 'İskelede',
    gambling: 'Handaki zar oyunlarında',
    wedding: '{a} ile {b} iskelenin ucunda, ırmağa çiçek atarak evlendi. Tütsühanede bütün gece balık kızartıldı.',
    wilds: 'doğu çamlığına',
  },
  npcs: NPCS,
  concerns: CONCERNS,
  goalQuests: GOAL_QUESTS,
  goalReached: GOAL_REACHED,
  pairs: [
    ['rafe', 'garrett', 30],
    ['maud', 'hilda', 55],
    ['edwin', 'garrett', 60],
    ['edwin', 'maud', 30],
    ['lark', 'arlo', 60],
    ['lark', 'garrett', 30],
    ['rafe', 'oswin', -10],
    ['maud', 'rafe', -15],
    // Şehirler arası
    ['hendrick', 'garrett', 25],
    ['garrett', 'dorran', 35],
  ],
  chains: CHAINS,
  approach: APPROACH,
};
