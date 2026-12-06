import type { SettlementId, WorldEconomyState, WorldEventKind } from './economySimulation';
import type { GameCalendarState } from './gameTime';
import type { Disposition } from './leaderFamilies';
import { findLeaderPerson } from './leaderFamilies';
import type { Kinfolk, NpcProfile, NpcState } from './npcLife';
import type { DepartureKind, MemberTrait, RecruitSeed } from './guildMembers';
import { RESIDENTS } from './residents';
import { lifeFor } from './settlements';
import type { Race } from './settlements/types';
import type { LandmarkId } from './worldData';

/**
 * Ana kişilerin çocukları.
 *
 * Simülasyonda doğan bir çocuğun anne ya da babası "kartı olan" biriyse (lider aile üyesi ya da
 * adı olan bir sakin), çocuk da adı olan bir kişi olur: kalıcı kimliği, ebeveynleri, doğum günü
 * vardır, ırkının hızıyla büyür ve şehir görünümünde kendi kartıyla görünür (portre yuvası:
 * siluet + "Portre yükle"). Yetişkinliğe (insanda 16, hayvan-soyluda ~14, elfte ~112) ulaşınca
 * tam bir sakin olur: mesleği (çoğu zaman ailesinden), ebeveynlerinden ve kendinden gelen
 * mizacı, bir hedefi olur; dertlere, iş tekliflerine, flörtlere katılır. Kimi maceracı olmayı
 * seçer ve Altınova loncasında bir partiye yazılır.
 *
 * Kartı olmayan sıradan yakınların çocukları eskisi gibi yalnızca bir ad olarak kalır.
 */

const DAY = 24 * 60;
const YEAR = 365 * DAY;
/** İnsan için yetişkinlik yaşı; ırkın yaş ölçeğiyle çarpılır */
const ADULT_AGE = 16;

export interface NotablePerson {
  id: string;
  name: string;
  given: string;
  female: boolean;
  race: Race;
  settlementId: SettlementId;
  landmarkId: LandmarkId;
  bornAt: number;
  parents: { id?: string; name: string; rel: 'annesi' | 'babası' }[];
  /** Çocukken belli olan huy; yetişkinlikte iki özellik daha eklenir */
  traits: string[];
  stage: 'çocuk' | 'yetişkin';
  adultAt?: number;
  occupation?: string;
  goal?: string;
  tags?: string[];
  disposition: Disposition;
  baseWealth: number;
  ruling: boolean;
  /** Yetişkinlikte seçtiği yol */
  path?: 'ev' | 'lonca';
  /** Loncaya katıldıysa üye kimliği */
  guildMemberId?: string;
  /** Loncada başına gelen (öldü, emekli oldu ...) */
  fate?: string;
  publicImage: string;
}

export interface NotableState {
  list: NotablePerson[];
  nextId: number;
}

export function ensureNotables(state: WorldEconomyState): NotableState {
  if (!state.notables) state.notables = { list: [], nextId: 1 };
  return state.notables;
}

export function notableAge(n: NotablePerson, now: number): number {
  return Math.max(0, Math.floor((now - n.bornAt) / YEAR));
}

function surnameOf(p: NpcProfile): string {
  const words = p.name.split(' ');
  if (words.length < 2) return '';
  const last = words[words.length - 1];
  if (last === p.given || ['Ana', 'Baba', 'Dede', 'Nine'].includes(last)) return '';
  return last;
}

const CHILD_TRAITS = ['meraklı', 'inatçı', 'utangaç', 'neşeli', 'yaramaz', 'sessiz', 'çalışkan', 'hayalperest', 'cesur', 'merhametli', 'sinirli', 'uysal'];
const ADULT_EXTRA_TRAITS = ['hırslı', 'sabırlı', 'asi', 'düşünceli', 'cömert', 'temkinli', 'sadık', 'açgözlü', 'şakacı', 'gururlu', 'çalışkan', 'cesur'];

/** npcSocial'daki bir doğumu kayda geçirir: ebeveyn kartlı biriyse çocuk da kartlı kişi olur. */
export function registerNotableBirth(
  state: WorldEconomyState,
  parent: NpcProfile,
  spouse: { name: string; npcId?: string } | undefined,
  given: string,
  girl: boolean,
  now: number,
  rand: () => number
): NotablePerson {
  const st = ensureNotables(state);
  const surname = surnameOf(parent);
  const parentTrait = parent.traits[Math.floor(rand() * parent.traits.length)];
  const own = CHILD_TRAITS[Math.floor(rand() * CHILD_TRAITS.length)];
  const traits = rand() < 0.5 && parentTrait ? [parentTrait] : [own];
  const parents: NotablePerson['parents'] = [{ id: parent.id, name: parent.given, rel: parent.female ? 'annesi' : 'babası' }];
  if (spouse) parents.push({ id: spouse.npcId, name: spouse.name, rel: parent.female ? 'babası' : 'annesi' });
  const n: NotablePerson = {
    id: `nk-${st.nextId++}`,
    name: surname ? `${given} ${surname}` : given,
    given,
    female: girl,
    race: parent.race,
    settlementId: parent.settlementId,
    landmarkId: parent.landmarkId,
    bornAt: now,
    parents,
    traits,
    stage: 'çocuk',
    disposition: parent.disposition === 'kötü' ? (rand() < 0.4 ? 'kötü' : 'gri') : rand() < 0.75 ? parent.disposition : 'gri',
    baseWealth: Math.round(parent.baseWealth * 0.7),
    ruling: parent.ruling,
    publicImage: `${parent.short} ile ${spouse?.name ?? 'eşinin'} ${girl ? 'kızı' : 'oğlu'}.`,
  };
  st.list.push(n);
  return n;
}

function parentLabel(n: NotablePerson): string {
  return n.parents.map((p) => p.name).join(' ve ');
}

/** Yerleşime göre meslek havuzu (aile mesleği seçilmediğinde) */
const OCCUPATIONS: Record<string, string[]> = {
  altinova: ['Demirci kalfası', 'Kervan yazıcısı', 'Muhafız eri', 'Fırıncı kalfası', 'Şifahane yardımcısı', 'Tuz galerisi işçisi', 'Liman hamalı'],
  yesilkoru: ['Sınır gözcüsü', 'Bahçe bakıcısı', 'Arşiv yazıcısı', 'Kanal kayıkçısı', 'Gümüş işçisi'],
  camliyuva: ['Avcı', 'Kürkçü çırağı', 'Ot toplayıcı', 'Gözcü kulesi nöbetçisi', 'Marangoz çırağı'],
  basakbuku: ['Değirmen kalfası', 'Rençper', 'Arıcı çırağı', 'Çoban'],
  sogutcay: ['Balıkçı', 'Oduncu', 'Sal kalfası', 'Reçine toplayıcı'],
};

const GOALS_HOME = [
  'Ailesinin adını onurla yaşatmak.',
  'Kendi tezgâhını, kendi kapısını açmak.',
  'Sevdiği biriyle yuva kurmak.',
  'Ustasından daha iyi olmak.',
  'Ailesinin borçlarını kapatıp evini büyütmek.',
  'Bir gün yerleşimin divanında söz sahibi olmak.',
];
const GOALS_GUILD = [
  'Lonca defterine adını B sınıfı olarak yazdırmak.',
  'Bir hobgoblin kampını kendi eliyle dağıtmak.',
  'Altın biriktirip ailesine dönmek.',
  'Ormanda adı anılan bir yırtıcıyı avlamak.',
];

function ageScaleOf(n: NotablePerson): number {
  return lifeFor({ settlementId: n.settlementId, race: n.race }).ageScale;
}

function parentOccupation(id: string | undefined): { occ?: string; ruling?: string } {
  if (!id) return {};
  const r = RESIDENTS.find((x) => x.id === id);
  if (r) return { occ: r.occupation };
  const lp = findLeaderPerson(id);
  if (lp) return { ruling: lp.family.name };
  return {};
}

const MEMBER_TRAITS: MemberTrait[] = ['cesur', 'temkinli', 'açgözlü', 'sadık', 'sinirli', 'merhametli'];

export interface NotableContext {
  rand: () => number;
  push: (kind: WorldEventKind, title: string, detail: string, settlementId: SettlementId) => void;
  remember: (n: NpcState, at: number, text: string, importance?: number, isPublic?: boolean) => void;
}

/** Günlük: büyüme, yetişkinlik. */
export function stepNotables(state: WorldEconomyState, now: number, _cal: GameCalendarState, ctx: NotableContext) {
  const st = ensureNotables(state);
  for (const n of st.list) {
    if (n.stage !== 'çocuk') continue;
    if (state.npcFlags?.[n.id]?.inactive) continue;
    const adultAt = ADULT_AGE * ageScaleOf(n);
    if (notableAge(n, now) < adultAt) continue;
    becomeAdult(state, n, now, ctx);
  }
}

function becomeAdult(state: WorldEconomyState, n: NotablePerson, now: number, ctx: NotableContext) {
  const rand = ctx.rand;
  n.stage = 'yetişkin';
  n.adultAt = now;
  // Mizaç: çocukluk huyu + ebeveynden biri + kendi seçtiği
  const traits = [...n.traits];
  const parentProfileTraits: string[] = [];
  for (const par of n.parents) {
    if (!par.id) continue;
    const r = RESIDENTS.find((x) => x.id === par.id);
    const lp = findLeaderPerson(par.id);
    parentProfileTraits.push(...(r?.traits ?? lp?.person.traits ?? []));
  }
  if (parentProfileTraits.length > 0 && rand() < 0.7) {
    const t = parentProfileTraits[Math.floor(rand() * parentProfileTraits.length)];
    if (!traits.includes(t)) traits.push(t);
  }
  for (let i = 0; i < 4 && traits.length < 3; i++) {
    const t = ADULT_EXTRA_TRAITS[Math.floor(rand() * ADULT_EXTRA_TRAITS.length)];
    if (!traits.includes(t)) traits.push(t);
  }
  n.traits = traits;

  // Yol: maceracılık mı, ev mi?
  const bold = traits.some((t) => ['cesur', 'asi', 'hırslı', 'yaramaz', 'inatçı'].includes(t));
  let guildChance = 0.1 + (bold ? 0.16 : 0) + (n.ruling ? -0.05 : 0) + (n.race === 'elf' ? -0.04 : 0);
  if (n.parents.some((p) => p.id === 'haldor' || p.id === 'hendrick')) guildChance += 0.12;
  n.path = rand() < guildChance ? 'lonca' : 'ev';

  // Meslek: yarı yarıya aile mesleği
  const fromParent = n.parents.map((p) => parentOccupation(p.id)).find((x) => x.occ || x.ruling);
  if (n.path === 'lonca') {
    n.occupation = 'Maceracı adayı (lonca panosunu bekliyor)';
  } else if (fromParent?.ruling) {
    n.occupation = `${fromParent.ruling} üyesi`;
  } else if (fromParent?.occ && rand() < 0.55) {
    // Ebeveynin unvanı (…başı, reisi) miras kalmaz; çocuk aile işinde çalışır
    n.occupation = /(başı|reisi|lideri|muhtarı|kâhyası)$/i.test(fromParent.occ)
      ? `Aile mesleği: ebeveyninin yanında çalışıyor (${fromParent.occ})`
      : `Aile mesleği: ${fromParent.occ}`;
  } else {
    const pool = OCCUPATIONS[n.settlementId] ?? OCCUPATIONS.altinova;
    n.occupation = pool[Math.floor(rand() * pool.length)];
  }
  const goals = n.path === 'lonca' ? GOALS_GUILD : GOALS_HOME;
  n.goal = goals[Math.floor(rand() * goals.length)];

  // Dert etiketleri: aile her zaman; ebeveynin ustalığı ve geçim derdi miras kalır
  const tags = new Set<string>(['#aile']);
  if (traits.some((t) => ['sinirli', 'asi', 'inatçı'].includes(t))) tags.add('#kavgacı');
  if (rand() < 0.4) tags.add('#sevdalı');
  if (n.baseWealth < 40) tags.add('#dar-gelir');
  if (n.occupation.startsWith('Aile mesleği')) tags.add('#usta');
  n.tags = [...tags];

  const who = `${n.name} (${parentLabel(n)}${n.female ? ' kızı' : ' oğlu'})`;
  ctx.push(
    'npc',
    `${n.name} yetişkin oldu`,
    n.path === 'lonca'
      ? `${who} ailesinin evinden ayrılıp Altınova loncasına yazılmak için yola çıktı.`
      : `${who} artık kendi ayakları üstünde: ${n.occupation.toLocaleLowerCase('tr-TR')}.`,
    n.settlementId
  );
  for (const par of n.parents) {
    const ps = par.id ? state.npcs?.[par.id] : undefined;
    if (ps) ctx.remember(ps, now, `${n.given} yetişti; ${n.path === 'lonca' ? 'maceracı olmak için yola çıktı' : 'artık kendi işini yapıyor'}.`, 2, true);
  }
}

/** Yetişkin olmuş, yerleşiminde yaşayan kartlı gençler: npcLife'ın kişi listesine eklenir. */
export function notableProfiles(state: WorldEconomyState): NpcProfile[] {
  const out: NpcProfile[] = [];
  // NpcProfile.age "simülasyon başındaki yaş"tır (npcAge yılları ekler); yeni doğanlar için eksi olabilir
  const yearsSinceEpoch = Math.floor(state.lastSimMinutes / YEAR) - (state.npcSocial?.epochYear ?? 0);
  for (const n of state.notables?.list ?? []) {
    if (n.stage !== 'yetişkin' || n.guildMemberId) continue;
    if (n.path === 'lonca' && !n.fate) continue; // panoyu bekliyor; henüz evde değil
    out.push({
      id: n.id,
      name: n.name,
      given: n.given,
      short: n.name,
      settlementId: n.settlementId,
      landmarkId: n.landmarkId,
      age: notableAge(n, state.lastSimMinutes) - yearsSinceEpoch,
      female: n.female,
      traits: n.traits,
      disposition: n.disposition,
      goalText: n.goal ?? '',
      baseWealth: n.baseWealth,
      tags: n.tags ?? ['#aile'],
      race: n.race,
      ruling: false,
    });
  }
  return out;
}

/** Yeni yetişkin bir kişinin iç durumu: yakınları ebeveynleri ve kardeşleri. */
export function createNotableNpcState(state: WorldEconomyState, n: NotablePerson): NpcState {
  const kin: Kinfolk[] = [];
  for (const p of n.parents) kin.push({ rel: p.rel, name: p.name, alive: !(p.id && state.npcFlags?.[p.id]?.inactive), npcId: p.id });
  for (const o of state.notables?.list ?? []) {
    if (o.id === n.id) continue;
    if (o.parents.some((p) => p.id && n.parents.some((q) => q.id === p.id))) kin.push({ rel: 'kardeşi', name: o.given, alive: !state.npcFlags?.[o.id]?.inactive, npcId: o.id, bornAt: o.bornAt });
  }
  return {
    id: n.id,
    wealth: n.baseWealth,
    mood: 70,
    health: 95,
    goal: 0,
    trust: 0,
    kin,
    recentTitles: [],
    concerns: [],
    cooldownUntil: {},
    memory: [{ at: n.adultAt ?? state.lastSimMinutes, text: 'Yetişkin oldu; kendi yolunu çizmeye başladı.', importance: 2, public: true }],
    stats: { concerns: 0, selfSolved: 0, quests: 0, expired: 0, goalsReached: 0 },
  };
}

/** Lonca için: maceracı olmayı seçmiş ve henüz bir partiye yazılmamış bir genç. */
export function takeNotableRecruit(state: WorldEconomyState, now: number): RecruitSeed | null {
  const n = (state.notables?.list ?? []).find(
    (x) => x.stage === 'yetişkin' && x.path === 'lonca' && !x.guildMemberId && !x.fate && !state.npcFlags?.[x.id]?.inactive
  );
  if (!n) return null;
  const memberId = `adv-${n.id}`;
  n.guildMemberId = memberId;
  n.occupation = 'Maceracı (Altınova loncası)';
  const base = n.traits.filter((t): t is MemberTrait => (MEMBER_TRAITS as string[]).includes(t));
  const mapped: MemberTrait[] = [...base];
  for (const t of n.traits) {
    if (mapped.length >= 2) break;
    const m: MemberTrait | undefined =
      t === 'asi' || t === 'inatçı' || t === 'gururlu'
        ? 'sinirli'
        : t === 'hırslı'
          ? 'açgözlü'
          : t === 'sabırlı' || t === 'düşünceli' || t === 'utangaç'
            ? 'temkinli'
            : t === 'cömert' || t === 'uysal'
              ? 'merhametli'
              : t === 'yaramaz' || t === 'meraklı'
                ? 'cesur'
                : undefined;
    if (m && !mapped.includes(m) && !(m === 'cesur' && mapped.includes('temkinli')) && !(m === 'temkinli' && mapped.includes('cesur'))) mapped.push(m);
  }
  while (mapped.length < 2) mapped.push(mapped.includes('sadık') ? 'cesur' : 'sadık');
  void now;
  return {
    id: memberId,
    name: n.name,
    race: n.race,
    female: n.female,
    origin: n.settlementId,
    bornAt: n.bornAt,
    traits: mapped.slice(0, 2),
    notableId: n.id,
    bio: `${parentLabel(n)} ${n.female ? 'kızı' : 'oğlu'}; ${n.settlementId === 'altinova' ? 'Altınova sokaklarında' : 'memleketinde'} büyüdü, kılıca merak saldı.`,
  };
}

/** Loncadaki kartlı gencin akıbeti: ölürse ailesi yas tutar; ayrılır/emekli olursa eve döner. */
export function recordNotableFate(state: WorldEconomyState, id: string, fate: DepartureKind, note: string, now: number) {
  const n = state.notables?.list.find((x) => x.id === id);
  if (!n) return;
  n.fate = fate;
  if (fate === 'öldü') {
    state.npcFlags ??= {};
    state.npcFlags[n.id] = { text: 'Maceracıyken hayatını kaybetti', inactive: true, at: now };
    for (const p of n.parents) {
      const ps = p.id ? state.npcs?.[p.id] : undefined;
      if (!ps) continue;
      ps.mood = Math.max(0, ps.mood - 25);
      ps.memory.unshift({ at: now, text: `${n.given} lonca seferinde hayatını kaybetti.`, importance: 3, public: true });
      const k = ps.kin.find((x) => x.npcId === n.id);
      if (k) k.alive = false;
    }
  } else {
    // Eve döner: yerleşiminde yeniden kartlı bir sakin olur
    n.guildMemberId = undefined;
    n.path = 'ev';
    n.occupation = fate === 'emekli oldu' ? 'Emekli maceracı' : 'Eski maceracı';
    n.publicImage = `${n.publicImage} Bir süre Altınova loncasında maceracılık yaptı. ${note}`;
  }
}

/** Şehir görünümü için: bu yerleşimdeki (ve isteğe göre bu mekândaki) kartlı çocuklar ve gençler. */
export function getNotablesAt(state: WorldEconomyState, settlementId: SettlementId, landmarkId?: LandmarkId): NotablePerson[] {
  return (state.notables?.list ?? []).filter(
    (n) =>
      n.settlementId === settlementId &&
      !n.guildMemberId &&
      !(n.path === 'lonca' && !n.fate && n.stage === 'yetişkin') &&
      (landmarkId === undefined || n.landmarkId === landmarkId)
  );
}
