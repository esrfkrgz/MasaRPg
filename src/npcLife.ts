import type { SettlementId, SettlementSimState, WorldEconomyState, WorldEventKind } from './economySimulation';
import type { GameCalendarState } from './gameTime';
import { LEADER_FAMILIES, findLeaderPerson, type Disposition, type RelationKind } from './leaderFamilies';
import { hexDistanceKm } from './mapGrid';
import { RESIDENTS } from './residents';
import { WALLED_CITIES, type LandmarkId } from './worldData';
import {
  addRel,
  advanceCourtship,
  bestFriend,
  ensureSocial,
  getRel,
  pickRival,
  pickSweetheart,
  npcDies,
  stepNpcSocial,
  type SocialContext,
} from './npcSocial';
import { stepLeverage } from './leverage';
import { isAway } from './npcPresence';
import { createNotableNpcState, ensureNotables, notableProfiles, stepNotables } from './notables';
import { ALL_CONCERNS, getSettlementContent, goalQuestsOf, goalReachedText, lifeFor, namesFor, npcTuning } from './settlements';
import {
  HUMAN_FEMALE_NAMES,
  HUMAN_MALE_NAMES,
  clamp,
  pick,
  type ConcernDef,
  type QuestTemplate,
  type Race,
  type SettlementScale,
  type VarsEnv,
  type WorldView,
} from './settlements/types';

/**
 * Kişilerin iç hayatı: dertler, hedefler ve görevler.
 *
 *   dünya durumu / rastgele hayat olayı / kişinin hedefi
 *        → dert (concern)
 *        → kişi önce kendi çözmeye çalışır (mizacına ve kesesine göre)
 *        → çözemezse görev (iş teklifi) çıkar: yüz yüze ya da lonca panosuna
 *        → süresi dolarsa dünya kendi yürür: ruh hali, kese, hedef ve bazen olay
 *
 * Görevler elle yazılmaz; şablonlar kişinin derdine, yakınlarına ve dünyanın durumuna göre
 * doldurulur. Oyuncu karakteri henüz olmadığı için görevler şimdilik ya kişinin kendisi
 * tarafından çözülür ya da süresi dolar. Hesaplar günde bir kez (08:00) yapılır.
 */

// ---------------------------------------------------------------------------
// Tipler
// ---------------------------------------------------------------------------

export type QuestKind =
  | 'getir'
  | 'bul'
  | 'araştır'
  | 'koru'
  | 'ulak'
  | 'ikna'
  | 'arabulucu'
  | 'tahsil'
  | 'aile'
  | 'av'
  | 'karanlık';

export const QUEST_KIND_LABEL: Record<QuestKind, string> = {
  getir: 'Getir',
  bul: 'Bul',
  araştır: 'Araştır',
  koru: 'Koruma',
  ulak: 'Ulak',
  ikna: 'İkna',
  arabulucu: 'Arabuluculuk',
  tahsil: 'Tahsilat',
  aile: 'Aile işi',
  av: 'Av',
  karanlık: 'Karanlık iş',
};

export type QuestStatus = 'açık' | 'süresi doldu' | 'geri çekildi' | 'oyuncuda' | 'tamamlandı' | 'başarısız';

export interface NpcQuest {
  id: number;
  giverId: string;
  giverName: string;
  settlementId: SettlementId;
  landmarkId: LandmarkId;
  concernKey: string;
  kind: QuestKind;
  title: string;
  text: string;
  rewardGold: number;
  rewardNote?: string;
  postedAt: number;
  expiresAt: number;
  status: QuestStatus;
  where: 'yüz yüze' | 'pano';
  dark: boolean;
  /** Kişi bu işi ancak oyuncuya bu kadar güveniyorsa açar (-100..100). */
  minTrust: number;
  /** Oyuncu üstlendiyse: ne zaman, ne kadar ilerledi, kaç adım gerekiyor */
  takenAt?: number;
  progress?: number;
  need?: number;
  /** Ulak işi: teslim yeri (başka yerleşimin kimliği, 'disari' ya da 'burada') */
  dest?: string;
  /** Oyuncu bu işte kaç kez başarısız oldu, ustaca bir hamle yaptı mı (teslimdeki tepki) */
  slips?: number;
  shone?: boolean;
}

export interface ActiveConcern {
  key: string;
  since: number;
  severity: number;
  questId?: number;
  /** Şablonu dolduran ayrıntılar (yakının adı, kayıp eşya ...) */
  vars: Record<string, string>;
}

export type KinRelation = 'karısı' | 'kocası' | 'oğlu' | 'kızı' | 'annesi' | 'babası' | 'kardeşi' | 'çırağı';

export interface Kinfolk {
  rel: KinRelation;
  name: string;
  alive: boolean;
  /** Yakın aynı zamanda sahnedeki bir kişiyse onun id'si (ölümü kendi hayatında belirlenir) */
  npcId?: string;
  /** Simülasyon sırasında doğduysa doğum anı (oyun dakikası) */
  bornAt?: number;
}

export interface NpcMemory {
  at: number;
  text: string;
  /** 1 sıradan, 2 önemli, 3 hayatını değiştiren (düğün, ölüm, ihanet) */
  importance?: number;
  /** Herkesin bildiği bir şey mi? Ekranda yalnızca bunlar görünür. */
  public?: boolean;
}

export interface NpcState {
  id: string;
  /** 0..100: yoksul → zengin */
  wealth: number;
  /** 0..100: çok öfkeli/üzgün → keyfi yerinde */
  mood: number;
  /** 0..100 */
  health: number;
  /** Ana hedefe doğru ilerleme 0..100 */
  goal: number;
  /** Oyuncuya güven (-100..100). Oyuncu karakteri gelince kullanılacak. */
  trust: number;
  /** Kişinin yakınları: bir kez üretilir, ölenler hatırlanır. */
  kin: Kinfolk[];
  /** Son verdiği görevlerin başlığı ve zamanı (tekrarı azaltmak için) */
  recentTitles: { title: string; at: number }[];
  concerns: ActiveConcern[];
  cooldownUntil: Record<string, number>;
  memory: NpcMemory[];
  stats: { concerns: number; selfSolved: number; quests: number; expired: number; goalsReached: number };
}

/** Kişinin sabit kimliği: sakin ya da lider aile üyesi. */
export interface NpcProfile {
  id: string;
  name: string;
  /** Unvansız ilk ad: "Haldor", "Corin" (eş, nişanlı adı olarak kullanılır) */
  given: string;
  /** Metinlerde kullanılan kısa hitap: "Usta Haldor", "Leydi Elise" */
  short: string;
  settlementId: SettlementId;
  landmarkId: LandmarkId;
  age: number;
  female: boolean;
  traits: string[];
  disposition: Disposition;
  goalText: string;
  /** Başlangıç kesesi */
  baseWealth: number;
  /** Hangi ortak dertleri yaşayabileceğini seçen etiketler (#aile, #usta ...) */
  tags: string[];
  race: Race;
  /** Yönetici ailenin üyesi mi (rakip aileler hariç) */
  ruling: boolean;
}

// ---------------------------------------------------------------------------
// Kişi kayıtları
// ---------------------------------------------------------------------------

function firstName(full: string): string {
  return full.split(' ')[0];
}

let PROFILES_CACHE: NpcProfile[] | null = null;
/** Simülasyonda doğup yetişkin olan kartlı kişiler (notables.ts); `syncNotableProfiles` günceller */
let DYNAMIC_PROFILES: NpcProfile[] = [];
let DYNAMIC_KEY = '';
let ALL_CACHE: NpcProfile[] | null = null;

/** Yetişkin olmuş kartlı gençleri kişi listesine katar (liste değiştiyse önbelleği yeniler). */
export function syncNotableProfiles(state: WorldEconomyState) {
  const list = notableProfiles(state);
  const key = list.map((p) => p.id).join(',');
  if (key === DYNAMIC_KEY) {
    // Aynı kişiler: yalnızca alanları tazele (meslek, etiketler)
    for (const p of list) {
      const old = DYNAMIC_PROFILES.find((x) => x.id === p.id);
      if (old) Object.assign(old, p);
    }
    return;
  }
  DYNAMIC_PROFILES = list;
  DYNAMIC_KEY = key;
  ALL_CACHE = null;
  if (state.npcs) {
    for (const p of list) {
      if (state.npcs[p.id]) continue;
      const n = state.notables?.list.find((x) => x.id === p.id);
      if (n) state.npcs[p.id] = createNotableNpcState(state, n);
    }
  }
}

/**
 * Lider aile üyeleri ve sakinler, yerleşim paketlerindeki ayarlarla (mekân, kese, cinsiyet,
 * hitap, etiketler) birleşerek kişi profillerine dönüşür.
 */
export function getNpcProfiles(): NpcProfile[] {
  if (ALL_CACHE) return ALL_CACHE;
  ALL_CACHE = DYNAMIC_PROFILES.length > 0 ? [...baseProfiles(), ...DYNAMIC_PROFILES] : baseProfiles();
  return ALL_CACHE;
}

function baseProfiles(): NpcProfile[] {
  if (PROFILES_CACHE) return PROFILES_CACHE;
  const list: NpcProfile[] = [];
  for (const f of LEADER_FAMILIES) {
    const content = getSettlementContent(f.settlementId);
    if (!content) continue;
    const city = WALLED_CITIES.find((c) => c.id === f.settlementId);
    const seatLandmark = (city?.landmarks.find((l) => l.name === f.seat)?.id ?? 'overview') as LandmarkId;
    for (const m of f.members) {
      const t = npcTuning(m.id);
      list.push({
        id: m.id,
        name: m.name,
        given: t.given ?? firstName(m.name),
        short: t.short ?? `${m.title.split(' · ')[0]} ${firstName(m.name)}`,
        settlementId: f.settlementId,
        landmarkId: t.landmark ?? seatLandmark,
        age: m.age,
        female: Boolean(t.female),
        traits: m.traits,
        disposition: m.disposition,
        goalText: m.goal,
        baseWealth: t.wealth ?? 60,
        tags: t.tags ?? [],
        race: t.race ?? content.race,
        ruling: m.role !== 'rakip',
      });
    }
  }
  for (const r of RESIDENTS) {
    const content = getSettlementContent(r.settlementId);
    if (!content) continue;
    const t = npcTuning(r.id);
    list.push({
      id: r.id,
      name: r.name,
      given: t.given ?? firstName(r.name),
      short: t.short ?? r.name,
      settlementId: r.settlementId,
      landmarkId: t.landmark ?? r.landmarkId,
      age: r.age,
      female: Boolean(t.female),
      traits: r.traits,
      disposition: r.disposition,
      goalText: r.goal,
      baseWealth: t.wealth ?? 40,
      tags: t.tags ?? [],
      race: t.race ?? content.race,
      ruling: false,
    });
  }
  PROFILES_CACHE = list;
  return list;
}

export function getNpcProfile(id: string): NpcProfile | undefined {
  return getNpcProfiles().find((p) => p.id === id);
}

function contentOf(p: NpcProfile) {
  return getSettlementContent(p.settlementId)!;
}

// ---------------------------------------------------------------------------
// Dünyaya bakış
// ---------------------------------------------------------------------------

function foodPrice(s: SettlementSimState): number {
  const p = s.priceIndex;
  if (!p) return 1;
  return p.tahil * 0.65 + p.et * 0.35;
}

function buildView(state: WorldEconomyState, id: SettlementId, now: number, cal: GameCalendarState): WorldView {
  const s = state.settlements[id];
  const city = WALLED_CITIES.find((c) => c.id === id);
  const home = city?.hexes[Math.floor((city.hexes.length - 1) / 2)];
  let raidCampsNear = 0;
  let sneakCampsNear = 0;
  let hungryWolvesNear = 0;
  if (home) {
    for (const c of state.goblinCamps) {
      if (hexDistanceKm(home, { col: c.col, row: c.row }) > 30) continue;
      if ((c.stage ?? 'raid') === 'raid') raidCampsNear++;
      else sneakCampsNear++;
    }
    for (const g of state.wildlifeGroups ?? []) {
      if (g.kind !== 'wolf_pack' || g.hunger < 55) continue;
      if (hexDistanceKm(home, { col: g.col, row: g.row }) <= 25) hungryWolvesNear++;
    }
  }
  return {
    state,
    s,
    id,
    now,
    cal,
    food: foodPrice(s),
    unrest: s.unrest ?? 0,
    crises: new Set((s.crises ?? []).map((c) => c.kind)),
    raidCampsNear,
    sneakCampsNear,
    hungryWolvesNear,
    herbFill: s.medicinalHerbCapacity > 0 ? s.medicinalHerbStock / s.medicinalHerbCapacity : 1,
    badHarvest: state.harvest?.quality === 'zayif' || state.harvest?.quality === 'kuraklik',
    gameAbundance: state.gameAbundance ?? 1,
    hunterPressure: state.hunterPressure ?? 30,
    plagueAnywhere: Object.values(state.settlements).some((x) => (x.crises ?? []).some((c) => c.kind === 'plague')),
    riverFish: state.nature?.fish.irmak ?? 1,
    lakeFish: state.nature?.fish.gol ?? 1,
    legends: (state.nature?.legends ?? []).filter((l) => l.status === 'yaşıyor').map((l) => l.name),
    wildfire: Boolean(state.nature?.wildfire),
    foodAt: (other) => foodPrice(state.settlements[other]),
  };
}

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

const DAY = 24 * 60;

/** Bütün kişilerin yakınlarında kullanılan adlar; aynı ad iki farklı ailede çıkmasın. */
const USED_KIN_NAMES = new Set<string>();

/** Kişinin yerleşimindeki ad havuzundan henüz kullanılmamış bir ad (havuz biterse tekrar eder). */
export function freshNameFor(p: NpcProfile, female: boolean, rand: () => number): string {
  const names = namesFor(p);
  const pool = female ? names.female : names.male;
  for (let i = 0; i < 12; i++) {
    const n = pick(pool, rand);
    if (!USED_KIN_NAMES.has(n)) {
      USED_KIN_NAMES.add(n);
      return n;
    }
  }
  return pick(pool, rand);
}

/** İnsan ad havuzundan bir ad (eski çağrılar için). */
export function freshName(female: boolean, rand: () => number): string {
  const pool = female ? HUMAN_FEMALE_NAMES : HUMAN_MALE_NAMES;
  for (let i = 0; i < 12; i++) {
    const n = pick(pool, rand);
    if (!USED_KIN_NAMES.has(n)) {
      USED_KIN_NAMES.add(n);
      return n;
    }
  }
  return pick(pool, rand);
}

const KIN_OF_RELATION: Partial<Record<RelationKind, (female: boolean) => KinRelation>> = {
  eş: (f) => (f ? 'karısı' : 'kocası'),
  evlat: (f) => (f ? 'kızı' : 'oğlu'),
  ebeveyn: (f) => (f ? 'annesi' : 'babası'),
  kardeş: () => 'kardeşi',
};

/**
 * Kişinin yakınları. Lider aile üyelerinin eşi, çocukları ve ana-babası ailenin kendisidir
 * (sahnedeki kişiler); yalnızca eksik kalan yerler sahne dışı yakınlarla doldurulur.
 * Yaş eşikleri ırkın yaşam ölçeğiyle büyür: elf için yetişkinlik yüzlerce yıl sürer.
 */
function makeKin(p: NpcProfile, rand: () => number): Kinfolk[] {
  const kin: Kinfolk[] = [];
  const life = lifeFor(p);
  const k = life.ageScale;
  const name = (female: boolean) => freshNameFor(p, female, rand);
  if (p.tags.includes('#yetim')) return kin;

  const fam = findLeaderPerson(p.id);
  let hasSpouse = false;
  let hasParent = false;
  if (fam) {
    for (const r of fam.person.relations) {
      const toKin = KIN_OF_RELATION[r.kind];
      const other = getNpcProfiles().find((o) => o.id === r.to);
      if (!toKin || !other) continue;
      // Ailenin dışındaki "kardeş" ya da "eş" ilişkileri (rakip ailesi) yakın sayılmaz
      if (other.settlementId !== p.settlementId) continue;
      kin.push({ rel: toKin(other.female), name: other.given, alive: true, npcId: other.id });
      if (r.kind === 'eş') hasSpouse = true;
      if (r.kind === 'ebeveyn') hasParent = true;
    }
    // Ailenin büyükleri ve kardeşleri sahne dışında da yaşayabilir
    if (!hasParent && p.age < 50 * k && rand() < 0.5) {
      const mom = rand() < 0.55;
      kin.push({ rel: mom ? 'annesi' : 'babası', name: name(mom), alive: true });
    }
    if (rand() < 0.35) kin.push({ rel: 'kardeşi', name: name(rand() < 0.5), alive: true });
    if (p.tags.includes('#usta')) kin.push({ rel: 'çırağı', name: name(rand() < 0.3), alive: true });
    return kin;
  }

  if (!hasSpouse && p.age >= 24 * k && rand() < 0.65) kin.push({ rel: p.female ? 'kocası' : 'karısı', name: name(!p.female), alive: true });
  if (p.age >= 28 * k) {
    const kids = Math.floor(rand() * Math.min(3, life.maxKids));
    for (let i = 0; i < kids; i++) {
      const girl = rand() < 0.5;
      kin.push({ rel: girl ? 'kızı' : 'oğlu', name: name(girl), alive: true });
    }
  }
  if (p.age < 55 * k && rand() < 0.6) {
    const mom = rand() < 0.55;
    kin.push({ rel: mom ? 'annesi' : 'babası', name: name(mom), alive: true });
  }
  if (rand() < 0.45) kin.push({ rel: 'kardeşi', name: name(rand() < 0.5), alive: true });
  if (p.tags.includes('#usta')) kin.push({ rel: 'çırağı', name: name(rand() < 0.3), alive: true });
  return kin;
}

/** Kişi bu derdi yaşayabilir mi? `who` listesi id, `#etiket` ya da `*` (herkes) içerir. */
function canHave(def: ConcernDef, p: NpcProfile): boolean {
  for (const w of def.who) {
    if (w === '*' || w === p.id) return true;
    if (w.startsWith('#') && p.tags.includes(w)) return true;
  }
  return false;
}

const CONCERN_BY_KEY = new Map(ALL_CONCERNS.map((c) => [c.key, c]));

const SCALE_ACTIVITY: Record<SettlementScale, number> = { şehir: 1, kasaba: 0.8, köy: 0.5 };

// ---------------------------------------------------------------------------
// Durum oluşturma
// ---------------------------------------------------------------------------

function createNpcState(p: NpcProfile, rand: () => number): NpcState {
  return {
    id: p.id,
    wealth: p.baseWealth,
    mood: 62 + Math.round(rand() * 14),
    health: 85 + Math.round(rand() * 15),
    goal: Math.round(rand() * 30),
    trust: 0,
    kin: makeKin(p, rand),
    recentTitles: [],
    concerns: [],
    cooldownUntil: {},
    memory: [],
    stats: { concerns: 0, selfSolved: 0, quests: 0, expired: 0, goalsReached: 0 },
  };
}

export function ensureNpcStates(state: WorldEconomyState, rand: () => number) {
  if (!state.npcs) state.npcs = {};
  if (!state.npcQuests) state.npcQuests = [];
  if (state.nextNpcQuestId === undefined) state.nextNpcQuestId = 1;
  for (const p of getNpcProfiles()) {
    if (!state.npcs[p.id]) state.npcs[p.id] = createNpcState(p, rand);
    const n = state.npcs[p.id];
    if (!n.kin) n.kin = makeKin(p, rand);
    for (const k of n.kin) USED_KIN_NAMES.add(k.name);
    if (!n.recentTitles) n.recentTitles = [];
  }
}

// ---------------------------------------------------------------------------
// Adım
// ---------------------------------------------------------------------------

export interface NpcLifeContext {
  rand: () => number;
  push: (kind: WorldEventKind, title: string, detail: string, settlementId: SettlementId) => void;
}

function fill(text: string, p: NpcProfile, vars: Record<string, string>): string {
  let out = text.replace(/\{kisi\}/g, p.short);
  for (const [k, v] of Object.entries(vars)) out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
  // Yerleşimin kendi sözcükleri: {divanTo}, {healer}, {marketAt} ...
  for (const [k, v] of Object.entries(contentOf(p).words)) out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
  // Cümle başındaki küçük harfi büyüt ("oğlu Edda" → "Oğlu Edda")
  return out.charAt(0).toLocaleUpperCase('tr-TR') + out.slice(1);
}

function remember(n: NpcState, at: number, text: string, importance = 1, isPublic = false) {
  n.memory.unshift({ at, text, importance, public: isPublic });
  // 16 anıdan fazlası olursa en eski önemsiz anı unutulur; hayat değiştiren anılar kalır
  while (n.memory.length > 16) {
    let drop = -1;
    for (let i = n.memory.length - 1; i >= 0; i--) {
      if ((n.memory[i].importance ?? 1) < 3) {
        drop = i;
        break;
      }
    }
    n.memory.splice(drop >= 0 ? drop : n.memory.length - 1, 1);
  }
}

export { remember as rememberNpc };

/** Mizaç, derdi kendi çözme şansını değiştirir. */
function resourcefulness(p: NpcProfile, n: NpcState): number {
  let f = 0.6 + n.wealth / 100;
  if (p.traits.some((t) => ['kurnaz', 'hesapçı', 'uyanık', 'zeki', 'kurnaz köylü'].includes(t))) f += 0.3;
  if (p.traits.some((t) => ['saf', 'hayalperest', 'korkak', 'güvensiz'].includes(t))) f -= 0.2;
  return clamp(f, 0.3, 2);
}

const MAX_OPEN_PER_NPC = 2;

function openQuests(state: WorldEconomyState): NpcQuest[] {
  return (state.npcQuests ?? []).filter((q) => q.status === 'açık');
}

function closeQuest(state: WorldEconomyState, id: number | undefined, status: QuestStatus) {
  if (id === undefined) return;
  const q = state.npcQuests?.find((x) => x.id === id);
  if (q && q.status === 'açık') q.status = status;
}

/**
 * İşin oyuncuya ödediği para (bakır). `rewardGold` kişinin işe biçtiği değerdir; oyuncuya
 * bakır ölçeğinde ödenir: değer × 5 bakır, en çok 10 altın (gündelik iş günde ~5 gümüş).
 */
export function questRewardCopper(q: { rewardGold: number }): number {
  return Math.max(0, Math.min(1000, Math.round(q.rewardGold * 5)));
}

function postQuest(
  state: WorldEconomyState,
  p: NpcProfile,
  n: NpcState,
  c: ActiveConcern,
  t: QuestTemplate,
  now: number,
  rand: () => number
): NpcQuest {
  const gold = Math.round(t.gold[0] + (t.gold[1] - t.gold[0]) * rand());
  // Zengin kişiler biraz daha cömert, yoksullar daha az öder
  const scaled = Math.round(gold * (0.7 + n.wealth / 160));
  const q: NpcQuest = {
    id: state.nextNpcQuestId!++,
    giverId: p.id,
    giverName: p.short,
    settlementId: p.settlementId,
    landmarkId: p.landmarkId,
    concernKey: c.key,
    kind: t.kind,
    title: fill(t.title, p, c.vars),
    text: fill(t.text, p, c.vars),
    rewardGold: scaled,
    rewardNote: t.rewardNote,
    postedAt: now,
    expiresAt: now + t.days * DAY,
    status: 'açık',
    where: t.where ?? 'yüz yüze',
    dark: Boolean(t.dark),
    minTrust: t.minTrust ?? 0,
  };
  state.npcQuests!.unshift(q);
  c.questId = q.id;
  n.stats.quests++;
  return q;
}

/** Hikâye zincirlerinin (storyChains.ts) iş teklifi açması için. */
export type StoryQuestTemplate = QuestTemplate;

export function postStoryQuest(
  state: WorldEconomyState,
  giverId: string,
  t: StoryQuestTemplate,
  concernKey: string,
  now: number,
  rand: () => number
): NpcQuest | null {
  const p = getNpcProfile(giverId);
  const n = state.npcs?.[giverId];
  if (!p || !n || isAway(state, giverId)) return null;
  const c: ActiveConcern = { key: concernKey, since: now, severity: 1, vars: {} };
  return postQuest(state, p, n, c, t, now, rand);
}

function templatesFor(def: ConcernDef, p: NpcProfile): QuestTemplate[] {
  const list = def.source === 'hedef' ? goalQuestsOf(p.id) : def.quests;
  // İyi kişiler karanlık iş vermez
  return p.disposition === 'iyi' ? list.filter((t) => !t.dark) : list;
}

export function stepNpcLife(state: WorldEconomyState, now: number, cal: GameCalendarState, ctx: NpcLifeContext) {
  if (cal.hour !== 8) return;
  ensureNotables(state);
  syncNotableProfiles(state);
  ensureNpcStates(state, ctx.rand);
  ensureSocial(state, cal.year);
  const socialCtx: SocialContext = {
    rand: ctx.rand,
    push: ctx.push,
    remember,
    profiles: getNpcProfiles(),
    newName: (p, female) => freshNameFor(p, female, ctx.rand),
    content: (id) => getSettlementContent(id)!,
  };
  const varsEnv: VarsEnv = {
    state,
    year: cal.year,
    profiles: getNpcProfiles(),
    rival: (p) => pickRival(state, p, getNpcProfiles(), ctx.rand),
    sweetheart: (p) => pickSweetheart(state, p, getNpcProfiles(), cal.year, ctx.rand),
    freshName: (p, female) => freshNameFor(p, female, ctx.rand),
  };
  const views = new Map<SettlementId, WorldView>();
  const view = (id: SettlementId) => {
    let v = views.get(id);
    if (!v) {
      v = buildView(state, id, now, cal);
      views.set(id, v);
    }
    return v;
  };

  // 1. Süresi dolan görevler
  for (const q of openQuests(state)) {
    if (q.expiresAt > now) continue;
    q.status = 'süresi doldu';
    const n = state.npcs![q.giverId];
    const p = getNpcProfile(q.giverId);
    const def = CONCERN_BY_KEY.get(q.concernKey);
    if (!n || !p || !def) continue;
    const ci = n.concerns.findIndex((c) => c.questId === q.id);
    const c = ci >= 0 ? n.concerns[ci] : undefined;
    if (ci >= 0) n.concerns.splice(ci, 1);
    n.cooldownUntil[def.key] = now + def.cooldownDays * DAY;
    n.stats.expired++;
    const e = def.onExpire;
    n.mood = clamp(n.mood + e.mood, 0, 100);
    if (e.wealth) n.wealth = clamp(n.wealth + e.wealth, 0, 100);
    if (e.goal) n.goal = clamp(n.goal + e.goal, 0, 100);
    if (e.health) n.health = clamp(n.health + e.health, 0, 100);
    if (def.resolveExpire && c) {
      const r = def.resolveExpire(p, n, c, ctx.rand);
      const note = fill(r.note, p, c.vars);
      if (r.mood) n.mood = clamp(n.mood + r.mood, 0, 100);
      remember(n, now, note, r.event ? 3 : 2, true);
      if (r.event) ctx.push('npc', p.short, note, p.settlementId);
    } else if (e.note) {
      const note = fill(e.note, p, c?.vars ?? {});
      remember(n, now, note, 2, true);
      // Yalnızca ağır sonuçlar dünyaya yansır; aynı yerleşimde aynı dert için 45 günde bir
      const alertKey = `npc-exp:${p.settlementId}:${def.key}`;
      if ((e.mood <= -10 || (e.health ?? 0) <= -6) && now - (state.lastAlertAt[alertKey] ?? -Infinity) > 45 * DAY) {
        state.lastAlertAt[alertKey] = now;
        ctx.push('npc', `${p.short}: ${q.title}`, note, p.settlementId);
      }
    }
    // Gerçek bir kişiyle ilgili dert çözülmeden kaldıysa araları bozulur
    const target = c?.vars.hedefId;
    if (target && def.key !== 'gizli_mektup') {
      addRel(state, p.id, target, -12);
      const tn = state.npcs![target];
      if (tn) remember(tn, now, `${p.short} ile arası açıldı (${q.title.toLocaleLowerCase('tr-TR')}).`, 2, true);
      if (def.key === 'kavga' && ctx.rand() < 0.3) {
        ctx.push('npc', `${p.short} ile ${c!.vars.ad} divanda`, `${p.short} ile ${c!.vars.ad} arasındaki kavga büyüdü; iş ${contentOf(p).words.divanTo} kadar gitti.`, p.settlementId);
      }
    }
  }

  // 2. Her kişi
  const openCount = new Map<SettlementId, number>();
  for (const q of openQuests(state)) openCount.set(q.settlementId, (openCount.get(q.settlementId) ?? 0) + 1);

  for (const p of getNpcProfiles()) {
    const n = state.npcs![p.id];
    if (isAway(state, p.id)) continue;
    const w = view(p.settlementId);

    // 2a. Ruh hali, kese ve sağlık yavaşça dengeye döner
    const moodTarget = clamp(
      66 - w.unrest * 0.35 - n.concerns.length * 7 - (n.wealth < 15 && w.food > 1.3 ? 10 : 0),
      10,
      90
    );
    n.mood = clamp(n.mood + (moodTarget - n.mood) * 0.06, 0, 100);
    n.wealth = clamp(n.wealth + (p.baseWealth - n.wealth) * 0.01 - (w.food > 1.6 && p.baseWealth < 40 ? 0.15 : 0), 0, 100);
    n.health = clamp(n.health + (n.health < 90 ? 0.4 : 0) - (w.crises.has('plague') ? 0.3 : 0), 0, 100);

    // 2b. Hedef: kendi çabasıyla yavaşça ilerler; kötüler krizde hızlanır
    let pace = 0.035 + (n.mood - 50) / 2400;
    if (p.disposition === 'kötü' && (w.food > 1.4 || w.unrest > 40)) pace += 0.1;
    n.goal = clamp(n.goal + Math.max(0, pace) * (0.5 + ctx.rand()), 0, 100);
    if (n.goal >= 100 && n.stats.goalsReached === 0) {
      n.goal = 100;
      n.stats.goalsReached++;
      n.mood = clamp(n.mood + 15, 0, 100);
      const text = goalReachedText(p.id);
      remember(n, now, `Hedefine bir adım daha yaklaştı: ${p.goalText}`);
      if (text) ctx.push('npc', `${p.short} muradına erdi`, text, p.settlementId);
    }

    // 2c. Mevcut dertler: geçersizleşen, kendi çözülen, göreve dönen
    for (let i = n.concerns.length - 1; i >= 0; i--) {
      const c = n.concerns[i];
      const def = CONCERN_BY_KEY.get(c.key);
      if (!def) {
        n.concerns.splice(i, 1);
        continue;
      }
      if (def.stillValid && !def.stillValid(w, p, n)) {
        n.concerns.splice(i, 1);
        closeQuest(state, c.questId, 'geri çekildi');
        n.cooldownUntil[def.key] = now + def.cooldownDays * 0.5 * DAY;
        n.mood = clamp(n.mood + 4, 0, 100);
        continue;
      }
      let solveChance = def.selfSolve * resourcefulness(p, n) * (c.questId ? 0.6 : 1);
      // Dertte dost yardıma koşar
      const friend = def.source !== 'hedef' ? bestFriend(state, p, getNpcProfiles()) : null;
      const helped = friend !== null && ctx.rand() < 0.5;
      if (helped) solveChance *= 1.6;
      if (ctx.rand() < solveChance) {
        if (helped && friend) {
          const fp = getNpcProfile(friend.id);
          addRel(state, p.id, friend.id, friend.value < 80 ? 4 : 1);
          remember(n, now, `Zor gününde ${fp?.short ?? 'bir dostu'} yardım etti.`, 1, false);
          const fn = state.npcs![friend.id];
          if (fn) remember(fn, now, `${p.short} için elinden geleni yaptı.`, 1, false);
        }
        const target = c.vars.hedefId;
        if (target && def.key === 'kavga') {
          addRel(state, p.id, target, 6);
          remember(n, now, `${c.vars.ad} ile barıştı.`, 1, true);
        }
        if (target && def.key === 'alacak') {
          const tn = state.npcs![target];
          if (tn) {
            tn.wealth = clamp(tn.wealth - 8, 0, 100);
            remember(tn, now, `${p.short} borcunu zorla tahsil ettirdi.`, 2, true);
          }
          addRel(state, p.id, target, -6);
        }
        if (def.key === 'gizli_mektup') {
          advanceCourtship(state, p, { id: target, name: c.vars.ad }, now, socialCtx);
        }
        n.concerns.splice(i, 1);
        closeQuest(state, c.questId, 'geri çekildi');
        n.cooldownUntil[def.key] = now + def.cooldownDays * DAY;
        n.stats.selfSolved++;
        n.mood = clamp(n.mood + 6, 0, 100);
        if (def.source === 'hedef') n.goal = clamp(n.goal + 4, 0, 100);
        if (def.key !== 'hedef') n.wealth = clamp(n.wealth - 2, 0, 100);
        if (def.solvedNote) {
          const note = fill(def.solvedNote, p, c.vars);
          remember(n, now, note);
          if (ctx.rand() < 0.35) ctx.push('npc', `${p.short}`, note, p.settlementId);
        }
        continue;
      }
      // Görev aç
      const daysOld = (now - c.since) / DAY;
      const openForNpc = openQuests(state).filter((q) => q.giverId === p.id).length;
      const openHere = openCount.get(p.settlementId) ?? 0;
      if (
        c.questId === undefined &&
        daysOld >= def.questDelay &&
        openForNpc < MAX_OPEN_PER_NPC &&
        openHere < contentOf(p).maxOpenQuests
      ) {
        const options = templatesFor(def, p);
        if (options.length === 0) {
          n.concerns.splice(i, 1);
          continue;
        }
        // Yakın zamanda verdiği işi tekrar vermemeye çalışır
        n.recentTitles = n.recentTitles.filter((r) => now - r.at < 150 * DAY);
        const fresh = options.filter((t) => !n.recentTitles.some((r) => r.title === t.title));
        if (fresh.length === 0 && ctx.rand() < 0.6) {
          // Aynı derdi yeniden anlatmak yerine kendi başının çaresine bakar
          n.concerns.splice(i, 1);
          n.cooldownUntil[def.key] = now + def.cooldownDays * DAY;
          continue;
        }
        const t = pick(fresh.length > 0 ? fresh : options, ctx.rand);
        n.recentTitles.push({ title: t.title, at: now });
        postQuest(state, p, n, c, t, now, ctx.rand);
        openCount.set(p.settlementId, openHere + 1);
      }
    }

    // 2d. Yeni dertler
    if (n.concerns.length >= 3) continue;
    for (const def of ALL_CONCERNS) {
      if (!canHave(def, p)) continue;
      if ((n.cooldownUntil[def.key] ?? 0) > now) continue;
      if (n.concerns.some((c) => c.key === def.key)) continue;
      if (def.source === 'hedef' && templatesFor(def, p).length === 0) continue;
      const v = def.trigger(w, p, n);
      if (v <= 0) continue;
      // Küçük yerleşimlerde hayat daha sakin akar: köyde daha az dert, daha az iş teklifi
      const chance = (def.source === 'dünya' ? v * 0.35 : v) * SCALE_ACTIVITY[contentOf(p).scale];
      if (ctx.rand() >= chance) continue;
      const vars = def.vars ? def.vars(p, n, ctx.rand, varsEnv) : {};
      if (vars === null) continue;
      const c: ActiveConcern = {
        key: def.key,
        since: now,
        severity: def.source === 'dünya' ? v : 0.5,
        vars,
      };
      n.concerns.push(c);
      n.stats.concerns++;
      if (n.concerns.length >= 3) break;
    }
  }

  // 3. İlişkiler ve hayat olayları (düğün, doğum, yaşlılık, dostlaşma)
  stepNpcSocial(state, now, cal, socialCtx);
  // Darda kalanlar: yardım, adil borç, ağır borç, sus payı
  stepLeverage(state, now, socialCtx, (a, b, d) => {
    if (d) addRel(state, a, b, d);
    return getRel(state, a, b);
  });

  // 3b. Kartlı çocuklar büyür; yetişkin olanlar kişi listesine katılır
  stepNotables(state, now, cal, { rand: ctx.rand, push: ctx.push, remember });
  syncNotableProfiles(state);

  // 4. Eski kapalı görevleri temizle
  if (state.npcQuests!.length > 120) {
    const open = state.npcQuests!.filter((q) => q.status === 'açık' || q.status === 'oyuncuda');
    const closed = state.npcQuests!.filter((q) => q.status !== 'açık' && q.status !== 'oyuncuda').slice(0, 60);
    state.npcQuests = [...open, ...closed];
  }
}

// ---------------------------------------------------------------------------
// Arayüz için
// ---------------------------------------------------------------------------

export function getOpenQuests(
  state: WorldEconomyState,
  settlementId: SettlementId,
  landmarkId?: LandmarkId
): NpcQuest[] {
  return (state.npcQuests ?? []).filter(
    (q) => q.status === 'açık' && q.settlementId === settlementId && (landmarkId === undefined || q.landmarkId === landmarkId)
  );
}

/**
 * Oyuncu bir işi bitirdi: kişinin derdi çözülür (kendi çözmüş gibi, ama daha mutlu), kişi bunu
 * hatırlar ve herkes duyar. Dönen not anlatıcıya gider.
 */
export function resolveQuestByPlayer(state: WorldEconomyState, q: NpcQuest, now: number, rand: () => number, playerLabel: string): string {
  q.status = 'tamamlandı';
  const n = state.npcs?.[q.giverId];
  const p = getNpcProfile(q.giverId);
  if (!n || !p) return '';
  const ci = n.concerns.findIndex((c) => c.questId === q.id);
  const c = ci >= 0 ? n.concerns[ci] : undefined;
  const def = c ? CONCERN_BY_KEY.get(c.key) : undefined;
  if (ci >= 0) n.concerns.splice(ci, 1);
  if (def) n.cooldownUntil[def.key] = now + def.cooldownDays * DAY;
  n.mood = clamp(n.mood + 12, 0, 100);
  if (def?.source === 'hedef') n.goal = clamp(n.goal + 8, 0, 100);
  const target = c?.vars.hedefId;
  if (c && target && def?.key === 'kavga') addRel(state, p.id, target, 8);
  if (c && target && def?.key === 'alacak') {
    const tn = state.npcs![target];
    if (tn) {
      tn.wealth = clamp(tn.wealth - 8, 0, 100);
      remember(tn, now, `${p.short} borcunu bir yabancı aracılığıyla tahsil ettirdi.`, 2, true);
    }
    addRel(state, p.id, target, -6);
  }
  if (c && target && def?.key === 'gizli_mektup') {
    advanceCourtship(state, p, { id: target, name: c.vars.ad }, now, {
      rand,
      push: () => {},
      remember,
      profiles: getNpcProfiles(),
      newName: (pp, female) => freshNameFor(pp, female, rand),
      content: (id) => getSettlementContent(id)!,
    });
  }
  const note = def?.solvedNote && c ? fill(def.solvedNote, p, c.vars) : `${q.title} işi çözüldü.`;
  remember(n, now, `${playerLabel} ona yardım etti; ‘${q.title.charAt(0).toLocaleLowerCase('tr')}${q.title.slice(1)}’ meselesi böylece çözüldü.`, 3, true);
  return note;
}

/** Oyuncu üstlendiği işi bıraktı ya da süresinde bitiremedi: iş yeniden açılmaz, kişi kırılır. */
export function failQuestByPlayer(state: WorldEconomyState, q: NpcQuest, now: number, playerLabel: string, abandoned: boolean) {
  q.status = 'başarısız';
  const n = state.npcs?.[q.giverId];
  if (!n) return;
  const ci = n.concerns.findIndex((c) => c.questId === q.id);
  // Dert sürüyor: kişi yeniden kendi başının çaresine bakar (yeni bir iş açabilir)
  if (ci >= 0) n.concerns[ci].questId = undefined;
  n.mood = clamp(n.mood - 5, 0, 100);
  remember(n, now, abandoned ? `${playerLabel} söz verdiği işi yarıda bıraktı (${q.title}).` : `${playerLabel} üstlendiği işi zamanında bitiremedi (${q.title}).`, 3, true);
}

export function moodLabel(mood: number): { label: string; color: string } {
  if (mood >= 70) return { label: 'Keyfi yerinde', color: 'text-emerald-300' };
  if (mood >= 50) return { label: 'Sakin', color: 'text-slate-300' };
  if (mood >= 32) return { label: 'Dertli', color: 'text-amber-300' };
  return { label: 'Çok sıkıntıda', color: 'text-rose-300' };
}

/**
 * Motor dışından (hikâye yönetmeni) bir sakinin ölümü: köy içi ölümle aynı yolu izler
 * (yas, verdiği açık işlerin geri çekilmesi, flörtlerin bitmesi, dünya olayı).
 */
export function killNpcExternally(
  state: WorldEconomyState,
  id: string,
  now: number,
  cause: string,
  push: SocialContext['push']
): boolean {
  const p = getNpcProfile(id);
  if (!p || state.npcFlags?.[id]?.inactive) return false;
  npcDies(state, p, now, {
    rand: Math.random,
    push,
    remember,
    profiles: getNpcProfiles(),
    newName: (q, female) => freshNameFor(q, female, Math.random),
    content: (sid) => getSettlementContent(sid)!,
  }, cause);
  return true;
}
