import {
  INITIAL_GAME_MINUTES,
  MINUTES_PER_DAY,
  SeasonId,
  getGameCalendar,
} from './gameTime';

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
  totalBirths: number;
  totalDeaths: number;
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
  policy: StewardshipPolicyId;
  stocks: StockRecord;
  capacity: StockRecord;
  /** Reserve floor each settlement protects before exporting */
  reserveFloor: StockRecord;
  /** Daily net change estimate per commodity (production - consumption) */
  dailyNet: StockRecord;
}

export type WorldEventKind =
  | 'trade_depart'
  | 'trade_arrive'
  | 'policy_change'
  | 'season_change'
  | 'stock_alert'
  | 'civic'
  | 'raid';

export interface WorldEvent {
  id: number;
  kind: WorldEventKind;
  atMinutes: number;
  timestampLabel: string;
  title: string;
  detail: string;
  settlementId?: SettlementId;
}

export interface WorldEconomyState {
  lastSimMinutes: number;
  nextShipmentId: number;
  nextEventId: number;
  rngState: number;
  lastSeason: SeasonId;
  lastYear: number;
  lastAlertAt: Record<string, number>;
  lastPopMilestone: Record<SettlementId, number>;
  nextGoblinRaidCheckAt: number;
  settlements: Record<SettlementId, SettlementSimState>;
  activeShipments: ActiveShipment[];
  recentTrades: CompletedTradeRecord[];
  /** Chronological world chronicle (newest first) */
  events: WorldEvent[];
  /** Next scheduled dispatch time (in game minutes) per route */
  nextDispatchAt: Record<TradeRouteId, number>;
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

function createInitialSettlement(id: SettlementId): SettlementSimState {
  const cfg = SETTLEMENT_CONFIGS[id];
  const s: SettlementSimState = {
    id,
    population: cfg.initialPop,
    maxPopulation: cfg.maxPop,
    popAccumulator: 0,
    totalBirths: 0,
    totalDeaths: 0,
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
      title: '0. Yıl · İlkbahar başladı',
      detail:
        'Geçitler ve orman patikaları açık. Ambarlar dengeli, bölgesel ticaret hatları normal seyrinde işliyor.',
    },
  ];

  return {
    lastSimMinutes: INITIAL_GAME_MINUTES,
    nextShipmentId: 5,
    nextEventId: 3,
    rngState: 9482713,
    lastSeason: 'spring',
    lastYear: 0,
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
    settlements,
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
  return `${cal.year}. Yıl · ${cal.day}. Gün · ${cal.formattedTime}`;
}

function pushWorldEvent(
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
    const travelMinutes = travelHours * 60;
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
      reason,
    });

    const summary = formatCargoSummary(cargo);
    const focusSettlement: SettlementId | undefined =
      from !== 'dis-kita' ? from : to !== 'dis-kita' ? to : undefined;
    pushWorldEvent(
      state,
      'trade_depart',
      nowMinutes,
      `${SETTLEMENT_NAMES[from]} → ${SETTLEMENT_NAMES[to]} yola çıktı`,
      `${transportLabel}: ${summary} · tahmini ${formatDurationMinutes(travelMinutes)}`,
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
    state.nextDispatchAt[routeId] =
      nowMinutes + ((isWinter ? 34 : 24) + rand * 8) * 60;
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

    state.nextDispatchAt[routeId] =
      nowMinutes + ((isWinter ? 36 : 24) + rand * 10) * 60;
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

    state.nextDispatchAt[routeId] =
      nowMinutes + ((isWinter ? 44 : 32) + rand * 10) * 60;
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

    state.nextDispatchAt[routeId] =
      nowMinutes + ((isWinter ? 72 : 54) + rand * 16) * 60;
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

    state.nextDispatchAt[routeId] =
      nowMinutes + ((isWinter ? 108 : 72) + rand * 28) * 60;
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
        ? `${cal.year}. Yıl · ${cal.seasonLabel} başladı`
        : `${cal.seasonLabel} mevsimi başladı`,
      SEASON_TRANSITION_NOTES[season]
    );
  }

  // 1. Arrive any completed shipments whose arriveMinutes <= stepEndMinutes
  const stillMoving: ActiveShipment[] = [];
  for (const sh of state.activeShipments) {
    if (sh.arriveMinutes <= stepEndMinutes) {
      const receiver =
        sh.to === 'dis-kita' ? null : state.settlements[sh.to];
      deliverCargo(receiver, sh.cargo);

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

  for (const id of allIds) {
    const s = state.settlements[id];
    const cfg = SETTLEMENT_CONFIGS[id];
    const popRatio = s.population / cfg.initialPop;

    for (const g of GOOD_LIST) {
      const gid = g.id;
      const dailyProd = getSeasonFactor(season, cfg.warmProd[gid], cfg.winterProd[gid]);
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
      // Happiness follows long-term food surplus, low crime, and trade comfort
      const targetHappiness = clamp(
        34 + s.foodSurplusMomentum * 0.56 - s.crimeRate * 0.28 + (s.stocks.ozel > s.reserveFloor.ozel ? 4 : -3),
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
        s.totalBirths += gained;
        s.recentBirths += gained;
      } else if (s.popAccumulator <= -1) {
        const lost = Math.floor(-s.popAccumulator);
        s.popAccumulator += lost;
        s.population = Math.max(
          Math.round(cfg.initialPop * 0.72),
          s.population - lost
        );
        s.totalDeaths += lost;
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

      // Horde growth driven strictly by food surplus/overflow & brood capacity; scarcity triggers infighting
      const foodOverflowBonus = s.foodOverflowActive
        ? 1.55
        : foodFill >= 0.62
          ? 0.72
          : s.foodDaysCover >= 7
            ? 0.28
            : 0;
      const winterBroodDrag = season === 'winter' ? -0.18 : 0;
      const hungerLoss = s.foodDaysCover < 5.2 ? (5.2 - s.foodDaysCover) * 0.65 : 0;
      const crowdCap = clamp(
        (s.maxPopulation - s.population) / 80,
        -0.4,
        1
      );
      const goblinDailyNetPop =
        foodOverflowBonus * Math.max(0, crowdCap) +
        winterBroodDrag -
        hungerLoss +
        (nextRand(state) - 0.5) * 0.25;

      s.popAccumulator += goblinDailyNetPop * dtDays;
      if (s.popAccumulator >= 1) {
        const gained = Math.floor(s.popAccumulator);
        s.popAccumulator -= gained;
        s.population = Math.min(s.maxPopulation, s.population + gained);
        s.totalBirths += gained;
        s.recentBirths += gained;
      } else if (s.popAccumulator <= -1) {
        const lost = Math.floor(-s.popAccumulator);
        s.popAccumulator += lost;
        s.population = Math.max(220, s.population - lost);
        s.totalDeaths += lost;
        s.recentDeaths += lost;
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
            s.totalDeaths += casualties;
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

export function getTotalDaysFromMinutes(minutes: number): number {
  return Math.floor(minutes / MINUTES_PER_DAY);
}
