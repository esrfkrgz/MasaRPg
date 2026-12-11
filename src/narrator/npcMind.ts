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
import type { Axis } from './companions';
import { rollDie } from './dice';
import { itemByName } from './items';
import { axesFromTraits, getParty, members, type Companion } from './party';
import { directionLabel } from './worldBrief';
import { topicsLine } from './npcTopics';
import { getLastTalk, getPlace, partyList, peopleHere } from './town';
import { custodyImpression, shouldEscort, startEscort, tickCustody } from './custody';
import { bountyIn, isFeared } from './skills';
import { nearestSettlement } from './playerWorld';
import { getReputation, getSettlementName } from '../settlementPolitics';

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

export type Stance = 'yardim' | 'sorgula' | 'ticaret' | 'dostca' | 'mesafeli' | 'kacin' | 'soy' | 'saldir' | 'gotur';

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
};

export interface MindState {
  stance: Stance | null;
  at: number;
  why: string;
  /** Oyuncunun cevaplarının ve davranışının bıraktığı izlenim (-10..10) */
  impression: number;
  asked: number;
  answered: number;
  dirty: boolean;
  questions: string[];
  helpedAt?: number;
  /** Kararın motorca uygulanmış sonucu (kısa bir süre DURUM'da görünür) */
  effect?: { text: string; at: number };
  lastNote?: string;
}

let minds: Record<string, MindState> = {};

export function getMinds(): Record<string, MindState> {
  return minds;
}
export function setMinds(v: Record<string, MindState> | null | undefined) {
  minds = v ?? {};
}

function mindOf(id: string): MindState {
  return (minds[id] ??= { stance: null, at: -Infinity, why: '', impression: 0, asked: 0, answered: 0, dirty: true, questions: [] });
}

// ---------------------------------------------------------------------------
// Varlıklar

type BeingKind = 'yolcu' | 'sakin' | 'devriye' | 'goblin';

interface Being {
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
}

export interface MindCtx {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  zones: MergedMapZone[];
  character: PlayerCharacter;
  minutes: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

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
  };
}

/** Şu an sahnede olan akıllı varlıklar */
function sceneBeings(ctx: MindCtx): Being[] {
  const out: Being[] = [];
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
  else if (!ctx.k.currentSettlement && !ctx.k.travel && ctx.k.visitedSettlements.size === 0) (need = 'yol'), (needText = 'yolunu bilmiyor');
  const severe = hpR < 0.3 || ch.needs.susuzluk >= 85 || ch.needs.aclik >= 85;
  return { threat, weak: threat < 1.5 && allies === 0, armed, loot, need, needText, severe, allies };
}

// ---------------------------------------------------------------------------
// Karar

interface Decision {
  stance: Stance;
  why: string;
}

function decide(b: Being, pr: PlayerRead, m: MindState, ctx: MindCtx): Decision {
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
  if (b.archetype === 'tuccar' || (a.hirs >= 1 && a.sosyallik >= 1 && !b.inTown)) return { stance: 'ticaret', why: [...why, 'senden kazanç umuyor'].join('; ') };
  if (help >= 0.8 || trust >= 0.15) return { stance: 'dostca', why: why.join('; ') || 'sana karşı içi iyi' };
  return { stance: 'mesafeli', why: why.join('; ') || 'seni tanımıyor, temkinli' };
}

function questionsFor(b: Being, ctx: MindCtx): string[] {
  const q: string[] = [];
  if (b.kind === 'goblin') return ['"Sen ne? Sen yemek var? Parlak şey var?" (bozuk Ortak Dil ile)'];
  if (b.kind === 'devriye') {
    q.push('Kimsin, nereden gelip nereye gidiyorsun?', 'Bu topraklarda ne işin var?');
    if (b.conflict >= 2) q.push('Başına konan ödülü ödeyecek misin, yoksa bizimle mi geleceksin? (ödemek için "ceza" eylemi)');
    return q;
  }
  q.push(b.inTown ? 'Buralarda yenisin; kimsin, ne iş yaparsın?' : 'Kimsin, bu ıssız yerde ne arıyorsun?');
  if (!b.inTown) q.push(readPlayer(ctx).armed ? 'Silahını neden taşıyorsun; kimin peşindesin?' : 'Yalnız mısın, peşinde biri var mı?');
  if (b.goal) q.push(`Kendi derdine dair bir şey (amacı: ${b.goal}): sen bu konuda bir şey biliyor musun ya da işine yarar mısın?`);
  return q.slice(0, 3);
}

// ---------------------------------------------------------------------------
// Kararı uygulamak

function helpPlayer(b: Being, m: MindState, ctx: MindCtx, pr: PlayerRead): string | null {
  if (m.helpedAt != null && ctx.minutes - m.helpedAt < 24 * HOUR) return null;
  const ch = ctx.character;
  m.helpedAt = ctx.minutes;
  if (pr.need === 'can' && b.inTown && !b.healer) {
    m.helpedAt = undefined;
    return null;
  }
  if (pr.need === 'can') {
    const heal = b.healer ? 3 + rollDie(6) : 1 + rollDie(3);
    ch.hp = Math.min(ch.maxHp, ch.hp + heal);
    return `${b.name} yaralarına baktı ve ${b.healer ? 'ustaca sardı' : 'elinden geldiğince bağladı'} (can +${heal}, şimdi ${ch.hp}/${ch.maxHp}).`;
  }
  if (pr.need === 'su') {
    ch.needs.susuzluk = Math.max(0, ch.needs.susuzluk - 45);
    return `${b.name} matarasını uzattı; kana kana içtin (susuzluk azaldı).`;
  }
  if (pr.need === 'yemek') {
    ch.needs.aclik = Math.max(0, ch.needs.aclik - 35);
    return `${b.name} azığından bir parça ekmek ve peynir paylaştı (açlık azaldı).`;
  }
  if (pr.need === 'yol') {
    const n = nearestSettlement(ctx.k, ctx.zones);
    if (!n) return null;
    const dir = directionLabel(n.x - ctx.k.x, n.y - ctx.k.y);
    return `${b.name} sana yolu tarif etti: en yakın yerleşim ${getSettlementName(n.sid)}, ${dir} yönünde, kuş uçuşu ~${Math.round(n.km)} km.`;
  }
  m.helpedAt = undefined;
  return null;
}

function demandFor(b: Being, ch: PlayerCharacter): NonNullable<Encounter['demand']> {
  const money = Math.max(5, Math.min(ch.money, Math.ceil(ch.money * (b.kind === 'goblin' ? 0.5 : 0.6)), b.kind === 'goblin' ? 400 : 1500));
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
      const t = helpPlayer(b, m, ctx, pr);
      if (c) c.trust = Math.min(100, c.trust + 3);
      return t;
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
        c.roadSpot.until = ctx.minutes;
        return `${c.name} senden uzak durmaya karar verdi ve yoluna devam etti.`;
      }
      return null;
    }
    default:
      return null;
  }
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
    const m = mindOf(b.id);
    // Sorular soruldu ama anlatıcı cevabı bildirmedi: bir süre sonra cevap alınmış sayılır
    if (m.stance === 'sorgula' && m.answered === 0 && ctx.minutes - m.at >= 20) {
      m.answered = 1;
      m.dirty = true;
    }
    if (!m.dirty && m.stance && ctx.minutes - m.at < HOUR) continue;
    // Dövüş sürerken ya da kişi yolunu kesmişken karar değişmez
    if (b.enc?.fighting || getEncounter()?.mindId === b.id) continue;
    const d = decide(b, pr, m, ctx);
    m.dirty = false;
    const changed = d.stance !== m.stance;
    m.at = ctx.minutes;
    m.why = d.why;
    if (!changed) continue;
    m.stance = d.stance;
    if (d.stance === 'sorgula') {
      m.asked++;
      m.questions = questionsFor(b, ctx);
    }
    const t = applyDecision(b, d, m, ctx, pr);
    if (t) {
      m.effect = { text: t, at: ctx.minutes };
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
    m.impression = clamp(m.impression + clamp(Math.round(it.etki), -3, 3), -10, 10);
    m.answered++;
    m.dirty = true;
    // Sınır devriyesi oyuncu hakkındaki kanısını yerleşimin kapısına iletir (strangers.ts: kapı sorgusu)
    if (b.kind === 'devriye' && b.sid) (ctx.economy.patrolWord ??= {})[b.sid as SettlementId] = { v: m.impression, at: ctx.economy.lastSimMinutes ?? ctx.minutes };
    if (b.companion) b.companion.trust = clamp(b.companion.trust + clamp(Math.round(it.etki), -3, 3) * 2, -100, 100);
    else if (b.kind === 'sakin') {
      const n = ctx.economy.npcs?.[b.id];
      if (n) n.trust = clamp(n.trust + clamp(Math.round(it.etki), -3, 3), -100, 100);
    }
  }
  // Soru soran varlık oyuncunun cevabını aldı (anlatıcı izlenim bildirmese de): karar yeniden verilir
  for (const b of beings) {
    const m = minds[b.id];
    if (!m || m.stance !== 'sorgula' || touched.has(b.id)) continue;
    m.answered++;
    m.dirty = true;
  }
}

/** Oyuncu talebe boyun eğdi: istenen verilir, soyguncu gider */
export function giveInToDemand(ctx: MindCtx): { text: string } | null {
  const e = getEncounter();
  if (!e?.demand || e.fighting) return null;
  const ch = ctx.character;
  const d = e.demand;
  const took = Math.min(ch.money, d.money);
  ch.money -= took;
  let food = '';
  if (d.food) {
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
  if (c?.roadSpot) c.roadSpot.until = ctx.minutes;
  const got = [took > 0 ? `${took} bakır` : '', food].filter(Boolean).join(' ve ') || 'hiçbir şey (üstünde değerli bir şey yoktu)';
  return {
    text: `TESLİM (motor): İstediklerini verdin: ${got}. ${e.kind === 'goblin' ? 'Goblinler ganimeti kapışıp sevinçle cıyaklayarak çalılara daldı.' : `${d.by} aldıklarını alıp geri çekildi ve gözden kayboldu.`}`,
  };
}

/** Bir kişiyle dövüş bitince: ölen yolcu dünyadan düşer */
export function onPersonEncounterEnded(e: Encounter): void {
  if (e.kind !== 'kisi' || !e.mindId) return;
  const c = getParty().companions[e.mindId];
  if (!c) return;
  if (e.foes[0]?.state === 'öldü') c.status = 'oldu';
  if (c.roadSpot) c.roadSpot.until = 0;
  const m = mindOf(e.mindId);
  m.stance = 'kacin';
}

/**
 * Bu turda o varlığın sahnede ne yapacağı (motorun seçtiği niyet). Anlatıcı bunu o kişinin
 * ağzından, doğrudan konuşmayla oynar; böylece sahneyi oyuncu değil, karşısındakiler de sürükler.
 */
function intentFor(b: Being, m: MindState, ctx: MindCtx): string {
  const recent = m.effect && ctx.minutes - m.effect.at <= 30 ? m.effect.text : '';
  const patrol = b.kind === 'devriye';
  const gate = patrol && b.sid && !ctx.k.visitedSettlements.has(b.sid as SettlementId) ? ` Yerleşimlerine gidecekse kapıda ayrıca sorgulanacağını söyle.` : '';
  switch (m.stance) {
    case 'sorgula': {
      const q = m.questions[Math.min(m.answered, m.questions.length - 1)] ?? 'Kimsin, ne istiyorsun?';
      return `SORU SOR (kendi ağzından, doğrudan): ${q} Cevabı bekle; cevap gelince ona karşılık ver, susup bakmakla yetinme.`;
    }
    case 'yardim':
      return recent
        ? `YARDIM ET ve bunu SÖZLE yap (yol tarifinde yönü ve uzaklığı yüksek sesle söyle): ${recent}${gate}`
        : `YARDIM TEKLİF ET: bildiği bir bilgiyi, yolu ya da şifacıyı kendi sözleriyle söyle.${gate}`;
    case 'dostca':
      return `DOSTÇA KONUŞ: oyuncunun sorusunu bildiği kadarıyla yanıtla, bir şey sor ya da öner.${gate}`;
    case 'mesafeli':
      return patrol
        ? `KISA VE SOĞUK KONUŞ: oyuncunun sorusunu bildiği kadarıyla kısaca yanıtla, sonra ne yapmasını istediklerini açıkça söyle (yoluna gitmesini, sınırdan uzak durmasını ya da kapıya gitmesini).${gate}`
        : 'KISA YANITLA: soruyu geçiştirmeden ama fazlasını açmadan cevapla; işine dönmek istediği belli olsun.';
    case 'ticaret':
      return 'TEKLİF ET: takas ya da alışveriş öner, ne istediğini söyle.';
    case 'soy':
      return 'TALEP ET: ne istediğini tehditle, açıkça söyle; vermezse ne olacağını belli et.';
    case 'saldir':
      return 'SON UYARIYI HAYKIR ya da saldırıya geç.';
    case 'gotur':
      return `SÖYLE (kendi ağzından, kesin): onu ormanda bırakmayacaklarını, kendileriyle ${b.sid ? getSettlementName(b.sid as never) : 'yerleşimlerine'} geleceğini ve orada bir yetkilinin onu sorgulayacağını açıkça söyle. İtiraz ederse kısa ve kesin cevap ver; yalvarmak işe yaramaz. Yol tarif edip onu salmak YOK.`;
    case 'kacin':
      return 'KISA BİR SÖZLE ÇEKİL: gitmeden önce bir şey söyle (uyarı, bahane, küfür).';
    default:
      return 'Oyuncu ona hitap ederse doğrudan cevap ver.';
  }
}

/** DURUM için: sahnedeki varlıkların kararları */
export function describeMinds(ctx: MindCtx): string[] {
  const beings = sceneBeings(ctx);
  const e = getEncounter();
  const lines: string[] = [];
  for (const b of beings) {
    const m = minds[b.id];
    if (!m?.stance) continue;
    const who = b.kind === 'goblin' ? 'Goblinler' : b.kind === 'devriye' ? 'Devriye' : `${b.name} [${b.id}]`;
    let s = `- ${who}: ${STANCE_LABEL[m.stance]} (neden: ${m.why}).`;
    if (b.speech) s += ` KONUŞMA TARZI: ${b.speech}.${b.sample ? ` Tarz örneği (aynen kopyalama): "${b.sample}"` : ''}`;
    if (b.knows) s += ` BİLDİKLERİ (yalnızca bunları bilir; bilmediğini sorarsa "bilmiyorum" der): ${b.knows.replace(/\.+$/, '')}.`;
    const tsid = (b.kind === 'yolcu' ? b.companion?.home?.sid : b.sid) as SettlementId | undefined;
    if (tsid && b.kind !== 'goblin') {
      const tl = topicsLine(ctx.economy, { sid: tsid, occupation: b.occupation ?? '', minutes: ctx.minutes, selfId: b.companion?.residentId ?? b.id, road: !ctx.k.currentSettlement });
      if (tl) s += ` KONUŞMA KONULARI (bildiği güncel şeyler; sorulursa ya da sohbet açılırsa kendi sözleriyle anlatır, hepsini birden sayma): ${tl}.`;
    }
    if (m.impression) s += ` Sana bakışı: ${m.impression >= 3 ? 'ikna oldu, güveniyor' : m.impression > 0 ? 'biraz yumuşadı' : m.impression <= -3 ? 'kuşkulu, düşmanca' : 'kuşkusu arttı'}.`;
    s += ` BU TUR NİYETİ: ${intentFor(b, m, ctx)}`;
    lines.push(s);
  }
  if (e?.demand) lines.push(`- TALEP: ${e.demand.by} ${e.demand.text} (≈${e.demand.money} bakır). Vermek için {"tur": "ver"}; reddedip konuşmak, kaçmak ya da dövüşmek de mümkün.`);
  if (!lines.length) return [];
  return [
    '',
    'KARARLAR (motor: her varlık kendi kişiliği, amacı, o anki hâli ve sana güvenine göre karar verdi; bu kararı değiştirme, o varlıkmış gibi oyna. Her biri BU TUR NİYETİ\'ni kendi ağzından, "replikler" alanında doğrudan konuşarak yapar. Oyuncunun sözleri ya da davranışı onu etkilediyse "izlenim" alanına yaz):',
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

export function pickWanderer(): { a: WandererArchetype; name: string; female: boolean } {
  const total = WANDERERS.reduce((s, w) => s + w.weight, 0);
  let r = rollDie(total);
  let a = WANDERERS[0];
  for (const w of WANDERERS) {
    r -= w.weight;
    if (r <= 0) {
      a = w;
      break;
    }
  }
  const female = a.id !== 'haydut' && rollDie(100) <= 40;
  const pool = female ? WANDERER_NAMES.kadin : WANDERER_NAMES.erkek;
  return { a, name: pool[rollDie(pool.length) - 1], female };
}
