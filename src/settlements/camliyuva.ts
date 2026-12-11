import type { ApproachProfile } from './types';
import {
  BEAST_FEMALE_NAMES,
  BEAST_LIFE,
  BEAST_MALE_NAMES,
  clamp,
  type ChainDef,
  type ConcernDef,
  type QuestTemplate,
  type SettlementContent,
} from './types';

/**
 * Çamlıyuva: hayvan kulaklı orman klanlarının çitle çevrili kasabası. Klan Meclisi yönetir.
 * Altınova ile Yeşilkoru arasında aracılık yapar; avla yaşar. Dertleri ormanın av bolluğuna,
 * aç kurtlara, kaçak kürke ve klanlar arası gerilime bağlıdır.
 */

const NPCS: SettlementContent['npcs'] = {
  garron: { landmark: 'manor', wealth: 65 },
  rinna: { landmark: 'market', wealth: 80, female: true, short: 'Aracı Rinna', tags: ['#alacaklı', '#yolcu'] },
  kaia: { landmark: 'tavern', wealth: 35, female: true, short: 'Kaia', tags: ['#sevdalı', '#yolcu'] },
  morwen: { landmark: 'infirmary', wealth: 30, female: true, short: 'Morwen Ana', given: 'Morwen' },
  varek: { landmark: 'hunters', wealth: 75, short: 'Varek', tags: ['#alacaklı'] },
  bruna: { wealth: 45, female: true, short: 'Hancı Bruna', given: 'Bruna', tags: ['#dükkân', '#aile', '#yadigar', '#kavgacı'] },
  joss: { wealth: 30, short: 'Joss', tags: ['#dar-gelir', '#sevdalı', '#yolcu', '#gezgin'] },
  skarn: { wealth: 50, short: 'Skarn', tags: ['#kavgacı', '#alacaklı'] },
  ilka: { wealth: 20, female: true, short: 'Tabak Ilka', given: 'Ilka', tags: ['#aile', '#dar-gelir', '#dükkân', '#sevdalı'] },
  haskel: { wealth: 40, short: 'Haskel Usta', given: 'Haskel', tags: ['#aile', '#kavgacı', '#usta', '#yadigar'] },
  nima: { wealth: 5, female: true, short: 'Nima', tags: ['#aile'] },
  orik: { wealth: 30, short: 'Bekçi Orik', given: 'Orik', tags: ['#aile', '#dar-gelir', '#kavgacı', '#usta'] },
  pip: { wealth: 10, female: true, short: 'Ulak Pip', given: 'Pip', tags: ['#sevdalı', '#yolcu', '#gezgin'] },
  torben: { wealth: 35, short: 'Usta Torben', given: 'Torben', tags: ['#aile', '#usta'] },
};

const CONCERNS: ConcernDef[] = [
  {
    key: 'av_azaldi',
    who: ['haskel', 'garron', 'kaia', 'bruna'],
    source: 'dünya',
    trigger: (w) => (w.gameAbundance < 0.85 ? clamp((1 - w.gameAbundance) * 2, 0.3, 1) : 0),
    stillValid: (w) => w.gameAbundance < 0.95,
    cooldownDays: 35,
    selfSolve: 0.04,
    questDelay: 2,
    quests: [
      {
        kind: 'araştır',
        title: 'Yasak vadiyi gözle',
        text: '{kisi}: "Sürüler azaldı ama loca payları değişmedi. Biri yasak vadide avlanıyor. İki gece pusuda bekle; kimi görürsen gör, kulağının şeklini söyle yeter."',
        days: 8,
        gold: [40, 70],
        where: 'pano',
      },
      {
        kind: 'av',
        title: 'Kış eti',
        text: '{kisi}: "Avcılar eli boş dönüyor. Kuzey sırtlarında hâlâ yaban domuzu var derler. Üç domuz getirebilirsen hanın kazanı kış boyunca kaynar."',
        days: 9,
        gold: [35, 60],
        where: 'pano',
      },
    ],
    onExpire: { mood: -8, wealth: -4, note: 'Avcılar bir ay daha eli boş döndü; ocaklarda et yerine yosun çorbası kaynıyor.' },
  },
  {
    key: 'kurt_saldirisi',
    who: ['haskel', 'kaia', 'orik', 'garron'],
    source: 'dünya',
    trigger: (w) => (w.hungryWolvesNear > 0 ? 0.6 : 0),
    stillValid: (w) => w.hungryWolvesNear > 0,
    cooldownDays: 30,
    selfSolve: 0.05,
    questDelay: 1,
    quests: [
      {
        kind: 'koru',
        title: 'Aç kurtlar çitte',
        text: '{kisi}: "Aç bir kurt sürüsü geceleri çitin dibine kadar geliyor. Kurt kulaklılar olarak onlara el kaldırmak istemeyiz ama çocuklar dışarı çıkamıyor. Sürüyü uzaklaştır."',
        days: 5,
        gold: [40, 70],
        where: 'pano',
      },
    ],
    onExpire: { mood: -10, note: 'Aç kurtlar çiti aşıp bir ağıla girdi; iki keçi götürüldü.' },
  },
  {
    key: 'tek_goz',
    who: ['haskel', 'orik', 'kaia'],
    source: 'dünya',
    trigger: (w) => (w.legends.includes('Tek Göz') ? 0.35 : 0),
    stillValid: (w) => w.legends.includes('Tek Göz'),
    cooldownDays: 60,
    selfSolve: 0.02,
    questDelay: 2,
    quests: [
      {
        kind: 'av',
        title: 'Tek Göz\'ün izi',
        text: '{kisi}: "Tek Göz denen o yaşlı kurt tuzaklarımızı tek tek boşaltıyor, sürüsünü çitlerin dibine kadar getiriyor. Kurt kulaklı olarak bir kurda el kaldırmak bana ağır gelir; ama bu bir kurt değil artık, bir lanet. İnini bul, gerisine Meclis karar versin."',
        days: 12,
        gold: [60, 95],
        where: 'pano',
      },
    ],
    onExpire: { mood: -8, note: 'Tek Göz\'ün sürüsü bir gece ağıllara girdi; sabah üç koyunun izi bile kalmamıştı.' },
  },
  {
    key: 'kara_pence',
    who: ['orik', 'haskel', 'kaia'],
    source: 'dünya',
    trigger: (w) => (w.legends.includes('Kara Pençe') ? 0.4 : 0),
    stillValid: (w) => w.legends.includes('Kara Pençe'),
    cooldownDays: 45,
    selfSolve: 0.03,
    questDelay: 1,
    quests: [
      {
        kind: 'koru',
        title: 'Kara Pençe et askısında',
        text: '{kisi}: "O kara ayı yine geldi; av locasının et askısını devirdi, tütsü çukurunu dağıttı. Kışlık etimiz bu gidişle bahara çıkmaz. Bir gece askının başında bekle, ya da onu bu ormandan sonsuza dek uzaklaştır."',
        days: 6,
        gold: [45, 80],
        where: 'pano',
      },
    ],
    onExpire: { mood: -10, wealth: -4, note: 'Kara Pençe locanın deposunu kırdı; kışlık tütsülenmiş etin yarısı gitti.' },
  },
  {
    key: 'kurk_firsati',
    who: ['varek', 'skarn'],
    source: 'dünya',
    trigger: (w) => (w.cal.season === 'autumn' || w.cal.season === 'winter' ? 0.25 : w.gameAbundance < 0.9 ? 0.2 : 0),
    cooldownDays: 40,
    selfSolve: 0.06,
    questDelay: 1,
    quests: [
      {
        kind: 'karanlık',
        title: 'Yasak vadide av',
        text: '{kisi}: "Yasak vadide sürüler hâlâ dolu. Gece in, sabaha kadar on post çıkar, mühürsüz olarak tabakhanenin arka kapısına bırak. Loca bilmeyecek."',
        days: 6,
        gold: [80, 130],
        dark: true,
        minTrust: 15,
      },
      {
        kind: 'karanlık',
        title: 'Gözcüyü oyala',
        text: '{kisi}: "Kuledeki tavşan kulaklı kız fazla şey görüyor. Bu gece onu kulelerden uzak tut; nasıl yapacağın seni ilgilendirir."',
        days: 4,
        gold: [60, 100],
        dark: true,
        minTrust: 25,
      },
    ],
    solvedNote: 'Gece tabakhanenin arka kapısından birkaç balya daha çıktı.',
    onExpire: { mood: -3 },
  },
  {
    key: 'aracilik_gerilimi',
    who: ['rinna', 'joss'],
    source: 'hayat',
    trigger: () => 1 / 180,
    cooldownDays: 70,
    selfSolve: 0.06,
    questDelay: 2,
    quests: [
      {
        kind: 'ulak',
        title: 'Elf kervanına teklif',
        text: '{kisi}: "Yeşilkoru tüccarları bizi atlayıp Altınova\'ya gitmeye niyetli. Bu teklifi kervanbaşlarına götür: komisyonu biraz indiririz, yeter ki yolları Çamlıyuva\'dan geçsin."',
        days: 9,
        gold: [35, 60],
      },
      {
        kind: 'karanlık',
        title: 'Kayıp sandık',
        text: '{kisi}, gözlerini kaçırarak: "Bir elf kervanının sandıklarından biri yolda kaybolsa... sigortası yine bizden ödenir, değil mi? Sandık da bizde kalır."',
        days: 7,
        gold: [70, 120],
        dark: true,
        minTrust: 20,
      },
    ],
    onExpire: { mood: -5, wealth: -4 },
  },
  {
    key: 'kis_eti',
    who: ['morwen', 'bruna'],
    source: 'dünya',
    trigger: (w) => (w.cal.season === 'autumn' ? 0.05 : 0),
    cooldownDays: 200,
    selfSolve: 0.06,
    questDelay: 3,
    quests: [
      {
        kind: 'getir',
        title: 'Kış için ardıç ve tuz',
        text: '{kisi}: "Kış etini tütsülemek için ardıç dalı, saklamak için Altınova tuzu lazım. Tuzu pazardan, ardıcı da kuzey yamaçlarından getirebilir misin?"',
        days: 12,
        gold: [25, 45],
      },
    ],
    onExpire: { mood: -4 },
  },
  {
    key: 'salgin_ana',
    who: ['morwen'],
    source: 'dünya',
    trigger: (w) => (w.crises.has('plague') ? 1 : w.s.illnessRatePct >= 0.85 && w.herbFill < 0.35 ? 0.5 : 0),
    stillValid: (w) => w.crises.has('plague') || w.herbFill < 0.45,
    cooldownDays: 25,
    selfSolve: 0.03,
    questDelay: 0,
    quests: [
      {
        kind: 'av',
        title: 'Dağ otu ve kurt üzümü',
        text: 'Morwen Ana, öksürük sesleri arasında: "Ateş düşmüyor. Dere boyunca dağ otu, kayalıklarda kurt üzümü biter. Elinden geldiğince çok topla; yavrular önce."',
        days: 6,
        gold: [30, 55],
        where: 'pano',
      },
    ],
    onExpire: { mood: -12, health: -8, note: 'Ot evinin önünde hasta kuyruğu çite kadar uzadı; Morwen Ana iki gece uyumadı.' },
  },
];

const GOAL_QUESTS: Record<string, QuestTemplate[]> = {
  garron: [
    {
      kind: 'araştır',
      title: 'Meclis için kanıt',
      text: 'Meclis Başı Garron: "Vaşakkulakların yasağı deldiğini biliyorum. Bilmek yetmez; meclisin önüne koyacağım bir post, bir tuzak, bir tanık getir."',
      days: 14,
      gold: [60, 100],
      minTrust: 15,
    },
  ],
  rinna: [
    {
      kind: 'ikna',
      title: 'Elf tüccarına pazarlık',
      text: 'Aracı Rinna, tatlı bir gülümsemeyle: "Yaprak Pazarı\'ndaki Ilvaris bizi atlamak istiyor. Ona Çamlıyuva yolu olmadan özlerinin yarısının bozulacağını... nazikçe anlat."',
      days: 10,
      gold: [40, 70],
    },
  ],
  kaia: [
    {
      kind: 'av',
      title: 'Hobgoblinin izi',
      text: 'Kaia, kuyruğu heyecanla sallanarak: "Goblin vadisinde bir hobgoblin dolaşıyormuş. İzini ben sürerim, sen yanımda ol. Kafasını meclise götürürsem kimse bana çocuk diyemez!"',
      days: 12,
      gold: [50, 90],
      where: 'pano',
      rewardNote: 'Kaia\'nın dostluğu',
    },
  ],
  morwen: [
    {
      kind: 'arabulucu',
      title: 'Dolunay yeminine tanık',
      text: 'Morwen Ana: "Ay Ana önünde edilen yeminin bir yabancı tanığı olursa iki klan da onu bozamaz. Dolunay gecesi Kurtpençe ile Vaşakkulak gençleri sınır taşında buluşacak. Orada dur, ikisini de dinle, kimseye kılıç çektirme."',
      days: 10,
      gold: [40, 70],
      minTrust: 20,
      rewardNote: 'İki klan arasında küçük ama gerçek bir barış.',
    },
    {
      kind: 'arabulucu',
      title: 'Ocak başında iki klan',
      text: 'Morwen Ana: "Vaşakkulakların büyüklerinden birini ot evime getir; Varek değil, yaşlı olanlardan biri. Eski bir yemini hatırlatmanın zamanı geldi."',
      days: 12,
      gold: [30, 50],
      minTrust: 20,
    },
  ],
  varek: [
    {
      kind: 'karanlık',
      title: 'Meclis oyları',
      text: 'Varek, gözlerini kısarak: "Küçük klanlardan iki büyük, meclis oylamasında kararsız. Birine av payı sözü ver, ötekinin borcunu hatırlat. Hangisine hangisi, sen bilirsin."',
      days: 10,
      gold: [100, 160],
      dark: true,
      minTrust: 20,
    },
  ],
  bruna: [
    {
      kind: 'av',
      title: 'Av Şenliği\'nin ilk avı',
      text: 'Hancı Bruna: "Şenlikte Ay Ana\'ya ilk av yabancı elinden sunulursa yılın bereketli geçtiğine inanılır. Bir yaban domuzu ya da geyik getir; ama yasaklı korudan değil, Ay Ana hırsız avı kabul etmez."',
      days: 8,
      gold: [30, 55],
    },
    {
      kind: 'getir',
      title: 'Hanın yeni kazanı',
      text: 'Hancı Bruna: "Kara Kış\'tan kalan kazanın dibi delindi. Altınova\'daki Usta Brom\'dan bakır bir kazan getir; parasını ben öderim, yolunu sen."',
      days: 12,
      gold: [30, 50],
    },
  ],
  joss: [
    {
      kind: 'ulak',
      title: 'Kendi müşterim',
      text: 'Joss, etrafına bakınarak: "Altınova\'da kendi müşterilerimi bulmam lazım; teyzem bilmeden. Bu kesede birkaç elf işi yüzük var. Kervan meydanındaki tüccarlara göster, fiyat al, gel."',
      days: 10,
      gold: [20, 40],
    },
  ],
  skarn: [
    {
      kind: 'karanlık',
      title: 'Locadaki harita',
      text: 'Skarn: "Locanın duvarındaki yasak vadiler haritası bu yıl yeniden çizilecek. Haskel\'in taslağını çal, ya da kopyasını çıkar. Nereye bakmayacaklarını bilmek istiyorum."',
      days: 8,
      gold: [70, 120],
      dark: true,
      minTrust: 15,
    },
  ],
  ilka: [
    {
      kind: 'tahsil',
      title: 'Kardeşimin senedi',
      text: 'Tabak Ilka, fısıldayarak: "Kardeşimin borç senedi Vaşakkulak sandığında. O senet olmazsa ben de serbest kalırım. Bunu kimseye söylediğimi söyleme."',
      days: 12,
      gold: [20, 40],
      minTrust: 25,
    },
  ],
  haskel: [
    {
      kind: 'koru',
      title: 'Geyik sürüsünün göçü',
      text: 'Haskel Usta: "Bahar göçünde geyik sürüsü dere geçidinden geçecek. Kimse avlamasın diye geçit boyunca nöbet tutacağız. Yay çekebiliyorsan gel."',
      days: 10,
      gold: [35, 60],
      where: 'pano',
    },
  ],
  nima: [
    {
      kind: 'aile',
      title: 'Bana iz sürmeyi öğret',
      text: 'Nima, kulakları dimdik: "Kaia çok meşgul. Sen bana iz okumayı öğretir misin? Bir gün, sadece bir gün! Karşılığında kasabada ne olup bittiğini sana ilk ben söylerim."',
      days: 10,
      gold: [0, 5],
      rewardNote: 'Kasabanın bütün haberleri',
    },
  ],
  orik: [
    {
      kind: 'getir',
      title: 'Çit için dere taşı',
      text: 'Bekçi Orik: "Çitin güney ayağı çürüyor. Dere yatağından yassı taş taşıyacak iki sağlam sırt lazım. Ödemesi az ama yemeği bol."',
      days: 10,
      gold: [20, 35],
      where: 'pano',
    },
  ],
};

const GOAL_REACHED: Record<string, string> = {
  varek: 'Varek Vaşakkulak meclis oylamasında küçük klanların desteğini aldı; Meclis Başlığı yarışı kızıştı.',
  rinna: 'Aracı Rinna, Yeşilkoru tüccarlarıyla yeni bir anlaşma yaptı; aracılık Kurtpençe\'lerde kaldı.',
  kaia: 'Kaia Kurtpençe meclise bir hobgoblin dişi getirdi; klan büyükleri ona ilk kez ayağa kalktı.',
  haskel: 'Haskel Usta\'nın av yasakları işe yaradı; geyik sürüleri dere geçidine döndü.',
  bruna: 'Çam Ateşi Hanı\'nın yeni bakır kazanı geldi; Bruna bütün kasabaya bedava çorba dağıttı.',
  orik: 'Bekçi Orik çitin güney ayağını taş temelle yeniledi ve bunu herkese tek tek anlattı.',
};

const CHAINS: ChainDef[] = [
  {
    id: 'kacak-kurk',
    title: 'Mühürsüz Kürkler',
    settlementId: 'camliyuva',
    stages: [
      {
        id: 'muhur',
        summary: 'Tabak Ilka, işlediği kürklerin yarısının mühürsüz olduğunu artık kendine bile saklayamaz; kuledeki Nima da arka kapıdaki balyaları görür.',
        chance: (w) => ((w.state.gameAbundance ?? 1) < 0.95 ? 1 / 40 : 1 / 90),
        onEnter: (w) => {
          w.mem('ilka', 'Bu ay işlediği kürklerin yarısı mühürsüzdü.', 2);
          w.mem('nima', 'Gece kuleden tabakhanenin arka kapısında balya taşındığını gördü.', 2);
        },
      },
      {
        id: 'tuzaklar',
        summary: 'Haskel Usta yasak vadide çelik tuzak hattını bulur; tuzaklar Vaşakkulak işçiliğidir.',
        chance: (w) => (w.rel('ilka', 'haskel') >= 20 ? 1 / 40 : 1 / 80),
        quest: {
          giverId: 'nima',
          template: {
            kind: 'araştır',
            title: 'Gece balyaları',
            text: 'Nima, kulakları titreyerek: "Her yeni ayda tabakhanenin arka kapısından balyalar çıkıyor, dereye iniyor. Benimle gece kuleye çık, nereye gittiklerini birlikte görelim."',
            days: 8,
            gold: [5, 15],
            rewardNote: 'Kaçak kürkün ilk ipucu',
          },
        },
        onEnter: (w) => {
          w.mem('haskel', 'Yasak vadide Vaşakkulak işi çelik tuzaklardan bir hat buldu.', 3);
          w.addRel('haskel', 'skarn', -20);
          w.addRel('haskel', 'varek', -15);
        },
      },
      {
        id: 'kanal',
        summary: 'Kaia, balyaların dere yoluyla Yeşilkoru kanallarına, Kayıkçı Faendor\'un teknelerine taşındığını izler.',
        chance: () => 1 / 50,
        quest: {
          giverId: 'haskel',
          template: {
            kind: 'av',
            title: 'Tuzak hattını sök',
            text: 'Haskel Usta: "Yasak vadide yirmi çelik tuzak var. Hepsini sök, birini sağlam getir; meclise koyacağım. Vaşakkulaklar seni görürse... hızlı koş."',
            days: 7,
            gold: [50, 80],
            where: 'pano',
          },
        },
        onEnter: (w) => {
          w.mem('kaia', 'Kaçak balyaların Yeşilkoru kanalına, kayıkçıların teknelerine gittiğini gördü.', 3);
          w.mem('faendor', 'Bir kurt kulaklı kızın kanala kadar onu izlediğini fark etti.', 2);
          w.addRel('kaia', 'varek', -20);
        },
      },
      {
        id: 'meclis',
        summary: 'Garron kanıtları Meclis\'e getirir; Varek ya düşer ya da Rinna\'nın ikinci defterini ortaya atarak karşı saldırıya geçer.',
        chance: () => 1 / 35,
        quest: {
          giverId: 'garron',
          template: {
            kind: 'koru',
            title: 'Meclis gecesi',
            text: 'Meclis Başı Garron: "Yarın gece kanıtları meclise koyacağım. Vaşakkulaklar silahlı gelecek; konağın kapısında yanımda biri olsun, klandan olmayan biri."',
            days: 5,
            gold: [60, 100],
            minTrust: 20,
          },
        },
        onEnter: (w) => {
          // Morwen Ana'nın eski yemini Varek'in annesine verilmişti; araya girerse kan dökülmez
          const pExpose = clamp(0.5 + w.rel('haskel', 'garron') / 400 + w.rel('morwen', 'varek') / 300 - w.rel('rinna', 'garron') / 500, 0.25, 0.85);
          if (w.rand() < pExpose) {
            w.flag('varek', 'Meclis\'te kaçak avla suçlandı; Vaşakkulakların meclis oyu bir yıllığına kaldırıldı');
            w.flag('skarn', 'Locadan atıldı', true);
            w.flag('vaeryn', 'Kaçak kürk ticaretinde adı geçti');
            w.addRel('garron', 'varek', -20);
            w.addRel('haskel', 'garron', 10);
            w.mem('varek', 'Meclis önünde kaçak avla suçlandı; Morwen Ana araya girmeseydi kan dökülecekti.', 3, true);
            w.mem('morwen', 'Eski yemini hatırlatarak iki klanın kılıçlarını kınına soktu.', 3, true);
            w.mem('ilka', 'Meclis\'te tanıklık etti; kardeşinin borcu silindi.', 3, true);
            w.push(
              'Vaşakkulakların kaçak avı ortaya çıktı',
              'Klan Meclisi\'ne getirilen tuzaklar ve tabakhane tanıklığı, Vaşakkulak avcılarının yıllardır yasak vadide avlanıp kürkleri Yeşilkoru kanallarından sattığını gösterdi. Skarn locadan atıldı, Vaşakkulakların meclis oyu bir yıllığına kaldırıldı. Kılıçlar çekildi ama Morwen Ana\'nın sözüyle kan dökülmedi. Yeşilkoru\'da Dördüncü Dal\'ın adı fısıltıyla anılıyor.'
            );
            w.state.hunterPressure = Math.max(0, (w.state.hunterPressure ?? 30) - 15);
            return;
          }
          w.flag('rinna', 'Aracılıktan el çektirildi; ikinci defteri meclise okundu');
          w.addRel('garron', 'rinna', -25);
          w.addRel('varek', 'garron', -10);
          w.mem('rinna', 'Varek ikinci defterini meclisin önünde okuttu; aracılık elinden alındı.', 3, true);
          w.mem('garron', 'Kaçak avı kanıtlamaya giderken karısının defteriyle yüz yüze geldi.', 3, true);
          w.mem('joss', 'Teyzesinin defterini taşıdığı ortaya çıktı.', 3, true);
          const s = w.settlement('camliyuva');
          s.unrest = Math.min(100, (s.unrest ?? 0) + 15);
          w.push(
            'Meclis\'te Kurtpençe\'lere karşı defter',
            'Meclis Başı Garron kaçak av kanıtlarını sunarken Varek Vaşakkulak, Aracılar Başı Rinna\'nın elf ticaretinde tuttuğu ikinci defteri ortaya koydu. Meclis kaçak av suçlamasını "kanıtsız" buldu; Rinna aracılıktan el çekti. Kasabada Kurtpençe\'lere güven sarsıldı.'
          );
        },
      },
    ],
  },
  {
    id: 'bulanik-gozler',
    title: 'Bulanık Gözler',
    settlementId: 'camliyuva',
    stages: [
      {
        id: 'fark',
        summary: 'Kaia, babasının uzaktaki izleri göremediğini fark eder.',
        chance: () => 1 / 70,
        onEnter: (w) => {
          w.mem('kaia', 'Babasının ormanda uzaktaki bir izi göremediğini fark etti.', 3);
          w.addRel('kaia', 'garron', 5);
        },
      },
      {
        id: 'avtoreni',
        summary: 'Bahar av töreninde Garron ilk oku ıskalar; meclis fısıldamaya başlar.',
        chance: (w) => (w.cal.season === 'spring' ? 1 / 20 : 1 / 200),
        quest: {
          giverId: 'kaia',
          template: {
            kind: 'aile',
            title: 'Babamın gözleri',
            text: 'Kaia, yere bakarak: "Babam uzağı göremiyor, eminim. Ninem bir ilaç bilir ama otları Yeşilkoru\'da. Kimseye söylemeden Maelis Usta\'ya gidip ne lazım olduğunu öğrenebilir misin?"',
            days: 12,
            gold: [30, 55],
            minTrust: 15,
          },
        },
        onEnter: (w) => {
          w.mem('garron', 'Bahar av töreninde ilk oku ıskaladı.', 3, true);
          w.mem('varek', 'Garron\'un töreni ıskaladığını gördü ve gülümsedi.', 2);
          w.addRel('varek', 'garron', -5);
        },
      },
      {
        id: 'ilac',
        summary: 'Morwen Ana, oğlunun gözleri için Yeşilkoru\'dan öz ister; Maelis gizlice yanıt verir ya da vermez.',
        chance: () => 1 / 45,
        quest: {
          giverId: 'morwen',
          template: {
            kind: 'getir',
            title: 'Göz özü',
            text: 'Morwen Ana: "Oğlumun gözüne benim otlarım yetmez. Yeşilkoru\'da Maelis Usta\'dan ay çiçeği özü iste. Aracılara söyleme, Konsey\'e hiç söyleme."',
            days: 14,
            gold: [40, 70],
            minTrust: 20,
          },
        },
        onEnter: (w) => {
          w.mem('morwen', 'Oğlunun gözleri için Yeşilkoru\'dan öz istedi.', 2);
          w.mem('maelis', 'Çamlıyuva\'nın şifacısından bir göz özü için mektup aldı.', 2);
        },
      },
      {
        id: 'veraset',
        summary: 'Garron ya iyileşir, ya başlığı kızına bırakır, ya da Varek meclisi ele geçirir.',
        chance: () => 1 / 40,
        onEnter: (w) => {
          const cured = w.rel('maelis', 'morwen') + w.rel('maelis', 'garron') > 20 && w.rand() < 0.5;
          if (cured) {
            w.flag('garron', 'Gözleri Yeşilkoru özüyle düzeldi');
            w.addRel('garron', 'maelis', 25);
            w.mem('garron', 'Yeşilkoru özüyle gözleri yeniden keskinleşti.', 3, true);
            w.push(
              'Meclis Başı Garron yeniden avda',
              'Bir süredir avdan uzak duran Meclis Başı Garron yeniden ormanda görüldü ve ilk okunu tam on iki adımdan bir tavşanın kulağına sapladı. Kimse ne olduğunu sormadı; Morwen Ana yalnızca gülümsedi.'
            );
            return;
          }
          const varekStrong = !w.flagged('varek');
          if (varekStrong && w.rand() < 0.45) {
            w.flag('garron', 'Meclis Başlığı\'nı kaybetti');
            w.flag('varek', 'Meclis Başı');
            w.setRuler('camliyuva', 'varek', 'seçim');
            w.addRel('kaia', 'varek', -30);
            w.mem('garron', 'Gözleri yüzünden meclisin güvenini kaybetti; başlık Varek\'e geçti.', 3, true);
            w.mem('varek', 'Sonunda Meclis Başı oldu.', 3, true);
            const s = w.settlement('camliyuva');
            s.unrest = Math.min(100, (s.unrest ?? 0) + 10);
            w.push(
              'Varek Vaşakkulak Meclis Başı oldu',
              'Garron Kurtpençe\'nin gözlerinin bozulduğu ortaya çıkınca Klan Meclisi yeni bir oylama yaptı. Vaşakkulak Klanı Başı Varek, küçük klanların oylarıyla Meclis Başı seçildi. İlk kararı av paylarını yeniden dağıtmak oldu.'
            );
            return;
          }
          w.flag('garron', 'Meclis Başlığı\'nı kızına devretti');
          w.flag('kaia', 'Meclis Başı (genç yaşında)');
          w.setRuler('camliyuva', 'kaia', 'devir');
          w.addRel('kaia', 'garron', 15);
          w.mem('garron', 'Meclis Başlığı\'nı kızı Kaia\'ya kendi eliyle devretti.', 3, true);
          w.mem('kaia', 'On dokuzunda Meclis Başı oldu; herkes ona bakıyor.', 3, true);
          w.push(
            'Kaia Kurtpençe Meclis Başı oldu',
            'Garron Kurtpençe meclisin önünde gözlerinin artık eskisi gibi görmediğini söyledi ve başlığı kızı Kaia\'ya devretti. Büyükler bir süre sessiz kaldı; sonra Morwen Ana ayağa kalktı ve ilk o selamladı.'
          );
        },
      },
    ],
  },
];

/** Yaklaşırken: işaretler, devriye sıklığı, yalnız dolaşan yerliler */
const APPROACH: ApproachProfile = {
  radiusKm: 7,
  patrolBoost: 2,
  localsPerHour: 50,
  signs: [
    { maxKm: 7, text: 'Ağaç gövdelerinde derin pençe izleri var; ama düzenli aralıklarla ve aynı yükseklikte, sınır işareti gibi.' },
    { maxKm: 5, text: 'Bir dala kurumaya asılmış postlar ve yere kurulmuş, ustaca gizlenmiş bir tuzak.' },
    { maxKm: 3, text: 'Uzaktan, {yon} yönünden, uzun bir uluma çağrısı yükselip sustu; bir başkası cevap verdi.' },
    { maxKm: 1.5, text: 'Havada odun dumanı ve kızaran et kokusu var; {yon} yönünden geliyor.' },
  ],
  locals: [
    { id: 'hs_avci', race: 'hayvan-kin', occupation: 'kurt soylu bir avcı', look: 'Kulakları dik, kuyruğu tetikte; elinde mızrak, omzunda bir geyik budu.', traits: ['gururlu', 'doğrudan', 'temkinli'], axes: { cesaret: 2, merhamet: 0, hirs: 0, durustluk: 1, sosyallik: 0, sadakat: 2 }, goal: 'Avını köye getirmek.', goalHint: 'Kokunu alıyor; kim olduğunu merak ediyor.', role: 'izci', weight: 4 },
    { id: 'hs_tuzakci', race: 'hayvan-kin', occupation: 'tuzaklarını kontrol eden bir tilki soylu tuzakçı', look: 'Kızıl kulaklar, çevik hareketler; belinde ipler ve kapanlar.', traits: ['kurnaz', 'meraklı'], axes: { cesaret: 0, merhamet: 0, hirs: 1, durustluk: 0, sosyallik: 1, sadakat: 1 }, goal: 'Tuzaklarını dolaşıp postları toplamak.', goalHint: 'Tuzaklarına yaklaşmanı istemiyor.', role: 'izci', weight: 3 },
    { id: 'hs_toplayici', race: 'hayvan-kin', occupation: 'yemiş toplayan bir ayı soylu kadın', look: 'İri yapılı, yuvarlak kulaklı; kucağında yemiş dolu bir sepet.', traits: ['sıcakkanlı', 'açık sözlü'], axes: { cesaret: 1, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: 1, sadakat: 1 }, goal: 'Kış için yemiş biriktirmek.', goalHint: 'İşinde gücünde.', role: 'yardımcı', weight: 2 },
  ],
};

export const CAMLIYUVA: SettlementContent = {
  id: 'camliyuva',
  race: 'hayvan-soylu',
  governance: 'klan-meclisi',
  scale: 'kasaba',
  stranger: {
    stance: 'temkinli',
    summary:
      'Çamlıyuva hayvan-soylu bir klan kasabasıdır; yabancıyı önce koklar, sonra konuşur. Çitteki kapıda kim olduğu ve ormanda ne aradığı sorulur, avcı ya da tüccarsa çabuk geçer. Ocak Meydanı, han, tabakhane ve şifacı herkese açıktır; ama Avcılar Locası, gözcü kuleleri ve klan konağı ancak klana iyiliği dokunmuş birine açılır. Söz değil iş sayılır: kasabaya yardım eden çabuk kabul görür.',
    gate: 'Çitteki nöbetçiler yabancıyı durdurup kokusunu alır, adını ve ormanda ne aradığını sorar. Kaçak avcı ya da goblin kokusu taşıyandan şüphelenir; yoksa içeri alırlar.',
    gateMinutes: 10,
    places: { hunters: 20, tavern: 30, manor: 25 },
    fullAt: 20,
    refuseBelow: -25,
    faction: 'avcilar',
    services: { ev: 'kabul', ders: 'kefil' },
    sponsor: 15,
    races: 'İnsanlara temkinli (kaçak avcılar yüzünden), elflere saygılı ama soğuk, goblinlere düşman. Güçlü ve dürüst olana saygı duyar.',
  },
  maxOpenQuests: 9,
  life: BEAST_LIFE,
  names: { female: BEAST_FEMALE_NAMES, male: BEAST_MALE_NAMES },
  words: {
    divanTo: 'Klan Meclisi\'ne',
    healer: 'Morwen Ana',
    remedy: 'dağ otu ya da Yeşilkoru özü',
    marketAt: 'Ocak Meydanı\'nda',
    gambling: 'Handaki kemik zar oyunlarında',
    wedding: '{a} ile {b}, Ocak Meydanı\'ndaki büyük ateşin etrafında üç kez dönüp kuyruklarını bağladılar. Bütün gece davullar çalındı, bal şarabı içildi.',
    wilds: 'yasak vadiye',
  },
  npcs: NPCS,
  concerns: CONCERNS,
  goalQuests: GOAL_QUESTS,
  goalReached: GOAL_REACHED,
  pairs: [
    ['bruna', 'kaia', 60],
    ['bruna', 'orik', 20],
    ['joss', 'rinna', 45],
    ['skarn', 'varek', 65],
    ['skarn', 'ilka', -30],
    ['skarn', 'haskel', -35],
    ['ilka', 'haskel', 25],
    ['haskel', 'garron', 60],
    ['nima', 'kaia', 50],
    ['nima', 'bruna', 40],
    ['orik', 'joss', -15],
    ['kaia', 'caelen', 55],
    // Şehirler arası
    ['varek', 'vaeryn', 40, true],
    ['faendor', 'skarn', 30, true],
    ['morwen', 'maelis', 25],
  ],
  chains: CHAINS,
  approach: APPROACH,
};
