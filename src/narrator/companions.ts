import type { SettlementId } from '../economySimulation';
import type { LandmarkId } from '../worldData';

/**
 * Yoldaşlar: oyuncuyla birlikte yol alabilecek, kendi kişiliği, amacı, korkuları ve sırları olan kişiler.
 *
 * Elle yazılmış altı gezgin burada. Yerleşimlerin sakinleri de yeterince güven kazanılınca
 * partiye katılabilir; onların yoldaş kaydı `party.ts` içinde mizaçlarından türetilir.
 *
 * Sırlar, gizli istekler ve romantik eğilimler oyuncuya gösterilmez. Anlatıcıya da ancak
 * oyuncu öğrendikçe (güven arttıkça) açılır; kişilik ise "nasıl davrandığı" olarak verilir.
 */

/** Kişilik eksenleri: -2 (hiç) … +2 (çok) */
export type Axis = 'cesaret' | 'merhamet' | 'hirs' | 'durustluk' | 'sosyallik' | 'sadakat';
export const AXES: Axis[] = ['cesaret', 'merhamet', 'hirs', 'durustluk', 'sosyallik', 'sadakat'];

/**
 * Oyuncunun bir turdaki davranışı (anlatıcı "davranis" alanında bildirir).
 * Her yoldaş bunlara kendi değerlerine göre tepki verir.
 */
export type Deed =
  | 'yardim'
  | 'comertlik'
  | 'acgozluluk'
  | 'acimasizlik'
  | 'masuma_zarar'
  | 'yalan'
  | 'hirsizlik'
  | 'cesaret'
  | 'korkaklik'
  | 'kanun_cignemek'
  | 'merhamet'
  | 'zorbalik'
  | 'soz_bozmak'
  | 'soz_tutmak'
  | 'kibarlik'
  | 'kabalik';

export const DEED_IDS: Deed[] = [
  'yardim',
  'comertlik',
  'acgozluluk',
  'acimasizlik',
  'masuma_zarar',
  'yalan',
  'hirsizlik',
  'cesaret',
  'korkaklik',
  'kanun_cignemek',
  'merhamet',
  'zorbalik',
  'soz_bozmak',
  'soz_tutmak',
  'kibarlik',
  'kabalik',
];

export const DEED_LABEL: Record<Deed, string> = {
  yardim: 'karşılıksız yardım',
  comertlik: 'cömertlik',
  acgozluluk: 'açgözlülük',
  acimasizlik: 'acımasızlık',
  masuma_zarar: 'masuma zarar vermek',
  yalan: 'yalan söylemek',
  hirsizlik: 'hırsızlık',
  cesaret: 'cesaret',
  korkaklik: 'korkaklık',
  kanun_cignemek: 'kanunu çiğnemek',
  merhamet: 'düşmana merhamet',
  zorbalik: 'zorbalık, tehdit',
  soz_bozmak: 'sözünü bozmak',
  soz_tutmak: 'sözünü tutmak',
  kibarlik: 'kibarlık',
  kabalik: 'kabalık',
};

/** Bir kişinin gördüğü davranış, cümle içinde ("Oyuncunun sözünü tuttuğunu gördü") */
export const DEED_SEEN: Record<Deed, string> = {
  yardim: 'karşılıksız yardım ettiğini',
  comertlik: 'cömert davrandığını',
  acgozluluk: 'açgözlülük ettiğini',
  acimasizlik: 'acımasızca davrandığını',
  masuma_zarar: 'masum birine zarar verdiğini',
  yalan: 'yalan söylediğini',
  hirsizlik: 'hırsızlık yaptığını',
  cesaret: 'cesurca davrandığını',
  korkaklik: 'korkakça davrandığını',
  kanun_cignemek: 'kanunu çiğnediğini',
  merhamet: 'düşmanına merhamet ettiğini',
  zorbalik: 'zorbalık edip tehdit savurduğunu',
  soz_bozmak: 'sözünü bozduğunu',
  soz_tutmak: 'sözünü tuttuğunu',
  kibarlik: 'kibar davrandığını',
  kabalik: 'kaba davrandığını',
};

/** Korkular: motor bunları bağlamdan anlar (gece ormanı, kurt sürüsü, büyük şehir…) */
export type FearKey = 'karanlik' | 'kurt' | 'goblin' | 'su' | 'kalabalik' | 'ates' | 'hastalik' | 'yalnizlik' | 'muhafiz' | 'yukseklik';

export const FEAR_LABEL: Record<FearKey, string> = {
  karanlik: 'karanlık, gece ormanı',
  kurt: 'kurtlar',
  goblin: 'goblinler',
  su: 'derin su, boğulmak',
  kalabalik: 'kalabalık, tanınmak',
  ates: 'ateş, yangın',
  hastalik: 'salgın ve hastalık',
  yalnizlik: 'yalnız bırakılmak',
  muhafiz: 'muhafızlar, zindan',
  yukseklik: 'yükseklik, uçurum',
};

export type RomancePace = 'yavaş' | 'orta' | 'hızlı';

export interface RomanceProfile {
  /** Romantik bir ilişkiye açık mı (yetişkin, bağlı değil, istiyor) */
  open: boolean;
  /** Kimden hoşlanır */
  likes: 'erkek' | 'kadın' | 'ikisi';
  pace: RomancePace;
  /** Gözünde değeri artıran şeyler (rol notu) */
  drawnTo: string;
  /** Soğutan şeyler (rol notu) */
  putOffBy: string;
  /** Sevgilisi başkasıyla flört ederse kıskanır mı (false: özgür ruhlu) */
  jealous: boolean;
}

export interface SecretSeed {
  /** Bu sır kaç güvende açılır (0–100) */
  trust: number;
  text: string;
}

/** Kişisel görevin bir basamağı: koşullar tutunca motor olayı başlatır. */
export interface QuestStep {
  /** En az güven */
  trust: number;
  /** Yalnızca bu yerleşimdeyken */
  sid?: SettlementId;
  /** Yalnızca bu bağlamda */
  ctx?: PartyContext[];
  /** Oyuncu yardım sözü vermiş olmalı ("yoldas" konu "gorev") */
  needsPromise?: boolean;
  /** Anlatıcıya giden olay notu */
  note: string;
  /** Oyuncunun öğrendiği yeni bilgi (yoldaş kartında görünür) */
  learn?: string;
  /** Son basamak: amaç tamamlanır */
  final?: boolean;
  /** Bu basamakta bir zar: başarıysa `win`, değilse `lose` notu da eklenir */
  check?: { ability: 'guc' | 'ceviklik' | 'zeka' | 'sezgi' | 'karizma'; dc: number; win: string; lose: string };
  /** Bu basamakta bir düşman çıkar */
  foe?: { label: string; name: string; count: number; hp: number; ac: number; atk: number; dmg: [number, number]; talkDc: number | null };
}

export type PartyContext = 'sehir' | 'yol' | 'orman' | 'kamp' | 'dovus_sonrasi';

export interface CompanionSeed {
  id: string;
  name: string;
  race: 'insan' | 'elf' | 'hayvan-kin';
  female: boolean;
  age: number;
  /** Halkın gördüğü uğraşı */
  occupation: string;
  look: string;
  /** Anlatıcı için görünen mizaç sözcükleri */
  traits: string[];
  axes: Record<Axis, number>;
  /** Oyuncunun davranışlarına tepki: -3 (nefret eder) … +3 (çok sever) */
  values: Partial<Record<Deed, number>>;
  fears: FearKey[];
  /** Dışarıdan görülen amaç ipucu */
  goalHint: string;
  /** Gerçek amaç (güven 25 ile açılır) */
  goal: string;
  secrets: SecretSeed[];
  romance: RomanceProfile;
  /** Dövüş */
  hp: number;
  ac: number;
  atk: number;
  dmg: [number, number];
  role: string;
  /** Nerede bulunur: bir yerleşim mekânı ya da yol (yerleşim yakınında ormanda karşılaşılır) */
  home: { sid: SettlementId; lm: LandmarkId; road?: boolean };
  /** Katılmak için en az güven */
  joinTrust: number;
  /** Katılırken söyleyeceği koşul ya da beklenti (rol notu) */
  joinTerms: string;
  quest: QuestStep[];
  /** Esir: önce sahibinden satın alınmalı (fiyat bakır) */
  bound?: { price: number; owner: string };
  /** Yalnızca +18 modunda dünyada bulunur */
  adultOnly?: boolean;
  /** +18 profili (yoksa kimlikten türetilir) */
  femboy?: boolean;
  libido?: number;
  desires?: string[];
  poly?: 'acik' | 'belki' | 'kapali';
  /** Özgür kalınca (azat ya da kaçış) gideceği yer */
  freeHome?: { sid: SettlementId; lm: LandmarkId };
  /**
   * Sahne kartı: bir yerleşimin halkı ve devriyeleri bu kişiye nasıl davranır, o onlara nasıl.
   * Herkesin gözü önünde olan bir şeydir (sır değil); oyuncu nedenini bilmiyorsa anlatıcı
   * nedeni söyletmez, yalnızca davranışla gösterir.
   */
  standing?: Partial<Record<SettlementId, string>>;
}

export const COMPANION_SEEDS: CompanionSeed[] = [
  {
    id: 'yd_lyra',
    name: 'Lyra Vey',
    race: 'elf',
    female: true,
    age: 143,
    occupation: 'yalnız dolaşan bir elf izci',
    look: 'İnce, uzun boylu; gümüş-kül saçlarını tek örgüyle bağlamış. Sol kulağında yarık bir iz, sırtında eski ama bakımlı bir yay. İnsan gözüyle otuzlarında görünür.',
    traits: ['temkinli', 'az konuşan', 'keskin gözlü', 'kuru bir mizah'],
    axes: { cesaret: 1, merhamet: 1, hirs: -1, durustluk: 2, sosyallik: -1, sadakat: 1 },
    values: { yalan: -3, masuma_zarar: -3, acimasizlik: -2, merhamet: 2, soz_tutmak: 2, soz_bozmak: -3, kibarlik: 1, zorbalik: -2, cesaret: 1, hirsizlik: -1 },
    fears: ['ates', 'kalabalik'],
    goalHint: 'Yeşilkoru\'ya yakın durur ama şehre hiç girmez.',
    goal: 'Yeşilkoru\'dan sürülmesine yol açan suçlamayı temizlemek: kutsal ağaçlardan birinin yanışında suçlu o sayıldı.',
    secrets: [
      { trust: 30, text: 'Yeşilkoru\'dan sürgün edildi; şehre girerse muhafızlar onu tutuklar.' },
      { trust: 50, text: 'Yangın gecesi orada değildi; ama gerçek suçluyu tanıyor ve onu korumak için sustu: küçük kardeşi Faelan.' },
      { trust: 75, text: 'Kardeşinin sırrını taşımaktan yoruldu; birinin ona "bırak artık" demesini bekliyor.' },
    ],
    standing: {
      yesilkoru:
        'Yeşilkoru korucuları ve muhafızları onu tanır: sürgündür, ona soğuk ve düşmanca bakarlar, şehre girerse tutuklanır. O da onlarla aynı safta durmaz, korucu değildir; devriye yaklaşınca geri çekilir, ağaçların arasına karışır ya da uzaktan izler. Sebebini oyuncu öğrenmediyse söyletme, yalnızca gerginliği göster.',
    },
    romance: {
      open: true,
      likes: 'ikisi',
      pace: 'yavaş',
      drawnTo: 'dürüstlük, sabır, doğaya saygı, sessizliği paylaşabilmek',
      putOffBy: 'yalan, gösteriş, aceleyle yakınlaşmaya çalışmak',
      jealous: false,
    },
    hp: 12,
    ac: 14,
    atk: 5,
    dmg: [1, 8],
    role: 'okçu ve izci',
    home: { sid: 'yesilkoru', lm: 'walls', road: true },
    joinTrust: 15,
    joinTerms: 'Yeşilkoru\'nun içine girmeyeceğini, oraya yalnızca gerekirse senin gitmen gerektiğini söyler.',
    quest: [
      { trust: 30, ctx: ['kamp'], note: 'Lyra ateşin başında Yeşilkoru yönüne uzun uzun baktı; sonra kısık bir sesle oradan sürgün edildiğini, şehre giremeyeceğini anlattı.', learn: 'Lyra Yeşilkoru\'dan sürülmüş; şehre giremiyor.' },
      { trust: 50, ctx: ['kamp', 'orman'], note: 'Lyra yanan kutsal ağacı anlatıyor ve bir şey saklıyormuş gibi susuyor. Arşivde, o gecenin muhafız kaydında bir isim olmalı diyor.', learn: 'Yeşilkoru arşivinde yangın gecesine dair bir kayıt var.' },
      {
        trust: 55,
        sid: 'yesilkoru',
        needsPromise: true,
        note: 'Yeşilkoru\'dasın; Lyra seni dışarıda bekliyor. Arşivde yangın gecesinin muhafız kaydını aramaya çalışabilirsin.',
        check: {
          ability: 'zeka',
          dc: 13,
          win: 'Kaydı buldun: o gece kutsal ağacın yanında görülen tek kişi Lyra\'nın kardeşi Faelan. Lyra kardeşini korumak için suçu üstlenmiş.',
          lose: 'Kayıtların arasında bir şey bulamadın; arşivci seni şüpheyle süzüyor. Sonra yeniden deneyebilirsin.',
        },
        learn: 'Yangını Lyra değil, kardeşi Faelan çıkarmış; Lyra onu korumak için sustu.',
      },
      {
        trust: 70,
        ctx: ['kamp', 'orman', 'yol'],
        final: true,
        note: 'Lyra gerçeğin ortaya çıktığını biliyor. Kardeşini ele vermek mi, sırrı taşımaya devam etmek mi? Kararını seninle konuşmak istiyor; ne dersen ona göre yapacak.',
      },
    ],
  },
  {
    id: 'yd_rowan',
    name: 'Rowan Holloway',
    race: 'insan',
    female: false,
    age: 41,
    occupation: 'handa oturan eski bir asker',
    look: 'Geniş omuzlu, kır düşmüş kısa sakallı; yanağından boynuna inen eski bir kesik izi. Paslanmaya yüz tutmuş bir zırh yeleği giyer, kılıcını hep yanında tutar.',
    traits: ['sert', 'sözünün eri', 'içkiye fazla düşkün', 'çocuklara yumuşak'],
    axes: { cesaret: 2, merhamet: 1, hirs: -1, durustluk: 1, sosyallik: 0, sadakat: 2 },
    values: { korkaklik: -3, cesaret: 2, soz_tutmak: 2, soz_bozmak: -3, masuma_zarar: -3, zorbalik: -1, yardim: 1, comertlik: 1, yalan: -1, kanun_cignemek: -1 },
    fears: ['su'],
    goalHint: 'Her akşam aynı masada, tek başına içer; kimseye borçlu kalmamaya özen gösterir.',
    goal: 'Nehir savaşında komutasındaki birliği kaybetti. Ölen yardımcısı Tamsin\'in kızına, Söğütçay\'da yaşayan Ella\'ya, babasının kılıcını ve borcunu ödeyecek parayı götürmek istiyor.',
    secrets: [
      { trust: 30, text: 'Nehir savaşında birliği boğularak öldü; o da sürüklenmiş, zor kurtulmuş. Derin sudan bu yüzden korkar.' },
      { trust: 55, text: 'Geri çekilme emrini o vermemiş: komutanın emrini duymazdan gelip adamlarını nehre sürmüş. Ölümlerden kendini sorumlu tutuyor.' },
    ],
    romance: {
      open: true,
      likes: 'kadın',
      pace: 'yavaş',
      drawnTo: 'cesaret, sadakat, ona içkiyi bıraktırmaya çalışmadan yanında durmak',
      putOffBy: 'korkaklık, sözünü tutmamak, onu acınacak biri gibi görmek',
      jealous: true,
    },
    hp: 18,
    ac: 15,
    atk: 5,
    dmg: [1, 8],
    role: 'ön saf savaşçısı',
    home: { sid: 'altinova', lm: 'tavern' },
    joinTrust: 25,
    joinTerms: 'Bir gün Söğütçay\'a uğramak istediğini, bunu da ondan saklamayacağını söyler.',
    quest: [
      { trust: 30, ctx: ['kamp'], note: 'Rowan ateşin başında eski bir kılıç kabzasını evirip çevirdi; sonra nehir savaşını, birliğinin nasıl boğulduğunu anlattı.', learn: 'Rowan\'ın birliği nehir savaşında boğularak öldü.' },
      { trust: 45, ctx: ['kamp', 'yol'], note: 'Rowan, ölen yardımcısı Tamsin\'in kızı Ella\'nın Söğütçay\'da yaşadığını, ona babasının kılıcını ve 3 altın borcunu götürmek istediğini söylüyor.', learn: 'Rowan, Söğütçay\'daki Ella\'ya babasının kılıcını ve 3 altın götürmek istiyor.' },
      {
        trust: 50,
        sid: 'sogutcay',
        needsPromise: true,
        final: true,
        note: 'Söğütçay\'dasın. Rowan, Ella\'nın evini buldu ama kapıyı çalmaya cesaret edemiyor. Yanında durursan ya da onun yerine konuşursan bu iş biter.',
        check: {
          ability: 'karizma',
          dc: 11,
          win: 'Ella kılıcı aldı ve Rowan\'a sarıldı; babasının onu hep anlattığını söyledi. Rowan yıllardır ilk kez rahat nefes alıyor.',
          lose: 'Ella önce kapıyı yüzlerine kapadı; sonra kılıcı eşikte bırakmalarına izin verdi. Rowan sessiz ama işi yapmış olmanın hafifliği yüzünde.',
        },
      },
    ],
  },
  {
    id: 'yd_sera',
    name: 'Sera Quill',
    race: 'insan',
    female: true,
    age: 27,
    occupation: 'pazarda zar oynatan bir kumarbaz',
    look: 'Kısa, kızıl, dağınık saçlı; burnunda çiller, parmaklarında boyalı yüzükler. Hep bir zarı parmak boğumlarında döndürür, gözü çabuk.',
    traits: ['neşeli', 'çabuk dilli', 'açgözlü', 'gizli bir sadakat'],
    axes: { cesaret: 0, merhamet: 0, hirs: 2, durustluk: -2, sosyallik: 2, sadakat: 1 },
    values: { acgozluluk: 1, hirsizlik: 1, kanun_cignemek: 1, yalan: 0, comertlik: -1, korkaklik: 0, zorbalik: -2, masuma_zarar: -2, kibarlik: 1, kabalik: -1, soz_bozmak: -2, cesaret: 1 },
    fears: ['muhafiz', 'yalnizlik'],
    goalHint: 'Kazandığını hemen bir yere gönderir; bir adamın gölgesi görününce sesi kısılır.',
    goal: 'Küçük kız kardeşi Pell\'i, borcuna karşılık onu yanında çalıştıran tefeci Vossler\'in elinden kurtarmak. Borç 12 altın.',
    secrets: [
      { trust: 25, text: 'Söğütçay\'daki tefeci Vossler\'e 12 altın borcu var; ödeyemezse kardeşi Pell onun yanında çalışmaya devam edecek.' },
      { trust: 50, text: 'Altınova\'da bir kez muhafız kasasından para çaldı; aranıyor olabilir.' },
      { trust: 70, text: 'Hep gülmesinin nedeni kimsenin ona acımamasını istemesi; yalnız kalmaktan korkuyor.' },
    ],
    standing: {
      altinova: 'Altınova muhafızlarından kaçar: muhafız görünce yüzünü gizler, sesini kısar, kalabalığa karışır.',
      sogutcay: 'Söğütçay\'da bazı sert bakışlı adamlar onu tanır ve izler; onlar görününce gerilir, gülüşü donar.',
    },
    romance: {
      open: true,
      likes: 'ikisi',
      pace: 'hızlı',
      drawnTo: 'cesaret, espri, kurallara takılmamak, cömertlik ama acımadan',
      putOffBy: 'vaaz vermek, ona yukarıdan bakmak, kardeşini küçümsemek',
      jealous: false,
    },
    hp: 11,
    ac: 14,
    atk: 4,
    dmg: [1, 6],
    role: 'hançerli kurnaz',
    home: { sid: 'sogutcay', lm: 'market' },
    joinTrust: 15,
    joinTerms: 'Ganimetten adil pay ister; "eşit bölüşürüz, değil mi?" diye sorar.',
    quest: [
      { trust: 25, ctx: ['kamp', 'sehir'], note: 'Sera her paranın bir kısmını ayrı bir keseye koyuyor. Bu kez sormana gerek kalmadan, gülmeye çalışarak tefeci Vossler\'e olan borcunu ve kardeşi Pell\'i anlattı.', learn: 'Sera\'nın kardeşi Pell, Söğütçay\'daki tefeci Vossler\'in yanında borca karşılık çalışıyor; borç 12 altın.' },
      {
        trust: 40,
        sid: 'sogutcay',
        needsPromise: true,
        note: 'Söğütçay\'da Vossler\'in adamları Sera\'yı tanıdı. Üç iri adam yolu kesiyor; "Borç ödenecek ya da kız bizde kalır" diyorlar.',
        foe: { label: 'Vossler\'in üç tahsildarı', name: 'tahsildar', count: 3, hp: 9, ac: 12, atk: 3, dmg: [1, 6], talkDc: 12 },
      },
      {
        trust: 55,
        sid: 'sogutcay',
        final: true,
        note: 'Vossler\'in deposundasın. 12 altını ödeyebilir, pazarlık edebilir ya da Pell\'i gece kaçırmaya çalışabilirsin. Sera ne yaparsan yanında.',
        check: {
          ability: 'karizma',
          dc: 14,
          win: 'Vossler borcu yarıya indirdi ve Pell\'i bıraktı. Sera kardeşine sarılıp ağladı; ilk kez gülmeden.',
          lose: 'Vossler pazarlığa yanaşmadı. Pell hâlâ onun elinde; borcu ödemek ya da başka bir yol bulmak gerekecek.',
        },
      },
    ],
  },
  {
    id: 'yd_torvin',
    name: 'Torvin Ashgrove',
    race: 'hayvan-kin',
    female: false,
    age: 30,
    occupation: 'kurt soylu bir avcı',
    look: 'Uzun boylu, kaslı; kül rengi kurt kulakları ve sırtına inen gür bir saç yelesi. Kollarında kabile dövmeleri, belinde iki av bıçağı. Amber gözleri insanı rahatsız edecek kadar dik bakar.',
    traits: ['içine kapalı', 'onurlu', 'öfkesi derinde', 'hayvanlara saygılı'],
    axes: { cesaret: 2, merhamet: 0, hirs: 0, durustluk: 2, sosyallik: -2, sadakat: 2 },
    values: { yalan: -3, korkaklik: -2, cesaret: 2, acimasizlik: -1, soz_tutmak: 2, soz_bozmak: -3, comertlik: 0, acgozluluk: -2, zorbalik: -1, kabalik: 0, kibarlik: 0 },
    fears: ['yalnizlik', 'ates'],
    goalHint: 'Kabilesi ona soğuk davranıyor; dağlara, ayı izlerine uzun uzun bakar.',
    goal: 'Kardeşini öldüren yaşlı ayı Kara Pençe\'yi avlayıp kabilesi önündeki onurunu geri kazanmak.',
    secrets: [
      { trust: 35, text: 'Kardeşi Kara Pençe\'nin pençesinde öldü; Torvin o gün donup kaldı ve kardeşini kurtaramadı. Kabile onu korkak sayıyor.' },
      { trust: 60, text: 'Yalnız kalmaktan, bir daha birini kaybetmekten korkuyor; o yüzden kimseye yaklaşmıyor.' },
    ],
    standing: {
      camliyuva:
        'Çamlıyuva avcıları ve kabilesi ona soğuk davranır, arkasından fısıldaşır, onu aralarına almaz; o da başını dik tutup az konuşur. Sebebini oyuncu öğrenmediyse söyletme.',
    },
    romance: {
      open: true,
      likes: 'kadın',
      pace: 'yavaş',
      drawnTo: 'dürüstlük, sözünü tutmak, onu olduğu gibi kabul etmek, sessiz güç',
      putOffBy: 'yalan, oyun oynamak, kabilesini küçümsemek',
      jealous: true,
    },
    hp: 20,
    ac: 13,
    atk: 5,
    dmg: [1, 8],
    role: 'iz sürücü ve av savaşçısı',
    home: { sid: 'camliyuva', lm: 'hunters' },
    joinTrust: 30,
    joinTerms: 'Kara Pençe\'yi ararken yanında olursan seninle yürüyeceğini söyler.',
    quest: [
      { trust: 35, ctx: ['kamp', 'orman'], note: 'Torvin bir ağaç gövdesindeki derin pençe izlerine dokunup uzun süre sustu; sonra kardeşini Kara Pençe\'nin öldürdüğünü anlattı.', learn: 'Torvin\'in kardeşi Kara Pençe adlı yaşlı ayının pençesinde öldü.' },
      {
        trust: 50,
        ctx: ['orman'],
        needsPromise: true,
        note: 'Torvin taze bir iz buldu: dev bir ayının pençesi, kırılmış dallar, ağaçlarda kıl. "Yakında" diyor, sesi titriyor.',
        check: {
          ability: 'sezgi',
          dc: 13,
          win: 'İzi birlikte sürüp ayının inine kadar geldiniz. Torvin hazır olduğunda gidebilirsiniz.',
          lose: 'İz bir derede kayboldu. Torvin dişlerini sıkıyor; başka gün yeniden aramak gerekecek.',
        },
        learn: 'Kara Pençe\'nin inine giden iz bulundu.',
      },
      {
        trust: 60,
        ctx: ['orman'],
        final: true,
        note: 'Kara Pençe karşınızda: yaşlı, yaralı ama hâlâ dev bir ayı. Torvin bu kez donup kalmıyor.',
        foe: { label: 'Kara Pençe, yaşlı ve dev bir ayı', name: 'Kara Pençe', count: 1, hp: 40, ac: 12, atk: 6, dmg: [2, 6], talkDc: null },
      },
    ],
  },
  {
    id: 'yd_mirelle',
    name: 'Mirelle Dawnbrook',
    race: 'insan',
    female: true,
    age: 29,
    occupation: 'köy köy dolaşan bir şifacı',
    look: 'Orta boylu, açık kahve saçlarını başörtüsüyle toplamış; ellerinde bitki lekeleri, omzunda şişelerle dolu bir torba. Gülümsemesi yorgun ama içten.',
    traits: ['merhametli', 'inatçı', 'iyimser', 'yorgunluğunu saklar'],
    axes: { cesaret: 0, merhamet: 2, hirs: -2, durustluk: 1, sosyallik: 1, sadakat: 1 },
    values: { masuma_zarar: -3, acimasizlik: -3, merhamet: 3, yardim: 3, comertlik: 2, acgozluluk: -2, zorbalik: -2, yalan: -1, kibarlik: 1, kabalik: -1, hirsizlik: -1 },
    fears: ['hastalik', 'karanlik'],
    goalHint: 'Hasta gördüğü her eve uğrar; tapınak adı geçince konuyu değiştirir.',
    goal: 'Kıtlık ve salgın yıllarında köylere şifa ulaştırmak; bunun için Yeşilkoru elflerinden şifa otlarının yetişme sırrını öğrenmek.',
    secrets: [
      { trust: 30, text: 'Bir tapınağa adak vermişti; bir hastayı kurtarmak için tapınağın yasak ilacını çaldı ve kaçtı.' },
      { trust: 60, text: 'Kurtarmaya çalıştığı hasta yine öldü. O günden beri her ölümü kendi hatası sayıyor.' },
    ],
    romance: {
      open: true,
      likes: 'erkek',
      pace: 'yavaş',
      drawnTo: 'merhamet, sabır, zayıfı korumak, onu güldürebilmek',
      putOffBy: 'gereksiz şiddet, acımasızlık, hastaları hor görmek',
      jealous: true,
    },
    hp: 10,
    ac: 11,
    atk: 2,
    dmg: [1, 4],
    role: 'şifacı',
    home: { sid: 'basakbuku', lm: 'grove' },
    joinTrust: 20,
    joinTerms: 'Yolda hasta ya da yaralı görürse durup bakacağını, buna karışmamanı söyler.',
    quest: [
      { trust: 30, ctx: ['kamp', 'sehir'], note: 'Mirelle torbasındaki şişeleri sayarken durdu; eksik olan şişeyi, tapınaktan nasıl kaçtığını anlattı.', learn: 'Mirelle bir tapınaktan yasak bir ilacı alıp kaçtı.' },
      {
        trust: 45,
        sid: 'yesilkoru',
        needsPromise: true,
        final: true,
        note: 'Yeşilkoru\'dasın. Mirelle, elf şifacılarından birinin şifa otlarının yetişme sırrını öğretmesi için seninle birlikte ricaya gitmek istiyor.',
        check: {
          ability: 'karizma',
          dc: 13,
          win: 'Elf şifacı, Mirelle\'in ellerine bakıp gülümsedi ve sırrı öğretmeyi kabul etti. Mirelle\'in gözleri doldu.',
          lose: 'Elf şifacı kibarca ama kesin bir dille reddetti. Mirelle yıkılmış; ama "bir yolu olmalı" diyor.',
        },
      },
    ],
  },
  {
    id: 'yd_aurek',
    name: 'Aurek Dunmore',
    race: 'insan',
    female: false,
    age: 33,
    occupation: 'kervancıların arasında saklanan, kılık değiştirmiş bir soylu',
    look: 'Uzun, ince yapılı; özenle kesilmiş kara sakal, ucuz bir yolcu pelerininin altında fazla iyi dikilmiş bir yelek. Elleri hiç iş görmemiş gibi pürüzsüz.',
    traits: ['kibirli', 'esprili', 'hırslı', 'gizli bir vicdan'],
    axes: { cesaret: 0, merhamet: -1, hirs: 2, durustluk: -1, sosyallik: 2, sadakat: 0 },
    values: { acgozluluk: 1, comertlik: -1, kibarlik: 2, kabalik: -2, korkaklik: -1, cesaret: 1, yardim: -1, masuma_zarar: -1, yalan: 0, zorbalik: 0, kanun_cignemek: 0, soz_bozmak: -1 },
    fears: ['kalabalik', 'muhafiz'],
    goalHint: 'Altınova\'nın soylu konağına doğru bakarken yüzü kararır; muhafız görünce başını eğer.',
    goal: 'Lord Aldric\'in kardeşi Cedric\'in kendisine kurduğu tuzağı, onu soyup kaçmak zorunda bırakan sahte borç senedini ortaya çıkarmak ve mirasını geri almak.',
    secrets: [
      { trust: 30, text: 'Dunmore ailesinin varisi; Cedric sahte bir borç senediyle ailesinin topraklarını ele geçirdi ve onu kaçak durumuna düşürdü.' },
      { trust: 55, text: 'Cedric\'e karşı elinde bir mektup var; ama onu ortaya çıkarmak kendi eski suçlarını da açığa çıkaracak.' },
      { trust: 75, text: 'Mirasını geri almaktan çok, bir kez de olsa doğru şeyi yapmış biri olmak istiyor.' },
    ],
    standing: {
      altinova:
        'Altınova muhafızlarından ve soylu konağının adamlarından saklanır: muhafız görünce başını eğer, yüzünü çevirir; tanınırsa yakalanabilir. Sebebini oyuncu öğrenmediyse söyletme.',
    },
    romance: {
      open: true,
      likes: 'ikisi',
      pace: 'orta',
      drawnTo: 'zekâ, incelik, ona meydan okumak, onu gülümsetmek',
      putOffBy: 'kabalık, kaba kuvvet gösterisi, ona acımak',
      jealous: true,
    },
    hp: 11,
    ac: 13,
    atk: 4,
    dmg: [1, 8],
    role: 'eskrimci ve diplomat',
    home: { sid: 'altinova', lm: 'caravanyard' },
    joinTrust: 25,
    joinTerms: 'Kim olduğunu sormamanı, en azından şimdilik, ister.',
    quest: [
      { trust: 30, ctx: ['kamp', 'yol'], note: 'Aurek mühürlü bir yüzüğü parmağına takmadan çevirdi; sonunda kim olduğunu, Cedric\'in ona kurduğu tuzağı anlattı.', learn: 'Aurek, Dunmore ailesinin varisi; Cedric onu sahte bir borç senediyle kaçak düşürdü.' },
      {
        trust: 50,
        sid: 'altinova',
        needsPromise: true,
        note: 'Altınova\'dasın. Aurek, Cedric\'in adamlarından birinin handa sarhoş olduğunu duymuş; sahte senedi kimin yazdığını öğrenmek için konuşturmaya gitmek istiyor.',
        check: {
          ability: 'karizma',
          dc: 13,
          win: 'Adam dilini tuttu sanıyordu; senedi Cedric\'in kâtibinin yazdığını ağzından kaçırdı.',
          lose: 'Adam kuşkulandı ve kalkıp gitti; Cedric bundan haberdar olabilir.',
        },
        learn: 'Sahte senedi Cedric\'in kâtibi yazmış.',
      },
      {
        trust: 65,
        sid: 'altinova',
        final: true,
        note: 'Aurek elindeki mektubu Lord Aldric\'e götürmeye karar verdi; ama bu kendi eski suçlarını da açığa çıkaracak. Yanında durmanı, gerekirse onun yerine konuşmanı istiyor.',
        check: {
          ability: 'karizma',
          dc: 15,
          win: 'Lord Aldric mektubu okudu, uzun süre sustu ve kardeşini çağırttı. Aurek\'in adı temizlendi; ama bedelini o da ödeyecek, kabul ediyor.',
          lose: 'Lord Aldric kanıtı yetersiz buldu ve Aurek\'e şehri terk etmesini söyledi. Cedric artık sizi tanıyor.',
        },
      },
    ],
  },
  {
    id: 'yd_nyra',
    name: 'Nyra Fenhollow',
    race: 'hayvan-kin',
    female: true,
    age: 24,
    occupation: 'Zincir Avlusu\'nda satılık bir vaşak soylu esir',
    look: 'İnce ve kaslı; püsküllü vaşak kulakları, bileklerinde zincir izleri, kısa kesilmiş açık kahve saçlar. Gözleri hep kapıyı ve kilidi kollar.',
    traits: ['gururlu', 'kuşkucu', 'sessiz öfke', 'sözüne sadık'],
    axes: { cesaret: 2, merhamet: 1, hirs: -1, durustluk: 2, sosyallik: -1, sadakat: 2 },
    values: { zorbalik: -3, masuma_zarar: -3, acimasizlik: -2, yalan: -2, merhamet: 2, comertlik: 1, soz_tutmak: 3, soz_bozmak: -3, kibarlik: 1, kabalik: -2, cesaret: 1, korkaklik: -1 },
    fears: ['goblin', 'muhafiz'],
    goalHint: 'Zincirlerine rağmen başını eğmiyor; Çamlıyuva\'nın adı geçince kulakları dikiliyor.',
    goal: 'Özgür kalıp Çamlıyuva\'ya dönmek ve goblinlerin kendisiyle birlikte kaçırıp ayrı sattığı küçük kardeşi Tavi\'yi bulmak.',
    secrets: [
      { trust: 25, text: 'Goblinler onu ve kardeşi Tavi\'yi Çamlıyuva yakınında kaçırdı; kervancılara ayrı ayrı sattılar.' },
      { trust: 50, text: 'Kaçırıldıkları gece nöbette o vardı ve uyuyakaldı; kardeşinin başına geleni kendi suçu sayıyor.' },
    ],
    standing: {
      camliyuva: 'Çamlıyuva halkı onu kendilerinden biri olarak tanır; görünce şaşırır, sevinir, ona sahip çıkmak ister.',
    },
    romance: {
      open: true,
      likes: 'ikisi',
      pace: 'yavaş',
      drawnTo: 'ona eşit davranmak, sözünü tutmak, onu kurtarıcı gibi değil yol arkadaşı gibi görmek',
      putOffBy: 'ona sahipmiş gibi davranmak, emir vermek, minnet beklemek',
      jealous: true,
    },
    hp: 14,
    ac: 14,
    atk: 5,
    dmg: [1, 6],
    role: 'iz sürücü ve hançerci',
    home: { sid: 'altinova', lm: 'slavemarket' },
    joinTrust: 0,
    joinTerms: 'Satın alınırsa seninle gelmek zorundadır; ama bunu kendisi seçmedi ve unutmayacak.',
    bound: { price: 1800, owner: 'kell' },
    freeHome: { sid: 'camliyuva', lm: 'hunters' },
    quest: [
      { trust: 30, ctx: ['kamp'], note: 'Nyra ateşin başında bileklerindeki zincir izlerini ovuyor; sonra goblinlerin kendisini ve kardeşi Tavi\'yi nasıl kaçırıp ayrı ayrı sattığını anlattı.', learn: 'Nyra\'nın kardeşi Tavi de goblinlerce kaçırılıp ayrı satıldı.' },
      {
        trust: 45,
        sid: 'camliyuva',
        needsPromise: true,
        final: true,
        note: 'Çamlıyuva\'dasın. Nyra kabilesinin önüne çıkmaya, Tavi\'yi arayanlara katılmaya hazırlanıyor; esir düşmüş biri olarak kabul görüp görmeyeceğinden korkuyor. Yanında durursan ya da onun için konuşursan iş biter.',
        check: {
          ability: 'karizma',
          dc: 12,
          win: 'Kabile Nyra\'yı kucakladı; avcılardan biri Tavi\'nin Söğütçay\'da bir değirmende çalıştırıldığını duyduğunu söyledi. Nyra ilk kez gülümsedi.',
          lose: 'Kabile ihtiyarları Nyra\'ya soğuk davrandı; esir düşmeyi utanç sayıyorlar. Nyra dişlerini sıkıyor ama kararlı: Tavi\'yi kendisi bulacak.',
        },
      },
    ],
  },
  {
    id: 'yd_elian',
    name: 'Elian Sorrel',
    race: 'insan',
    female: false,
    age: 23,
    occupation: 'handa şarkı söyleyen gezgin bir ozan',
    look: 'Yetişkin, ince ve narin yapılı genç bir adam; omuzlarına dökülen açık kumral saçlar, sürmeli gözler, kadın işi işlemeli bir yelek ve dar pantolon. Femboy tarzını saklamaz, aksine keyifle taşır; sesi yumuşak, bakışı alaycı.',
    traits: ['flörtöz', 'alaycı', 'cesaretini küçümsetmez', 'yalnızlıktan korkar'],
    axes: { cesaret: 1, merhamet: 1, hirs: 0, durustluk: 0, sosyallik: 2, sadakat: 1 },
    values: { kabalik: -3, zorbalik: -3, kibarlik: 2, comertlik: 1, cesaret: 1, yardim: 1, masuma_zarar: -2, yalan: 0 },
    fears: ['yalnizlik', 'muhafiz'],
    goalHint: 'Her akşam başka bir masada şarkı söyler ama gece hep yalnız kalkar.',
    goal: 'Kendisiyle alay ettikleri için terk ettiği köyüne bir gün ünlü bir ozan olarak dönmek ve bir yere ait olmak.',
    secrets: [
      { trust: 30, text: 'Köyünde görünüşü yüzünden dövüldü ve kovuldu; o günden beri herkesle flört eder ama kimseye yaklaşmaz.' },
      { trust: 60, text: 'Asıl istediği bir sevgili değil, bir aile: yanından ayrılmayacak birileri.' },
    ],
    romance: {
      open: true,
      likes: 'ikisi',
      pace: 'hızlı',
      drawnTo: 'onu olduğu gibi kabul etmek, şakalarına karşılık vermek, onu korumak ama acımamak',
      putOffBy: 'görünüşüyle alay etmek, onu bir eğlence gibi görmek, kabalık',
      jealous: false,
    },
    hp: 9,
    ac: 13,
    atk: 3,
    dmg: [1, 4],
    role: 'ozan ve hançerci',
    home: { sid: 'sogutcay', lm: 'tavern' },
    joinTrust: 15,
    joinTerms: 'Yolda şarkı söyleyeceğini ve buna kimsenin karışmayacağını söyler.',
    adultOnly: true,
    femboy: true,
    libido: 80,
    desires: ['karşısındakini uzun uzun baştan çıkarmak', 'ipek, dantel ve süslü giysiler', 'kulağa fısıldanan sözler, iltifat', 'birden fazla partnerle birlikte olmak'],
    poly: 'acik',
    quest: [
      { trust: 30, ctx: ['kamp'], note: 'Elian ateşin başında şarkısını yarıda kesti; sonra köyünden neden kovulduğunu, ilk kez gülmeden anlattı.', learn: 'Elian köyünden görünüşü yüzünden kovulmuş.' },
      {
        trust: 50,
        sid: 'basakbuku',
        needsPromise: true,
        final: true,
        note: 'Başakbükü\'ndesin; Elian\'ın doğduğu köy. Meydanda şarkı söylemeye karar verdi; onu kovanlar da dinliyor.',
        check: {
          ability: 'karizma',
          dc: 13,
          win: 'Şarkı bittiğinde meydan sustu, sonra alkış koptu. Elian\'ın annesi kalabalığın arasından ona doğru yürüdü.',
          lose: 'Birkaç kişi laf attı, biri bir taş fırlattı. Elian şarkıyı bitirdi; titriyor ama başı dik.',
        },
      },
    ],
  },
];

export function getSeed(id: string): CompanionSeed | undefined {
  return COMPANION_SEEDS.find((s) => s.id === id);
}
