import type { SettlementId, WorldEconomyState } from './economySimulation';
import { decideBetween, traitsOf, type Situation, type Traits, type Verdict } from './narrator/decision';
import { isGrown } from './narrator/grown';
import type { PlayerCharacter } from './narrator/character';
import { LEADER_FAMILIES } from './leaderFamilies';
import type { NpcProfile, NpcState } from './npcLife';
import type { SocialContext } from './npcSocial';
import { RESIDENTS } from './residents';

/**
 * Zor durum ve koz: biri darda kalınca ötekiler ne yapar. Oyuncu da, dünyadaki herkes de aynı kuraldan geçer.
 *
 * Karşısındakinin darda olduğunu gören kişi huyuna göre dört yoldan birini seçer (respondToNeed): karşılıksız yardım,
 * adil anlaşma, çıkar sağlama, uzak durma. Anlaşmadan geriye bir koz kalır: borç, iş sözü ya da bilinen bir sır.
 * Koz yalnızca para, iş, bilgi ve sessizlik için kullanılır. Başka türlü bir karşılık bu dosyada tanımlı değildir;
 * aralarında koz olan iki kişi arasında yakınlaşma da açılmaz (boundByNeed), çünkü "hayır"ın bir bedeli olur.
 */

export const PLAYER = 'oyuncu';
const DAY = 24 * 60;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Leverage {
  id: number;
  /** Kozu elinde tutan ve altında kalan (kişi kimliği ya da 'oyuncu') */
  holder: string;
  on: string;
  kind: 'borc' | 'is' | 'sir';
  /** borç: bakır (iki sakin arasında varlık puanı) · iş: saat · sır: 0 */
  amount: number;
  sid: SettlementId;
  at: number;
  due: number;
  harsh: boolean;
  /** Vadesi kaç kez geçti */
  late?: number;
  /** Oyuncu gördü ya da duydu (iki sakin arasındaysa) */
  known?: boolean;
}

export type NeedId = 'parasiz' | 'ac' | 'yarali' | 'aranan' | 'borclu' | 'tutsak';
export interface Need {
  id: NeedId;
  /** 0-10 */
  v: number;
}

export const residentKey = (id: string) => id.replace(/^sk_/, '');
export const leveragesOf = (s: WorldEconomyState): Leverage[] => (s.leverages ??= []);

export function addLeverage(s: WorldEconomyState, l: Omit<Leverage, 'id'>): Leverage {
  const list = leveragesOf(s);
  const x = { ...l, id: list.reduce((m, o) => Math.max(m, o.id), 0) + 1 };
  list.push(x);
  return x;
}

export function dropLeverage(s: WorldEconomyState, l: Leverage) {
  s.leverages = leveragesOf(s).filter((x) => x !== l);
}

/** Oyuncunun içinde bulunduğu zor durumlar */
export function playerNeeds(c: PlayerCharacter, s: WorldEconomyState): Need[] {
  const out: Need[] = [];
  const money = c.money ?? 0;
  if (money < 20) out.push({ id: 'parasiz', v: money < 5 ? 7 : 5 });
  const hunger = Math.max(c.needs.aclik, c.needs.susuzluk);
  if (hunger >= 70) out.push({ id: 'ac', v: hunger / 10 });
  const wound = 1 - c.hp / Math.max(1, c.maxHp);
  if (wound >= 0.5) out.push({ id: 'yarali', v: wound * 10 });
  if (c.prog?.bounties?.some((b) => b.amount > 0)) out.push({ id: 'aranan', v: 6 });
  if (leveragesOf(s).some((l) => l.on === PLAYER)) out.push({ id: 'borclu', v: 5 });
  if (c.captive) out.push({ id: 'tutsak', v: 10 });
  return out;
}

/** Bir sakinin darlığı, 0-10 */
export function npcNeed(n: NpcState | undefined): number {
  if (!n) return 0;
  return clamp(Math.max(n.wealth < 30 ? 9 - n.wealth / 6 : 0, n.health < 35 ? 8 - n.health / 10 : 0), 0, 10);
}

/** Bu ikisi arasında koz varken ya da yakın zamanda darlıktan yararlanılmışken verilen "evet" özgür sayılmaz */
export function boundByNeed(s: WorldEconomyState, id: string, now: number): boolean {
  const k = residentKey(id);
  return leveragesOf(s).some((l) => (l.holder === PLAYER && l.on === k) || (l.on === PLAYER && l.holder === k)) || (s.needTies?.[k] ?? -Infinity) > now;
}

export function tieByNeed(s: WorldEconomyState, id: string, until: number) {
  const k = residentKey(id);
  const t = (s.needTies ??= {});
  t[k] = Math.max(t[k] ?? 0, until);
}

export type Response = 'karsiliksiz' | 'adil' | 'cikar' | 'uzak';

/** Darda birini gören kişinin seçimi. gain: bundan ne kazanabilir, bond: yakınlığı, grudge: kini (hepsi 0-10) */
export function respondToNeed(h: Traits, f: { need: number; gain: number; bond: number; grudge: number }, seed: string): Verdict<Response> {
  const s: Situation = { ihtiyac: f.need, yakinlik: f.bond, dogru: 5, is: 4, kazanc: f.gain, kacamak: 5, hakaret: f.grudge, kusku: clamp(4 - f.bond, 0, 10) };
  return decideBetween<Response>(
    h,
    s,
    [
      { id: 'karsiliksiz', reasons: ['ihtiyac', 'yakinlik'] },
      { id: 'adil', reasons: ['dogru', 'is'] },
      { id: 'cikar', reasons: ['kazanc', 'kacamak'] },
      { id: 'uzak', reasons: ['kusku', 'hakaret'] },
    ],
    seed
  );
}

export function profileTraits(p: Pick<NpcProfile, 'id' | 'traits' | 'disposition'>): Traits {
  return traitsOf({ id: p.id, words: p.traits, leaning: p.disposition, occupation: RESIDENTS.find((r) => r.id === p.id)?.occupation });
}

// ---------------------------------------------------------------------------
// Sakinler arasında: her gün bir kez

const MAX_BETWEEN = 40;

export function stepLeverage(state: WorldEconomyState, now: number, ctx: Pick<SocialContext, 'rand' | 'push' | 'remember' | 'profiles'>, rel: (a: string, b: string, d?: number) => number) {
  const by = new Map(ctx.profiles.map((p) => [p.id, p]));
  const here = (id: string) => !!state.npcs?.[id] && !state.npcFlags?.[id]?.inactive && !state.npcTravel?.[id];
  const own = () => leveragesOf(state).filter((l) => l.holder !== PLAYER && l.on !== PLAYER);

  // Vadesi gelenler: ödenir, bağışlanır, sıkıştırılır ya da geri teper
  for (const l of own()) {
    const a = by.get(l.holder), b = by.get(l.on);
    const na = state.npcs?.[l.holder], nb = state.npcs?.[l.on];
    if (!a || !b || !na || !nb || state.npcFlags?.[a.id]?.inactive || state.npcFlags?.[b.id]?.inactive) {
      dropLeverage(state, l);
      continue;
    }
    if (l.due > now) continue;
    if (l.kind === 'sir') {
      // Sus payı bir süre sonra kesilir: altında kalan ya boyun eğer ya da karşı çıkar
      if (profileTraits(b).cesaret >= 6 || (l.late ?? 0) >= 2) {
        dropLeverage(state, l);
        rel(a.id, b.id, -15);
        ctx.remember(nb, now, `${a.short} kişisine sus payı vermeyi kesti; ona kin besliyor.`, 3);
      } else {
        l.late = (l.late ?? 0) + 1;
        l.due = now + 30 * DAY;
        nb.wealth = clamp(nb.wealth - 3, 0, 100);
        na.wealth = clamp(na.wealth + 3, 0, 100);
        nb.mood = clamp(nb.mood - 5, 0, 100);
      }
      continue;
    }
    if (nb.wealth >= l.amount + 8) {
      nb.wealth -= l.amount;
      na.wealth = clamp(na.wealth + l.amount, 0, 100);
      rel(a.id, b.id, l.harsh ? -4 : 6);
      ctx.remember(nb, now, `${a.short} ile arasındaki borcu kapattı${l.harsh ? '; ama nasıl sıkıştırıldığını unutmadı' : ''}.`, 2);
      dropLeverage(state, l);
    } else if (!l.harsh) {
      if ((l.late ?? 0) >= 1) {
        dropLeverage(state, l);
        rel(a.id, b.id, -3);
      } else {
        l.late = 1;
        l.due = now + 20 * DAY;
      }
    } else if ((l.late ?? 0) < 2) {
      l.late = (l.late ?? 0) + 1;
      l.amount = Math.round(l.amount * 1.3);
      l.due = now + 15 * DAY;
      nb.mood = clamp(nb.mood - 10, 0, 100);
      rel(a.id, b.id, -10);
      ctx.remember(nb, now, `${a.short} borcu için onu sıkıştırdı; borç büyüdü.`, 3);
    } else {
      dropLeverage(state, l);
      nb.mood = clamp(nb.mood - 5, 0, 100);
      na.mood = clamp(na.mood - 8, 0, 100);
      rel(a.id, b.id, -15);
      ctx.remember(na, now, `${b.short} ile arasındaki ağır borç herkesin diline düştü.`, 3, true);
      ctx.push('npc', `Ağır borç kavgası: ${a.short} ve ${b.short}`, `${b.short} dayanamayıp ${a.short} ile arasındaki ağır borcu herkesin önünde anlattı. Çoğu kişi ${b.short} tarafını tutuyor.`, a.settlementId);
    }
  }

  // Yeni darlıklar
  if (own().length < MAX_BETWEEN) for (const p of ctx.profiles) {
    const n = state.npcs?.[p.id];
    const need = npcNeed(n);
    if (!n || need < 4 || !here(p.id) || !isGrown({ age: p.age, race: p.race, residentId: p.id }) || own().some((l) => l.on === p.id) || ctx.rand() >= 1 / 20) continue;
    const pool = ctx.profiles.filter((o) => o.id !== p.id && o.settlementId === p.settlementId && here(o.id) && state.npcs![o.id].wealth >= 45 && isGrown({ age: o.age, race: o.race, residentId: o.id }));
    if (!pool.length) continue;
    const o = pool[Math.floor(ctx.rand() * pool.length)];
    const m = state.npcs![o.id];
    const r = rel(o.id, p.id);
    const v = respondToNeed(profileTraits(o), { need, gain: 5, bond: clamp(r / 10, 0, 10), grudge: clamp(-r / 8, 0, 10) }, `${o.id}|${p.id}|${Math.floor(now / DAY)}`);
    if (v.id === 'uzak') {
      rel(o.id, p.id, -1);
      continue;
    }
    m.wealth = clamp(m.wealth - 4, 0, 100);
    n.wealth = clamp(n.wealth + 6, 0, 100);
    if (v.id === 'karsiliksiz') {
      rel(o.id, p.id, 12);
      n.mood = clamp(n.mood + 8, 0, 100);
      ctx.remember(n, now, `${o.short} dar gününde karşılık beklemeden yardım etti.`, 3, true);
      if (ctx.rand() < 0.4) ctx.push('npc', `Dar günde el uzatan: ${o.short}`, `${o.short}, darda kalan ${p.short} için kesesini açmış; karşılık da istememiş.`, p.settlementId);
      continue;
    }
    const harsh = v.id === 'cikar';
    addLeverage(state, { holder: o.id, on: p.id, kind: 'borc', amount: harsh ? 11 : 6, sid: p.settlementId, at: now, due: now + (harsh ? 20 : 35) * DAY, harsh });
    rel(o.id, p.id, harsh ? -4 : 4);
    if (harsh) n.mood = clamp(n.mood - 6, 0, 100);
    ctx.remember(n, now, harsh ? `Darda kalınca ${o.short} ona ağır şartlarla borç verdi.` : `${o.short} ona adil bir borç verdi.`, 2);
    if (harsh && ctx.rand() < 0.35) ctx.push('npc', `Ağır borç: ${o.short}`, `${p.short} darda kalınca ${o.short} ile bir borca girmiş; şartların ağır olduğu fısıldanıyor.`, p.settlementId);
  }

  // Sır bilen: gözü paraya bakan ve dürüst olmayan biri yönetici aileden sus payı koparabilir
  for (const f of LEADER_FAMILIES) {
    if (ctx.rand() >= 1 / 90) continue;
    const marks = f.members.filter((x) => x.secret && here(x.id) && by.has(x.id) && isGrown({ age: x.age, residentId: x.id }) && !own().some((l) => l.on === x.id));
    const users = ctx.profiles.filter((o) => {
      if (o.settlementId !== f.settlementId || o.ruling || !here(o.id) || !isGrown({ age: o.age, race: o.race, residentId: o.id })) return false;
      const h = profileTraits(o);
      return h.cikar >= 7 && h.durustluk <= 4;
    });
    if (!marks.length || !users.length) continue;
    const on = marks[Math.floor(ctx.rand() * marks.length)], o = users[Math.floor(ctx.rand() * users.length)];
    addLeverage(state, { holder: o.id, on: on.id, kind: 'sir', amount: 0, sid: f.settlementId, at: now, due: now + 30 * DAY, harsh: true });
    rel(o.id, on.id, -12);
    ctx.remember(state.npcs![on.id], now, `${o.short} bildiği bir şey için ondan sus payı istedi.`, 3);
  }
}

/** Oyuncunun görebildiği: ikisi de buradaysa davranışlarından, altında kalan oyuncuya güveniyorsa kendi ağzından */
export function witnessed(s: WorldEconomyState, here: { id: string; name: string }[], met: Set<string>): string[] {
  const out: string[] = [];
  const at = (id: string) => here.find((p) => p.id === id);
  const label = (p: { id: string; name: string; occupation?: string }) => (met.has(p.id) ? p.name : `[${p.id}]`);
  for (const l of leveragesOf(s)) {
    if (l.holder === PLAYER || l.on === PLAYER || !l.harsh) continue;
    const a = at(l.holder), b = at(l.on);
    if (a && b) {
      l.known = true;
      out.push(`${label(b)}, ${label(a)} yanına gelince susup gözünü kaçırıyor; aralarında ${l.kind === 'sir' ? 'söylenmeyen bir şey' : 'bir borç meselesi'} olduğu belli.`);
    } else if (b && l.kind === 'borc' && (s.npcs?.[b.id]?.trust ?? 0) >= 25) {
      l.known = true;
      out.push(`${label(b)} sana güveniyor; sorulursa ağır bir borcun altında olduğunu anlatır.`);
    }
    if (out.length >= 2) break;
  }
  return out;
}
