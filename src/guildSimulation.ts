import { START_YEAR_YS } from './lore';
import { formatMoney, formatMoneyCompact } from './currency';
import { MINUTES_PER_DAY, SeasonId, getGameCalendar } from './gameTime';
import {
  ALTINOVA_HUB,
  CivilizedHubId,
  describeLandmarkLocation,
  getForestQuestHexes,
} from './goblinCampGeo';
import {
  Waypoint,
  findOverlandHexPath,
  samplePolylineAt,
} from './hexPathfinding';
import { hexDistanceKm, hexToCenter } from './mapGrid';
import {
  type FormerMember,
  type HarmSeverity,
  type MemberBridge,
  type PartyMember,
  type RecruitSeed,
  type DepartureKind,
  afterMission,
  applyMissionHarm,
  bestHealerSkill,
  chargeUpkeep,
  ensureGuildRoster,
  fitMembers,
  harmScale,
  partyPower,
  settleAccounts,
  reserveCopper,
  stepGuildRosterDaily,
  stepMembersHourly,
  traitShare,
} from './guildMembers';

export type GuildRank = 'C' | 'B' | 'A';

export type GuildQuestKind =
  | 'standing_ears'
  | 'camp_rumor'
  | 'camp_confirmed'
  | 'forest_herb'
  | 'forest_beast'
  | 'caravan_escort'
  | 'major_defense';

export type GuildQuestStatus =
  | 'open'
  | 'active'
  | 'escalated'
  | 'completed'
  | 'failed'
  | 'expired';

export type PartyStatus =
  | 'idle'
  | 'marching_out'
  | 'investigating'
  | 'engaged'
  | 'retreating'
  | 'returning'
  | 'recovering';

export type MissionOutcomeKind =
  | 'pending'
  | 'clean_victory'
  | 'camp_cleared'
  | 'camp_already_gone'
  | 'scout_retreat_escalated'
  | 'retreat_ambushed'
  | 'forest_goblin_clash'
  | 'forest_predator_slain'
  | 'forest_predator_retreat';

/** Oyuncuya ayrılan ilan türleri ve süresi (acil savunma ilanları beklemez) */
export const PLAYER_RESERVED_KINDS: GuildQuestKind[] = ['camp_rumor', 'camp_confirmed', 'forest_herb', 'forest_beast'];
export const PLAYER_RESERVE_DAYS = 3;

export interface GuildQuest {
  id: number;
  kind: GuildQuestKind;
  title: string;
  description: string;
  locationLabel: string;
  targetCol: number;
  targetRow: number;
  targetX: number;
  targetY: number;
  actualCampId?: number;
  routeId?: 'basakbuku-sogutcay' | 'sogutcay-altinova' | 'altinova-camliyuva' | 'camliyuva-yesilkoru' | 'dogu-kervan-yolu';
  requiredRank: GuildRank;
  /** Contract base reward in integer Bakır (1 Altın = 10 Gümüş = 100 Bakır) */
  rewardCopper: number;
  /** Extra loot or predator bonus earned in Bakır */
  bonusCopperEarned: number;
  threatLabel: string;
  confirmedGoblinCount?: number;
  scoutedByPartyId?: string;
  escalatedFromQuestId?: number;
  assignedPartyId?: string;
  status: GuildQuestStatus;
  createdAtMinutes: number;
  completedAtMinutes?: number;
  sourceRumourAttack?: string;
  outcomeNote?: string;
}

export interface AdventurerParty {
  id: string;
  name: string;
  rank: GuildRank;
  memberCount: number;
  rosterSummary: string;
  specialty: string;
  status: PartyStatus;
  activeQuestId?: number;
  originX: number;
  originY: number;
  currentX: number;
  currentY: number;
  targetX: number;
  targetY: number;
  targetCol: number;
  targetRow: number;
  waypoints?: Waypoint[];
  phaseStartMinutes: number;
  phaseEndMinutes: number;
  recoveryUntilMinutes: number;
  nextReadyAtMinutes: number;
  healthPct: number; // 0..100
  woundedCount: number;
  earsCarried: number;
  totalEarsTurnedIn: number;
  /** Daily inn room + hot meals + gear maintenance cost in Bakır (~150-210 Bakır = 1.5-2.1 Altın/day) */
  dailyUpkeepCopper: number;
  upkeepAccCopper: number;
  totalExpensesCopper: number;
  totalEarnedCopper: number;
  purseCopper: number;
  completedQuests: number;
  retreats: number;
  lastOutcomeNote: string;
  /** Adı olan üyeler (guildMembers.ts); eski kayıtlarda yoksa `ensureGuildRoster` doldurur */
  members?: PartyMember[];
  /** Teçhizatın durumu 0..100 (zırh, ok, iksir) */
  gear?: number;
  /** Bu rütbeye geçtiği an ve o andaki görev/çekilme sayıları (terfi için) */
  rankSince?: number;
  questsAtRank?: number;
  retreatsAtRank?: number;
  /** Ödenemeyen han/bakım borcu (Bakır) */
  debtCopper?: number;
  /** Üyelere dağıtılan toplam pay */
  sharesPaidCopper?: number;
  lastShareAt?: number;
  lastShareEachCopper?: number;
  formedAt?: number;
  pendingOutcome?: {
    kind: MissionOutcomeKind;
    note: string;
    copperEarned: number;
    earsGained: number;
    campIdDestroyed?: number;
    discoveredCampId?: number;
    scoutedCampId?: number;
    scoutedGoblins?: number;
    escalatedFromQuestId?: number;
    escalateToRank?: GuildRank;
    escalatedRewardCopper?: number;
    reopenForestThreat?: boolean;
  };
}

export interface GuildLogEntry {
  id: number;
  atMinutes: number;
  timestampLabel: string;
  kind: 'quest_open' | 'dispatch' | 'retreat' | 'victory' | 'encounter' | 'bounty' | 'garrison';
  title: string;
  detail: string;
  rank?: GuildRank;
}

export interface GuildSystemState {
  /** Standing bounty per goblin ear pair in Bakır (20 Bakır = 2 Gümüş = 0.2 Altın; 5 ears = 1 Altın) */
  standingEarRateCopper: number;
  totalEarsTurnedIn: number;
  totalEarCopperPaid: number;
  totalQuestCopperPaid: number;
  garrisonSorties: number;
  garrisonAlertNote: string;
  nextQuestId: number;
  nextLogId: number;
  nextForestQuestAt: number;
  nextAssignmentCheckAt: number;
  /** Oyuncu loncaya kayıtlıysa: sınıfı. Yeni ilanlar birkaç gün ona ayrılır, partiler sonra alır. */
  playerReserveRank?: GuildRank;
  nextGarrisonCheckAt: number;
  parties: AdventurerParty[];
  quests: GuildQuest[];
  logs: GuildLogEntry[];
  /** Ölen, emekli olan, ayrılan maceracılar (en yenisi önce) */
  memorial?: FormerMember[];
  /** Partisi dağılmış ya da partisinden ayrılmış, yeni parti bekleyen maceracılar */
  freeAgents?: PartyMember[];
  usedPoolIds?: string[];
  nextMemberSeq?: number;
  nextPartySeq?: number;
  nextRosterCheckAt?: number;
  disbandedNames?: string[];
  /** Son adımın anı (üye olaylarının zaman damgası için) */
  lastStepMinutes?: number;
}

export interface GuildCampView {
  id: number;
  name: string;
  col: number;
  row: number;
  x: number;
  y: number;
  terrain: 'forest' | 'mountain' | 'plains';
  regionLabel: string;
  population: number;
  captives: number;
  lootCopper: number;
  valuables: number;
  raidCount: number;
  notoriety: number;
  nearestCityId: CivilizedHubId;
  nearestCityDistKm: number;
  statusNote: string;
  /** Kampın başında hobgoblin lider var mı (savaşı zorlaştırır) */
  hasHobgoblin?: boolean;
  hobgoblinName?: string;
}

export interface GuildEconomyBridge {
  nextRand: () => number;
  goblinCamps: GuildCampView[];
  removeGoblinCamp: (
    campId: number,
    outcomeSummary: string
  ) => { camp: GuildCampView; rescuedNote: string } | null;
  goblinLairPopulation: number;
  goblinLairAggression: number;
  /** Higher when winter/scarcity lowers medicinal herb reserves (0..1) */
  herbUrgency: number;
  /** Speeds up party recovery when Altınova has medicinal herbs (1.0..1.45) */
  herbRecoveryMultiplier: number;
  /** Elevated winter predator threat in Söğütçay/Çamlıyuva woods (0..1) */
  predatorUrgency: number;
  /** Current regional weather affecting overland march speed */
  weather?: 'clear' | 'rain' | 'storm' | 'snow';
  /** Optional spatial picker for rich forest herb hexes or active predator pack locations */
  pickForestQuestHex?: (kind: 'herb' | 'beast') => {
    col: number;
    row: number;
    x: number;
    y: number;
    distFromAltinovaKm: number;
    lairDistKm: number;
    landmarkLabel: string;
    creatureHint?: string;
    rankHint?: GuildRank;
  } | null;
  /** Marks harvested forest hex herbs as temporarily thinned */
  consumeForestHerbs?: (col: number, row: number) => void;
  deliverMedicinalHerbs: (bundles: number, partyName: string, stepEndMinutes: number) => string;
  /** `slain`: yırtıcı gerçekten öldürüldüyse sürü sayısı düşer; yoksa sadece püskürtülür. */
  calmPredators: (stepEndMinutes: number, targetCol?: number, targetRow?: number, slain?: boolean) => void;
  markRouteEscorted: (
    routeId: 'basakbuku-sogutcay' | 'sogutcay-altinova' | 'altinova-camliyuva' | 'camliyuva-yesilkoru' | 'dogu-kervan-yolu',
    stepEndMinutes: number
  ) => void;
  getCampBountyMultiplier: (campId: number) => number;
  /** Söylenti ağına maceracı haberi (ölüm, terfi, dağılma) */
  addGuildRumor?: (topic: 'adventurer_death' | 'party_feat' | 'party_split', place: string, subjectId: string, origin: 'altinova' | 'yesilkoru' | 'camliyuva' | 'basakbuku' | 'sogutcay') => void;
  /** Büyüyüp maceracı olmak isteyen kartlı bir genç varsa onu loncaya verir */
  takeNotableRecruit?: () => RecruitSeed | null;
  /** Loncaya katılmış kartlı gencin akıbeti (ölüm, emeklilik, ayrılma) */
  notableFate?: (notableId: string, fate: DepartureKind, note: string) => void;
  pushEvent: (
    kind: 'civic' | 'raid' | 'quest' | 'npc',
    atMinutes: number,
    title: string,
    detail: string,
    settlementId?: 'altinova' | 'yesilkoru' | 'camliyuva' | 'basakbuku' | 'sogutcay' | 'goblin-ini'
  ) => void;
}

/**
 * 1 Goblin (1 çift kulak) = 2 Gümüş = 20 Bakır (0.2 Altın), yani 5 goblin = 1 Altın.
 * Handa 1 gecelik standart özel oda (2 Gümüş) veya 3 sıcak akşam yemeği değerindedir.
 */
export const STANDING_EAR_BOUNTY_COPPER = 20;

const RANK_POWER: Record<GuildRank, number> = {
  C: 1,
  B: 2,
  A: 3,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function roundToSilver(copper: number): number {
  return Math.round(copper / 10) * 10;
}

function roundToHalfGold(copper: number): number {
  return Math.round(copper / 50) * 50;
}

function formatGuildTimestamp(minutes: number): string {
  const cal = getGameCalendar(minutes);
  return `${START_YEAR_YS + cal.year} Y.S. · ${cal.day}. Gün · ${cal.formattedTime}`;
}

function pushGuildLog(
  guild: GuildSystemState,
  kind: GuildLogEntry['kind'],
  atMinutes: number,
  title: string,
  detail: string,
  rank?: GuildRank
) {
  guild.logs.unshift({
    id: guild.nextLogId++,
    atMinutes,
    timestampLabel: formatGuildTimestamp(atMinutes),
    kind,
    title,
    detail,
    rank,
  });
  if (guild.logs.length > 48) {
    guild.logs.length = 48;
  }
}

export function createInitialGuildState(startMinutes: number): GuildSystemState {
  const parties: AdventurerParty[] = [
    {
      id: 'c-1',
      name: 'Demir Kalkan Çaylakları',
      rank: 'C',
      memberCount: 4,
      rosterSummary: 'Kılıççı, Mızrakçı, Okçu, Çırak Şifacı',
      specialty: 'Küçük goblin kampları (16–20), yol devriyesi ve orman toplama',
      status: 'idle',
      originX: ALTINOVA_HUB.x,
      originY: ALTINOVA_HUB.y,
      currentX: ALTINOVA_HUB.x,
      currentY: ALTINOVA_HUB.y,
      targetX: ALTINOVA_HUB.x,
      targetY: ALTINOVA_HUB.y,
      targetCol: ALTINOVA_HUB.col,
      targetRow: ALTINOVA_HUB.row,
      phaseStartMinutes: startMinutes,
      phaseEndMinutes: startMinutes,
      recoveryUntilMinutes: startMinutes,
      nextReadyAtMinutes: startMinutes + 3 * 60,
      healthPct: 100,
      woundedCount: 0,
      earsCarried: 0,
      totalEarsTurnedIn: 0,
      dailyUpkeepCopper: 150, // 1.5 Altın / gün (4 kişi: ortak/özel oda + sıcak yemek + bakım)
      upkeepAccCopper: 0,
      totalExpensesCopper: 0,
      totalEarnedCopper: 0,
      purseCopper: 1500, // 15 Altın başlangıç kesesi
      completedQuests: 0,
      retreats: 0,
      lastOutcomeNote: 'Altın Başak Hanı’nda yeni ilanları bekliyor.',
    },
    {
      id: 'c-2',
      name: 'Bakır Ok İz Sürücüleri',
      rank: 'C',
      memberCount: 4,
      rosterSummary: '2 İzci Okçu, Kalkanlı Öncü, Baltacı',
      specialty: 'Şüpheli kamp keşfi, iz sürme ve şifalı bitki seferleri',
      status: 'idle',
      originX: ALTINOVA_HUB.x,
      originY: ALTINOVA_HUB.y,
      currentX: ALTINOVA_HUB.x,
      currentY: ALTINOVA_HUB.y,
      targetX: ALTINOVA_HUB.x,
      targetY: ALTINOVA_HUB.y,
      targetCol: ALTINOVA_HUB.col,
      targetRow: ALTINOVA_HUB.row,
      phaseStartMinutes: startMinutes,
      phaseEndMinutes: startMinutes,
      recoveryUntilMinutes: startMinutes,
      nextReadyAtMinutes: startMinutes + 5 * 60,
      healthPct: 100,
      woundedCount: 0,
      earsCarried: 0,
      totalEarsTurnedIn: 0,
      dailyUpkeepCopper: 150, // 1.5 Altın / gün
      upkeepAccCopper: 0,
      totalExpensesCopper: 0,
      totalEarnedCopper: 0,
      purseCopper: 1500,
      completedQuests: 0,
      retreats: 0,
      lastOutcomeNote: 'Altın Başak Hanı’nda yay ve oklarını hazırlıyor.',
    },
    {
      id: 'b-1',
      name: 'Gümüş Mızrak Bölüğü',
      rank: 'B',
      memberCount: 5,
      rosterSummary: 'Kıdemli Kılıç Ustası, 2 Mızrakçı, Şifacı Rahip, Korucu',
      specialty: '20’den büyük goblin kampları ve azılı orman yırtıcıları',
      status: 'idle',
      originX: ALTINOVA_HUB.x,
      originY: ALTINOVA_HUB.y,
      currentX: ALTINOVA_HUB.x,
      currentY: ALTINOVA_HUB.y,
      targetX: ALTINOVA_HUB.x,
      targetY: ALTINOVA_HUB.y,
      targetCol: ALTINOVA_HUB.col,
      targetRow: ALTINOVA_HUB.row,
      phaseStartMinutes: startMinutes,
      phaseEndMinutes: startMinutes,
      recoveryUntilMinutes: startMinutes,
      nextReadyAtMinutes: startMinutes + 4 * 60,
      healthPct: 100,
      woundedCount: 0,
      earsCarried: 0,
      totalEarsTurnedIn: 0,
      dailyUpkeepCopper: 180, // 1.8 Altın / gün (5 kişi)
      upkeepAccCopper: 0,
      totalExpensesCopper: 0,
      totalEarnedCopper: 0,
      purseCopper: 2800,
      completedQuests: 0,
      retreats: 0,
      lastOutcomeNote: 'Altın Başak Hanı’nda yüksek riskli kontratları inceliyor.',
    },
    {
      id: 'a-1',
      name: 'Şafak Kılıcı Muhafızları',
      rank: 'A',
      memberCount: 6,
      rosterSummary: '2 Ağır Şövalye, Savaş Büyücüsü, Baş Şifacı, Usta Korucu, Gölge İzci',
      specialty: 'Kalabalık sürü kampları, kurtarma harekatları ve ağır tehditler',
      status: 'idle',
      originX: ALTINOVA_HUB.x,
      originY: ALTINOVA_HUB.y,
      currentX: ALTINOVA_HUB.x,
      currentY: ALTINOVA_HUB.y,
      targetX: ALTINOVA_HUB.x,
      targetY: ALTINOVA_HUB.y,
      targetCol: ALTINOVA_HUB.col,
      targetRow: ALTINOVA_HUB.row,
      phaseStartMinutes: startMinutes,
      phaseEndMinutes: startMinutes,
      recoveryUntilMinutes: startMinutes,
      nextReadyAtMinutes: startMinutes + 6 * 60,
      healthPct: 100,
      woundedCount: 0,
      earsCarried: 0,
      totalEarsTurnedIn: 0,
      dailyUpkeepCopper: 200, // 2.0 Altın / gün (6 kişi + teçhizat & iksir)
      upkeepAccCopper: 0,
      totalExpensesCopper: 0,
      totalEarnedCopper: 0,
      purseCopper: 4500,
      completedQuests: 0,
      retreats: 0,
      lastOutcomeNote: 'Şehirdeki en kıdemli birlik; ciddi tehditler için hazır.',
    },
  ];

  const forestHexes = getForestQuestHexes();
  const starterHex =
    forestHexes.find((h) => h.distFromAltinovaKm >= 13 && h.distFromAltinovaKm <= 26) ??
    forestHexes[0];

  const quests: GuildQuest[] = [];
  let nextQuestId = 1;
  if (starterHex) {
    quests.push({
      id: nextQuestId++,
      kind: 'forest_herb',
      title: 'Gümüş Yapraklı Şifa Otu Toplama',
      description:
        'Altınova şifacıları ve simyacıları için orman içinden taze şifa otu kökleri toplanacak. Bölgede kurt veya goblin izine rastlanabilir.',
      locationLabel: starterHex.landmarkLabel,
      targetCol: starterHex.col,
      targetRow: starterHex.row,
      targetX: starterHex.x,
      targetY: starterHex.y,
      requiredRank: 'C',
      rewardCopper: 1700, // 17 Altın (15–25 Altın bandı)
      bonusCopperEarned: 0,
      threatLabel: 'Düşük · Orman içi beklenmedik tehlike olasılığı',
      status: 'open',
      createdAtMinutes: startMinutes,
    });
  }

  return {
    standingEarRateCopper: STANDING_EAR_BOUNTY_COPPER,
    totalEarsTurnedIn: 0,
    totalEarCopperPaid: 0,
    totalQuestCopperPaid: 0,
    garrisonSorties: 0,
    garrisonAlertNote: '750 Şehir Muhafızı şehir surlarını koruyor; kırsal işler lonca partilerine bırakıldı.',
    nextQuestId,
    nextLogId: 1,
    nextForestQuestAt: startMinutes + 14 * 60,
    nextAssignmentCheckAt: startMinutes + 4 * 60,
    nextGarrisonCheckAt: startMinutes + 24 * 60,
    parties,
    quests,
    logs: [
      {
        id: 0,
        atMinutes: startMinutes,
        timestampLabel: formatGuildTimestamp(startMinutes),
        kind: 'quest_open',
        title: 'Altın Başak Hanı Lonca Tahtası açıldı',
        detail: `Goblin kulağı başına ${formatMoney(STANDING_EAR_BOUNTY_COPPER)} sürekli ödül (5 kulak = 1 Altın) yürürlükte. 2 C-sınıfı, 1 B-sınıfı ve 1 A-sınıfı parti görev bekliyor.`,
      },
    ],
  };
}

/**
 * Called by `stepGoblinCamps` whenever a satellite camp raids a road, village, convoy, or farmland.
 * Opens a rumor/suspicion quest in Altınova's Guild Hall citing the attack and nearby landmarks.
 */
export function openCampRumorQuestFromRaid(
  guild: GuildSystemState,
  bridge: GuildEconomyBridge,
  camp: GuildCampView,
  attackTitle: string,
  attackContext: string,
  stepEndMinutes: number
): boolean {
  const alreadyTracked = guild.quests.some(
    (q) =>
      q.actualCampId === camp.id &&
      (q.status === 'open' || q.status === 'active')
  );
  if (alreadyTracked) return false;

  const fuzzCol = clamp(camp.col + Math.round((bridge.nextRand() - 0.5) * 2), 2, 71);
  const fuzzRow = clamp(camp.row + Math.round((bridge.nextRand() - 0.5) * 2), 2, 45);
  const fuzzPos = hexToCenter(fuzzCol, fuzzRow);
  const landmark = describeLandmarkLocation(camp.col, camp.row, camp.terrain);

  // Small-camp / initial rumor band: 40–55 Altın (4000–5500 Bakır), boosted slightly if routes/cities are strained
  const bountyMult = bridge.getCampBountyMultiplier(camp.id);
  const rewardCopper = clamp(
    roundToHalfGold((4100 + camp.raidCount * 220 + camp.notoriety * 12) * bountyMult),
    4000,
    5800
  );
  const quest: GuildQuest = {
    id: guild.nextQuestId++,
    kind: 'camp_rumor',
    title: `Goblin Kampı Şüphesi · ${camp.regionLabel}`,
    description: `${attackContext}. Hayatta kalan yolcular ve köy gözcüleri saldırganların ${landmark} civarında geçici bir kamp kurduğunu bildirdi. Sürü büyüklüğü henüz doğrulanmadı; kampı tespit edip yok edene ödül verilecek.`,
    locationLabel: landmark,
    targetCol: fuzzCol,
    targetRow: fuzzRow,
    targetX: fuzzPos.x,
    targetY: fuzzPos.y,
    actualCampId: camp.id,
    requiredRank: 'C',
    rewardCopper,
    bonusCopperEarned: 0,
    threatLabel: 'Bilinmiyor (Keşif Gerekli · C Sınıfı Başlatabilir)',
    status: 'open',
    createdAtMinutes: stepEndMinutes,
    sourceRumourAttack: attackTitle,
  };

  guild.quests.unshift(quest);
  trimQuestHistory(guild);

  pushGuildLog(
    guild,
    'quest_open',
    stepEndMinutes,
    `Yeni şüphe ilanı: ${landmark}`,
    `${attackTitle} ardından lonca panosuna ${formatMoneyCompact(rewardCopper)} ödüllü kamp arama görevi asıldı.`,
    'C'
  );
  bridge.pushEvent(
    'quest',
    stepEndMinutes,
    `Lonca ilanı açıldı: ${camp.regionLabel} kamp şüphesi`,
    `${attackContext}. ${landmark} çevresindeki şüpheli goblin kampının bulunup yok edilmesi için ${formatMoneyCompact(rewardCopper)} ödül konuldu.`,
    'altinova'
  );

  return true;
}

/**
 * Hobgoblin liderli kampın baskını loncada "Büyük Savunma" (major_defense) ilanı açar.
 * `major_defense` yalnızca `GuildQuestKind`; `WorldEventKind`'a EKLENMEZ; daha önce üretilmiyordu.
 */
export function openMajorDefenseQuest(
  guild: GuildSystemState,
  camp: GuildCampView,
  stepEndMinutes: number
): boolean {
  const alreadyTracked = guild.quests.some(
    (q) => q.kind === 'major_defense' && q.actualCampId === camp.id && (q.status === 'open' || q.status === 'active')
  );
  if (alreadyTracked) return false;

  const landmark = describeLandmarkLocation(camp.col, camp.row, camp.terrain);
  const pos = hexToCenter(camp.col, camp.row);
  const rewardCopper = clamp(roundToHalfGold(7000 + camp.population * 60 + camp.notoriety * 18), 7000, 11000);
  const quest: GuildQuest = {
    id: guild.nextQuestId++,
    kind: 'major_defense',
    title: `Büyük Savunma — ${camp.regionLabel}`,
    description: `${camp.name} başına ${camp.hobgoblinName ?? 'bir hobgoblin'} geçti; ${landmark} civarındaki sürü artık nöbet tutuyor ve planlı baskınlar yapıyor. Köyler bir sonraki saldırıyı beklemeden kamp dağıtılmalı. En az B sınıfı birlik gerekir.`,
    locationLabel: landmark,
    targetCol: camp.col,
    targetRow: camp.row,
    targetX: pos.x,
    targetY: pos.y,
    actualCampId: camp.id,
    requiredRank: 'B',
    rewardCopper,
    bonusCopperEarned: 0,
    threatLabel: 'Hobgoblin Liderli Organize Kamp (B Sınıfı)',
    status: 'open',
    createdAtMinutes: stepEndMinutes,
  };
  guild.quests.unshift(quest);
  trimQuestHistory(guild);
  pushGuildLog(
    guild,
    'quest_open',
    stepEndMinutes,
    `Büyük Savunma ilanı: ${landmark}`,
    `Panoya kırmızı mühürlü bir ilan asıldı: ${camp.name} hobgoblin liderliğinde örgütlendi. Ödül ${formatMoneyCompact(rewardCopper)}.`,
    'B'
  );
  return true;
}

/**
 * Opens a C-rank caravan escort contract when consecutive goblin raids turn a trade road dangerous.
 */
export function openCaravanEscortQuest(
  guild: GuildSystemState,
  bridge: GuildEconomyBridge,
  routeId:
    | 'basakbuku-sogutcay'
    | 'sogutcay-altinova'
    | 'altinova-camliyuva'
    | 'camliyuva-yesilkoru'
    | 'dogu-kervan-yolu',
  routeLabel: string,
  targetCol: number,
  targetRow: number,
  stepEndMinutes: number
): boolean {
  const alreadyOpen = guild.quests.some(
    (q) =>
      q.kind === 'caravan_escort' &&
      q.routeId === routeId &&
      (q.status === 'open' || q.status === 'active')
  );
  if (alreadyOpen) return false;

  const pos = hexToCenter(targetCol, targetRow);
  const landmark = describeLandmarkLocation(targetCol, targetRow);
  const rewardCopper = clamp(
    roundToHalfGold(2200 + bridge.nextRand() * 1200),
    2200,
    3400
  );

  const quest: GuildQuest = {
    id: guild.nextQuestId++,
    kind: 'caravan_escort',
    title: `Kervan Eskortu · ${routeLabel}`,
    description: `Ardışık baskınlar yüzünden ${routeLabel} geçici olarak tehlikeli yol ilan edildi. Tüccar arabalarına ve köy kervanlarına silahlı eskort eşliği sağlanacak; pusudaki gözcüler püskürtülecek.`,
    locationLabel: landmark,
    targetCol,
    targetRow,
    targetX: pos.x,
    targetY: pos.y,
    routeId,
    requiredRank: 'C',
    rewardCopper,
    bonusCopperEarned: 0,
    threatLabel: 'Orta · Tehlikeli Yol Eskortu',
    status: 'open',
    createdAtMinutes: stepEndMinutes,
  };

  guild.quests.unshift(quest);
  trimQuestHistory(guild);

  pushGuildLog(
    guild,
    'quest_open',
    stepEndMinutes,
    `Eskort ilanı: ${routeLabel}`,
    `Artan baskınlar nedeniyle ${routeLabel} için ${formatMoneyCompact(rewardCopper)} ödüllü C-sınıfı kervan eskortu açıldı.`,
    'C'
  );
  bridge.pushEvent(
    'quest',
    stepEndMinutes,
    `Kervan eskortu ilanı: ${routeLabel}`,
    `${routeLabel} üzerindeki tehlike nedeniyle Altınova Loncası ${formatMoneyCompact(rewardCopper)} ödüllü eskort görevi açtı.`,
    'altinova'
  );

  return true;
}

function trimQuestHistory(guild: GuildSystemState) {
  if (guild.quests.length <= 44) return;
  const activeOrOpen = guild.quests.filter(
    (q) => q.status === 'open' || q.status === 'active'
  );
  const archived = guild.quests
    .filter((q) => q.status !== 'open' && q.status !== 'active')
    .slice(0, Math.max(12, 44 - activeOrOpen.length));
  guild.quests = [...activeOrOpen, ...archived].sort((a, b) => b.id - a.id);
}

const HERB_TEMPLATES: {
  name: string;
  seasonPref?: SeasonId;
  baseCopper: number;
  detail: string;
}[] = [
  {
    name: 'Gümüş Yapraklı Şifa Otu',
    baseCopper: 1600,
    detail: 'Altınova şifahanesi ve yolcu pansumanları için taze gümüş yapraklı kök demetleri toplanacak.',
  },
  {
    name: 'Kızıl Çam Reçinesi ve Yaban Mantarı',
    baseCopper: 1800,
    detail: 'Ok tüyleri, meşale harcı ve simya özleri için yüksek gövdeli çamlardan reçine ve mantar kesilecek.',
  },
  {
    name: 'Ayıpençesi ve Ateş Kökü',
    seasonPref: 'autumn',
    baseCopper: 2000,
    detail: 'Kışlık ateş düşürücü iksirler için derin orman gölgeliklerinden nadir kökler çıkarılacak.',
  },
  {
    name: 'Buzul Çiğdemi ve Kış Yosunu',
    seasonPref: 'winter',
    baseCopper: 2150,
    detail: 'Soğukta bile özünü kaybetmeyen şifalı çiğdem soğanları için orman sırtları taranacak.',
  },
];

const BEAST_TEMPLATES: {
  name: string;
  rank: GuildRank;
  baseCopper: number;
  threat: string;
  detail: string;
}[] = [
  {
    name: 'Azılı Yaban Domuzu Sürüsü Avı',
    rank: 'C',
    baseCopper: 2600,
    threat: 'Orta · Keskin Dişli Domuz Sürüsü',
    detail: 'Oduncu ve köylülerin önünü kesen azılı domuz sürüsü dağıtılacak; et ve postları şehre getirilecek.',
  },
  {
    name: 'Karanlık Orman Kurt Sürüsü Seyreltme',
    rank: 'C',
    baseCopper: 3000,
    threat: 'Orta-Yüksek · Sürü Halinde Kurtlar',
    detail: 'Gece yol kenarlarına yaklaşan aç kurt sürüsünün izi sürülüp tehlike kırılacak.',
  },
  {
    name: 'Gölge Vaşağı İz Sürümü',
    rank: 'B',
    baseCopper: 3600,
    threat: 'Yüksek · Çevik Orman Yırtıcısı',
    detail: 'Avcılara pusu kuran iri gölge vaşakları inlerinde avlanacak; kürkü ve pençeleri kanıt olarak teslim edilecek.',
  },
  {
    name: 'Ulu Kaya Ayısı Tehdidini Bertaraf Etme',
    rank: 'B',
    baseCopper: 4000,
    threat: 'Çok Yüksek · Dev Orman Ayısı',
    detail: 'Kış uykusu öncesi veya baharda saldırganlaşan dev kaya ayısı bölgeden temizlenecek.',
  },
];

function maybeSpawnForestQuest(
  guild: GuildSystemState,
  bridge: GuildEconomyBridge,
  stepEndMinutes: number,
  season: SeasonId
) {
  const activeForestCount = guild.quests.filter(
    (q) =>
      (q.kind === 'forest_herb' || q.kind === 'forest_beast') &&
      (q.status === 'open' || q.status === 'active')
  ).length;
  const maxForestSlots = bridge.herbUrgency >= 0.45 || bridge.predatorUrgency >= 0.45 ? 4 : 3;
  if (activeForestCount >= maxForestSlots) return;

  // Bias toward herb contracts when city illness/herb need is elevated, or beast contracts when winter predators surge
  const herbBias = clamp(
    0.5 + bridge.herbUrgency * 0.28 - bridge.predatorUrgency * 0.22,
    0.26,
    0.78
  );
  const isBeast = bridge.nextRand() >= herbBias;

  const spatialPick = bridge.pickForestQuestHex?.(isBeast ? 'beast' : 'herb') ?? null;
  const forestHexes = getForestQuestHexes();
  const fallbackHex =
    forestHexes.length > 0
      ? forestHexes[Math.floor(bridge.nextRand() * forestHexes.length)]
      : null;

  const pickHex = spatialPick ?? fallbackHex;
  if (!pickHex) return;

  const nearbyCamp = bridge.goblinCamps.some(
    (c) =>
      hexDistanceKm(
        { col: c.col, row: c.row },
        { col: pickHex.col, row: pickHex.row }
      ) <= 13
  );
  const dangerScale =
    (pickHex.distFromAltinovaKm > 28 ? 1.09 : 1.0) *
    (season === 'winter' ? 1.1 : 1.0) *
    (nearbyCamp || pickHex.lairDistKm <= 20 ? 1.08 : 1.0);

  if (!isBeast) {
    const seasonalMatches = HERB_TEMPLATES.filter(
      (t) => !t.seasonPref || t.seasonPref === season
    );
    const tpl =
      seasonalMatches[Math.floor(bridge.nextRand() * seasonalMatches.length)] ??
      HERB_TEMPLATES[0];
    // Strict 15–25 Altın band (scales up gently when medicinal herbs are urgently needed)
    const urgencyScale = 1 + bridge.herbUrgency * 0.16;
    const rewardCopper = clamp(
      roundToHalfGold(tpl.baseCopper * dangerScale * urgencyScale),
      1500,
      2500
    );
    const reqRank: GuildRank =
      rewardCopper >= 2250 && pickHex.lairDistKm <= 18 ? 'B' : 'C';

    const quest: GuildQuest = {
      id: guild.nextQuestId++,
      kind: 'forest_herb',
      title: tpl.name,
      description: `${tpl.detail} Konum: ${pickHex.landmarkLabel}.${
        bridge.herbUrgency >= 0.35
          ? ' Şehir şifahanesinde bitki stoğu azaldığı için acil talep var.'
          : ''
      } Ormanda yırtıcı hayvan veya goblin izci çıkması halinde duruma göre ek mücadele gerekebilir.`,
      locationLabel: pickHex.landmarkLabel,
      targetCol: pickHex.col,
      targetRow: pickHex.row,
      targetX: pickHex.x,
      targetY: pickHex.y,
      requiredRank: reqRank,
      rewardCopper,
      bonusCopperEarned: 0,
      threatLabel:
        nearbyCamp || pickHex.lairDistKm <= 18
          ? 'Yüksek Risk · Goblin / Yırtıcı İhtimali'
          : 'Orta · Orman İçi Tehlikeler',
      status: 'open',
      createdAtMinutes: stepEndMinutes,
    };

    guild.quests.unshift(quest);
    trimQuestHistory(guild);
    pushGuildLog(
      guild,
      'quest_open',
      stepEndMinutes,
      `Orman bitki görevi: ${tpl.name}`,
      `${pickHex.landmarkLabel} bölgesinden nadir bitki toplama ilanı açıldı (${formatMoneyCompact(rewardCopper)}).`,
      reqRank
    );
  } else {
    const matchedTemplates = spatialPick?.creatureHint
      ? BEAST_TEMPLATES.filter((t) =>
          t.name.toLowerCase().includes(spatialPick.creatureHint!.toLowerCase())
        )
      : [];
    const baseTpl =
      matchedTemplates[0] ??
      BEAST_TEMPLATES[Math.floor(bridge.nextRand() * BEAST_TEMPLATES.length)];
    // İsimli efsane hayvan (Tek Göz, Kara Pençe): özel, daha zor ve daha iyi ödüllü bir av
    const legendName =
      spatialPick?.creatureHint && !['Kurt', 'Ayı', 'Vaşak'].includes(spatialPick.creatureHint)
        ? spatialPick.creatureHint
        : undefined;
    const tpl = legendName
      ? {
          ...baseTpl,
          name: `Efsane Av: ${legendName}`,
          detail: `Köylerin yıllardır anlattığı ${legendName} yeniden görüldü. Tuzaklardan kaçan, sürüsünü akıllıca yöneten bir yırtıcı; köyler başına ödül koydu.`,
          rank: 'B' as GuildRank,
          baseCopper: Math.max(baseTpl.baseCopper, 4200),
        }
      : baseTpl;
    // Strict 25–45 Altın band
    const predScale = 1 + bridge.predatorUrgency * 0.14;
    const rewardCopper = clamp(
      roundToHalfGold(tpl.baseCopper * dangerScale * predScale),
      2500,
      4500
    );
    const quest: GuildQuest = {
      id: guild.nextQuestId++,
      kind: 'forest_beast',
      title: tpl.name,
      description: `${tpl.detail} Konum: ${pickHex.landmarkLabel}. Av sırasında daha güçlü yırtıcılar veya goblin gözcüleri ile karşılaşma riski var.`,
      locationLabel: pickHex.landmarkLabel,
      targetCol: pickHex.col,
      targetRow: pickHex.row,
      targetX: pickHex.x,
      targetY: pickHex.y,
      requiredRank: tpl.rank,
      rewardCopper,
      bonusCopperEarned: 0,
      threatLabel: tpl.threat,
      status: 'open',
      createdAtMinutes: stepEndMinutes,
    };

    guild.quests.unshift(quest);
    trimQuestHistory(guild);
    pushGuildLog(
      guild,
      'quest_open',
      stepEndMinutes,
      `Orman av görevi: ${tpl.name}`,
      `${pickHex.landmarkLabel} civarında yırtıcı hayvan avı (${tpl.rank} sınıfı · ${formatMoneyCompact(rewardCopper)}).`,
      tpl.rank
    );
  }
}

function getWeatherSpeedMultiplier(weather?: 'clear' | 'rain' | 'storm' | 'snow'): number {
  if (weather === 'storm') return 1.18;
  if (weather === 'snow') return 1.16;
  if (weather === 'rain') return 1.07;
  return 1.0;
}

function assignPartyOverlandRoute(
  party: AdventurerParty,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  stepEndMinutes: number,
  weather?: 'clear' | 'rain' | 'storm' | 'snow',
  speedScale = 1.0
): number {
  const path = findOverlandHexPath(fromX, fromY, toX, toY);
  const baseSpeedKmh = party.rank === 'A' ? 5.5 : party.rank === 'B' ? 5.0 : 4.5;
  const effectiveKm = path.effectiveCostKm;
  const weatherMult = getWeatherSpeedMultiplier(weather);
  const travelMinutes = Math.max(
    120,
    Math.round(((effectiveKm / baseSpeedKmh) * 60 * weatherMult) / Math.max(0.5, speedScale))
  );

  party.originX = fromX;
  party.originY = fromY;
  party.currentX = fromX;
  party.currentY = fromY;
  party.targetX = toX;
  party.targetY = toY;
  party.waypoints = path.waypoints;
  party.phaseStartMinutes = stepEndMinutes;
  party.phaseEndMinutes = stepEndMinutes + travelMinutes;
  return travelMinutes;
}

function selectQuestForParty(
  party: AdventurerParty,
  openQuests: GuildQuest[]
): GuildQuest | null {
  const rankPower = RANK_POWER[party.rank];
  // Üyelerin mizacı ilan seçimini değiştirir
  const greed = traitShare(party, 'açgözlü');
  const caution = traitShare(party, 'temkinli');
  const bravery = traitShare(party, 'cesur');
  const fitCount = fitMembers(party).length;
  const shortHanded = party.members ? fitCount < Math.max(2, party.members.length * 0.6) : false;
  // Kasası incelen üst sınıf parti, gururunu bir kenara bırakıp küçük işlere de bakar
  const lean = party.purseCopper < reserveCopper(party) * 0.5 || (party.debtCopper ?? 0) > 0;
  const isRisky = (q: GuildQuest) =>
    q.kind === 'camp_rumor' || q.kind === 'camp_confirmed' || q.kind === 'major_defense' || q.kind === 'forest_beast';
  const eligible = openQuests.filter((q) => {
    if (q.status !== 'open' || q.kind === 'standing_ears') return false;
    const reqPower = RANK_POWER[q.requiredRank];
    if (rankPower < reqPower) return false;
    // Yarı kadroyla tehlikeli işe çıkılmaz
    if (shortHanded && isRisky(q)) return false;
    // Temkinli çoğunluk, yaralıyken bilinmeyen kampa gitmez
    if (caution > 0.5 && party.healthPct < 90 && q.kind === 'camp_rumor') return false;
    // A-rank skips routine low-pay herb errands (< 24 Altın) unless B-grade or urgent camp hunt
    if (party.rank === 'A' && q.requiredRank === 'C' && q.rewardCopper < 2800 && !lean) {
      return false;
    }
    return true;
  });
  if (eligible.length === 0) return null;

  eligible.sort((a, b) => {
    const scoreQuest = (q: GuildQuest) => {
      let s = q.rewardCopper / 100;
      if (q.kind === 'major_defense') s += 190;
      else if (q.kind === 'camp_confirmed') s += 160;
      else if (q.kind === 'camp_rumor') s += 85;
      else if (q.kind === 'forest_beast') s += 30;
      if (party.rank === 'B' && q.requiredRank === 'B') s += 70;
      if (party.rank === 'A' && q.requiredRank === 'A') s += 95;
      if (party.rank === 'C' && q.kind === 'camp_rumor') s += 35;
      // Üst sınıf, sıradan C işini (ot toplama, eskort) gençlere bırakmayı tercih eder
      if (party.rank !== 'C' && q.requiredRank === 'C' && (q.kind === 'forest_herb' || q.kind === 'caravan_escort')) s -= lean ? 15 : 60;
      // Açgözlüler ücrete bakar, temkinliler riskten kaçar, cesurlar riske koşar
      s += (q.rewardCopper / 100) * greed * 0.8;
      if (isRisky(q)) s += bravery * 45 - caution * 55;
      if (q.requiredRank === party.rank && party.rank !== 'C') s -= caution * 25;
      return s;
    };
    return scoreQuest(b) - scoreQuest(a);
  });

  return eligible[0];
}

function resolveArrivalAtTarget(
  guild: GuildSystemState,
  bridge: GuildEconomyBridge,
  party: AdventurerParty,
  quest: GuildQuest,
  stepEndMinutes: number,
  season: SeasonId
) {
    // Üyelerin ustalığı, teçhizatı ve mizacı: güç zafer şansını, hasar çarpanı alınan yarayı belirler
    const pw = partyPower(party);
    const hs = harmScale(party);
    const caution = traitShare(party, 'temkinli');
    const bravery = traitShare(party, 'cesur');
    const hasScout = fitMembers(party).some((m) => m.roleKind === 'izci');
    if (quest.kind === 'caravan_escort') {
      const patrolHours = 6 + Math.floor(bridge.nextRand() * 4);
      const nearRaiders = bridge.goblinCamps.find(
        (c) =>
          hexDistanceKm(
            { col: c.col, row: c.row },
            { col: quest.targetCol, row: quest.targetRow }
          ) <= 18
      );
      const skirmish = nearRaiders && bridge.nextRand() < 0.62;
      const ears = skirmish ? 4 + Math.floor(bridge.nextRand() * 4) : 0;
      const dmg = skirmish
        ? Math.round(((party.rank === 'C' ? 12 : 6) + bridge.nextRand() * 10) * hs)
        : Math.round(bridge.nextRand() * 3);
      party.healthPct = clamp(party.healthPct - dmg, 30, 100);
      party.woundedCount = party.healthPct < 65 ? 1 : 0;
      party.earsCarried += ears;
      if (quest.routeId) {
        bridge.markRouteEscorted(quest.routeId, stepEndMinutes);
      }

      const note = skirmish
        ? `${quest.locationLabel} üzerinde kervana saldıran ${ears} goblin pusucusu püskürtüldü; konvoy güvenle geçirildi.`
        : `${quest.locationLabel} boyunca kervana sağ salim eşlik edildi; yol gözetimi tamamlandı.`;
      party.status = 'engaged';
      party.phaseStartMinutes = stepEndMinutes;
      party.phaseEndMinutes = stepEndMinutes + patrolHours * 60;
      party.pendingOutcome = {
        kind: 'clean_victory',
        note,
        copperEarned: quest.rewardCopper,
        earsGained: ears,
        discoveredCampId: skirmish ? nearRaiders?.id : undefined,
      };
      party.lastOutcomeNote = `${quest.locationLabel} boyunca kervanı koruyor.`;
      return;
    }

    if (quest.kind === 'camp_rumor' || quest.kind === 'camp_confirmed' || quest.kind === 'major_defense') {
    let camp =
      quest.actualCampId !== undefined
        ? bridge.goblinCamps.find((c) => c.id === quest.actualCampId)
        : undefined;
    if (!camp) {
      let bestDist = 9.5;
      for (const c of bridge.goblinCamps) {
        const d = hexDistanceKm(
          { col: c.col, row: c.row },
          { col: quest.targetCol, row: quest.targetRow }
        );
        if (d <= bestDist) {
          bestDist = d;
          camp = c;
        }
      }
    }

    if (!camp) {
      const ears = bridge.nextRand() < 0.35 ? 1 + Math.floor(bridge.nextRand() * 2) : 0;
      party.status = 'returning';
      assignPartyOverlandRoute(
        party,
        party.currentX,
        party.currentY,
        ALTINOVA_HUB.x,
        ALTINOVA_HUB.y,
        stepEndMinutes,
        bridge.weather
      );
      party.earsCarried += ears;
      const scoutPay = roundToSilver(quest.rewardCopper * 0.16);
      party.pendingOutcome = {
        kind: 'camp_already_gone',
        note: `Bölge tarandı ancak kamp dağılmıştı${ears > 0 ? `; geride kalan ${ears} izci goblin temizlendi` : ''}.`,
        copperEarned: scoutPay,
        earsGained: ears,
      };
      party.lastOutcomeNote = party.pendingOutcome.note;
      return;
    }

    party.currentX = camp.x;
    party.currentY = camp.y;
    party.targetCol = camp.col;
    party.targetRow = camp.row;

    const goblins = camp.population;
    // Hobgoblin lider sürüyü düzenler: savaşta ~8 goblin fazlası gibi zorlar
    const threat = goblins + (camp.hasHobgoblin ? 8 : 0);

    // C-Rank can only defeat small camps (16–20 goblins). Larger camps (> 20) trigger a fighting retreat!
    if (party.rank === 'C' && threat > 20) {
      // İzci ve temkinli üyeler pusuyu önceden sezer; güçlü parti çatışarak çekilebilir
      const escapeChance = clamp(
        0.93 - (threat - 21) * 0.012 + (pw - 1) * 0.25 + caution * 0.08 + (hasScout ? 0.04 : 0) - bravery * 0.05,
        0.72,
        0.97
      );
      const escapedAlive = bridge.nextRand() < escapeChance;
      assignPartyOverlandRoute(
        party,
        camp.x,
        camp.y,
        ALTINOVA_HUB.x,
        ALTINOVA_HUB.y,
        stepEndMinutes,
        bridge.weather,
        1.18
      );
      party.status = 'retreating';
      party.retreats += 1;

      if (escapedAlive) {
        const dmg = Math.round((20 + bridge.nextRand() * 26) * hs);
        party.healthPct = clamp(party.healthPct - dmg, 24, 100);
        party.woundedCount = Math.min(party.memberCount - 1, party.healthPct < 58 ? 2 : 1);
        const rearguardEars = 1 + Math.floor(bridge.nextRand() * 3);
        party.earsCarried += rearguardEars;

        const targetRank: GuildRank = threat >= 29 ? 'A' : 'B';
        // Confirmed large goblin camp (> 20 goblins): 90–150 Altın (9000–15000 Bakır)
        const escalatedRewardCopper = clamp(
          roundToHalfGold(9000 + (goblins - 21) * 320 + camp.raidCount * 260 + camp.captives * 450),
          9000,
          15000
        );

        const note = `${camp.name} kampında ${goblins} goblinlik büyük sürü tespit edildi! C-sınıfı birlik çatışarak geri çekiliyor.`;
        party.pendingOutcome = {
          kind: 'scout_retreat_escalated',
          note,
          copperEarned: 500, // 5 Altın keşif istihbarat payı
          earsGained: rearguardEars,
          scoutedCampId: camp.id,
          scoutedGoblins: goblins,
          escalatedFromQuestId: quest.id,
          escalateToRank: targetRank,
          escalatedRewardCopper,
        };
        party.lastOutcomeNote = note;

        pushGuildLog(
          guild,
          'retreat',
          stepEndMinutes,
          `${party.name} büyük sürü karşısında çekiliyor!`,
          `${camp.name} kampında ${goblins} goblin saptandı${camp.hasHobgoblin ? ', başlarında bir hobgoblin var' : ''}. Birlik Altınova'ya dönüp tehlikeyi bildirmeye çalışıyor.`,
          'C'
        );
      } else {
        party.healthPct = 14;
        party.woundedCount = 3;
        const escalatedRewardCopper = clamp(
          roundToHalfGold(10500 + camp.raidCount * 350),
          9500,
          14500
        );
        const note = `${party.name}, ${camp.name} çevresindeki kalabalık sürünün pususuna düştü; ağır yaralı halde dağılarak şehre sürünüyor!`;
        party.pendingOutcome = {
          kind: 'retreat_ambushed',
          note,
          copperEarned: 0,
          earsGained: 0,
          scoutedCampId: camp.id,
          escalatedFromQuestId: quest.id,
          escalateToRank: 'B',
          escalatedRewardCopper,
        };
        party.lastOutcomeNote = note;

        pushGuildLog(
          guild,
          'retreat',
          stepEndMinutes,
          `${party.name} geri çekilirken pusuya düştü!`,
          `${camp.regionLabel} civarındaki kalabalık kamp C-sınıfı partiyi bozguna uğrattı. Şehirde B veya A sınıfı müdahale bekleniyor.`,
          'C'
        );
      }
      return;
    }

    // Temkinli parti daha erken, cesur parti daha geç geri çekilir; zayıf kadro büyük kampta tutunamaz
    const retreatBelow = 70 + caution * 15 - bravery * 15;
    if (party.rank === 'B' && threat >= 32 && (party.healthPct < retreatBelow || pw < 0.72)) {
      const dmg = Math.round((18 + bridge.nextRand() * 18) * hs);
      party.healthPct = clamp(party.healthPct - dmg, 28, 100);
      party.woundedCount = Math.min(party.memberCount - 1, 2);
      const rearguardEars = 3 + Math.floor(bridge.nextRand() * 4);
      party.earsCarried += rearguardEars;
      party.status = 'retreating';
      party.retreats += 1;
      assignPartyOverlandRoute(
        party,
        camp.x,
        camp.y,
        ALTINOVA_HUB.x,
        ALTINOVA_HUB.y,
        stepEndMinutes,
        bridge.weather,
        1.1
      );

      const escalatedRewardCopper = clamp(
        roundToHalfGold(11500 + (goblins - 25) * 340 + camp.captives * 450),
        10500,
        15000
      );
      const note = `Yaralı haldeki B-sınıfı birlik ${goblins} goblinlik dev kampla baş edemedi; A-sınıfı destek için geri çekiliyor.`;
      party.pendingOutcome = {
        kind: 'scout_retreat_escalated',
        note,
        copperEarned: 700, // 7 Altın istihbarat payı
        earsGained: rearguardEars,
        scoutedCampId: camp.id,
        scoutedGoblins: goblins,
        escalatedFromQuestId: quest.id,
        escalateToRank: 'A',
        escalatedRewardCopper,
      };
      party.lastOutcomeNote = note;
      return;
    }

    // Party engages and destroys the camp!
    const combatHours = goblins <= 20 ? 3 + Math.floor(bridge.nextRand() * 3) : 4 + Math.floor(bridge.nextRand() * 4);
    const difficultyRatio =
      party.rank === 'C'
        ? threat / 20
        : party.rank === 'B'
          ? threat / 32
          : threat / 45;
    const dmg = Math.round(((8 + bridge.nextRand() * 16) * difficultyRatio * hs) / Math.max(0.6, pw));
    party.healthPct = clamp(party.healthPct - dmg, 25, 100);
    party.woundedCount =
      party.healthPct < 55 ? 2 : party.healthPct < 80 ? 1 : 0;

    // Collect goblin ear pairs (~75-85% of warband, e.g., 20 goblins -> ~15-17 pairs -> 3.0-3.4 Altın)
    const earsFromCamp = Math.max(
      10,
      Math.round(goblins * (0.72 + bridge.nextRand() * 0.14))
    );
    party.earsCarried += earsFromCamp;

    // If a B/A party took an unverified rumor quest and cleared a > 20 camp directly, upgrade payout to the large-camp tier!
    const bountyMult = bridge.getCampBountyMultiplier(camp.id);
    const effectiveContractCopper =
      goblins > 20 && quest.kind === 'camp_rumor'
        ? clamp(
            roundToHalfGold((9000 + (goblins - 21) * 320 + camp.raidCount * 240 + camp.captives * 400) * bountyMult),
            9000,
            15000
          )
        : quest.rewardCopper;

    // Proportional camp loot share (~1-5 Altın recovered from camp stash)
    const lootShareCopper = roundToSilver(camp.lootCopper * 0.7 + camp.valuables * 120);
    const totalQuestPayCopper = effectiveContractCopper + lootShareCopper;

    const leaderNote = camp.hasHobgoblin
      ? ` Kampın hobgoblin lideri ${camp.hobgoblinName ?? ''} de kılıçtan geçirildi.`.replace('  ', ' ')
      : '';
    const note = `${party.name}, ${camp.name} (${goblins} goblin) kampını bastı ve dağıttı!${leaderNote} ${earsFromCamp} kulak ve ${formatMoneyCompact(lootShareCopper)} ganimet toplandı.`;

    party.status = 'engaged';
    party.phaseStartMinutes = stepEndMinutes;
    party.phaseEndMinutes = stepEndMinutes + combatHours * 60;
    party.pendingOutcome = {
      kind: 'camp_cleared',
      note,
      copperEarned: totalQuestPayCopper,
      earsGained: earsFromCamp,
      campIdDestroyed: camp.id,
    };
    party.lastOutcomeNote = `${camp.name} kampına taarruz ediyor (${goblins} goblin).`;
    return;
  }

  // Forest Herb & Beast Quests — dynamic mid-mission encounters!
  const nearbyCamp = bridge.goblinCamps.find(
    (c) =>
      hexDistanceKm(
        { col: c.col, row: c.row },
        { col: quest.targetCol, row: quest.targetRow }
      ) <= 14.5
  );
  const nearValley =
    hexDistanceKm({ col: 23, row: 12 }, { col: quest.targetCol, row: quest.targetRow }) <= 19;

  const goblinProb = clamp(
    (nearbyCamp ? 0.34 : 0.08) + (nearValley ? 0.14 : 0),
    0.08,
    0.46
  );
  const predatorProb = clamp(
    (quest.kind === 'forest_beast' ? 0.28 : 0.18) + (season === 'winter' ? 0.08 : 0),
    0.16,
    0.36
  );

  const roll = bridge.nextRand();
  const workHours = 4 + Math.floor(bridge.nextRand() * 4);
  party.status = 'engaged';
  party.phaseStartMinutes = stepEndMinutes;
  party.phaseEndMinutes = stepEndMinutes + workHours * 60;

  if (roll < goblinProb) {
    // 4-8 goblin scouts (~5 goblins -> 1 Altın ear bounty covering 1 night's party expenses!)
    const scoutCount = 4 + Math.floor(bridge.nextRand() * 5);
    const dmg = Math.round(
      ((party.rank === 'C' ? 14 : party.rank === 'B' ? 8 : 4) + bridge.nextRand() * 12) * hs
    );
    party.healthPct = clamp(party.healthPct - dmg, 24, 100);
    party.woundedCount = party.healthPct < 60 ? 2 : party.healthPct < 84 ? 1 : 0;
    const earsGained = scoutCount;
    party.earsCarried += earsGained;

    const note =
      nearbyCamp
        ? `Ormanda ${scoutCount} goblin gözcüsüyle çatışıldı! ${earsGained} kulak (${formatMoneyCompact(earsGained * guild.standingEarRateCopper)}) alındı ve civarda kamp izi saptandı.`
        : `Ormanda ${scoutCount} goblin yağmacısı püskürtüldü; ${earsGained} kulak toplanıp görev tamamlandı.`;

    party.pendingOutcome = {
      kind: 'forest_goblin_clash',
      note,
      copperEarned: quest.rewardCopper,
      earsGained,
      discoveredCampId: nearbyCamp?.id,
    };
    party.lastOutcomeNote = `Ormanda ${scoutCount} goblin gözcüsüyle çarpışıyor!`;
  } else if (roll < goblinProb + predatorProb) {
    const predators = ['Ulu Kaya Ayısı', 'Alfa Kurt Sürüsü', 'Kızıl Sırt Vaşakları'];
    const beast = predators[Math.floor(bridge.nextRand() * predators.length)];
    // C sınıfı için zafer şansı güce ve cesarete bağlı; üst sınıflar ancak çok zayıf kadroyla kaybeder
    const canOvercome =
      party.rank !== 'C'
        ? bridge.nextRand() < clamp(0.75 + pw * 0.25, 0.6, 0.99)
        : party.healthPct >= 72 && bridge.nextRand() < clamp(0.58 * pw + bravery * 0.12, 0.2, 0.9);

    if (canOvercome) {
      const dmg = Math.round(
        ((party.rank === 'C' ? 22 : party.rank === 'B' ? 13 : 6) + bridge.nextRand() * 14) * hs
      );
      party.healthPct = clamp(party.healthPct - dmg, 26, 100);
      party.woundedCount = party.healthPct < 58 ? 2 : party.healthPct < 82 ? 1 : 0;
      // Proportional trophy bonus: 4–9 Altın (400–900 Bakır)
      const bonusCopper = roundToHalfGold(400 + bridge.nextRand() * 500);
      const note = `Görev sırasında saldıran güçlü ${beast} alt edildi (+${formatMoneyCompact(bonusCopper)} av ikramiyesi)!`;
      party.pendingOutcome = {
        kind: 'forest_predator_slain',
        note,
        copperEarned: quest.rewardCopper + bonusCopper,
        earsGained: 0,
      };
      party.lastOutcomeNote = `Ormanda ${beast} ile boğuşuyor!`;
    } else {
      const dmg = Math.round((24 + bridge.nextRand() * 18) * hs);
      party.healthPct = clamp(party.healthPct - dmg, 20, 100);
      party.woundedCount = 2;
      party.retreats += 1;
      const note = `Güçlü ${beast} saldırısı yüzünden ${party.rank}-sınıfı birlik yaralı çekildi; görev tehlikesi yükseldi!`;
      party.pendingOutcome = {
        kind: 'forest_predator_retreat',
        note,
        copperEarned: 0,
        earsGained: 0,
        reopenForestThreat: true,
      };
      party.lastOutcomeNote = `${beast} karşısında yaralı çekiliyor.`;
    }
  } else {
    const lightWear = Math.round(bridge.nextRand() * 5);
    party.healthPct = clamp(party.healthPct - lightWear, 40, 100);
    const note = `${quest.title} görevi olaysız şekilde başarıyla tamamlandı.`;
    party.pendingOutcome = {
      kind: 'clean_victory',
      note,
      copperEarned: quest.rewardCopper,
      earsGained: 0,
    };
    party.lastOutcomeNote = `${quest.locationLabel} bölgesinde görevi yürütüyor.`;
  }
}

function finalizeReturnToAltinova(
  guild: GuildSystemState,
  bridge: GuildEconomyBridge,
  party: AdventurerParty,
  stepEndMinutes: number
) {
  const quest = guild.quests.find((q) => q.id === party.activeQuestId);
  const outcome = party.pendingOutcome;

  // Standing Goblin Ear Bounty payout: 2 Gümüş (20 Bakır) per goblin ear pair
  let earCopper = 0;
  const turnedInEars = party.earsCarried;
  if (turnedInEars > 0) {
    earCopper = turnedInEars * guild.standingEarRateCopper;
    guild.totalEarsTurnedIn += turnedInEars;
    guild.totalEarCopperPaid += earCopper;
    party.totalEarsTurnedIn += turnedInEars;
    party.earsCarried = 0;
  }

  let questCopper = 0;
  if (outcome) {
    questCopper = outcome.copperEarned;
    if (questCopper > 0) {
      guild.totalQuestCopperPaid += questCopper;
    }

    if (outcome.kind === 'camp_cleared' && quest) {
      quest.status = 'completed';
      quest.completedAtMinutes = stepEndMinutes;
      quest.bonusCopperEarned = Math.max(0, questCopper - quest.rewardCopper);
      quest.outcomeNote = outcome.note;
      party.completedQuests += 1;
    } else if (outcome.kind === 'camp_already_gone' && quest) {
      quest.status = 'completed';
      quest.completedAtMinutes = stepEndMinutes;
      quest.outcomeNote = outcome.note;
      party.completedQuests += 1;
    } else if (outcome.kind === 'clean_victory' && quest) {
      quest.status = 'completed';
      quest.completedAtMinutes = stepEndMinutes;
      let extraNote = '';
      if (quest.kind === 'forest_herb') {
        const bundles = 10 + Math.floor(bridge.nextRand() * 6);
        bridge.consumeForestHerbs?.(quest.targetCol, quest.targetRow);
        extraNote = ` ${bridge.deliverMedicinalHerbs(bundles, party.name, stepEndMinutes)}`;
      } else if (quest.kind === 'forest_beast') {
        bridge.calmPredators(stepEndMinutes, quest.targetCol, quest.targetRow);
      } else if (quest.kind === 'caravan_escort' && outcome.discoveredCampId !== undefined) {
        const camp = bridge.goblinCamps.find((c) => c.id === outcome.discoveredCampId);
        if (camp) {
          openCampRumorQuestFromRaid(
            guild,
            bridge,
            camp,
            `${party.name} kervan eskortu çatışması`,
            `${party.name} kervanı korurken pusu kuran goblinlerin civardaki kamp izini sürdü`,
            stepEndMinutes
          );
        }
      }
      quest.outcomeNote = `${outcome.note}${extraNote}`;
      party.completedQuests += 1;
    } else if (outcome.kind === 'forest_goblin_clash' && quest) {
      quest.status = 'completed';
      quest.completedAtMinutes = stepEndMinutes;
      let extraNote = '';
      if (quest.kind === 'forest_herb') {
        const bundles = 8 + Math.floor(bridge.nextRand() * 5);
        bridge.consumeForestHerbs?.(quest.targetCol, quest.targetRow);
        extraNote = ` ${bridge.deliverMedicinalHerbs(bundles, party.name, stepEndMinutes)}`;
      } else if (quest.kind === 'forest_beast') {
        bridge.calmPredators(stepEndMinutes, quest.targetCol, quest.targetRow);
      }
      quest.outcomeNote = `${outcome.note}${extraNote}`;
      party.completedQuests += 1;

      if (outcome.discoveredCampId !== undefined) {
        const camp = bridge.goblinCamps.find((c) => c.id === outcome.discoveredCampId);
        if (camp) {
          openCampRumorQuestFromRaid(
            guild,
            bridge,
            camp,
            `${party.name} orman çarpışması`,
            `${party.name} ormanda goblin gözcülerle çarpışınca yakında yeni bir kamp izi saptadı`,
            stepEndMinutes
          );
        }
      }
    } else if (outcome.kind === 'forest_predator_slain' && quest) {
      quest.status = 'completed';
      quest.completedAtMinutes = stepEndMinutes;
      quest.bonusCopperEarned = Math.max(0, questCopper - quest.rewardCopper);
      let extraNote = '';
      if (quest.kind === 'forest_herb') {
        const bundles = 10 + Math.floor(bridge.nextRand() * 5);
        bridge.consumeForestHerbs?.(quest.targetCol, quest.targetRow);
        extraNote = ` ${bridge.deliverMedicinalHerbs(bundles, party.name, stepEndMinutes)}`;
      }
      bridge.calmPredators(stepEndMinutes, quest.targetCol, quest.targetRow, true);
      quest.outcomeNote = `${outcome.note}${extraNote}`;
      party.completedQuests += 1;
    } else if (outcome.kind === 'forest_predator_retreat' && quest) {
      quest.status = 'open';
      quest.assignedPartyId = undefined;
      quest.kind = 'forest_beast';
      quest.requiredRank = quest.requiredRank === 'C' ? 'B' : quest.requiredRank;
      quest.rewardCopper = clamp(quest.rewardCopper + 900, 2500, 4500);
      quest.threatLabel = 'Yüksek · Güçlü Yırtıcı Doğrulandı';
      quest.outcomeNote = outcome.note;
      pushGuildLog(
        guild,
        'encounter',
        stepEndMinutes,
        `${quest.title} ilanı B sınıfına yükseltildi`,
        `${outcome.note} Yeni ödül: ${formatMoneyCompact(quest.rewardCopper)}.`,
        quest.requiredRank
      );
    } else if (outcome.kind === 'scout_retreat_escalated' && quest) {
      quest.status = 'escalated';
      quest.completedAtMinutes = stepEndMinutes;
      quest.outcomeNote = outcome.note;

      const camp =
        outcome.scoutedCampId !== undefined
          ? bridge.goblinCamps.find((c) => c.id === outcome.scoutedCampId)
          : undefined;
      if (camp && outcome.scoutedGoblins && outcome.escalateToRank && outcome.escalatedRewardCopper) {
        const landmark = describeLandmarkLocation(camp.col, camp.row, camp.terrain);
        const escalatedQuest: GuildQuest = {
          id: guild.nextQuestId++,
          kind: 'camp_confirmed',
          title: `Doğrulanmış Büyük Kamp: ${camp.name} (${outcome.scoutedGoblins} Goblin)`,
          description: `${party.name} bölgeyi keşfetti ancak kampta ${outcome.scoutedGoblins} goblin bulunduğu için çatışarak geri çekildi. Kesin tehlike raporu üzerine ödül artırıldı; yok edilmesi için ${outcome.escalateToRank} sınıfı veya üstü parti gerekiyor.`,
          locationLabel: landmark,
          targetCol: camp.col,
          targetRow: camp.row,
          targetX: camp.x,
          targetY: camp.y,
          actualCampId: camp.id,
          requiredRank: outcome.escalateToRank,
          rewardCopper: outcome.escalatedRewardCopper,
          bonusCopperEarned: 0,
          threatLabel: `Doğrulandı · ${outcome.scoutedGoblins} Goblin (${outcome.escalateToRank} Sınıfı)`,
          confirmedGoblinCount: outcome.scoutedGoblins,
          scoutedByPartyId: party.id,
          escalatedFromQuestId: quest.id,
          status: 'open',
          createdAtMinutes: stepEndMinutes,
        };
        guild.quests.unshift(escalatedQuest);
        trimQuestHistory(guild);

        pushGuildLog(
          guild,
          'quest_open',
          stepEndMinutes,
          `Büyük tehlike raporu: ${camp.name} (${outcome.scoutedGoblins} goblin)`,
          `${party.name} keşiften yaralı döndü. Yeni ${outcome.escalateToRank}-sınıfı görev açıldı: ${formatMoneyCompact(outcome.escalatedRewardCopper)} ödül!`,
          outcome.escalateToRank
        );
        bridge.pushEvent(
          'quest',
          stepEndMinutes,
          `Keşif raporu: ${camp.name} (${outcome.scoutedGoblins} goblin) → ${outcome.escalateToRank} sınıfı görev`,
          `${party.name} kampta ${outcome.scoutedGoblins} goblin görüp geri çekildi. Lonca panosunda ${formatMoneyCompact(outcome.escalatedRewardCopper)} ödüllü doğrulanmış görev açıldı.`,
          'altinova'
        );
      }
    } else if (outcome.kind === 'retreat_ambushed' && quest) {
      quest.status = 'failed';
      quest.completedAtMinutes = stepEndMinutes;
      quest.outcomeNote = outcome.note;

      const camp =
        outcome.scoutedCampId !== undefined
          ? bridge.goblinCamps.find((c) => c.id === outcome.scoutedCampId)
          : undefined;
      if (camp) {
        const landmark = describeLandmarkLocation(camp.col, camp.row, camp.terrain);
        const escalatedRewardCopper = outcome.escalatedRewardCopper ?? 11000;
        const alertQuest: GuildQuest = {
          id: guild.nextQuestId++,
          kind: 'camp_confirmed',
          title: `Acil Müdahale: ${camp.regionLabel} Kalabalık Kamp`,
          description: `${party.name} keşif dönüşü ağır pusu yedi. Tam sayı alınamasa da kampın 20 goblinken büyük ve son derece tehlikeli olduğu anlaşıldı.`,
          locationLabel: landmark,
          targetCol: camp.col,
          targetRow: camp.row,
          targetX: camp.x,
          targetY: camp.y,
          actualCampId: camp.id,
          requiredRank: 'B',
          rewardCopper: escalatedRewardCopper,
          bonusCopperEarned: 0,
          threatLabel: 'Çok Yüksek · C-Sınıfı Bozguna Uğradı',
          scoutedByPartyId: party.id,
          escalatedFromQuestId: quest.id,
          status: 'open',
          createdAtMinutes: stepEndMinutes,
        };
        guild.quests.unshift(alertQuest);
        trimQuestHistory(guild);
        bridge.pushEvent(
          'quest',
          stepEndMinutes,
          `${party.name} keşifte pusu yedi · B sınıfı görev açıldı`,
          `${landmark} çevresindeki kalabalık goblin kampı C-sınıfı birliği ağır yaraladı; lonca ${formatMoneyCompact(escalatedRewardCopper)} ödüllü acil görev açtı.`,
          'altinova'
        );
      }
    }
  }

  const totalCopper = questCopper + earCopper;
  party.totalEarnedCopper += totalCopper;
  party.purseCopper += totalCopper;

  if (turnedInEars > 0 || questCopper > 0) {
    const parts: string[] = [];
    if (questCopper > 0) parts.push(`${formatMoney(questCopper)} görev ödülü`);
    if (turnedInEars > 0) {
      parts.push(`${turnedInEars} goblin kulağı (+${formatMoney(earCopper)})`);
    }
    pushGuildLog(
      guild,
      'bounty',
      stepEndMinutes,
      `${party.name} Altınova’ya döndü`,
      `${outcome?.note ?? 'Sefer tamamlandı.'} Ödeme: ${parts.join(' · ')}.`,
      party.rank
    );
  }

  party.activeQuestId = undefined;
  party.pendingOutcome = undefined;
  party.currentX = ALTINOVA_HUB.x;
  party.currentY = ALTINOVA_HUB.y;
  party.originX = ALTINOVA_HUB.x;
  party.originY = ALTINOVA_HUB.y;
  party.targetX = ALTINOVA_HUB.x;
  party.targetY = ALTINOVA_HUB.y;
  party.targetCol = ALTINOVA_HUB.col;
  party.targetRow = ALTINOVA_HUB.row;
  party.waypoints = undefined;

  // Üyeler: tecrübe, dostluk; sonra hesaplar (borç, teçhizat, pay)
  if (outcome) {
    const k = outcome.kind;
    const result: 'zafer' | 'çekilme' | 'bozgun' =
      k === 'retreat_ambushed' ? 'bozgun' : k === 'scout_retreat_escalated' || k === 'forest_predator_retreat' ? 'çekilme' : 'zafer';
    afterMission(party, result, k === 'camp_cleared' || k === 'forest_predator_slain', bridge.nextRand);
  }
  settleAccounts(guild, party, stepEndMinutes, memberBridge(guild, bridge));

  if (party.healthPct < 75 || party.woundedCount > 0) {
    // İyi bir şifacı yatak başında beklemeyi kısaltır
    const healerF = 1 + bestHealerSkill(party) / 150;
    const recoveryHours =
      (party.healthPct < 30 ? 96 : party.healthPct < 55 ? 54 : 26) / healerF;
    party.status = 'recovering';
    party.recoveryUntilMinutes = stepEndMinutes + recoveryHours * 60;
    party.nextReadyAtMinutes = party.recoveryUntilMinutes;
  } else {
    party.status = 'idle';
    party.nextReadyAtMinutes = stepEndMinutes + (5 + Math.floor(bridge.nextRand() * 6)) * 60;
  }
}

/** Üye modülünün lonca kaydına, olay akışına ve söylentilere yazması için köprü. */
function memberBridge(guild: GuildSystemState, bridge: GuildEconomyBridge): MemberBridge {
  return {
    rand: bridge.nextRand,
    log: (kind, title, detail, rank) => pushGuildLog(guild, kind, guild.lastStepMinutes ?? 0, title, detail, rank),
    event: (title, detail, settlementId) =>
      bridge.pushEvent('npc', guild.lastStepMinutes ?? 0, title, detail, settlementId === 'goblin-ini' ? 'altinova' : settlementId ?? 'altinova'),
    rumor: (topic, place, subjectId, origin) =>
      bridge.addGuildRumor?.(topic, place, subjectId, origin === 'goblin-ini' ? 'altinova' : origin),
    takeNotableRecruit: bridge.takeNotableRecruit,
    notableFate: bridge.notableFate,
  };
}

/** Varışta alınan hasar üyelere tek tek dağılır; ölenler ve yaralılar sonuç notuna yazılır. */
function applyArrivalHarm(
  guild: GuildSystemState,
  party: AdventurerParty,
  quest: GuildQuest,
  dmg: number,
  now: number,
  mb: MemberBridge
) {
  const o = party.pendingOutcome;
  if (!party.members || !o || dmg < 4) return;
  const severity: HarmSeverity =
    o.kind === 'retreat_ambushed'
      ? 'bozgun'
      : o.kind === 'scout_retreat_escalated' || o.kind === 'forest_predator_retreat'
        ? dmg >= 34
          ? 'ağır'
          : 'orta'
        : o.kind === 'camp_cleared'
          ? dmg >= 20
            ? 'ağır'
            : 'orta'
          : o.kind === 'forest_predator_slain'
            ? 'orta'
            : dmg >= 15
              ? 'orta'
              : 'hafif';
  const res = applyMissionHarm(guild, party, dmg, severity, now, mb, quest.title);
  const parts: string[] = [];
  if (res.killed.length > 0) parts.push(`${res.killed.join(', ')} hayatını kaybetti`);
  if (res.wounded.length > 0) parts.push(`${res.wounded.join(', ')} yaralandı`);
  if (parts.length > 0) {
    o.note = `${o.note} ${parts.join('; ')}.`;
    party.lastOutcomeNote = `${party.lastOutcomeNote} ${parts.join('; ')}.`;
  }
}

/**
 * Advances all guild quests, 4 Altınova adventurer parties, daily inn/meal/upkeep expenses,
 * field encounters, C-rank scouting retreats, standing goblin ear turn-ins, and garrison doctrine.
 */
export function stepGuildSystem(
  guild: GuildSystemState,
  bridge: GuildEconomyBridge,
  stepEndMinutes: number,
  season: SeasonId
) {
  const dtDays = 1 / 24;
  guild.lastStepMinutes = stepEndMinutes;
  ensureGuildRoster(guild, stepEndMinutes, bridge.nextRand);
  const mb = memberBridge(guild, bridge);

  // 0. Günde bir (09:00): parti içi hayat, ayrılanlar, yeni üyeler, terfi, dağılma, yeni parti
  if (Math.floor(stepEndMinutes / 60) % 24 === 9) {
    stepGuildRosterDaily(guild, stepEndMinutes, mb);
  }

  // 1. Deduct daily inn, hot meal & gear upkeep; heal recovering parties; update marching positions
  for (const party of guild.parties) {
    // Kişi başı han, yemek, bakım (C ~0.3, B ~0.38, A ~0.48 Altın/gün; yaralılar şifahane parası da öder)
    const lodgingDiscount = party.status === 'idle' || party.status === 'recovering' ? 1.0 : 0.72;
    party.upkeepAccCopper += party.dailyUpkeepCopper * lodgingDiscount * dtDays;
    if (party.upkeepAccCopper >= 5) {
      const paid = Math.floor(party.upkeepAccCopper);
      party.upkeepAccCopper -= paid;
      party.totalExpensesCopper += paid;
      chargeUpkeep(party, paid);
    }
    stepMembersHourly(party, stepEndMinutes, bridge.herbRecoveryMultiplier);

    if (party.status === 'recovering') {
      const healerF = 1 + bestHealerSkill(party) / 150;
      party.healthPct = Math.min(100, party.healthPct + 1.8 * bridge.herbRecoveryMultiplier * healerF);
      if (stepEndMinutes >= party.recoveryUntilMinutes && party.healthPct >= 86) {
        party.healthPct = 100;
        party.woundedCount = 0;
        party.status = 'idle';
        party.lastOutcomeNote = 'Yaraları iyileşti; Altın Başak Hanı’nda yeni görev bekliyor.';
      }
      continue;
    }

    if (
      party.status === 'marching_out' ||
      party.status === 'returning' ||
      party.status === 'retreating'
    ) {
      const dur = Math.max(1, party.phaseEndMinutes - party.phaseStartMinutes);
      const t = clamp((stepEndMinutes - party.phaseStartMinutes) / dur, 0, 1);
      const pos = samplePolylineAt(
        party.waypoints,
        party.originX,
        party.originY,
        party.targetX,
        party.targetY,
        t
      );
      party.currentX = pos.x;
      party.currentY = pos.y;

      if (stepEndMinutes >= party.phaseEndMinutes) {
        if (party.status === 'marching_out') {
          const quest = guild.quests.find((q) => q.id === party.activeQuestId);
          if (!quest) {
            party.status = 'returning';
            assignPartyOverlandRoute(
              party,
              party.currentX,
              party.currentY,
              ALTINOVA_HUB.x,
              ALTINOVA_HUB.y,
              stepEndMinutes,
              bridge.weather
            );
          } else {
            const before = party.healthPct;
            resolveArrivalAtTarget(guild, bridge, party, quest, stepEndMinutes, season);
            applyArrivalHarm(guild, party, quest, before - party.healthPct, stepEndMinutes, mb);
          }
        } else {
          finalizeReturnToAltinova(guild, bridge, party, stepEndMinutes);
        }
      }
      continue;
    }

    if (party.status === 'engaged' && stepEndMinutes >= party.phaseEndMinutes) {
      const outcome = party.pendingOutcome;
      if (outcome?.kind === 'camp_cleared' && outcome.campIdDestroyed !== undefined) {
        const res = bridge.removeGoblinCamp(
          outcome.campIdDestroyed,
          `${party.name} (${party.rank} sınıfı)`
        );
        if (res) {
          const { camp: removed, rescuedNote } = res;
          pushGuildLog(
            guild,
            'victory',
            stepEndMinutes,
            `${party.name}, ${removed.name} kampını yok etti`,
            `${removed.regionLabel} (${removed.col}, ${removed.row}) mazgalındaki ${removed.population} goblinlik kamp dağıtıldı.${rescuedNote}`,
            party.rank
          );
          bridge.pushEvent(
            'quest',
            stepEndMinutes,
            `${party.name}, ${removed.name} kampını yok etti`,
            `${removed.regionLabel} (${removed.col}, ${removed.row}) mazgalındaki ${removed.population} goblinlik kamp lonca partisi tarafından temizlendi.${rescuedNote}`,
            removed.nearestCityId
          );
        }
      }

      if (outcome?.kind === 'forest_predator_retreat') {
        party.status = 'retreating';
      } else {
        party.status = 'returning';
      }

      assignPartyOverlandRoute(
        party,
        party.currentX,
        party.currentY,
        ALTINOVA_HUB.x,
        ALTINOVA_HUB.y,
        stepEndMinutes,
        bridge.weather
      );
    }
  }

  // 2. Periodically open Forest Herb & Beast Quests (faster when medicinal herbs are low or winter predators surge)
  if (stepEndMinutes >= guild.nextForestQuestAt) {
    maybeSpawnForestQuest(guild, bridge, stepEndMinutes, season);
    // Orman ilanları birkaç günde bir asılır (acil ihtiyaçta daha sık); her gün yeni iş yoktur
    const cadenceHours =
      bridge.herbUrgency >= 0.45 || bridge.predatorUrgency >= 0.45
        ? 72 + bridge.nextRand() * 48
        : 120 + bridge.nextRand() * 96;
    guild.nextForestQuestAt = stepEndMinutes + cadenceHours * 60;
  }

  // 3. Expire stale forest quests or already-gone camp quests
  for (const q of guild.quests) {
    if (
      q.status === 'open' &&
      (q.kind === 'forest_herb' || q.kind === 'forest_beast') &&
      stepEndMinutes - q.createdAtMinutes > 12 * MINUTES_PER_DAY
    ) {
      q.status = 'expired';
    }
    if (
      q.status === 'open' &&
      q.actualCampId !== undefined &&
      !bridge.goblinCamps.some((c) => c.id === q.actualCampId)
    ) {
      q.status = 'expired';
      q.outcomeNote = 'Hedef kamp zaten dağıldığı için ilan kapatıldı.';
    }
  }

  // 4. Assign idle parties at Altın Başak Hanı to open guild quests
  if (stepEndMinutes >= guild.nextAssignmentCheckAt) {
    // Oyuncuya ayrılmış ilanlar: kayıtlı oyuncunun sınıfına uygun yeni ilanlar ilk günlerde partilere verilmez
    const reserve = guild.playerReserveRank;
    const openQuests = guild.quests.filter(
      (q) =>
        q.status === 'open' &&
        !(
          reserve &&
          PLAYER_RESERVED_KINDS.includes(q.kind) &&
          RANK_POWER[q.requiredRank] <= RANK_POWER[reserve] &&
          stepEndMinutes - q.createdAtMinutes < PLAYER_RESERVE_DAYS * MINUTES_PER_DAY
        )
    );
    // Önce alt sınıflar seçer (C işleri C partilerine kalsın), aynı sınıfta en uzun süredir boşta olan önce
    const order = [...guild.parties].sort(
      (a, b) => RANK_POWER[a.rank] - RANK_POWER[b.rank] || a.nextReadyAtMinutes - b.nextReadyAtMinutes
    );
    for (const party of order) {
      if (party.status !== 'idle' || stepEndMinutes < party.nextReadyAtMinutes) {
        continue;
      }
      if (party.members && fitMembers(party).length < 2) continue;
      const picked = selectQuestForParty(party, openQuests);
      if (!picked) continue;

      picked.status = 'active';
      picked.assignedPartyId = party.id;

      party.status = 'marching_out';
      party.activeQuestId = picked.id;
      party.targetCol = picked.targetCol;
      party.targetRow = picked.targetRow;
      assignPartyOverlandRoute(
        party,
        ALTINOVA_HUB.x,
        ALTINOVA_HUB.y,
        picked.targetX,
        picked.targetY,
        stepEndMinutes,
        bridge.weather
      );
      party.lastOutcomeNote = `${picked.title} görevi için yola çıktı.`;

      pushGuildLog(
        guild,
        'dispatch',
        stepEndMinutes,
        `${party.name} göreve çıktı`,
        `${picked.title} (${picked.locationLabel}) · Ödül: ${formatMoneyCompact(picked.rewardCopper)}.`,
        party.rank
      );
    }
    guild.nextAssignmentCheckAt = stepEndMinutes + 3 * 60;
  }

  // 5. City Guard Garrison Doctrine: Stay inside Altınova unless a TRUE major regional crisis arises
  if (stepEndMinutes >= guild.nextGarrisonCheckAt) {
    const largeNotoriousCamps = bridge.goblinCamps.filter(
      (c) => c.population >= 25 && c.notoriety >= 42
    );
    const immediateAltinovaThreat = bridge.goblinCamps.filter(
      (c) => c.nearestCityId === 'altinova' && c.nearestCityDistKm <= 21 && c.population >= 24
    );
    const seniorPartiesUnavailable = guild.parties
      .filter((p) => p.rank === 'B' || p.rank === 'A')
      .every((p) => p.status === 'recovering');

    const majorCrisis =
      largeNotoriousCamps.length >= 3 ||
      (bridge.goblinLairAggression >= 88 && bridge.goblinLairPopulation >= 690 && largeNotoriousCamps.length >= 2) ||
      (immediateAltinovaThreat.length >= 2 && seniorPartiesUnavailable);

    if (majorCrisis && largeNotoriousCamps.length > 0) {
      const target = [...largeNotoriousCamps].sort((a, b) => a.nearestCityDistKm - b.nearestCityDistKm)[0];
      const res = bridge.removeGoblinCamp(target.id, 'Altınova Şehir Muhafızları Acil Müfrezesi');
      if (res) {
        const { camp: removed, rescuedNote } = res;
        guild.garrisonSorties += 1;
        guild.garrisonAlertNote = `Büyük tehlike nedeniyle Altınova Garnizonu acil çıkış yapıp ${removed.name} kampını dağıttı; ardından surlara çekildi.`;
        for (const q of guild.quests) {
          if (q.actualCampId === removed.id && (q.status === 'open' || q.status === 'active')) {
            q.status = 'completed';
            q.completedAtMinutes = stepEndMinutes;
            q.outcomeNote = 'Büyük tehlike üzerine Şehir Muhafızları müdahale etti.';
          }
        }
        pushGuildLog(
          guild,
          'garrison',
          stepEndMinutes,
          `Acil Garnizon Çıkışı: ${removed.name} dağıtıldı`,
          `Çoklu büyük sürü tehdidi nedeniyle Lord Aldric şehir askerlerinden seçkin bir müfrezeyi geçici olarak dışarı çıkardı.${rescuedNote}`
        );
        bridge.pushEvent(
          'civic',
          stepEndMinutes,
          `Büyük tehlike: Altınova Şehir Muhafızları ${removed.name} kampını dağıttı`,
          `Eşzamanlı büyük goblin tehdidi büyüyünce şehir askerleri istisnai çıkış yapıp (${removed.col}, ${removed.row}) kampını yok etti ve surlara döndü.${rescuedNote}`,
          'altinova'
        );
      }
    } else {
      guild.garrisonAlertNote =
        '750 Şehir Muhafızı şehir surlarını koruyor; büyük tehlike olmadıkça dış görevlere lonca maceracıları çıkıyor.';
    }
    guild.nextGarrisonCheckAt = stepEndMinutes + 36 * 60;
  }
}
