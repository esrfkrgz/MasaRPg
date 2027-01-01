import { plain } from './intent';
import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import { KM_PER_PX } from '../mapGrid';
import { getNpcProfile } from '../npcLife';
import { meetPerson, type PlayerKnowledge } from '../playerKnowledge';
import type { Resident } from '../residents';
import { WALLED_CITIES, type LandmarkId } from '../worldData';
import { abilityMod, canCarry, formatMod, ABILITY_LABEL, type AbilityId, type PlayerCharacter } from './character';
import type { Encounter } from './combat';
import {
  AXES,
  COMPANION_SEEDS,
  DEED_IDS,
  DEED_LABEL, DEED_SEEN,
  FEAR_LABEL,
  getSeed,
  type Axis,
  type CompanionSeed,
  type Deed,
  type FearKey,
  type PartyContext,
  type RomanceProfile,
  type SecretSeed,
} from './companions';
import { rollDie } from './dice';
import { isAdultMode } from './adultMode';
import { addMemory, memorableFor, memoryLine, agoText } from './personalMemory';
import { playerNeeds } from '../leverage';
import { adultProfile, FEMBOY_NOTE, makeOffer, offererFemale, offerOff, makeStrangerSpec, POLY_LABEL, type IndecentOffer, type PolyView } from './adultContent';
import { formatMoney } from './items';
import { companionTraits, getMinds, pickWanderer, type WandererArchetype } from './npcMind';
import { decideBetween, type Situation, type Verdict } from './decision';
import { gainOf } from './answer';
import { partyMayChat, readScene, strangerMayStop, type Scene } from './scene';
import { hometownOf, knowEachOther, patrolRelation } from './acquaintance';
import { livesInForest, openingBusy } from './openingQuest';
import { hearPlayer, partsOf, setBeat, storyBeat, storyTold, turnBeat, type Story } from './beats';
import { nextNight, nightIntent, nightOptions, type Night } from './openScene';
import { isGrown } from './grown';
import { hitsTopic, kindOff, limits, limitsNote, personOff, withoutTopics } from './limits';
import type { Reading } from './reading';
import { getSettlementContent } from '../settlements';
import type { ApproachLocal } from '../settlements/types';

/**
 * Parti: oyuncuyla birlikte yol alan yoldaşlar.
 *
 * Motor her yoldaşın oyuncuya güvenini, sevgisini, aralarındaki gerginliği, romantik bağın
 * basamağını, ruh hâlini, korkudan gelen gerilimini ve isteklerini tutar. Yoldaşlar kendi
 * kararlarını verir (itiraz, istek, ayrılma, açılma); zarları motor atar. Anlatıcıya yalnızca
 * oyuncunun bildiği kadarı ve kişinin "nasıl davrandığı" gider.
 */

const HOUR = 60;
const DAY = 24 * 60;
export const MAX_PARTY = 4;

// ---------------------------------------------------------------------------
// Veri

export type CompanionStatus = 'aday' | 'partide' | 'ayrildi' | 'oldu';

export type WishKind = 'dinlenme' | 'yerlesim' | 'pay' | 'eglence' | 'yalnizlik' | 'eve_donus' | 'uzaklas';

export interface Wish {
  kind: WishKind;
  text: string;
  since: number;
  sid?: SettlementId;
  /** Dinlenme isteği için biriken dinlenme dakikası */
  progress?: number;
}

/** Romantik/dostluk basamakları (oyuncuyla) */
export const STAGE_LABEL = ['yabancı', 'tanıdık', 'arkadaş', 'yakın dost', 'ilgi var', 'flört', 'sevgili', 'bağlı'] as const;

export interface Companion {
  id: string;
  /** Günlük güven/sevgi artış tavanı için sayaç */
  gainToday?: { day: number; trust: number; affection: number };
  /** Davranış başına son takdir zamanı (alışma) */
  praisedAt?: Record<string, number>;
  /** Son isteğin zamanı (istekler en az 4 gün arayla) */
  wishAt?: number;
  /** Elle yazılmış gezgin ise tohumu */
  seedId?: string;
  /** Bir yerleşim sakininden geldiyse */
  residentId?: string;
  name: string;
  race: string;
  female: boolean;
  age: number;
  occupation: string;
  look: string;
  traits: string[];
  axes: Record<Axis, number>;
  values: Partial<Record<Deed, number>>;
  fears: FearKey[];
  goalHint: string;
  goal: string;
  secrets: SecretSeed[];
  romance: RomanceProfile;
  role: string;
  hp: number;
  maxHp: number;
  ac: number;
  atk: number;
  dmg: [number, number];
  home: { sid: SettlementId; lm: LandmarkId; road?: boolean };
  joinTrust: number;
  joinTerms: string;

  status: CompanionStatus;
  joinedAt?: number;
  leftAt?: number;
  leftReason?: string;

  /** Oyuncuya: -100…100 */
  trust: number;
  affection: number;
  /** 0…100 */
  tension: number;
  /** Gizli: oyuncuya duyduğu çekim 0…100 */
  attraction: number;
  /** 0…7, STAGE_LABEL */
  stage: number;
  stageAt: number;
  /** Gönül: bugünkü yakınlaşma denemeleri (günde sınırlı) */
  romanceDay?: { day: number; tries: number; iltifat: number };
  /** "Buradan gidelim" isteğinin son kez söylendiği an */
  fleeWishAt?: number;
  /** -100…100 */
  mood: number;
  /** Korku ve baskıdan gelen gerilim 0…100 */
  stress: number;

  /** Oyuncunun öğrendikleri */
  learned: string[];
  goalKnown: boolean;
  fearsKnown: FearKey[];
  secretsKnown: number;

  wish: Wish | null;
  objection: { text: string; at: number } | null;
  leaveWarnedAt: number | null;
  rejectedAt: number | null;
  /** Partiye çağrıya verdiği son hayır (o anki güveniyle) */
  inviteNo?: { at: number; trust: number };
  rejections: number;
  promised: boolean;
  questStep: number;
  questDone: boolean;
  questTryAt: number;
  questFoeStep: number | null;
  /** Kendisi açılmak istiyor (romantik) */
  wantsConfess: boolean;
  /** Yakınlık sahnesi yaşandı mı (rol notu) */
  intimate: boolean;
  lastTalkAt: number;
  lastFearNote: Partial<Record<FearKey, number>>;
  memory: { at: number; text: string }[];
  /** Sakinler: partide kalacağı gün */
  stayUntil?: number;
  /** Dövüş */
  downed?: boolean;
  fled?: boolean;
  /** Esir: satın alınmadan katılamaz; satın alınınca `owned`, azat edilince ikisi de kalkar */
  bound?: { price: number; owner: string } | null;
  owned?: boolean;
  /** Yolda karşılaşıldıysa nerede bekliyor */
  roadSpot?: { x: number; y: number; until: number } | null;
  /** Oyuncuyu güvenli bir yere kadar götürmeye söz verdi: bu ana kadar yanından ayrılmaz */
  escortUntil?: number;
  /** Oyuncuyu nerede bulduğunu devriyeye anlattığı dakika */
  vouchedAt?: number;

  // +18 modu (yalnızca mod açıkken kullanılır; eksikse kimlikten türetilir)
  femboy?: boolean;
  libido?: number;
  desires?: string[];
  poly?: PolyView;
  /** Çoklu ilişkiyi kabul etti (oyuncu sordu, o evet dedi) */
  polyOk?: boolean;
  /** Kendisi girişti: bu basamağa kadar yakınlaşmayı istiyor (rıza verdi), bir süre geçerli */
  invite?: { level: RomanceLevel; at: number; text: string } | null;
  /** Derdini en son ne zaman ve kaçıncı olarak söyledi */
  worryAt?: number;
  worryNo?: number;
  /** Adım adım anlattığı sır ya da kişisel iş (beats.ts) */
  story?: Story | null;
  /** Sarhoş: bu süre dolana dek yakınlık olmaz */
  drunkUntil?: number;
  /** Yalnızca +18 modunda görünür */
  adultOnly?: boolean;
  /** Geçici yabancı: bu zamandan sonra gider */
  expiresAt?: number;
  /** Yolda karşılaşılan gezginin türü (npcMind: avci, haci, haydut…) */
  archetype?: string;
}

export interface PairRel {
  affection: number;
  tension: number;
  /** 0 yok, 4 ilgi, 5 flört, 6 sevgili */
  stage: number;
}

export interface PartyState {
  companions: Record<string, Companion>;
  pairs: Record<string, PairRel>;
  lastHourAt: number;
  lastDayAt: number;
  nextEventAt: number;
  cooldowns: Record<string, number>;
  flags: string[];
  /** Kamp/dinlenme olarak geçen ardışık dakika */
  restRun: number;
  /** Dövüşten hemen sonra mı */
  afterCombatAt: number | null;
  version: number;
  /** Aynı parti notunun tekrarını seyreltmek için: not → son söylendiği an */
  recentNotes?: Record<string, number>;
  /** +18: bekleyen ahlaksız teklif */
  offer?: IndecentOffer | null;
  /** +18: süren baş başa sahne (openScene.ts) */
  night?: Night | null;
  /** +18: yabancı sayacı */
  strangerSeq?: number;
}

let party: PartyState = createParty();
/** Motorun başlattığı bir düşman karşılaşması (App bunu dövüşe çevirir) */
let pendingEncounter: Encounter | null = null;

function createParty(): PartyState {
  const companions: Record<string, Companion> = {};
  for (const s of COMPANION_SEEDS) companions[s.id] = fromSeed(s);
  return { companions, pairs: {}, lastHourAt: -1, lastDayAt: -1, nextEventAt: 0, cooldowns: {}, flags: [], restRun: 0, afterCombatAt: null, version: 0 };
}

function blank(): Omit<Companion, 'id' | 'name' | 'race' | 'female' | 'age' | 'occupation' | 'look' | 'traits' | 'axes' | 'values' | 'fears' | 'goalHint' | 'goal' | 'secrets' | 'romance' | 'role' | 'hp' | 'maxHp' | 'ac' | 'atk' | 'dmg' | 'home' | 'joinTrust' | 'joinTerms'> {
  return {
    status: 'aday',
    trust: 0,
    affection: 0,
    tension: 0,
    attraction: 30,
    stage: 0,
    stageAt: 0,
    mood: 20,
    stress: 0,
    learned: [],
    goalKnown: false,
    fearsKnown: [],
    secretsKnown: 0,
    wish: null,
    objection: null,
    leaveWarnedAt: null,
    rejectedAt: null,
    rejections: 0,
    promised: false,
    questStep: 0,
    questDone: false,
    questTryAt: -Infinity,
    questFoeStep: null,
    wantsConfess: false,
    intimate: false,
    lastTalkAt: -Infinity,
    lastFearNote: {},
    memory: [],
  };
}

function fromSeed(s: CompanionSeed): Companion {
  return {
    ...blank(),
    id: s.id,
    seedId: s.id,
    name: s.name,
    race: s.race,
    female: s.female,
    age: s.age,
    occupation: s.occupation,
    look: s.look,
    traits: s.traits,
    axes: { ...s.axes },
    values: { ...s.values },
    fears: [...s.fears],
    goalHint: s.goalHint,
    goal: s.goal,
    secrets: s.secrets,
    romance: s.romance,
    role: s.role,
    hp: s.hp,
    maxHp: s.hp,
    ac: s.ac,
    atk: s.atk,
    dmg: s.dmg,
    home: s.home,
    joinTrust: s.joinTrust,
    joinTerms: s.joinTerms,
    bound: s.bound ? { ...s.bound } : null,
    attraction: 25 + rollDie(25),
    adultOnly: s.adultOnly,
    ...adultProfile({ id: s.id, female: s.female, age: s.age, femboy: s.femboy, libido: s.libido, desires: s.desires, poly: s.poly, jealous: s.romance.jealous }),
  };
}

/** +18 profili: kayıtta yoksa kimlikten türetip yerleştirir */
export function adultOf(c: Companion): { femboy: boolean; libido: number; desires: string[]; poly: PolyView } {
  if (c.libido == null || c.desires == null || c.poly == null || c.femboy == null) {
    const a = adultProfile({ id: c.seedId ?? c.residentId ?? c.id, female: c.female, age: c.age, jealous: c.romance.jealous });
    c.femboy ??= a.femboy;
    c.libido ??= a.libido;
    c.desires ??= a.desires;
    c.poly ??= a.poly;
  }
  return { femboy: !!c.femboy, libido: c.libido!, desires: withoutTopics(c.desires!), poly: c.poly! };
}

/** +18 modunda bu kişi sevgilisinin başkalarıyla olmasını sorun etmez */
function sharesFreely(c: Companion): boolean {
  return isAdultMode() && (!!c.polyOk || adultOf(c).poly === 'acik');
}

export function getParty(): PartyState {
  return party;
}

/** Kayıttan geri yükle (eski kayıtta parti yoksa yeni kurulur) */
export function setParty(p: PartyState | null | undefined) {
  party = p ? structuredClone(p) : createParty();
  // Sonradan eklenen elle yazılmış yoldaşlar eski kayıtlara da girsin
  for (const s of COMPANION_SEEDS) if (!party.companions[s.id]) party.companions[s.id] = fromSeed(s);
  pendingEncounter = null;
  bump();
}

/** Kayıt için: henüz sahneye düşmemiş yoldaş karşılaşması */
export function getPendingEncounter(): Encounter | null {
  return pendingEncounter;
}
export function setPendingEncounter(e: Encounter | null | undefined) {
  pendingEncounter = e ?? null;
}

export function takePendingEncounter(): Encounter | null {
  const e = pendingEncounter;
  pendingEncounter = null;
  return e;
}

const listeners = new Set<() => void>();
function bump() {
  party.version++;
  listeners.forEach((l) => l());
}
/** Yoldaş kaydını dışarıdan değiştiren modüller (openingQuest) çağırır */
export function partyChanged() {
  bump();
}
export function onPartyChange(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function members(): Companion[] {
  return Object.values(party.companions).filter((c) => c.status === 'partide');
}

export function isInParty(id: string): boolean {
  return party.companions[id]?.status === 'partide';
}

// ---------------------------------------------------------------------------
// Yardımcılar

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function first(c: Companion): string {
  return c.name.replace(/^(Usta|Leydi|Lord|Sör|Ana|Baba|Yaşlı|Kaptan)\s+/, '').split(' ')[0];
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function pairOf(a: string, b: string): PairRel {
  const k = pairKey(a, b);
  let p = party.pairs[k];
  if (!p) {
    const ca = party.companions[a];
    const cb = party.companions[b];
    const comp = ca && cb ? compatibility(ca, cb) : 0;
    p = party.pairs[k] = { affection: comp * 4, tension: Math.max(0, -comp * 5), stage: 0 };
  }
  return p;
}

/** İki kişinin mizaç uyumu: -6 … +4 */
function compatibility(a: Companion, b: Companion): number {
  let s = 2;
  s -= Math.abs(a.axes.merhamet - b.axes.merhamet) * 0.8;
  s -= Math.abs(a.axes.durustluk - b.axes.durustluk) * 0.8;
  s -= Math.abs(a.axes.hirs - b.axes.hirs) * 0.5;
  s -= Math.abs(a.axes.sosyallik - b.axes.sosyallik) * 0.3;
  if (a.axes.cesaret >= 1 && b.axes.cesaret >= 1) s += 0.5;
  return Math.round(s * 10) / 10;
}

/** Güven/sevgi artışı: yükseldikçe yavaşlar (herkes "seni çok seviyor"da birikmesin); düşüş olduğu gibi işler */
let gainDay = 0;
function gain(c: Companion, field: 'trust' | 'affection', d: number) {
  const v = c[field];
  if (d > 0 && d < 10) {
    // Günlük tavan: her gün sohbet etmek bağı derinleştirir ama birkaç günde "seni çok seviyor"a çıkarmaz.
    // Büyük olaylar (hayat kurtarmak gibi, +10 ve üstü) tavana takılmaz.
    const g = c.gainToday && c.gainToday.day === gainDay ? c.gainToday : (c.gainToday = { day: gainDay, trust: 0, affection: 0 });
    const room = Math.max(0, 5 - g[field]);
    d = Math.min(d, room);
    g[field] += d;
    if (!d) return;
  }
  c[field] = clamp(v + (d > 0 ? d * Math.max(0.15, 1 - Math.max(0, v) / 110) : d), -100, 100);
}

function remember(c: Companion, now: number, text: string, imp?: number) {
  c.memory.unshift({ at: now, text });
  if (c.memory.length > 12) c.memory.length = 12;
  // Kalıcı karakter hafızası (sakinden gelen yoldaş, sakinin kendi anılarına yazar)
  addMemory(c.residentId ?? c.id, text, now, imp);
}

function learn(c: Companion, text: string) {
  if (!c.learned.includes(text)) c.learned.push(text);
}

export function playerGender(ch: PlayerCharacter): 'erkek' | 'kadın' {
  return ch.gender ?? 'erkek';
}

/** Açıkça yetişkin mi (yaş ırkın ölçeğiyle; çocuk diye betimlenen hiçbir zaman) */
export function grown(c: Companion): boolean {
  return isGrown({ age: c.age, race: c.race, residentId: c.residentId, words: [c.look, c.occupation, c.goalHint, ...c.traits] });
}

/** Oyuncu bu kişiyle romantizm istemiyor (limits.ts) */
const offLimits = (c: Companion) => isAdultMode() && (personOff(c.residentId ?? c.id) || kindOff({ female: c.female, likes: c.romance.likes, femboy: adultOf(c).femboy }));

export function romanceCompatible(c: Companion, ch: PlayerCharacter): boolean {
  if (!c.romance.open || !grown(c) || offLimits(c)) return false;
  return c.romance.likes === 'ikisi' || c.romance.likes === playerGender(ch);
}

function pairRomanceCompatible(a: Companion, b: Companion): boolean {
  if (a.female === b.female && !limits().kinds.escinsel) return false;
  const ok = (x: Companion, y: Companion) => x.romance.open && grown(x) && !offLimits(x) && (x.romance.likes === 'ikisi' || (x.romance.likes === 'kadın') === y.female);
  return ok(a, b) && ok(b, a);
}

function d20(mod: number, dc: number): { r: number; ok: boolean; total: number } {
  const r = rollDie(20);
  return { r, ok: r === 20 || (r !== 1 && r + mod >= dc), total: r + mod };
}

function diceText(what: string, r: { r: number; ok: boolean; total: number }, mod: number, dc: number, ab?: AbilityId): string {
  return `${what}: d20 = ${r.r}${ab ? ` ${ABILITY_LABEL[ab]}` : ''} ${formatMod(mod)} → ${r.total} / ${dc} · ${r.ok ? 'başarı' : 'başarısızlık'}`;
}

/** Kişinin kendi kararı, kayıtta: "Lyra, partiye katılmak: evet (kendi kararı) · 100'de 74 olasılıkla" */
function decisionText(what: string, v: Verdict): string {
  const led = v.scores[v.id] >= Math.max(...Object.values(v.scores));
  const p = Math.round((led ? v.chance : 1 - v.chance) * 100);
  return `${what}: ${v.id === 'evet' ? 'evet' : 'hayır'} (kendi kararı) · ${v.roll == null ? 'hiç duraksamadı' : `100'de ${p} olasılıkla`}`;
}

/** Bir davranışa tepki: tohumdaki değer, yoksa mizaçtan türetilir */
function valueOf(c: Companion, d: Deed): number {
  const v = c.values[d];
  if (v != null) return v;
  const a = c.axes;
  switch (d) {
    case 'yardim':
    case 'merhamet':
      return a.merhamet >= 1 ? 2 : a.merhamet <= -1 ? -1 : 0;
    case 'comertlik':
      return a.hirs >= 2 ? -1 : a.merhamet >= 1 ? 1 : 0;
    case 'acgozluluk':
      return a.hirs >= 1 ? 1 : -1;
    case 'acimasizlik':
    case 'masuma_zarar':
      return a.merhamet >= 1 ? -3 : a.merhamet <= -1 ? 0 : -2;
    case 'yalan':
    case 'hirsizlik':
      return a.durustluk >= 1 ? -2 : a.durustluk <= -1 ? 0 : -1;
    case 'cesaret':
      return a.cesaret >= 1 ? 2 : 0;
    case 'korkaklik':
      return a.cesaret >= 1 ? -2 : 0;
    case 'kanun_cignemek':
      return a.durustluk >= 1 ? -1 : 0;
    case 'zorbalik':
      return a.merhamet >= 0 ? -2 : 0;
    case 'soz_bozmak':
      return a.sadakat >= 1 ? -3 : -1;
    case 'soz_tutmak':
      return a.sadakat >= 1 ? 2 : 1;
    case 'kibarlik':
      return 1;
    case 'kabalik':
      return a.sosyallik >= 1 ? -2 : -1;
  }
}

export function moodWord(c: Companion): string {
  if (c.stress >= 70) return 'çok gergin, korkuyor';
  if (c.mood >= 50) return 'keyifli';
  if (c.mood >= 15) return 'sakin';
  if (c.mood > -20) return 'durgun';
  if (c.mood > -50) return 'canı sıkkın';
  return 'öfkeli ya da üzgün';
}

export function attitudeWord(c: Companion): string {
  // Tek baskın duygu + en çok bir gölge: yığılmış etiketler ("seviyor, kırgın, gergin") anlatıcıyı şaşırtıyordu
  const warm = c.affection >= 60 ? 'seni çok seviyor' : c.affection >= 30 ? 'senden hoşlanıyor' : c.affection <= -30 ? 'senden hoşlanmıyor' : '';
  const trust = c.trust >= 60 ? 'sana çok güveniyor' : c.trust >= 30 ? 'sana güveniyor' : c.trust >= 10 ? 'sana ısınıyor' : c.trust > -15 ? 'temkinli' : 'sana güvenmiyor';
  const base = warm && c.affection >= Math.abs(c.trust) - 10 ? warm : trust;
  if (c.tension >= 50) return `${base}; ama şu sıralar sana kırgın, araya mesafe koyuyor`;
  if (c.tension >= 25) return `${base}; son zamanlarda aranızda biraz gerginlik var`;
  return base;
}

export function healthWord(c: Companion): string {
  if (c.status === 'oldu') return 'öldü';
  if (c.downed) return 'baygın';
  const r = c.hp / c.maxHp;
  if (r >= 0.9) return 'sağlam';
  if (r >= 0.6) return 'hafif yaralı';
  if (r >= 0.3) return 'yaralı';
  return 'ağır yaralı';
}

function pairWord(p: PairRel): string | null {
  if (p.stage >= 6) return 'sevgililer';
  if (p.stage >= 5) return 'aralarında bir şey var, flörtleşiyorlar';
  if (p.stage >= 4) return 'birbirlerine ilgi duyuyor gibiler';
  if (p.tension >= 60) return 'birbirlerinden nefret ediyor';
  if (p.tension >= 35) return 'aralarında gerginlik var';
  if (p.affection >= 50) return 'çok iyi anlaşıyorlar';
  if (p.affection >= 25) return 'arkadaş oldular';
  return null;
}

/** Oyuncunun sevgilisi (bağlı ya da sevgili olunan yoldaş) */
function partners(): Companion[] {
  return Object.values(party.companions).filter((c) => c.stage >= 6 && c.status !== 'oldu');
}

// ---------------------------------------------------------------------------
// Dünya bilgisi (App her ilerlemede verir)

export interface PartyWorld {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  character: PlayerCharacter;
  minutes: number;
  /** Bulunulan mazgalın orman örtüsü ve arazisi */
  forestCover: number;
  terrain: string;
  activity: 'idle' | 'walk' | 'rest' | 'sleep';
  /** Yerleşimde bulunulan mekân */
  place: LandmarkId | null;
  /** Bir yerleşimin merkezine kuş uçuşu km */
  distKm: (sid: SettlementId) => number;
  hostile: boolean;
  /** Karşılaşmadaki düşman türü */
  encounterKind?: Encounter['kind'];
}

function contextOf(w: PartyWorld): PartyContext {
  if (party.afterCombatAt != null && w.minutes - party.afterCombatAt < 90) return 'dovus_sonrasi';
  if (w.k.currentSettlement) return 'sehir';
  const night = getGameCalendar(w.minutes).phase === 'night' || getGameCalendar(w.minutes).phase === 'dusk';
  if (w.activity === 'rest' || w.activity === 'sleep' || (w.activity === 'idle' && night)) return 'kamp';
  if (w.forestCover >= 40) return 'orman';
  return 'yol';
}

function cityPop(sid: SettlementId | null): number {
  return sid ? WALLED_CITIES.find((c) => c.id === sid)?.population ?? 0 : 0;
}

/** Şu an tetiklenen korkular */
function activeFears(w: PartyWorld): Set<FearKey> {
  const s = new Set<FearKey>();
  const cal = getGameCalendar(w.minutes);
  const outdoors = !w.k.currentSettlement;
  if (outdoors && cal.phase === 'night' && w.forestCover >= 30) s.add('karanlik');
  if (w.terrain === 'river' || w.terrain === 'lake' || w.terrain === 'coast' || w.terrain === 'sea') s.add('su');
  if (w.terrain === 'mountain' || w.terrain === 'alpine') s.add('yukseklik');
  if (cityPop(w.k.currentSettlement) > 8000 && (w.place === 'market' || w.place === 'streets' || w.place === 'walls')) s.add('kalabalik');
  if (w.k.currentSettlement && (w.place === 'walls' || w.place === 'manor')) s.add('muhafiz');
  if (w.hostile && w.encounterKind === 'goblin') s.add('goblin');
  const wolves = w.economy.wildlifeGroups.some((g) => g.kind === 'wolf_pack' && g.count > 0 && Math.hypot(g.x - w.k.x, g.y - w.k.y) * KM_PER_PX < 2.5);
  if (wolves) s.add('kurt');
  if (outdoors) {
    for (const camp of w.economy.goblinCamps) {
      if (camp.population >= 2 && Math.hypot(camp.x - w.k.x, camp.y - w.k.y) * KM_PER_PX < 3) s.add('goblin');
    }
  }
  if (members().length === 1 && w.activity === 'sleep') s.add('yalnizlik');
  return s;
}

// ---------------------------------------------------------------------------
// Adım: saatlik kararlar, günlük ilişkiler, olaylar

export interface PartyStepResult {
  /** Anlatıcıya ve kayda gidecek notlar */
  notes: string[];
  /** Süren eylemi (yürüyüş, uyku) kesecek bir şey */
  interrupt: string | null;
  /** Kayda yazılacak zar satırları */
  dice: { text: string; success: boolean }[];
}

export function stepParty(w: PartyWorld, minutes: number): PartyStepResult {
  gainDay = Math.floor(w.minutes / DAY);
  const out: PartyStepResult = { notes: [], interrupt: null, dice: [] };
  if (minutes <= 0) return out;
  if (party.lastHourAt < 0) party.lastHourAt = w.minutes - minutes;
  if (party.lastDayAt < 0) party.lastDayAt = w.minutes;
  if (w.activity === 'rest' || w.activity === 'sleep') party.restRun += minutes;
  else party.restRun = 0;
  let changed = false;
  // Yolda tanışılan aday, oyuncuyla son 3 saatte konuştuysa ve hâlâ yanındaysa onunla birlikte yürür;
  // son sohbetten sonra 8 saat (bir uyku boyu) yanında kalır. Yoksa tanışılan yerde kalıp sahneden düşerdi.
  for (const c of Object.values(party.companions)) {
    const spot = c.roadSpot;
    const escort = c.escortUntil != null && c.escortUntil > w.minutes;
    if (c.escortUntil != null && (!escort || !spot || c.status !== 'aday')) {
      // Süresi dolan söz sessizce bitmez: vedalaşıp gider
      if (!escort && spot && c.status === 'aday' && Math.hypot(spot.x - w.k.x, spot.y - w.k.y) * KM_PER_PX < 1.5) {
        out.notes.push(`${knownName(w.k, c)} sana söz verdiği kadar yürüdü; kendi işine dönmek için vedalaşıp ayrıldı.`);
        c.roadSpot = null;
        changed = true;
      }
      c.escortUntil = undefined;
    }
    if (!escort && livesInForest(w.character, c.id)) continue;
    if (c.status !== 'aday' || !spot || spot.until <= w.minutes || (!escort && w.minutes - c.lastTalkAt > 3 * HOUR)) continue;
    if (Math.hypot(spot.x - w.k.x, spot.y - w.k.y) * KM_PER_PX >= 1.5) continue;
    spot.x = w.k.x;
    spot.y = w.k.y;
    spot.until = Math.max(spot.until, c.lastTalkAt + 8 * HOUR);
    if (escort && w.k.currentSettlement) {
      // Söz verdiği yere vardılar; o yerleşimle arası bozuk olan kapıya yaklaşmaz
      c.escortUntil = undefined;
      const barred = c.seedId ? getSeed(c.seedId)?.standing?.[w.k.currentSettlement] : undefined;
      if (barred) c.roadSpot = null;
      else spot.until = w.minutes + HOUR;
      out.notes.push(`${knownName(w.k, c)} sözünü tuttu ve seni buraya kadar getirdi${barred ? '; kapı görününce geride kaldı, ağaçların arasında gözden kayboldu' : ', şimdi vedalaşıyor'}.`);
      changed = true;
    }
  }
  while (w.minutes - party.lastHourAt >= HOUR) {
    party.lastHourAt += HOUR;
    hourly(w, out);
    changed = true;
  }
  if (w.minutes - party.lastDayAt >= DAY) {
    party.lastDayAt = w.minutes;
    daily(w, out);
    changed = true;
  }
  if (w.minutes >= party.nextEventAt && !w.hostile) {
    party.nextEventAt = w.minutes + 2 * HOUR + rollDie(3 * HOUR);
    if (rollEvent(w, out)) changed = true;
  }
  // Aynı not bir gün içinde ikinci kez anlatıcıya gitmesin (tekrarlayan huzursuzluk, istekler)
  if (out.notes.length) {
    const seen = (party.recentNotes ??= {});
    for (const [k, at] of Object.entries(seen)) if (w.minutes - at > DAY) delete seen[k];
    out.notes = out.notes.filter((n) => {
      const key = n.slice(0, 90);
      if (seen[key] != null) return false;
      seen[key] = w.minutes;
      return true;
    });
  }
  if (changed || out.notes.length) bump();
  return out;
}

function hourly(w: PartyWorld, out: PartyStepResult) {
  const ms = members();
  const fears = activeFears(w);
  const ctx = contextOf(w);
  for (const c of ms) {
    // İyileşme
    if (!c.downed) {
      const heal = w.activity === 'sleep' ? 1 : w.activity === 'rest' ? 0.6 : 0.2;
      c.hp = Math.min(c.maxHp, c.hp + heal);
    }
    // Korku
    const hit = c.fears.filter((f) => fears.has(f));
    if (hit.length) {
      c.stress = clamp(c.stress + 10 - c.axes.cesaret * 3, 0, 100);
      for (const f of hit) {
        const last = c.lastFearNote[f] ?? -Infinity;
        // Aynı korku için en çok beş günde bir not (huzursuzluk sürse de; anlatıcı aynı şikâyeti her gün duymasın)
        if (w.minutes - last < 5 * DAY) continue;
        c.lastFearNote[f] = w.minutes;
        out.notes.push(`${c.name} huzursuz görünüyor (${FEAR_LABEL[f]} onu tedirgin ediyor; bunu sana söylemedi ama davranışından belli).`);
        if (!c.fearsKnown.includes(f) && c.trust >= 10) c.fearsKnown.push(f);
      }
      if (c.stress >= 70 && c.axes.cesaret <= 0 && (!c.wish || c.wish.kind !== 'uzaklas') && w.minutes - (c.fleeWishAt ?? -Infinity) > 5 * DAY) {
        c.fleeWishAt = w.minutes;
        c.wish = { kind: 'uzaklas', text: 'buradan hemen uzaklaşmak istiyor', since: w.minutes };
        out.notes.push(`${c.name} artık dayanamıyor: "Buradan gidelim," diyor, sesi titriyor.`);
        out.interrupt = out.interrupt ?? `${c.name} buradan uzaklaşmak istiyor.`;
      }
    } else {
      c.stress = clamp(c.stress - (w.activity === 'rest' || w.activity === 'sleep' ? 12 : 6), 0, 100);
      if (c.wish?.kind === 'uzaklas' && c.stress < 30) c.wish = null;
    }
    // Ruh hâli: dengeye doğru, gerilim ve yaralar aşağı çeker
    const base = 15 + c.axes.sosyallik * 3 - c.stress * 0.4 - (1 - c.hp / c.maxHp) * 40 - c.tension * 0.3 + (c.stage >= 6 ? 15 : 0);
    c.mood += (base - c.mood) * 0.15;
    // İstekler yerine geldi mi
    resolveWishByContext(c, w, ctx, out);
    // Arkadaşlık basamakları
    updateFriendStage(c, w);
    // Kendiliğinden açılma isteği
    if (c.stage === 4 && romanceCompatible(c, w.character) && c.attraction >= 70 && c.affection >= 45 && !c.wantsConfess && (c.rejectedAt == null || w.minutes - c.rejectedAt > 4 * DAY)) {
      if (rollDie(12) === 1) {
        c.wantsConfess = true;
        out.notes.push(`${c.name} bugün sana sık sık bakıyor; seninle yalnız konuşmak istediği belli.`);
      }
    }
  }
  // Kişisel görev basamakları
  for (const c of ms) checkQuest(c, w, ctx, out);
  // Sakinler bir süre sonra evlerine dönmek ister
  for (const c of ms) {
    if (c.stayUntil != null && w.minutes > c.stayUntil && (!c.wish || c.wish.kind !== 'eve_donus') && c.affection < 60) {
      c.wish = { kind: 'eve_donus', text: `evine, ${settlementName(c.home.sid)}'ya dönmek istiyor`, since: w.minutes, sid: c.home.sid };
      out.notes.push(`${c.name} evini özlediğini, ${settlementName(c.home.sid)}'ya dönmesi gerektiğini söylüyor.`);
    }
  }
  // Yolda karşılaşılan aday zamanı dolunca gider
  for (const c of Object.values(party.companions)) {
    if (c.roadSpot && w.minutes > c.roadSpot.until) c.roadSpot = null;
  }
}

function settlementName(sid: SettlementId): string {
  return WALLED_CITIES.find((c) => c.id === sid)?.name ?? sid;
}

function resolveWishByContext(c: Companion, w: PartyWorld, ctx: PartyContext, out: PartyStepResult) {
  const wish = c.wish;
  if (!wish) return;
  let done = false;
  if (wish.kind === 'dinlenme' && (w.activity === 'rest' || w.activity === 'sleep')) {
    wish.progress = (wish.progress ?? 0) + HOUR;
    if (wish.progress >= 4 * HOUR) done = true;
  }
  if (wish.kind === 'eglence' && ctx === 'sehir' && w.place === 'tavern') done = true;
  if (wish.kind === 'yalnizlik' && ctx !== 'sehir' && party.restRun > 2 * HOUR) done = true;
  if (wish.kind === 'yerlesim' && wish.sid && w.k.currentSettlement === wish.sid) done = true;
  if (wish.kind === 'eve_donus' && w.k.currentSettlement === c.home.sid) {
    leave(c, w.minutes, 'evine döndü', out, true);
    return;
  }
  if (done) {
    c.wish = null;
    c.mood = clamp(c.mood + 15, -100, 100);
    gain(c, 'trust', 2);
    out.notes.push(`${c.name}'in isteği yerine geldi; ${wish.kind === 'dinlenme' ? 'dinlenmiş görünüyor' : 'keyfi yerine geldi'}.`);
  }
}

/** Arkadaşlık basamakları arasında en az bu kadar gün geçer (tanışık → dost → yakın dost → ilgi) */
const FRIEND_STEP_DAYS = 3;

function updateFriendStage(c: Companion, w: { character: PlayerCharacter; minutes: number }) {
  const prev = c.stage;
  if (c.stage < 4) {
    let s = 1;
    if (c.affection >= 15 && c.trust >= 10) s = 2;
    if (c.affection >= 40 && c.trust >= 30) s = 3;
    // Karşılıklı bir çekim varsa kendiliğinden ilgi başlar
    if (s === 3 && romanceCompatible(c, w.character) && c.attraction >= 60 && c.affection >= 45 && c.rejections === 0) s = 4;
    const floor = c.stage === 0 ? 0 : 1;
    if (s > c.stage && c.stage >= 1) {
      // Yükseliş yavaş: her seferinde bir basamak ve araya birkaç gün
      s = (w.minutes - c.stageAt) / DAY >= FRIEND_STEP_DAYS ? c.stage + 1 : c.stage;
    }
    c.stage = Math.max(floor, s);
  }
  if (c.stage !== prev) c.stageAt = w.minutes;
}

function daily(w: PartyWorld, out: PartyStepResult) {
  // +18 yabancılar: süresi dolup partiye katılmadıysa gider
  for (const c of Object.values(party.companions)) {
    if (c.expiresAt != null && c.status === 'aday' && c.expiresAt < w.minutes) delete party.companions[c.id];
  }
  const ms = members();
  // İstekler: birkaç günde bir her yoldaş bir şey ister
  for (const c of ms) {
    if (c.wish) {
      const days = (w.minutes - c.wish.since) / DAY;
      if (days >= 2) {
        c.trust = clamp(c.trust - 2, -100, 100);
        c.tension = clamp(c.tension + 4, 0, 100);
      }
    } else if (w.minutes - (c.wishAt ?? -Infinity) > 4 * DAY && rollDie(3) === 1) {
      const wish = pickWish(c, w);
      if (wish) {
        c.wish = wish;
        c.wishAt = w.minutes;
        out.notes.push(`${c.name} bir şey istiyor: ${wish.text}.`);
      }
    }
    // Gerginlik zamanla biraz azalır
    c.tension = clamp(c.tension - 2, 0, 100);
    // Birlikte geçen zaman yakınlaştırır; ama yalnızca mizacın izin verdiği yere kadar (içine kapalı biri kendiliğinden "çok sevmez")
    const passiveCap = 35 + c.axes.sosyallik * 10 + c.axes.sadakat * 5;
    if (c.tension < 30 && c.affection < passiveCap) gain(c, 'affection', 1);
    // Uzun süre takdir edecek bir şey görmeyen yoldaşın sevgisi mizacının olağan düzeyine doğru yavaşça çekilir
    const lastPraise = Math.max(0, ...Object.values(c.praisedAt ?? {}));
    if (c.affection > passiveCap + 20 && w.minutes - lastPraise > 10 * DAY) c.affection = clamp(c.affection - 0.5, -100, 100);
    if (romanceCompatible(c, w.character) && c.affection > 20) c.attraction = clamp(c.attraction + 1, 0, 100);
  }
  // Yoldaşların kendi aralarındaki ilişkiler
  for (let i = 0; i < ms.length; i++) {
    for (let j = i + 1; j < ms.length; j++) {
      const a = ms[i];
      const b = ms[j];
      const p = pairOf(a.id, b.id);
      const comp = compatibility(a, b);
      // Uyumlu ikili de kendiliğinden ancak bir yere kadar yakınlaşır; gerisi birlikte yaşanan olaylarla gelir
      const pairCap = Math.min(70, 25 + Math.max(0, comp) * 10);
      const drift = comp * 0.8 + (rollDie(6) - 3) * 0.5;
      if (drift < 0 || p.affection < pairCap) p.affection = clamp(p.affection + drift, -100, 100);
      p.tension = clamp(p.tension + Math.max(0, -comp) * 1.2 - 1.5, 0, 100);
      // Küçük sürtüşmeler: mizaçları bir eksende belirgin ayrışan iki kişi arada bir birbirini sinirlendirir
      const gap = AXES.reduce((m, x) => Math.max(m, Math.abs(a.axes[x] - b.axes[x])), 0);
      if (gap >= 2 && rollDie(8) === 1) p.tension = clamp(p.tension + 9, 0, 100);
      // Aralarında romantik bir bağ filizlenebilir
      if (pairRomanceCompatible(a, b) && p.affection >= 50 && p.tension < 25 && a.stage < 5 && b.stage < 5 && p.stage < 6 && rollDie(8) === 1) {
        p.stage = p.stage < 4 ? 4 : p.stage + 1;
        out.notes.push(
          p.stage === 4
            ? `${a.name} ile ${b.name} birbirlerine farklı bakmaya başladı; ateş başında hep yan yana oturuyorlar.`
            : p.stage === 5
              ? `${a.name} ile ${b.name} arasında açıkça bir şey var; el ele tutuştuklarını gördün.`
              : `${a.name} ile ${b.name} artık sevgili; bunu saklamıyorlar.`
        );
      }
    }
  }
  // Satın alınmış ama azat edilmemiş esir: içinde öfke birikir, fırsat bulursa kaçar
  for (const c of ms) {
    if (!c.bound) continue;
    c.tension = clamp(c.tension + 4, 0, 100);
    c.mood = clamp(c.mood - 5, -100, 100);
    if (c.trust < 25 && rollDie(6) === 1) {
      c.bound = null;
      c.owned = false;
      leave(c, w.minutes, 'bir gece zincirini sıyırıp kaçtı', out);
    }
  }
  // Ayrılma kararları
  for (const c of ms) if (c.status === 'partide' && !c.bound) leaveCheck(c, w, out);
}

function pickWish(c: Companion, w: PartyWorld): Wish | null {
  const opts: { w: number; wish: Wish }[] = [];
  const now = w.minutes;
  if (c.hp < c.maxHp * 0.6 || c.stress > 40) opts.push({ w: 4, wish: { kind: 'dinlenme', text: 'birkaç saat dinlenmek istiyor', since: now } });
  if (c.axes.sosyallik >= 1 && !w.k.currentSettlement)
    opts.push({ w: 2, wish: { kind: 'eglence', text: 'bir hana uğrayıp sıcak yemek ve biraz eğlence istiyor', since: now } });
  if (c.axes.sosyallik <= -1 && w.k.currentSettlement)
    opts.push({ w: 2, wish: { kind: 'yalnizlik', text: 'şehrin kalabalığından çıkıp açık havada kamp kurmak istiyor', since: now } });
  if (c.axes.hirs >= 1) opts.push({ w: 2, wish: { kind: 'pay', text: `kazançtan payını istiyor (${formatMoney(20 + c.axes.hirs * 15)} kadar)`, since: now } });
  const seed = c.seedId ? getSeed(c.seedId) : undefined;
  const step = seed && !c.questDone ? seed.quest[c.questStep] : undefined;
  if (step?.sid && c.trust >= step.trust - 10 && w.k.currentSettlement !== step.sid)
    opts.push({ w: 3, wish: { kind: 'yerlesim', text: `${settlementName(step.sid)}'ya gitmek istiyor (kendi işi için)`, since: now, sid: step.sid } });
  if (!opts.length) return null;
  const total = opts.reduce((s, o) => s + o.w, 0);
  let r = rollDie(total);
  for (const o of opts) {
    r -= o.w;
    if (r <= 0) return o.wish;
  }
  return opts[0].wish;
}

function leaveCheck(c: Companion, w: PartyWorld, out: PartyStepResult) {
  const wishDays = c.wish ? (w.minutes - c.wish.since) / DAY : 0;
  const score = c.tension - c.trust * 0.6 - c.affection * 0.4 - c.axes.sadakat * 10 + Math.max(0, wishDays - 1) * 8 + (c.stress > 80 ? 15 : 0);
  if (score <= 45) {
    if (c.leaveWarnedAt != null && score < 30) c.leaveWarnedAt = null;
    return;
  }
  if (c.leaveWarnedAt == null) {
    c.leaveWarnedAt = w.minutes;
    out.notes.push(`${c.name} sessizleşti; eşyalarını toplarken sana uzun uzun baktı. Ayrılmayı düşündüğü belli. Onunla konuşmazsan gidebilir.`);
    out.interrupt = out.interrupt ?? `${c.name} ayrılmayı düşünüyor.`;
    return;
  }
  if (w.minutes - c.leaveWarnedAt >= DAY) leave(c, w.minutes, 'artık seninle yürümek istemedi', out);
}

function leave(c: Companion, now: number, reason: string, out: PartyStepResult | null, polite = false) {
  c.status = 'ayrildi';
  c.leftAt = now;
  const fh = c.seedId ? getSeed(c.seedId)?.freeHome : undefined;
  if (fh && !c.bound) c.home = { ...fh };
  c.leftReason = reason;
  c.wish = null;
  c.leaveWarnedAt = null;
  c.wantsConfess = false;
  remember(c, now, `Partiden ayrıldı: ${reason}.`);
  out?.notes.push(polite ? `${c.name} partiden ayrıldı: ${reason}. Sana iyi yolculuklar diledi.` : `${c.name} partiden ayrıldı: ${reason}.`);
  if (out) out.interrupt = out.interrupt ?? `${c.name} partiden ayrıldı.`;
  // Sevgililer arası bağ kopar
  for (const m of members()) {
    const p = pairOf(c.id, m.id);
    if (p.stage >= 5) {
      p.stage = 0;
      m.mood = clamp(m.mood - 30, -100, 100);
      out?.notes.push(`${m.name}, ${c.name}'in gidişiyle yıkıldı.`);
    }
  }
  bump();
}

// ---------------------------------------------------------------------------
// Kişisel görevler

function stepAbility(a: 'guc' | 'ceviklik' | 'zeka' | 'sezgi' | 'karizma'): AbilityId {
  return a;
}

function checkQuest(c: Companion, w: PartyWorld, ctx: PartyContext, out: PartyStepResult) {
  const seed = c.seedId ? getSeed(c.seedId) : undefined;
  if (!seed || c.questDone || c.questFoeStep != null) return;
  const step = seed.quest[c.questStep];
  if (!step) return;
  if (w.minutes - c.questTryAt < 6 * HOUR) return;
  if (c.trust < step.trust) return;
  if (step.sid && w.k.currentSettlement !== step.sid) return;
  if (step.ctx && !step.ctx.includes(ctx)) return;
  if (step.needsPromise && !c.promised) return;
  if (w.activity === 'sleep' || storyTeller(w.minutes)) return;
  c.questTryAt = w.minutes;
  if (step.sid || step.foe || step.final) out.interrupt = out.interrupt ?? `${c.name} için önemli bir an.`;
  // Düşman kapıya dayanmadıysa iş adım adım açılır; sonucu oyuncunun karşılığı belirler
  if (!step.foe) {
    const parts = partsOf(step.note);
    if (step.check) beginStory(c, { kind: 'is', sign: 'söze nereden başlayacağını tartar', parts: [], ask: step.note, end: 'destek' }, w.minutes);
    else if (step.final) beginStory(c, { kind: 'is', sign: QUIET_SIGN, parts: parts.slice(0, 2), end: 'karar' }, w.minutes);
    else {
      const told = parts.length > 1 ? parts.slice(1) : parts;
      if (step.learn) told[told.length - 1] += ` (özü: ${step.learn.replace(/\.$/, '')})`;
      beginStory(c, { kind: 'is', sign: parts.length > 1 ? parts[0] : QUIET_SIGN, parts: told, end: 'gorus' }, w.minutes);
    }
    out.notes.push(`KİŞİSEL İŞ (${c.name}): ${first(c)} bir süredir dalgın; seninle konuşmak istediği bir şey var gibi. Ne olduğunu henüz söylemedi.`);
    return;
  }
  out.notes.push(`KİŞİSEL İŞ (${c.name}): ${step.note}`);
  if (step.learn) learn(c, step.learn);
  if (step.foe) {
    const f = step.foe;
    const foes = Array.from({ length: f.count }, (_, i) => ({
      name: f.count > 1 ? `${f.name} ${i + 1}` : f.name,
      hp: f.hp,
      maxHp: f.hp,
      ac: f.ac,
      atk: f.atk,
      dmg: f.dmg,
      state: 'ayakta' as const,
    }));
    pendingEncounter = {
      kind: f.talkDc == null ? 'beast' : 'patrol',
      label: f.label,
      hostile: true,
      fighting: false,
      round: 0,
      foes,
      fleeDc: 13,
      talkDc: f.talkDc,
    };
    c.questFoeStep = c.questStep;
    out.interrupt = `Tehlike! ${f.label}.`;
  }
}

// --- Adım adım anlatılan sırlar ve kişisel işler (beats.ts)

const QUIET_SIGN = 'bir şey söyleyecekmiş gibi başını kaldırır, sonra vazgeçer';
/** Karşılık görmeyen hikâye bu kadar sonra kapanır; ileride yeniden açılabilir */
const STORY_STALE = 4 * HOUR;
let storyDice: { text: string; success: boolean }[] = [];

function beginStory(c: Companion, s: Pick<Story, 'kind' | 'sign' | 'parts' | 'end' | 'ask'>, now: number) {
  c.story = { ...s, step: 0, at: now };
  // Yapılacak iş doğrudan sorulur; anlatılacak bir şey önce belli belirsiz sezilir
  setBeat(c.story, s.end === 'destek' ? 1 : 0);
}

/** Şu an bir şey anlatmakta olan yoldaş (aynı anda en çok bir kişi) */
export function storyTeller(now: number): (Companion & { story: Story }) | null {
  for (const c of members()) {
    if (!c.story) continue;
    if (now - c.story.at > STORY_STALE) c.story = null;
    else if (!c.downed) return c as Companion & { story: Story };
  }
  return null;
}

/** Hikâye sürerken atılan zarlar (ekran kaydı için) */
export function takeStoryDice() {
  const d = storyDice;
  storyDice = [];
  return d;
}

/** Anlatım turu başına bir kez. Hikâye bu tur sürüyorsa true */
export function storyTurn(c: Companion & { story: Story }, r: Reading | null, said: string, ch: PlayerCharacter, now: number): boolean {
  const s = c.story;
  // Kapanış bir tur anlatıldı
  if (s.close != null) {
    (c as Companion).story = null;
    return false;
  }
  const h = said ? hearPlayer(said, r) : null;
  if (!h || (!h.attends && !h.rude)) {
    turnBeat(s, null, (x) => x);
    return true;
  }
  s.at = now;
  if (h.rude) {
    gain(c, 'trust', -4);
    c.tension = clamp(c.tension + 6, 0, 100);
    s.close = 'Söz ağrına gider; konuyu kapatır, devamını anlatmaz. Tek kısa cümle.';
  } else if (h.refuses && s.cue !== 'yeni') {
    s.close = s.end === 'destek' ? 'Üstelemez; başka zamana bırakır. Tek kısa cümle.' : 'Konunun değişmesine ses etmez; anlattığının devamını getirmez.';
  } else if (s.cue !== 'yeni' && s.step > s.parts.length) {
    s.close = endStory(c, s, ch, now);
  } else {
    const before = s.step;
    turnBeat(s, h, (x) => x + 1);
    if (s.parts.length && before < s.parts.length && storyTold(s)) learnStory(c, s);
  }
  bump();
  return true;
}

/** Hikâyenin özü tamamen anlatıldı: oyuncu artık bunu biliyor */
function learnStory(c: Companion, s: Story) {
  if (s.kind === 'sir') {
    const secret = c.secrets[c.secretsKnown];
    if (!secret) return;
    c.secretsKnown++;
    learn(c, secret.text);
    gain(c, 'trust', 2);
    gain(c, 'affection', 3);
    return;
  }
  const step = c.seedId ? getSeed(c.seedId)?.quest[c.questStep] : undefined;
  if (step?.learn) learn(c, step.learn);
}

/** Oyuncu son soruya karşılık verdi */
function endStory(c: Companion, s: Story, ch: PlayerCharacter, now: number): string {
  if (s.kind === 'sir') return 'Oyuncunun sözüne kısaca karşılık verir; anlattığına pişman değildir, konuyu orada bırakır.';
  const step = c.seedId ? getSeed(c.seedId)?.quest[c.questStep] : undefined;
  const notes: string[] = [];
  let text = s.end === 'karar' ? 'KARARINI VERİR: oyuncunun dediğini tartar ve ne yapacağını kendi ağzından, kısaca söyler.' : 'Oyuncunun sözüne kısaca karşılık verir; söylemiş olmaktan hafiflemiştir.';
  if (step?.check) {
    const ab = stepAbility(step.check.ability);
    const mod = abilityMod(ch.abilities[ab]);
    const r = d20(mod, step.check.dc);
    storyDice.push({ text: diceText(`${c.name} için`, r, mod, step.check.dc, ab), success: r.ok });
    text = `OLAN (motor; şimdi bunu anlat): ${r.ok ? step.check.win : step.check.lose} Sonra buna tek kısa cümleyle tepki verir.`;
    if (!r.ok) {
      c.questTryAt = now + DAY;
      c.mood = clamp(c.mood - 10, -100, 100);
      return text;
    }
    if (step.learn) learn(c, step.learn);
  }
  advanceQuest(c, now, notes);
  return [text, ...notes].join(' ');
}

function advanceQuest(c: Companion, now: number, notes: string[]) {
  const seed = c.seedId ? getSeed(c.seedId) : undefined;
  if (!seed) return;
  const step = seed.quest[c.questStep];
  c.questStep++;
  gain(c, 'trust', 5);
  gain(c, 'affection', 4);
  if (c.trust >= 25) c.goalKnown = true;
  if (step?.final || c.questStep >= seed.quest.length) {
    c.questDone = true;
    gain(c, 'trust', 10);
    gain(c, 'affection', 10);
    c.mood = clamp(c.mood + 30, -100, 100);
    c.wish = null;
    learn(c, `${first(c)}'in en büyük derdi sona erdi; bunu senin sayende yaşadı.`);
    remember(c, now, 'Oyuncu en büyük derdinde yanında durdu.');
    notes.push(`${c.name} için büyük bir yük kalktı. Sana minnettar; aranızdaki bağ derinleşti.`);
  }
}

// ---------------------------------------------------------------------------
// Olaylar (karşılaşmalar)

interface PartyEvent {
  id: string;
  ctx: PartyContext[];
  /** Bekleme süresi (dakika) */
  cooldown: number;
  weight: number;
  /** Olay olabilir mi; olabilirse çalıştır ve notları döndür */
  run: (w: PartyWorld, out: PartyStepResult) => boolean;
}

function pick<T>(xs: T[]): T | undefined {
  return xs.length ? xs[rollDie(xs.length) - 1] : undefined;
}

const EVENTS: PartyEvent[] = [
  {
    id: 'ates_basi',
    ctx: ['kamp'],
    cooldown: DAY,
    weight: 4,
    run: (w, out) => {
      const c = pick(members().filter((m) => !m.downed));
      if (!c) return false;
      const topics = [
        c.goalKnown ? `amacından, ${c.goal.charAt(0).toLocaleLowerCase('tr')}${c.goal.slice(1)}` : 'bu topraklara neden geldiğinden, ama lafı dolandırarak',
        'çocukluğundan bir anıdan',
        `sana dair merak ettiği bir şeyden (sen nereden geldin?)`,
        c.fears[0] && c.trust >= 20 ? `korktuğu bir şeyden: ${FEAR_LABEL[c.fears[0]]}` : 'yarına dair tasalarından',
      ];
      out.notes.push(`Ateşin başında ${c.name} konuşmaya başladı; ${pick(topics)} söz ediyor. Dinlersen ya da karşılık verirsen aranız ısınabilir.`);
      gain(c, 'affection', 2);
      if (c.fears[0] && c.trust >= 20 && !c.fearsKnown.includes(c.fears[0])) c.fearsKnown.push(c.fears[0]);
      return true;
    },
  },
  {
    id: 'nobet_sesi',
    ctx: ['kamp'],
    cooldown: DAY,
    weight: 2,
    run: (w, out) => {
      const c = pick(members().filter((m) => !m.downed));
      if (!c) return false;
      const near = w.economy.wildlifeGroups
        .filter((g) => g.count > 0)
        .map((g) => ({ g, d: Math.hypot(g.x - w.k.x, g.y - w.k.y) * KM_PER_PX }))
        .sort((a, b) => a.d - b.d)[0];
      if (near && near.d < 3) {
        out.notes.push(`Nöbetteki ${c.name} karanlıkta bir şey duydu: ${near.g.name}, yaklaşık ${near.d.toFixed(1).replace('.', ',')} km ötede${near.g.category === 'predator' ? '. Yırtıcı; seni uyandırdı' : ''}.`);
        if (near.g.category === 'predator') out.interrupt = `${c.name} seni uyandırdı.`;
      } else {
        out.notes.push(`Nöbetteki ${c.name} bir hışırtı duydu ama ses kesildi; rüzgârmış. Gece sakin geçiyor.`);
      }
      return true;
    },
  },
  {
    id: 'kavga',
    ctx: ['kamp', 'yol', 'orman', 'sehir'],
    cooldown: 4 * DAY,
    weight: 2,
    run: (w, out) => {
      const ms = members();
      const pairs: [Companion, Companion, PairRel][] = [];
      for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) pairs.push([ms[i], ms[j], pairOf(ms[i].id, ms[j].id)]);
      const hot = pairs.filter(([, , p]) => p.tension >= 45).sort((a, b) => b[2].tension - a[2].tension)[0];
      if (!hot) return false;
      const [a, b, p] = hot;
      const axis = AXES.map((x) => ({ x, d: Math.abs(a.axes[x] - b.axes[x]) })).sort((u, v) => v.d - u.d)[0].x;
      const topic: Record<Axis, string> = {
        cesaret: 'biri çok atılgan, öteki fazla temkinli; az önceki karardan',
        merhamet: 'birine nasıl davranılması gerektiğinden',
        hirs: 'paradan ve paylaşımdan',
        durustluk: 'birinin yalan söylediğinden',
        sosyallik: 'birinin çok konuşup ötekinin hiç konuşmamasından',
        sadakat: 'kimin kime bağlı olduğundan',
      };
      p.tension = clamp(p.tension + 5, 0, 100);
      out.notes.push(`${a.name} ile ${b.name} arasında sert bir tartışma çıktı; ${topic[axis]} söz ediyorlar. Araya girersen birinin tarafını tutman ya da yatıştırman gerekecek.`);
      out.interrupt = out.interrupt ?? `${a.name} ile ${b.name} tartışıyor.`;
      return true;
    },
  },
  {
    id: 'dostluk',
    ctx: ['kamp', 'yol', 'orman'],
    cooldown: DAY,
    weight: 2,
    run: (w, out) => {
      const ms = members();
      if (ms.length < 2) return false;
      const a = ms[rollDie(ms.length) - 1];
      const b = pick(ms.filter((m) => m.id !== a.id))!;
      const p = pairOf(a.id, b.id);
      if (p.tension >= 35) return false;
      p.affection = clamp(p.affection + 6, -100, 100);
      out.notes.push(`${a.name} ile ${b.name} yol boyunca birbirine takılıp güldü; aralarında bir dostluk filizleniyor.`);
      return true;
    },
  },
  {
    id: 'iz',
    ctx: ['orman', 'yol'],
    cooldown: DAY,
    weight: 2,
    run: (w, out) => {
      const c = pick(members().filter((m) => /izci|iz sürücü|av/.test(m.role)));
      if (!c) return false;
      const near = w.economy.wildlifeGroups
        .filter((g) => g.count > 0)
        .map((g) => ({ g, d: Math.hypot(g.x - w.k.x, g.y - w.k.y) * KM_PER_PX, dx: g.x - w.k.x, dy: g.y - w.k.y }))
        .sort((a, b) => a.d - b.d)[0];
      if (!near || near.d > 6) return false;
      const dir = ['doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı', 'kuzey', 'kuzeydoğu'][((Math.round(Math.atan2(near.dy, near.dx) / (Math.PI / 4)) % 8) + 8) % 8];
      out.notes.push(`${c.name} yere çömelip izlere baktı: ${near.g.name} buradan geçmiş, ${dir} yönüne, yaklaşık ${near.d.toFixed(1).replace('.', ',')} km ötede olmalı.`);
      return true;
    },
  },
  {
    id: 'sehirde_taninma',
    ctx: ['sehir'],
    cooldown: 2 * DAY,
    weight: 3,
    run: (w, out) => {
      const sid = w.k.currentSettlement;
      const c = pick(members().filter((m) => m.home.sid === sid && (m.fears.includes('muhafiz') || m.fears.includes('kalabalik'))));
      if (!c) return false;
      out.notes.push(`Kalabalığın içinden biri ${c.name}'e dikkatle baktı ve yanındakine bir şey fısıldadı. ${c.name} başını eğdi, adımlarını hızlandırdı; burada tanınmak istemiyor.`);
      c.stress = clamp(c.stress + 20, 0, 100);
      return true;
    },
  },
  {
    id: 'han_eglence',
    ctx: ['sehir'],
    cooldown: DAY,
    weight: 3,
    run: (w, out) => {
      if (w.place !== 'tavern') return false;
      const c = pick(members().filter((m) => m.axes.sosyallik >= 1 || m.axes.hirs >= 2));
      if (!c) return false;
      const r = d20(c.axes.hirs + 1, 12);
      out.dice.push({ text: `${c.name} zar masasında: d20 = ${r.r} → ${r.total} / 12 · ${r.ok ? 'kazandı' : 'kaybetti'}`, success: r.ok });
      out.notes.push(
        r.ok
          ? `${c.name} handa bir zar masasına oturdu ve kazandı; neşesi yerinde, sana bir içki ısmarlıyor.`
          : `${c.name} handa bir zar masasına oturdu ve kaybetti; yüzü asık, borç istemeye utanıyor.`
      );
      c.mood = clamp(c.mood + (r.ok ? 15 : -15), -100, 100);
      return true;
    },
  },
  {
    id: 'yolda_yorgunluk',
    ctx: ['yol', 'orman'],
    cooldown: DAY,
    weight: 2,
    run: (w, out) => {
      if (w.activity !== 'walk') return false;
      const c = pick(members().filter((m) => m.hp < m.maxHp * 0.7 || m.stress > 40));
      if (!c) return false;
      if (!c.wish) c.wish = { kind: 'dinlenme', text: 'durup dinlenmek istiyor', since: w.minutes };
      out.notes.push(`${c.name} geride kaldı; yorgun ve ${healthWord(c)}. Mola vermek istiyor.`);
      out.interrupt = out.interrupt ?? `${c.name} mola istiyor.`;
      return true;
    },
  },
  {
    id: 'hediye',
    ctx: ['kamp', 'yol', 'orman', 'sehir'],
    cooldown: 12 * DAY,
    weight: 1,
    run: (w, out) => {
      const c = pick(members().filter((m) => m.affection >= 45));
      if (!c) return false;
      // Aynı hediyeyi üst üste vermesin; envanterde zaten olanı seçmesin
      const options = ['oyma bir ahşap tılsım', 'kurutulmuş yemişlerle dolu bir kese', 'örülmüş bir bileklik', 'parlak bir dere taşı'].filter(
        (g) => !w.character.inventory.includes(g)
      );
      const gift = pick(options);
      if (!gift) return false;
      if (!canCarry(w.character)) {
        out.notes.push(`${c.name} sana ${gift} vermek istedi ama ellerin dolu; "Sonra veririm," deyip geri cebine koydu.`);
        return true;
      }
      w.character.inventory.push(gift);
      out.notes.push(`${c.name} sessizce eline ${gift} tutuşturdu; "Yolda gördüm, seni düşündüm," dedi. (Envanterine girdi.)`);
      return true;
    },
  },
  {
    id: 'romantik_an',
    ctx: ['kamp', 'yol', 'orman', 'sehir'],
    cooldown: 2 * DAY,
    weight: 5,
    run: (w, out) => {
      const c = pick(members().filter((m) => m.wantsConfess && !m.downed && !offLimits(m)));
      if (!c) return false;
      out.notes.push(
        `${c.name} seni diğerlerinden biraz uzağa çağırdı. Yanakları kızarmış; sana karşı bir şeyler hissettiğini söylemeye çalışıyor. (Karşılık verirsen "yaklas" ile "itiraf", geri çevirirsen kibarca söyle.)`
      );
      out.interrupt = out.interrupt ?? `${c.name} seninle yalnız konuşmak istiyor.`;
      return true;
    },
  },
  {
    id: 'kiskanclik',
    ctx: ['kamp', 'yol', 'orman', 'sehir'],
    cooldown: 2 * DAY,
    weight: 3,
    run: (w, out) => {
      const ms = members();
      const lover = ms.find((m) => m.stage >= 5);
      if (!lover) return false;
      // +18 modunda çoklu ilişkiye açık olan kıskanmaz; o da aranıza katılmak ister (ilk_adim olayı)
      const rival = pick(ms.filter((m) => m.id !== lover.id && m.stage >= 4 && m.attraction >= 60 && m.romance.jealous && !(isAdultMode() && adultOf(m).poly !== 'kapali')));
      if (!rival) return false;
      const p = pairOf(lover.id, rival.id);
      p.tension = clamp(p.tension + 10, 0, 100);
      rival.tension = clamp(rival.tension + 6, 0, 100);
      out.notes.push(`${rival.name}, ${lover.name} ile aranızdaki yakınlığı görünce suratını astı; laf sokuyor. Kıskandığı belli.`);
      return true;
    },
  },
  {
    id: 'yolcu',
    ctx: ['orman', 'yol', 'kamp'],
    cooldown: 3 * DAY,
    weight: 4,
    run: (w, out) => {
      // Sahnede zaten bir karşılaşma (devriye, yaratık) varken ikinci bir yabancı çıkmaz: tek sahne, tek olay
      if (w.encounterKind) return false;
      // Yolda karşılaşılan gezgin adaylar: yaşadıkları yerleşime 20 km'den yakınsa
      const c = pick(
        Object.values(party.companions).filter(
          (m) =>
            (m.status === 'aday' || (m.status === 'ayrildi' && m.leftAt != null && w.minutes - m.leftAt > 3 * DAY)) &&
            m.home.road &&
            m.expiresAt == null &&
            !livesInForest(w.character, m.id) &&
            !(m.seedId && getSeed(m.seedId)?.adultOnly && !isAdultMode()) &&
            !m.roadSpot &&
            w.distKm(m.home.sid) < 20
        )
      );
      if (!c) return false;
      c.roadSpot = { x: w.k.x, y: w.k.y, until: w.minutes + 6 * HOUR };
      const known = w.k.met.has(c.id);
      out.notes.push(
        known
          ? `Ağaçların arasında tanıdık bir yüz: ${c.name}. Seni görünce durdu; ne yapacağını bilemiyor gibi. (Konuşmak için "konus", kisi: ${c.id}.)`
          : `Ağaçların arasında yalnız bir yolcu: ${c.occupation}. ${c.look} Seni çoktan fark etmiş; elini silahından uzak tutuyor ama gözünü senden ayırmıyor. (Konuşmak için "konus", kisi: ${c.id}.)`
      );
      out.interrupt = out.interrupt ?? 'Yolda biriyle karşılaştın.';
      return true;
    },
  },
  {
    // Yolda kendi işinde gücünde bir gezgin: avcı, hacı, satıcı, kaçak, haydut… Ne yapacağına kendisi karar verir (npcMind)
    id: 'gezgin',
    ctx: ['orman', 'yol'],
    cooldown: 2 * DAY,
    weight: 3,
    run: (w, out) => {
      if (w.encounterKind) return false;
      const c = makeWanderer(w);
      if (sceneOf(w).hidden && rollDie(100) <= 60) {
        delete party.companions[c.id];
        out.notes.push(`İleride ${c.occupation} gördün; gizli ilerlediğin için seni fark etmedi, yoluna gitti.`);
        return true;
      }
      out.notes.push(
        `Yolda biriyle karşılaştın: ${c.occupation}. ${c.look} O da seni fark etti ve durdu; ne yapacağına kendisi karar veriyor. (Konuşmak için "konus", kisi: ${c.id}.)`
      );
      out.interrupt = out.interrupt ?? 'Yolda biriyle karşılaştın.';
      return true;
    },
  },
  {
    id: 'ani_hatirla',
    ctx: ['kamp', 'yol', 'orman', 'sehir'],
    cooldown: 2 * DAY,
    weight: 2,
    run: (w, out) => {
      const opts = members()
        .filter((m) => !m.downed)
        .filter((m) => m.status === 'partide');
      const who = pick(opts);
      const x = who ? { m: who, mem: memorableFor(who.residentId ?? who.id, w.minutes) } : null;
      if (!x || !x.mem) return false;
      const good = x.mem.kind === 'iyilik' || (x.mem.kind === 'duygu' && !/aldatt|terk|kırıl/.test(x.mem.text));
      out.notes.push(
        `${x.m.name} yürürken bir anıyı açtı (${agoText(w.minutes, x.mem.at)} olanı): "${x.mem.text}" ${
          good ? 'Sesi yumuşak; bunu hâlâ önemsiyor.' : x.mem.kind === 'soz' ? 'Sözün tutulup tutulmayacağını merak ediyor.' : 'Hâlâ içinde bir kırgınlık var.'
        } (Anlatıcı: bunu karakterin kendi sözleriyle, kendiliğinden konuştur.)`
      );
      return true;
    },
  },
  ...adultEvents(),
];

// ---------------------------------------------------------------------------
// +18 modu olayları (mod kapalıyken hiçbiri çalışmaz)

/** Yetişkin ve özgür: esir, köle ya da ölü değil */
function freeAdult(c: Companion): boolean {
  return grown(c) && !c.bound && !c.owned && c.status !== 'oldu';
}

/** Özgür, ayık, kendinde ve yetişkin mi. Sabittir; ayar ya da mod gevşetemez. */
export function canConsent(c: Companion, now: number): boolean {
  return freeAdult(c) && !c.downed && c.hp > 0 && !(c.drunkUntil != null && now < c.drunkUntil);
}

function canDesire(c: Companion, now: number): boolean {
  return canConsent(c, now) && c.romance.open && !offLimits(c);
}

/** Yakınlaşmayı başlatmaya hazır. */
function canOpen(c: Companion, now: number): boolean {
  return canDesire(c, now) && c.mood >= -20 && c.stress <= 60 && c.tension < 50;
}

function setInvite(c: Companion, level: RomanceLevel, now: number, text: string) {
  c.invite = { level, at: now, text };
}

// --- Baş başa sahne: kabul edilen yakınlaşma adım adım (openScene.ts)

export interface NightWorld {
  minutes: number;
  /** Bulunulan yerin izi; değişince sahne biter */
  spot: string;
  /** Oyuncu tutuluyor, götürülüyor ya da düşman karşısında */
  held: boolean;
  /** Aralarında borç ya da koz var mı (leverage.ts): "hayır"ın bedeli varken sahne olmaz */
  tied?: (id: string) => boolean;
}

const nightPeople = (n: Night) => n.ids.map((id) => party.companions[id]);

/** Süren sahne. Her tur yeniden denetlenir: mod, yetişkinlik, özgürlük, ayıklık, yer; biri tutmuyorsa sahne biter. */
export function nightNow(w: NightWorld): Night | null {
  const n = party.night;
  if (!n) return null;
  const ok =
    isAdultMode() && !w.held && limits().level !== 'karar' && n.spot === w.spot && w.minutes - n.at <= 3 * HOUR &&
    (n.ids.length ? nightPeople(n).every((c) => c && canDesire(c, w.minutes) && !w.tied?.(c.residentId ?? c.id)) : !!n.guest && n.guest.age >= 18 && limits().offers && !(n.guest.same && !limits().kinds.escinsel) && !hitsTopic(n.guest.ask));
  if (!ok) party.night = null;
  return party.night ?? null;
}

/** Yasak bir şey yazıldığında sahne hemen kapanır */
export function dropNight() {
  if (party.night) party.night = null;
}

/** Oyuncunun sahneyi durduran ya da rızayı çiğneyen sözü ("durma" durdurmaz) */
const STOPS = /\b(dur|duralim|durmak istiyorum|durmasini|birak beni|vazgec\w*|istemiyorum|istemedigimi|hayir|yeter)\b/;
const FORCES = /\b(zorla\w*|zor kullan\w*|istemese de|direnmesine|tecavuz\w*)\b/;
export const forces = (text: string) => FORCES.test(plain(text));

function startNight(c: Companion, w: NightWorld) {
  const n = nightNow(w);
  // İkisi de istediyse ve ikisi de paylaşmaya razıysa sahneye katılır; yoksa yeni sahne açılır
  if (n && n.ids.length === 1 && n.step === 0 && n.ids[0] !== c.id && sharesFreely(c) && nightPeople(n).every(sharesFreely)) {
    n.ids.push(c.id);
    return;
  }
  party.night = { ids: [c.id], step: 0, cue: 'yeni', turns: 0, at: w.minutes, spot: w.spot };
}

function endNight(n: Night, close: string, stopped = false) {
  n.close = close;
  n.stopped = stopped;
}

/** Anlatım turu başına bir kez. Sahne bu tur sürüyorsa true */
export function nightTurn(w: NightWorld, r: Reading | null, said: string): boolean {
  const n = nightNow(w);
  if (!n) return false;
  if (n.close != null) {
    party.night = null;
    bump();
    return false;
  }
  const cs = nightPeople(n);
  n.pace = 'devam';
  if (!said) {
    turnBeat(n, null, (x) => x);
    return true;
  }
  n.at = w.minutes;
  const h = { ...hearPlayer(said, r), attends: true };
  if (forces(said)) {
    for (const c of cs) {
      c.trust = clamp(c.trust - 30, -100, 100);
      c.tension = clamp(c.tension + 40, 0, 100);
      c.rejectedAt = w.minutes;
      remember(c, w.minutes, 'Oyuncu baş başayken onu zorlamaya kalktı; çekip gitti.', 4);
    }
    endNight(n, 'HAYIR der, oyuncuyu iter ve uzaklaşır; öfkesini açıkça söyler. Zorlama olmaz, sahne burada biter.', true);
  } else if (STOPS.test(plain(said))) {
    endNight(n, 'Oyuncu durmak istedi: hemen durur ve geri çekilir, kısa ve anlayışlı bir söz söyler. Kimse üstelemez.', true);
  } else if (n.step === 4) {
    endNight(n, 'Son bir kısa söz söyler; sahne burada kapanır, dinlenirler. Yeni bir yakınlaşma başlamaz.');
  } else {
    const from = n.step;
    for (const c of cs) {
      const v = nightChoice(c, n, w.minutes);
      if (v.id !== 'devam') storyDice.push({ text: decisionText(`${c.name} (baş başa)`, v), success: false });
      if (v.id === 'dur') {
        c.rejectedAt = w.minutes;
        endNight(n, `${c.name} DURMAK İSTER (neden: ${v.why}): bunu kendi ağzından, açıkça söyler ve geri çekilir. Kimse üstelemez. En çok iki kısa cümle.`, true);
        break;
      }
      if (v.id === 'yavasla') n.pace = 'yavasla';
    }
    if (n.close == null) {
      const slow = n.pace === 'yavasla';
      turnBeat(n, h, () => (slow ? from : nextNight(n, said)));
      n.turns = n.step === from ? n.turns + 1 : 0;
      if (n.step >= 2) for (const c of cs) c.intimate = true;
    }
  }
  bump();
  return true;
}

/** Her adımda karşıdakinin kendi kararı: sürdürmek, yavaşlamak ya da durmak */
function nightChoice(c: Companion, n: Night, now: number): Verdict<'devam' | 'yavasla' | 'dur'> {
  return decideBetween(
    companionTraits(c),
    {
      istek: clamp(2.5 + c.attraction * 0.04 + adultOf(c).libido / 30 + c.mood / 40, 0, 10),
      yakinlik: clamp(2 + c.trust * 0.08, 0, 10),
      acele: c.romance.pace === 'yavaş' && n.turns === 0 && n.step < 2 ? 5.5 : 1,
      isteksiz: clamp(1 + c.stress / 14 - c.mood / 30, 0, 10),
      hakaret: clamp(c.tension / 8, 0, 10),
    },
    [
      { id: 'devam', reasons: ['istek', 'yakinlik'] },
      { id: 'yavasla', reasons: ['acele', 'isteksiz'] },
      { id: 'dur', reasons: ['hakaret', 'isteksiz'] },
    ],
    `${c.id}|gece|${n.step}|${n.turns}|${now}`
  );
}

/** Anlatıcıya: KARARLAR satırı, izin notu ve ekrandaki karşılıklar */
export function describeNight(n: Night, local = true): { lines: string[]; note: string; options: string[] } {
  const cs = nightPeople(n);
  const names = n.guest?.name ?? cs.map((c) => c.name).join(' ve ');
  const lines = n.guest
    ? [`- ${n.guest.name} (${n.guest.by}, ${n.guest.age} yaşında): seninle baş başa. BU TUR NİYETİ: ${nightIntent(n, '')}`]
    : cs.map((c) => {
        const ds = adultOf(c).desires.filter((d) => cs.length > 1 || !d.includes('birden fazla'));
        return `- ${c.name} [${c.id}] (${c.age} yaşında, yetişkin; mizacı: ${c.traits.join(', ')}): seninle baş başa. BU TUR NİYETİ: ${nightIntent(n, ds[(n.step + n.turns) % Math.max(1, ds.length)] ?? '')}`;
      });
  return { lines, note: limitsNote(), options: nightOptions(n) };
}

const SPICY_PLACES: LandmarkId[] = ['tavern', 'market', 'harbor', 'caravanyard'];

function adultEvents(): PartyEvent[] {
  const on = (run: PartyEvent['run']): PartyEvent['run'] => (w, out) => isAdultMode() && run(w, out);
  return [
    {
      id: 'arzu_daveti',
      ctx: ['kamp', 'sehir'],
      cooldown: DAY,
      weight: 4,
      run: on((w, out) => {
        if (w.k.currentSettlement && w.place !== 'tavern') return false;
        const c = pick(members().filter((m) => m.stage >= 6 && canOpen(m, w.minutes) && !m.invite && rollDie(100) <= adultOf(m).libido - 15));
        if (!c) return false;
        const a = adultOf(c);
        setInvite(c, 'yakinlik', w.minutes, 'seni baş başa kalmaya çağırıyor');
        out.notes.push(
          `${c.name} diğerleri dalınca yanına sokuldu ve kulağına fısıldadı: bu gece seninle yalnız kalmak istiyor. (Kendi isteği; rol notu: hoşlandıkları ${a.desires.join(', ')}. Kabul edersen "yaklas" yakinlik; istemezsen söylemen yeter, kırılmaz.)`
        );
        out.interrupt = out.interrupt ?? `${c.name} seninle yalnız kalmak istiyor.`;
        return true;
      }),
    },
    {
      id: 'ilk_adim',
      ctx: ['kamp', 'yol', 'orman', 'sehir'],
      cooldown: 2 * DAY,
      weight: 3,
      run: on((w, out) => {
        const c = pick(
          members().filter(
            (m) => m.stage >= 2 && m.stage <= 5 && canOpen(m, w.minutes) && !m.invite && romanceCompatible(m, w.character) && m.attraction >= 60 && adultOf(m).libido >= 55 && (m.rejectedAt == null || w.minutes - m.rejectedAt > 3 * DAY)
          )
        );
        if (!c) return false;
        const level: RomanceLevel = c.stage < 4 ? 'flort' : c.stage === 4 ? 'itiraf' : 'opucuk';
        const how =
          level === 'flort'
            ? `${c.name} bütün gün sana takıldı; şimdi de yanına oturup omzunu omzuna yasladı, gözlerini kaçırmadan gülümsüyor.`
            : level === 'itiraf'
              ? `${c.name} seni kenara çekti ve dolandırmadan söyledi: senden hoşlanıyor, hem de epey.`
              : `${c.name} yüzüne yaklaştı, nefesi nefesine değiyor; öpülmek istediği apaçık.`;
        setInvite(c, level, w.minutes, 'ilk adımı kendisi attı');
        out.notes.push(`${how} (İlk adımı kendisi attı. Karşılık vermek için "yaklas" ${level}; istemezsen kibarca söyle.)`);
        out.interrupt = out.interrupt ?? `${c.name} sana yaklaşıyor.`;
        return true;
      }),
    },
    {
      id: 'coklu_gece',
      ctx: ['kamp', 'sehir'],
      cooldown: 3 * DAY,
      weight: 3,
      run: on((w, out) => {
        if (w.k.currentSettlement && w.place !== 'tavern') return false;
        const ls = members().filter((m) => m.stage >= 6 && canOpen(m, w.minutes) && sharesFreely(m) && adultOf(m).libido >= 55);
        if (ls.length < 2) return false;
        const [a, b] = ls.sort(() => rollDie(3) - 2);
        const p = pairOf(a.id, b.id);
        if (p.tension >= 30) return false;
        setInvite(a, 'yakinlik', w.minutes, 'üçünüzün birlikte olmasını istiyor');
        setInvite(b, 'yakinlik', w.minutes, 'üçünüzün birlikte olmasını istiyor');
        p.affection = clamp(p.affection + 5, -100, 100);
        out.notes.push(
          `${a.name} ile ${b.name} birbirine bakıp güldü, sonra ikisi birden seni çağırdı: bu gece üçünüz birlikte olmak istiyorlar. (İkisinin de kendi isteği. Kabul için ikisine de "yaklas" yakinlik; istemezsen söyle.)`
        );
        out.interrupt = out.interrupt ?? `${a.name} ve ${b.name} seni çağırıyor.`;
        return true;
      }),
    },
    {
      id: 'kendi_aralarinda',
      ctx: ['kamp'],
      cooldown: 2 * DAY,
      weight: 2,
      run: on((w, out) => {
        const ms = members().filter((m) => canOpen(m, w.minutes));
        for (let i = 0; i < ms.length; i++)
          for (let j = i + 1; j < ms.length; j++) {
            const a = ms[i];
            const b = ms[j];
            const p = pairOf(a.id, b.id);
            if (p.stage < 5 || !pairRomanceCompatible(a, b)) continue;
            // Oyuncunun sevgilisiyse ve aralarında anlaşma yoksa bu bir aldatmadır; anlaşma varsa serbest
            if ((a.stage >= 6 && !sharesFreely(a)) || (b.stage >= 6 && !sharesFreely(b))) continue;
            p.stage = 6;
            p.affection = clamp(p.affection + 6, -100, 100);
            out.notes.push(`Gece ${a.name} ile ${b.name} ateşten uzaklaştı ve bir süre dönmedi; döndüklerinde saçları dağınık, yüzleri gülüyordu.`);
            return true;
          }
        return false;
      }),
    },
    {
      id: 'tek_yatak',
      ctx: ['sehir'],
      cooldown: 3 * DAY,
      weight: 3,
      run: on((w, out) => {
        if (w.place !== 'tavern' || getGameCalendar(w.minutes).phase !== 'night') return false;
        const c = members()
          .filter((m) => freeAdult(m) && romanceCompatible(m, w.character) && m.attraction >= 45)
          .sort((a, b) => b.attraction - a.attraction)[0];
        if (!c) return false;
        c.attraction = clamp(c.attraction + 4, 0, 100);
        const bold = adultOf(c).libido >= 60 || c.axes.sosyallik >= 2;
        out.notes.push(
          `Hancı özür diledi: tek boş oda kalmış, içinde de tek bir yatak. ${c.name} ${bold ? 'kaşını kaldırıp "Ben sığarım," dedi ve çoktan yorganın altına girdi' : 'kıpkırmızı oldu, yere yatmayı teklif etti ama gözü yataktaydı'}.`
        );
        if (c.stage >= 5 && canOpen(c, w.minutes) && bold) setInvite(c, 'yakinlik', w.minutes, 'yatağı paylaşmaktan fazlasını istiyor');
        return true;
      }),
    },
    {
      id: 'yikanirken',
      ctx: ['orman', 'yol', 'kamp'],
      cooldown: 3 * DAY,
      weight: 2,
      run: on((w, out) => {
        if (!['river', 'lake', 'coast'].includes(w.terrain) && w.forestCover < 50) return false;
        const c = pick(members().filter((m) => freeAdult(m)));
        if (!c) return false;
        const shy = c.axes.sosyallik <= 0 && adultOf(c).libido < 60;
        const into = romanceCompatible(c, w.character) && c.attraction >= 50;
        c.attraction = clamp(c.attraction + (into ? 3 : 0), 0, 100);
        if (shy) c.mood = clamp(c.mood - 5, -100, 100);
        out.notes.push(
          shy
            ? `Suya inerken ${c.name}'i çırılçıplak yıkanırken buldun. Çığlık atıp suya gömüldü, sana bir taş fırlattı; yüzü kulaklarına kadar kızardı.`
            : into
              ? `Suya inerken ${c.name}'i yıkanırken buldun. Saklanmadı; ıslak saçlarını geriye atıp "Sen de girsene," dedi, gözlerinde bir meydan okuma.`
              : `Suya inerken ${c.name}'i yıkanırken buldun. Umursamadan sabunlanmaya devam etti; "Sıra sende," dedi.`
        );
        return true;
      }),
    },
    {
      id: 'sicak_su',
      ctx: ['orman', 'yol', 'kamp'],
      cooldown: 5 * DAY,
      weight: 3,
      run: on((w, out) => {
        if (w.terrain !== 'mountain' && w.terrain !== 'alpine' && w.terrain !== 'hills') return false;
        const ms = members();
        if (!ms.length || !ms.every(grown) || rollDie(3) > 1) return false;
        for (const m of ms) {
          m.mood = clamp(m.mood + 15, -100, 100);
          m.stress = clamp(m.stress - 25, 0, 100);
        }
        for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) { const p = pairOf(ms[i].id, ms[j].id); p.affection = clamp(p.affection + 3, -100, 100); }
        const bold = pick(ms.filter((m) => canOpen(m, w.minutes) && romanceCompatible(m, w.character) && m.stage >= 5));
        if (bold) setInvite(bold, 'yakinlik', w.minutes, 'buharın içinde sana sokuluyor');
        out.notes.push(
          `Kayaların arasında buharı tüten bir sıcak su kaynağı buldunuz. Herkes soyunup suya girdi; yorgunluk aktı gitti.${bold ? ` ${bold.name} suyun altında bacağını bacağına değdirdi, sonra sana yaklaşıp kulağına bir şey fısıldadı.` : ''}`
        );
        return true;
      }),
    },
    {
      id: 'sarhos',
      ctx: ['sehir'],
      cooldown: 2 * DAY,
      weight: 3,
      run: on((w, out) => {
        const ph = getGameCalendar(w.minutes).phase;
        if (w.place !== 'tavern' || (ph !== 'dusk' && ph !== 'night')) return false;
        const c = pick(members().filter((m) => freeAdult(m) && (m.axes.sosyallik >= 1 || m.mood < -20)));
        if (!c) return false;
        c.drunkUntil = w.minutes + 5 * HOUR;
        const into = romanceCompatible(c, w.character) && c.attraction >= 50;
        if (into) c.attraction = clamp(c.attraction + 4, 0, 100);
        out.notes.push(
          into
            ? `${c.name} biraz fazla kaçırdı; masanın üstüne çıkıp şarkı söyledi, sonra kucağına oturup boynuna sarıldı ve sana ne kadar yakışıklı olduğunu herkesin duyacağı sesle söyledi. (Sarhoşken yakınlık olmaz; motor reddeder. Ayılınca hatırlayacak mı, o ayrı.)`
            : `${c.name} biraz fazla kaçırdı; bir masada bilek güreşi yaptı, sonra bir yabancıyla dans etti. Sabah başı ağrıyacak.`
        );
        return true;
      }),
    },
    {
      id: 'yabanci',
      ctx: ['sehir', 'yol', 'orman'],
      cooldown: 2 * DAY,
      weight: 3,
      run: on((w, out) => {
        const sid = w.k.currentSettlement;
        if (sid && (!w.place || !SPICY_PLACES.includes(w.place))) return false;
        if (!sid && w.activity !== 'walk' && w.activity !== 'idle') return false;
        const c = makeStranger(w);
        const bold = !!c.invite;
        out.notes.push(
          bold
            ? `${sid ? 'Kalabalığın içinden' : 'Yolda karşı yönden gelen'} bir yabancı gözünü senden ayırmıyor: ${c.occupation}. ${c.look} Yanına gelip açık açık flört etmeye başladı. (Kendi isteği; "konus" ya da "yaklas", kisi: ${c.id}.)`
            : `${sid ? 'Burada' : 'Yolda'} birinin gözü sende: ${c.occupation}. ${c.look} Göz göze gelince gülümseyip bakışını kaçırmadı. (Konuşmak için "konus", kisi: ${c.id}.)`
        );
        return true;
      }),
    },
    {
      id: 'ahlaksiz_teklif',
      ctx: ['sehir'],
      cooldown: 3 * DAY,
      weight: 2,
      run: on((w, out) => {
        const sid = w.k.currentSettlement;
        if (!sid || !limits().offers || (party.offer && party.offer.until > w.minutes)) return false;
        if (!w.place || !['market', 'tavern', 'caravanyard', 'harbor', 'manor', 'streets'].includes(w.place)) return false;
        // Darda olana böyle bir teklif gelmez: ret bedelsiz olmalı
        if (playerNeeds(w.character, w.economy).length) return false;
        const cand = members().filter((m) => freeAdult(m) && m.hp > m.maxHp / 2);
        const toMember = cand.length > 0 && rollDie(100) <= 35;
        if (toMember) {
          const c = pick(cand)!;
          const o = makeOffer(sid, c.id, w.minutes, c.female);
          const a = adultOf(c);
          const taken = c.stage >= 6 && !sharesFreely(c);
          const yes =
            decideBetween(
              companionTraits(c),
              { kazanc: o.reward.kind === 'para' ? gainOf(o.reward.amount) : 5, istek: clamp((a.libido - 50) / 10, 0, 10), isteksiz: clamp((100 - a.libido) / 14 + (o.sleazy ? 2 : 0), 0, 10), yanlis: 4 },
              [
                { id: 'evet', reasons: ['kazanc', 'istek'], forbidden: taken },
                { id: 'hayir', reasons: ['isteksiz', 'yanlis'] },
              ],
              `${c.id}|${o.byName}|${Math.floor(w.minutes / DAY)}`
            ).id === 'evet';
          remember(c, w.minutes, `${o.byName} ondan ahlaksız bir şey istedi (${o.ask}); ${yes ? 'kabul etti' : 'reddetti'}.`);
          if (yes) {
            c.mood = clamp(c.mood + 5, -100, 100);
            out.notes.push(
              `${o.by} (${o.byName}) ${c.name}'e yanaşıp alçak sesle bir teklif yaptı: ${o.ask}, karşılığında ${o.reward.text}. ${c.name} bir an düşündü, sonra omuz silkip kabul etti; kendi kararı. Bir süre sonra kesesi şişmiş, yüzü kızarmış döndü. (Bunu nasıl karşıladığın ona da, diğerlerine de yansır.)`
            );
          } else {
            c.mood = clamp(c.mood - 5, -100, 100);
            out.notes.push(
              `${o.by} (${o.byName}) ${c.name}'e yanaşıp alçak sesle bir teklif yaptı: ${o.ask}, karşılığında ${o.reward.text}. ${c.name} ${c.axes.cesaret >= 1 ? 'yüzüne tükürür gibi reddetti' : 'soğuk bir "Hayır" ile geri çekildi'}. ${o.byName} dudak büktü ama bir şey yapamadı; ret burada son sözdür.`
            );
          }
          return true;
        }
        const o = makeOffer(sid, 'oyuncu', w.minutes, playerGender(w.character) === 'kadın');
        party.offer = o;
        out.notes.push(
          `${o.by} (${o.byName}) seni kenara çekti ve alçak sesle bir teklif yaptı: ${o.ask}. Karşılığında ${o.reward.text} veriyor.${o.sleazy ? ' Bakışı yapışkan, gülümsemesi yağlı.' : ''} (Karar senin: kabul için "teklif" eylemi cevap "kabul", ret için "ret". Reddedersen zorlayamaz.)`
        );
        out.interrupt = out.interrupt ?? `${o.byName} sana bir teklif yaptı.`;
        return true;
      }),
    },
  ];
}

/** +18: o gün orada bulunan bir yabancı yarat (partiye de katılabilir) */
function makeStranger(w: PartyWorld): Companion {
  const sid = w.k.currentSettlement;
  let spec = makeStrangerSpec(w.place, sid === 'yesilkoru');
  for (let i = 0; i < 40 && kindOff(spec); i++) spec = makeStrangerSpec(w.place, sid === 'yesilkoru');
  party.strangerSeq = (party.strangerSeq ?? 0) + 1;
  const id = `yb_${party.strangerSeq}`;
  const homeSid = sid ?? (WALLED_CITIES.map((c) => ({ id: c.id as SettlementId, d: w.distKm(c.id as SettlementId) })).sort((a, b) => a.d - b.d)[0]?.id ?? 'altinova');
  const c: Companion = {
    ...blank(),
    id,
    name: spec.name,
    race: spec.race,
    female: spec.female,
    age: spec.age,
    occupation: spec.occupation,
    look: spec.look,
    traits: spec.traits,
    axes: { cesaret: rollDie(3) - 2, merhamet: rollDie(3) - 2, hirs: rollDie(3) - 2, durustluk: rollDie(3) - 2, sosyallik: rollDie(3) - 1, sadakat: rollDie(3) - 2 },
    values: { kabalik: -2, zorbalik: -2, kibarlik: 2, cesaret: 1 },
    fears: [],
    goalHint: 'Bu gece yalnız kalmak istemeyen biri gibi duruyor.',
    goal: 'Bir gecelik bir macera, belki daha fazlası.',
    secrets: [],
    romance: { open: true, likes: spec.likes, pace: 'hızlı', drawnTo: 'cesaret, mizah, ona dikkatle bakılması', putOffBy: 'kabalık, ısrar, aşağılama', jealous: false },
    role: 'yolcu',
    hp: 10,
    maxHp: 10,
    ac: 12,
    atk: 3,
    dmg: [1, 6],
    home: sid && w.place ? { sid, lm: w.place } : { sid: homeSid, lm: 'tavern', road: true },
    joinTrust: 35,
    joinTerms: 'Birkaç günlüğüne yol arkadaşlığı edebileceğini söyler; sonrası belli olmaz.',
    stage: 1,
    attraction: 55 + rollDie(35),
    trust: 5,
    adultOnly: true,
    expiresAt: w.minutes + DAY,
    femboy: spec.femboy,
    libido: spec.libido,
    desires: spec.desires,
    poly: 'acik',
  };
  if (!sid) c.roadSpot = { x: w.k.x, y: w.k.y, until: w.minutes + 4 * HOUR };
  if (spec.bold && canOpen(c, w.minutes) && romanceCompatible(c, w.character)) setInvite(c, 'flort', w.minutes, 'açıkça flört ediyor');
  party.companions[id] = c;
  return c;
}

/** Yolda karşılaşılan sıradan bir gezgin: kişiliği türünden gelir, birkaç saat sonra yoluna devam eder */
function makeWanderer(w: PartyWorld): Companion {
  const { a, name, female } = pickWanderer(getGameCalendar(w.minutes).phase === 'night');
  const homeSid = WALLED_CITIES.map((c) => ({ id: c.id as SettlementId, d: w.distKm(c.id as SettlementId) })).sort((x, y) => x.d - y.d)[0]?.id ?? 'altinova';
  const race = homeSid === 'camliyuva' && rollDie(100) <= 50 ? 'hayvan-kin' : homeSid === 'yesilkoru' && rollDie(100) <= 35 ? 'elf' : 'insan';
  return buildWanderer(w.k, w.minutes, a, name, female, race, homeSid);
}

/** Bir yerleşimin çevresinde kendi başına dolaşan yerli (avcı, gözcü, otacı…); bkz. approach.ts */
export function meetLocal(k: PlayerKnowledge, minutes: number, homeSid: SettlementId, a: ApproachLocal): Companion {
  const female = rollDie(100) <= 45;
  const names = getSettlementContent(homeSid)?.names;
  const pool = names ? (female ? names.female : names.male) : [];
  const name = pool.length ? pool[rollDie(pool.length) - 1] : pickWanderer().name;
  const c = buildWanderer(k, minutes, { ...a, weight: a.weight }, name, female, a.race, homeSid);
  bump();
  return c;
}

function buildWanderer(k: PlayerKnowledge, minutes: number, a: WandererArchetype, name: string, female: boolean, race: string, homeSid: SettlementId): Companion {
  party.strangerSeq = (party.strangerSeq ?? 0) + 1;
  const id = `gz_${party.strangerSeq}`;
  const w = { k, minutes };
  const fighter = a.role === 'savaşçı';
  const good = a.axes.merhamet + a.axes.durustluk >= 2;
  const c: Companion = {
    ...blank(),
    id,
    name,
    race,
    female,
    // Elf ölçüsünde yetişkin: insan yaşı verilen bir elf çocuk sayılırdı
    age: (race === 'elf' ? 140 : 20) + rollDie(35) * (race === 'elf' ? 5 : 1),
    occupation: a.occupation,
    look: a.look,
    traits: a.traits,
    axes: { ...a.axes },
    values: good ? { yardim: 2, comertlik: 1, acimasizlik: -2, masuma_zarar: -3 } : {},
    fears: [],
    goalHint: a.goalHint,
    goal: a.goal,
    secrets: [],
    romance: { open: rollDie(100) <= 50, likes: female ? 'erkek' : 'kadın', pace: 'yavaş', drawnTo: 'dürüstlük, cesaret', putOffBy: 'kabalık, yalan', jealous: false },
    role: a.role,
    hp: fighter ? 14 : 9,
    maxHp: fighter ? 14 : 9,
    ac: fighter ? 14 : 11,
    atk: fighter ? 4 : 2,
    dmg: fighter ? [1, 8] : [1, 4],
    home: { sid: homeSid, lm: 'tavern', road: true },
    joinTrust: good ? 35 : 55,
    joinTerms: 'Bir süreliğine yol arkadaşlığı edebilir; kendi işi bitince yoluna gider.',
    trust: 0,
    stage: 0,
    attraction: 20 + rollDie(30),
    archetype: a.id,
    expiresAt: w.minutes + DAY,
  };
  c.roadSpot = { x: w.k.x, y: w.k.y, until: w.minutes + 4 * HOUR };
  party.companions[id] = c;
  return c;
}

/**
 * Hikâye yönetmeninin (storyDirector) yarattığı yeni bir kişi yoldaş adayı olur: kurtarılan biri, borçlu kalan bir yolcu …
 * Yerleşimin hanında bulunur, süresi dolmaz; davet kuralları her adaydaki gibidir.
 */
export function addStoryCandidate(o: { id: string; name: string; female: boolean; race: string; sid: SettlementId; occupation: string; look: string; traits: string[]; goal: string; role: string; trust: number; terms: string }): Companion {
  const old = party.companions[o.id];
  if (old) {
    old.trust = clamp(Math.max(old.trust, o.trust), -100, 100);
    bump();
    return old;
  }
  const fighter = o.role === 'savaşçı';
  const c: Companion = {
    ...blank(),
    id: o.id,
    name: o.name,
    race: o.race,
    female: o.female,
    age: (o.race === 'elf' ? 140 : 19) + ([...o.name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 28),
    occupation: o.occupation,
    look: o.look,
    traits: o.traits,
    axes: axesFromTraits(o.traits, 'iyi'),
    values: { yardim: 2, soz_tutmak: 1, masuma_zarar: -2 },
    fears: [],
    goalHint: o.goal,
    goal: o.goal,
    secrets: [],
    romance: { open: true, likes: o.female ? 'erkek' : 'kadın', pace: 'yavaş', drawnTo: 'dürüstlük, cesaret, sözünü tutmak', putOffBy: 'kabalık, yalan', jealous: false },
    role: o.role,
    hp: fighter ? 14 : 10,
    maxHp: fighter ? 14 : 10,
    ac: fighter ? 13 : 11,
    atk: fighter ? 4 : 2,
    dmg: fighter ? [1, 8] : [1, 4],
    home: { sid: o.sid, lm: 'tavern' },
    joinTrust: 30,
    joinTerms: o.terms,
    trust: o.trust,
    stage: 1,
    attraction: 25,
  };
  party.companions[o.id] = c;
  bump();
  return c;
}

/** +18: oyuncunun ahlaksız teklife cevabı. Kabul ya da ret tamamen oyuncunun kararı. */
export function respondOffer(cevap: 'kabul' | 'ret', ch: PlayerCharacter, now: number, w: { held?: boolean; spot?: string; needy?: boolean } = {}): PartyActionResult {
  const o = party.offer;
  const done = (minutes: number, t: string): PartyActionResult => {
    party.offer = null;
    bump();
    return { minutes, text: `TEKLİF (motor): ${t}`, diceLogs: [] };
  };
  if (!isAdultMode() || !limits().offers || !o || o.until < now || (cevap === 'kabul' && offerOff(o.byName, playerGender(ch) === 'kadın'))) {
    party.offer = null;
    return { minutes: 0, text: 'TEKLİF (motor): Bekleyen bir teklif yok.', diceLogs: [] };
  }
  if (cevap === 'kabul' && (w.needy ?? false)) return done(0, `${o.byName} zor durumda olduğunu görünce teklifini geri aldı; darda birinin "evet"i sayılmaz.`);
  if (cevap === 'kabul' && w.held) return done(0, `${o.byName} uzaklaştı; özgür olmayan birinin "evet"i sayılmaz.`);
  const lines: string[] = [];
  if (cevap === 'ret') {
    lines.push(
      o.sleazy
        ? `${o.byName}'in teklifini geri çevirdin. Yüzü asıldı, arkandan bir şey homurdandı ama ısrar etmedi.`
        : `${o.byName}'in teklifini geri çevirdin. Omuz silkip gülümsedi: "Kaybeden sensin."`
    );
    for (const m of members()) if (m.stage >= 6 && !sharesFreely(m)) m.affection = clamp(m.affection + 2, -100, 100);
    return done(2, lines.join(' '));
  }
  // Yaşı yazılmamış eski kayıt teklifinde sahne açılmaz, kısaca geçilir
  const open = (o.age ?? 0) >= 18 && limits().level !== 'karar' && !hitsTopic(o.ask);
  if (open) party.night = { ids: [], guest: { name: o.byName, by: o.by, age: o.age!, ask: o.ask, same: offererFemale(o.byName) === (playerGender(ch) === 'kadın') }, step: 0, cue: 'yeni', turns: 0, at: now, spot: w.spot ?? '' };
  if (o.reward.kind === 'para') ch.money = (ch.money ?? 0) + o.reward.amount;
  lines.push(
    `${o.byName}'in teklifini kabul ettin ve onunla gittin (${o.ask}). Karşılığında ${o.reward.text} ${o.reward.kind === 'para' ? 'kesene girdi' : 'senin oldu'}. ${open ? `(Sahne şimdi başlıyor ve adım adım ilerler; sonunu anlatma.${o.sleazy ? ' Teklifi yapan kaba ve kendini beğenmiş biri.' : ''})` : '(Ayrıntı anlatma; sahne kararır.)'}`
  );
  for (const m of members()) {
    if (m.stage >= 6 && !sharesFreely(m)) {
      m.trust = clamp(m.trust - 20, -100, 100);
      m.affection = clamp(m.affection - 15, -100, 100);
      m.tension = clamp(m.tension + 25, 0, 100);
      remember(m, now, `Oyuncu ${o.byName} ile para karşılığı birlikte oldu.`);
      lines.push(`${m.name} öğrendi ve çok kırıldı; bunu aldatma sayıyor.`);
    } else if (m.axes.durustluk >= 2 || m.axes.merhamet >= 2) {
      m.tension = clamp(m.tension + 4, 0, 100);
      lines.push(`${m.name} bir şey demedi ama yüzünü buruşturdu.`);
    } else if (m.axes.hirs >= 1) {
      lines.push(`${m.name} göz kırptı: "Kazanç kazançtır."`);
    }
  }
  return done(open ? 5 : 90, lines.join(' '));
}

function sceneOf(w: PartyWorld): Scene {
  return readScene(w, w.encounterKind ? { kind: w.encounterKind, hostile: w.hostile } : null);
}

/** Yabancıyla karşılaşma olayları ve baş başa kalmayı gerektirenler */
const STRANGER_EVENTS = new Set(['yolcu', 'gezgin']);

function rollEvent(w: PartyWorld, out: PartyStepResult): boolean {
  if (openingBusy(w.character)) return false;
  const ctx = contextOf(w);
  const ms = members();
  const scene = sceneOf(w);
  // Dövüşte, hücrede, sorguda ya da esirken ne yolcu çıkar ne de yoldaşlar sohbet eder
  if (!partyMayChat(scene)) return false;
  const pool = EVENTS.filter((e) => e.ctx.includes(ctx) && (party.cooldowns[e.id] ?? -Infinity) <= w.minutes && (STRANGER_EVENTS.has(e.id) ? strangerMayStop(scene) : ms.length > 0) && !(scene.escorted && e.id === 'romantik_an'));
  if (!pool.length) return false;
  if (w.activity === 'sleep') {
    // Uyurken yalnızca nöbetçinin duyduğu bir ses olabilir
    const e = EVENTS.find((x) => x.id === 'nobet_sesi')!;
    if (!ms.length || (party.cooldowns[e.id] ?? -Infinity) > w.minutes || rollDie(100) > 15) return false;
    if (e.run(w, out)) party.cooldowns[e.id] = w.minutes + e.cooldown;
    return true;
  }
  if (rollDie(100) > (ms.length ? 45 : 25)) return false;
  // Ağırlığa göre sırayla dene
  const order = [...pool].sort((a, b) => b.weight * rollDie(6) - a.weight * rollDie(6));
  for (const e of order) {
    if (e.run(w, out)) {
      party.cooldowns[e.id] = w.minutes + e.cooldown;
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Oyuncunun davranışına tepki

export function reactToDeeds(deeds: Deed[], now: number, ch: PlayerCharacter): string[] {
  const notes: string[] = [];
  const uniq = [...new Set(deeds)].filter((d) => DEED_IDS.includes(d)).slice(0, 3);
  if (!uniq.length) return notes;
  for (const c of members()) {
    let sum = 0;
    let worst: Deed | null = null;
    let best: Deed | null = null;
    for (const d of uniq) {
      const v = valueOf(c, d);
      sum += v;
      if (v <= -2 && (!worst || v < valueOf(c, worst))) worst = d;
      if (v >= 2 && (!best || v > valueOf(c, best))) best = d;
    }
    if (!sum && !worst && !best) continue;
    // Alışma: aynı iyi davranışı birkaç gün içinde yeniden görmek artık şaşırtmaz, yalnızca beklentiyi doğrular
    const praised = (c.praisedAt ??= {});
    const habituated = !!best && !worst && now - (praised[best] ?? -Infinity) < 6 * DAY;
    // Azalan getiri: güven yükseldikçe iyi davranışlar onu daha az artırır (herkes "seni çok seviyor"da birikmesin)
    const up = (v: number) => Math.max(0.15, 1 - Math.max(0, v) / 110);
    const k = sum > 0 ? (habituated ? 0.3 : 1) : 1;
    c.trust = clamp(c.trust + (sum > 0 ? sum * 3 * k * up(c.trust) : sum * 3), -100, 100);
    c.affection = clamp(c.affection + (sum > 0 ? sum * 2 * k * up(c.affection) : sum * 2), -100, 100);
    if (romanceCompatible(c, ch)) c.attraction = clamp(c.attraction + (sum > 0 ? sum * k * up(c.attraction) : sum), 0, 100);
    if (habituated) continue;
    if (best && !worst) praised[best] = now;
    if (worst) {
      c.tension = clamp(c.tension + 8, 0, 100);
      c.objection = { text: `${DEED_LABEL[worst]} hoşuna gitmedi`, at: now };
      remember(c, now, `Oyuncunun ${DEED_SEEN[worst]} gördü ve hoş karşılamadı.`);
      notes.push(
        c.axes.sosyallik >= 0 || valueOf(c, worst) <= -3
          ? `${c.name} buna itiraz ediyor: ${DEED_LABEL[worst]} onun gözünde kabul edilemez. Açıkça söylüyor.`
          : `${c.name} hiçbir şey demedi ama yüzü asıldı; ${DEED_LABEL[worst]} onu rahatsız etti.`
      );
    } else if (best) {
      remember(c, now, `Oyuncunun ${DEED_SEEN[best]} gördü ve takdir etti.`);
      notes.push(`${c.name} yaptığını takdirle karşıladı (${DEED_LABEL[best]}).`);
    }
  }
  if (notes.length) bump();
  return notes;
}

// ---------------------------------------------------------------------------
// Eylemler: davet, yoldaşla konuşma, romantik yakınlaşma

export interface PartyActionResult {
  minutes: number;
  text: string;
  diceLogs: { text: string; success: boolean }[];
}

function fold(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]/g, '');
}

/** Ada, kimliğe ya da uğraşa göre bir yoldaş/aday bul */
export function findCompanion(who: string, pool: Companion[] = Object.values(party.companions)): Companion | undefined {
  if (!who) return undefined;
  const w = fold(who);
  return (
    pool.find((c) => c.id === who || c.residentId === who) ??
    pool.find((c) => fold(c.name).includes(w) || w.includes(fold(first(c)))) ??
    pool.find((c) => fold(c.occupation).includes(w))
  );
}

/** Şu an burada bulunan adaylar (yerleşim mekânında ya da yolda) */
export function candidatesHere(k: PlayerKnowledge, place: LandmarkId | null): Companion[] {
  return Object.values(party.companions).filter((c) => {
    if (c.status === 'partide' || c.status === 'oldu' || c.residentId) return false;
    if ((c.adultOnly || (c.seedId && getSeed(c.seedId)?.adultOnly)) && !isAdultMode()) return false;
    if (c.expiresAt != null && c.status === 'aday' && !c.roadSpot && c.expiresAt < party.lastHourAt) return false;
    if (c.roadSpot) return Math.hypot(c.roadSpot.x - k.x, c.roadSpot.y - k.y) * KM_PER_PX < 1.5;
    if (c.home.road) return false;
    return k.currentSettlement === c.home.sid && place === c.home.lm;
  });
}

/** Adayla konuşma (anlatıcının "konus" eylemi): tanışma ve güven */
export function talkCandidate(k: PlayerKnowledge, c: Companion, tutum: 'olumlu' | 'olumsuz' | 'notr' | undefined, now: number) {
  const firstMeet = !k.met.has(c.id);
  meetPerson(k, c.id);
  if (c.stage === 0) c.stage = 1;
  if (firstMeet) {
    gain(c, 'trust', 4);
    remember(c, now, 'Oyuncuyla tanıştı.');
  } else if (now - c.lastTalkAt > 3 * HOUR) {
    gain(c, 'trust', 3);
    gain(c, 'affection', 1);
  }
  if (tutum === 'olumlu') {
    gain(c, 'trust', 4);
    gain(c, 'affection', 2);
  } else if (tutum === 'olumsuz') {
    c.trust = clamp(c.trust - 6, -100, 100);
    c.tension = clamp(c.tension + 6, 0, 100);
  }
  c.lastTalkAt = now;
  bump();
}

/** Partideki biriyle sıradan konuşma ("konus" eylemi ile gelirse) */
export function chatMember(c: Companion, tutum: 'olumlu' | 'olumsuz' | 'notr' | undefined, now: number) {
  if (now - c.lastTalkAt > 2 * HOUR) {
    gain(c, 'affection', 1);
    gain(c, 'trust', 1);
  }
  if (tutum === 'olumlu') gain(c, 'affection', 2);
  if (tutum === 'olumsuz') c.tension = clamp(c.tension + 5, 0, 100);
  c.lastTalkAt = now;
  bump();
}

/** Mizaç sözcüklerinden kişilik eksenleri (sakinler için) */
export function axesFromTraits(traits: string[], disposition: string): Record<Axis, number> {
  const a: Record<Axis, number> = { cesaret: 0, merhamet: 0, hirs: 0, durustluk: 0, sosyallik: 0, sadakat: 1 };
  const t = traits.map(fold).join(' ');
  const has = (...ws: string[]) => ws.some((x) => t.includes(fold(x)));
  if (has('cesur', 'gözü pek', 'atılgan', 'savaşçı', 'maceracı')) a.cesaret += 2;
  if (has('ürkek', 'korkak', 'çekingen', 'temkinli')) a.cesaret -= 1;
  if (has('merhamet', 'şefkat', 'yardımsever', 'iyi kalpli', 'cömert', 'güler yüzlü')) a.merhamet += 2;
  if (has('sert', 'acımasız', 'soğuk', 'zalim')) a.merhamet -= 1;
  if (has('açgözlü', 'hırslı', 'cimri', 'pinti', 'hesapçı', 'kurnaz')) a.hirs += 2;
  if (has('dürüst', 'sözünün eri', 'doğru')) a.durustluk += 2;
  if (has('yalancı', 'sinsi', 'kurnaz', 'entrikacı')) a.durustluk -= 2;
  if (has('konuşkan', 'neşeli', 'kulağı delik', 'güler yüzlü', 'şakacı', 'dedikodu')) a.sosyallik += 2;
  if (has('içine kapanık', 'sessiz', 'az konuşan', 'yalnız')) a.sosyallik -= 2;
  if (has('sadık', 'vefalı')) a.sadakat = 2;
  if (disposition === 'kötü') {
    a.merhamet = Math.min(a.merhamet, -1);
    a.durustluk = Math.min(a.durustluk, -1);
  }
  for (const x of AXES) a[x] = clamp(a[x], -2, 2);
  return a;
}

const RESIDENT_FEARS: FearKey[] = ['karanlik', 'kurt', 'goblin', 'su', 'hastalik', 'yukseklik', 'ates'];

/** Bir sakini yoldaş kaydına çevir (ilk davette) */
export function residentCompanion(
  r: Pick<Resident, 'id' | 'name' | 'occupation' | 'age' | 'traits' | 'publicImage' | 'goal' | 'settlementId' | 'landmarkId'> & { kin?: string; disposition?: string },
  married: boolean
): Companion {
  const prof = getNpcProfile(r.id);
  const female = prof?.female ?? false;
  const race = prof?.race === 'elf' ? 'elf' : prof?.race === 'hayvan-soylu' ? 'hayvan-kin' : 'insan';
  const axes = axesFromTraits(r.traits, r.disposition ?? 'gri');
  const fearIdx = [...r.id].reduce((s, ch) => s + ch.charCodeAt(0), 0) % RESIDENT_FEARS.length;
  const brave = axes.cesaret >= 1;
  const c: Companion = {
    ...blank(),
    id: `sk_${r.id}`,
    residentId: r.id,
    name: r.name,
    race,
    female,
    age: r.age,
    occupation: r.occupation,
    look: r.kin ?? r.publicImage,
    traits: r.traits,
    axes,
    values: {},
    fears: [RESIDENT_FEARS[fearIdx]],
    goalHint: r.publicImage,
    goal: r.goal,
    secrets: [],
    romance: {
      open: !married && r.age >= 20,
      likes: female ? 'erkek' : 'kadın',
      pace: axes.sosyallik >= 1 ? 'orta' : 'yavaş',
      drawnTo: 'kendisine saygı, yardımseverlik, sözünü tutmak',
      putOffBy: 'kabalık, yalan, aceleyle yakınlaşmak',
      jealous: true,
    },
    role: brave ? 'savaşçı' : 'yardımcı',
    hp: brave ? 14 : 9,
    maxHp: brave ? 14 : 9,
    ac: brave ? 13 : 11,
    atk: brave ? 4 : 2,
    dmg: brave ? [1, 6] : [1, 4],
    home: { sid: r.settlementId, lm: r.landmarkId },
    joinTrust: 40,
    joinTerms: 'Yalnızca bir süreliğine gelebileceğini, işini ve evini uzun süre bırakamayacağını söyler.',
    attraction: 20 + rollDie(30),
  };
  const a = adultOf(c);
  if (isAdultMode() && limits().kinds.biseksuel && (a.femboy || a.poly === 'acik' || a.libido >= 75)) c.romance = { ...c.romance, likes: 'ikisi', pace: a.libido >= 70 ? 'hızlı' : c.romance.pace, jealous: a.poly === 'kapali' };
  return c;
}

export interface InviteTarget {
  /** Adayın yoldaş kaydı (elle yazılmış ya da sakinden türetilmiş) */
  companion: Companion;
  /** Sakin ise npc güveni */
  npcTrust?: number;
  ruling?: boolean;
}

/** Biri partiye davet edilir: kabul ya da ret motorun kararı */
export function invite(t: InviteTarget, ch: PlayerCharacter, k: PlayerKnowledge, now: number): PartyActionResult {
  const c = t.companion;
  const logs: PartyActionResult['diceLogs'] = [];
  if (!party.companions[c.id]) party.companions[c.id] = c;
  if (c.status === 'partide') return { minutes: 0, text: `DAVET (motor): ${c.name} zaten seninle.`, diceLogs: logs };
  if (c.status === 'oldu') return { minutes: 0, text: `DAVET (motor): ${c.name} artık yaşamıyor.`, diceLogs: logs };
  if (members().length >= MAX_PARTY) return { minutes: 1, text: `DAVET (motor): Partide yer yok (en çok ${MAX_PARTY} yoldaş). Biri ayrılmadan kimse katılamaz.`, diceLogs: logs };
  if (!k.met.has(c.id) && !(c.residentId && k.met.has(c.residentId))) {
    return { minutes: 1, text: `DAVET (motor): Bu kişiyle henüz tanışmadın; önce konuşup tanışmalısın.`, diceLogs: logs };
  }
  if (c.bound && !c.owned) {
    return {
      minutes: 1,
      text: `DAVET (motor): ${c.name} bir esir; kendi kararıyla gidemez. Sahibinden satın almadan seninle gelemez (istenen fiyat ${formatMoney(c.bound.price)}; satın almak için "al" eylemi, "kisi": ${c.id}).`,
      diceLogs: logs,
    };
  }
  if (t.ruling) return { minutes: 2, text: `DAVET (motor): ${c.name} yerleşimin yönetimini bırakıp yola çıkamaz; nazikçe reddetti.`, diceLogs: logs };
  const trust = t.npcTrust ?? c.trust;
  if (c.status === 'ayrildi' && c.leftAt != null && now - c.leftAt < 5 * DAY && c.tension >= 30) {
    return { minutes: 2, text: `DAVET (motor): ${c.name} daha yeni ayrıldı ve hâlâ kırgın; şimdilik geri dönmeyi reddetti.`, diceLogs: logs };
  }
  if (trust < c.joinTrust - 15) {
    return { minutes: 2, text: `DAVET (motor): ${c.name} seni yeterince tanımıyor; bir yabancıyla yola çıkmayı reddetti. (Önce güvenini kazanmalısın.)`, diceLogs: logs };
  }
  // Az önce hayır dedi ve arada güveni artmadı: aynı soru yeni bir zar değil, aynı cevaptır
  if (c.inviteNo && now - c.inviteNo.at < 12 * HOUR && trust < c.inviteNo.trust + 5) {
    return { minutes: 1, text: `DAVET (motor): ${c.name} az önce hayır dedi, cevabı değişmedi: seni yanına almıyor. Aynı şeyi yeniden sormak yerine güvenini kazanman gerek.`, diceLogs: logs };
  }
  const lead = (trust - c.joinTrust) / 6;
  const v = decideBetween(
    companionTraits(c),
    { istek: clamp(1 + abilityMod(ch.abilities.karizma), 0, 10), yakinlik: 5 + lead, ilgi: 4, kusku: 5 - lead, is: 4, tehlike: c.stress / 15 },
    [
      { id: 'evet', reasons: ['istek', 'yakinlik', 'ilgi'] },
      { id: 'hayir', reasons: ['kusku', 'is', 'tehlike'] },
    ],
    `${c.id}|davet|${Math.floor(now / HOUR)}`
  );
  const joins = v.id === 'evet';
  logs.push({ text: decisionText(`${c.name}, partiye katılmak`, v), success: joins });
  if (!joins) {
    c.inviteNo = { at: now, trust };
    return { minutes: 5, text: `DAVET (motor): ${c.name} düşündü ve HAYIR dedi: seni yanına almıyor (nedeni: ${v.why}). Biraz daha güven kazanırsan yeniden sorabilirsin.`, diceLogs: logs };
  }
  c.status = 'partide';
  c.joinedAt = now;
  c.trust = Math.max(c.trust, t.npcTrust ?? c.trust, 10);
  c.leaveWarnedAt = null;
  c.roadSpot = null;
  c.downed = false;
  c.fled = false;
  if (c.stage < 1) c.stage = 1;
  if (c.residentId) c.stayUntil = now + (4 + rollDie(7)) * DAY;
  meetPerson(k, c.id);
  remember(c, now, 'Oyuncunun partisine katıldı.');
  // Partideki herkesle ilk izlenim
  for (const m of members()) if (m.id !== c.id) pairOf(m.id, c.id);
  bump();
  return {
    minutes: 5,
    text: `DAVET (motor): ${c.name} EVET dedi ve partine katıldı; artık birlikte yürüyorsunuz. Koşulu (rol için): ${c.joinTerms}`,
    diceLogs: logs,
  };
}

/** Bir esiri sahibinden satın al (motor: para, pazarlık zarı) */
export function buyCaptive(c: Companion, ch: PlayerCharacter, k: PlayerKnowledge, bargain: boolean, now: number): PartyActionResult {
  const logs: PartyActionResult['diceLogs'] = [];
  if (!c.bound || c.owned) return { minutes: 0, text: `SATIN ALMA (motor): ${c.name} satılık değil.`, diceLogs: logs };
  if (members().length >= MAX_PARTY) return { minutes: 1, text: `SATIN ALMA (motor): Partide yer yok (en çok ${MAX_PARTY} yoldaş).`, diceLogs: logs };
  let price = c.bound.price;
  if (bargain) {
    const mod = abilityMod(ch.abilities.karizma);
    const r = d20(mod, 14);
    logs.push({ text: diceText('Esir pazarlığı', r, mod, 14, 'karizma'), success: r.ok });
    price = Math.round(price * (r.ok ? (r.r === 20 ? 0.7 : 0.8) : r.r === 1 ? 1.1 : 1));
  }
  if ((ch.money ?? 0) < price) {
    return { minutes: 5, text: `SATIN ALMA (motor): Esir tüccarı ${formatMoney(price)} istiyor; kesende ${formatMoney(ch.money ?? 0)} var. Satış olmadı.`, diceLogs: logs };
  }
  ch.money -= price;
  c.owned = true;
  c.status = 'partide';
  c.joinedAt = now;
  c.trust = Math.min(c.trust, 0) - 5;
  c.tension = clamp(c.tension + 20, 0, 100);
  c.roadSpot = null;
  if (c.stage < 1) c.stage = 1;
  meetPerson(k, c.id);
  remember(c, now, 'Oyuncu onu esir pazarından satın aldı.');
  for (const m of members()) if (m.id !== c.id) pairOf(m.id, c.id);
  bump();
  return {
    minutes: 15,
    text: `SATIN ALMA (motor): ${formatMoney(price)} ödeyip ${c.name}'i satın aldın; satış lordun kâtibine kaydedildi ve zincirinin anahtarı sana verildi. Artık seninle gelmek zorunda, ama sana güvenmiyor. (Azat etmek istersen "yoldas" eylemi, konu "azat".)`,
    diceLogs: logs,
  };
}

export type TalkTopic = 'sohbet' | 'gecmis' | 'dert' | 'teselli' | 'hediye' | 'pay' | 'ozur' | 'elestir' | 'istek_kabul' | 'istek_ret' | 'gorev' | 'azat' | 'coklu' | 'kov';

export const TALK_TOPICS: TalkTopic[] = ['sohbet', 'gecmis', 'dert', 'teselli', 'hediye', 'pay', 'ozur', 'elestir', 'istek_kabul', 'istek_ret', 'gorev', 'azat', 'coklu', 'kov'];

export function talkMember(c: Companion, topic: TalkTopic, ch: PlayerCharacter, now: number, extra: { esya?: string; adet?: number } = {}): PartyActionResult {
  const logs: PartyActionResult['diceLogs'] = [];
  const mod = abilityMod(ch.abilities.karizma);
  const text: string[] = [];
  let minutes = 10;
  const fresh = now - c.lastTalkAt > 3 * HOUR;
  if (c.status !== 'partide') return { minutes: 0, text: `YOLDAŞ (motor): ${c.name} partide değil.`, diceLogs: logs };
  if (c.downed) return { minutes: 0, text: `YOLDAŞ (motor): ${c.name} baygın; şu an konuşamaz.`, diceLogs: logs };
  switch (topic) {
    case 'sohbet': {
      minutes = 20;
      const dc = 10 + (c.mood < -20 ? 3 : 0) + (c.axes.sosyallik < 0 ? 2 : 0) + (c.tension > 40 ? 3 : 0);
      const r = d20(mod, dc);
      logs.push({ text: diceText(`${c.name} ile sohbet`, r, mod, dc, 'karizma'), success: r.ok });
      if (r.ok) {
        gain(c, 'affection', (fresh ? 4 : 1));
        gain(c, 'trust', (fresh ? 3 : 1));
        c.mood = clamp(c.mood + 5, -100, 100);
        text.push(`${c.name} sohbete açıldı; aranız ısındı.`);
        if (c.trust >= 25 && !c.goalKnown) {
          c.goalKnown = true;
          text.push(`Laf arasında ne istediğini söyledi: ${c.goal}`);
        }
      } else {
        gain(c, 'affection', (fresh ? 1 : 0));
        text.push(`${c.name} kısa cevaplar verdi; şu an pek konuşkan değil.`);
      }
      break;
    }
    case 'gecmis': {
      minutes = 25;
      const next = c.secrets[c.secretsKnown];
      if (!next) {
        text.push(`${c.name} geçmişini zaten anlattı; yeni bir şey söylemedi ama sana açılmış olmaktan memnun.`);
        gain(c, 'affection', 1);
        break;
      }
      if (c.trust >= next.trust) {
        minutes = 5;
        beginStory(c, { kind: 'sir', sign: 'cevap vermeden önce uzun süre susar', parts: partsOf(next.text), end: 'gorus' }, now);
        text.push(`${c.name} hemen cevap vermedi ama konuyu da kapatmadı.`);
      } else {
        const dc = 12 + Math.ceil((next.trust - c.trust) / 5);
        const r = d20(mod, dc);
        logs.push({ text: diceText(`${c.name} açılsın`, r, mod, dc, 'karizma'), success: r.ok });
        if (r.ok && next.trust - c.trust <= 20) {
          minutes = 5;
          beginStory(c, { kind: 'sir', sign: 'tereddüt eder, gözlerini kaçırır', parts: partsOf(next.text), end: 'gorus' }, now);
          text.push(`${c.name} tereddüt etti ama konuyu kapatmadı.`);
        } else {
          c.tension = clamp(c.tension + 3, 0, 100);
          text.push(`${c.name} konuyu kapattı: "Bunu konuşmaya hazır değilim." Henüz yeterince güvenmiyor.`);
        }
      }
      break;
    }
    case 'dert': {
      minutes = 10;
      // Hepsini birden dökmez: en ağır olanı söyler, gerisi yeniden sorulunca gelir
      const fear = c.trust >= 10 ? c.fears.find((f) => !c.fearsKnown.includes(f)) : undefined;
      const worries: string[] = [];
      if (c.leaveWarnedAt != null) worries.push('ayrılmayı düşündüğü');
      if (c.objection) worries.push(`sana kırgın olduğu şey: ${c.objection.text}`);
      if (c.wish) worries.push(`şu an istediği: ${c.wish.text}`);
      if (fear) worries.push(`korktuğu şey: ${FEAR_LABEL[fear]}`);
      if (!worries.length && c.trust >= 10 && c.fears.length) worries.push(`korktuğu şey: ${FEAR_LABEL[c.fears[0]]}`);
      const told = c.worryAt != null && now - c.worryAt < 6 * HOUR ? (c.worryNo ?? 0) + 1 : 0;
      const one = worries.length ? worries[told % worries.length] : null;
      c.worryAt = now;
      c.worryNo = told;
      if (one && fear && one.endsWith(FEAR_LABEL[fear])) c.fearsKnown.push(fear);
      text.push(one ? `${c.name} tek bir şeyi söyledi; ${one}.${worries.length > 1 ? ' Başka bir şey daha var gibi ama söylemedi.' : ''}` : `${c.name} şu an bir derdi olmadığını söyledi.`);
      gain(c, 'affection', 1);
      break;
    }
    case 'teselli': {
      minutes = 15;
      if (c.stress > 30 || c.mood < -10) {
        c.stress = clamp(c.stress - 30, 0, 100);
        c.mood = clamp(c.mood + 20, -100, 100);
        gain(c, 'affection', 5);
        if (c.wish?.kind === 'uzaklas' && c.stress < 40) c.wish = null;
        text.push(`${c.name} sözlerinle rahatladı; omuzları gevşedi.`);
      } else {
        gain(c, 'affection', 1);
        text.push(`${c.name} teselliye ihtiyacı olmadığını söyleyip gülümsedi.`);
      }
      break;
    }
    case 'hediye': {
      minutes = 5;
      const want = fold(extra.esya ?? '');
      const idx = ch.inventory.findIndex((n) => want && (fold(n).includes(want) || want.includes(fold(n))));
      if (idx < 0) {
        text.push(`Envanterinde "${extra.esya ?? ''}" yok; verecek bir şeyin yok.`);
        minutes = 0;
        break;
      }
      const item = ch.inventory.splice(idx, 1)[0];
      const g = 4 + (c.axes.hirs >= 1 ? 3 : 0);
      gain(c, 'affection', g);
      if (romanceCompatible(c, ch)) c.attraction = clamp(c.attraction + 2, 0, 100);
      text.push(`${c.name}'e ${item} verdin. Sevindi${c.axes.hirs >= 1 ? '; gözleri parladı' : ''}.`);
      break;
    }
    case 'pay': {
      minutes = 2;
      const amount = Math.max(1, Math.round(extra.adet ?? 10));
      if ((ch.money ?? 0) < amount) {
        text.push(`Kesende o kadar para yok (${formatMoney(ch.money ?? 0)}).`);
        minutes = 0;
        break;
      }
      ch.money -= amount;
      const fair = 20 + c.axes.hirs * 15;
      const ratio = amount / fair;
      gain(c, 'trust', Math.round(Math.min(2, ratio) * (2 + c.axes.hirs)));
      gain(c, 'affection', (ratio >= 1 ? 3 : 1));
      if (c.wish?.kind === 'pay' && ratio >= 0.8) c.wish = null;
      text.push(`${c.name}'e ${formatMoney(amount)} verdin. ${ratio >= 1 ? 'Memnun kaldı.' : 'Aldı ama daha fazlasını beklediği belli.'}`);
      break;
    }
    case 'ozur': {
      minutes = 10;
      if (c.tension < 10 && !c.objection) {
        text.push(`${c.name} özür dilemene gerek olmadığını söyledi.`);
        break;
      }
      const dc = 10 + Math.round(c.tension / 15);
      const r = d20(mod, dc);
      logs.push({ text: diceText(`${c.name}'den özür`, r, mod, dc, 'karizma'), success: r.ok });
      if (r.ok) {
        c.tension = clamp(c.tension - 20, 0, 100);
        gain(c, 'trust', 3);
        c.objection = null;
        if (c.leaveWarnedAt != null) c.leaveWarnedAt = null;
        text.push(`${c.name} özrünü kabul etti; aradaki buz çözüldü.`);
      } else {
        c.tension = clamp(c.tension - 5, 0, 100);
        text.push(`${c.name} özrünü dinledi ama hâlâ kırgın; zamana ihtiyacı var.`);
      }
      break;
    }
    case 'elestir': {
      minutes = 10;
      const dc = 12 + (c.axes.durustluk >= 1 ? 0 : 2);
      const r = d20(mod, dc);
      logs.push({ text: diceText(`${c.name}'i ikna`, r, mod, dc, 'karizma'), success: r.ok });
      c.tension = clamp(c.tension + (r.ok ? 3 : 10), 0, 100);
      if (r.ok) {
        if (c.wish?.kind !== 'eve_donus') c.wish = null;
        text.push(`${c.name} itiraz etti ama sonunda haklı olabileceğini kabul etti.`);
      } else {
        c.trust = clamp(c.trust - 3, -100, 100);
        text.push(`${c.name} eleştirine sertçe karşılık verdi; aranız gerildi.`);
      }
      break;
    }
    case 'istek_kabul': {
      minutes = 2;
      if (!c.wish) {
        text.push(`${c.name}'in şu an bir isteği yok.`);
        break;
      }
      gain(c, 'trust', 4);
      gain(c, 'affection', 3);
      text.push(`${c.name} isteğine ("${c.wish.text}") evet demene sevindi. İstek, yapılınca kendiliğinden tamamlanır.`);
      c.wish.since = now;
      if (c.wish.kind === 'eve_donus') {
        const sid = c.home.sid;
        leave(c, now, `evine, ${settlementName(sid)}'ya dönmek üzere ayrıldı`, null, true);
        text.push(`${c.name} vedalaşıp evine doğru yola çıktı.`);
      }
      break;
    }
    case 'istek_ret': {
      minutes = 2;
      if (!c.wish) {
        text.push(`${c.name}'in şu an bir isteği yok.`);
        break;
      }
      const w = c.wish;
      c.wish = null;
      c.tension = clamp(c.tension + 8 - c.axes.sadakat * 2, 0, 100);
      c.trust = clamp(c.trust - 3, -100, 100);
      text.push(`${c.name}'in isteğini ("${w.text}") geri çevirdin. ${c.axes.sadakat >= 1 ? 'Kabullendi ama kırıldı.' : 'Bunu unutmayacağı belli.'}`);
      break;
    }
    case 'gorev': {
      minutes = 5;
      if (c.questDone) {
        text.push(`${c.name}'in büyük derdi zaten çözüldü.`);
        break;
      }
      if (!c.goalKnown && c.trust < 25) {
        text.push(`${c.name} neye yardım edeceğini sorduğunda konuyu geçiştirdi; henüz derdini sana açmadı.`);
        break;
      }
      c.goalKnown = true;
      if (!c.promised) {
        c.promised = true;
        gain(c, 'trust', 5);
        remember(c, now, 'Oyuncu ona derdinde yardım etmeye söz verdi.');
      }
      const seed = c.seedId ? getSeed(c.seedId) : undefined;
      const step = seed?.quest[c.questStep];
      text.push(
        `${c.name}'e derdinde yardım edeceğine söz verdin. Sözünü tutmazsan bunu unutmaz.${
          step?.sid ? ` Bunun için ${settlementName(step.sid)}'ya gitmek gerekiyor.` : ''
        }`
      );
      break;
    }
    case 'azat': {
      minutes = 10;
      if (!c.bound) {
        text.push(`${c.name} zaten özgür.`);
        break;
      }
      c.bound = null;
      c.owned = false;
      gain(c, 'trust', 30);
      gain(c, 'affection', 15);
      c.tension = clamp(c.tension - 30, 0, 100);
      c.mood = clamp(c.mood + 40, -100, 100);
      learn(c, `${first(c)}'i azat ettin; artık özgür.`);
      remember(c, now, 'Oyuncu onu azat etti.');
      text.push(`${c.name}'i azat ettin (kanuna göre azat belgesi lordun kâtibinden alınır). Uzun süre sana baktı; artık nereye gideceğine kendisi karar verecek.`);
      if (c.trust < 15) {
        leave(c, now, 'özgürlüğüne kavuşunca kendi yoluna gitti', null, true);
        text.push(`${c.name} sana bir kez başıyla selam verip kendi yoluna gitti.`);
      } else {
        c.joinedAt = now;
        text.push(`${c.name} seninle kalmayı seçti; bu kez kendi isteğiyle.`);
      }
      break;
    }
    case 'coklu': {
      // +18: sevgiliye çoklu ilişkiyi sormak
      minutes = 20;
      if (!isAdultMode()) {
        text.push(`${c.name} ne demek istediğini anlamadı; konu kapandı.`);
        break;
      }
      if (c.stage < 5) {
        text.push(`${c.name} şaşırdı: "Biz zaten bir şey değiliz ki." Henüz sevgili değilsiniz; bu soru erken.`);
        break;
      }
      if (c.polyOk) {
        text.push(`${c.name} gülümsedi: "Bunu zaten konuştuk." Kararı değişmedi.`);
        break;
      }
      const a = adultOf(c);
      if (a.poly === 'acik') {
        c.polyOk = true;
        gain(c, 'affection', 2);
        text.push(`${c.name} omuz silkti, hatta gözleri parladı: başkalarıyla da olmana karşı değil; dürüst olduğun sürece. (Artık seni başkasıyla görünce aldatılmış saymaz.)`);
        remember(c, now, 'Oyuncuyla çoklu ilişkiye razı oldu.');
        break;
      }
      if (a.poly === 'kapali' || c.trust < 20) {
        c.tension = clamp(c.tension + 8, 0, 100);
        c.affection = clamp(c.affection - 4, -100, 100);
        text.push(`${c.name} kırıldı: "Ben seni paylaşmak istemiyorum." Kararlı; zorlarsan ilişkiniz zarar görür.`);
        remember(c, now, 'Oyuncu çoklu ilişki istedi; reddetti.');
        break;
      }
      const v = decideBetween(
        companionTraits(c),
        { istek: clamp(c.affection * 0.05 + (a.libido - 50) / 15 + mod * 0.4, 0, 10), yakinlik: clamp(2 + c.trust * 0.08, 0, 10), isteksiz: c.romance.jealous ? 6 : 3.5, bag: 5, hakaret: c.tension / 10 },
        [
          { id: 'evet', reasons: ['istek', 'yakinlik'] },
          { id: 'hayir', reasons: ['isteksiz', 'bag', 'hakaret'] },
        ],
        `${c.id}|coklu|${Math.floor(now / DAY)}`
      );
      logs.push({ text: decisionText(`${c.name}, çoklu ilişki`, v), success: v.id === 'evet' });
      if (v.id === 'evet') {
        c.polyOk = true;
        text.push(`${c.name} uzun süre düşündü, sonra başını salladı: denemeye razı. Biraz kıskançlık duyabilir ama aldatılmış saymayacak.`);
        remember(c, now, 'Oyuncuyla çoklu ilişkiye razı oldu.');
      } else {
        c.tension = clamp(c.tension + 4, 0, 100);
        text.push(`${c.name} "Şimdilik hayır," dedi; buna hazır değil. Bir süre üsteleme.`);
      }
      break;
    }
    case 'kov': {
      minutes = 2;
      c.affection = clamp(c.affection - 20, -100, 100);
      c.tension = clamp(c.tension + 25, 0, 100);
      leave(c, now, 'onu partiden gönderdin', null);
      text.push(`${c.name}'i partiden gönderdin. ${c.affection > 20 ? 'Kırgın ama sessizce gitti.' : 'Arkasına bakmadan gitti.'}`);
      break;
    }
  }
  c.lastTalkAt = now;
  bump();
  return { minutes, text: `YOLDAŞ (motor): ${text.join(' ')}`, diceLogs: logs };
}

export type RomanceLevel = 'iltifat' | 'flort' | 'itiraf' | 'opucuk' | 'yakinlik' | 'soz';
export const ROMANCE_LEVELS: RomanceLevel[] = ['iltifat', 'flort', 'itiraf', 'opucuk', 'yakinlik', 'soz'];
const LEVEL_NEED: Record<RomanceLevel, number> = { iltifat: 1, flort: 3, itiraf: 4, opucuk: 5, yakinlik: 6, soz: 6 };
const LEVEL_TO: Partial<Record<RomanceLevel, number>> = { flort: 4, itiraf: 5, opucuk: 6, soz: 7 };
/** Romantik evreler arasında en az kaç gün (kendisi istese de yarısı) */
const PACE_DAYS = { yavaş: 8, orta: 5, hızlı: 3 } as const;
/** Bir günde aynı kişiye en çok kaç yakınlaşma denemesi (iltifat hariç) */
const ROMANCE_TRIES_PER_DAY = 2;

/** Yakınlaşmanın kişiye ne kadar büyük bir adım geldiği (0-10) */
const LEVEL_WEIGHT: Record<RomanceLevel, number> = { iltifat: 2.5, flort: 6, itiraf: 7, opucuk: 6.5, yakinlik: 7, soz: 8 };
const PACE_WEIGHT = { yavaş: 1, orta: 0, hızlı: -1 } as const;

/** Karşılık verip vermeyeceğine kendisi karar verir: isteği, sana bağı ve merakı bir yanda, isteksizliği, kırgınlığı ve acele hissi öte yanda */
function romanceChoice(c: Companion, level: RomanceLevel, ch: PlayerCharacter, now: number, skip: number, rivals: boolean): Verdict<'evet' | 'hayir'> {
  const close = level === 'opucuk' || level === 'yakinlik';
  const drive = isAdultMode() && close ? (adultOf(c).libido - 50) / 12 : 0;
  const s: Situation = {
    istek: clamp(c.attraction * 0.06 + c.affection * 0.03 + drive + abilityMod(ch.abilities.karizma) * 0.4 + c.mood / 50 + (c.wantsConfess ? 2 : 0), 0, 10),
    yakinlik: clamp(2 + c.trust * 0.08, 0, 10),
    ilgi: 3,
    isteksiz: clamp(LEVEL_WEIGHT[level] + PACE_WEIGHT[c.romance.pace] + c.stress / 40, 0, 10),
    acele: clamp(skip * 1.6, 0, 10),
    hakaret: clamp(c.tension / 10 + (rivals ? 4 : 0), 0, 10),
  };
  return decideBetween(
    companionTraits(c),
    s,
    [
      { id: 'evet', reasons: ['istek', 'yakinlik', 'ilgi'] },
      { id: 'hayir', reasons: ['isteksiz', 'acele', 'hakaret'] },
    ],
    `${c.id}|${level}|${Math.floor(now / DAY)}`
  );
}

/** Romantik yakınlaşma: karşı tarafın kişiliği, isteği ve bağın basamağına göre kendi kararı */
export function approach(c: Companion, level: RomanceLevel, ch: PlayerCharacter, w: { minutes: number; private: boolean; held?: boolean; spot?: string }): PartyActionResult {
  const logs: PartyActionResult['diceLogs'] = [];
  const now = w.minutes;
  const n = c.name;
  const out = (minutes: number, t: string) => {
    c.lastTalkAt = now;
    bump();
    return { minutes, text: `YAKINLAŞMA (motor): ${t}`, diceLogs: logs };
  };
  // Sahne adım adım mı sürer, yoksa kararır mı
  const steps = isAdultMode() && limits().level !== 'karar';
  if (c.status === 'oldu') return out(0, `${n} yaşamıyor.`);
  if (c.bound) {
    c.tension = clamp(c.tension + (level === 'iltifat' ? 2 : 12), 0, 100);
    c.trust = clamp(c.trust - (level === 'iltifat' ? 0 : 8), -100, 100);
    return out(
      1,
      `${n} donup kaldı; özgür olmayan biri "hayır" diyemez, bu yüzden bu bir seçim değil. Yüzü kapandı. (Bir esirle romantik ilişki olmaz; önce azat edilmeli ve kendisi istemeli.)`
    );
  }
  if (level !== 'iltifat' && !grown(c)) return out(0, `${n} yetişkin değil; onunla romantik ya da cinsel hiçbir şey olmaz, konusu da açılmaz.`);
  if (level !== 'iltifat' && (w.held || !canConsent(c, now))) return out(0, `Şu an olmaz: ${w.held ? 'özgür değilsin ya da karşında bir tehlike var' : `${n} özgür, ayık ve kendinde değil`}. Kimse yakınlaşmaz.`);
  if (offLimits(c)) return out(0, `${n} ile aranızda dostluktan başka bir şey olmaz; konu açılmadan kapanır. (Oyuncunun kendi sınırı.)`);
  if (level !== 'iltifat' && c.trust < limits().trust) return out(1, `${n} gülümsedi ama mesafesini korudu; önce sana daha çok güvenmesi gerek. (Kırılmadı.)`);
  if (c.stage === 0) c.stage = 1;
  updateFriendStage(c, { character: ch, minutes: now });
  // Günlük sınır: aynı gün üst üste denemek ilişkiyi ilerletmez, bunaltır
  const today = Math.floor(now / DAY);
  if (!c.romanceDay || c.romanceDay.day !== today) c.romanceDay = { day: today, tries: 0, iltifat: 0 };
  if (level === 'iltifat') {
    c.romanceDay.iltifat++;
    if (c.romanceDay.iltifat > 2) return out(1, `${n} gülümsedi ama bugün yeterince iltifat duydu; "Biraz da başka şeyden konuşalım," dedi.`);
  } else {
    c.romanceDay.tries++;
    if (c.romanceDay.tries > ROMANCE_TRIES_PER_DAY) {
      c.tension = clamp(c.tension + 4, 0, 100);
      c.attraction = clamp(c.attraction - 2, 0, 100);
      return out(1, `${n} bugün bunun üstüne çok gittiğini hissetti; hafifçe geri çekildi. (Bir gün geçmeden yeniden deneme.)`);
    }
  }
  const inv = c.invite && now - c.invite.at < 6 * HOUR ? c.invite : null;
  const invited = !!inv && ROMANCE_LEVELS.indexOf(level) <= ROMANCE_LEVELS.indexOf(inv.level);
  if (!romanceCompatible(c, ch)) {
    if (level === 'iltifat') {
      gain(c, 'affection', 1);
      return out(1, `${n} iltifatına dostça gülümsedi; ama romantik bir ilgisi yok, bunu davranışından anlıyorsun.`);
    }
    c.rejectedAt = now;
    c.rejections++;
    c.tension = clamp(c.tension + (c.rejections > 1 ? 10 : 2), 0, 100);
    return out(2, `${n} nazikçe ama açıkça geri çevirdi: sana o gözle bakmıyor${c.romance.open ? '' : ' ve şu an kimseyle bir ilişki istemiyor'}. Dostluğunuz sürebilir.`);
  }
  if (c.mood < -40 || c.stress > 70) return out(1, `${n} şu an bunun için uygun değil; aklı başka yerde (ruh hâli: ${moodWord(c)}).`);
  if ((level === 'opucuk' || level === 'yakinlik') && !w.private && c.axes.sosyallik <= 1) {
    return out(1, `${n} başkalarının yanında olmaz diye fısıldadı; yalnız kalınca belki.`);
  }
  // Başka biriyle sevgiliyken: aldatma
  const others = partners().filter((p) => p.id !== c.id);
  const need = level === 'yakinlik' && isAdultMode() && c.romance.pace === 'hızlı' ? 5 : LEVEL_NEED[level];
  // Kendi temposu hızlı olan için basamak bir duvar değil, kararında tartılan bir "acele" hissidir
  const bold = isAdultMode() && c.romance.pace !== 'yavaş' && adultOf(c).libido >= 60 && (level === 'opucuk' || level === 'yakinlik');
  const early = !invited && bold ? Math.max(0, need - c.stage) : 0;
  if (!invited && !bold && c.stage < need) {
    const skip = need - c.stage;
    c.rejectedAt = skip >= 2 ? now : c.rejectedAt;
    c.attraction = clamp(c.attraction - (skip >= 2 ? 4 : 1), 0, 100);
    return out(
      1,
      skip >= 2
        ? `${n} şaşırıp geri çekildi: henüz o kadar yakın değilsiniz, fazla hızlı gidiyorsun.`
        : `${n} gülümsedi ama karşılık vermedi; zamana ihtiyacı var (aranız henüz "${STAGE_LABEL[c.stage]}").`
    );
  }
  if (!invited && level === 'soz' && c.affection < 80) return out(2, `${n} sözüne duygulandı ama "Henüz değil," dedi; buna hazır değil.`);
  const target = LEVEL_TO[level];
  if (!early && target && target > c.stage && (now - c.stageAt) / DAY < PACE_DAYS[c.romance.pace] * (invited ? 0.5 : 1)) {
    const left = Math.max(1, Math.ceil(PACE_DAYS[c.romance.pace] * (invited ? 0.5 : 1) - (now - c.stageAt) / DAY));
    return out(1, `${n} hoşlandığını belli etti ama acele etmek istemiyor; biraz zaman geçmeli (en az ${left} gün daha).`);
  }
  const v = invited ? null : romanceChoice(c, level, ch, now, early, c.romance.jealous && others.length > 0 && !sharesFreely(c));
  if (!v) logs.push({ text: `${n} (${level}): kendisi istedi · karşılık verdi`, success: true });
  else logs.push({ text: decisionText(`${n} (${level})`, v), success: v.id === 'evet' });
  if (v && v.id === 'hayir') {
    if (level !== 'iltifat') c.rejectedAt = now;
    if (v.motive === 'hakaret') return out(2, `${n} hayır dedi: aranızda çözülmemiş bir kırgınlık var, önce onu konuşmak istiyor. (Bir gün geçmeden üsteleme.)`);
    if (v.motive === 'acele') return out(2, `${n} hayır dedi: senden hoşlanmıyor değil ama her şey fazla hızlı gidiyor. (Bir gün geçmeden üsteleme.)`);
    c.attraction = clamp(c.attraction + 1, 0, 100);
    return out(2, `${n} hayır dedi: şu an bunu istemiyor; seni kırmadan ama açıkça söyledi. (Bir gün geçmeden üsteleme.)`);
  }
  // Başarı
  if (invited) c.invite = null;
  c.wantsConfess = false;
  c.rejections = 0;
  c.attraction = clamp(c.attraction + (level === 'iltifat' ? 3 : 5), 0, 100);
  gain(c, 'affection', (level === 'iltifat' ? 2 : 5));
  c.mood = clamp(c.mood + 10, -100, 100);
  if (target && target > c.stage) {
    c.stage = early ? Math.min(target, c.stage + 1) : target;
    c.stageAt = now;
  }
  const lines: string[] = [];
  switch (level) {
    case 'iltifat':
      lines.push(`${n} iltifatına gülümsedi; yanakları hafifçe kızardı.`);
      break;
    case 'flort':
      lines.push(`${n} flörtüne karşılık verdi; aranızda bir kıvılcım var.`);
      break;
    case 'itiraf':
      lines.push(`${n} duygularına karşılık verdi: o da sana karşı bir şeyler hissediyor. Artık flörtleşiyorsunuz.`);
      break;
    case 'opucuk':
      lines.push(`${n} öpücüğüne karşılık verdi.${c.stage >= 6 ? ' Artık sevgilisiniz.' : ' Bunun ne anlama geldiğini ikiniz de henüz bilmiyorsunuz.'}`);
      break;
    case 'yakinlik':
      if (steps) startNight(c, { minutes: now, spot: w.spot ?? '', held: !!w.held });
      else c.intimate = true;
      gain(c, 'affection', 5);
      lines.push(
        steps
          ? `${n} seninle yalnız kalmayı kendi isteğiyle kabul etti. Sahne şimdi başlıyor ve adım adım ilerler; sonunu anlatma.`
          : `${n} seninle yalnız kalmayı istedi. Gece ikinize ait; sahne kararır. (Ayrıntı anlatma; sabah ikinizin de yüzünde bir huzur var.)`
      );
      break;
    case 'soz':
      {
        const bound = isAdultMode() ? others.filter((p) => p.stage >= 7 && p.status !== 'oldu') : [];
        lines.push(
          bound.length
            ? `${n} sözüne gözleri dolarak karşılık verdi: artık birbirinize bağlısınız. ${bound.map((p) => p.name).join(' ve ')} ile birlikte çoklu bir aile oldunuz; her biri senin eşin.`
            : `${n} sözüne gözleri dolarak karşılık verdi: artık birbirinize bağlısınız.`
        );
      }
      break;
  }
  remember(c, now, `Oyuncuyla romantik bir an yaşadı (${level}).`);
  // +18: arzusu yüksekse bir sonraki adımı kendisi ister
  if (isAdultMode() && !c.bound && (level === 'flort' || level === 'itiraf' || level === 'opucuk')) {
    const a = adultOf(c);
    const nextLevel: RomanceLevel = level === 'flort' ? 'itiraf' : level === 'itiraf' ? 'opucuk' : 'yakinlik';
    if (a.libido >= 60 && rollDie(100) <= a.libido - 10) {
      c.invite = { level: nextLevel, at: now, text: nextLevel === 'yakinlik' ? 'seni yanına, baş başa kalmaya çağırıyor' : nextLevel === 'opucuk' ? 'dudaklarına bakıyor; öpülmeyi bekliyor' : 'duygularını kendisi açıyor' };
      lines.push(`${n} geri çekilmedi; aksine ${c.invite.text}. (Karşılık verirsen "yaklas" ${nextLevel}; istemezsen söylemen yeter, kırılmaz.)`);
    }
  }
  // Aldatma: sevgilin buradaysa ve kıskançsa öğrenir
  if (level !== 'iltifat') {
    for (const p of others) {
      if (p.status !== 'partide') continue;
      if (sharesFreely(p)) {
        p.mood = clamp(p.mood + (adultOf(p).poly === 'acik' ? 3 : -3), -100, 100);
        pairOf(p.id, c.id).affection = clamp(pairOf(p.id, c.id).affection + 3, -100, 100);
        lines.push(`${p.name} olanları biliyor ve sorun etmiyor; aranızdaki anlaşma bu.${adultOf(p).poly === 'acik' && adultOf(p).libido >= 70 ? ' Hatta merakla sana göz kırptı.' : ''}`);
        continue;
      }
      if (!p.romance.jealous) {
        p.tension = clamp(p.tension + 5, 0, 100);
        lines.push(`${p.name} olanları gördü; özgür ruhlu biri ama bir an gözlerinde bir gölge geçti.`);
        continue;
      }
      p.trust = clamp(p.trust - 30, -100, 100);
      p.affection = clamp(p.affection - 25, -100, 100);
      p.tension = clamp(p.tension + 40, 0, 100);
      p.stage = 3;
      p.stageAt = now;
      p.rejectedAt = now;
      const pr = pairOf(p.id, c.id);
      pr.tension = clamp(pr.tension + 40, 0, 100);
      remember(p, now, `Oyuncu onu ${c.name} ile aldattı.`);
      lines.push(`${p.name} olanları öğrendi: sevgilisini ${n} ile aldattın. Yıkıldı ve öfkeli; ilişkiniz bitti.`);
      if (p.axes.sadakat <= 0 || p.affection < 0) leave(p, now, 'aldatıldığı için seni terk etti', null);
    }
    // Kıskançlık: sana ilgi duyan diğerleri
    if ((c.stage ?? 0) >= 5) {
      for (const m of members()) {
        if (m.id === c.id || others.includes(m) || sharesFreely(m)) continue;
        if (m.stage >= 4 && m.attraction >= 55 && m.romance.jealous) {
          m.tension = clamp(m.tension + 10, 0, 100);
          pairOf(m.id, c.id).tension = clamp(pairOf(m.id, c.id).tension + 15, 0, 100);
          lines.push(`${m.name} aranızdakini fark etti ve kıskandı.`);
        }
      }
    }
  }
  return out(level === 'yakinlik' ? (steps ? 5 : 120) : level === 'iltifat' ? 1 : 5, lines.join(' '));
}

// ---------------------------------------------------------------------------
// Dövüş köprüsü (combat.ts kullanır)

export function combatAllies(): Companion[] {
  return members().filter((c) => !c.downed && !c.fled && c.hp > 0);
}

export function fearFor(kind: Encounter['kind']): FearKey | null {
  return kind === 'goblin' ? 'goblin' : kind === 'beast' ? 'kurt' : kind === 'patrol' ? 'muhafiz' : null;
}

/** Dövüş bittiğinde: baygınlar kalkar, birlikte dövüşenler yakınlaşır, kaçan kınanır */
export function onCombatEnded(won: boolean, now: number): string[] {
  const notes: string[] = [];
  const ms = members();
  if (!ms.length) return notes;
  party.afterCombatAt = now;
  const fought = ms.filter((m) => !m.fled);
  for (const m of ms) {
    if (m.downed) {
      m.downed = false;
      m.hp = Math.max(1, m.hp);
      notes.push(`${m.name} kendine geldi; ${healthWord(m)}.`);
    }
  }
  for (let i = 0; i < fought.length; i++) {
    fought[i].trust = clamp(fought[i].trust + 2, -100, 100);
    for (let j = i + 1; j < fought.length; j++) {
      const p = pairOf(fought[i].id, fought[j].id);
      p.affection = clamp(p.affection + 3, -100, 100);
    }
  }
  for (const m of ms.filter((x) => x.fled)) {
    m.fled = false;
    m.stress = clamp(m.stress - 20, 0, 100);
    for (const o of fought) pairOf(m.id, o.id).tension = clamp(pairOf(m.id, o.id).tension + 6, 0, 100);
    notes.push(`${m.name} dövüşte korkup kaçmıştı; utanarak geri döndü.`);
  }
  // Şifacı varsa yaraları sarar
  const healer = ms.find((m) => /şifacı/.test(m.role) && !m.downed);
  if (healer) {
    for (const m of ms) if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + 2 + rollDie(4));
    notes.push(`${healer.name} herkesin yaralarını sardı.`);
  }
  // Kişisel görev düşmanı yenildiyse görev ilerler
  for (const m of ms) {
    if (m.questFoeStep != null) {
      const step = m.questFoeStep;
      m.questFoeStep = null;
      if (won) {
        m.questStep = step;
        advanceQuest(m, now, notes);
      } else {
        m.questTryAt = now + DAY;
      }
    }
  }
  bump();
  return notes;
}

/** Bir yoldaş öldü (dövüşte) */
export function companionDied(c: Companion, now: number): string {
  c.status = 'oldu';
  c.leftAt = now;
  c.leftReason = 'öldü';
  for (const m of members()) {
    const p = pairOf(c.id, m.id);
    m.mood = clamp(m.mood - (p.stage >= 5 ? 60 : p.affection > 30 ? 30 : 15), -100, 100);
    m.stress = clamp(m.stress + 20, 0, 100);
  }
  bump();
  return `${c.name} öldü.`;
}

// ---------------------------------------------------------------------------
// Anlatıcıya giden özet

function knownName(k: PlayerKnowledge, c: Companion): string {
  return k.met.has(c.id) || (c.residentId && k.met.has(c.residentId)) ? c.name : 'adını bilmiyorsun (kendini tanıtmadı)';
}

export function describeParty(k: PlayerKnowledge, ch: PlayerCharacter, now: number): string[] {
  const lines: string[] = [];
  const ms = members();
  if (ms.length) {
    lines.push('');
    lines.push('PARTİ (seninle birlikte yol alan yoldaşlar; motorun tuttuğu durum. Değerleri sayıyla söyleme, davranışla göster; kimliği ["…"] eylemlerde kullan):');
    for (const c of ms) {
      const p: string[] = [];
      p.push(`${c.name}, ${c.race}, ${c.age} yaş, ${c.role}`);
      p.push(`görünüş: ${clip(c.look, 160)}`);
      p.push(`mizacı: ${c.traits.join(', ')}`);
      p.push(`durumu: ${healthWord(c)} (can ${Math.round(c.hp)}/${c.maxHp}), ruh hâli ${moodWord(c)}`);
      p.push(`sana karşı: ${attitudeWord(c)}; aranızdaki bağ: ${STAGE_LABEL[c.stage]}`);
      if (c.goalKnown) p.push(`bildiğin amacı: ${c.goal}${c.questDone ? ' (gerçekleşti)' : c.promised ? ' (yardım sözü verdin)' : ''}`);
      else p.push(`dışarıdan görünen: ${c.goalHint}`);
      if (c.fearsKnown.length) p.push(`bildiğin korkuları: ${c.fearsKnown.map((f) => FEAR_LABEL[f]).join(', ')}`);
      if (c.learned.length) p.push(`hakkında öğrendiklerin: ${[...new Set(c.learned)].slice(-3).join(' / ')}`);
      const mem = memoryLine(c.residentId ?? c.id, now, 4);
      if (mem) p.push(mem);
      if (c.wish) p.push(`şu an istediği: ${c.wish.text}`);
      if (c.objection && now - c.objection.at < 2 * DAY) p.push(`son itirazı: ${c.objection.text}`);
      if (c.leaveWarnedAt != null) p.push('ayrılmayı düşünüyor');
      if (c.bound) p.push('senin esirin (satın aldın, azat etmedin); emirlere uyar ama içinde öfke birikiyor, fırsat bulursa kaçabilir');
      if (c.wantsConfess) p.push('seninle yalnız konuşmak, duygularını açmak istiyor');
      if (isAdultMode() && canOpen(c, now) && c.invite && now - c.invite.at < 6 * HOUR) p.push(`kendi isteğiyle: ${c.invite.text} (karşılık için "yaklas" ${c.invite.level})`);
      if (c.drunkUntil != null && now < c.drunkUntil) p.push('sarhoş (yakınlık olmaz)');
      // Rol notu: anlatıcının kişiyi tutarlı oynatması için (oyuncuya söylenmez)
      const rn: string[] = [];
      const top = (sign: 1 | -1) =>
        DEED_IDS.filter((d) => sign * valueOf(c, d) >= 2)
          .sort((a, b) => sign * (valueOf(c, b) - valueOf(c, a)))
          .slice(0, 4)
          .map((d) => DEED_LABEL[d])
          .join(', ') || 'belirgin değil';
      rn.push(`değer verdiği: ${top(1)}`);
      rn.push(`nefret ettiği: ${top(-1)}`);
      if (romanceCompatible(c, ch)) {
        rn.push(
          c.stage >= 4
            ? `sana romantik ilgi duyuyor; onu çeken: ${c.romance.drawnTo}; soğutan: ${c.romance.putOffBy}`
            : `romantik bir ilgisi henüz yok ama olabilir; onu çeken: ${c.romance.drawnTo}`
        );
      } else if (offLimits(c) && c.stage >= 4) rn.push('aranızdaki bağ ve sevgi sürüyor; flört, romantik ya da cinsel bir an yaşanmaz, konusu da açılmaz');
      else rn.push('sana romantik bir ilgisi yok; flörte nazikçe mesafe koyar');
      if (c.intimate) rn.push('aranızda bir yakınlık yaşandı');
      if (isAdultMode() && freeAdult(c)) {
        const a = adultOf(c);
        if (a.femboy) rn.push(FEMBOY_NOTE);
        rn.push(`cinsel arzusu ${a.libido >= 70 ? 'yüksek, sık sık kendisi girişir' : a.libido >= 45 ? 'orta' : 'düşük, çekingen'}; hoşlandıkları: ${a.desires.join(', ')}`);
        rn.push(c.polyOk ? 'seninle çoklu ilişkiye razı oldu' : POLY_LABEL[a.poly]);
      }
      p.push(`rol notu (oyuncuya söyleme, yalnızca davranışına yansıt): ${rn.join('; ')}`);
      lines.push(`- [${c.id}] ${p.join('; ')}.`);
    }
    const rels: string[] = [];
    for (let i = 0; i < ms.length; i++)
      for (let j = i + 1; j < ms.length; j++) {
        const w = pairWord(pairOf(ms[i].id, ms[j].id));
        if (w) rels.push(`${first(ms[i])} ve ${first(ms[j])}: ${w}`);
      }
    if (rels.length) lines.push(`YOLDAŞLARIN ARASINDA: ${rels.join('; ')}.`);
    lines.push(`Kendi kararlarını verirler: itiraz ederler, ister, gerekirse giderler. Romantik ilgi yalnızca motorun bildirdiği kadardır.`);
  }
  // Az önce yanındayken ayrılanlar: anlatıcı onları sahnede sanıp konuşturmasın
  const gone = Object.values(party.companions).filter((c) => c.status === 'aday' && c.home.road && !c.roadSpot && k.met.has(c.id) && now - c.lastTalkAt < 12 * HOUR);
  if (gone.length) lines.push(`ARTIK YANINDA DEĞİL: ${gone.map((c) => knownName(k, c)).join(', ')} yoluna gitti. Sahnede yok; konuşmaz, bir şey yapmaz. Oyuncu ona seslenirse cevap gelmez, yalnız olduğunu fark eder.`);
  // Yolda karşılaşılan yolcu
  const road = Object.values(party.companions).filter(
    (c) => c.status !== 'partide' && c.roadSpot && Math.hypot(c.roadSpot.x - k.x, c.roadSpot.y - k.y) * KM_PER_PX < 1.5
  );
  for (const c of road) {
    lines.push('');
    lines.push(
      `YAKINDAKİ YOLCU (konuşmak için "konus", kisi: ${c.id}; partiye almak için "davet"): ${knownName(k, c)}; ${c.occupation}, ${c.race}; görünüş: ${c.look}; mizacı: ${c.traits.join(', ')}; sana karşı: ${attitudeWord(c)}; dışarıdan görünen: ${c.goalHint}.${candidateMemory(k, c, now)}${adultCandidateNote(c, now)}`
    );
  }
  const o = party.offer;
  if (isAdultMode() && limits().offers && o && !offerOff(o.byName, playerGender(ch) === 'kadın') && o.until > now && o.sid === k.currentSettlement) {
    lines.push('');
    lines.push(
      `BEKLEYEN TEKLİF: ${o.by} (${o.byName}) senden ${o.ask} istiyor; karşılığında ${o.reward.text}. Oyuncu kabul ederse {"tur": "teklif", "cevap": "kabul"}, reddederse {"tur": "teklif", "cevap": "ret"}. Ret zorlamaya dönüşmez.`
    );
  }
  return lines;
}

/** Yerleşimdeki aday gezginlerin kişi listesine eklenecek satırları */
function adultCandidateNote(c: Companion, now: number): string {
  // Yol kesen ya da saldıran birine romantik rol notu gitmez
  const st = getMinds()[c.id]?.stance;
  if (!isAdultMode() || !freeAdult(c) || st === 'soy' || st === 'saldir') return '';
  const a = adultOf(c);
  const p: string[] = [];
  if (a.femboy) p.push(FEMBOY_NOTE);
  p.push(`hoşlandıkları: ${a.desires.join(', ')}`);
  if (canOpen(c, now) && c.invite && now - c.invite.at < 6 * HOUR) p.push(`kendi isteğiyle ${c.invite.text} (karşılık için "yaklas" ${c.invite.level})`);
  if (c.expiresAt != null) p.push('yalnızca bugün burada');
  return ` +18 rol notu: ${p.join('; ')}.`;
}

function candidateMemory(k: PlayerKnowledge, c: Companion, now: number): string {
  if (!k.met.has(c.id)) return '';
  const m = memoryLine(c.residentId ?? c.id, now, 4);
  return m ? ` ${m}.` : '';
}

export function candidateLine(k: PlayerKnowledge, c: Companion): string {
  return `- [${c.id}] ${knownName(k, c)}; ${c.occupation}, ${c.race}, ${c.age} yaş; görünüşü: ${c.look}; mizacı: ${c.traits.join(', ')}; sana karşı: ${attitudeWord(c)}; dışarıdan görünen: ${c.goalHint};${candidateMemory(k, c, party.lastHourAt)}${adultCandidateNote(c, party.lastHourAt)} ${
    c.bound
      ? `bir esir, sahibi tarafından satılık (istenen fiyat ${formatMoney(c.bound.price)}; satın almak için "al" eylemi, "kisi": ${c.id}); kendi isteğiyle gidemez`
      : 'yol arkadaşı olabilecek biri (partiye almak için "davet")'
  }.`;
}

/**
 * Sahne kartı: şu an sahnede birlikte bulunanlar arasındaki görünür ilişkiler.
 * Sahnedeki yoldaş ve adaylar ile bulunulan yerleşimin halkı ya da karşılaşılan devriye
 * arasında tohumda yazılı bir ilişki varsa anlatıcıya bildirilir (ör. sürgün bir izci ile
 * onu sürgün eden şehrin korucuları). Böylece anlatıcı onları aynı safta göstermez.
 * Tohumda ilişki yoksa aynı yerleşimden olanların tanışıklığı yazılır (acquaintance.ts).
 */
export function describeSceneRelations(k: PlayerKnowledge, patrolSid: string | null, escorted = false): string[] {
  const sids = new Set<string>();
  if (patrolSid) sids.add(patrolSid);
  if (k.currentSettlement) sids.add(k.currentSettlement);
  const present = Object.values(party.companions).filter((c) => {
    if (c.status === 'oldu') return false;
    if (c.status === 'partide') return true;
    if (c.roadSpot) return Math.hypot(c.roadSpot.x - k.x, c.roadSpot.y - k.y) * KM_PER_PX < 1.5;
    return !c.home.road && k.currentSettlement === c.home.sid;
  });
  const out: string[] = [];
  for (const c of present) {
    const st = c.seedId ? getSeed(c.seedId)?.standing : undefined;
    if (!st) continue;
    for (const sid of sids) {
      const t = st[sid as SettlementId];
      if (!t) continue;
      const who = sid === patrolSid ? 'bu devriye' : 'buranın halkı ve muhafızları';
      out.push(`- ${knownName(k, c)} [${c.id}] ile ${who}: ${t}`);
    }
  }
  const label = (c: Companion) => (k.met.has(c.id) ? c.name : c.occupation);
  const group = escorted ? 'korucular' : 'devriye';
  if (patrolSid) {
    for (const c of present) {
      if (c.seedId && getSeed(c.seedId)?.standing?.[patrolSid as SettlementId]) continue;
      if (!c.roadSpot && hometownOf(c) !== patrolSid) continue;
      out.push(`- ${label(c)} [${c.id}] ile ${group}: ${patrolRelation(c, patrolSid as SettlementId, group)}.`);
    }
  }
  // Aynı yerleşimden yolcular ve yoldaşlar (yoldaşların kendi arası YOLDAŞLARIN ARASINDA satırında)
  for (let i = 0; i < present.length; i++)
    for (let j = i + 1; j < present.length; j++) {
      const [a, b] = [present[i], present[j]];
      if ((a.status === 'partide' && b.status === 'partide') || !hometownOf(a) || hometownOf(a) !== hometownOf(b)) continue;
      out.push(`- ${label(a)} [${a.id}] ile ${label(b)} [${b.id}]: aynı yerleşimden; ${knowEachOther(a, b) ? 'şahsen tanışıyorlar' : 'hemşehri olduklarını anlarlar ama şahsen tanışmıyorlar'}.`);
    }
  if (!out.length) return [];
  return ['', 'SAHNEDEKİLER ARASINDAKİ İLİŞKİLER (herkesin gördüğü davranış; anlatı buna uymalı):', ...out];
}

/** Oyuncunun yazdığından bir davranış çıkarılamaz; anlatıcı bildirir. Ayrıştırma: */
export function parseDeeds(raw: unknown): Deed[] {
  if (!Array.isArray(raw)) return [];
  const out: Deed[] = [];
  for (const x of raw) {
    const s = fold(String(x ?? '')).replace(/[^a-z_]/g, '');
    const d = DEED_IDS.find((id) => fold(id) === s || s.startsWith(fold(id).slice(0, 5)));
    if (d) out.push(d);
  }
  return out;
}

export { AXES, COMPANION_SEEDS, DEED_IDS, DEED_LABEL, FEAR_LABEL };
export type { Deed, FearKey };

/** Uzun metni cümle sınırında kısalt (anlatıcıya giden metin) */
function clip(t: string, max: number): string {
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const dot = cut.lastIndexOf('. ');
  return dot > max * 0.5 ? cut.slice(0, dot + 1) : `${cut.replace(/[ ,;]+\S*$/, '')}…`;
}
