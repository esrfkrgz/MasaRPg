import { sharesPlayerName } from '../playerName';
import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import { rulerAddress } from '../leaderFamilies';
import { KM_PER_PX } from '../mapGrid';
import { getNpcProfiles, killNpcExternally, type NpcProfile } from '../npcLife';
import { pushWorldEvent } from '../economySimulation';
import { isAway } from '../npcPresence';
import { addRel, getRel } from '../npcSocial';
import type { PlayerKnowledge } from '../playerKnowledge';
import { RESIDENTS } from '../residents';
import { addRumor } from '../rumorNetwork';
import { getReputation, getSettlementName } from '../settlementPolitics';
import { getSettlementContent } from '../settlements';
import type { AbilityId, PlayerCharacter } from './character';
import { gainXp } from './character';
import type { Encounter, Foe } from './combat';
import type { Deed } from './companions';
import { formatMoney } from './items';
import { addStoryCandidate, playerGender } from './party';
import { isGrown } from './grown';
import { hitsTopic, limits, personOff } from './limits';
import { isAdultMode } from './adultMode';
import { shiftReputation } from './playerWorld';
import { finishSaga, onSagaClose, type Saga, type SagaCloseHow, type SagaPath } from './questEngine';
import { addSkillXp, prog, progressChanged, shiftFaction, skillCheck, skillLevel, SKILLS, type FactionId, type SkillId } from './skills';
import { settlementCenter } from './travel';
import { speechStyle } from './speech';

/**
 * HİKÂYE YÖNETMENİ
 *
 * Her oyun günü saat 12:00'de dünyayı okur ve bir "dramatik baskı" hesaplar. Baskı ancak eşiği aşınca yeni bir
 * hikâye yayı (arc) başlar: her gün değil; sakin dönemler ve kriz zamanlarında art arda gelen olaylar olur.
 *
 * Yaylar rastgele değil, dünyanın gerçek hâlinden doğar: aralarında husumet olan iki komşu, goblinlerin
 * yakınındaki bir ailenin kaybolan yakını, oyuncunun ününe dair kıskançlık, loncadaki yaralı bir üye, kıtlıkta
 * buğday saklayan tüccar, elflerin yabancıyı sınaması, yoldaki şanslı bir karşılaşma … Her yay önceden yazılmış
 * adımlardan (Giriş → Gelişme → Doruk → Sonuç), dallardan, repliklerden ve sonuçlardan oluşur. Oyuncu
 * görmezden gelirse dünya onsuz ilerler ("ihmal" dalı). Sonuçlar yeni dostlar ve düşmanlar yaratır; onlar da
 * ileride kendi yaylarını (hesaplaşma, dost çağrısı) doğurur: hikâyeler birbirine bağlanır.
 *
 * Görev adımları questEngine serüvenleri (kind 'hikaye') olarak yaşar; böylece "seruven" eylemleri, zarlar,
 * dövüş ve kayıt hiç değişmeden çalışır. Sahne adımları oyuncu doğru yerdeyken anlatıcıya bir olay olarak düşer.
 * Yerel YZ (Ollama) açıksa repliklerin üslubunu cilalar; kural bekçisi geçmeyen cila atılır, motorun repliği kalır.
 */

const DAY = 24 * 60;
const HOUR = 60;
const CIVIL: SettlementId[] = ['altinova', 'yesilkoru', 'camliyuva', 'basakbuku', 'sogutcay'] as SettlementId[];

// ---------------------------------------------------------------------------
// Durum (karakterin gelişim kaydında saklanır: prog(c).story)

export type Act = 'giris' | 'gelisme' | 'doruk' | 'sonuc';
export const ACT_LABEL: Record<Act, string> = { giris: 'Giriş', gelisme: 'Gelişme', doruk: 'Doruk', sonuc: 'Sonuç' };

export interface CastEntry {
  id: string;
  name: string;
  sid: SettlementId;
  race: string;
  female: boolean;
  occupation: string;
  /** Oyuncuya tavrı -100..100 */
  attitude: number;
  /** Motorun yarattığı yeni kişi mi (sakin ya da lonca üyesi değil) */
  created: boolean;
  alive: boolean;
  /** Zindanda, sürgünde … (yeni yaylarda kullanılmaz) */
  away?: string;
  arcs: string[];
}

export interface Arc {
  id: string;
  tpl: string;
  /** Şablonun hangi varyantıyla oynandığı (yoksa temel sürüm) */
  variant?: string;
  title: string;
  sid: SettlementId;
  roles: Record<string, string>;
  facts: Record<string, string | number>;
  beat: string;
  act: Act;
  status: 'suruyor' | 'bitti';
  /** Oyuncu ilk sahneyi yaşadı mı (yaşamadıysa brief'te görünmez) */
  known: boolean;
  startedAt: number;
  endedAt?: number;
  sagaId?: number;
  /** Bekleyen sahne */
  pending?: { readyAt: number; until: number };
  /** told: anlatıldı; spot: anlatıldığı yer */
  lastScene?: { at: number; text: string; told?: boolean; spot?: { sid: string | null; x: number; y: number } };
  history: string[];
  outcome?: string;
  parent?: string;
  /** YZ'nin cilaladığı replikler: adım → satırlar */
  ai?: Record<string, string[]>;
  /** Zarlı sahne: oyuncunun tepkisi bekleniyor (tepkiye göre zar düzeltmesi) */
  awaiting?: { at: number; bonus: number };
}

export interface StoryLink {
  tpl: string;
  roles: Record<string, string>;
  at: number;
  parent: string;
}

export interface StoryState {
  lastRunDay: number;
  pressure: number;
  calmUntil: number;
  seq: number;
  /** Yeni kişi kimlikleri için ayrı sayaç */
  pseq: number;
  arcs: Arc[];
  cast: Record<string, CastEntry>;
  links: StoryLink[];
  used: Record<string, number>;
  /** Şablon başına oyuncunun yaşadığı varyantlar (en eskisi başta): aynı hikâye aynı biçimde tekrar gelmesin */
  seenVariants: Record<string, string[]>;
  /** Yönetmenin kararları (hata ayıklama, doküman, bot) */
  journal: string[];
  /** Sayaçlar: başlayan, bekçinin reddettiği, şablon başına */
  stats: { spawned: number; rejected: number; byTpl: Record<string, number>; outcomes: Record<string, number>; lastRejects?: string[] };
}

export function story(c: PlayerCharacter): StoryState {
  const p = prog(c) as ReturnType<typeof prog> & { story?: StoryState };
  const s = (p.story ??= {} as StoryState);
  s.lastRunDay ??= -1;
  s.pressure ??= 10;
  s.calmUntil ??= 0;
  s.seq ??= 0;
  s.arcs ??= [];
  s.cast ??= {};
  s.links ??= [];
  s.used ??= {};
  s.seenVariants ??= {};
  s.journal ??= [];
  s.pseq ??= 0;
  s.stats ??= { spawned: 0, rejected: 0, byTpl: {}, outcomes: {} };
  return s;
}

// ---------------------------------------------------------------------------
// Belirlenimci "rastgelelik": aynı dünya + aynı gün = aynı karar

function hash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function pickBy<T>(list: T[], key: string): T | undefined {
  return list.length ? list[Math.floor(hash(key) * list.length)] : undefined;
}

// ---------------------------------------------------------------------------
// Kural bekçisi: oyun dünyasının dışına çıkan metni durdurur

const FORBIDDEN: RegExp[] = [
  /barut/i, /tüfe[kğ]/i, /tabanca/i, /\btop ateşi/i, /elektrik/i, /telefon/i, /makine/i, /robot/i, /uzay/i, /bilgisayar/i,
  /ejderha/i, /zombi/i, /vampir/i, /ateş topu/i, /büyücü(?!lük yasağı)/i, /ışınlan/i, /tanrı (göründü|indi|konuştu)/i,
  /\bdolar\b/i, /\beuro\b/i, /\blira\b/i, /\bpolis\b/i, /\bkarakol\b/i,
];
/** Oyunda kişi adı olamayacak Türkçe adlar (yer adları ve arayüz Türkçe kalır) */
const TURKISH_NAMES = new Set(
  'ahmet mehmet mustafa ali hasan hüseyin ibrahim ismail osman yusuf murat emre burak can cem deniz ece elif emine fatma ayşe hatice zeynep merve esra kemal orhan selim serkan tolga uğur volkan yasin kaan berk eren onur gökhan şükrü recep bülent cengiz erdem tuncay'.split(' ')
);

export function guardText(text: string, allowedNames: string[] = []): string[] {
  const issues: string[] = [];
  for (const r of FORBIDDEN) if (r.test(text)) issues.push(`dünya dışı: ${r.source}`);
  if (/[{}]/.test(text)) issues.push('doldurulmamış yer tutucu');
  for (const w of text.match(/\p{Lu}[\p{Ll}']+/gu) ?? []) {
    const base = w.replace(/'.*$/, '').toLocaleLowerCase('tr');
    if (TURKISH_NAMES.has(base) && !allowedNames.some((n) => n.toLocaleLowerCase('tr').includes(base))) issues.push(`Türkçe kişi adı: ${w}`);
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Şablon tanımları

type Ctx = { arc: Arc; st: StoryState; economy: WorldEconomyState };
type Effect =
  | { t: 'att'; role: string; d: number }
  | { t: 'npcTrust'; role: string; d: number }
  | { t: 'rel'; a: string; b: string; d: number }
  | { t: 'rep'; d: number; sid?: SettlementId }
  | { t: 'money'; d: number }
  | { t: 'faction'; f: FactionId; d: number }
  | { t: 'unrest'; d: number }
  | { t: 'stock'; good: 'tahil' | 'et'; d: number }
  | { t: 'rumor'; good: boolean; what: string }
  | { t: 'mood'; role: string; d: number }
  | { t: 'companion'; role: string; look: string; traits: string[]; goal: string; fighter?: boolean }
  | { t: 'enemy'; role: string }
  | { t: 'kill'; role: string }
  | { t: 'away'; role: string; why: string }
  | { t: 'xp'; n: number }
  | { t: 'lesson'; skill: SkillId }
  | { t: 'feed' }
  | { t: 'hurt'; n: number }
  | { t: 'camp'; mult: number }
  | { t: 'link'; tpl: string; roles: Record<string, string>; days: number };

type Next = string | null;
type PathDef = { id: string; label: string; skill: SkillId; ability: AbilityId; dc: number; where: SagaPath['where']; hours: number; fight?: boolean; deeds?: Deed[] };

interface BeatDef {
  act: Act;
  kind: 'sahne' | 'gorev';
  /** sahne nerede yaşanır: yay yerleşiminde, yolda (yerleşim dışında) ya da her yerde (ulak, haber) */
  where?: 'yerlesim' | 'yol' | 'her yer';
  text: string;
  /** Replik: tek metin ya da varyantlar (yay kimliğine göre biri seçilir). {guven}: oyuncunun o yerdeki ününe göre açılış. */
  lines?: [string, string | string[]][];
  /** Anlatıcıya gizli yön: hikâyenin nereye gidebileceği (oyuncuya söylenmez, sezdirilir) */
  hint?: string;
  delayDays?: number;
  /** sahne kaç gün bekler (dolarsa: giriş sahnesi düşer, ara sahne haber olarak her yerde gelir) */
  waitDays?: number;
  effects?: Effect[] | ((x: Ctx) => Effect[]);
  failEffects?: Effect[] | ((x: Ctx) => Effect[]);
  next?: Next;
  /** Sahne sırasında motorun attığı zar */
  check?: { skill: SkillId; ability: AbilityId; dc: number; label: string; ok: Next; fail: Next; okEffects?: Effect[]; failEffects?: Effect[] };
  // gorev
  title?: string;
  offer?: boolean;
  paths?: PathDef[];
  need?: number;
  days?: number;
  reward?: number;
  dest?: string;
  lie?: (x: Ctx) => { claim: string; truth: string; dc: number } | null;
  choice?: { prompt: string; options: { id: string; label: string; deeds: Deed[] }[] };
  byChoice?: Record<string, Next>;
  onOk?: Next;
  onFail?: Next;
  foe?: (x: Ctx) => { kind: Encounter['kind']; label: string; foes: Foe[] };
}

interface Seed {
  score: number;
  sid: SettlementId;
  roles: Record<string, CastEntry>;
  facts: Record<string, string | number>;
  why: string;
}

interface DirectorWorld {
  c: PlayerCharacter;
  economy: WorldEconomyState;
  k: PlayerKnowledge;
  now: number;
  st: StoryState;
  day: number;
}

interface ArcTemplate {
  id: string;
  title: string;
  /** Kısa (2 adım) ya da uzun (4+ adım) */
  length: 'kisa' | 'orta' | 'uzun';
  /** Yalnızca başka bir yayın sonucuyla başlar */
  linkOnly?: boolean;
  /** Aynı şablon iki kez arka arkaya gelmesin: en az bu kadar gün ara */
  minGapDays: number;
  /** Yalnızca +18 modu açıkken */
  adult?: boolean;
  seed: (w: DirectorWorld, link?: StoryLink) => Seed | null;
  start: string;
  beats: Record<string, BeatDef>;
  /** Aynı hikâyenin farklı sürümleri: başka başlangıç, işleyiş ve sonuç adımları */
  variants?: VariantDef[];
}

/**
 * Varyant: temel adımların üzerine yazılan ya da yeni eklenen adımlar. Yalnızca değişen alanlar yazılır;
 * yeni adım kimlikleri (ör. 'r1b') tam BeatDef olmalıdır. when: bu sürüm bu tohumla mantıklı mı.
 */
interface VariantDef {
  id: string;
  start?: string;
  when?: (seed: Seed, w: DirectorWorld) => boolean;
  beats: Record<string, Partial<BeatDef>>;
}

const fightPath = (dc: number, label = 'dövüşerek'): PathDef => ({ id: 'dovus', label, skill: 'kilic', ability: 'guc', dc, where: 'her yer', hours: 2, fight: true, deeds: ['cesaret'] });
const thug = (name: string, hp = 11): Foe => ({ name, hp, maxHp: hp, ac: 12, atk: 3, dmg: [1, 6], state: 'ayakta' });
const goblin = (i: number): Foe => ({ name: `goblin ${i}`, hp: 7, maxHp: 7, ac: 13, atk: 4, dmg: [1, 6], state: 'ayakta' });

// --- Kişi seçimi ------------------------------------------------------------

function alive(economy: WorldEconomyState, id: string): boolean {
  return !economy.npcFlags?.[id]?.inactive;
}

function occupationOf(p: NpcProfile): string {
  return RESIDENTS.find((r) => r.id === p.id)?.occupation ?? (p.ruling ? 'yönetici ailenin üyesi' : 'yerli');
}

function busyCast(st: StoryState, id: string): boolean {
  return st.arcs.some((a) => a.status === 'suruyor' && Object.values(a.roles).includes(id));
}

function fromProfile(st: StoryState, p: NpcProfile): CastEntry {
  const old = st.cast[p.id];
  if (old) return old;
  return { id: p.id, name: p.short || p.name, sid: p.settlementId, race: p.race, female: p.female, occupation: occupationOf(p), attitude: 0, created: false, alive: true, arcs: [] };
}

/** Kişi son 60 günde bir yayda yer aldıysa dinlensin (aynı yüzler hep sahnede olmasın) */
function restedCast(w: DirectorWorld, id: string): boolean {
  const x = w.st.cast[id];
  if (!x) return true;
  const last = x.arcs.map((a) => w.st.arcs.find((y) => y.id === a)).filter(Boolean).map((a) => a!.endedAt ?? w.now).sort((a, b) => b - a)[0];
  return last == null || w.now - last >= 60 * DAY;
}

function locals(w: DirectorWorld, sid: SettlementId): NpcProfile[] {
  return getNpcProfiles().filter((p) => p.settlementId === sid && alive(w.economy, p.id) && !isAway(w.economy, p.id) && !busyCast(w.st, p.id) && !w.st.cast[p.id]?.away && w.st.cast[p.id]?.alive !== false && restedCast(w, p.id));
}

/** Türkçe tamlayan eki: "Haldor'un", "Ninne'nin" */
function genitive(name: string): string {
  const last = [...name.toLocaleLowerCase('tr')].reverse().find((ch) => 'aıoueiöü'.includes(ch)) ?? 'e';
  const v = 'aı'.includes(last) ? 'ı' : 'ei'.includes(last) ? 'i' : 'ou'.includes(last) ? 'u' : 'ü';
  return /[aıoueiöü]$/i.test(name) ? `${name}'n${v}n` : `${name}'${v}n`;
}

const KIN_JOBS: Record<string, string[]> = {
  insan: ['dokumacı', 'çoban', 'oduncu', 'fırıncı çırağı', 'arabacı', 'balıkçı', 'çiftçi', 'çömlekçi'],
  elf: ['okçu', 'şifacı çırağı', 'kayıkçı', 'oymacı', 'tohum bekçisi'],
  'hayvan-soylu': ['avcı', 'tabakçı', 'iz sürücü', 'sepetçi', 'kürkçü'],
};

/** Kurtarılacak yakının kimliği: bir işi olan, kimin yakını olduğu belli biri ("dokumacı, Haldor'un kızı") */
function kinOccupation(sid: SettlementId, key: string, ofName: string, rel: string): string {
  const race = sid === 'yesilkoru' ? 'elf' : sid === 'camliyuva' ? 'hayvan-soylu' : 'insan';
  const job = pickBy(KIN_JOBS[race], key) ?? 'zanaatkâr';
  return `${job}, ${genitive(ofName.split(' ').pop() ?? ofName)} ${rel}`;
}

/** Kurtarılan kişinin yoldaş kartı: herkes aynı "ip izleri, ürkek, sadık" olmasın */
function rescuedProfile(key: string, x?: CastEntry): { look: string; traits: string[]; goal: string } {
  const looks = [
    'Bileklerinde ip izleri, saçları kesik kesik; ama başını dik tutmaya çalışıyor.',
    'Zayıflamış, dudakları çatlak; konuşurken sesi hâlâ titriyor, gözleri ise keskin.',
    'Kolunda kabuk bağlamış bir yara, giysileri yırtık; kimseye sırtını dönmüyor.',
    'Yüzü güneşten ve korkudan kararmış; elleri nasırlı, bakışı inatçı.',
    'Sırtında goblin kırbacının izi; sessiz, ama her sesi ilk o duyuyor.',
  ];
  const traitSets = [
    ['minnettar', 'inatçı', 'sözüne sadık'],
    ['sessiz', 'tetikte', 'becerikli'],
    ['öfkeli', 'cesur', 'goblinlerden nefret eden'],
    ['neşesini yeniden bulan', 'konuşkan', 'yardımsever'],
    ['ürkek', 'çalışkan', 'meraklı'],
  ];
  const goals = [
    'Hayatını kurtaran kişiye borcunu ödemek.',
    'Esir düştüğü kampın yok olduğunu görmek.',
    'Bir daha kimsenin çaresiz kalmaması için silah tutmayı öğrenmek.',
    'Ailesine yük olmadan kendi ayakları üstünde durmak.',
  ];
  const k = `${key}:${x?.name ?? ''}`;
  return { look: pickBy(looks, `${k}:l`)!, traits: pickBy(traitSets, `${k}:t`)!, goal: pickBy(goals, `${k}:g`)! };
}

/** Yerleşimin isim havuzundan yeni biri (Türkçe olmayan fantastik adlar) */
function newPerson(w: DirectorWorld, sid: SettlementId, key: string, occupation: string, o: { female?: boolean; race?: string } = {}): CastEntry {
  const female = o.female ?? hash(`${key}:k`) < 0.45;
  const names = getSettlementContent(sid)?.names;
  const pool = (female ? names?.female : names?.male) ?? [];
  const used = new Set(Object.values(w.st.cast).map((x) => x.name));
  const free = pool.filter((n) => !used.has(n) && !sharesPlayerName(n) && !getNpcProfiles().some((p) => p.name === n));
  const name = pickBy(free.length ? free : pool, key) ?? (female ? 'Merrin Shaw' : 'Edric Marsh');
  w.st.pseq++;
  const race = o.race ?? (sid === 'yesilkoru' ? 'elf' : sid === 'camliyuva' ? 'hayvan-soylu' : 'insan');
  return { id: `hk_${w.st.pseq}`, name, sid, race, female, occupation, attitude: 0, created: true, alive: true, arcs: [] };
}

function playerSid(w: DirectorWorld): SettlementId {
  if (w.k.currentSettlement && CIVIL.includes(w.k.currentSettlement)) return w.k.currentSettlement;
  let best = CIVIL[0];
  let d = Infinity;
  for (const sid of CIVIL) {
    const c = settlementCenter(sid);
    if (!c) continue;
    const dd = Math.hypot(c.x - w.k.x, c.y - w.k.y);
    if (dd < d) {
      d = dd;
      best = sid;
    }
  }
  return best;
}

/** Oyuncunun yakınlığı: yerleşim oyuncuya ne kadar yakınsa yay o kadar "sahneye uygun" */
function nearBonus(w: DirectorWorld, sid: SettlementId): number {
  if (w.k.currentSettlement === sid) return 15;
  const c = settlementCenter(sid);
  if (!c) return 0;
  const km = Math.hypot(c.x - w.k.x, c.y - w.k.y) * KM_PER_PX;
  return km < 20 ? 10 : km < 50 ? 4 : km < 90 ? 0 : -12;
}

// --- Şablonlar --------------------------------------------------------------

const TEMPLATES: ArcTemplate[] = [
  // 1) Gerçek bir husumetten doğan, iki tarafı da tanınan kişilerle uzun yay
  {
    id: 'husumet',
    minGapDays: 25,
    title: 'Eski Husumet',
    length: 'uzun',
    seed: (w) => {
      let best: Seed | null = null;
      for (const sid of CIVIL) {
        if (getReputation(w.economy, sid) < -10 || nearBonus(w, sid) <= 0) continue;
        const ps = locals(w, sid);
        for (let i = 0; i < ps.length; i++)
          for (let j = i + 1; j < ps.length; j++) {
            const v = getRel(w.economy, ps[i].id, ps[j].id);
            if (v > -35) continue;
            // Bu ikilinin husumeti son bir yılda zaten bir yaya konu olduysa tekrar açılmaz
            if (w.st.arcs.some((a) => a.tpl === 'husumet' && w.now - (a.endedAt ?? w.now) < 365 * DAY && Object.values(a.roles).includes(ps[i].id) && Object.values(a.roles).includes(ps[j].id))) continue;
            // Aynı kişi yarım yıl içinde ikinci bir husumetin tarafı olmasın (hep aynı yüz görünmesin)
            if (w.st.arcs.some((a) => a.tpl === 'husumet' && w.now - (a.endedAt ?? w.now) < 180 * DAY && (Object.values(a.roles).includes(ps[i].id) || Object.values(a.roles).includes(ps[j].id)))) continue;
            // Şikâyet eden: mizacı daha iyi olan (ya da ilk) taraf; kimin haklı olduğu gerçek mizaçtan gelir
            const [a, b] = ps[i].disposition === 'kötü' && ps[j].disposition !== 'kötü' ? [ps[j], ps[i]] : [ps[i], ps[j]];
            const flip = hash(`${w.day}:${a.id}:${b.id}`) < 0.35 && a.disposition === 'kötü';
            const score = 28 + Math.min(30, -v / 2) + nearBonus(w, sid);
            if (!best || score > best.score)
              best = {
                score,
                sid,
                roles: { asker: fromProfile(w.st, a), rakip: fromProfile(w.st, b) },
                facts: { haksiz: flip || (a.disposition === 'kötü' && b.disposition === 'iyi') ? 'asker' : 'rakip' },
                why: `${a.short} ile ${b.short} arasındaki ilişki ${v}`,
              };
          }
      }
      return best;
    },
    start: 'h1',
    beats: {
      h1: {
        act: 'giris',
        kind: 'sahne',
        text: '{asker} seni kenara çekiyor; {rakip} ile aralarındaki husumet artık {yer} halkının dilinde.',
        lines: [['asker', ['{guven} {rakip} beni bitirmek için her şeyi yapar. Biri gerçeği ortaya çıkarmalı.', '{guven} {rakip} ile aramızdaki iş artık kavgadan öte; birinin araya girmesi lazım, yoksa kan dökülecek.', '{guven} {rakip} benim hakkımda yalan yayıyor. Kimse dinlemiyor beni; belki seni dinlerler.', '{guven} Yıllardır {rakip} ile kedi köpek gibiyiz. Bu sefer işin içinde para da var, onur da. Gerçeği sen bul.']]],
        hint: 'Haklı olan her zaman şikâyet eden değildir; araştırma iki yöne de açılabilir. Sonunda barıştırmak ya da bir tarafı tutmak var.',
        effects: [{ t: 'att', role: 'asker', d: 3 }],
        next: 'h2',
      },
      h2: {
        act: 'gelisme',
        kind: 'gorev',
        offer: true,
        title: '{asker} ile {rakip} arasındaki husumet',
        text: 'İki tarafı dinleyip gerçeği bul.',
        paths: [
          { id: 'sokak', label: 'komşuları konuşturmak', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'burada', hours: 3 },
          { id: 'ikna', label: 'iki tarafı ayrı ayrı dinlemek', skill: 'ikna', ability: 'karizma', dc: 14, where: 'burada', hours: 2, deeds: ['kibarlik'] },
          { id: 'gizlilik', label: '{rakip} kimlerle görüşüyor, gözlemek', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'burada', hours: 3 },
        ],
        need: 2,
        days: 10,
        lie: (x) => (x.arc.facts.haksiz === 'asker' ? { claim: '{rakip} hile yapıyor', truth: 'asıl hileyi {asker} yapıyor; {rakip} yalnızca kendini koruyor', dc: 14 } : null),
        onOk: 'h3',
        onFail: 'h_ihmal',
      },
      h3: {
        act: 'doruk',
        kind: 'gorev',
        title: 'Husumetin sonu',
        text: 'Gerçek ortada. Şimdi bir karar vermelisin.',
        paths: [{ id: 'ikna', label: 'iki tarafı aynı masaya oturtmak', skill: 'ikna', ability: 'karizma', dc: 14, where: 'burada', hours: 2 }],
        need: 1,
        days: 7,
        reward: 60,
        choice: {
          prompt: '{asker} ve {rakip} karşında; ikisi de senin sözünü bekliyor.',
          options: [
            { id: 'baris', label: 'ikisini barıştırmak', deeds: ['yardim', 'kibarlik'] },
            { id: 'asker', label: '{asker} tarafını tutmak', deeds: ['soz_tutmak'] },
            { id: 'rakip', label: '{rakip} tarafını tutmak', deeds: ['yardim'] },
          ],
        },
        byChoice: { baris: 'h_baris', asker: 'h_asker', rakip: 'h_rakip' },
        onFail: 'h_ihmal',
      },
      h_baris: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{asker} ile {rakip} aynı masada ekmek böldü. {yer} halkı yıllardır görmediği bir şeye tanık oldu.',
        lines: [['asker', ['Senin sayende… Yıllarca neye kızdığımı bile unutmuşum.', 'Bunu kendi başımıza yapamazdık. Şimdi utanıyorum o kadar yılı boşa harcadığımıza.', 'Kim bilir, belki de hep birinin aramıza girmesini bekliyorduk.']], ['rakip', ['Bu iyiliği unutmayız, yolcu.', 'Elini sık bakalım; borcumuz var sana.', 'Soframa her zaman gel. Bunu söylediğim çok az kişi var.']]],
        effects: [{ t: 'rel', a: 'asker', b: 'rakip', d: 45 }, { t: 'att', role: 'asker', d: 15 }, { t: 'att', role: 'rakip', d: 15 }, { t: 'rep', d: 3 }, { t: 'mood', role: 'asker', d: 10 }, { t: 'mood', role: 'rakip', d: 10 }, { t: 'rumor', good: true, what: 'iki küs komşuyu barıştırmış' }],
        next: null,
      },
      h_asker: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{asker} haklı çıkarıldı. {rakip} başını eğdi ama sana kin bağladı.',
        lines: [['rakip', ['Bunu unutmayacağım, yabancı.', 'Bugün kazandın. Ama bu şehir küçük, yollarımız yine kesişir.', 'Herkesin önünde rezil ettin beni. Bunun hesabını bir gün sorarım.']]],
        effects: (x) => [
          { t: 'att', role: 'asker', d: 25 },
          { t: 'npcTrust', role: 'asker', d: 20 },
          { t: 'enemy', role: 'rakip' },
          { t: 'rel', a: 'asker', b: 'rakip', d: -15 },
          ...(x.arc.facts.haksiz === 'asker' ? [{ t: 'rep', d: -3 } as Effect, { t: 'rumor', good: false, what: 'haksız olanın yanında durmuş' } as Effect] : [{ t: 'rep', d: 2 } as Effect]),
        ],
        next: null,
      },
      h_rakip: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Sen {rakip} tarafını tuttun. {asker} sana sırtını döndü; {rakip} ise ilk kez birinin onu dinlediğini söylüyor.',
        lines: [['asker', ['Sana güvenmiştim.', 'Demek sen de onlardansın. Kapımı bir daha çalma.', 'Yanıldım seni bilmekte. Git şimdi.']], ['rakip', ['Kimse beni dinlemezdi. Sen dinledin.', 'Yıllardır ilk kez biri benden yana durdu. Bunu unutmam.', 'Haklı olduğumu bilen tek kişi sensin; bu bana yeter.']]],
        effects: (x) => [
          { t: 'att', role: 'rakip', d: 30 },
          { t: 'npcTrust', role: 'rakip', d: 20 },
          { t: 'att', role: 'asker', d: -45 },
          ...(x.arc.facts.haksiz === 'asker' ? [{ t: 'rep', d: 3 } as Effect] : [{ t: 'enemy', role: 'asker' } as Effect, { t: 'rep', d: -2 } as Effect]),
        ],
        next: null,
      },
      h_ihmal: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Haber ulaştı: {asker} ile {rakip} pazarda kavgaya tutuştu; biri yaralandı. {asker} sana güvendiği için hayal kırıklığında.',
        effects: [{ t: 'unrest', d: 5 }, { t: 'att', role: 'asker', d: -15 }, { t: 'mood', role: 'asker', d: -10 }, { t: 'rel', a: 'asker', b: 'rakip', d: -10 }],
        next: null,
      },
    },
  },

  // 2) Goblin kampının yakınında kaybolan gerçek bir akraba; vakit daraldıkça yas ve öfke dalı
  {
    id: 'kayip_yakin',
    minGapDays: 35,
    title: 'Kayıp Yakın',
    length: 'uzun',
    seed: (w) => {
      let best: Seed | null = null;
      for (const camp of w.economy.goblinCamps) {
        if (camp.population < 3) continue;
        const sid = camp.nearestCityId as SettlementId;
        if (!CIVIL.includes(sid) || camp.nearestCityDistKm > 30 || nearBonus(w, sid) <= 0) continue;
        const pressure = (camp.aggression ?? 30) / 3 + (camp.stage === 'raid' ? 20 : camp.stage === 'infiltrate' ? 12 : camp.stage === 'steal' ? 6 : 0) + Math.min(10, camp.captives * 2);
        if (pressure < 12) continue;
        for (const p of locals(w, sid)) {
          // Aynı ailenin başına bu felaket ikinci kez gelmesin (kurtarılan yakın yoldaş bile olmuş olabilir)
          if (w.st.arcs.some((a) => a.tpl === 'kayip_yakin' && a.facts.kinOf === p.id)) continue;
          const kin = w.economy.npcs?.[p.id]?.kin.find((x) => x.alive && !x.npcId && x.rel !== 'annesi' && x.rel !== 'babası');
          if (!kin) continue;
          const score = 22 + pressure + nearBonus(w, sid) + hash(`${w.day}:${p.id}`) * 6;
          if (best && score <= best.score) continue;
          const akraba = newPerson(w, sid, `${p.id}:kin`, kinOccupation(sid, `${p.id}:${kin.name}`, p.short ?? p.name, kin.rel), { female: /karısı|kızı|annesi|kız kardeşi/.test(kin.rel) });
          akraba.name = kin.name;
          const askerC = fromProfile(w.st, p);
          const short = askerC.name.replace(/^(Lord|Leydi|Muhtar|Meclis Başı|Usta|Hancı|Kâtip|Tellal|Arıcı|Dokumacı|Tabak|Bekçi|Yüzbaşı|Hazinedar|Kervanbaşı)\s+/, '').split(' ')[0];
          const kampin = /(Kampı|Otağı|İni|Mağarası)$/.test(camp.name) ? genitive(camp.name) : `${camp.name} kampının`;
          const leader = w.economy.rulers?.[sid]?.id === p.id || /^(Lord|Leydi|Muhtar|Meclis Başı|Konsey|Hazinedar|Yüzbaşı|Kervanbaşı|Muhafız Komutanı|Kraliçe|Kral)\b/.test(askerC.name);
          const giris = leader
            ? `${askerC.name} adına gelen bir haberci seni bir kenara çekiyor: ${genitive(short)} ${kin.rel} ${kin.name} iki gündür ${kampin} yakınındaki koruluktan dönmedi ve ${short} bunun duyulmasını istemiyor. Seni sessizce görmek istiyor.`
            : `${askerC.name} yolda karşına çıkıyor, gözleri ağlamaktan kızarmış: ${kin.rel} ${kin.name} iki gündür ${kampin} yakınındaki koruluktan dönmedi.`;
          const yalvar = leader
            ? pickBy([`Muhafızlarımı yollarsam bütün şehir duyar, goblinler de rehineyi keser. Senin gibi kimsenin tanımadığı biri lazım. ${kin.name} geri gelsin, karşılığını fazlasıyla görürsün.`, `Bu bir rica değil, bir pazarlık. ${kin.name} sağ dönerse ${getSettlementName(sid)} sana borçlu kalır. Ama tek kelime yayılmayacak.`], `${p.id}:yalvar`)!
            : pickBy([`Sana yalvarıyorum. Muhafızlar ‘goblin işi’ deyip omuz silkiyor. Onu geri getir, elimde ne varsa senindir.`, `Kimse aramaya çıkmıyor; herkes çoktan öldüğünü düşünüyor. Ama ben biliyorum, ${kin.name} yaşıyor. Lütfen…`, `İki gece uyumadım. Koruluğa tek başıma gidecektim, beni zorla durdurdular. Sen gidersen… belki şansı olur.`], `${p.id}:yalvar`)!;
          best = { score, sid, roles: { asker: askerC, akraba }, facts: { yakinlik: kin.rel, kamp: camp.name, campId: camp.id, kinOf: p.id, giris, yalvar }, why: `${camp.name} kampı (${Math.round(pressure)} baskı) ${getSettlementName(sid)} yakınında` };
        }
      }
      return best;
    },
    start: 'k1',
    beats: {
      k1: {
        act: 'giris',
        kind: 'sahne',
        text: '{giris}',
        lines: [['asker', '{yalvar}']],
        hint: 'Vakit daraldıkça kayıp olanın kurtulma şansı azalır; geç kalınırsa yas ve öfke doğar, öfke de kendi başına bir yol açar.',
        next: 'k2',
      },
      k2: {
        act: 'gelisme',
        kind: 'gorev',
        offer: true,
        title: '{akraba} izinde',
        text: '{akraba} son olarak {kampin} yakınında görüldü.',
        paths: [
          { id: 'iz', label: 'koruluktaki izleri sürmek', skill: 'iz', ability: 'sezgi', dc: 13, where: 'disari', hours: 3 },
          { id: 'sokak', label: 'son görenleri bulmak', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'her yer', hours: 2 },
          { id: 'hayvan', label: 'bir köpekle kokuyu sürmek', skill: 'hayvan', ability: 'sezgi', dc: 14, where: 'disari', hours: 3 },
        ],
        need: 2,
        days: 5,
        onOk: 'k3',
        onFail: 'k_yas',
      },
      k3: {
        act: 'doruk',
        kind: 'gorev',
        title: '{kamp} yöresinden kurtarma',
        text: '{akraba} kampın kenarındaki bir ağıla bağlanmış.',
        paths: [
          { id: 'gizlilik', label: 'gece sessizce ipleri kesmek', skill: 'gizlilik', ability: 'ceviklik', dc: 15, where: 'disari', hours: 4, deeds: ['cesaret'] },
          { id: 'gozdagi', label: 'ateş ve gürültüyle goblinleri dağıtmak', skill: 'gozdagi', ability: 'karizma', dc: 15, where: 'disari', hours: 2 },
          { ...fightPath(13), where: 'disari' },
        ],
        need: 1,
        days: 4,
        reward: 120,
        foe: () => ({ kind: 'goblin', label: 'esiri bekleyen goblinler', foes: [goblin(1), goblin(2), goblin(3)] }),
        onOk: 'k_kavusma',
        onFail: 'k_yas',
      },
      k_kavusma: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{akraba} titreyerek ama sağ salim {asker} ile kucaklaştı.',
        lines: [['akraba', 'Seni hiç unutmayacağım. İzin verirsen bir süre yolunda ben de olayım; borcumu ancak öyle öderim.'], ['asker', 'Kapım sana her zaman açık.']],
        effects: (x) => [
          { t: 'att', role: 'asker', d: 35 },
          { t: 'npcTrust', role: 'asker', d: 25 },
          { t: 'att', role: 'akraba', d: 45 },
          { t: 'companion', role: 'akraba', ...rescuedProfile(x.arc.id, x.st.cast[x.arc.roles.akraba]) },
          { t: 'mood', role: 'asker', d: 25 },
          { t: 'rep', d: 5 },
          { t: 'rumor', good: true, what: 'goblinlerin elinden bir esiri kurtarmış' },
        ],
        next: null,
      },
      k_yas: {
        act: 'gelisme',
        kind: 'sahne',
        where: 'her yer',
        text: 'Haber ulaştı: {akraba} bulundu, ama çok geçti. {asker} yasa büründü.',
        lines: [['asker', 'Elinden geleni yaptığını biliyorum … Ama o goblinler bunun bedelini ödeyecek.']],
        effects: [{ t: 'mood', role: 'asker', d: -30 }, { t: 'kill', role: 'akraba' }, { t: 'att', role: 'asker', d: -5 }],
        next: 'k_ofke',
      },
      k_ofke: {
        act: 'doruk',
        kind: 'gorev',
        offer: true,
        title: '{asker} intikam peşinde',
        text: '{asker} tek başına {kamp} yöresine gitmeye hazırlanıyor.',
        delayDays: 2,
        paths: [
          { id: 'ikna', label: 'onunla konuşup yanında olmak', skill: 'ikna', ability: 'karizma', dc: 13, where: 'burada', hours: 1, deeds: ['merhamet'] },
          { id: 'kutsama', label: 'Ocak önünde birlikte yas tutmak', skill: 'kutsama', ability: 'sezgi', dc: 12, where: 'burada', hours: 2 },
        ],
        need: 1,
        days: 4,
        choice: {
          prompt: '{asker} kılıcını kuşanmış, kapıda duruyor.',
          options: [
            { id: 'vazgecir', label: 'onu bu yoldan döndürmek', deeds: ['merhamet'] },
            { id: 'birlikte', label: 'onunla birlikte kampa gitmek', deeds: ['cesaret'] },
          ],
        },
        byChoice: { vazgecir: 'k_huzur', birlikte: 'k_bedel' },
        onFail: 'k_yalniz',
      },
      k_huzur: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{asker} kılıcını bıraktı. Yası sürüyor ama seni dost biliyor.',
        lines: [['asker', 'Haklısın. Bir mezar daha kazdırmayacağım.']],
        effects: [{ t: 'att', role: 'asker', d: 20 }, { t: 'mood', role: 'asker', d: 10 }],
        next: null,
      },
      k_bedel: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{kamp} dağıldı; {asker} öcünü aldı ama gözlerindeki boşluk gitmedi.',
        lines: [['asker', 'Öç almak … sandığım gibi değilmiş. Ama yanımda durdun. Bunu unutmam.']],
        effects: [{ t: 'camp', mult: 0.7 }, { t: 'att', role: 'asker', d: 25 }, { t: 'npcTrust', role: 'asker', d: 25 }, { t: 'rep', d: 3 }],
        next: null,
      },
      k_yalniz: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Haber ulaştı: {asker} tek başına kampa gitmiş; ağır yaralı halde koruluğun kıyısında bulunmuş.',
        effects: [{ t: 'mood', role: 'asker', d: -20 }, { t: 'att', role: 'asker', d: -10 }, { t: 'unrest', d: 3 }],
        next: null,
      },
    },
  },

  // 3) Oyuncunun ünü kıskançlık doğurur: sorgu sahnesi (motor zarı), söylentinin kaynağı, yüzleşme
  {
    id: 'leke',
    minGapDays: 70,
    title: 'Adının Lekesi',
    length: 'orta',
    seed: (w, link) => {
      const reps = CIVIL.filter((sid) => link || nearBonus(w, sid) > 0).map((sid) => ({ sid, v: getReputation(w.economy, sid) })).sort((a, b) => b.v - a.v);
      if (!reps.length) return null;
      // Kıskançlığın kıvılcımı: son 20 günde oyuncu hakkında iyi bir söylenti doğmuş olmalı
      const fresh = (w.economy.rumors ?? []).some((r) => r.origin === reps[0].sid && /^stranger_(good|quest|title|rescue|goblins|beast)$/.test(r.topic) && w.now - r.createdAt < 20 * DAY);
      if (!link && !fresh) return null;
      const top = reps[0];
      const titles = prog(w.c).titles.length;
      const sagasDone = prog(w.c).sagas.filter((s) => s.status === 'bitti').length;
      if (!link && top.v < 20 && titles < 1 && sagasDone < 3) return null;
      const sid = link ? (w.st.cast[link.roles.kiskanc]?.sid ?? top.sid) : top.sid;
      let kiskanc: CastEntry | undefined = link ? w.st.cast[link.roles.kiskanc] : undefined;
      if (!kiskanc) {
        const mems = (w.economy.guild?.parties ?? []).flatMap((p) => (p.members ?? []).map((m) => ({ m, p }))).filter(({ m }) => m.traits.includes('açgözlü') || m.traits.includes('sinirli'));
        const pick = pickBy(mems, `${w.day}:leke`);
        kiskanc = pick
          ? w.st.cast[`lm_${pick.m.id}`] ?? { id: `lm_${pick.m.id}`, name: pick.m.name, sid: 'altinova' as SettlementId, race: pick.m.race, female: pick.m.female, occupation: `${pick.p.name} partisinden maceracı`, attitude: 0, created: false, alive: true, arcs: [] }
          : newPerson(w, sid, `${w.day}:kiskanc`, 'kıskanç bir maceracı');
      }
      if (busyCast(w.st, kiskanc.id)) return null;
      const muhafiz = newPerson(w, sid, `${w.day}:muhafiz`, `${getSettlementName(sid)} muhafızı`);
      return { score: 12 + Math.max(0, top.v) / 4 + titles * 3 + nearBonus(w, sid), sid, roles: { kiskanc, muhafiz }, facts: {}, why: `ün ${top.v} (${getSettlementName(top.sid)}), ${titles} unvan` };
    },
    start: 'l1',
    beats: {
      l1: {
        act: 'giris',
        kind: 'sahne',
        text: '{yer} muhafızlarından {muhafiz} seni durdurup sorguya çekiyor: biri senin geceleri ambarların çevresinde dolaştığını söylemiş.',
        lines: [['muhafiz', ['Adını duyduk yabancı. Ama dün gece ambarın orada senin tarifine uyan biri görülmüş. Neredeydin?', 'Biraz konuşalım. Ambarların orada geceleri dolaşan uzun boylu bir yabancıdan söz ediyorlar. Sen değilsin, değil mi?', 'Sana karşı bir şeyim yok, ama bir şikâyet geldi. Dün gece nerede olduğunu anlat, sonra yoluna gidersin.']]],
        hint: 'Söylentiyi çıkaran kıskanç biri ({kiskanc}). Bulunursa ifşa, affetme ya da gözdağı yolları var. Oyuncu bunu henüz bilmiyor.',
        check: { skill: 'ikna', ability: 'karizma', dc: 13, label: 'Sorguda kendini savunmak', ok: 'l2', fail: 'l2', okEffects: [{ t: 'att', role: 'muhafiz', d: 10 }], failEffects: [{ t: 'rep', d: -3 }, { t: 'att', role: 'muhafiz', d: -10 }] },
      },
      l2: {
        act: 'gelisme',
        kind: 'gorev',
        offer: true,
        title: 'Söylentinin kaynağı',
        text: 'Adını lekeleyen söylentinin kimden çıktığını bul.',
        paths: [
          { id: 'sokak', label: 'söylentiyi geriye doğru izlemek', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'her yer', hours: 3 },
          { id: 'ikna', label: 'handa dilleri çözmek', skill: 'ikna', ability: 'karizma', dc: 14, where: 'burada', hours: 2 },
          { id: 'gizlilik', label: 'ambarı gece gözetlemek', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'burada', hours: 3 },
        ],
        need: 2,
        days: 10,
        onOk: 'l3',
        onFail: 'l_ihmal',
      },
      l3: {
        act: 'doruk',
        kind: 'gorev',
        title: '{kiskanc} ile yüzleşme',
        text: 'Söylentiyi {kiskanc} yaymış: senin aldığın ünü kendine yakıştırıyor.',
        paths: [
          { id: 'ikna', label: 'tanıklar önünde konuşturmak', skill: 'ikna', ability: 'karizma', dc: 14, where: 'her yer', hours: 1 },
          { id: 'gozdagi', label: 'köşeye sıkıştırmak', skill: 'gozdagi', ability: 'karizma', dc: 14, where: 'her yer', hours: 1 },
          fightPath(12),
        ],
        need: 1,
        days: 6,
        foe: () => ({ kind: 'kisi', label: '{kiskanc} ve kiralık bir arkadaşı bıçaklarını çekti', foes: [thug('{kiskanc}', 13), thug('kiralık kabadayı')] }),
        choice: {
          prompt: '{kiskanc} suçunu kabul etti; ne yapacaksın?',
          options: [
            { id: 'ifsa', label: 'herkesin önünde ifşa etmek', deeds: ['soz_tutmak'] },
            { id: 'affet', label: 'affetmek', deeds: ['merhamet'] },
            { id: 'korkut', label: 'bir daha ağzını açmaması için korkutmak', deeds: ['zorbalik'] },
          ],
        },
        byChoice: { ifsa: 'l_ifsa', affet: 'l_affet', korkut: 'l_korkut' },
        onFail: 'l_ihmal',
      },
      l_ifsa: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{kiskanc} herkesin önünde rezil oldu; {yer} halkı adını yeniden temiz anıyor.',
        lines: [['kiskanc', 'Bunu sana ödeteceğim.']],
        effects: [{ t: 'rep', d: 5 }, { t: 'enemy', role: 'kiskanc' }, { t: 'rumor', good: true, what: 'adını lekeleyen yalancıyı ortaya çıkarmış' }, { t: 'link', tpl: 'hesaplasma', roles: { dusman: 'kiskanc' }, days: 30 }],
        next: null,
      },
      l_affet: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{kiskanc} başını önüne eğdi; söylentiyi kendi ağzıyla geri aldı.',
        lines: [['kiskanc', 'Bunu hak etmedim … Bir gün bu iyiliğini ödeyeceğim.']],
        effects: [{ t: 'att', role: 'kiskanc', d: 50 }, { t: 'rep', d: 2 }],
        next: null,
      },
      l_korkut: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{kiskanc} kekeleyerek her şeyi geri aldı; ama gözlerinde kin var.',
        effects: [{ t: 'rep', d: 3 }, { t: 'att', role: 'kiskanc', d: -40 }],
        next: null,
      },
      l_ihmal: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Haber ulaştı: söylenti büyüdü; {yer} pazarında arkandan fısıldaşıyorlar.',
        effects: [{ t: 'rep', d: -6 }, { t: 'rumor', good: false, what: 'geceleri ambarlara giriyormuş' }],
        next: null,
      },
    },
  },

  // 4) Lonca görevinin içinden doğan bir rica: yaralı ya da borçlu bir lonca üyesi
  {
    id: 'lonca_ricasi',
    minGapDays: 45,
    title: 'Loncadan Bir Rica',
    length: 'orta',
    seed: (w) => {
      if (!w.economy.guild?.playerReserveRank) return null;
      const mems = (w.economy.guild.parties ?? []).flatMap((p) => (p.members ?? []).map((m) => ({ m, p }))).filter(({ m }) => m.status !== 'sağlam' || m.savingsCopper < 200);
      const pick = [...mems].sort((a, b) => (b.m.status === 'ağır yaralı' ? 1 : 0) - (a.m.status === 'ağır yaralı' ? 1 : 0) || hash(`${w.day}:${a.m.id}`) - hash(`${w.day}:${b.m.id}`))[0];
      if (!pick) return null;
      const sid = 'altinova' as SettlementId;
      const id = `lm_${pick.m.id}`;
      if (busyCast(w.st, id)) return null;
      const uye: CastEntry = w.st.cast[id] ?? { id, name: pick.m.name, sid, race: pick.m.race, female: pick.m.female, occupation: `${pick.p.name} partisinden ${pick.m.role}`, attitude: 0, created: false, alive: true, arcs: [] };
      const tefeci = newPerson(w, sid, `${w.day}:tefeci`, 'tefeci', { race: 'insan' });
      return { score: 24 + (pick.m.status === 'ağır yaralı' ? 15 : pick.m.status === 'yaralı' ? 8 : 0) + nearBonus(w, sid), sid, roles: { uye, tefeci }, facts: { parti: pick.p.name, yara: pick.m.status }, why: `${pick.m.name} (${pick.m.status}, kese ${Math.round(pick.m.savingsCopper / 10)} gümüş)` };
    },
    start: 'r1',
    beats: {
      r1: {
        act: 'giris',
        kind: 'sahne',
        text: '{uye} ({parti} partisinden) handa yanına oturuyor; sesi alçak, gözü kapıda.',
        lines: [['uye', ['Partidekiler bilmesin. İşler kötü gidince {tefeci} adlı tefeciden borç aldım; süre doluyor ve adamları kapımda bekliyor.', 'Bunu kimseye söylemedim. Son seferden yaralı dönünce ilaç parası için {tefeci} denen tefeciye borçlandım; faiz her hafta katlanıyor.', 'Utanıyorum ama başka kime gideyim? {tefeci} senedimi elinde tutuyor; ödeyemezsem adamlarını partiye kadar yollayacak.', 'Bir zar gecesi, bir aptallık… {tefeci} adlı tefeciye borcum var. Partidekiler duyarsa beni kapı dışarı ederler.']]],
        hint: 'Tefeci kiralık adamlar tutar. Borç ödenebilir, tefeci korkutulabilir ya da kirli işleri bulunup muhafızlara ihbar edilebilir; ihbar düşman yaratır.',
        next: 'r2',
      },
      r2: {
        act: 'doruk',
        kind: 'gorev',
        offer: true,
        title: '{uye} için tefeci meselesi',
        text: '{tefeci} alacağını istiyor; {uye} ödeyemiyor.',
        paths: [
          { id: 'ikna', label: '{tefeci} ile pazarlık etmek', skill: 'pazarlik', ability: 'karizma', dc: 14, where: 'burada', hours: 2 },
          { id: 'sokak', label: 'tefecinin kirli işlerini ortaya çıkarmak', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'burada', hours: 3 },
          { id: 'gozdagi', label: 'adamlarına gözdağı vermek', skill: 'gozdagi', ability: 'karizma', dc: 14, where: 'burada', hours: 1 },
          fightPath(12),
        ],
        need: 2,
        days: 8,
        reward: 40,
        foe: () => ({ kind: 'kisi', label: '{tefeci} adına gelen iki kabadayı', foes: [thug('kabadayı 1'), thug('kabadayı 2')] }),
        choice: {
          prompt: '{tefeci} karşında; senet elinde.',
          options: [
            { id: 'ode', label: 'borcu kendi kesenden ödemek (15 gümüş)', deeds: ['comertlik'] },
            { id: 'ihbar', label: 'muhafızlara ihbar etmek', deeds: ['soz_tutmak'] },
            { id: 'korkut', label: 'senedi yırtıp tefeciyi korkutmak', deeds: ['zorbalik'] },
          ],
        },
        byChoice: { ode: 'r_ode', ihbar: 'r_ihbar', korkut: 'r_korkut' },
        onFail: 'r_ihmal',
      },
      r_ode: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Borç kapandı. {uye} gözleri dolarak elini sıktı.',
        lines: [['uye', ['Bunu loncada herkes duymayacak ama ben unutmayacağım. Bir gün sırtını kollayan ben olacağım.', 'Ne diyeceğimi bilmiyorum. Borcum artık sana; ama sen faiz istemezsin, değil mi?', 'Bir sonraki işte payımın yarısı senin. Hayır deme, bunu yapmam gerek.']]],
        effects: [{ t: 'money', d: -150 }, { t: 'att', role: 'uye', d: 45 }, { t: 'faction', f: 'tuccarlar', d: 2 }],
        next: null,
      },
      r_ihbar: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Muhafızlar {tefeci:in} kapısına dayandı; senetler yakıldı. {tefeci} ise kaçmadan önce adını sordu.',
        lines: [['tefeci', ['Adını öğrendim. İyi uyu.', 'Senet yandı, alacak yanmadı. Bunu sen ödeyeceksin.', 'Muhafızlar gider, ben kalırım. Görüşürüz yabancı.']]],
        effects: [{ t: 'rep', d: 4 }, { t: 'att', role: 'uye', d: 35 }, { t: 'enemy', role: 'tefeci' }, { t: 'faction', f: 'karaborsa', d: -6 }, { t: 'link', tpl: 'hesaplasma', roles: { dusman: 'tefeci' }, days: 25 }],
        next: null,
      },
      r_korkut: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{tefeci} senedi yırtılırken sesini çıkarmadı; ama karaborsada adın konuşuluyor.',
        effects: [{ t: 'att', role: 'uye', d: 30 }, { t: 'att', role: 'tefeci', d: -45 }, { t: 'faction', f: 'karaborsa', d: -5 }],
        next: null,
      },
      r_ihmal: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Haber ulaştı: {tefeci:in} adamları {uye:i} sıkıştırmış; {uye} borcunu ödemek için ekipmanını satmak zorunda kaldı.',
        effects: [{ t: 'att', role: 'uye', d: -20 }],
        next: null,
      },
    },
  },

  // 5) Kısa yay: yolda şanslı bir karşılaşma; günler sonra küçük bir rica, karşılık verilirse yeni bir yoldaş
  {
    id: 'sansli',
    minGapDays: 50,
    title: 'Yolcu Ruhunun Armağanı',
    length: 'kisa',
    seed: (w) => {
      const c = w.c;
      const poor = c.money < 60;
      const hurt = c.hp < (c.maxHp ?? 20) * 0.6;
      const road = !w.k.currentSettlement;
      if (!poor && !hurt && !(road && hash(`${w.day}:yol`) < 0.3)) return null;
      const sid = playerSid(w);
      const kinds = [
        { occ: 'emekli bir izci', gift: 'lesson:iz' },
        { occ: 'gezgin bir otacı', gift: 'lesson:otlar' },
        { occ: 'yaşlı bir ozan', gift: 'money' },
      ];
      const kind = pickBy(kinds, `${w.day}:yolcu`)!;
      const yolcu = newPerson(w, sid, `${w.day}:yolcu`, kind.occ, { race: 'insan' });
      const dests = CIVIL.filter((x) => x !== sid && x !== 'yesilkoru');
      return { score: 14 + (poor ? 14 : 0) + (hurt ? 10 : 0) + (road ? 10 : 0), sid, roles: { yolcu }, facts: { hediye: kind.gift, hedefyer: getSettlementName(pickBy(dests, `${w.day}:hedef`)!), hedefsid: pickBy(dests, `${w.day}:hedef`)! }, why: `${poor ? 'kese boş, ' : ''}${hurt ? 'yaralı, ' : ''}${road ? 'yolda' : 'yerleşimde'}` };
    },
    start: 'y1',
    beats: {
      y1: {
        act: 'giris',
        kind: 'sahne',
        where: 'yol',
        waitDays: 8,
        text: 'Yol kenarında küçük bir ateşin başında {yolcu} oturuyor; sana yer açıp bir tas sıcak çorba uzatıyor.',
        lines: [['yolcu', ['Otur yolcu. Yolcu ruhu bu akşam ikimizi buluşturdu. Karnın doysun, sonra konuşuruz.', 'Yorgun görünüyorsun. Çorba az ama ikimize yeter; Yolcu ateşinden geçeni geri çevirmeyiz.', 'Gel, ısın biraz. Bu yollarda yalnız yürüyen birine bir tas çorba borçtur.', 'Ateşime hoş geldin. Benim de bir zamanlar kimsem yoktu; biri bana da böyle yer açmıştı.']]],
        hint: 'İyi niyetli biri; günler sonra küçük bir iyilik isteyebilir. Karşılık verilirse yol arkadaşı olur.',
        effects: (x) => [
          { t: 'feed' },
          { t: 'att', role: 'yolcu', d: 15 },
          { t: 'xp', n: 20 },
          String(x.arc.facts.hediye).startsWith('lesson:') ? { t: 'lesson', skill: String(x.arc.facts.hediye).slice(7) as SkillId } : { t: 'money', d: 40 },
        ],
        next: 'y2',
      },
      y2: {
        act: 'gelisme',
        kind: 'gorev',
        offer: true,
        delayDays: 3,
        title: '{yolcu} adlı yolcunun emaneti',
        text: '{yolcu} bir ulakla sana kısa bir not yolladı: {hedefyer} yerleşimindeki yeğenine küçük bir emanet ulaştırmanı rica ediyor.',
        paths: [{ id: 'teslim', label: 'emaneti sahibine vermek', skill: 'yon', ability: 'sezgi', dc: 8, where: 'baska', hours: 1 }],
        dest: 'hedefsid',
        need: 1,
        days: 15,
        reward: 50,
        onOk: 'y_dost',
        onFail: 'y_kirgin',
      },
      y_dost: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Emanet {hedefyer} yerleşimindeki yeğene ulaştı. {yolcu} sana minnettar; bir dahaki yolculukta seninle yürümek istediğini söyletmiş.',
        lines: [['yolcu', ['Sözünü tutan birine yol arkadaşı olmak, ateş başında yalnız oturmaktan iyidir.', 'Yeğenim emaneti aldı, sana selam yolladı. Yolun açık olsun; istersen bir dahaki yolu birlikte yürürüz.', 'Bir tas çorbaya bu kadar emek… Yolcu ruhu yanılmamış.']]],
        effects: [{ t: 'att', role: 'yolcu', d: 30 }, { t: 'companion', role: 'yolcu', look: 'Yıpranmış bir yol pelerini, güler gözler, sırtında küçük bir heybe.', traits: ['iyi kalpli', 'konuşkan', 'sabırlı'], goal: 'Ölmeden önce kıtanın her yolunu bir kez daha yürümek.' }],
        next: null,
      },
      y_kirgin: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{yolcu} ulakla yolladığı ricaya karşılık alamadı; {hedefyer} yerleşimindeki yeğenine gidecek emanet yerine ulaşmadı. {yolcu} sana biraz kırgın.',
        effects: [{ t: 'att', role: 'yolcu', d: -10 }],
        next: null,
      },
    },
  },

  // 6) Kıtlık ve huzursuzlukta buğday saklayan tüccar: ifşa, yönetim ya da rüşvet
  {
    id: 'vurguncu',
    minGapDays: 40,
    title: 'Ambarın Sırrı',
    length: 'uzun',
    seed: (w) => {
      let best: Seed | null = null;
      for (const sid of CIVIL) {
        const st = w.economy.settlements[sid];
        // Yeşilkoru'da yiyecek Ortak Ambar'dan paylaşılır: vurgunculuk oraya uymaz
        if (!st || sid === 'yesilkoru' || nearBonus(w, sid) <= 0) continue;
        const unrest = st.unrest ?? 0;
        const crisis = (st.crises ?? []).some((c) => c.kind === 'black_market' || c.kind === 'riot' || c.kind === 'crime_wave');
        const price = st.priceIndex?.tahil ?? 1;
        if (unrest < 35 && !crisis && price < 1.4) continue;
        const ps = locals(w, sid);
        const trader = ps.filter((p) => p.disposition !== 'iyi' && /tüccar|değirmen|ambar|kervan|pazar|tefeci/i.test(occupationOf(p))).sort((a, b) => hash(`${w.day}:${a.id}`) - hash(`${w.day}:${b.id}`))[0];
        const poor = ps.filter((p) => p.id !== trader?.id && (w.economy.npcs?.[p.id]?.wealth ?? 50) < 45).sort((a, b) => hash(`${w.day}:p${a.id}`) - hash(`${w.day}:p${b.id}`))[0];
        if (!poor) continue;
        const vurguncu = trader ? fromProfile(w.st, trader) : newPerson(w, sid, `${w.day}:vurguncu`, 'zahire tüccarı', { race: 'insan' });
        const score = 24 + unrest / 2 + (crisis ? 15 : 0) + (price - 1) * 20 + nearBonus(w, sid);
        if (!best || score > best.score) best = { score, sid, roles: { vurguncu, sikayetci: fromProfile(w.st, poor) }, facts: { hukumdar: rulerAddress(sid, w.economy as never) }, why: `${getSettlementName(sid)} huzursuzluk ${Math.round(unrest)}, tahıl ×${price.toFixed(2)}${crisis ? ', kriz' : ''}` };
      }
      return best;
    },
    start: 'v1',
    beats: {
      v1: {
        act: 'giris',
        kind: 'sahne',
        text: '{sikayetci} pazarın kıyısında sana yaklaşıyor: ekmek her gün pahalanıyor, ama {vurguncu} ambarından gece yarısı arabalar çıkıyor.',
        lines: [['sikayetci', 'Çocuklar aç. Ben gördüm, kimse inanmıyor. {vurguncu} buğdayı saklıyor; fiyat tavan yapınca satacak.']],
        hint: 'Kanıt bulunursa vurguncu halka ifşa edilebilir ya da yönetime götürülebilir; vurguncu da susman için rüşvet teklif eder.',
        next: 'v2',
      },
      v2: {
        act: 'gelisme',
        kind: 'gorev',
        offer: true,
        title: '{vurguncu} ambarının sırrı',
        text: 'Saklanan buğdayın yerini bul.',
        paths: [
          { id: 'gizlilik', label: 'ambarı gece gözetlemek', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'burada', hours: 3 },
          { id: 'sokak', label: 'arabacıları konuşturmak', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'burada', hours: 3 },
          { id: 'iz', label: 'araba izlerini gizli depoya kadar sürmek', skill: 'iz', ability: 'sezgi', dc: 13, where: 'disari', hours: 3 },
        ],
        need: 2,
        days: 10,
        onOk: 'v3',
        onFail: 'v_ihmal',
      },
      v3: {
        act: 'doruk',
        kind: 'gorev',
        title: 'Saklı buğday',
        text: 'Gizli depo bulundu; {vurguncu} seni kapıda karşılıyor ve bir kese uzatıyor.',
        paths: [{ id: 'ikna', label: '{vurguncu} ile yüzleşmek', skill: 'ikna', ability: 'karizma', dc: 12, where: 'burada', hours: 1 }],
        need: 1,
        days: 5,
        choice: {
          prompt: '{vurguncu} keseyi uzatıyor: "Bunu unut, ikimiz de kazanalım."',
          options: [
            { id: 'ifsa', label: 'depoyu halka açmak', deeds: ['yardim'] },
            { id: 'yonetim', label: '{hukumdar} önüne götürmek', deeds: ['soz_tutmak'] },
            { id: 'rusvet', label: 'keseyi alıp susmak', deeds: ['acgozluluk'] },
          ],
        },
        byChoice: { ifsa: 'v_ifsa', yonetim: 'v_yonetim', rusvet: 'v_rusvet' },
        onFail: 'v_ihmal',
      },
      v_ifsa: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Halk depoyu açtı; buğday pazarda adil fiyata satıldı. {vurguncu} kentin dilinde.',
        lines: [['sikayetci', 'Bu akşam her evde ekmek var. Senin sayende.'], ['vurguncu', 'Bunun hesabını soracağım.']],
        effects: [{ t: 'unrest', d: -15 }, { t: 'stock', good: 'tahil', d: 120 }, { t: 'rep', d: 6 }, { t: 'att', role: 'sikayetci', d: 35 }, { t: 'npcTrust', role: 'sikayetci', d: 25 }, { t: 'enemy', role: 'vurguncu' }, { t: 'mood', role: 'sikayetci', d: 20 }, { t: 'link', tpl: 'hesaplasma', roles: { dusman: 'vurguncu' }, days: 30 }],
        next: null,
      },
      v_yonetim: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{hukumdar} buğdaya el koydu; {vurguncu} ağır bir ceza ödedi.',
        effects: [{ t: 'unrest', d: -8 }, { t: 'stock', good: 'tahil', d: 80 }, { t: 'rep', d: 4 }, { t: 'faction', f: 'soylular', d: 5 }, { t: 'att', role: 'vurguncu', d: -30 }, { t: 'att', role: 'sikayetci', d: 20 }],
        next: null,
      },
      v_rusvet: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Kese ağır. Buğday saklı kaldı; {sikayetci} seni ambarın önünde {vurguncu} ile görmüş.',
        lines: [['sikayetci', 'Demek sen de onlardansın.']],
        effects: [{ t: 'money', d: 200 }, { t: 'unrest', d: 8 }, { t: 'att', role: 'sikayetci', d: -50 }, { t: 'att', role: 'vurguncu', d: 20 }, { t: 'faction', f: 'karaborsa', d: 5 }, { t: 'link', tpl: 'leke', roles: { kiskanc: 'sikayetci' }, days: 20 }],
        next: null,
      },
      v_ihmal: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Haber ulaştı: {yer} halkı ambarların önünde toplandı; öfke taştı.',
        effects: [{ t: 'unrest', d: 10 }, { t: 'mood', role: 'sikayetci', d: -15 }, { t: 'att', role: 'sikayetci', d: -10 }],
        next: null,
      },
    },
  },

  // 7) Elfler yabancıyı sınar: sözünü tutmak ile vicdan arasında bir seçim
  {
    id: 'orman_sinavi',
    minGapDays: 60,
    title: 'Kökün Sınavı',
    length: 'uzun',
    seed: (w) => {
      const sid = 'yesilkoru' as SettlementId;
      const rep = getReputation(w.economy, sid);
      if (rep < -25 || rep > 45) return null;
      const near = nearBonus(w, sid);
      if (near <= 0) return null;
      const elves = locals(w, sid).filter((p) => p.race === 'elf');
      const g = elves.find((p) => /gözcü|devriye|okçu|bekçi/i.test(occupationOf(p))) ?? pickBy(elves, `${w.day}:gozcu`);
      if (!g) return null;
      const kacak = newPerson(w, 'altinova' as SettlementId, `${w.day}:baltaci`, 'kaçak oduncu', { race: 'insan', female: false });
      return { score: 22 + near + (rep < 15 ? 8 : 0), sid, roles: { gozcu: fromProfile(w.st, g), kacak }, facts: {}, why: `Yeşilkoru ünü ${rep}` };
    },
    start: 'o1',
    beats: {
      o1: {
        act: 'giris',
        kind: 'sahne',
        text: '{gozcu} seni uzun uzun süzüyor ve "Kök, yabancının sözüne değil işine bakar" diyerek bir sınav öneriyor.',
        lines: [['gozcu', 'Sınır ağaçlarında kesik kütükler bulduk. Biri ormanımızı gizlice kesiyor. Onu bulursan sözün burada biraz ağırlık kazanır.']],
        hint: 'Ağacı kesen, kışı çıkarmaya çalışan aç bir insan. Elflere teslim etmek sözü tutmaktır; kaçırmak vicdandır; ikisini buluşturmak zor ama mümkün.',
        next: 'o2',
      },
      o2: {
        act: 'gelisme',
        kind: 'gorev',
        offer: true,
        title: 'Sınırdaki kesik kütükler',
        text: 'Ormanı gizlice kesen kişiyi bul.',
        paths: [
          { id: 'iz', label: 'balta izlerini sürmek', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 4 },
          { id: 'hayvan', label: 'kuşların ürktüğü yönü okumak', skill: 'hayvan', ability: 'sezgi', dc: 14, where: 'disari', hours: 3 },
          { id: 'gizlilik', label: 'kütüklerin yanında pusu kurmak', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'disari', hours: 4 },
        ],
        need: 2,
        days: 12,
        onOk: 'o3',
        onFail: 'o_ihmal',
      },
      o3: {
        act: 'doruk',
        kind: 'gorev',
        title: 'Baltalı adam',
        text: 'Baltalı adam {kacak}; Altınova tarafından kaçmış, kışı çıkarmak için odun satıyor.',
        paths: [{ id: 'ikna', label: '{kacak} ile konuşmak', skill: 'ikna', ability: 'karizma', dc: 11, where: 'disari', hours: 1 }],
        need: 1,
        days: 4,
        choice: {
          prompt: '{kacak} baltasını yere bırakmış, yalvarıyor.',
          options: [
            { id: 'elflere', label: 'elflere götürmek', deeds: ['soz_tutmak'] },
            { id: 'kacir', label: 'uyarıp kaçmasına izin vermek', deeds: ['merhamet'] },
            { id: 'birlikte', label: 'onunla birlikte elflerin önüne çıkıp iş istemek', deeds: ['yardim', 'cesaret'] },
          ],
        },
        byChoice: { elflere: 'o_elf', kacir: 'o_kacir', birlikte: 'o_birlikte' },
        onFail: 'o_ihmal',
      },
      o_elf: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{gozcu} başını hafifçe eğiyor: sözünü tutan bir yabancı. {kacak} ise götürülürken sana bakmadı bile.',
        lines: [['gozcu', 'Kök bunu hatırlayacak.']],
        effects: [{ t: 'rep', d: 8 }, { t: 'faction', f: 'elfler', d: 8 }, { t: 'att', role: 'gozcu', d: 30 }, { t: 'att', role: 'kacak', d: -55 }, { t: 'enemy', role: 'kacak' }],
        next: null,
      },
      o_kacir: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{kacak} gözyaşlarıyla teşekkür edip karanlığa karıştı. {gozcu} ise eli boş döndüğünü fark etti.',
        lines: [['kacak', 'Bir gün Altınova hanında beni bul. Borcumu ödemenin bir yolunu bulurum.'], ['gozcu', 'Demek yabancının sözü buymuş.']],
        effects: [{ t: 'rep', d: -4 }, { t: 'faction', f: 'elfler', d: -5 }, { t: 'att', role: 'gozcu', d: -15 }, { t: 'att', role: 'kacak', d: 45 }, { t: 'companion', role: 'kacak', look: 'Kalın kollu, sakallı, yırtık bir yün gömlek; ellerinde nasır.', traits: ['çalışkan', 'utangaç', 'sadık'], goal: 'Kendine dürüst bir iş ve sıcak bir ocak bulmak.', fighter: true }],
        next: null,
      },
      o_birlikte: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{gozcu} uzun süre düşündü; sonra {kacak} için Ortak Ambar\'da bir iş buldu.',
        lines: [['gozcu', 'Sen hem sözünü tuttun hem de birini kurtardın. Bunu nadir görürüz.']],
        effects: [{ t: 'rep', d: 5 }, { t: 'faction', f: 'elfler', d: 4 }, { t: 'att', role: 'gozcu', d: 25 }, { t: 'att', role: 'kacak', d: 35 }],
        next: null,
      },
      o_ihmal: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Haber ulaştı: elfler arasında "sınavı yarım bırakan yabancı" diye anılıyorsun.',
        effects: [{ t: 'rep', d: -4 }, { t: 'att', role: 'gozcu', d: -10 }],
        next: null,
      },
    },
  },

  // 8) Yalnızca bağlantıyla: eski bir düşman geri döner
  {
    id: 'hesaplasma',
    minGapDays: 20,
    title: 'Hesaplaşma',
    length: 'orta',
    linkOnly: true,
    seed: (w, link) => {
      const enemies = link ? [w.st.cast[link.roles.dusman]].filter(Boolean) : Object.values(w.st.cast).filter((x) => x.attitude <= -50);
      // İyi yürekli biri kin tutsa da bıçaklı pusu kurmaz: hesaplaşma yalnızca iyi olmayanlardan doğar
      const goodHearted = (x: CastEntry) => !x.created && getNpcProfiles().find((p) => p.id === x.id)?.disposition === 'iyi';
      const d = enemies.filter((x) => x.alive && !x.away && !busyCast(w.st, x.id) && restedCast(w, x.id) && !goodHearted(x))[0];
      if (!d) return null;
      const yardakci = newPerson(w, d.sid, `${w.day}:yardakci`, 'kiralık kabadayı', { female: false, race: 'insan' });
      return { score: 30 + Math.min(20, -d.attitude / 3), sid: d.sid, roles: { dusman: d, yardakci }, facts: {}, why: `${d.name} oyuncuya düşman (${d.attitude})` };
    },
    start: 'x1',
    beats: {
      x1: {
        act: 'giris',
        kind: 'sahne',
        where: 'her yer',
        waitDays: 20,
        text: 'Kemerine iliştirilmiş, isimsiz bir not buluyorsun: "Hesabımız kapanmadı." Yazının üslubundan {dusman} olduğu belli.',
        hint: '{dusman} yanına {yardakci} adlı birini almış, pusu kuracak. Önceden sezilebilir, konuşarak çözülebilir ya da dövüşülür. Sonunda bağışlamak, muhafıza teslim etmek ya da bitirmek var.',
        next: 'x2',
      },
      x2: {
        act: 'doruk',
        kind: 'gorev',
        where: 'her yer',
        title: '{dusman} ile hesaplaşma',
        text: '{dusman} seni bir yerlerde bekliyor.',
        paths: [
          { id: 'iz', label: 'pusuyu önceden sezmek', skill: 'iz', ability: 'sezgi', dc: 14, where: 'her yer', hours: 2 },
          { id: 'ikna', label: 'aracı bulup konuşmaya çağırmak', skill: 'ikna', ability: 'karizma', dc: 15, where: 'her yer', hours: 2 },
          fightPath(13),
        ],
        need: 2,
        days: 12,
        foe: () => ({ kind: 'kisi', label: '{dusman} ve {yardakci} yolunu kesti', foes: [thug('{dusman}', 14), thug('{yardakci}')] }),
        choice: {
          prompt: '{dusman} yere düşmüş, nefes nefese.',
          options: [
            { id: 'bagisla', label: 'bağışlamak', deeds: ['merhamet'] },
            { id: 'muhafiz', label: 'muhafızlara teslim etmek', deeds: ['soz_tutmak'] },
            { id: 'bitir', label: 'işini bitirmek', deeds: ['acimasizlik'] },
          ],
        },
        byChoice: { bagisla: 'x_bagisla', muhafiz: 'x_muhafiz', bitir: 'x_bitir' },
        onFail: 'x_pusu',
      },
      x_bagisla: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{dusman} şaşkınlıkla kalktı; kin, utançla yer değiştirdi.',
        lines: [['dusman', 'Neden? … Bunu anlamayacağım ama unutmayacağım da.']],
        effects: [{ t: 'att', role: 'dusman', d: 45 }, { t: 'rep', d: 2 }],
        next: null,
      },
      x_muhafiz: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{dusman} zincire vuruldu; zindanda uzun bir kış onu bekliyor.',
        effects: [{ t: 'rep', d: 4 }, { t: 'away', role: 'dusman', why: 'zindanda' }],
        next: null,
      },
      x_bitir: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{dusman} bir daha kalkmadı. Hesap kapandı, ama içinde bir ağırlık kaldı.',
        effects: [{ t: 'kill', role: 'dusman' }, { t: 'rep', d: -2 }, { t: 'rumor', good: false, what: 'eski bir düşmanını öldürmüş' }, { t: 'link', tpl: 'kan_bedeli', roles: { olu: 'dusman' }, days: 25 }],
        next: null,
      },
      x_pusu: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{dusman:in} adamları seni hazırlıksız yakaladı; kesen hafifledi ve bir bıçak yarası aldın. {dusman} karanlıkta gülerek kayboldu.',
        effects: [{ t: 'money', d: -60 }, { t: 'hurt', n: 5 }, { t: 'link', tpl: 'hesaplasma', roles: { dusman: 'dusman' }, days: 40 }],
        next: null,
      },
    },
  },

  // 9) Yalnızca bağlantıyla: eski bir dost haber yollar
  {
    id: 'dost_cagrisi',
    minGapDays: 45,
    title: 'Eski Bir Dostun Haberi',
    length: 'kisa',
    linkOnly: true,
    seed: (w, link) => {
      const friends = link ? [w.st.cast[link.roles.dost]].filter(Boolean) : Object.values(w.st.cast).filter((x) => x.attitude >= 45);
      const d = friends.filter((x) => x.alive && !x.away && !busyCast(w.st, x.id) && restedCast(w, x.id)).sort((a, b) => b.attitude - a.attitude)[0];
      if (!d) return null;
      const dests = CIVIL.filter((x) => x !== d.sid && x !== 'yesilkoru');
      const dest = pickBy(dests, `${w.day}:dost`)!;
      return { score: 20 + d.attitude / 4, sid: d.sid, roles: { dost: d }, facts: { hedefyer: getSettlementName(dest), hedefsid: dest }, why: `${d.name} oyuncuya dost (${d.attitude})` };
    },
    start: 'd1',
    beats: {
      d1: {
        act: 'giris',
        kind: 'sahne',
        where: 'her yer',
        waitDays: 20,
        text: '{dost} bir ulakla sana küçük bir kese ve bir not yolladı.',
        lines: [['dost', ['{yer} kapısı sana hep açık. Bir de ricam var; vaktin olursa {hedefyer} yerleşimine uğrar mısın?', 'Seni sık sık anıyorum. Kesedekiler yol harcın olsun; yalnız bir ricam var: {hedefyer} tarafına yolun düşerse benim için bir haber sorar mısın?', 'Uzun zaman oldu. Burada işler yolunda, ama {hedefyer} yerleşiminden bir haber bekliyorum ve güvendiğim tek kişi sensin.']]],
        hint: 'Dostluk karşılık bekler; rica yerine getirilirse {dost} yol arkadaşı olmaya hazırdır.',
        effects: [{ t: 'money', d: 40 }, { t: 'att', role: 'dost', d: 5 }],
        next: 'd2',
      },
      d2: {
        act: 'gelisme',
        kind: 'gorev',
        offer: true,
        title: '{dost} için küçük bir iyilik',
        text: '{dost} için {hedefyer} yerleşiminde bir haber almak.',
        paths: [{ id: 'sor', label: 'haberi sorup öğrenmek', skill: 'sokak', ability: 'sezgi', dc: 10, where: 'baska', hours: 2 }],
        dest: 'hedefsid',
        need: 1,
        days: 15,
        reward: 60,
        onOk: 'd_son',
        onFail: 'd_kirgin',
      },
      d_son: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{dost} haberi alınca rahatladı; artık seninle yola çıkmaya hazır olduğunu söylüyor.',
        effects: [{ t: 'att', role: 'dost', d: 15 }, { t: 'npcTrust', role: 'dost', d: 20 }, { t: 'companion', role: 'dost', look: 'Tanıdık bir yüz; seni görünce gülümsüyor.', traits: ['sadık', 'güvenilir'], goal: 'Sana olan borcunu ödemek.' }],
        next: null,
      },
      d_kirgin: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{dost} ricasının unutulduğunu duydu; biraz kırgın.',
        effects: [{ t: 'att', role: 'dost', d: -12 }],
        next: null,
      },
    },
  },
];

// ---------------------------------------------------------------------------
// +18 MOD: yalnızca oyuncu yetişkin modunu açtıysa (adultMode) seçilen şablonlar.
// Daha karanlık temalar: ihanet ve tutku, kan davası, bağımlılık ve suç dünyası, yasak aşk.

const ROMANTIC = new Set(['yatakta_hancer', 'yasak_ask']);

const ADULT_TEMPLATES: ArcTemplate[] = [
  // A1) Handa baştan çıkarıcı bir yabancı: tutku gerçek olabilir ama biri onu göndermiştir
  {
    id: 'yatakta_hancer',
    title: 'Yatakta Hançer',
    length: 'orta',
    adult: true,
    minGapDays: 70,
    seed: (w) => {
      const sid = w.k.currentSettlement && CIVIL.includes(w.k.currentSettlement) && w.k.currentSettlement !== 'yesilkoru' ? w.k.currentSettlement : null;
      if (!sid || w.c.money < 150) return null;
      const enemy = Object.values(w.st.cast).find((x) => x.attitude <= -50 && x.alive && !x.away && !busyCast(w.st, x.id));
      const efendi = enemy ?? newPerson(w, sid, `${w.day}:efendi`, 'karaborsanın gölgedeki patronu', { female: false, race: 'insan' });
      const yabanci = newPerson(w, sid, `${w.day}:yabanci`, 'handa takılan çekici bir yabancı', limits().kinds.escinsel ? {} : { female: playerGender(w.c) !== 'kadın' });
      return { score: 22 + (enemy ? 15 : 0) + Math.min(15, w.c.money / 200), sid, roles: { yabanci, efendi }, facts: {}, why: `kese ${Math.round(w.c.money / 10)} gümüş${enemy ? `, düşman ${enemy.name}` : ''}` };
    },
    start: 'a1',
    beats: {
      a1: {
        act: 'giris',
        kind: 'sahne',
        text: '{yabanci} handa gözlerini senden ayırmıyor; sonunda masana bir kadeh bırakıp yanına oturuyor, dizini dizine değdirerek.',
        lines: [['yabanci', 'Bu kasabada bakmaya değer tek yüz seninki. Bu gece yalnız içmek zorunda değilsin, yabancı.']],
        hint: '{yabanci} aslında {efendi} için çalışıyor; tutkusu sahte olmayabilir ama asıl derdi kesen ve sırların. Yakınlaşma olursa iki yetişkin arasında yürüt. Oyuncu kuşkulanmazsa soyulur.',
        next: 'a2',
      },
      a2: {
        act: 'gelisme',
        kind: 'gorev',
        offer: true,
        title: '{yabanci} kimin adamı?',
        text: '{yabanci} fazla tesadüfen karşına çıktı. Kim olduğunu öğren, yoksa bir sabah kesen boş uyanırsın.',
        paths: [
          { id: 'ruh', label: 'gözlerindeki hesabı okumak', skill: 'ruh', ability: 'sezgi', dc: 14, where: 'burada', hours: 2 },
          { id: 'sokak', label: 'handa onu soruşturmak', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'burada', hours: 3 },
          { id: 'gizlilik', label: 'gece onu izlemek', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'burada', hours: 3 },
        ],
        need: 2,
        days: 6,
        onOk: 'a3',
        onFail: 'a_soygun',
      },
      a3: {
        act: 'doruk',
        kind: 'gorev',
        title: '{yabanci} ile yüzleşme',
        text: '{yabanci} karanlık bir arka sokakta {efendi} adamına senin hakkında fısıldarken yakalandı.',
        paths: [{ id: 'ikna', label: 'onu duvara yaslayıp konuşturmak', skill: 'gozdagi', ability: 'karizma', dc: 12, where: 'burada', hours: 1 }],
        need: 1,
        days: 4,
        choice: {
          prompt: '{yabanci} titreyen dudaklarla itiraf ediyor: {efendi} onu kesen ve sırların için göndermiş, ama sana karşı duyduğu şeyin yalan olmadığını söylüyor.',
          options: [
            { id: 'kurtar', label: 'onu efendisinden koparıp yanına almak', deeds: ['merhamet'] },
            { id: 'ihbar', label: 'muhafızlara teslim etmek', deeds: ['soz_tutmak'] },
            { id: 'kullan', label: 'onunla efendisine yalan haber yollamak', deeds: ['yalan'] },
          ],
        },
        byChoice: { kurtar: 'a_kurtar', ihbar: 'a_ihbar', kullan: 'a_kullan' },
        onFail: 'a_soygun',
      },
      a_kurtar: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{yabanci} {efendi} ile bağını kopardı. Gözlerinde ilk kez korkudan başka bir şey var.',
        lines: [['yabanci', 'Bana kimse ikinci bir şans vermemişti. Bunun bedelini ödeyeceğim; nasıl istersen.']],
        effects: [{ t: 'att', role: 'yabanci', d: 55 }, { t: 'att', role: 'efendi', d: -30 }, { t: 'companion', role: 'yabanci', look: 'Koyu kirpikli, keskin bakışlı; yürüyüşünde bilerek ağır bir zarafet var.', traits: ['çekici', 'kurnaz', 'yaralı'], goal: 'Geçmişinden kurtulup kendine ait bir hayat kurmak.' }, { t: 'enemy', role: 'efendi' }],
        next: null,
      },
      a_ihbar: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{yabanci} zincirlenirken sana son bir kez baktı. {efendi} bir adamını kaybetti ve bunu unutmayacak.',
        effects: [{ t: 'rep', d: 4 }, { t: 'away', role: 'yabanci', why: 'zindanda' }, { t: 'enemy', role: 'efendi' }, { t: 'faction', f: 'karaborsa', d: -8 }, { t: 'link', tpl: 'hesaplasma', roles: { dusman: 'efendi' }, days: 30 }],
        next: null,
      },
      a_kullan: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{yabanci} senin fısıldadığın yalanı {efendi:in} kulağına taşıdı; {efendi:in} adamları boş bir depoya baskın yaptı ve rezil oldu.',
        lines: [['yabanci', 'Seninle oynamak tehlikeli. Hoşuma gitti.']],
        effects: [{ t: 'money', d: 120 }, { t: 'faction', f: 'karaborsa', d: 6 }, { t: 'att', role: 'yabanci', d: 25 }, { t: 'att', role: 'efendi', d: -25 }],
        next: null,
      },
      a_soygun: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Uyandığında yatağın yanı soğuk, kesen hafiflemiş. {yabanci} gitmiş; yastığın üstünde yalnızca kokusu kalmış.',
        effects: [{ t: 'money', d: -150 }, { t: 'att', role: 'yabanci', d: -40 }, { t: 'link', tpl: 'hesaplasma', roles: { dusman: 'efendi' }, days: 35 }],
        next: null,
      },
    },
  },

  // A2) Öldürdüğün bir düşmanın kardeşi kan ister
  {
    id: 'kan_bedeli',
    title: 'Kan Bedeli',
    length: 'orta',
    adult: true,
    linkOnly: true,
    minGapDays: 30,
    seed: (w, link) => {
      const olu = link ? w.st.cast[link.roles.olu] : Object.values(w.st.cast).find((x) => !x.alive && !x.created);
      if (!olu || olu.alive) return null;
      const intikamci = newPerson(w, olu.sid, `${olu.id}:kan`, `${genitive(olu.name.split(" ").pop() ?? olu.name)} kardeşi`, { race: olu.race === 'elf' ? 'elf' : olu.race === 'hayvan-soylu' ? 'hayvan-soylu' : 'insan' });
      return { score: 40, sid: olu.sid, roles: { olu, intikamci }, facts: {}, why: `${olu.name} senin elinden öldü` };
    },
    start: 'b1',
    beats: {
      b1: {
        act: 'giris',
        kind: 'sahne',
        where: 'her yer',
        waitDays: 20,
        text: 'Kaldığın yerin kapısına boğazı kesilmiş bir karga çivilenmiş. Altında kanla yazılmış tek bir ad: {olu}. Bunu {intikamci} yapmış; {olu:in} kardeşi.',
        hint: '{intikamci} adamlarıyla gelecek. Kan parası ödenebilir, kavga kanlı biter ya da {intikamci} sakat bırakılır. Şiddeti ayrıntılı ve ağır anlatabilirsin.',
        next: 'b2',
      },
      b2: {
        act: 'doruk',
        kind: 'gorev',
        where: 'her yer',
        title: '{intikamci} kan istiyor',
        text: '{intikamci} ve iki kiralık adamı seni bekliyor.',
        paths: [
          { id: 'ikna', label: 'kan parası teklif edip konuşmak', skill: 'ikna', ability: 'karizma', dc: 16, where: 'her yer', hours: 1 },
          { id: 'iz', label: 'pusuyu önceden bulup ters çevirmek', skill: 'iz', ability: 'sezgi', dc: 14, where: 'her yer', hours: 2 },
          fightPath(14),
        ],
        need: 2,
        days: 10,
        foe: () => ({ kind: 'kisi', label: '{intikamci} ve iki kiralık katil bıçaklarını çekti', foes: [thug('{intikamci}', 15), thug('kiralık katil 1'), thug('kiralık katil 2')] }),
        choice: {
          prompt: '{intikamci} yerde, kanlar içinde; yine de gözlerinde nefret var.',
          options: [
            { id: 'kanparasi', label: 'kan parası ödeyip davayı kapatmak (30 gümüş)', deeds: ['comertlik'] },
            { id: 'oldur', label: 'onu da kardeşinin yanına göndermek', deeds: ['acimasizlik'] },
            { id: 'sakat', label: 'bir daha kılıç tutamayacak hâle getirmek', deeds: ['zorbalik'] },
          ],
        },
        byChoice: { kanparasi: 'b_para', oldur: 'b_oldur', sakat: 'b_sakat' },
        onFail: 'b_yara',
      },
      b_para: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{intikamci} keseyi aldı, yere tükürdü ve gitti. Kan davası kapandı; ama ikiniz de unutmayacaksınız.',
        effects: [{ t: 'money', d: -300 }, { t: 'att', role: 'intikamci', d: 30 }, { t: 'rep', d: 2 }],
        next: null,
      },
      b_oldur: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Bir ailenin iki kardeşi de senin elinden öldü. Adın artık fısıltıyla anılıyor.',
        effects: [{ t: 'kill', role: 'intikamci' }, { t: 'rep', d: -5 }, { t: 'rumor', good: false, what: 'bir aileyi kılıçtan geçirmiş' }, { t: 'faction', f: 'karaborsa', d: 4 }],
        next: null,
      },
      b_sakat: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{intikamci} sağ kolunu bir daha kaldıramayacak. Yaşıyor, ama nefreti de yaşıyor.',
        effects: [{ t: 'att', role: 'intikamci', d: -60 }, { t: 'rep', d: -2 }],
        next: null,
      },
      b_yara: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{intikamci} seni karanlıkta yakaladı; derin bir bıçak yarası ve boşaltılmış bir keseyle kaldın. "Bu daha başlangıç" diye fısıldadı.',
        effects: [{ t: 'hurt', n: 8 }, { t: 'money', d: -100 }, { t: 'link', tpl: 'kan_bedeli', roles: { olu: 'olu' }, days: 40 }],
        next: null,
      },
    },
  },

  // A3) Kara öz bağımlılığı: karaborsa, çaresiz bir sakin ve satıcı
  {
    id: 'kara_oz',
    title: 'Kara Öz',
    length: 'uzun',
    adult: true,
    minGapDays: 60,
    seed: (w) => {
      let best: Seed | null = null;
      for (const sid of CIVIL) {
        const st = w.economy.settlements[sid];
        if (!st || sid === 'yesilkoru' || nearBonus(w, sid) <= 0) continue;
        const dark = (st.crises ?? []).some((c) => c.kind === 'black_market' || c.kind === 'crime_wave');
        const kb = prog(w.c).factions.karaborsa ?? 0;
        if (!dark && kb < 20 && (st.unrest ?? 0) < 40) continue;
        const low = locals(w, sid).filter((p) => p.age >= 20 && (w.economy.npcs?.[p.id]?.mood ?? 50) < 45).sort((a, b) => hash(`${w.day}:oz${a.id}`) - hash(`${w.day}:oz${b.id}`))[0];
        if (!low) continue;
        const satici = newPerson(w, sid, `${w.day}:satici`, 'kara öz satıcısı', { race: 'insan' });
        const score = 24 + (dark ? 15 : 0) + nearBonus(w, sid);
        if (!best || score > best.score) best = { score, sid, roles: { bagimli: fromProfile(w.st, low), satici }, facts: {}, why: `${getSettlementName(sid)}${dark ? ' karaborsa/suç dalgası' : ' huzursuz'}, keyfi kaçmış bir sakin` };
      }
      return best;
    },
    start: 'z1',
    beats: {
      z1: {
        act: 'giris',
        kind: 'sahne',
        text: '{bagimli} titreyen elleriyle seni bir köşeye çekiyor; gözbebekleri iğne ucu kadar, nefesi acı ot kokuyor.',
        lines: [['bagimli', 'Biraz para … yalnızca bu gecelik. Kara öz olmadan uyuyamıyorum, uyuyamazsam aklımı kaçıracağım.']],
        hint: 'Kara öz, karaborsada damıtılan yasak bir özdür; insanı önce rahatlatır, sonra tüketir. {satici} işi büyütüyor. Satıcı yok edilebilir, ortak olunabilir ya da {bagimli} şifacıya götürülüp kurtarılmaya çalışılabilir. İhmal edilirse {bagimli} ölebilir.',
        next: 'z2',
      },
      z2: {
        act: 'gelisme',
        kind: 'gorev',
        offer: true,
        title: 'Kara özün kaynağı',
        text: '{yer} sokaklarında kara özü kimin sattığını bul.',
        paths: [
          { id: 'sokak', label: 'kara özün izini sokaklarda sürmek', skill: 'sokak', ability: 'sezgi', dc: 14, where: 'burada', hours: 3 },
          { id: 'gizlilik', label: '{bagimli:i} gece izlemek', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'burada', hours: 3 },
          { id: 'simya', label: 'özün kokusundan damıtıldığı yeri çıkarmak', skill: 'simya', ability: 'zeka', dc: 15, where: 'burada', hours: 2 },
        ],
        need: 2,
        days: 10,
        onOk: 'z3',
        onFail: 'z_olum',
      },
      z3: {
        act: 'doruk',
        kind: 'gorev',
        title: '{satici} ile karşılaşma',
        text: '{satici} bir mahzende kazanların başında; kapıda iki iri adam.',
        paths: [
          { id: 'ikna', label: 'pazarlık masasına oturmak', skill: 'pazarlik', ability: 'karizma', dc: 13, where: 'burada', hours: 1 },
          fightPath(13),
        ],
        need: 1,
        days: 5,
        foe: () => ({ kind: 'kisi', label: '{satici} ve iki koruması', foes: [thug('{satici}', 12), thug('koruma 1', 13), thug('koruma 2', 13)] }),
        choice: {
          prompt: '{satici} sırıtıyor: "Ya kazancın yarısı senin olur, ya da bu şehirde her ölünün hesabını sana yazarım."',
          options: [
            { id: 'yoket', label: 'kazanları devirip mahzeni yakmak', deeds: ['cesaret', 'yardim'] },
            { id: 'ortak', label: 'kazancın yarısını kabul etmek', deeds: ['acgozluluk', 'kanun_cignemek'] },
            { id: 'kurtar', label: 'satıcıyı bırakıp {bagimli:i} şifacıya taşımak', deeds: ['merhamet'] },
          ],
        },
        byChoice: { yoket: 'z_yoket', ortak: 'z_ortak', kurtar: 'z_kurtar' },
        onFail: 'z_olum',
      },
      z_yoket: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Mahzen alevler içinde kaldı; {yer} sokaklarında kara öz bir süre bulunmayacak. {satici} kaçtı, ama yüzünü gördün.',
        lines: [['bagimli', 'Bana bunu nasıl yaptın … Ama sanırım teşekkür etmem gerek.']],
        effects: [{ t: 'rep', d: 5 }, { t: 'unrest', d: -6 }, { t: 'faction', f: 'karaborsa', d: -10 }, { t: 'enemy', role: 'satici' }, { t: 'mood', role: 'bagimli', d: 10 }, { t: 'link', tpl: 'hesaplasma', roles: { dusman: 'satici' }, days: 30 }],
        next: null,
      },
      z_ortak: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Her hafta sonu kapına bir kese bırakılıyor. {bagimli} ise her gün biraz daha eriyor.',
        effects: [{ t: 'money', d: 250 }, { t: 'faction', f: 'karaborsa', d: 12 }, { t: 'att', role: 'satici', d: 30 }, { t: 'mood', role: 'bagimli', d: -25 }, { t: 'unrest', d: 6 }, { t: 'rumor', good: false, what: 'kara öz satıcılarıyla iş tutuyormuş' }],
        next: null,
      },
      z_kurtar: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{bagimli} üç gün titreyip kustu, sonra ilk kez deliksiz uyudu. Şifacı, yaşayacağını söylüyor.',
        lines: [['bagimli', 'Beni o çukurdan sen çıkardın. Ne istersen, yanındayım.']],
        effects: [{ t: 'att', role: 'bagimli', d: 50 }, { t: 'npcTrust', role: 'bagimli', d: 30 }, { t: 'mood', role: 'bagimli', d: 30 }, { t: 'companion', role: 'bagimli', look: '', traits: [], goal: '' }, { t: 'rep', d: 3 }],
        next: null,
      },
      z_olum: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Haber ulaştı: {bagimli} bir sabah ırmak kıyısında bulundu; elinde boş bir kara öz şişesi vardı.',
        effects: [{ t: 'kill', role: 'bagimli' }, { t: 'unrest', d: 4 }],
        next: null,
      },
    },
  },

  // A4) Evli bir sakinin gizli aşkı: mektuplar, kıskanç bir eş ve oyuncunun seçimi
  {
    id: 'yasak_ask',
    title: 'Yasak Aşk',
    length: 'orta',
    adult: true,
    minGapDays: 60,
    seed: (w) => {
      let best: Seed | null = null;
      for (const sid of CIVIL) {
        if (nearBonus(w, sid) <= 0) continue;
        for (const p of locals(w, sid)) {
          if (p.age < 22 || !isGrown({ age: p.age, residentId: p.id, words: [...p.traits] }) || personOff(p.id)) continue;
          const n = w.economy.npcs?.[p.id];
          const spouse = n?.kin.find((x) => (x.rel === 'karısı' || x.rel === 'kocası') && x.alive);
          if (!spouse || (n?.mood ?? 50) > 55) continue;
          const score = 20 + (55 - (n?.mood ?? 50)) / 3 + nearBonus(w, sid) + hash(`${w.day}:ask${p.id}`) * 6;
          if (best && score <= best.score) continue;
          const es = newPerson(w, sid, `${p.id}:es`, spouse.rel, { female: spouse.rel === 'karısı' });
          es.name = spouse.name;
          const sevgili = newPerson(w, sid, `${w.day}:${p.id}:sevgili`, 'gizli sevgili', limits().kinds.escinsel ? {} : { female: !p.female });
          best = { score, sid, roles: { asik: fromProfile(w.st, p), es, sevgili }, facts: { kinOf: p.id }, why: `${p.short} evliliğinde mutsuz (keyif ${Math.round(n?.mood ?? 50)})` };
        }
      }
      return best;
    },
    start: 'm1',
    beats: {
      m1: {
        act: 'giris',
        kind: 'sahne',
        text: '{asik} etrafına bakınıp avucuna mühürlü bir mektup sıkıştırıyor; elleri terli.',
        lines: [['asik', '{es} her adımımı sayıyor. Bunu {sevgili:e} ver, kimse görmesin. Yalvarırım; bu mektup bana nefes aldıran tek şey.']],
        hint: '{asik} ile {sevgili} arasında tutkulu, gizli bir ilişki var; {es} şüpheleniyor. Oyuncu âşıkların kaçmasına yardım edebilir, eşe söyleyebilir ya da ikisinden para sızdırabilir. Romantik ve tensel ayrıntılar yetişkinler arasında, sahnenin tonuna göre anlatılabilir.',
        next: 'm2',
      },
      m2: {
        act: 'doruk',
        kind: 'gorev',
        offer: true,
        title: 'Gizli mektup ({asik})',
        text: '{es} mektubun peşinde; {sevgili} ise cevabı bekliyor.',
        paths: [
          { id: 'gizlilik', label: 'mektubu kimseye görünmeden ulaştırmak', skill: 'gizlilik', ability: 'ceviklik', dc: 13, where: 'burada', hours: 1 },
          { id: 'yalan', label: '{es:i} oyalamak', skill: 'yalan', ability: 'karizma', dc: 14, where: 'burada', hours: 1 },
          { id: 'sokak', label: 'buluşma için gözden uzak bir yer bulmak', skill: 'sokak', ability: 'sezgi', dc: 12, where: 'burada', hours: 2 },
        ],
        need: 2,
        days: 7,
        choice: {
          prompt: 'Cevap mektubu elinde: {sevgili} bu gece {asik} ile kaçmayı teklif ediyor. {es} ise kapının önünde seni bekliyor.',
          options: [
            { id: 'kacir', label: 'âşıkların kaçmasına yardım etmek', deeds: ['yardim'] },
            { id: 'soyle', label: '{es:e} gerçeği söylemek', deeds: ['soz_bozmak'] },
            { id: 'santaj', label: 'ikisinden de susma parası istemek', deeds: ['acgozluluk', 'zorbalik'] },
          ],
        },
        byChoice: { kacir: 'm_kacis', soyle: 'm_soyle', santaj: 'm_santaj' },
        onFail: 'm_yakalandi',
      },
      m_kacis: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{asik} ile {sevgili} gece yarısı kapıdan sıvıştı. {es} sabah boş bir yatakla uyandı ve öfkesi kente yayıldı.',
        lines: [['asik', 'Bir gün nerede olursak olalım, sofrada senin yerin hazır.']],
        effects: [{ t: 'away', role: 'asik', why: 'sevgilisiyle kaçtı' }, { t: 'att', role: 'asik', d: 45 }, { t: 'att', role: 'sevgili', d: 40 }, { t: 'att', role: 'es', d: -50 }, { t: 'enemy', role: 'es' }, { t: 'rep', d: -2 }],
        next: null,
      },
      m_soyle: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{es} mektubu okuyunca bembeyaz kesildi. O gece evden bağırışlar yükseldi; {asik} sana bir daha bakmayacak.',
        lines: [['es', 'En azından sen dürüst davrandın.']],
        effects: [{ t: 'att', role: 'es', d: 35 }, { t: 'att', role: 'asik', d: -55 }, { t: 'enemy', role: 'sevgili' }, { t: 'mood', role: 'asik', d: -25 }],
        next: null,
      },
      m_santaj: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: '{asik} ve {sevgili} keselerini boşalttı. Para ağır ama arkandan bakan iki çift göz daha ağır.',
        effects: [{ t: 'money', d: 180 }, { t: 'att', role: 'asik', d: -60 }, { t: 'att', role: 'sevgili', d: -60 }, { t: 'faction', f: 'karaborsa', d: 4 }, { t: 'link', tpl: 'hesaplasma', roles: { dusman: 'sevgili' }, days: 30 }],
        next: null,
      },
      m_yakalandi: {
        act: 'sonuc',
        kind: 'sahne',
        where: 'her yer',
        text: 'Haber ulaştı: {es} mektubu yakaladı; meydanda {asik} ile {sevgili} kavgaya tutuştu ve rezil oldu. Adın da bu işe karıştı.',
        effects: [{ t: 'rep', d: -3 }, { t: 'mood', role: 'asik', d: -20 }, { t: 'att', role: 'asik', d: -15 }, { t: 'unrest', d: 2 }],
        next: null,
      },
    },
  },
];
TEMPLATES.push(...ADULT_TEMPLATES);


// ---------------------------------------------------------------------------
// VARYANTLAR: aynı hikâye türü tekrar geldiğinde başka bir başlangıç, işleyiş ve sonuçla gelir.
// Yönetmen oyuncunun görmediği sürümü seçer (seenVariants); hepsi görüldüyse en eskisine döner.

const VARIANTS: Record<string, VariantDef[]> = {
  husumet: [
    {
      id: 'sinir_tasi',
      beats: {
        h1: {
          text: '{asker} seni tarlanın kıyısına götürüyor: {rakip} ile aralarındaki sınır taşı bir gece yerinden oynamış, iki aile birbirine girmek üzere.',
          lines: [['asker', ['{guven} Dedemin diktiği taş üç adım içeride duruyor. Bunu {rakip} yaptı, ama kanıtlayamıyorum.', '{guven} Bir taş yüzünden kardeş kanı dökülecek. Eski kayıtlar bir yerde olmalı; biri bulsun.']]],
          hint: 'Taşı oynatan {asker} da olabilir; eski kayıtlar ve ölçüm gerçeği söyler. Toprağı bölmek de bir yol.',
        },
        h2: {
          title: '{asker} ile {rakip} arasındaki sınır kavgası',
          text: 'Sınır taşının asıl yerini bul.',
          paths: [
            { id: 'okuma', label: 'divandaki eski tapu kayıtlarını okumak', skill: 'okuma', ability: 'zeka', dc: 13, where: 'burada', hours: 3 },
            { id: 'yon', label: 'eski işaretlerden sınırı yeniden ölçmek', skill: 'yon', ability: 'sezgi', dc: 13, where: 'disari', hours: 3 },
            { id: 'sokak', label: 'yaşlılara taşın eski yerini sormak', skill: 'sokak', ability: 'karizma', dc: 12, where: 'burada', hours: 2 },
          ],
        },
        h3: {
          title: 'Sınır taşı',
          text: 'Taşın yeri belli oldu. Şimdi bir karar vermelisin.',
          choice: {
            prompt: 'İki aile tarlanın kenarında; kazma kürek ellerinde, senin sözünü bekliyorlar.',
            options: [
              { id: 'baris', label: 'tartışılan şeridi ortak mera yapmak', deeds: ['yardim', 'kibarlik'] },
              { id: 'asker', label: 'taşı {asker} lehine dikmek', deeds: ['soz_tutmak'] },
              { id: 'rakip', label: 'taşı {rakip} lehine dikmek', deeds: ['yardim'] },
            ],
          },
        },
        h_baris: { text: 'Tartışılan şerit iki ailenin ortak merası oldu; ilk kuzuları birlikte otlattılar.' },
        h_ihmal: { text: 'Haber ulaştı: {asker} ile {rakip} aileleri gece tarlada kazmalarla kavgaya tutuştu; iki kişi yaralı. {asker} sana güvendiği için hayal kırıklığında.' },
      },
    },
    {
      id: 'miras',
      beats: {
        h1: {
          text: 'Bir cenazenin ardından {asker} seni bir kenara çekiyor: ölen ustanın atölyesini {rakip} sahipleniyor, oysa usta ona söz vermiş.',
          lines: [['asker', ['{guven} Usta ölmeden önce atölyeyi bana bırakacağını söyledi. Şimdi {rakip} bir kâğıt sallıyor.', '{guven} Bir vasiyet var mı yok mu, kimse bilmiyor. Herkes kendi işine bakıyor; sen bakar mısın?']]],
          hint: 'Vasiyet gerçekten var; ama kimin lehine olduğu belirsiz. Kâğıt sahte de olabilir, söz de.',
        },
        h2: {
          title: 'Ustanın vasiyeti',
          text: 'Ustanın son isteğini bul.',
          paths: [
            { id: 'okuma', label: '{rakip} elindeki kâğıdı incelemek', skill: 'okuma', ability: 'zeka', dc: 14, where: 'burada', hours: 2 },
            { id: 'gorgu', label: 'ustanın yakınlarıyla taziye ziyaretinde konuşmak', skill: 'gorgu', ability: 'karizma', dc: 13, where: 'burada', hours: 2, deeds: ['kibarlik'] },
            { id: 'gizlilik', label: 'atölyede saklanmış bir şey aramak', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'burada', hours: 3, deeds: ['kanun_cignemek'] },
          ],
        },
        h3: {
          title: 'Atölyenin sahibi',
          text: 'Vasiyetin ne dediği artık belli. Karar senin sözünle verilecek.',
          choice: {
            prompt: '{asker} ve {rakip} atölyenin önünde; komşular da toplandı.',
            options: [
              { id: 'baris', label: 'atölyeyi ortak işletmelerini önermek', deeds: ['yardim', 'kibarlik'] },
              { id: 'asker', label: 'atölyeyi {asker} almalı demek', deeds: ['soz_tutmak'] },
              { id: 'rakip', label: 'atölyeyi {rakip} almalı demek', deeds: ['yardim'] },
            ],
          },
        },
        h_baris: { text: '{asker} ile {rakip} atölyenin kapısına iki adı birden kazıdı; ustanın tezgâhında ilk kez birlikte çalıştılar.' },
        h_asker: { text: 'Atölye {asker} oldu. {rakip} kâğıdını yırtıp attı ama sana kin bağladı.' },
        h_rakip: { text: 'Atölye {rakip} oldu. {asker} sana sırtını döndü; {rakip} ise ustanın aletlerini sana göstermek istiyor.' },
      },
    },
  ],

  kayip_yakin: [
    {
      id: 'fidye',
      beats: {
        k1: {
          text: '{giris} Bu sabah kapıya bir taşla bağlı, kötü yazılmış bir not bırakılmış: goblinler fidye istiyor.',
          lines: [['asker', ['Notta “parlak taş getir, yoksa kemik” yazıyor. Kesem yetmez; ama sen belki onlarla konuşabilirsin.', '{yalvar}']]],
          hint: 'Goblinler pazarlık eder; fidye ödenebilir, düşürülebilir ya da teslim yerinde pusu kurulabilir. Açgözlü bir şef fidyeyi alıp esiri bırakmayabilir.',
        },
        k2: {
          title: '{akraba} için fidye',
          text: 'Goblinlerin teslim yerini ve fidyenin ne olduğunu öğren.',
          paths: [
            { id: 'pazarlik', label: 'nottaki işaretle goblin aracısını bulup pazarlık etmek', skill: 'pazarlik', ability: 'karizma', dc: 13, where: 'disari', hours: 2 },
            { id: 'iz', label: 'notu bırakanın izini kampa kadar sürmek', skill: 'iz', ability: 'sezgi', dc: 13, where: 'disari', hours: 3 },
            { id: 'sokak', label: 'goblinlerle iş yapan bir kaçakçıyı konuşturmak', skill: 'sokak', ability: 'sezgi', dc: 14, where: 'her yer', hours: 2 },
          ],
        },
        k3: {
          title: 'Fidye teslimi',
          text: 'Teslim yeri {kampin} yakınındaki yıkık ağıl. Goblinler sayıca fazla ve sabırsız.',
          paths: [
            { id: 'pazarlik', label: 'fidyeyi yarıya düşürüp esiri teslim almak', skill: 'pazarlik', ability: 'karizma', dc: 14, where: 'disari', hours: 2 },
            { id: 'yalan', label: 'sahte bir kese verip esiri kapmak', skill: 'yalan', ability: 'karizma', dc: 15, where: 'disari', hours: 1, deeds: ['yalan'] },
            { ...fightPath(14, 'teslim yerinde pusu kurmak'), where: 'disari' },
          ],
        },
      },
    },
    {
      id: 'kendi_kacti',
      beats: {
        k1: {
          text: '{giris} Ama bu sabah {akraba:in} atkısı koruluğun kıyısında, goblin izlerinden uzakta bulunmuş.',
          lines: [['asker', ['Atkı yırtık ama kan yok. Belki kaçtı, belki bir yerde saklanıyor. Goblinlerden önce sen bul onu.', '{yalvar}']]],
          hint: '{akraba} goblinlerden kendi kaçtı ve yaralı halde bir mağarada saklanıyor; goblinler de onu arıyor. Hız ve sessizlik önemli.',
        },
        k2: {
          title: '{akraba} izinde',
          text: '{akraba} kaçmış olabilir; goblinlerden önce bulunmalı.',
          paths: [
            { id: 'iz', label: 'atkının bulunduğu yerden çıplak ayak izlerini sürmek', skill: 'iz', ability: 'sezgi', dc: 12, where: 'disari', hours: 3 },
            { id: 'hayvan', label: 'kuşların ve köpeklerin huzursuzluğunu okumak', skill: 'hayvan', ability: 'sezgi', dc: 13, where: 'disari', hours: 2 },
            { id: 'yon', label: 'koruluktaki saklanılacak kovukları tek tek dolaşmak', skill: 'yon', ability: 'sezgi', dc: 13, where: 'disari', hours: 4 },
          ],
        },
        k3: {
          title: '{akraba} mağarada',
          text: '{akraba} dar bir mağarada, bileği kırık ve titriyor. Dışarıda goblin sesleri yaklaşıyor.',
          paths: [
            { id: 'sifa', label: 'bileği sarıp onu sessizce taşımak', skill: 'sifa', ability: 'sezgi', dc: 13, where: 'disari', hours: 2, deeds: ['yardim'] },
            { id: 'gizlilik', label: 'goblinler geçene dek mağarada saklanmak', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'disari', hours: 3 },
            { ...fightPath(13, 'mağaranın ağzını tutmak'), where: 'disari' },
          ],
        },
        k_kavusma: { text: '{akraba} topallayarak ama kendi ayaklarıyla eve girdi; {asker} ağlayarak kucakladı.' },
      },
    },
  ],

  leke: [
    {
      id: 'sahte_mektup',
      beats: {
        l1: {
          text: '{yer} muhafızlarından {muhafiz} elinde senin adınla imzalanmış bir mektup tutuyor: bir tüccara mal sözü verip parasını almışsın, mal gelmemiş.',
          lines: [['muhafiz', ['Bu yazı senin mi, yabancı? Tüccar kapımı aşındırıyor.', 'Adın burada, mühür burada. Açıkla bakalım.']]],
          hint: 'Mektubu {kiskanc} yazdırdı; el yazısı bir kâtibe ait. Kâtip bulunursa her şey çözülür.',
          check: { skill: 'okuma', ability: 'zeka', dc: 13, label: 'Mektuptaki yazının senin olmadığını göstermek', ok: 'l2', fail: 'l2', okEffects: [{ t: 'att', role: 'muhafiz', d: 10 }], failEffects: [{ t: 'rep', d: -3 }, { t: 'att', role: 'muhafiz', d: -10 }] },
        },
        l2: {
          title: 'Sahte mektubun yazarı',
          text: 'Senin adınla mektup yazanı bul.',
          paths: [
            { id: 'okuma', label: 'yazıyı şehrin kâtipleriyle karşılaştırmak', skill: 'okuma', ability: 'zeka', dc: 13, where: 'burada', hours: 3 },
            { id: 'pazarlik', label: 'dolandırılan tüccarla oturup ayrıntıları çıkarmak', skill: 'pazarlik', ability: 'karizma', dc: 12, where: 'burada', hours: 2 },
            { id: 'sokak', label: 'para karşılığı yazı yazan birini aramak', skill: 'sokak', ability: 'sezgi', dc: 14, where: 'burada', hours: 3 },
          ],
        },
        l3: { text: 'Kâtip konuştu: mektubu {kiskanc} ısmarlamış ve tüccarın parasını cebine koymuş.' },
        l_ifsa: { text: '{kiskanc} tüccarın parasını geri ödemek zorunda kaldı; {yer} halkı adını yeniden temiz anıyor.' },
      },
    },
    {
      id: 'meyhane_turkusu',
      beats: {
        l1: {
          text: 'Handa bir ozan seninle alay eden bir türkü çığırıyor: “yabancı kahraman” köylünün tavuğunu çalıp kaçıyormuş. Gülüşmeler arasında {muhafiz} de dinliyor.',
          lines: [['muhafiz', ['Şarkı şarkıdır… ama halk şarkıya inanır. Ne diyorsun bu işe?', 'Bu türküyü üç gündür her akşam söylüyorlar. Biri ozana para veriyor.']]],
          hint: 'Türküyü {kiskanc} ısmarladı. Ozan paraya düşkün; konuşturulabilir. Kendi türkünle karşılık da verebilirsin.',
          check: { skill: 'gorgu', ability: 'karizma', dc: 13, label: 'Kalabalığın önünde soğukkanlı bir cevap vermek', ok: 'l2', fail: 'l2', okEffects: [{ t: 'att', role: 'muhafiz', d: 8 }, { t: 'rep', d: 1 }], failEffects: [{ t: 'rep', d: -3 }] },
        },
        l2: {
          title: 'Türküyü kim ısmarladı',
          text: 'Seninle alay eden türküyü kimin ısmarladığını bul.',
          paths: [
            { id: 'pazarlik', label: 'ozana daha fazla para önerip konuşturmak', skill: 'pazarlik', ability: 'karizma', dc: 12, where: 'burada', hours: 1 },
            { id: 'gorgu', label: 'handa kendi hikâyeni anlatıp kalabalığı kazanmak', skill: 'gorgu', ability: 'karizma', dc: 14, where: 'burada', hours: 2 },
            { id: 'gizlilik', label: 'ozanı gece kiminle buluştuğunu görmek için izlemek', skill: 'gizlilik', ability: 'ceviklik', dc: 13, where: 'burada', hours: 3 },
          ],
        },
        l3: { text: 'Ozan itiraf etti: türküyü {kiskanc} ısmarlamış; senin ününü çekemiyor.' },
        l_ifsa: { text: 'Ozan bu kez {kiskanc} hakkında bir türkü yaktı; bütün han gülmekten kırıldı. Senin adın yeniden temiz.' },
      },
    },
  ],

  lonca_ricasi: [
    {
      id: 'sahte_senet',
      beats: {
        r1: {
          text: '{uye} ({parti} partisinden) loncanın arka odasında seni bekliyor; elinde buruşmuş bir senet var.',
          lines: [['uye', ['Borcumu aldım, evet. Ama bu senette yazan miktarın iki katı. {tefeci} rakamı değiştirmiş, yemin ederim.', 'Ben üç gümüş aldım, senette otuz yazıyor. {tefeci} herkese bunu yapıyor ama kimse kanıtlayamıyor.']]],
          hint: '{tefeci} gerçekten senetlerle oynuyor; eski kurbanları da var. Senet divana götürülebilir ya da {tefeci} ile gizlice anlaşılabilir.',
        },
        r2: {
          title: '{tefeci:in} sahte senedi',
          text: 'Senedin sahte olduğunu kanıtla.',
          paths: [
            { id: 'okuma', label: 'senetteki silinti ve mürekkebi incelemek', skill: 'okuma', ability: 'zeka', dc: 13, where: 'burada', hours: 2 },
            { id: 'sokak', label: '{tefeci:in} eski kurbanlarını bulmak', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'burada', hours: 3 },
            { id: 'yalan', label: '{tefeci:i} kendi ağzıyla ele vermesi için kandırmak', skill: 'yalan', ability: 'karizma', dc: 14, where: 'burada', hours: 1 },
          ],
          choice: {
            prompt: 'Kanıt elinde; {tefeci} terlemeye başladı.',
            options: [
              { id: 'divan', label: 'kanıtı divana götürmek', deeds: ['soz_tutmak'] },
              { id: 'takas', label: 'susmak karşılığında bütün senetleri yırttırmak', deeds: ['yardim'] },
              { id: 'korkut', label: 'senedi yırtıp tefeciyi korkutmak', deeds: ['zorbalik'] },
            ],
          },
          byChoice: { divan: 'r_divan', takas: 'r_takas', korkut: 'r_korkut' },
        },
        r_divan: {
          act: 'sonuc',
          kind: 'sahne',
          where: 'her yer',
          text: 'Divan {tefeci:in} defterlerine el koydu; sahte senetlerle borçlandırılan bir düzine aile rahat bir nefes aldı.',
          lines: [['uye', ['Bir senet yüzünden kaç kişi uyuyamıyordu, biliyor musun? Şimdi uyuyacaklar.', 'Partide kimse bilmiyor ama ben biliyorum. Sağ ol.']]],
          effects: [{ t: 'rep', d: 5 }, { t: 'att', role: 'uye', d: 35 }, { t: 'enemy', role: 'tefeci' }, { t: 'rumor', good: true, what: 'sahte senetçi bir tefeciyi divana çıkarmış' }, { t: 'link', tpl: 'hesaplasma', roles: { dusman: 'tefeci' }, days: 40 }],
          next: null,
        },
        r_takas: {
          act: 'sonuc',
          kind: 'sahne',
          where: 'her yer',
          text: '{tefeci} bütün senetleri ocağa attı. Divana gitmedin; {tefeci} sana hem kızgın hem borçlu.',
          lines: [['tefeci', ['Akıllı adamsın. Bunu kimseye anlatmazsan ben de anlatmam.', 'Bir gün bir iyiliğe ihtiyacın olursa kapım açık… şaka değil.']]],
          effects: [{ t: 'att', role: 'uye', d: 30 }, { t: 'att', role: 'tefeci', d: 10 }, { t: 'faction', f: 'karaborsa', d: 3 }],
          next: null,
        },
      },
    },
    {
      id: 'rehin',
      beats: {
        r1: {
          text: '{uye} ({parti} partisinden) yolda seni yakalıyor; yüzü kül gibi.',
          lines: [['uye', ['{tefeci} borcuma karşılık kardeşimi yanına aldı; deposunda hamallık yaptırıyor. Ben ödeyene kadar bırakmayacak.', 'Kardeşim {tefeci:in} deposunda gece gündüz çuval taşıyor. Borç bitene kadar rehin, öyle diyor.']]],
          hint: '{tefeci:in} deposunda başka rehinler de var. Depo gece az korunur; ama {tefeci:in} muhafızlarla arası iyi.',
        },
        r2: {
          title: '{uye:in} kardeşi',
          text: '{tefeci} rehin tuttuğu kardeşi bırakmıyor.',
          paths: [
            { id: 'gizlilik', label: 'depoya gece girip rehinleri çıkarmak', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'burada', hours: 3, deeds: ['cesaret'] },
            { id: 'pazarlik', label: 'borcu taksite bağlayıp rehini çözmek', skill: 'pazarlik', ability: 'karizma', dc: 14, where: 'burada', hours: 2 },
            { id: 'gorgu', label: 'rehin tutmanın yasak olduğunu divana duyurmak', skill: 'gorgu', ability: 'karizma', dc: 13, where: 'burada', hours: 2 },
            fightPath(13, 'depo bekçileriyle dövüşerek'),
          ],
          choice: {
            prompt: 'Rehinler serbest; {tefeci} öfkeden titriyor.',
            options: [
              { id: 'ode', label: 'kalan borcu kendi kesenden ödemek (15 gümüş)', deeds: ['comertlik'] },
              { id: 'ihbar', label: 'rehin tuttuğu için muhafızlara ihbar etmek', deeds: ['soz_tutmak'] },
              { id: 'korkut', label: 'bir daha kimseyi rehin almaması için korkutmak', deeds: ['zorbalik'] },
            ],
          },
        },
        r_ode: { text: 'Borç kapandı; {uye} kardeşine sarıldı ve uzun süre bırakmadı.' },
        r_ihbar: { text: 'Muhafızlar {tefeci:in} deposunda rehin tutulan üç kişi daha buldu. {tefeci} ise kaçmadan önce adını sordu.' },
      },
    },
  ],

  sansli: [
    {
      id: 'yarali_yolcu',
      beats: {
        y1: {
          text: 'Yol kenarında devrilmiş bir el arabasının yanında {yolcu} oturuyor; bacağından kan sızıyor, ama seni görünce gülümsemeyi beceriyor.',
          lines: [['yolcu', ['Yolcu ruhu şakacıdır: tam da çorbayı ısıtacakken arabam devrildi. Bir el verir misin?', 'Kırık değil sanırım, yalnızca kötü bir kesik. Sararsan sana ateşimin en iyi yerini veririm.']]],
          hint: 'Yardım edilirse {yolcu} minnettar olur ve günler sonra {hedefyer} yerleşimindeki ailesine haber ulaştırılmasını rica eder.',
          check: { skill: 'sifa', ability: 'sezgi', dc: 10, label: 'Yarayı sarmak', ok: 'y2', fail: 'y2', okEffects: [{ t: 'att', role: 'yolcu', d: 10 }], failEffects: [{ t: 'att', role: 'yolcu', d: 3 }] },
        },
        y2: {
          title: '{yolcu} için bir haber',
          text: '{yolcu} bir ulakla not yolladı: {hedefyer} yerleşimindeki ailesi onun yolda öldüğünü sanıyor olabilir; sağ olduğunu söylemeni rica ediyor.',
          paths: [{ id: 'teslim', label: 'aileyi bulup haberi vermek', skill: 'yon', ability: 'sezgi', dc: 8, where: 'baska', hours: 1 }],
        },
        y_dost: { text: '{hedefyer} yerleşimindeki aile ağlayarak teşekkür etti. {yolcu} iyileşince seni aramış; yolunu seninle yürümek istiyor.' },
        y_kirgin: { text: '{yolcu:in} ailesine haber ulaşmadı; günlerce yas tuttular. {yolcu} sana biraz kırgın.' },
      },
    },
    {
      id: 'eski_harita',
      beats: {
        y1: {
          text: 'Yolun kenarındaki ateşte {yolcu} sana yer açıyor. Çorba ile birlikte eski, yağlı bir deri parçası uzatıyor: üzerinde bir harita.',
          lines: [['yolcu', ['Gençken bir şey saklamıştım bu tepelerde. Artık dizlerim tutmuyor. Bulursan yarısı senin, yarısını bana getir.', 'Bu haritayı yıllardır taşıyorum. Sana güvendim, yolcu; beni utandırma.']]],
          hint: 'Saklı şey küçük bir kesedir. Bulan yarısını getirebilir ya da hepsini alıp gidebilir.',
          next: 'y2b',
        },
        y2b: {
          act: 'gelisme',
          kind: 'gorev',
          offer: true,
          delayDays: 1,
          title: '{yolcu:in} haritası',
          text: 'Haritadaki saklı keseyi bul.',
          paths: [
            { id: 'yon', label: 'haritadaki işaretleri arazide eşleştirmek', skill: 'yon', ability: 'zeka', dc: 12, where: 'disari', hours: 3 },
            { id: 'iz', label: 'eski bir patikanın izini sürmek', skill: 'iz', ability: 'sezgi', dc: 13, where: 'disari', hours: 3 },
          ],
          need: 1,
          days: 15,
          reward: 80,
          choice: {
            prompt: 'Kese elinde; içinde birkaç eski altın ve bir yüzük var.',
            options: [
              { id: 'paylas', label: 'yarısını {yolcu} için ayırmak', deeds: ['soz_tutmak'] },
              { id: 'sakla', label: 'hepsini kendine saklamak', deeds: ['acgozluluk', 'soz_bozmak'] },
            ],
          },
          byChoice: { paylas: 'y_paylas', sakla: 'y_sakla' },
          onFail: 'y_kirgin',
        },
        y_paylas: {
          act: 'sonuc',
          kind: 'sahne',
          where: 'her yer',
          text: '{yolcu} yüzüğü görünce bir süre konuşamadı: yıllar önce kaybettiği eşinindi. Altınların yarısını sana geri itti.',
          lines: [['yolcu', ['Altın senin olsun; yüzük bana yeter. Yolcu ruhu doğru kişiyi seçmiş.', 'Bunca yıl sonra… Benimle yürür müsün, yolcu? Yaşlı bir adamın anlatacak çok hikâyesi var.']]],
          effects: [{ t: 'money', d: 40 }, { t: 'att', role: 'yolcu', d: 40 }, { t: 'companion', role: 'yolcu', look: 'Yıpranmış bir yol pelerini, parmağında eski bir yüzük.', traits: ['iyi kalpli', 'konuşkan', 'sabırlı'], goal: 'Eşinin doğduğu köyü bir kez daha görmek.' }],
          next: null,
        },
        y_sakla: {
          act: 'sonuc',
          kind: 'sahne',
          where: 'her yer',
          text: 'Keseyi sakladın. Haftalar sonra bir handa {yolcu:in} seni sorduğunu duydun; sesi kırgındı.',
          effects: [{ t: 'money', d: 80 }, { t: 'att', role: 'yolcu', d: -30 }, { t: 'rumor', good: false, what: 'yaşlı bir yolcunun emanetini cebe indirmiş' }],
          next: null,
        },
        y_kirgin: { text: 'Harita işe yaramadı ya da sen aramaya hiç çıkmadın; {yolcu} sana biraz kırgın.' },
      },
    },
  ],

  dost_cagrisi: [
    {
      id: 'uyari',
      beats: {
        d1: {
          text: '{dost} bir ulakla aceleyle yazılmış bir not yolladı; kesenin içinde birkaç gümüş de var.',
          lines: [['dost', ['{hedefyer} yerleşiminde biri seni soruyormuş: nerede kaldığını, kimlerle gezdiğini. Dikkatli ol; istersen kim olduğunu öğren.', 'Kulağıma geldi: {hedefyer} tarafında adını soran yabancılar var. Ben olsam üstüne giderdim.']]],
          hint: 'Seni soranlar kötü niyetli değil: bir loncanın adamları iş teklif etmek istiyor. Ama bunu öğrenmek gerekiyor.',
        },
        d2: {
          title: 'Seni soran yabancılar',
          text: '{hedefyer} yerleşiminde seni soranların kim olduğunu öğren.',
          paths: [
            { id: 'sokak', label: 'hancıları ve kapı bekçilerini konuşturmak', skill: 'sokak', ability: 'sezgi', dc: 11, where: 'baska', hours: 2 },
            { id: 'gizlilik', label: 'seni soranları uzaktan izlemek', skill: 'gizlilik', ability: 'ceviklik', dc: 12, where: 'baska', hours: 2 },
          ],
        },
        d_son: { text: 'Seni soranlar bir tüccar loncasının adamlarıymış; sana iş önermek istiyorlarmış. {dost} haberi alınca rahatladı ve seninle yola çıkmak istediğini söyledi.' },
      },
    },
    {
      id: 'tahsilat',
      beats: {
        d1: {
          text: '{dost} bir ulakla mühürlü bir mektup yolladı; içinde yol harcı ve bir rica var.',
          lines: [['dost', ['{hedefyer} yerleşiminde bana borcunu ödemeyen bir arabacı var. Senin sözün benimkinden ağır; bir konuşuver.', 'Utanarak yazıyorum: {hedefyer} tarafında alacağım var ve kışı çıkarmak için ona ihtiyacım var.']]],
          hint: 'Arabacı kötü biri değil; kötü bir yıl geçirdi. Sıkıştırmak da, anlaşma yapmak da mümkün.',
        },
        d2: {
          title: '{dost:in} alacağı',
          text: '{hedefyer} yerleşimindeki arabacıdan {dost:in} alacağını tahsil et.',
          paths: [
            { id: 'pazarlik', label: 'arabacıyla taksite bağlamak', skill: 'pazarlik', ability: 'karizma', dc: 11, where: 'baska', hours: 2, deeds: ['kibarlik'] },
            { id: 'gozdagi', label: 'arabacıyı sıkıştırmak', skill: 'gozdagi', ability: 'karizma', dc: 11, where: 'baska', hours: 1, deeds: ['zorbalik'] },
          ],
        },
        d_son: { text: 'Alacak {dost} eline ulaştı. Mektubunda “Kışı sayende çıkaracağım; bahar gelince yanında olmak isterim” yazıyor.' },
      },
    },
  ],

  vurguncu: [
    {
      id: 'kirecli_un',
      beats: {
        v1: {
          text: '{sikayetci} elinde bir somunla sana yaklaşıyor; ekmeği kırınca içinden beyaz bir toz dökülüyor.',
          lines: [['sikayetci', ['Bak, una kireç katmışlar. Çocuklar karın ağrısından kıvranıyor. Unu {vurguncu} satıyor.', 'Bu ekmeği yiyen yaşlılar hasta. {vurguncu} unu “bereketlendiriyor”, herkes biliyor ama kimse kanıtlayamıyor.']]],
          hint: '{vurguncu} unu kireçle karıştırıp satıyor. Un incelenirse ya da değirmenci konuşursa kanıt çıkar.',
        },
        v2: {
          title: 'Kireçli un',
          text: '{vurguncu:in} una kireç kattığını kanıtla.',
          paths: [
            { id: 'simya', label: 'unu suda çözüp kireci ayırmak', skill: 'simya', ability: 'zeka', dc: 12, where: 'burada', hours: 2 },
            { id: 'otlar', label: 'hastaların belirtilerinden zehri tanımak', skill: 'otlar', ability: 'sezgi', dc: 13, where: 'burada', hours: 2 },
            { id: 'sokak', label: 'değirmen işçilerini konuşturmak', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'burada', hours: 3 },
          ],
        },
        v3: { text: 'Kanıt elinde; {vurguncu} seni deposunda karşılıyor ve sessizce bir kese uzatıyor.' },
        v_ifsa: { text: 'Kireçli un meydanda dökülüp yakıldı; halk {vurguncu:in} dükkânının önünde toplandı.' },
      },
    },
  ],

  hesaplasma: [
    {
      id: 'kiralik',
      beats: {
        x1: {
          text: 'Handa yanına iri yarı bir kabadayı oturuyor; sesini alçaltıp {dusman:in} selamını getiriyor: “Hesabınız kapanmadı; sırtını kollasın, diyor.”',
          lines: [],
          hint: 'Kabadayı parayla tutulmuş; daha fazla parayla ya da korkuyla taraf değiştirebilir ve {dusman:in} yerini söyleyebilir.',
        },
        x2: {
          paths: [
            { id: 'pazarlik', label: 'kabadayıya daha çok para önerip {dusman:in} yerini öğrenmek', skill: 'pazarlik', ability: 'karizma', dc: 13, where: 'her yer', hours: 1 },
            { id: 'iz', label: 'kabadayıyı gizlice izlemek', skill: 'iz', ability: 'sezgi', dc: 14, where: 'her yer', hours: 2 },
            fightPath(13),
          ],
        },
      },
    },
    {
      id: 'meydan_okuma',
      beats: {
        x1: {
          text: '{dusman} güpegündüz meydanın ortasında karşına dikiliyor; etrafta meraklı bir kalabalık toplanıyor.',
          lines: [['dusman', ['Herkesin önünde söylüyorum: bu iş bitmedi. Yarın akşam çan vakti, eski değirmenin arkasında.', 'Saklanmıyorum, yabancı. Yarın akşam değirmenin arkasında. Gelmezsen herkes korkak olduğunu bilir.']]],
          hint: 'Açık bir meydan okuma: gelmemek ün kaybettirir; gelmek ise dövüş ya da konuşma demek. {dusman} yalnız gelmeyebilir.',
        },
        x2: {
          paths: [
            { id: 'gozdagi', label: 'buluşmaya kalabalıkla gidip {dusman:i} geri adım attırmak', skill: 'gozdagi', ability: 'karizma', dc: 14, where: 'her yer', hours: 2 },
            { id: 'ikna', label: 'buluşmada {dusman} ile konuşarak işi bitirmek', skill: 'ikna', ability: 'karizma', dc: 15, where: 'her yer', hours: 2 },
            fightPath(13),
          ],
        },
      },
    },
  ],
};
for (const t of TEMPLATES) if (VARIANTS[t.id]) t.variants = VARIANTS[t.id];

const TPL = new Map(TEMPLATES.map((t) => [t.id, t]));

const mergedBeats = new Map<string, Record<string, BeatDef>>();
/** Yayın kendi varyantına göre adım tablosu (temel + varyantın üzerine yazdıkları) */
function beatsOf(arc: { tpl: string; variant?: string }): Record<string, BeatDef> {
  const tpl = TPL.get(arc.tpl);
  if (!tpl) return {};
  const v = arc.variant ? tpl.variants?.find((x) => x.id === arc.variant) : undefined;
  if (!v) return tpl.beats;
  const key = `${tpl.id}:${v.id}`;
  let m = mergedBeats.get(key);
  if (!m) {
    m = { ...tpl.beats };
    for (const [id, b] of Object.entries(v.beats)) m[id] = { ...(tpl.beats[id] ?? {}), ...b } as BeatDef;
    mergedBeats.set(key, m);
  }
  return m;
}
function beatOf(arc: { tpl: string; variant?: string }, id: string): BeatDef | undefined {
  return beatsOf(arc)[id];
}

/** Oyuncunun en az (ya da en uzun süredir) görmediği sürümü seçer; 'temel' de bir sürüm sayılır */
function pickVariant(st: StoryState, tpl: ArcTemplate, seed: Seed, w: DirectorWorld): string | undefined {
  if (!tpl.variants?.length) return undefined;
  const opts = ['temel', ...tpl.variants.filter((v) => !v.when || v.when(seed, w)).map((v) => v.id)];
  const seen = st.seenVariants[tpl.id] ?? [];
  const unseen = opts.filter((o) => !seen.includes(o));
  const pick = unseen.length ? pickBy(unseen, `${w.day}:${tpl.id}:var`)! : [...opts].sort((a, b) => seen.indexOf(a) - seen.indexOf(b))[0];
  return pick === 'temel' ? undefined : pick;
}

// ---------------------------------------------------------------------------
// Metin doldurma

/** Özel ada hâl eki: "in" (Haldor'un), "i" (Haldor'u), "e" (Haldor'a) */
function nameCase(name: string, c: string): string {
  if (c === 'in') return genitive(name);
  const last = [...name.toLocaleLowerCase('tr')].reverse().find((ch) => 'aıoueiöü'.includes(ch)) ?? 'e';
  const vowelEnd = /[aıoueiöü]$/i.test(name);
  if (c === 'e') return `${name}'${vowelEnd ? 'y' : ''}${'aıou'.includes(last) ? 'a' : 'e'}`;
  const v = 'aı'.includes(last) ? 'ı' : 'ei'.includes(last) ? 'i' : 'ou'.includes(last) ? 'u' : 'ü';
  return `${name}'${vowelEnd ? 'y' : ''}${v}`;
}

function fmt(text: string, arc: Arc, st: StoryState, extra?: Record<string, CastEntry>): string {
  return text.replace(/\{(\w+)(?::(in|i|e))?\}/g, (m, key: string, c?: string) => {
    if (key === 'yer') return c ? nameCase(getSettlementName(arc.sid), c) : getSettlementName(arc.sid);
    if (key === 'kampin') {
      const k = String(arc.facts.kamp ?? '');
      return /(Kampı|Otağı|İni|Mağarası)$/.test(k) ? genitive(k) : `${k} kampının`;
    }
    const id = arc.roles[key];
    const name = id ? (st.cast[id] ?? extra?.[key])?.name : undefined;
    if (name) return c ? nameCase(name, c) : name;
    if (id) return m;
    const f = arc.facts[key];
    return f != null ? (c ? nameCase(String(f), c) : String(f)) : m;
  });
}

function castNames(arc: Arc, st: StoryState, extra?: Record<string, CastEntry>): string[] {
  return Object.entries(arc.roles).map(([r, id]) => (st.cast[id] ?? extra?.[r])?.name ?? '');
}

/** Yayın bütün metinlerini doldurup bekçiden geçirir */
function validateArc(arc: Arc, st: StoryState, extra?: Record<string, CastEntry>): string[] {
  const tpl = TPL.get(arc.tpl);
  if (!tpl) return ['şablon yok'];
  const names = castNames(arc, st, extra);
  const issues: string[] = [];
  for (const n of names) issues.push(...guardText(n).map((i) => `ad ${n}: ${i}`));
  for (const [id, b] of Object.entries(beatsOf(arc))) {
    const texts = [b.text, b.title ?? '', b.hint ?? '', ...(b.lines ?? []).flatMap((l) => (Array.isArray(l[1]) ? l[1] : [l[1]])), b.choice?.prompt ?? '', ...(b.choice?.options ?? []).map((o) => o.label), ...(b.paths ?? []).map((p) => p.label)];
    for (const t of texts) if (t) issues.push(...guardText(fmt(t.replace(/\{guven\}\s*/g, ''), arc, st, extra), names).map((i) => `${id}: ${i}`));
    for (const l of b.lines ?? []) if (!arc.roles[l[0]]) issues.push(`${id}: replik sahibi yok (${l[0]})`);
    if (tpl.adult) for (const t of texts) if (/çocu[kğ]|bebek|kız çocu|oğlan|reşit değil/i.test(fmt(t, arc, st, extra))) issues.push(`${id}: yetişkin yayda çocuk anılamaz`);
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Etkiler

interface FxWorld {
  c: PlayerCharacter;
  economy: WorldEconomyState;
  k?: PlayerKnowledge;
  now: number;
}

function applyEffects(fx: Effect[], arc: Arc, st: StoryState, w: FxWorld): string[] {
  const out: string[] = [];
  const who = (role: string) => st.cast[arc.roles[role]];
  for (const e of fx) {
    switch (e.t) {
      case 'att': {
        const x = who(e.role);
        if (x) x.attitude = Math.max(-100, Math.min(100, x.attitude + e.d));
        // Sakinse tavrı gündelik güvenine de yarı oranda yansır (kasabada, kararlarında görünsün)
        const n = x && !x.created ? w.economy.npcs?.[x.id] : undefined;
        if (n) n.trust = Math.max(-100, Math.min(100, n.trust + Math.round(e.d / 2)));
        break;
      }
      case 'npcTrust': {
        const n = w.economy.npcs?.[arc.roles[e.role]];
        if (n) n.trust = Math.max(-100, Math.min(100, n.trust + e.d));
        break;
      }
      case 'rel':
        addRel(w.economy, arc.roles[e.a], arc.roles[e.b], e.d);
        break;
      case 'rep':
        out.push(shiftReputation(w.economy, e.sid ?? arc.sid, e.d) ?? '');
        break;
      case 'money': {
        const d = e.d < 0 ? -Math.min(w.c.money, -e.d) : e.d;
        w.c.money += d;
        if (d) out.push(d > 0 ? `Kesene ${formatMoney(d)} girdi.` : `Kesenden ${formatMoney(-d)} çıktı.`);
        break;
      }
      case 'faction':
        out.push(shiftFaction(w.c, e.f, e.d) ?? '');
        break;
      case 'unrest': {
        const s = w.economy.settlements[arc.sid];
        if (s) s.unrest = Math.max(0, Math.min(100, (s.unrest ?? 0) + e.d));
        break;
      }
      case 'stock': {
        const s = w.economy.settlements[arc.sid];
        if (s) s.stocks[e.good] = Math.max(0, (s.stocks[e.good] ?? 0) + e.d);
        break;
      }
      case 'rumor':
        addRumor(w.economy, { topic: e.good ? 'stranger_good' : 'stranger_bad', origin: arc.sid, at: w.now, subjectId: `oyuncu:hikaye:${arc.id}:${arc.beat}`, place: getSettlementName(arc.sid), actor: w.c.name, what: e.what, lifeDays: 25, rep: e.good ? 3 : -3 });
        break;
      case 'mood': {
        const n = w.economy.npcs?.[arc.roles[e.role]];
        if (n) n.mood = Math.max(0, Math.min(100, n.mood + e.d));
        break;
      }
      case 'companion': {
        const x = who(e.role);
        if (!x || !x.alive) break;
        if (x.created) {
          addStoryCandidate({ id: `sc_${x.id}`, name: x.name, female: x.female, race: x.race === 'hayvan-soylu' ? 'hayvan-kin' : x.race, sid: x.sid, occupation: x.occupation, look: e.look, traits: e.traits, goal: e.goal, role: e.fighter ? 'savaşçı' : 'yardımcı', trust: Math.max(35, x.attitude), terms: 'Sana borçlu olduğunu söyler; bir süre yanında yürümek ister.' });
          out.push(`YENİ YOLDAŞ ADAYI: ${x.name} ${getSettlementName(x.sid)} hanında; davet edersen gelir.`);
        } else if (w.economy.npcs?.[x.id]) {
          const n = w.economy.npcs[x.id];
          n.trust = Math.max(n.trust, 55);
          out.push(`YENİ YOLDAŞ ADAYI: ${x.name} sana yol arkadaşlığı etmeye gönüllü (davet edebilirsin).`);
        } else out.push(`${x.name} artık sana dost; ileride yardımına koşar.`);
        break;
      }
      case 'enemy': {
        const x = who(e.role);
        if (x) {
          x.attitude = Math.min(x.attitude, -55);
          const n = !x.created ? w.economy.npcs?.[x.id] : undefined;
          if (n) {
            n.trust = Math.min(n.trust, -40);
            n.mood = Math.max(0, n.mood - 10);
          }
          out.push(`YENİ DÜŞMAN: ${x.name}.`);
        }
        break;
      }
      case 'kill': {
        const x = who(e.role);
        if (x) {
          x.alive = false;
          // Sakinse köy içi ölümle aynı yol: yas, açık işler geri çekilir, dünya olayı düşer
          if (!x.created) killNpcExternally(w.economy, x.id, w.now, 'bir hesaplaşmada', (kind, title, detail, sid) => pushWorldEvent(w.economy, kind, w.now, title, detail, sid));
          // Bir sakinin yakınıysa onun aile kaydında da ölür
          const kinOf = arc.facts.kinOf ? w.economy.npcs?.[String(arc.facts.kinOf)] : undefined;
          const kin = kinOf?.kin.find((y) => y.name === x.name && y.alive);
          if (kin) kin.alive = false;
        }
        break;
      }
      case 'away': {
        const x = who(e.role);
        if (x) {
          x.away = e.why;
          // Sakinse kasabadan da çekilir: zindan geçici (60 gün), kaçış/sürgün kalıcı
          if (!x.created) {
            const flags = (w.economy.npcFlags ??= {});
            const old = flags[x.id];
            if (!old?.inactive) flags[x.id] = { text: old ? `${old.text} · ${e.why}` : e.why, inactive: true, at: w.now, until: /zindan/.test(e.why) ? w.now + 60 * DAY : undefined };
          }
        }
        break;
      }
      case 'xp':
        out.push(...gainXp(w.c, e.n, 'hikâye'));
        break;
      case 'lesson':
        out.push(`${SKILLS[e.skill].label} üzerine işe yarar birkaç şey öğrendin.`);
        out.push(...addSkillXp(w.c, e.skill, 5, w.now, 4));
        break;
      case 'feed':
        w.c.needs.aclik = Math.max(0, w.c.needs.aclik - 40);
        w.c.needs.yorgunluk = Math.max(0, w.c.needs.yorgunluk - 10);
        break;
      case 'hurt':
        w.c.hp = Math.max(1, w.c.hp - e.n);
        break;
      case 'camp': {
        const camp = w.economy.goblinCamps.find((g) => g.id === Number(arc.facts.campId));
        if (camp) camp.population = Math.max(0, Math.round(camp.population * e.mult));
        break;
      }
      case 'link': {
        const roles: Record<string, string> = {};
        for (const [k2, r] of Object.entries(e.roles)) if (arc.roles[r]) roles[k2] = arc.roles[r];
        st.links.push({ tpl: e.tpl, roles, at: w.now + e.days * DAY, parent: arc.id });
        break;
      }
    }
  }
  return out.filter(Boolean);
}

function fxOf(v: BeatDef['effects'], x: Ctx): Effect[] {
  return typeof v === 'function' ? v(x) : (v ?? []);
}

// ---------------------------------------------------------------------------
// Yayın ilerlemesi

function journal(st: StoryState, now: number, text: string) {
  const cal = getGameCalendar(now);
  st.journal.push(`Y${cal.year} G${cal.day}: ${text}`);
  if (st.journal.length > 40) st.journal = st.journal.slice(-40);
}

function enterBeat(arc: Arc, next: Next, st: StoryState, w: FxWorld): string[] {
  const tpl = TPL.get(arc.tpl)!;
  if (next === null) {
    arc.status = 'bitti';
    arc.endedAt = w.now;
    arc.pending = undefined;
    arc.outcome = arc.beat;
    st.stats.outcomes[arc.beat] = (st.stats.outcomes[arc.beat] ?? 0) + 1;
    // Bir yay bitince dünya bir süre nefes alır; uzun yaydan sonra daha uzun
    st.calmUntil = Math.max(st.calmUntil, w.now + (tpl.length === 'uzun' ? 9 : tpl.length === 'orta' ? 6 : 4) * DAY);
    st.pressure *= 0.5;
    journal(st, w.now, `"${arc.title}" bitti (${arc.beat}).`);
    return [];
  }
  const def = beatOf(arc, next);
  if (!def) return [];
  arc.beat = next;
  arc.act = def.act;
  arc.history.push(next);
  if (def.kind === 'sahne') {
    const readyAt = w.now + (def.delayDays ?? 0) * DAY;
    arc.pending = { readyAt, until: readyAt + (def.waitDays ?? (def.act === 'giris' ? 8 : 3)) * DAY };
    return [];
  }
  arc.pending = undefined;
  const p = prog(w.c);
  p.sagaSeq++;
  const x = { arc, st, economy: w.economy };
  const lie = def.lie?.(x);
  const foe = def.foe?.(x);
  const days = def.days ?? 10;
  const delay = (def.delayDays ?? 0) * DAY;
  const s: Saga = {
    id: p.sagaSeq,
    kind: 'hikaye',
    title: fmt(def.title ?? tpl.title, arc, st),
    sid: arc.sid,
    giver: arc.roles.asker ? st.cast[arc.roles.asker]?.name ?? tpl.title : st.cast[Object.values(arc.roles)[0]]?.name ?? tpl.title,
    event: fmt(def.text, arc, st),
    target: fmt(def.text, arc, st),
    obstacle: '',
    paths: (def.paths ?? []).map((pd) => {
      const fp = pd.fight ? bestWeapon(w.c, pd) : pd;
      return { ...fp, label: fmt(fp.label, arc, st) };
    }),
    progress: 0,
    need: def.need ?? 1,
    status: def.offer ? 'teklif' : 'aktif',
    createdAt: w.now + delay,
    expiresAt: w.now + delay + days * DAY,
    takenAt: def.offer ? undefined : w.now,
    lie: lie ? { claim: fmt(lie.claim, arc, st), truth: fmt(lie.truth, arc, st), revealed: false, dc: lie.dc } : undefined,
    choice: def.choice ? { prompt: fmt(def.choice.prompt, arc, st), options: def.choice.options.map((o) => ({ ...o, label: fmt(o.label, arc, st) })) } : undefined,
    reward: { money: def.reward ?? 0 },
    data: {
      arc: arc.id,
      beat: next,
      anywhere: def.where === 'her yer',
      dest: def.dest ? (arc.facts[def.dest] as SettlementId) : undefined,
      foe: foe ? { kind: foe.kind, label: fmt(foe.label, arc, st), foes: foe.foes.map((f) => ({ ...f, name: fmt(f.name, arc, st) })) } : undefined,
    },
    log: [],
  };
  p.sagas.push(s);
  arc.sagaId = s.id;
  progressChanged();
  return [];
}

function bestWeapon(c: PlayerCharacter, pd: PathDef): PathDef {
  const best = (['kilic', 'balta', 'mizrak', 'yay', 'yumruk'] as SkillId[]).sort((a, b) => skillLevel(c, b) - skillLevel(c, a))[0];
  return { ...pd, skill: best, ability: SKILLS[best].ability, label: `${pd.label} (${SKILLS[best].label})` };
}

/** questEngine kancası: yayın görev adımı kapandı */
function onClose(c: PlayerCharacter, economy: WorldEconomyState, s: Saga, how: SagaCloseHow, now: number): string[] {
  if (s.kind !== 'hikaye' || !s.data.arc) return [];
  const st = story(c);
  const arc = st.arcs.find((a) => a.id === s.data.arc);
  if (!arc || arc.status !== 'suruyor' || arc.beat !== s.data.beat) return [];
  const def = beatOf(arc, arc.beat);
  if (!def) return [];
  const ok = how === 'basari';
  const picked = s.choice?.picked;
  const x = { arc, st, economy };
  const w = { c, economy, now };
  const notes = applyEffects(fxOf(ok ? def.effects : def.failEffects, x), arc, st, w);
  const next: Next = ok ? (picked && def.byChoice?.[picked] !== undefined ? def.byChoice[picked] : def.onOk ?? null) : def.onFail ?? null;
  arc.sagaId = undefined;
  // Teklif hiç görülmeden düştüyse (oyuncu hiç duymadı) dünya sessizce ilerler
  if (!ok && s.status === 'basarisiz' && !s.takenAt && !arc.known) {
    arc.status = 'bitti';
    arc.endedAt = now;
    arc.outcome = 'duyulmadi';
    st.stats.outcomes.duyulmadi = (st.stats.outcomes.duyulmadi ?? 0) + 1;
    journal(st, now, `"${arc.title}" oyuncuya ulaşmadan söndü.`);
    return notes;
  }
  journal(st, now, `"${arc.title}" ${arc.beat} → ${ok ? 'başarı' : 'kayıp'}${picked ? ` (${picked})` : ''} → ${next ?? 'son'}`);
  notes.push(...enterBeat(arc, next, st, w));
  return notes.length ? [`HİKÂYE (${arc.title}): ${notes.join(' ')}`] : [];
}
onSagaClose(onClose);

// ---------------------------------------------------------------------------
// Günlük karar: dramatik baskı

interface PressureParts {
  total: number;
  parts: string[];
}

function computeGain(w: DirectorWorld): PressureParts {
  const parts: string[] = [];
  let g = 2;
  parts.push('temel 2');
  const here = playerSid(w);
  let crises = 0;
  for (const sid of CIVIL) {
    const s = w.economy.settlements[sid];
    if (!s) continue;
    crises += (s.crises ?? []).length;
    if ((s.unrest ?? 0) >= 50) g += sid === here ? 2 : 0.5;
  }
  if (crises) {
    g += Math.min(4, crises * 1.5);
    parts.push(`kriz ${crises}`);
  }
  const raiding = w.economy.goblinCamps.filter((c) => c.stage === 'raid' || c.stage === 'infiltrate').length;
  if (raiding) {
    g += Math.min(2, raiding);
    parts.push(`goblin ${raiding}`);
  }
  const rep = getReputation(w.economy, here);
  if (Math.abs(rep) >= 30) {
    g += 1;
    parts.push(`ün ${rep}`);
  }
  const enemies = Object.values(w.st.cast).filter((x) => x.attitude <= -50 && x.alive && !x.away).length;
  const friends = Object.values(w.st.cast).filter((x) => x.attitude >= 45 && x.alive && !x.away).length;
  if (enemies) parts.push(`düşman ${enemies}`);
  if (friends) parts.push(`dost ${friends}`);
  g += Math.min(4, enemies * 2) + Math.min(2, friends * 0.5);
  if (w.st.links.some((l) => l.at <= w.now)) {
    g += 4;
    parts.push('bekleyen bağ');
  }
  const active = w.st.arcs.filter((a) => a.status === 'suruyor').length;
  const sagas = prog(w.c).sagas.filter((s) => s.kind !== 'hikaye' && (s.status === 'aktif' || s.status === 'karar')).length;
  g -= active * 2 + sagas * 0.5;
  if (active || sagas) parts.push(`meşgul -${active * 2 + sagas * 0.5}`);
  if (w.now < w.st.calmUntil) {
    g *= 0.25;
    parts.push('sakin dönem ×¼');
  }
  return { total: Math.max(0, g), parts };
}

function spawn(w: DirectorWorld, tpl: ArcTemplate, seed: Seed, link?: StoryLink): Arc | null {
  const st = w.st;
  const id = `H${st.seq + 1}`;
  const arc: Arc = {
    id,
    tpl: tpl.id,
    title: tpl.title,
    sid: seed.sid,
    roles: Object.fromEntries(Object.entries(seed.roles).map(([r, x]) => [r, x.id])),
    facts: seed.facts,
    beat: tpl.start,
    variant: pickVariant(st, tpl, seed, w),
    act: 'giris',
    status: 'suruyor',
    known: false,
    startedAt: w.now,
    history: [],
    parent: link?.parent,
  };
  const issues = validateArc(arc, st, seed.roles);
  if (issues.length) {
    st.stats.rejected++;
    st.stats.lastRejects = [...(st.stats.lastRejects ?? []), `${tpl.id}: ${issues[0]}`].slice(-5);
    journal(st, w.now, `"${tpl.title}" reddedildi (bekçi): ${issues.slice(0, 2).join('; ')}`);
    return null;
  }
  st.seq++;
  for (const x of Object.values(seed.roles)) st.cast[x.id] ??= x;
  st.stats.spawned++;
  st.stats.byTpl[tpl.id] = (st.stats.byTpl[tpl.id] ?? 0) + 1;
  for (const r of Object.values(arc.roles)) st.cast[r].arcs.push(id);
  st.arcs.push(arc);
  st.used[tpl.id] = w.now;
  const startBeat = (arc.variant && tpl.variants?.find((v) => v.id === arc.variant)?.start) || tpl.start;
  arc.beat = startBeat;
  const seenV = (st.seenVariants[tpl.id] ??= []);
  const vid = arc.variant ?? 'temel';
  st.seenVariants[tpl.id] = [...seenV.filter((x) => x !== vid), vid];
  arc.facts.tekrar = st.stats.byTpl[tpl.id] - 1;
  enterBeat(arc, startBeat, st, { c: w.c, economy: w.economy, now: w.now });
  return arc;
}

function runDirector(w: DirectorWorld): string[] {
  const st = w.st;
  const gain = computeGain(w);
  st.pressure = Math.min(130, st.pressure + gain.total);
  const active = st.arcs.filter((a) => a.status === 'suruyor').length;
  const threshold = 90 + active * 30;
  if (active >= 2 || st.pressure < threshold) return [];
  // Adaylar: bağlantılar önce, sonra dünyadan doğan şablonlar
  const cands: { tpl: ArcTemplate; seed: Seed; link?: StoryLink }[] = [];
  const adult = isAdultMode();
  // +18 kapalıyken yetişkin bağları düşer (dünyada iz bırakmaz)
  if (!adult) st.links = st.links.filter((l) => !TPL.get(l.tpl)?.adult);
  for (const l of st.links.filter((x) => x.at <= w.now)) {
    const tpl = TPL.get(l.tpl);
    const seed = tpl?.seed(w, l);
    if (tpl && seed) cands.push({ tpl, seed: { ...seed, score: seed.score + 40 }, link: l });
  }
  for (const tpl of TEMPLATES) {
    if (tpl.adult && !adult) continue;
    if (tpl.linkOnly && tpl.adult) continue;
    // Romantik yaylar oyuncunun kendi sınırlarına uyar
    if (ROMANTIC.has(tpl.id) && hitsTopic(JSON.stringify([tpl.title, tpl.beats]))) continue;
    const seed = tpl.seed(w);
    if (!seed) continue;
    const since = w.now - (st.used[tpl.id] ?? -1e12);
    // Aynı şablon tekrarlandıkça aralık uzar, puanı düşer: oyuncu "yine mi bu" demesin
    const times = st.stats.byTpl[tpl.id] ?? 0;
    if (since < tpl.minGapDays * (1 + times * 0.35) * DAY) continue;
    if (times >= 3) seed.score *= Math.pow(0.7, times - 2);
    if (since < 90 * DAY) seed.score *= 0.75;
    if (tpl.linkOnly) seed.score *= 0.7;
    if (tpl.adult) seed.score += 6;
    seed.score += hash(`${w.day}:${tpl.id}`) * 5;
    cands.push({ tpl, seed });
  }
  cands.sort((a, b) => b.seed.score - a.seed.score);
  for (const cand of cands.slice(0, 3)) {
    const arc = spawn(w, cand.tpl, cand.seed, cand.link);
    if (!arc) continue;
    if (cand.link) st.links = st.links.filter((l) => l !== cand.link);
    st.pressure -= threshold;
    journal(st, w.now, `Baskı ${Math.round(st.pressure + threshold)}/${threshold} [${gain.parts.join(', ')}] → "${arc.title}" (${getSettlementName(arc.sid)}): ${cand.seed.why}`);
    return [];
  }
  // Uyan yay yoksa baskı birikir ama sınırlı kalır
  return [];
}

// ---------------------------------------------------------------------------
// Saat başı adım (progressStep çağırır)

export interface StoryWorld {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  character: PlayerCharacter;
  minutes: number;
  busy: boolean;
}

/** Varyantlı replikten yaya özgü birini seçer (aynı yay hep aynı varyantı görür) */
export function lineText(arc: Arc, beat: string, i: number, v: string | string[]): string {
  return Array.isArray(v) ? pickBy(v, `${arc.id}:${beat}:${i}`) ?? v[0] : v;
}

/** {guven}: konuşan kişinin oyuncuya neden açıldığı, oyuncunun o yerdeki ününe göre */
function trustOpener(economy: WorldEconomyState | undefined, arc: Arc): string {
  const rep = economy ? getReputation(economy, arc.sid) : 0;
  const status = economy?.strangerStatus?.[arc.sid];
  const opts =
    rep >= 60
      ? ['Bu şehirde senin sözüne güvenmeyen kalmadı; o yüzden sana geliyorum.', 'Herkes senden söz ediyor; bana da biri lazım, sözü dinlenen biri.']
      : rep >= 25
        ? ['Adını duydum; sözünü tutan biri olduğunu söylüyorlar.', 'Seni birkaç kez gördüm, işini bilen birine benziyorsun.']
        : arc.sid === 'yesilkoru' && status !== 'kabul'
          ? ['Bir yabancıya bunu açmak bize göre değil, ama bizden olmayan birinin gözü belki daha açık görür.']
          : ['Sen buralı değilsin, o yüzden sana söyleyebilirim.', 'Seni tanımıyorum ama buralı olmaman işime geliyor; kimseden yana değilsin.'];
  return pickBy(opts, `${arc.id}:guven`) ?? opts[0];
}

/** Aynı şablon ikinci kez geldiğinde anlatıcıya verilen bağlam: dünya oyuncunun geçmişini hatırlasın */
const AGAIN_NOTES: Record<string, string> = {
  lonca_ricasi: 'Loncada borç derdine düşen ilk kişi değil; belki önceki yardımını duyduğu için sana geldi.',
  sansli: 'Yolcu ateşleri bu yollarda bir gelenek; yolcu da sana daha önce birinin ateşinde oturup oturmadığını sorabilir.',
  leke: 'Adın bir kez daha karalanıyor; muhafız önceki şikâyeti hatırlıyor olabilir.',
  dost_cagrisi: 'Bu dost daha önce de haber yollamıştı; mektubun tonu daha samimi.',
  kayip_yakin: 'Goblinlerin elinden birini kurtaran yabancı olarak adın duyulmuş olabilir; o yüzden sana geliyorlar.',
  husumet: 'Bu şehirde aracılık ettiğin önceki kavgayı bilen biri olabilir.',
};

/** Replik metnini tırnak içine koymadan önce temizler: dış tırnaklar atılır, iç alıntılar ‘…’ olur */
export function cleanLine(t: string): string {
  return t.trim().replace(/^["“”]+|["“”]+$/g, '').replace(/"([^"]*)"/g, '‘$1’').replace(/"/g, '’');
}

function sceneLines(arc: Arc, def: BeatDef, st: StoryState, economy?: WorldEconomyState): string[] {
  const ai = arc.ai?.[arc.beat];
  return (def.lines ?? []).map((l, i) => `${st.cast[arc.roles[l[0]]]?.name ?? l[0]}: "${cleanLine(ai?.[i] ?? fmt(lineText(arc, arc.beat, i, l[1]).replace('{guven}', trustOpener(economy, arc)), arc, st))}"`);
}

function deliverScene(arc: Arc, def: BeatDef, st: StoryState, w: StoryWorld, late: boolean): string {
  const fxw = { c: w.character, economy: w.economy, k: w.k, now: w.minutes };
  const x = { arc, st, economy: w.economy };
  arc.known = true;
  const parts: string[] = [];
  const text = fmt(def.text, arc, st);
  parts.push(late && !text.startsWith('Haber') ? `Haber ulaştı: ${text}` : text);
  const again = def.act === 'giris' && Number(arc.facts.tekrar) > 0 ? AGAIN_NOTES[arc.tpl] : undefined;
  if (again) parts.push(`(Anlatıcıya: oyuncu bunun bir benzerini daha önce yaşadı; bunu fark ettir, aynı sahne gibi anlatma. ${again})`);
  const lines = sceneLines(arc, def, st, w.economy);
  if (lines.length) parts.push(`Replikler (bu kişileri bu sözlerin anlamıyla, kendi ağızlarından konuştur): ${lines.join(' ')}`);
  parts.push(...applyEffects(fxOf(def.effects, x), arc, st, fxw));
  const next: Next = def.next ?? null;
  if (def.check) {
    // Zar hemen atılmaz: oyuncu önce ne diyeceğini/yapacağını söyler, motor sonra atar
    arc.pending = undefined;
    arc.awaiting = { at: w.minutes, bonus: 0 };
    arc.lastScene = { at: w.minutes, text: parts[0] };
    journal(st, w.minutes, `Sahne "${arc.title}" ${arc.beat}: tepki bekleniyor`);
    parts.push(`TEPKİ BEKLENİYOR: ${def.check.label}. Anlatıcı oyuncuya ne yapacağını sorsun; oyuncu konuşunca ya da davranınca motor ${SKILLS[def.check.skill].label} zarını atar (iyi niyetli, ikna edici bir cevap işi kolaylaştırır; kaba ya da kaçamak cevap zorlaştırır). Oyuncu cevap vermeden başka bir şey yaparsa susmuş sayılır ve zar kendiliğinden atılır.`);
    return `HİKÂYE · ${arc.title} · ${ACT_LABEL[def.act]}: ${parts.filter(Boolean).join(' ')}`;
  }
  arc.lastScene = { at: w.minutes, text: parts[0] };
  journal(st, w.minutes, `Sahne "${arc.title}" ${arc.beat}${late ? ' (geç, haber)' : ''}`);
  enterBeat(arc, next, st, fxw);
  // Sahneden doğan görev teklifi hemen duyurulur
  const s = arc.sagaId ? prog(w.character).sagas.find((y) => y.id === arc.sagaId) : undefined;
  if (s && s.status === 'teklif') parts.push(`Bu işi üstlenmek oyuncunun elinde ("seruven" islem "kabul", id "S${s.id}"); üstlenmezse olaylar onsuz ilerler.`);
  return `HİKÂYE · ${arc.title} · ${ACT_LABEL[def.act]}: ${parts.filter(Boolean).join(' ')}`;
}

/** Bekleyen zarlı sahneyi çözer: tepkiye göre zar, sonuç etkileri, sonraki adım */
function resolveAwaiting(arc: Arc, st: StoryState, w: { character: PlayerCharacter; economy: WorldEconomyState; k?: PlayerKnowledge; minutes: number }, why: string): string {
  const def = beatOf(arc, arc.beat);
  const bonus = arc.awaiting?.bonus ?? 0;
  arc.awaiting = undefined;
  if (!def?.check) return '';
  const fxw = { c: w.character, economy: w.economy, k: w.k, now: w.minutes };
  const chk = skillCheck(w.character, def.check.skill, def.check.ability, def.check.dc - bonus, w.minutes, { label: def.check.label, words: ['başardın', 'olmadı'] });
  const parts = [`${why} [Zar: ${def.check.label}${bonus ? ` (tepkin ${bonus > 0 ? '+' : ''}${bonus})` : ''} ${chk.ok ? 'başarılı' : 'başarısız'}]`];
  parts.push(...applyEffects((chk.ok ? def.check.okEffects : def.check.failEffects) ?? [], arc, st, fxw));
  journal(st, w.minutes, `Sahne "${arc.title}" ${arc.beat} zarı: ${chk.ok ? 'başarılı' : 'başarısız'}`);
  enterBeat(arc, chk.ok ? def.check.ok : def.check.fail, st, fxw);
  const s = arc.sagaId ? prog(w.character).sagas.find((y) => y.id === arc.sagaId) : undefined;
  if (s && s.status === 'teklif') parts.push(`Bu işi üstlenmek oyuncunun elinde ("seruven" islem "kabul", id "S${s.id}").`);
  progressChanged();
  return `HİKÂYE · ${arc.title}: ${parts.filter(Boolean).join(' ')}`;
}

/**
 * Oyuncu konuştu/davrandı: tepki bekleyen bir hikâye sahnesi varsa zarı onun tavrına göre atar.
 * tutum: olumlu (+2), olumsuz (−3), nötr (0). Döndürülen not motor notu olarak anlatıcıya gider.
 */
export function storyReact(c: PlayerCharacter, economy: WorldEconomyState, k: PlayerKnowledge, tutum: string | undefined, now: number): string | null {
  const st = (c.prog as { story?: StoryState } | undefined)?.story;
  const arc = st?.arcs.find((a) => a.status === 'suruyor' && a.awaiting);
  if (!st || !arc || !arc.awaiting || now - arc.awaiting.at < 1) return null;
  arc.awaiting.bonus = tutum === 'olumlu' ? 2 : tutum === 'olumsuz' ? -3 : 0;
  return resolveAwaiting(arc, st, { character: c, economy, k, minutes: now }, 'Oyuncunun tepkisi tartıldı.');
}

/**
 * Oyuncu tepki bekleyen sahneye cevap vermeden başka bir eyleme geçti: bu bir tavırdır (susmak, umursamamak).
 * Zar hemen atılır, hafif cezayla; oyuncu "ben bir şey demedim ki" haksızlığı yaşamaz, neden olduğunu görür.
 */
export function storyIgnored(c: PlayerCharacter, economy: WorldEconomyState, k: PlayerKnowledge, now: number): string | null {
  const st = (c.prog as { story?: StoryState } | undefined)?.story;
  const arc = st?.arcs.find((a) => a.status === 'suruyor' && a.awaiting);
  if (!st || !arc || !arc.awaiting || now - arc.awaiting.at < 1) return null;
  arc.awaiting.bonus = -2;
  return resolveAwaiting(arc, st, { character: c, economy, k, minutes: now }, 'Karşındakine cevap vermeden başka işe yöneldin; bu susmak sayıldı.');
}

function sceneHere(def: BeatDef, arc: Arc, k: PlayerKnowledge): boolean {
  const where = def.where ?? 'yerlesim';
  if (where === 'her yer') return true;
  if (where === 'yol') return !k.currentSettlement;
  return k.currentSettlement === arc.sid;
}

/** Zindan gibi geçici yokluklar dolunca sakin kasabasına döner */
function releaseTemporaryAway(st: StoryState, economy: WorldEconomyState, now: number) {
  const flags = economy.npcFlags;
  if (!flags) return;
  for (const [id, f] of Object.entries(flags)) {
    if (!f.until || f.until > now) continue;
    delete flags[id];
    const x = st.cast[id];
    if (x) x.away = undefined;
  }
}

// ---------------------------------------------------------------------------
// Hikâyenin yarattığı kişiler: yay sürerken yay yerleşiminde bulunurlar, konuşulabilirler

/** Burada bulunan, hikâyenin yarattığı kişiler (oyuncunun bildiği süren yaylardan) */
export function storyPeopleHere(c: PlayerCharacter, k: PlayerKnowledge): CastEntry[] {
  const sid = k.currentSettlement;
  const st = (c.prog as { story?: StoryState } | undefined)?.story;
  if (!sid || !st) return [];
  const seen = new Set<string>();
  const out: CastEntry[] = [];
  for (const a of st.arcs) {
    if (a.status !== 'suruyor' || !a.known || a.sid !== sid) continue;
    for (const id of Object.values(a.roles)) {
      const x = st.cast[id];
      if (!x || !x.created || !x.alive || x.away || x.sid !== sid || seen.has(id)) continue;
      seen.add(id);
      out.push(x);
    }
  }
  return out;
}

function foldName(s: string): string {
  return s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
}

/** "konus" eyleminde hikâye kişisini bulur; tavır olumlu/olumsuz ise kişinin tavrı biraz değişir */
export function talkStoryPerson(c: PlayerCharacter, k: PlayerKnowledge, who: string, tutum: string | undefined): CastEntry | null {
  const w = foldName(who ?? '');
  if (!w) return null;
  const list = storyPeopleHere(c, k);
  const x = list.find((y) => y.id === who) ?? list.find((y) => foldName(y.name).includes(w) || w.includes(foldName(y.name.split(' ')[0])));
  if (!x) return null;
  if (tutum === 'olumlu') x.attitude = Math.min(100, x.attitude + 2);
  else if (tutum === 'olumsuz') x.attitude = Math.max(-100, x.attitude - 3);
  return x;
}

export function stepStory(w: StoryWorld): string[] {
  const c = w.character;
  const st = story(c);
  const notes: string[] = [];
  const now = w.minutes;
  const cal = getGameCalendar(now);
  const day = Math.floor(now / DAY);
  // 1) Günde bir, öğlen: yönetmen düşünür
  if (cal.hour >= 12 && day > st.lastRunDay) {
    st.lastRunDay = day;
    releaseTemporaryAway(st, w.economy, now);
    notes.push(...runDirector({ c, economy: w.economy, k: w.k, now, st, day }));
  }
  // 2) Dövüşle kazanılmış hikâye adımları kapanır
  for (const s of prog(c).sagas) if (s.kind === 'hikaye' && s.status === 'teslim') notes.push(`HİKÂYE (motor): ${finishSaga(c, w.economy, w.k, s, now)}`);
  // 3) Tepki bekleyen zarlı sahne: oyuncu başka bir eyleme geçince App storyIgnored ile çözer;
  //    bu yalnızca güvenlik ağı (ör. oyuncu oyunu uzun süre bekletti)
  for (const arc of st.arcs) {
    if (arc.status === 'suruyor' && arc.awaiting && now - arc.awaiting.at >= 8 * 60) notes.push(resolveAwaiting(arc, st, w, 'Oyuncu bir şey demedi; olaylar kendi akışında sürdü.'));
  }
  // 4) Bekleyen sahneler
  for (const arc of st.arcs) {
    if (arc.status !== 'suruyor' || !arc.pending || arc.pending.readyAt > now) continue;
    const def = beatOf(arc, arc.beat);
    if (!def) continue;
    if (!w.busy && !c.captive && sceneHere(def, arc, w.k)) {
      notes.push(deliverScene(arc, def, st, w, false));
      break; // bir saatte en çok bir sahne
    }
    if (arc.pending.until <= now) {
      if (def.act === 'giris' && !arc.known) {
        // Oyuncu oralara hiç uğramadı: hikâye ona ulaşmadan söner
        arc.status = 'bitti';
        arc.endedAt = now;
        arc.outcome = 'duyulmadi';
        st.stats.outcomes.duyulmadi = (st.stats.outcomes.duyulmadi ?? 0) + 1;
        arc.pending = undefined;
        journal(st, now, `"${arc.title}" oyuncuya ulaşmadan söndü.`);
      } else if (!w.busy) {
        notes.push(deliverScene(arc, def, st, w, true));
        break;
      }
    }
  }
  // 4) Eski kayıtları buda
  if (st.arcs.length > 30) st.arcs = st.arcs.filter((a, i, arr) => a.status === 'suruyor' || i >= arr.length - 20);
  if (notes.length) progressChanged();
  return notes;
}

// ---------------------------------------------------------------------------
// Anlatıcı brief'i: yalnızca oyuncunun bildiği yaylar

function attitudeWord(v: number): string {
  return v >= 50 ? 'sana bağlı dost' : v >= 20 ? 'sıcak' : v > -20 ? 'mesafeli' : v > -50 ? 'soğuk' : 'düşman';
}

/** Sahne anlatıldığı yerde geçerlidir: oyuncu uzaklaşınca kişileri de geride kalır */
function sameSpot(s: { sid: string | null; x: number; y: number } | undefined, k: PlayerKnowledge): boolean {
  if (!s) return true;
  return s.sid || k.currentSettlement ? s.sid === (k.currentSettlement ?? null) : Math.hypot(s.x - k.x, s.y - k.y) * KM_PER_PX < 1.5;
}

/** Bu turda gönderilen hikâye sahneleri anlatıldı */
export function storyScenesTold(c: PlayerCharacter, k: PlayerKnowledge) {
  for (const a of (c.prog as { story?: StoryState } | undefined)?.story?.arcs ?? []) {
    if (a.lastScene && !a.lastScene.told) Object.assign(a.lastScene, { told: true, spot: { sid: k.currentSettlement ?? null, x: k.x, y: k.y } });
  }
}

/** Anlatılmış bir sahne oyuncunun cevabını bekliyor mu */
export function storyAwaits(c: PlayerCharacter): boolean {
  return !!(c.prog as { story?: StoryState } | undefined)?.story?.arcs.some((a) => a.status === 'suruyor' && a.awaiting && a.lastScene?.told);
}

export function describeStory(c: PlayerCharacter, k: PlayerKnowledge, now: number): string[] {
  const p = c.prog as (ReturnType<typeof prog> & { story?: StoryState }) | undefined;
  const st = p?.story;
  if (!st) return [];
  const lines: string[] = [];
  const known = st.arcs.filter((a) => a.status === 'suruyor' && a.known);
  const recent = st.arcs.filter((a) => a.lastScene && now - a.lastScene.at <= 3 * HOUR && sameSpot(a.lastScene.spot, k));
  for (const a of recent) lines.push(`HİKÂYE SAHNESİ (${a.lastScene!.told ? 'burada yaşandı, anlatıldı; yineleme' : 'az önce yaşandı; kişiler hâlâ sahnede olabilir'}): ${a.lastScene!.text}`);
  for (const a of st.arcs.filter((x) => x.status === 'suruyor' && x.awaiting)) {
    const def = beatOf(a, a.beat);
    if (def?.check) lines.push(`HİKÂYE TEPKİ BEKLİYOR (${a.title}): ${def.check.label}. Oyuncunun cevabını bekle; sonucu sen belirleme, motor zarı oyuncu konuşunca atar.`);
  }
  const people = storyPeopleHere(c, k);
  if (people.length) lines.push(`HİKÂYE KİŞİLERİ BURADA (konuşmak için "konus", "kisi" alanına kimliği yaz): ${people.map((x) => `[${x.id}] ${x.name} (${x.occupation}, ${attitudeWord(x.attitude)})`).join('; ')}.`);
  if (!known.length) return lines;
  lines.push('HİKÂYELER (motorun planladığı yaylar; görev adımları "seruven" eylemiyle yürür):');
  for (const a of known) {
    const def = beatOf(a, a.beat);
    const s = a.sagaId ? prog(c).sagas.find((x) => x.id === a.sagaId) : undefined;
    const cast = Object.entries(a.roles)
      .map(([, id]) => st.cast[id])
      .filter((x) => x && x.alive)
      .map((x) => `${x.name} (${x.occupation}, ${attitudeWord(x.attitude)})`)
      .join(', ');
    let step = '';
    if (s) {
      const visible = s.data.anywhere || k.currentSettlement === s.sid;
      if (s.status === 'teklif') step = visible ? `rica bekliyor: [S${s.id}] ${s.title} ("seruven" kabul)` : `rica: [S${s.id}] ${s.title} (${getSettlementName(s.sid)} yerleşiminde kabul edilir)`;
      else if (s.status === 'karar') step = `KARAR: ${s.choice?.prompt} ${s.choice?.options.map((o) => `${o.id} = ${o.label}`).join(' / ')}`;
      else step = `[S${s.id}] ${s.title}: ${s.event} İlerleme ${s.progress}/${s.need}; yollar: ${s.paths.map((x) => `${x.id} (${x.label})`).join(', ')}; kalan ${Math.max(0, Math.ceil((s.expiresAt - now) / DAY))} gün${s.lie?.revealed ? ` · gerçek: ${s.lie.truth}` : ''}`;
    } else if (a.pending) step = 'sıradaki sahne bekleniyor';
    lines.push(`- ${a.title} [${ACT_LABEL[a.act]}] · ${getSettlementName(a.sid)} · kişiler: ${cast}. ${step}.`);
    if (def?.hint) lines.push(`  GİZLİ YÖN (oyuncuya söyleme; ancak sezdir): ${fmt(def.hint, a, st)}`);
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Yerel YZ (Ollama) ile replik cilası: yapı motorda kalır; YZ yalnızca üslup verir

let polishing = false;

export function storyNeedsPolish(c: PlayerCharacter, economy?: WorldEconomyState): { arc: Arc; beat: string; speakers: { name: string; occupation: string; race: string; style: string }[]; lines: string[]; context: string } | null {
  const st = story(c);
  for (const arc of st.arcs) {
    if (arc.status !== 'suruyor' || !arc.pending || arc.ai?.[arc.beat] || arc.ai?.[`${arc.beat}:red`]) continue;
    const def = beatOf(arc, arc.beat);
    if (!def?.lines?.length) continue;
    return {
      arc,
      beat: arc.beat,
      speakers: def.lines.map((l) => {
        const x = st.cast[arc.roles[l[0]]];
        const prof = x && !x.created ? getNpcProfiles().find((p) => p.id === x.id) : undefined;
        return { name: x?.name ?? l[0], occupation: x?.occupation ?? '', race: x?.race ?? '', style: speechStyle(x?.race, prof?.traits ?? []) };
      }),
      lines: def.lines.map((l, i) => fmt(lineText(arc, arc.beat, i, l[1]).replace('{guven}', trustOpener(economy, arc)), arc, st)),
      context: fmt(def.text, arc, st),
    };
  }
  return null;
}

/**
 * Bekleyen sahnenin repliklerini YZ ile yeniden yazdırır. `chat` dışarıdan verilir (ollama.ts),
 * böylece motor ve bot YZ'siz de çalışır. Bekçiden geçmeyen ya da sayısı tutmayan cila atılır.
 */
export async function polishStoryLines(c: PlayerCharacter, chat: (system: string, user: string) => Promise<string>, economy?: WorldEconomyState): Promise<boolean> {
  if (polishing) return false;
  const job = storyNeedsPolish(c, economy);
  if (!job) return false;
  polishing = true;
  const st = story(c);
  try {
    const system =
      'You polish dialogue lines for a grounded Turkish fantasy RPG. Rewrite each line in the speaker\'s own voice (age, trade, race), in natural spoken Turkish, ' +
      'keeping exactly the same meaning, facts and names. Each speaker must sound different (follow "konuşma tarzı"); avoid stock phrases and avoid repeating the same opening. At most two sentences per line. Do not invent new people, places, magic or technology. ' +
      'Goblins speak broken Turkish. Return JSON {"replikler": ["...", ...]} with the same number of lines.' +
      (isAdultMode() && TPL.get(job.arc.tpl)?.adult
        ? ' ADULT MODE (enabled by the player): the tone may be raw, earthy, sensual and harsh; swearing, desire and cruelty are allowed. All speakers are adults. Never imply sex without consent or with anyone not clearly adult.'
        : '');
    const user = `Sahne: ${job.context}\n${job.speakers.map((s, i) => `${i + 1}. ${s.name} (${s.race}, ${s.occupation}; konuşma tarzı: ${s.style}): ${job.lines[i]}`).join('\n')}`;
    const raw = await chat(system, user);
    const parsed = JSON.parse(raw) as { replikler?: unknown };
    const out = Array.isArray(parsed.replikler) ? parsed.replikler.map(String) : [];
    const names = castNames(job.arc, st);
    const ok = out.length === job.lines.length && out.every((l, i) => l.trim().length > 4 && l.length <= Math.max(260, job.lines[i].length * 2) && !guardText(l, names).length);
    // Geçmeyen cila atılır ve bir daha denenmez; sahnede motorun repliği kullanılır
    (job.arc.ai ??= {})[ok ? job.beat : `${job.beat}:red`] = ok ? out.map((l) => l.trim().replace(/^"|"$/g, '')) : [];
    return ok;
  } catch {
    (job.arc.ai ??= {})[`${job.beat}:red`] = [];
    return false;
  } finally {
    polishing = false;
  }
}

export const STORY_POLISH_SCHEMA = {
  type: 'object',
  properties: { replikler: { type: 'array', items: { type: 'string' } } },
  required: ['replikler'],
};

/** Ayar: "masarpg.hikayeYZ" = "0" ise YZ cilası kapalı (varsayılan açık) */
export function storyAiEnabled(): boolean {
  try {
    return typeof window !== 'undefined' && localStorage.getItem('masarpg.hikayeYZ') !== '0';
  } catch {
    return false;
  }
}
