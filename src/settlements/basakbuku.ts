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
 * Başakbükü: ırmak kıvrımında, buğday ovalarının ortasında küçük bir değirmen köyü. Muhtarlıkla
 * yönetilir ve Altınova'ya un vergisi verir. Dertleri hasada, değirmen çarkına, ağıla dadanan
 * goblinlere ve kurtlara, vergi ulağına bağlıdır. Köy küçük olduğu için aynı anda az iş açılır.
 */

const NPCS: SettlementContent['npcs'] = {
  godric: { landmark: 'manor', wealth: 60, tags: ['#alacaklı'] },
  marta: { landmark: 'market', wealth: 50, female: true, short: 'Marta Hanım', tags: ['#yadigar'] },
  tobias: { landmark: 'manor', wealth: 45, short: 'Usta Tobias', tags: ['#dar-gelir', '#yolcu', '#sevdalı'] },
  wren: { landmark: 'tavern', wealth: 25, female: true, short: 'Wren', tags: ['#sevdalı'] },
  hamlin: { wealth: 45, short: 'Hancı Hamlin', given: 'Hamlin', tags: ['#dükkân', '#aile', '#yolcu'] },
  mabel: { wealth: 20, female: true, short: 'Mabel Nine', given: 'Mabel', tags: ['#aile', '#yadigar'] },
  will: { wealth: 40, short: 'Kâtip Will', given: 'Will', tags: ['#dar-gelir', '#alacaklı', '#sevdalı'] },
  nell: { wealth: 25, female: true, short: 'Arıcı Nell', given: 'Nell', tags: ['#aile', '#dar-gelir', '#sevdalı'] },
  pim: { wealth: 2, short: 'Çoban Pim', given: 'Pim', tags: ['#yetim'] },
  dale: { wealth: 25, short: 'Kalfa Dale', given: 'Dale', tags: ['#aile', '#sevdalı'] },
  rosie: { wealth: 20, female: true, short: 'Dokumacı Rosie', given: 'Rosie', tags: ['#dükkân', '#sevdalı', '#dar-gelir'] },
};

const CONCERNS: ConcernDef[] = [
  {
    key: 'hasat_kaygisi',
    who: ['godric', 'marta', 'tobias'],
    source: 'dünya',
    trigger: (w) => (w.badHarvest && (w.cal.season === 'summer' || w.cal.season === 'autumn') ? 0.6 : 0),
    stillValid: (w) => w.badHarvest,
    cooldownDays: 60,
    selfSolve: 0.04,
    questDelay: 2,
    quests: [
      {
        kind: 'getir',
        title: 'Tohumluk buğday',
        text: '{kisi}: "Bu yıl tarlalar yarısını verdi. Tohumluğu da yersek gelecek yıl ekecek bir şey kalmaz. Söğütçay\'dan ya da Altınova\'dan on çuval tohumluk getirebilir misin?"',
        days: 12,
        gold: [30, 55],
        where: 'pano',
      },
      {
        kind: 'ikna',
        title: 'Vergiye erteleme',
        text: '{kisi}: "Altınova\'ya bu yıl un vergisinin tamamını verirsek köy kışı çıkaramaz. Konakta biriyle konuş, yarısını gelecek yıla ertelesinler."',
        days: 14,
        gold: [40, 65],
        minTrust: 10,
      },
    ],
    onExpire: { mood: -10, wealth: -6, note: 'Köy tohumluk buğdayın bir kısmını yemek zorunda kaldı.' },
  },
  {
    key: 'agil_baskini',
    who: ['pim', 'godric', 'nell'],
    source: 'dünya',
    trigger: (w) => (w.sneakCampsNear > 0 ? clamp(0.3 + w.sneakCampsNear * 0.2, 0, 0.9) : w.hungryWolvesNear > 0 ? 0.4 : 0),
    stillValid: (w) => w.sneakCampsNear > 0 || w.hungryWolvesNear > 0,
    cooldownDays: 25,
    selfSolve: 0.05,
    questDelay: 1,
    quests: [
      {
        kind: 'koru',
        title: 'Ağıla gece nöbeti',
        text: '{kisi}: "Geceleri ağıldan koyun eksiliyor. İzler küçük, çıplak ayak izi gibi... ve kahkaha sesi duydum. Üç gece ağılın başında bekleyecek biri lazım."',
        days: 5,
        gold: [25, 45],
        where: 'pano',
      },
      {
        kind: 'bul',
        title: 'Kaçırılan kuzular',
        text: '{kisi}: "Dört kuzu götürüldü. İzler meşe korusuna giriyor. Goblinlerin eline geçmeden geri getirilirse belki hâlâ sağdırlar."',
        days: 4,
        gold: [30, 50],
        where: 'pano',
      },
    ],
    onExpire: { mood: -8, wealth: -4, note: 'Ağıldan bir gecede yedi koyun götürüldü.' },
  },
  {
    key: 'cark_arizasi',
    who: ['tobias', 'godric'],
    source: 'hayat',
    trigger: (w) => (w.cal.season === 'winter' ? 1 / 120 : 1 / 320),
    cooldownDays: 90,
    selfSolve: 0.06,
    questDelay: 1,
    quests: [
      {
        kind: 'getir',
        title: 'Çark için meşe kiriş',
        text: '{kisi}: "Değirmen çarkının mili çatladı. Söğütçay\'daki Garrett Usta\'dan kuru meşe kiriş getirtmeliyiz; çark dönmezse köyün unu da dönmez."',
        days: 8,
        gold: [30, 55],
        where: 'pano',
      },
      {
        kind: 'araştır',
        title: 'Buz tutan bent',
        text: '{kisi}: "Irmağın yukarısında bent buz tuttu, su gelmiyor. Bir de birinin bentte oynadığından şüpheleniyorum. Git bak, ne gördüğünü söyle."',
        days: 6,
        gold: [20, 40],
      },
    ],
    onExpire: { mood: -8, wealth: -5, note: 'Değirmen iki hafta durdu; köy Altınova\'ya un yerine tahıl göndermek zorunda kaldı.' },
  },
  {
    key: 'vergi_ulagi',
    who: ['will', 'godric'],
    source: 'dünya',
    trigger: (w) => (w.cal.season === 'autumn' ? 0.08 : 0),
    cooldownDays: 200,
    selfSolve: 0.05,
    questDelay: 2,
    quests: [
      {
        kind: 'koru',
        title: 'Un vergisini Altınova\'ya ulaştır',
        text: '{kisi}: "Vergi arabası yarın yola çıkıyor. Geçen yıl yolda iki çuval kayboldu ve köyün hesabına yazıldı. Bu yıl yanında biri olsun."',
        days: 6,
        gold: [30, 55],
        where: 'pano',
      },
    ],
    onExpire: { mood: -5, wealth: -4, note: 'Vergi arabası Altınova\'ya eksik vardı; fark köyün hesabına yazıldı.' },
  },
  {
    key: 'koru_izleri',
    who: ['nell'],
    source: 'dünya',
    trigger: (w) => (w.sneakCampsNear > 0 || w.raidCampsNear > 0 ? 0.3 : 0),
    stillValid: (w) => w.sneakCampsNear > 0 || w.raidCampsNear > 0,
    cooldownDays: 60,
    selfSolve: 0.03,
    questDelay: 2,
    quests: [
      {
        kind: 'araştır',
        title: 'Korudaki küçük izler',
        text: 'Arıcı Nell: "Kovanlarımdan ikisi devrilmiş, petekler yalanmış. İzler korunun içine gidiyor. Ben yalnız giremem; sen bir bak, kaç tane olduklarını söyle."',
        days: 8,
        gold: [25, 45],
        where: 'pano',
      },
    ],
    onExpire: { mood: -6, wealth: -6 },
  },
];

const GOAL_QUESTS: Record<string, QuestTemplate[]> = {
  godric: [
    {
      kind: 'ikna',
      title: 'Değirmen oğluma kalsın',
      text: 'Muhtar Godric: "Muhtarlık seçimi yaklaşıyor. Köylüler Tobias\'ı fazla hırslı buluyor. Hanın önünde biraz konuş; oğlumun ne kadar çalıştığını herkes duysun."',
      days: 10,
      gold: [20, 40],
    },
  ],
  marta: [
    {
      kind: 'ulak',
      title: 'Kızım için bir mektup',
      text: 'Marta Hanım: "Altınova\'da şifahanede Leydi Elise\'ye bu mektubu götür. Wren şehre giderse yanında güvenilir birinin olmasını istiyorum. Godric bilmesin."',
      days: 12,
      gold: [20, 35],
      minTrust: 15,
    },
  ],
  tobias: [
    {
      kind: 'araştır',
      title: 'İkinci çarkın yeri',
      text: 'Usta Tobias: "Irmağın aşağısında ikinci çark için en iyi yeri bulmam lazım. Akıntıyı ölç, kıyıyı yokla. Babam inanmıyor ama inanacak."',
      days: 10,
      gold: [30, 50],
    },
  ],
  wren: [
    {
      kind: 'aile',
      title: 'Kılıç tutmayı öğret',
      text: 'Wren, gözleri parlayarak: "Bana kılıç tutmayı öğretir misin? Gizlice, ambarın arkasında. Bahar gelmeden en azından kendimi koruyabilmeliyim."',
      days: 10,
      gold: [5, 15],
      rewardNote: 'Wren\'in hayranlığı',
    },
  ],
  hamlin: [
    {
      kind: 'ikna',
      title: 'Kervanlar burada konaklasın',
      text: 'Hancı Hamlin: "Kervanlar köyü geçip Altınova\'ya kadar gidiyor. Kervanbaşı Malek ile konuş; burada gecelerlerse arpa ve yatak benden yarı fiyata."',
      days: 12,
      gold: [25, 45],
    },
  ],
  mabel: [
    {
      kind: 'getir',
      title: 'Ocak\'a ilk ekmek',
      text: 'Ebe Mabel: "Yeni gelin evinin ocağı Ocak ruhuna ilk ekmekle tanıtılır. Değirmenden taze un, dereden temiz su ve Söğütçay\'dan bir dal söğüt getir; ekmeği ben yoğururum, ocak sana da hayır duası eder."',
      days: 8,
      gold: [20, 40],
      rewardNote: 'Ocak ruhunun hayır duası: köy halkı sana evlerinden biri gibi bakar.',
    },
    {
      kind: 'aile',
      title: 'Bir ebe çırağı',
      text: 'Mabel Nine: "Ellerim artık titriyor. Köyde ebeliği öğrenmek isteyen bir kız var mı, bir sor. Kimse yoksa Söğütçay\'a da sorarsın."',
      days: 14,
      gold: [10, 20],
    },
  ],
  will: [
    {
      kind: 'karanlık',
      title: 'Ambar sayımı',
      text: 'Kâtip Will, defterini kapatarak: "Ambarın altındaki çukurun yerini bulursan Altınova\'da bana kâtiplik kapısı açılır. Sen de payını alırsın. Muhtar bilmeyecek."',
      days: 10,
      gold: [60, 100],
      dark: true,
      minTrust: 20,
    },
  ],
  nell: [
    {
      kind: 'bul',
      title: 'Yolcu\'nun tabağı',
      text: 'Arıcı Nell: "Hasattan sonra yol kenarına Yolcu için bir tabak bırakırız. Bu yıl tabak sabaha boş değil, kırık bulundu. Kim kırdı? Yolcu kızgın mı, yoksa biri bizimle alay mı ediyor? Öğren bana."',
      days: 8,
      gold: [20, 45],
    },
    {
      kind: 'ulak',
      title: 'Bal Altınova pazarına',
      text: 'Arıcı Nell: "Bu yılın balı güzel oldu. Altınova pazarında Fırıncı Ninne bal arıyormuş; bu iki küpü ona götür, fiyatı da benim için o koysun."',
      days: 10,
      gold: [20, 35],
    },
  ],
  pim: [
    {
      kind: 'bul',
      title: 'Kaçan koç',
      text: 'Çoban Pim, ağlamaklı: "Muhtarın en iyi koçu ovaya kaçtı. Bulamazsam beni ahırdan kovar. Bir koç, kıvrık boynuzlu, sol kulağı kesik!"',
      days: 5,
      gold: [5, 10],
      where: 'pano',
    },
  ],
};

const GOAL_REACHED: Record<string, string> = {
  tobias: 'Usta Tobias ırmağın aşağısına ikinci bir çarkın temelini attı; köyde herkes kazmayla yardıma koştu.',
  hamlin: 'Doğu Kervanı ilk kez Başak Ocağı Hanı\'nda konakladı; köy bir gecede bir aylık para kazandı.',
  nell: 'Arıcı Nell\'in balı Altınova pazarında Başakbükü\'nün adını duyurdu.',
  will: 'Kâtip Will, Altınova hazinesinde bir kâtiplik aldı; köyden ayrılırken kimse el sallamadı.',
  mabel: 'Mabel Nine bir çırak buldu; köyün yeni ebesi yetişiyor.',
};

const CHAINS: ChainDef[] = [
  {
    id: 'gizli-cukur',
    title: 'Ambarın Altındaki Çukur',
    settlementId: 'basakbuku',
    stages: [
      {
        id: 'saklama',
        summary: 'Kötü hasat yılında Godric, tahılın bir kısmını ambarın altındaki gizli çukura indirir.',
        chance: (w) => (w.state.harvest?.quality === 'zayif' || w.state.harvest?.quality === 'kuraklik' ? 1 / 15 : 0),
        onEnter: (w) => {
          w.mem('godric', 'Kötü hasatta tahılın bir kısmını gizli çukura indirdi.', 2);
          w.mem('will', 'Ambar sayımında bu yıl da kırk çuval tutmadı.', 2);
        },
      },
      {
        id: 'hesap',
        summary: 'Kâtip Will, sessizliğinin fiyatını iki katına çıkarır; Godric öfkelenir.',
        chance: () => 1 / 45,
        quest: {
          giverId: 'godric',
          template: {
            kind: 'arabulucu',
            title: 'Kâtiple pazarlık',
            text: 'Muhtar Godric, kapıyı kapatıp: "Kâtip Will benden fazlasını istiyor. Onunla konuş, makul ol; ama Altınova\'ya bir mektup yazarsa köy biter, bunu da ona hatırlat."',
            days: 8,
            gold: [30, 55],
            minTrust: 20,
          },
        },
        onEnter: (w) => {
          w.addRel('godric', 'will', -25);
          w.mem('will', 'Muhtardan sessizliği için iki kat istedi.', 2);
        },
      },
      {
        id: 'mufettis',
        summary: 'Altınova hazinesinden bir müfettiş köye gelir; Will\'in raporu yola çıkmıştır.',
        chance: (w) => (w.rel('will', 'cedric') >= 0 ? 1 / 45 : 1 / 90),
        quest: {
          giverId: 'marta',
          template: {
            kind: 'koru',
            title: 'Müfettişi oyala',
            text: 'Marta Hanım: "Altınova\'dan bir müfettiş geliyor, ambarı saymak istiyor. Onu hanında bir iki gün oyala; iyi ye, iyi iç, avluda dolaşmasın."',
            days: 5,
            gold: [30, 50],
            minTrust: 15,
          },
        },
        onEnter: (w) => {
          w.mem('godric', 'Altınova hazinesinden bir müfettiş köye geldi.', 3, true);
        },
      },
      {
        id: 'kis',
        summary: 'Ya kıtlık kışında Godric çukuru açıp bütün köyü doyurur, ya da müfettiş çukuru bulur.',
        chance: () => 1 / 35,
        onEnter: (w) => {
          const famine = w.settlement('basakbuku').priceIndex
            ? (w.settlement('basakbuku').priceIndex!.tahil ?? 1) >= 1.4
            : false;
          const pHero = clamp((famine ? 0.55 : 0.35) + w.rel('godric', 'marta') / 300 - w.rel('will', 'cedric') / 300, 0.2, 0.8);
          if (w.rand() < pHero) {
            w.flag('godric', 'Gizli çukuru açıp kıtlıkta bütün köyü doyurdu');
            w.flag('will', 'Köyde kimse onunla konuşmuyor');
            w.addRel('godric', 'marta', 10);
            w.addRel('will', 'godric', -20);
            w.mem('godric', 'Çukuru herkesin önünde açtı ve son çuvala kadar dağıttı.', 3, true);
            const s = w.settlement('basakbuku');
            s.stocks.tahil += 60;
            s.unrest = Math.max(0, (s.unrest ?? 0) - 15);
            w.push(
              'Muhtar Godric çukuru açtı',
              'Kıtlığın en kötü haftasında Muhtar Godric, ambarın altındaki çukurdan kırk çuval tahıl çıkarıp herkesin önünde dağıttı. Altınova\'dan gelen müfettiş bunu "kaçakçılık" diye yazmak istedi, ama köylülerin bakışlarını görünce defterini kapattı.'
            );
            return;
          }
          w.flag('godric', 'Muhtarlıktan alındı; çukurdaki tahıl Altınova\'ya el konuldu');
          w.flag('tobias', 'Köyün yeni muhtarı');
          w.setRuler('basakbuku', 'tobias', 'seçim');
          w.addRel('godric', 'will', -40);
          w.addRel('tobias', 'godric', -10);
          w.mem('godric', 'Müfettiş çukuru buldu; muhtarlıktan alındı.', 3, true);
          w.mem('tobias', 'Babasının yerine muhtar oldu ama bu şekilde olsun istemezdi.', 3, true);
          const s = w.settlement('basakbuku');
          s.stocks.tahil = Math.max(0, s.stocks.tahil - 40);
          s.unrest = Math.min(100, (s.unrest ?? 0) + 15);
          w.push(
            'Başakbükü muhtarı görevden alındı',
            'Altınova hazinesinin müfettişi, Başakbükü ambarının altında vergiden saklanmış kırk çuval tahıl buldu. Tahıla el konuldu, Muhtar Godric görevden alındı ve yerine oğlu Tobias getirildi. Köyde herkes ihbarı kimin yaptığını biliyor.'
          );
        },
      },
    ],
  },
  {
    id: 'ikinci-cark',
    title: 'İkinci Çarkın Bedeli',
    settlementId: 'basakbuku',
    stages: [
      {
        id: 'taksit',
        summary: 'Hazinedar Cedric\'in adamı ilk taksiti istemeye gelir; Tobias ödeyemez.',
        chance: () => 1 / 80,
        onEnter: (w) => {
          w.mem('tobias', 'Hazinedarın adamı taksiti istedi; kesesi boştu.', 3);
          w.addRel('tobias', 'cedric', -15);
        },
      },
      {
        id: 'itiraf',
        summary: 'Tobias borcu ancak kız kardeşi Wren\'e açar; Wren, Hancı Hamlin\'den yardım ister.',
        chance: () => 1 / 50,
        quest: {
          giverId: 'tobias',
          template: {
            kind: 'tahsil',
            title: 'Borcu kazanmak',
            text: 'Usta Tobias, yorgun: "Altınova\'da birinin bana borcu var: Kervan meydanında bir un tüccarı. Ondan alacağımı alabilirsen hazinedarın taksidini öderim. Babam bilmeyecek."',
            days: 12,
            gold: [30, 55],
            minTrust: 15,
          },
        },
        onEnter: (w) => {
          w.addRel('tobias', 'wren', 10);
          w.mem('wren', 'Ağabeyinin hazinedara borçlu olduğunu öğrendi.', 3);
        },
      },
      {
        id: 'senet',
        summary: 'Cedric değirmenin yarısını ister; köy öğrenir.',
        chance: () => 1 / 50,
        quest: {
          giverId: 'wren',
          template: {
            kind: 'araştır',
            title: 'Senedin şartları',
            text: 'Wren: "Ağabeyim hazinedara bir senet imzalamış ama ne yazdığını okumamış bile! Altınova\'da senedin bir kopyasını bulabilir misin? Belki bir açığı vardır."',
            days: 14,
            gold: [30, 50],
            minTrust: 15,
          },
        },
        onEnter: (w) => {
          w.mem('godric', 'Oğlunun değirmenin yarısını hazinedara rehin verdiğini öğrendi.', 3, true);
          w.addRel('godric', 'tobias', -25);
        },
      },
      {
        id: 'sonuc',
        summary: 'Cedric düşmüşse senet geçersiz sayılır; değilse değirmenin yarısı hazinedara geçer.',
        chance: () => 1 / 35,
        onEnter: (w) => {
          if (w.flagged('cedric')) {
            w.flag('tobias', 'Borcu Hazinedar\'ın düşüşüyle silindi');
            w.addRel('godric', 'tobias', 20);
            w.mem('tobias', 'Hazinedar görevden alınınca senedi de geçersiz sayıldı.', 3, true);
            w.push(
              'Başakbükü değirmeni kurtuldu',
              'Altınova\'nın eski hazinedarının senetleri incelenince Tobias Brannock\'un borç senedinin de hukuka aykırı faizle yazıldığı anlaşıldı. Senet yırtıldı; Muhtar Godric oğluna yıllardır ilk kez sarıldı.'
            );
            return;
          }
          w.flag('tobias', 'Değirmenin yarısını Hazinedar Cedric\'e kaptırdı');
          w.addRel('godric', 'tobias', -15);
          w.addRel('godric', 'cedric', -40);
          w.mem('tobias', 'Değirmenin yarısı hazinedara geçti.', 3, true);
          const s = w.settlement('basakbuku');
          s.unrest = Math.min(100, (s.unrest ?? 0) + 10);
          w.push(
            'Değirmenin yarısı Altınova hazinedarına geçti',
            'Tobias Brannock borcunu ödeyemeyince Buzulbükü Su Değirmeni\'nin yarısı Hazinedar Cedric\'in adamlarına geçti. Köyün unu artık hazinedarın defterinden geçiyor; Başak Ocağı Hanı\'nda bunu yüksek sesle söyleyen yok.'
          );
        },
      },
    ],
  },
  {
    id: 'bahar-kervani',
    title: 'Bahar Kervanı',
    settlementId: 'basakbuku',
    stages: [
      {
        id: 'plan',
        summary: 'Wren, hana uğrayan genç bir kervancıyla bahar kervanında kaçmak için sözleşir.',
        chance: (w) => (w.cal.season === 'winter' ? 1 / 40 : 1 / 120),
        onEnter: (w) => {
          w.mem('wren', 'Genç bir kervancıyla bahar kervanında kaçmak için sözleşti.', 3);
        },
      },
      {
        id: 'hamlin',
        summary: 'Hancı Hamlin planı öğrenir; Godric\'e söylemekle sessiz kalmak arasında kalır.',
        chance: () => 1 / 40,
        quest: {
          giverId: 'hamlin',
          template: {
            kind: 'araştır',
            title: 'Kervancının kim olduğu',
            text: 'Hancı Hamlin: "Wren\'e kur yapan kervancı çocuğu tanımıyorum. Gerçekten kervancı mı, yoksa kızları şehre götürüp satanlardan mı? Altınova\'da birine sor."',
            days: 10,
            gold: [25, 45],
          },
        },
        onEnter: (w) => {
          w.mem('hamlin', 'Wren\'in kaçma planını öğrendi.', 2);
        },
      },
      {
        id: 'gidis',
        summary: 'Bahar kervanı gelir: Wren ya babasının rızasıyla, ya gece yarısı gizlice gider; ya da Marta onu son anda vazgeçirir.',
        chance: (w) => (w.cal.season === 'spring' ? 1 / 12 : 0),
        onEnter: (w) => {
          const blessing = w.rel('marta', 'godric') >= 60 && w.rand() < 0.5;
          if (blessing) {
            w.flag('wren', 'Babasının rızasıyla Altınova\'ya, maceracı loncasına gitti', true);
            w.mem('godric', 'Kızını kendi eliyle kervana bindirdi.', 3, true);
            w.mem('marta', 'Wren\'i kervanın arkasından uzun uzun izledi.', 3, true);
            w.push(
              'Wren Brannock Altınova yolunda',
              'Muhtarın kızı Wren, bahar kervanıyla Altınova\'ya, maceracı loncasına gitti. Muhtar Godric son ana kadar karşı çıktı; ama kervan kalkarken kızının eline babadan kalma kısa kılıcı tutuşturan da oydu.'
            );
            return;
          }
          if (w.rand() < 0.6) {
            w.flag('wren', 'Bir gece bahar kervanıyla gizlice kaçtı', true);
            w.addRel('godric', 'hamlin', -20);
            w.mem('godric', 'Kızı bir gece haber vermeden kaçtı.', 3, true);
            w.push(
              'Muhtarın kızı kaçtı',
              'Bahar kervanının yola çıktığı gece Wren Brannock da ortadan kayboldu. Muhtar Godric atını kervanın peşine sürdü ama yetişemedi. Köyde herkes Hancı Hamlin\'in bir şey bildiğini düşünüyor.'
            );
            return;
          }
          w.addRel('wren', 'marta', 15);
          w.mem('wren', 'Son gece annesiyle konuştu ve bu bahar kalmaya karar verdi.', 3, true);
          w.push(
            'Wren köyde kaldı',
            'Bahar kervanı Başakbükü\'nden geçti ve Wren Brannock arabaların arkasından yalnızca baktı. Ne olduğunu annesinden başka kimse bilmiyor.'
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
    { maxKm: 5, text: 'Ağaçlar arasında kesilmiş kütükler ve sürüklenmiş dal izleri; birileri buradan odun topluyor.' },
    { maxKm: 3, text: 'Rüzgâr {yon} yönünden horoz sesi ve köpek havlaması getiriyor.' },
    { maxKm: 1.5, text: '{yon} yönünde ekili tarlalar, çitler ve paçavradan bir korkuluk görünüyor; çitlerin bazısı yeni onarılmış.', stop: true },
  ],
  locals: [
    { id: 'bb_ciftci', race: 'insan', occupation: 'tarladan dönen bir köylü', look: 'Elinde çapa, yüzü güneşten yanmış; seni görünce bir an duraksadı.', traits: ['kuşkulu', 'çalışkan'], axes: { cesaret: -1, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: 0, sadakat: 1 }, goal: 'Hava kararmadan eve dönmek.', goalHint: 'Goblin korkusuyla tetikte.', role: 'yardımcı', weight: 3 },
    { id: 'bb_odunsu', race: 'insan', occupation: 'çalı çırpı toplayan bir köylü kadın', look: 'Sırtında bir bağ çalı, belinde bıçak.', traits: ['ürkek', 'dürüst'], axes: { cesaret: -1, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: 0, sadakat: 1 }, goal: 'Ocak için yakacak toplamak.', goalHint: 'Seni görünce ürktü.', role: 'yardımcı', weight: 2 },
  ],
};

export const BASAKBUKU: SettlementContent = {
  id: 'basakbuku',
  race: 'insan',
  governance: 'muhtarlık',
  scale: 'köy',
  stranger: {
    stance: 'açık',
    summary:
      'Başakbükü küçük bir çiftçi köyüdür: kapı, sur ya da sorgu yoktur, yabancı misafir sayılır ama herkes onu fark eder ve hakkında konuşur. Hana ve tarlalara rahatça girilir; değirmen muhtarlığın ve köyün ortak malıdır, tanınmayan birinin orada dolaşması hoş karşılanmaz. Bir iş görüp karnını doyuran yabancıya köy çabuk ısınır.',
    places: { manor: 10 },
    fullAt: 5,
    refuseBelow: -40,
    sponsor: 10,
    races: 'Elf ve hayvan-soyluları merakla karşılar; goblin baskınları yüzünden yeşil derili her şeyden korkar.',
  },
  maxOpenQuests: 6,
  life: HUMAN_LIFE,
  names: { female: HUMAN_FEMALE_NAMES, male: HUMAN_MALE_NAMES },
  words: {
    divanTo: 'muhtarın odasına',
    healer: 'Mabel Nine',
    remedy: 'papatya ve söğüt kabuğundan güçlü bir ilaç',
    marketAt: 'Köy yolunda',
    gambling: 'Handaki zar oyunlarında',
    wedding: '{a} ile {b} değirmenin önünde evlendi. Bütün köy harman yerinde dans etti, Marta Hanım\'ın ekmekleri sabaha kadar bitmedi.',
    wilds: 'meşe korusuna',
  },
  npcs: NPCS,
  concerns: CONCERNS,
  goalQuests: GOAL_QUESTS,
  goalReached: GOAL_REACHED,
  pairs: [
    ['hamlin', 'godric', 50],
    ['hamlin', 'wren', 55],
    ['mabel', 'marta', 60],
    ['will', 'godric', -10],
    ['will', 'cedric', 30, true],
    ['nell', 'mabel', 35],
    ['pim', 'godric', 40],
    ['pim', 'wren', 45],
    ['tobias', 'will', 15],
    // Şehirler arası
    ['ninne', 'godric', 15],
    ['tobias', 'cedric', 10, true],
    ['nell', 'garrett', 35],
  ],
  chains: CHAINS,
  approach: APPROACH,
};
