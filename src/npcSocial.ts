import type { SettlementId, WorldEconomyState, WorldEventKind } from './economySimulation';
import type { GameCalendarState } from './gameTime';
import { LEADER_FAMILIES, type RelationKind } from './leaderFamilies';
import type { Kinfolk, NpcProfile, NpcState } from './npcLife';
import { isAway } from './npcPresence';
import { registerNotableBirth } from './notables';
import { ALL_PAIRS, lifeFor } from './settlements';
import type { LifeCycle, SettlementContent } from './settlements/types';

/**
 * Kişiler arası ilişkiler ve hayat olayları.
 *
 * İlişki puanı -100 (düşman) ile 100 (can yoldaşı) arasıdır; her çift için tek değer tutulur.
 * Gizli ilişkiler (Silas–Cedric ortaklığı gibi) işaretlenir ve ekranda gösterilmez.
 *
 * Hayat olayları: flört → nişan → düğün, doğum, yaşlı yakınların ölümü, aynı mekânda
 * çalışanların zamanla dostlaşması, dertte birbirine yardım eden dostlar.
 */

const DAY = 24 * 60;

export interface Courtship {
  a: string;
  /** Diğer taraf: kişi id'si ya da yalnızca bir ad (sahnede olmayan biri) */
  b: string;
  bName: string;
  bIsNpc: boolean;
  letters: number;
  engagedAt?: number;
  weddingAt?: number;
}

export interface SocialState {
  rel: Record<string, number>;
  secret: Record<string, true>;
  courtships: Courtship[];
  /** Simülasyonun başladığı yıl; yaş hesabı için */
  epochYear: number;
}

const FAMILY_OF = new Map<string, string>();
for (const f of LEADER_FAMILIES) for (const m of f.members) if (m.role !== 'rakip') FAMILY_OF.set(m.id, f.id);

/** Aynı lider ailenin üyeleri mi? (Kardeşler, ebeveyn-çocuk evlenemez.) */
export function sameFamily(a: string, b: string): boolean {
  const fa = FAMILY_OF.get(a);
  return fa !== undefined && fa === FAMILY_OF.get(b);
}

/** Lider aile üyesi mi? (Sıradan biri onlarla ancak gerçek bir husumet varsa kavga eder.) */
export function isRuling(id: string): boolean {
  return FAMILY_OF.has(id);
}

function key(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

const KIND_VALUE: Partial<Record<RelationKind, number>> = {
  eş: 70,
  ebeveyn: 55,
  evlat: 60,
  kardeş: 40,
  torun: 65,
  'büyükanne/baba': 60,
  güven: 50,
  gerilim: -30,
  rakip: -55,
  'gizli bağ': 25,
};


export function ensureSocial(state: WorldEconomyState, year: number): SocialState {
  if (state.npcSocial) return state.npcSocial;
  const s: SocialState = { rel: {}, secret: {}, courtships: [], epochYear: year };
  for (const f of LEADER_FAMILIES) {
    for (const m of f.members) {
      for (const r of m.relations) {
        const v = KIND_VALUE[r.kind];
        if (v === undefined) continue;
        const k = key(m.id, r.to);
        // İki yönden de yazılabilir; ortalamasını al
        s.rel[k] = s.rel[k] === undefined ? v : Math.round((s.rel[k] + v) / 2);
        if (r.kind === 'gizli bağ') s.secret[k] = true;
      }
    }
  }
  for (const [a, b, v, secret] of ALL_PAIRS) {
    s.rel[key(a, b)] = v;
    if (secret) s.secret[key(a, b)] = true;
  }
  state.npcSocial = s;
  return s;
}

export function getRel(state: WorldEconomyState, a: string, b: string): number {
  return state.npcSocial?.rel[key(a, b)] ?? 0;
}

export function addRel(state: WorldEconomyState, a: string, b: string, d: number) {
  const s = state.npcSocial;
  if (!s || a === b) return;
  const k = key(a, b);
  s.rel[k] = clamp((s.rel[k] ?? 0) + d, -100, 100);
}

export function isSecretRel(state: WorldEconomyState, a: string, b: string): boolean {
  return Boolean(state.npcSocial?.secret[key(a, b)]);
}

function lifeOf(p: NpcProfile): LifeCycle {
  return lifeFor(p);
}

export function npcAge(state: WorldEconomyState, p: NpcProfile, year: number): number {
  return p.age + Math.max(0, year - (state.npcSocial?.epochYear ?? year));
}

/** Kişinin yerleşimindeki en yakın dostu (dertte yardım edebilecek biri). */
function away(state: WorldEconomyState, id: string): boolean {
  return isAway(state, id);
}

export function bestFriend(
  state: WorldEconomyState,
  p: NpcProfile,
  profiles: NpcProfile[]
): { id: string; value: number } | null {
  let best: { id: string; value: number } | null = null;
  for (const o of profiles) {
    if (o.id === p.id || o.settlementId !== p.settlementId || away(state, o.id)) continue;
    const v = getRel(state, p.id, o.id);
    if (v >= 40 && (!best || v > best.value)) best = { id: o.id, value: v };
  }
  return best;
}

/** Kavga için yerleşimde arası en kötü (ama aile olmayan) biri. */
export function pickRival(
  state: WorldEconomyState,
  p: NpcProfile,
  profiles: NpcProfile[],
  rand: () => number
): NpcProfile | null {
  const candidates = profiles.filter((o) => {
    if (o.id === p.id || o.settlementId !== p.settlementId || sameFamily(p.id, o.id) || away(state, o.id)) return false;
    const v = getRel(state, p.id, o.id);
    // Konaktakilerle ancak gerçek bir husumet varsa kavga edilir
    return isRuling(o.id) || isRuling(p.id) ? v <= -20 : v < 35;
  });
  if (candidates.length === 0) return null;
  candidates.sort((x, y) => getRel(state, p.id, x.id) - getRel(state, p.id, y.id));
  // En kötü üç kişiden biri
  return candidates[Math.floor(rand() * Math.min(3, candidates.length))];
}

function isMarried(n: NpcState): boolean {
  return n.kin.some((k) => (k.rel === 'karısı' || k.rel === 'kocası') && k.alive);
}

/** Bekâr ve karşı cinsten, arası kötü olmayan biri; yoksa null. */
export function pickSweetheart(
  state: WorldEconomyState,
  p: NpcProfile,
  profiles: NpcProfile[],
  year: number,
  rand: () => number
): NpcProfile | null {
  const myAge = npcAge(state, p, year);
  const life = lifeOf(p);
  const list = profiles.filter((o) => {
    if (o.id === p.id || o.settlementId !== p.settlementId || o.race !== p.race || o.female === p.female || sameFamily(p.id, o.id)) return false;
    const n = state.npcs?.[o.id];
    if (!n || isMarried(n) || away(state, o.id)) return false;
    const age = npcAge(state, o, year);
    if (age < 18 * life.ageScale || Math.abs(age - myAge) > life.courtAgeGap) return false;
    if (state.npcSocial?.courtships.some((c) => c.a === o.id || c.b === o.id)) return false;
    return getRel(state, p.id, o.id) >= -10;
  });
  if (list.length === 0) return null;
  return list[Math.floor(rand() * list.length)];
}

export interface SocialContext {
  rand: () => number;
  push: (kind: WorldEventKind, title: string, detail: string, settlementId: SettlementId) => void;
  remember: (n: NpcState, at: number, text: string, importance?: number, isPublic?: boolean) => void;
  profiles: NpcProfile[];
  newName: (p: NpcProfile, female: boolean) => string;
  content: (id: SettlementId) => SettlementContent;
}

/** Bir mektup başarıyla ulaştıysa flört ilerler. */
export function advanceCourtship(
  state: WorldEconomyState,
  p: NpcProfile,
  other: { id?: string; name: string },
  now: number,
  ctx: SocialContext
) {
  const s = state.npcSocial!;
  let c = s.courtships.find((x) => x.a === p.id);
  if (!c) {
    const bp = other.id ? ctx.profiles.find((x) => x.id === other.id) : undefined;
    c = { a: p.id, b: other.id ?? other.name, bName: bp ? bp.given : other.name, bIsNpc: Boolean(other.id), letters: 0 };
    s.courtships.push(c);
  }
  if (c.b !== (other.id ?? other.name)) return; // başka biri; eski flört sürüyor
  // Bu arada taraflardan biri başkasıyla evlendiyse flört biter
  const otherNpc = c.bIsNpc ? state.npcs?.[c.b] : undefined;
  if (isMarried(state.npcs![p.id]) || (otherNpc && isMarried(otherNpc))) {
    s.courtships.splice(s.courtships.indexOf(c), 1);
    return;
  }
  c.letters++;
  if (c.bIsNpc) addRel(state, p.id, c.b, 12);
  const n = state.npcs![p.id];
  if (c.letters >= 2 && !c.engagedAt && ctx.rand() < lifeOf(p).engageChance) {
    c.engagedAt = now;
    const [w0, w1] = lifeOf(p).weddingDelayDays;
    c.weddingAt = now + (w0 + Math.floor(ctx.rand() * (w1 - w0))) * DAY;
    ctx.remember(n, now, `${c.bName} ile nişanlandı.`, 3, true);
    if (c.bIsNpc) ctx.remember(state.npcs![c.b], now, `${p.short} ile nişanlandı.`, 3, true);
    ctx.push('npc', `${p.short} nişanlandı`, `${p.short} ile ${c.bName} yüzük taktı; düğün ${Math.round((c.weddingAt - now) / DAY)} gün sonra.`, p.settlementId);
  }
}

function addSpouse(n: NpcState, female: boolean, name: string, npcId?: string) {
  n.kin.push({ rel: female ? 'kocası' : 'karısı', name, alive: true, npcId });
}

/** Günlük sosyal adım: düğünler, doğumlar, yaşlı yakınlar, dostlaşma. */
export function stepNpcSocial(state: WorldEconomyState, now: number, cal: GameCalendarState, ctx: SocialContext) {
  const s = ensureSocial(state, cal.year);
  const byId = new Map(ctx.profiles.map((p) => [p.id, p]));

  // Flörtler: buluşmalar, mektuplar; zamanla nişana varır
  for (const c of [...s.courtships]) {
    if (c.engagedAt || ctx.rand() >= 1 / 90) continue;
    if (away(state, c.a) || (c.bIsNpc && away(state, c.b))) continue;
    const p = byId.get(c.a);
    if (!p) continue;
    if (c.bIsNpc && getRel(state, c.a, c.b) < 20) continue;
    advanceCourtship(state, p, { id: c.bIsNpc ? c.b : undefined, name: c.bName }, now, ctx);
  }

  // Düğünler
  for (let i = s.courtships.length - 1; i >= 0; i--) {
    const c = s.courtships[i];
    if (!c.weddingAt || c.weddingAt > now) continue;
    s.courtships.splice(i, 1);
    const p = byId.get(c.a);
    const n = state.npcs?.[c.a];
    if (!p || !n) continue;
    // Taraflardan biri yerleşimden ayrıldıysa ya da bu arada başkasıyla evlendiyse düğün olmaz
    if (away(state, c.a) || (c.bIsNpc && away(state, c.b))) continue;
    const bState = c.bIsNpc ? state.npcs?.[c.b] : undefined;
    if (isMarried(n) || (bState && isMarried(bState))) continue;
    // Evlenenlerin başka flörtleri biter
    for (let j = s.courtships.length - 1; j >= 0; j--) {
      const o = s.courtships[j];
      if (o.a === c.a || o.b === c.a || (c.bIsNpc && (o.a === c.b || o.b === c.b))) s.courtships.splice(j, 1);
    }
    i = Math.min(i, s.courtships.length);
    addSpouse(n, p.female, c.bName, c.bIsNpc ? c.b : undefined);
    n.mood = clamp(n.mood + 20, 0, 100);
    ctx.remember(n, now, `${c.bName} ile evlendi.`, 3, true);
    if (c.bIsNpc) {
      const q = byId.get(c.b);
      const m = state.npcs?.[c.b];
      if (q && m) {
        addSpouse(m, q.female, p.given, p.id);
        m.mood = clamp(m.mood + 20, 0, 100);
        ctx.remember(m, now, `${p.short} ile evlendi.`, 3, true);
        addRel(state, p.id, q.id, 30);
      }
    }
    ctx.push(
      'npc',
      `Düğün: ${p.short} ve ${c.bName}`,
      ctx.content(p.settlementId).words.wedding.replace('{a}', p.short).replace('{b}', c.bName),
      p.settlementId
    );
  }

  for (const p of ctx.profiles) {
    const n = state.npcs?.[p.id];
    if (!n || away(state, p.id)) continue;
    const age = npcAge(state, p, cal.year);
    const life = lifeOf(p);
    const k = life.ageScale;

    // Doğum: evli, doğurganlık yaşında
    const spouse = n.kin.find((k) => (k.rel === 'karısı' || k.rel === 'kocası') && k.alive);
    const [f0, f1] = p.female ? life.fertileFemale : life.fertileMale;
    // Eşin yaşı da önemli: eşi sahnedeyse gerçek yaşı, değilse kişiyle yaşıt sayılır
    const spouseProfile = spouse?.npcId ? byId.get(spouse.npcId) : undefined;
    const spouseAge = spouseProfile ? npcAge(state, spouseProfile, cal.year) : age;
    const [s0, s1] = p.female ? life.fertileMale : life.fertileFemale;
    const fertile = age >= f0 && age <= f1 && spouseAge >= s0 && spouseAge <= s1;
    const kids = n.kin.filter((k) => k.rel === 'oğlu' || k.rel === 'kızı').length;
    const lastBirth = Math.max(0, ...n.kin.map((k) => k.bornAt ?? 0));
    const recovered = lastBirth === 0 || now - lastBirth > life.birthGapDays * DAY;
    if (spouse && fertile && recovered && kids < life.maxKids && ctx.rand() < life.birthPerYear / 365) {
      const girl = ctx.rand() < 0.5;
      const babyName = ctx.newName(p, girl);
      // Ebeveyn kartlı bir kişi: çocuk da kartlı bir kişi olur (notables.ts) ve büyüyüp sakin olur
      const notable = registerNotableBirth(state, p, { name: spouse.name, npcId: spouse.npcId }, babyName, girl, now, ctx.rand);
      const baby: Kinfolk = { rel: girl ? 'kızı' : 'oğlu', name: babyName, alive: true, bornAt: now, npcId: notable.id };
      n.kin.push(baby);
      n.mood = clamp(n.mood + 15, 0, 100);
      ctx.remember(n, now, `${girl ? 'Bir kızı' : 'Bir oğlu'} oldu: ${babyName}.`, 3, true);
      // Eşi de bir kişiyse ona da yaz
      const spouseNpc = ctx.profiles.find(
        (o) => o.settlementId === p.settlementId && o.given === spouse.name && o.id !== p.id
      );
      if (spouseNpc) {
        const m = state.npcs?.[spouseNpc.id];
        if (m && !m.kin.some((k) => k.name === babyName)) m.kin.push({ ...baby });
      }
      if (ctx.rand() < 0.5) {
        ctx.push(
          'npc',
          `${p.short} ${p.female ? 'anne' : 'baba'} oldu`,
          `${p.short} ile ${spouse.name} çiftinin ${girl ? 'kızı' : 'oğlu'} ${babyName} dünyaya geldi.`,
          p.settlementId
        );
      }
    }

    // Yaşlı anne/babanın doğal ölümü
    for (const k of n.kin) {
      if (!k.alive || k.npcId || (k.rel !== 'annesi' && k.rel !== 'babası')) continue;
      const parentAge = age + life.parentAgeOffset;
      const [a0, a1] = life.elderAges;
      const risk = parentAge < a0 ? life.elderRisk[0] : parentAge < a1 ? life.elderRisk[1] : life.elderRisk[2];
      if (ctx.rand() < risk / 365) {
        k.alive = false;
        n.mood = clamp(n.mood - 18, 0, 100);
        ctx.remember(n, now, `${k.rel === 'annesi' ? 'Annesi' : 'Babası'} ${k.name} yaşlılıktan öldü.`, 3, true);
      }
    }

    // Kişinin kendisi de yaşlanır: ırkının yaşlılık eşiklerini geçince ölüm riski artar
    {
      const [e0, e1] = life.elderAges;
      let risk = age < e0 ? life.elderRisk[0] * 0.25 : age < e1 ? life.elderRisk[1] : life.elderRisk[2];
      if (n.health < 30) risk *= 3;
      if (ctx.rand() < risk / 365) {
        npcDies(state, p, now, ctx, age >= e0 ? 'yaşlılıktan' : 'beklenmedik bir hastalıktan');
        continue;
      }
    }

    // Aynı mekânda çalışanlar zamanla tanışır, dostlaşır
    for (const o of ctx.profiles) {
      if (o.id <= p.id || o.settlementId !== p.settlementId || o.landmarkId !== p.landmarkId) continue;
      if (getRel(state, p.id, o.id) < 30) addRel(state, p.id, o.id, 0.03);
    }

    // Arası iyi iki bekâr arasında kendiliğinden bir yakınlık başlayabilir
    if (!isMarried(n) && age >= 18 * k && !s.courtships.some((c) => c.a === p.id || c.b === p.id) && ctx.rand() < 1 / 500) {
      const other = ctx.profiles.find((o) => {
        if (o.id === p.id || o.settlementId !== p.settlementId || o.race !== p.race || o.female === p.female || sameFamily(p.id, o.id)) return false;
        const m = state.npcs?.[o.id];
        if (!m || isMarried(m) || away(state, o.id) || s.courtships.some((c) => c.a === o.id || c.b === o.id)) return false;
        const oa = npcAge(state, o, cal.year);
        return oa >= 18 * k && Math.abs(oa - age) <= life.courtAgeGap && getRel(state, p.id, o.id) >= 35;
      });
      if (other) {
        s.courtships.push({ a: p.id, b: other.id, bName: other.given, bIsNpc: true, letters: 1 });
        addRel(state, p.id, other.id, 8);
        ctx.remember(n, now, `${other.short} ile aralarında bir yakınlık başladı.`, 2, false);
      }
    }
  }
}

/** Bir kişinin ölümü: yerleşimden ayrılır, yakınları yas tutar, verdiği işler geri çekilir. */
export function npcDies(state: WorldEconomyState, p: NpcProfile, now: number, ctx: SocialContext, cause: string) {
  if (!state.npcFlags) state.npcFlags = {};
  const old = state.npcFlags[p.id];
  const text = 'Hayatını kaybetti';
  state.npcFlags[p.id] = { text: old ? `${old.text} · ${text}` : text, inactive: true, at: now };
  const n = state.npcs?.[p.id];
  if (n) ctx.remember(n, now, 'Hayatını kaybetti.', 3, true);
  for (const q of state.npcQuests ?? []) if (q.giverId === p.id && q.status === 'açık') q.status = 'geri çekildi';
  const s = state.npcSocial;
  if (s) s.courtships = s.courtships.filter((c) => c.a !== p.id && c.b !== p.id);
  const mourners: string[] = [];
  for (const o of ctx.profiles) {
    const m = state.npcs?.[o.id];
    if (!m || o.id === p.id) continue;
    const k = m.kin.find((x) => x.npcId === p.id && x.alive);
    if (k) {
      k.alive = false;
      m.mood = clamp(m.mood - 22, 0, 100);
      ctx.remember(m, now, `${k.rel.charAt(0).toLocaleUpperCase('tr-TR')}${k.rel.slice(1)} ${p.given} hayatını kaybetti.`, 3, true);
      mourners.push(o.short);
    } else if (o.settlementId === p.settlementId && getRel(state, o.id, p.id) >= 45) {
      m.mood = clamp(m.mood - 8, 0, 100);
      ctx.remember(m, now, `Dostu ${p.short} hayatını kaybetti.`, 2, true);
    }
  }
  ctx.push(
    'npc',
    `${p.short} hayatını kaybetti`,
    `${p.short} ${cause} hayatını kaybetti.${mourners.length > 0 ? ` Yasını en çok ${mourners.slice(0, 3).join(', ')} tutuyor.` : ''}`,
    p.settlementId
  );
}
