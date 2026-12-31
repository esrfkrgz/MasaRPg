import { sharesPlayerName } from '../playerName';
import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { pushWorldEvent } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import { KM_PER_PX } from '../mapGrid';
import type { PlayerKnowledge } from '../playerKnowledge';
import { addRumor } from '../rumorNetwork';
import { getSettlementName } from '../settlementPolitics';
import { getSettlementContent } from '../settlements';
import { getNpcProfiles } from '../npcLife';
import type { AbilityId, PlayerCharacter } from './character';
import { gainXp } from './character';
import type { Encounter, Foe } from './combat';
import type { Deed } from './companions';
import { rollDie } from './dice';
import { formatMoney } from './items';
import { members } from './party';
import { getPlace } from './town';
import { settlementCenter } from './travel';
import { directionLabel } from './worldBrief';
import {
  addSkillXp,
  countDeed,
  fold,
  hasPerk,
  healWounds,
  prog,
  progressChanged,
  raiseGate,
  shiftFaction,
  skillCheck,
  skillLevel,
  SKILLS,
  MAX_SKILL,
  type FactionId,
  type SkillId,
} from './skills';
import type { Teacher } from './learning';
import { isStealth, startSagaPursuit, trails } from './trails';
import { shiftReputation } from './playerWorld';

/**
 * Serüven motoru: dünyanın o anki gerçek hâlinden doğan görevler.
 *
 * Her serüven = olay + hedef + engel. Birden çok beceri yoluyla çözülür (iz sürmek, ikna,
 * gizlilik, dövüş …). Bazı iş verenler yalan söyler (sokak bilgisi ya da ruh sezisiyle anlaşılır),
 * bazı serüvenlerin sonunda ahlaki bir karar vardır, bazılarında lonca partileri aynı işin peşindedir.
 * Sonuç dünyayı değiştirir: yakalanmayan kaçak avcılar avı azaltır, et pahalanır; kervan gelirse
 * kıtlık hafifler; efsane hayvan ölürse efsane biter.
 */

const DAY = 24 * 60;
const CIVIL: SettlementId[] = ['altinova', 'yesilkoru', 'camliyuva', 'basakbuku', 'sogutcay'] as SettlementId[];

export type SagaKind =
  | 'efsane_av'
  | 'kurt_belasi'
  | 'kacak_avci'
  | 'kacak_esir'
  | 'kitlik_kervani'
  | 'salgin_ilaci'
  | 'goblin_savunma'
  | 'gizli_mektup'
  | 'ustalik_sinavi'
  | 'sifa_arayisi'
  | 'iz_birakmadan'
  | 'takipten_kurtul'
  /** Hikâye yönetmeninin (storyDirector) bir yay adımı */
  | 'hikaye';

export interface SagaPath {
  id: string;
  label: string;
  skill: SkillId;
  ability: AbilityId;
  dc: number;
  where: 'disari' | 'burada' | 'baska' | 'her yer';
  hours: number;
  /** Son adımda dövüş çıkar */
  fight?: boolean;
  /** Bu yol seçildiğinde yoldaşların ve tanıkların gördüğü davranış */
  deeds?: Deed[];
}

export interface SagaChoice {
  prompt: string;
  options: { id: string; label: string; deeds: Deed[] }[];
  picked?: string;
}

export interface Saga {
  id: number;
  kind: SagaKind;
  title: string;
  sid: SettlementId;
  giver: string;
  /** Olay, hedef, engel (anlatıcıya giden üç parça) */
  event: string;
  target: string;
  obstacle: string;
  paths: SagaPath[];
  progress: number;
  need: number;
  status: 'teklif' | 'aktif' | 'karar' | 'teslim' | 'bitti' | 'basarisiz';
  createdAt: number;
  expiresAt: number;
  takenAt?: number;
  lie?: { claim: string; truth: string; revealed: boolean; dc: number };
  rival?: { name: string; progress: number; perDay: number };
  choice?: SagaChoice;
  reward: { money: number; lesson?: SkillId; recipe?: string; secret?: boolean; companionTrust?: boolean; faction?: [FactionId, number][] };
  data: {
    groupId?: string; campId?: number; legendId?: string; skill?: SkillId; teacherId?: string; dest?: SettlementId; step?: number; literacy?: boolean; trailRead?: boolean;
    /** İş bitti ama teslim edilmedi: bu ana kadar teslim edilmezse kendiliğinden kapanır (ödülsüz) */
    deliverBy?: number;
    /** storyDirector: yay kimliği ve adım kimliği */
    arc?: string; beat?: string;
    /** Teklif yerleşimin her yerinde (ya da "anywhere" ise her yerde) duyulur */
    anywhere?: boolean;
    /** Serüvenin kişisi (kaçak, tanık) ve giydirilen sürüm; sürüme özel kapanış notları (seçenek kimliğine ya da "basari"ya göre) */
    who?: string; flavor?: string; outro?: Record<string, string>;
    /** Dövüş yolunun son adımındaki düşman (storyDirector) */
    foe?: { kind: Encounter['kind']; label: string; foes: Foe[] };
  };
  log: string[];
}

export interface SagaResult {
  minutes: number;
  text: string;
  diceLogs: { text: string; success: boolean }[];
  encounter?: Encounter;
  deeds?: Deed[];
}

// ---------------------------------------------------------------------------
// Kapanış kancası: bir serüven bittiğinde / düştüğünde başka modüller (storyDirector) haber alır

export type SagaCloseHow = 'basari' | 'kayip' | 'rakip';
type SagaCloseHook = (c: PlayerCharacter, economy: WorldEconomyState, s: Saga, how: SagaCloseHow, now: number) => string[];
const closeHooks: SagaCloseHook[] = [];
export function onSagaClose(h: SagaCloseHook) {
  if (!closeHooks.includes(h)) closeHooks.push(h);
}
function fireClose(c: PlayerCharacter, economy: WorldEconomyState, s: Saga, how: SagaCloseHow, now: number): string[] {
  const out: string[] = [];
  for (const h of closeHooks) out.push(...h(c, economy, s, how, now));
  return out;
}

// ---------------------------------------------------------------------------
// Yardımcılar

function near(economy: WorldEconomyState, sid: SettlementId, x: number, y: number, km: number): boolean {
  const c = settlementCenter(sid);
  return !!c && Math.hypot(c.x - x, c.y - y) * KM_PER_PX <= km;
}

function pick<T>(list: T[]): T | undefined {
  return list.length ? list[rollDie(list.length) - 1] : undefined;
}

function chance(p: number): boolean {
  return rollDie(1000) <= p * 1000;
}

function rivalParty(economy: WorldEconomyState): Saga['rival'] | undefined {
  const parties = economy.guild?.parties ?? [];
  const p = pick(parties);
  if (!p || !chance(0.5)) return undefined;
  return { name: p.name, progress: 0, perDay: 0.12 + rollDie(16) / 100 };
}

function newSaga(c: PlayerCharacter, base: Omit<Saga, 'id' | 'progress' | 'status' | 'log' | 'createdAt' | 'expiresAt'>, now: number, days = 12, status: Saga['status'] = 'teklif'): Saga {
  const p = prog(c);
  p.sagaSeq++;
  return { ...base, id: p.sagaSeq, progress: 0, status, log: [], createdAt: now, expiresAt: now + days * DAY };
}

function fightPathFor(c: PlayerCharacter, dc: number, hours = 3): SagaPath {
  const best = (['kilic', 'balta', 'mizrak', 'yay', 'yumruk'] as SkillId[]).sort((a, b) => skillLevel(c, b) - skillLevel(c, a))[0];
  return { id: 'dovus', label: `dövüşerek (${SKILLS[best].label})`, skill: best, ability: SKILLS[best].ability, dc, where: 'disari', hours, fight: true };
}

// ---------------------------------------------------------------------------
// Şablonlar: dünyanın hâline bakıp bir serüven üretir (uymuyorsa null)

type Gen = (c: PlayerCharacter, economy: WorldEconomyState, sid: SettlementId, now: number) => Saga | null;

const genLegend: Gen = (c, economy, sid, now) => {
  const legs = (economy.nature?.legends ?? []).filter((l) => l.status === 'yaşıyor');
  for (const l of legs) {
    const g = economy.wildlifeGroups.find((w) => w.id === l.groupId && w.count > 0);
    if (!g || !near(economy, sid, g.x, g.y, 30)) continue;
    if (prog(c).sagas.some((s) => s.data.legendId === l.id && (s.status === 'teklif' || s.status === 'aktif' || s.status === 'karar'))) continue;
    const stag = l.kind === 'white_stag';
    const bear = l.kind === 'old_bear';
    return newSaga(c, {
      kind: 'efsane_av',
      title: stag ? `${l.name}'in postu` : `${l.name} avı`,
      sid,
      giver: stag ? 'zengin bir tüccar' : sid === 'camliyuva' ? 'Avcılar Locası' : 'köylülerin yaşlısı',
      event: stag ? `${l.name} yeniden görülmüş` : `${l.name} ${bear ? 'ambarları yıkıyor' : 'sürüleri dağıtıyor'}`,
      target: stag ? `${l.name}'in gümüş boynuzları ve postu` : `${l.name}`,
      obstacle: stag ? 'elfler bu hayvanı kutsal sayar; izi ay ışığında bile zor görülür' : `${l.name} tuzaklardan anlar, yaralıyken daha tehlikelidir`,
      paths: [
        { id: 'iz', label: 'izini sürmek', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 4 },
        { id: 'tuzak', label: 'tuzak kurmak', skill: 'tuzak', ability: 'zeka', dc: 15, where: 'disari', hours: 5 },
        { id: 'hayvan', label: 'yaklaşıp yatıştırmak', skill: 'hayvan', ability: 'sezgi', dc: 16, where: 'disari', hours: 4, deeds: ['merhamet'] },
        fightPathFor(c, 13, 3),
      ],
      need: 3,
      rival: rivalParty(economy),
      choice: bear
        ? { prompt: 'İninde yavruları var.', options: [{ id: 'oldur', label: 'ayıyı öldürmek', deeds: ['cesaret'] }, { id: 'tasi', label: 'yavrularıyla birlikte uzaklara sürmek', deeds: ['merhamet'] }] }
        : stag
          ? { prompt: 'Hayvan karşında, savunmasız.', options: [{ id: 'oldur', label: 'vurup postunu almak', deeds: ['acgozluluk'] }, { id: 'birak', label: 'bırakıp gitmesine izin vermek', deeds: ['merhamet'] }] }
          : undefined,
      reward: { money: stag ? 450 : bear ? 300 : 250, faction: [['avcilar', stag ? -5 : 8]], lesson: 'iz' },
      data: { groupId: g.id, legendId: l.id },
    }, now, 20);
  }
  return null;
};

const genWolves: Gen = (c, economy, sid, now) => {
  const g = economy.wildlifeGroups.find((w) => w.category === 'predator' && w.kind !== 'bear' && w.count >= 2 && (w.hunger > 55 || w.aggression > 45) && near(economy, sid, w.x, w.y, 15));
  if (!g || prog(c).sagas.some((s) => s.data.groupId === g.id && s.status !== 'bitti' && s.status !== 'basarisiz')) return null;
  return newSaga(c, {
    kind: 'kurt_belasi',
    title: `${g.name} ağıllara dadandı`,
    sid,
    giver: 'çobanlar',
    event: `${g.name} geceleri ağıllara iniyor`,
    target: 'sürüyü kovmak ya da yok etmek',
    obstacle: 'aç kurtlar karanlıkta saldırır; sürünün izi dağınık',
    paths: [
      { id: 'iz', label: 'inlerini bulmak', skill: 'iz', ability: 'sezgi', dc: 13, where: 'disari', hours: 3 },
      { id: 'tuzak', label: 'ağıl çevresine tuzak', skill: 'tuzak', ability: 'zeka', dc: 13, where: 'disari', hours: 4 },
      { id: 'gozdagi', label: 'ateş ve gürültüyle korkutup sürmek', skill: 'gozdagi', ability: 'karizma', dc: 14, where: 'disari', hours: 3 },
      fightPathFor(c, 12, 2),
    ],
    need: 2,
    rival: rivalParty(economy),
    reward: { money: 120, faction: [['avcilar', 4]] },
    data: { groupId: g.id },
  }, now, 10);
};

const genPoachers: Gen = (c, economy, sid, now) => {
  if (!['camliyuva', 'yesilkoru', 'altinova', 'sogutcay'].includes(sid)) return null;
  const herds = economy.wildlifeGroups.filter((w) => w.category === 'herbivore' && w.count > 0 && near(economy, sid, w.x, w.y, 25));
  if (!herds.length || !chance(0.35)) return null;
  const liar = chance(0.4);
  return newSaga(c, {
    kind: 'kacak_avci',
    title: 'Kaçak avcıların izinde',
    sid,
    giver: sid === 'yesilkoru' ? 'orman gözcüleri' : 'avcıların başı',
    event: 'ormanda kafası kesilmiş geyikler ve gizli tuzaklar bulunuyor',
    target: 'kaçak avcıları yakalamak ya da durdurmak',
    obstacle: 'tuzaklarını iyi saklıyorlar, avı kara borsada satıyorlar',
    paths: [
      { id: 'iz', label: 'kamplarının izini sürmek', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 4 },
      { id: 'gizlilik', label: 'pusu kurup suçüstü yakalamak', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'disari', hours: 5 },
      { id: 'sokak', label: 'avı satan aracıyı pazarda bulmak', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'her yer', hours: 3 },
      { id: 'ikna', label: 'konuşup bu işten vazgeçirmek', skill: 'ikna', ability: 'karizma', dc: 15, where: 'disari', hours: 2 },
    ],
    need: 3,
    lie: liar ? { claim: 'gözü dönmüş bir haydut çetesi', truth: 'açlıktan kırılan, şehirden kaçmış birkaç köylü ailesi', revealed: false, dc: 14 } : undefined,
    choice: { prompt: 'Kaçak avcılar elinde.', options: [{ id: 'teslim', label: 'muhafızlara teslim etmek', deeds: ['soz_tutmak'] }, { id: 'birak', label: 'uyarıp salıvermek', deeds: ['merhamet'] }] },
    reward: { money: 160, faction: [['avcilar', 10], ['karaborsa', -6]], recipe: 'tuzak_kur' },
    data: {},
  }, now, 14);
};

/**
 * Prosedürel serüven kişisi için ad: yerleşimin (ya da verilen yerleşimin) isim havuzundan,
 * açık bir serüvende ya da bir sakinde kullanılmayan biri. Sabit liste aynı kişiyi tekrar tekrar kaçırıyordu.
 */
function freshSagaName(c: PlayerCharacter, sid: SettlementId, fallback: string[]): string {
  const names = getSettlementContent(sid)?.names;
  const pool = [...(names?.male ?? []), ...(names?.female ?? [])];
  const busy = new Set<string>();
  for (const s of prog(c).sagas) if (s.status !== 'bitti' && s.status !== 'basarisiz') busy.add(s.title);
  const taken = (n: string) => sharesPlayerName(n) || [...busy].some((t) => t.includes(n)) || getNpcProfiles().some((p) => p.name === n);
  const free = pool.filter((n) => !taken(n));
  const base = free.length ? free : fallback.filter((n) => !taken(n));
  return pick(base.length ? base : fallback)!;
}

const genPrisoner: Gen = (c, economy, sid, now) => {
  if (!['altinova', 'camliyuva', 'sogutcay'].includes(sid) || !chance(0.25)) return null;
  const liar = chance(0.45);
  const who = freshSagaName(c, sid, ['Bram Kettle', 'Oren Vashti', 'Tilda Marsh', 'Jory Flint', 'Kestrel Dunn']);
  return newSaga(c, {
    kind: 'kacak_esir',
    title: `Kaçak ${who}`,
    sid,
    giver: 'muhafız komutanlığı',
    event: `${who} adlı mahkûm zincirini kırıp kaçmış`,
    target: `${who}'i geri getirmek`,
    obstacle: 'ormanı iyi biliyor, yardım eden köylüler var',
    paths: [
      { id: 'iz', label: 'ormanda izini sürmek', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 4 },
      { id: 'sokak', label: 'saklandığı yeri söylentilerden bulmak', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'baska', hours: 3 },
      { id: 'ikna', label: 'teslim olmaya ikna etmek', skill: 'ikna', ability: 'karizma', dc: 15, where: 'disari', hours: 2 },
      fightPathFor(c, 12, 2),
    ],
    need: 3,
    lie: liar ? { claim: 'bir katil', truth: `${who} suçsuz; bir soylunun borcunu ödemediği için zindana atılmış`, revealed: false, dc: 15 } : undefined,
    rival: rivalParty(economy),
    choice: { prompt: `${who} karşında, yorgun ve çaresiz.`, options: [{ id: 'getir', label: 'zincire vurup geri götürmek', deeds: ['soz_tutmak'] }, { id: 'birak', label: 'kaçmasına göz yummak', deeds: ['merhamet', 'kanun_cignemek'] }] },
    reward: { money: 200, faction: [['soylular', 6]] },
    data: { who },
  }, now, 12);
};

const genConvoy: Gen = (c, economy, sid, now) => {
  const s = economy.settlements[sid];
  if (!s || (s.foodDaysCover ?? 30) >= 14) return null;
  const from = (['basakbuku', 'sogutcay', 'altinova'] as SettlementId[]).filter((x) => x !== sid && (economy.settlements[x]?.foodDaysCover ?? 0) > 25);
  const dest = pick(from);
  if (!dest) return null;
  return newSaga(c, {
    kind: 'kitlik_kervani',
    title: 'Kıtlık kervanı',
    sid,
    giver: 'yerleşimin yönetimi',
    event: `ambarlar boşalıyor; ${getSettlementName(dest)} tahıl satmaya razı`,
    target: `${getSettlementName(dest)} yerleşiminden tahıl kervanını sağ salim getirmek`,
    obstacle: 'yollarda aç goblinler ve fırsatçı haydutlar var; satıcılar fiyatı yükseltiyor',
    paths: [
      { id: 'pazarlik', label: `${getSettlementName(dest)} çiftçileriyle fiyatta anlaşmak`, skill: 'pazarlik', ability: 'karizma', dc: 13, where: 'baska', hours: 3 },
      { id: 'yon', label: 'kervanı güvenli patikalardan geçirmek', skill: 'yon', ability: 'sezgi', dc: 13, where: 'disari', hours: 5 },
      fightPathFor(c, 12, 4),
    ],
    need: 3,
    reward: { money: 180, faction: [['tuccarlar', 6], ['soylular', 4]], companionTrust: true },
    data: { dest },
  }, now, 16);
};

const genPlague: Gen = (c, economy, sid, now) => {
  const s = economy.settlements[sid];
  if (!s?.crises?.some((x) => x.kind === 'plague')) return null;
  const winter = getGameCalendar(now).season === 'winter';
  return newSaga(c, {
    kind: 'salgin_ilaci',
    title: 'Salgına ilaç',
    sid,
    giver: 'şifahane',
    event: 'salgın şifahaneyi doldurdu, ilaç tükendi',
    target: 'ateş düşüren otları bulup ilacı hazırlamak',
    obstacle: winter ? 'kışın otlar karın altında' : 'otlar ormanın derinlerinde',
    paths: [
      { id: 'otlar', label: 'şifalı otları toplamak', skill: 'otlar', ability: 'zeka', dc: winter ? 16 : 13, where: 'disari', hours: 4 },
      { id: 'simya', label: 'ilacı kaynatmak', skill: 'simya', ability: 'zeka', dc: 14, where: 'burada', hours: 4 },
      { id: 'sifa', label: 'hastalara bakmak', skill: 'sifa', ability: 'sezgi', dc: 13, where: 'burada', hours: 6, deeds: ['yardim'] },
    ],
    need: 3,
    reward: { money: 120, lesson: 'sifa', faction: [['soylular', 3]] },
    data: {},
  }, now, 10);
};

const genGoblins: Gen = (c, economy, sid, now) => {
  const camp = economy.goblinCamps.find((g) => g.nearestCityId === sid && g.population >= 6 && (g.stage === 'raid' || g.stage === 'infiltrate'));
  if (!camp || prog(c).sagas.some((s) => s.data.campId === camp.id && s.status !== 'bitti' && s.status !== 'basarisiz')) return null;
  return newSaga(c, {
    kind: 'goblin_savunma',
    title: `${getSettlementName(sid)} savunması`,
    sid,
    giver: 'köylüler ve muhafızlar',
    event: `${camp.name} kampındaki goblinler ${camp.stage === 'raid' ? 'baskına hazırlanıyor' : 'geceleri ambarlara sızıyor'}`,
    target: 'baskını önlemek',
    obstacle: `${camp.population} kadar goblin${camp.hasHobgoblin ? ' ve başlarında bir hobgoblin' : ''}`,
    paths: [
      { id: 'gizlilik', label: 'kampı gözetleyip planlarını öğrenmek', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'disari', hours: 4 },
      { id: 'ikna', label: 'köylüleri toplayıp savunma kurdurmak', skill: 'ikna', ability: 'karizma', dc: 13, where: 'burada', hours: 3 },
      { id: 'tuzak', label: 'yollara tuzak ve kazık', skill: 'tuzak', ability: 'zeka', dc: 13, where: 'disari', hours: 5 },
      fightPathFor(c, 13, 2),
    ],
    need: 3,
    rival: rivalParty(economy),
    reward: { money: 220, faction: [['soylular', 6]], secret: true },
    data: { campId: camp.id },
  }, now, 9);
};

const genLetter: Gen = (c, economy, sid, now) => {
  if (!['altinova', 'yesilkoru', 'camliyuva'].includes(sid) || skillLevel(c, 'okuma') < 1 || !chance(0.3)) return null;
  const dest = pick(CIVIL.filter((x) => x !== sid))!;
  return newSaga(c, {
    kind: 'gizli_mektup',
    title: 'Mühürlü mektup',
    sid,
    giver: 'soylu bir ailenin kâhyası',
    event: 'okuma bilen, ağzı sıkı birine ihtiyaç var',
    target: `mühürlü bir mektubu ${getSettlementName(dest)} yerleşimine götürüp cevabını okumak`,
    obstacle: 'mektubun içeriği tehlikeli; yolda peşine düşenler olabilir',
    paths: [
      { id: 'yon', label: `mektubu ${getSettlementName(dest)} yerleşimine götürmek`, skill: 'yon', ability: 'sezgi', dc: 10, where: 'baska', hours: 2 },
      { id: 'okuma', label: 'cevabı okuyup şifresini çözmek', skill: 'okuma', ability: 'zeka', dc: 14, where: 'her yer', hours: 2 },
      { id: 'gorgu', label: 'karşı tarafın kâhyasıyla töreye uygun görüşmek', skill: 'gorgu', ability: 'karizma', dc: 13, where: 'baska', hours: 2 },
    ],
    need: 2,
    choice: { prompt: 'Mektubun içinde bir soylunun kirli sırrı var.', options: [{ id: 'teslim', label: 'sırrı saklayıp mektubu teslim etmek', deeds: ['soz_tutmak'] }, { id: 'sat', label: 'sırrı kara borsaya satmak', deeds: ['soz_bozmak', 'acgozluluk'] }] },
    reward: { money: 240, faction: [['soylular', 8]], lesson: 'gorgu' },
    data: { dest, literacy: true },
  }, now, 14);
};

// İz serüvenleri: kampa iz bırakmadan sızmak, bir tanığı takipçilerden kurtarmak
const genInfiltrate: Gen = (c, economy, sid, now) => {
  const camp = economy.goblinCamps.find((g) => g.nearestCityId === sid && g.population >= 4 && near(economy, sid, g.x, g.y, 25));
  if (!camp || !chance(0.35) || prog(c).sagas.some((s) => s.data.campId === camp.id && s.status !== 'bitti' && s.status !== 'basarisiz')) return null;
  return newSaga(c, {
    kind: 'iz_birakmadan',
    title: `${camp.name} kampına iz bırakmadan`,
    sid,
    giver: sid === 'yesilkoru' ? 'orman gözcüleri' : 'muhafız komutanlığı',
    event: `${camp.name} kampındaki goblinlerin ne hazırladığı bilinmiyor`,
    target: 'kampa fark edilmeden sızıp sayılarını ve esirleri öğrenmek',
    obstacle: 'goblinler patikalarındaki yabancı izleri hemen fark eder; iz bırakırsan peşine düşerler (gizli mod önerilir)',
    paths: [
      { id: 'gizlilik', label: 'izlerini örterek kampın kıyısına sızmak', skill: 'gizlilik', ability: 'ceviklik', dc: 15, where: 'disari', hours: 4 },
      { id: 'iz', label: 'nöbet patikalarını okuyup boşluğu bulmak', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 3 },
      { id: 'yon', label: 'rüzgârı ve sırtları kullanıp çevresinden dolanmak', skill: 'yon', ability: 'sezgi', dc: 14, where: 'disari', hours: 4 },
    ],
    need: 3,
    reward: { money: 190, faction: [['soylular', 4]], lesson: 'gizlilik' },
    data: { campId: camp.id },
  }, now, 10);
};

const genShakeOff: Gen = (c, economy, sid, now) => {
  if (!['altinova', 'camliyuva', 'sogutcay', 'basakbuku'].includes(sid) || !chance(0.25)) return null;
  const from = pick(CIVIL.filter((x) => x !== sid && x !== 'yesilkoru'));
  if (!from) return null;
  const who = freshSagaName(c, from, ['Mira Holt', 'Ansel Brook', 'Dorrin Vale', 'Hester Quill']);
  return newSaga(c, {
    kind: 'takipten_kurtul',
    title: `${who}'i takipçilerden kurtar`,
    sid,
    giver: 'yerleşimin yargıcı',
    event: `${who}, ${getSettlementName(from)} yolunda gördüklerine tanıklık edecek; kiralık adamlar peşinde`,
    target: `${who}'i ${getSettlementName(sid)} yerleşimine sağ salim getirmek`,
    obstacle: 'takipçiler iz okumayı bilir; açık yolda yetişirler',
    paths: [
      { id: 'gizlilik', label: 'izleri örterek kırdan götürmek', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'disari', hours: 4 },
      { id: 'iz', label: 'sahte iz bırakıp takipçileri yanıltmak', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 3 },
      { id: 'yon', label: 'dereler ve kayalıklardan iz kaybettirmek', skill: 'yon', ability: 'sezgi', dc: 13, where: 'disari', hours: 4 },
      fightPathFor(c, 13, 2),
    ],
    need: 3,
    reward: { money: 170, faction: [['soylular', 5]], companionTrust: true },
    data: { dest: from, who },
  }, now, 10);
};


// ---------------------------------------------------------------------------
// SERÜVEN SÜRÜMLERİ: aynı tür serüven tekrar geldiğinde başka bir başlangıç, işleyiş ve sonla gelir.
// Seçim oyuncunun görmediği sürümden yapılır (prog.sagaSeen); hepsi görüldüyse en eskisine döner.
// Seçenek kimlikleri (getir/birak/teslim…) aynı kalır, çünkü dünya sonuçları onlara bağlı; değişen
// başlangıç, yollar, engel, seçeneklerin anlamı ve kapanış notudur.

interface SagaFlavor {
  id: string;
  apply: (s: Saga, c: PlayerCharacter) => void;
}

const SAGA_FLAVORS: Partial<Record<Saga['kind'], SagaFlavor[]>> = {
  kacak_esir: [
    {
      id: 'aile',
      apply: (s, c) => {
        const who = s.data.who ?? 'mahkûm';
        s.giver = 'zindan bekçisi';
        s.event = `${who} zindandan kaçmış; söylentiye göre doğum yapmak üzere olan karısını görmeye gitti`;
        s.obstacle = 'köylüler ona acıyor, kapılarını açıyorlar; ama zindanbaşı örnek olsun diye onu istiyor';
        s.paths = [
          { id: 'iz', label: 'karısının köyüne giden patikayı izlemek', skill: 'iz', ability: 'sezgi', dc: 13, where: 'disari', hours: 3 },
          { id: 'sokak', label: 'ebeyi ve komşuları konuşturmak', skill: 'sokak', ability: 'karizma', dc: 13, where: 'baska', hours: 2 },
          { id: 'ikna', label: 'doğumdan sonra teslim olmaya razı etmek', skill: 'ikna', ability: 'karizma', dc: 14, where: 'disari', hours: 2, deeds: ['merhamet'] },
          fightPathFor(c, 12, 2),
        ];
        s.choice = { prompt: `${who} beşiğin başında; bebeği kucağında, seni görünce donup kaldı.`, options: [{ id: 'getir', label: 'yine de zincire vurup götürmek', deeds: ['soz_tutmak'] }, { id: 'birak', label: 'görmezden gelip ailesiyle bırakmak', deeds: ['merhamet', 'kanun_cignemek'] }] };
        s.data.outro = { getir: `${who} götürülürken karısının çığlığı köyün sonuna kadar duyuldu.`, birak: `Zindanbaşına ${who}'in izini kaybettiğini söyledin; köyde biri kapına taze ekmek bıraktı.` };
      },
    },
    {
      id: 'odul_avcilari',
      apply: (s, c) => {
        const who = s.data.who ?? 'mahkûm';
        s.giver = 'bir soylunun kâhyası';
        s.event = `${who} kaçalı üç gün oldu; başına konan ödül yüzünden iki ödül avcısı da peşinde`;
        s.obstacle = `ödül avcıları ${who}'i ölü getirmeyi daha kolay buluyor; onlardan önce yetişmek gerek`;
        s.paths = [
          { id: 'iz', label: 'ödül avcılarının izini sürüp önlerine geçmek', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 4 },
          { id: 'yalan', label: 'ödül avcılarını yanlış yöne yollamak', skill: 'yalan', ability: 'karizma', dc: 13, where: 'disari', hours: 1, deeds: ['yalan'] },
          { id: 'gizlilik', label: 'gece kamplarını geçip kaçağa ulaşmak', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'disari', hours: 3 },
          fightPathFor(c, 13, 2),
        ];
        s.choice = { prompt: `${who} bir kayanın dibinde, yaralı; ödül avcılarının sesleri yaklaşıyor.`, options: [{ id: 'getir', label: 'sağ olarak kâhyaya teslim etmek', deeds: ['soz_tutmak'] }, { id: 'birak', label: 'nehre kadar götürüp bir salla göndermek', deeds: ['merhamet', 'kanun_cignemek'] }] };
        s.data.outro = { getir: `${who}'i sağ teslim ettin; ödül avcıları eli boş dönünce adını kara listeye yazdılar.`, birak: `${who} salın üstünde el salladı; ödül avcıları günlerce boşuna aradı.` };
      },
    },
  ],
  takipten_kurtul: [
    {
      id: 'mektup',
      apply: (s) => {
        const who = s.data.who ?? 'tanık';
        s.giver = 'bir lonca kâtibi';
        s.event = `${who} bir soylunun hesap defterinden kopardığı sayfaları taşıyor; defterin sahibi adamlarını salmış`;
        s.obstacle = 'takipçiler atlı; ama sayfalar ıslanırsa ya da kaybolursa her şey boşa gider';
        s.paths = [
          { id: 'gizlilik', label: 'gündüz saklanıp gece yol almak', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'disari', hours: 5 },
          { id: 'iz', label: 'atlıların izinden yollarını tahmin etmek', skill: 'iz', ability: 'sezgi', dc: 13, where: 'disari', hours: 3 },
          { id: 'sokak', label: 'bir kervana karışıp göz önünde saklanmak', skill: 'sokak', ability: 'karizma', dc: 14, where: 'disari', hours: 4 },
        ];
        s.data.outro = { basari: `${who} sayfaları yargıca uzattığında ellerinin titremesi ancak durdu.` };
      },
    },
    {
      id: 'cocuk_tanik',
      apply: (s, c) => {
        const who = s.data.who ?? 'tanık';
        s.event = `${who} küçük kardeşiyle birlikte bir cinayete tanık oldu; ikisi de korkudan konuşamıyor, peşlerinde iki kiralık adam var`;
        s.obstacle = 'yanında küçük bir çocukla hızlı gidemezsin; çocuk ağlarsa yeriniz belli olur';
        s.paths = [
          { id: 'gizlilik', label: 'çocuğu sakinleştirip sessizce ilerlemek', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'disari', hours: 4 },
          { id: 'hayvan', label: 'bir köylüden eşek alıp çocuğu taşımak', skill: 'hayvan', ability: 'sezgi', dc: 12, where: 'disari', hours: 3 },
          { id: 'yon', label: 'kısa ama zorlu sırt yolunu seçmek', skill: 'yon', ability: 'sezgi', dc: 14, where: 'disari', hours: 3 },
          fightPathFor(c, 13, 2),
        ];
        s.data.outro = { basari: `Kapıdan girdiğinizde ${who}'in kardeşi ilk kez güldü ve sana bir çakıl taşı hediye etti.` };
      },
    },
  ],
  kacak_avci: [
    {
      id: 'kurk_tuccari',
      apply: (s) => {
        s.event = 'pazarda mevsimi olmadığı halde taze kürkler satılıyor; ormanda yavrulu dişiler ölü bulunuyor';
        s.obstacle = 'avcılar yalnızca araç; asıl para kürk tüccarının kesesinde';
        s.paths = [
          { id: 'sokak', label: 'kürklerin kimden geldiğini pazarda izlemek', skill: 'sokak', ability: 'sezgi', dc: 13, where: 'her yer', hours: 3 },
          { id: 'iz', label: 'derilerin yüzüldüğü kampı bulmak', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 4 },
          { id: 'pazarlik', label: 'alıcı kılığında tüccarla pazarlığa oturmak', skill: 'pazarlik', ability: 'karizma', dc: 14, where: 'her yer', hours: 2, deeds: ['yalan'] },
        ];
        s.choice = { prompt: 'Kürk tüccarı ve kiraladığı iki avcı elinde.', options: [{ id: 'teslim', label: 'hepsini muhafızlara teslim etmek', deeds: ['soz_tutmak'] }, { id: 'birak', label: 'avcıları bırakıp yalnızca tüccarı ihbar etmek', deeds: ['merhamet'] }] };
        s.data.outro = { teslim: 'Tüccarın deposundan çıkan kürkler meydanda yakıldı.', birak: 'Avcılar sana teşekkür edip kuzeye gitti; tüccarın dükkânı mühürlendi.' };
      },
    },
    {
      id: 'zehirli_yem',
      apply: (s) => {
        s.event = 'su başlarında zehirli yem bulunuyor; geyiklerle birlikte köpekler ve bir çocuk da hastalandı';
        s.obstacle = 'zehir kokusuz; yemi kimin bıraktığını gören yok';
        s.paths = [
          { id: 'otlar', label: 'zehrin hangi bitkiden yapıldığını bulmak', skill: 'otlar', ability: 'zeka', dc: 13, where: 'disari', hours: 2 },
          { id: 'iz', label: 'yemi bırakanın izini sürmek', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 4 },
          { id: 'gizlilik', label: 'su başında gece beklemek', skill: 'gizlilik', ability: 'ceviklik', dc: 14, where: 'disari', hours: 5 },
        ];
        s.choice = { prompt: 'Zehri bırakan elinde; yanında zehir torbaları var.', options: [{ id: 'teslim', label: 'muhafızlara teslim etmek', deeds: ['soz_tutmak'] }, { id: 'birak', label: 'zehirleri yakıp onu kovmak', deeds: ['merhamet'] }] };
        s.data.outro = { basari: 'Su başları temizlendi; hasta çocuk da iyileşiyor.' };
      },
    },
  ],
  iz_birakmadan: [
    {
      id: 'esir_sayimi',
      apply: (s) => {
        s.event = s.event.replace('ne hazırladığı bilinmiyor', 'yanında esir tuttuğu söyleniyor; kaç kişi oldukları bilinmeden kurtarma planlanamaz');
        s.target = 'kampa fark edilmeden yaklaşıp esirlerin sayısını ve tutuldukları yeri öğrenmek';
        s.paths = [
          { id: 'gizlilik', label: 'çalılıklardan sürünerek ağıllara bakmak', skill: 'gizlilik', ability: 'ceviklik', dc: 15, where: 'disari', hours: 4 },
          { id: 'iz', label: 'esirlerin su taşıdığı patikayı bulmak', skill: 'iz', ability: 'sezgi', dc: 14, where: 'disari', hours: 3 },
          { id: 'hayvan', label: 'kampın köpeklerini rüzgâr altından atlatmak', skill: 'hayvan', ability: 'sezgi', dc: 14, where: 'disari', hours: 3 },
        ];
        s.data.outro = { basari: 'Esirlerin sayısı ve yeri artık biliniyor; kurtarma için muhafızlar plan yapmaya başladı.' };
      },
    },
    {
      id: 'sef_toplantisi',
      apply: (s) => {
        s.event = s.event.replace('ne hazırladığı bilinmiyor', 'başka kamplardan elçiler aldığı görülmüş; bir şeyler planlıyorlar');
        s.target = 'şeflerin toplantısına yaklaşıp ne konuştuklarını duymak';
        s.obstacle = 'toplantı ateşinin çevresi aydınlık; goblinlerin kırık sözlerini anlamak için çok yaklaşmak gerekiyor';
        s.paths = [
          { id: 'gizlilik', label: 'ateşin gölgesinde bir kayanın ardına sızmak', skill: 'gizlilik', ability: 'ceviklik', dc: 16, where: 'disari', hours: 3 },
          { id: 'iz', label: 'elçilerin geldiği yönleri izlerden okumak', skill: 'iz', ability: 'sezgi', dc: 13, where: 'disari', hours: 3 },
          { id: 'gozdagi', label: 'yakalanan bir goblini korkutup konuşturmak', skill: 'gozdagi', ability: 'karizma', dc: 14, where: 'disari', hours: 2 },
        ];
        s.data.outro = { basari: 'Şeflerin bir baskın için güç birleştirdiğini öğrendin; muhafızlar surlara nöbetçi ekledi.' };
      },
    },
  ],
  kurt_belasi: [
    {
      id: 'yarali_lider',
      apply: (s) => {
        s.event = s.event + '; çobanlar sürünün başında topallayan, oklanmış bir dişi kurt gördüklerini söylüyor';
        s.obstacle = 'yaralı lider avlanamadığı için sürü kolay lokmaya, ağıllara yöneldi';
        s.paths = [
          { id: 'iz', label: 'kanlı izden ini bulmak', skill: 'iz', ability: 'sezgi', dc: 12, where: 'disari', hours: 3 },
          { id: 'hayvan', label: 'yaralı dişiye yaklaşıp oku çıkarmak', skill: 'hayvan', ability: 'sezgi', dc: 15, where: 'disari', hours: 3, deeds: ['merhamet'] },
          { id: 'tuzak', label: 'ağılın çevresine tuzak kurmak', skill: 'tuzak', ability: 'zeka', dc: 13, where: 'disari', hours: 4 },
        ];
        s.data.outro = { basari: 'Sürü ağıllardan uzaklaştı; çobanlar bir süre sonra ormanda iyileşmiş bir dişi kurdun uluduğunu duydu.' };
      },
    },
  ],
};

/** Yeni serüvene oyuncunun en az gördüğü sürümü giydirir */
function flavorSaga(c: PlayerCharacter, s: Saga) {
  const list = SAGA_FLAVORS[s.kind];
  if (!list?.length) return;
  const p = prog(c) as ReturnType<typeof prog> & { sagaSeen?: Record<string, string[]> };
  const seenAll = (p.sagaSeen ??= {});
  const seen = seenAll[s.kind] ?? [];
  const opts = ['temel', ...list.map((f) => f.id)];
  const unseen = opts.filter((o) => !seen.includes(o));
  const pickId = unseen.length ? unseen[rollDie(unseen.length) - 1] : [...opts].sort((a, b) => seen.indexOf(a) - seen.indexOf(b))[0];
  seenAll[s.kind] = [...seen.filter((x) => x !== pickId), pickId];
  if (pickId === 'temel') return;
  list.find((f) => f.id === pickId)!.apply(s, c);
  s.data.flavor = pickId;
}

const GENERATORS: Gen[] = [genGoblins, genPlague, genConvoy, genLegend, genWolves, genInfiltrate, genPoachers, genPrisoner, genShakeOff, genLetter];

/** İz serüvenlerinde gizli mod ve okunmuş izler zarı değiştirir */
function sagaTrailMod(s: Saga, path: SagaPath, c: PlayerCharacter): { extra: number; note: string } {
  const sneak = isStealth(c);
  if ((s.kind === 'iz_birakmadan' || s.kind === 'takipten_kurtul') && (path.skill === 'gizlilik' || path.skill === 'iz' || path.skill === 'yon')) {
    return sneak ? { extra: 2, note: 'Gizli modda olduğun için izlerin seni ele vermedi (+2).' } : { extra: -3, note: 'Gizli modda değilsin; bıraktığın izler işi zorlaştırdı (-3).' };
  }
  if ((s.kind === 'kacak_esir' || s.kind === 'kacak_avci') && path.id === 'iz' && s.data.trailRead) return { extra: 2, note: 'Daha önce okuduğun izler yolu gösteriyor (+2).' };
  if (s.kind === 'kacak_avci' && path.id === 'gizlilik' && sneak) return { extra: 2, note: 'Gizli modda pusuya iz bırakmadan yerleştin (+2).' };
  return { extra: 0, note: '' };
}

/** Kaçak ya da kaçak avcı serüveni sürerken arazide okunabilecek izleri (iz okuma) */
export function sagaTracks(c: PlayerCharacter, k: PlayerKnowledge): string[] {
  const out: string[] = [];
  if (k.currentSettlement) return out;
  for (const s of prog(c).sagas) {
    if (s.status !== 'aktif' || (s.kind !== 'kacak_esir' && s.kind !== 'kacak_avci')) continue;
    const ctr = settlementCenter(s.sid);
    if (!ctr || Math.hypot(ctr.x - k.x, ctr.y - k.y) * KM_PER_PX > 25) continue;
    const a = (s.id * 2.399) % (Math.PI * 2);
    const dir = directionLabel(Math.cos(a), Math.sin(a));
    out.push(s.kind === 'kacak_esir' ? `[S${s.id}] Kaçağın izleri: kırık zincir halkasının sürtündüğü bir taş, aceleyle basılmış çıplak ayak izleri ${dir} yönüne gidiyor.` : `[S${s.id}] Kaçak avcıların izleri: sürüklenmiş bir geyik, gizlenmiş tuzak ipleri, ${dir} yönüne giden birkaç kişilik iz.`);
    if (!s.data.trailRead) {
      s.data.trailRead = true;
      progressChanged();
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Kendi serüvenleri: ustalık sınavı, ağır yaranın ilacı

export function offerMasteryTrial(c: PlayerCharacter, _economy: WorldEconomyState, t: Teacher, skill: SkillId, sid: string, now: number): string | null {
  const p = prog(c);
  if (p.trials[skill]) return null;
  p.trials[skill] = 'teklif';
  const s = newSaga(c, {
    kind: 'ustalik_sinavi',
    title: `${SKILLS[skill].label} ustalık sınavı`,
    sid: sid as SettlementId,
    giver: t.name,
    event: `${t.name} seni sınamaya razı oldu`,
    target: `${SKILLS[skill].label} becerinde ustalığını kanıtlamak`,
    obstacle: 'usta kolay beğenmez; üç zorlu sınav',
    paths: [{ id: 'sinav', label: 'sınava girmek', skill, ability: SKILLS[skill].ability, dc: 18, where: 'burada', hours: 4 }],
    need: 3,
    reward: { money: 0 },
    data: { skill, teacherId: t.id },
  }, now, 60, 'aktif');
  p.sagas.push(s);
  progressChanged();
  return `USTALIK SINAVI: ${t.name} seni ustalık sınavına çağırdı ([S${s.id}] "seruven" yol "sinav"). Geçersen ${SKILLS[skill].label} becerinde en yüksek düzeylere ilerleyebilirsin.`;
}

function ensureCureSaga(c: PlayerCharacter, now: number): string | null {
  const p = prog(c);
  if (!p.wounds.some((w) => w.severity === 2)) return null;
  if (p.sagas.some((s) => s.kind === 'sifa_arayisi' && (s.status === 'aktif' || s.status === 'teslim'))) return null;
  const winter = getGameCalendar(now).season === 'winter';
  const s = newSaga(c, {
    kind: 'sifa_arayisi',
    title: 'Ağır yaranın ilacı',
    sid: 'yesilkoru' as SettlementId,
    giver: 'kendi bedenin',
    event: 'ağır yaran sıradan bakımla geçmiyor',
    target: 'dağlarda kışın açan kar çiçeğinden merhem ya da usta bir şifacının bakımı',
    obstacle: winter ? 'kar çiçeği karlı yamaçlarda, soğukta aranır' : 'kar çiçeği yalnızca kışın açar; yazın usta şifacı gerekir',
    paths: [
      { id: 'otlar', label: 'kar çiçeği aramak (dağlarda, kışın)', skill: 'otlar', ability: 'zeka', dc: winter ? 14 : 20, where: 'disari', hours: 5 },
      { id: 'sifa', label: 'şifahanede usta şifacıyla tedavi', skill: 'sifa', ability: 'sezgi', dc: 15, where: 'her yer', hours: 6 },
    ],
    need: 2,
    reward: { money: 0 },
    data: {},
  }, now, 365, 'aktif');
  p.sagas.push(s);
  return `ŞİFA ARAYIŞI: Ağır yaran için bir çare aramalısın ([S${s.id}]: kışın dağlarda kar çiçeği ya da bir şifahanede usta şifacı).`;
}

// ---------------------------------------------------------------------------
// Günlük adım: üretim, rakipler, süre dolumu

export function stepSagas(c: PlayerCharacter, economy: WorldEconomyState, now: number): string[] {
  const p = prog(c);
  const notes: string[] = [];
  const cure = ensureCureSaga(c, now);
  if (cure) notes.push(cure);
  for (const s of p.sagas) {
    if (s.status === 'bitti' || s.status === 'basarisiz') continue;
    // Rakip parti ilerler
    if (s.rival && (s.status === 'teklif' || s.status === 'aktif')) {
      s.rival.progress += s.status === 'teklif' ? s.rival.perDay / 2 : s.rival.perDay;
      if (s.rival.progress >= s.need) {
        const was = s.status;
        s.status = 'basarisiz';
        applyOutcome(c, economy, s, 'rakip', now);
        if (was === 'aktif') notes.push(`SERÜVEN: ${s.rival.name} partisi "${s.title}" işini senden önce bitirdi; ödülü onlar aldı.`);
        notes.push(...fireClose(c, economy, s, 'rakip', now));
        continue;
      }
    }
    // Bitmiş ama teslim edilmemiş iş: 7 gün içinde teslim edilmezse haber başka yoldan ulaşır, ödül verilmez
    if (s.status === 'teslim' && s.kind !== 'hikaye') {
      s.data.deliverBy ??= now + 7 * DAY;
      if (s.data.deliverBy <= now) {
        s.status = 'bitti';
        applyOutcome(c, economy, s, 'basari', now);
        shiftReputation(economy, s.sid, 1);
        notes.push(`SERÜVEN: "${s.title}" işini bitirmiştin ama ${getSettlementName(s.sid)} yerleşimine dönüp haber vermedin; haber başka yoldan ulaştı, ödül verilmedi.`);
        notes.push(...fireClose(c, economy, s, 'basari', now));
      }
      continue;
    }
    if (s.expiresAt <= now && s.status !== 'teslim') {
      const was = s.status;
      s.status = 'basarisiz';
      applyOutcome(c, economy, s, 'kayip', now);
      if (was !== 'teklif' && s.kind !== 'hikaye') notes.push(`SERÜVEN: "${s.title}" için vakit doldu; iş yarım kaldı.`);
      notes.push(...fireClose(c, economy, s, 'kayip', now));
    }
  }
  // Eski kayıtları budama
  if (p.sagas.length > 40) p.sagas = p.sagas.filter((s, i, a) => (s.status !== 'bitti' && s.status !== 'basarisiz') || i >= a.length - 20);
  // Üretim: yerleşim başına en çok 2 açık teklif, 3 günde bir
  for (const sid of CIVIL) {
    if (!economy.settlements[sid]) continue;
    if ((p.sagaGen[sid] ?? 0) > now - 3 * DAY) continue;
    p.sagaGen[sid] = now;
    const open = p.sagas.filter((s) => s.sid === sid && s.status === 'teklif').length;
    const allOpen = p.sagas.filter((s) => s.status === 'teklif').length;
    if (open >= 2 || allOpen >= 8) continue;
    for (const g of GENERATORS) {
      const s = g(c, economy, sid, now);
      if (s && !p.sagas.some((x) => x.status === 'teklif' && x.kind === s.kind && x.sid === sid)) {
        flavorSaga(c, s);
        p.sagas.push(s);
        break;
      }
    }
  }
  progressChanged();
  return notes;
}

// ---------------------------------------------------------------------------
// Sonuçlar dünyayı değiştirir

type OutcomeKind = 'basari' | 'kayip' | 'rakip';

function applyOutcome(c: PlayerCharacter, economy: WorldEconomyState, s: Saga, how: OutcomeKind, now: number): string[] {
  const notes: string[] = [];
  const st = economy.settlements[s.sid];
  const picked = s.choice?.picked;
  const solved = how !== 'kayip';
  switch (s.kind) {
    case 'efsane_av': {
      const leg = economy.nature?.legends.find((l) => l.id === s.data.legendId);
      const g = economy.wildlifeGroups.find((w) => w.id === s.data.groupId);
      if (solved && leg && (how === 'rakip' || picked === 'oldur' || !s.choice)) {
        leg.status = 'öldü';
        leg.until = now;
        if (g) g.count = Math.max(0, g.count - 1);
        if (leg.kind === 'white_stag' && how === 'basari') notes.push(shiftFaction(c, 'elfler', -30) ?? 'Elfler bunu duyunca öfkelenecek.');
      } else if (solved && leg && (picked === 'tasi' || picked === 'birak')) {
        if (g) {
          g.calmUntilMinutes = now + 120 * DAY;
          g.aggression = 5;
        }
        if (leg.kind === 'white_stag') notes.push(shiftFaction(c, 'elfler', 15) ?? '');
      }
      break;
    }
    case 'kurt_belasi': {
      const g = economy.wildlifeGroups.find((w) => w.id === s.data.groupId);
      if (g && solved) {
        g.count = Math.max(0, g.count - 2);
        g.calmUntilMinutes = now + 30 * DAY;
        g.hunger = 30;
      } else if (st && !solved) st.stocks.et = Math.max(0, st.stocks.et - 25);
      break;
    }
    case 'kacak_avci': {
      if (!solved || picked === 'birak') {
        // Yakalanmayan kaçak avcılar: av azalır, et pahalanır
        for (const g of economy.wildlifeGroups.filter((w) => w.category === 'herbivore' && near(economy, s.sid, w.x, w.y, 25))) g.count = Math.max(1, g.count - (solved ? 1 : 2));
        if (st?.priceIndex) st.priceIndex.et = Math.min(3, (st.priceIndex.et ?? 1) * (solved ? 1.05 : 1.15));
        if (!solved) pushWorldEvent(economy, 'wildlife_famine', now, 'Kaçak avcılar', `${getSettlementName(s.sid)} ormanlarında av azaldı; et pahalanıyor.`, s.sid);
      }
      break;
    }
    case 'kitlik_kervani': {
      if (st && solved) {
        st.stocks.tahil += 160;
        st.unrest = Math.max(0, (st.unrest ?? 0) - 12);
        st.happiness = Math.min(100, st.happiness + 6);
      } else if (st) st.unrest = Math.min(100, (st.unrest ?? 0) + 6);
      break;
    }
    case 'salgin_ilaci': {
      const cr = st?.crises?.find((x) => x.kind === 'plague');
      if (cr && solved) cr.untilMinutes = Math.min(cr.untilMinutes, now + DAY);
      if (st && solved) st.happiness = Math.min(100, st.happiness + 5);
      break;
    }
    case 'goblin_savunma': {
      const camp = economy.goblinCamps.find((g) => g.id === s.data.campId);
      if (camp && solved) {
        camp.population = Math.max(0, Math.round(camp.population * 0.65));
        camp.stage = undefined;
        if (st) st.happiness = Math.min(100, st.happiness + 4);
      } else if (st && !solved) st.happiness = Math.max(0, st.happiness - 4);
      break;
    }
    default:
      break;
  }
  return notes.filter(Boolean);
}

// ---------------------------------------------------------------------------
// Oyuncunun eylemleri ("seruven")

export type SagaOp = 'kabul' | 'yol' | 'sorgula' | 'karar' | 'teslim' | 'birak';

function findSaga(list: Saga[], want: string | undefined): Saga | undefined {
  if (!want) return list.length === 1 ? list[0] : undefined;
  const n = Number(String(want).replace(/[^0-9]/g, ''));
  if (Number.isFinite(n) && n > 0) {
    const s = list.find((x) => x.id === n);
    if (s) return s;
  }
  const f = fold(want);
  return list.find((s) => fold(s.title).includes(f) || f.includes(fold(s.title))) ?? (list.length === 1 ? list[0] : undefined);
}

/** Teklifin görüldüğü yer: hanın, pazarın ya da yönetimin önünde */
function offerVisible(k: PlayerKnowledge, s: Saga): boolean {
  const lm = getPlace(k);
  if (s.kind === 'hikaye') return !!s.data.anywhere || k.currentSettlement === s.sid;
  return k.currentSettlement === s.sid && (lm === 'tavern' || lm === 'market' || lm === 'manor' || lm === 'walls' || lm === 'hunters' || lm === 'infirmary' || lm === 'grove');
}

function placeOk(k: PlayerKnowledge, s: Saga, p: SagaPath): string | null {
  const sid = k.currentSettlement;
  if (p.where === 'her yer') return null;
  if (p.where === 'disari') return sid ? 'Bu iş yerleşimin dışında, arazide yapılır.' : null;
  if (p.where === 'burada') return sid === s.sid ? null : `Bu iş ${getSettlementName(s.sid)} içinde yapılır.`;
  const dest = s.data.dest;
  if (dest) return sid === dest ? null : `Bu iş ${getSettlementName(dest)} yerleşiminde yapılır.`;
  return sid && sid !== s.sid ? null : `Bu iş başka bir yerleşimde (${getSettlementName(s.sid)} dışında) yapılır.`;
}

function pickPath(s: Saga, want: string | undefined, c: PlayerCharacter): SagaPath | undefined {
  if (!want) return s.paths.length === 1 ? s.paths[0] : [...s.paths].sort((a, b) => skillLevel(c, b.skill) - skillLevel(c, a.skill))[0];
  const f = fold(want);
  return (
    s.paths.find((p) => p.id === f || p.skill === f) ??
    s.paths.find((p) => fold(p.label).includes(f) || f.includes(p.id) || fold(SKILLS[p.skill].label).startsWith(f.slice(0, 4)))
  );
}

function sagaFoe(s: Saga): Encounter {
  const foes: Foe[] = [];
  let label = '';
  let kind: Encounter['kind'] = 'beast';
  if (s.data.foe) {
    kind = s.data.foe.kind;
    label = s.data.foe.label;
    foes.push(...s.data.foe.foes.map((f) => ({ ...f })));
  } else if (s.kind === 'efsane_av') {
    foes.push({ name: s.target.replace(/'in.*$/, ''), hp: 40, maxHp: 40, ac: 13, atk: 6, dmg: [2, 6], state: 'ayakta' });
    label = `${s.target} karşında`;
  } else if (s.kind === 'kurt_belasi') {
    for (let i = 0; i < 3; i++) foes.push({ name: `kurt ${i + 1}`, hp: 11, maxHp: 11, ac: 13, atk: 4, dmg: [1, 6], state: 'ayakta' });
    label = 'aç kurt sürüsü ağılın dibinde';
  } else if (s.kind === 'goblin_savunma' || s.kind === 'kitlik_kervani') {
    kind = 'goblin';
    for (let i = 0; i < 4; i++) foes.push({ name: `goblin ${i + 1}`, hp: 7, maxHp: 7, ac: 13, atk: 4, dmg: [1, 6], state: 'ayakta' });
    label = s.kind === 'kitlik_kervani' ? 'kervanın önünü kesen goblinler' : 'baskına gelen goblin öncüleri';
  } else {
    kind = 'patrol';
    foes.push({ name: 'kaçak', hp: 12, maxHp: 12, ac: 12, atk: 3, dmg: [1, 6], state: 'ayakta' });
    label = 'köşeye sıkışmış kaçak, elinde bir bıçak';
  }
  return { kind, label, hostile: true, fighting: false, round: 0, foes, fleeDc: 12, talkDc: kind === 'patrol' ? 13 : kind === 'goblin' ? 16 : null, sagaId: s.id };
}

export function resolveSagaAction(
  op: SagaOp,
  want: string | undefined,
  extra: { yol?: string; secim?: string },
  k: PlayerKnowledge,
  economy: WorldEconomyState,
  c: PlayerCharacter,
  now: number
): SagaResult {
  const p = prog(c);
  const logs: SagaResult['diceLogs'] = [];
  if (op === 'kabul') {
    const offers = p.sagas.filter((s) => s.status === 'teklif' && offerVisible(k, s));
    const s = findSaga(offers, want);
    if (!s) return { minutes: 0, text: offers.length ? `SERÜVEN (motor): Hangisi? ${offers.map((x) => `[S${x.id}] ${x.title}`).join('; ')}.` : 'SERÜVEN (motor): Burada sana önerilen bir serüven yok (han, pazar ya da yönetim binasında duyulur).', diceLogs: logs };
    if (s.kind !== 'hikaye' && p.sagas.filter((x) => x.status === 'aktif' || x.status === 'karar').filter((x) => x.kind !== 'sifa_arayisi' && x.kind !== 'ustalik_sinavi' && x.kind !== 'hikaye').length >= 3) {
      return { minutes: 0, text: 'SERÜVEN (motor): Zaten üç serüvenin var; önce birini bitir ya da bırak.', diceLogs: logs };
    }
    if (s.data.literacy && skillLevel(c, 'okuma') < 1) return { minutes: 1, text: 'SERÜVEN (motor): Bu iş için okuma yazma bilmek gerekiyor.', diceLogs: logs };
    s.status = 'aktif';
    s.takenAt = now;
    s.expiresAt = Math.max(s.expiresAt, now + 7 * DAY);
    const notes: string[] = [];
    if (s.lie && (hasPerk(c, 'sokak_kulagi') || hasPerk(c, 'ruh_sezisi'))) {
      s.lie.revealed = true;
      notes.push(`Anlatılanda bir tuhaflık seziyorsun: söylendiği gibi ${s.lie.claim} değil; gerçekte ${s.lie.truth}.`);
    }
    if (s.rival) notes.push(`${s.rival.name} partisi de bu işin peşinde; acele etmelisin.`);
    if (s.kind === 'takipten_kurtul') {
      startSagaPursuit(c, 'avci', 'kiralık takipçiler', now, { known: true, distKm: 5 });
      notes.push('Kiralık takipçiler tanığın izinde; yola çıkınca peşinize düşecekler.');
    }
    return {
      minutes: 5,
      text: `SERÜVEN (motor): "${s.title}" işini üstlendin (${s.giver}). Olay: ${s.event}. Hedef: ${s.target}. Engel: ${s.obstacle}. Yollar: ${s.paths.map((x) => `${x.id} = ${x.label} (${SKILLS[x.skill].label})`).join('; ')}. Ödül: ${rewardText(s)}. ${notes.join(' ')}`.trim(),
      diceLogs: logs,
    };
  }
  const mine = p.sagas.filter((s) => s.status === 'aktif' || s.status === 'karar' || s.status === 'teslim');
  const s = findSaga(mine, want);
  if (!s) return { minutes: 0, text: mine.length ? `SERÜVEN (motor): Hangisi? ${mine.map((x) => `[S${x.id}] ${x.title}`).join('; ')}.` : 'SERÜVEN (motor): Üstlendiğin bir serüven yok.', diceLogs: logs };

  if (op === 'birak') {
    s.status = 'basarisiz';
    applyOutcome(c, economy, s, 'kayip', now);
    if (s.kind === 'ustalik_sinavi' && s.data.skill) delete p.trials[s.data.skill];
    const closeNotes = fireClose(c, economy, s, 'kayip', now);
    progressChanged();
    return { minutes: 1, text: `SERÜVEN (motor): "${s.title}" işini bıraktın. ${closeNotes.join(' ')}`.trim(), diceLogs: logs };
  }

  if (op === 'sorgula') {
    if (!s.lie) return { minutes: 15, text: `SERÜVEN (motor): Sorup soruşturdun; anlatılanlar doğru görünüyor.`, diceLogs: logs };
    if (s.lie.revealed) return { minutes: 2, text: `SERÜVEN (motor): Gerçeği zaten biliyorsun: ${s.lie.truth}.`, diceLogs: logs };
    const useRuh = skillLevel(c, 'ruh') > skillLevel(c, 'sokak');
    const chk = skillCheck(c, useRuh ? 'ruh' : 'sokak', 'sezgi', s.lie.dc, now, { label: 'Gerçeği sezmek', words: ['sezdin', 'anlayamadın'] });
    logs.push(chk.log);
    if (chk.ok) s.lie.revealed = true;
    return {
      minutes: 60,
      text: `SERÜVEN (motor): ${chk.ok ? `Kulak kabartıp soruşturdun ve gerçeği öğrendin: söylendiği gibi ${s.lie.claim} değil; ${s.lie.truth}.` : 'Soruşturdun ama kimse bir şey söylemedi; anlatılanın arkasında bir şey var mı, bilemedin.'} ${chk.notes.join(' ')}`.trim(),
      diceLogs: logs,
    };
  }

  if (op === 'karar') {
    if (s.status !== 'karar' || !s.choice) return { minutes: 0, text: `SERÜVEN (motor): "${s.title}" için şimdi verilecek bir karar yok.`, diceLogs: logs };
    const f = fold(extra.secim ?? '');
    const opt = s.choice.options.find((o) => o.id === f || fold(o.label).includes(f) || f.includes(o.id)) ?? undefined;
    if (!opt) return { minutes: 0, text: `SERÜVEN (motor): Seçenekler: ${s.choice.options.map((o) => `${o.id} = ${o.label}`).join('; ')}.`, diceLogs: logs };
    s.choice.picked = opt.id;
    s.status = s.kind === 'sifa_arayisi' || s.kind === 'ustalik_sinavi' ? 'bitti' : 'teslim';
    if (s.kind === 'hikaye') return { minutes: 10, text: `HİKÂYE (motor): Kararını verdin: ${opt.label}. ${completeSaga(c, economy, k, s, now)}`, diceLogs: logs, deeds: opt.deeds };
    const lieNote = s.lie && !s.lie.revealed && opt.deeds.includes('soz_tutmak') ? ` (Bilmeden: ${s.lie.truth}. Gerçek ileride ortaya çıkabilir.)` : '';
    return {
      minutes: 10,
      text: `SERÜVEN (motor): Kararını verdin: ${opt.label}.${lieNote} Şimdi ${getSettlementName(s.sid)} yerleşimine dönüp haber ver ("seruven" teslim).`,
      diceLogs: logs,
      deeds: opt.deeds,
    };
  }

  if (op === 'teslim') {
    if (s.status !== 'teslim') return { minutes: 0, text: `SERÜVEN (motor): "${s.title}" henüz bitmedi (${s.progress}/${s.need}).`, diceLogs: logs };
    if (k.currentSettlement !== s.sid) return { minutes: 0, text: `SERÜVEN (motor): Haber vermek için ${getSettlementName(s.sid)} yerleşiminde olmalısın.`, diceLogs: logs };
    return { minutes: 15, text: `SERÜVEN (motor): ${completeSaga(c, economy, k, s, now)}`, diceLogs: logs };
  }

  // yol: bir beceri yoluyla emek vermek
  if (s.status !== 'aktif') return { minutes: 0, text: s.status === 'karar' ? `SERÜVEN (motor): Bir karar vermelisin: ${s.choice?.prompt} Seçenekler: ${s.choice?.options.map((o) => `${o.id} = ${o.label}`).join('; ')} ("seruven" islem "karar").` : `SERÜVEN (motor): "${s.title}" için yapılacak iş bitti; ${getSettlementName(s.sid)} yerleşimine dön ("seruven" teslim).`, diceLogs: logs };
  const path = pickPath(s, extra.yol, c);
  if (!path) return { minutes: 0, text: `SERÜVEN (motor): Bu iş şu yollardan biriyle yapılır: ${s.paths.map((x) => `${x.id} (${x.label})`).join('; ')}.`, diceLogs: logs };
  const bad = placeOk(k, s, path);
  if (bad) return { minutes: 0, text: `SERÜVEN (motor): ${bad}`, diceLogs: logs };
  if (path.skill === 'okuma' && skillLevel(c, 'okuma') < 1) return { minutes: 0, text: 'SERÜVEN (motor): Okuma bilmeden bu yolu deneyemezsin.', diceLogs: logs };
  // Son adım dövüşse: karşılaşma çıkar, sonucu dövüş belirler
  if (path.fight && s.progress >= s.need - 1) {
    return { minutes: 30, text: `SERÜVEN (motor): ${path.label}: hedefe ulaştın, dövüş kaçınılmaz!`, diceLogs: logs, encounter: sagaFoe(s), deeds: path.deeds };
  }
  // Yoldaşın uygun becerisi varsa yardım eder
  const helper = members().find((m) => (path.skill === 'iz' && /iz/.test(m.role)) || (path.skill === 'sifa' && /şifacı/.test(m.role)) || (path.skill === 'ikna' && /diplomat|ozan/.test(m.role)));
  const tm = sagaTrailMod(s, path, c);
  const chk = skillCheck(c, path.skill, path.ability, path.dc, now, { label: `${s.title} · ${path.label}`, words: ['ilerledin', 'olmadı'], extra: (helper ? 1 : 0) + tm.extra, crisis: path.skill === 'iz' ? 'keskin_goz' : path.skill === 'sifa' ? 'sifali_el' : undefined });
  logs.push(chk.log);
  c.needs.yorgunluk = Math.min(100, c.needs.yorgunluk + path.hours * 4);
  const lines: string[] = [];
  if (chk.ok) {
    s.progress += chk.natural === 'kritik' ? 2 : 1;
    lines.push(`${path.hours} saat ${path.label} için uğraştın${helper ? ` (${helper.name} yardım etti)` : ''} ve ilerledin (${Math.min(s.progress, s.need)}/${s.need}).`);
  } else lines.push(`${path.hours} saat ${path.label} için uğraştın ama bir sonuç çıkmadı.`);
  if (tm.note) lines.push(tm.note);
  // İz serüvenlerinde başarısızlık: izler ele verir
  if (!chk.ok && s.kind === 'iz_birakmadan' && !isStealth(c)) {
    const camp = economy.goblinCamps.find((g) => g.id === s.data.campId);
    if (camp) {
      camp.aggression = Math.min(100, (camp.aggression ?? 50) + 8);
      startSagaPursuit(c, 'goblin', `${camp.name} kampından goblin avcılar`, now, { campId: camp.id, distKm: 2 });
      lines.push('Goblinler yabancı izlerini buldu; kamp tetikte.');
    }
  }
  if (!chk.ok && s.kind === 'takipten_kurtul') {
    const p2 = trails(c).pursuits.find((x) => x.name === 'kiralık takipçiler');
    if (p2) {
      p2.distKm = Math.max(0.5, p2.distKm - 2);
      lines.push('Takipçiler aradaki mesafeyi kapattı.');
    }
  }
  if (chk.ok && s.kind === 'takipten_kurtul' && s.progress >= s.need) trails(c).pursuits = trails(c).pursuits.filter((x) => x.name !== 'kiralık takipçiler');
  lines.push(...chk.notes);
  if (s.progress >= s.need) {
    if (s.kind === 'ustalik_sinavi' || s.kind === 'sifa_arayisi') lines.push(completeSaga(c, economy, k, s, now));
    else if (s.choice) {
      s.status = 'karar';
      lines.push(`Sona geldin. ${s.choice.prompt}${s.lie && s.lie.revealed ? ` (Gerçek: ${s.lie.truth}.)` : ''} Karar senin: ${s.choice.options.map((o) => `${o.id} = ${o.label}`).join('; ')} ("seruven" islem "karar").`);
    } else if (s.kind === 'hikaye') {
      s.status = 'teslim';
      lines.push(completeSaga(c, economy, k, s, now));
    } else {
      s.status = 'teslim';
      lines.push(`İş tamam; ${getSettlementName(s.sid)} yerleşimine dönüp haber ver ("seruven" teslim).`);
    }
  }
  progressChanged();
  return { minutes: path.hours * 60, text: `SERÜVEN (motor): ${lines.join(' ')}`, diceLogs: logs, deeds: chk.ok ? path.deeds : undefined };
}

/** Serüvenin dövüşü bitti */
export function sagaCombatResult(c: PlayerCharacter, sagaId: number, won: boolean): string | null {
  const s = prog(c).sagas.find((x) => x.id === sagaId);
  if (!s || s.status !== 'aktif') return null;
  if (!won) return `SERÜVEN: "${s.title}" için dövüşü kaybettin; yeniden denemen gerek.`;
  s.progress = s.need;
  if (s.choice) {
    s.status = 'karar';
    return `SERÜVEN: "${s.title}": hedef artık elinde. ${s.choice.prompt} Karar senin: ${s.choice.options.map((o) => `${o.id} = ${o.label}`).join('; ')} ("seruven" islem "karar").`;
  }
  s.status = 'teslim';
  if (s.kind === 'hikaye') return `HİKÂYE: "${s.title}" için dövüşü kazandın.`;
  return `SERÜVEN: "${s.title}" için dövüşü kazandın; ${getSettlementName(s.sid)} yerleşimine dönüp haber ver ("seruven" teslim).`;
}

function rewardText(s: Saga): string {
  const parts: string[] = [];
  if (s.reward.money) parts.push(formatMoney(s.reward.money));
  if (s.reward.lesson) parts.push(`${SKILLS[s.reward.lesson].label} dersi`);
  if (s.reward.recipe) parts.push('bir tarif');
  if (s.reward.secret) parts.push('bir sır');
  if (s.reward.companionTrust) parts.push('dostluk');
  return parts.join(', ') || 'ün';
}

/** Hikâye adımı bittiğinde (dövüş sonrası gibi) yönetmen kapatır */
export function finishSaga(c: PlayerCharacter, economy: WorldEconomyState, k: PlayerKnowledge, s: Saga, now: number): string {
  return completeSaga(c, economy, k, s, now);
}

function completeSaga(c: PlayerCharacter, economy: WorldEconomyState, k: PlayerKnowledge, s: Saga, now: number): string {
  const p = prog(c);
  const out: string[] = [];
  s.status = 'bitti';
  if (s.kind === 'ustalik_sinavi' && s.data.skill) {
    p.trials[s.data.skill] = 'gecti';
    raiseGate(c, s.data.skill, MAX_SKILL);
    const tid = `usta:${s.data.skill}`;
    if (!p.titles.includes(tid)) p.titles.push(tid);
    out.push(`Ustalık sınavını geçtin! ${s.giver} seni usta saydı: artık ${SKILLS[s.data.skill].label} becerinde en yüksek düzeylere ilerleyebilirsin. UNVAN: Usta ${SKILLS[s.data.skill].label}.`);
    out.push(...gainXp(c, 120, 'ustalık sınavı'));
    progressChanged();
    return out.join(' ');
  }
  if (s.kind === 'sifa_arayisi') {
    const w = healWounds(c, 2);
    out.push(w ?? 'Bedenin toparlandı.');
    progressChanged();
    return out.join(' ');
  }
  // Yalan ortaya çıkmadıysa ve masuma zarar verildiyse sonradan duyulur
  const harmedInnocent = !!s.lie && !s.lie.revealed && (s.choice?.picked === 'teslim' || s.choice?.picked === 'getir');
  const sold = s.choice?.picked === 'sat';
  const money = sold ? Math.round(s.reward.money * 1.5) : s.reward.money;
  c.money += money;
  const outro = s.data.outro?.[s.choice?.picked ?? 'basari'] ?? s.data.outro?.basari;
  if (outro) out.push(outro);
  if (money) out.push(`Ödülün: ${formatMoney(money)}${sold ? ' (sırrı satarak)' : ''}.`);
  applyOutcome(c, economy, s, 'basari', now).forEach((n) => out.push(n));
  for (const [f, d] of s.reward.faction ?? []) {
    const fn = shiftFaction(c, f, sold && f === 'soylular' ? -15 : d);
    if (fn) out.push(fn);
  }
  if (sold) out.push(shiftFaction(c, 'karaborsa', 12) ?? '');
  // Yerleşimin ünü: iş kimin derdiyse oranın halkı hatırlar
  out.push(shiftReputation(economy, s.sid, sold ? -2 : harmedInnocent ? 1 : 4) ?? '');
  if (s.reward.lesson) {
    out.push(`${s.giver} sana teşekkür olarak ${SKILLS[s.reward.lesson].label} hakkında bildiklerini anlattı.`);
    out.push(...addSkillXp(c, s.reward.lesson, 6, now, 5));
    raiseGate(c, s.reward.lesson, 5);
  }
  if (s.reward.recipe && !p.recipes.includes(s.reward.recipe)) {
    p.recipes.push(s.reward.recipe);
    out.push(`TARİF: Ödül olarak bir tarif öğrendin (${s.reward.recipe.replace(/_/g, ' ')}).`);
  }
  if (s.reward.secret) {
    const camp = economy.goblinCamps.filter((g) => !k.knownCamps.has(g.id) && g.population > 0).sort((a, b) => Math.hypot(a.x - k.x, a.y - k.y) - Math.hypot(b.x - k.x, b.y - k.y))[0];
    if (camp) {
      k.knownCamps.add(camp.id);
      out.push(`SIR: Sana bir goblin kampının yerini fısıldadılar: ${camp.name} (${directionLabel(camp.x - k.x, camp.y - k.y)} yönünde, ~${Math.round(Math.hypot(camp.x - k.x, camp.y - k.y) * KM_PER_PX)} km).`);
    }
  }
  if (s.reward.companionTrust) for (const m of members()) m.trust = Math.min(100, m.trust + 3);
  if (harmedInnocent) {
    out.push(`Bir süre sonra gerçeği öğreneceksin: ${s.lie!.truth}.`);
    shiftFaction(c, 'soylular', 2);
  }
  // Unvan sayaçları ve söylenti
  const t = countDeed(c, s.kind === 'efsane_av' && s.choice?.picked !== 'tasi' && s.choice?.picked !== 'birak' ? 'efsane' : 'is');
  addRumor(economy, {
    topic: 'stranger_quest',
    origin: s.sid,
    at: now,
    subjectId: `oyuncu:seruven:${s.id}`,
    place: getSettlementName(s.sid),
    actor: c.name,
    what: `"${s.title.toLocaleLowerCase('tr')}" işini bitirmiş`,
    lifeDays: 20,
    rep: sold ? 0 : 4,
  });
  if (t) out.push(`UNVAN: Halk sana artık "${t.label}" diyor.`);
  out.push(...gainXp(c, 60 + Math.round(s.reward.money / 6), 'serüven'));
  out.push(...fireClose(c, economy, s, 'basari', now));
  progressChanged();
  return `"${s.title}" bitti. ${out.filter(Boolean).join(' ')}`;
}

// ---------------------------------------------------------------------------
// Anlatıcı özeti

export function describeSagas(c: PlayerCharacter, k: PlayerKnowledge, now: number): string[] {
  const p = c.prog;
  if (!p) return [];
  const lines: string[] = [];
  const offers = p.sagas.filter((s) => s.kind !== 'hikaye' && s.status === 'teklif' && offerVisible(k, s)).slice(0, 2);
  if (offers.length) {
    lines.push('BURADA KONUŞULAN SERÜVENLER ("seruven" islem "kabul", id "S<no>"):');
    for (const s of offers) lines.push(`- [S${s.id}] ${s.title} (${s.giver}): ${s.event}. Hedef: ${s.target}. Ödül: ${rewardText(s)}.${s.data.literacy ? ' Okuma bilmek gerekir.' : ''}`);
  }
  const mine = p.sagas.filter((s) => s.kind !== 'hikaye' && (s.status === 'aktif' || s.status === 'karar' || s.status === 'teslim'));
  if (mine.length) {
    lines.push('SERÜVENLERİN ("seruven": islem "yol" + yol kimliği ile emek ver, "sorgula" ile gerçeği araştır, "karar", "teslim", "birak"):');
    // En çok 5 satır: önce karar bekleyenler, sonra süresi azalanlar
    const shown = [...mine].sort((a, b) => (a.status === 'karar' ? 0 : 1) - (b.status === 'karar' ? 0 : 1) || a.expiresAt - b.expiresAt).slice(0, 5);
    if (mine.length > shown.length) lines.push(`(Toplam ${mine.length} serüvenin var; en acil ${shown.length} tanesi:)`);
    for (const s of shown) {
      const st = s.status === 'karar' ? `KARAR BEKLİYOR: ${s.choice?.options.map((o) => `${o.id} = ${o.label}`).join(' / ')}` : s.status === 'teslim' ? `bitti, ${getSettlementName(s.sid)} yerleşiminde teslim et${s.data.deliverBy ? ` (${Math.max(0, Math.ceil((s.data.deliverBy - now) / DAY))} gün içinde)` : ''}` : `ilerleme ${s.progress}/${s.need}; yollar: ${s.paths.map((x) => `${x.id} (${SKILLS[x.skill].label}, ${x.where === 'disari' ? 'arazide' : x.where === 'burada' ? getSettlementName(s.sid) : x.where === 'baska' ? (s.data.dest ? getSettlementName(s.data.dest) : 'başka yerleşimde') : 'her yerde'})`).join(', ')}`;
      lines.push(`- [S${s.id}] ${s.title} · ${st}${s.status === 'teslim' ? '' : ` · kalan ${Math.max(0, Math.ceil((s.expiresAt - now) / DAY))} gün`}${s.rival ? ` · rakip: ${s.rival.name}` : ''}${s.lie?.revealed ? ` · gerçek: ${s.lie.truth}` : ''}.`);
    }
  }
  return lines;
}
