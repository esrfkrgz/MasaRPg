import { WALLED_CITIES } from '../worldData';
import { sharesPlayerName } from '../playerName';
import type { MergedMapZone } from '../cityPatch';
import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { KM_PER_PX } from '../mapGrid';
import type { PlayerKnowledge } from '../playerKnowledge';
import { RESIDENTS } from '../residents';
import { clearEncounter, forceEncounter, getEncounter } from './actions';
import type { PlayerCharacter } from './character';
import { patrolProfile, type Encounter } from './combat';
import { raceOf, speechStyle } from './speech';
import { strangerLore } from '../strangers';
import { getSeed, type Axis } from './companions';
import { hometownOf, knowsPatrol } from './acquaintance';
import { readScene, sceneKey, type Scene } from './scene';
import { rollDie } from './dice';
import { itemByName } from './items';
import { axesFromTraits, canConsent, describeNight, dropNight, forces, getParty, grown, members, nightNow, nightTurn, storyTeller, storyTurn, type Companion, type NightWorld } from './party';
import { hitsTopic, limits } from './limits';
import { childish, isGrown } from './grown';
import { boundByNeed } from '../leverage';
import { getNpcProfiles } from '../npcLife';
import { isExplicit, isSexual } from './openScene';
import { splitSentences, stripSentences } from './narrationGuard';
import { parleyBeat, parleying, parleyIntent, parleyTurn } from './parley';
import { beatIntent, hearPlayer, setBeat, storyBeat, turnBeat, type Beat, type BeatState } from './beats';
import { openingLeads, openingMindLine, openingTurn } from './openingQuest';
import type { Act, ActorSheet } from './initiative';
import { dealBeat, dealNow, dealTurn } from './dealings';
import { dealHooks } from './quests';
import { openPlight } from './plight';
import { directionLabel } from './worldBrief';
import { topicsLine } from './npcTopics';
import { getLastTalk, getPlace, partyList, peopleHere } from './town';
import { clearCustodyNews, custodyImpression, custodyNewsTold, custodyPolicy, onlyAsks, shouldEscort, startEscort, tickCustody } from './custody';
import { arrestTurn, atGunpoint, surrenders } from './arrest';
import { storyScenesTold } from './storyDirector';
import { bountyIn, isFeared } from './skills';
import { nearestSettlement } from './playerWorld';
import { getReputation, getSettlementName } from '../settlementPolitics';
import { answerTo, type Answer, type AnswerFacts } from './answer';
import { seeded, traitsOf, type PastDecision, type Traits } from './decision';
import { isTalk, plain } from './intent';
import type { Ask, Listener, Reading } from './reading';

/**
 * Zihin: oyuncunun karşılaştığı her akıllı varlık (yolcu, sakin, devriye, goblin sürüsü)
 * kendi kişiliğine, amacına, o anki hâline ve oyuncuya güvenine bakarak kendisi karar verir.
 *
 * Kararı motor verir ve uygular (yardım eder, soymaya kalkar, saldırır, çekilir); anlatıcı
 * yalnızca o varlıkmış gibi oynar. Emin olamayan varlık önce soru sorar; oyuncunun
 * cevaplarının onda bıraktığı izlenimi anlatıcı "izlenim" alanıyla bildirir, motor kararı
 * yeniden verir. İyi biri saldırmaz ve soymaz; iyiliği amacından ağır basıyorsa yardım eder.
 */

const HOUR = 60;

export type Stance = 'yardim' | 'sorgula' | 'ticaret' | 'dostca' | 'mesafeli' | 'kacin' | 'soy' | 'saldir' | 'gotur' | 'gozetim';

export const STANCE_LABEL: Record<Stance, string> = {
  yardim: 'yardım etmeye karar verdi',
  sorgula: 'karar vermeden önce seni tartmak, sana soru sormak istiyor',
  ticaret: 'seninle alışveriş ya da pazarlık yapmak istiyor',
  dostca: 'sana dostça yaklaşıyor',
  mesafeli: 'mesafeli duruyor; sana bulaşmayacak ama yardım da etmeyecek',
  kacin: 'senden uzaklaşmaya karar verdi',
  soy: 'seni soymaya karar verdi',
  saldir: 'sana saldırmaya karar verdi',
  gotur: 'seni salmayacak; kendi yerleşimlerine götürüp sorgulatacak',
  gozetim: 'seni devriyenin elinde gördü; seni sorgulamayacak, senden cevap beklemiyor',
};

export interface MindState {
  stance: Stance | null;
  at: number;
  /** Ağzından çıkmış emirler ve anlatılmış olaylar (anahtar → an): bir daha istenmez */
  told?: Record<string, number>;
  /** Sorusu: soruldu, oyuncu cevap verdi. Yoksa henüz sorulmadı */
  asking?: 'soruldu' | 'cevap';
  /** Soruya kaç kez cevap yerine başka şey geldi */
  waits?: number;
  why: string;
  /** Oyuncunun cevaplarının ve davranışının bıraktığı izlenim (-10..10) */
  impression: number;
  asked: number;
  answered: number;
  dirty: boolean;
  /** Karar verilirken sahnenin durumu (scene.ts); değişince karar yenilenir */
  scene?: string;
  questions: string[];
  helpedAt?: number;
  /** Kararın motorca uygulanmış sonucu (kısa bir süre DURUM'da görünür) */
  effect?: { text: string; at: number };
  lastNote?: string;
  /** Oyuncunun son isteğine verdiği cevap; koşul koyduysa istediği para */
  reply?: { ask: Ask; id: Answer['id']; at: number; price: number };
  /** Konu başına son karar: puanlar değişmedikçe aynı soruya aynı cevap */
  decided?: Record<string, PastDecision>;
  /** Oyuncunun bu andaki sözünün etkisi zaten işlendi (anlatıcı aynı etkiyi ikinci kez bildirmesin) */
  readAt?: number;
  /** Kendi kararıyla son yaptıkları (initiative.ts) */
  acts?: string[];
  /** Yardım etmeye karar verdi ama henüz yapmadı: önce fark eder, sonra teklif eder, oyuncu isterse yapar (beats.ts) */
  offer?: BeatState & { need: Need; text: string };
}

type Need = NonNullable<PlayerRead['need']>;
const ASK_OF: Record<Need, Ask> = { can: 'yara', su: 'yiyecek', yemek: 'yiyecek', yol: 'yol' };
const OFFER_WORD: Record<Need, [string, string]> = {
  can: ['yarasına bakabileceğini', 'Yaralarıma bakmasını isterim.'],
  su: ['suyundan verebileceğini', 'Biraz su isterim.'],
  yemek: ['azığından verebileceğini', 'Biraz yiyecek isterim.'],
  yol: ['buraları bildiğini, yolu gösterebileceğini', 'Bana yolu tarif etmesini isterim.'],
};

function offerBeat(o: NonNullable<MindState['offer']>): Beat {
  return o.step === 0
    ? {
        niyet: `Oyuncunun hâlini fark eder (${o.text} görünüyor) ve tek kısa soru sorar: ne zamandır yolda olduğu ya da bu hâle nasıl geldiği.`,
        yok: 'yardım teklifi, bir şey isteyip istemediği, yön, uzaklık, yerleşim adı, verdiği bir şey',
        options: [OFFER_WORD[o.need][1], 'Hâlimi kısaca anlatırım.', 'Yardıma ihtiyacım yok.'],
      }
    : {
        niyet: `İsterse ${OFFER_WORD[o.need][0]} söyler ve oyuncunun cevabını bekler; henüz yapmaz.`,
        yok: 'yön, uzaklık, yerleşim adı, verdiği bir şey',
        options: [OFFER_WORD[o.need][1], 'Gerek yok, teşekkür ederim.'],
      };
}

let minds: Record<string, MindState> = {};

export function getMinds(): Record<string, MindState> {
  return minds;
}
export function setMinds(v: Record<string, MindState> | null | undefined) {
  minds = v ?? {};
  shown = [];
  clearCustodyNews();
}

// ---------------------------------------------------------------------------
// Söylendi defteri: motorun notu üç türdür.
//   Olay   (su verdi, şehre soktu)     bir kez anlatılır, sonra gitmez.
//   İstek  (soru, teklif, emir)        bir kez söylenir; oyuncu cevap verince kapanır.
//   Durum  (mesafeli, yanında yürüyor) arka plandır; kimseye yeni bir şey yaptırmaz.
// Not yazılırken yalnızca "gösterildi" denir; anlatıcı gerçekten anlatınca notesTold() onu kapatır.
// Böylece başarısız bir model çağrısında hiçbir şey kaybolmaz. Yeni bir emir yazan, once() ile yazar.

/** Aynı emir bu kadar süre (dk) yinelenmez */
const TOLD_FOR = 6 * HOUR;
let shown: { id: string; key: string }[] = [];

const wasTold = (m: MindState, key: string, now: number) => now - (m.told?.[key] ?? -Infinity) < TOLD_FOR;
function tell(m: MindState, key: string, now: number) {
  (m.told ??= {})[key] = now;
}
/** İlk kez söylenecekse emir, söylendiyse yalnızca karşılık */
function once(b: Being, m: MindState, key: string, now: number, order: string, after = ANSWER_ONLY): string {
  if (wasTold(m, key, now)) return after;
  shown.push({ id: b.id, key });
  return order;
}
const ANSWER_ONLY = 'KARŞILIK VER: oyuncunun dediğine ya da yaptığına kısaca karşılık verir; söylediğini yinelemez, yeni bir şey istemez. Oyuncu ona bir şey demediyse susabilir.';

/** Anlatıcı bu turu anlattı: gösterilen olaylar ve emirler kapanır */
export function notesTold(ctx: Omit<MindCtx, 'zones'>): void {
  for (const { id, key } of shown) {
    const m = minds[id];
    if (!m) continue;
    if (key === 'soru') m.asking = 'soruldu';
    else tell(m, key, ctx.minutes);
  }
  shown = [];
  const e = getEncounter();
  if (e && !e.hostile) e.told = true;
  else if (e) e.warned = true;
  custodyNewsTold();
  storyScenesTold(ctx.character, ctx.k);
}

/** Oyuncu konuştu: sorulmuş soru cevaplandıysa kapanır. Karşı soru ya da başka bir iş en çok bir tur bekletir */
function hearAnswers(ctx: MindCtx, said: string) {
  if (!said) return;
  for (const b of sceneBeings(ctx)) {
    const m = minds[b.id];
    if (m?.stance !== 'sorgula' || m.asking !== 'soruldu') continue;
    if (!isTalk(said, true) || onlyAsks(said)) m.waits = (m.waits ?? 0) + 1;
    if ((m.waits ?? 0) >= 2 || (isTalk(said, true) && !onlyAsks(said))) m.asking = 'cevap';
  }
}

function mindOf(id: string): MindState {
  return (minds[id] ??= { stance: null, at: -Infinity, why: '', impression: 0, asked: 0, answered: 0, dirty: true, questions: [] });
}

// ---------------------------------------------------------------------------
// Varlıklar

type BeingKind = 'yolcu' | 'sakin' | 'devriye' | 'goblin';

interface Being {
  /** Sakin için: açıkça yetişkin mi (grown.ts) */
  grown?: boolean;
  id: string;
  name: string;
  kind: BeingKind;
  axes: Record<Axis, number>;
  /** -100..100 */
  trust: number;
  /** -100..100 */
  mood: number;
  /** 0..100 */
  stress: number;
  goal: string;
  archetype?: string;
  count: number;
  inTown: boolean;
  /** Amacı oyuncuyla çatışıyor mu (ör. başına ödül konmuş biri ve onu arayan devriye) */
  conflict: number;
  conflictWhy?: string;
  /** Kendi ihtiyacı: aç, çaresiz (soymaya iter) */
  desperation: number;
  healer: boolean;
  companion?: Companion;
  enc?: Encounter;
  sid?: string;
  /** Karakter kartı: nasıl konuşur, örnek söz, ne bilir */
  speech?: string;
  sample?: string;
  knows?: string;
  /** Konuşma konuları için meslek */
  occupation?: string;
  /** Karar kuralının kullandığı huylar (decision.ts); topluluklarda yok */
  traits?: Traits;
}

export interface MindCtx {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  zones: MergedMapZone[];
  character: PlayerCharacter;
  minutes: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Elle yazılmış kişilerde eksenler, sakinlerde sıfatlar ve meslek esas alınır; partiye katılınca huyu değişmez */
export function companionTraits(c: Companion): Traits {
  if (c.residentId) return residentTraits(c.residentId, c.traits, c.occupation);
  return traitsOf({ id: c.seedId ?? c.id, words: c.traits, axes: c.axes, occupation: c.occupation });
}

function residentTraits(id: string, words: string[], occupation: string): Traits {
  return traitsOf({ id, words, occupation, leaning: RESIDENTS.find((x) => x.id === id)?.disposition });
}

function beingFromCompanion(c: Companion): Being {
  const arch = c.archetype;
  return {
    id: c.id,
    name: c.name,
    kind: 'yolcu',
    axes: c.axes,
    trust: c.trust,
    mood: c.mood,
    stress: c.stress,
    goal: c.goal,
    archetype: arch,
    count: arch === 'haydut' ? 2 : 1,
    inTown: false,
    conflict: 0,
    desperation: arch === 'kacak' ? 1.2 : arch === 'haydut' ? 0.6 : 0,
    healer: /şifa|ot|rahip|hacı/i.test(`${c.role} ${c.occupation}`) || arch === 'sifaci' || arch === 'haci',
    companion: c,
    speech: speechStyle(c.race, c.traits, c.axes),
    knows: `kendi hayatı ve mesleği (${c.occupation}); yolda duydukları`,
    occupation: c.occupation,
    traits: companionTraits(c),
  };
}

function beingFromEncounter(e: Encounter, ch: PlayerCharacter, economy: WorldEconomyState): Being | null {
  if (e.kind === 'goblin') {
    const alive = e.foes.filter((f) => f.state === 'ayakta').length;
    const camp = e.campId != null ? economy.goblinCamps.find((c) => c.id === e.campId) : undefined;
    // Kalabalık ama yoksul kamp: aç goblin daha gözü kara
    const hungry = camp ? clamp(1 - (camp.lootCopper ?? 0) / 400, 0, 1) : 0.5;
    return {
      id: `m_goblin_${e.campId ?? 0}`,
      name: 'goblinler',
      kind: 'goblin',
      axes: { cesaret: alive >= 4 ? 1 : 0, merhamet: -2, hirs: 2, durustluk: -2, sosyallik: -1, sadakat: 0 },
      trust: 0,
      mood: 0,
      stress: 0,
      goal: 'kampa yiyecek ve parlak şeyler götürmek',
      count: alive,
      inTown: false,
      conflict: 0,
      desperation: hungry,
      healer: false,
      enc: e,
      speech: 'bozuk Ortak Dil: kısa, kırık cümleler, yanlış ekler, homurtu ve cıyaklama; aptalca ama tehditkâr',
      sample: 'Sen... yiyecek ver. Yoksa biz kes.',
      knows: 'kampları, ormandaki av ve yağma yerleri; başka hiçbir şey',
    };
  }
  if (e.kind === 'patrol') {
    const sid = /Yeşilkoru/i.test(e.label) ? 'yesilkoru' : /Çamlıyuva/i.test(e.label) ? 'camliyuva' : /Başakbükü/i.test(e.label) ? 'basakbuku' : /Söğütçay/i.test(e.label) ? 'sogutcay' : 'altinova';
    const bounty = bountyIn(ch, sid);
    const rep = getReputation(economy, sid as never);
    const pp = patrolProfile(e.label);
    return {
      id: `m_devriye_${sid}`,
      name: 'devriye',
      kind: 'devriye',
      axes: { cesaret: 1, merhamet: 0, hirs: 0, durustluk: 1, sosyallik: 0, sadakat: 2 },
      trust: clamp(rep, -100, 100),
      mood: 0,
      stress: 0,
      goal: `${getSettlementName(sid as never)} topraklarını korumak, yabancıları tanımak`,
      count: Math.max(3, e.foes.length || 4),
      inTown: false,
      conflict: bounty > 0 ? 2 : rep <= -30 ? 1 : 0,
      conflictWhy: bounty > 0 ? `başına ${getSettlementName(sid as never)} tarafından ödül konmuş; onlar seni yakalamakla görevli` : rep <= -30 ? 'yerleşimlerinde adın kötüye çıkmış' : undefined,
      desperation: 0,
      healer: false,
      enc: e,
      sid,
      speech: pp?.speech,
      sample: pp?.sample,
      knows: [pp?.knows, strangerLore(sid as never)].filter(Boolean).map((t) => t!.replace(/\.+$/, '')).join('. '),
      occupation: 'devriye muhafızı',
    };
  }
  return null;
}

function beingFromResident(ctx: MindCtx, id: string): Being | null {
  const sid = ctx.k.currentSettlement;
  const lm = sid ? getPlace(ctx.k) : null;
  if (!sid || !lm) return null;
  const p = peopleHere(ctx.economy, sid, lm).find((x) => x.id === id);
  if (!p) return null;
  const r = RESIDENTS.find((x) => x.id === id);
  const n = ctx.economy.npcs?.[id];
  const bounty = bountyIn(ctx.character, sid);
  return {
    id,
    name: p.name,
    kind: 'sakin',
    axes: axesFromTraits(p.traits, r?.disposition ?? 'gri'),
    trust: (n?.trust ?? 0) + getReputation(ctx.economy, sid) * 0.4,
    mood: n ? (n.mood - 50) * 2 : 0,
    stress: n ? clamp((60 - n.mood) * 1.5, 0, 100) : 0,
    goal: p.goal ?? '',
    count: 1,
    inTown: true,
    conflict: bounty > 0 ? 1 : 0,
    conflictWhy: bounty > 0 ? 'başına ödül konduğunu biliyor' : undefined,
    desperation: n && n.wealth < 15 ? 0.6 : 0,
    healer: /şifa|hekim|ebe|otacı|rahip/i.test(p.occupation),
    sid,
    speech: speechStyle(raceOf(p.kin), p.traits, axesFromTraits(p.traits, r?.disposition ?? 'gri')),
    knows: `kendi işi ve hayatı (${p.occupation}), ${getSettlementName(sid)} ve buradaki söylentiler`,
    occupation: p.occupation,
    grown: isGrown({ age: p.age, residentId: id, words: [p.occupation, p.publicImage, p.kin, ...p.traits] }),
    traits: residentTraits(id, p.traits, p.occupation),
  };
}

/** Açılış görevindeki ilk konuşmaları görev yürütür (araya dövüş girerse herkes kendi başına davranır) */
const ledByOpening = (ctx: MindCtx, id: string) => openingLeads(ctx.character, id) && !sceneNow(ctx).hostile;

/** Şu an sahnede olan akıllı varlıklar */
function sceneBeings(ctx: MindCtx): Being[] {
  const out: Being[] = [];
  if (sceneNow(ctx).confined) return out;
  const e = getEncounter();
  if (e && e.mindId == null) {
    const b = beingFromEncounter(e, ctx.character, ctx.economy);
    if (b) out.push(b);
  }
  const party = getParty();
  for (const c of Object.values(party.companions)) {
    if (c.status === 'partide' || c.status === 'oldu' || !c.roadSpot) continue;
    if (c.roadSpot.until < ctx.minutes) continue;
    if (Math.hypot(c.roadSpot.x - ctx.k.x, c.roadSpot.y - ctx.k.y) * KM_PER_PX >= 1.5) continue;
    out.push(beingFromCompanion(c));
  }
  // Yerleşimde son iki saatte konuşulan kişiler
  if (ctx.k.currentSettlement) {
    const lt = getLastTalk();
    for (const [id, at] of Object.entries(lt)) {
      if (ctx.minutes - at > 2 * HOUR) continue;
      const b = beingFromResident(ctx, id);
      if (b) out.push(b);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Oyuncuyu nasıl görüyorlar

interface PlayerRead {
  /** Göründüğü kadar tehlikeli (0..6) */
  threat: number;
  weak: boolean;
  armed: boolean;
  /** Soymaya değer mi */
  loot: number;
  need: 'can' | 'su' | 'yemek' | 'yol' | null;
  needText: string;
  /** İhtiyaç ağır mı (çok yaralı, çok aç/susuz) */
  severe: boolean;
  allies: number;
}

function readPlayer(ctx: MindCtx): PlayerRead {
  const ch = ctx.character;
  const armed = ch.inventory.some((x) => !!itemByName(x)?.dmg);
  const allies = members().filter((m) => !m.downed && m.hp > 0).length;
  const hpR = ch.hp / Math.max(1, ch.maxHp);
  const threat = clamp((ch.level ?? 1) * 0.5 + (armed ? 1 : 0) + (ch.armor ? 0.7 : 0) + allies * 1.2 + (isFeared(ch) ? 1.5 : 0) - (hpR < 0.4 ? 1 : 0), 0, 6);
  const loot = clamp(ch.money / 200 + ch.inventory.length / 12 + (ch.armor ? 0.5 : 0), 0, 3);
  let need: PlayerRead['need'] = null;
  let needText = '';
  if (hpR < 0.5) (need = 'can'), (needText = 'yaralı');
  else if (ch.needs.susuzluk >= 55) (need = 'su'), (needText = 'susuz');
  else if (ch.needs.aclik >= 60) (need = 'yemek'), (needText = 'aç');
  else if (!ctx.k.currentSettlement && ctx.k.visitedSettlements.size === 0) (need = 'yol'), (needText = 'yolunu bilmiyor');
  const severe = hpR < 0.3 || ch.needs.susuzluk >= 85 || ch.needs.aclik >= 85;
  return { threat, weak: threat < 1.5 && allies === 0, armed, loot, need, needText, severe, allies };
}

// ---------------------------------------------------------------------------
// Karar

interface Decision {
  stance: Stance;
  why: string;
}

function sceneNow(ctx: MindCtx): Scene {
  return readScene(ctx, getEncounter());
}

/**
 * Varlığın kendi kararı sahnenin bütünüyle tartılır. Başka biriyle dövüş varken kimse soru sormaz.
 * Oyuncu bir devriyenin elindeyken yoldan geçen biri onu durdurup hesap sormaz: merak ettiğini
 * devriyeye sorar ve yoluna gider; niyeti kötü olan silahlı devriyeyi görünce uzaklaşır.
 */
function decide(b: Being, pr: PlayerRead, m: MindState, ctx: MindCtx): Decision {
  const d = decideAlone(b, pr, m, ctx);
  if (b.enc) return d;
  const s = sceneNow(ctx);
  if (s.hostile) {
    if (b.kind === 'yolcu' && !(b.axes.cesaret >= 1 && b.axes.merhamet >= 0)) return { stance: 'kacin', why: 'yanında bir çatışma var; bulaşmak istemiyor' };
    return { stance: 'mesafeli', why: 'yanında bir çatışma var; kenara çekildi, tetikte, soru sormanın sırası değil' };
  }
  if (b.kind !== 'yolcu' || !s.guard) return d;
  if (d.stance === 'soy' || d.stance === 'saldir') return { stance: 'kacin', why: 'niyeti iyi değildi ama yanında silahlı bir devriye var' };
  // Oyuncuyu buraya getiren kişi yanından geçen bir yabancı değildir: devriyeye onu nerede bulduğunu anlatır
  if (b.companion?.escortUntil != null && b.companion.escortUntil > ctx.minutes) return { stance: 'dostca', why: 'seni o buldu, buraya kadar da o getirdi' };
  if (d.stance === 'kacin' || (d.stance === 'yardim' && pr.need !== 'yol')) return d;
  // Devriyeyle arası bozuk olan (ör. sürgün) onlara yanaşmaz
  const seed = b.companion?.seedId ? getSeed(b.companion.seedId) : undefined;
  if (seed?.standing?.[s.guard]) return { stance: 'mesafeli', why: 'devriyeyle arası iyi değil; onların yanında sana yanaşmıyor' };
  return { stance: 'gozetim', why: 'seninle zaten devriye ilgileniyor' };
}

function decideAlone(b: Being, pr: PlayerRead, m: MindState, ctx: MindCtx): Decision {
  const a = b.axes;
  const good = a.merhamet + a.durustluk * 0.6;
  const trust = clamp((b.trust + m.impression * 7) / 100, -1, 1);
  const mood = clamp(b.mood / 100, -1, 1);
  const stress = clamp(b.stress / 100, 0, 1);
  // Güç dengesi: >0 kendini daha güçlü görüyor
  const power = b.count * (1 + a.cesaret * 0.25) - pr.threat;
  const why: string[] = [];

  // --- Goblinler: yarım akıllı, açgözlü; sayıya ve korkuya göre davranırlar
  if (b.kind === 'goblin') {
    if (isFeared(ctx.character) || power < -1.5) return { stance: 'kacin', why: 'sen onlardan güçlü görünüyorsun; goblinler korkunca dağılır' };
    if (m.impression >= 3) return { stance: 'ticaret', why: 'daha önce onlara bir şey verdin; seni "iyi adam" sayıyorlar, takas istiyorlar' };
    if (power > 1.5 && pr.weak) return { stance: 'saldir', why: `${b.count} kişiler, sen yalnız ve zayıf görünüyorsun` };
    if (b.desperation > 0.5 || pr.loot >= 1) return { stance: 'soy', why: 'açlar ve üstündekine göz diktiler; kavga etmeden almayı deniyorlar' };
    if (m.asked === 0 && rollDie(100) <= 35) return { stance: 'sorgula', why: 'meraklandılar; ne olduğunu anlamaya çalışıyorlar' };
    return { stance: power > 0 ? 'soy' : 'mesafeli', why: power > 0 ? 'kalabalıklar, şanslarını deniyorlar' : 'sana bulaşmaya cesaret edemiyorlar' };
  }

  // --- Devriye: görevine bağlı
  if (b.kind === 'devriye') {
    // Silahını çekmiş devriye ne sorgular ne yol tarif eder
    if (b.enc?.hostile) return { stance: 'saldir', why: b.conflictWhy ?? 'sabırları tükendi; seni zorla durduruyorlar' };
    if (b.conflict >= 2 && (m.answered > 0 || m.asked > 0) && m.impression <= 0) return { stance: 'saldir', why: `${b.conflictWhy}; ödemedin, teslim de olmadın` };
    if (m.asked === 0) return { stance: 'sorgula', why: b.conflictWhy ? `${b.conflictWhy}; önce hesap soracaklar` : 'yabancıları durdurup kim olduklarını sormak görevleri' };
    // Kapalı yerleşimin devriyesi (ör. Yeşilkoru) kayıp yabancıyı salmaz: cevabını aldıktan sonra şehre götürür
    if (b.sid && (ctx.economy.custody?.sid === b.sid || (m.answered > 0 && shouldEscort(ctx.economy, b.sid)))) {
      return { stance: 'gotur', why: m.impression <= -3 ? 'cevapların onları kuşkulandırdı; seni bağlayıp şehre götürecekler' : 'kayıp bir yabancıyı ormanda salmak yasalarına aykırı; seni şehre götürüp yetkiliye teslim edecekler' };
    }
    if (m.impression <= -3) return { stance: 'mesafeli', why: 'cevapların onları ikna etmedi; seni gözlerini dikip uğurluyorlar, sana yardım etmezler' };
    if (pr.need && trust > -0.1) return { stance: 'yardim', why: `cevapların onları yatıştırdı ve sen ${pr.needText} görünüyorsun` };
    return { stance: trust >= 0.15 ? 'dostca' : 'mesafeli', why: trust >= 0.15 ? 'seni tanıyor ya da cevaplarını beğendiler' : 'şüpheleri geçmedi ama zorlamıyorlar' };
  }

  // --- Yolcular ve sakinler
  let hostile = -good * 0.9 + a.hirs * 0.6 * (pr.loot > 0.4 ? 1 : 0.4) + b.desperation - trust * 2.5 - mood * 0.4 + b.conflict * 0.6 - m.impression * 0.25;
  if (good >= 1) hostile = Math.min(hostile, 0); // iyi biri saldırmaz, soymaz
  const help = good * 0.8 + trust * 2 + a.sosyallik * 0.25 + mood * 0.4 - stress * 0.8 - a.hirs * 0.3 - b.conflict * 0.8 + m.impression * 0.3 + (b.healer ? 0.5 : 0);
  if (good >= 1) why.push('iyi biri');
  else if (good <= -1) why.push('vicdanı geniş biri');
  if (b.desperation >= 1) why.push('kendisi çaresiz');
  if (b.conflictWhy) why.push(b.conflictWhy);

  if (hostile > 1.3 && !b.inTown) {
    if (power < -0.5) return { stance: a.cesaret >= 1 ? 'mesafeli' : 'kacin', why: [...why, 'niyeti kötü ama senden çekiniyor'].join('; ') };
    // Haydut önce ister; karşı gelen ya da kötü bir an yakalanan zayıf yolcuya doğrudan saldırır
    if (power > 1.5 && good <= -2 && pr.weak && (m.impression <= -2 || rollDie(100) <= 25)) return { stance: 'saldir', why: [...why, 'zayıf göründüğün için seni gözden çıkardı'].join('; ') };
    return { stance: 'soy', why: [...why, pr.loot > 0.4 ? 'üstündekilere göz dikti' : 'çaresizlikten'].join('; ') };
  }
  if (hostile > 1.3 && b.inTown) return { stance: 'mesafeli', why: [...why, 'sana iyi niyet beslemiyor ama burada açıkça bir şey yapmaz'].join('; ') };

  // Emin olamayan önce sorar
  const unsure = m.asked === 0 && trust < 0.25 && Math.abs(help) < 2.2 && !(pr.need === 'can' && good >= 2);
  if (unsure && (a.sosyallik >= 0 || a.cesaret <= 0 || b.kind === 'yolcu')) return { stance: 'sorgula', why: [...why, 'seni tanımıyor; önce kim olduğunu anlamak istiyor'].join('; ') };

  if (m.impression <= -3) return { stance: a.cesaret >= 1 || b.inTown ? 'mesafeli' : 'kacin', why: [...why, 'cevapların ona güven vermedi'].join('; ') };

  // Yerleşimde insanlar tanımadıkları birine ancak durumu ağırsa el uzatır
  const townOk = !b.inTown || trust >= 0.1 || (good >= 2 && pr.severe);
  if (pr.need && help >= 0.9 && townOk) {
    const goalWins = a.hirs >= 2 && good < 1.5;
    if (!goalWins) return { stance: 'yardim', why: [...why, `sen ${pr.needText} görünüyorsun ve iyiliği kendi işinden ağır bastı`].join('; ') };
    why.push('iyiliği var ama kendi derdi/çıkarı önde');
  }
  if ((b.archetype === 'tuccar' || (a.hirs >= 1 && a.sosyallik >= 1 && !b.inTown)) && !wasTold(m, 'istemedi', ctx.minutes)) return { stance: 'ticaret', why: [...why, 'senden kazanç umuyor'].join('; ') };
  if (help >= 0.8 || trust >= 0.15) return { stance: 'dostca', why: why.join('; ') || 'sana karşı içi iyi' };
  return { stance: 'mesafeli', why: why.join('; ') || 'seni tanımıyor, temkinli' };
}

/** Oyuncunun bildiği hâliyle ad: kendini tanıtmamış yolcu mesleğiyle anılır */
function shownName(b: Being, ctx: MindCtx): string {
  if (!unnamed(b, ctx)) return b.name;
  const o = b.companion!.occupation;
  return o[0].toLocaleUpperCase('tr') + o.slice(1);
}

function unnamed(b: Being, ctx: MindCtx): boolean {
  return !!b.companion && !ctx.k.met.has(b.id) && !(b.companion.residentId && ctx.k.met.has(b.companion.residentId));
}

function questionsFor(b: Being, ctx: MindCtx): string[] {
  const q: string[] = [];
  const pr = readPlayer(ctx);
  const hurt = sceneNow(ctx).wounded;
  if (b.kind === 'goblin') return ['"Sen ne? Sen yemek var? Parlak şey var?" (bozuk Ortak Dil ile)'];
  if (b.kind === 'devriye') {
    q.push(hurt ? 'Yaralısın; bunu sana kim yaptı, kimsin?' : 'Kimsin, nereden gelip nereye gidiyorsun?', 'Bu topraklarda ne işin var?');
    if (b.conflict >= 2) q.push('Başına konan ödülü ödeyecek misin, yoksa bizimle mi geleceksin? (ödemek için "ceza" eylemi)');
    return q;
  }
  if (hurt) q.push('Yaralısın; ne oldu sana, kim yaptı bunu?');
  else if (b.inTown) q.push(b.sid && getReputation(ctx.economy, b.sid as SettlementId) >= 20 ? 'Adını duydum; seni buraya hangi iş getirdi?' : 'Buralarda yenisin; kimsin, ne iş yaparsın?');
  else q.push(ctx.k.met.has(b.id) ? 'Yine karşılaştık; bu kez seni buraya ne getirdi?' : 'Kimsin, buralarda ne arıyorsun?');
  if (!b.inTown) q.push(pr.allies > 0 ? 'Yanındakiler kim; birlikte nereye gidiyorsunuz?' : pr.armed ? 'Silahını neden taşıyorsun; kimin peşindesin?' : 'Yalnız mısın, peşinde biri var mı?');
  if (b.goal) q.push(`Kendi derdine dair bir şey (amacı: ${b.goal}): sen bu konuda bir şey biliyor musun ya da işine yarar mısın?`);
  return q.slice(0, 3);
}

// ---------------------------------------------------------------------------
// Kararı uygulamak

function helpPlayer(b: Being, m: MindState, ctx: MindCtx, pr: Pick<PlayerRead, 'need'>): string | null {
  if (pr.need !== 'yol' && m.helpedAt != null && ctx.minutes - m.helpedAt < 24 * HOUR) return null;
  const ch = ctx.character;
  if (pr.need !== 'yol') m.helpedAt = ctx.minutes;
  if (pr.need === 'can' && b.inTown && !b.healer) {
    m.helpedAt = undefined;
    return null;
  }
  if (pr.need === 'can') {
    const heal = b.healer ? 3 + rollDie(6) : 1 + rollDie(3);
    ch.hp = Math.min(ch.maxHp, ch.hp + heal);
    return `${shownName(b, ctx)} yaralarına baktı ve ${b.healer ? 'ustaca sardı' : 'elinden geldiğince bağladı'} (can +${heal}, şimdi ${ch.hp}/${ch.maxHp}).`;
  }
  if (pr.need === 'su') {
    ch.needs.susuzluk = Math.max(0, ch.needs.susuzluk - 45);
    return `${shownName(b, ctx)} matarasını uzattı; kana kana içtin (susuzluk azaldı).`;
  }
  if (pr.need === 'yemek') {
    ch.needs.aclik = Math.max(0, ch.needs.aclik - 35);
    return `${shownName(b, ctx)} azığından bir parça ekmek ve peynir paylaştı (açlık azaldı).`;
  }
  if (pr.need === 'yol') {
    const n = nearestSettlement(ctx.k, ctx.zones);
    if (!n) return null;
    const dir = directionLabel(n.x - ctx.k.x, n.y - ctx.k.y);
    return `${shownName(b, ctx)} sana yolu tarif etti: en yakın yerleşim ${getSettlementName(n.sid)}, ${dir} yönünde, kuş uçuşu ~${Math.round(n.km)} km.`;
  }
  m.helpedAt = undefined;
  return null;
}

function demandFor(b: Being, ch: PlayerCharacter): NonNullable<Encounter['demand']> {
  const money = Math.min(ch.money, Math.max(5, Math.min(Math.ceil(ch.money * (b.kind === 'goblin' ? 0.5 : 0.6)), b.kind === 'goblin' ? 400 : 1500)));
  return {
    by: b.name,
    mindId: b.id,
    money,
    food: true,
    text: b.kind === 'goblin' ? 'yemeğini ve parlak şeylerini (paranı) istiyorlar' : `kesendeki paranın çoğunu ve azığını istiyor`,
  };
}

function personEncounter(c: Companion, b: Being, ch: PlayerCharacter, stance: 'soy' | 'saldir'): Encounter {
  const foes = [{ name: c.name, hp: c.hp, maxHp: c.maxHp, ac: c.ac, atk: c.atk, dmg: c.dmg, state: 'ayakta' as const }];
  if (c.archetype === 'haydut') foes.push({ name: `${c.name.split(' ')[0]}'in yandaşı`, hp: 9, maxHp: 9, ac: 12, atk: 3, dmg: [1, 6], state: 'ayakta' });
  return {
    kind: 'kisi',
    label: stance === 'soy' ? `${c.name} (${c.occupation}) yolunu kesti, silahını gösteriyor` : `${c.name} (${c.occupation}) sana saldırıyor`,
    hostile: true,
    fighting: stance === 'saldir',
    round: 0,
    foes,
    fleeDc: 12,
    talkDc: 11 + Math.max(0, c.axes.hirs) + (c.archetype === 'haydut' ? 2 : 0),
    mindId: c.id,
    demand: stance === 'soy' ? demandFor(b, ch) : undefined,
  };
}

function patrolFoes(e: Encounter) {
  if (e.foes.length) return;
  const n = 3 + rollDie(2);
  for (let i = 0; i < n; i++) e.foes.push({ name: `muhafız ${i + 1}`, hp: 11, maxHp: 11, ac: 14, atk: 4, dmg: [1, 8], state: 'ayakta' });
}

function applyDecision(b: Being, d: Decision, m: MindState, ctx: MindCtx, pr: PlayerRead): string | null {
  const c = b.companion;
  switch (d.stance) {
    case 'yardim': {
      if (c) c.trust = Math.min(100, c.trust + 3);
      // Ölmek üzere olana sorulmaz, el uzatılır; devriye görevini yapar. Başkası önce fark eder, sonra teklif eder
      if (pr.severe || b.kind === 'devriye' || !pr.need) return helpPlayer(b, m, ctx, pr);
      if (pr.need !== 'yol' && m.helpedAt != null && ctx.minutes - m.helpedAt < 24 * HOUR) return null;
      if (pr.need === 'can' && b.inTown && !b.healer) return null;
      m.offer = { need: pr.need, text: pr.needText };
      setBeat(m.offer, m.answered > 0 ? 1 : 0);
      return null;
    }
    case 'soy': {
      if (b.kind === 'goblin' && b.enc) {
        b.enc.demand = demandFor(b, ctx.character);
        return null;
      }
      if (c && !getEncounter()) {
        forceEncounter(personEncounter(c, b, ctx.character, 'soy'));
        return `${c.name} kendi kararıyla seni soymaya kalktı: ${demandFor(b, ctx.character).text}.`;
      }
      return null;
    }
    case 'gotur': {
      if (!b.sid || ctx.economy.custody) return null;
      return startEscort(ctx.economy, b.sid as SettlementId, m.impression, ctx.minutes);
    }
    case 'saldir': {
      if (b.kind === 'devriye' && b.enc) {
        patrolFoes(b.enc);
        if (b.enc.hostile) return null;
        b.enc.hostile = true;
        b.enc.talkDc = 15;
        b.enc.label = b.enc.label.replace(/, düşmanca değiller/, '') + ', seni yakalamak için silahlarını çektiler';
        return 'Devriye seni zorla yakalamaya karar verdi.';
      }
      if (c && !getEncounter()) {
        forceEncounter(personEncounter(c, b, ctx.character, 'saldir'));
        return `${c.name} kendi kararıyla sana saldırdı.`;
      }
      return null;
    }
    case 'kacin': {
      if (b.kind === 'goblin' && b.enc && !b.enc.fighting) {
        clearEncounter();
        return 'Goblinler seni tartıp korktular; birbirlerine bir şeyler cıyaklayıp çalılara dağıldılar.';
      }
      if (c?.roadSpot) {
        c.roadSpot = null;
        const s = sceneNow(ctx);
        if (s.hostile) return `${shownName(b, ctx)} çatışmayı görünce uzaklaştı.`;
        if (s.guard) return `${shownName(b, ctx)} devriyeyi görünce yolunu değiştirdi.`;
        return `${shownName(b, ctx)} senden uzak durmaya karar verdi ve yoluna devam etti.`;
      }
      return null;
    }
    default:
      return null;
  }
}

/** Oyuncuyu getiren kişi devriyeye tanıklık eder; bir kez, sözü oyuncunun lehine sayılır */
function vouch(b: Being, ctx: MindCtx): string | null {
  const c = b.companion;
  const s = sceneNow(ctx);
  if (!c || !s.guard || s.hostile || c.vouchedAt != null || c.escortUntil == null || c.escortUntil <= ctx.minutes) return null;
  c.vouchedAt = ctx.minutes;
  if (ctx.economy.custody) ctx.economy.custody.patrol = clamp(ctx.economy.custody.patrol + 2, -10, 10);
  else {
    const p = sceneBeings(ctx).find((x) => x.kind === 'devriye');
    if (p) mindOf(p.id).impression = clamp(mindOf(p.id).impression + 2, -10, 10);
  }
  return `${shownName(b, ctx)} devriyeye seni nerede ve ne hâlde bulduğunu kendi ağzından anlattı; sözün doğrulandı.`;
}

const KEEPS_REPLY = new Set<Stance>(['yardim', 'sorgula', 'ticaret', 'dostca', 'mesafeli']);

// ---------------------------------------------------------------------------
// Oyuncunun sözüne cevap (tek karar: answer.ts verir, tutuma burada işlenir)

/** Bu turda oyuncunun sözüne cevap veren kişi ve kararı */
const SCENE_ANSWER: Answer = { id: 'cevap', ask: 'yok', topic: 'sahne', why: '', text: '', price: 0, verdict: null };
let replying: { b: Being; text: string; answer: Answer; asks?: boolean } | null = null;

/** Bu turun durum özetinde oyuncunun sözüne verilmiş karar */
export function currentAnswer(): Answer | null {
  return nightReply ? SCENE_ANSWER : (replying?.answer ?? null);
}

/** Kararı topluluğa ya da görevine bağlı olmayan, oyuncunun konuşabileceği kişiler */
export function listenersFor(ctx: MindCtx, text: string): Listener[] {
  return talkers(ctx, text).map((b) => ({ id: b.id, name: b.name, occupation: b.occupation ?? '' }));
}

function talkers(ctx: MindCtx, text: string): Being[] {
  const s = sceneNow(ctx);
  if (s.confined || s.hostile) return [];
  const out = sceneBeings(ctx).filter((b) => b.traits);
  const said = plain(text);
  const named = (name: string) => said.includes(plain(name.split(' ')[0]));
  // Yoldaşlar ve henüz konuşulmamış sakinler adıyla seslenilince (yanında başkası yoksa yoldaş adsız da)
  const ms = members().filter((m) => !m.downed && m.hp > 0);
  for (const c of ms) if (named(c.name) || (!out.length && ms.length === 1)) out.push(beingFromCompanion(c));
  const lm = ctx.k.currentSettlement ? getPlace(ctx.k) : null;
  if (lm) for (const p of peopleHere(ctx.economy, ctx.k.currentSettlement!, lm)) {
    if (out.some((b) => b.id === p.id) || !(named(p.name) || said.includes(plain(p.occupation)))) continue;
    const b = beingFromResident(ctx, p.id);
    if (b) out.push(b);
  }
  // Devriye başındayken adı anılmayan kimse söze karışmaz
  return s.guard || getEncounter() ? out.filter((b) => named(b.name)) : out;
}

/** Yakında yırtıcı ya da goblin kampı var mı */
function dangerNear(ctx: MindCtx, km: number): { wolf: boolean; goblin: boolean } {
  const near = (o: { x: number; y: number }) => Math.hypot(o.x - ctx.k.x, o.y - ctx.k.y) * KM_PER_PX <= km;
  return {
    wolf: ctx.economy.wildlifeGroups.some((w) => w.category === 'predator' && w.count > 0 && near(w)),
    goblin: ctx.economy.goblinCamps.some((c) => c.population > 0 && near(c)),
  };
}

function factsFor(b: Being, m: MindState, ctx: MindCtx, r: Reading, said: string): AnswerFacts {
  const ch = ctx.character;
  const pr = readPlayer(ctx);
  const s = sceneNow(ctx);
  const c = b.companion;
  const trust = b.trust + m.impression * 7;
  const danger = dangerNear(ctx, 5);
  const place = s.inTown ? null : nearestSettlement(ctx.k, ctx.zones);
  const barred = place && c?.seedId ? getSeed(c.seedId)?.standing?.[place.sid] : undefined;
  const words = plain(said);
  const beast = /\b(kurt|ayi|yirtici)/.test(words);
  const goblin = /\bgoblin/.test(words);
  // Yalnızca araziyi bilen biri yanlış iddiayı fark eder
  const expert = /avcı|izci|gözcü|muhafız|korucu/i.test(`${b.occupation} ${c?.role ?? ''}`);
  const seen = (beast && danger.wolf) || (goblin && danger.goblin);
  return {
    traits: b.traits!,
    trust: clamp(2 + trust * (trust >= 0 ? 0.08 : 0.05), 0, 10),
    grudge: clamp(Math.max(0, -m.impression) * 0.9 + Math.max(0, -b.trust) / 12 + (c?.tension ?? 0) / 15, 0, 10),
    busy: clamp(3 + b.stress / 20 + (b.goal ? 1 : 0) + b.desperation, 0, 10),
    inTown: s.inTown,
    healer: b.healer,
    worry: b.goal,
    openQuestion: m.stance === 'sorgula' && m.answered === 0 && m.asking !== 'cevap' ? (m.questions[0] ?? null) : null,
    hunger: Math.max(ch.needs.aclik, ch.needs.susuzluk) / 10,
    wound: (1 - ch.hp / Math.max(1, ch.maxHp)) * 10,
    exposed: clamp((pr.armed ? 0 : 2) + (s.night ? 2 : 0) + (s.inTown ? 0 : 2 + (pr.allies ? 0 : 1) + (danger.wolf || danger.goblin ? 1 : 0) + (ctx.k.visitedSettlements.size ? 0 : 1)), 0, 10),
    threat: pr.threat,
    allies: pr.allies,
    money: ch.money,
    place: place ? getSettlementName(place.sid) : null,
    limit: barred ? `${getSettlementName(place!.sid)} uzaktan görününce ayrılacaklarını söyler; kapıya kendisi gitmez, sebebini açıklamaz.` : null,
    emptyHanded: (r.ask === 'yiyecek' || r.ask === 'para') && m.helpedAt != null && ctx.minutes - m.helpedAt < 24 * HOUR,
    claimTrue: beast || goblin ? (seen ? true : expert ? false : null) : null,
  };
}

const STANCE_OF: Partial<Record<Answer['id'], Stance>> = { yardim: 'yardim', sart: 'ticaret', ret: 'mesafeli', sin: 'mesafeli', diren: 'mesafeli', inan: 'dostca', anlat: 'dostca' };

/** Oyuncunun sözü birini etkiledi: izlenim ve güven değişir */
function impress(b: Being, m: MindState, effect: number, ctx: MindCtx) {
  const e = clamp(Math.round(effect), -3, 3);
  m.impression = clamp(m.impression + e, -10, 10);
  if (b.companion) b.companion.trust = clamp(b.companion.trust + e * 2, -100, 100);
  else if (b.kind === 'sakin') {
    const n = ctx.economy.npcs?.[b.id];
    if (n) n.trust = clamp(n.trust + e, -100, 100);
  }
}

/** Oyuncunun bu turda söylediği (söz nereye kadar verildi) */
let askedFor = '';

/** Kabul edilen yardımı motor gerçekten yapar */
function giveHelp(b: Being, m: MindState, ask: Ask, price: number, ctx: MindCtx): string {
  const ch = ctx.character;
  if (price > 0) ch.money = Math.max(0, ch.money - price);
  const c = b.companion;
  switch (ask) {
    case 'yol':
      return helpPlayer(b, m, ctx, { need: 'yol' }) ?? '';
    case 'yiyecek':
      return helpPlayer(b, m, ctx, { need: ch.needs.susuzluk > ch.needs.aclik ? 'su' : 'yemek' }) ?? '';
    case 'yara':
      return ch.hp < ch.maxHp ? (helpPlayer(b, m, ctx, { need: 'can' }) ?? '') : 'Bakılacak ciddi bir yara yok.';
    case 'para': {
      const n = 4 + Math.round(seeded(`${b.id}/${Math.floor(ctx.minutes)}`) * 8);
      m.helpedAt = ctx.minutes;
      ch.money += n;
      return `${n} bakır verdi.`;
    }
    case 'gotur':
      if (c?.roadSpot) {
        // Adı söylenen bir yere kadar söz verdiyse oraya varana dek (en çok üç gün), yoksa yarım gün
        c.escortUntil = ctx.minutes + (WALLED_CITIES.some((s) => askedFor.includes(s.name)) ? 72 : 12) * HOUR;
        c.lastTalkAt = ctx.minutes;
        c.roadSpot.until = Math.max(c.roadSpot.until, c.escortUntil);
      }
      return '';
    default:
      return '';
  }
}

/**
 * Oyuncunun okunan sözüne, seslendiği kişi kendi kararıyla cevap verir. Karar o kişinin tutumu olur;
 * böylece kendiliğinden verdiği karar ile soruya verdiği cevap çelişmez. Söz yoksa null verilir.
 */
export function answerPlayer(ctx: MindCtx, r: Reading | null, said: string): Answer | null {
  replying = null;
  acting = null;
  askedFor = said;
  nightReply = false;
  if (nightTurn(nightWorld(ctx), r, said)) {
    nightReply = !!said;
    return said ? SCENE_ANSWER : null;
  }
  parleyMinutes = 0;
  parleySpoke = false;
  if (parleying(getEncounter())) return answerRobber(ctx, said);
  if (said && atGunpoint(getEncounter())) return answerGuards(ctx, said);
  hearAnswers(ctx, said);
  const led = sceneBeings(ctx).find((b) => ledByOpening(ctx, b.id));
  if (led) {
    // Derse geçildiyse tanışma konuşması bitmiştir
    const lesson = ctx.character.deal?.who === led.id;
    if (lesson) ctx.character.opening!.step = undefined;
    if (!lesson && !openingTurn(ctx.character, ctx.k, r, said, ctx.minutes)) {
      // Cevabı motor seçti: anlatıcının ikna zarı onu değiştiremez
      if (said) replying = { b: led, text: '', answer: SCENE_ANSWER };
      return replying?.answer ?? null;
    }
    // Konuşma bitti: bundan sonra kendi kararını verir, ama hemen yeni bir iş açmaz
    const m = mindOf(led.id);
    const warm = ctx.k.met.has(led.id);
    Object.assign(m, { stance: warm ? 'dostca' : 'mesafeli', why: warm ? 'yanında dövüştün' : 'seni henüz tanımıyor', at: ctx.minutes, answered: 1, dirty: false, effect: undefined, scene: sceneKey(sceneNow(ctx)) });
  }
  // Darda olduğunu gören biri söze girer; konuşma bundan sonra adım adım yürür
  const calm = sceneNow(ctx);
  if (!calm.hostile && !calm.confined && !calm.guard && !getEncounter()) openPlight(ctx, r);
  // Süren ders, iş görüşmesi ya da teslim: sırasını konuşma belirler
  const deal = dealHere(ctx);
  if (deal) {
    const b = beingOf(ctx, deal.who);
    if (dealTurn(ctx.character, deal, r, said, ctx.minutes, dealHooks(ctx.k, ctx.economy, ctx.character, ctx.minutes, mindDice, b?.traits?.cikar ?? 5))) {
      if (!said || !b) return null;
      if (r?.effect) impress(b, mindOf(b.id), r.effect, ctx);
      replying = { b, text: '', answer: SCENE_ANSWER };
      return replying.answer;
    }
  }
  // Bir şey anlatan yoldaş: hikâyesi oyuncu dinledikçe parça parça gelir
  const teller = tellingNow(ctx);
  if (teller && storyTurn(teller, r, said, ctx.character, ctx.minutes)) {
    if (!said) return null;
    replying = { b: beingFromCompanion(teller), text: '', answer: SCENE_ANSWER };
    return replying.answer;
  }
  if (!said) for (const b of sceneBeings(ctx)) if (minds[b.id]?.offer) turnBeat(minds[b.id].offer!, null, (x) => x);
  // Sözü tam okunamadı ama yardım teklif eden biriyle konuşuyor: sahne yine ilerler
  if (!r && said && hearPlayer(said, null).attends) {
    const o = talkers(ctx, said).find((x) => minds[x.id]?.offer);
    if (o) r = { ask: 'yok', tone: 'duz', effect: 0, offer: 0, to: o.id, certain: false };
  }
  if (!r) return null;
  const people = talkers(ctx, said);
  const b = people.find((x) => x.id === r.to) ?? lastReplied(people);
  if (!b) return null;
  const m = mindOf(b.id);
  if (m.stance === 'gotur' || m.stance === 'gozetim' || m.stance === 'soy' || m.stance === 'saldir') return null;
  if (r.effect) {
    impress(b, m, r.effect, ctx);
    m.readAt = ctx.minutes;
  }
  let a: Answer | null;
  const open = m.reply?.id === 'sart' && ctx.minutes - m.reply.at <= 60 ? m.reply : null;
  const of = m.offer;
  if (of && r.ask === 'ret') {
    m.offer = undefined;
    m.stance = 'dostca';
    m.why = 'yardım istemediğini söyledin';
    m.at = ctx.minutes;
  } else if (of && r.effect >= 0 && (r.ask === 'yok' || r.ask === 'bilgi' || r.ask === 'belirsiz')) {
    turnBeat(of, hearPlayer(said, r), () => 1);
    replying = { b, text: beatIntent(offerBeat(of), of), answer: SCENE_ANSWER };
    return replying.answer;
  }
  if (of && m.offer && (r.ask === ASK_OF[of.need] || r.ask === 'kabul')) {
    m.offer = undefined;
    a = { id: 'yardim', ask: ASK_OF[of.need], topic: ASK_OF[of.need], why: m.why, text: 'YARDIM EDER: söylediğini şimdi yapar; yol tarif ediyorsa yönü ve uzaklığı kendi ağzından söyler.', price: 0, verdict: null };
  } else if (open && (r.ask === 'kabul' || r.offer >= open.price)) {
    a =
      ctx.character.money >= open.price
        ? { id: 'yardim', ask: open.ask, topic: open.ask, why: 'istediği parayı alması', text: `SÖZÜNÜ TUT: oyuncunun verdiği ${open.price} bakırı alır ve istediğini yapar.`, price: open.price, verdict: null }
        : null;
  } else {
    // Zaten yanında yürüyen birinden götürmesi istenmez
    if (r.ask === 'gotur' && b.companion?.status === 'partide') return null;
    a = answerTo(r, factsFor(b, m, ctx, r, said), `${b.id}|${Math.floor(ctx.minutes / 1440)}`, m.decided);
  }
  if (!a) {
    // "Hayır" teklifi kapatır
    if (r.ask === 'ret' && m.stance === 'ticaret') {
      tell(m, 'istemedi', ctx.minutes);
      Object.assign(m, { stance: 'mesafeli', why: 'teklifini istemedin', at: ctx.minutes, reply: undefined });
      replying = { b, text: 'KABULLENİR: ısrar etmez, tek kısa sözle kapatır; yeni bir teklif yapmaz.', answer: SCENE_ANSWER };
      return replying.answer;
    }
    return null;
  }
  if (a.verdict && a.topic !== 'belirsiz') (m.decided ??= {})[a.topic] = { id: a.id, v: a.verdict.scores };
  const done = a.id === 'yardim' ? giveHelp(b, m, a.ask, a.price, ctx) : '';
  const ask = m.stance === 'sorgula' && m.answered === 0 && !m.asking && (a.id === 'cevap' || a.id === 'kisa') ? ` Sonra kendi sorusunu sorar: ${m.questions[0]}` : '';
  replying = { b, answer: a, text: `${a.text}${done ? ` ${done}` : ''}${ask}`, asks: !!ask || a.id === 'once_sor' };
  m.reply = { ask: a.ask, id: a.id, at: ctx.minutes, price: a.price };
  const st = STANCE_OF[a.id];
  if (st) {
    m.stance = st;
    m.why = a.why;
    m.effect = undefined;
    // Teklifini ya da yardımını bu cevapla söyledi; sonraki tur yeniden teklif etmez
    tell(m, st, ctx.minutes);
  }
  if (st || m.stance) {
    m.at = ctx.minutes;
    m.dirty = false;
  }
  return a;
}

/**
 * Partiye katılmayı reddeden yolcu, oyuncuyu yine de güvenli bir yere götürmeyi kabul edebilir:
 * iki istek ayrı ama aynı kişinin tek kararından geçer.
 */
export function escortInstead(ctx: MindCtx, c: Companion): string {
  if (c.status !== 'aday' || c.bound || !c.roadSpot || ctx.k.currentSettlement) return '';
  const a = answerPlayer(ctx, { ask: 'gotur', tone: 'duz', effect: 0, offer: 0, to: c.id, certain: true }, c.name);
  return a?.id === 'yardim' ? ` Ama yalnız da bırakmıyor (${a.text})` : '';
}

/** Ad anılmadıysa söz, en son konuşulan kişiye söylenmiştir */
function lastReplied(people: Being[]): Being | null {
  const at = (b: Being) => minds[b.id]?.reply?.at ?? -Infinity;
  const [a] = [...people].sort((x, y) => at(y) - at(x));
  return a && at(a) > -Infinity ? a : null;
}

/**
 * Sahnedeki varlıkların kararlarını günceller. Karar yalnızca ilk karşılaşmada, izlenim
 * değişince ya da bir saat geçince yeniden verilir; uygulanan sonuçlar not olarak döner.
 */
export function updateMinds(ctx: MindCtx): string[] {
  const notes: string[] = [];
  // Gözaltı akışı (şehre varış, sorgu kararı, hücreden çıkış, rehberin bırakması)
  for (const t of tickCustody(ctx.economy, ctx.k, partyList(), ctx.minutes)) notes.push(t);
  // Yoluna gitmiş gezginlerin zihinleri unutulur
  const party = getParty();
  for (const id of Object.keys(minds)) if (id.startsWith('gz_') && !party.companions[id]) delete minds[id];
  const pr = readPlayer(ctx);
  for (const b of sceneBeings(ctx)) {
    if (ledByOpening(ctx, b.id)) continue;
    const m = mindOf(b.id);
    // Sorular soruldu ama anlatıcı cevabı bildirmedi: bir süre sonra cevap alınmış sayılır
    if (m.stance === 'sorgula' && m.answered === 0 && ctx.minutes - m.at >= 20) {
      m.answered = 1;
      m.dirty = true;
    }
    // Sahne değişti (devriye geldi ya da gitti, dövüş başladı ya da bitti): önceki tutum artık uymuyor
    const key = b.enc ? '' : sceneKey(sceneNow(ctx));
    const stale = (m.scene ?? '') !== key;
    if (!m.dirty && !stale && m.stance && ctx.minutes - m.at < HOUR) continue;
    // Dövüş sürerken ya da kişi yolunu kesmişken karar değişmez
    if (b.enc?.fighting || b.enc?.surrendered != null || getEncounter()?.mindId === b.id) continue;
    const d = decide(b, pr, m, ctx);
    m.dirty = false;
    m.scene = key;
    // Az önce oyuncuya verdiği cevap sürer; ancak sahne ya da niyeti kökten değiştiyse vazgeçer
    if (!stale && m.reply && ctx.minutes - m.reply.at < HOUR && KEEPS_REPLY.has(d.stance)) continue;
    const changed = d.stance !== m.stance;
    m.at = ctx.minutes;
    m.why = d.why;
    if (!changed) continue;
    m.stance = d.stance;
    m.offer = undefined;
    // Gönlü yumuşayan devriyenin uyarısı düşer
    if (b.enc && (d.stance === 'yardim' || d.stance === 'dostca')) b.enc.warnings = undefined;
    if (d.stance === 'gozetim') {
      m.answered = 0;
      if (b.companion?.archetype) b.companion.goalHint = 'Seninle değil, yanındaki devriyeyle ilgileniyor.';
    }
    if (d.stance === 'sorgula') {
      m.asked++;
      m.asking = undefined;
      m.waits = undefined;
      m.questions = questionsFor(b, ctx);
    }
    const t = vouch(b, ctx) ?? applyDecision(b, d, m, ctx, pr);
    if (t) {
      m.effect = { text: t, at: ctx.minutes };
      delete m.told?.olay;
      notes.push(`KARAR (motor): ${t}`);
    }
  }
  return notes;
}

/** Anlatıcının bildirdiği izlenim: oyuncunun cevabı ya da davranışı o varlığı nasıl etkiledi (oyuncunun her turunda çağrılır, liste boş olabilir) */
export function applyImpressions(ctx: MindCtx, list: { kisi: string; etki: number }[]): void {
  const beings = sceneBeings(ctx);
  const f = (s: string) => s.toLocaleLowerCase('tr').trim();
  const touched = new Set<string>();
  for (const it of list) {
    // Sorgudaki yetkiliye verilen cevap (custody.ts)
    if (custodyImpression(ctx.economy, it.kisi, it.etki)) continue;
    const w = f(it.kisi);
    const b =
      beings.find((x) => x.id === it.kisi || `sk_${x.id}` === it.kisi) ??
      beings.find((x) => f(x.name).includes(w) || w.includes(f(x.name.split(' ')[0]))) ??
      (/goblin/.test(w) ? beings.find((x) => x.kind === 'goblin') : undefined) ??
      (/devriye|muhafız|korucu/.test(w) ? beings.find((x) => x.kind === 'devriye') : undefined);
    if (!b) continue;
    const m = mindOf(b.id);
    touched.add(b.id);
    if (m.readAt !== ctx.minutes) impress(b, m, it.etki, ctx);
    if (it.etki > 0 && b.enc) b.enc.warnings = undefined;
    // Soru bu turda ilk kez soruldu: cevabı henüz gelmedi
    if (m.stance === 'sorgula' && m.asking === 'soruldu') continue;
    m.answered++;
    m.dirty = true;
    // Sınır devriyesi oyuncu hakkındaki kanısını yerleşimin kapısına iletir (strangers.ts: kapı sorgusu)
    if (b.kind === 'devriye' && b.sid) (ctx.economy.patrolWord ??= {})[b.sid as SettlementId] = { v: m.impression, at: ctx.economy.lastSimMinutes ?? ctx.minutes };
  }
  // Soru soran varlık oyuncunun cevabını aldı (anlatıcı izlenim bildirmese de): karar yeniden verilir
  for (const b of beings) {
    const m = minds[b.id];
    // Devriyeyle konuşup geçen yolcu: oyuncu onunla ilgilenmezse iki tur sonra yoluna gider
    if (m?.stance === 'gozetim' && !touched.has(b.id)) {
      m.answered++;
      if (m.answered >= 2 && b.companion) b.companion.roadSpot = null;
      continue;
    }
    if (!m || m.stance !== 'sorgula' || m.asking === 'soruldu' || touched.has(b.id)) continue;
    m.answered++;
    m.dirty = true;
  }
}

// Yol kesenle konuşma (parley.ts): talep, cevap, sonuç

/** Bu turda oyuncunun sözü yol kesene cevap olarak işlendi: model aynı sözü bir de "ver" ya da "konus" yapmasın */
let parleySpoke = false;
/** Yaptırılan işin süresi (dk) */
let parleyMinutes = 0;
export const parleyHandled = () => parleySpoke;
export const takeParleyMinutes = () => {
  const m = parleyMinutes;
  parleyMinutes = 0;
  return m;
};

function answerRobber(ctx: MindCtx, said: string): Answer | null {
  const e = getEncounter()!;
  const b = sceneBeings(ctx).find((x) => x.id === e.demand!.mindId);
  const r = parleyTurn(e, ctx.character, said, ctx.minutes);
  if (!r) return null;
  parleySpoke = true;
  if (r.dice) mindDice.push(r.dice);
  parleyMinutes = r.minutes ?? 0;
  let text = r.text;
  if (r.fight) {
    e.fighting = true;
    e.label = `${e.label.split(' yolunu kesti')[0]} silahını kaldırdı, dövüş başlıyor`;
  }
  if (r.over === 'verdi') text = `${text} ${giveInToDemand(ctx)?.text ?? ''} Kısa bir son söz söyler ve gider; yeni bir şey istemez.`.trim();
  else if (r.over) {
    const m = mindOf(e.demand!.mindId);
    Object.assign(m, { stance: 'mesafeli', at: ctx.minutes, dirty: false });
    clearEncounter();
    const c = getParty().companions[e.demand!.mindId];
    if (c?.roadSpot) c.roadSpot = null;
  }
  if (b) replying = { b, text, answer: SCENE_ANSWER };
  return SCENE_ANSWER;
}

/** Silah çekmiş devriyeye söylenen söz (arrest.ts). Teslim olmak değilse null: ikna etmeyi zar belirler */
function answerGuards(ctx: MindCtx, said: string): Answer | null {
  const e = getEncounter()!;
  const sid = e.bounty ?? e.patrolSid ?? patrolProfile(e.label)?.sid ?? null;
  // Peşine başka bir sebeple düşmüş avcılar teslim almaz
  if (!sid) return null;
  const b = sceneBeings(ctx).find((x) => x.enc === e);
  if (!b) return null;
  const m = mindOf(b.id);
  if (e.surrendered == null && surrenders(said) && e.patrolSid && custodyPolicy(sid) && shouldEscort(ctx.economy, sid)) {
    e.hostile = false;
    e.told = true;
    startEscort(ctx.economy, sid as SettlementId, Math.min(-3, m.impression), ctx.minutes);
    Object.assign(m, { stance: 'gotur', why: 'teslim oldun', at: ctx.minutes, dirty: false, answered: 1, effect: undefined });
    tell(m, 'gotur', ctx.minutes);
    parleySpoke = true;
    replying = { b, text: 'TESLİM ALIR: vurmaz; bileklerini bağlar, sorgu için şehre götüreceklerini tek cümleyle söyler.', answer: SCENE_ANSWER };
    return SCENE_ANSWER;
  }
  const r = arrestTurn(e, ctx.character, sid, said);
  if (!r) return null;
  parleySpoke = true;
  if (r.fight) e.fighting = true;
  else if (!r.over) Object.assign(m, { stance: 'mesafeli', why: 'teslim oldun; cezanı ödeyip ödemeyeceğini bekliyorlar', at: ctx.minutes, dirty: false, effect: undefined });
  replying = { b, text: r.text, answer: SCENE_ANSWER };
  if (r.over) {
    Object.assign(m, { stance: 'mesafeli', why: 'teslim oldun, hesabı görüldü', at: ctx.minutes, dirty: false, answered: 1, effect: undefined });
    tell(m, 'mesafeli', ctx.minutes);
    clearEncounter();
  }
  return SCENE_ANSWER;
}

/** Oyuncu talebe boyun eğdi: istenen verilir, soyguncu gider */
export function giveInToDemand(ctx: MindCtx): { text: string } | null {
  const e = getEncounter();
  if (!e?.demand || e.fighting) return null;
  const ch = ctx.character;
  const d = e.demand;
  const took = Math.min(ch.money, Math.round(d.money * (d.parley?.half ? 0.5 : 1)));
  ch.money -= took;
  let food = '';
  if (d.food && !(d.parley?.half && took > 0)) {
    const i = ch.inventory.findIndex((x) => itemByName(x)?.kind === 'yiyecek');
    if (i >= 0) food = ch.inventory.splice(i, 1)[0];
  }
  const m = mindOf(d.mindId);
  m.stance = 'mesafeli';
  m.impression = clamp(m.impression + (e.kind === 'goblin' ? 3 : 1), -10, 10);
  m.at = ctx.minutes;
  m.dirty = false;
  clearEncounter();
  const c = getParty().companions[d.mindId];
  if (c?.roadSpot) c.roadSpot = null;
  const got = [took > 0 ? `${took} bakır` : '', food].filter(Boolean).join(' ve ') || 'hiçbir şey (üstünde değerli bir şey yoktu)';
  return {
    text: `TESLİM (motor): İstediklerini verdin: ${got}. ${e.kind === 'goblin' ? 'Goblinler ganimeti kapışıp sevinçle cıyaklayarak çalılara daldı.' : `${ctx.k.met.has(d.mindId) ? d.by : 'Yol kesen'} aldıklarını alıp geri çekildi ve gözden kayboldu.`}`,
  };
}

/** Bir kişiyle dövüş bitince: ölen yolcu dünyadan düşer */
export function onPersonEncounterEnded(e: Encounter): void {
  if (e.kind !== 'kisi' || !e.mindId) return;
  const c = getParty().companions[e.mindId];
  if (!c) return;
  if (e.foes[0]?.state === 'öldü') c.status = 'oldu';
  c.roadSpot = null;
  const m = mindOf(e.mindId);
  m.stance = 'kacin';
}

/**
 * Bu turda o varlığın sahnede ne yapacağı (motorun seçtiği niyet). Anlatıcı bunu o kişinin
 * ağzından, doğrudan konuşmayla oynar; böylece sahneyi oyuncu değil, karşısındakiler de sürükler.
 */
function intentFor(b: Being, m: MindState, ctx: MindCtx): string {
  if (replying?.b.id === b.id && parleySpoke) return replying.text;
  if (b.enc?.fighting || (getEncounter()?.mindId === b.id && getEncounter()?.fighting)) return 'DÖVÜŞÜYOR: soru sormaz, sohbet etmez; en çok kısa bir bağırış ya da tehdit.';
  if (!b.enc && sceneNow(ctx).hostile && getEncounter()?.mindId !== b.id) return 'KENARDA DUR: çatışmayı izler ya da siper alır; en çok kısa bir uyarı bağırır, soru sormaz.';
  if (replying?.b.id === b.id) {
    if (replying.asks) shown.push({ id: b.id, key: 'soru' });
    return replying.text;
  }
  if (acting?.b.id === b.id) return actIntent();
  if (b.companion?.escortUntil && b.companion.escortUntil > ctx.minutes) return 'BİRLİKTE YÜRÜYOR: söz verdiği gibi yanında gidiyor; söylenene kısaca karşılık verir.';
  const recent = m.effect && !m.told?.olay && ctx.minutes - m.effect.at <= 30 ? m.effect.text : '';
  const now = ctx.minutes;
  const patrol = b.kind === 'devriye';
  const gate = () => patrol && b.sid && !ctx.k.visitedSettlements.has(b.sid as SettlementId) ? once(b, m, 'kapi', ctx.minutes, ' Yerleşimlerine gidecekse kapıda ayrıca sorgulanacağını söyle.', '') : '';
  switch (m.stance) {
    case 'sorgula': {
      const q = m.questions[Math.min(m.answered, m.questions.length - 1)] ?? 'Kimsin, ne istiyorsun?';
      const asked = /\?|\b(kimsin|neden|nereye|ne istiyorsun)/.test(plain(askedFor)) ? 'Önce oyuncunun sorusuna kısaca cevap verir. ' : '';
      if (m.asking === 'cevap') return 'CEVABI TART: oyuncunun cevabına kendi huyuyla kısaca karşılık verir (inanır, kuşkulanır ya da önemsemez). Soruyu yinelemez, yeni soru sormaz, kararını henüz söylemez.';
      if (m.asking) return `${asked}BEKLE: cevap beklediğini tek kısa sözle ya da bakışla belli eder; sorusunu aynı sözlerle yinelemez.`;
      shown.push({ id: b.id, key: 'soru' });
      return `${asked}SORU SOR (kendi ağzından, doğrudan): ${q} Cevabı bekle; cevap gelince ona karşılık ver, susup bakmakla yetinme.`;
    }
    case 'yardim':
      if (m.offer) return beatIntent(offerBeat(m.offer), m.offer);
      if (recent) return `${once(b, m, 'olay', now, 'YARDIM ET ve bunu SÖZLE yap (yol tarifinde yönü ve uzaklığı yüksek sesle söyle): ')}${recent}${gate()}`;
      // Yardımını yaptı ya da teklif etti
      if (m.effect) return ANSWER_ONLY;
      return once(b, m, 'yardim', now, `YARDIM TEKLİF ET: bildiği bir bilgiyi, yolu ya da şifacıyı kendi sözleriyle söyle.${wasTold(m, 'yardim', now) ? '' : gate()}`);
    case 'dostca':
      return `DOSTÇA KONUŞ: oyuncunun sorusunu bildiği kadarıyla yanıtla, bir şey sor ya da öner.${gate()}`;
    case 'mesafeli':
      return patrol
        ? once(b, m, 'mesafeli', now, `KISA VE SOĞUK KONUŞ: oyuncunun sorusunu bildiği kadarıyla kısaca yanıtla, sonra ne yapmasını istediklerini açıkça söyle (yoluna gitmesini, sınırdan uzak durmasını ya da kapıya gitmesini).${wasTold(m, 'mesafeli', now) ? '' : gate()}`)
        : 'KISA YANITLA: soruyu geçiştirmeden ama fazlasını açmadan cevapla; işine dönmek istediği belli olsun.';
    case 'ticaret':
      return once(b, m, 'ticaret', now, 'TEKLİF ET: takas ya da alışveriş öner, ne istediğini söyle.', 'KARŞILIK VER: oyuncu ilgilenirse malını ve ne istediğini konuşur; ilgilenmiyorsa üstelemez, teklifini yinelemez.');
    case 'soy': {
      const e = getEncounter();
      return parleying(e) ? parleyIntent(e) : 'TALEP ET: ne istediğini açıkça söyle; vermezse ne olacağını tek sözle belli et.';
    }
    case 'saldir':
      return once(b, m, 'saldir', now, patrol ? 'SON UYARI: silahını bırakıp teslim olmasını bir kez, tek cümleyle söyler.' : 'SON UYARIYI HAYKIR ya da saldırıya geç.', 'SİLAHI DOĞRULTULMUŞ BEKLER: oyuncunun dediğine tek kısa sözle karşılık verir; uyarısını yinelemez.');
    case 'gozetim': {
      const sid = sceneNow(ctx).guard;
      const c = b.companion;
      const kin = c && sid && hometownOf(c) === sid;
      const hail = kin ? (knowsPatrol(c, sid) ? 'devriyeden tanıdığı birini adıyla selamlar' : 'devriyeyi kıyafetinden tanıyıp başıyla selamlar') : 'devriyeye yol verir';
      return m.answered === 0
        ? `DEVRİYEYLE KONUŞ, oyuncuyla değil: ${hail}, isterse oyuncunun kim olduğunu ONLARA sorar; bir devriye üyesi kısaca yanıtlar. Oyuncuya soru sorma, yolunu kesme, cevap bekleme; yürüyüş sürer.`
        : once(b, m, 'ayril', now, 'YOLUNA DÖN: kısa bir sözle devriyeden ayrılır. Oyuncu ona seslenirse kısaca yanıtlar, ama ona soru sorup cevap beklemez.');
    }
    case 'gotur':
      if (wasTold(m, 'gotur', now)) return 'GÖTÜRÜYOR: nereye ve neden götürdüklerini zaten söylediler, yinelemezler. Oyuncunun sorusuna ya da sözüne kısaca cevap verir, yürüyüş bir adım ilerler. Yol tarif edip onu salmak YOK.';
      shown.push({ id: b.id, key: 'gotur' });
      return `SÖYLE (kendi ağzından, kesin): onu ormanda bırakmayacaklarını, kendileriyle ${b.sid ? getSettlementName(b.sid as never) : 'yerleşimlerine'} geleceğini ve orada bir yetkilinin onu sorgulayacağını açıkça söyle. İtiraz ederse kısa ve kesin cevap ver; yalvarmak işe yaramaz. Yol tarif edip onu salmak YOK.`;
    case 'kacin':
      return 'KISA BİR SÖZLE ÇEKİL: gitmeden önce bir şey söyle (uyarı, bahane, küfür).';
    default:
      return 'Oyuncu ona hitap ederse doğrudan cevap ver.';
  }
}

/** Konuşmalar sürerken atılan zarlar (ekran kaydı için) */
const mindDice: { text: string; success: boolean }[] = [];
export const takeMindDice = () => mindDice.splice(0);

/** Araya dövüş ya da gözaltı girmediyse süren ders ya da iş görüşmesi */
function dealHere(ctx: MindCtx) {
  const s = sceneNow(ctx);
  return s.hostile || s.confined ? null : dealNow(ctx.character, ctx.k, ctx.minutes);
}

function beingOf(ctx: MindCtx, id: string): Being | null {
  const c = getParty().companions[id];
  return sceneBeings(ctx).find((x) => x.id === id) ?? (c ? beingFromCompanion(c) : beingFromResident(ctx, id));
}

/** Dövüş ya da gözaltı yokken bir şey anlatmakta olan yoldaş */
function tellingNow(ctx: MindCtx) {
  const s = sceneNow(ctx);
  return s.hostile || s.confined ? null : storyTeller(ctx.minutes);
}

/** Baş başa sahnede oyuncunun sözüne cevap verildi */
let nightReply = false;

export function nightWorld(ctx: Omit<MindCtx, 'zones'>): NightWorld {
  const s = sceneNow(ctx as MindCtx);
  return {
    minutes: ctx.minutes,
    spot: ctx.k.currentSettlement ? `${ctx.k.currentSettlement}/${getPlace(ctx.k) ?? ''}` : `${Math.round(ctx.k.x)},${Math.round(ctx.k.y)}`,
    // Esir, gözaltında, devriyenin elinde ya da düşman karşısındaki oyuncu özgür değildir
    held: !!(s.confined || s.hostile || s.guard || getEncounter()),
    tied: (id) => boundByNeed(ctx.economy, id, ctx.minutes),
  };
}

// Bir ihtiyacın ya da kozun karşılığı olarak istenen şey (leverage.ts)

// Cinsel içeriğin sabit sınırları: yetişkinlik, rıza, ayıklık, özgürlük. Hiçbir ayar bunları gevşetmez.

/** Anlatıcının yazdığından, sahnenin izin vermediği cümleler atılır */
export function cleanNarration(ctx: MindCtx, text: string): string {
  const n = nightNow(nightWorld(ctx));
  const open = !!n && !n.stopped && limits().level === 'acik';
  const bad = splitSentences(text).filter((s) =>
    n && (childish(s) || hitsTopic(s)) ? true : !open && isExplicit(n ? s : s.replace(/kalça\S*/gi, ''))
  );
  if (!bad.length) return text;
  return stripSentences(text, bad).trim() || 'Bir an sessizlik olur.';
}

/** Baş başa sahnenin bu turdaki izni; sahne yoksa null */
export function openSceneNote(ctx: MindCtx, local: boolean): string | null {
  const n = nightNow(nightWorld(ctx));
  if (!n) return null;
  if (n.close != null) return 'SCENE ENDS: follow BU TUR NİYETİ. Nothing sexual happens in this turn; nobody insists.';
  const soft = limits().level === 'yumusak';
  if (!local) return 'Fade out: closeness and feeling only, nothing explicit.';
  return `OPEN SCENE${soft ? ' (sensual, not explicit)' : ''}: only between the player and the adults named in BU TUR NİYETİ, all of them free, sober and willing. Narrate only this step. Nobody else joins; no force, and nothing that makes anyone seem underage.`;
}

/** Yetişkin olmayan birinin adı geçiyor mu */
const namesMinor = (said: string) =>
  getNpcProfiles().some((p) => new RegExp(`\\b${plain(p.given)}\\b`).test(said) && !isGrown({ age: p.age, race: p.race, residentId: p.id }));

/** Oyuncunun yazdığı şey sabit bir sınırı aşıyorsa engel notu */
export function sexualBlock(ctx: MindCtx, text: string): string | null {
  const w = nightWorld(ctx);
  const n = nightNow(w);
  const sexual = isSexual(text);
  if (!n && !sexual) return null;
  const said = plain(text);
  const stop = (why: string) => {
    dropNight();
    return `ENGEL (motor): Bu olmaz: ${why}. Cinsel ya da romantik hiçbir şey yaşanmaz ve anlatılmaz; kişi uzaklaşır, konu kapanır. "eylem" verme.`;
  };
  if (childish(text) || namesMinor(said)) return stop('yetişkin olmayan biri bu sahnede yer alamaz');
  if (n) return hitsTopic(text) ? 'SINIR (motor): Oyuncunun kendi listesindeki bir konu; bu yapılmaz ve anlatılmaz. Sahne onsuz sürer.' : null;
  if (w.held) return stop('özgür olmayan ya da tehdit altındaki birinin rızası olmaz');
  if (forces(text)) return stop('rıza yok');
  const sid = ctx.k.currentSettlement;
  const lm = sid ? getPlace(ctx.k) : null;
  const here = sid && lm ? peopleHere(ctx.economy, sid, lm) : [];
  if (here.some((p) => !isGrown({ age: p.age, residentId: p.id, words: [p.occupation, p.publicImage, p.kin, ...p.traits] }))) return stop('yanınızda yetişkin olmayan biri var');
  const near = [...members(), ...sceneBeings(ctx).flatMap((b) => (b.companion ? [b.companion] : []))];
  if (near.some((c) => !grown(c))) return stop('yanınızda yetişkin olmayan biri var');
  const named = near.filter((c) => said.includes(plain(c.name.split(' ')[0])));
  const to = named.length ? named : near;
  if (to.some((c) => !canConsent(c, ctx.minutes))) return stop('karşındaki özgür, ayık ve kendinde değil');
  const ids = [...to.map((c) => c.residentId ?? c.id), ...here.filter((p) => said.includes(plain(p.name.split(' ')[0]))).map((p) => p.id)];
  if (ids.some((id) => boundByNeed(ctx.economy, id, ctx.minutes)) || /\b(borc\w*|karsilik\w*|santaj\w*|yoksa)\b/.test(said)) return stop('borç, koz ya da darlık altındaki bir "evet" özgür sayılmaz');
  return null;
}

/** Süren adımın ekranda önerilen karşılıkları (yoldaşın hikâyesi, yabancının teklifi) */
function beatOptions(ctx: MindCtx): { own: string[]; only: boolean } {
  const n = nightNow(nightWorld(ctx));
  if (n) return { own: describeNight(n).options, only: true };
  const d = dealHere(ctx);
  if (d) return { own: d.close == null ? (dealBeat(d).options ?? []) : [], only: d.cue !== 'eski' };
  const t = tellingNow(ctx);
  if (t) return { own: t.story.close == null ? (storyBeat(t.story).options ?? []) : [], only: t.story.cue !== 'eski' };
  const e = getEncounter();
  if (parleying(e)) return { own: parleyBeat(e).options ?? [], only: true };
  const g = getEncounter();
  if (g?.surrendered != null) return { own: ['Cezayı öderim.', 'O kadar param yok derim.', 'Suçumun ne olduğunu sorarım.'], only: true };
  if (atGunpoint(g) && (g.bounty || g.patrolSid)) return { own: ['Silahımı bırakıp teslim olurum.', 'Konuşup durumu açıklarım.', 'Kaçmaya çalışırım.'], only: true };
  if (sceneNow(ctx).hostile) return { own: [], only: false };
  const o = sceneBeings(ctx).map((b) => minds[b.id]?.offer).find(Boolean);
  return { own: o ? (offerBeat(o).options ?? []) : [], only: false };
}

export function sceneOptions(ctx: MindCtx, options: string[]): string[] {
  const { own, only } = beatOptions(ctx);
  if (!own.length) return options;
  return only ? own : [...own, ...options.filter((x) => !own.includes(x))].slice(0, 4);
}

/** Yazılan, sahnenin önerdiği bir karşılıksa başka bir eylem sanılmasın */
export function sceneSays(ctx: MindCtx, text: string): boolean {
  return beatOptions(ctx).own.includes(text);
}

// ---------------------------------------------------------------------------
// Kendi kararı (initiative.ts): bu turda yapacak başka işi olmayan biri turu boş geçirmez

/** Bu tur kendi kararıyla davranan kişi */
let acting: { b: Being; act: Act; why: string } | null = null;
/** Kendi kararıyla biri davranalı kaç anlatım geçti */
let idleTurns = 0;
/** Oyuncu kimseye bir şey demediğinde biri en çok bu kadar anlatımda bir söze girer */
const QUIET_TURNS = 3;
const FREE = new Set<Stance>(['dostca', 'mesafeli', 'ticaret', 'yardim']);

/**
 * Bu turda kendi kararını verecek kişi. Süren bir sahne adımı, verilmiş bir cevap, soru, dövüş ya da devriye varsa
 * null: bir turda tek hareket olur. updateMinds ve answerPlayer'dan sonra çağrılır.
 */
export function initiativeFor(ctx: MindCtx, r: Reading | null, said: string): ActorSheet | null {
  acting = null;
  idleTurns++;
  const s = sceneNow(ctx);
  if (replying || nightNow(nightWorld(ctx)) || s.hostile || s.confined || s.guard || getEncounter() || tellingNow(ctx) || dealHere(ctx)) return null;
  const beings = sceneBeings(ctx);
  if (beings.some((b) => ledByOpening(ctx, b.id) || minds[b.id]?.offer || minds[b.id]?.stance === 'sorgula')) return null;
  const free = beings.filter((b) => b.traits && (!minds[b.id]?.stance || FREE.has(minds[b.id].stance!)) && !(minds[b.id]?.effect && !minds[b.id].told?.olay && ctx.minutes - minds[b.id].effect!.at <= 30));
  let b: Being | undefined;
  if (r) {
    const people = talkers(ctx, said);
    const to = people.find((x) => x.id === r.to) ?? lastReplied(people) ?? people[0];
    b = to && (free.find((x) => x.id === to.id) ?? (beings.some((x) => x.id === to.id) ? undefined : to));
  } else if (idleTurns >= QUIET_TURNS) {
    // Söze en uzun süredir susan girer
    const pool = [...free, ...members().filter((c) => !c.downed && c.hp > 0).map(beingFromCompanion)];
    b = pool.sort((x, y) => (minds[x.id]?.acts?.length ?? 0) - (minds[y.id]?.acts?.length ?? 0))[0];
  }
  if (!b?.traits) return null;
  const m = mindOf(b.id);
  const f = factsFor(b, m, ctx, r ?? { ask: 'yok', tone: 'duz', effect: 0, offer: 0, to: b.id, certain: false }, said);
  const c = b.companion;
  const words = c?.traits ?? RESIDENTS.find((x) => x.id === b.id)?.traits ?? [];
  const known = (z: MergedMapZone) => ctx.k.visitedSettlements.has(z.city?.id as SettlementId);
  return {
    id: b.id,
    name: shownName(b, ctx),
    person: [
      `${b.occupation ?? ''}; mizacı: ${words.join(', ')}`,
      b.goal && `isteği: ${c && !c.goalKnown ? c.goalHint : b.goal}`,
      c?.wish && `şu an canı çektiği: ${c.wish.text}`,
      `oyuncuya güveni ${f.trust >= 6 ? 'yüksek' : f.trust >= 3 ? 'orta' : 'düşük'}${f.grudge >= 3 ? ', ona kırgın' : ''}`,
      b.mood < -25 ? 'keyfi kaçık' : b.mood > 25 ? 'keyfi yerinde' : '',
      b.stress > 55 ? 'gergin' : '',
    ].filter(Boolean).join('; '),
    scene: `${s.inTown ? 'yerleşimin içi' : 'yaban arazi'}, ${s.night ? 'gece' : 'gündüz'}${c?.status === 'partide' ? ', oyuncuyla yol arkadaşı' : ''}`,
    said,
    traits: b.traits,
    situation: {
      ilgi: 5,
      yakinlik: f.trust,
      ihtiyac: clamp(Math.max(f.hunger, f.wound) - 2, 0, 10),
      dogru: 4,
      is: f.busy,
      kazanc: clamp(3 + b.desperation * 3, 0, 10),
      tehlike: f.exposed,
      kusku: clamp(6 - f.trust, 0, 10),
      hakaret: f.grudge,
      meydan: 2 + f.grudge / 2,
    },
    // Yalnızca gelip geçen gezginler gider; tanınan kişiler ortadan kaybolmaz
    // Götürmeye söz veren de sözünü tutar
    canLeave: b.id.startsWith('gz_') && !!c?.roadSpot && c.status !== 'partide' && m.answered > 0 && !(c.escortUntil != null && c.escortUntil > ctx.minutes),
    recent: m.acts ?? [],
    hidden: ctx.zones.filter((z) => z.city && !known(z)).map((z) => getSettlementName(z.city!.id as never)),
  };
}

/** Zarın seçtiği hareket işlenir; durum özeti bundan sonra yeniden yazılır */
export function setAct(ctx: MindCtx, id: string, act: Act, why: string) {
  const c = getParty().companions[id];
  const b = beingOf(ctx, id);
  if (!b) return;
  acting = { b, act, why };
  idleTurns = 0;
  const m = mindOf(id);
  m.acts = [...(m.acts ?? []), act.text].slice(-3);
  if (act.kind === 'git' && c?.roadSpot) c.roadSpot = null;
}

function actIntent(): string {
  const { act, why } = acting!;
  return `KENDİ KARARI (yalnızca bunu yapar ya da söyler): ${act.text}. İçindeki neden: ${why || 'kendi isteği'} (söylemez, davranışından belli olur). Oyuncu ona bir şey dediyse önce kısaca karşılık verir. En çok iki kısa cümle konuşur; sonucunu yazma, oyuncuyu bekle.`;
}

/** DURUM için: sahnedeki varlıkların kararları */
export function describeMinds(ctx: MindCtx): string[] {
  const beings = sceneBeings(ctx);
  const lines: string[] = [];
  shown = [];
  const night = nightNow(nightWorld(ctx));
  if (night) return ['', 'KARARLAR (motor verdi; değiştirme):', ...describeNight(night).lines];
  const deal = dealHere(ctx);
  const partner = deal && beingOf(ctx, deal.who);
  if (deal) lines.push(`- ${deal.name} [${deal.who}]: seninle konuşuyor.${partner?.speech ? ` KONUŞMA TARZI: ${partner.speech}.` : ''} BU TUR NİYETİ: ${deal.close ?? beatIntent(dealBeat(deal), deal)}`);
  for (const b of beings) {
    if (deal?.who === b.id) continue;
    if (ledByOpening(ctx, b.id)) {
      lines.push(openingMindLine(ctx.character, ctx.k));
      continue;
    }
    const m = minds[b.id];
    if (!m?.stance) continue;
    const who = b.kind === 'goblin' ? 'Goblinler' : b.kind === 'devriye' ? 'Devriye' : `${shownName(b, ctx)} [${b.id}]`;
    let s = b.enc?.fighting ? `- ${who}: seninle dövüşüyor.` : `- ${who}: ${m.offer ? 'sana yardım etmeyi düşünüyor' : m.stance === 'saldir' && b.kind === 'devriye' ? 'silahını çekti, teslim olmanı bekliyor' : STANCE_LABEL[m.stance]} (neden: ${m.why}).`;
    if (b.speech) s += ` KONUŞMA TARZI: ${b.speech}.${b.sample ? ` Tarz örneği (aynen kopyalama): "${b.sample}"` : ''}`;
    if (b.knows) s += ` BİLDİKLERİ (yalnızca bunları bilir; bilmediğini sorarsa "bilmiyorum" der): ${b.knows.replace(/\.+$/, '')}.`;
    const tsid = (b.kind === 'yolcu' ? b.companion?.home?.sid : b.sid) as SettlementId | undefined;
    if (tsid && b.kind !== 'goblin') {
      const tl = topicsLine(ctx.economy, { sid: tsid, occupation: b.occupation ?? '', minutes: ctx.minutes, selfId: b.companion?.residentId ?? b.id, road: !ctx.k.currentSettlement });
      if (tl) s += ` KONUŞMA KONULARI (bildiği güncel şeyler; sorulursa ya da sohbet açılırsa kendi sözleriyle anlatır, hepsini birden sayma): ${tl}.`;
    }
    if (m.impression) s += ` Sana bakışı: ${m.impression >= 3 ? 'ikna oldu, güveniyor' : m.impression > 0 ? 'biraz yumuşadı' : m.impression <= -3 ? 'kuşkulu, düşmanca' : 'kuşkusu arttı'}.`;
    s += ` BU TUR NİYETİ: ${intentFor(b, m, ctx)}`;
    if (b.companion?.vouchedAt != null && ctx.minutes - b.companion.vouchedAt <= 10) s += once(b, m, 'tanik', ctx.minutes, ' Bu arada devriyeye oyuncuyu nerede ve ne hâlde bulduğunu kendi ağzından bir cümleyle anlatır.', '');
    // Adını ancak kendi ağzından söyleyince bilinir; ilk sorusuna cevap aldıktan sonra kendini tanıtır
    if (unnamed(b, ctx) && b.kind === 'yolcu') s += m.answered > 0 && !m.offer ? ` KENDİNİ TANIT: bu tur sözünün içinde adını söyler ("${b.name.split(' ')[0]}").` : ' Adını henüz söylemedi; oyuncu adını bilmiyor.';
    lines.push(s);
  }
  const teller = deal ? null : tellingNow(ctx);
  if (teller) {
    const t = beingFromCompanion(teller);
    lines.push(`- ${teller.name} [${teller.id}]: seninle konuşuyor.${t.speech ? ` KONUŞMA TARZI: ${t.speech}.` : ''} BU TUR NİYETİ: ${teller.story.close ?? beatIntent(storyBeat(teller.story), teller.story)}`);
  }
  // Sahne listesinde olmayan biri (yoldaş, yeni seslenilen sakin) de verdiği kararı söyler
  if (replying && replying.b.id !== teller?.id && replying.b.id !== deal?.who && !beings.some((b) => b.id === replying!.b.id)) lines.push(`- ${shownName(replying.b, ctx)} [${replying.b.id}]: BU TUR NİYETİ: ${replying.text}`);
  if (acting && !beings.some((b) => b.id === acting!.b.id)) lines.push(`- ${shownName(acting.b, ctx)} [${acting.b.id}]:${acting.b.speech ? ` KONUŞMA TARZI: ${acting.b.speech}.` : ''} BU TUR NİYETİ: ${actIntent()}`);
  if (!lines.length) return [];
  return [
    '',
    'KARARLAR (motor verdi; değiştirme, yumuşatma, başka söz verme. Her biri BU TUR NİYETİ\'ni kendi ağzından, "replikler" alanında konuşarak yapar. Kimsenin elinde görünüşünde yazmayan silah ya da eşya yoktur. Oyuncu onu etkilediyse "izlenim" yaz):',
    ...lines,
  ];
}

// ---------------------------------------------------------------------------
// Yolda karşılaşılan gezginler (her biri kendi kişiliğiyle)

export interface WandererArchetype {
  id: string;
  occupation: string;
  look: string;
  traits: string[];
  axes: Record<Axis, number>;
  goal: string;
  goalHint: string;
  role: string;
  weight: number;
}

export const WANDERERS: WandererArchetype[] = [
  { id: 'avci', occupation: 'yalnız bir avcı', look: 'Yıpranmış deri giysiler, sırtında yay ve birkaç tavşan.', traits: ['sessiz', 'temkinli', 'dürüst'], axes: { cesaret: 1, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: -1, sadakat: 1 }, goal: 'Kış gelmeden yeterince post ve et toplamak.', goalHint: 'Av peşinde biri.', role: 'izci', weight: 4 },
  { id: 'haci', occupation: 'gezgin bir hacı', look: 'Toz içinde bir cüppe, boynunda tahta bir muska, elinde asa.', traits: ['iyi kalpli', 'konuşkan', 'yardımsever'], axes: { cesaret: 0, merhamet: 2, hirs: -1, durustluk: 2, sosyallik: 2, sadakat: 1 }, goal: 'Kutsal korulara varıp dua etmek.', goalHint: 'Uzak bir yere giden biri.', role: 'şifacı', weight: 2 },
  { id: 'sifaci', occupation: 'ot toplayan bir otacı', look: 'Belinde torbalar, ellerinde yeşil leke, kokusu adaçayı.', traits: ['şefkatli', 'meraklı', 'az konuşan'], axes: { cesaret: 0, merhamet: 2, hirs: 0, durustluk: 1, sosyallik: 0, sadakat: 1 }, goal: 'Nadir bir şifalı otu bulmak.', goalHint: 'Yerde bir şey arıyor.', role: 'şifacı', weight: 2 },
  { id: 'tuccar', occupation: 'sırtı yüklü bir seyyar satıcı', look: 'Sırtında tıka basa dolu bir küfe, kemerinde tartı.', traits: ['konuşkan', 'hesapçı', 'güler yüzlü'], axes: { cesaret: -1, merhamet: 0, hirs: 1, durustluk: 0, sosyallik: 2, sadakat: 0 }, goal: 'Malını bir sonraki pazara yetiştirip iyi fiyata satmak.', goalHint: 'Satacak bir şeyleri var gibi.', role: 'yolcu', weight: 3 },
  { id: 'oduncu', occupation: 'odun kesmeye çıkmış bir köylü', look: 'Omzunda balta, kollarında talaş.', traits: ['çalışkan', 'temkinli'], axes: { cesaret: 0, merhamet: 1, hirs: 0, durustluk: 1, sosyallik: 0, sadakat: 1 }, goal: 'Akşama kadar bir yük odunla evine dönmek.', goalHint: 'İşinde gücünde biri.', role: 'yardımcı', weight: 3 },
  { id: 'parali', occupation: 'işsiz kalmış bir paralı asker', look: 'Ezik bir zincir zırh, kınında bakımlı bir kılıç, gözlerinde yorgunluk.', traits: ['cesur', 'hesapçı', 'soğuk'], axes: { cesaret: 2, merhamet: -1, hirs: 1, durustluk: 0, sosyallik: 0, sadakat: 0 }, goal: 'Parası iyi bir iş bulmak.', goalHint: 'Kılıcını kiralayacak birini arıyor gibi.', role: 'savaşçı', weight: 2 },
  { id: 'kacak', occupation: 'üstü başı yırtık, ürkek bir kaçak', look: 'Kirli yüz, bileğinde zincir izi, sürekli arkasına bakıyor.', traits: ['ürkek', 'sinsi', 'aç'], axes: { cesaret: -1, merhamet: 0, hirs: 1, durustluk: -1, sosyallik: -1, sadakat: 0 }, goal: 'Peşindekilerden kurtulup karnını doyurmak.', goalHint: 'Birinden kaçıyor gibi.', role: 'yolcu', weight: 2 },
  { id: 'haydut', occupation: 'yol kesen bir haydut', look: 'Yüzünün yarısı bezle örtülü, elinde paslı bir kılıç; ağaçların arasında bir arkadaşı daha var.', traits: ['acımasız', 'açgözlü', 'yalancı'], axes: { cesaret: 1, merhamet: -2, hirs: 2, durustluk: -2, sosyallik: 0, sadakat: 0 }, goal: 'Yoldan geçenleri soyup kışı rahat geçirmek.', goalHint: 'Niyeti belli değil; elini silahından ayırmıyor.', role: 'savaşçı', weight: 2 },
];

const WANDERER_NAMES = {
  erkek: ['Aldous Venn', 'Brannoc Hale', 'Cormac Thorne', 'Edric Marsh', 'Garrick Fell', 'Ivo Ashby', 'Kael Dunmere', 'Piers Rook', 'Soren Wyle', 'Ulric Blackmere', 'Wystan Crane', 'Nolan Briar'],
  kadin: ['Brenna Holt', 'Daria Venn', 'Fenna Moss', 'Hesper Lane', 'Jorra Flint', 'Lisbet Ward', 'Merrin Shaw', 'Orla Reed', 'Rhosyn Vale', 'Talia Frost', 'Vela Hart', 'Ysolde Grey'],
};

/** Gece yolda olmak için sebebi olanlar */
const NIGHT_WANDERERS = new Set(['avci', 'parali', 'kacak', 'haydut']);

export function pickWanderer(night = false): { a: WandererArchetype; name: string; female: boolean } {
  const kinds = night ? WANDERERS.filter((w) => NIGHT_WANDERERS.has(w.id)) : WANDERERS;
  const total = kinds.reduce((s, w) => s + w.weight, 0);
  let r = rollDie(total);
  let a = kinds[0];
  for (const w of kinds) {
    r -= w.weight;
    if (r <= 0) {
      a = w;
      break;
    }
  }
  const female = a.id !== 'haydut' && rollDie(100) <= 40;
  const all = female ? WANDERER_NAMES.kadin : WANDERER_NAMES.erkek;
  const ok = all.filter((n) => !sharesPlayerName(n));
  const pool = ok.length ? ok : all;
  return { a, name: pool[rollDie(pool.length) - 1], female };
}
