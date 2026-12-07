import { HexCoord } from './mapGrid';

export type LandmarkId =
  | 'overview'
  | 'manor'
  | 'market'
  | 'tavern'
  | 'streets'
  | 'walls'
  | 'saltmine'
  | 'caravanyard'
  | 'infirmary'
  | 'archive'
  | 'harbor'
  | 'tannery'
  | 'hunters'
  | 'grove'
  | 'slavemarket';

export interface CityLandmark {
  id: LandmarkId;
  name: string;
  shortLabel: string;
  subtitle: string;
  description: string;
  imageUrl: string;
  /** Normalized coordinates (0..1) inside the 2K City Detail View panorama */
  detailU: number;
  detailV: number;
  /** Interactive hover/click radius in 2K image pixels (out of 2560x1440) */
  detailRadius: number;
  highlights: { label: string; value: string }[];
  details: string[];
}

export interface PatchFeatherEdges {
  left?: boolean;
  right?: boolean;
  top?: boolean;
  bottom?: boolean;
}

export interface CityPatchSpec {
  imageUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
  featherEdges?: PatchFeatherEdges;
  featherShape?: 'rect' | 'ellipse' | 'corridor';
  /** Normalized [0..1] polyline inside the patch for silky corridor-only feathering */
  corridorPath?: [number, number][];
  /** Normalized radius (relative to patch width) of the feathered corridor ribbon */
  corridorRadius?: number;
}

export interface CityDetailSpec {
  imageUrl: string;
  nightImageUrl?: string;
  width: number;
  height: number;
}

export interface SeasonalEconomyPeriod {
  summary: string;
  produces: string[];
  needs: string[];
}

export interface TradeConnection {
  partner: string;
  route: string;
  exports: string;
  imports: string;
}

export interface SettlementServices {
  innAndGuild: {
    hasInn: boolean;
    title: string;
    scale: string;
    detail: string;
  };
  blacksmith: {
    hasBlacksmith: boolean;
    title: string;
    status: string;
    detail: string;
  };
}

export interface SettlementEconomy {
  signatureResource: string;
  services: SettlementServices;
  warmSeason: SeasonalEconomyPeriod;
  winterSeason: SeasonalEconomyPeriod;
  tradeRoutes: TradeConnection[];
}

export interface WalledCity {
  id: string;
  name: string;
  race: string;
  type: string;
  zoneType?: 'city' | 'village' | 'lair';
  population: number;
  populationUnit?: string;
  hexes: HexCoord[];
  patch: CityPatchSpec;
  detailView: CityDetailSpec;
  hitArea: { cx: number; cy: number; rx: number; ry: number };
  populationBreakdown: { group: string; count: number }[];
  economy?: SettlementEconomy;
  landmarks: CityLandmark[];
}

export interface NamedMapRegion {
  id: string;
  name: string;
  subtitle: string;
  kind: 'road' | 'lair' | 'region' | 'village' | 'farmland' | 'river';
  hexes: HexCoord[];
  patch?: CityPatchSpec;
  extraPatches?: CityPatchSpec[];
  /** Optional custom anchor (x, y bottom of label) cleanly above the feature */
  labelAnchor?: { x: number; y: number };
}

const CITY_PATCH_IMG =
  '/src/assets/images/altinova_map_integrated_1795990101812.jpg';
const DOGU_KERVAN_YOLU_PATCH_IMG =
  '/src/assets/images/dogu_kervan_yolu_clean_1795992162658.jpg';
const GOBLIN_INI_PATCH_IMG =
  '/src/assets/images/goblin_ini_patch_1795991845466.jpg';
const GOBLIN_INI_DETAIL_IMG =
  '/src/assets/images/goblin_ini_panorama_1796154655222.jpg';
const CITY_DETAIL_2K_IMG =
  '/src/assets/images/altinova_detail_realistic_1796067549195.jpg';
const YESILKORU_PATCH_IMG =
  '/src/assets/images/yesilkoru_elven_dense_1796051573297.jpg';
const YESILKORU_DETAIL_IMG =
  '/src/assets/images/yesilkoru_elven_panorama_1796051622712.jpg';
const CAMLIYUVA_PATCH_IMG =
  '/src/assets/images/camliyuva_beastkin_map_1796065826197.jpg';
const CAMLIYUVA_DETAIL_IMG =
  '/src/assets/images/camliyuva_beastkin_panorama_1796066076228.jpg';
const CAMLIYUVA_PATIKASI_PATCH_IMG =
  '/src/assets/images/camliyuva_patika_inpaint_1796068852063.jpg';
const BASAKBUKU_PATCH_IMG =
  '/src/assets/images/basakbuku_village_patch_1796071055623.jpg';
const BASAKBUKU_DETAIL_IMG =
  '/src/assets/images/basakbuku_detail_panorama_1796159536752.jpg';
const SOGUTCAY_PATCH_IMG =
  '/src/assets/images/sogutcay_village_patch_1796071053968.jpg';
const SOGUTCAY_DETAIL_IMG =
  '/src/assets/images/sogutcay_detail_panorama_1796159536808.jpg';
const BASAKBUKU_SOGUTCAY_ROAD_PATCH_IMG =
  '/src/assets/images/basakbuku_sogutcay_road_1796071575862.jpg';
const SOGUTCAY_ALTINOVA_ROAD_PATCH_IMG =
  '/src/assets/images/sogutcay_altinova_road_1796071576394.jpg';
const KUZEY_OVASI_TARLALAR_PATCH_IMG =
  '/src/assets/images/kuzey_ovasi_tarlalar_clean_1796072034534.jpg';
const ALTINOVA_KUZEY_TARLALAR_PATCH_IMG =
  '/src/assets/images/altinova_kuzey_tarlalar_1796072006308.jpg';
const CAMLIYUVA_GOL_YOLU_WEST_PATCH_IMG =
  '/src/assets/images/camliyuva_gol_narrow_1796242654462.jpg';
const CAMLIYUVA_GOL_YOLU_EAST_PATCH_IMG =
  '/src/assets/images/camliyuva_gol_yolu_east_1796237874116.jpg';
const CITY_DETAIL_2K_NIGHT_IMG =
  '/src/assets/images/altinova_night_panorama_1796244163044.jpg';
const YESILKORU_DETAIL_NIGHT_IMG =
  '/src/assets/images/yesilkoru_night_panorama_1796244166997.jpg';
const CAMLIYUVA_DETAIL_NIGHT_IMG =
  '/src/assets/images/camliyuva_night_panorama_1796244170775.jpg';
const BASAKBUKU_DETAIL_NIGHT_IMG =
  '/src/assets/images/basakbuku_night_panorama_1796244170978.jpg';
const SOGUTCAY_DETAIL_NIGHT_IMG =
  '/src/assets/images/sogutcay_night_panorama_1796244173418.jpg';
const GOBLIN_INI_DETAIL_NIGHT_IMG =
  '/src/assets/images/goblin_ini_night_panorama_1796244174383.jpg';

const ALTINOVA_HEX_LIST: [number, number][] = [
  [4, 22], [5, 22], [6, 22], [7, 22], [8, 22],
  [3, 23], [4, 23], [5, 23], [6, 23], [7, 23], [8, 23], [9, 23],
  [4, 24], [5, 24], [6, 24], [7, 24], [8, 24], [9, 24], [10, 24],
  [3, 25], [4, 25], [5, 25], [6, 25], [7, 25], [8, 25], [9, 25], [10, 25],
  [4, 26], [5, 26], [6, 26], [7, 26], [8, 26], [9, 26], [10, 26],
  [4, 27], [5, 27], [6, 27], [7, 27], [8, 27],
  [5, 28], [6, 28], [7, 28],
];

const YESILKORU_HEX_LIST: [number, number][] = [
  [51, 21], [52, 21], [53, 21], [54, 21], [55, 21],
  [51, 22], [52, 22], [53, 22], [54, 22], [55, 22], [56, 22],
  [50, 23], [51, 23], [52, 23], [53, 23], [54, 23], [55, 23], [56, 23],
  [51, 24], [52, 24], [53, 24], [54, 24], [55, 24], [56, 24], [57, 24],
  [50, 25], [51, 25], [52, 25], [53, 25], [54, 25], [55, 25], [56, 25], [57, 25],
  [51, 26], [52, 26], [53, 26], [54, 26], [55, 26], [56, 26], [57, 26],
  [53, 27], [54, 27], [55, 27],
];

const CAMLIYUVA_HEX_LIST: [number, number][] = [
  [12, 38], [13, 38], [14, 38],
  [11, 39], [12, 39], [13, 39], [14, 39],
  [12, 40], [13, 40], [14, 40], [15, 40],
  [12, 41], [13, 41], [14, 41],
];

const GOBLIN_INI_HEX_LIST: [number, number][] = [
  [23, 12],
  [22, 13], [23, 13],
];

const BASAKBUKU_HEX_LIST: [number, number][] = [
  [6, 5], [7, 5],
  [6, 6], [7, 6], [8, 6],
];

const SOGUTCAY_HEX_LIST: [number, number][] = [
  [2, 13], [3, 13], [4, 13],
  [3, 14], [4, 14],
];

export const WALLED_CITIES: WalledCity[] = [
  {
    id: 'altinova',
    name: 'Altınova',
    race: 'İnsan Şehri',
    type: 'Surlu Ticaret Şehri',
    population: 10000,
    hexes: ALTINOVA_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: CITY_PATCH_IMG,
      x: 18,
      y: 628,
      width: 460,
      height: 460,
    },
    detailView: {
      imageUrl: CITY_DETAIL_2K_IMG,
      nightImageUrl: CITY_DETAIL_2K_NIGHT_IMG,
      width: 1376,
      height: 768,
    },
    hitArea: {
      cx: 260,
      cy: 830,
      rx: 132,
      ry: 112,
    },
    populationBreakdown: [
      { group: 'Esnaf, Demirciler ve Zanaatkarlar', count: 3800 },
      { group: 'Halk, Tuz Madencileri ve İşçiler', count: 3200 },
      { group: 'Tüccarlar ve Kervancılar', count: 1900 },
      { group: 'Şehir Muhafızları', count: 750 },
      { group: 'Konak ve Soylular', count: 350 },
    ],
    economy: {
      signatureResource: 'Dağ Kaya Tuzu Damarları · Yamaç Şarabı ve Lavanta Yağı',
      services: {
        innAndGuild: {
          hasInn: true,
          title: 'Altın Başak Hanı',
          scale: 'Büyük Şehir Hanı · Ana Lonca Merkezi',
          detail:
            'Kervan tüccarları ve gezginlerin ana durağıdır; aynı zamanda kervan muhafızlığı, maden sevkiyatı ve goblin devriyesi gibi lonca görevlerinin dağıtıldığı merkezdir.',
        },
        blacksmith: {
          hasBlacksmith: true,
          title: 'Altınova Demirci Loncası',
          status: 'Şehir ve Çevre Yerleşkelere Hizmet Verir',
          detail:
            'Kendi şehrinin yanı sıra Başakbükü, Söğütçay ve Çamlıyuva’daki hayvan kulaklıların demir alet, balta, saban, nal ve metal gereç ihtiyacını karşılar.',
        },
      },
      warmSeason: {
        summary:
          'Kendi kuzey yamaç tarlaları, yakın deredeki yerel balıkçılık, çevre ormanlardaki avcılık ve köylerin artı üretimiyle günlük erzakını destekler; asıl büyük tahıl eksiğini ise kaya tuzu karşılığında Doğu Kervan Yolu’ndan gelen dış kıta kervanlarıyla kapatır.',
        produces: [
          'Yanındaki dağ damarlarından çıkarılan kaya tuzu blokları (asıl kaynak)',
          'Demir alet, maden kazması, tarım gereçleri ve silah işçiliği',
          'Kuzey yamaç tarlaları, yakın dere balığı, yerel orman avı ve yamaç şarabı',
        ],
        needs: [
          'Doğu Kervan Yolu’ndan büyük tahıl sevkiyatları, ham demir-çelik külçesi ve baharat',
          'Köylerden taze buğday/un, tütsülenmiş balık, yapı kerestesi ve maden direği',
          'Çamlıyuva’dan kürk, deri, av eti ve aracıyla getirilen elf ürünleri',
        ],
      },
      winterSeason: {
        summary:
          'Kervanlar seyrekleşse de şehir sıkıntı çekmez; önceden doldurulan ambarlardan ihtiyatlı ve planlı tüketimle bahara ulaşır. Dağ içindeki tuz galerileri donmadığından üretim kışın da sürer ve bahar kervanları için stok birikir.',
        produces: [
          'Kış boyu kesintisiz kaya tuzu çıkarımı ve bahar kervanı stoku',
          'Demirhane üretimi, alet onarımı ve kürklü kış pelerinleri',
          'Ambar düzeniyle dengeli ve ihtiyatlı şehir içi erzak yönetimi',
        ],
        needs: [
          'Söğütçay’dan kış kesimi yakacak odun ve kalın çam maden direkleri',
          'Çamlıyuva’dan yüksek kalite kalın kış kürkleri ve kurutulmuş av eti',
          'Başakbükü ambarından düzenli küçük un ve mandıra sevkiyatları',
        ],
      },
      tradeRoutes: [
        {
          partner: 'Doğu Kervan Yolu (Kıta Tüccarları)',
          route: 'Ana Kervan Yolu',
          exports:
            'Büyük miktarda kaya tuzu, Çamlıyuva kürkleri, aracıyla gelen elf ürünleri ve yamaç şarabı/lavanta yağı',
          imports: 'Ham demir-çelik külçesi, kömür, kandil yağı, baharat ve ince kumaş',
        },
        {
          partner: 'Çamlıyuva (Aracı Orman Köprüsü)',
          route: 'Çamlıyuva Patikası',
          exports:
            'Kaya tuzu, demir aletler, tahıl ve Yeşilkoru’ya iletilecek seçme kıta malları',
          imports:
            'Kürk, tabaklanmış deri, av eti ve Yeşilkoru’nun aracıyla ulaşan ince elf ürünleri (Yeşilkoru ile doğrudan ticaret yapılmaz)',
        },
        {
          partner: 'Başakbükü & Söğütçay (Kuzey Köyleri)',
          route: 'Irmak Köyü Yolu',
          exports: 'Kaya tuzu, demir/alet tamiratı, kandil yağı ve şehir kumaşı',
          imports:
            'Artı buğday/un, tütsülenmiş ırmak balığı, yapı kerestesi, kışlık odun ve maden direği',
        },
      ],
    },
    landmarks: [
      {
        id: 'overview',
        name: 'Altınova Şehri',
        shortLabel: 'Genel',
        subtitle: 'İnsan Şehri · Kaya Tuzu ve Kervan Merkezi · 10.000 Nüfus',
        description:
          'Yanındaki dağın zengin kaya tuzu damarları ile nehir kıvrımı arasındaki ovada yükselen Altınova, 10.000 nüfuslu surlu bir insan şehridir. Dış kıta tüccarları büyük miktarda tuz almak için Doğu Kervan Yolu’ndan buraya gelir; şehir ayrıca güçlü demircileri, Çamlıyuva aracılığıyla dönen elf ürünleri ticareti ve ihtiyatlı kış ambarlarıyla bölgenin dengesini taşır.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.5,
        detailV: 0.5,
        detailRadius: 72,
        highlights: [
          { label: 'Asıl Kaynak', value: 'Dağ Kaya Tuzu Madeni' },
          { label: 'Hizmetler', value: 'Büyük Han/Lonca · Demirci' },
          { label: 'Yönetim', value: 'Lord Aldric' },
          { label: 'Kış Düzeni', value: 'Dolu Ambar · İhtiyatlı Tüketim' },
        ],
        details: [
          'Tuz dışarıdan gelmez; şehrin hemen yanındaki dağdaki kaya tuzu damarları tüm bölgenin ve dış kervanların ana çekim noktasıdır.',
          'Yeşilkoru ile doğrudan ticaret yapılmaz; elf ürünleri ve kıta malları güvenilir aracı Çamlıyuva üzerinden el değiştirir.',
          'Şehir demircileri yalnızca Altınova’ya değil kuzey köylerine ve Çamlıyuva’daki hayvan kulaklılara da metal işleri üretir.',
        ],
      },
      {
        id: 'manor',
        name: 'Lordun Konağı',
        shortLabel: 'Konak',
        subtitle: 'İç Kale · Yönetim ve Divan Merkezi',
        description:
          'Şehrin kuzeybatı tepesinde yüksek taş burçlar ve iç surla korunan Lordun Konağı, büyük divan salonu, kışla ve hazine odalarını barındırır. Lord Aldric şehrin yönetimini, yargısını ve garnizonunu buradan yürütür.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.31,
        detailV: 0.17,
        detailRadius: 96,
        highlights: [
          { label: 'Lord', value: 'Lord Aldric' },
          { label: 'Muhafız', value: '240 İç Kale Eri' },
          { label: 'Birimler', value: 'Divan · Hazine · Kışla' },
          { label: 'Konum', value: 'Kuzeybatı İç Kale' },
        ],
        details: [
          'Kemerli ana girişinde gün boyu zırhlı konak muhafızları nöbet tutar.',
          'Yüksek gözetleme kulesi batı geçidini ve ova yollarını kilometrelerce öteden izler.',
          'Haftada iki gün halkın dilekçeleri ve lonca anlaşmazlıkları divan salonunda karara bağlanır.',
        ],
      },
      {
        id: 'market',
        name: 'Büyük Pazar',
        shortLabel: 'Pazar',
        subtitle: 'Merkez Meydan · Tuz, Kervan ve Zanaat Ticareti',
        description:
          'Şehrin tam kalbindeki geniş taş meydanda dağdan inen kaya tuzu yükleri, kuzey köylerinin un ve tütsülü balıkları, Çamlıyuva’dan gelen kürkler ile aracıyla ulaşan elf dokumaları ve şifa özleri el değiştirir.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.535,
        detailV: 0.48,
        detailRadius: 88,
        highlights: [
          { label: 'Ana Kalem', value: 'Kaya Tuzu · Kürk · Elf Malı' },
          { label: 'Köy Akışı', value: 'Un · Balık · Kereste' },
          { label: 'İmza Ürün', value: 'Yamaç Şarabı · Lavanta' },
          { label: 'Denetim', value: 'Tüccar Loncası' },
        ],
        details: [
          'Dış kıtadan gelen büyük kervanlar asıl olarak kaya tuzu alımı için pazar avlusunda yük tartar.',
          'Demirciler, fırıncılar, dericiler ve tuz tüccarları kendi sıralarında hizmet verir.',
          'Sonbaharda ambar dolumu tamamlanır, kışın ise pazar sakin ama düzenli ve ihtiyatlı bir tempoda sürer.',
        ],
      },
      {
        id: 'tavern',
        name: 'Altın Başak Hanı',
        shortLabel: 'Han · Lonca',
        subtitle: 'Ana Kapı Caddesi · Büyük Şehir Hanı ve Lonca Merkezi',
        description:
          'Ana kapıdan şehre adım atan yolcuları sıcak ocak ateşiyle karşılayan büyük iki katlı taş-ahşap şehir hanı. Konaklama ve ahır hizmetlerinin yanı sıra, kervan refakati, maden güvenliği ve bölge işlerinin dağıtıldığı ana lonca merkezi olarak çalışır.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.585,
        detailV: 0.62,
        detailRadius: 82,
        highlights: [
          { label: 'Hancı', value: 'Usta Haldor' },
          { label: 'Kapasite', value: '24 Oda · 40 Atlık Ahır' },
          { label: 'Lonca Rolü', value: 'Görev Panosu ve Sözleşmeler' },
          { label: 'Konum', value: 'Ana Kapı Caddesi' },
        ],
        details: [
          'Hanın büyük salonundaki ilan tahtasında kervan koruma, goblin devriyesi ve nakliye görevleri yer alır.',
          'Tüccarlar atlarını ve tuz yüklü arabalarını güvenli arka avluya bırakabilir.',
          'Başakbükü, Söğütçay ve Çamlıyuva’dan gelen arabacılar haber ve siparişleri burada paylaşır.',
        ],
      },
      {
        id: 'streets',
        name: 'Sokaklar ve Demirci Mahalleleri',
        shortLabel: 'Sokaklar',
        subtitle: 'Taş Döşeli Caddeler · Demirhaneler ve Ambarlar',
        description:
          'Merkez pazardan sur diplerine uzanan taş sokaklar boyunca konutlar, büyük taş tahıl ambarları ve şehrin ünlü demirci atölyeleri sıralanır. Çamlıyuva’nın hayvan kulaklıları ile kuzey köylüleri demir ve metal işleri için bu atölyelere gelir.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.35,
        detailV: 0.52,
        detailRadius: 90,
        highlights: [
          { label: 'Demirhaneler', value: 'Bölgenin Ana Demir Merkezi' },
          { label: 'Depolama', value: 'Kışlık Taş Tahıl Ambarları' },
          { label: 'Konutlar', value: '1.800+ Hane' },
          { label: 'Zemin', value: 'Arnavut Kaldırımı' },
        ],
        details: [
          'Demirciler maden kazmaları, saban demirleri, baltalar ve muhafız zırhları üretir.',
          'Kuru ve kalın duvarlı şehir ambarları kış aylarında şehri sıkıntıya düşürmeden besleyecek stoğu saklar.',
          'Sur içi devriye yolu muhafızların tüm burçlara hızlı ulaşımını sağlar.',
        ],
      },
      {
        id: 'walls',
        name: 'Şehir Surları ve Kapı',
        shortLabel: 'Surlar',
        subtitle: 'Kireçtaşı Tahkimat · Çift Kuleli Ana Kapı',
        description:
          'Şehrin tüm çevresini kesintisiz saran kalın kireçtaşı surlar, mazgallı köşe burçları ve kervan yoluna açılan çift kuleli büyük kapısıyla Altınova’yı her türlü saldırıya karşı korur.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.485,
        detailV: 0.80,
        detailRadius: 90,
        highlights: [
          { label: 'Sur Yüksekliği', value: '9 Metre Taş Duvar' },
          { label: 'Burçlar', value: '12+ Mazgallı Kule' },
          { label: 'Ana Giriş', value: 'Çift Kuleli Kervan Kapısı' },
          { label: 'Nöbet', value: '510 Sur Muhafızı' },
        ],
        details: [
          'Çift kuleli ana kapı Doğu Kervan Yolu’nu ve ova ticaret girişini doğrudan kontrol eder.',
          'Demir parmaklıklı kapı geceleri kapatılır ve kulelerde nöbet ateşleri yanar.',
          'Her burçta okçu mazgalları ve gözetleme platformları bulunur.',
        ],
      },
      {
        id: 'infirmary',
        name: 'Şifahane ve Aşevi',
        shortLabel: 'Şifahane',
        subtitle: 'Doğu Mahallesi · Leydi Elise\'nin Hamiliğinde',
        description:
          'Doğu surlarına yakın, avlulu iki katlı taş bina. Üst katta hastalar yatar, alt kattaki uzun mutfakta her sabah yoksullara çorba ve ekmek dağıtılır. Masraflarını konak karşılar; Yeşilkoru\'dan gelen şifa özleri burada saklanır.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.665,
        detailV: 0.36,
        detailRadius: 70,
        highlights: [
          { label: 'Hami', value: 'Leydi Elise' },
          { label: 'Yatak', value: '30 Hasta Yatağı' },
          { label: 'Aşevi', value: 'Günde ~300 Kase Çorba' },
          { label: 'Konum', value: 'Doğu Mahallesi' },
        ],
        details: [
          'Salgın zamanlarında kapıya kırmızı bez asılır ve avlu karantina alanına dönüşür.',
          'Kıtlık yıllarında aşevinin önündeki kuyruk pazara kadar uzar.',
          'Şifa özleri ve kurutulmuş otlar mahzende kilitli dolaplarda saklanır; anahtar yalnızca baş şifacıdadır.',
        ],
      },
      {
        id: 'saltmine',
        name: 'Tuz Galerileri',
        shortLabel: 'Tuz Madeni',
        subtitle: 'Batı Yamaçları · Şehrin Asıl Zenginliği',
        description:
          'Şehrin batısındaki sarp dağın içine oyulmuş, kuşaklardır genişleyen kaya tuzu galerileri. Madenciler sabah karanlığında sur kapısından çıkıp yamaç patikasından galerilere tırmanır. Dağın içi kışın da donmadığı için kazı bütün yıl sürer.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.13,
        detailV: 0.5,
        detailRadius: 80,
        highlights: [
          { label: 'Ustabaşı', value: 'Ustabaşı Dorran' },
          { label: 'Madenci', value: '~1.200 İşçi' },
          { label: 'Ürün', value: 'Kaya Tuzu Blokları' },
          { label: 'Direkler', value: 'Söğütçay Çamından' },
        ],
        details: [
          'Galeri direkleri Söğütçay\'dan gelen kalın kış çamlarından yapılır; direk sevkiyatı aksarsa kazı yavaşlar.',
          'Eski ve terk edilmiş alt galeriler madencilerin bile pek girmediği karanlık tünellere açılır.',
          'Kışın Başakbükü\'nden gelen mevsimlik işçiler galerilerde çalışarak ailelerine ek gelir getirir.',
        ],
      },
      {
        id: 'caravanyard',
        name: 'Kervan Meydanı',
        shortLabel: 'Kervan Meydanı',
        subtitle: 'Sur Dışı · Doğu Kervan Yolu\'nun Son Durağı',
        description:
          'Ana kapının önündeki geniş toprak düzlük. Doğu Kervan Yolu\'ndan gelen arabalar burada sıraya girer, yükler tartılır ve kapı vergisi ödenir. Gün batımında meydan kervancı çadırları, at kokusu ve yabancı dillerle dolar.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.22,
        detailV: 0.84,
        detailRadius: 85,
        highlights: [
          { label: 'Denetim', value: 'Kapı Gümrüğü' },
          { label: 'Kervanlar', value: 'Doğu Kıtası Tüccarları' },
          { label: 'Ana Yük', value: 'Tahıl Gelir · Tuz Gider' },
          { label: 'Konum', value: 'Ana Kapı Önü' },
        ],
        details: [
          'Doğu kervanbaşları Lordun Konağı\'yla yapılan anlaşmaları burada, kendi çadırlarında görüşmeyi tercih eder.',
          'Kapılar gece kapandığından geç kalan kervanlar meydanda kamp kurar; geceleri buradaki çadırlarda kumar ve kaçak alışveriş eksik olmaz.',
          'Kervan muhafızlığı arayan maceracılar sabah erkenden burada iş sorar.',
        ],
      },
      {
        id: 'slavemarket',
        name: 'Zincir Avlusu',
        shortLabel: 'Esir Pazarı',
        subtitle: 'Doğu Sur Dibi · Esir Pazarı',
        description:
          'Doğu surunun dibinde, yüksek taş duvarlarla çevrili bir avlu. Ortada tahta bir satış kürsüsü, kenarlarda demir halkalı direkler ve gölgelik altında bekleyen zincirli esirler. Kölelik Altınova\'da yasaldır; alım satım lordun kâtibine kaydedilir ve vergisi alınır. Tellalın sesi pazar yerine kadar duyulur.',
        imageUrl: CITY_DETAIL_2K_IMG,
        detailU: 0.72,
        detailV: 0.6,
        detailRadius: 70,
        highlights: [
          { label: 'Satış', value: 'Haftada İki Mezat' },
          { label: 'Kayıt', value: 'Lordun Kâtibi · Satış Vergisi' },
          { label: 'Esirler', value: 'Borçlular · Savaş Esirleri · Goblinlerden Alınanlar' },
          { label: 'Konum', value: 'Doğu Sur Dibi' },
        ],
        details: [
          'Esirlerin çoğu borcunu ödeyemeyen yoksullar ya da doğu kervanlarının getirdiği yabancılardır; bir kısmı goblinlerin kaçırıp kervancılara sattığı insanlar ve hayvan-soylulardır.',
          'Kanuna göre azat edilen esir özgür sayılır; azat belgesi lordun kâtibinden bir gümüşe alınır.',
          'Halkın çoğu bunu olağan sayar; Şifahane\'nin rahibeleri ise mezat günleri kapıda dua eder.',
        ],
      },
    ],
  },
  {
    id: 'yesilkoru',
    name: 'Yeşilkoru',
    race: 'Elf Şehri',
    type: 'Kıyı Ormanı Elf Şehri',
    population: 12000,
    hexes: YESILKORU_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: YESILKORU_PATCH_IMG,
      x: 1848,
      y: 549,
      width: 420,
      height: 420,
    },
    detailView: {
      imageUrl: YESILKORU_DETAIL_IMG,
      nightImageUrl: YESILKORU_DETAIL_NIGHT_IMG,
      width: 1376,
      height: 768,
    },
    hitArea: {
      cx: 2058,
      cy: 792,
      rx: 152,
      ry: 121,
    },
    populationBreakdown: [
      { group: 'Orman Zanaatkarları ve Elf Demircileri', count: 4300 },
      { group: 'Şehir Halkı ve Bahçıvanlar', count: 3900 },
      { group: 'Göl ve Kıyı Tüccarları', count: 2100 },
      { group: 'Koru Gözcüleri ve Muhafızlar', count: 1150 },
      { group: 'Konsey Üyeleri ve Bilginler', count: 550 },
    ],
    economy: {
      signatureResource: 'İnce Orman Keteni · Şifa Özleri · Elf Demirciliği',
      services: {
        innAndGuild: {
          hasInn: false,
          title: 'Han Bulunmaz · Yöneticilerden Doğrudan Görev',
          scale: 'Konsey ve Üst Düzey Yetkili Düzeni',
          detail:
            'Elf şehrinde han veya halka açık lonca panosu yoktur. Görevler, özel siparişler ve koru işleri doğrudan Yedi Dal Konseyi ve üst düzey elf yetkilileri tarafından verilir.',
        },
        blacksmith: {
          hasBlacksmith: true,
          title: 'Elf Demircileri ve İnce Metal Atölyeleri',
          status: 'Hafif Çelik · Gümüş Alaşım · Hassas Aletler',
          detail:
            'Paslanmayan ince deri sıyırma bıçakları, hafif zırhlar, zarif silahlar ve gümüş kakmalı işler burada dövülür.',
        },
      },
      warmSeason: {
        summary:
          'Orman içi tarım, şifalı bahçeler ve iç göl kaynaklarıyla kendi kendine tamamen yeter; bitkisel beslenme ve orman koruma yöntemleri sayesinde kaya tuzu ihtiyacı insan şehirlerine kıyasla çok düşüktür. Doğu kıyısı sarp kayalık ve sert akıntılı olduğu için deniz ticareti yapılmaz; tüm dış takas Çamlıyuva üzerinden yürütülür.',
        produces: [
          'Soğuk ve rüzgâr geçirmeyen hafif orman keteni ve sessiz avcı kumaşı',
          'Şifa özleri, bitki tentürleri ve esnek elf yay kirişleri',
          'Elf demircilerinin ürettiği hassas bıçaklar ve gümüş-ahşap işçiliği',
        ],
        needs: [
          'Çamlıyuva’dan yüksek rakım dağ bitkileri, çam reçinesi, balmumu ve yumuşak deri',
          'Çamlıyuva aracılığıyla düşük miktarda saf Altınova kaya tuzu ve seçme kıta malzemeleri',
        ],
      },
      winterSeason: {
        summary:
          'Dış hasat sakinleşince şehir içi atölyeler ve şifahaneler öne çıkar. Sonbaharda kurutulan bitkilerden kış merhemleri ve sıcak tutan ince dokumalar üretilerek bahar takasına hazırlanır.',
        produces: [
          'Kışlık şifa merhemleri, bağışıklık çayları ve koruyucu özler',
          'İnce ama yüksek yalıtımlı kışlık dokuma içlikler ve atölye işçiliği',
          'Bahar takası için stoklanan zarif elf demirciliği ürünleri',
        ],
        needs: [
          'Çamlıyuva’dan ince kış kürk astarları ve dağ balmumu',
          'Sonbahardan stoklanan saf kaya tuzu ve cam iksir şişeleri',
        ],
      },
      tradeRoutes: [
        {
          partner: 'Çamlıyuva (Tek Dış Ticaret Köprüsü)',
          route: 'Güney Orman Patikaları ve İç Göl',
          exports:
            'Orman keteni, sessiz avcı kumaşı, yay kirişleri, hassas elf bıçakları ve şifa özleri (bir kısmı Altınova üzerinden kıtaya gider)',
          imports:
            'Dağ reçinesi, soğuk iklim bitkileri, yumuşak deri, kış kürk astarı ve aracıyla gelen Altınova kaya tuzu (Altınova ile doğrudan ticaret yapılmaz)',
        },
      ],
    },
    landmarks: [
      {
        id: 'overview',
        name: 'Yeşilkoru Şehri',
        shortLabel: 'Genel',
        subtitle: 'Elf Şehri · Kıyı Ormanı · 12.000 Nüfus',
        description:
          'Doğu falezleri ile iç gölden uzanan zümrüt su kanalının birleştiği ormanlık burunda yükselen Yeşilkoru, 12.000 nüfuslu köklü bir elf şehridir. Şehirde han bulunmaz; dış dünyayla ticaret doğrudan Altınova ile değil, doğaya saygılı Çamlıyuva aracılığıyla sessizce yürütülür.',
        imageUrl: YESILKORU_DETAIL_IMG,
        detailU: 0.5,
        detailV: 0.5,
        detailRadius: 72,
        highlights: [
          { label: 'Nüfus', value: '12.000' },
          { label: 'Han / Görev', value: 'Han Yok · Konsey Görevleri' },
          { label: 'Demircilik', value: 'Elf Demircileri · İnce Çelik' },
          { label: 'Dış Ticaret', value: 'Yalnızca Çamlıyuva Üzerinden' },
        ],
        details: [
          'Şehirde yabancıların kaldığı han veya lonca panosu yoktur; görevler Yedi Dal Konseyi ve üst düzey yöneticilerce doğrudan verilir.',
          'Doğu kıyıları sarp kayalıklar ve sert akıntılarla çevrili olduğu için açık deniz limanı kurulmaz; su ulaşımı yalnızca sakin İç Göl sandallarıyla yapılır.',
          'İnsan kervanları ormana sokulmaz; Altınova’ya gidecek elf ürünleri ve elflerin düşük miktardaki tuz ihtiyacı Çamlıyuva köprüsünden geçer.',
        ],
      },
      {
        id: 'manor',
        name: 'Falez Meclis Salonu',
        shortLabel: 'Meclis',
        subtitle: 'Doğu Falezleri · Yönetim ve Görev Divanı',
        description:
          'Doğrudan dik deniz falezlerine bakan servi ağaçlı taş teraslar üzerinde yükselen Büyük Meclis Salonu, Yeşilkoru’nun yönetim merkezidir. Şehirde han bulunmadığı için bölge güvenliği, nadir malzeme temini ve özel görevler doğrudan buradaki yöneticilerce verilir.',
        imageUrl: YESILKORU_DETAIL_IMG,
        detailU: 0.76,
        detailV: 0.31,
        detailRadius: 96,
        highlights: [
          { label: 'Yönetim', value: 'Yedi Dal Konseyi' },
          { label: 'Görev Düzeni', value: 'Üst Düzey Yetkililerden Doğrudan' },
          { label: 'Kıyı Koşulu', value: 'Sarp Falez · Sert Akıntı' },
          { label: 'Konum', value: 'Doğu Falez Sırtı' },
        ],
        details: [
          'Lonca panosu yerine seçilmiş gözcüler ve güvenilir aracılar doğrudan konsey yetkilileriyle görüşür.',
          'İnce merkezi kulesi sarp doğu falezlerini, sert kıyı akıntılarını ve orman sınırlarını uzaktan gözetler.',
          'Çamlıyuva elçileri mevsimsel takas ve orman güvenliği kararlarını bu salonda bağlar.',
        ],
      },
      {
        id: 'market',
        name: 'Yaprak Pazarı',
        shortLabel: 'Pazar',
        subtitle: 'Kanal Rıhtımı · Zanaat ve Ticaret Meydanı',
        description:
          'Doğal su kanalının tam ortasındaki güneşli taş rıhtımda kurulu Yaprak Pazarı’nda ince marangozluk ürünleri, dokuma kumaşlar, şifalı otlar, yay işçiliği ve göl ürünleri el değiştirir.',
        imageUrl: YESILKORU_DETAIL_IMG,
        detailU: 0.515,
        detailV: 0.53,
        detailRadius: 82,
        highlights: [
          { label: 'Tezgah', value: '110+ Zanaat Tezgahı' },
          { label: 'Ürünler', value: 'Ahşap · Kumaş · Şifalı Ot' },
          { label: 'Bağlantı', value: 'Kuzey–Güney Ana Hattı' },
          { label: 'Erişim', value: 'Doğrudan Kanal Rıhtımı' },
        ],
        details: [
          'Kuzey ve güney kapılarından gelen ana yollar köprülerden geçerek bu meydanda buluşur.',
          'İnce ahşap göl kayıkları yüklerini doğrudan pazarın taş rıhtımına indirir.',
          'Krem ve adaçayı tonlarındaki keten tenteler gün boyu hareketli bir ticaret alanı sunar.',
        ],
      },
      {
        id: 'tavern',
        name: 'Kemerli Kanal ve Köprüler',
        shortLabel: 'Kanal',
        subtitle: 'İç Göl Geçidi · Yüksek Kemerli Köprüler ve Kayıklar',
        description:
          'Batıdaki iç gölden şehrin içine süzülen sakin zümrüt kanal, fildişi taş rıhtımlar ve üç yüksek kemerli zarif elf köprüsüyle kuzey ve güney mahallelerini birbirine bağlar.',
        imageUrl: YESILKORU_DETAIL_IMG,
        detailU: 0.445,
        detailV: 0.42,
        detailRadius: 88,
        highlights: [
          { label: 'Köprüler', value: '3 Yüksek Kemerli Köprü' },
          { label: 'Ulaşım', value: 'İnce Ahşap Elf Kayıkları' },
          { label: 'Kaynak', value: 'Batı İç Göl Kanalı' },
          { label: 'Kullanım', value: 'Ulaşım · Rıhtım · Su Bahçesi' },
        ],
        details: [
          'Yüksek zarif taş kemerler uzun ahşap göl kayıklarının rahatça geçmesine imkan tanır.',
          'Kanal kıyısındaki eğimli taş teraslar doğal su yatağını bozmadan şehre bütünleştirir.',
          'İç göl çevresinden gelen yolcular ve erzak tekneleri şehir merkezine doğrudan ulaşır.',
        ],
      },
      {
        id: 'streets',
        name: 'Koru Mahalleleri ve Elf Demirhaneleri',
        shortLabel: 'Mahalleler',
        subtitle: 'Ağaç İçi Konutlar · İnce Demir ve Dokuma Atölyeleri',
        description:
          'Kuzey ve güney korularına yayılan çok katlı kavisli elf konutları ile revaklı avlular arasında elf demircileri, dokumacılar ve şifa atölyeleri yer alır. Hafif çelik bıçaklar, yay kirişleri ve kışlık dokumalar burada işlenir.',
        imageUrl: YESILKORU_DETAIL_IMG,
        detailU: 0.28,
        detailV: 0.50,
        detailRadius: 94,
        highlights: [
          { label: 'Konutlar', value: '2.200+ Teraslı Hane' },
          { label: 'Demircilik', value: 'Hafif Çelik · Hassas Aletler' },
          { label: 'Doku', value: 'Revaklı Avlular · İnce Kuleler' },
          { label: 'Kış Üretimi', value: 'Dokuma · Merhem · İnce İşçilik' },
        ],
        details: [
          'Elf demircileri kaba döküm yerine paslanmayan keskin bıçaklar, hafif silahlar ve ince takılar üretir.',
          'Kavisli revaklı avlular mevcut yaşlı meşe ve servilerin etrafına zarar vermeden örülmüştür.',
          'Kış aylarında atölyeler tam kapasite çalışarak bahar takası için stok hazırlar.',
        ],
      },
      {
        id: 'walls',
        name: 'Kuzey ve Güney Kapıları',
        shortLabel: 'Kapılar',
        subtitle: 'Açık Kemerli Çevre Galerisi · Çift Yönlü Geçiş',
        description:
          'Ağır kale surları yerine şehri çepeçevre saran zarif açık kemerli fildişi taş galeri, servi dizileriyle doğaya karışır. Kuzeyde kıyı çayırına, güneyde ise orman sırtına açılan iki yüksek kemerli kapı bulunur.',
        imageUrl: YESILKORU_DETAIL_IMG,
        detailU: 0.61,
        detailV: 0.87,
        detailRadius: 82,
        highlights: [
          { label: 'Kuzey Çıkışı', value: 'Kıyı Çayırı Yüksek Kemer Kapısı' },
          { label: 'Güney Çıkışı', value: 'Orman Sırtı Yüksek Kemer Kapısı' },
          { label: 'Çevre Hattı', value: 'Açık Kemerli Taş Galeri' },
          { label: 'Gözcüler', value: 'Koru Muhafız Birliği' },
        ],
        details: [
          'Kuzey kapısı falez üstündeki doğal yeşil koridordan kuzey orman yoluna açılır.',
          'Güney kapısı güneydeki sık çam ve meşe korularının arasından geçen yola bağlanır.',
          'Kıvrımlı yeşil çatılı yüksek taş kemerler hem karşılama hem de gözetleme görevi görür.',
        ],
      },
      {
        id: 'infirmary',
        name: 'Ay Avlulu Şifahane',
        shortLabel: 'Şifahane',
        subtitle: 'Batı Terasları · Maelis Aelindor\'un Şifa Evi',
        description:
          'Yarım ay biçimli avlusuyla batı teraslarına yaslanan şifahane. Avludaki ot tarhlarında ay yosunu, gümüş yaprak ve kar zambağı yetiştirilir; şifa özleri mahzende damıtılır. Doğunun en iyi ilaçları buradan çıkar ve Çamlıyuva üzerinden insan köylerine kadar ulaşır.',
        imageUrl: YESILKORU_DETAIL_IMG,
        detailU: 0.36,
        detailV: 0.73,
        detailRadius: 80,
        highlights: [
          { label: 'Usta', value: 'Maelis Aelindor' },
          { label: 'Ürün', value: 'Şifa Özleri ve Merhemler' },
          { label: 'Bahçe', value: 'Ay Yosunu Tarhları' },
          { label: 'Konum', value: 'Batı Terasları' },
        ],
        details: [
          'Salgın yıllarında şifahanenin özleri Konsey kararıyla insan şehirlerine de gönderilir; ama her şişe sayılır.',
          'Avlunun ortasındaki ay havuzu, gece özlerin damıtılmasında kullanılır.',
          'Çıraklar burada en az elli yıl çalışmadan usta sayılmaz.',
        ],
      },
      {
        id: 'archive',
        name: 'Yıldız Kulesi Arşivi',
        shortLabel: 'Arşiv',
        subtitle: 'Kuzeybatı Sırtı · Yedi Dalın Kayıtları',
        description:
          'Kuzeybatı sırtındaki ince kuleler, Yeşilkoru\'nun kuruluşundan beri tutulan bütün kayıtları saklar. Konsey kararları, soy kütükleri ve Büyük Yangın\'ın tutanakları buradadır. Üst kat yıldız gözlemine ayrılmıştır.',
        imageUrl: YESILKORU_DETAIL_IMG,
        detailU: 0.29,
        detailV: 0.12,
        detailRadius: 70,
        highlights: [
          { label: 'Bekçi', value: 'Liraen Vaelith' },
          { label: 'Kayıt', value: 'Dokuz Yüz Yıllık Tutanak' },
          { label: 'Kat', value: 'Üç Mühürlü Bölme' },
          { label: 'Konum', value: 'Kuzeybatı Sırtı' },
        ],
        details: [
          'Mühürlü bölmeye yalnızca Konsey Başı\'nın izniyle girilir.',
          'Büyük Yangın yılına ait raflar yangında kısmen yandı; ya da öyle söylenir.',
          'Genç elfler soylarını öğrenmek için burada yıllarca kopya çıkarır.',
        ],
      },
      {
        id: 'harbor',
        name: 'Falez Limanı',
        shortLabel: 'Liman',
        subtitle: 'Doğu Falezleri Dibi · Kıyı Tekneleri ve Martı Rıhtımı',
        description:
          'Falezlerin dibindeki küçük koyda, ince gövdeli elf teknelerinin bağlandığı liman. Basamaklı bir yol yukarıdaki meclis salonuna çıkar. Balık, deniz tuzu ve kıyı boyunca güneye uzanan eski deniz yolunun ticareti buradan yürür.',
        imageUrl: YESILKORU_DETAIL_IMG,
        detailU: 0.94,
        detailV: 0.56,
        detailRadius: 75,
        highlights: [
          { label: 'Liman Ustası', value: 'Nerys Saltwind' },
          { label: 'Tekne', value: '~20 Kıyı Teknesi' },
          { label: 'Ticaret', value: 'Balık, Deniz Tuzu, Kehribar' },
          { label: 'Konum', value: 'Doğu Falezleri' },
        ],
        details: [
          'Sonbahar fırtınalarında tekneler falez altındaki mağaralara çekilir.',
          'Güneye giden eski deniz yolu yüz yıldır kullanılmıyor; haritaları arşivdedir.',
          'Rıhtımdaki martılar elf balıkçılarını tek tek tanır, öyle derler.',
        ],
      },
    ],
  },
  {
    id: 'camliyuva',
    name: 'Çamlıyuva',
    race: 'Hayvan Kulaklılar Kasabası',
    type: 'Orman Klanı Kasabası',
    population: 2200,
    hexes: CAMLIYUVA_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: CAMLIYUVA_PATCH_IMG,
      x: 395,
      y: 1190,
      width: 215,
      height: 215,
      featherShape: 'ellipse',
    },
    detailView: {
      imageUrl: CAMLIYUVA_DETAIL_IMG,
      nightImageUrl: CAMLIYUVA_DETAIL_NIGHT_IMG,
      width: 1376,
      height: 768,
    },
    hitArea: {
      cx: 505,
      cy: 1304,
      rx: 88,
      ry: 72,
    },
    populationBreakdown: [
      { group: 'Avcılar, İz Sürücüler ve Gözcüler', count: 720 },
      { group: 'Ahşap Ustaları, Dericiler ve Aracı Esnaf', count: 640 },
      { group: 'Kasaba Halkı ve Toplayıcılar', count: 560 },
      { group: 'Klan Muhafızları', count: 190 },
      { group: 'Klan Büyükleri ve Şifacılar', count: 90 },
    ],
    economy: {
      signatureResource: 'Altınova–Yeşilkoru Ticaret Köprüsü · Yüksek Rakım Kürkleri',
      services: {
        innAndGuild: {
          hasInn: true,
          title: 'Çam Ateşi Hanı',
          scale: 'Orta Ölçekli Kasaba Hanı · Klan Lonca Merkezi',
          detail:
            'Ocak Meydanı kenarındaki sıcak kütük han, tüccar ve avcıların buluşma yeridir; aynı zamanda kurye, izcilik, av ve orman refakati gibi lonca işlerinin toplandığı merkezdir.',
        },
        blacksmith: {
          hasBlacksmith: false,
          title: 'Demir İşleri Altınova’dan Sağlanır',
          status: 'Kasabada Büyük Demirhane Yok',
          detail:
            'Balta, çivi, kapan ve sağlam demir gereçler için insan şehri Altınova’nın demircileri kullanılır; hassas kürk sıyırma bıçakları ise Yeşilkoru’dan takasla alınır.',
        },
      },
      warmSeason: {
        summary:
          'Avcılık, deri işçiliği ve dağ toplayıcılığıyla kendi kendine yeter. Altınova ile Yeşilkoru arasındaki tek güvenilir aracı köprü olarak her iki büyük şehrin ticaretini dengeli biçimde taşır.',
        produces: [
          'Tabaklanmış yumuşak deri, geyik boynuzu işçiliği ve av yayları',
          'Yüksek rakım şifalı otları, çam reçinesi, dağ balı ve balmumu',
          'Altınova ile Yeşilkoru arasında güvenilir aracılık ve orman kuryeliği',
        ],
        needs: [
          'Altınova’dan bol kaya tuzu (deri ve et saklama), demir aletler ve tahıl',
          'Yeşilkoru’dan sessiz avcı kumaşı, yay kirişi, hassas bıçak ve şifa merhemleri',
        ],
      },
      winterSeason: {
        summary:
          'Kürk hayvanlarının postu soğukta en kalın ve değerli hâline geldiği için Çamlıyuva’nın en kârlı mevsimidir. Karlı orman geçişleri sakinleşse de sonbahar stoklarıyla sıkıntı çekmeden devam eder.',
        produces: [
          'Birinci sınıf kalın kış kürkleri (kar tilkisi, vaşak, kurt)',
          'Kürklü kış pelerinleri, elf pelerinleri için kürk astarları ve tuzlanmış av eti',
          'Güney dağ geçitleri ve orman hatları hakkında kış istihbaratı',
        ],
        needs: [
          'Altınova’dan düzenli kaya tuzu, tahıl ve demir alet tamiratı',
          'Yeşilkoru’dan kışlık bitki çayları, soğuk merhemleri ve sıcak tutan ince içlikler',
        ],
      },
      tradeRoutes: [
        {
          partner: 'Altınova (İnsan Şehri)',
          route: 'Çamlıyuva Patikası',
          exports:
            'Kış kürkleri, deri, av eti ve Yeşilkoru’dan aracılıkla getirilen ince elf ürünleri',
          imports:
            'Kaya tuzu, demir aletler ve metaller, tahıl ile Yeşilkoru’ya iletilecek seçme kıta malları',
        },
        {
          partner: 'Yeşilkoru (Elf Şehri)',
          route: 'Güney Orman Patikaları ve İç Göl',
          exports:
            'Dağ reçinesi, yüksek rakım bitkileri, yumuşak deri, kürk astarı, balmumu ve Altınova kaya tuzu',
          imports:
            'Orman keteni, sessiz avcı kumaşı, yay kirişleri, hassas elf bıçakları ve şifa özleri',
        },
      ],
    },
    landmarks: [
      {
        id: 'overview',
        name: 'Çamlıyuva Kasabası',
        shortLabel: 'Genel',
        subtitle: 'Hayvan Kulaklılar Kasabası · Aracı Orman Köprüsü · 2.200 Nüfus',
        description:
          'Güneybatıdaki sık çam ormanlarının kalbinde kurulu Çamlıyuva, 2.200 nüfuslu sıcak bir hayvan kulaklı kasabasıdır. Altınova ile Yeşilkoru doğrudan ticaret yapmadığı için iki büyük şehir arasındaki tek güvenilir ticaret köprüsüdür; demir işleri için Altınova’yı kullanır, kasaba hanı ise lonca görevlerinin merkezidir.',
        imageUrl: CAMLIYUVA_DETAIL_IMG,
        detailU: 0.5,
        detailV: 0.5,
        detailRadius: 72,
        highlights: [
          { label: 'Stratejik Rol', value: 'İnsan – Elf Ticaret Köprüsü' },
          { label: 'Han / Lonca', value: 'Çam Ateşi Hanı · Lonca' },
          { label: 'Demir İşleri', value: 'Altınova Demircilerinden' },
          { label: 'Kış Gücü', value: 'Kalın Kış Kürkleri' },
        ],
        details: [
          'Altınova’nın kaya tuzunu ve seçme mallarını sessiz orman yollarıyla Yeşilkoru’ya, elf ürünlerini ise Altınova’ya taşır.',
          'Kasaba ölçeğindeki Çam Ateşi Hanı hem konaklama hem de av, kurye ve izcilik lonca görevlerinin merkezidir.',
          'Kış aylarında en değerli kürk üretimini gerçekleştirerek tüm bölgenin kış giyimine katkı sağlar.',
        ],
      },
      {
        id: 'manor',
        name: 'Büyük Klan Konağı',
        shortLabel: 'Konak',
        subtitle: 'Merkez Sırt · Klan Meclisi ve Aracılık Divanı',
        description:
          'Çapraz çatı kirişleri ve dik sedir kiremit çatısıyla meydanın kuzeyine hakim Büyük Klan Konağı, klan büyüklerinin toplandığı, Altınova ve Yeşilkoru takas anlaşmalarının bağlandığı ana ahşap salondur.',
        imageUrl: CAMLIYUVA_DETAIL_IMG,
        detailU: 0.58,
        detailV: 0.29,
        detailRadius: 96,
        highlights: [
          { label: 'Yönetim', value: 'Orman Klanları Meclisi' },
          { label: 'Yapı', value: 'Sedir Kütük Büyük Salon' },
          { label: 'Diplomasi', value: 'Altınova · Yeşilkoru Dengesi' },
          { label: 'Konum', value: 'Meydanın Kuzey Sırtı' },
        ],
        details: [
          'Çift kanatlı oymalı ahşap kapısı doğrudan kasaba meydanına ve ocak halkasına bakar.',
          'İçeride klan anlaşmaları yapılır, kış erzakları, kürk kotası ve aracı kurye rotaları planlanır.',
          'Geniş çatısı kalın çam kütükleri ve el işçiliği ahşap kirişlerle desteklenmiştir.',
        ],
      },
      {
        id: 'market',
        name: 'Ocak Meydanı ve Çam Ateşi Hanı',
        shortLabel: 'Pazar · Han',
        subtitle: 'Kasaba Merkezi · Takas Tezgahları, Han ve Lonca',
        description:
          'Taş çevrili büyük meydan ateşinin etrafında kürk, deri, reçine, dağ balı ve Yeşilkoru’dan gelen ince elf malları el değiştirir. Meydan kenarındaki Çam Ateşi Hanı ise yolcuları ağırlar ve kasabanın lonca görevlerini yürütür.',
        imageUrl: CAMLIYUVA_DETAIL_IMG,
        detailU: 0.5,
        detailV: 0.54,
        detailRadius: 84,
        highlights: [
          { label: 'Han ve Lonca', value: 'Çam Ateşi Hanı' },
          { label: 'Takas', value: 'Kürk · Tuz · Elf Dokuması' },
          { label: 'Merkez', value: 'Taş Çevrili Büyük Ocak' },
          { label: 'Demir İhtiyacı', value: 'Altınova Arabalarıyla Gelir' },
        ],
        details: [
          'Altınova’dan gelen yük arabaları kaya tuzu ve demir gereçleri burada indirip kürk ve elf ürünleriyle döner.',
          'Çam Ateşi Hanı’ndaki görev tahtasında orman kuryeliği, iz takibi ve av sözleşmeleri toplanır.',
          'Kavisli uzun ahşap atölye binası meydanın batı kenarı boyunca derici ve yay ustalarına ev sahipliği yapar.',
        ],
      },
      {
        id: 'tavern',
        name: 'Ağaç Tepesi Gözcü Kuleleri',
        shortLabel: 'Kuleler',
        subtitle: 'Kuzey Çam Hattı · Asma Halat Köprüler',
        description:
          'Çevik kedi, vaşak ve tilki kulaklı gözcüler için yüksek çam ağaçlarının arasına kurulu dört ahşap gözetleme kulesi, ağaç tepeleri boyunca uzanan dar asma halat köprülerle birbirine bağlanır.',
        imageUrl: CAMLIYUVA_DETAIL_IMG,
        detailU: 0.45,
        detailV: 0.13,
        detailRadius: 88,
        highlights: [
          { label: 'Kule Sayısı', value: '4 Yüksek Çam Kulesi' },
          { label: 'Geçiş', value: 'Asma Halat ve Kalas Köprü' },
          { label: 'Gözcüler', value: 'Çevik Orman İz Sürücüleri' },
          { label: 'Görüş', value: 'Tüm Güneybatı Orman Hattı' },
        ],
        details: [
          'Kuleler canlı çam ağaçlarına zarar vermeden sağlam kalas desteklerle yükseltilmiştir.',
          'Gözcüler yere inmeden halat köprülerden hızla diğer kulelere geçebilir.',
          'Orman içindeki yabani sürüleri ve yaklaşan yolcuları kilometrelerce öteden fark ederler.',
        ],
      },
      {
        id: 'streets',
        name: 'Avcı ve Zanaat Evleri',
        shortLabel: 'Evler',
        subtitle: 'Yosunlu Saz ve Sedir Çatılı Kütük Evler',
        description:
          'Meydanın etrafına dairesel biçimde dizilen dik çatılı kütük evler, yosunlu saz ve koyu sedir kiremitleriyle yukarıdan bakıldığında çam ormanıyla doğal biçimde bütünleşir.',
        imageUrl: CAMLIYUVA_DETAIL_IMG,
        detailU: 0.34,
        detailV: 0.43,
        detailRadius: 88,
        highlights: [
          { label: 'Konutlar', value: '420+ Ahşap Hane ve Loca' },
          { label: 'Çatılar', value: 'Yosunlu Saz · Sedir Kiremit' },
          { label: 'Süsleme', value: 'Çapraz Oymalı Çatı Kirişi' },
          { label: 'Atölyeler', value: 'Dericilik · Marangoz · Yay' },
        ],
        details: [
          'Evlerin taş temelleri orman nemine karşı kütük duvarları kuru tutar.',
          'Çatı uçlarındaki çapraz ahşap kirişler kasabanın kendine özgü klan mimarisini yansıtır.',
          'Kıvrımlı toprak patikalar tüm evleri doğrudan ana kapı ve ocak meydanına bağlar.',
        ],
      },
      {
        id: 'walls',
        name: 'Güneybatı Kapısı ve Çit',
        shortLabel: 'Kapı',
        subtitle: 'Oymalı Ahşap Giriş · Dere Taşı Temelli Çit',
        description:
          'Kasabanın etrafını saran dere taşı temelli sivri kütük çit, güneybatıdaki orman yoluna açılan kızıl-sarı flamalı oymalı ahşap kemer kapısıyla kasabayı ormanın tehlikelerinden korur.',
        imageUrl: CAMLIYUVA_DETAIL_IMG,
        detailU: 0.24,
        detailV: 0.72,
        detailRadius: 86,
        highlights: [
          { label: 'Giriş', value: 'Güneybatı Orman Kapısı' },
          { label: 'Çevre', value: 'Dere Taşı · Sivri Kütük Çit' },
          { label: 'Flamalar', value: 'Kızıl ve Hardal Klan Sancağı' },
          { label: 'Bağlantı', value: 'Güneybatı Orman Yolu' },
        ],
        details: [
          'Güneybatıdan gelen doğal orman patikası doğrudan bu ahşap kapı kemerinden içeri girer.',
          'Kapı yanındaki iki küçük kulede gece gündüz nöbetçi klan muhafızları bekler.',
          'Yük arabaları ve yaya yolcular kapıdan geçerek doğrudan Ocak Meydanı’na ulaşır.',
        ],
      },
      {
        id: 'infirmary',
        name: 'Morwen Ana\'nın Ot Evi',
        shortLabel: 'Ot Evi',
        subtitle: 'Doğu Çiti Dibi · Klan Şifacısının Kulübesi',
        description:
          'Yosun çatılı, içi kurutulmuş ot demetleriyle dolu eski bir kulübe. Morwen Ana burada hasta bakar, rüya yorumlar, kara kışlarda klanlara merhem dağıtır. Kapının üstünde her klanın bir tüyü ya da kemiği asılıdır.',
        imageUrl: CAMLIYUVA_DETAIL_IMG,
        detailU: 0.83,
        detailV: 0.41,
        detailRadius: 70,
        highlights: [
          { label: 'Şifacı', value: 'Morwen Ana' },
          { label: 'Ürün', value: 'Dağ Otu Merhemleri' },
          { label: 'Hizmet', value: 'Şifa, Rüya Yorumu' },
          { label: 'Konum', value: 'Doğu Çiti Dibi' },
        ],
        details: [
          'Yeşilkoru özleri pahalı olduğu için kasabanın çoğu Morwen Ana\'nın merhemine güvenir.',
          'Klanlar arası kan davaları çoğu zaman bu kulübenin ocağı başında çözülür.',
          'Kapının üstündeki tüyler arasında bir vaşak püskülü de var; kimin olduğunu kimse sormaz.',
        ],
      },
      {
        id: 'tannery',
        name: 'Tabakhane ve Kürk Ambarı',
        shortLabel: 'Tabakhane',
        subtitle: 'Güneydoğu Çiti · Post, Deri ve Kürk Atölyesi',
        description:
          'Çitin güneydoğusundaki uzun, yosun çatılı ambar. Avcıların getirdiği postlar burada tabaklanır, kürkler sayılıp mühürlenir ve Yeşilkoru ile Altınova\'ya giden balyalar hazırlanır. Kokusu rüzgâra göre bütün kasabaya yayılır.',
        imageUrl: CAMLIYUVA_DETAIL_IMG,
        detailU: 0.73,
        detailV: 0.66,
        detailRadius: 75,
        highlights: [
          { label: 'Usta', value: 'Ilka Geyikgöz' },
          { label: 'Ürün', value: 'Deri, Kürk, Post' },
          { label: 'Mühür', value: 'Klan Av Mühürleri' },
          { label: 'Konum', value: 'Güneydoğu Çiti' },
        ],
        details: [
          'Yasal her kürkte avlayan klanın mührü bulunur; mühürsüz kürk kaçak sayılır.',
          'Kış başında kürk fiyatı ikiye katlanır.',
          'Ambarın arka kapısı dereye açılır; geceleri oradan balya taşındığı fısıldanır.',
        ],
      },
      {
        id: 'hunters',
        name: 'Avcılar Locası',
        shortLabel: 'Loca',
        subtitle: 'Güney Çiti · Av Yasaları ve Av Payları',
        description:
          'Güney çitine yaslanan yosun çatılı kütük salon. Av mevsimleri, yasak vadiler ve her klanın av payı burada konuşulur. Duvarlarda Kara Kış\'ta avlanan geyiklerin boynuzları asılıdır.',
        imageUrl: CAMLIYUVA_DETAIL_IMG,
        detailU: 0.46,
        detailV: 0.76,
        detailRadius: 70,
        highlights: [
          { label: 'Loca Başı', value: 'Haskel Kurtpençe' },
          { label: 'Kural', value: 'Av Yasaları' },
          { label: 'Pay', value: 'Dört Klanın Av Payları' },
          { label: 'Konum', value: 'Güney Çiti' },
        ],
        details: [
          'Yasak vadilerin haritası locanın duvarında asılıdır; her yıl yeniden çizilir.',
          'Genç avcılar ilk avlarını burada anlatır ve bir boynuz çentiği kazanır.',
          'Vaşakkulak avcıları son yıllarda locaya pek uğramıyor.',
        ],
      },
    ],
  },
  {
    id: 'goblin-ini',
    name: 'Goblin İni',
    race: 'Goblin Mağarası',
    type: 'Mağara Yuvası ve Yayılım Noktası',
    population: 540,
    populationUnit: 'Goblin',
    hexes: GOBLIN_INI_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: GOBLIN_INI_PATCH_IMG,
      x: 756,
      y: 298,
      width: 240,
      height: 240,
      featherEdges: {
        left: true,
        right: true,
        top: true,
        bottom: true,
      },
    },
    detailView: {
      imageUrl: GOBLIN_INI_DETAIL_IMG,
      nightImageUrl: GOBLIN_INI_DETAIL_NIGHT_IMG,
      width: 1376,
      height: 768,
    },
    hitArea: {
      cx: 882,
      cy: 418,
      rx: 56,
      ry: 48,
    },
    populationBreakdown: [
      { group: 'Toplayıcı ve Yağmacı Goblinler', count: 220 },
      { group: 'Mağara Kazıcıları ve Aletçiler', count: 135 },
      { group: 'Kazık ve Sapanlı Nöbetçiler', count: 115 },
      { group: 'Yavrular ve Zayıf Goblinler', count: 55 },
      { group: 'İri Elebaşları ve Kavgacılar', count: 15 },
    ],
    landmarks: [
      {
        id: 'overview',
        name: 'Goblin İni',
        shortLabel: 'Genel',
        subtitle: 'Goblin Mağarası · Yayılım Noktası · ~540 Goblin',
        description:
          'Kuzey dağlarının dik kayalık geçidinde oyulmuş derin bir mağara ve önündeki dağınık kamp alanından oluşan Goblin İni, yüzlerce goblinin barındığı ve tüm çevre bölgeye yayıldığı ana yuvadır. Yarım akıllı ve düzensiz olan bu goblinler; yamalı derme çatma çadırlar kurar, çaldıkları hurda demir, taş ve kemiklerle kaba aletler yapıp kullanırlar.',
        imageUrl: GOBLIN_INI_DETAIL_IMG,
        detailU: 0.5,
        detailV: 0.5,
        detailRadius: 72,
        highlights: [
          { label: 'Tahmini Sayı', value: '540 Goblin' },
          { label: 'Zeka ve Düzen', value: 'Yarım Akıllı · Dağınık' },
          { label: 'Barınak', value: 'Mağara · Derme Çatma Çadır' },
          { label: 'Vadi Tehlikesi', value: '1–2 Saatte Saldırı Riski' },
        ],
        details: [
          'Yüzlerce goblinin gündüzleri saklandığı derin mağara oyuğu, geceleri Goblin Vadisi’ne dağılan grupların başlangıç noktasıdır.',
          'Goblin Vadisi boyunca goblinlerle karşılaşma olasılığı çok yüksektir; vadi içinde yürüyen yolcular 1–2 saat içinde saldırıya uğrayabilir.',
          'Düzenli yapı inşa edemedikleri için yamalı post ve yırtık çuvallardan eğri çadırlar, kaba kazık çitler ve sallanan kuleler kurarlar.',
          'Buzulgeçit Deresi boyunca uzanan çamurlu patikalardan çevre ormanlara, kervan yollarına ve tarlalara sızarlar.',
        ],
      },
      {
        id: 'manor',
        name: 'Ana Mağara Ağzı',
        shortLabel: 'Mağara',
        subtitle: 'Derin Kaya Oyuğu · Yüzlerce Goblinin Barınağı',
        description:
          'Kalın ve eğri çam kütükleriyle kabaca desteklenmiş karanlık mağara girişi, yüzlerce goblinin barındığı nemli yeraltı kovuklarına açılır. Gün ışığından kaçan kalabalık sürüler mağara derinliklerinde uyur, kavga eder ve çaldıkları yiyecekleri istifler.',
        imageUrl: GOBLIN_INI_DETAIL_IMG,
        detailU: 0.465,
        detailV: 0.435,
        detailRadius: 90,
        highlights: [
          { label: 'Giriş', value: 'Kütük Destekli Kaya Ağzı' },
          { label: 'Kapasite', value: 'Yüzlerce Goblinlik Kovuk' },
          { label: 'İç Yapı', value: 'Dar ve Düzensiz Tüneller' },
          { label: 'Tehlike', value: 'Yüksek · Pusu Riski' },
        ],
        details: [
          'Kirişler ölçüsüz biçimde yontulmuş ve kalın halatlarla gelişigüzel bağlanmıştır.',
          'Mağaranın serin ve karanlık iç odaları tüm sürünün ana sığınağıdır.',
          'İri ve kavgacı goblin elebaşları girişe yakın kuru kovukları zorla elinde tutar.',
        ],
      },
      {
        id: 'streets',
        name: 'Derme Çatma Çadırlar',
        shortLabel: 'Çadırlar',
        subtitle: 'Kayalık Teraslar · Yamalı Post ve Bez Barınaklar',
        description:
          'Mağara içine sığmayan veya sürü içi kavgalarla dışarı itilen goblinler, kayalık teraslar boyunca yamalı hayvan derileri, yırtık çuval bezleri ve eğri sırıklarla kurulmuş derme çatma çadırlarda barınır.',
        imageUrl: GOBLIN_INI_DETAIL_IMG,
        detailU: 0.31,
        detailV: 0.39,
        detailRadius: 92,
        highlights: [
          { label: 'Malzeme', value: 'Yamalı Post · Yırtık Bez' },
          { label: 'İşçilik', value: 'Eğri Sırık · Kaba Düğüm' },
          { label: 'Yerleşim', value: 'Kaya Terasları ve Avlu' },
          { label: 'Dayanıklılık', value: 'Rüzgarda Kolay Yıkılır' },
        ],
        details: [
          'Her çadır farklı boyda bez ve deri parçalarının kabaca birbirine bağlanmasıyla tutturulmuştur.',
          'Çoğu çadırın önünde küçük çalı çırpı ateşleri ve kemik artıkları bulunur.',
          'Yarım akıllı yapıları yüzünden rüzgarlı havalarda yıkılan çadırları söküp yeniden rastgele dikerler.',
        ],
      },
      {
        id: 'tavern',
        name: 'Kamp Ateşleri ve Ocaklar',
        shortLabel: 'Ateşler',
        subtitle: 'Merkez Açıklık · Dumanlı Ateşler ve Gürültülü Toplanma',
        description:
          'Mağara önündeki ezilmiş toprak açıklıkta taş çemberler içine yakılan dumanlı kamp ateşleri, sürülerin çevresinde toplanıp şişte av kızarttığı ve ganimet yüzünden sık sık birbirine girdiği merkez alandır.',
        imageUrl: GOBLIN_INI_DETAIL_IMG,
        detailU: 0.535,
        detailV: 0.65,
        detailRadius: 86,
        highlights: [
          { label: 'Ocaklar', value: 'Çoklu Dumanlı Kamp Ateşi' },
          { label: 'Beslenme', value: 'Av Eti · Çalıntı Erzak' },
          { label: 'Düzen', value: 'Gürültülü ve Kavgacı' },
          { label: 'Konum', value: 'Mağara Önü Açıklığı' },
        ],
        details: [
          'Akşam saatlerinde vadiden yükselen isli duman mağaranın yerini uzak tepelerden bile belli eder.',
          'Çevre köylerden veya sahipsiz yüklerden aşırılan sandıklar ateş kenarlarına rastgele atılır.',
          'Baskın öncesinde küçük goblin grupları burada bağrışarak bir araya toplanır.',
        ],
      },
      {
        id: 'market',
        name: 'Kaba Alet ve Hurda Yığınları',
        shortLabel: 'Aletler',
        subtitle: 'Hurda Köşesi · Paslı Demir, Kemik Kazma ve Kırık Arabalar',
        description:
          'Demir dövmeyi bilmeyen yarım akıllı goblinler, buldukları veya çaldıkları kırık el arabalarını, paslı bıçakları, taş parçalarını ve hayvan kemiklerini iple sopalara bağlayarak kendilerince kaba kazma, balta ve mızraklar üretir.',
        imageUrl: GOBLIN_INI_DETAIL_IMG,
        detailU: 0.635,
        detailV: 0.74,
        detailRadius: 86,
        highlights: [
          { label: 'Aletler', value: 'Kemik Kazma · Taş Çekiç' },
          { label: 'Silahlar', value: 'Eğri Demir · Sivri Sopa' },
          { label: 'Kaynak', value: 'Çalıntı Hurda ve Enkaz' },
          { label: 'Kalite', value: 'Kaba · Çabuk Kırılan' },
        ],
        details: [
          'Kırık tekerlekler, çivili tahtalar ve paslı tencereler çadır direği veya kalkan olarak kullanılır.',
          'Basit kesici aletleri, sapanları ve ahşap tuzakları taklit ederek kaba biçimde kullanabilirler.',
          'Çoğu alet çabuk dağıldığı için yeni hurda toplamak üzere sürekli çevreye yayılırlar.',
        ],
      },
      {
        id: 'walls',
        name: 'Yayılım Patikaları ve Kazıklar',
        shortLabel: 'Yayılım',
        subtitle: 'Bölgeye Çıkış Hattı · Eğri Kazık Çitler ve Gözcü Kuleleri',
        description:
          'Kampın etrafı gelişigüzel çakılmış sivri kazık çitler ve sallanan ahşap gözcü kuleleriyle çevrilidir. Dere kıyısı ve orman içine uzanan çamurlu izler, goblinlerin küçük gruplar halinde tüm bölgeye yayıldığı çıkış patikalarıdır.',
        imageUrl: GOBLIN_INI_DETAIL_IMG,
        detailU: 0.16,
        detailV: 0.72,
        detailRadius: 94,
        highlights: [
          { label: 'Yayılım', value: 'Vadi · Orman · Kıyı Patikası' },
          { label: 'Savunma', value: 'Eğri Sivri Kazık Çitler' },
          { label: 'Gözcüler', value: '3 Sallanan Ahşap Kule' },
          { label: 'Hareket', value: 'Küçük Sızma Grupları' },
        ],
        details: [
          'Batı ve doğu yamaçlarındaki çamurlu patikalar goblin sürülerinin vadi boyunca dağıldığı ana rotalardır.',
          'Kayaların üstüne kurulu çarpık gözcü kulelerinde dikkati çabuk dağılan sapanlı nöbetçiler bekler.',
          'Altınova’ya inen dağ geçidi ve çevre ormanlar bu noktadan yayılan goblinler yüzünden sık sık tehlike altındadır.',
        ],
      },
    ],
  },
  {
    id: 'basakbuku',
    name: 'Başakbükü',
    race: 'İnsan Köyü',
    type: 'Tarım ve Değirmen Köyü',
    zoneType: 'village',
    population: 220,
    hexes: BASAKBUKU_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: BASAKBUKU_PATCH_IMG,
      x: 147,
      y: 62,
      width: 240,
      height: 240,
      featherEdges: {
        left: true,
        right: true,
        top: true,
        bottom: true,
      },
    },
    detailView: {
      imageUrl: BASAKBUKU_DETAIL_IMG,
      nightImageUrl: BASAKBUKU_DETAIL_NIGHT_IMG,
      width: 1376,
      height: 768,
    },
    hitArea: {
      cx: 268,
      cy: 185,
      rx: 64,
      ry: 50,
    },
    populationBreakdown: [
      { group: 'Çiftçiler ve Tarla Aileleri', count: 125 },
      { group: 'Hayvancılar ve Mandıracılar', count: 32 },
      { group: 'Değirmenci ve Ambar Görevlileri', count: 28 },
      { group: 'Hancı, Arabacılar ve Zanaatkarlar', count: 20 },
      { group: 'Muhtar ve Köy Bekçileri', count: 15 },
    ],
    economy: {
      signatureResource: 'Buzulbükü Su Değirmeni · Kuzey Ovası Buğday Unu',
      services: {
        innAndGuild: {
          hasInn: true,
          title: 'Başak Ocağı Hanı',
          scale: 'Küçük Köy Hanı · Köy İlan Panosu',
          detail:
            'Köy yolunun ortasındaki küçük taş ocaklı han arabacılara sıcak aş ve yatak sağlar; kapısındaki ahşap pano ise hasat yardımı, tahıl nakliyesi ve tarla koruma gibi küçük lonca işlerini toplar.',
        },
        blacksmith: {
          hasBlacksmith: false,
          title: 'Demir İşleri Altınova’dan Sağlanır',
          status: 'Köyde Büyük Demirhane Yok',
          detail:
            'Saban demiri, orak, araba tekeri çemberi ve nal onarımı için Altınova demircileri kullanılır.',
        },
      },
      warmSeason: {
        summary:
          'Önce kendi yıllık ekmeğini ve hayvan yemini ayırır; geniş kuzey ovalarından ve su değirmeninden elde ettiği bol tahıl ile un fazlasını Söğütçay’a ve Altınova’ya satar.',
        produces: [
          'Su değirmeninde öğütülmüş taze buğday unu, arpa ve yulaf',
          'Kuru saman, bostan sebzeleri ve taze mandıra ürünleri',
        ],
        needs: [
          'Altınova’dan kaya tuzu (peynir ve hayvan yalama tuzu) ile demir/alet tamiratı',
          'Söğütçay’dan değirmen çarkı kanatları ve ahır onarımı için kereste',
        ],
      },
      winterSeason: {
        summary:
          'Buzulbükü Irmağı soğuyup su çarkı yavaşlayınca üretim durmaz; ev içi zanaate, mandıracılığa ve hayvan bakımına kayar. Stoklanan undan düzenli sevkiyat sürerken yakacak odun Söğütçay’dan karşılanır.',
        produces: [
          'Kışlık peynir, tereyağı, yün eğirme ve çuval dokuma işçiliği',
          'Sonbaharda stoklanmış undan Altınova’ya dengeli küçük sevkiyatlar',
          'Tarla mevsimi dışında Altınova tuz madenine mevsimlik iş gücü',
        ],
        needs: [
          'Söğütçay’dan yakacak odun ve tütsülenmiş ırmak balığı (açık ova soğuğuna karşı)',
          'Altınova’dan kandil yağı, tuz ve kuzey sınırına devriye desteği',
        ],
      },
      tradeRoutes: [
        {
          partner: 'Söğütçay (Güney Komşu Köy)',
          route: 'Kuzey Köy Yolu',
          exports: 'Buğday unu, arpa, tahıl ve hayvan yemi',
          imports: 'Yapı kerestesi, kışlık yakacak odun ve tütsülenmiş ırmak balığı',
        },
        {
          partner: 'Altınova (Ana Şehir)',
          route: 'Kuzey Köy Yolu → Söğütçay → Irmak Köyü Yolu',
          exports: 'Artı buğday/un stoğu, mandıra ürünleri ve kışın mevsimlik maden işçiliği',
          imports: 'Kaya tuzu, saban/orak demir tamiratı, kandil yağı ve kışlık kumaş',
        },
      ],
    },
    landmarks: [
      {
        id: 'overview',
        name: 'Başakbükü Köyü',
        shortLabel: 'Genel',
        subtitle: 'İnsan Köyü · Tarım ve Değirmen Köyü · 220 Nüfus',
        description:
          'Buzulbükü Irmağı’nın geniş güney kıvrımında kurulu Başakbükü, 220 nüfuslu sursuz bir tarım ve değirmen köyüdür. Önce kendi yıllık ekmeğini ve yemini ayırır, kalan bol buğday ve un fazlasını Söğütçay ile Altınova’ya gönderir; küçük köy hanı aynı zamanda yerel lonca işlerinin toplandığı sıcak duraktır.',
        imageUrl: BASAKBUKU_DETAIL_IMG,
        detailU: 0.5,
        detailV: 0.5,
        detailRadius: 70,
        highlights: [
          { label: 'Nüfus', value: '220' },
          { label: 'Ana Üretim', value: 'Un · Buğday · Mandıra' },
          { label: 'Han / Lonca', value: 'Başak Ocağı · Küçük Pano' },
          { label: 'Demir İşleri', value: 'Altınova Demircilerinden' },
        ],
        details: [
          'Buzulbükü Irmağı kıyısındaki su değirmeni tüm kuzey ovasının tahılını una çevirir.',
          'Açık ovada kurulu olduğu için kışın yakacak odun ve tütsülü balığını Söğütçay ile dengeli takasla karşılar.',
          'Doğu dağ geçidindeki Goblin İni’ne karşı köy bekçileri ve Altınova devriyeleri kuzey sınırını gözetler.',
        ],
      },
      {
        id: 'manor',
        name: 'Buzulbükü Su Değirmeni',
        shortLabel: 'Değirmen',
        subtitle: 'Irmak Kıvrımı · Ahşap Çark ve Küçük İskele',
        description:
          'Buzulbükü Irmağı’nın akıntısına kurulu ahşap su değirmeni ve kısa iskelesi köyün kalbidir. İlkbahardan sonbahar sonuna dek durmadan dönerek hem köyün hem de Altınova’nın un ihtiyacını öğütür.',
        imageUrl: BASAKBUKU_DETAIL_IMG,
        detailU: 0.562,
        detailV: 0.398,
        detailRadius: 76,
        highlights: [
          { label: 'Güç Kaynağı', value: 'Buzulbükü Irmağı Akıntısı' },
          { label: 'Çalışma', value: 'İlkbahar – Sonbahar Tam Güç' },
          { label: 'Kış Durumu', value: 'Buzlanınca Bakıma Alınır' },
          { label: 'Bakım', value: 'Söğütçay Kerestesiyle Onarım' },
        ],
        details: [
          'Sonbahar hasadında çuvallar değirmen kapısında sıra olur; tüm kış stoğu don başlamadan öğütülür.',
          'Su çarkının yıpranan kanatları Söğütçay’dan gelen sağlam çam kerestesiyle yenilenir.',
          'İskele kenarı aynı zamanda sulama ve su taşkını gözetleme noktasıdır.',
        ],
      },
      {
        id: 'tavern',
        name: 'Başak Ocağı Hanı',
        shortLabel: 'Han · Lonca',
        subtitle: 'Köy Yolu Ortası · Küçük Köy Hanı ve İlan Panosu',
        description:
          'Köyün kavisli toprak yolunun tam ortasında dumanı tüten Başak Ocağı, küçük köy ölçeğinde samimi bir handır. Söğütçay ve Altınova’dan gelen arabacıları ağırlar, girişindeki ahşap pano ise yerel lonca işlerini toplar.',
        imageUrl: BASAKBUKU_DETAIL_IMG,
        detailU: 0.517,
        detailV: 0.495,
        detailRadius: 72,
        highlights: [
          { label: 'Ölçek', value: 'Küçük Köy Hanı · 4 Oda' },
          { label: 'Lonca Rolü', value: 'Nakliye · Hasat · Koruma İlanı' },
          { label: 'Mutfak', value: 'Taze Ekmek · Tahıl Çorbası' },
          { label: 'Konum', value: 'Merkez Köy Yolu' },
        ],
        details: [
          'Akşamları çiftçiler, değirmenci ve arabacılar ocak başında yol ve hava durumunu konuşur.',
          'Doğu tarlalarına yaklaşan yabani sürüler veya goblin izleri için küçük gözcü işleri bu panoya asılır.',
          'Muhtar ile değirmenci ailesi Altınova’ya gidecek un vergisi ve sevkiyat defterini burada tutar.',
        ],
      },
      {
        id: 'market',
        name: 'Tahıl Ambarı ve Bostanlar',
        shortLabel: 'Ambar',
        subtitle: 'Güney Kenar · Kuru Ambar, Saman Yığınları ve Bahçeler',
        description:
          'Köyün güneyindeki kalın kalaslı tahıl ambarı, altın rengi saman yığınları ve çitli sebze bostanları Başakbükü’nün yıl boyu kendi kendine yetmesini sağlayan temel güvencedir.',
        imageUrl: BASAKBUKU_DETAIL_IMG,
        detailU: 0.575,
        detailV: 0.558,
        detailRadius: 78,
        highlights: [
          { label: 'Öncelik', value: 'Önce Köyün Yıllık Stoğu' },
          { label: 'Artı Ürün', value: 'Altınova ve Söğütçay’a Satış' },
          { label: 'Kış Zanaati', value: 'Çuval Dokuma · Mandıra' },
          { label: 'Bahçeler', value: 'Çitli Sebze ve Kök Bostanları' },
        ],
        details: [
          'Her hasatta önce köyün kışlık ekmeklik unu ve ahır yemi ayrılır, yalnızca artı üretim dışarı verilir.',
          'Altınova’dan gelen kaya tuzuyla kışlık peynir ve tereyağı burada hazırlanıp saklanır.',
          'Söğütçay’dan gelen yakacak odun arabaları yüklerini ambar avlusuna indirir.',
        ],
      },
      {
        id: 'streets',
        name: 'Çiftçi Evleri ve Köy Yolu',
        shortLabel: 'Evler',
        subtitle: 'Saz ve Ahşap Çatılı 12 Hane · Kavisli Toprak Yol',
        description:
          'Irmak kıvrımına paralel uzanan açık toprak yolun iki yanına dizilmiş saz ve ahşap çatılı mütevazı çiftçi evleri, hayvan ağılları ve küçük avlulardan oluşur.',
        imageUrl: BASAKBUKU_DETAIL_IMG,
        detailU: 0.425,
        detailV: 0.51,
        detailRadius: 78,
        highlights: [
          { label: 'Mimari', value: 'Saz Çatı · Ahşap Karkas' },
          { label: 'Kış İşleri', value: 'Yün Eğirme · Ahır Bakımı' },
          { label: 'Alet Bakımı', value: 'Altınova Demircilerine Gider' },
          { label: 'Ulaşım', value: 'Söğütçay Tek Araba Hattı' },
        ],
        details: [
          'Köyde büyük demirhane olmadığı için kırılan orak ve saban demirleri arabayla Altınova’ya gönderilir.',
          'Kış aylarında ev içlerinde yün eğrilir, çuval dokunur ve bahar ekimi için tohum ayıklanır.',
          'Bazı köy gençleri kışın Altınova’nın donmayan kaya tuzu madeninde çalışarak ailelerine ek gelir getirir.',
        ],
      },
      {
        id: 'walls',
        name: 'Kuzey Buğday Ovaları',
        shortLabel: 'Ovalar',
        subtitle: 'Sursuz Açık Sınır · Altınova’nın Tahıl Kuşağı',
        description:
          'Köyü çepeçevre saran geniş buğday, arpa ve sebze tarlaları bölgenin en verimli açık ovasıdır. Sur bulunmadığından köy, açık görüş alanı ve Altınova ile Söğütçay’la kurduğu dayanışmaya güvenir.',
        imageUrl: BASAKBUKU_DETAIL_IMG,
        detailU: 0.3,
        detailV: 0.62,
        detailRadius: 86,
        highlights: [
          { label: 'Tarım', value: 'Buğday · Arpa · Sebze' },
          { label: 'İklim', value: 'Açık Ova · Sert Kuzey Rüzgârı' },
          { label: 'Savunma', value: 'Sursuz · Köy Bekçileri' },
          { label: 'Güney Bağlantı', value: 'Kuzey Köy Yolu' },
        ],
        details: [
          'Kuzeyden esen sert kış rüzgârı yüzünden yakacak odun stoğu sonbahardan Söğütçay’dan tamamlanır.',
          'Güneybatıdan çıkan Kuzey Köy Yolu, ahşap dere köprüsünden geçerek Söğütçay’a bağlanır.',
          'Hasat sonunda düzenlenen sade şenlikte değirmenin ilk yeni unu köyce paylaşılır.',
        ],
      },
      {
        id: 'grove',
        name: 'Meşe Korusu ve Arılıklar',
        shortLabel: 'Koru',
        subtitle: 'Doğu Kenarı · Arı Kovanları ve Odunluk',
        description:
          'Köyün doğusundaki meşe korusunun kenarı. Ağaç diplerine dizilmiş kovanlarda köyün balı yapılır, kışlık odun buradan kesilir. Koru ormana karıştığı yerde goblin izlerine en sık burada rastlanır.',
        imageUrl: BASAKBUKU_DETAIL_IMG,
        detailU: 0.79,
        detailV: 0.63,
        detailRadius: 75,
        highlights: [
          { label: 'Arıcı', value: 'Nell Bramble' },
          { label: 'Ürün', value: 'Bal, Balmumu, Meşe Odunu' },
          { label: 'Kovan', value: '~40 Kovan' },
          { label: 'Konum', value: 'Doğu Kenarı' },
        ],
        details: [
          'Başakbükü balı Altınova pazarında köyün tahılından sonra en çok aranan maldır.',
          'Korunun derinlerine çocukların girmesi yasaktır.',
          'Sonbaharda meşe palamudu toplamak için bütün köy buraya iner.',
        ],
      },
    ],
  },
  {
    id: 'sogutcay',
    name: 'Söğütçay',
    race: 'İnsan Köyü',
    type: 'Irmak İskelesi ve Orman Köyü',
    zoneType: 'village',
    population: 180,
    hexes: SOGUTCAY_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: SOGUTCAY_PATCH_IMG,
      x: 13,
      y: 326,
      width: 240,
      height: 240,
      featherEdges: {
        left: true,
        right: true,
        top: true,
        bottom: true,
      },
    },
    detailView: {
      imageUrl: SOGUTCAY_DETAIL_IMG,
      nightImageUrl: SOGUTCAY_DETAIL_NIGHT_IMG,
      width: 1376,
      height: 768,
    },
    hitArea: {
      cx: 132,
      cy: 446,
      rx: 64,
      ry: 50,
    },
    populationBreakdown: [
      { group: 'Ormancılar ve Keresteciler', count: 62 },
      { group: 'Balıkçılar ve İskele Tayfası', count: 48 },
      { group: 'Tütsücü, Marangoz ve Aileler', count: 38 },
      { group: 'Hancı, Arabacılar ve Köprü Bakımı', count: 18 },
      { group: 'Orman Gözcüleri ve Köy İhtiyarları', count: 14 },
    ],
    economy: {
      signatureResource: 'Tütsülenmiş Irmak Balığı · Kış Kesimi Kereste ve Maden Direği',
      services: {
        innAndGuild: {
          hasInn: true,
          title: 'Söğüt İskelesi Hanı',
          scale: 'Küçük Irmak Hanı · Köy Lonca Noktası',
          detail:
            'İskele ile köy yolunun birleştiği noktadaki sıcak dumanlı kütük han arabacılar için mola yeridir; aynı zamanda tomruk sevkiyatı, köprü bakımı ve doğu orman gözcülüğü işlerinin verildiği lonca noktasıdır.',
        },
        blacksmith: {
          hasBlacksmith: false,
          title: 'Demir İşleri Altınova’dan Sağlanır',
          status: 'Köyde Büyük Demirhane Yok',
          detail:
            'Balta, testere bıçağı, kanca ve sandal demirleri Altınova demircilerinden temin edilir ve bilettirilir.',
        },
      },
      warmSeason: {
        summary:
          'Kendi gıdasını ırmak balığı ve küçük bostanlardan karşılar; üç sandalla avlanan fazla balığı Altınova’nın kaya tuzuyla tütsüleyip satar ve doğu çam korusundan yapı kerestesi keser.',
        produces: [
          'Altınova tuzuyla tuzlanmış ve tütsülenmiş ırmak balığı',
          'Yapı kerestesi, değirmen kalasları ve köprü bakım ahşabı',
        ],
        needs: [
          'Başakbükü’nden ekmeklik buğday unu ve arpa (ekilebilir alan sınırlı)',
          'Altınova’dan kaya tuzu, balık ağı/halat, zift ve balta/testere bakımı',
        ],
      },
      winterSeason: {
        summary:
          'Irmak kıyıları buzlanıp balıkçılık geri çekilince üretim tamamen kış kesimi yakacak odun, dayanıklı kereste ve Altınova tuz madeni için kalın çam direklerine kayar.',
        produces: [
          'Kış kesimi sağlam yapı kerestesi ve yakacak odun (Başakbükü ve Altınova’ya)',
          'Altınova kaya tuzu madeni galerileri için kalın çam destek direkleri',
          'Sonbahardan hazırlanmış tütsülenmiş balık stoğu',
        ],
        needs: [
          'Başakbükü ambarından kuru tahıl, un ve yulaf',
          'Altınova’dan kalın yün giysiler, yağlı çizme, kandil yağı ve gözcü ok/mızrak desteği',
        ],
      },
      tradeRoutes: [
        {
          partner: 'Altınova (Güney Ana Şehir)',
          route: 'Irmak Köyü Yolu',
          exports:
            'Tütsülenmiş balık, yapı kerestesi, kışlık yakacak odun ve tuz madeni çam direkleri',
          imports:
            'Kaya tuzu, balta/testere, ağ, halat, zift ve kalın kışlık giysi',
        },
        {
          partner: 'Başakbükü (Kuzey Komşu Köy)',
          route: 'Kuzey Köy Yolu ve Dere Köprüsü',
          exports: 'Yakacak odun, değirmen kerestesi ve tütsülenmiş ırmak balığı',
          imports: 'Buğday unu, arpa, tahıl ve saman',
        },
      ],
    },
    landmarks: [
      {
        id: 'overview',
        name: 'Söğütçay Köyü',
        shortLabel: 'Genel',
        subtitle: 'İnsan Köyü · Irmak İskelesi ve Orman Köyü · 180 Nüfus',
        description:
          'Buzulbükü Irmağı ile sık çam korusunun arasına yaslanan Söğütçay, 180 nüfuslu dayanıklı bir balıkçı ve ormancı köyüdür. Başakbükü ile Altınova arasındaki doğal köprü geçişidir; yazın tütsülenmiş balık ve kereste, kışın ise yakacak odun ve Altınova tuz madeni için kalın çam direkleri üretir.',
        imageUrl: SOGUTCAY_DETAIL_IMG,
        detailU: 0.5,
        detailV: 0.5,
        detailRadius: 70,
        highlights: [
          { label: 'Nüfus', value: '180' },
          { label: 'Ana Üretim', value: 'Tütsülü Balık · Kereste · Direk' },
          { label: 'Han / Lonca', value: 'Söğüt İskelesi Hanı' },
          { label: 'Demir İşleri', value: 'Altınova Demircilerinden' },
        ],
        details: [
          'İskelesindeki üç balıkçı sandalı sıcak aylarda ırmaktan bol balık çıkarır; kışın üretim odun ve maden direğine kayar.',
          'Doğu çam korusunun sınırı Goblin İni’nden gelebilecek sızmalara karşı kuzey hattının erken gözcü noktasıdır.',
          'Yol kavşağındaki küçük köy hanı arabacıları ağırlar ve yerel lonca işlerini düzenler.',
        ],
      },
      {
        id: 'market',
        name: 'Balıkçı İskelesi ve Tütsühane',
        shortLabel: 'İskele',
        subtitle: 'Batı Irmak Kıyısı · 3 Sandal, Ağ Rafları ve Tütsü Kulübesi',
        description:
          'Buzulbükü Irmağı’na uzanan ahşap balıkçı iskelesinde köyün üç sandalı yan yana bağlı durur. Hemen kıyısındaki kurutma rafları ve küçük tütsühanede avlanan balıklar Altınova’nın kaya tuzuyla işlenir.',
        imageUrl: SOGUTCAY_DETAIL_IMG,
        detailU: 0.285,
        detailV: 0.64,
        detailRadius: 88,
        highlights: [
          { label: 'Filo', value: '3 Ahşap Irmak Sandalı' },
          { label: 'İşleme', value: 'Altınova Tuzuyla Tütsüleme' },
          { label: 'Kış Durumu', value: 'Sandallar Karaya Çekilir' },
          { label: 'Bakım', value: 'Altınova’dan Zift ve Halat' },
        ],
        details: [
          'Altınova’nın dağ tuzu sayesinde balıklar bozulmadan uzun süre saklanır ve kış takasında büyük değer taşır.',
          'Sonbahar sonunda sandallar buzlanmadan korunmak için kıyıya çekilip ziftlenir.',
          'İskele çevresinde ağ onarımı ve küçük kayık tamiri köy marangozlarınca yapılır.',
        ],
      },
      {
        id: 'tavern',
        name: 'Söğüt İskelesi Hanı',
        shortLabel: 'Han · Lonca',
        subtitle: 'Köy Kavşağı · Küçük Irmak Hanı ve Lonca Noktası',
        description:
          'Taş bacasından gün boyu odun dumanı yükselen koyu ahşap ırmak hanı, Başakbükü ile Altınova arasındaki arabacıların soluklandığı duraktır. Aynı zamanda tomruk nakliyesi, köprü tamiri ve orman gözcülüğü işlerinin verildiği köy lonca merkezidir.',
        imageUrl: SOGUTCAY_DETAIL_IMG,
        detailU: 0.568,
        detailV: 0.515,
        detailRadius: 82,
        highlights: [
          { label: 'Ölçek', value: 'Küçük Köy Hanı · 3 Oda' },
          { label: 'Lonca Rolü', value: 'Tomruk · Köprü · Gözcü İşleri' },
          { label: 'Mutfak', value: 'Tütsü Balık · Sıcak Çorba' },
          { label: 'Konum', value: 'Ana Yol Kavşağı' },
        ],
        details: [
          'İki köy ve Altınova arasındaki atlı arabalar yük kontrolü ve dinlenme için han önünde durur.',
          'Doğu çam korusunda görülen goblin izleri ve acil köprü onarımları hanın lonca defterine işlenir.',
          'Kış akşamlarında ormancılar ve balıkçılar burada ısınıp takas hesaplarını görür.',
        ],
      },
      {
        id: 'manor',
        name: 'Tomruk ve Maden Direği Deposu',
        shortLabel: 'Tomruk',
        subtitle: 'Güney Çıkışı · Kış Kesimi Çam Tomrukları ve Odun İstifi',
        description:
          'Çam korusunun hemen bitişiğindeki güney çıkışta düzenli istiflenen kalın çam tomrukları, yakacak odunlar ve Altınova tuz madeninin yeraltı galerilerini destekleyen dayanıklı maden direkleri bekletilir.',
        imageUrl: SOGUTCAY_DETAIL_IMG,
        detailU: 0.715,
        detailV: 0.775,
        detailRadius: 90,
        highlights: [
          { label: 'Kış Üretimi', value: 'Maden Direği · Yakacak Odun' },
          { label: 'Alıcılar', value: 'Altınova Madeni · Başakbükü' },
          { label: 'Avantaj', value: 'Donmuş Zeminde Kolay Taşıma' },
          { label: 'Aletler', value: 'Altınova Demircisi Baltaları' },
        ],
        details: [
          'Kışın kesilen çam ağacı daha sert ve dayanıklı olduğu için Altınova tuz madeni direkleri özellikle kışın hazırlanır.',
          'Açık ovadaki Başakbükü’nün kışlık yakacak odun ihtiyacını düzenli arabalarla karşılar.',
          'Köyde büyük demirhane olmadığından körlenen balta ve testereler Altınova’ya gönderilir.',
        ],
      },
      {
        id: 'walls',
        name: 'Kuzey Dere Köprüsü',
        shortLabel: 'Köprü',
        subtitle: 'Kuzey Çıkışı · Başakbükü Bağlantı Geçidi',
        description:
          'Köyün kuzey sınırından kıvrılarak Buzulbükü Irmağı’na katılan yan dereyi aşan sağlam ahşap kalas köprü, Başakbükü’nün un arabalarının Söğütçay ve Altınova’ya ulaşmasını sağlayan hayati geçittir.',
        imageUrl: SOGUTCAY_DETAIL_IMG,
        detailU: 0.658,
        detailV: 0.088,
        detailRadius: 82,
        highlights: [
          { label: 'Bağlantı', value: 'Başakbükü – Söğütçay Hattı' },
          { label: 'Yapı', value: 'Kalın Çam Kalas Köprü' },
          { label: 'Bakım', value: 'Söğütçay Marangozları' },
          { label: 'Kış Görevi', value: 'Kar Temizliği ve Açık Tutma' },
        ],
        details: [
          'Kış aylarında köprünün ve yolun kardan açık tutulması iki köyün birbirine bağını canlı tutar.',
          'İlkbahar kar erimesinde yükselen dere sularına karşı köprü ayakları her yıl güçlendirilir.',
          'Köprü başı kuzeyden gelen tüm yük arabalarının ilk karşılandığı noktadır.',
        ],
      },
      {
        id: 'streets',
        name: 'Irmak Evleri ve Doğu Orman Hattı',
        shortLabel: 'Evler',
        subtitle: 'Yosun Çatılı Kütük Evler · Erken Uyarı Orman Sınırı',
        description:
          'Nemli ırmak havasına dayanıklı koyu kütüklerden yapılmış, yosunlu ahşap kiremit çatılı dokuz hane, çitli küçük bostanlar ve doğudaki sık çam ormanı kenarı boyunca uzanan gözcü hattıdır.',
        imageUrl: SOGUTCAY_DETAIL_IMG,
        detailU: 0.422,
        detailV: 0.345,
        detailRadius: 88,
        highlights: [
          { label: 'Mimari', value: 'Koyu Kütük · Yosunlu Kiremit' },
          { label: 'Gözcülük', value: 'Doğu Orman · Goblin İni Hattı' },
          { label: 'Bostanlar', value: 'Küçük Ev Bahçeleri' },
          { label: 'Kış İhtiyacı', value: 'Başakbükü Unu · Yün Giysi' },
        ],
        details: [
          'Köyün hemen doğusundaki sık çam ormanı Goblin İni vadisine uzandığından ormancılar aynı zamanda erken uyarı gözcüsüdür.',
          'Kışın soğuk ve nemli vadi havasında Altınova’dan alınan kalın yün giysiler ve yağlı çizmeler büyük önem taşır.',
          'Küçük çitli bahçeler yazın ev sofrasını destekler, temel ekmeklik tahıl ise kuzeydeki Başakbükü’nden gelir.',
        ],
      },
      {
        id: 'grove',
        name: 'Doğu Çamlığı ve Yaşlı Çamlar',
        shortLabel: 'Çamlık',
        subtitle: 'Doğu Orman Hattı · Elf Sınırına Uzanan Koru',
        description:
          'Köyün doğusunda başlayan sık çamlık, birkaç saat ötede elflerin koru sınırına kadar uzanır. Tomrukların çoğu buradan kesilir. Derinlerdeki yaşlı çamlara dokunulmaz; ihtiyarlar onların elflerin sayılmasından çekinir.',
        imageUrl: SOGUTCAY_DETAIL_IMG,
        detailU: 0.86,
        detailV: 0.33,
        detailRadius: 80,
        highlights: [
          { label: 'Gözcü', value: 'Lark Thistle' },
          { label: 'Ürün', value: 'Çam Tomruğu, Reçine' },
          { label: 'Sınır', value: 'Elf Korusu (~3 saat)' },
          { label: 'Konum', value: 'Doğu Orman Hattı' },
        ],
        details: [
          'Orman gözcüleri her sabah çamlığın kenarındaki izleri okur.',
          'Yaşlı çamların gövdesinde elf işaretleri olduğu söylenir.',
          'Sonbahar gecelerinde çamlığın derinlerinden ateş ışığı görüldüğü olur.',
        ],
      },
    ],
  },
];

const DOGU_KERVAN_YOLU_HEX_LIST: [number, number][] = [
  [6, 29],
  [6, 30],
  [4, 31], [5, 31],
  [2, 32], [3, 32], [4, 32],
  [0, 33], [1, 33],
];

const CAMLIYUVA_PATIKASI_HEX_LIST: [number, number][] = [
  [7, 30], [8, 30],
  [8, 31], [9, 31], [10, 31], [11, 31],
  [12, 32],
  [12, 33], [13, 33],
  [14, 34], [15, 34],
  [15, 35],
  [16, 36],
  [15, 37],
  [15, 38],
];

const CAMLIYUVA_GOL_YOLU_HEX_LIST: [number, number][] = [
  [15, 39],
  [16, 38], [17, 38], [18, 38],
  [18, 37],
  [19, 36], [20, 36],
  [20, 35],
  [21, 34],
  [21, 33], [22, 33],
  [23, 32], [24, 32],
  [24, 31], [25, 31], [26, 31], [27, 31], [28, 31],
  [28, 30], [29, 30], [30, 30], [31, 30], [32, 30],
  [33, 30], [34, 30], [35, 30], [36, 30], [37, 30], [38, 30],
];

const IC_GOL_SANDAL_HATTI_HEX_LIST: [number, number][] = [
  [39, 30], [40, 30],
  [40, 29], [41, 29],
  [42, 28], [43, 28],
  [43, 27], [44, 27],
  [45, 26], [46, 26],
  [46, 25], [47, 25],
  [47, 24], [48, 24], [49, 24],
  [49, 23],
];

const BASAKBUKU_SOGUTCAY_YOLU_HEX_LIST: [number, number][] = [
  [5, 6],
  [5, 7],
  [6, 8],
  [5, 9],
  [5, 10],
  [4, 11],
  [4, 12],
];

const SOGUTCAY_ALTINOVA_YOLU_HEX_LIST: [number, number][] = [
  [2, 15],
  [3, 16],
  [3, 17], [4, 17],
  [5, 18], [6, 18],
  [6, 19],
  [7, 20],
  [7, 21],
];

const BASAKBUKU_TARLALARI_HEX_LIST: [number, number][] = [
  [9, 4], [10, 4],
  [9, 5],
  [9, 6], [10, 6],
  [6, 7], [7, 7], [8, 7],
  [7, 8],
  [6, 9], [7, 9],
  [6, 10], [7, 10], [8, 10], [9, 10],
  [5, 11], [6, 11], [7, 11], [8, 11], [9, 11],
  [5, 12], [6, 12], [7, 12], [8, 12],
];

const IRMAKBUKU_TARLALARI_HEX_LIST: [number, number][] = [
  [4, 6],
  [4, 7],
  [3, 8], [4, 8], [5, 8],
  [2, 9], [3, 9], [4, 9],
  [2, 10], [3, 10], [4, 10],
  [1, 11], [2, 11], [3, 11],
  [3, 12],
];

const ALTINOVA_KUZEY_TARLALARI_HEX_LIST: [number, number][] = [
  [1, 16], [2, 16],
  [0, 17], [1, 17], [2, 17],
  [0, 18], [1, 18], [2, 18], [3, 18], [4, 18],
  [1, 19], [2, 19], [3, 19], [4, 19], [5, 19],
  [3, 20], [4, 20], [5, 20], [6, 20],
  [4, 21], [5, 21], [6, 21],
];

const BUZULBUKU_IRMAGI_HEX_LIST: [number, number][] = [
  [11, 0],
  [11, 1],
  [10, 2], [11, 2],
  [6, 3], [8, 3], [9, 3], [10, 3],
  [6, 4], [7, 4], [8, 4],
  [3, 5], [4, 5], [5, 5],
  [3, 6],
  [2, 7], [3, 7],
  [1, 8], [2, 8],
  [1, 9],
  [1, 10],
  [0, 11],
  [1, 12], [2, 12],
  [1, 13],
  [0, 14], [1, 14], [2, 14],
  [0, 15], [1, 15],
];

const ALTINCAY_HEX_LIST: [number, number][] = [
  [23, 23],
  [22, 24], [23, 24],
  [20, 25], [21, 25], [22, 25],
  [18, 26], [19, 26], [20, 26],
  [11, 27], [12, 27], [13, 27], [14, 27], [15, 27], [16, 27], [17, 27], [18, 27],
  [8, 28], [9, 28], [10, 28], [11, 28],
  [7, 29], [8, 29],
];

const BUZULGECIT_DERESI_HEX_LIST: [number, number][] = [
  [33, 10],
  [32, 11], [33, 11],
  [31, 12], [32, 12],
  [29, 13], [30, 13], [31, 13],
  [24, 14], [25, 14], [26, 14], [27, 14], [28, 14], [29, 14],
  [24, 15],
  [23, 16], [24, 16],
  [22, 17], [23, 17],
  [22, 18],
  [22, 19],
  [23, 20],
  [23, 21], [24, 21],
  [23, 22], [24, 22],
];

const ZUMRUT_VADI_DERESI_HEX_LIST: [number, number][] = [
  [41, 15],
  [42, 16],
  [42, 17],
  [43, 18], [44, 18],
  [44, 19],
  [44, 20],
  [44, 21],
];

const YESILKORU_DERESI_HEX_LIST: [number, number][] = [
  [49, 15],
  [48, 16], [49, 16],
  [48, 17],
  [47, 18], [48, 18],
  [47, 19],
  [46, 20], [47, 20],
  [46, 21],
];

const GUNEY_ORMAN_IRMAGI_HEX_LIST: [number, number][] = [
  [37, 32],
  [36, 33], [37, 33],
  [35, 34], [36, 34],
  [35, 35],
  [35, 36],
  [34, 37], [35, 37],
  [33, 38], [34, 38],
  [32, 39], [33, 39],
  [32, 40], [33, 40],
  [33, 41], [34, 41], [35, 41],
  [35, 42],
  [35, 43],
  [36, 44],
  [36, 45],
  [36, 46],
];

const CAMLIYUVA_DERESI_HEX_LIST: [number, number][] = [
  [10, 41],
  [6, 42], [7, 42], [8, 42], [9, 42], [10, 42],
  [6, 43],
  [5, 44], [6, 44],
  [5, 45],
  [4, 46], [5, 46],
];

const GOBLIN_VADISI_HEX_LIST: [number, number][] = [
  [28, 9], [29, 9], [30, 9], [31, 9], [32, 9], [33, 9],
  [24, 10], [27, 10], [28, 10], [29, 10], [30, 10], [31, 10], [32, 10], [34, 10],
  [23, 11], [24, 11], [25, 11], [26, 11], [27, 11], [28, 11], [29, 11], [30, 11], [31, 11], [34, 11],
  [19, 12], [20, 12], [21, 12], [24, 12], [25, 12], [26, 12], [27, 12], [28, 12], [29, 12], [30, 12], [33, 12], [34, 12],
  [18, 13], [19, 13], [20, 13], [21, 13], [24, 13], [25, 13], [26, 13], [27, 13], [28, 13], [32, 13],
  [19, 14], [20, 14], [21, 14], [22, 14], [23, 14], [30, 14], [31, 14], [32, 14],
  [18, 15], [19, 15], [20, 15], [21, 15], [22, 15], [25, 15], [26, 15], [27, 15], [28, 15], [29, 15],
  [19, 16], [20, 16], [21, 16], [22, 16], [25, 16],
  [19, 17], [20, 17], [21, 17], [24, 17], [25, 17],
  [20, 18], [21, 18], [23, 18], [24, 18], [25, 18], [26, 18],
  [20, 19], [21, 19],
  [22, 20],
  [22, 21],
];

export const NAMED_REGIONS: NamedMapRegion[] = [
  {
    id: 'dogu-kervan-yolu',
    name: 'Doğu Kervan Yolu',
    subtitle: 'Bölge Dışı Gidiş-Geliş Ticaret Yolu',
    kind: 'road',
    hexes: DOGU_KERVAN_YOLU_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: DOGU_KERVAN_YOLU_PATCH_IMG,
      x: 0,
      y: 840,
      width: 360,
      height: 360,
      featherEdges: {
        left: false,
        right: true,
        top: true,
        bottom: true,
      },
    },
    labelAnchor: {
      x: 118,
      y: 1002,
    },
  },
  {
    id: 'camliyuva-patikasi',
    name: 'Çamlıyuva Patikası',
    subtitle: 'Altınova – Çamlıyuva Orman Yolu',
    kind: 'road',
    hexes: CAMLIYUVA_PATIKASI_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: CAMLIYUVA_PATIKASI_PATCH_IMG,
      x: 185,
      y: 882,
      width: 480,
      height: 480,
      featherShape: 'corridor',
      corridorRadius: 0.058,
      corridorPath: [
        [0.09, 0.228],
        [0.17, 0.228],
        [0.24, 0.235],
        [0.295, 0.292],
        [0.37, 0.305],
        [0.45, 0.295],
        [0.52, 0.305],
        [0.57, 0.365],
        [0.61, 0.425],
        [0.685, 0.44],
        [0.73, 0.495],
        [0.80, 0.515],
        [0.848, 0.575],
        [0.872, 0.64],
        [0.84, 0.708],
        [0.79, 0.768],
      ],
    },
    labelAnchor: {
      x: 425,
      y: 988,
    },
  },
  {
    id: 'camliyuva-gol-yolu',
    name: 'Göl Ticaret Yolu',
    subtitle: 'Çamlıyuva – İç Göl İskelesi Orman Yolu',
    kind: 'road',
    hexes: CAMLIYUVA_GOL_YOLU_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: CAMLIYUVA_GOL_YOLU_WEST_PATCH_IMG,
      x: 530,
      y: 920,
      width: 520,
      height: 520,
      featherShape: 'corridor',
      corridorRadius: 0.045,
      corridorPath: [
        [0.106, 0.723],
        [0.162, 0.700],
        [0.235, 0.681],
        [0.308, 0.642],
        [0.388, 0.592],
        [0.458, 0.527],
        [0.512, 0.446],
        [0.573, 0.373],
        [0.642, 0.323],
        [0.727, 0.263],
        [0.819, 0.215],
        [0.892, 0.200],
        [0.950, 0.200],
      ],
    },
    extraPatches: [
      {
        imageUrl: CAMLIYUVA_GOL_YOLU_EAST_PATCH_IMG,
        x: 990,
        y: 740,
        width: 540,
        height: 540,
        featherShape: 'corridor',
        corridorRadius: 0.056,
        corridorPath: [
          [0.033, 0.519],
          [0.104, 0.519],
          [0.189, 0.485],
          [0.278, 0.452],
          [0.374, 0.459],
          [0.489, 0.470],
          [0.607, 0.489],
          [0.711, 0.478],
          [0.789, 0.485],
          [0.837, 0.448],
          [0.878, 0.459],
          [0.922, 0.485],
          [0.937, 0.489],
        ],
      },
    ],
    labelAnchor: {
      x: 1120,
      y: 942,
    },
  },
  {
    id: 'ic-gol-sandal-hatti',
    name: 'İç Göl Sandal Hattı',
    subtitle: 'Göl İskelesi – Yeşilkoru Ticaret Geçidi',
    kind: 'road',
    hexes: IC_GOL_SANDAL_HATTI_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 1680,
      y: 830,
    },
  },
  {
    id: 'basakbuku-sogutcay-yolu',
    name: 'Kuzey Köy Yolu',
    subtitle: 'Başakbükü – Söğütçay Köy Patikası',
    kind: 'road',
    hexes: BASAKBUKU_SOGUTCAY_YOLU_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: BASAKBUKU_SOGUTCAY_ROAD_PATCH_IMG,
      x: 30,
      y: 140,
      width: 320,
      height: 320,
      featherShape: 'corridor',
      corridorRadius: 0.055,
      corridorPath: [
        [0.591, 0.181],
        [0.54, 0.193],
        [0.533, 0.242],
        [0.562, 0.303],
        [0.583, 0.368],
        [0.575, 0.455],
        [0.545, 0.525],
        [0.49, 0.611],
        [0.45, 0.68],
        [0.41, 0.751],
        [0.375, 0.827],
        [0.366, 0.866],
      ],
    },
    labelAnchor: {
      x: 188,
      y: 162,
    },
  },
  {
    id: 'sogutcay-altinova-yolu',
    name: 'Irmak Köyü Yolu',
    subtitle: 'Söğütçay – Altınova Patikası',
    kind: 'road',
    hexes: SOGUTCAY_ALTINOVA_YOLU_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: SOGUTCAY_ALTINOVA_ROAD_PATCH_IMG,
      x: 15,
      y: 415,
      width: 360,
      height: 360,
      featherShape: 'corridor',
      corridorRadius: 0.052,
      corridorPath: [
        [0.289, 0.181],
        [0.251, 0.22],
        [0.254, 0.27],
        [0.293, 0.344],
        [0.342, 0.397],
        [0.419, 0.414],
        [0.479, 0.461],
        [0.53, 0.492],
        [0.597, 0.524],
        [0.644, 0.592],
        [0.681, 0.653],
        [0.721, 0.728],
        [0.731, 0.777],
        [0.697, 0.814],
      ],
    },
    labelAnchor: {
      x: 205,
      y: 528,
    },
  },
  {
    id: 'basakbuku-tarlalari',
    name: 'Başakbükü Tarlaları',
    subtitle: 'Buğday, Arpa, Lavanta ve Sebze Tarlaları',
    kind: 'farmland',
    hexes: BASAKBUKU_TARLALARI_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: KUZEY_OVASI_TARLALAR_PATCH_IMG,
      x: 10,
      y: 55,
      width: 420,
      height: 420,
      featherEdges: {
        left: true,
        right: true,
        top: true,
        bottom: true,
      },
    },
    labelAnchor: {
      x: 348,
      y: 104,
    },
  },
  {
    id: 'irmakbuku-tarlalari',
    name: 'Irmakbükü Tarlaları',
    subtitle: 'Nehir Kıyısı Buğday ve Sebze Tarlaları',
    kind: 'farmland',
    hexes: IRMAKBUKU_TARLALARI_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 112,
      y: 186,
    },
  },
  {
    id: 'altinova-kuzey-tarlalari',
    name: 'Altınova Kuzey Tarlaları',
    subtitle: 'Buğday, Bağ ve Sürülmüş Toprak Tarlaları',
    kind: 'farmland',
    hexes: ALTINOVA_KUZEY_TARLALARI_HEX_LIST.map(([col, row]) => ({ col, row })),
    patch: {
      imageUrl: ALTINOVA_KUZEY_TARLALAR_PATCH_IMG,
      x: 0,
      y: 445,
      width: 340,
      height: 340,
      featherEdges: {
        left: false,
        right: true,
        top: true,
        bottom: true,
      },
    },
    labelAnchor: {
      x: 132,
      y: 500,
    },
  },
  {
    id: 'buzulbuku-irmagi',
    name: 'Buzulbükü Irmağı',
    subtitle: 'Başakbükü & Söğütçay · Buzul Kaynaklı Sulama, Değirmen ve Balıkçılık Irmağı',
    kind: 'river',
    hexes: BUZULBUKU_IRMAGI_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 135,
      y: 198,
    },
  },
  {
    id: 'altincay',
    name: 'Altınçay',
    subtitle: 'Altınova Kıyısı · Şehir Suyu, Kervan Geçidi ve Ova Akarsuyu',
    kind: 'river',
    hexes: ALTINCAY_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 595,
      y: 842,
    },
  },
  {
    id: 'buzulgecit-deresi',
    name: 'Buzulgeçit Deresi',
    subtitle: 'Goblin İni Vadisi · Kar Erimesi, Kayalık Geçit ve Tehlikeli Dağ Çayı',
    kind: 'river',
    hexes: BUZULGECIT_DERESI_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 1085,
      y: 356,
    },
  },
  {
    id: 'zumrut-vadi-deresi',
    name: 'Zümrüt Vadi Deresi',
    subtitle: 'İç Göl Kuzeyi · Orman İçi Tatlı Su ve Göl Besleyici Dere',
    kind: 'river',
    hexes: ZUMRUT_VADI_DERESI_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 1620,
      y: 468,
    },
  },
  {
    id: 'yesilkoru-deresi',
    name: 'Yeşilkoru Deresi',
    subtitle: 'Yeşilkoru Batı Korusu · Elf Ormanı ve İç Göl Kaynak Çayı',
    kind: 'river',
    hexes: YESILKORU_DERESI_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 1860,
      y: 468,
    },
  },
  {
    id: 'guney-orman-irmagi',
    name: 'Güney Orman Irmağı',
    subtitle: 'İç Göl Güneyi · Sık Orman ve Karlı Dağ Eteği Akarsuyu',
    kind: 'river',
    hexes: GUNEY_ORMAN_IRMAGI_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 1365,
      y: 1028,
    },
  },
  {
    id: 'camliyuva-deresi',
    name: 'Çamlıyuva Deresi',
    subtitle: 'Çamlıyuva Güneybatısı · Çam Ormanı, Avcı İzleri ve Soğuk Dağ Deresi',
    kind: 'river',
    hexes: CAMLIYUVA_DERESI_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 268,
      y: 1344,
    },
  },
  {
    id: 'goblin-vadisi',
    name: 'Goblin Vadisi',
    subtitle: 'Çok Yüksek Tehlike · Yürüyenler 1–2 Saatte Goblin Saldırısına Uğrayabilir',
    kind: 'lair',
    hexes: GOBLIN_VADISI_HEX_LIST.map(([col, row]) => ({ col, row })),
    labelAnchor: {
      x: 1095,
      y: 263,
    },
  },
];
