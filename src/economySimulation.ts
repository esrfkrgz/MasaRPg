import { START_YEAR_YS } from './lore';
import { formatMoneyCompact } from './currency';
import { collectWildlifeReports, getHuntingYieldMultiplier, stepEcology, tallyWildlifeLoss } from './ecologySim';
import {
  DEFAULT_CAMP_AGGRESSION,
  isCampInRaidStage,
  onCampRaidSucceeded,
  planGoblinFission,
  stepGoblinEcology,
} from './goblinEcology';
import {
  ActiveCrisis,
  ActiveFestival,
  HarvestYear,
  RefugeeGroup,
  createInitialPriceIndex,
  getHarvestMultiplier,
  stepCityLife,
} from './cityLife';
import { Rumor, addRumor, spreadRumorsByCaravan, stepRumorNetwork } from './rumorNetwork';
import {
  INITIAL_GAME_MINUTES,
  MINUTES_PER_DAY,
  SeasonId,
  getGameCalendar,
} from './gameTime';
import {
  CampRaidTarget,
  CivilizedHubId,
  GOBLIN_CAMP_SORTIE_RADIUS_KM,
  GOBLIN_CAMP_WALK_RADIUS_KM,
  GoblinCampCandidate,
  getCampRaidTargets,
  getEligibleGoblinCampHexes,
  getForestQuestHexes,
  getPatrolCoverageAt,
} from './goblinCampGeo';
import {
  GuildEconomyBridge,
  GuildSystemState,
  createInitialGuildState,
  openCampRumorQuestFromRaid,
  openMajorDefenseQuest,
  openCaravanEscortQuest,
  stepGuildSystem,
} from './guildSimulation';
import {
  GRID_COLS,
  GRID_ROWS,
  getHexNeighbors,
  hexDistanceKm,
  hexKey,
  hexToCenter,
} from './mapGrid';
import { NAMED_REGIONS, WALLED_CITIES } from './worldData';
import { stepNpcLife, type NpcQuest, type NpcState } from './npcLife';
import { ensureGuildRoster } from './guildMembers';
import { recordNotableFate, takeNotableRecruit, type NotableState } from './notables';
import type { SocialState } from './npcSocial';
import { stepStoryChains, type StoryChainState } from './storyChains';
import { stepSettlementPolitics, type NpcTrip, type RulerRecord } from './settlementPolitics';
import { getAtlasHexSample } from './worldTerrainAtlas';
import { activeHome, getFishYield, isDormant, legendOf, onPredatorSlain, stepNatureLife, type NatureState } from './natureLife';

export type GoodId = 'tahil' | 'et' | 'tuz' | 'odun' | 'demir' | 'ozel';

export type SettlementId =
  | 'altinova'
  | 'yesilkoru'
  | 'camliyuva'
  | 'basakbuku'
  | 'sogutcay'
  | 'goblin-ini';

export type TradeEndpointId = SettlementId | 'dis-kita';

export type TradeRouteId =
  | 'basakbuku-sogutcay'
  | 'sogutcay-altinova'
  | 'altinova-camliyuva'
  | 'camliyuva-yesilkoru'
  | 'dogu-kervan-yolu';

export type StewardshipPolicyId =
  | 'balanced'
  | 'prioritize_grain'
  | 'shift_to_meat'
  | 'winter_caution'
  | 'bridge_relay'
  | 'raider_lair';

export interface GoodMeta {
  id: GoodId;
  label: string;
  shortLabel: string;
  unit: string;
}

export const GOOD_LIST: GoodMeta[] = [
  { id: 'tahil', label: 'Tahıl ve Un', shortLabel: 'Tahıl', unit: 'çuval' },
  { id: 'et', label: 'Av Eti ve Balık', shortLabel: 'Et/Balık', unit: 'fıçı' },
  { id: 'tuz', label: 'Kaya Tuzu', shortLabel: 'Tuz', unit: 'yük' },
  { id: 'odun', label: 'Odun ve Kereste', shortLabel: 'Odun', unit: 'tomruk' },
  { id: 'demir', label: 'Demir ve Alet', shortLabel: 'Demir', unit: 'sandık' },
  { id: 'ozel', label: 'Zanaat Malları', shortLabel: 'Zanaat Malı', unit: 'balya' },
];

export const SETTLEMENT_NAMES: Record<TradeEndpointId, string> = {
  altinova: 'Altınova',
  yesilkoru: 'Yeşilkoru',
  camliyuva: 'Çamlıyuva',
  basakbuku: 'Başakbükü',
  sogutcay: 'Söğütçay',
  'goblin-ini': 'Goblin İni',
  'dis-kita': 'Doğu Kervanı',
};

export const POLICY_META: Record<
  StewardshipPolicyId,
  { label: string; summary: string }
> = {
  balanced: {
    label: 'Dengeli Yönetim',
    summary:
      'Ambarlar sağlıklı düzeyde; tüm ticaret kalemleri normal dengede akıyor.',
  },
  prioritize_grain: {
    label: 'Tahıl İthalatına Öncelik',
    summary:
      'Tahıl stoğunu dengelemek için buğday alımı artırıldı; zanaat malları ithalatı geçici olarak kısıldı.',
  },
  shift_to_meat: {
    label: 'Av Eti ve Balığa Yönelim',
    summary:
      'Tahıl köylerinin kapasitesi sınırda olduğundan beslenme dengesi Çamlıyuva av eti ve Söğütçay balığıyla destekleniyor.',
  },
  winter_caution: {
    label: 'Kış İhtiyatı',
    summary:
      'Soğuk mevsimde ambarlar planlı kullanılıyor; yakacak odun, et ve temel gıda stokları korunuyor.',
  },
  bridge_relay: {
    label: 'Aracı Köprü Dengesi',
    summary:
      'Altınova ile Yeşilkoru arasındaki kaya tuzu, kürk ve elf zanaatı akışı dengeleniyor.',
  },
  raider_lair: {
    label: 'Dağınık Sürü Düzeni',
    summary:
      'Düzenli ticaret yapmaz; çevre geçitlerden toplama ve baskınla beslenir.',
  },
};

export type StockRecord = Record<GoodId, number>;

export interface ActiveShipment {
  id: number;
  routeId: TradeRouteId;
  routeLabel: string;
  transportLabel: string;
  from: TradeEndpointId;
  to: TradeEndpointId;
  cargo: Partial<StockRecord>;
  departMinutes: number;
  arriveMinutes: number;
  reason?: string;
}

export interface CompletedTradeRecord {
  id: number;
  routeId: TradeRouteId;
  routeLabel: string;
  from: TradeEndpointId;
  to: TradeEndpointId;
  cargo: Partial<StockRecord>;
  completedAtMinutes: number;
  timestampLabel: string;
  reason?: string;
}

export interface SettlementSimState {
  id: SettlementId;
  population: number;
  maxPopulation: number;
  /** Fractional accumulator for realistic smooth population changes */
  popAccumulator: number;
  /** Rolling 30-day births & deaths for clean UI readout */
  recentBirths: number;
  recentDeaths: number;
  happiness: number; // 0..100
  crimeRate: number; // 0..100
  /** Multi-day food surplus momentum (0..100) driving long-term happiness & low crime */
  foodSurplusMomentum: number;
  /** Current days of combined food (tahil + et) stored */
  foodDaysCover: number;
  /** Captives held in goblin lairs (0 for civilized settlements) */
  captives: number;
  /** Fractional accumulator for captive attrition under harsh cavern conditions */
  captiveAttritionAcc: number;
  /** Raid aggression level 0..100 for goblin lairs (0 for civilized settlements) */
  aggression: number;
  /** True when lair food storage is near/pushing past capacity, accelerating growth */
  foodOverflowActive: boolean;
  /** Realistic small illness rate percentage (0.20% .. 1.25% for civilized hubs; 0 for goblin-ini) */
  illnessRatePct: number;
  /** Medicinal herb / remedy stock in bundles */
  medicinalHerbStock: number;
  medicinalHerbCapacity: number;
  policy: StewardshipPolicyId;
  stocks: StockRecord;
  capacity: StockRecord;
  /** Reserve floor each settlement protects before exporting */
  reserveFloor: StockRecord;
  /** Daily net change estimate per commodity (production - consumption) */
  dailyNet: StockRecord;
  /** Mal başına fiyat endeksi (1.0 = olağan). `cityLife.ts` günlük günceller. */
  priceIndex?: StockRecord;
  /** Ekmek fiyatı bandı (0 olağan, 1 pahalı, 2 çok pahalı); olay tekrarını önler. */
  priceBand?: number;
  /** Halkın huzursuzluğu 0..100 (pahalılık, mutsuzluk, salgın, mülteci). */
  unrest?: number;
  /** Süren krizler (salgın, yangın, hırsızlık dalgası, karaborsa, isyan). */
  crises?: ActiveCrisis[];
  /** Süren şenlik. */
  festival?: ActiveFestival;
  /** Köy çevresinde goblin tehdidinin üst üste sürdüğü gün sayısı (mülteci tetiği). */
  threatDays?: number;
}

export type WorldEventKind =
  | 'trade_depart'
  | 'trade_arrive'
  | 'policy_change'
  | 'season_change'
  | 'stock_alert'
  | 'civic'
  | 'personal'
  | 'raid'
  | 'quest'
  | 'goblin_fission'
  | 'predator_descent'
  | 'wildlife_boom'
  | 'wildlife_famine'
  | 'goblin_leader'
  | 'goblin_activity'
  | 'market'
  | 'crisis'
  | 'festival'
  | 'npc';

export interface WorldEvent {
  id: number;
  kind: WorldEventKind;
  atMinutes: number;
  timestampLabel: string;
  title: string;
  detail: string;
  settlementId?: SettlementId;
}

export interface RouteDangerState {
  recentRaids: number;
  dangerUntilMinutes: number;
  escortBonusUntilMinutes: number;
  isDangerous: boolean;
}

export interface GoblinCampState {
  id: number;
  name: string;
  col: number;
  row: number;
  x: number;
  y: number;
  terrain: 'forest' | 'mountain' | 'plains';
  regionLabel: string;
  createdAtMinutes: number;
  population: number;
  growthAcc: number;
  foodStock: number;
  foodCapacity: number;
  captives: number;
  captiveAttritionAcc: number;
  lootCopper: number;
  valuables: number;
  raidCount: number;
  notoriety: number;
  distantRaidExposure: number;
  nextRaidCheckAt: number;
  nextPatrolCheckAt: number;
  nearestCityId: CivilizedHubId;
  nearestCityDistKm: number;
  statusNote: string;
  /** Davranış aşaması: hayvan çalma → köye sızma → açık baskın (geri dönüşlü). */
  stage?: 'steal' | 'infiltrate' | 'raid';
  /** Kamp saldırganlığı 0..100 (Goblin İni'nin saldırganlığından ayrı). */
  aggression?: number;
  /** Hobgoblin lider var mı (bir kez çıkınca sürü erimedikçe kalır). */
  hasHobgoblin?: boolean;
  /** Hobgoblin liderin adı */
  hobgoblinName?: string;
  /** Çalınan toplam erzak. */
  stolenFood?: number;
  /** Yaban sürüsünden hayvan kaçırma birikimi. */
  stealAcc?: number;
  /** Esirlerin Goblin İni'ne götürülme birikimi. */
  captiveTransferAcc?: number;
  /** Bu zamana kadar kamp yeniden bölünemez. */
  splitCooldownUntil?: number;
}

export type WeatherId = 'clear' | 'rain' | 'storm' | 'snow';

export const WEATHER_META: Record<
  WeatherId,
  {
    label: string;
    shortLabel: string;
    movePenalty: number;
    moistureDelta: number;
    accessDelta: number;
    foragingMult: number;
  }
> = {
  clear: {
    label: 'Açık Gökyüzü',
    shortLabel: 'Açık',
    movePenalty: 1.0,
    moistureDelta: -2,
    accessDelta: 4,
    foragingMult: 1.0,
  },
  rain: {
    label: 'Yağmurlu',
    shortLabel: 'Yağmur',
    movePenalty: 1.07,
    moistureDelta: 12,
    accessDelta: -8,
    foragingMult: 0.92,
  },
  storm: {
    label: 'Şiddetli Sağanak & Fırtına',
    shortLabel: 'Fırtına',
    movePenalty: 1.18,
    moistureDelta: 18,
    accessDelta: -18,
    foragingMult: 0.74,
  },
  snow: {
    label: 'Karlı & Ayaz',
    shortLabel: 'Karlı',
    movePenalty: 1.16,
    moistureDelta: 6,
    accessDelta: -20,
    foragingMult: 0.65,
  },
};

export interface RoadConditionState {
  integrityPct: number;
  label: 'Açık' | 'Çamurlu' | 'Karlı / Buzlu' | 'Bozuk';
}

export type WildlifeKind = 'deer_herd' | 'boar_sounder' | 'wolf_pack' | 'bear' | 'lynx';

export interface WildlifeGroupState {
  id: string;
  name: string;
  kind: WildlifeKind;
  category: 'herbivore' | 'predator';
  col: number;
  row: number;
  x: number;
  y: number;
  homeCol: number;
  homeRow: number;
  count: number;
  aggression: number; // 0..100
  hunger: number; // 0..100
  calmUntilMinutes: number;
  lastMovedAt: number;
  statusNote: string;
  /** Doğum birikimi (kesirli); `stepEcology` yazar. */
  reproductionAcc?: number;
  /** Ölüm/av kaybı birikimi (kesirli). */
  mortalityAcc?: number;
  /** Kurtlar için son günlerin tokluk ortalaması 0..1. */
  fedRatio?: number;
  /** Kurt: son batının yılı ve büyüklüğü; kurt başına düşen av (ecologySim) */
  litterYear?: number;
  lastLitter?: number;
  preyPerWolf?: number;
  /** Son doğa raporundaki sayı (olay üretmek için). */
  lastReportedCount?: number;
  /** Son rapordan bu yana kayıplar, nedenine göre. */
  lossTally?: Partial<Record<'hunters' | 'wolves' | 'winter' | 'goblins', number>>;
  /** Yaz otlağı (mevsimlik göç); yoksa ev kullanılır */
  summerCol?: number;
  summerRow?: number;
  /** Ayı kış uykusunda */
  hibernating?: boolean;
  /** Köylere kaç kez dadandı (ayı) */
  raids?: number;
}

export type RuralWorkId = 'basakbuku' | 'sogutcay' | 'camliyuva';

export type RuralWorkStatus =
  | 'working'
  | 'sheltered_night'
  | 'sheltered_threat'
  | 'weather_slowed';

export interface RuralWorkState {
  settlementId: RuralWorkId;
  activityLabel: string;
  status: RuralWorkStatus;
  statusLabel: string;
  efficiency: number; // 0.7..1.05
  threatSource?: string;
}

export interface WorldEconomyState {
  lastSimMinutes: number;
  nextShipmentId: number;
  nextEventId: number;
  nextCampId: number;
  rngState: number;
  lastSeason: SeasonId;
  lastYear: number;
  weather: WeatherId;
  weatherUntilMinutes: number;
  nextNatureStepAt: number;
  lastAlertAt: Record<string, number>;
  lastPopMilestone: Record<SettlementId, number>;
  nextGoblinRaidCheckAt: number;
  nextCampSpawnCheckAt: number;
  nextRegionalDefenseCheckAt: number;
  predatorActivity: number; // 0..100 (higher in winter woods)
  predatorCalmedUntilMinutes: number;
  routeDanger: Record<TradeRouteId, RouteDangerState>;
  roadCondition: Record<TradeRouteId, RoadConditionState>;
  wildlifeGroups: WildlifeGroupState[];
  ruralWork: Record<RuralWorkId, RuralWorkState>;
  /** Sparse map of forest hex keys with richness < 1.0 (0.18..0.99) */
  hexHerbRichness: Record<string, number>;
  settlements: Record<SettlementId, SettlementSimState>;
  goblinCamps: GoblinCampState[];
  guild: GuildSystemState;
  activeShipments: ActiveShipment[];
  recentTrades: CompletedTradeRecord[];
  /** Chronological world chronicle (newest first) */
  events: WorldEvent[];
  /** Next scheduled dispatch time (in game minutes) per route */
  nextDispatchAt: Record<TradeRouteId, number>;
  /** Köy avcılarının av baskısı 0..100 */
  hunterPressure?: number;
  /** Otçul bolluğu (1.0 = başlangıç düzeyi); avcı verimini etkiler */
  gameAbundance?: number;
  /** Söylenti ağı */
  rumors?: Rumor[];
  nextRumorId?: number;
  /** Goblin tehdidinden şehre sığınan köylüler */
  refugees?: RefugeeGroup[];
  /** Bu yılın hasat durumu (bereketli, olağan, zayıf, kuraklık) */
  harvest?: HarvestYear;
  /** Ana kişilerin (lider aile, kartlı sakin) simülasyonda doğan çocukları (notables.ts) */
  notables?: NotableState;
  /** Adı olan kişilerin iç durumu (npcLife.ts) */
  npcs?: Record<string, NpcState>;
  /** Kişilerin verdiği iş teklifleri */
  npcQuests?: NpcQuest[];
  nextNpcQuestId?: number;
  /** Kişiler arası ilişkiler, flörtler (npcSocial.ts) */
  npcSocial?: SocialState;
  /** Kişilerin kalıcı durumu: "görevden alındı", "kayıp" ... */
  /** Borçlar, iş sözleri, bilinen sırlar: kim kimin zor durumunu elinde tutuyor (leverage.ts) */
  leverages?: import('./leverage').Leverage[];
  /** Darlığından yararlanılan ya da oyuncuya darlığında yardım eden kişi ve bunun etkisinin biteceği an */
  needTies?: Record<string, number>;
  /** Oyuncunun sıkıştırdığı, bunu unutmayan kişiler */
  grudges?: { id: string; sid: SettlementId; at: number }[];
  leverageDay?: number;
  npcFlags?: Record<string, { text: string; inactive?: boolean; at: number; /** Geçici yokluk (zindan, sürgün): bu andan sonra kayıt kalkar */ until?: number }>;
  /** Sırlardan doğan hikâye zincirleri (storyChains.ts) */
  storyChains?: Record<string, StoryChainState>;
  /** Veraset sonrası yerleşimi kimin yönettiği (yoksa lider ailenin yöneticisi) */
  rulers?: Partial<Record<SettlementId, RulerRecord>>;
  /** Yerleşim büyüyünce gelen yeni sakinler (id → geliş anı) */
  arrivedNewcomers?: Record<string, number>;
  /** Başka bir yerleşimde bulunan gezgin kişiler */
  npcTravel?: Record<string, NpcTrip>;
  /** Oyuncunun her yerleşimdeki ünü (-100..100) */
  reputation?: Partial<Record<SettlementId, number>>;
  /** Oyuncunun kötü işlerinin kalıcı lekesi (ünün tavanını düşürür) */
  reputationScar?: Partial<Record<SettlementId, number>>;
  /** Oyuncunun yerleşim kapısındaki durumu: yoksa henüz kapıdan geçmedi (bkz. strangers.ts) */
  strangerStatus?: Partial<Record<SettlementId, 'gözetim' | 'kabul'>>;
  /** Kapıdan çevrildiyse yeniden sorgulanabileceği an (bkz. strangers.ts) */
  strangerRefused?: Partial<Record<SettlementId, number>>;
  /** Sınır devriyesinin oyuncu hakkında kapıya ilettiği söz (-10..10) ve anı (bkz. npcMind.ts, strangers.ts) */
  patrolWord?: Partial<Record<SettlementId, { v: number; at: number }>>;
  /** Devriyenin yakaladığı yabancının gözaltı süreci (bkz. narrator/custody.ts) */
  custody?: {
    sid: SettlementId;
    stage: 'escort' | 'sorgu' | 'hapis' | 'rehber' | 'kov';
    at: number;
    /** Devriyenin kanısı (-10..10) */
    patrol: number;
    /** Sorgudaki cevapların toplam etkisi */
    score: number;
    answers: number;
    /** Oyuncunun ekranda gördüğü soru sayısı; sorulmamış soruya cevap sayılmaz */
    asked?: number;
    bound: boolean;
    until?: number;
    to?: SettlementId;
  };
  /** Ortak geçimli yerleşimlerde birikmiş görev borcu (dakika) */
  communalOwed?: Partial<Record<SettlementId, number>>;
  /** Oyuncunun partisinde yolculuk eden sakinler (id → katılma anı): simülasyonda "yolda" sayılır */
  withPlayer?: Record<string, number>;
  /** Oyuncunun loncadaki kaydı (narrator/guildPlayer.ts) */
  playerGuild?: PlayerGuildState;
  /** Yerleşimin büyüme/gerileme eğilimi: art arda iyi ve kötü gün sayıları */
  /** Yaşayan doğa: küçük av, balık, efsane hayvanlar, orman yangını (bkz. natureLife.ts) */
  nature?: NatureState;
  settlementTrend?: Partial<Record<SettlementId, { good: number; bad: number }>>;
}

/** Oyuncunun Maceracılar Loncası kaydı */
export interface PlayerGuildState {
  registered: boolean;
  rank: 'C' | 'B' | 'A';
  completed: number;
  /** Oyuncunun üstlendiği lonca ilanı */
  activeQuestId?: number;
  /** İlan için yapılanlar: hedefe varıldı, ot toplandı, yırtıcı öldürüldü */
  reachedTarget?: boolean;
  herbs?: number;
  slain?: number;
  takenAt?: number;
}

interface SettlementEconomyConfig {
  initialPop: number;
  maxPop: number;
  initialHappiness: number;
  initialCrime: number;
  stocks: StockRecord;
  capacity: StockRecord;
  reserveFloor: StockRecord;
  /** Base daily production in warm seasons */
  warmProd: StockRecord;
  /** Base daily production in winter */
  winterProd: StockRecord;
  /** Base daily consumption at initialPop in warm seasons */
  warmCons: StockRecord;
  /** Base daily consumption at initialPop in winter */
  winterCons: StockRecord;
}

const SETTLEMENT_CONFIGS: Record<SettlementId, SettlementEconomyConfig> = {
  altinova: {
    initialPop: 10000,
    maxPop: 10250,
    initialHappiness: 74,
    initialCrime: 9,
    stocks: { tahil: 680, et: 290, tuz: 920, odun: 460, demir: 380, ozel: 310 },
    capacity: { tahil: 2700, et: 680, tuz: 1800, odun: 1100, demir: 750, ozel: 680 },
    reserveFloor: { tahil: 260, et: 95, tuz: 280, odun: 180, demir: 120, ozel: 90 },
    // Local north fields + nearby creek fishing & woodland hunting supplement village & continental grain
    warmProd: { tahil: 27, et: 11, tuz: 68, odun: 5, demir: 22, ozel: 12 },
    winterProd: { tahil: 5, et: 6, tuz: 64, odun: 3, demir: 20, ozel: 10 },
    warmCons: { tahil: 42, et: 15, tuz: 12, odun: 16, demir: 12, ozel: 10 },
    winterCons: { tahil: 36, et: 17, tuz: 14, odun: 28, demir: 11, ozel: 11 },
  },
  yesilkoru: {
    initialPop: 12000,
    maxPop: 12300,
    initialHappiness: 81,
    initialCrime: 4,
    stocks: { tahil: 860, et: 340, tuz: 155, odun: 640, demir: 410, ozel: 680 },
    capacity: { tahil: 1200, et: 540, tuz: 260, odun: 900, demir: 650, ozel: 1100 },
    reserveFloor: { tahil: 320, et: 110, tuz: 45, odun: 240, demir: 140, ozel: 200 },
    // Self-sufficient forest orchards & lake fish; much lower salt consumption than human cities
    warmProd: { tahil: 46, et: 19, tuz: 1, odun: 24, demir: 20, ozel: 36 },
    winterProd: { tahil: 30, et: 13, tuz: 0.5, odun: 20, demir: 22, ozel: 42 },
    warmCons: { tahil: 42, et: 16, tuz: 3, odun: 18, demir: 12, ozel: 16 },
    winterCons: { tahil: 38, et: 15, tuz: 3.5, odun: 24, demir: 12, ozel: 18 },
  },
  camliyuva: {
    initialPop: 2200,
    maxPop: 2320,
    initialHappiness: 76,
    initialCrime: 7,
    stocks: { tahil: 175, et: 225, tuz: 165, odun: 290, demir: 110, ozel: 295 },
    capacity: { tahil: 820, et: 480, tuz: 480, odun: 620, demir: 280, ozel: 620 },
    reserveFloor: { tahil: 65, et: 80, tuz: 55, odun: 110, demir: 38, ozel: 90 },
    // Hunters, furriers, herb gatherers; winter furs & game meat surge; relies on Altınova for ironwork
    warmProd: { tahil: 8, et: 24, tuz: 0, odun: 16, demir: 1, ozel: 22 },
    winterProd: { tahil: 3, et: 28, tuz: 0, odun: 14, demir: 1, ozel: 34 },
    warmCons: { tahil: 12, et: 11, tuz: 6, odun: 11, demir: 5, ozel: 7 },
    winterCons: { tahil: 11, et: 12, tuz: 7, odun: 16, demir: 5, ozel: 8 },
  },
  basakbuku: {
    initialPop: 220,
    maxPop: 240,
    initialHappiness: 75,
    initialCrime: 5,
    stocks: { tahil: 265, et: 48, tuz: 46, odun: 82, demir: 34, ozel: 42 },
    capacity: { tahil: 560, et: 130, tuz: 130, odun: 440, demir: 100, ozel: 110 },
    reserveFloor: { tahil: 95, et: 20, tuz: 18, odun: 34, demir: 14, ozel: 14 },
    // Flour & grain powerhouse in warm months (has real capacity cap!); winter slows mill, needs firewood
    warmProd: { tahil: 34, et: 3, tuz: 0, odun: 2, demir: 0, ozel: 4 },
    winterProd: { tahil: 9, et: 3, tuz: 0, odun: 1, demir: 0, ozel: 5 },
    warmCons: { tahil: 6, et: 2, tuz: 2, odun: 4, demir: 2, ozel: 2 },
    winterCons: { tahil: 6, et: 3, tuz: 2, odun: 8, demir: 1.5, ozel: 2 },
  },
  sogutcay: {
    initialPop: 180,
    maxPop: 198,
    initialHappiness: 73,
    initialCrime: 6,
    stocks: { tahil: 74, et: 138, tuz: 52, odun: 240, demir: 32, ozel: 38 },
    capacity: { tahil: 480, et: 320, tuz: 160, odun: 540, demir: 110, ozel: 110 },
    reserveFloor: { tahil: 32, et: 42, tuz: 18, odun: 85, demir: 12, ozel: 14 },
    // Smoked river fish & timber in warm months; winter shifts heavily to firewood & mine pit-props
    warmProd: { tahil: 2, et: 19, tuz: 0, odun: 24, demir: 0, ozel: 2 },
    winterProd: { tahil: 1, et: 8, tuz: 0, odun: 36, demir: 0, ozel: 2 },
    warmCons: { tahil: 6, et: 4, tuz: 3, odun: 5, demir: 2, ozel: 2 },
    winterCons: { tahil: 6, et: 4, tuz: 2.5, odun: 8, demir: 2, ozel: 2 },
  },
  'goblin-ini': {
    initialPop: 540,
    maxPop: 860,
    initialHappiness: 0,
    initialCrime: 0,
    // Goblin lairs only track a single food stockpile; salt comes from the earth and wood is plentiful nearby
    stocks: { tahil: 0, et: 108, tuz: 0, odun: 0, demir: 0, ozel: 0 },
    capacity: { tahil: 1, et: 185, tuz: 1, odun: 1, demir: 1, ozel: 1 },
    reserveFloor: { tahil: 0, et: 42, tuz: 0, odun: 0, demir: 0, ozel: 0 },
    // Bare-minimum subsistence hunting around the cliffs & forest; winter or horde growth quickly creates food pressure
    warmProd: { tahil: 0, et: 12.2, tuz: 0, odun: 0, demir: 0, ozel: 0 },
    winterProd: { tahil: 0, et: 8.6, tuz: 0, odun: 0, demir: 0, ozel: 0 },
    warmCons: { tahil: 0, et: 12.6, tuz: 0, odun: 0, demir: 0, ozel: 0 },
    winterCons: { tahil: 0, et: 11.8, tuz: 0, odun: 0, demir: 0, ozel: 0 },
  },
};

function nextRand(state: WorldEconomyState): number {
  // Deterministic Mulberry-style LCG so simulation stays smooth and reproducible
  state.rngState = (state.rngState * 1664525 + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function zeroStocks(): StockRecord {
  return { tahil: 0, et: 0, tuz: 0, odun: 0, demir: 0, ozel: 0 };
}

function getSeasonFactor(season: SeasonId, warmVal: number, winterVal: number): number {
  if (season === 'winter') return winterVal;
  if (season === 'autumn') return warmVal * 1.12; // Autumn harvest & stockpiling boost
  if (season === 'spring') return warmVal * 0.95 + winterVal * 0.05;
  return warmVal;
}

function computeFoodDaysCover(s: SettlementSimState, season: SeasonId): number {
  const cfg = SETTLEMENT_CONFIGS[s.id];
  const popRatio = s.population / cfg.initialPop;
  const consE = getSeasonFactor(season, cfg.warmCons.et, cfg.winterCons.et) * popRatio;
  if (s.id === 'goblin-ini') {
    return s.stocks.et / Math.max(1, consE);
  }
  const consT = getSeasonFactor(season, cfg.warmCons.tahil, cfg.winterCons.tahil) * popRatio;
  const dailyFoodNeed = Math.max(1, consT + consE);
  return (s.stocks.tahil + s.stocks.et * 1.15) / dailyFoodNeed;
}

function evaluatePolicy(
  s: SettlementSimState,
  basakbuku: SettlementSimState,
  season: SeasonId
): StewardshipPolicyId {
  if (s.id === 'goblin-ini') return 'raider_lair';
  if (s.id === 'camliyuva') {
    if (season === 'winter' && s.stocks.tahil < s.capacity.tahil * 0.36) {
      return 'winter_caution';
    }
    return 'bridge_relay';
  }

  const grainRatio = s.stocks.tahil / s.capacity.tahil;
  const villageGrainHeadroom = basakbuku.stocks.tahil - basakbuku.reserveFloor.tahil;

  if (s.id === 'altinova') {
    if (grainRatio < 0.42) {
      // If Başakbükü is near its capacity floor, pivot stewardship toward game meat & smoked fish!
      if (villageGrainHeadroom < 45) {
        return 'shift_to_meat';
      }
      return 'prioritize_grain';
    }
    if (season === 'winter') return 'winter_caution';
    return 'balanced';
  }

  if (season === 'winter') return 'winter_caution';
  if (grainRatio < 0.35 && s.id !== 'basakbuku') return 'prioritize_grain';
  return 'balanced';
}

const INITIAL_HEALTH_HERBS: Record<
  SettlementId,
  { illness: number; stock: number; cap: number; warmForage: number; winterForage: number }
> = {
  altinova: { illness: 0.32, stock: 48, cap: 80, warmForage: 0.5, winterForage: 0.18 },
  // Elfler otun ustasıdır: korunun ay yosunu tarhları ve şifahane bahçeleri büyük bir şehri de besler
  yesilkoru: { illness: 0.24, stock: 90, cap: 140, warmForage: 5.6, winterForage: 3.4 },
  camliyuva: { illness: 0.28, stock: 36, cap: 55, warmForage: 2.1, winterForage: 1.3 },
  basakbuku: { illness: 0.30, stock: 22, cap: 36, warmForage: 0.65, winterForage: 0.28 },
  sogutcay: { illness: 0.31, stock: 20, cap: 36, warmForage: 0.7, winterForage: 0.3 },
  'goblin-ini': { illness: 0, stock: 0, cap: 1, warmForage: 0, winterForage: 0 },
};

function createInitialSettlement(id: SettlementId): SettlementSimState {
  const cfg = SETTLEMENT_CONFIGS[id];
  const hh = INITIAL_HEALTH_HERBS[id];
  const s: SettlementSimState = {
    id,
    population: cfg.initialPop,
    maxPopulation: cfg.maxPop,
    popAccumulator: 0,
    recentBirths: 0,
    recentDeaths: 0,
    happiness: cfg.initialHappiness,
    crimeRate: cfg.initialCrime,
    foodSurplusMomentum: id === 'goblin-ini' ? 50 : 68,
    foodDaysCover: 18,
    captives: id === 'goblin-ini' ? 4 : 0,
    captiveAttritionAcc: 0,
    aggression: id === 'goblin-ini' ? 38 : 0,
    foodOverflowActive: false,
    illnessRatePct: hh.illness,
    medicinalHerbStock: hh.stock,
    medicinalHerbCapacity: hh.cap,
    policy:
      id === 'camliyuva'
        ? 'bridge_relay'
        : id === 'goblin-ini'
          ? 'raider_lair'
          : 'balanced',
    stocks: { ...cfg.stocks },
    capacity: { ...cfg.capacity },
    reserveFloor: { ...cfg.reserveFloor },
    dailyNet: zeroStocks(),
    priceIndex: createInitialPriceIndex(),
    priceBand: 0,
    unrest: 0,
    crises: [],
    threatDays: 0,
  };
  s.foodDaysCover = computeFoodDaysCover(s, 'spring');
  for (const g of GOOD_LIST) {
    s.dailyNet[g.id] = Number((cfg.warmProd[g.id] - cfg.warmCons[g.id]).toFixed(1));
  }
  return s;
}

export function createInitialWorldEconomy(): WorldEconomyState {
  const settlements: Record<SettlementId, SettlementSimState> = {
    altinova: createInitialSettlement('altinova'),
    yesilkoru: createInitialSettlement('yesilkoru'),
    camliyuva: createInitialSettlement('camliyuva'),
    basakbuku: createInitialSettlement('basakbuku'),
    sogutcay: createInitialSettlement('sogutcay'),
    'goblin-ini': createInitialSettlement('goblin-ini'),
  };

  // Seed a few already-underway caravans/carts at Day 1 07:00 so the realm feels alive immediately
  // Scale reference: Söğütçay ↔ Altınova (~392 px, ~27 km) = 1 walking day (~24h loaded wagon)
  const seededShipments: ActiveShipment[] = [
    {
      id: 1,
      routeId: 'sogutcay-altinova',
      routeLabel: 'Irmak Köyü Yolu',
      transportLabel: 'Kuzey Köy Arabası',
      from: 'sogutcay',
      to: 'altinova',
      cargo: { tahil: 36, et: 18, odun: 26 },
      departMinutes: INITIAL_GAME_MINUTES - 15 * 60,
      arriveMinutes: INITIAL_GAME_MINUTES + 9 * 60, // ~24h total (~1 gün)
      reason: 'Kuzey köylerinden gıda ve kereste',
    },
    {
      id: 2,
      routeId: 'altinova-camliyuva',
      routeLabel: 'Çamlıyuva Patikası',
      transportLabel: 'Tuz ve Demir Arabası',
      from: 'altinova',
      to: 'camliyuva',
      cargo: { tuz: 46, demir: 18, tahil: 18 },
      departMinutes: INITIAL_GAME_MINUTES - 22 * 60,
      arriveMinutes: INITIAL_GAME_MINUTES + 22 * 60, // ~44h total (~1,8 gün)
      reason: 'Kaya tuzu (elf payı dahil) ve demir işleri',
    },
    {
      id: 3,
      routeId: 'camliyuva-yesilkoru',
      routeLabel: 'İç Göl Sandal Hattı',
      transportLabel: 'Elf Sandalı + Göl Arabası',
      from: 'yesilkoru',
      to: 'camliyuva',
      cargo: { ozel: 48, demir: 16 },
      departMinutes: INITIAL_GAME_MINUTES - 50 * 60,
      arriveMinutes: INITIAL_GAME_MINUTES + 34 * 60, // ~84h total (~3,5 gün)
      reason: 'Orman keteni, şifa özleri ve ince elf çeliği',
    },
    {
      id: 4,
      routeId: 'dogu-kervan-yolu',
      routeLabel: 'Doğu Kervan Yolu',
      transportLabel: 'Büyük Kıta Kervanı',
      from: 'dis-kita',
      to: 'altinova',
      cargo: { tahil: 64, demir: 52, ozel: 38 },
      departMinutes: INITIAL_GAME_MINUTES - 68 * 60,
      arriveMinutes: INITIAL_GAME_MINUTES + 40 * 60, // ~108h total (~4,5 gün)
      reason: 'Ham demir, kıta kumaşı ve tahıl',
    },
  ];

  const dawnStamp = formatCargoTimestamp(INITIAL_GAME_MINUTES);
  const initialEvents: WorldEvent[] = [
    {
      id: 2,
      kind: 'trade_depart',
      atMinutes: INITIAL_GAME_MINUTES,
      timestampLabel: dawnStamp,
      title: 'Bölge yollarında sabah hareketliliği',
      detail:
        'Kuzeyden köy arabası ve doğudan kıta kervanı Altınova\'ya yaklaşıyor; Yeşilkoru sandalı Çamlıyuva iskelesine doğru ilerliyor.',
      settlementId: 'altinova',
    },
    {
      id: 1,
      kind: 'season_change',
      atMinutes: INITIAL_GAME_MINUTES,
      timestampLabel: dawnStamp,
      title: `${START_YEAR_YS} Y.S. · İlkbahar başladı`,
      detail:
        'Geçitler ve orman patikaları açık. Ambarlar dengeli, bölgesel ticaret hatları normal seyrinde işliyor.',
    },
  ];

  const emptyRouteDanger = (): RouteDangerState => ({
    recentRaids: 0,
    dangerUntilMinutes: 0,
    escortBonusUntilMinutes: 0,
    isDangerous: false,
  });

  const initialRoad = (): RoadConditionState => ({
    integrityPct: 94,
    label: 'Açık',
  });

  const seedWildlife = (
    id: string,
    name: string,
    kind: WildlifeKind,
    category: 'herbivore' | 'predator',
    col: number,
    row: number,
    count: number,
    aggression: number,
    statusNote: string
  ): WildlifeGroupState => {
    const pos = hexToCenter(col, row);
    return {
      id,
      name,
      kind,
      category,
      col,
      row,
      x: pos.x,
      y: pos.y,
      homeCol: col,
      homeRow: row,
      count,
      aggression,
      hunger: 25,
      calmUntilMinutes: 0,
      lastMovedAt: INITIAL_GAME_MINUTES,
      statusNote,
    };
  };

  const wildlifeGroups: WildlifeGroupState[] = [
    seedWildlife(
      'w-deer-west',
      'Batı Ormanı Kızıl Geyikleri',
      'deer_herd',
      'herbivore',
      14,
      24,
      18,
      8,
      'Çayır ve orman sınırında sakin otluyor'
    ),
    seedWildlife(
      'w-deer-east',
      'Zümrüt Vadi Geyik Sürüsü',
      'deer_herd',
      'herbivore',
      38,
      22,
      22,
      8,
      'Vadi açıklıklarında sürü halinde dolaşıyor'
    ),
    seedWildlife(
      'w-boar-north',
      'Söğütçay Kıyısı Yaban Domuzları',
      'boar_sounder',
      'herbivore',
      10,
      14,
      11,
      36,
      'Dere boyu meşe altlarında yem arıyor'
    ),
    seedWildlife(
      'w-wolf-north',
      'Kuzey Orman Kurt Sürüsü',
      'wolf_pack',
      'predator',
      15,
      16,
      7,
      54,
      'Orman içindeki geyik izlerini takip ediyor'
    ),
    seedWildlife(
      'w-bear-south',
      'Güney Çamlık Kaya Ayısı',
      'bear',
      'predator',
      21,
      35,
      2,
      62,
      'Sık çamlık ve kayalıklarda bölge tutuyor'
    ),
    seedWildlife(
      'w-lynx-ridge',
      'Göl Sırtı Gölge Vaşakları',
      'lynx',
      'predator',
      29,
      29,
      4,
      58,
      'İç Göl sırtlarında sessizce avlanıyor'
    ),
  ];

  const ruralWork: Record<RuralWorkId, RuralWorkState> = {
    basakbuku: {
      settlementId: 'basakbuku',
      activityLabel: 'Tarla ekimi ve değirmen işleri',
      status: 'working',
      statusLabel: 'Tarlalarda gündüz çalışması sürüyor',
      efficiency: 1.0,
    },
    sogutcay: {
      settlementId: 'sogutcay',
      activityLabel: 'Kereste kesimi ve ırmak balıkçılığı',
      status: 'working',
      statusLabel: 'Orman kenarı ve ırmakta iş sürüyor',
      efficiency: 1.0,
    },
    camliyuva: {
      settlementId: 'camliyuva',
      activityLabel: 'Orman avcılığı ve şifalı bitki toplama',
      status: 'working',
      statusLabel: 'Avcılar ve toplayıcılar ormanda',
      efficiency: 1.0,
    },
  };

  return {
    lastSimMinutes: INITIAL_GAME_MINUTES,
    nextShipmentId: 5,
    nextEventId: 3,
    nextCampId: 1,
    rngState: 9482713,
    lastSeason: 'spring',
    lastYear: 0,
    weather: 'clear',
    weatherUntilMinutes: INITIAL_GAME_MINUTES + 16 * 60,
    nextNatureStepAt: INITIAL_GAME_MINUTES + 4 * 60,
    lastAlertAt: {},
    lastPopMilestone: {
      altinova: settlements.altinova.population,
      yesilkoru: settlements.yesilkoru.population,
      camliyuva: settlements.camliyuva.population,
      basakbuku: settlements.basakbuku.population,
      sogutcay: settlements.sogutcay.population,
      'goblin-ini': settlements['goblin-ini'].population,
    },
    nextGoblinRaidCheckAt: INITIAL_GAME_MINUTES + 48 * 60,
    nextCampSpawnCheckAt: INITIAL_GAME_MINUTES + 12 * 60,
    nextRegionalDefenseCheckAt: INITIAL_GAME_MINUTES + 30 * 60,
    predatorActivity: 20,
    predatorCalmedUntilMinutes: 0,
    routeDanger: {
      'basakbuku-sogutcay': emptyRouteDanger(),
      'sogutcay-altinova': emptyRouteDanger(),
      'altinova-camliyuva': emptyRouteDanger(),
      'camliyuva-yesilkoru': emptyRouteDanger(),
      'dogu-kervan-yolu': emptyRouteDanger(),
    },
    roadCondition: {
      'basakbuku-sogutcay': initialRoad(),
      'sogutcay-altinova': initialRoad(),
      'altinova-camliyuva': initialRoad(),
      'camliyuva-yesilkoru': initialRoad(),
      'dogu-kervan-yolu': initialRoad(),
    },
    wildlifeGroups,
    ruralWork,
    hexHerbRichness: {},
    settlements,
    goblinCamps: [],
    guild: (() => {
      // Parti kadroları oyun başında hazır olsun (panelde ilk saatten görünsün); sabit tohumlu
      const g = createInitialGuildState(INITIAL_GAME_MINUTES);
      let seed = 0x5eed1;
      ensureGuildRoster(g, INITIAL_GAME_MINUTES, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      });
      return g;
    })(),
    activeShipments: seededShipments,
    recentTrades: [],
    events: initialEvents,
    nextDispatchAt: {
      'basakbuku-sogutcay': INITIAL_GAME_MINUTES + 4 * 60,
      'sogutcay-altinova': INITIAL_GAME_MINUTES + 16 * 60,
      'altinova-camliyuva': INITIAL_GAME_MINUTES + 26 * 60,
      'camliyuva-yesilkoru': INITIAL_GAME_MINUTES + 36 * 60,
      'dogu-kervan-yolu': INITIAL_GAME_MINUTES + 52 * 60,
    },
    hunterPressure: 32,
    gameAbundance: 1,
    rumors: [],
    nextRumorId: 1,
    refugees: [],
  };
}

function takeExportable(
  sender: SettlementSimState,
  good: GoodId,
  desired: number
): number {
  const available = Math.max(0, sender.stocks[good] - sender.reserveFloor[good]);
  const amount = Math.floor(Math.min(desired, available));
  if (amount <= 0) return 0;
  sender.stocks[good] = Math.max(0, sender.stocks[good] - amount);
  return amount;
}

function deliverCargo(
  receiver: SettlementSimState | null,
  cargo: Partial<StockRecord>
) {
  if (!receiver) return;
  for (const g of GOOD_LIST) {
    const qty = cargo[g.id];
    if (qty && qty > 0) {
      receiver.stocks[g.id] = Math.min(
        receiver.capacity[g.id],
        receiver.stocks[g.id] + qty
      );
    }
  }
}

function formatCargoTimestamp(minutes: number): string {
  const cal = getGameCalendar(minutes);
  return `${START_YEAR_YS + cal.year} Y.S. · ${cal.day}. Gün · ${cal.formattedTime}`;
}

export function pushWorldEvent(
  state: WorldEconomyState,
  kind: WorldEventKind,
  atMinutes: number,
  title: string,
  detail: string,
  settlementId?: SettlementId
) {
  state.events.unshift({
    id: state.nextEventId++,
    kind,
    atMinutes,
    timestampLabel: formatCargoTimestamp(atMinutes),
    title,
    detail,
    settlementId,
  });
  if (state.events.length > 80) {
    state.events.length = 80;
  }
}

const SEASON_TRANSITION_NOTES: Record<SeasonId, string> = {
  spring:
    'Yollar ve geçitler açıldı; tarla ekimi, kereste kesimi ve kıta kervanları hızlandı.',
  summer:
    'Uzun yaz günleriyle hasat ve göl ticareti en verimli dönemine girdi.',
  autumn:
    'Hasat ve kışlık erzak depolama dönemi başladı; ambarlar soğuk aylara hazırlanıyor.',
  winter:
    'Kış bastırdı; yollar ağırlaştı, yakacak odun ve kürk talebi arttı, tahıl üretimi yavaşladı.',
};

const ROUTE_META: Record<
  TradeRouteId,
  { label: string; regionId: string; hubs: SettlementId[] }
> = {
  'basakbuku-sogutcay': {
    label: 'Kuzey Köy Yolu',
    regionId: 'basakbuku-sogutcay-yolu',
    hubs: ['basakbuku', 'sogutcay'],
  },
  'sogutcay-altinova': {
    label: 'Irmak Köyü Yolu',
    regionId: 'sogutcay-altinova-yolu',
    hubs: ['sogutcay', 'altinova', 'basakbuku'],
  },
  'altinova-camliyuva': {
    label: 'Çamlıyuva Patikası',
    regionId: 'camliyuva-patikasi',
    hubs: ['altinova', 'camliyuva'],
  },
  'camliyuva-yesilkoru': {
    label: 'İç Göl Sandal Hattı',
    regionId: 'camliyuva-gol-yolu',
    hubs: ['camliyuva', 'yesilkoru'],
  },
  'dogu-kervan-yolu': {
    label: 'Doğu Kervan Yolu',
    regionId: 'dogu-kervan-yolu',
    hubs: ['altinova'],
  },
};

export function getSettlementRouteDanger(
  state: WorldEconomyState,
  id: SettlementId
): { routeId: TradeRouteId; label: string }[] {
  const res: { routeId: TradeRouteId; label: string }[] = [];
  (Object.keys(ROUTE_META) as TradeRouteId[]).forEach((rId) => {
    if (state.routeDanger[rId]?.isDangerous && ROUTE_META[rId].hubs.includes(id)) {
      res.push({ routeId: rId, label: ROUTE_META[rId].label });
    }
  });
  return res;
}

export function getSettlementRoadStatuses(
  state: WorldEconomyState,
  id: SettlementId
): { routeId: TradeRouteId; label: string; integrityPct: number; conditionLabel: string; isDangerous: boolean }[] {
  const res: {
    routeId: TradeRouteId;
    label: string;
    integrityPct: number;
    conditionLabel: string;
    isDangerous: boolean;
  }[] = [];
  (Object.keys(ROUTE_META) as TradeRouteId[]).forEach((rId) => {
    if (ROUTE_META[rId].hubs.includes(id)) {
      const cond = state.roadCondition[rId];
      res.push({
        routeId: rId,
        label: ROUTE_META[rId].label,
        integrityPct: Math.round(cond?.integrityPct ?? 95),
        conditionLabel: cond?.label ?? 'Açık',
        isDangerous: Boolean(state.routeDanger[rId]?.isDangerous),
      });
    }
  });
  return res;
}

function getRouteMidpointHex(routeId: TradeRouteId): { col: number; row: number } {
  const regionId = ROUTE_META[routeId].regionId;
  const region = NAMED_REGIONS.find((r) => r.id === regionId);
  if (region && region.hexes.length > 0) {
    return region.hexes[Math.floor(region.hexes.length / 2)];
  }
  return { col: 14, row: 20 };
}

function dispatchRouteTrade(
  state: WorldEconomyState,
  routeId: TradeRouteId,
  nowMinutes: number,
  season: SeasonId
) {
  const alt = state.settlements.altinova;
  const yes = state.settlements.yesilkoru;
  const cam = state.settlements.camliyuva;
  const bas = state.settlements.basakbuku;
  const sog = state.settlements.sogutcay;
  const isWinter = season === 'winter';
  const rand = nextRand(state);
  const rd = state.routeDanger[routeId];
  const roadCond = state.roadCondition[routeId];
  const unescortedDanger = rd.isDangerous && nowMinutes >= rd.escortBonusUntilMinutes;
  const escortActive = nowMinutes < rd.escortBonusUntilMinutes;
  const roadSlowdownMult =
    roadCond && roadCond.integrityPct < 84
      ? 1 + ((84 - roadCond.integrityPct) / 44) * 0.22
      : 1.0;

  const scheduleNext = (baseHours: number) => {
    const mult = (unescortedDanger ? 1.38 : escortActive ? 0.94 : 1.0) * (roadSlowdownMult > 1.08 ? 1.08 : 1.0);
    state.nextDispatchAt[routeId] = nowMinutes + baseHours * mult * 60;
  };

  const enqueue = (
    from: TradeEndpointId,
    to: TradeEndpointId,
    routeLabel: string,
    transportLabel: string,
    cargo: Partial<StockRecord>,
    travelHours: number,
    reason?: string
  ) => {
    const hasItems = Object.values(cargo).some((v) => (v ?? 0) > 0);
    if (!hasItems) return;
    const adjustedHours = travelHours * (unescortedDanger ? 1.15 : 1.0) * roadSlowdownMult;
    const travelMinutes = adjustedHours * 60;
    const notes: string[] = [];
    if (reason) notes.push(reason);
    if (unescortedDanger) notes.push('Tehlikeli yol (temkinli geçiş)');
    if (roadCond && roadCond.integrityPct < 74) {
      notes.push(`${roadCond.label} zemin`);
    }
    const finalReason = notes.length > 0 ? notes.join(' · ') : undefined;
    state.activeShipments.push({
      id: state.nextShipmentId++,
      routeId,
      routeLabel,
      transportLabel,
      from,
      to,
      cargo,
      departMinutes: nowMinutes,
      arriveMinutes: nowMinutes + travelMinutes,
      reason: finalReason,
    });

    const summary = formatCargoSummary(cargo);
    const focusSettlement: SettlementId | undefined =
      from !== 'dis-kita' ? from : to !== 'dis-kita' ? to : undefined;
    pushWorldEvent(
      state,
      'trade_depart',
      nowMinutes,
      `${SETTLEMENT_NAMES[from]} → ${SETTLEMENT_NAMES[to]} yola çıktı`,
      `${transportLabel}: ${summary} · tahmini ${formatDurationMinutes(travelMinutes)}${unescortedDanger ? ' (temkinli rota)' : ''}`,
      focusSettlement
    );
  };

  if (routeId === 'basakbuku-sogutcay') {
    // Map distance ~296 px (~20 km, 0.75x of Söğütçay–Altınova):
    // Walking ~7-8h; loaded village cart incl. creek bridge & loading: 16-19h (winter 21-25h)
    const basNeedsWood = bas.stocks.odun < bas.capacity.odun * (isWinter ? 0.62 : 0.45);
    const sogNeedsGrain = sog.stocks.tahil < sog.capacity.tahil * 0.58;
    const goSouth = (sogNeedsGrain && !basNeedsWood) || rand < 0.52;
    const travelHours = isWinter ? 21 + rand * 4 : 16 + rand * 3;

    if (goSouth) {
      const grainQty = takeExportable(bas, 'tahil', isWinter ? 12 + rand * 4 : 18 + rand * 6);
      const ozelQty = takeExportable(bas, 'ozel', 3 + rand * 3);
      if (grainQty > 0 || ozelQty > 0) {
        enqueue(
          'basakbuku',
          'sogutcay',
          'Kuzey Köy Yolu',
          'Köy Yük Arabası',
          { ...(grainQty ? { tahil: grainQty } : {}), ...(ozelQty ? { ozel: ozelQty } : {}) },
          travelHours,
          'Un ve tahıl sevkiyatı'
        );
      }
    } else {
      const woodQty = takeExportable(sog, 'odun', isWinter ? 24 + rand * 8 : 14 + rand * 6);
      const fishQty = takeExportable(sog, 'et', isWinter ? 5 + rand * 3 : 8 + rand * 4);
      if (woodQty > 0 || fishQty > 0) {
        enqueue(
          'sogutcay',
          'basakbuku',
          'Kuzey Köy Yolu',
          'Kereste Arabası',
          { ...(woodQty ? { odun: woodQty } : {}), ...(fishQty ? { et: fishQty } : {}) },
          travelHours,
          isWinter ? 'Kışlık yakacak odun takası' : 'Kereste ve tütsülü balık'
        );
      }
    }
    scheduleNext((isWinter ? 34 : 24) + rand * 8);
    return;
  }

  if (routeId === 'sogutcay-altinova') {
    // Reference scale: Söğütçay ↔ Altınova (~392 px, ~27 km) = 1 walking day (~22-26h loaded wagon; winter 30-36h)
    // Direct supply to/from Başakbükü via Söğütçay (~688 px, ~47 km) = ~40-46h (~1.8 days; winter 52-60h)
    const altNeedsGrain = alt.policy === 'prioritize_grain';
    const altWantsFish = alt.policy === 'shift_to_meat';
    const villagesNeedTools =
      sog.stocks.tuz < sog.capacity.tuz * 0.48 ||
      bas.stocks.demir < bas.capacity.demir * 0.48 ||
      sog.stocks.demir < sog.capacity.demir * 0.48;
    const villagesCriticalTools =
      bas.stocks.demir < bas.reserveFloor.demir * 1.6 ||
      sog.stocks.demir < sog.reserveFloor.demir * 1.6;

    const toCity = villagesCriticalTools
      ? rand < 0.25
      : !villagesNeedTools || rand < 0.48;

    if (toCity) {
      const desiredGrain = altNeedsGrain ? 68 : isWinter ? 20 : 48;
      const grainQty = takeExportable(bas, 'tahil', desiredGrain + rand * 12);
      const fishDesired = altWantsFish ? 38 : isWinter ? 14 : 24;
      const fishQty = takeExportable(sog, 'et', fishDesired + rand * 8);
      const woodQty = takeExportable(sog, 'odun', isWinter ? 56 + rand * 14 : 30 + rand * 10);

      // If cargo is primarily Başakbükü grain coming all the way down, travel duration reflects the 2-stage northern road
      const origin: SettlementId =
        grainQty > 0 && grainQty >= woodQty ? 'basakbuku' : 'sogutcay';
      const travelHours =
        origin === 'basakbuku'
          ? isWinter
            ? 52 + rand * 8
            : 40 + rand * 6
          : isWinter
            ? 30 + rand * 6
            : 22 + rand * 4;

      enqueue(
        origin,
        'altinova',
        'Irmak Köyü Yolu',
        origin === 'basakbuku' ? 'Tahıl Konvoy Arabası' : 'Kuzey Köy Arabası',
        {
          ...(grainQty ? { tahil: grainQty } : {}),
          ...(fishQty ? { et: fishQty } : {}),
          ...(woodQty ? { odun: woodQty } : {}),
        },
        travelHours,
        altWantsFish
          ? 'Tahıl yerine tütsülü balık ve odun desteği'
          : isWinter
            ? 'Maden direği ve kış odunu sevkiyatı'
            : 'Kuzey köylerinden gıda ve kereste'
      );
    } else {
      const saltQty = takeExportable(alt, 'tuz', 22 + rand * 10);
      const ironQty = takeExportable(alt, 'demir', 15 + rand * 7);
      const craftQty = takeExportable(alt, 'ozel', altNeedsGrain ? 3 : 7 + rand * 4);
      const targetVillage: SettlementId =
        bas.stocks.demir < sog.stocks.demir ? 'basakbuku' : 'sogutcay';
      const travelHours =
        targetVillage === 'basakbuku'
          ? isWinter
            ? 52 + rand * 8
            : 40 + rand * 6
          : isWinter
            ? 30 + rand * 6
            : 22 + rand * 4;

      enqueue(
        'altinova',
        targetVillage,
        'Irmak Köyü Yolu',
        'Şehir İkmal Arabası',
        {
          ...(saltQty ? { tuz: saltQty } : {}),
          ...(ironQty ? { demir: ironQty } : {}),
          ...(craftQty ? { ozel: craftQty } : {}),
        },
        travelHours,
        'Kaya tuzu ve demirci aletleri'
      );
    }

    scheduleNext((isWinter ? 36 : 24) + rand * 10);
    return;
  }

  if (routeId === 'altinova-camliyuva') {
    // Map distance ~609 px (~42 km, 1.55x of Söğütçay–Altınova) through winding woodland trail:
    // Loaded forest wagon with overnight camp: 40-48h (~1.8-2 days), winter 54-64h (~2.5 days)
    const altPivotsToMeat = alt.policy === 'shift_to_meat';
    const altTrimsLuxury = alt.policy === 'prioritize_grain';
    const camNeedsMetalOrSalt =
      cam.stocks.tuz < cam.capacity.tuz * 0.48 ||
      cam.stocks.demir < cam.capacity.demir * 0.5;

    const toCity =
      (!camNeedsMetalOrSalt && rand < 0.56) || (altPivotsToMeat && rand < 0.72);
    const travelHours = isWinter ? 54 + rand * 10 : 40 + rand * 8;

    if (toCity) {
      const meatDesired = altPivotsToMeat ? 52 : isWinter ? 36 : 26;
      const meatQty = takeExportable(cam, 'et', meatDesired + rand * 12);
      const furDesired = altTrimsLuxury ? 12 : isWinter ? 42 : 28;
      const furQty = takeExportable(cam, 'ozel', furDesired + rand * 10);

      enqueue(
        'camliyuva',
        'altinova',
        'Çamlıyuva Patikası',
        'Orman Yük Arabası',
        {
          ...(meatQty ? { et: meatQty } : {}),
          ...(furQty ? { ozel: furQty } : {}),
        },
        travelHours,
        altPivotsToMeat
          ? 'Tahıl açığını kapatmak için av eti sevkiyatı'
          : isWinter
            ? 'Kış kürkleri ve aracı elf ürünleri'
            : 'Kürk, av eti ve elf dokumaları'
      );
    } else {
      const saltQty = takeExportable(alt, 'tuz', 46 + rand * 14);
      const ironQty = takeExportable(alt, 'demir', 18 + rand * 8);
      // Altınova suspends grain export to Çamlıyuva when its own grain supply is tight
      const grainQty =
        alt.policy === 'prioritize_grain' || alt.policy === 'shift_to_meat'
          ? 0
          : takeExportable(alt, 'tahil', 20 + rand * 8);

      enqueue(
        'altinova',
        'camliyuva',
        'Çamlıyuva Patikası',
        'Tuz ve Demir Arabası',
        {
          ...(saltQty ? { tuz: saltQty } : {}),
          ...(ironQty ? { demir: ironQty } : {}),
          ...(grainQty ? { tahil: grainQty } : {}),
        },
        travelHours,
        'Kaya tuzu (elf payı dahil) ve demir işleri'
      );
    }

    scheduleNext((isWinter ? 44 : 32) + rand * 10);
    return;
  }

  if (routeId === 'camliyuva-yesilkoru') {
    // Sole intermediary bridge: ~982 px single-lane forest ridge track (~67 km, ~2.5-3 days wagon)
    // + pier cargo transfer + ~506 px calm inland lake boat crossing (~35 km, ~14-18h)
    // Total door-to-door: 78-92h (~3.5 days); winter: 102-118h (~4.5 days)
    const yesNeedsSalt = yes.stocks.tuz < yes.capacity.tuz * 0.56;
    const toYesilkoru = yesNeedsSalt || rand < 0.5;
    const travelHours = isWinter ? 102 + rand * 16 : 78 + rand * 14;

    if (toYesilkoru) {
      // Yeşilkoru has low salt needs, so smaller boat loads easily supply the elven city
      const saltQty = takeExportable(cam, 'tuz', 16 + rand * 8);
      const mountainGoods = takeExportable(cam, 'ozel', 26 + rand * 10);
      enqueue(
        'camliyuva',
        'yesilkoru',
        'Göl Yolu ve Sandal Hattı',
        'Orman Arabası + Göl Sandalı',
        {
          ...(saltQty ? { tuz: saltQty } : {}),
          ...(mountainGoods ? { ozel: mountainGoods } : {}),
        },
        travelHours,
        'Aracı kaya tuzu, dağ reçinesi ve kürk astarı'
      );
    } else {
      const elvenCrafts = takeExportable(yes, 'ozel', 46 + rand * 16);
      const elvenKnives = takeExportable(yes, 'demir', 15 + rand * 7);
      const grainGift =
        cam.stocks.tahil < cam.capacity.tahil * 0.42
          ? takeExportable(yes, 'tahil', 22 + rand * 8)
          : 0;
      enqueue(
        'yesilkoru',
        'camliyuva',
        'İç Göl Sandal Hattı',
        'Elf Sandalı + Göl Arabası',
        {
          ...(elvenCrafts ? { ozel: elvenCrafts } : {}),
          ...(elvenKnives ? { demir: elvenKnives } : {}),
          ...(grainGift ? { tahil: grainGift } : {}),
        },
        travelHours,
        'Orman keteni, şifa özleri ve ince elf çeliği'
      );
    }

    scheduleNext((isWinter ? 72 : 54) + rand * 16);
    return;
  }

  if (routeId === 'dogu-kervan-yolu') {
    // External continental salt caravans travelling beyond the map border:
    // One-way regional leg: 96-120h (4-5 days); winter mountain passes: 132-156h (5.5-6.5 days)
    const incoming = rand < 0.54;
    const travelHours = isWinter ? 132 + rand * 24 : 96 + rand * 24;

    if (incoming) {
      const altWantsGrain = alt.policy === 'prioritize_grain';
      const altPivotsMeat = alt.policy === 'shift_to_meat';
      const ironQty = Math.round((altWantsGrain ? 24 : 46) + rand * 18);
      const grainQty = altWantsGrain
        ? Math.round(145 + rand * 35)
        : altPivotsMeat
          ? Math.round(85 + rand * 25)
          : Math.round(52 + rand * 22);
      const luxuryQty = altWantsGrain
        ? Math.round(6 + rand * 6) // Slashed luxury import to fund extra grain!
        : Math.round(36 + rand * 14);

      enqueue(
        'dis-kita',
        'altinova',
        'Doğu Kervan Yolu',
        'Büyük Kıta Kervanı',
        {
          tahil: grainQty,
          demir: ironQty,
          ozel: luxuryQty,
        },
        travelHours,
        altWantsGrain
          ? 'Artırılmış tahıl ithalatı (lüks alım kısıldı)'
          : 'Ham demir, kıta kumaşı ve tahıl'
      );
    } else {
      const saltQty = takeExportable(
        alt,
        'tuz',
        isWinter ? 145 + rand * 55 : 210 + rand * 65
      );
      const ozelQty = takeExportable(alt, 'ozel', 38 + rand * 18);
      enqueue(
        'altinova',
        'dis-kita',
        'Doğu Kervan Yolu',
        'Tuz İhracat Kervanı',
        {
          ...(saltQty ? { tuz: saltQty } : {}),
          ...(ozelQty ? { ozel: ozelQty } : {}),
        },
        travelHours,
        'Büyük kaya tuzu yükü, kürk ve elf ürünleri ihracatı'
      );
    }

    scheduleNext((isWinter ? 108 : 72) + rand * 28);
  }
}

function advanceHourStep(state: WorldEconomyState, stepEndMinutes: number) {
  const cal = getGameCalendar(stepEndMinutes);
  const season = cal.season;
  const dtDays = 1 / 24;

  // 0. Detect season or new-year transitions
  if (cal.year !== state.lastYear || season !== state.lastSeason) {
    const isNewYear = cal.year !== state.lastYear;
    state.lastYear = cal.year;
    state.lastSeason = season;
    pushWorldEvent(
      state,
      'season_change',
      stepEndMinutes,
      isNewYear
        ? `${START_YEAR_YS + cal.year} Y.S. · ${cal.seasonLabel} başladı`
        : `${cal.seasonLabel} mevsimi başladı`,
      SEASON_TRANSITION_NOTES[season]
    );
  }

  // 0b. Step live weather, road physical conditions, rural outdoor work cycle & roaming wildlife
  stepWeatherAndRoads(state, stepEndMinutes, season);
  if (stepEndMinutes >= state.nextNatureStepAt) {
    stepWildlifeGroups(state, stepEndMinutes, season, cal.hour);
    stepForestHerbRegrowth(state, season);
    // Besin zinciri: otçul doğumları, kurt avı, avcı baskısı (bkz. ecologySim.ts)
    stepEcology(state, stepEndMinutes, season);
    // Yaşayan doğa: sürü bölünmesi, göç, ayı/vaşak, efsane hayvanlar, balık, orman yangını (bkz. natureLife.ts)
    stepNatureLife(state, stepEndMinutes, cal, season, {
      rand: () => nextRand(state),
      push: (kind, title, detail, sid) => pushWorldEvent(state, kind, stepEndMinutes, title, detail, sid),
      cityHexes: WALLED_CITY_HEX_SET,
    });
    for (const ev of collectWildlifeReports(state, stepEndMinutes)) {
      pushWorldEvent(state, ev.kind, stepEndMinutes, ev.title, ev.detail);
    }
    state.nextNatureStepAt = stepEndMinutes + 4 * 60;
  }
  updateRuralWorkState(state, stepEndMinutes, cal.hour);

  // Sync winter & wildlife predator pressure + route danger timers
  const activePredators = state.wildlifeGroups.filter(
    (w) => w.category === 'predator' && stepEndMinutes >= w.calmUntilMinutes
  );
  const avgPredHunger =
    activePredators.length > 0
      ? activePredators.reduce((acc, p) => acc + p.hunger, 0) / activePredators.length
      : 20;
  const targetPredator =
    stepEndMinutes < state.predatorCalmedUntilMinutes
      ? season === 'winter'
        ? 34
        : 18
      : season === 'winter'
        ? clamp(58 + avgPredHunger * 0.25, 45, 86)
        : season === 'autumn'
          ? clamp(32 + avgPredHunger * 0.16, 24, 56)
          : clamp(18 + avgPredHunger * 0.12, 16, 40);
  state.predatorActivity += (targetPredator - state.predatorActivity) * (dtDays / 2.2);

  const allRoutes: TradeRouteId[] = [
    'basakbuku-sogutcay',
    'sogutcay-altinova',
    'altinova-camliyuva',
    'camliyuva-yesilkoru',
    'dogu-kervan-yolu',
  ];
  for (const rId of allRoutes) {
    const rd = state.routeDanger[rId];
    if (rd.isDangerous && stepEndMinutes >= rd.dangerUntilMinutes) {
      rd.isDangerous = false;
      rd.recentRaids = 0;
      pushWorldEvent(
        state,
        'civic',
        stepEndMinutes,
        `${ROUTE_META[rId].label} yeniden güvenli hale geldi`,
        `${ROUTE_META[rId].label} üzerindeki baskın tehdidi yatıştı; kervanlar ve köy arabaları olağan hızına döndü.`
      );
    } else if (!rd.isDangerous && rd.recentRaids > 0 && cal.hour === 0 && nextRand(state) < 0.25) {
      rd.recentRaids = Math.max(0, rd.recentRaids - 1);
    }
  }

  // 1. Arrive any completed shipments whose arriveMinutes <= stepEndMinutes
  const stillMoving: ActiveShipment[] = [];
  for (const sh of state.activeShipments) {
    if (sh.arriveMinutes <= stepEndMinutes) {
      const receiver =
        sh.to === 'dis-kita' ? null : state.settlements[sh.to];
      deliverCargo(receiver, sh.cargo);
      // Kervan, yola çıktığı yerde konuşulan haberleri de getirir
      spreadRumorsByCaravan(state, sh.from, sh.to, sh.departMinutes, stepEndMinutes);
      if (
        receiver &&
        sh.to === 'altinova' &&
        (sh.routeId === 'altinova-camliyuva' || sh.routeId === 'camliyuva-yesilkoru') &&
        (sh.cargo.ozel ?? 0) > 0
      ) {
        const herbTrickle = Math.min(4, Math.max(1, Math.round((sh.cargo.ozel ?? 0) * 0.08)));
        receiver.medicinalHerbStock = Math.min(
          receiver.medicinalHerbCapacity,
          receiver.medicinalHerbStock + herbTrickle
        );
      }

      state.recentTrades.unshift({
        id: sh.id,
        routeId: sh.routeId,
        routeLabel: sh.routeLabel,
        from: sh.from,
        to: sh.to,
        cargo: sh.cargo,
        completedAtMinutes: sh.arriveMinutes,
        timestampLabel: formatCargoTimestamp(sh.arriveMinutes),
        reason: sh.reason,
      });
      if (state.recentTrades.length > 36) {
        state.recentTrades.length = 36;
      }

      const cargoText = formatCargoSummary(sh.cargo);
      const focusSettlement: SettlementId | undefined =
        sh.to !== 'dis-kita' ? sh.to : sh.from !== 'dis-kita' ? sh.from : undefined;
      pushWorldEvent(
        state,
        'trade_arrive',
        sh.arriveMinutes,
        sh.to === 'dis-kita'
          ? `${SETTLEMENT_NAMES[sh.from]} ihracat kervanı sınırı geçti`
          : `${SETTLEMENT_NAMES[sh.to]} teslimat aldı`,
        `${SETTLEMENT_NAMES[sh.from]} → ${SETTLEMENT_NAMES[sh.to]}: ${cargoText}${
          sh.reason ? ` · ${sh.reason}` : ''
        }`,
        focusSettlement
      );
    } else {
      stillMoving.push(sh);
    }
  }
  state.activeShipments = stillMoving;

  // 2. Production, consumption, food-surplus momentum, happiness, crime & dynamic population balance
  const allIds: SettlementId[] = [
    'altinova',
    'yesilkoru',
    'camliyuva',
    'basakbuku',
    'sogutcay',
    'goblin-ini',
  ];

  const predatorDragActive = state.predatorActivity >= 45;

  for (const id of allIds) {
    const s = state.settlements[id];
    const cfg = SETTLEMENT_CONFIGS[id];
    const popRatio = s.population / cfg.initialPop;

    for (const g of GOOD_LIST) {
      const gid = g.id;
      let dailyProd = getSeasonFactor(season, cfg.warmProd[gid], cfg.winterProd[gid]);
      // Larger goblin warband puts more scavengers and hunters into Goblin Vadisi
      if (id === 'goblin-ini' && gid === 'et') {
        dailyProd *= 0.72 + 0.28 * Math.min(1.5, popRatio);
      }
      // Yılın hasadı (yağış, kuraklık) tahıl üretimini belirler
      if (gid === 'tahil' && id !== 'goblin-ini') {
        dailyProd *= getHarvestMultiplier(state, cal.day, id);
      }
      // Rural outdoor workers retreat indoors on nearby goblin/predator threats or heavy storms
      if (id === 'basakbuku' && gid === 'tahil') {
        dailyProd *= state.ruralWork.basakbuku.efficiency;
      } else if (id === 'sogutcay' && (gid === 'odun' || gid === 'et')) {
        dailyProd *= state.ruralWork.sogutcay.efficiency;
        // Söğütçay'ın etinin çoğu ırmak balığıdır
        if (gid === 'et') dailyProd *= getFishYield(state, 'irmak');
      } else if (id === 'yesilkoru' && gid === 'et') {
        // Elflerin eti çoğunlukla göl balığıdır
        dailyProd *= 0.5 + 0.5 * getFishYield(state, 'gol');
      } else if (id === 'camliyuva' && (gid === 'et' || gid === 'ozel')) {
        dailyProd *= state.ruralWork.camliyuva.efficiency;
        // Ormandaki av azaldıkça avcıların eti ve kürkü de azalır (kürk zanaat mallarının bir kısmı)
        const huntYield = getHuntingYieldMultiplier(state);
        dailyProd *= gid === 'et' ? huntYield : 0.5 + 0.5 * huntYield;
      }
      // Elevated winter wolves & bears slightly slow Söğütçay & Çamlıyuva logging and trapping
      if (
        predatorDragActive &&
        (id === 'sogutcay' || id === 'camliyuva') &&
        (gid === 'odun' || gid === 'et')
      ) {
        dailyProd *= 0.91;
      }
      let dailyCons =
        getSeasonFactor(season, cfg.warmCons[gid], cfg.winterCons[gid]) * popRatio;

      // Cautious winter stewardship slightly reduces grain waste without starving citizens
      if (s.policy === 'winter_caution' && gid === 'tahil') {
        dailyCons *= 0.92;
      }
      // When city pivots to meat/fish, citizens draw slightly more from meat & slightly less from grain
      if (s.policy === 'shift_to_meat') {
        if (gid === 'tahil') dailyCons *= 0.86;
        if (gid === 'et') dailyCons *= 1.24;
      }

      const netDaily = dailyProd - dailyCons;
      s.dailyNet[gid] = Number(netDaily.toFixed(1));
      s.stocks[gid] = clamp(
        s.stocks[gid] + netDaily * dtDays,
        0,
        s.capacity[gid]
      );
    }

    // Update food days coverage & stewardship policy
    s.foodDaysCover = computeFoodDaysCover(s, season);
    const prevPolicy = s.policy;
    const nextPolicy = evaluatePolicy(s, state.settlements.basakbuku, season);
    s.policy = nextPolicy;

    if (prevPolicy !== nextPolicy && id !== 'goblin-ini') {
      pushWorldEvent(
        state,
        'policy_change',
        stepEndMinutes,
        `${SETTLEMENT_NAMES[id]} yönetimi: ${POLICY_META[nextPolicy].label}`,
        POLICY_META[nextPolicy].summary,
        id
      );
    }

    // Check critical low-stock alerts for civilized settlements (throttled to once per 5 in-game days)
    if (id !== 'goblin-ini') {
      const criticalGoods: GoodId[] = ['tahil', 'tuz', 'odun'];
      for (const gid of criticalGoods) {
        if (s.stocks[gid] < s.reserveFloor[gid] * 0.92) {
          const alertKey = `low:${id}:${gid}`;
          const lastAt = state.lastAlertAt[alertKey] ?? -Infinity;
          if (stepEndMinutes - lastAt >= 5 * MINUTES_PER_DAY) {
            state.lastAlertAt[alertKey] = stepEndMinutes;
            const meta = GOOD_LIST.find((g) => g.id === gid);
            pushWorldEvent(
              state,
              'stock_alert',
              stepEndMinutes,
              `${SETTLEMENT_NAMES[id]} ambar uyarısı: ${meta?.shortLabel ?? gid} azaldı`,
              `Stok ${Math.round(s.stocks[gid])} ${meta?.unit ?? ''} düzeyine indi (rezerv sınırı ${s.reserveFloor[gid]}).`,
              id
            );
          }
        }
      }
    }

    // Long-term food surplus momentum (moves gradually over many days!)
    const targetFoodScore = clamp((s.foodDaysCover - 3) * 5.2, 5, 100);
    const woodRatio = s.stocks.odun / s.capacity.odun;
    const heatingBonus =
      season === 'winter' ? (woodRatio > 0.35 ? 4 : -14) : 2;
    const saltBonus = s.stocks.tuz > s.reserveFloor.tuz * 0.7 ? 3 : -6;
    const targetMomentum = clamp(targetFoodScore + heatingBonus + saltBonus, 5, 100);
    // Smooth exponential moving average (~12-day time constant for long-term effect)
    s.foodSurplusMomentum += (targetMomentum - s.foodSurplusMomentum) * (dtDays / 10);

    if (id !== 'goblin-ini') {
      // Realistic City Health & Medicinal Herb Cycle (strictly 0.20% - 1.25% illness rate)
      const hh = INITIAL_HEALTH_HERBS[id];
      const dailyHerbForage = getSeasonFactor(season, hh.warmForage, hh.winterForage);
      const sickCount = (s.population * s.illnessRatePct) / 100;
      const cityScaleNeed =
        id === 'altinova'
          ? 2.8
          : id === 'yesilkoru'
            ? 2.2
            : id === 'camliyuva'
              ? 0.9
              : 0.35;
      const dailyHerbCons =
        cityScaleNeed + sickCount * 0.055 + (season === 'winter' ? 1.45 : 0.25);
      s.medicinalHerbStock = clamp(
        s.medicinalHerbStock + (dailyHerbForage - dailyHerbCons) * dtDays,
        0,
        s.medicinalHerbCapacity
      );

      const herbFill = s.medicinalHerbStock / Math.max(1, s.medicinalHerbCapacity);
      const winterChill = season === 'winter' ? 0.38 : season === 'autumn' ? 0.12 : 0;
      const foodStrain = s.foodDaysCover < 9 ? (9 - s.foodDaysCover) * 0.055 : 0;
      const coldFuelStrain =
        season === 'winter' && s.stocks.odun < s.reserveFloor.odun ? 0.2 : 0;
      const herbMod =
        herbFill >= 0.45 ? -(herbFill - 0.35) * 0.18 : (0.45 - herbFill) * 0.42;
      const targetIllness = clamp(
        0.28 + winterChill + foodStrain + coldFuelStrain + herbMod,
        0.2,
        1.25
      );
      s.illnessRatePct = clamp(
        s.illnessRatePct + (targetIllness - s.illnessRatePct) * (dtDays / 4.0),
        0.2,
        1.25
      );

      // Dangerous trade routes slow deliveries & slightly weigh on civic morale
      let dangerousRoutesTouch = 0;
      for (const rId of allRoutes) {
        if (state.routeDanger[rId].isDangerous && ROUTE_META[rId].hubs.includes(id)) {
          dangerousRoutesTouch++;
        }
      }

      // Happiness follows long-term food surplus, low crime, trade comfort, and safe roads
      const targetHappiness = clamp(
        34 +
          s.foodSurplusMomentum * 0.56 -
          s.crimeRate * 0.28 +
          (s.stocks.ozel > s.reserveFloor.ozel ? 4 : -3) -
          dangerousRoutesTouch * 4.5,
        18,
        96
      );
      s.happiness += (targetHappiness - s.happiness) * (dtDays / 7);

      // Crime drops gradually under long-term food surplus & high happiness; rises if food gets scarce
      const scarcityPressure = s.foodDaysCover < 6 ? (6 - s.foodDaysCover) * 2.8 : 0;
      const targetCrime = clamp(
        26 - s.foodSurplusMomentum * 0.21 - (s.happiness - 50) * 0.14 + scarcityPressure,
        2,
        65
      );
      s.crimeRate += (targetCrime - s.crimeRate) * (dtDays / 8);

      // Balanced dynamic births & deaths:
      // - Base births and deaths roughly cancel each other out.
      // - Above happiness 65, birth rate gently edges above death rate.
      // - As population nears maxPopulation, city capacity/stewardship smoothly restores equilibrium!
      const baseDailyTurnover = Math.max(0.035, s.population * 0.00014);
      const capacityHeadroom = clamp(
        (s.maxPopulation - s.population) / Math.max(20, s.maxPopulation * 0.06),
        -1,
        1
      );
      const happyGrowthBoost =
        s.happiness >= 65
          ? ((s.happiness - 65) / 35) * 0.26 * Math.max(0, capacityHeadroom)
          : -((65 - s.happiness) / 50) * 0.22;
      const crimeDrag = s.crimeRate > 25 ? -((s.crimeRate - 25) / 75) * 0.12 : 0;
      const crowdingDrag = capacityHeadroom < 0 ? capacityHeadroom * 0.35 : 0;

      const jitter = (nextRand(state) - 0.5) * 0.12;
      const birthRate = Math.max(
        0.01,
        baseDailyTurnover * (1 + happyGrowthBoost + jitter)
      );
      const deathRate = Math.max(
        0.01,
        baseDailyTurnover * (1 - crimeDrag - crowdingDrag - jitter * 0.6)
      );

      const hourlyBirths = birthRate * dtDays;
      const hourlyDeaths = deathRate * dtDays;
      s.popAccumulator += hourlyBirths - hourlyDeaths;

      if (s.popAccumulator >= 1) {
        const gained = Math.floor(s.popAccumulator);
        s.popAccumulator -= gained;
        s.population = Math.min(
          s.maxPopulation + Math.round(s.maxPopulation * 0.01),
          s.population + gained
        );
        s.recentBirths += gained;
      } else if (s.popAccumulator <= -1) {
        const lost = Math.floor(-s.popAccumulator);
        s.popAccumulator += lost;
        s.population = Math.max(
          Math.round(cfg.initialPop * 0.72),
          s.population - lost
        );
        s.recentDeaths += lost;
      }
    } else {
      // Goblin İni: single unified food supply (et), no happiness/crime, no city warehouse categories!
      const foodFill = s.stocks.et / Math.max(1, s.capacity.et);
      const prevOverflow = s.foodOverflowActive;
      s.foodOverflowActive = foodFill >= 0.86;

      if (s.foodOverflowActive && !prevOverflow) {
        const alertKey = 'goblin:overflow';
        const lastAt = state.lastAlertAt[alertKey] ?? -Infinity;
        if (stepEndMinutes - lastAt >= 6 * MINUTES_PER_DAY) {
          state.lastAlertAt[alertKey] = stepEndMinutes;
          pushWorldEvent(
            state,
            'civic',
            stepEndMinutes,
            'Goblin İni yemek depoları taşma sınırında',
            'Yüksek gıda bolluğu mağaradaki sürü artışını hızlandırıyor; büyüyen sürü yakında daha fazla erzak tüketecek.',
            'goblin-ini'
          );
        }
      }

      // Aggression rises sharply as food coverage falls or horde size swells beyond comfortable foraging limits
      const hungerDrive =
        s.foodDaysCover < 11 ? (11 - s.foodDaysCover) * 6.8 : -(s.foodDaysCover - 11) * 1.4;
      const hordePressure = Math.max(0, (s.population - 520) / 14);
      const targetAggression = clamp(32 + hungerDrive + hordePressure, 15, 98);
      s.aggression += (targetAggression - s.aggression) * (dtDays / 2.2);

      // Horde growth driven by food surplus/overflow & captives; scarcity triggers infighting
      const foodOverflowBonus = s.foodOverflowActive
        ? 4.6
        : foodFill >= 0.55
          ? 3.1
          : s.foodDaysCover >= 6.2
            ? 2.0
            : 0.55;
      const captiveBroodBoost = Math.min(2.4, s.captives * 0.22);
      const winterBroodDrag = season === 'winter' ? -0.35 : 0;
      const hungerLoss = s.foodDaysCover < 4.5 ? (4.5 - s.foodDaysCover) * 0.75 : 0;
      const crowdCap = clamp(
        (s.maxPopulation - s.population) / 60,
        -0.35,
        1
      );
      const goblinDailyNetPop =
        (foodOverflowBonus + captiveBroodBoost) * Math.max(0.24, crowdCap) +
        winterBroodDrag -
        hungerLoss +
        (nextRand(state) - 0.5) * 0.25;

      s.popAccumulator += goblinDailyNetPop * dtDays;
      if (s.popAccumulator >= 1) {
        const gained = Math.floor(s.popAccumulator);
        s.popAccumulator -= gained;
        s.population = Math.min(s.maxPopulation, s.population + gained);
        s.recentBirths += gained;
      } else if (s.popAccumulator <= -1) {
        const lost = Math.floor(-s.popAccumulator);
        s.popAccumulator += lost;
        s.population = Math.max(220, s.population - lost);
        s.recentDeaths += lost;
      }

      // Once Goblin İni population reaches 550 / 860, small breakaway warbands leave to pitch temporary camps outside Goblin Vadisi
      if (
        s.population >= 550 &&
        state.goblinCamps.length < 4 &&
        stepEndMinutes >= state.nextCampSpawnCheckAt
      ) {
        const spawned = trySpawnGoblinCamp(state, s, stepEndMinutes);
        if (spawned) {
          // Öfkeli (saldırgan) Goblin İni yeni grupları daha sık dışarı salar
          const lairPressure = s.aggression >= 70 ? 0.6 : 1;
          state.nextCampSpawnCheckAt =
            stepEndMinutes + (28 + nextRand(state) * 32) * 60 * lairPressure;
        } else {
          state.nextCampSpawnCheckAt = stepEndMinutes + 12 * 60;
        }
      }

      // Captive attrition from harsh, unsanitary cave conditions, winter cold & food scarcity
      if (s.captives > 0) {
        const perCaptiveDailyLoss =
          0.009 +
          (season === 'winter' ? 0.006 : 0) +
          (s.foodDaysCover < 6 ? 0.01 : 0);
        s.captiveAttritionAcc += s.captives * perCaptiveDailyLoss * dtDays;
        if (s.captiveAttritionAcc >= 1) {
          const lostCaptives = Math.min(s.captives, Math.floor(s.captiveAttritionAcc));
          s.captiveAttritionAcc -= lostCaptives;
          s.captives = Math.max(0, s.captives - lostCaptives);
          const alertKey = 'goblin:captive_loss';
          const lastAt = state.lastAlertAt[alertKey] ?? -Infinity;
          if (stepEndMinutes - lastAt >= 18 * MINUTES_PER_DAY) {
            state.lastAlertAt[alertKey] = stepEndMinutes;
            pushWorldEvent(
              state,
              'civic',
              stepEndMinutes,
              'Goblin İni mağarasında esir kaybı',
              `Sağlıksız mağara koşulları ve erzak darlığı nedeniyle ${lostCaptives} esir yaşamını yitirdi (kalan esir: ${s.captives}).`,
              'goblin-ini'
            );
          }
        }
      } else {
        s.captiveAttritionAcc = 0;
      }

      // Check goblin raiding sortie when aggression climbs
      if (stepEndMinutes >= state.nextGoblinRaidCheckAt) {
        const rand = nextRand(state);
        const raidChance = clamp((s.aggression - 34) / 70, 0.08, 0.88);
        if (rand < raidChance) {
          const scale = 0.65 + (s.aggression / 100) * 0.85;
          const lootFood = Math.round((28 + nextRand(state) * 32) * scale);
          s.stocks.et = Math.min(s.capacity.et, s.stocks.et + lootFood);

          // Occasional skirmish casualties & rare captive taken during aggressive raids
          const casualties = Math.floor(nextRand(state) * 4) + (s.aggression > 70 ? 2 : 0);
          if (casualties > 0) {
            s.population = Math.max(220, s.population - casualties);
            s.recentDeaths += casualties;
          }

          let captiveNote = '';
          if (s.aggression >= 60 && s.captives < 18 && nextRand(state) < 0.34) {
            s.captives += 1;
            captiveNote = ' · 1 yeni esir mağaraya getirildi';
          }

          s.foodDaysCover = computeFoodDaysCover(s, season);
          s.aggression = Math.max(24, s.aggression - 14);

          pushWorldEvent(
            state,
            'raid',
            stepEndMinutes,
            'Goblin İni çevre geçitlere baskın düzenledi',
            `Yağmacı gruplar mağaraya ${lootFood} birim gıda taşıdı${captiveNote}${
              casualties > 0 ? ` (${casualties} goblin çatışmada eksildi)` : ''
            }.`,
            'goblin-ini'
          );
        }
        state.nextGoblinRaidCheckAt =
          stepEndMinutes + (42 + nextRand(state) * 44) * 60;
      }

      // Record goblin horde size surges/drops in world chronicle
      const lastPop = state.lastPopMilestone['goblin-ini'] ?? cfg.initialPop;
      const diff = s.population - lastPop;
      if (Math.abs(diff) >= 20) {
        state.lastPopMilestone['goblin-ini'] = s.population;
        pushWorldEvent(
          state,
          diff > 0 ? 'raid' : 'civic',
          stepEndMinutes,
          `Goblin İni sürüsü ${s.population.toLocaleString('tr-TR')} gobline ulaştı`,
          diff > 0
            ? `Sürü +${diff} büyüdü; artan gıda tüketimi çevredeki baskın riskini yükseltiyor (saldırganlık %${Math.round(s.aggression)}).`
            : `Açlık ve sürü içi çatışmalarla son dönemde ${Math.abs(diff)} goblin eksildi.`,
          'goblin-ini'
        );
      }
    }

    // Gentle decay on rolling counters every new midnight so recentBirths/Deaths stays a fresh window
    if (cal.hour === 0) {
      s.recentBirths = Math.floor(s.recentBirths * 0.94);
      s.recentDeaths = Math.floor(s.recentDeaths * 0.94);
    }

    // Record notable civic population milestones for civilized settlements
    if (id !== 'goblin-ini') {
      const stepThreshold =
        s.maxPopulation >= 5000 ? 12 : s.maxPopulation >= 1000 ? 6 : 3;
      const lastPop = state.lastPopMilestone[id] ?? cfg.initialPop;
      const diff = s.population - lastPop;
      if (Math.abs(diff) >= stepThreshold) {
        state.lastPopMilestone[id] = s.population;
        pushWorldEvent(
          state,
          'civic',
          stepEndMinutes,
          `${SETTLEMENT_NAMES[id]} nüfusu ${s.population.toLocaleString('tr-TR')} oldu`,
          diff > 0
            ? `Refah ve gıda bolluğuyla son dönemde +${diff} kişilik artış yaşandı (mutluluk %${Math.round(s.happiness)}).`
            : `Son dönemde ${Math.abs(diff)} kişilik nüfus azalması kaydedildi (mutluluk %${Math.round(s.happiness)}).`,
          id
        );
      }
    }
  }

  // 2a. Şehir hayatı (fiyat, huzursuzluk, kriz, mülteci, şenlik) ve söylentilerin yayılması
  stepCityLife(state, stepEndMinutes, cal, {
    rand: () => nextRand(state),
    push: (kind, title, detail, sid) => pushWorldEvent(state, kind, stepEndMinutes, title, detail, sid),
  });
  if (cal.hour === 0) stepRumorNetwork(state, stepEndMinutes);
  stepNpcLife(state, stepEndMinutes, cal, {
    rand: () => nextRand(state),
    push: (kind, title, detail, sid) => pushWorldEvent(state, kind, stepEndMinutes, title, detail, sid),
  });
  stepStoryChains(state, stepEndMinutes, cal, {
    rand: () => nextRand(state),
    push: (kind, title, detail, sid) => pushWorldEvent(state, kind, stepEndMinutes, title, detail, sid),
  });
  stepSettlementPolitics(state, stepEndMinutes, cal, {
    rand: () => nextRand(state),
    push: (kind, title, detail, sid) => pushWorldEvent(state, kind, stepEndMinutes, title, detail, sid),
  });

  // 2b. Simulate temporary satellite Goblin Camps (foraging, growth/collapse, raids & destruction)
  stepGoblinCamps(state, stepEndMinutes, season, cal.hour);

  // 2c. Yeşilkoru Elf Korucuları & Çamlıyuva Orman Avcıları regional border defense
  if (stepEndMinutes >= state.nextRegionalDefenseCheckAt) {
    stepRegionalDefense(state, stepEndMinutes);
    state.nextRegionalDefenseCheckAt =
      stepEndMinutes + (28 + nextRand(state) * 14) * 60;
  }

  // 2d. Advance Altınova Guild Quest Board, 4 adventurer parties & garrison doctrine
  stepGuildSystem(state.guild, createGuildBridge(state), stepEndMinutes, season);

  // 3. Dispatch planned + adaptive trade shipments whenever each route's timer is due
  const routes: TradeRouteId[] = [
    'basakbuku-sogutcay',
    'sogutcay-altinova',
    'altinova-camliyuva',
    'camliyuva-yesilkoru',
    'dogu-kervan-yolu',
  ];
  for (const rId of routes) {
    if (stepEndMinutes >= state.nextDispatchAt[rId]) {
      dispatchRouteTrade(state, rId, stepEndMinutes, season);
    }
  }
}

const CAMP_BAND_NAMES = [
  'Kızıl Diş Çetesi',
  'Kara Dal Kampı',
  'Paslı Balta Bölüğü',
  'Sivri Mızrak Otağı',
  'Kül İzli Yağmacılar',
  'Çatalkaya Sürüsü',
  'Gölge Çalı Kampı',
  'Boz Kaya Çetesi',
  'Çürük Pençe Takımı',
  'Yarık Kulak Sürüsü',
  'Kemik Tepe Yağmacıları',
  'Sisli Bataklık Çetesi',
  'Kırık Kalkan Bölüğü',
  'Is Kokulu Mağara Kampı',
  'Taş Dişli Avcılar',
  'Kara Çamur Otağı',
];

function trySpawnGoblinCamp(
  state: WorldEconomyState,
  lair: SettlementSimState,
  stepEndMinutes: number
): boolean {
  const candidates = getEligibleGoblinCampHexes();
  if (candidates.length === 0) return false;

  const valid: GoblinCampCandidate[] = [];
  for (const c of candidates) {
    const tooCloseToCamp = state.goblinCamps.some(
      (existing) => hexDistanceKm({ col: existing.col, row: existing.row }, c) < 10.5
    );
    if (!tooCloseToCamp) {
      valid.push(c);
    }
  }
  if (valid.length === 0) return false;

  // Pick from top-half well-suited wilderness candidates so placement varies naturally
  const poolSize = Math.max(1, Math.min(valid.length, Math.ceil(valid.length * 0.45)));
  const pick = valid[Math.floor(nextRand(state) * poolSize)];

  const bandSize = 16 + Math.floor(nextRand(state) * 20); // 16..35 goblins (16-20 small, 21-35 large)
  const travelRation = Math.min(11, Math.max(6, Math.round(lair.stocks.et * 0.06)));
  const campId = state.nextCampId++;
  const activeNames = new Set(state.goblinCamps.map((c) => c.name));
  let baseName = `Goblin Kampı #${campId}`;
  for (let offset = 0; offset < CAMP_BAND_NAMES.length; offset++) {
    const candidateName =
      CAMP_BAND_NAMES[(campId - 1 + offset) % CAMP_BAND_NAMES.length];
    if (!activeNames.has(candidateName)) {
      baseName = candidateName;
      break;
    }
  }

  lair.population = Math.max(220, lair.population - bandSize);
  lair.stocks.et = Math.max(0, lair.stocks.et - travelRation);

  const camp: GoblinCampState = {
    id: campId,
    name: baseName,
    col: pick.col,
    row: pick.row,
    x: pick.x,
    y: pick.y,
    terrain: pick.terrain,
    regionLabel: pick.regionLabel,
    createdAtMinutes: stepEndMinutes,
    population: bandSize,
    growthAcc: 0,
    foodStock: travelRation,
    foodCapacity: 26,
    captives: 0,
    captiveAttritionAcc: 0,
    lootCopper: 20 + Math.floor(nextRand(state) * 65),
    valuables: 0,
    raidCount: 0,
    notoriety: 14,
    distantRaidExposure: 0,
    nextRaidCheckAt: stepEndMinutes + (16 + nextRand(state) * 20) * 60,
    nextPatrolCheckAt: stepEndMinutes + (72 + nextRand(state) * 36) * 60,
    nearestCityId: pick.nearestCityId,
    nearestCityDistKm: pick.nearestCityDistKm,
    statusNote: 'Yeni kuruldu; yürüme mesafesindeki izleri kolluyor',
    // Öfkeli bir vadiden çıkan grup doğrudan köylere sızmaya başlar; sakin dönemde önce hayvan çalar
    stage: lair.aggression >= 70 ? 'infiltrate' : 'steal',
    aggression: Math.round(DEFAULT_CAMP_AGGRESSION + Math.max(0, lair.aggression - 30) * 0.4),
    hasHobgoblin: false,
  };

  state.goblinCamps.push(camp);
  addRumor(state, {
    topic: 'camp_sighted',
    origin: pick.nearestCityId,
    at: stepEndMinutes,
    truthCount: bandSize,
    subjectId: `sighted:${camp.id}`,
    place: camp.regionLabel,
  });
  pushWorldEvent(
    state,
    'raid',
    stepEndMinutes,
    `${camp.name} kuruldu (${camp.regionLabel})`,
    `Goblin İni sürüsü 550 eşiğini aşınca ${bandSize} goblinlik grup vadi dışına çıkıp ${camp.regionLabel} tarafında geçici kamp kurdu. Çevredeki yollarda yürümek artık tehlikeli.`,
    'goblin-ini'
  );
  return true;
}

function returnRescuedCaptives(
  state: WorldEconomyState,
  camp: GoblinCampState,
  stepEndMinutes: number,
  rescuedByLabel?: string
): string {
  if (camp.captives <= 0) return '';
  const rescued = camp.captives;
  const hub = state.settlements[camp.nearestCityId];
  hub.population = Math.min(hub.maxPopulation + 12, hub.population + rescued);
  hub.happiness = clamp(hub.happiness + rescued * 1.4, 18, 97);
  const note = `${rescued} kurtarılan esir ${SETTLEMENT_NAMES[camp.nearestCityId]} yerleşimine sağ salim döndü (+${rescued} nüfus).`;
  if (rescuedByLabel) {
    pushWorldEvent(
      state,
      'civic',
      stepEndMinutes,
      `${SETTLEMENT_NAMES[camp.nearestCityId]} kurtarılan esirlerini karşıladı`,
      `${rescuedByLabel} tarafından kurtarılan ${rescued} kişi evine döndü; yerleşimde sevinç ve moral yükseldi (+${rescued} nüfus).`,
      camp.nearestCityId
    );
  }
  return note;
}

function markRouteRaid(
  state: WorldEconomyState,
  routeId: TradeRouteId,
  stepEndMinutes: number,
  immediateDanger = false
) {
  const rd = state.routeDanger[routeId];
  if (!rd) return;
  rd.recentRaids += 1;
  if (immediateDanger || rd.recentRaids >= 2) {
    const wasDangerous = rd.isDangerous;
    rd.isDangerous = true;
    rd.dangerUntilMinutes = Math.max(
      rd.dangerUntilMinutes,
      stepEndMinutes + 5.5 * MINUTES_PER_DAY
    );
    const meta = ROUTE_META[routeId];
    if (!wasDangerous) {
      pushWorldEvent(
        state,
        'raid',
        stepEndMinutes,
        `${meta.label} "Tehlikeli Yol" oldu`,
        `Ardışık saldırılar nedeniyle ${meta.label} trafiği yavaşladı; tüccarlar eskort bekliyor ve sevkiyatlar seyrekleşiyor.`,
        meta.hubs[0]
      );
    }
    const mid = getRouteMidpointHex(routeId);
    openCaravanEscortQuest(
      state.guild,
      createGuildBridge(state),
      routeId,
      meta.label,
      mid.col,
      mid.row,
      stepEndMinutes
    );
  }
}

function stepRegionalDefense(state: WorldEconomyState, stepEndMinutes: number) {
  // 1. Altınova Yol Devriyesi (7, 24) sweeps outer roads & farmlands (~18 km) without pulling city soldiers off the walls
  const altinovaCenter = { col: 7, row: 24 };
  const nearAltinova = state.goblinCamps
    .filter((c) => {
      const ageDays = (stepEndMinutes - c.createdAtMinutes) / MINUTES_PER_DAY;
      return (
        ageDays >= 0.9 &&
        hexDistanceKm({ col: c.col, row: c.row }, altinovaCenter) <= 18
      );
    })
    .sort(
      (a, b) =>
        hexDistanceKm({ col: a.col, row: a.row }, altinovaCenter) -
        hexDistanceKm({ col: b.col, row: b.row }, altinovaCenter)
    )[0];

  if (nearAltinova) {
    const altDist = hexDistanceKm({ col: nearAltinova.col, row: nearAltinova.row }, altinovaCenter);
    if (nearAltinova.population <= 15 && altDist <= 15.5 && nextRand(state) < 0.62) {
      const idx = state.goblinCamps.findIndex((c) => c.id === nearAltinova.id);
      if (idx !== -1) {
        const [removed] = state.goblinCamps.splice(idx, 1);
        onCampDestroyed(state, removed, stepEndMinutes);
        const rescueNote = returnRescuedCaptives(
          state,
          removed,
          stepEndMinutes,
          'Altınova Yol Devriyesi'
        );
        pushWorldEvent(
          state,
          'civic',
          stepEndMinutes,
          `Altınova Yol Devriyesi ${removed.name} kampını dağıttı`,
          `Şehir çevresindeki devriye hattına yaklaşan ${removed.population} goblinlik küçük kamp atlı yol devriyelerince dağıtıldı.${rescueNote ? ` ${rescueNote}` : ''}`,
          'altinova'
        );
      }
    } else {
      if (nearAltinova.population > 10 && nextRand(state) < 0.45) {
        nearAltinova.population = Math.max(8, nearAltinova.population - 1);
        nearAltinova.distantRaidExposure = Math.min(1, nearAltinova.distantRaidExposure + 0.16);
      }
      if (nextRand(state) < 0.85) {
        openCampRumorQuestFromRaid(
          state.guild,
          createGuildBridge(state),
          nearAltinova,
          'Altınova Yol Devriyesi yakın kamp saptadı',
          `Altınova devriyeleri şehir yakınlarında (${altDist.toFixed(1)} km) ${nearAltinova.population} goblinlik kamp izine rastladı ve loncaya bildirdi`,
          stepEndMinutes
        );
      }
    }
  }

  // 2. Yeşilkoru Elf Korucuları (53, 24) patrol within 26 km of elven forest borders
  const yesilkoruCenter = { col: 53, row: 24 };
  const nearYesilkoru = state.goblinCamps
    .filter((c) => {
      const ageDays = (stepEndMinutes - c.createdAtMinutes) / MINUTES_PER_DAY;
      return (
        ageDays >= 1.1 &&
        hexDistanceKm({ col: c.col, row: c.row }, yesilkoruCenter) <= 26
      );
    })
    .sort(
      (a, b) =>
        hexDistanceKm({ col: a.col, row: a.row }, yesilkoruCenter) -
        hexDistanceKm({ col: b.col, row: b.row }, yesilkoruCenter)
    )[0];

  if (nearYesilkoru) {
    if (nearYesilkoru.population <= 24 && nextRand(state) < 0.58) {
      const idx = state.goblinCamps.findIndex((c) => c.id === nearYesilkoru.id);
      if (idx !== -1) {
        const [removed] = state.goblinCamps.splice(idx, 1);
        onCampDestroyed(state, removed, stepEndMinutes);
        const rescueNote = returnRescuedCaptives(
          state,
          removed,
          stepEndMinutes,
          'Yeşilkoru Elf Korucuları'
        );
        pushWorldEvent(
          state,
          'civic',
          stepEndMinutes,
          `Yeşilkoru Elf Korucuları ${removed.name} kampını dağıttı`,
          `Orman sınırına yaklaşan ${removed.population} goblinlik kamp elf okçuları tarafından sessizce yok edildi.${rescueNote ? ` ${rescueNote}` : ''}`,
          'yesilkoru'
        );
      }
    } else if (nextRand(state) < 0.76) {
      openCampRumorQuestFromRaid(
        state.guild,
        createGuildBridge(state),
        nearYesilkoru,
        'Yeşilkoru Elf Korucuları sınır kampı bildirdi',
        `Yeşilkoru korucuları orman sınırında ${nearYesilkoru.population} goblinlik kamp saptadı ve Altınova Loncası'na ulak çıkardı`,
        stepEndMinutes
      );
    }
  }

  // 3. Çamlıyuva Orman Avcıları (13, 39) guard their hunting grounds & thin winter predators
  const camliyuvaCenter = { col: 13, row: 39 };
  const nearCamliyuva = state.goblinCamps
    .filter((c) => {
      const ageDays = (stepEndMinutes - c.createdAtMinutes) / MINUTES_PER_DAY;
      return (
        ageDays >= 1.1 &&
        hexDistanceKm({ col: c.col, row: c.row }, camliyuvaCenter) <= 23
      );
    })
    .sort(
      (a, b) =>
        hexDistanceKm({ col: a.col, row: a.row }, camliyuvaCenter) -
        hexDistanceKm({ col: b.col, row: b.row }, camliyuvaCenter)
    )[0];

  if (nearCamliyuva) {
    if (nearCamliyuva.population <= 21 && nextRand(state) < 0.54) {
      const idx = state.goblinCamps.findIndex((c) => c.id === nearCamliyuva.id);
      if (idx !== -1) {
        const [removed] = state.goblinCamps.splice(idx, 1);
        onCampDestroyed(state, removed, stepEndMinutes);
        const rescueNote = returnRescuedCaptives(
          state,
          removed,
          stepEndMinutes,
          'Çamlıyuva Orman Avcıları'
        );
        pushWorldEvent(
          state,
          'civic',
          stepEndMinutes,
          `Çamlıyuva Orman Avcıları ${removed.name} kampını temizledi`,
          `Av sahasına sızan ${removed.population} goblinlik kamp Çamlıyuva izcileri tarafından baskınla dağıtıldı.${rescueNote ? ` ${rescueNote}` : ''}`,
          'camliyuva'
        );
      }
    } else if (nextRand(state) < 0.74) {
      openCampRumorQuestFromRaid(
        state.guild,
        createGuildBridge(state),
        nearCamliyuva,
        'Çamlıyuva Orman Avcıları destek istedi',
        `Çamlıyuva avcıları bölgedeki ${nearCamliyuva.population} goblinlik grubu tek başına sökemedi; Altınova Loncası'na haber gönderildi`,
        stepEndMinutes
      );
    }
  } else if (state.predatorActivity >= 58 && nextRand(state) < 0.35) {
    state.predatorActivity = Math.max(22, state.predatorActivity - 12);
  }

  // 4. City & town patrols push back roaming predators that stray inside Altınova, Yeşilkoru, or Çamlıyuva patrol belts
  for (const w of state.wildlifeGroups) {
    if (w.category !== 'predator' || stepEndMinutes < w.calmUntilMinutes) continue;
    const patrol = getPatrolCoverageAt(w.col, w.row);
    if (patrol.isMajorPatrolBelt && patrol.patrolPct >= 40) {
      const repelProb = clamp(patrol.patrolPct / 108, 0.35, 0.85);
      if (nextRand(state) < repelProb) {
        w.calmUntilMinutes = stepEndMinutes + 1.8 * MINUTES_PER_DAY;
        w.hunger = Math.max(18, w.hunger - 14);
        w.aggression = Math.max(18, w.aggression - 18);
        w.statusNote = `${patrol.patrolName} tarafından yerleşim çevresinden uzaklaştırıldı`;
        state.predatorActivity = Math.max(20, state.predatorActivity - 5);
      }
    }
  }
}

function createGuildBridge(state: WorldEconomyState): GuildEconomyBridge {
  const alt = state.settlements.altinova;
  const altHerbRatio = alt.medicinalHerbStock / Math.max(1, alt.medicinalHerbCapacity);
  const illFactor = clamp((alt.illnessRatePct - 0.35) / 0.7, 0, 1);
  const stockDeficit = clamp((0.62 - altHerbRatio) / 0.52, 0, 1);
  const herbUrgency = clamp(illFactor * 0.45 + stockDeficit * 0.65, 0, 1);
  const herbRecoveryMultiplier = clamp(1.0 + altHerbRatio * 0.45, 1.0, 1.45);
  const predatorUrgency = clamp((state.predatorActivity - 30) / 55, 0, 1);

  return {
    nextRand: () => nextRand(state),
    goblinCamps: state.goblinCamps,
    removeGoblinCamp: (campId: number, outcomeSummary: string) => {
      const idx = state.goblinCamps.findIndex((c) => c.id === campId);
      if (idx === -1) return null;
      const [removed] = state.goblinCamps.splice(idx, 1);
      onCampDestroyed(state, removed, state.lastSimMinutes);
      const rescuedNote = returnRescuedCaptives(
        state,
        removed,
        state.lastSimMinutes,
        outcomeSummary
      );
      return { camp: removed, rescuedNote };
    },
    goblinLairPopulation: state.settlements['goblin-ini'].population,
    goblinLairAggression: state.settlements['goblin-ini'].aggression,
    herbUrgency,
    herbRecoveryMultiplier,
    predatorUrgency,
    weather: state.weather,
    pickForestQuestHex: (kind: 'herb' | 'beast') => {
      const forestHexes = getForestQuestHexes();
      if (forestHexes.length === 0) return null;
      if (kind === 'beast') {
        const activePreds = state.wildlifeGroups
          .filter((w) => w.category === 'predator' && state.lastSimMinutes >= w.calmUntilMinutes)
          .sort((a, b) => b.hunger + b.aggression - (a.hunger + a.aggression));
        const topPred = activePreds[0];
        if (topPred) {
          const nearHex =
            forestHexes.find((h) => h.col === topPred.col && h.row === topPred.row) ??
            [...forestHexes].sort(
              (a, b) =>
                hexDistanceKm(a, { col: topPred.col, row: topPred.row }) -
                hexDistanceKm(b, { col: topPred.col, row: topPred.row })
            )[0];
          if (nearHex) {
            const legend = legendOf(state, topPred.id);
            const creatureHint = legend
              ? legend.name
              : topPred.kind === 'wolf_pack'
                ? 'Kurt'
                : topPred.kind === 'bear'
                  ? 'Ayı'
                  : 'Vaşak';
            return {
              ...nearHex,
              creatureHint,
              rankHint: legend ? 'B' : topPred.kind === 'wolf_pack' ? 'C' : 'B',
            };
          }
        }
      }

      // Prefer rich, un-depleted forest hexes for herbs or fallback beast contracts
      const scored = forestHexes
        .map((h) => ({
          hex: h,
          richness: state.hexHerbRichness[hexKey(h.col, h.row)] ?? 1.0,
        }))
        .sort((a, b) => b.richness - a.richness);
      const topPool = scored.slice(0, Math.max(4, Math.ceil(scored.length * 0.35)));
      const pick = topPool[Math.floor(nextRand(state) * topPool.length)]?.hex ?? forestHexes[0];
      return pick;
    },
    consumeForestHerbs: (col: number, row: number) => {
      const k = hexKey(col, row);
      state.hexHerbRichness[k] = 0.28;
    },
    deliverMedicinalHerbs: (bundles: number, partyName: string, stepEndMinutes: number) => {
      const prevIll = alt.illnessRatePct;
      alt.medicinalHerbStock = Math.min(
        alt.medicinalHerbCapacity,
        alt.medicinalHerbStock + bundles
      );
      alt.illnessRatePct = clamp(alt.illnessRatePct - 0.06, 0.2, 1.25);
      // Share a small bundle with Söğütçay & Başakbükü clinics
      const villageShare = Math.max(1, Math.round(bundles * 0.25));
      for (const vid of ['sogutcay', 'basakbuku'] as SettlementId[]) {
        const vs = state.settlements[vid];
        vs.medicinalHerbStock = Math.min(
          vs.medicinalHerbCapacity,
          vs.medicinalHerbStock + villageShare
        );
      }
      pushWorldEvent(
        state,
        'civic',
        stepEndMinutes,
        `Altınova şifahanesine ${bundles} demet şifalı bitki geldi`,
        `${partyName} tarafından getirilen bitkiler şehir ve köy şifahanelerini tazeledi (hastalık oranı %${prevIll.toFixed(2).replace('.', ',')} → %${alt.illnessRatePct.toFixed(2).replace('.', ',')}).`,
        'altinova'
      );
      return `Altınova şifahanesine ${bundles} demet şifa otu teslim edildi (stok ${Math.round(alt.medicinalHerbStock)}/${alt.medicinalHerbCapacity}).`;
    },
    calmPredators: (stepEndMinutes: number, targetCol?: number, targetRow?: number, slain?: boolean) => {
      state.predatorActivity = Math.max(20, state.predatorActivity - 22);
      state.predatorCalmedUntilMinutes = stepEndMinutes + 2.8 * MINUTES_PER_DAY;
      const preds = state.wildlifeGroups.filter((w) => w.category === 'predator');
      if (preds.length > 0) {
        const target =
          targetCol !== undefined && targetRow !== undefined
            ? [...preds].sort(
                (a, b) =>
                  hexDistanceKm({ col: a.col, row: a.row }, { col: targetCol, row: targetRow }) -
                  hexDistanceKm({ col: b.col, row: b.row }, { col: targetCol, row: targetRow })
              )[0]
            : [...preds].sort((a, b) => b.hunger - a.hunger)[0];
        if (target) {
          // Yırtıcı gerçekten öldürüldüyse sürü seyrelir (kurt sürüsü 3'ün, ayı/vaşak 1'in altına inmez).
          // Yalnızca görev yerinin yakınındaki (≤16 km) sürü etkilenir; uzaktaki sürü yalnızca ürker.
          const near =
            targetCol === undefined ||
            targetRow === undefined ||
            hexDistanceKm({ col: target.col, row: target.row }, { col: targetCol, row: targetRow }) <= 16;
          const floor = target.kind === 'wolf_pack' ? 3 : 1;
          const culled = slain && near && target.count > floor ? 1 : 0;
          if (culled > 0) {
            target.count -= culled;
            tallyWildlifeLoss(target, 'hunters', culled);
          }
          // Sürünün başında bir efsane varsa o da düşebilir
          const fallen = slain ? onPredatorSlain(state, target.id, stepEndMinutes, () => nextRand(state)) : undefined;
          if (fallen) {
            pushWorldEvent(
              state,
              'civic',
              stepEndMinutes,
              `${fallen.name} öldürüldü`,
              `Lonca avcıları yıllardır anlatılan ${fallen.name}'i sonunda devirdi. Postu Altınova lonca salonunun duvarına asıldı; köylerde kutlama yapılıyor.`,
              'altinova'
            );
          }
          target.calmUntilMinutes = stepEndMinutes + 4.5 * MINUTES_PER_DAY;
          target.hunger = Math.max(15, target.hunger - 36);
          target.aggression = Math.max(18, target.aggression - 28);
          target.statusNote = 'Lonca avcılarınca seyreltildi; derin ormana çekildi';
        }
      }
      pushWorldEvent(
        state,
        'civic',
        stepEndMinutes,
        'Orman yırtıcıları kontrol altına alındı',
        'Lonca avcıları bölgedeki kurt ve ayı tehdidini kırdı; Söğütçay ve Çamlıyuva odun/av üretimi normale dönüyor.',
        'camliyuva'
      );
    },
    markRouteEscorted: (routeId, stepEndMinutes) => {
      const rd = state.routeDanger[routeId];
      if (!rd) return;
      rd.escortBonusUntilMinutes = stepEndMinutes + 4.5 * MINUTES_PER_DAY;
      rd.dangerUntilMinutes = Math.min(
        rd.dangerUntilMinutes,
        stepEndMinutes + 2.5 * MINUTES_PER_DAY
      );
      rd.recentRaids = Math.max(0, rd.recentRaids - 1);
      if (rd.recentRaids === 0) {
        rd.isDangerous = false;
      }
      pushWorldEvent(
        state,
        'civic',
        stepEndMinutes,
        `${ROUTE_META[routeId].label} eskort eşliğiyle açıldı`,
        `Lonca muhafızları kervanlara eşlik etti; ${ROUTE_META[routeId].label} üzerindeki ticaret trafiği tekrar hızlandı.`,
        ROUTE_META[routeId].hubs[0]
      );
    },
    getCampBountyMultiplier: (campId: number) => {
      const camp = state.goblinCamps.find((c) => c.id === campId);
      if (!camp) return 1.0;
      let mult = 1.0;
      const targets = getCampRaidTargets(camp.col, camp.row);
      if (targets.some((t) => t.routeId && state.routeDanger[t.routeId]?.isDangerous)) {
        mult += 0.12;
      }
      if (state.settlements[camp.nearestCityId].happiness < 64) {
        mult += 0.08;
      }
      return mult;
    },
    pushEvent: (kind, atMinutes, title, detail, settlementId) => {
      pushWorldEvent(state, kind, atMinutes, title, detail, settlementId);
    },
    addGuildRumor: (topic, place, subjectId, origin) =>
      addRumor(state, { topic, origin, at: state.lastSimMinutes, subjectId, place, lifeDays: 30 }),
    takeNotableRecruit: () => takeNotableRecruit(state, state.lastSimMinutes),
    notableFate: (notableId, fate, note) => recordNotableFate(state, notableId, fate, note, state.lastSimMinutes),
  };
}

function chooseRegionalRuralPatrol(
  state: WorldEconomyState,
  cityId: CivilizedHubId
): string {
  const r = nextRand(state);
  // Altınova city soldiers remain inside city walls unless a major threat erupts;
  // unattended camps elsewhere are eventually confronted by regional rangers or village militias.
  if (cityId === 'yesilkoru' && r < 0.65) return 'Yeşilkoru Okçu Kolcuları';
  if (cityId === 'camliyuva' && r < 0.65) return 'Çamlıyuva Avcı Birliği';
  if (cityId === 'basakbuku' && r < 0.5) return 'Başakbükü Milis Devriyesi';
  if (cityId === 'sogutcay' && r < 0.5) return 'Söğütçay Korucu Devriyesi';
  return 'Gezgin Ödül Avcıları';
}

/**
 * Bir kamp yok edildiğinde: Goblin İni intikam hırsıyla kabarır ve haber köylere yayılır.
 */
function onCampDestroyed(state: WorldEconomyState, camp: GoblinCampState, at: number) {
  const lair = state.settlements['goblin-ini'];
  lair.aggression = clamp(lair.aggression + 5, 0, 100);
  addRumor(state, {
    topic: 'camp_cleared',
    origin: camp.nearestCityId,
    at,
    truthCount: camp.population,
    subjectId: `cleared:${camp.id}`,
    place: camp.regionLabel,
  });
}

/** Oyuncu (ya da partisi) bir kampı dağıttı: kamp kalkar, esirler evine döner, haber yayılır. */
export function destroyGoblinCampByPlayer(state: WorldEconomyState, campId: number, label: string): string | null {
  const idx = state.goblinCamps.findIndex((c) => c.id === campId);
  if (idx === -1) return null;
  const [removed] = state.goblinCamps.splice(idx, 1);
  const lair = state.settlements['goblin-ini'];
  lair.aggression = clamp(lair.aggression + 5, 0, 100);
  const note = returnRescuedCaptives(state, removed, state.lastSimMinutes, label);
  pushWorldEvent(
    state,
    'civic',
    state.lastSimMinutes,
    `${removed.name} kampı dağıtıldı`,
    `${label} ${removed.regionLabel} çevresindeki ${removed.name} kampını dağıttı.${note ? ` ${note}` : ''}`,
    removed.nearestCityId
  );
  return note;
}

/** Kamptan birkaç esir kurtarıldı: evlerine döner. Kurtarılan sayıyı döndürür. */
export function rescueCampCaptives(state: WorldEconomyState, campId: number, n: number, label: string): number {
  const camp = state.goblinCamps.find((c) => c.id === campId);
  if (!camp || camp.captives <= 0 || n <= 0) return 0;
  const k = Math.min(camp.captives, Math.round(n));
  camp.captives -= k;
  const hub = state.settlements[camp.nearestCityId];
  hub.population = Math.min(hub.maxPopulation + 12, hub.population + k);
  hub.happiness = clamp(hub.happiness + k * 1.4, 18, 97);
  pushWorldEvent(
    state,
    'civic',
    state.lastSimMinutes,
    `${SETTLEMENT_NAMES[camp.nearestCityId]} kurtarılan esirlerini karşıladı`,
    `${label} ${camp.name} kampından ${k} esiri kurtardı; evlerine döndüler.`,
    camp.nearestCityId
  );
  return k;
}

function pickFreeCampName(state: WorldEconomyState, extraTaken: readonly GoblinCampState[], seed: number): string {
  const taken = new Set([...state.goblinCamps, ...extraTaken].map((c) => c.name));
  for (let offset = 0; offset < CAMP_BAND_NAMES.length; offset++) {
    const candidate = CAMP_BAND_NAMES[(seed + offset) % CAMP_BAND_NAMES.length];
    if (!taken.has(candidate)) return candidate;
  }
  return `Goblin Kampı #${seed}`;
}

function stepGoblinCamps(
  state: WorldEconomyState,
  stepEndMinutes: number,
  season: SeasonId,
  hour: number
) {
  if (state.goblinCamps.length === 0) return;

  const dtDays = 1 / 24;
  const surviving: GoblinCampState[] = [];
  const pendingFission: GoblinCampState[] = [];

  for (const camp of state.goblinCamps) {
    // 0. Goblin davranış ekolojisi: aşamalar, saldırganlık, gece hırsızlığı, hobgoblin, esirler
    stepGoblinEcology(camp, state, stepEndMinutes, season, hour, {
      pushEvent: (kind, title, detail, sid) => pushWorldEvent(state, kind, stepEndMinutes, title, detail, sid),
    });
    // 0b. Bölünme: yalnızca boş kamp yuvası varsa (en fazla 4 kamp)
    const freeSlots = 4 - state.goblinCamps.length - pendingFission.length;
    const child = planGoblinFission(
      camp,
      state,
      stepEndMinutes,
      freeSlots,
      [...state.goblinCamps, ...pendingFission],
      pickFreeCampName(state, pendingFission, state.nextCampId)
    );
    if (child) {
      pendingFission.push(child);
      pushWorldEvent(
        state,
        'goblin_fission',
        stepEndMinutes,
        `${camp.name} bölündü: ${child.name} ortaya çıktı`,
        `Kalabalıklaşan kampta erzak kavgası çıktı; ${child.population} goblinlik bir grup ayrılıp ${child.regionLabel} tarafında yeni bir mevzi kurdu. Bölgede goblin izleri çoğalıyor.`,
        camp.nearestCityId
      );
      addRumor(state, {
        topic: 'camp_split',
        origin: camp.nearestCityId,
        at: stepEndMinutes,
        truthCount: child.population,
        subjectId: `split:${child.id}`,
        place: camp.regionLabel,
      });
    }
    // 1. Small food stock balance (foraging vs warband consumption) & organic growth / winter collapse
    const nearbyWildPrey = state.wildlifeGroups.some(
      (w) =>
        w.category === 'herbivore' &&
        hexDistanceKm({ col: w.col, row: w.row }, { col: camp.col, row: camp.row }) <= 9.5
    );
    const weatherForageMult = WEATHER_META[state.weather].foragingMult;
    const dailyNeed = 0.034 * camp.population * (season === 'winter' ? 1.08 : 1.0);
    const dailyForage =
      (camp.terrain === 'forest' ? 0.78 : camp.terrain === 'plains' ? 0.58 : 0.39) *
      (season === 'winter' ? 0.48 : 1.0) *
      weatherForageMult *
      (nearbyWildPrey ? 1.14 : 1.0) *
      (camp.hasHobgoblin ? 1.15 : 1.0); // lider av gruplarını düzenler
    camp.foodStock = clamp(
      camp.foodStock + (dailyForage - dailyNeed) * dtDays,
      0,
      camp.foodCapacity
    );

    if (camp.foodStock < 1.6) {
      camp.growthAcc = Math.max(0, camp.growthAcc - dtDays * 0.45);
      const starveProb = season === 'winter' ? 0.16 : 0.05;
      if (nextRand(state) < starveProb) {
        camp.population = Math.max(0, camp.population - 1);
        camp.statusNote =
          season === 'winter'
            ? 'Kış soğuğunda erzak bulamıyor; sürü zayıflıyor'
            : 'Erzak kıtlığı sürüyor; acil baskın arıyor';
      }
    } else if (camp.foodStock >= 11 && camp.population < 29 && camp.raidCount >= 1) {
      // Successful raids & surplus food allow a small camp to swell into a B-rank threat!
      const growthPerDay =
        0.65 + (camp.foodStock - 11) * 0.06 + (season === 'winter' ? -0.18 : 0.1);
      camp.growthAcc += Math.max(0, growthPerDay) * dtDays;
      if (camp.growthAcc >= 1) {
        camp.growthAcc -= 1;
        const prevPop = camp.population;
        camp.population += 1;
        camp.foodStock = Math.max(0, camp.foodStock - 1.4);
        if (prevPop <= 20 && camp.population > 20) {
          pushWorldEvent(
            state,
            'raid',
            stepEndMinutes,
            `${camp.name} büyüyerek ${camp.population} gobline ulaştı!`,
            `Bol erzak ve başarılı yağmalar sayesinde ${camp.regionLabel} kampı B-sınıfı tehdide dönüştü; artık tek başına C-sınıfı partiler için fazla kalabalık.`,
            camp.nearestCityId
          );
        }
      }
    }

    // 2. Captive attrition under harsh makeshift camp conditions
    if (camp.captives > 0) {
      const lossPerDay =
        0.012 + (season === 'winter' ? 0.008 : 0) + (camp.foodStock < 4 ? 0.015 : 0);
      camp.captiveAttritionAcc += camp.captives * lossPerDay * dtDays;
      if (camp.captiveAttritionAcc >= 1) {
        const lost = Math.min(camp.captives, Math.floor(camp.captiveAttritionAcc));
        camp.captiveAttritionAcc -= lost;
        camp.captives = Math.max(0, camp.captives - lost);
      }
    } else {
      camp.captiveAttritionAcc = 0;
    }

    // 3. Periodic walking-distance & night-sortie raids (roads, convoys, farmlands, unwalled villages & local woods)
    // Açık baskın yalnızca 'raid' aşamasında; önceki aşamalarda kamp geceleri sessizce çalar
    if (stepEndMinutes >= camp.nextRaidCheckAt && camp.population > 0 && !isCampInRaidStage(camp)) {
      camp.nextRaidCheckAt = stepEndMinutes + 24 * 60;
    } else if (stepEndMinutes >= camp.nextRaidCheckAt && camp.population > 0) {
      const hungerDrive = camp.foodStock < 9 ? 0.24 : 0;
      let raidChance = clamp(
        0.3 + hungerDrive + (camp.population - 20) * 0.008,
        0.26,
        0.78
      );
      // Hobgoblin liderli sürü daha planlı: baskın olasılığı artar
      if (camp.hasHobgoblin) raidChance = clamp(raidChance * 1.18, 0.26, 0.82);
      if (nextRand(state) < raidChance) {
        camp.raidCount += 1;
        onCampRaidSucceeded(camp);
        const targets = getCampRaidTargets(camp.col, camp.row);

        // Check if any live trade shipment is currently moving along a reachable road target
        let ambushedShipment: ActiveShipment | null = null;
        let ambushedRoadTarget: CampRaidTarget | null = null;
        const roadTargets = targets.filter((t) => t.kind === 'road' && t.routeId);
        for (const rt of roadTargets) {
          const hit = state.activeShipments.find((sh) => {
            if (sh.routeId !== rt.routeId) return false;
            const total = Math.max(1, sh.arriveMinutes - sh.departMinutes);
            const prog = (stepEndMinutes - sh.departMinutes) / total;
            return prog >= 0.12 && prog <= 0.88;
          });
          if (hit) {
            ambushedShipment = hit;
            ambushedRoadTarget = rt;
            break;
          }
        }

        let foodLoot = 4 + Math.floor(nextRand(state) * 8);
        let copperLoot = 45 + Math.floor(nextRand(state) * 110);
        let valLoot =
          nextRand(state) < 0.65 ? (nextRand(state) < 0.28 ? 2 : 1) : 0;
        let casualties =
          nextRand(state) < 0.36 ? 1 : nextRand(state) < 0.12 ? 2 : 0;
        let captiveProb = 0.25;
        let notorietyGain = 12;
        let raidedDistanceKm = 0;
        let raidTargetCol = camp.col;
        let raidTargetRow = camp.row;
        let eventTitle = `${camp.name} yakın çevrede baskın düzenledi`;
        let eventLead = `${camp.regionLabel} çevresinde yürüme mesafesindeki yolcu ve avcılara pusu kuruldu`;
        let eventHub: SettlementId = camp.nearestCityId;
        let statusNote = `Son baskında +${foodLoot} erzak ve ${formatMoneyCompact(copperLoot)} yağmaladı`;

        const formatWalkLabel = (mins: number) => {
          const hrs = mins / 60;
          return hrs < 1.5
            ? `${Math.max(15, Math.round(mins))} dk`
            : `${hrs.toFixed(1).replace('.0', '')} sa`;
        };

        if (ambushedShipment && ambushedRoadTarget && nextRand(state) < 0.72) {
          // Ambush a live caravan / village wagon along the threatened road
          const sh = ambushedShipment;
          const cargoKeys = Object.keys(sh.cargo) as GoodId[];
          let stolenFood = 0;
          let stolenVal = 0;
          for (const gId of cargoKeys) {
            const qty = sh.cargo[gId] ?? 0;
            if (qty <= 2) continue;
            const take = Math.max(1, Math.min(Math.floor(qty * 0.2), 7));
            sh.cargo[gId] = qty - take;
            if (gId === 'tahil' || gId === 'et') {
              stolenFood += take;
            } else {
              stolenVal += take;
            }
          }
          // Slightly delay convoy arrival (2-4 hours regrouping after skirmish)
          sh.arriveMinutes += (2 + Math.floor(nextRand(state) * 3)) * 60;

          foodLoot = Math.max(5, Math.min(13, 4 + stolenFood));
          copperLoot = 95 + Math.floor(nextRand(state) * 145) + stolenVal * 15;
          valLoot = Math.max(1, stolenVal >= 3 ? 2 : 1);
          casualties = nextRand(state) < 0.52 ? 1 : nextRand(state) < 0.2 ? 2 : 0;
          captiveProb = 0.28;
          notorietyGain = 18;
          raidedDistanceKm = ambushedRoadTarget.distanceKm;
          raidTargetCol = ambushedRoadTarget.closestCol;
          raidTargetRow = ambushedRoadTarget.closestRow;
          eventHub = ambushedRoadTarget.linkedSettlementId;

          const walkTxt = formatWalkLabel(ambushedRoadTarget.walkMinutes);
          const routeSpan = `${SETTLEMENT_NAMES[sh.from]} → ${SETTLEMENT_NAMES[sh.to]}`;
          eventTitle = `${camp.name}, ${ambushedRoadTarget.name} konvoyunu bastı`;
          eventLead = `${ambushedRoadTarget.name} (${ambushedRoadTarget.distanceKm} km / ~${walkTxt} yürüyüş) üzerinde ilerleyen ${sh.transportLabel} (${routeSpan}) pusuya düşürüldü`;
          statusNote = `${ambushedRoadTarget.name} üzerinde ${sh.transportLabel} soydu`;
          if (ambushedRoadTarget.routeId) {
            markRouteRaid(state, ambushedRoadTarget.routeId, stepEndMinutes, true);
          }
        } else if (targets.length > 0 && nextRand(state) < 0.76) {
          // Pick a reachable road, village farmland, or village / rural outskirts (closer targets heavily favored)
          const weights = targets.map((t) => {
            const distWeight = 1 / Math.pow(Math.max(4, t.distanceKm), 1.15);
            const typeBoost =
              t.kind === 'road'
                ? 1.35
                : t.kind === 'village'
                  ? 1.15
                  : t.kind === 'farmland'
                    ? 1.1
                    : 0.75;
            return distWeight * typeBoost;
          });
          const totalW = weights.reduce((acc, w) => acc + w, 0);
          let roll = nextRand(state) * totalW;
          let picked = targets[0];
          for (let idx = 0; idx < targets.length; idx++) {
            roll -= weights[idx];
            if (roll <= 0) {
              picked = targets[idx];
              break;
            }
          }

          const walkTxt = formatWalkLabel(picked.walkMinutes);
          raidedDistanceKm = picked.distanceKm;
          raidTargetCol = picked.closestCol;
          raidTargetRow = picked.closestRow;
          eventHub = picked.linkedSettlementId;
          const targetSettlement = state.settlements[picked.linkedSettlementId];

          if (picked.kind === 'road') {
            foodLoot = 4 + Math.floor(nextRand(state) * 7);
            copperLoot = 75 + Math.floor(nextRand(state) * 135);
            valLoot = nextRand(state) < 0.72 ? (nextRand(state) < 0.3 ? 2 : 1) : 0;
            captiveProb = 0.26;
            notorietyGain = 15;
            eventTitle = `${camp.name}, ${picked.name} üzerinde pusu kurdu`;
            eventLead = `${picked.distanceKm} km (~${walkTxt} yürüyüş) ötedeki ${picked.name} hattında yolcu ve yük arabalarına baskın yapıldı`;
            statusNote = `${picked.name} (${picked.distanceKm} km) üzerinde pusu kurdu`;
            if (picked.routeId) {
              markRouteRaid(state, picked.routeId, stepEndMinutes, false);
            }
          } else if (picked.kind === 'farmland') {
            foodLoot = 6 + Math.floor(nextRand(state) * 7);
            copperLoot = 35 + Math.floor(nextRand(state) * 65);
            valLoot = nextRand(state) < 0.45 ? 1 : 0;
            captiveProb = 0.2;
            notorietyGain = 14;
            if (targetSettlement) {
              const trim = Math.min(
                4,
                Math.max(0, Math.floor(targetSettlement.stocks.tahil - targetSettlement.reserveFloor.tahil * 0.5))
              );
              if (trim > 0) targetSettlement.stocks.tahil -= trim;
            }
            eventTitle = `${camp.name}, ${picked.name} çevresine gece baskını yaptı`;
            eventLead = `${picked.distanceKm} km (~${walkTxt} yürüyüş) mesafedeki ${picked.name} ambar ve ağıllarına gece sızıldı`;
            statusNote = `${picked.name} (${picked.distanceKm} km) tarlalarını yağmaladı`;
          } else if (picked.kind === 'village') {
            // Unwalled village (Söğütçay / Başakbükü): lucrative raid on outskirts, but watchmen fight back
            foodLoot = 6 + Math.floor(nextRand(state) * 8);
            copperLoot = 85 + Math.floor(nextRand(state) * 125);
            valLoot = nextRand(state) < 0.78 ? (nextRand(state) < 0.35 ? 2 : 1) : 0;
            casualties = 1 + (nextRand(state) < 0.55 ? 1 : 0) + (nextRand(state) < 0.2 ? 1 : 0);
            captiveProb = 0.34;
            notorietyGain = 21;
            if (targetSettlement) {
              const foodKey: GoodId = picked.id === 'sogutcay' ? 'et' : 'tahil';
              const trim = Math.min(
                5,
                Math.max(0, Math.floor(targetSettlement.stocks[foodKey] - targetSettlement.reserveFloor[foodKey] * 0.55))
              );
              if (trim > 0) targetSettlement.stocks[foodKey] -= trim;
            }
            eventTitle = `${camp.name}, ${picked.name} köy çevresini bastı`;
            eventLead = `${picked.distanceKm} km (~${walkTxt} gece yürüyüşü) ötedeki sursuz ${picked.name} köyünün dış ağıl ve depolarına baskın düzenlendi; köy bekçileri karşılık verdi`;
            statusNote = `${picked.name} (${picked.distanceKm} km) köy çevresine gece baskını yaptı`;
          } else {
            // Çamlıyuva rural outskirts: outer hunter sheds & forest camps only
            foodLoot = 4 + Math.floor(nextRand(state) * 6);
            copperLoot = 55 + Math.floor(nextRand(state) * 95);
            valLoot = nextRand(state) < 0.6 ? 1 : 0;
            casualties = 1 + (nextRand(state) < 0.65 ? 1 : 0) + (nextRand(state) < 0.25 ? 1 : 0);
            captiveProb = 0.16;
            notorietyGain = 22;
            eventTitle = `${camp.name}, ${picked.name} çevresine sızdı`;
            eventLead = `${picked.distanceKm} km (~${walkTxt} yürüyüş) ötedeki ${picked.name} avcı barakaları ve tuzak hatları basıldı; izci okçular sürüyü geri püskürttü`;
            statusNote = `${picked.name} (${picked.distanceKm} km) kırsalında çatıştı`;
          }
        }

        // Distant raids beyond 6.2 km leave longer tracks and sharply raise patrol detection risk
        let distantNote = '';
        if (raidedDistanceKm > GOBLIN_CAMP_WALK_RADIUS_KM) {
          const farRatio = clamp(
            (raidedDistanceKm - GOBLIN_CAMP_WALK_RADIUS_KM) /
              Math.max(1, GOBLIN_CAMP_SORTIE_RADIUS_KM - GOBLIN_CAMP_WALK_RADIUS_KM),
            0,
            1
          );
          notorietyGain += Math.round(6 + farRatio * 10);
          camp.distantRaidExposure = Math.min(
            1,
            camp.distantRaidExposure + 0.14 + farRatio * 0.22
          );
          if (farRatio >= 0.35) {
            distantNote = ' · uzun dönüş izleri devriyelerin dikkatini çekti';
          }
        }

        // Patrol interception when raiding into Altınova / Yeşilkoru / Çamlıyuva patrol zones
        const raidPatrol = getPatrolCoverageAt(raidTargetCol, raidTargetRow);
        let patrolContactNote = '';
        if (raidPatrol.patrolPct >= 28 && nextRand(state) < raidPatrol.patrolPct / 115) {
          const extraCas = raidPatrol.patrolPct >= 55 ? 2 : 1;
          casualties += extraCas;
          foodLoot = Math.max(2, Math.round(foodLoot * 0.78));
          copperLoot = Math.max(25, Math.round(copperLoot * 0.76));
          captiveProb *= 0.45;
          notorietyGain += 6 + Math.round(raidPatrol.patrolPct * 0.08);
          camp.distantRaidExposure = Math.min(1, camp.distantRaidExposure + 0.16);
          patrolContactNote = ` · ${raidPatrol.patrolName} sıcak temasla yağmayı dağıttı`;
        }

        let tookCaptive = false;
        if (camp.captives < 4 && nextRand(state) < captiveProb) {
          camp.captives += 1;
          tookCaptive = true;
        }

        camp.population = Math.max(0, camp.population - casualties);
        camp.foodStock = Math.min(camp.foodCapacity, camp.foodStock + foodLoot);
        camp.lootCopper += copperLoot;
        camp.valuables += valLoot;
        camp.notoriety = clamp(
          camp.notoriety + notorietyGain + copperLoot * 0.03 + valLoot * 6 + (tookCaptive ? 8 : 0),
          0,
          100
        );
        camp.statusNote = statusNote;

        const spoilsParts: string[] = [`${foodLoot} erzak`, formatMoneyCompact(copperLoot)];
        if (valLoot > 0) spoilsParts.push(`${valLoot} değerli eşya`);
        if (tookCaptive) spoilsParts.push('1 esir');

        pushWorldEvent(
          state,
          'raid',
          stepEndMinutes,
          eventTitle,
          `${eventLead}: ${spoilsParts.join(', ')}${
            casualties > 0 ? ` (${casualties} goblin kaybı)` : ''
          }${distantNote}${patrolContactNote}.`,
          eventHub
        );

        // Rumors of the raid reach Altınova's Guild Hall and open a targeted investigation/bounty quest
        openCampRumorQuestFromRaid(
          state.guild,
          createGuildBridge(state),
          camp,
          eventTitle,
          eventLead,
          stepEndMinutes
        );
        // Hobgoblin liderli kampın baskını loncada "Büyük Savunma" ilanı açar
        if (camp.hasHobgoblin) openMajorDefenseQuest(state.guild, camp, stepEndMinutes);
        addRumor(state, {
          topic: 'goblin_raid',
          origin: eventHub,
          at: stepEndMinutes,
          truthCount: camp.population,
          subjectId: `raid:${camp.id}`,
          place: camp.regionLabel,
        });
      }
      // Liderli ya da kışın aç kamplar daha sık baskın dener
      const nextRaidBase = camp.hasHobgoblin || season === 'winter' ? 18 : 26;
      camp.nextRaidCheckAt = stepEndMinutes + (nextRaidBase + nextRand(state) * 32) * 60;
    }

    // 4. Secondary rural attrition only if a camp lingers unchallenged for > 6.5 days
    // (Primary elimination is performed by Altınova's guild adventurer parties!)
    let destroyed = false;
    if (camp.population < 7) {
      destroyed = true;
      const escapeNote = returnRescuedCaptives(
        state,
        camp,
        stepEndMinutes,
        'Çöken kamptan kaçış'
      );
      pushWorldEvent(
        state,
        'civic',
        stepEndMinutes,
        `${camp.name} dağılarak yok oldu`,
        `${camp.regionLabel} mevkiindeki zayıflayan kamp ${season === 'winter' ? 'kış kıtlığı' : 'açlık'} ve kayıplar nedeniyle dağıldı.${escapeNote ? ` ${escapeNote}` : ''}`,
        camp.nearestCityId
      );
    } else if (stepEndMinutes >= camp.nextPatrolCheckAt) {
      const ageDays = (stepEndMinutes - camp.createdAtMinutes) / MINUTES_PER_DAY;
      const campPatrol = getPatrolCoverageAt(camp.col, camp.row);
      const minPatrolAgeDays =
        campPatrol.patrolPct >= 35
          ? 3.8
          : camp.distantRaidExposure >= 0.45
            ? 5.5
            : 7.5;
      if (ageDays >= minPatrolAgeDays) {
        const notorietyRisk = (camp.notoriety / 100) * 0.15;
        const distantExposureRisk = camp.distantRaidExposure * 0.18;
        const patrolPresenceRisk = (campPatrol.patrolPct / 100) * 0.24;
        const ageRisk = clamp((ageDays - minPatrolAgeDays) * 0.02, 0, 0.22);
        const destroyProb = clamp(
          notorietyRisk + distantExposureRisk + patrolPresenceRisk + ageRisk,
          0.03,
          0.48
        );

        if (nextRand(state) < destroyProb) {
          destroyed = true;
          const destroyer =
            campPatrol.patrolPct >= 35
              ? campPatrol.patrolName
              : chooseRegionalRuralPatrol(state, camp.nearestCityId);
          const rescueNote = returnRescuedCaptives(state, camp, stepEndMinutes, destroyer);
          const lootParts: string[] = [];
          if (camp.lootCopper > 0) lootParts.push(formatMoneyCompact(camp.lootCopper));
          if (camp.valuables > 0) lootParts.push(`${camp.valuables} değerli eşya`);
          const lootText =
            lootParts.length > 0 ? `${lootParts.join(' ve ')} ele geçirildi` : '';
          const recoverySegments = [rescueNote, lootText].filter(Boolean);
          const recoveryNote =
            recoverySegments.length > 0
              ? ` Baskın sonrası ${recoverySegments.join(' ')}.`
              : '';

          pushWorldEvent(
            state,
            'civic',
            stepEndMinutes,
            `${destroyer} ${camp.name} yerleşkesini yok etti`,
            `${camp.regionLabel} tarafındaki ${camp.population} goblinlik geçici kamp yerel kolcularca dağıtıldı.${recoveryNote}`,
            camp.nearestCityId
          );
        }
      }
      camp.distantRaidExposure *= 0.94;
      camp.nextPatrolCheckAt = stepEndMinutes + (36 + nextRand(state) * 32) * 60;
    }

    if (!destroyed) {
      surviving.push(camp);
    }
  }

  // Bölünen kamplar yalnızca boş yuva varken üretildiği için toplam 4'ü aşmaz
  state.goblinCamps = [...surviving, ...pendingFission];
}

/**
 * Advances the living regional economy & population simulation up to `targetMinutes`
 * in crisp 1-hour simulation ticks. Mutates `state` in place for zero-GC speed and
 * returns `true` whenever at least 1 simulation hour elapsed (so React UI can refresh).
 */
export function stepWorldEconomy(
  state: WorldEconomyState,
  targetMinutes: number
): boolean {
  const STEP_MIN = 60;
  let advanced = false;
  let guard = 0;

  while (state.lastSimMinutes + STEP_MIN <= targetMinutes && guard < 240) {
    state.lastSimMinutes += STEP_MIN;
    advanceHourStep(state, state.lastSimMinutes);
    advanced = true;
    guard++;
  }

  return advanced;
}

const WALLED_CITY_HEX_SET: Set<string> = (() => {
  const s = new Set<string>();
  for (const city of WALLED_CITIES) {
    for (const h of city.hexes) {
      s.add(hexKey(h.col, h.row));
    }
  }
  return s;
})();

const ROAD_HEX_SET: Set<string> = (() => {
  const s = new Set<string>();
  for (const reg of NAMED_REGIONS) {
    if (reg.kind === 'road' && reg.id !== 'ic-gol-sandal-hatti') {
      for (const h of reg.hexes) {
        s.add(hexKey(h.col, h.row));
      }
    }
  }
  return s;
})();

function stepWeatherAndRoads(
  state: WorldEconomyState,
  stepEndMinutes: number,
  season: SeasonId
) {
  if (stepEndMinutes >= state.weatherUntilMinutes) {
    const r = nextRand(state);
    let nextWeather: WeatherId = 'clear';
    if (season === 'spring') {
      nextWeather = r < 0.58 ? 'clear' : r < 0.9 ? 'rain' : 'storm';
    } else if (season === 'summer') {
      nextWeather = r < 0.75 ? 'clear' : r < 0.93 ? 'rain' : 'storm';
    } else if (season === 'autumn') {
      nextWeather = r < 0.46 ? 'clear' : r < 0.84 ? 'rain' : 'storm';
    } else {
      nextWeather = r < 0.38 ? 'clear' : r < 0.5 ? 'rain' : r < 0.58 ? 'storm' : 'snow';
    }
    const prevWeather = state.weather;
    state.weather = nextWeather;
    const durationHours = nextWeather === 'storm' ? 7 + nextRand(state) * 7 : 10 + nextRand(state) * 14;
    state.weatherUntilMinutes = stepEndMinutes + durationHours * 60;

    if (
      (nextWeather === 'storm' || nextWeather === 'snow') &&
      prevWeather !== nextWeather
    ) {
      const alertKey = `weather:${nextWeather}`;
      const lastAt = state.lastAlertAt[alertKey] ?? -Infinity;
      if (stepEndMinutes - lastAt >= 12 * MINUTES_PER_DAY) {
        state.lastAlertAt[alertKey] = stepEndMinutes;
        pushWorldEvent(
          state,
          'civic',
          stepEndMinutes,
          nextWeather === 'storm'
            ? 'Bölgede şiddetli yağmur fırtınası başladı'
            : 'Kış karı ve ayaz bölgeye bastırdı',
          nextWeather === 'storm'
            ? 'Sağanak yağış köy yollarını yumuşatıyor; dış tarla işleri ve kervanlar yavaşladı.'
            : 'Kar yağışı Doğu Kervan Yolu ve yüksek geçitleri ağırlaştırdı; kurt sürüleri orman sınırına iniyor.'
        );
      }
    }
  }

  const allRoutes: TradeRouteId[] = [
    'basakbuku-sogutcay',
    'sogutcay-altinova',
    'altinova-camliyuva',
    'camliyuva-yesilkoru',
    'dogu-kervan-yolu',
  ];
  for (const rId of allRoutes) {
    const cond = state.roadCondition[rId];
    let target = 95;
    if (state.weather === 'rain') {
      target = rId === 'altinova-camliyuva' || rId === 'basakbuku-sogutcay' ? 70 : 79;
    } else if (state.weather === 'storm') {
      target = rId === 'dogu-kervan-yolu' || rId === 'altinova-camliyuva' ? 56 : 66;
    } else if (state.weather === 'snow') {
      target = rId === 'dogu-kervan-yolu' ? 54 : 64;
    } else if (season === 'winter') {
      target = rId === 'dogu-kervan-yolu' ? 72 : 80;
    }

    const rate = target < cond.integrityPct ? 1 / 18 : 1 / 28;
    cond.integrityPct = clamp(
      cond.integrityPct + (target - cond.integrityPct) * rate,
      42,
      100
    );

    if (cond.integrityPct >= 82) {
      cond.label = 'Açık';
    } else if (state.weather === 'snow' || (season === 'winter' && cond.integrityPct < 78)) {
      cond.label = 'Karlı / Buzlu';
    } else if (cond.integrityPct < 60) {
      cond.label = 'Bozuk';
    } else {
      cond.label = 'Çamurlu';
    }
  }
}

function stepForestHerbRegrowth(state: WorldEconomyState, season: SeasonId) {
  let regrowPer4h =
    season === 'spring' || state.weather === 'rain'
      ? 0.045
      : season === 'winter'
        ? 0.012
        : 0.028;
  // Kurak yazda otlak yavaş toparlanır
  if (state.harvest?.quality === 'kuraklik' && (season === 'summer' || season === 'autumn')) regrowPer4h *= 0.45;
  const burned = state.nature?.burned ?? {};
  for (const key of Object.keys(state.hexHerbRichness)) {
    // Yanmış orman aylarca küllü kalır
    const isBurned = (burned[key] ?? 0) > state.lastSimMinutes;
    const next = state.hexHerbRichness[key] + (isBurned ? 0.0015 : regrowPer4h);
    if (next >= 0.99) {
      delete state.hexHerbRichness[key];
    } else {
      state.hexHerbRichness[key] = Number(next.toFixed(3));
    }
  }
}

function stepWildlifeGroups(
  state: WorldEconomyState,
  stepEndMinutes: number,
  season: SeasonId,
  hour: number
) {
  const isWinter = season === 'winter';
  const isNightOrDusk = hour < 6 || hour >= 18;
  const herbivores = state.wildlifeGroups.filter((w) => w.category === 'herbivore');

  for (const w of state.wildlifeGroups) {
    if (isDormant(w)) continue;
    const home = activeHome(state, w, season);
    // Update seasonal hunger
    const targetHunger =
      w.category === 'predator'
        ? isWinter
          ? 74
          : season === 'autumn'
            ? 45
            : 28
        : isWinter
          ? 58
          : 22;
    w.hunger = clamp(w.hunger + (targetHunger - w.hunger) * 0.08, 10, 95);

    const neighbors = getHexNeighbors(w.col, w.row);
    const candidateHexes: { col: number; row: number; score: number }[] = [
      { col: w.col, row: w.row, score: w.category === 'herbivore' ? 0.55 : 0.4 },
    ];

    for (const nb of neighbors) {
      if (nb.col <= 0 || nb.col >= GRID_COLS - 1 || nb.row <= 0 || nb.row >= GRID_ROWS - 1) {
        continue;
      }
      const k = hexKey(nb.col, nb.row);
      if (WALLED_CITY_HEX_SET.has(k)) continue;
      const atlas = getAtlasHexSample(nb.col, nb.row);
      if (atlas.baseCode === 'S' || atlas.baseCode === 'L' || atlas.baseCode === 'A') {
        continue;
      }

      let score = 0.6;
      const homeDistKm = hexDistanceKm({ col: nb.col, row: nb.row }, home);
      if (homeDistKm > 18) score -= (homeDistKm - 18) * 0.12;
      else if (homeDistKm < 12) score += 0.35;

      // Avoid active goblin camps (especially herbivores!)
      for (const camp of state.goblinCamps) {
        const dCamp = hexDistanceKm({ col: nb.col, row: nb.row }, { col: camp.col, row: camp.row });
        if (dCamp < 8.5) {
          score -= w.category === 'herbivore' ? 1.4 : 0.7;
        }
      }

      // Predators avoid Altınova / Yeşilkoru / Çamlıyuva patrol belts unless driven by deep winter hunger
      if (w.category === 'predator') {
        const nbPatrol = getPatrolCoverageAt(nb.col, nb.row);
        if (nbPatrol.patrolPct >= 25) {
          const desperationRelief = isWinter && w.hunger >= 70 ? 0.45 : 1.0;
          score -= (nbPatrol.patrolPct / 100) * 1.15 * desperationRelief;
        }
      }

      if (w.kind === 'deer_herd') {
        if (atlas.baseCode === 'P' || atlas.baseCode === 'F') score += 0.9;
        if (atlas.baseCode === 'M') score -= 0.7;
        if (ROAD_HEX_SET.has(k)) score -= 0.55;
      } else if (w.kind === 'boar_sounder') {
        if (atlas.baseCode === 'F') score += 0.95;
        if (atlas.baseCode === 'P') score += 0.35;
      } else if (w.kind === 'wolf_pack') {
        if (atlas.baseCode === 'F' || atlas.baseCode === 'P') score += 0.65;
        // Hungry winter wolves drift slightly closer to prey herds or twilight roads
        if ((isWinter || isNightOrDusk) && w.hunger >= 50) {
          const nearestPrey = herbivores.reduce(
            (minD, h) =>
              Math.min(minD, hexDistanceKm({ col: nb.col, row: nb.row }, { col: h.col, row: h.row })),
            Infinity
          );
          if (nearestPrey < 14) score += (14 - nearestPrey) * 0.08;
          if (ROAD_HEX_SET.has(k)) score += 0.35;
        }
      } else if (w.kind === 'bear') {
        if (atlas.baseCode === 'F' || atlas.baseCode === 'M') score += 0.85;
      } else if (w.kind === 'lynx') {
        if (atlas.baseCode === 'F') score += 1.0;
      }

      candidateHexes.push({ col: nb.col, row: nb.row, score: Math.max(0.05, score) });
    }

    const totalW = candidateHexes.reduce((acc, c) => acc + c.score, 0);
    let roll = nextRand(state) * totalW;
    let picked = candidateHexes[0];
    for (const c of candidateHexes) {
      roll -= c.score;
      if (roll <= 0) {
        picked = c;
        break;
      }
    }

    w.col = picked.col;
    w.row = picked.row;
    const center = hexToCenter(picked.col, picked.row);
    w.x = center.x;
    w.y = center.y;
    w.lastMovedAt = stepEndMinutes;

    const isCalmed = stepEndMinutes < w.calmUntilMinutes;
    if (w.category === 'herbivore') {
      w.statusNote =
        state.weather === 'storm' || state.weather === 'snow'
          ? 'Kötü havada ağaçlık sığınağa çekilmiş'
          : isNightOrDusk
            ? 'Alacakaranlıkta sürü halinde dinleniyor'
            : 'Açıklık ve orman sınırında otluyor';
    } else if (isCalmed) {
      w.statusNote = 'Lonca avcılarınca püskürtüldü; inine çekilmiş';
    } else if (w.hunger >= 55 && (isWinter || isNightOrDusk)) {
      w.statusNote = 'Kış/gece açlığıyla yol ve köy sınırlarına iniyor';
    } else {
      w.statusNote = 'Orman içi av bölgesinde devriye geziyor';
    }
  }
}

const RURAL_HUB_ANCHORS: { id: RuralWorkId; col: number; row: number; activity: string }[] = [
  { id: 'basakbuku', col: 7, row: 6, activity: 'Tarla ekimi ve değirmen işleri' },
  { id: 'sogutcay', col: 3, row: 13, activity: 'Kereste kesimi ve ırmak balıkçılığı' },
  { id: 'camliyuva', col: 12, row: 40, activity: 'Orman avcılığı ve şifalı bitki toplama' },
];

function updateRuralWorkState(
  state: WorldEconomyState,
  stepEndMinutes: number,
  hour: number
) {
  const isDaytime = hour >= 6 && hour < 20;

  for (const hub of RURAL_HUB_ANCHORS) {
    const rw = state.ruralWork[hub.id];
    rw.activityLabel = hub.activity;

    if (!isDaytime) {
      rw.status = 'sheltered_night';
      rw.statusLabel = 'Gece çökünce işçiler yerleşime çekildi';
      rw.efficiency = 1.0;
      rw.threatSource = undefined;
      continue;
    }

    const nearCamp = state.goblinCamps.find(
      (c) => hexDistanceKm({ col: c.col, row: c.row }, hub) <= 12.5
    );
    const nearPredator = state.wildlifeGroups.find(
      (w) =>
        w.category === 'predator' &&
        stepEndMinutes >= w.calmUntilMinutes &&
        w.hunger >= 48 &&
        hexDistanceKm({ col: w.col, row: w.row }, hub) <= 10.5
    );

    if (nearCamp) {
      rw.status = 'sheltered_threat';
      rw.statusLabel = `${nearCamp.name} tehdidi nedeniyle dış işçiler içeri çekildi`;
      rw.efficiency = 0.72;
      rw.threatSource = nearCamp.name;
    } else if (nearPredator) {
      // Yırtıcı köyün kıyısına ilk indiğinde olay + söylenti (köy başına 5 günde bir)
      if (rw.threatSource !== nearPredator.name) {
        const key = `predator:${hub.id}`;
        const lastAt = state.lastAlertAt[key] ?? -Infinity;
        if (stepEndMinutes - lastAt >= 5 * MINUTES_PER_DAY) {
          state.lastAlertAt[key] = stepEndMinutes;
          const scarce = (state.gameAbundance ?? 1) < 0.75;
          const villageName = SETTLEMENT_NAMES[hub.id];
          const beast =
            nearPredator.kind === 'wolf_pack' ? 'kurt sürüsü' : nearPredator.kind === 'bear' ? 'ayı' : 'vaşaklar';
          pushWorldEvent(
            state,
            'predator_descent',
            stepEndMinutes,
            `${nearPredator.name} ${villageName} kıyısına indi`,
            `${scarce ? 'Ormanda av azaldığı için aç kalan ' : 'Açlıkla cesaretlenen '}${beast} tarlaların ve ağılların kenarında görüldü. Köylüler işi erken bırakıp içeri çekildi; çocuklar dışarı salınmıyor.`,
            hub.id
          );
          addRumor(state, {
            topic: 'predator',
            origin: hub.id,
            at: stepEndMinutes,
            truthCount: nearPredator.count,
            subjectId: `pred:${nearPredator.id}`,
            place: villageName,
          });
        }
      }
      rw.status = 'sheltered_threat';
      rw.statusLabel = `${nearPredator.name} yüzünden dış çalışma temkinli kısıtlandı`;
      rw.efficiency = 0.78;
      rw.threatSource = nearPredator.name;
    } else if (state.weather === 'storm' || state.weather === 'snow') {
      rw.status = 'weather_slowed';
      rw.statusLabel =
        state.weather === 'storm'
          ? 'Şiddetli yağmur nedeniyle açık alan işleri yavaşladı'
          : 'Kar ve ayaz nedeniyle açık alan verimi düştü';
      rw.efficiency = state.weather === 'storm' ? 0.82 : 0.87;
      rw.threatSource = undefined;
    } else if (state.weather === 'rain') {
      rw.status = 'working';
      rw.statusLabel = 'Yağmur altında temkinli gündüz çalışması sürüyor';
      rw.efficiency = 0.94;
      rw.threatSource = undefined;
    } else {
      rw.status = 'working';
      rw.statusLabel = 'Gündüz üretimi tam verimle sürüyor';
      rw.efficiency = 1.0;
      rw.threatSource = undefined;
    }
  }
}

export function formatCargoSummary(cargo: Partial<StockRecord>): string {
  const parts: string[] = [];
  for (const g of GOOD_LIST) {
    const qty = cargo[g.id];
    if (qty && qty > 0) {
      parts.push(`${Math.round(qty)} ${g.shortLabel}`);
    }
  }
  return parts.join(', ');
}

export function getSettlementTrades(
  state: WorldEconomyState,
  id: SettlementId
): {
  active: ActiveShipment[];
  recent: CompletedTradeRecord[];
} {
  return {
    active: state.activeShipments.filter((s) => s.from === id || s.to === id),
    recent: state.recentTrades
      .filter((t) => t.from === id || t.to === id)
      .slice(0, 6),
  };
}

export function formatDurationMinutes(minutes: number): string {
  const totalHours = Math.max(1, Math.round(minutes / 60));
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (days === 0) return `${remHours} sa`;
  if (remHours === 0) return `${days} gün`;
  return `${days} gün ${remHours} sa`;
}
