import { abilityMod, ABILITY_LABEL, formatMod, noteAbilityUse, rollBonus, type AbilityId, type PlayerCharacter } from './character';
import { rollDie } from './dice';

/**
 * Beceriler ve karakter gelişimi.
 *
 * Beceriler kullanıldıkça gelişir (zar atılan her girişim biraz öğretir; başarısızlık az,
 * ağır başarısızlık daha çok). Öğretmenler, yoldaşlar, kitaplar ve bir ustayı izlemek de öğretir.
 * Aşırı güçlenmeye karşı: toplam beceri tavanı, gittikçe yavaşlayan ilerleme, zara en çok +3,
 * kendi başına en çok 4. düzey (sonrası için öğretmen, 8+ için ustalık sınavı) ve uzun süre
 * kullanılmayan becerinin yavaşça bir tabana kadar körelmesi.
 *
 * Bütün oyuncu gelişimi `character.prog` içinde durur; böylece kayda kendiliğinden girer.
 */

const DAY = 24 * 60;

// ---------------------------------------------------------------------------
// Beceri tanımları

export type SkillFamily = 'savas' | 'doga' | 'sosyal' | 'zanaat' | 'mistik';

export const FAMILY_LABEL: Record<SkillFamily, string> = {
  savas: 'Dövüş',
  doga: 'Doğa',
  sosyal: 'Toplum',
  zanaat: 'Zanaat',
  mistik: 'Gizem',
};

export type SkillId =
  | 'kilic' | 'balta' | 'mizrak' | 'yay' | 'kalkan' | 'yumruk'
  | 'iz' | 'avcilik' | 'tuzak' | 'otlar' | 'hayvan' | 'yon' | 'gizlilik'
  | 'ikna' | 'pazarlik' | 'yalan' | 'gozdagi' | 'gorgu' | 'sokak'
  | 'asci' | 'demirci' | 'deri' | 'simya' | 'okuma'
  | 'sifa' | 'kutsama' | 'ruh';

export interface SkillDef {
  label: string;
  family: SkillFamily;
  ability: AbilityId;
  hint: string;
}

export const SKILLS: Record<SkillId, SkillDef> = {
  kilic: { label: 'Kılıç ve hançer', family: 'savas', ability: 'ceviklik', hint: 'kılıç, hançer, bıçak' },
  balta: { label: 'Balta ve topuz', family: 'savas', ability: 'guc', hint: 'balta, sopa, değnek' },
  mizrak: { label: 'Mızrak', family: 'savas', ability: 'guc', hint: 'mızrak, uzun sırık' },
  yay: { label: 'Okçuluk', family: 'savas', ability: 'ceviklik', hint: 'yay ve ok' },
  kalkan: { label: 'Kalkan ve savunma', family: 'savas', ability: 'dayaniklilik', hint: 'darbe karşılamak, kalkan' },
  yumruk: { label: 'Yumruk dövüşü', family: 'savas', ability: 'guc', hint: 'silahsız, güreş, eldeki taş' },
  iz: { label: 'İz sürme', family: 'doga', ability: 'sezgi', hint: 'iz okumak, peşine düşmek' },
  avcilik: { label: 'Avcılık', family: 'doga', ability: 'ceviklik', hint: 'av yaklaşmak, vurmak, yüzmek' },
  tuzak: { label: 'Tuzakçılık', family: 'doga', ability: 'zeka', hint: 'tuzak kurmak ve bulmak' },
  otlar: { label: 'Otlar', family: 'doga', ability: 'zeka', hint: 'şifalı ve zehirli bitkiler, toplayıcılık' },
  hayvan: { label: 'Hayvan dostluğu', family: 'doga', ability: 'sezgi', hint: 'hayvanı yatıştırmak, evcilleştirmek' },
  yon: { label: 'Yol bulma', family: 'doga', ability: 'sezgi', hint: 'yön, su, kestirme yollar' },
  gizlilik: { label: 'Gizlilik', family: 'doga', ability: 'ceviklik', hint: 'sessiz yürümek, saklanmak, sızmak' },
  ikna: { label: 'İkna', family: 'sosyal', ability: 'karizma', hint: 'gönül kazanmak, razı etmek' },
  pazarlik: { label: 'Pazarlık', family: 'sosyal', ability: 'karizma', hint: 'fiyat kırmak, değer bilmek' },
  yalan: { label: 'Yalan', family: 'sosyal', ability: 'karizma', hint: 'kandırmak, kılık, rol' },
  gozdagi: { label: 'Gözdağı', family: 'sosyal', ability: 'karizma', hint: 'korkutmak, sindirmek' },
  gorgu: { label: 'Görgü', family: 'sosyal', ability: 'karizma', hint: 'soylularla konuşmak, töre' },
  sokak: { label: 'Sokak bilgisi', family: 'sosyal', ability: 'sezgi', hint: 'söylenti, yalan sezmek, kara borsa' },
  asci: { label: 'Aşçılık', family: 'zanaat', ability: 'sezgi', hint: 'yemek pişirmek' },
  demirci: { label: 'Demircilik', family: 'zanaat', ability: 'guc', hint: 'dövmek, bilemek, onarmak' },
  deri: { label: 'Dericilik', family: 'zanaat', ability: 'ceviklik', hint: 'post yüzmek, tabaklamak, dikmek' },
  simya: { label: 'Simya', family: 'zanaat', ability: 'zeka', hint: 'merhem, iksir, zehir' },
  okuma: { label: 'Okuma yazma', family: 'zanaat', ability: 'zeka', hint: 'bu diyarın yazısı' },
  sifa: { label: 'Şifa', family: 'mistik', ability: 'sezgi', hint: 'yara sarmak, hastalık' },
  kutsama: { label: 'Kutsama', family: 'mistik', ability: 'karizma', hint: 'koruyucu dua, moral' },
  ruh: { label: 'Ruh okuma', family: 'mistik', ability: 'sezgi', hint: 'gizli niyeti ve ruhları sezmek (nadir)' },
};

export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

/** Düzey adları */
export function rankLabel(level: number): string {
  if (level <= 0) return 'bilmiyor';
  if (level <= 2) return 'acemi';
  if (level <= 4) return 'kalfa';
  if (level <= 7) return 'usta';
  return 'büyük usta';
}

/** Düzey L için gereken toplam deneyim: 10, 30, 60, 100 … 550 */
export function skillXpFor(level: number): number {
  return 5 * level * (level + 1);
}

export const MAX_SKILL = 10;
/** Kendi başına (öğretmensiz) ulaşılabilecek en yüksek düzey */
export const SELF_TAUGHT_GATE = 4;
/** Öğretmenle en çok bu düzey; ötesi ustalık sınavıyla */
export const TEACHER_GATE = 7;
/** Bütün becerilerin düzeyleri toplamı bunu geçemez */
export const TOTAL_CAP = 48;

// ---------------------------------------------------------------------------
// Durum

export interface SkillState {
  xp: number;
  /** Son kullanıldığı oyun dakikası */
  used: number;
  /** Ulaşılmış en yüksek düzey (körelmenin tabanı için) */
  peak: number;
  /** Ulaşılabilecek en yüksek düzey (öğretmen ve sınav açar) */
  gate: number;
  /** "Öğretmen gerek" uyarısı verildi mi */
  warned?: boolean;
}

export type PerkId =
  | 'iz_okuma' | 'pusu' | 'meydan_okuma' | 'nisanci' | 'hayvan_dili' | 'evcil_dost' | 'ziyafet'
  | 'sifa_eli' | 'kutsama' | 'ruh_sezisi' | 'sokak_kulagi' | 'pazar_kurdu' | 'yol_bilen' | 'usta_isi';

export type InnateId = 'dev_gucu' | 'keskin_goz' | 'sifali_el';
export type WoundId = 'topal' | 'kaburga' | 'yuz_izi' | 'titrek_el' | 'kabus';
export type FactionId = 'elfler' | 'avcilar' | 'tuccarlar' | 'soylular' | 'karaborsa';
export type BackgroundId = 'asker' | 'asci' | 'avci' | 'hekim' | 'tuccar' | 'ogrenci' | 'zanaatkar' | 'sokak' | 'sanatci';

export interface Wound {
  id: WoundId;
  /** 1: şifacı iyileştirir; 2: ağır, nadir bir ilaç ya da usta şifacı gerekir */
  severity: 1 | 2;
  since: number;
}

export interface Buff {
  id: string;
  label: string;
  until: number;
  skill?: SkillId | 'hepsi';
  ability?: AbilityId;
  value: number;
}

export interface Bounty {
  sid: string;
  amount: number;
  reason: string;
  since: number;
  lastHunt?: number;
}

export interface Pet {
  kind: string;
  name: string;
  since: number;
}

export interface Mark {
  sid: string;
  text: string;
  /** Fiyatlara etkisi (eksi: indirim) */
  price: number;
  at: number;
}

export interface PlayerProgress {
  skills: Partial<Record<SkillId, SkillState>>;
  perks: PerkId[];
  background?: BackgroundId;
  innate?: { id: InnateId; revealed: boolean };
  innateRolled?: boolean;
  wounds: Wound[];
  titles: string[];
  /** Unvanlar için sayaçlar (goblin, yırtıcı, esir, iş …) */
  counters: Record<string, number>;
  recipes: string[];
  buffs: Buff[];
  factions: Partial<Record<FactionId, number>>;
  bounties: Bounty[];
  /** Öğretmen başına alınan dersler */
  lessons: Record<string, { n: number; last: number; skill: SkillId }>;
  /** Kitap başına okuma oturumu */
  books: Record<string, number>;
  pet?: Pet;
  marks: Mark[];
  /** Günde bir kullanılan yeteneklerin son kullanımı */
  cooldowns: Record<string, number>;
  /** Ustalık sınavları */
  trials: Partial<Record<SkillId, 'teklif' | 'gecti'>>;
  lastDaily: number;
  /** Prosedürel serüvenler (questEngine) */
  sagas: import('./questEngine').Saga[];
  sagaSeq: number;
  /** Yerleşim başına son serüven üretimi */
  sagaGen: Record<string, number>;
  /** Doğadaki izler, gizli mod ve peşindekiler (trails.ts) */
  trails?: import('./trails').TrailState;
  /** Yönetici ailelerin sırları: kişi kimliği → toplanan ipucu ve verilen karar (secrets.ts) */
  secrets?: Record<string, import('./secrets').SecretProgress>;
}

/** Karakterin gelişim kaydı (eski kayıtlarda yoksa kurulur) */
export function prog(c: PlayerCharacter): PlayerProgress {
  const p = (c.prog ??= {} as PlayerProgress);
  p.skills ??= {};
  p.perks ??= [];
  p.wounds ??= [];
  p.titles ??= [];
  p.counters ??= {};
  p.recipes ??= ['kozlenmis_et', 'ada_cayi'];
  p.buffs ??= [];
  p.factions ??= {};
  p.bounties ??= [];
  p.lessons ??= {};
  p.books ??= {};
  p.marks ??= [];
  p.cooldowns ??= {};
  p.trials ??= {};
  p.lastDaily ??= 0;
  p.sagas ??= [];
  p.sagaSeq ??= 0;
  p.sagaGen ??= {};
  return p;
}

// ---------------------------------------------------------------------------
// Değişiklik bildirimi (beceri paneli dinler)

const listeners = new Set<() => void>();
let changeVersion = 0;
export function onProgressChange(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export function progressVersion(): number {
  return changeVersion;
}
export function progressChanged() {
  changeVersion++;
  for (const l of listeners) l();
}

// ---------------------------------------------------------------------------
// Düzey

function state(c: PlayerCharacter, id: SkillId): SkillState {
  const p = prog(c);
  return (p.skills[id] ??= { xp: 0, used: 0, peak: 0, gate: SELF_TAUGHT_GATE });
}

/** Deneyime göre düzey (kapı sınırı dahil) */
function levelFromXp(xp: number, gate: number): number {
  let l = 0;
  while (l < MAX_SKILL && xp >= skillXpFor(l + 1)) l++;
  return Math.min(l, gate);
}

export function skillLevel(c: PlayerCharacter, id: SkillId): number {
  const s = c.prog?.skills?.[id];
  return s ? levelFromXp(s.xp, s.gate) : 0;
}

export function totalSkillLevels(c: PlayerCharacter): number {
  return SKILL_IDS.reduce((t, id) => t + skillLevel(c, id), 0);
}

/** Zara katkı: 3. düzeyde +1, 6.da +2, 9.da +3 */
export function skillBonus(level: number): number {
  return level >= 9 ? 3 : level >= 6 ? 2 : level >= 3 ? 1 : 0;
}

/** Bir sonraki düzeye ilerleme 0..1 */
export function skillProgress(c: PlayerCharacter, id: SkillId): number {
  const s = c.prog?.skills?.[id];
  if (!s) return 0;
  const l = skillLevel(c, id);
  if (l >= MAX_SKILL) return 1;
  const a = skillXpFor(l);
  const b = skillXpFor(l + 1);
  return Math.max(0, Math.min(1, (s.xp - a) / (b - a)));
}

export type PracticeOutcome = 'basari' | 'basarisiz' | 'agir' | 'kritik';

const OUTCOME_GAIN: Record<PracticeOutcome, number> = { basari: 1.2, basarisiz: 0.6, agir: 1.8, kritik: 2 };

/** İnsanlar uyumludur: biraz daha hızlı öğrenir */
function learnMult(c: PlayerCharacter, id: SkillId): number {
  let m = c.race === 'insan' ? 1.1 : 1;
  const p = c.prog;
  if (p?.innate?.revealed && p.innate.id === 'sifali_el' && id === 'sifa') m *= 2;
  return m;
}

/**
 * Deneyim ekle (kullanım, öğretmen, kitap). Dönen notlar anlatıcıya gider.
 * `capLevel`: bu kaynaktan ulaşılabilecek en yüksek düzey (izlemek 2, kitap kitabın sınırı).
 */
export function addSkillXp(c: PlayerCharacter, id: SkillId, raw: number, now: number, capLevel = MAX_SKILL): string[] {
  const s = state(c, id);
  const before = levelFromXp(s.xp, s.gate);
  s.used = Math.max(s.used, now);
  if (before >= capLevel) return [];
  const total = totalSkillLevels(c);
  // Toplam tavan: son 10 düzeyde yarı hız, tavanda dur
  const totalF = total >= TOTAL_CAP ? 0 : total >= TOTAL_CAP - 10 ? 0.5 : 1;
  const gain = raw * learnMult(c, id) * totalF / (1 + 0.25 * before);
  if (gain <= 0) {
    if (total >= TOTAL_CAP && !s.warned) {
      s.warned = true;
      return [`BECERİ: Öğrenebileceğinin sınırına dayandın; yeni bir şeyde ustalaşmak için başka becerilerin körelmeli.`];
    }
    return [];
  }
  // Kapının ötesine biriken deneyim: bir sonraki düzeyin hemen altında durur
  const ceiling = Math.min(capLevel, s.gate) >= MAX_SKILL ? skillXpFor(MAX_SKILL) : skillXpFor(Math.min(capLevel, s.gate) + 1) - 0.01;
  s.xp = Math.min(ceiling, s.xp + gain);
  const after = levelFromXp(s.xp, s.gate);
  const notes: string[] = [];
  if (after > before) {
    s.peak = Math.max(s.peak, after);
    s.warned = false;
    notes.push(`BECERİ: ${SKILLS[id].label} gelişti → ${after}. düzey (${rankLabel(after)}).`);
    const perk = PERKS.find((pk) => pk.skills.includes(id) && pk.min === after && !prog(c).perks.includes(pk.id));
    if (perk && perkSlotsLeft(c) > 0) notes.push(`YETENEK SEÇİLEBİLİR: ${perk.label} (${perk.desc}).`);
    progressChanged();
  } else if (after >= s.gate && s.gate < MAX_SKILL && s.xp >= ceiling - 0.02 && !s.warned) {
    s.warned = true;
    notes.push(
      `BECERİ: ${SKILLS[id].label} kendi başına gidebileceğin yere kadar geldi (${after}). ${s.gate < TEACHER_GATE ? 'Daha ileri gitmek için bir öğretmen bulmalısın.' : 'Daha ileri gitmek için bir ustanın ustalık sınavından geçmelisin.'}`
    );
    progressChanged();
  }
  return notes;
}

/** Zarlı bir girişimin beceriye etkisi */
export function practiceSkill(c: PlayerCharacter, id: SkillId | null | undefined, outcome: PracticeOutcome, now: number, mult = 1): string[] {
  if (!id) return [];
  return addSkillXp(c, id, OUTCOME_GAIN[outcome] * mult, now);
}

/** Kapıyı aç (öğretmen ya da sınav) */
export function raiseGate(c: PlayerCharacter, id: SkillId, gate: number): boolean {
  const s = state(c, id);
  if (gate <= s.gate) return false;
  s.gate = Math.min(MAX_SKILL, gate);
  s.warned = false;
  progressChanged();
  return true;
}

export function skillGate(c: PlayerCharacter, id: SkillId): number {
  return c.prog?.skills?.[id]?.gate ?? SELF_TAUGHT_GATE;
}

/** Günde bir: kullanılmayan beceriler yavaşça körelir (zirvenin iki altı ve 1. düzeyin altına inmez) */
export function decaySkills(c: PlayerCharacter, now: number): string[] {
  const p = prog(c);
  const notes: string[] = [];
  for (const id of SKILL_IDS) {
    const s = p.skills[id];
    if (!s || s.xp <= 0) continue;
    const idle = (now - s.used) / DAY;
    if (idle < 45) continue;
    const floorLv = Math.max(s.peak >= 1 ? 1 : 0, s.peak - 2);
    const floor = skillXpFor(floorLv);
    if (s.xp <= floor) continue;
    const before = levelFromXp(s.xp, s.gate);
    s.xp = Math.max(floor, s.xp - Math.max(0.2, s.xp * 0.004));
    const after = levelFromXp(s.xp, s.gate);
    if (after < before) {
      notes.push(`BECERİ: Uzun zamandır kullanmadığın ${SKILLS[id].label} biraz köreldi (${after}).`);
      progressChanged();
    }
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Yetenekler (beceri eşiğinde açılır, oyuncu seçer)

export interface PerkDef {
  id: PerkId;
  label: string;
  skills: SkillId[];
  min: number;
  desc: string;
  /** Eylemle kullanılır mı ("yetenek" eylemi) */
  active?: boolean;
}

export const PERKS: PerkDef[] = [
  { id: 'iz_okuma', label: 'İz okuma', skills: ['iz'], min: 2, desc: 'görüşün ötesindeki izleri okursun; düzey arttıkça sayı, yaş, yara ve inler' },
  { id: 'pusu', label: 'Pusu', skills: ['gizlilik'], min: 3, desc: 'fark edilmeden başlayan dövüşte ilk vuruşun iki zarla ve fazla hasarla' },
  { id: 'meydan_okuma', label: 'Meydan okuma', skills: ['kalkan', 'gozdagi'], min: 3, desc: 'bağırarak düşmanları üstüne çekersin; yoldaşlar korunur, iki tur zırhın +2', active: true },
  { id: 'nisanci', label: 'Nişancı', skills: ['yay'], min: 3, desc: 'dövüş başlamadan bir ok atarsın' },
  { id: 'hayvan_dili', label: 'Hayvan dili', skills: ['hayvan'], min: 3, desc: 'vahşi hayvanı konuşarak yatıştırabilirsin' },
  { id: 'evcil_dost', label: 'Evcil dost', skills: ['hayvan'], min: 5, desc: 'bir hayvan yoldaş edinebilirsin (iz ve nöbette yardım eder)', active: true },
  { id: 'ziyafet', label: 'Ziyafet', skills: ['asci'], min: 3, desc: 'pişirdiğin yemeklerin etkisi iki kat sürer, yoldaşların gerginliği azalır' },
  { id: 'sifa_eli', label: 'Şifa eli', skills: ['sifa'], min: 3, desc: 'günde bir kez eşyasız yara sararsın', active: true },
  { id: 'kutsama', label: 'Koruyucu dua', skills: ['kutsama'], min: 3, desc: 'günde bir kez partiye koruyucu dua: 8 saat atışlara +1', active: true },
  { id: 'ruh_sezisi', label: 'Ruh sezisi', skills: ['ruh'], min: 2, desc: 'birinin gizlediği niyeti sezersin' },
  { id: 'sokak_kulagi', label: 'Sokak kulağı', skills: ['sokak'], min: 3, desc: 'yalancı iş verenleri ve kara borsayı sezersin' },
  { id: 'pazar_kurdu', label: 'Pazar kurdu', skills: ['pazarlik'], min: 4, desc: 'alımda ve satımda ek %10' },
  { id: 'yol_bilen', label: 'Yol bilen', skills: ['yon'], min: 3, desc: 'suyu daha kolay bulursun; yürürken dörtte bir daha az yorulursun' },
  { id: 'usta_isi', label: 'Usta işi', skills: ['demirci', 'deri', 'simya', 'asci'], min: 5, desc: 'ürettiğin eşyalar adlı ve daha iyi olur' },
];

export function perkDef(id: PerkId): PerkDef | undefined {
  return PERKS.find((p) => p.id === id);
}

export function hasPerk(c: PlayerCharacter, id: PerkId): boolean {
  return !!c.prog?.perks?.includes(id);
}

/** Yetenek yuvaları: 1 + her 5 toplam düzeyde bir (en çok 6) */
export function perkSlots(c: PlayerCharacter): number {
  return Math.min(6, 1 + Math.floor(totalSkillLevels(c) / 5));
}

export function perkSlotsLeft(c: PlayerCharacter): number {
  return perkSlots(c) - prog(c).perks.length;
}

/** Şu an seçilebilecek yetenekler */
export function eligiblePerks(c: PlayerCharacter): PerkDef[] {
  const p = prog(c);
  return PERKS.filter((pk) => !p.perks.includes(pk.id) && pk.skills.some((s) => skillLevel(c, s) >= pk.min));
}

export function choosePerk(c: PlayerCharacter, want: string): string {
  const p = prog(c);
  const f = fold(want);
  const pk = PERKS.find((x) => x.id === want || fold(x.label) === f || f.includes(fold(x.label)) || f.includes(x.id.replace('_', ' ')));
  if (!pk) return `YETENEK (motor): "${want}" diye bir yetenek yok. Seçilebilenler: ${eligiblePerks(c).map((x) => `${x.id} (${x.label})`).join(', ') || 'şimdilik yok'}.`;
  if (p.perks.includes(pk.id)) return `YETENEK (motor): ${pk.label} zaten sende.`;
  if (!pk.skills.some((s) => skillLevel(c, s) >= pk.min)) {
    return `YETENEK (motor): ${pk.label} için ${pk.skills.map((s) => SKILLS[s].label).join(' ya da ')} en az ${pk.min}. düzey olmalı.`;
  }
  if (perkSlotsLeft(c) <= 0) return `YETENEK (motor): Yeni bir yetenek için yerin yok (becerilerin geliştikçe açılır).`;
  p.perks.push(pk.id);
  progressChanged();
  return `YETENEK (motor): Artık "${pk.label}" yeteneğin var: ${pk.desc}.`;
}

// ---------------------------------------------------------------------------
// Irk ve beden

export type RaceTrait = 'gece_gorusu' | 'orman_sessizligi' | 'koku_izi' | 'karanlik_gorus' | 'uyumlu';

export const RACE_TRAIT_LABEL: Record<RaceTrait, string> = {
  gece_gorusu: 'gece görüşü',
  orman_sessizligi: 'ormanda sessiz',
  koku_izi: 'koku ile iz sürer',
  karanlik_gorus: 'karanlıkta görür',
  uyumlu: 'çabuk öğrenir',
};

export function raceTraits(race: string): RaceTrait[] {
  const r = fold(race);
  if (r.startsWith('elf')) return ['gece_gorusu', 'orman_sessizligi'];
  if (r.startsWith('hayvan')) return ['gece_gorusu', 'koku_izi'];
  if (r.startsWith('goblin')) return ['karanlik_gorus'];
  return ['uyumlu'];
}

export const INNATE: Record<InnateId, { label: string; desc: string; hint: string }> = {
  dev_gucu: { label: 'Dev gücü', desc: 'sıradan bir insanın kaldıramayacağını kaldırırsın: vuruşlarına +2 hasar, güç atışlarına +1', hint: 'bedeninde uyuyan, açıklanamaz bir güç' },
  keskin_goz: { label: 'Şahin gözü', desc: 'başkalarının göremediğini görürsün: iz, arama ve okçulukta +2', hint: 'gözlerin bazen fazlasını seçiyor' },
  sifali_el: { label: 'Şifalı el', desc: 'ellerin yara iyileştirir: sardığın yaralar daha çok iyileşir, şifayı iki kat hızlı öğrenirsin', hint: 'avuçlarında tuhaf bir sıcaklık' },
};

export function innateActive(c: PlayerCharacter, id: InnateId): boolean {
  return !!c.prog?.innate?.revealed && c.prog.innate.id === id;
}

/** Kriz anında gizli doğuştan yetenek uyanır (bir kez). Dönen not anlatıcıya gider. */
export function revealInnate(c: PlayerCharacter, id: InnateId, scene: string): string | null {
  const p = prog(c);
  if (!p.innate || p.innate.revealed || p.innate.id !== id) return null;
  p.innate.revealed = true;
  progressChanged();
  return `İÇİNDEKİ GÜÇ UYANDI (${scene}): ${INNATE[id].label}. ${INNATE[id].desc}. Bunu daha önce hiç bilmiyordun; bu anı büyük ve şaşırtıcı bir an olarak anlat.`;
}

// ---------------------------------------------------------------------------
// Kalıcı yaralar

export const WOUNDS: Record<WoundId, { label: string; effect: string }> = {
  topal: { label: 'topal bacak', effect: 'kaçış ve gizlilikte -2' },
  kaburga: { label: 'kırık kaburga', effect: 'güç ve dövüş atışlarında -1' },
  yuz_izi: { label: 'yüzünde derin bir yara izi', effect: 'ikna ve görgüde -1, gözdağında +1' },
  titrek_el: { label: 'titreyen el', effect: 'okçuluk, simya ve okumada -2' },
  kabus: { label: 'kâbuslar', effect: 'gece uykusu dinlendirmez gibi; sezgide -1' },
};

export function addWound(c: PlayerCharacter, now: number, severe: boolean): string | null {
  const p = prog(c);
  const free = (Object.keys(WOUNDS) as WoundId[]).filter((w) => !p.wounds.some((x) => x.id === w));
  if (!free.length) return null;
  const id = free[rollDie(free.length) - 1];
  p.wounds.push({ id, severity: severe ? 2 : 1, since: now });
  progressChanged();
  return `KALICI YARA: Bu yenilgi sende iz bıraktı: ${WOUNDS[id].label} (${WOUNDS[id].effect}). ${severe ? 'Ağır: sıradan bakım geçirmez; usta bir şifacı ya da nadir bir ilaç gerekir.' : 'Bir şifacı bakarsa geçer.'}`;
}

/** Şifacı bakımı: hafif yaraları iyileştirir; ağırı usta şifacı ve şifa becerisiyle bazen */
export function healWounds(c: PlayerCharacter, power: 1 | 2): string | null {
  const p = prog(c);
  const healed = p.wounds.filter((w) => w.severity <= power);
  if (!healed.length) return null;
  p.wounds = p.wounds.filter((w) => w.severity > power);
  progressChanged();
  return `YARA İYİLEŞTİ: ${healed.map((w) => WOUNDS[w.id].label).join(', ')} artık geçti.`;
}

function woundMod(c: PlayerCharacter, skill: SkillId | null, ability: AbilityId | null): number {
  let m = 0;
  for (const w of c.prog?.wounds ?? []) {
    if (w.id === 'topal' && (skill === 'gizlilik' || skill === null && ability === 'ceviklik')) m -= 2;
    if (w.id === 'kaburga' && (ability === 'guc' || SKILLS[skill ?? 'ikna'].family === 'savas' && skill !== null)) m -= 1;
    if (w.id === 'yuz_izi' && (skill === 'ikna' || skill === 'gorgu')) m -= 1;
    if (w.id === 'yuz_izi' && skill === 'gozdagi') m += 1;
    if (w.id === 'titrek_el' && (skill === 'yay' || skill === 'simya' || skill === 'okuma')) m -= 2;
    if (w.id === 'kabus' && ability === 'sezgi') m -= 1;
  }
  return m;
}

// ---------------------------------------------------------------------------
// Unvanlar

export interface TitleDef {
  id: string;
  label: string;
  counter: string;
  need: number;
  /** Halkın tavrı */
  attitude: string;
  /** Gözdağı/ikna etkisi */
  fear?: boolean;
  /** Fraksiyon etkileri */
  factions?: Partial<Record<FactionId, number>>;
  price?: number;
}

export const TITLES: TitleDef[] = [
  { id: 'goblin_kiran', label: 'Goblin Kıran', counter: 'goblin', need: 15, attitude: 'köylüler minnetle selamlar, çocuklar peşine takılır', factions: { soylular: 5, avcilar: 5 }, price: -0.05 },
  { id: 'kurt_avcisi', label: 'Kurt Avcısı', counter: 'yirtici', need: 6, attitude: 'çobanlar ve avcılar saygı duyar', factions: { avcilar: 10 } },
  { id: 'ayi_yenen', label: 'Ayı Yenen', counter: 'ayi', need: 1, attitude: 'meyhanelerde hikâyesi abartılarak anlatılır', factions: { avcilar: 8 } },
  { id: 'kafes_kiran', label: 'Kafes Kıran', counter: 'esir', need: 6, attitude: 'kurtarılanların aileleri adını dualarında anar', factions: { soylular: 5 }, price: -0.05 },
  { id: 'is_bitirici', label: 'İş Bitirici', counter: 'is', need: 8, attitude: 'dertli olanlar önce sana gelir', factions: { tuccarlar: 5 } },
  { id: 'efsane_avcisi', label: 'Efsane Avcısı', counter: 'efsane', need: 1, attitude: 'ozanlar türkü yakar, yabancılar bile adını bilir', factions: { avcilar: 10 } },
  { id: 'kasap', label: 'Kasap', counter: 'kotu', need: 4, attitude: 'insanlar yolundan çekilir, kapılar kapanır, fısıltılar arkandan gelir', fear: true, factions: { soylular: -10, karaborsa: 10 }, price: 0.08 },
];

/** Sayaç artır; yeni unvan kazanılırsa not döner (söylentiyi çağıran yayar) */
export function countDeed(c: PlayerCharacter, key: string, n = 1): TitleDef | null {
  const p = prog(c);
  p.counters[key] = (p.counters[key] ?? 0) + n;
  const t = TITLES.find((x) => x.counter === key && !p.titles.includes(x.id) && p.counters[key] >= x.need);
  if (!t) return null;
  p.titles.push(t.id);
  for (const [f, d] of Object.entries(t.factions ?? {})) shiftFaction(c, f as FactionId, d as number);
  progressChanged();
  return t;
}

export function titleLabel(id: string): string {
  if (id.startsWith('usta:')) return `Usta ${SKILLS[id.slice(5) as SkillId]?.label ?? ''}`.trim();
  return TITLES.find((t) => t.id === id)?.label ?? id;
}

/** En bilinen unvan (söylentilerde adla birlikte anılır) */
export function mainTitle(c: PlayerCharacter): string | null {
  const t = c.prog?.titles ?? [];
  return t.length ? titleLabel(t[t.length - 1]) : null;
}

export function isFeared(c: PlayerCharacter): boolean {
  return (c.prog?.titles ?? []).some((id) => TITLES.find((t) => t.id === id)?.fear);
}

// ---------------------------------------------------------------------------
// Fraksiyonlar

export const FACTION_LABEL: Record<FactionId, string> = {
  elfler: 'Elfler',
  avcilar: 'Avcılar',
  tuccarlar: 'Tüccarlar',
  soylular: 'Soylular',
  karaborsa: 'Kara borsa',
};

export function getFaction(c: PlayerCharacter, f: FactionId): number {
  return c.prog?.factions?.[f] ?? 0;
}

export function shiftFaction(c: PlayerCharacter, f: FactionId, d: number): string | null {
  const p = prog(c);
  const before = p.factions[f] ?? 0;
  // Aynı yöndeki kazanç azalarak gelir: dostluk da düşmanlık da yavaş derinleşir
  if (d * before > 0) d *= Math.max(0.15, 1 - Math.abs(before) / 100);
  const after = Math.max(-100, Math.min(100, before + d));
  p.factions[f] = Math.round(after * 10) / 10;
  const w0 = factionWord(before);
  const w1 = factionWord(after);
  progressChanged();
  return w0 !== w1 ? `FRAKSİYON: ${FACTION_LABEL[f]} artık sana "${w1}" gözüyle bakıyor.` : null;
}

export function factionWord(v: number): string {
  if (v >= 50) return 'dost';
  if (v >= 20) return 'yakın';
  if (v > -20) return 'tarafsız';
  if (v > -50) return 'soğuk';
  return 'düşman';
}

/** İşi verenin mesleğinden ya da yerinden hangi fraksiyon ilgilenir */
export function factionOf(occupation: string, sid?: string, dark?: boolean): FactionId | null {
  const o = fold(occupation);
  if (dark) return 'karaborsa';
  if (/tuccar|tellal|kervan|elci|araci|esnaf/.test(o)) return 'tuccarlar';
  if (/avci|gozcu|izci|av /.test(o)) return 'avcilar';
  if (/lord|leydi|yonetici|komutan|vergi|kâtib|katib/.test(o)) return 'soylular';
  if (sid === 'yesilkoru') return 'elfler';
  return null;
}

/** Fiyat çarpanı: tüccarlar fraksiyonu, kalıcı izler (türküler) ve kelle (+) */
export function priceFactor(c: PlayerCharacter, sid: string, selling: boolean): number {
  const merch = getFaction(c, 'tuccarlar');
  let f = 1 - merch / 1000; // dostken %5'e kadar ucuz
  for (const m of c.prog?.marks ?? []) if (m.sid === sid) f += m.price;
  if (bountyIn(c, sid) > 0) f += 0.1;
  if (hasPerk(c, 'pazar_kurdu')) f -= 0.1;
  f = Math.max(0.75, Math.min(1.3, f));
  return selling ? 2 - f : f;
}

// ---------------------------------------------------------------------------
// Kelle (ödül) ve peşindekiler

export function bountyIn(c: PlayerCharacter, sid: string | null | undefined): number {
  if (!sid) return 0;
  return Math.round(c.prog?.bounties?.find((b) => b.sid === sid)?.amount ?? 0);
}

export function totalBounty(c: PlayerCharacter): number {
  return Math.round((c.prog?.bounties ?? []).reduce((t, b) => t + b.amount, 0));
}

export function addBounty(c: PlayerCharacter, sid: string, amount: number, reason: string, now: number): string {
  const p = prog(c);
  let b = p.bounties.find((x) => x.sid === sid);
  if (!b) p.bounties.push((b = { sid, amount: 0, reason, since: now }));
  b.amount += amount;
  b.reason = reason;
  progressChanged();
  return `KELLE: Başına ${Math.round(b.amount / 10)} gümüş ödül kondu (${reason}). Muhafızlar ve ödül avcıları seni arayacak; ödülü yerleşimin yönetimine ödeyerek düşürebilirsin ("ceza" eylemi).`;
}

export function payBounty(c: PlayerCharacter, sid: string): string {
  const p = prog(c);
  const b = p.bounties.find((x) => x.sid === sid);
  if (!b) return 'CEZA (motor): Burada başına konmuş bir ödül yok.';
  const due = Math.round(b.amount * (getFaction(c, 'soylular') >= 20 ? 0.8 : 1));
  if ((c.money ?? 0) < due) return `CEZA (motor): Cezan ${Math.round(due / 10)} gümüş; o kadar paran yok.`;
  c.money -= due;
  p.bounties = p.bounties.filter((x) => x !== b);
  progressChanged();
  return `CEZA (motor): ${Math.round(due / 10)} gümüş ödeyip hesabını kapattın; başındaki ödül kalktı.`;
}

// ---------------------------------------------------------------------------
// Geçici etkiler

export function addBuff(c: PlayerCharacter, b: Buff) {
  const p = prog(c);
  p.buffs = p.buffs.filter((x) => x.id !== b.id);
  p.buffs.push(b);
  progressChanged();
}

function buffMod(c: PlayerCharacter, skill: SkillId | null, ability: AbilityId | null, now: number): number {
  let m = 0;
  for (const b of c.prog?.buffs ?? []) {
    if (b.until < now) continue;
    if (b.skill === 'hepsi' || (skill && b.skill === skill) || (ability && b.ability === ability)) m += b.value;
  }
  return Math.max(-2, Math.min(2, m));
}

// ---------------------------------------------------------------------------
// Atış

export interface CheckOpts {
  /** Ek değiştirici (eşya, ortam) */
  extra?: number;
  /** Zarın etiketi (kayıt satırı) */
  label: string;
  /** Kayıt satırında başarı/başarısızlık sözcükleri */
  words?: [string, string];
  /** Sezgi, yol, okçuluk gibi: keskin göz kriz anında uyanabilir */
  crisis?: InnateId;
  /** Becerinin deneyim çarpanı (0: pratik yazma) */
  practice?: number;
  /** İki zar at, iyisini al (pusu) */
  advantage?: boolean;
}

export interface CheckResult {
  roll: number;
  mod: number;
  total: number;
  dc: number;
  ok: boolean;
  natural: 'kritik' | 'felaket' | null;
  log: { text: string; success: boolean };
  notes: string[];
  /** Kriz anında uyanan yetenek başarıyı çevirdiyse */
  innate?: boolean;
}

/** Bütün atışların değiştiricisi: yetenek + ustalık/ihtiyaç + beceri + etki + yara + doğuştan */
export function checkMod(c: PlayerCharacter, skill: SkillId | null, ability: AbilityId, now: number, extra = 0): number {
  let m = abilityMod(c.abilities[ability]) + rollBonus(c) + extra;
  if (skill) m += skillBonus(skillLevel(c, skill));
  m += buffMod(c, skill, ability, now) + woundMod(c, skill, ability);
  if (innateActive(c, 'dev_gucu') && ability === 'guc') m += 1;
  if (innateActive(c, 'keskin_goz') && (skill === 'iz' || skill === 'yay' || (skill === null && ability === 'sezgi'))) m += 2;
  if (isFeared(c) && skill === 'gozdagi') m += 1;
  return m;
}

export function skillCheck(c: PlayerCharacter, skill: SkillId | null, ability: AbilityId, dc: number, now: number, o: CheckOpts): CheckResult {
  const mod = checkMod(c, skill, ability, now, o.extra ?? 0);
  noteAbilityUse(c, ability);
  let roll = rollDie(20);
  if (o.advantage) roll = Math.max(roll, rollDie(20));
  const natural = roll === 20 ? 'kritik' : roll === 1 ? 'felaket' : null;
  let ok = natural === 'kritik' ? true : natural === 'felaket' ? false : roll + mod >= dc;
  const notes: string[] = [];
  let innate = false;
  const heavy = !ok && (natural === 'felaket' || roll + mod <= dc - 8);
  // Kriz: ağır başarısızlık ya da canın azken uyuyan yetenek uyanır ve sonucu çevirir
  if (!ok && o.crisis && (heavy || c.hp <= c.maxHp * 0.3)) {
    const n = revealInnate(c, o.crisis, o.label);
    if (n) {
      notes.push(n);
      ok = true;
      innate = true;
    }
  }
  const outcome: PracticeOutcome = innate ? 'kritik' : natural === 'kritik' ? 'kritik' : ok ? 'basari' : heavy ? 'agir' : 'basarisiz';
  if (o.practice !== 0) notes.push(...practiceSkill(c, skill, outcome, now, o.practice ?? 1));
  const [yes, no] = o.words ?? ['başarı', 'başarısızlık'];
  const skillTxt = skill ? ` ${SKILLS[skill].label}` : ` ${ABILITY_LABEL[ability]}`;
  const log = {
    text: `${o.label}: d20 = ${roll}${o.advantage ? ' (iki zarın iyisi)' : ''}${skillTxt} ${formatMod(mod)} → ${roll + mod} / ${dc} · ${ok ? yes : no}${innate ? ' (içindeki güç uyandı!)' : natural === 'kritik' ? ' (kritik!)' : natural === 'felaket' ? ' (felaket!)' : ''}`,
    success: ok,
  };
  return { roll, mod, total: roll + mod, dc, ok, natural, log, notes, innate };
}

// ---------------------------------------------------------------------------
// Anlatıcının istediği zar: neden metninden beceri tahmini

const SKILL_WORDS: [RegExp, SkillId][] = [
  [/\biz\b|iz sur|izleri|patika bul|peşine dus|pesine dus/, 'iz'],
  [/avla|av(a|ı|i) yaklas|avcilik/, 'avcilik'],
  [/tuzak/, 'tuzak'],
  [/\bot(lar|u|ları)?\b|bitki|mantar|sifali ot|zehirli/, 'otlar'],
  [/hayvan|at(ı|i) sakin|kopek|yatistir.*(kurt|ayi|hayvan)|evcil/, 'hayvan'],
  [/yon bul|yolu bul|kaybol|yon(u|ü)|kestirme/, 'yon'],
  [/gizli|sessiz|sinsice|sakla|sız|siz(ma|mak)|gölge|golge|fark edilme/, 'gizlilik'],
  [/ikna|razi|gonul|dil dok|yalvar/, 'ikna'],
  [/pazarl|fiyat|indirim/, 'pazarlik'],
  [/yalan|kandir|blof|kilik|rol yap|aldat/, 'yalan'],
  [/gozdag|korkut|tehdit|sindir|bagirarak/, 'gozdagi'],
  [/gorgu|adab|tore|soylu|nezaket|resmi/, 'gorgu'],
  [/sokak|soylenti|kulak kabart|kara borsa|yalan(ı|i) sez|sezmek/, 'sokak'],
  [/pisir|yemek yap|asci/, 'asci'],
  [/demir|dov|bile(mek|di)|onar/, 'demirci'],
  [/deri|post|tabak/, 'deri'],
  [/iksir|merhem|simya|karisim/, 'simya'],
  [/oku|yazi|mektup|parsomen|kitap/, 'okuma'],
  [/yara sar|tedavi|sifa|ates(ini)? dusur|kanama/, 'sifa'],
  [/dua|kutsa|koruyucu/, 'kutsama'],
  [/ruh|hayalet|niyet(ini)? sez|lanet/, 'ruh'],
  [/kilic|hancer|bicak/, 'kilic'],
  [/balta|topuz|sopa/, 'balta'],
  [/mizrak/, 'mizrak'],
  [/\byay\b|ok at|nisan/, 'yay'],
  [/kalkan|darbe(yi)? karsila|savun/, 'kalkan'],
  [/yumruk|gures|tekme/, 'yumruk'],
];

export function normalizeSkill(raw: unknown): SkillId | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const s = fold(raw);
  const direct = SKILL_IDS.find((id) => s === id || s.startsWith(id));
  if (direct) return direct;
  const byLabel = SKILL_IDS.find((id) => fold(SKILLS[id].label).startsWith(s) || s.startsWith(fold(SKILLS[id].label).split(' ')[0]));
  if (byLabel) return byLabel;
  return null;
}

export function inferSkill(reason: string): SkillId | null {
  const s = fold(reason);
  for (const [re, id] of SKILL_WORDS) if (re.test(s)) return id;
  return null;
}

// ---------------------------------------------------------------------------
// Geçmiş (karakter oluşturmada seçilir)

export interface BackgroundDef {
  id: BackgroundId;
  label: string;
  desc: string;
  skills: Partial<Record<SkillId, number>>;
  /** Anlatıcının bildiği satır */
  line: string;
  recipes?: string[];
  factions?: Partial<Record<FactionId, number>>;
}

export const BACKGROUNDS: BackgroundDef[] = [
  { id: 'asker', label: 'Asker', desc: 'disiplin, kılıç ve kalkan', skills: { kilic: 2, kalkan: 2, gozdagi: 1 }, line: 'Eski dünyanda askerdin: emir almayı, silah tutmayı ve korkuyu bastırmayı bilirsin.' },
  { id: 'asci', label: 'Aşçı', desc: 'mutfak, otlar ve bıçak', skills: { asci: 3, otlar: 1, kilic: 1 }, line: 'Eski dünyanda aşçıydın: ateşi, bıçağı ve tadı bilirsin.', recipes: ['av_yahnisi'] },
  { id: 'avci', label: 'Avcı / doğa insanı', desc: 'iz, av ve yol', skills: { iz: 2, avcilik: 2, yon: 1 }, line: 'Eski dünyanda dağda bayırda avlanırdın: izi, rüzgârı ve sabrı bilirsin.' },
  { id: 'hekim', label: 'Hekim / hemşire', desc: 'yara sarmak, ilaç', skills: { sifa: 3, otlar: 1, simya: 1 }, line: 'Eski dünyanda hasta bakardın: yarayı temizlemeyi ve sarmayı bilirsin.' },
  { id: 'tuccar', label: 'Satıcı / tüccar', desc: 'pazarlık ve dil', skills: { pazarlik: 3, ikna: 2 }, line: 'Eski dünyanda alıp satardın: insanın neye kaç vereceğini sezersin.', factions: { tuccarlar: 5 } },
  { id: 'ogrenci', label: 'Öğrenci / kitap kurdu', desc: 'okumaya yatkın, bilgili', skills: { okuma: 1, otlar: 1, gorgu: 1, simya: 1 }, line: 'Eski dünyanda okurdun; bu diyarın yazısını bilmesen de harfleri çabuk sökersin.' },
  { id: 'zanaatkar', label: 'Zanaatkâr', desc: 'el becerisi, demir ve deri', skills: { demirci: 2, deri: 2, balta: 1 }, line: 'Eski dünyanda elinle iş yapardın: demir, deri ve tahta senden korkmaz.' },
  { id: 'sokak', label: 'Sokakta büyümüş', desc: 'kurnazlık, yalan, gizlilik', skills: { sokak: 2, gizlilik: 2, yalan: 1, yumruk: 1 }, line: 'Eski dünyanda sokakta büyüdün: yalanı kokusundan tanır, gölgede kalmayı bilirsin.', factions: { karaborsa: 5 } },
  { id: 'sanatci', label: 'Sanatçı / müzisyen', desc: 'sahne, ikna, görgü', skills: { ikna: 2, gorgu: 2, yalan: 1 }, line: 'Eski dünyanda sahnedeydin: kalabalığı okur, sesinle insanları yönetirsin.' },
];

/** Yeni karakter: geçmişin becerileri ve gizli doğuştan yetenek (yarı yarıya) */
export function setupProgress(c: PlayerCharacter, bg: BackgroundId | null, now = 0) {
  const p = prog(c);
  const def = BACKGROUNDS.find((b) => b.id === bg);
  if (def) {
    p.background = def.id;
    for (const [id, lv] of Object.entries(def.skills) as [SkillId, number][]) {
      const s = state(c, id);
      s.xp = Math.max(s.xp, skillXpFor(lv));
      s.peak = Math.max(s.peak, lv);
      s.used = now;
    }
    for (const r of def.recipes ?? []) if (!p.recipes.includes(r)) p.recipes.push(r);
    for (const [f, d] of Object.entries(def.factions ?? {})) shiftFaction(c, f as FactionId, d as number);
    if (!c.background.includes(def.line)) c.background.push(def.line);
  }
  assignInnate(c);
}

/** Gizli doğuştan yetenek: yarı yarıya biri vardır, kendisi bilmez */
export function assignInnate(c: PlayerCharacter) {
  const p = prog(c);
  if (p.innate || p.innateRolled) return;
  p.innateRolled = true;
  if (rollDie(2) === 1) {
    const ids = Object.keys(INNATE) as InnateId[];
    p.innate = { id: ids[rollDie(ids.length) - 1], revealed: false };
  }
}

// ---------------------------------------------------------------------------

export function fold(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/â/g, 'a')
    .trim();
}
