import { sharesPlayerName } from './playerName';
import type { SettlementId } from './economySimulation';
import type { AdventurerParty, GuildRank, GuildSystemState } from './guildSimulation';
import { formatMoneyCompact } from './currency';
import {
  BEAST_FEMALE_NAMES,
  BEAST_MALE_NAMES,
  ELF_FEMALE_NAMES,
  ELF_MALE_NAMES,
  HUMAN_FEMALE_NAMES,
  HUMAN_MALE_NAMES,
  type Race,
} from './settlements/types';

/**
 * Lonca partilerinin adı olan üyeleri.
 *
 * Her partide `memberCount` kadar kişi vardır: adı, ırkı, rolü, yaşı, iki mizaç özelliği,
 * ustalığı (0–100), sadakati, sağlığı, yarası ve parti içi dostluk/husumetleri. Bunlar
 * mekaniktir:
 *  - Ustalık + teçhizat → partinin gücü: zafer şansı, alınan hasar, geri çekilmede kaçış.
 *  - cesur → yırtıcı ve kamp işine atılır, daha az geri çekilir ama daha çok yara alır.
 *  - temkinli → bilinmeyen kampları ve yüksek riskli işleri sevmez, erken çekilir, az yaralanır.
 *  - açgözlü → yüksek ücretli ilanı seçer; pay az gelirse sadakati düşer.
 *  - sadık → kolay ayrılmaz; sinirli → handa kavga çıkarır; merhametli → yaralılara bakar.
 *  - Şifacının ustalığı iyileşmeyi hızlandırır ve ölüm riskini düşürür.
 * Yaralar ve ölümler tek tek kişilere düşer. Üyeler emekli olur, küsüp ayrılır, ölür;
 * yerlerine yerleşimlerden yeni maceracılar alınır (yetişkin olan "kartlı" çocuklar da).
 * Ödemenin kasada birikmeyen kısmı üyelere pay olarak dağıtılır; kasa böylece şişmez.
 */

const DAY = 24 * 60;
const YEAR = 365 * DAY;

export type MemberTrait = 'cesur' | 'temkinli' | 'açgözlü' | 'sadık' | 'sinirli' | 'merhametli';
export type MemberRoleKind = 'ön saf' | 'mızrak' | 'okçu' | 'şifacı' | 'izci' | 'büyücü';
export type MemberStatus = 'sağlam' | 'yaralı' | 'ağır yaralı';
export type DepartureKind = 'öldü' | 'emekli oldu' | 'ayrıldı' | 'parti dağıldı';

export const TRAIT_HINT: Record<MemberTrait, string> = {
  cesur: 'Tehlikeye ilk o atılır; geri çekilmeyi sevmez ama sık yaralanır.',
  temkinli: 'Riskli işten kaçınır, erken çekilir; az yaralanır.',
  açgözlü: 'Yüksek ücretli ilanı ister; pay az gelirse söylenir.',
  sadık: 'Partisini zor günde bırakmaz.',
  sinirli: 'Handa sık sık kavga çıkarır.',
  merhametli: 'Yaralılara bakar; yaraların iyileşmesini hızlandırır.',
};

export interface PartyMember {
  id: string;
  name: string;
  race: Race;
  female: boolean;
  /** Görünen rol: "Kılıççı", "Şifacı Rahip" */
  role: string;
  roleKind: MemberRoleKind;
  /** Doğum anı (oyun dakikası, eksi olabilir); yaş buradan hesaplanır */
  bornAt: number;
  traits: MemberTrait[];
  /** Ustalık 0..100 (C ~30, B ~55, A ~75) */
  skill: number;
  /** Partiye bağlılık 0..100 */
  loyalty: number;
  /** Kişisel sağlık 0..100 */
  health: number;
  status: MemberStatus;
  woundUntil?: number;
  wound?: string;
  joinedAt: number;
  missions: number;
  /** Kendi kesesi (paylardan birikir, harcanır) */
  savingsCopper: number;
  /** Bugüne dek aldığı toplam pay */
  sharesCopper: number;
  /** Parti içi ilişkiler: diğer üyenin id'si → -100..100 */
  rel: Record<string, number>;
  /** Memleketi */
  origin: SettlementId;
  /** Kartlı bir çocukken büyüyüp loncaya katıldıysa onun kimliği */
  notableId?: string;
  bio: string;
}

export interface FormerMember {
  id: string;
  name: string;
  race: Race;
  role: string;
  partyName: string;
  reason: DepartureKind;
  at: number;
  note: string;
  notableId?: string;
}

/** Loncanın dışından gelen aday (yetişkin olmuş kartlı çocuk). */
export interface RecruitSeed {
  id: string;
  name: string;
  race: Race;
  female: boolean;
  origin: SettlementId;
  bornAt: number;
  traits: MemberTrait[];
  notableId?: string;
  bio: string;
}

export interface MemberBridge {
  rand: () => number;
  log: (kind: 'encounter' | 'retreat' | 'victory' | 'dispatch' | 'garrison', title: string, detail: string, rank?: GuildRank) => void;
  event: (title: string, detail: string, settlementId?: SettlementId) => void;
  rumor?: (topic: 'adventurer_death' | 'party_feat' | 'party_split', place: string, subjectId: string, origin: SettlementId) => void;
  takeNotableRecruit?: () => RecruitSeed | null;
  notableFate?: (notableId: string, fate: DepartureKind, note: string) => void;
}

// ---------------------------------------------------------------------------
// Başlangıç kadroları (portreleri portraits/guild altında)
// ---------------------------------------------------------------------------

interface MemberSeed {
  id: string;
  name: string;
  race: Race;
  female: boolean;
  role: string;
  roleKind: MemberRoleKind;
  age: number;
  traits: MemberTrait[];
  skill: number;
  origin: SettlementId;
  bio: string;
}

const s = (
  id: string,
  name: string,
  race: Race,
  female: boolean,
  role: string,
  roleKind: MemberRoleKind,
  age: number,
  traits: MemberTrait[],
  skill: number,
  origin: SettlementId,
  bio: string
): MemberSeed => ({ id, name, race, female, role, roleKind, age, traits, skill, origin, bio });

export const STARTING_ROSTERS: Record<string, MemberSeed[]> = {
  'c-1': [
    s('adv-gerrit', 'Gerrit Stonebrook', 'insan', false, 'Kılıççı', 'ön saf', 22, ['cesur', 'sinirli'], 34, 'altinova', 'Demirci çırağıyken kılıcı örse tercih etti; kavgaya ilk o atılır.'),
    s('adv-bryn', 'Bryn Talloway', 'insan', true, 'Mızrakçı', 'mızrak', 20, ['sadık', 'temkinli'], 30, 'basakbuku', 'Başakbükü tarlalarında büyüdü; mızrağı yaba gibi sağlam tutar.'),
    s('adv-tobin', 'Tobin Kestrel', 'insan', false, 'Okçu', 'okçu', 24, ['açgözlü', 'temkinli'], 36, 'sogutcay', 'Söğütçay kıyısında ördek avlayarak nişancı oldu; her ilanın ücretini ilk o sorar.'),
    s('adv-ilse', 'Ilse Brandt', 'insan', true, 'Çırak Şifacı', 'şifacı', 19, ['merhametli', 'temkinli'], 28, 'altinova', 'Şifahanede bir yıl çıraklık etti; sargı bezini kılıçtan iyi tanır.'),
  ],
  'c-2': [
    s('adv-saelis', 'Saelis Moonbrook', 'elf', true, 'İzci Okçu', 'okçu', 140, ['temkinli', 'merhametli'], 44, 'yesilkoru', 'Yeşilkoru sınır gözcülerinden; insanların aceleciliğine hâlâ şaşırıyor.'),
    s('adv-rook', 'Rook Tilkigöz', 'hayvan-soylu', false, 'İzci Okçu', 'izci', 23, ['açgözlü', 'cesur'], 38, 'camliyuva', 'Tilki kulaklı, keskin burunlu bir iz sürücü; ganimetin peşini bırakmaz.'),
    s('adv-dunstan', 'Dunstan Holm', 'insan', false, 'Kalkanlı Öncü', 'ön saf', 31, ['sadık', 'temkinli'], 40, 'altinova', 'Eski kervan muhafızı; kalkanını arkadaşlarının önünden hiç çekmez.'),
    s('adv-vessa', 'Vessa Kurtyele', 'hayvan-soylu', true, 'Baltacı', 'ön saf', 26, ['sinirli', 'cesur'], 37, 'camliyuva', 'Kurt kulaklı bir oduncu kızı; baltayı kavgada da odunda da aynı hırsla savurur.'),
  ],
  'b-1': [
    s('adv-marek', 'Marek Thorne', 'insan', false, 'Kıdemli Kılıç Ustası', 'ön saf', 41, ['sadık', 'temkinli'], 66, 'altinova', 'Bölüğün başı; yirmi yıldır goblin kampı basar, adamlarını tek tek eve getirmekle övünür.'),
    s('adv-petra', 'Petra Wexley', 'insan', true, 'Mızrakçı', 'mızrak', 33, ['cesur', 'sadık'], 58, 'sogutcay', 'Söğütçaylı bir balıkçının kızı; mızrağı zıpkın gibi fırlatır.'),
    s('adv-harlo', 'Harlo Porsukyürek', 'hayvan-soylu', false, 'Mızrakçı', 'mızrak', 29, ['sinirli', 'cesur'], 55, 'camliyuva', 'Porsuk soylu, kısa boylu ama inatçı; geri çekilme emrini hiç sevmez.'),
    s('adv-agnes', 'Agnes Dunmore', 'insan', true, 'Şifacı Rahip', 'şifacı', 45, ['merhametli', 'sadık'], 60, 'altinova', 'Tapınaktan ayrılıp yola düştü; yaralı bıraktığı tek bir maceracı yok.'),
    s('adv-ilvaren', 'Ilvaren Thornvale', 'elf', false, 'Korucu', 'izci', 210, ['temkinli', 'açgözlü'], 62, 'yesilkoru', 'Elf korucusu; ormanı avucu gibi bilir, ücretini de kuruşu kuruşuna sayar.'),
  ],
  'a-1': [
    s('adv-conrad', 'Conrad Stroud', 'insan', false, 'Ağır Şövalye', 'ön saf', 44, ['sadık', 'cesur'], 78, 'altinova', 'Halvard hanedanına yemin etmiş eski bir şövalye; zırhı kadar sözüne de güvenilir.'),
    s('adv-runa', 'Runa Halloway', 'insan', true, 'Ağır Şövalye', 'ön saf', 37, ['cesur', 'sinirli'], 74, 'altinova', 'Turnuvalardan kovulup loncaya katıldı; hobgoblin kalkanı yarmakla ün saldı.'),
    s('adv-anselm', 'Anselm Corvane', 'insan', false, 'Savaş Büyücüsü', 'büyücü', 52, ['temkinli', 'açgözlü'], 80, 'altinova', 'Kızıl cübbeli, ateş büyüsü bilen yaşlı bir bilgin; her sefer için ayrı pazarlık eder.'),
    s('adv-calanthe', 'Calanthe Starwhisper', 'elf', true, 'Baş Şifacı', 'şifacı', 320, ['merhametli', 'temkinli'], 79, 'yesilkoru', 'Yeşilkoru şifahanesinden ayrılmış bir elf; yaraları şarkıyla kapatır.'),
    s('adv-torvak', 'Torvak Ayıpençe', 'hayvan-soylu', false, 'Usta Korucu', 'okçu', 35, ['sadık', 'temkinli'], 76, 'camliyuva', 'Ayı soylu iri bir korucu; ormandaki her izi okur, oku hiç boşa gitmez.'),
    s('adv-niels', 'Niels Marlow', 'insan', false, 'Gölge İzci', 'izci', 30, ['açgözlü', 'cesur'], 72, 'altinova', 'Eski bir yankesici; kampların içine sessizce girip çıkan, ganimeti ilk gören kişi.'),
  ],
};

/** Yerleşimlerde loncaya katılmayı bekleyen maceracı adayları (portreleri hazır). */
export const RECRUIT_POOL: MemberSeed[] = [
  s('adv-hollis', 'Hollis Varga', 'insan', false, 'Kılıççı', 'ön saf', 19, ['cesur', 'açgözlü'], 26, 'altinova', 'Liman arabacısının oğlu; tek derdi ilk kesesini doldurmak.'),
  s('adv-maren', 'Maren Ashwell', 'insan', true, 'Okçu', 'okçu', 21, ['temkinli', 'sadık'], 28, 'basakbuku', 'Başakbükü\'nde kuş kovalarken nişan almayı öğrendi.'),
  s('adv-jasper', 'Jasper Crowe', 'insan', false, 'Kalkanlı Öncü', 'ön saf', 23, ['sadık', 'sinirli'], 30, 'sogutcay', 'Sal ustasının yanından kaçıp kalkan kuşandı; kızınca gözü dönüyor.'),
  s('adv-frida', 'Frida Rendell', 'insan', true, 'Şifacı', 'şifacı', 25, ['merhametli', 'sadık'], 32, 'altinova', 'Şifahane yardımcılığından yola çıkmaya karar verdi.'),
  s('adv-kesta', 'Kesta Vaşakdiş', 'hayvan-soylu', true, 'İzci', 'izci', 20, ['cesur', 'sinirli'], 29, 'camliyuva', 'Vaşak kulaklı, çevik bir avcı kızı; sabırsız ama keskin.'),
  s('adv-brann', 'Brann Geyikboynuz', 'hayvan-soylu', false, 'Baltacı', 'ön saf', 22, ['sadık', 'cesur'], 31, 'camliyuva', 'Geyik soylu iri bir delikanlı; baltası kadar sözü de ağır.'),
  s('adv-ithorel', 'Ithorel Ashenleaf', 'elf', false, 'Okçu', 'okçu', 118, ['temkinli', 'merhametli'], 40, 'yesilkoru', 'Genç bir elf; insan dünyasını görmek için loncaya yazıldı.'),
  s('adv-tamsin', 'Tamsin Blackwood', 'insan', true, 'Mızrakçı', 'mızrak', 24, ['açgözlü', 'cesur'], 31, 'altinova', 'Muhafızlıktan ayrıldı; maaşı az bulmuştu.'),
  s('adv-wendel', 'Wendel Strand', 'insan', false, 'Kılıççı', 'ön saf', 34, ['temkinli', 'sadık'], 42, 'sogutcay', 'Kervan muhafızlığından yorgun düşmüş ama tecrübeli bir kılıççı.'),
  s('adv-yrsa', 'Yrsa Greystone', 'insan', true, 'Büyü Çırağı', 'büyücü', 28, ['açgözlü', 'temkinli'], 34, 'altinova', 'Bir simyacının yanında ateş ve duman büyüsü öğrendi.'),
  s('adv-lukka', 'Lukka Tavşanayak', 'hayvan-soylu', false, 'İzci', 'izci', 18, ['sinirli', 'merhametli'], 24, 'camliyuva', 'Tavşan kulaklı, hızlı bir ulak; koşmakta üstüne yok.'),
  s('adv-odile', 'Odile Penhallow', 'insan', true, 'Şifacı', 'şifacı', 30, ['merhametli', 'temkinli'], 33, 'basakbuku', 'Köy ebesinin yanında yetişti; ot ve sargıdan iyi anlar.'),
];

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

const RANK_BASE_SKILL: Record<GuildRank, number> = { C: 34, B: 58, A: 76 };
const RANK_TARGET_SIZE: Record<GuildRank, number> = { C: 4, B: 5, A: 6 };
/** Kişi başı günlük han, yemek, teçhizat bakımı (Bakır) */
const RANK_MEMBER_UPKEEP: Record<GuildRank, number> = { C: 30, B: 36, A: 42 };

/** Irka göre maceracı ömrü: emekliliğin başladığı yaş ve yaşlılık */
const RETIRE_AGE: Record<Race, number> = { insan: 46, 'hayvan-soylu': 42, elf: 650, cüce: 140, ork: 40, kuzeyli: 48 };

export function memberAge(m: PartyMember, now: number): number {
  return Math.max(0, Math.floor((now - m.bornAt) / YEAR));
}

function fromSeed(seed: MemberSeed | RecruitSeed, now: number, rand: () => number, extra?: Partial<PartyMember>): PartyMember {
  const isFull = 'role' in seed;
  return {
    id: seed.id,
    name: seed.name,
    race: seed.race,
    female: seed.female,
    role: isFull ? (seed as MemberSeed).role : 'Kılıççı',
    roleKind: isFull ? (seed as MemberSeed).roleKind : 'ön saf',
    bornAt: 'age' in seed ? now - (seed as MemberSeed).age * YEAR - Math.floor(rand() * 300) * DAY : (seed as RecruitSeed).bornAt,
    traits: [...seed.traits],
    skill: isFull ? (seed as MemberSeed).skill : 22 + Math.round(rand() * 8),
    loyalty: 60 + Math.round(rand() * 25) + (seed.traits.includes('sadık') ? 10 : 0),
    health: 100,
    status: 'sağlam',
    joinedAt: now,
    missions: 0,
    savingsCopper: 300 + Math.round(rand() * 900),
    sharesCopper: 0,
    rel: {},
    origin: seed.origin,
    notableId: 'notableId' in seed ? seed.notableId : undefined,
    bio: seed.bio,
    ...extra,
  };
}

function setRel(a: PartyMember, b: PartyMember, v: number) {
  a.rel[b.id] = clamp(Math.round(v), -100, 100);
  b.rel[a.id] = a.rel[b.id];
}

export function getRelOf(a: PartyMember, b: PartyMember): number {
  return a.rel[b.id] ?? 0;
}

function initialRel(a: PartyMember, b: PartyMember, rand: () => number): number {
  let v = 15 + rand() * 30;
  if (a.traits.includes('sinirli') || b.traits.includes('sinirli')) v -= 18;
  if (a.traits.includes('açgözlü') && b.traits.includes('açgözlü')) v -= 10;
  if (a.traits.includes('merhametli') || b.traits.includes('merhametli')) v += 8;
  if (a.origin === b.origin) v += 8;
  return v;
}

function joinParty(party: AdventurerParty, m: PartyMember, rand: () => number) {
  const list = party.members!;
  for (const o of list) setRel(m, o, initialRel(m, o, rand) - 10); // yeni gelene biraz mesafe
  list.push(m);
}

function active(party: AdventurerParty): PartyMember[] {
  return party.members ?? [];
}

/** Sefere çıkabilen (ağır yaralı olmayan) üyeler */
export function fitMembers(party: AdventurerParty): PartyMember[] {
  return active(party).filter((m) => m.status !== 'ağır yaralı');
}

export function traitShare(party: AdventurerParty, t: MemberTrait): number {
  const list = fitMembers(party);
  if (list.length === 0) return 0;
  return list.filter((m) => m.traits.includes(t)).length / list.length;
}

export function bestHealerSkill(party: AdventurerParty): number {
  let best = 0;
  for (const m of fitMembers(party)) {
    let v = m.roleKind === 'şifacı' ? m.skill : m.traits.includes('merhametli') ? m.skill * 0.35 : 0;
    if (m.roleKind === 'şifacı' && m.traits.includes('merhametli')) v *= 1.1;
    best = Math.max(best, v);
  }
  return best;
}

export function averageSkill(party: AdventurerParty, fitOnly = true): number {
  const list = fitOnly ? fitMembers(party) : active(party);
  if (list.length === 0) return 0;
  return list.reduce((a, m) => a + m.skill, 0) / list.length;
}

/**
 * Partinin gücü (1 = rütbesinin olağan gücü). Ustalık, teçhizat ve sefere çıkabilen kişi
 * sayısından gelir: eksik kadroyla çıkan parti zayıftır.
 */
export function partyPower(party: AdventurerParty): number {
  if (!party.members) return 1;
  const fit = fitMembers(party);
  if (fit.length === 0) return 0.4;
  const skillF = averageSkill(party) / RANK_BASE_SKILL[party.rank];
  const gearF = 0.88 + ((party.gear ?? 50) / 100) * 0.24;
  const sizeF = clamp(fit.length / RANK_TARGET_SIZE[party.rank], 0.4, 1.15);
  let roleF = 1;
  if (!fit.some((m) => m.roleKind === 'şifacı')) roleF -= 0.05;
  if (!fit.some((m) => m.roleKind === 'ön saf')) roleF -= 0.06;
  return clamp(skillF * gearF * (0.55 + 0.45 * sizeF) * roleF, 0.45, 1.45);
}

/** Alınan hasar çarpanı: güçlü, temkinli, şifacılı parti daha az yara alır; cesur parti daha çok. */
export function harmScale(party: AdventurerParty): number {
  if (!party.members) return 1;
  const pw = partyPower(party);
  return clamp(1.25 - 0.3 * pw + traitShare(party, 'cesur') * 0.18 - traitShare(party, 'temkinli') * 0.15, 0.6, 1.35);
}

export function partyUpkeepPerDay(party: AdventurerParty): number {
  if (!party.members) return party.dailyUpkeepCopper;
  const base = RANK_MEMBER_UPKEEP[party.rank];
  let total = 0;
  for (const m of party.members) total += base + (m.status === 'ağır yaralı' ? 14 : m.status === 'yaralı' ? 5 : 0);
  return total;
}

export function rosterSummaryOf(party: AdventurerParty): string {
  const counts = new Map<string, number>();
  for (const m of active(party)) counts.set(m.role, (counts.get(m.role) ?? 0) + 1);
  return [...counts.entries()].map(([r, n]) => (n > 1 ? `${n} ${r}` : r)).join(', ');
}

function syncParty(party: AdventurerParty) {
  party.memberCount = active(party).length;
  party.rosterSummary = rosterSummaryOf(party);
  party.dailyUpkeepCopper = partyUpkeepPerDay(party);
  party.woundedCount = active(party).filter((m) => m.status !== 'sağlam').length;
}

// ---------------------------------------------------------------------------
// Ad üretimi (yeni adaylar havuz bitince)
// ---------------------------------------------------------------------------

const HUMAN_SURNAMES = [
  'Ashcombe', 'Brightwater', 'Coldridge', 'Dunhallow', 'Everhart', 'Fairholm', 'Greaves', 'Hartwell', 'Ironside', 'Kettering',
  'Langley', 'Merrow', 'Northam', 'Oakhurst', 'Pellham', 'Quarles', 'Redfern', 'Saltmarsh', 'Thatcher', 'Underhill', 'Wainwright',
];
const ELF_SURNAMES = ['Dawnveil', 'Silverbrook', 'Mistral', 'Leafsong', 'Starfall', 'Windrel', 'Moonshade', 'Glimmerdew'];
const BEAST_SURNAMES = ['Kartalpençe', 'Tilkiyele', 'Ayıkulak', 'Kurtgöz', 'Vaşakyele', 'Porsukpençe', 'Geyikayak', 'Sansarkuyruk'];

const ROLE_TABLE: { role: string; kind: MemberRoleKind }[] = [
  { role: 'Kılıççı', kind: 'ön saf' },
  { role: 'Kalkanlı Öncü', kind: 'ön saf' },
  { role: 'Mızrakçı', kind: 'mızrak' },
  { role: 'Okçu', kind: 'okçu' },
  { role: 'İzci', kind: 'izci' },
  { role: 'Şifacı', kind: 'şifacı' },
];

const ALL_TRAITS: MemberTrait[] = ['cesur', 'temkinli', 'açgözlü', 'sadık', 'sinirli', 'merhametli'];

export function rollTraits(rand: () => number, base: MemberTrait[] = []): MemberTrait[] {
  const out: MemberTrait[] = [];
  for (const t of base) if (out.length < 2 && !out.includes(t)) out.push(t);
  let guard = 0;
  while (out.length < 2 && guard++ < 20) {
    const t = ALL_TRAITS[Math.floor(rand() * ALL_TRAITS.length)];
    if (out.includes(t)) continue;
    if ((t === 'cesur' && out.includes('temkinli')) || (t === 'temkinli' && out.includes('cesur'))) continue;
    out.push(t);
  }
  return out;
}

function usedNames(guild: GuildSystemState): Set<string> {
  const set = new Set<string>();
  for (const p of guild.parties) for (const m of p.members ?? []) set.add(m.name);
  for (const m of guild.memorial ?? []) set.add(m.name);
  for (const m of guild.freeAgents ?? []) set.add(m.name);
  return set;
}

function generateRecruit(guild: GuildSystemState, now: number, rand: () => number, wantKind?: MemberRoleKind): PartyMember {
  const r = rand();
  const race: Race = r < 0.68 ? 'insan' : r < 0.88 ? 'hayvan-soylu' : 'elf';
  const female = rand() < 0.45;
  const pools =
    race === 'elf'
      ? { f: ELF_FEMALE_NAMES, m: ELF_MALE_NAMES, s: ELF_SURNAMES }
      : race === 'hayvan-soylu'
        ? { f: BEAST_FEMALE_NAMES, m: BEAST_MALE_NAMES, s: BEAST_SURNAMES }
        : { f: HUMAN_FEMALE_NAMES, m: HUMAN_MALE_NAMES, s: HUMAN_SURNAMES };
  const taken = usedNames(guild);
  let name = '';
  for (let i = 0; i < 30 && !name; i++) {
    const given = (female ? pools.f : pools.m)[Math.floor(rand() * (female ? pools.f.length : pools.m.length))];
    const cand = `${given} ${pools.s[Math.floor(rand() * pools.s.length)]}`;
    if (!taken.has(cand) && !sharesPlayerName(cand)) name = cand;
  }
  if (!name) name = `${(female ? pools.f : pools.m)[0]} ${pools.s[0]} ${guild.nextMemberSeq ?? 1}`;
  const roleRow = wantKind ? ROLE_TABLE.find((x) => x.kind === wantKind) ?? ROLE_TABLE[0] : ROLE_TABLE[Math.floor(rand() * ROLE_TABLE.length)];
  const origin: SettlementId =
    race === 'elf' ? 'yesilkoru' : race === 'hayvan-soylu' ? 'camliyuva' : (['altinova', 'altinova', 'basakbuku', 'sogutcay'] as SettlementId[])[Math.floor(rand() * 4)];
  const age = race === 'elf' ? 110 + Math.floor(rand() * 80) : 18 + Math.floor(rand() * 9);
  const seq = (guild.nextMemberSeq = (guild.nextMemberSeq ?? 1) + 1);
  return fromSeed(
    {
      id: `adv-n${seq}`,
      name,
      race,
      female,
      role: roleRow.role,
      roleKind: roleRow.kind,
      age,
      traits: rollTraits(rand),
      skill: 20 + Math.round(rand() * 12),
      origin,
      bio: 'Lonca panosundaki ilanı görüp yazıldı; adı henüz duyulmamış.',
    },
    now,
    rand
  );
}

// ---------------------------------------------------------------------------
// Kurulum ve eski kayıtların tamamlanması
// ---------------------------------------------------------------------------

/** Eski kayıtları tamamlar: her partiye üyeler, teçhizat, rütbe sayaçları. */
export function ensureGuildRoster(guild: GuildSystemState, now: number, rand: () => number) {
  guild.memorial ??= [];
  guild.freeAgents ??= [];
  guild.usedPoolIds ??= [];
  guild.nextMemberSeq ??= 1;
  guild.nextPartySeq ??= 1;
  guild.nextRosterCheckAt ??= now + 12 * 60;
  for (const party of guild.parties) {
    if (!party.members) {
      party.members = [];
      const roster = STARTING_ROSTERS[party.id];
      if (roster) {
        for (const seed of roster) joinParty(party, fromSeed(seed, now, rand), rand);
      } else {
        // Eski ya da bilinmeyen parti: rosterSummary'den rolleri türet
        const want = Math.max(3, party.memberCount || RANK_TARGET_SIZE[party.rank]);
        for (let i = 0; i < want; i++) {
          const m = generateRecruit(guild, now, rand);
          m.skill = clamp(RANK_BASE_SKILL[party.rank] + Math.round((rand() - 0.5) * 12), 15, 92);
          joinParty(party, m, rand);
        }
      }
      // Kadro ilk kez kurulurken partinin birikmiş ortak kasası: birkaç aylık han ve teçhizat gideri
      syncParty(party);
      party.purseCopper = Math.max(party.purseCopper, Math.round(party.dailyUpkeepCopper * (party.rank === 'C' ? 50 : 80)));
    }
    party.gear ??= party.rank === 'A' ? 70 : party.rank === 'B' ? 55 : 40;
    party.rankSince ??= now;
    party.questsAtRank ??= party.completedQuests;
    party.retreatsAtRank ??= party.retreats;
    party.debtCopper ??= 0;
    party.sharesPaidCopper ??= 0;
    party.formedAt ??= now;
    syncParty(party);
  }
}

// ---------------------------------------------------------------------------
// Seferden sonra: yaralar, ölümler, tecrübe, dostluk
// ---------------------------------------------------------------------------

const WOUNDS_LIGHT = ['kolunda kesik', 'kaburgada morluk', 'burkulmuş bilek', 'omzunda ok sıyrığı', 'bacağında ısırık'];
const WOUNDS_HEAVY = ['kırık kol', 'derin karın yarası', 'kırık kaburga', 'parçalanmış omuz', 'ağır kafa darbesi'];

export type HarmSeverity = 'hafif' | 'orta' | 'ağır' | 'bozgun';

function pickWeighted<T>(items: T[], w: (x: T) => number, rand: () => number): T | undefined {
  const total = items.reduce((a, x) => a + w(x), 0);
  if (total <= 0) return undefined;
  let r = rand() * total;
  for (const x of items) {
    r -= w(x);
    if (r <= 0) return x;
  }
  return items[items.length - 1];
}

/**
 * Seferde alınan hasar üyelere dağıtılır. `dmg` parti sağlığındaki düşüş (yüzde puanı).
 * Döner: yaralanan ve ölenlerin adları (kayıt metni için).
 */
export function applyMissionHarm(
  guild: GuildSystemState,
  party: AdventurerParty,
  dmg: number,
  severity: HarmSeverity,
  now: number,
  b: MemberBridge,
  context: string
): { wounded: string[]; killed: string[] } {
  const out = { wounded: [] as string[], killed: [] as string[] };
  if (!party.members || dmg < 4) return out;
  const rand = b.rand;
  const fit = fitMembers(party);
  const healer = bestHealerSkill(party);
  const healF = 1 - healer / 220;
  let nWound = clamp(Math.round(dmg / 11), dmg >= 8 ? 1 : 0, fit.length);
  if (severity === 'bozgun') nWound = Math.max(nWound, Math.ceil(fit.length * 0.6));
  const weight = (m: PartyMember) =>
    (m.roleKind === 'ön saf' ? 2.2 : m.roleKind === 'mızrak' ? 1.6 : m.roleKind === 'şifacı' || m.roleKind === 'büyücü' ? 0.7 : 1) *
    (m.traits.includes('cesur') ? 1.5 : 1) *
    (m.traits.includes('temkinli') ? 0.7 : 1) *
    (1.4 - m.skill / 120);
  const pool = [...fit];
  for (let i = 0; i < nWound && pool.length > 0; i++) {
    const m = pickWeighted(pool, weight, rand)!;
    pool.splice(pool.indexOf(m), 1);
    // Ölüm riski: bozgunda gerçek, büyük çatışmada küçük; şifacı ve ustalık korur
    const deathBase = severity === 'bozgun' ? 0.07 : severity === 'ağır' ? 0.018 : severity === 'orta' ? 0.004 : 0;
    const deathP = deathBase * healF * (1.25 - m.skill / 160) * (m.traits.includes('cesur') ? 1.3 : 1);
    if (rand() < deathP) {
      memberLeaves(guild, party, m, 'öldü', `${context} sırasında hayatını kaybetti.`, now, b);
      out.killed.push(m.name);
      continue;
    }
    const heavy = severity === 'bozgun' ? rand() < 0.6 : severity === 'ağır' ? rand() < 0.35 : severity === 'orta' ? rand() < 0.12 : false;
    const list = heavy ? WOUNDS_HEAVY : WOUNDS_LIGHT;
    m.wound = list[Math.floor(rand() * list.length)];
    m.status = heavy ? 'ağır yaralı' : 'yaralı';
    m.health = clamp(m.health - (heavy ? 45 + rand() * 25 : 12 + rand() * 18), 5, 100);
    const days = heavy ? 18 + rand() * 26 : 3 + rand() * 6;
    m.woundUntil = now + Math.round(days * healF * DAY);
    out.wounded.push(m.name);
  }
  if (out.killed.length > 0) {
    // Ölen arkadaşın yasını tutanlar: dostları sarsılır, sadakat düşer (ama sadıklar kenetlenir)
    for (const o of active(party)) o.loyalty = clamp(o.loyalty + (o.traits.includes('sadık') ? 2 : -7), 0, 100);
  }
  syncParty(party);
  return out;
}

/** Görev sonrası tecrübe ve dostluk. `outcome`: zafer, geri çekilme ya da bozgun. */
export function afterMission(party: AdventurerParty, outcome: 'zafer' | 'çekilme' | 'bozgun', hard: boolean, rand: () => number) {
  if (!party.members) return;
  const fit = fitMembers(party);
  for (const m of active(party)) {
    m.missions++;
    // Tecrübe yavaş birikir: C sınıfı bir parti ~1,5–2 yılda B ustalığına (~47+) varır
    // Rütbenin işleri belli bir ustalıktan sonra pek bir şey öğretmez (C işleri ~60'ta tıkanır)
    const ceilingF = clamp((RANK_BASE_SKILL[party.rank] + 28 - m.skill) / 24, 0.04, 1);
    const gain = (outcome === 'zafer' ? (hard ? 0.6 : 0.22) : outcome === 'çekilme' ? 0.3 : 0.22) * (1 - m.skill / 105) * ceilingF;
    m.skill = clamp(m.skill + gain * (0.7 + rand() * 0.6), 5, 98);
    m.loyalty = clamp(m.loyalty + (outcome === 'zafer' ? 1.5 : outcome === 'çekilme' ? -2 : -5), 0, 100);
  }
  for (let i = 0; i < fit.length; i++) {
    for (let j = i + 1; j < fit.length; j++) {
      const a = fit[i];
      const c = fit[j];
      let d = outcome === 'zafer' ? 2 : -1;
      if (outcome !== 'zafer' && (a.traits.includes('sinirli') || c.traits.includes('sinirli'))) d -= 3;
      setRel(a, c, getRelOf(a, c) + d);
    }
  }
  party.gear = clamp((party.gear ?? 50) - (hard ? 4 : 1.5), 10, 100);
}

// ---------------------------------------------------------------------------
// Ayrılma, ölüm, emeklilik
// ---------------------------------------------------------------------------

export function memberLeaves(
  guild: GuildSystemState,
  party: AdventurerParty,
  m: PartyMember,
  reason: DepartureKind,
  note: string,
  now: number,
  b: MemberBridge
) {
  const list = party.members!;
  const idx = list.indexOf(m);
  if (idx >= 0) list.splice(idx, 1);
  for (const o of list) delete o.rel[m.id];
  guild.memorial!.unshift({ id: m.id, name: m.name, race: m.race, role: m.role, partyName: party.name, reason, at: now, note, notableId: m.notableId });
  if (guild.memorial!.length > 40) guild.memorial!.length = 40;
  if (m.notableId) b.notableFate?.(m.notableId, reason, note);
  syncParty(party);
  const who = `${m.name} (${m.role})`;
  if (reason === 'öldü') {
    b.log('retreat', `${party.name}: ${m.name} hayatını kaybetti`, `${who} ${note} Arkadaşları onu ${m.origin === 'altinova' ? 'Altınova mezarlığına' : 'memleketine'} gönderdi.`, party.rank);
    b.event(`Maceracı ${m.name} öldü`, `${party.name} üyesi ${who} ${note}`, m.origin);
    b.rumor?.('adventurer_death', `${party.name} üyesi ${m.name}`, `adv:${m.id}`, 'altinova');
  } else if (reason === 'emekli oldu') {
    b.log('encounter', `${m.name} kılıcını astı`, `${who} ${note}`, party.rank);
    b.event(`Maceracı ${m.name} emekli oldu`, `${party.name} üyesi ${who} ${note}`, m.origin);
  } else if (reason === 'ayrıldı') {
    b.log('encounter', `${m.name} partiden ayrıldı`, `${who} ${note}`, party.rank);
  }
}

// ---------------------------------------------------------------------------
// Para: pay dağıtımı, teçhizat, borç
// ---------------------------------------------------------------------------

/** Kasada tutulan yedek: C ~70, B/A ~110 günlük gider (üst rütbelerin işi seyrek). Fazlası pay olur. */
export function reserveCopper(party: AdventurerParty): number {
  return Math.round(party.dailyUpkeepCopper * (party.rank === 'C' ? 70 : 110));
}

/** Seferden dönüşte: borcu öde, teçhizatı yenile, kasanın fazlasını payla. */
export function settleAccounts(guild: GuildSystemState, party: AdventurerParty, now: number, b: MemberBridge) {
  if (!party.members) return;
  syncParty(party);
  if ((party.debtCopper ?? 0) > 0 && party.purseCopper > 0) {
    const pay = Math.min(party.debtCopper!, party.purseCopper);
    party.debtCopper! -= pay;
    party.purseCopper -= pay;
  }
  const reserve = reserveCopper(party);
  // Teçhizat yenileme: kasa yedeğin üstündeyse ve teçhizat yıpranmışsa
  const gear = party.gear ?? 50;
  if (gear < 78 && party.purseCopper > reserve * 1.25) {
    const cost = Math.round(party.members.length * (250 + gear * 6));
    if (party.purseCopper - cost > reserve) {
      party.purseCopper -= cost;
      party.totalExpensesCopper += cost;
      party.gear = clamp(gear + 18, 0, 100);
      b.log('dispatch', `${party.name} teçhizat yeniledi`, `Zırh onarımı, yeni ok ve ilaç için ${formatMoneyCompact(cost)} harcandı (teçhizat %${Math.round(party.gear)}).`, party.rank);
    }
  }
  // Pay dağıtımı
  if (party.purseCopper > reserve) {
    const excess = party.purseCopper - reserve;
    const pot = Math.floor(excess * 0.7);
    const each = Math.floor(pot / party.members.length);
    if (each >= 50) {
      for (const m of party.members) {
        m.savingsCopper += each;
        m.sharesCopper += each;
        if (m.traits.includes('açgözlü')) m.loyalty = clamp(m.loyalty + 2, 0, 100);
      }
      party.purseCopper -= each * party.members.length;
      party.sharesPaidCopper = (party.sharesPaidCopper ?? 0) + each * party.members.length;
      party.lastShareAt = now;
      party.lastShareEachCopper = each;
    }
  }
}

/** Günlük gider kasa yetmezse borca yazılır. */
export function chargeUpkeep(party: AdventurerParty, paid: number) {
  if (party.purseCopper >= paid) {
    party.purseCopper -= paid;
  } else {
    party.debtCopper = (party.debtCopper ?? 0) + (paid - party.purseCopper);
    party.purseCopper = 0;
  }
}

// ---------------------------------------------------------------------------
// Günlük iyileşme ve haftalık parti içi hayat
// ---------------------------------------------------------------------------

/** Saatlik: üye yaraları zamanı gelince kapanır; kişisel keseler azar azar harcanır. */
export function stepMembersHourly(party: AdventurerParty, now: number, herbMult: number) {
  if (!party.members) return;
  let changed = false;
  for (const m of party.members) {
    if (m.status !== 'sağlam') {
      m.health = clamp(m.health + 0.12 * herbMult, 0, 100);
      if (m.woundUntil !== undefined && now >= m.woundUntil) {
        m.status = 'sağlam';
        m.wound = undefined;
        m.woundUntil = undefined;
        m.health = Math.max(m.health, 85);
        changed = true;
      }
    } else if (m.health < 100) {
      m.health = clamp(m.health + 0.2, 0, 100);
    }
    // Kişisel kese: han dışı harcamalar, aileye gönderilen para (günde ~%0,3)
    m.savingsCopper = Math.max(0, m.savingsCopper * (1 - 0.003 / 24));
  }
  if (changed) syncParty(party);
}

function isHome(party: AdventurerParty): boolean {
  return party.status === 'idle' || party.status === 'recovering';
}

/**
 * Günde bir: kavgalar, küsüp ayrılanlar, emeklilik, yeni üye alımı, borç ve dağılma,
 * rütbe atlama, yeni parti kurulması.
 */
export function stepGuildRosterDaily(guild: GuildSystemState, now: number, b: MemberBridge) {
  const rand = b.rand;
  for (const party of [...guild.parties]) {
    if (!party.members) continue;
    syncParty(party);
    const home = isHome(party);

    // Borçlu parti: üyeler huzursuz
    let debtDays = party.dailyUpkeepCopper > 0 ? (party.debtCopper ?? 0) / party.dailyUpkeepCopper : 0;
    // Borç uzarsa sadık üyeler kendi keselerinden kasaya para koyar
    if (debtDays > 14 && home) {
      let put = 0;
      for (const m of party.members) {
        if (m.loyalty < 35 && !m.traits.includes('sadık')) continue;
        const share = Math.floor(m.savingsCopper * (m.traits.includes('açgözlü') ? 0.15 : 0.4));
        const give = Math.min(share, Math.ceil((party.debtCopper ?? 0) / party.members.length) + party.dailyUpkeepCopper * 10);
        if (give <= 0) continue;
        m.savingsCopper -= give;
        put += give;
      }
      if (put > 0) {
        const pay = Math.min(put, party.debtCopper ?? 0);
        party.debtCopper = (party.debtCopper ?? 0) - pay;
        party.purseCopper += put - pay;
        b.log('dispatch', `${party.name} üyeleri kasaya para koydu`, `Han ve demirci borcu için üyeler kendi keselerinden ${formatMoneyCompact(put)} çıkardı.`, party.rank);
        debtDays = party.dailyUpkeepCopper > 0 ? (party.debtCopper ?? 0) / party.dailyUpkeepCopper : 0;
      }
    }
    if (debtDays > 0) for (const m of party.members) m.loyalty = clamp(m.loyalty - (m.traits.includes('açgözlü') ? 0.8 : 0.35), 0, 100);

    if (home) {
      // Kavga: arası en kötü iki üye
      const list = party.members;
      // Kavga: partide yılda birkaç kez; sinirliler ve borç sıklaştırır
      if (list.length >= 2 && rand() < 0.006 + traitShare(party, 'sinirli') * 0.014 + (debtDays > 0 ? 0.01 : 0)) {
        let worst: [PartyMember, PartyMember] | null = null;
        let worstV = Infinity;
        for (let i = 0; i < list.length; i++)
          for (let j = i + 1; j < list.length; j++) {
            const v = getRelOf(list[i], list[j]) + (list[i].traits.includes('sinirli') || list[j].traits.includes('sinirli') ? -15 : 0);
            if (v < worstV) {
              worstV = v;
              worst = [list[i], list[j]];
            }
          }
        if (worst && worstV < 30) {
          const [a, c] = worst;
          setRel(a, c, getRelOf(a, c) - (12 + rand() * 10));
          a.loyalty = clamp(a.loyalty - 3, 0, 100);
          c.loyalty = clamp(c.loyalty - 3, 0, 100);
          const why = debtDays > 0 ? 'kasadaki borç yüzünden' : a.traits.includes('açgözlü') || c.traits.includes('açgözlü') ? 'ganimet payı yüzünden' : 'bir sefer kararı yüzünden';
          b.log('encounter', `${party.name}: handa kavga`, `${a.name} ile ${c.name} ${why} birbirine girdi; Haldor ikisini zor ayırdı.`, party.rank);
          // Barışma ya da kopuş
          if (getRelOf(a, c) < -55) {
            const leaver = a.loyalty < c.loyalty ? a : c;
            if (leaver.loyalty < 55 && !leaver.traits.includes('sadık')) {
              memberLeaves(guild, party, leaver, 'ayrıldı', `${leaver === a ? c.name : a.name} ile arası düzelmeyince eşyasını toplayıp gitti.`, now, b);
              addFreeAgent(guild, leaver, now);
            }
          }
        }
      }
      // Dostlar arasında küçük barışmalar
      for (const m of party.members)
        for (const o of party.members) if (m.id < o.id && getRelOf(m, o) < 40 && rand() < 0.02) setRel(m, o, getRelOf(m, o) + 3);

      // Sadakati bitenler ayrılır
      for (const m of [...party.members]) {
        if (m.loyalty >= 22 || m.traits.includes('sadık') && m.loyalty >= 10) continue;
        if (rand() < 0.08) {
          const why = debtDays > 0 ? 'Partinin borcu ödenmeyince başka bir iş aramaya gitti.' : m.traits.includes('açgözlü') ? 'Payını az bulup daha cömert bir kervana muhafız oldu.' : 'Partiye küsüp memleketine döndü.';
          memberLeaves(guild, party, m, 'ayrıldı', why, now, b);
        }
      }

      // Emeklilik: yaş, birikim, yaralar
      for (const m of [...party.members]) {
        const age = memberAge(m, now);
        const retireAge = RETIRE_AGE[m.race];
        let p = 0;
        if (age >= retireAge) p += 0.0025 + (age - retireAge) * (m.race === 'elf' ? 0.00003 : 0.0009);
        if (m.savingsCopper > 45000 && age > retireAge * 0.7) p += 0.002;
        if (m.status === 'ağır yaralı' && m.health < 30) p += 0.004;
        if (rand() < p) {
          const why =
            m.status === 'ağır yaralı'
              ? `${m.wound ?? 'yarası'} iyileşse de eskisi gibi olmayacağını anlayınca kılıcını astı.`
              : m.savingsCopper > 45000
                ? `Biriktirdiği ${formatMoneyCompact(m.savingsCopper)} ile ${m.origin === 'altinova' ? 'Altınova\'da bir dükkân' : 'memleketinde bir ev'} aldı.`
                : 'Yaşı ilerleyince yolları gençlere bıraktı.';
          memberLeaves(guild, party, m, 'emekli oldu', why, now, b);
        }
      }

      // Eksik kadroyu tamamla
      const target = RANK_TARGET_SIZE[party.rank];
      if (party.members.length < target && rand() < 0.12) recruitInto(guild, party, now, b);
    }

    // Dağılma: üye kalmadıysa, borç büyüdüyse
    // Uzun süre borçlu kalan (45+ günlük gider) ya da kadrosu çöken parti dağılır
    if (home && (party.members.length < 2 || debtDays > 60)) {
      disbandParty(guild, party, debtDays > 60 ? 'borç' : 'kadro', now, b);
      continue;
    }

    // Rütbe atlama (yalnızca handa, sağlam kadroyla)
    if (home) maybePromote(guild, party, now, b);
  }

  // Yeni parti kurulması: C sınıfı parti azaldıysa
  const cCount = guild.parties.filter((p) => p.rank === 'C').length;
  if ((cCount < 2 || guild.parties.length < 4) && guild.parties.length < 6 && rand() < 1 / 30) {
    formNewParty(guild, now, b);
  }
}

function addFreeAgent(guild: GuildSystemState, m: PartyMember, now: number) {
  if (m.loyalty < 0) return;
  const age = memberAge(m, now);
  if (age >= RETIRE_AGE[m.race]) return;
  m.loyalty = 55;
  m.rel = {};
  m.status = m.status === 'ağır yaralı' ? 'yaralı' : m.status;
  guild.freeAgents!.push(m);
  if (guild.freeAgents!.length > 8) guild.freeAgents!.shift();
}

/** Sıradaki aday: boştaki maceracı → büyüyüp maceracı olan kartlı çocuk → hazır aday havuzu → yeni biri. */
function nextRecruit(guild: GuildSystemState, party: AdventurerParty | null, now: number, b: MemberBridge): PartyMember {
  const rand = b.rand;
  const want = party ? missingRole(party) : undefined;
  // 1. Boştaki maceracılar (rütbeye en yakın ustalıkta olan)
  const fa = guild.freeAgents ?? [];
  if (fa.length > 0) {
    const base = party ? RANK_BASE_SKILL[party.rank] : 34;
    fa.sort((x, y) => Math.abs(x.skill - base) - Math.abs(y.skill - base));
    const m = fa.shift()!;
    m.joinedAt = now;
    return m;
  }
  // 2. Kartlı çocuklardan maceracı olanlar
  const seed = b.takeNotableRecruit?.();
  if (seed) {
    const roleRow = want ? ROLE_TABLE.find((x) => x.kind === want) ?? ROLE_TABLE[0] : ROLE_TABLE[Math.floor(rand() * ROLE_TABLE.length)];
    return fromSeed(seed, now, rand, { role: roleRow.role, roleKind: roleRow.kind, skill: 22 + Math.round(rand() * 10) });
  }
  // 3. Hazır aday havuzu (portreli)
  const used = new Set(guild.usedPoolIds ?? []);
  const pool = RECRUIT_POOL.filter((x) => !used.has(x.id));
  if (pool.length > 0) {
    const pick = (want ? pool.find((x) => x.roleKind === want) : undefined) ?? pool[Math.floor(rand() * pool.length)];
    guild.usedPoolIds!.push(pick.id);
    return fromSeed(pick, now, rand);
  }
  // 4. Yeni biri
  return generateRecruit(guild, now, rand, want);
}

function missingRole(party: AdventurerParty): MemberRoleKind | undefined {
  const kinds = new Set(active(party).map((m) => m.roleKind));
  if (!kinds.has('şifacı')) return 'şifacı';
  if (!kinds.has('ön saf')) return 'ön saf';
  if (!kinds.has('okçu') && !kinds.has('izci')) return 'okçu';
  return undefined;
}

function recruitInto(guild: GuildSystemState, party: AdventurerParty, now: number, b: MemberBridge) {
  const m = nextRecruit(guild, party, now, b);
  joinParty(party, m, b.rand);
  syncParty(party);
  const from = m.notableId ? ' Ailesinin itirazlarına rağmen yola çıktı.' : '';
  b.log('dispatch', `${party.name} yeni üye aldı`, `${m.name} (${m.role}) partiye katıldı.${from}`, party.rank);
  if (m.notableId) b.event(`${m.name} maceracı oldu`, `${m.name}, Altınova loncasında ${party.name} saflarına katıldı.`, m.origin);
}

const NEW_PARTY_NAMES = [
  'Kızıl Fener Yoldaşları',
  'Çınar Kalkanı',
  'Yıldız Okları',
  'Sarp Yol Gezginleri',
  'Tunç Mızrak Kardeşliği',
  'Ayaz Sancağı',
  'Kül Kartal Bölüğü',
  'Sabah Yıldızı Takımı',
  'Gri Pelerinliler',
  'Meşe Yürekliler',
];

function formNewParty(guild: GuildSystemState, now: number, b: MemberBridge) {
  const takenNames = new Set(guild.parties.map((p) => p.name));
  // Yakın zamanda dağılan partilerin adı bir süre kullanılmaz
  const recent = (guild.disbandedNames ?? []).slice(-4);
  const name =
    NEW_PARTY_NAMES.find((n) => !takenNames.has(n) && !recent.includes(n)) ??
    NEW_PARTY_NAMES.find((n) => !takenNames.has(n)) ??
    `${NEW_PARTY_NAMES[0]} ${guild.nextPartySeq}`;
  const seq = guild.nextPartySeq!++;
  const template = guild.parties[0];
  const party: AdventurerParty = {
    id: `c-n${seq}`,
    name,
    rank: 'C',
    memberCount: 0,
    rosterSummary: '',
    specialty: 'Yeni kurulmuş bir parti: orman toplama, yol devriyesi ve küçük kamplar',
    status: 'idle',
    originX: template?.originX ?? 0,
    originY: template?.originY ?? 0,
    currentX: template?.originX ?? 0,
    currentY: template?.originY ?? 0,
    targetX: template?.originX ?? 0,
    targetY: template?.originY ?? 0,
    targetCol: template?.targetCol ?? 0,
    targetRow: template?.targetRow ?? 0,
    phaseStartMinutes: now,
    phaseEndMinutes: now,
    recoveryUntilMinutes: now,
    nextReadyAtMinutes: now + 24 * 60,
    healthPct: 100,
    woundedCount: 0,
    earsCarried: 0,
    totalEarsTurnedIn: 0,
    dailyUpkeepCopper: 0,
    upkeepAccCopper: 0,
    totalExpensesCopper: 0,
    totalEarnedCopper: 0,
    // Yeni partinin kesesi: loncanın başlangıç avansı + üyelerin koyduğu birikim
    purseCopper: 1500,
    completedQuests: 0,
    retreats: 0,
    lastOutcomeNote: 'Yeni kuruldu; ilk ilanını seçmek için panonun önünde bekliyor.',
    members: [],
    gear: 35,
    rankSince: now,
    questsAtRank: 0,
    retreatsAtRank: 0,
    debtCopper: 0,
    sharesPaidCopper: 0,
    formedAt: now,
  };
  for (let i = 0; i < 4; i++) joinParty(party, nextRecruit(guild, party, now, b), b.rand);
  // Yeni partinin üyeleri kendi birikimlerinden kasaya katkı koyar
  for (const m of party.members!) {
    const put = Math.min(m.savingsCopper, 400);
    m.savingsCopper -= put;
    party.purseCopper += put;
  }
  syncParty(party);
  guild.parties.push(party);
  b.log('dispatch', `Yeni parti kuruldu: ${name}`, `${party.members!.map((m) => `${m.name} (${m.role})`).join(', ')} lonca defterine C sınıfı parti olarak yazıldı.`, 'C');
  b.event(`Altınova loncasında yeni parti: ${name}`, `${party.members!.map((m) => m.name).join(', ')} birlikte yola çıkmak için ant içti.`, 'altinova');
}

function disbandParty(guild: GuildSystemState, party: AdventurerParty, why: 'borç' | 'kadro', now: number, b: MemberBridge) {
  const idx = guild.parties.indexOf(party);
  if (idx < 0) return;
  guild.parties.splice(idx, 1);
  guild.disbandedNames ??= [];
  guild.disbandedNames.push(party.name);
  const names = (party.members ?? []).map((m) => m.name);
  for (const m of [...(party.members ?? [])]) {
    memberLeaves(guild, party, m, 'parti dağıldı', `${party.name} dağılınca ortada kaldı.`, now, b);
    addFreeAgent(guild, m, now);
  }
  // Açık kalan ilanı boşa çıkar
  for (const q of guild.quests) if (q.assignedPartyId === party.id && q.status === 'active') {
    q.status = 'open';
    q.assignedPartyId = undefined;
  }
  const detail =
    why === 'borç'
      ? `${party.name} han ve demirci borcunu ödeyemeyince dağıldı${names.length ? `; ${names.join(', ')} yeni bir parti arıyor` : ''}.`
      : `${party.name} kayıplardan sonra ayakta kalamadı ve dağıldı${names.length ? `; geriye kalan ${names.join(', ')} başka partilere yazılmayı bekliyor` : ''}.`;
  b.log('retreat', `${party.name} dağıldı`, detail, party.rank);
  b.event(`Lonca partisi dağıldı: ${party.name}`, detail, 'altinova');
  b.rumor?.('party_split', party.name, `party:${party.id}`, 'altinova');
}

function maybePromote(guild: GuildSystemState, party: AdventurerParty, now: number, b: MemberBridge) {
  const days = (now - (party.rankSince ?? now)) / DAY;
  const quests = party.completedQuests - (party.questsAtRank ?? 0);
  const retreats = party.retreats - (party.retreatsAtRank ?? 0);
  const avg = averageSkill(party, false);
  const full = (party.members?.length ?? 0) >= RANK_TARGET_SIZE[party.rank] - 1;
  let to: GuildRank | null = null;
  // Terfi seyrektir: C→B ~1,5 yıl iyi sicil, B→A ancak loncada A partisi kalmadıysa ve uzun bir sicille
  if (party.rank === 'C' && days >= 540 && quests >= 40 && retreats <= quests * 0.2 && avg >= 50 && full && guild.parties.filter((p) => p.rank === 'B').length < 2)
    to = 'B';
  else if (party.rank === 'B' && days >= 900 && quests >= 50 && retreats <= quests * 0.12 && avg >= 70 && full && !guild.parties.some((p) => p.rank === 'A'))
    to = 'A';
  if (!to) {
    // Kadrosu çökmüş üst sınıf parti bir alt sınıfa iner
    if (party.rank !== 'C' && avg < RANK_BASE_SKILL[party.rank] - 22 && days >= 120) {
      const down: GuildRank = party.rank === 'A' ? 'B' : 'C';
      party.rank = down;
      party.rankSince = now;
      party.questsAtRank = party.completedQuests;
      party.retreatsAtRank = party.retreats;
      syncParty(party);
      b.log('encounter', `${party.name} ${down} sınıfına indirildi`, 'Kayıplardan sonra kadronun tecrübesi sınıfına yetmiyor; lonca kâtibi Selene sınıfını düşürdü.', down);
    }
    return;
  }
  party.rank = to;
  party.rankSince = now;
  party.questsAtRank = party.completedQuests;
  party.retreatsAtRank = party.retreats;
  for (const m of party.members ?? []) m.loyalty = clamp(m.loyalty + 10, 0, 100);
  syncParty(party);
  const detail = `${quests} görevi ${retreats} geri çekilmeyle tamamlayan ${party.name}, lonca kâtibinin önerisiyle ${to} sınıfına yükseldi. Artık daha büyük kamplara ve daha iyi ücretli işlere çıkabilecek.`;
  b.log('victory', `${party.name} ${to} sınıfına yükseldi`, detail, to);
  b.event(`${party.name} ${to} sınıfına yükseldi`, detail, 'altinova');
  b.rumor?.('party_feat', party.name, `party:${party.id}`, 'altinova');
}

/** Arayüz için kısa ilişki notu: partideki en iyi dostu ve küs olduğu kişi */
export function memberTies(party: AdventurerParty, m: PartyMember): { friend?: string; rival?: string } {
  let friend: PartyMember | undefined;
  let rival: PartyMember | undefined;
  for (const o of active(party)) {
    if (o.id === m.id) continue;
    const v = getRelOf(m, o);
    if (v >= 45 && (!friend || v > getRelOf(m, friend))) friend = o;
    if (v <= -25 && (!rival || v < getRelOf(m, rival))) rival = o;
  }
  return { friend: friend?.name.split(' ')[0], rival: rival?.name.split(' ')[0] };
}
