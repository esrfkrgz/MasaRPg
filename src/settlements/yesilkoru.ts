import type { ApproachProfile } from './types';
import { ELF_FEMALE_NAMES, ELF_LIFE, ELF_MALE_NAMES, clamp, type ChainDef, type ConcernDef, type QuestTemplate, type SettlementContent } from './types';

/**
 * Yeşilkoru: kıyı falezlerinin üstünde, kanallarla bölünmüş elf şehri. Yedi Dal Konseyi yönetir.
 * Elfler yüzyıllarca yaşar: dertleri yavaş açılır, hayat olayları seyrektir, kin ve hatıra uzun sürer.
 * Şehrin derdi koru yangını, sınırdaki kaçak avcılar, şifa özlerine olan talep ve insanlarla ticaret.
 */

const NPCS: SettlementContent['npcs'] = {
  ithrael: { landmark: 'manor', wealth: 85 },
  maelis: { landmark: 'infirmary', wealth: 70, female: true, short: 'Maelis Usta', tags: ['#yadigar'] },
  caelen: { landmark: 'walls', wealth: 55, tags: ['#sevdalı', '#yolcu'] },
  vaeryn: { landmark: 'manor', wealth: 88, short: 'Dördüncü Dal Vaeryn', tags: ['#alacaklı'] },
  liraen: { wealth: 30, female: true, short: 'Bekçi Liraen', tags: ['#aile', '#yadigar', '#sevdalı'] },
  faendor: { wealth: 50, short: 'Kayıkçı Faendor', tags: ['#yolcu', '#dükkân', '#kavgacı', '#alacaklı', '#gezgin'] },
  saelith: { wealth: 15, female: true, short: 'Çırak Saelith', tags: ['#aile', '#dar-gelir', '#sevdalı'] },
  ilvaris: { wealth: 85, short: 'Tüccar Ilvaris', tags: ['#dükkân', '#alacaklı'] },
  merrick: { wealth: 45, short: 'Elçi Merrick', race: 'insan', tags: ['#yolcu', '#aile', '#dar-gelir', '#gezgin'] },
  caeryth: { wealth: 50, short: 'Komutan Caeryth', tags: ['#kavgacı', '#usta'] },
  nerys: { wealth: 60, female: true, short: 'Kaptan Nerys', tags: ['#yolcu', '#yadigar', '#kavgacı'] },
  iolen: { wealth: 45, short: 'Usta Iolen', tags: ['#usta', '#dükkân', '#aile'] },
  sorwen: { wealth: 20, female: true, short: 'Ozan Sorwen', given: 'Sorwen', tags: ['#sevdalı', '#yadigar'] },
  thaon: { wealth: 25, short: 'Bahçıvan Thaon', given: 'Thaon', tags: ['#aile'] },
};

const CONCERNS: ConcernDef[] = [
  {
    key: 'koru_yangini',
    who: ['caeryth', 'caelen', 'ithrael'],
    source: 'dünya',
    trigger: (w) => (w.cal.season !== 'summer' ? 0 : w.state.harvest?.quality === 'kuraklik' ? 0.8 : 0.05),
    stillValid: (w) => w.cal.season === 'summer',
    cooldownDays: 90,
    selfSolve: 0.04,
    questDelay: 2,
    quests: [
      {
        kind: 'koru',
        title: 'Yangın gözcülüğü',
        text: '{kisi}: "Korunun güney yamaçları kupkuru. Üç gece boyunca kulelerde nöbet tutacak, ilk dumanı görünce boru çalacak biri lazım."',
        days: 6,
        gold: [40, 70],
        where: 'pano',
      },
      {
        kind: 'getir',
        title: 'Kuru çalılığı temizle',
        text: '{kisi}: "Sınır yolundaki ölü çalılar bir kıvılcımla tutuşur. Bir şerit açılmalı; baltayı tutan her ele ödeme yaparız."',
        days: 8,
        gold: [30, 50],
        where: 'pano',
      },
    ],
    onExpire: { mood: -10, note: 'Korunun güneyinde bir yangın çıktı; muhafızlar iki gece uğraşıp güçlükle söndürdü.' },
  },
  {
    key: 'ak_geyik',
    who: ['caeryth', 'caelen'],
    source: 'dünya',
    trigger: (w) => (w.legends.includes('Ak Geyik') ? 0.5 : 0),
    stillValid: (w) => w.legends.includes('Ak Geyik'),
    cooldownDays: 120,
    selfSolve: 0.01,
    questDelay: 1,
    quests: [
      {
        kind: 'koru',
        title: 'Ak Geyik\'i koru',
        text: '{kisi}: "Ak Geyik ormana döndü. Bu yüz yılda bir olur ve onu gören avcıların gözü dönüyor. Sürünün peşinden git, kaçak avcıları uzak tut. Ona bir ok değerse bu orman bize küser."',
        days: 14,
        gold: [50, 90],
      },
    ],
    onExpire: { mood: -6, note: 'Ak Geyik\'in peşinde kaçak avcılar görüldü; Konsey sınır devriyesini iki katına çıkardı.' },
  },
  {
    key: 'kacak_avci',
    who: ['caeryth', 'caelen'],
    source: 'dünya',
    trigger: (w) => (w.hunterPressure > 50 || w.gameAbundance < 0.85 ? 0.5 : 0),
    stillValid: (w) => w.hunterPressure > 40 || w.gameAbundance < 0.95,
    cooldownDays: 40,
    selfSolve: 0.04,
    questDelay: 2,
    quests: [
      {
        kind: 'araştır',
        title: 'Sınırdaki tuzaklar',
        text: '{kisi}: "Koru sınırında çelik tuzaklar bulduk. Elf işi değil, insan işi de değil. Kimin kurduğunu, kürkleri nereye taşıdığını öğren."',
        days: 10,
        gold: [50, 90],
        where: 'pano',
      },
      {
        kind: 'koru',
        title: 'Gece devriyesi',
        text: '{kisi}: "Kaçak avcılar ay doğmadan iner. Bu gece doğu sınırında benimle dolaş; yay çekmeyi biliyorsan daha iyi."',
        days: 4,
        gold: [35, 60],
      },
    ],
    onExpire: { mood: -6, note: 'Sınırda bir geyik sürüsü daha tuzaklarla kırıldı.' },
  },
  {
    key: 'oz_talebi',
    who: ['maelis', 'saelith'],
    source: 'dünya',
    trigger: (w) => (w.plagueAnywhere ? 0.9 : w.s.illnessRatePct >= 0.8 ? 0.4 : 0),
    stillValid: (w) => w.plagueAnywhere || w.s.illnessRatePct >= 0.6,
    cooldownDays: 30,
    selfSolve: 0.03,
    questDelay: 1,
    quests: [
      {
        kind: 'av',
        title: 'Ay yosunu topla',
        text: '{kisi}: "Özler tükeniyor. Ay yosunu yalnızca dolunayda, falez mağaralarının ağzında açar. Yirmi avuç getirebilirsen damıtmaya yeter."',
        days: 9,
        gold: [45, 80],
        where: 'pano',
      },
      {
        kind: 'ulak',
        title: 'Özleri Çamlıyuva\'ya götür',
        text: '{kisi}: "Bu sandıktaki şişeler Morwen Ana\'nın eline gitmeli; yolda açılırsa bozulurlar. Aracılara verme, doğrudan ona teslim et."',
        days: 7,
        gold: [40, 65],
      },
    ],
    onExpire: { mood: -12, health: -6, note: 'Şifahanede öz kalmadı; ağır hastalar Konsey kararıyla sıraya kondu.' },
  },
  {
    key: 'insan_pazari',
    who: ['ilvaris', 'merrick', 'vaeryn'],
    source: 'dünya',
    trigger: (w) => (w.foodAt('altinova') >= 1.4 ? 0.6 : 0),
    stillValid: (w) => w.foodAt('altinova') >= 1.25,
    cooldownDays: 40,
    selfSolve: 0.05,
    questDelay: 2,
    quests: [
      {
        kind: 'ikna',
        title: 'Öz karşılığı tahıl',
        text: '{kisi}: "Altınova açlıktan kıvranıyor ve Konsey hâlâ kapıları kapalı tutuyor. Pazardaki tüccarları bir öz-tahıl takası için ikna et; Konsey sonradan razı olur."',
        days: 10,
        gold: [50, 90],
      },
      {
        kind: 'karanlık',
        title: 'İnceltilmiş özler',
        text: '{kisi}, sesini alçaltarak: "Bu sandığı Altınova\'ya, aracıları atlayarak götür. Şişelerin mührüne bakan olursa elf işi olduğunu söyle, gerisini sorma."',
        days: 9,
        gold: [90, 150],
        dark: true,
        minTrust: 20,
      },
    ],
    onExpire: { mood: -4, wealth: -3 },
  },
  {
    key: 'firtina',
    who: ['nerys', 'faendor'],
    source: 'hayat',
    trigger: (w) => (w.cal.season === 'autumn' || w.cal.season === 'winter' ? 1 / 110 : 0),
    cooldownDays: 80,
    selfSolve: 0.06,
    questDelay: 1,
    quests: [
      {
        kind: 'bul',
        title: 'Fırtınada kaybolan tekne',
        text: '{kisi}: "Dün geceki fırtınada bir tekne dönmedi; içinde iki balıkçı vardı. Kıyı mağaralarına sığınmış olabilirler. Kayalara inmeyi göze alan biri lazım."',
        days: 4,
        gold: [45, 80],
        where: 'pano',
      },
      {
        kind: 'getir',
        title: 'Yeni direk ağacı',
        text: '{kisi}: "Fırtına iki direk kırdı. Söğütçay ormanından düz gövdeli iki çam getirtebilir misin? Elf korusundan ağaç kesilmez."',
        days: 12,
        gold: [35, 60],
      },
    ],
    onExpire: { mood: -8, wealth: -6, note: 'Fırtınada kaybolan tekne bir hafta sonra boş olarak kıyıya vurdu.' },
  },
];

const GOAL_QUESTS: Record<string, QuestTemplate[]> = {
  ithrael: [
    {
      kind: 'ulak',
      title: 'Konsey\'in mührüyle',
      text: 'Konsey Başı Ithrael: "Bu mührü Çamlıyuva Meclis Başı Garron\'a götür. İçinde ne yazdığını bilmen gerekmiyor; bilmemen daha iyi."',
      days: 10,
      gold: [50, 80],
      minTrust: 20,
    },
  ],
  maelis: [
    {
      kind: 'ulak',
      title: 'Kış sandığı',
      text: 'Maelis Usta: "Bu sandığı Altınova\'ya, şifahanedeki Leydi Elise\'ye götür. Konsey\'in haberi olmasın; kocamın hiç olmasın."',
      days: 12,
      gold: [40, 70],
      minTrust: 25,
    },
  ],
  caelen: [
    {
      kind: 'koru',
      title: 'Sessiz Ok\'a yol arkadaşı',
      text: 'Kapüşonlu bir okçu, handa: "Adım Sessiz Ok. Altınova yolunda bir goblin sürüsünün peşindeyim. Yanımda bir kılıç daha olsa fena olmaz; kim olduğumu da sorma."',
      days: 8,
      gold: [40, 70],
    },
  ],
  vaeryn: [
    {
      kind: 'karanlık',
      title: 'Konsey\'in oyları',
      text: 'Dördüncü Dal Vaeryn: "Üç dalın oyunu bilmem gerek. Kimin borcu var, kimin gizlisi var, kimin kime kızgın olduğu. Bana bir isim listesi getir."',
      days: 12,
      gold: [100, 170],
      dark: true,
      minTrust: 20,
    },
  ],
  liraen: [
    {
      kind: 'araştır',
      title: 'Kök Anması için kayıp adlar',
      text: 'Bekçi Liraen: "Şölende yangında ölenlerin adları Kök\'e okunur. Ama on yedi adın kaydı yanmış. Eski ailelerin ağaçlarını dolaş, köklerin dibindeki taş levhaları oku; bir ad bile bulsan, o elf unutulmaktan kurtulur."',
      days: 12,
      gold: [30, 50],
      minTrust: 10,
      rewardNote: 'Kök\'e bir ad daha okunur; elfler bunu unutmaz.',
    },
    {
      kind: 'getir',
      title: 'Yanmış rafların kopyası',
      text: 'Bekçi Liraen: "Yangın yılının kayıtlarının bir kopyası Altınova konağında olmalı; o yıl iki şehir arasında mektuplaşılmış. Bulabilir misin?"',
      days: 14,
      gold: [40, 70],
    },
  ],
  faendor: [
    {
      kind: 'ikna',
      title: 'Kayıkçılara bir dal',
      text: 'Kayıkçı Faendor: "Konsey\'deki dallardan birinin oyu bizimle olursa kayıkçılar birliği de masaya oturur. Dördüncü Dal\'ın adamlarına benim adıma bir söz götür."',
      days: 10,
      gold: [30, 55],
    },
  ],
  saelith: [
    {
      kind: 'av',
      title: 'Kar zambağının kökü',
      text: 'Çırak Saelith: "Ustalık sınavı için kar zambağının kökü lazım; yalnızca kuzey dağlarında, karın erimeye başladığı yerde biter. Usta Maelis bilmesin, sürpriz olacak."',
      days: 14,
      gold: [30, 55],
      where: 'pano',
    },
  ],
  ilvaris: [
    {
      kind: 'karanlık',
      title: 'Aracının defteri',
      text: 'Tüccar Ilvaris: "Çamlıyuva\'daki tilki kulaklı Rinna her takastan pay kesiyor. Defterini görmem lazım; ne kadar kestiğini bilirsem onu Konsey\'in önünde bitiririm."',
      days: 12,
      gold: [90, 150],
      dark: true,
      minTrust: 15,
    },
  ],
  merrick: [
    {
      kind: 'ulak',
      title: 'Elçinin aylık mektubu',
      text: 'Elçi Merrick: "Bu mektubu Altınova\'da konağa, Hazinedarlığa bırak. Sıradan ticaret raporu; ama mühür bozulmasın."',
      days: 10,
      gold: [25, 45],
    },
  ],
  caeryth: [
    {
      kind: 'koru',
      title: 'Yanık ağaçların nöbeti',
      text: 'Komutan Caeryth: "Yangında ölenlerin anı ağaçlarından biri gece balta yemiş. Kim olursa olsun, anıya el kaldıran Kök\'ü yaralar. İki gece o ağaçların arasında nöbet tut; geleni gör."',
      days: 6,
      gold: [40, 65],
      minTrust: 15,
    },
    {
      kind: 'koru',
      title: 'Sınır taşlarını yenile',
      text: 'Komutan Caeryth: "Koru sınırını gösteren taşların yarısı devrilmiş, birkaçı sökülmüş. Benimle sınır boyunca yürü; yerine yenisini dikerken arkamızı kolla."',
      days: 10,
      gold: [40, 70],
      where: 'pano',
    },
  ],
  nerys: [
    {
      kind: 'araştır',
      title: 'Güney deniz yolunun haritası',
      text: 'Kaptan Nerys: "Eski güney deniz yolunun haritası arşivin mühürlü bölmesinde duruyor. Bekçi Liraen\'i ikna et ya da... başka bir yolunu bul."',
      days: 14,
      gold: [60, 100],
      minTrust: 15,
    },
  ],
  iolen: [
    {
      kind: 'getir',
      title: 'Yıldız demiri',
      text: 'Usta Iolen: "Şaheserim için gökten düşmüş demir gerek. Goblin vadisinin üstündeki tepeye yıllar önce bir yıldız düştü, derler. Bir parçasını getir."',
      days: 18,
      gold: [60, 110],
      where: 'pano',
    },
  ],
};

const GOAL_REACHED: Record<string, string> = {
  vaeryn: 'Dördüncü Dal Vaeryn, Konsey\'de üç dalın desteğini topladı; Birinci Dal seçimi artık bir yarış.',
  maelis: 'Maelis Usta\'nın şifa özleri Konsey kararıyla Çamlıyuva ve insan köylerine düzenli olarak gönderilmeye başladı.',
  ilvaris: 'Tüccar Ilvaris, aracıları atlayarak Altınova\'ya ilk öz kervanını gönderdi; Çamlıyuva\'da homurdanmalar başladı.',
  nerys: 'Kaptan Nerys yüz yıl sonra ilk kez güney deniz yoluna tekne çıkardı; limanda şenlik yapıldı.',
  iolen: 'Usta Iolen\'in yıldız demirinden dövdüğü kılıç Konsey salonuna asıldı.',
  merrick: 'Elçi Merrick, Yeşilkoru ile Altınova arasında ilk doğrudan ticaret anlaşmasını imzalattı.',
  caeryth: 'Komutan Caeryth koru sınırına yeni taşlar diktirdi; kaçak avcılar bir süre uzak durdu.',
};

const CHAINS: ChainDef[] = [
  {
    id: 'buyuk-yangin',
    title: 'Büyük Yangın\'ın Külleri',
    settlementId: 'yesilkoru',
    stages: [
      {
        id: 'tutanak',
        summary: 'Bekçi Liraen, arşivin mühürlü bölmesinde Büyük Yangın\'ın bir büyü deneyiyle başladığını yazan kömürleşmiş bir tutanak bulur.',
        chance: () => 1 / 60,
        onEnter: (w) => {
          w.mem('liraen', 'Mühürlü bölmede yangının bir büyü deneyiyle başladığını yazan yanık bir tutanak buldu.', 3);
        },
      },
      {
        id: 'yemin',
        summary: 'Liraen, yangından sağ çıkan Komutan Caeryth\'e sorar; Caeryth yeminini bozmadan alevlerin Yıldız Kulesi\'nden yükseldiğini ima eder.',
        chance: () => 1 / 50,
        quest: {
          giverId: 'liraen',
          template: {
            kind: 'araştır',
            title: 'Yanık tutanağın kalanı',
            text: 'Bekçi Liraen, titreyen sesle: "Bir tutanağın yarısını buldum, gerisi alt mahzende olmalı. Benimle in, sayfaları bul. Kimseye, hele Konsey\'den hiç kimseye söyleme."',
            days: 10,
            gold: [30, 55],
            minTrust: 10,
          },
        },
        onEnter: (w) => {
          w.mem('caeryth', 'Liraen\'in sorusuna yeminini bozmadan cevap verdi: alevler kuleden yükselmişti.', 3);
          w.mem('liraen', 'Komutan Caeryth tutanağın doğru olduğunu bakışlarıyla söyledi.', 2);
          w.addRel('liraen', 'caeryth', 15);
        },
      },
      {
        id: 'sizinti',
        summary: 'Kanal kayıklarında dolaşan bir söz Kayıkçı Faendor aracılığıyla Dördüncü Dal Vaeryn\'e ulaşır.',
        chance: (w) => (w.rel('faendor', 'vaeryn') >= 20 ? 1 / 40 : 1 / 80),
        quest: {
          giverId: 'caeryth',
          template: {
            kind: 'koru',
            title: 'Mühürlü bölmeyi koru',
            text: 'Komutan Caeryth: "Birileri arşivin çevresinde dolaşıyor. Üç gece mühürlü bölmenin kapısında bekle; kim gelirse gelsin, yüzünü gör ve bana söyle."',
            days: 6,
            gold: [40, 70],
            minTrust: 20,
          },
        },
        onEnter: (w) => {
          w.mem('vaeryn', 'Büyük Yangın\'ın gerçek sebebini kayıkçılardan öğrendi.', 3);
          w.mem('faendor', 'Bir fısıltıyı Dördüncü Dal\'a iyi bir fiyata sattı.', 2);
          w.addRel('vaeryn', 'ithrael', -15);
        },
      },
      {
        id: 'konsey',
        summary: 'Gerçek Konsey\'e ya Ithrael\'in kendi ağzından ya da Vaeryn\'in suçlamasıyla gelir.',
        chance: () => 1 / 35,
        quest: {
          giverId: 'caelen',
          template: {
            kind: 'ikna',
            title: 'Babam kendi söylesin',
            text: 'Koru Gözcüsü Caelen: "Vaeryn bir şey biliyor ve Konsey\'de kullanacak. Babamın bunu önce kendi ağzından söylemesi gerek. Annemle konuş; babamı ancak o ikna eder."',
            days: 8,
            gold: [40, 70],
            minTrust: 30,
          },
        },
        onEnter: (w) => {
          const pConfess = clamp(0.4 + (w.rel('ithrael', 'maelis') + w.rel('ithrael', 'caelen')) / 400 - w.rel('ithrael', 'vaeryn') / 400, 0.2, 0.85);
          if (w.rand() < pConfess) {
            w.flag('ithrael', 'Büyük Yangın\'ın gerçeğini Konsey\'de itiraf etti');
            w.addRel('ithrael', 'caeryth', 20);
            w.addRel('ithrael', 'maelis', 10);
            w.addRel('liraen', 'ithrael', 15);
            w.mem('ithrael', 'Üç yüz yıllık sırrını Konsey\'in önünde kendi ağzıyla söyledi.', 3, true);
            w.mem('caeryth', 'Yemininden kurtuldu.', 3, true);
            w.mem('vaeryn', 'Elindeki koz, Ithrael kendi itiraf edince boşa çıktı.', 3, true);
            w.push(
              'Konsey Başı Büyük Yangın\'ı itiraf etti',
              'Ithrael Aelindor, Konsey\'in önünde üç yüz yıl önceki Büyük Yangın\'ın bir insan kervanından değil, kendi gençliğindeki bir büyü deneyinden çıktığını açıkladı. Salon uzun bir sessizliğe gömüldü. Konsey Başı görevinde kaldı; ama Yeşilkoru\'da insanlara bakış bir daha eskisi gibi olmayacak.'
            );
            return;
          }
          w.flag('ithrael', 'Birinci Dal\'dan çekildi; Konsey Başlığı vekâleten Vaeryn\'de');
          w.flag('vaeryn', 'Konsey Başı vekili');
          w.setRuler('yesilkoru', 'vaeryn', 'vekâlet');
          w.addRel('caelen', 'vaeryn', -30);
          w.addRel('maelis', 'vaeryn', -25);
          w.mem('ithrael', 'Vaeryn\'in Konsey\'e getirdiği tutanak yüzünden Birinci Dal\'dan çekildi.', 3, true);
          w.mem('vaeryn', 'Aelindor Evi\'ni Birinci Dal\'dan indirdi.', 3, true);
          w.mem('liraen', 'Bulduğu tutanak Vaeryn\'in eline geçti; kendini suçluyor.', 3);
          const s = w.settlement('yesilkoru');
          s.unrest = Math.min(100, (s.unrest ?? 0) + 12);
          w.push(
            'Konsey Başı Ithrael çekildi',
            'Dördüncü Dal Vaeryn\'in Konsey\'e getirdiği yanık tutanak, Büyük Yangın\'ın bir elf büyü deneyinden çıktığını gösterdi. Ithrael Aelindor tek söz etmeden Birinci Dal\'dan çekildi. Vaeryn, yeni seçime kadar Konsey\'e vekâleten başkanlık edecek ve ilk sözü insanlarla doğrudan ticaret oldu.'
          );
        },
      },
    ],
  },
  {
    id: 'sessiz-ok',
    title: 'Sessiz Ok',
    settlementId: 'yesilkoru',
    stages: [
      {
        id: 'kilik',
        summary: 'Caelen kılık değiştirip Çamlıyuva\'daki handan bir iş daha alır; hancı Bruna onu tanır ama susar.',
        chance: () => 1 / 50,
        onEnter: (w) => {
          w.mem('caelen', 'Çam Ateşi Hanı\'ndan "Sessiz Ok" adıyla yeni bir iş aldı.', 2);
          w.mem('bruna', 'Sessiz Ok\'un kulaklarının kapüşon altında sivri olduğunu fark etti; bir şey demedi.', 2);
        },
      },
      {
        id: 'goz',
        summary: 'Elçi Merrick, Çamlıyuva yolunda Caelen\'i tanır ve bunu hem Hazinedar Cedric\'e hem Vaeryn\'e yazar.',
        chance: () => 1 / 50,
        quest: {
          giverId: 'caelen',
          template: {
            kind: 'koru',
            title: 'Sessiz Ok\'un ortağı',
            text: 'Kapüşonlu okçu, sesini alçaltarak: "Bu iş iki kişilik. Goblin izini ben sürerim, sen arkamı kolla. Ve yolda biri bana fazla bakarsa... dikkatini çek."',
            days: 8,
            gold: [40, 70],
          },
        },
        onEnter: (w) => {
          w.mem('merrick', 'Çamlıyuva yolunda Konsey Başı\'nın oğlunu kapüşon altında tanıdı ve mektubuna yazdı.', 2);
          w.mem('vaeryn', 'Varis Caelen\'in insanlar arasında lonca işi aldığını öğrendi.', 2);
          w.addRel('merrick', 'vaeryn', 10);
        },
      },
      {
        id: 'tehdit',
        summary: 'Vaeryn, Caelen\'i köşeye sıkıştırır: Konsey\'de kendi yanında oy vermezse sırrı babasına söyleyecektir.',
        chance: () => 1 / 50,
        quest: {
          giverId: 'caelen',
          template: {
            kind: 'araştır',
            title: 'Beni kim gördü?',
            text: 'Koru Gözcüsü Caelen: "Vaeryn biliyor. Ona kim söyledi, bilmem lazım. Kayıkçılar mı, insan elçisi mi? Mektupları kimin taşıdığını öğren."',
            days: 10,
            gold: [40, 70],
            minTrust: 20,
          },
        },
        onEnter: (w) => {
          w.addRel('caelen', 'vaeryn', -25);
          w.mem('caelen', 'Vaeryn ona açıkça şantaj yaptı.', 3);
        },
      },
      {
        id: 'secim',
        summary: 'Caelen ya babasına kendisi gider ya da Ithrael gerçeği Vaeryn\'den öğrenir.',
        chance: () => 1 / 40,
        quest: {
          giverId: 'maelis',
          template: {
            kind: 'arabulucu',
            title: 'Baba ile oğul',
            text: 'Maelis Usta: "Oğlum babasına bir şey söyleyecek ve ikisi de inatçıdır. O akşam sofrada ol. Bir yabancının varlığı, bir elfi sesini yükseltmekten alıkoyar."',
            days: 6,
            gold: [30, 50],
            minTrust: 25,
          },
        },
        onEnter: (w) => {
          const pOpen = clamp(0.45 + w.rel('caelen', 'ithrael') / 300 + w.rel('maelis', 'ithrael') / 400 - (w.flagged('vaeryn') ? 0.15 : 0), 0.2, 0.85);
          if (w.rand() < pOpen) {
            w.flag('caelen', 'Konsey\'in insanlarla ticaret gözcüsü');
            w.addRel('caelen', 'ithrael', 20);
            w.addRel('caelen', 'vaeryn', -15);
            w.mem('caelen', 'Babasına her şeyi anlattı; babası kızmak yerine onu Çamlıyuva yolunun gözcüsü yaptı.', 3, true);
            w.mem('ithrael', 'Oğlunun insanlar arasında dolaştığını ondan duydu ve kızamadı.', 3);
            w.push(
              'Varis Caelen insan yollarının gözcüsü oldu',
              'Konsey Başı, oğlu Caelen\'i Çamlıyuva ve Altınova yollarındaki ticaretin gözcüsü olarak atadı. Kimse nedenini bilmiyor; Çam Ateşi Hanı\'nda ise "Sessiz Ok" bir daha görünmedi.'
            );
            return;
          }
          w.flag('caelen', 'Koruya kapatıldı; Konsey izni olmadan şehirden çıkamaz');
          w.addRel('caelen', 'ithrael', -25);
          w.mem('caelen', 'Babası gizli gezilerini Vaeryn\'den öğrendi ve onu koruya kapattı.', 3, true);
          w.mem('kaia', 'Sessiz Ok bir daha hana gelmedi.', 2, true);
          w.push(
            'Konsey Başı oğlunu koruya kapattı',
            'Dördüncü Dal Vaeryn\'in Konsey\'de "varisin insan hanlarında maceracılık yaptığını" açıklamasının ardından Ithrael Aelindor oğlu Caelen\'in şehirden çıkmasını yasakladı. Gözcüler arasında Caelen\'e acıyan çok.'
          );
        },
      },
    ],
  },
];

/** Yaklaşırken: işaretler, devriye sıklığı, yalnız dolaşan yerliler */
const APPROACH: ApproachProfile = {
  radiusKm: 9,
  patrolBoost: 3,
  localsPerHour: 70,
  signs: [
    { maxKm: 9, text: 'Bazı ağaçların gövdesinde, göz hizasında, kabuğa ince ince oyulmuş yaprak biçimli küçük işaretler var; eski ama bakımlı, biri bunları düzenli tazeliyor.' },
    { maxKm: 7.5, text: 'Yerde ölü dal ve devrik kütük neredeyse hiç yok; bu orman birileri tarafından özenle temizleniyor ve kollanıyor.' },
    { maxKm: 6, text: 'Neredeyse görünmeyen, yalnızca dikkatle bakınca seçilen dar bir patika ağaçların arasından {yon} yönüne kıvrılıyor; üstünde iz bırakmayacak kadar hafif adımlar yürümüş.', stop: true },
    { maxKm: 5, text: 'Bir dala asılmış, rüzgârda hafifçe dönen tüy ve örgü ipten bir tılsım; birileri buraya bilerek koymuş.' },
    { maxKm: 4, text: 'Rüzgâr {yon} yönünden arada bir ince bir ezgi getiriyor; flüt mü şarkı mı, ayırt edilemeyecek kadar uzak.' },
    { maxKm: 2.5, text: 'Ağaçların üstünde {yon} yönünde ince, mavimsi duman telleri yükseliyor; havada tütsü ve reçine kokusu var.' },
    { maxKm: 1.2, text: 'Dev ağaçların yüksek dallarında yapraklarla örtülmüş ahşap gözetleme platformları seçiliyor; biri oradan bakıyor olabilir.' },
  ],
  locals: [
    { id: 'elf_avci', race: 'elf', occupation: 'yalnız bir elf avcı', look: 'Uzun ve ince; yaprak desenli deri giysiler, sırtında uzun bir yay, belinde avlanmış bir tavşan. Yürürken neredeyse ses çıkarmıyor.', traits: ['sessiz', 'temkinli', 'mesafeli'], axes: { cesaret: 1, merhamet: 0, hirs: 0, durustluk: 1, sosyallik: -1, sadakat: 1 }, goal: 'Avını alıp karanlıktan önce şehre dönmek.', goalHint: 'Av peşinde; yabancıyı tartıyor.', role: 'izci', weight: 4 },
    { id: 'elf_gozcu', race: 'elf', occupation: 'tek başına dolaşan bir elf gözcü', look: 'Yeşil-kahverengi pelerin, yayı elinde ama oku yayında değil; ağaçların arasından seni bir süredir izliyormuş gibi çıktı.', traits: ['kuşkucu', 'ölçülü', 'görev bilinçli'], axes: { cesaret: 1, merhamet: 0, hirs: 0, durustluk: 1, sosyallik: -1, sadakat: 2 }, goal: 'Sınırı izlemek, gördüğü yabancıyı korucu devriyesine bildirmek.', goalHint: 'Seni sorgulamak istiyor gibi.', role: 'izci', weight: 3 },
    { id: 'elf_otaci', race: 'elf', occupation: 'şifalı ot toplayan bir elf otacı', look: 'Kollarında sepet, parmakları yeşile boyanmış; saçına küçük beyaz çiçekler takılı.', traits: ['sakin', 'meraklı', 'nazik ama mesafeli'], axes: { cesaret: 0, merhamet: 2, hirs: -1, durustluk: 1, sosyallik: 0, sadakat: 1 }, goal: 'Şifahane için nadir bir kökü bulmak.', goalHint: 'Yerde bir şey arıyor.', role: 'şifacı', weight: 3 },
    { id: 'elf_ozan', race: 'elf', occupation: 'ormanda tek başına dolaşan genç bir elf ozan', look: 'Sırtında ince bir lir, giysileri süslü; yabancıyı görünce gözlerinde merak parladı.', traits: ['meraklı', 'konuşkan', 'saf'], axes: { cesaret: 0, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: 2, sadakat: 0 }, goal: 'Yeni bir şarkı için ilham aramak.', goalHint: 'Seninle konuşmak istiyor gibi.', role: 'yolcu', weight: 1 },
  ],
};

export const YESILKORU: SettlementContent = {
  id: 'yesilkoru',
  race: 'elf',
  governance: 'konsey',
  scale: 'şehir',
  stranger: {
    stance: 'kapalı',
    summary:
      'Yeşilkoru yabancıya kapalıdır. Elfler insanları kısa ömürlü ve aceleci bulur; şehre ancak sorgudan geçip ya biri kefil olarak ya da gözetim altında girilir. Gözetimdeki yabancı yalnızca dış halkada (Yaprak Pazarı, kanal ve köprüler, liman, şifahane) dolaşabilir; koru mahallelerine, arşive ve meclis salonuna güven kazanmadan alınmaz. Kimse bir yabancıya "seni kolayca içeri alırlar" diyemez.',
    gate:
      'Kapıdaki korucu muhafızlar yabancıyı durdurur: adını, nereden geldiğini, ne istediğini, kimin tanıdığı olduğunu sorar. Silahını teslim etmesi istenebilir. Kefil yoksa bir gözcüyle ve yalnızca dış halkaya girmesine izin verilir; şüpheli bulunursa geri çevrilir.',
    gateMinutes: 30,
    watcher: 'genç bir korucu gözcü; birkaç adım geriden izler, kapalı mekânlara girmeye kalkarsa yolu keser',
    places: { streets: 20, archive: 30, manor: 40 },
    fullAt: 35,
    refuseBelow: -20,
    faction: 'elfler',
    services: { ev: 'kabul', ders: 'kefil', pano: 'kefil', oda: 'gözetim' },
    sponsor: 20,
    exiles: {
      yd_lyra: {
        penalty: -15,
        note: 'Lyra Yeşilkoru\'dan sürgündür: muhafızlar onu tanır, kefaleti geçmez, tersine yanındakini şüpheli kılar; kapıdan girerse tutuklanır.',
      },
    },
    races: 'İnsanlara ve hayvan-soylulara mesafeli ama kibar; cücelere saygılı; goblinlere düşman.',
    custody: {
      authority: {
        id: 'caeryth',
        name: 'Caeryth Sunstrand',
        title: 'Kapı Muhafızları Komutanı',
        speech: 'ağır, ölçülü, kısa cümleler; yalanı sezince sesi buz gibi olur; yabancıya "kısa ömürlü" diye hitap edebilir',
      },
      where: 'Kök Kapısı\'nın yanındaki taş nöbet odası: tek bir masa, duvarda kurumuş ay yosunu demetleri, kapıda iki korucu',
      questions: [
        'Adın ne, hangi soydansın ve bu koruya nereden girdin?',
        'Yalın ayak, silahsız, eşyasız bir yabancı ormanın ortasında ne arar? Seni buraya kim getirdi ya da kimden kaçıyorsun?',
        'Yeşilkoru\'da kimseyi tanıyor musun; senin için söz verecek biri var mı?',
        'Burada kalırsan ne iş görürsün? Koru, kendine düşen işi yapmayanı beslemez.',
      ],
      jailDays: [1, 3],
      cell: 'kök odası: yaşlı bir ağacın köklerinin arasına oyulmuş serin, kuru bir hücre; gün bir kez ekmek ve su getirilir, kapıda bir korucu nöbet tutar',
      guide: 'Vaşakkulak klanından iz sürücü Rask Vaşakkulak; elflerin güvendiği, ormanı avucunun içi gibi bilen, az konuşan vaşak kulaklı bir avcı',
      guideTo: ['sogutcay', 'basakbuku', 'altinova'],
      banDays: 7,
    },
  },
  communal: {
    summary:
      'Yeşilkoru içinde para neredeyse işlemez: herkes kendi görevini bilir, yemek ve su ortak ambardan paylaşılır, kimse ekmeği ya da suyu satın almaz. Para yalnızca dış ticarette (insan tüccarlar, kervanlar, Yaprak Pazarı\'ndaki yabancı malları) geçer. Kapıdan geçmiş bir yabancıya da pay verilir, ama karşılığında görev beklenir (odun taşımak, kanal temizlemek, şifahanede yardım). Elfler yemeğe ya da suya fiyat söylemez; "kaç para" diye soran yabancıya şaşırarak ya da hafifçe güler.',
    store: 'Ortak Ambar (Yaprak Pazarı\'nın ardında, büyük çınarın altında)',
    dutyPerShare: 60,
    maxOwed: 4 * 60,
    wageShare: 0.25,
  },
  maxOpenQuests: 10,
  life: ELF_LIFE,
  names: { female: ELF_FEMALE_NAMES, male: ELF_MALE_NAMES },
  words: {
    divanTo: 'Konsey\'e',
    healer: 'Maelis Usta',
    remedy: 'ay yosunu ya da kar zambağı',
    marketAt: 'Yaprak Pazarı\'nda',
    gambling: 'Kanal kayıklarındaki zar masalarında',
    wedding: '{a} ile {b}, ay havuzunun başında yeminlerini ettiler. Kanal boyunca fenerler yandı, kayıklarda sabaha kadar şarkı söylendi.',
    wilds: 'sahil mağaralarına',
  },
  npcs: NPCS,
  concerns: CONCERNS,
  goalQuests: GOAL_QUESTS,
  goalReached: GOAL_REACHED,
  pairs: [
    ['liraen', 'caelen', 50],
    ['liraen', 'ithrael', 45],
    ['faendor', 'vaeryn', 35, true],
    ['faendor', 'nerys', 15],
    ['saelith', 'maelis', 60],
    ['ilvaris', 'vaeryn', 55],
    ['ilvaris', 'merrick', -10],
    ['merrick', 'vaeryn', 25],
    ['merrick', 'cedric', 40, true],
    ['caeryth', 'ithrael', 60],
    ['caeryth', 'caelen', 55],
    ['caeryth', 'faendor', -20],
    ['iolen', 'caeryth', 35],
    ['nerys', 'ilvaris', -15],
    // Şehirler arası
    ['maelis', 'annika', 30, true],
    ['caelen', 'bruna', 35],
    ['vaeryn', 'rinna', -30],
  ],
  chains: CHAINS,
  approach: APPROACH,
};
