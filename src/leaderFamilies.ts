import type { SettlementId } from './economySimulation';

/**
 * Yerleşimleri yöneten aileler.
 *
 * Her ailenin bir yönetim biçimi, makamı, aile hedefi ve birbirine bağlı kişileri vardır.
 * Kişilerin `disposition` alanı (iyi / gri / kötü) oyuncuya gösterilmez: anlatıcı (GM)
 * kişiyi bu içgüdüye göre oynatır, oyuncu ise ancak davranışlarından ve sırlarından anlar.
 * `secret` alanları da gizlidir; söylentiler, görevler ve ilişkiler yoluyla açığa çıkmak
 * üzere tasarlanmıştır.
 */

export type Disposition = 'iyi' | 'gri' | 'kötü';

export type FamilyRole =
  | 'yönetici'
  | 'eş'
  | 'varis'
  | 'evlat'
  | 'akraba'
  | 'büyük'
  | 'rakip';

export type RelationKind =
  | 'eş'
  | 'ebeveyn'
  | 'evlat'
  | 'kardeş'
  | 'torun'
  | 'büyükanne/baba'
  | 'güven'
  | 'gerilim'
  | 'rakip'
  | 'gizli bağ';

export interface FamilyRelation {
  to: string;
  kind: RelationKind;
  note?: string;
}

export interface LeaderPerson {
  id: string;
  name: string;
  /** Halkın onu andığı unvan: "Lord", "Konsey Başı", "Muhtar" ... */
  title: string;
  role: FamilyRole;
  age: number;
  /** Irk ve görünüşe dair kısa not (hayvan kulaklılarda kulak türü). */
  kin: string;
  /** 2–3 baskın mizaç özelliği. */
  traits: string[];
  /** Halkın gözündeki hâli. Oyuncuya gösterilir. */
  publicImage: string;
  /** Ne istiyor? Anlatıcı kişiyi bu hedefe göre hareket ettirir. */
  goal: string;
  /** Gizli; söylenti ya da görevlerle açığa çıkabilir. */
  secret?: string;
  /** Gizli ahlaki eğilim. */
  disposition: Disposition;
  relations: FamilyRelation[];
}

export interface FamilyTension {
  /** Söylenti cümlesi: sırrı açıkça söylemez, sezdirir */
  text: string;
  /** İlgili kişiler: biri ölür, düşer ya da sırrı açılırsa bu söylenti artık çıkmaz */
  who: string[];
}

export interface LeaderFamily {
  id: string;
  settlementId: SettlementId;
  /** Ailenin adı: "Halvard Hanedanı" */
  name: string;
  /** Yönetim biçimi: "Lordluk (babadan oğula)" */
  rule: string;
  /** Ailenin oturduğu yer (worldData'daki yapı adı). */
  seat: string;
  motto: string;
  /** Halkın aile hakkında bildiği kısa geçmiş. */
  history: string;
  /** Ailenin ortak hedefi. */
  familyGoal: string;
  /** Ailenin gerilimleri, halkın ağzındaki hâliyle: söylenti olarak yayılır (rumorNetwork.ts), kesin bilgi değildir. */
  tensions: FamilyTension[];
  members: LeaderPerson[];
}

export const LEADER_FAMILIES: LeaderFamily[] = [
  // ---------------------------------------------------------------------------
  // Altınova: surlu insan ticaret şehri, kaya tuzu ve Doğu Kervan Yolu
  // ---------------------------------------------------------------------------
  {
    id: 'halvard',
    settlementId: 'altinova',
    name: 'Halvard Hanedanı',
    rule: 'Lordluk · babadan en büyük evlada geçer',
    seat: 'Lordun Konağı',
    motto: 'Tuz bozulmaz, söz bozulmaz.',
    history:
      'Dört kuşak önce tuz damarlarını ilk açan madenci ustası Ulu Halvard, kazdığı galerileri goblin baskınlarına karşı savunup kente sur ördürdü; lordluk ondan kaldı. Aile hâlâ madencilikten gelmesiyle övünür ama artık parası tuzdan çok Doğu kervanlarıyla yapılan anlaşmalardan gelir.',
    familyGoal:
      'Doğu Kervan Yolu anlaşmalarını yenileyip Altınova\'yı kıtanın doğusundaki tek tuz kapısı olarak tutmak.',
    tensions: [
      { text: "Surların onarımı bitmek bilmiyormuş; Lord'un hazinesi sanıldığı kadar dolu değil diyorlar.", who: ['aldric'] },
      { text: "Kıtlıkta karaborsacıların sırtı hep pekmiş; konaktan birileri göz yumuyor diye fısıldaşılıyor.", who: ['cedric', 'aldric'] },
      { text: "Genç Roland Goblin İni'ne büyük bir sefer istiyormuş; babası Lord ise askeri sur dışına çıkarmaya yanaşmıyormuş.", who: ['roland', 'aldric'] },
      { text: "Konağın genç hanımı Liora lonca maceracılarının hikâyelerini pek merak ediyormuş.", who: ['liora'] },
    ],
    members: [
      {
        id: 'aldric',
        name: 'Aldric Halvard',
        title: 'Lord',
        role: 'yönetici',
        age: 54,
        kin: 'İnsan; kır sakallı, madenci elleri hâlâ nasırlı',
        traits: ['ihtiyatlı', 'adil ama katı', 'gururlu'],
        publicImage: 'Sert ama adil bir lord. Kıtlıkta kiler ambarını açtığı için halk onu sayar.',
        goal: 'Borçları sessizce kapatıp kervan anlaşmasını yenilemek; kimseye zayıf görünmemek.',
        secret: 'Sur onarımı için Doğu Kervanı\'nın kervanbaşlarına ağır faizle borçlandı; tuz gelirinin bir kısmı çoktan rehinde.',
        disposition: 'iyi',
        relations: [
          { to: 'elise', kind: 'eş', note: 'Ona en çok o güvenir.' },
          { to: 'roland', kind: 'evlat', note: 'Varisinin aceleciliğinden endişeli.' },
          { to: 'liora', kind: 'evlat', note: 'Hazine defterlerini ona emanet etti.' },
          { to: 'cedric', kind: 'kardeş', note: 'Kardeşine körü körüne güvenir.' },
        ],
      },
      {
        id: 'elise',
        name: 'Elise Halvard',
        title: 'Leydi',
        role: 'eş',
        age: 49,
        kin: 'İnsan; Başakbükü\'nden bir değirmenci kızı',
        traits: ['şefkatli', 'sezgili', 'sabırlı'],
        publicImage: 'Şifahaneye ve yoksul aşevine hamilik eden, halkın sevdiği leydi.',
        goal: 'Kıtlık yıllarında aşevini açık tutmak ve ailesini birbirine bağlı tutmak.',
        secret: 'Cedric\'in hesaplarında bir tutarsızlık sezdi ama kocasını üzmemek için henüz söylemedi.',
        disposition: 'iyi',
        relations: [
          { to: 'aldric', kind: 'eş' },
          { to: 'liora', kind: 'evlat', note: 'Kızının maceracı hayallerini gizlice destekler.' },
          { to: 'cedric', kind: 'gerilim', note: 'Ona güvenmez.' },
          { to: 'godric', kind: 'gizli bağ', note: 'Başakbükü Muhtarı Godric onun amcasının oğludur.' },
        ],
      },
      {
        id: 'roland',
        name: 'Roland Halvard',
        title: 'Muhafız Yüzbaşısı',
        role: 'varis',
        age: 27,
        kin: 'İnsan; geniş omuzlu, yüzünde goblin oku izi',
        traits: ['cesur', 'aceleci', 'sözünün eri'],
        publicImage: 'Askerlerinin önünde savaşan genç yüzbaşı; gençler onu kahraman gibi görür.',
        goal: 'Goblin İni\'ni temizleyecek büyük bir seferi babasına kabul ettirmek ve kendini kanıtlamak.',
        secret: 'Geçen kış emri olmadan bir goblin kampına baskın yaptı ve iki askerini kaybetti; olayı devriye kazası diye kayda geçirtti.',
        disposition: 'iyi',
        relations: [
          { to: 'aldric', kind: 'ebeveyn', note: 'Babasını fazla temkinli bulur.' },
          { to: 'liora', kind: 'kardeş', note: 'Kız kardeşini korumaya çalışır, bazen boğar.' },
          { to: 'kaia', kind: 'güven', note: 'Çamlıyuva\'nın genç avcısıyla birlikte devriye geçmişleri var.' },
        ],
      },
      {
        id: 'liora',
        name: 'Liora Halvard',
        title: 'Leydi',
        role: 'evlat',
        age: 21,
        kin: 'İnsan; mürekkep lekeli parmaklar, dağınık örgü',
        traits: ['zeki', 'meraklı', 'inatçı'],
        publicImage: 'Konağın kitap kurdu; hazine defterlerini tutan, pazarda tüccarlarla pazarlık yapan genç leydi.',
        goal: 'Konaktan çıkıp bir lonca grubuyla dünyayı görmek.',
        secret: 'Defterlerde amcası Cedric\'in sakladığı ikinci bir hesap izine rastladı; kime söyleyeceğini bilemiyor.',
        disposition: 'iyi',
        relations: [
          { to: 'aldric', kind: 'ebeveyn' },
          { to: 'elise', kind: 'ebeveyn' },
          { to: 'roland', kind: 'kardeş' },
          { to: 'cedric', kind: 'gerilim', note: 'Amcasından şüpheleniyor.' },
        ],
      },
      {
        id: 'cedric',
        name: 'Cedric Halvard',
        title: 'Hazinedar',
        role: 'akraba',
        age: 50,
        kin: 'İnsan; ipek kaftanlı, hep gülümseyen',
        traits: ['hesapçı', 'güler yüzlü', 'kıskanç'],
        publicImage: 'Tüccarlarla iyi geçinen, cömert görünen hazinedar; pazar esnafı onu sever.',
        goal: 'Ağabeyini borç batağına itip lordluğu kendi soyuna geçirmek.',
        secret: 'Kıtlık yıllarında karaborsacı tahıl tüccarlarını korur ve kârdan pay alır. Lordun borçlandığı kervanbaşlarıyla gizlice anlaşmıştır.',
        disposition: 'kötü',
        relations: [
          { to: 'aldric', kind: 'kardeş', note: 'Dışarıdan sadık, içten kıskanç.' },
          { to: 'roland', kind: 'rakip', note: 'Varisi sefere yollayıp ortadan kalkmasını ister.' },
          { to: 'tobias', kind: 'gizli bağ', note: 'Başakbükü\'nden Tobias\'a ikinci değirmen için borç verdi.' },
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------
  // Yeşilkoru: kıyı ormanı elf şehri, Yedi Dal Konseyi
  // ---------------------------------------------------------------------------
  {
    id: 'aelindor',
    settlementId: 'yesilkoru',
    name: 'Aelindor Evi',
    rule: 'Yedi Dal Konseyi · Birinci Dal yüz yılda bir seçilir; üç dönemdir Aelindor Evi\'nde',
    seat: 'Falez Meclis Salonu',
    motto: 'Kök sabreder, dal büyür.',
    history:
      'Yeşilkoru\'yu falezlerin üstüne kuran yedi soydan biridir. Üç yüz yıl önce kıyıyı kasıp kavuran yangından sonra korunun yeniden dikilmesini Aelindor Evi yönettiği için Konsey\'in Birinci Dalı o günden beri onlardadır.',
    familyGoal:
      'Yeşilkoru\'yu insan şehirlerinin kalabalığından ve hırsından uzak tutmak; koruyu bir sonraki yangından korumak.',
    tensions: [
      { text: "Konsey ikiye bölünmüş: yaşlılar kapıları kapalı tutmak, genç dallar Altınova ile doğrudan ticaret istiyormuş.", who: ['ithrael'] },
      { text: "Konsey Başı'nın varisi Caelen bazı günler ortadan kayboluyormuş; insanlara fazla merak duyduğu söyleniyor.", who: ['caelen', 'ithrael'] },
      { text: "Dördüncü Dal'dan Vaeryn'in gözü Konsey Başı'nın yerindeymiş; Aelindor Evi'nin her hatasını aklında tutuyormuş.", who: ['vaeryn', 'ithrael'] },
    ],
    members: [
      {
        id: 'ithrael',
        name: 'Ithrael Aelindor',
        title: 'Konsey Başı · Birinci Dal',
        role: 'yönetici',
        age: 611,
        kin: 'Elf; gümüş saçlı, sesi hiç yükselmeyen',
        traits: ['bilge', 'mesafeli', 'kuşkucu'],
        publicImage: 'Üç yüz yıldır koruyu koruyan, sabrı efsane olmuş Konsey Başı.',
        goal: 'Kendi döneminde insanlarla bağı sınırlı tutmak ve oğlunu Birinci Dal\'a hazırlamak.',
        secret: 'Büyük Yangın\'ı bir insan kervanının değil, bir elf büyü deneyinin başlattığını biliyor ve bunu üç yüz yıldır saklıyor.',
        disposition: 'gri',
        relations: [
          { to: 'maelis', kind: 'eş' },
          { to: 'caelen', kind: 'evlat', note: 'Oğlunun insan merakını bir hastalık gibi görür.' },
          { to: 'vaeryn', kind: 'rakip' },
        ],
      },
      {
        id: 'maelis',
        name: 'Maelis Aelindor',
        title: 'Şifahane Ustası',
        role: 'eş',
        age: 540,
        kin: 'Elf; elleri hep bitki kokan',
        traits: ['şefkatli', 'açık sözlü', 'yorulmaz'],
        publicImage: 'Şifahanenin başı; salgın zamanında Çamlıyuva\'ya bile merhem gönderen hekim.',
        goal: 'Şifa özlerini Çamlıyuva ve insan köyleriyle paylaşmak.',
        secret: 'Kocasının bilmediği bir yolla Altınova Leydisi Elise\'ye her kış şifa özü gönderiyor.',
        disposition: 'iyi',
        relations: [
          { to: 'ithrael', kind: 'eş', note: 'Kocasını sever ama katılığına karşı çıkar.' },
          { to: 'caelen', kind: 'evlat', note: 'Oğlunun gizli gezilerini bilir, örter.' },
          { to: 'elise', kind: 'gizli bağ' },
        ],
      },
      {
        id: 'caelen',
        name: 'Caelen Aelindor',
        title: 'Koru Gözcüsü',
        role: 'varis',
        age: 143,
        kin: 'Elf; elf ölçüsüyle çok genç, hep gülümseyen',
        traits: ['meraklı', 'saf', 'yetenekli okçu'],
        publicImage: 'Konsey Başı\'nın oğlu, koru gözcüleri arasında en iyi okçu.',
        goal: 'İnsanların dünyasını kendi gözüyle görmek; bir gün Yeşilkoru\'nun kapılarını açmak.',
        secret: 'Kılık değiştirip Çam Ateşi Hanı\'nda "Sessiz Ok" adıyla lonca işleri alıyor.',
        disposition: 'iyi',
        relations: [
          { to: 'ithrael', kind: 'ebeveyn', note: 'Babasını hem sayar hem korkar.' },
          { to: 'maelis', kind: 'ebeveyn' },
          { to: 'kaia', kind: 'güven', note: 'Kaia gerçek kimliğini bilen tek dış kişi.' },
        ],
      },
      {
        id: 'vaeryn',
        name: 'Vaeryn Sylthas',
        title: 'Dördüncü Dal',
        role: 'rakip',
        age: 388,
        kin: 'Elf; kusursuz giyimli, soğuk bakışlı',
        traits: ['hırslı', 'zeki', 'sabırsız'],
        publicImage: 'Konsey\'in en güçlü genç sesi; tüccar elfler onu destekler.',
        goal: 'Birinci Dal\'ı Aelindor Evi\'nden almak ve Altınova ile doğrudan ticaret kurmak.',
        secret: 'Çamlıyuva\'daki Vaşakkulak Klanı ile anlaşıp kürk ve şifa özü ticaretini Kurtpençe\'lerin elinden almayı planlıyor.',
        disposition: 'gri',
        relations: [
          { to: 'ithrael', kind: 'rakip' },
          { to: 'caelen', kind: 'gerilim', note: 'Varisin gizli gezilerini öğrenirse koz olarak kullanır.' },
          { to: 'varek', kind: 'gizli bağ' },
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------
  // Çamlıyuva: hayvan kulaklıların orman klanı kasabası
  // ---------------------------------------------------------------------------
  {
    id: 'kurtpence',
    settlementId: 'camliyuva',
    name: 'Kurtpençe Klanı',
    rule: 'Orman Klanları Meclisi · Meclis Başı, klan büyüklerinin oyuyla seçilir',
    seat: 'Büyük Klan Konağı',
    motto: 'Sürü ateşi paylaşır.',
    history:
      'Kurt kulaklı Kurtpençe\'ler, Çamlıyuva\'yı Altınova ile Yeşilkoru arasında güvenilir bir köprüye çeviren klandır. Yirmi yıl önceki Kara Kış\'ta aç kalan kasabayı avlarıyla doyurdukları için Meclis Başlığı o günden beri onlarda. Ama dört klanın en kalabalığı artık Vaşakkulaklar.',
    familyGoal:
      'Aracılık ticaretini ve av yasalarını korumak; kasabayı hem insanlara hem elflere eşit uzaklıkta tutmak.',
    tensions: [
      { text: "Ormanda av azalırken bazı klanların kürkü hiç eksilmiyormuş; av yasağı yüzünden kavga büyüyor diyorlar.", who: ['varek'] },
      { text: "Meclis Başı Garron yaşlanıyormuş; yerine kızı Kaia'nın geçmesine meclistekilerin hepsi razı değilmiş.", who: ['garron', 'kaia'] },
      { text: "Rinna'nın elf malından aldığı komisyon Yeşilkoru'da homurtu yaratıyormuş.", who: ['rinna'] },
    ],
    members: [
      {
        id: 'garron',
        name: 'Garron Kurtpençe',
        title: 'Meclis Başı',
        role: 'yönetici',
        age: 47,
        kin: 'Kurt kulaklı; sol kulağı yırtık, kurt kuyruğu kırlaşmış',
        traits: ['onurlu', 'sert', 'koruyucu'],
        publicImage: 'Kara Kış\'ta kasabayı ayakta tutan avcı. Herkes ondan biraz korkar, çoğu onu sever.',
        goal: 'Av yasalarını korumak ve Meclis Başlığı\'nı kızına bırakabilmek.',
        secret: 'Bir göz hastalığı yüzünden uzağı artık bulanık görüyor; avlanmayı bunu gizlemek için bıraktı.',
        disposition: 'iyi',
        relations: [
          { to: 'rinna', kind: 'eş' },
          { to: 'kaia', kind: 'evlat', note: 'Kızını kendisi gibi yetiştirdi, fazla sert davranıyor.' },
          { to: 'morwen', kind: 'ebeveyn', note: 'Annesinin sözünden çıkmaz.' },
          { to: 'varek', kind: 'rakip' },
        ],
      },
      {
        id: 'rinna',
        name: 'Rinna Kurtpençe',
        title: 'Aracılar Başı',
        role: 'eş',
        age: 41,
        kin: 'Tilki kulaklı; kızıl kuyruklu, keskin gözlü',
        traits: ['kurnaz', 'tatlı dilli', 'hesapçı'],
        publicImage: 'Altınova ile Yeşilkoru arasındaki bütün takasın düğümü. Pazarlığı ondan iyi yapan yok.',
        goal: 'Aracılığı Kurtpençe\'lerin elinde tutmak ve ailenin kesesini doldurmak.',
        secret: 'Elf ürünlerinde iki defter tutuyor; komisyonun bir kısmını klan kasasına değil kendi sandığına koyuyor.',
        disposition: 'gri',
        relations: [
          { to: 'garron', kind: 'eş', note: 'Kocasını sever ama dürüstlüğünü saflık sayar.' },
          { to: 'kaia', kind: 'evlat' },
          { to: 'vaeryn', kind: 'gerilim', note: 'Elf tüccarlarının onu atlamak istediğini sezdi.' },
        ],
      },
      {
        id: 'kaia',
        name: 'Kaia Kurtpençe',
        title: 'Genç Avcı',
        role: 'varis',
        age: 19,
        kin: 'Kurt kulaklı; gri-beyaz kulaklar, durmadan sallanan kuyruk',
        traits: ['atak', 'dürüst', 'gururlu'],
        publicImage: 'Kasabanın en iyi iz sürücüsü. Goblin kamplarının yerini çoğu zaman loncadan önce o bulur.',
        goal: 'Meclisin saygısını kazanmak; bir hobgoblin kafası getirip herkese kendini kanıtlamak.',
        secret: 'Yeşilkoru\'nun varisi Caelen\'in kılık değiştirip handa iş aldığını biliyor ve onunla gizlice ava çıkıyor.',
        disposition: 'iyi',
        relations: [
          { to: 'garron', kind: 'ebeveyn', note: 'Babasının gözünün bozulduğunu fark etmeye başladı.' },
          { to: 'rinna', kind: 'ebeveyn' },
          { to: 'morwen', kind: 'büyükanne/baba', note: 'Ninesine her şeyini anlatır.' },
          { to: 'caelen', kind: 'güven' },
          { to: 'roland', kind: 'güven' },
        ],
      },
      {
        id: 'morwen',
        name: 'Morwen Ana',
        title: 'Klan Şifacısı',
        role: 'büyük',
        age: 78,
        kin: 'Kurt kulaklı; bembeyaz kulaklar, kör bir göz',
        traits: ['bilge', 'alaycı', 'sezgili'],
        publicImage: 'Herkesin "Ana" dediği yaşlı şifacı. Rüyaları ve ot karışımları kasabada dilden dile dolaşır.',
        goal: 'Torununu Meclis\'e hazırlamak ve klanlar arasında kan dökülmesini önlemek.',
        secret: 'Vaşakkulak Varek\'in annesiyle gençliğinde kan kardeşi oldu; iki klanı barıştırabilecek eski bir yemini saklıyor.',
        disposition: 'iyi',
        relations: [
          { to: 'garron', kind: 'evlat' },
          { to: 'kaia', kind: 'torun' },
          { to: 'varek', kind: 'gizli bağ' },
        ],
      },
      {
        id: 'varek',
        name: 'Varek Vaşakkulak',
        title: 'Vaşakkulak Klanı Başı',
        role: 'rakip',
        age: 39,
        kin: 'Vaşak kulaklı; kulak uçlarında siyah püsküller, sessiz adımlı',
        traits: ['hırslı', 'soğukkanlı', 'kindar'],
        publicImage: 'Dört klanın en kalabalığının başı. Avcılara bol iş ve bol para dağıtır.',
        goal: 'Meclis Başlığı\'nı Kurtpençe\'lerden almak.',
        secret: 'Av yasaklarını delip kaçak kürk avlatıyor; kürkleri Yeşilkoru\'daki Vaeryn\'in adamlarına satıyor. Ormandaki avın azalmasının bir sebebi de bu.',
        disposition: 'kötü',
        relations: [
          { to: 'garron', kind: 'rakip' },
          { to: 'vaeryn', kind: 'gizli bağ' },
          { to: 'morwen', kind: 'gizli bağ', note: 'Annesinin eski yeminini bilmiyor.' },
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------
  // Başakbükü: tarım ve değirmen köyü
  // ---------------------------------------------------------------------------
  {
    id: 'brannock',
    settlementId: 'basakbuku',
    name: 'Brannock Ailesi',
    rule: 'Muhtarlık · köylülerin seçimiyle, ama otuz yıldır hep değirmenci ailesinden',
    seat: 'Buzulbükü Su Değirmeni',
    motto: 'Çark dönerse köy doyar.',
    history:
      'Buzulbükü Su Değirmeni\'ni yüz yıl önce kuran ailedir. Köyün unu da Altınova\'ya giden un vergisinin defteri de onların elinden geçer. Bu yüzden muhtarlık seçimleri pek çekişmeli geçmez.',
    familyGoal: 'Değirmeni ve un ticaretini ailede tutmak, kötü yıllarda köyü aç bırakmamak.',
    tensions: [
      { text: "Muhtar Godric'in ambar hesabı kötü yıllarda bir türlü tutmuyormuş; tahılın bir kısmı nereye gidiyor diye soranlar var.", who: ['godric'] },
      { text: "Muhtarın oğlu Tobias ikinci bir değirmen kurma peşindeymiş; parayı nereden bulduğunu kimse bilmiyor.", who: ['tobias'] },
      { text: "Muhtarın kızı Wren'in gözü yoldaymış; köy ona dar geliyor diyorlar.", who: ['wren', 'godric'] },
    ],
    members: [
      {
        id: 'godric',
        name: 'Godric Brannock',
        title: 'Muhtar',
        role: 'yönetici',
        age: 61,
        kin: 'İnsan; un tozlu bıyık, iri eller',
        traits: ['babacan', 'cimri', 'kurnaz köylü'],
        publicImage: 'Köyün babası. Biraz cimri ama kimseyi aç bırakmaz.',
        goal: 'Köyü her kıştan sağ salim çıkarmak ve değirmeni oğluna bırakmak.',
        secret: 'Kötü yıllarda vergiden düşmek için tahılın bir kısmını ambarın altındaki gizli çukura saklar. Niyeti köyü korumak ama Altınova bunu öğrenirse kaçakçılık sayılır.',
        disposition: 'gri',
        relations: [
          { to: 'marta', kind: 'eş' },
          { to: 'tobias', kind: 'evlat', note: 'Oğlunun büyük hayallerine güvenmez.' },
          { to: 'wren', kind: 'evlat', note: 'Kızını köyde evlendirmek istiyor.' },
          { to: 'elise', kind: 'gizli bağ', note: 'Altınova Leydisi amcasının kızıdır.' },
        ],
      },
      {
        id: 'marta',
        name: 'Marta Brannock',
        title: 'Muhtar Hanım',
        role: 'eş',
        age: 57,
        kin: 'İnsan; mandıra kokulu önlük, gür kahkaha',
        traits: ['cömert', 'dedikoducu', 'çalışkan'],
        publicImage: 'Köyün mandırasını ve fırınını yöneten, her eve ekmek yetiştiren kadın.',
        goal: 'Wren\'i mutlu görmek ve köyün kadınlarını kıtlıkta bir arada tutmak.',
        disposition: 'iyi',
        relations: [
          { to: 'godric', kind: 'eş', note: 'Kocasının çukurunu bilir ve onaylar.' },
          { to: 'wren', kind: 'evlat', note: 'Kızının şehre gitmesine içten içe razı.' },
        ],
      },
      {
        id: 'tobias',
        name: 'Tobias Brannock',
        title: 'Değirmen Ustası',
        role: 'varis',
        age: 32,
        kin: 'İnsan; ince yapılı, hep bir çark çizimi taşıyan',
        traits: ['hırslı', 'yenilikçi', 'sabırsız'],
        publicImage: 'Değirmeni artık fiilen o çeviriyor. İkinci bir çark kurma sözü veriyor.',
        goal: 'Irmağın aşağısına ikinci bir değirmen kurup köyü kasabaya çevirmek.',
        secret: 'Altınova Hazinedarı Cedric\'ten ağır şartlarla borç aldı; ödeyemezse değirmenin yarısı Cedric\'e geçecek.',
        disposition: 'gri',
        relations: [
          { to: 'godric', kind: 'ebeveyn', note: 'Babasını eski kafalı bulur.' },
          { to: 'wren', kind: 'kardeş', note: 'Kız kardeşinin kaçma planını biliyor.' },
          { to: 'cedric', kind: 'gizli bağ' },
        ],
      },
      {
        id: 'wren',
        name: 'Wren Brannock',
        title: 'Muhtarın kızı',
        role: 'evlat',
        age: 17,
        kin: 'İnsan; buğday sarısı saç, güneşten yanmış burun',
        traits: ['hayalperest', 'cesur', 'dik başlı'],
        publicImage: 'Han\'a uğrayan her kervancıya şehri soran, köyün en hareketli kızı.',
        goal: 'Altınova\'ya gidip lonca maceracısı olmak.',
        secret: 'Başak Ocağı Hanı\'ndan geçen bir kervancıyla bahar kervanında kaçmak için anlaştı.',
        disposition: 'iyi',
        relations: [
          { to: 'godric', kind: 'ebeveyn' },
          { to: 'marta', kind: 'ebeveyn' },
          { to: 'tobias', kind: 'kardeş' },
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------
  // Söğütçay: ırmak iskelesi ve orman köyü
  // ---------------------------------------------------------------------------
  {
    id: 'fenwick',
    settlementId: 'sogutcay',
    name: 'Fenwick Ailesi',
    rule: 'Köy İhtiyarları · en yaşlı ve en saygın ihtiyar köyü temsil eder',
    seat: 'Balıkçı İskelesi ve Tütsühane',
    motto: 'Irmak kimseyi beklemez.',
    history:
      'Söğütçay\'ın ilk iskelesini çakan balıkçı ailesidir. Köyün ihtiyarlar meclisinde kırk yıldır Fenwick\'lerin sözü geçer. Tütsülenmiş balık ticareti ve kış kesimi kereste anlaşmaları hâlâ onların el sıkışmasıyla yapılır.',
    familyGoal: 'Köyü ormandan ve ırmaktan geçinir tutmak, goblin tehlikesinden uzak durmak.',
    tensions: [
      { text: "Goblinler Söğütçay'a neden pek dokunmuyor diye sorulunca yaşlılar Oswin Dede'ye bakıp susuyormuş.", who: ['oswin'] },
      { text: "Garrett doğudaki yaşlı çamları kesmek istiyormuş; ihtiyarlar elfler kızar diye karşı çıkıyormuş.", who: ['garrett'] },
      { text: "Oswin Dede'nin torunu Arlo gizlice goblin izi sürüyormuş; ailesi bundan hiç hoşnut değilmiş.", who: ['arlo', 'oswin'] },
    ],
    members: [
      {
        id: 'oswin',
        name: 'Oswin Fenwick',
        title: 'Köy İhtiyarı',
        role: 'yönetici',
        age: 72,
        kin: 'İnsan; ağarmış sakal, ırmak gibi yavaş konuşan',
        traits: ['sakin', 'temkinli', 'sır tutucu'],
        publicImage: 'Irmağın taşmasını ve kışın sertliğini herkesten önce bilen bilge ihtiyar.',
        goal: 'Ölmeden köyü güvenli bir şekilde oğluna bırakmak.',
        secret: 'Kırk yıl önce bir goblin şefiyle pazarlık yaptı: her sonbahar tütsülenmiş balık bırakırlarsa goblinler köye dokunmayacaktı. Pazarlık hâlâ gizlice sürüyor ve yeni goblin kampları bunu tanımıyor.',
        disposition: 'gri',
        relations: [
          { to: 'garrett', kind: 'evlat', note: 'Oğluna sırrını hâlâ söylemedi.' },
          { to: 'arlo', kind: 'torun', note: 'Torununun meraklılığından korkuyor.' },
        ],
      },
      {
        id: 'garrett',
        name: 'Garrett Fenwick',
        title: 'Kereste Ustası',
        role: 'varis',
        age: 45,
        kin: 'İnsan; ayı gibi iri, kollarında balta yaraları',
        traits: ['güçlü', 'dobra', 'yardımsever'],
        publicImage: 'Köyün tomruk işini ve kış odununu yöneten, herkesin yardımına koşan usta.',
        goal: 'Altınova\'nın maden direği siparişlerini büyütüp köyü zenginleştirmek.',
        secret: 'Geçen kış elf sınırına yakın yaşlı çamlardan birkaçını gizlice kesti; elfler bunu henüz fark etmedi.',
        disposition: 'iyi',
        relations: [
          { to: 'oswin', kind: 'ebeveyn', note: 'Babasının ormana karşı korkusunu anlamsız bulur.' },
          { to: 'hilda', kind: 'eş' },
          { to: 'arlo', kind: 'evlat' },
        ],
      },
      {
        id: 'hilda',
        name: 'Hilda Fenwick',
        title: 'Tütsühane Ustası',
        role: 'eş',
        age: 42,
        kin: 'İnsan; dumandan kızarmış gözler, keskin dil',
        traits: ['pratik', 'koruyucu', 'şüpheci'],
        publicImage: 'Köyün tütsülenmiş balığının ünü onun ellerinden gelir.',
        goal: 'Arlo\'yu tehlikeden uzak tutmak ve tütsühaneyi büyütmek.',
        secret: 'Her sonbahar kayınpederinin ormana götürdüğü balık sepetlerinin eksildiğini fark etti; bir sevgilisi olduğundan şüpheleniyor.',
        disposition: 'iyi',
        relations: [
          { to: 'garrett', kind: 'eş' },
          { to: 'arlo', kind: 'evlat', note: 'Oğlunu fazla korur.' },
          { to: 'oswin', kind: 'gerilim' },
        ],
      },
      {
        id: 'arlo',
        name: 'Arlo Fenwick',
        title: 'Gözcü Çırağı',
        role: 'evlat',
        age: 15,
        kin: 'İnsan; sıska, çevik, cebinde hep bir sapan',
        traits: ['meraklı', 'gözü kara', 'sadık'],
        publicImage: 'Orman gözcülerinin peşinden ayrılmayan, goblin izlerini ezbere bilen çocuk.',
        goal: 'Gerçek bir orman gözcüsü olmak ve bir gün loncaya katılmak.',
        secret: 'Bir sonbahar gecesi dedesini ormanda goblinlerle konuşurken gördü; ne gördüğünü kimseye söylemedi.',
        disposition: 'iyi',
        relations: [
          { to: 'oswin', kind: 'büyükanne/baba', note: 'Dedesine hayran ama gördüğü şeyi aklından çıkaramıyor.' },
          { to: 'garrett', kind: 'ebeveyn' },
          { to: 'hilda', kind: 'ebeveyn' },
        ],
      },
    ],
  },
];

const BY_SETTLEMENT = new Map(LEADER_FAMILIES.map((f) => [f.settlementId, f]));
const BY_PERSON = new Map(
  LEADER_FAMILIES.flatMap((f) => f.members.map((m) => [m.id, { person: m, family: f }] as const))
);

export function getLeaderFamily(settlementId: SettlementId): LeaderFamily | undefined {
  return BY_SETTLEMENT.get(settlementId);
}

/** Yerleşimin başındaki kişi (Lord, Konsey Başı, Muhtar ...). */
export function getRuler(settlementId: SettlementId): LeaderPerson | undefined {
  return BY_SETTLEMENT.get(settlementId)?.members.find((m) => m.role === 'yönetici');
}

/**
 * "Lord Aldric" gibi kısa hitap: unvan + ilk ad. Durum verilirse veraset sonrası
 * yerleşimi kim yönetiyorsa onun hitabı döner (settlementPolitics.ts yazar).
 */
export function rulerAddress(settlementId: SettlementId, state?: { rulers?: Partial<Record<SettlementId, { address: string }>> }): string {
  const now = state?.rulers?.[settlementId];
  if (now) return now.address;
  const r = getRuler(settlementId);
  if (!r) return '';
  return `${r.title.split(' · ')[0]} ${r.name.split(' ')[0]}`;
}

export function findLeaderPerson(id: string): { person: LeaderPerson; family: LeaderFamily } | undefined {
  return BY_PERSON.get(id);
}

