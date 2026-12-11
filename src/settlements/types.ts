import type { SettlementId, SettlementSimState, WorldEconomyState } from '../economySimulation';
import type { GameCalendarState } from '../gameTime';
import type { ActiveConcern, NpcProfile, NpcState, QuestKind } from '../npcLife';
import type { LandmarkId } from '../worldData';

/**
 * Yerleşke mekaniğinin ortak tipleri.
 *
 * Her yerleşim (Altınova, Yeşilkoru, Çamlıyuva, Başakbükü, Söğütçay) bir `SettlementContent`
 * paketi tanımlar: halkının ırkı ve yaşam döngüsü, yönetim biçimi, metinlerde kullanılan yerel
 * sözcükler, kişilerin ayarları, kendine özgü dertleri, kişilerin hedef görevleri, başlangıç
 * ilişkileri ve sırlardan doğan hikâye zincirleri. Motor (npcLife, npcSocial, storyChains)
 * hiçbir yerleşimin adını bilmez; yalnızca bu paketleri okur. Yeni bir yerleşim eklemek bir
 * paket yazmaktan ibarettir.
 */

export type Race = 'insan' | 'elf' | 'hayvan-soylu' | 'cüce' | 'ork' | 'kuzeyli';

export type Governance = 'lordluk' | 'konsey' | 'klan-meclisi' | 'muhtarlık' | 'ihtiyarlar';

export type SettlementScale = 'şehir' | 'kasaba' | 'köy';

/** Irka göre yaşam döngüsü. İnsan için ölçek 1; elfler aynı olayları yedi kat yavaş yaşar. */
export interface LifeCycle {
  /** Yaş eşiklerinin çarpanı (yetişkinlik, evlilik, yaşlılık) */
  ageScale: number;
  /** Doğurganlık aralığı (yıl) */
  fertileFemale: [number, number];
  fertileMale: [number, number];
  /** Evli bir çiftin bir yılda çocuk sahibi olma olasılığı */
  birthPerYear: number;
  /** İki doğum arasında en az gün */
  birthGapDays: number;
  /** Bir mektup ulaştığında nişana varma olasılığı (iki mektuptan sonra) */
  engageChance: number;
  /** Nişandan düğüne kadar geçen gün aralığı */
  weddingDelayDays: [number, number];
  /** Flört için en büyük yaş farkı */
  courtAgeGap: number;
  /** Ana-babanın kişiden kaç yaş büyük sayıldığı */
  parentAgeOffset: number;
  /** Ana-babanın yıllık ölüm riski: [genç eşik, yaşlı eşik] yaş ve riskler */
  elderAges: [number, number];
  elderRisk: [number, number, number];
  /** En çok çocuk sayısı */
  maxKids: number;
}

export interface SettlementWords {
  /** Yönelme hâliyle: "Lordun divanına", "Konsey'e", "Klan Meclisi'ne", "muhtara" */
  divanTo: string;
  /** "Şifacı Annika" gibi; ilaç bulunamayınca adı geçen kişi */
  healer: string;
  /** Hasta için aranan ilaç: "Yeşilkoru merhemi ya da dağ otu" */
  remedy: string;
  /** Bulunma hâliyle buluşma yeri, cümle başı: "Pazarda", "İskelede" */
  marketAt: string;
  /** Kumar oynanan yer, bulunma hâliyle: "Kervan meydanındaki çadırlarda" */
  gambling: string;
  /** Düğün anlatısı: "{a} ile {b} evlendi. ..." ({a}, {b} doldurulur) */
  wedding: string;
  /** Kayıp çırağın gittiği yer, yönelme hâliyle: "ormana" */
  wilds: string;
}

/** Kişiye yerleşimin verdiği ayarlar. Etiketler (`#aile`, `#kavgacı` ...) hangi dertleri yaşayacağını seçer. */
export interface NpcTuning {
  landmark?: LandmarkId;
  wealth?: number;
  female?: boolean;
  /** Metinlerdeki kısa hitap: "Usta Brom" */
  short?: string;
  /** Unvansız ilk ad: "Brom" */
  given?: string;
  tags?: string[];
  /** Yerleşimin ırkından farklıysa (Yeşilkoru'daki insan elçi gibi) */
  race?: Race;
}

export interface QuestTemplate {
  kind: QuestKind;
  title: string;
  text: string;
  days: number;
  gold: [number, number];
  where?: 'yüz yüze' | 'pano';
  dark?: boolean;
  minTrust?: number;
  rewardNote?: string;
}

/** Bir kişinin dünyaya bakışı: derdin tetiklenmesi için gereken her şey. */
export interface WorldView {
  state: WorldEconomyState;
  s: SettlementSimState;
  id: SettlementId;
  now: number;
  cal: GameCalendarState;
  /** Yiyecek fiyat endeksi (1 = olağan) */
  food: number;
  unrest: number;
  crises: Set<string>;
  /** Yerleşime 30 km içinde baskın aşamasındaki goblin kampı */
  raidCampsNear: number;
  /** Yerleşime 30 km içinde çalma ya da sızma aşamasındaki goblin kampı */
  sneakCampsNear: number;
  /** 25 km içinde aç kurt sürüsü */
  hungryWolvesNear: number;
  herbFill: number;
  badHarvest: boolean;
  /** Ormandaki av bolluğu (1 = başlangıç) */
  gameAbundance: number;
  /** Köy avcılarının av baskısı 0..100 */
  hunterPressure: number;
  /** Herhangi bir yerleşimde salgın var mı */
  plagueAnywhere: boolean;
  /** Irmak ve göl balık stoku (1 = olağan) */
  riverFish: number;
  lakeFish: number;
  /** Şu an yaşayan efsane hayvanların adları (Tek Göz, Ak Geyik, Kara Pençe) */
  legends: string[];
  /** Bölgede orman yangını sürüyor mu */
  wildfire: boolean;
  /** Başka bir yerleşimin yiyecek fiyatı */
  foodAt: (id: SettlementId) => number;
}

export interface VarsEnv {
  state: WorldEconomyState;
  year: number;
  profiles: NpcProfile[];
  /** Arası kötü gerçek bir kişi */
  rival: (p: NpcProfile) => NpcProfile | null;
  /** Bekâr, uygun yaşta gerçek bir kişi */
  sweetheart: (p: NpcProfile) => NpcProfile | null;
  /** Kişinin ırkına uygun, kullanılmamış bir ad */
  freshName: (p: NpcProfile, female: boolean) => string;
}

export type VarsFn = (p: NpcProfile, n: NpcState, rand: () => number, env: VarsEnv) => Record<string, string> | null;

export interface ConcernDef {
  key: string;
  /** Kimler yaşayabilir: kişi id'leri ya da `#etiket` */
  who: string[];
  source: 'dünya' | 'hayat' | 'hedef';
  /** dünya: 0..1 şiddet (0 = dert yok); hayat/hedef: o gün başlama olasılığı */
  trigger: (w: WorldView, p: NpcProfile, n: NpcState) => number;
  /** Dünya kaynaklı dertler, koşul ortadan kalkınca kendiliğinden biter */
  stillValid?: (w: WorldView, p: NpcProfile, n: NpcState) => boolean;
  cooldownDays: number;
  /** Kişinin derdi kendi çözme olasılığı (günlük taban) */
  selfSolve: number;
  /** Görev açılmadan önce beklenen gün */
  questDelay: number;
  quests: QuestTemplate[];
  solvedNote?: string;
  onExpire: { mood: number; wealth?: number; goal?: number; health?: number; note?: string };
  vars?: VarsFn;
  resolveExpire?: (p: NpcProfile, n: NpcState, c: ActiveConcern, rand: () => number) => { note: string; event: boolean; mood?: number };
}

// ---------------------------------------------------------------------------
// Hikâye zincirleri
// ---------------------------------------------------------------------------

export interface ChainWorld {
  state: WorldEconomyState;
  now: number;
  cal: GameCalendarState;
  rand: () => number;
  push: (title: string, detail: string) => void;
  /** Kişiye anı yazar (önem 1–3, herkesin bildiği mi) */
  mem: (id: string, text: string, importance?: number, isPublic?: boolean) => void;
  rel: (a: string, b: string) => number;
  addRel: (a: string, b: string, d: number) => void;
  flag: (id: string, text: string, inactive?: boolean) => void;
  /** Kişinin bayrağı var mı (zincirler birbirinin sonucuna bakabilir) */
  flagged: (id: string) => boolean;
  /** Başka bir zincirin nasıl bittiği (bitmediyse undefined) */
  ending: (chainId: string) => string | undefined;
  npc: (id: string) => NpcState | undefined;
  settlement: (id: SettlementId) => SettlementSimState;
  /** Yerleşimin yönetimini birine verir (veraset kayıtlarına işlenir) */
  setRuler: (sid: SettlementId, id: string, how: string) => void;
}

export interface ChainStage {
  id: string;
  summary: string;
  chance: (w: ChainWorld) => number;
  onEnter: (w: ChainWorld) => void;
  quest?: { giverId: string; template: QuestTemplate };
}

export interface ChainDef {
  id: string;
  title: string;
  settlementId: SettlementId;
  stages: ChainStage[];
}

// ---------------------------------------------------------------------------
// Yerleşim paketi
// ---------------------------------------------------------------------------

export interface SettlementContent {
  id: SettlementId;
  race: Race;
  governance: Governance;
  scale: SettlementScale;
  /** Yerleşimde aynı anda açık durabilecek en çok iş teklifi */
  maxOpenQuests: number;
  life: LifeCycle;
  names: { female: string[]; male: string[] };
  words: SettlementWords;
  npcs: Record<string, NpcTuning>;
  concerns: ConcernDef[];
  goalQuests: Record<string, QuestTemplate[]>;
  goalReached: Record<string, string>;
  /** Başlangıç ilişkileri: [a, b, değer, gizli mi] */
  pairs: [string, string, number, boolean?][];
  chains: ChainDef[];
  /** Yerleşimin yabancılara tutumu (kapı, gözetim, kapalı mekânlar) */
  stranger: StrangerPolicy;
  /** Yerleşim içinde temel ihtiyaçların göreve bağlı ortak karşılanması (yoksa her şey parayla) */
  communal?: CommunalPolicy;
  /** Yerleşime yaklaşırken çevrede görülenler ve karşılaşılanlar (bkz. narrator/approach.ts) */
  approach?: ApproachProfile;
}

/** Yerleşimin çevresinde, kendi başına dolaşan bir yerli (avcı, izci, otacı…) */
export interface ApproachLocal {
  id: string;
  occupation: string;
  look: string;
  traits: string[];
  axes: { cesaret: number; merhamet: number; hirs: number; durustluk: number; sosyallik: number; sadakat: number };
  goal: string;
  goalHint: string;
  role: string;
  weight: number;
  /** Kişinin ırkı (yoldaş kaydındaki gibi: 'elf', 'insan', 'hayvan-kin') */
  race: string;
}

/**
 * Yerleşime yaklaşma: oyuncu yaklaştıkça işaretler belirir, devriye ve yalnız yerliler sıklaşır.
 * Motor yalnızca sayıları uygular; metinler anlatıcıya gider. Metinler yerleşimin adını anmaz
 * (oyuncu henüz bilmiyor olabilir); "{yon}" yerleşimin bulunduğu yönle değiştirilir.
 */
export interface ApproachProfile {
  /** Yerleşimin sınırına bu kadar km yakınken varlığı sezilmeye başlar (işaretlerin maxKm'si de sınıra göredir) */
  radiusKm: number;
  /** Devriye sıklığı çarpanı: sınırda 1, merkeze yaklaştıkça 1 + patrolBoost'a çıkar */
  patrolBoost: number;
  /** Merkeze en yakınken saatte yalnız bir yerliyle karşılaşma olasılığı (%); uzaklaştıkça azalır */
  localsPerHour: number;
  locals: ApproachLocal[];
  /** Yaklaşma işaretleri: maxKm'den yakında fark edilir. stop: yönsüz yürüyüşte durup bakmaya değer */
  signs: { maxKm: number; text: string; stop?: boolean }[];
}

/**
 * Yerleşimin yabancıya bakışı. Motor yalnızca `places`, `fullAt`, `refuseBelow`, `sponsor`
 * ve `exiles` sayılarını uygular; metinler anlatıcıya gider.
 * "Duruş" = yerleşimdeki ün + kefil katkısı (bkz. strangers.ts).
 */
export interface StrangerPolicy {
  stance: 'açık' | 'temkinli' | 'kapalı';
  /** Anlatıcı ve NPC'ler için tek paragraf: yabancıya nasıl bakılır */
  summary: string;
  /** İlk gelişte kapıda olan (boşsa kapı sorgusu yok) */
  gate?: string;
  /** Kapı sorgusunun süresi (dakika) */
  gateMinutes?: number;
  /** Gözetim altındaki yabancının yanına verilen kişi (boşsa eskort yok) */
  watcher?: string;
  /** Mekân başına gereken en düşük duruş; listede olmayan mekân herkese açık */
  places: Partial<Record<LandmarkId, number>>;
  /** Bu duruşa ulaşınca gözetim kalkar, yabancı "kabul" edilir */
  fullAt: number;
  /** Duruş bunun altındaysa kapıdan çevrilir */
  refuseBelow: number;
  /** Güvenilen bir yerlinin (partide ya da güveni ≥40) kefaleti duruşa ne ekler */
  sponsor: number;
  /** Bu kişiler partideyse duruşa eklenen (eksi) değer ve sebebi */
  exiles?: Record<string, { penalty: number; note: string }>;
  /** Başka ırklara bakış (anlatıcı için) */
  races?: string;
  /** Bu yerleşimin bağlı olduğu topluluk (narrator/skills FactionId); o gruptaki ünün duruşa katkısı olur */
  faction?: string;
  /** Hangi hizmet için en az ne gerekir; yoksa hizmet herkese açık (bkz. strangers.ts serviceNeed) */
  services?: Partial<Record<StrangerService, StrangerStatus | 'kefil'>>;
  /** Sınır devriyesi kayıp bir yabancıyı salmaz, şehre götürür ve orada sorgulatır (bkz. narrator/custody.ts) */
  custody?: CustodyPolicy;
}

/**
 * Gözaltı: devriye kayıp yabancıyı şehre götürür, bir yetkili sorgular; sonucu motor zarla verir
 * (kalma izni, insan şehrine rehberle gönderme, sınırdan kovma ya da hapis).
 */
export interface CustodyPolicy {
  /** Sorguyu yapan yetkili (resident id'si varsa adı oradan da bilinir) */
  authority: { id?: string; name: string; title: string; speech: string };
  /** Sorgunun yapıldığı yer (anlatıcı için) */
  where: string;
  /** Yetkilinin sırayla sorduğu sorular */
  questions: string[];
  /** Hapis süresi aralığı (gün) */
  jailDays: [number, number];
  /** Hücre (anlatıcı için) */
  cell: string;
  /** Yabancıyı insan şehrine götüren rehber (anlatıcı için) */
  guide: string;
  /** Rehberin götürebileceği yerleşimler; en yakını seçilir */
  guideTo: SettlementId[];
  /** Kovulan ya da gönderilen yabancı kaç gün kapıdan alınmaz */
  banDays: number;
}

/**
 * Ortak geçim: yerleşim içinde temel ihtiyaçlar (yemek, su) paraya değil göreve bağlı.
 * Ambar, kapıdan geçmiş herkese verir; her pay için görev borcu yazılır, "calis" ile ödenir.
 */
export interface CommunalPolicy {
  /** Anlatıcı için: para ve görev nasıl işler */
  summary: string;
  /** Ambarın adı ve yeri */
  store: string;
  /** Her payın görev karşılığı (dakika) */
  dutyPerShare: number;
  /** Bu kadar görev borcu birikirse ambar önce görevini yapmanı ister (dakika) */
  maxOwed: number;
  /** Gündelik işte ücretin ne kadarı para olarak verilir (0..1); gerisi ortaklığa sayılır */
  wageShare: number;
}

/** Yabancı politikasının kısıtlayabileceği hizmetler */
export type StrangerService = 'ev' | 'ders' | 'pano' | 'oda';
export type StrangerStatus = 'gözetim' | 'kabul';

export const DAY = 24 * 60;

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export const pick = <T,>(arr: T[], rand: () => number): T => arr[Math.floor(rand() * arr.length) % arr.length];

export const HUMAN_LIFE: LifeCycle = {
  ageScale: 1,
  fertileFemale: [18, 42],
  fertileMale: [18, 55],
  birthPerYear: 0.11,
  birthGapDays: 400,
  engageChance: 0.6,
  weddingDelayDays: [35, 65],
  courtAgeGap: 14,
  parentAgeOffset: 26,
  elderAges: [60, 70],
  elderRisk: [0.004, 0.015, 0.05],
  maxKids: 5,
};

export const HUMAN_FEMALE_NAMES = [
  'Edda', 'Tamsin', 'Bryn', 'Ilse', 'Petra', 'Sabine', 'Alma', 'Cora', 'Fenna', 'Mira', 'Greta', 'Lisbet', 'Odile', 'Runa',
  'Agnes', 'Brida', 'Clara', 'Dagny', 'Elin', 'Frida', 'Hedda', 'Isolde', 'Jutta', 'Katrin', 'Lene', 'Maren', 'Nella', 'Rike',
  'Amalie', 'Berta', 'Dora', 'Emma', 'Gisela', 'Hanna', 'Ida', 'Johanna', 'Kaja', 'Linnea', 'Magda', 'Nora', 'Ottilie', 'Selma',
  'Thea', 'Ulla', 'Vera', 'Wilma', 'Yrsa', 'Zelda',
];
export const HUMAN_MALE_NAMES = [
  'Marek', 'Jory', 'Oskar', 'Dunstan', 'Hollis', 'Rowan', 'Wim', 'Bertil', 'Lothar', 'Anselm', 'Gerrit', 'Hugo', 'Ivo', 'Tobin',
  'Albrecht', 'Bastian', 'Conrad', 'Dietmar', 'Emmerich', 'Falk', 'Gunnar', 'Harald', 'Jasper', 'Kaspar', 'Lukas', 'Matthis', 'Niels', 'Ruben',
  'Arne', 'Bodo', 'Cort', 'Eckhart', 'Folke', 'Gregor', 'Henrik', 'Ingo', 'Jannik', 'Klaus', 'Lorenz', 'Moritz', 'Otto', 'Piet',
  'Quint', 'Sigurd', 'Till', 'Ulf', 'Veit', 'Wendel',
];

/** Elfler: yetişkinlik yüz yılda gelir, çocuk nadirdir, nişan mevsimler sürer. */
export const ELF_LIFE: LifeCycle = {
  ageScale: 7,
  fertileFemale: [100, 450],
  fertileMale: [100, 600],
  birthPerYear: 0.012,
  birthGapDays: 365 * 30,
  engageChance: 0.1,
  weddingDelayDays: [150, 300],
  courtAgeGap: 120,
  parentAgeOffset: 250,
  elderAges: [800, 950],
  elderRisk: [0.0003, 0.002, 0.01],
  maxKids: 3,
};

/** Hayvan kulaklılar: insandan biraz erken olgunlaşır, kalabalık ailelerde yaşar, biraz erken yaşlanır. */
export const BEAST_LIFE: LifeCycle = {
  ageScale: 0.9,
  fertileFemale: [17, 40],
  fertileMale: [17, 50],
  birthPerYear: 0.15,
  birthGapDays: 330,
  engageChance: 0.7,
  weddingDelayDays: [25, 50],
  courtAgeGap: 12,
  parentAgeOffset: 24,
  elderAges: [55, 65],
  elderRisk: [0.006, 0.02, 0.06],
  maxKids: 6,
};

export const ELF_FEMALE_NAMES = [
  'Elowen', 'Nimriel', 'Saelis', 'Ilyra', 'Faelwen', 'Thaliel', 'Sylvara', 'Naerith', 'Vaelora', 'Erynne', 'Mirethil',
  'Aelis', 'Lothira', 'Ithiel', 'Seren', 'Calanthe', 'Ylvaine', 'Rhosyn', 'Nessaril', 'Ellisande', 'Tirwen', 'Aurelith',
  'Faewyn', 'Isolwen', 'Maerwen', 'Olythe', 'Sariel', 'Vanyth', 'Yselle', 'Zephiriel',
];
export const ELF_MALE_NAMES = [
  'Faelar', 'Ilvaren', 'Elandor', 'Nirion', 'Tharandil', 'Valerion', 'Sylvaren', 'Lorethil', 'Caerion', 'Maerion',
  'Thessalin', 'Aldaris', 'Eryndil', 'Vaelan', 'Sereth', 'Ithorel', 'Galaeth', 'Rivenar', 'Aerendyl', 'Belanor',
  'Celdrin', 'Daerion', 'Elrith', 'Fenrael', 'Halveth', 'Ilmaris', 'Lysander', 'Orinel', 'Quessir', 'Taelor',
];
export const BEAST_FEMALE_NAMES = [
  'Fenra', 'Rikka', 'Tamsa', 'Vessa', 'Kesta', 'Bryla', 'Sorrel', 'Yara', 'Maska', 'Teska', 'Ashka', 'Velka', 'Zinna',
  'Orla', 'Dessa', 'Kirra', 'Hela', 'Inka', 'Lusa', 'Mavka', 'Pella', 'Rusha', 'Saska', 'Tilla', 'Wenna',
];
export const BEAST_MALE_NAMES = [
  'Torvak', 'Brann', 'Kesh', 'Rook', 'Tallis', 'Dorn', 'Jarro', 'Kell', 'Ravik', 'Tavin', 'Vosk', 'Wyck', 'Bram',
  'Grisk', 'Harlo', 'Korran', 'Asker', 'Bodvar', 'Corvo', 'Drask', 'Erro', 'Fask', 'Hakon', 'Lukka', 'Mordo',
];

/** Cüceler: insanın üç katı kadar yaşar, az çocuk, geç evlilik. */
export const DWARF_LIFE: LifeCycle = {
  ageScale: 3,
  fertileFemale: [40, 140],
  fertileMale: [40, 180],
  birthPerYear: 0.04,
  birthGapDays: 365 * 6,
  engageChance: 0.3,
  weddingDelayDays: [90, 180],
  courtAgeGap: 40,
  parentAgeOffset: 70,
  elderAges: [220, 280],
  elderRisk: [0.001, 0.006, 0.03],
  maxKids: 4,
};

/** Orklar: erken olgunlaşır, sert yaşar, insandan biraz kısa ömürlü. */
export const ORC_LIFE: LifeCycle = {
  ageScale: 0.85,
  fertileFemale: [16, 38],
  fertileMale: [16, 48],
  birthPerYear: 0.14,
  birthGapDays: 340,
  engageChance: 0.65,
  weddingDelayDays: [20, 45],
  courtAgeGap: 12,
  parentAgeOffset: 22,
  elderAges: [50, 62],
  elderRisk: [0.007, 0.025, 0.07],
  maxKids: 6,
};

/** Kuzeyliler: insandır; yalnızca iri ve dayanıklıdırlar. */
export const NORTH_LIFE: LifeCycle = HUMAN_LIFE;

export const DWARF_FEMALE_NAMES = ['Hild', 'Brynja', 'Dagna', 'Ketta', 'Runhild', 'Sigrun', 'Thora', 'Vigdis', 'Gudra', 'Ingrith'];
export const DWARF_MALE_NAMES = ['Thorvald', 'Brokkar', 'Durin', 'Grimvar', 'Hrothgar', 'Kolbeinn', 'Norvi', 'Orvar', 'Torkel', 'Ulvar'];
export const ORC_FEMALE_NAMES = ['Grazka', 'Ushna', 'Borka', 'Krasha', 'Mogra', 'Shagga', 'Urza', 'Vruka', 'Zagra', 'Drekka'];
export const ORC_MALE_NAMES = ['Morug', 'Gorvash', 'Krug', 'Durzag', 'Ghorak', 'Lugdash', 'Narzug', 'Rogash', 'Thrak', 'Urgash'];
export const NORTH_FEMALE_NAMES = ['Astrid', 'Freya', 'Gunnhild', 'Ingrid', 'Ragna', 'Sigrid', 'Solveig', 'Tove', 'Yrsa', 'Eira'];
export const NORTH_MALE_NAMES = ['Ulfrik', 'Bjorn', 'Eirik', 'Gunnar', 'Halvar', 'Leif', 'Ragnvald', 'Sten', 'Torolf', 'Vidar'];

export const LIFE_BY_RACE: Record<Race, LifeCycle> = {
  insan: HUMAN_LIFE,
  elf: ELF_LIFE,
  'hayvan-soylu': BEAST_LIFE,
  cüce: DWARF_LIFE,
  ork: ORC_LIFE,
  kuzeyli: NORTH_LIFE,
};
export const NAMES_BY_RACE: Record<Race, { female: string[]; male: string[] }> = {
  insan: { female: HUMAN_FEMALE_NAMES, male: HUMAN_MALE_NAMES },
  elf: { female: ELF_FEMALE_NAMES, male: ELF_MALE_NAMES },
  'hayvan-soylu': { female: BEAST_FEMALE_NAMES, male: BEAST_MALE_NAMES },
  cüce: { female: DWARF_FEMALE_NAMES, male: DWARF_MALE_NAMES },
  ork: { female: ORC_FEMALE_NAMES, male: ORC_MALE_NAMES },
  kuzeyli: { female: NORTH_FEMALE_NAMES, male: NORTH_MALE_NAMES },
};
