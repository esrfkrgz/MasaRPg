import type { SettlementId, WorldEconomyState, WorldEventKind } from './economySimulation';
import type { GameCalendarState } from './gameTime';
import { findLeaderPerson, getLeaderFamily, getRuler } from './leaderFamilies';
import { getNpcProfile, getNpcProfiles, rememberNpc, type NpcProfile } from './npcLife';
import { hasArrived, isAway, isNewcomer } from './npcPresence';
import { addRel, getRel, isSecretRel, npcAge } from './npcSocial';
import { RESIDENTS } from './residents';
import { SETTLEMENT_CONTENT, getSettlementContent } from './settlements';
import type { Governance } from './settlements/types';
import { ablative, dative, locative } from './turkishText';

/**
 * Yerleşimlerin siyasi ve toplumsal hayatı:
 *
 *  1. Veraset: yönetici ölünce, kaçınca ya da görevden düşünce yerine kimin geçeceğini
 *     yerleşimin yönetim biçimi belirler (lordlukta varis, konseyde ve klan meclisinde oylama,
 *     muhtarlıkta köylülerin oyu, ihtiyarlarda en yaşlı ve saygın olan).
 *  2. Gezginler: `#gezgin` etiketli kişiler (kervanbaşı, elçi, aracı, kayıkçı) başka
 *     yerleşimlere gider, oradakilerle tanışır, haber götürüp getirir.
 *  3. Ün: oyuncunun her yerleşimde ayrı bir ünü vardır; iş tekliflerinin kilidini açar.
 *  4. Büyüme ve göç: uzun süre iyi giden yerleşime yeni sakinler gelir; uzun süren
 *     krizde en zor durumdaki sakinler göç eder.
 *  5. Gerilim panosu: herkesin bildiği husumetler ve olaylar ekranda gösterilir.
 *
 * Hesaplar günde bir kez (10:00) yapılır.
 */

const DAY = 24 * 60;

export interface RulerRecord {
  id: string;
  since: number;
  /** Nasıl başa geçtiği: "başlangıç", "varis", "seçim", "zincir" ... */
  how: string;
  /** Metinlerde kullanılan hitap: "Lord Aldric", "Muhtar Tobias" */
  address: string;
}

export interface NpcTrip {
  from: SettlementId;
  to: SettlementId;
  since: number;
  until: number;
}

export interface PoliticsContext {
  rand: () => number;
  push: (kind: WorldEventKind, title: string, detail: string, settlementId: SettlementId) => void;
}

// ---------------------------------------------------------------------------
// 1. Veraset
// ---------------------------------------------------------------------------

export function rulerTitle(gov: Governance, female: boolean): string {
  switch (gov) {
    case 'lordluk':
      return female ? 'Leydi' : 'Lord';
    case 'konsey':
      return 'Konsey Başı';
    case 'klan-meclisi':
      return 'Meclis Başı';
    case 'muhtarlık':
      return 'Muhtar';
    case 'ihtiyarlar':
      return 'Köy İhtiyarı';
  }
}

function ensureRulers(state: WorldEconomyState, now: number) {
  if (!state.rulers) state.rulers = {};
  for (const c of SETTLEMENT_CONTENT) {
    if (state.rulers[c.id]) continue;
    const r = getRuler(c.id);
    if (!r) continue;
    const p = getNpcProfile(r.id);
    state.rulers[c.id] = {
      id: r.id,
      since: now,
      how: 'başlangıç',
      address: `${r.title.split(' · ')[0]} ${p?.given ?? r.name.split(' ')[0]}`,
    };
  }
}

export function currentRulerId(state: WorldEconomyState, sid: SettlementId): string | undefined {
  return state.rulers?.[sid]?.id ?? getRuler(sid)?.id;
}

/** Yerleşimin yönetimini birine verir (zincirler de bunu kullanır). */
export function setRuler(state: WorldEconomyState, sid: SettlementId, id: string, how: string, now: number) {
  const c = getSettlementContent(sid);
  const p = getNpcProfile(id);
  if (!c || !p) return;
  if (!state.rulers) state.rulers = {};
  state.rulers[sid] = { id, since: now, how, address: `${rulerTitle(c.governance, p.female)} ${p.given}` };
  const n = state.npcs?.[id];
  if (n) {
    rememberNpc(n, now, `${state.rulers[sid]!.address} olarak yönetimi devraldı.`, 3, true);
    n.mood = Math.min(100, n.mood + 10);
  }
}

/** Görevden düşmüş sayılan bayraklar (zincirlerin sonuçları). */
const DISGRACE = ['suçlandı', 'alındı', 'kaptırdı', 'el çektirildi', 'çekildi', 'kaybetti', 'atıldı', 'yasak'];

function disgraced(state: WorldEconomyState, id: string): boolean {
  const t = state.npcFlags?.[id]?.text ?? '';
  return DISGRACE.some((w) => t.includes(w));
}

function present(state: WorldEconomyState, sid: SettlementId): NpcProfile[] {
  return getNpcProfiles().filter((p) => p.settlementId === sid && !isAway(state, p.id));
}

function adult(state: WorldEconomyState, p: NpcProfile, year: number): boolean {
  const k = getSettlementContent(p.settlementId)!.life.ageScale;
  return npcAge(state, p, year) >= 18 * k;
}

/** Bir adayın yerleşimdeki desteği: herkesin ona bakışı ve onun saygınlığı. */
function support(state: WorldEconomyState, voters: NpcProfile[], cand: NpcProfile): number {
  let v = 0;
  for (const o of voters) if (o.id !== cand.id) v += getRel(state, o.id, cand.id);
  if (disgraced(state, cand.id)) v -= 40 * Math.max(1, voters.length / 4);
  return v / Math.max(1, voters.length - 1);
}

function chooseSuccessor(
  state: WorldEconomyState,
  sid: SettlementId,
  oldId: string,
  year: number,
  rand: () => number
): { id: string; how: string } | null {
  const c = getSettlementContent(sid)!;
  const here = present(state, sid).filter((p) => p.id !== oldId && adult(state, p, year));
  if (here.length === 0) return null;
  const fam = getLeaderFamily(sid);
  const famIds = new Set((fam?.members ?? []).map((m) => m.id));
  const role = (id: string) => findLeaderPerson(id)?.person.role;
  const best = (cands: NpcProfile[], noise = 6) => {
    let top: NpcProfile | null = null;
    let topV = -Infinity;
    for (const cand of cands) {
      const v = support(state, here, cand) + (rand() - 0.5) * noise;
      if (v > topV) {
        topV = v;
        top = cand;
      }
    }
    return top;
  };

  switch (c.governance) {
    case 'lordluk': {
      // Kan bağı: önce varis, sonra öteki çocuklar, sonra eş; aileden kimse yoksa konağın en güçlüsü
      const order = ['varis', 'evlat', 'eş'];
      for (const r of order) {
        const cand = here.find((p) => famIds.has(p.id) && role(p.id) === r && !disgraced(state, p.id));
        if (cand) return { id: cand.id, how: 'varis' };
      }
      const anyFam = here.find((p) => famIds.has(p.id) && role(p.id) !== 'rakip');
      if (anyFam) return { id: anyFam.id, how: 'varis' };
      const strong = [...here].sort((a, b) => (state.npcs?.[b.id]?.wealth ?? 0) - (state.npcs?.[a.id]?.wealth ?? 0))[0];
      return { id: strong.id, how: 'güç' };
    }
    case 'konsey':
    case 'klan-meclisi': {
      // Oylama: yönetici ailenin varisi ve eşi, rakip ailenin başı
      const cands = here.filter((p) => famIds.has(p.id) && ['varis', 'eş', 'rakip', 'büyük'].includes(role(p.id) ?? ''));
      const w = best(cands.length > 0 ? cands : here);
      return w ? { id: w.id, how: 'seçim' } : null;
    }
    case 'muhtarlık': {
      // Köylülerin oyu: muhtarın varisi ya da köyün en sevilen yetişkini
      const cands = here.filter(
        (p) => (famIds.has(p.id) && role(p.id) === 'varis') || (!famIds.has(p.id) && p.disposition !== 'kötü')
      );
      const w = best(cands.length > 0 ? cands : here);
      return w ? { id: w.id, how: 'seçim' } : null;
    }
    case 'ihtiyarlar': {
      // İhtiyarlar en yaşlı ve saygın olanı seçer
      let top: NpcProfile | null = null;
      let topV = -Infinity;
      for (const p of here) {
        const v = npcAge(state, p, year) + support(state, here, p) * 0.5;
        if (v > topV) {
          topV = v;
          top = p;
        }
      }
      return top ? { id: top.id, how: 'ihtiyarlar' } : null;
    }
  }
}

const HOW_TEXT: Record<string, string> = {
  varis: 'kan bağıyla yönetimi devraldı',
  güç: 'konakta boşalan yeri kendi gücüyle doldurdu',
  seçim: 'oylamayla seçildi',
  ihtiyarlar: 'köyün en yaşlı ve saygın kişisi olarak ihtiyarların başına geçti',
  vekâlet: 'yeni seçime kadar vekâleten başa geçti',
  devir: 'yönetimi bir önceki yöneticinin elinden devraldı',
};

function stepSuccession(state: WorldEconomyState, now: number, cal: GameCalendarState, ctx: PoliticsContext) {
  for (const c of SETTLEMENT_CONTENT) {
    const rec = state.rulers?.[c.id];
    if (!rec || !isAway(state, rec.id) || state.withPlayer?.[rec.id]) continue;
    const next = chooseSuccessor(state, c.id, rec.id, cal.year, ctx.rand);
    if (!next) continue;
    const oldAddress = rec.address;
    setRuler(state, c.id, next.id, next.how, now);
    const addr = state.rulers![c.id]!.address;
    const famIds = new Set((getLeaderFamily(c.id)?.members ?? []).filter((m) => m.role !== 'rakip').map((m) => m.id));
    const outsider = !famIds.has(next.id);
    if (outsider) {
      const s = state.settlements[c.id];
      s.unrest = Math.min(100, (s.unrest ?? 0) + 8);
    }
    ctx.push(
      'npc',
      `${locative(getSettlementName(c.id))} yeni yönetici: ${addr}`,
      `${oldAddress} artık yerleşimin başında değil (${(state.npcFlags?.[rec.id]?.text ?? 'ayrıldı').toLocaleLowerCase('tr-TR')}). ${addr} ${HOW_TEXT[next.how] ?? 'yönetimi devraldı'}.${outsider && famIds.has(rec.id) ? ' Yönetim yıllar sonra ilk kez eski ailenin elinden çıktı.' : ''}`,
      c.id
    );
  }
}

export function getSettlementName(sid: SettlementId): string {
  return NAMES[sid] ?? sid;
}

const NAMES: Partial<Record<SettlementId, string>> = {
  altinova: 'Altınova',
  yesilkoru: 'Yeşilkoru',
  camliyuva: 'Çamlıyuva',
  basakbuku: 'Başakbükü',
  sogutcay: 'Söğütçay',
};

// ---------------------------------------------------------------------------
// 2. Gezginler
// ---------------------------------------------------------------------------

function latestNews(state: WorldEconomyState, sid: SettlementId, now: number): string | null {
  const e = state.events.find((x) => x.kind === 'npc' && x.settlementId === sid && now - x.atMinutes < 60 * DAY);
  return e ? e.title : null;
}

function tellNews(state: WorldEconomyState, traveler: NpcProfile, from: SettlementId, to: SettlementId, now: number, rand: () => number) {
  const news = latestNews(state, from, now);
  if (!news) return;
  const listeners = present(state, to).filter((p) => !state.npcTravel?.[p.id]);
  if (listeners.length === 0) return;
  const l = listeners[Math.floor(rand() * listeners.length)];
  const n = state.npcs?.[l.id];
  if (n && !n.memory.some((m) => m.text.includes(news))) {
    rememberNpc(n, now, `${traveler.short} ${ablative(getSettlementName(from))} haber getirdi: ${news}.`, 1, false);
  }
}

function stepTravel(state: WorldEconomyState, now: number, ctx: PoliticsContext) {
  if (!state.npcTravel) state.npcTravel = {};
  const civil = SETTLEMENT_CONTENT.map((c) => c.id);
  for (const p of getNpcProfiles()) {
    if (!p.tags.includes('#gezgin') || isAway(state, p.id)) continue;
    const trip = state.npcTravel[p.id];
    const n = state.npcs?.[p.id];
    if (trip) {
      // Gittiği yerdekilerle zamanla tanışır
      const locals = present(state, trip.to);
      if (locals.length > 0 && ctx.rand() < 0.25) {
        const o = locals[Math.floor(ctx.rand() * locals.length)];
        if (getRel(state, p.id, o.id) < 40) addRel(state, p.id, o.id, 2);
      }
      if (now >= trip.until) {
        tellNews(state, p, trip.to, trip.from, now, ctx.rand);
        delete state.npcTravel[p.id];
        if (n) rememberNpc(n, now, `${getSettlementName(trip.to)} yolculuğundan döndü.`, 1, false);
      }
      continue;
    }
    if (ctx.rand() >= 1 / 45) continue;
    const dests = civil.filter((id) => id !== p.settlementId);
    const to = dests[Math.floor(ctx.rand() * dests.length)];
    const days = 6 + Math.floor(ctx.rand() * 10);
    state.npcTravel[p.id] = { from: p.settlementId, to, since: now, until: now + days * DAY };
    tellNews(state, p, p.settlementId, to, now, ctx.rand);
    if (n) rememberNpc(n, now, `${dative(getSettlementName(to))} yola çıktı.`, 1, false);
  }
}

/** Şu an bu yerleşimde misafir olan gezginler. */
export function getVisitors(state: WorldEconomyState, sid: SettlementId): { profile: NpcProfile; daysLeft: number }[] {
  const out: { profile: NpcProfile; daysLeft: number }[] = [];
  for (const [id, t] of Object.entries(state.npcTravel ?? {})) {
    if (t.to !== sid) continue;
    const p = getNpcProfile(id);
    if (p) out.push({ profile: p, daysLeft: Math.max(0, Math.ceil((t.until - state.lastSimMinutes) / DAY)) });
  }
  return out;
}

export function getTrip(state: WorldEconomyState, id: string): NpcTrip | undefined {
  return state.npcTravel?.[id];
}

// ---------------------------------------------------------------------------
// 3. Ün
// ---------------------------------------------------------------------------

export function getReputation(state: WorldEconomyState, sid: SettlementId): number {
  return state.reputation?.[sid] ?? 0;
}

/**
 * Oyuncunun bir yerleşimdeki ününü değiştirir. İyi işlerin getirisi tavana yaklaştıkça azalır;
 * kötü işlerin bıraktığı leke (`reputationScar`) kalıcıdır ve ünün çıkabileceği tavanı düşürür.
 */
export function addReputation(state: WorldEconomyState, sid: SettlementId, d: number) {
  if (!state.reputation) state.reputation = {};
  const cur = state.reputation[sid] ?? 0;
  const ceiling = reputationCeiling(state, sid);
  // Ün yükseldikçe her iyilik daha az fark edilir (60'ta yarısı, 90'da beşte biri kadar)
  const gain = d > 0 ? d * Math.max(0.15, 1 - Math.max(0, cur) / 110) : d;
  const next = d > 0 ? Math.min(ceiling, cur + gain) : cur + gain;
  state.reputation[sid] = Math.round(Math.max(-100, Math.min(100, Math.max(d > 0 ? cur : -100, next))) * 10) / 10;
}

/** Kalıcı kötü ün: bir yerleşimin unutmadığı ağır suçlar (hırsızlık, zorbalık, acımasızlık) */
export function addReputationScar(state: WorldEconomyState, sid: SettlementId, amount: number) {
  if (!state.reputationScar) state.reputationScar = {};
  state.reputationScar[sid] = Math.min(150, (state.reputationScar[sid] ?? 0) + Math.max(0, amount));
  const ceiling = reputationCeiling(state, sid);
  if (state.reputation?.[sid] != null && state.reputation[sid]! > ceiling) state.reputation[sid] = ceiling;
}

/** Ünün çıkabileceği en yüksek değer (lekeler bunu kalıcı olarak düşürür) */
export function reputationCeiling(state: WorldEconomyState, sid: SettlementId): number {
  return Math.max(-60, 100 - (state.reputationScar?.[sid] ?? 0));
}

export function reputationLabel(v: number): { label: string; color: string } {
  if (v >= 60) return { label: 'Kahraman', color: 'text-emerald-300' };
  if (v >= 25) return { label: 'Sevilen', color: 'text-emerald-200' };
  if (v >= 8) return { label: 'Tanınan', color: 'text-sky-200' };
  if (v > -8) return { label: 'Yabancı', color: 'text-slate-300' };
  if (v > -30) return { label: 'Şüpheli', color: 'text-amber-300' };
  return { label: 'İstenmeyen', color: 'text-rose-300' };
}

/** İş tekliflerinin kilidi için: kişinin güveni ve yerleşimdeki ünün yarısı. */
export function effectiveTrust(state: WorldEconomyState, giverId: string, sid: SettlementId): number {
  return (state.npcs?.[giverId]?.trust ?? 0) + getReputation(state, sid) * 0.5;
}

// ---------------------------------------------------------------------------
// 4. Büyüme ve göç
// ---------------------------------------------------------------------------

function foodIndex(state: WorldEconomyState, sid: SettlementId): number {
  const p = state.settlements[sid].priceIndex;
  return p ? p.tahil * 0.65 + p.et * 0.35 : 1;
}

function stepMigration(state: WorldEconomyState, now: number, ctx: PoliticsContext) {
  if (!state.settlementTrend) state.settlementTrend = {};
  if (!state.arrivedNewcomers) state.arrivedNewcomers = {};
  for (const c of SETTLEMENT_CONTENT) {
    const s = state.settlements[c.id];
    const t = (state.settlementTrend[c.id] ??= { good: 0, bad: 0 });
    const food = foodIndex(state, c.id);
    const crisis = (s.crises ?? []).some((x) => x.kind === 'plague' || x.kind === 'riot' || x.kind === 'black_market');
    const good = s.happiness >= 55 && (s.unrest ?? 0) < 25 && food < 1.25 && !crisis;
    const bad = (s.unrest ?? 0) >= 45 || food >= 1.6 || crisis;
    t.good = good ? t.good + 1 : Math.max(0, t.good - 2);
    t.bad = bad ? t.bad + 1 : Math.max(0, t.bad - 2);

    // Uzun bir iyi dönem: yeni biri gelip yerleşir
    if (t.good >= 365) {
      const pending = RESIDENTS.filter((r) => r.settlementId === c.id && r.newcomer && !hasArrived(state, r.id));
      if (pending.length > 0) {
        const r = pending[Math.floor(ctx.rand() * pending.length)];
        state.arrivedNewcomers[r.id] = now;
        t.good = 0;
        const n = state.npcs?.[r.id];
        if (n) rememberNpc(n, now, `${dative(getSettlementName(c.id))} yerleşti.`, 3, true);
        ctx.push('npc', `${dative(getSettlementName(c.id))} yeni biri yerleşti`, `${r.name}, ${r.occupation.toLocaleLowerCase('tr-TR')} olarak ${dative(getSettlementName(c.id))} yerleşti. ${r.publicImage}`, c.id);
      }
    }

    // Uzun bir kötü dönem: en zor durumdaki sakin göç eder
    if (t.bad >= 150) {
      const fam = new Set((getLeaderFamily(c.id)?.members ?? []).map((m) => m.id));
      const cands = present(state, c.id).filter((p) => {
        if (fam.has(p.id) || p.tags.includes('#yetim')) return false;
        const n = state.npcs?.[p.id];
        return Boolean(n) && n!.mood < 42;
      });
      if (cands.length > 0) {
        cands.sort((a, b) => {
          const na = state.npcs![a.id];
          const nb = state.npcs![b.id];
          return na.mood + na.wealth - (nb.mood + nb.wealth);
        });
        const p = cands[0];
        // İnsanlar öteki insan yerleşimlerine; elfler ve hayvan kulaklılar kendi soylarının uzak yurtlarına gider
        const others = SETTLEMENT_CONTENT.filter((x) => x.id !== c.id && x.race === c.race).sort(
          (a, b) => state.settlements[b.id].happiness - state.settlements[a.id].happiness
        );
        const destName = others[0]
          ? dative(getSettlementName(others[0].id))
          : c.race === 'elf'
            ? 'güney kıyılarındaki elf yurtlarına'
            : 'kuzey ormanlarındaki klanlara';
        const old = state.npcFlags?.[p.id];
        if (!state.npcFlags) state.npcFlags = {};
        const text = `Zor zamanlarda ${destName} göç etti`;
        state.npcFlags[p.id] = { text: old ? `${old.text} · ${text}` : text, inactive: true, at: now };
        for (const q of state.npcQuests ?? []) if (q.giverId === p.id && q.status === 'açık') q.status = 'geri çekildi';
        t.bad = 0;
        ctx.push(
          'npc',
          `${p.short} ${destName} göç etti`,
          `Aylardır süren sıkıntıya dayanamayan ${p.short}, eşyalarını bir arabaya yükleyip ${destName} gitti. ${locative(getSettlementName(c.id))} onun boşluğu konuşuluyor.`,
          c.id
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 5. Gerilim panosu
// ---------------------------------------------------------------------------

export interface PublicTension {
  kind: 'yönetim' | 'husumet' | 'olay' | 'göç';
  text: string;
}

/** Herkesin bildiği gerilimler: gizli ilişkiler ve sırlar gösterilmez. */
export function getPublicTensions(state: WorldEconomyState, sid: SettlementId): PublicTension[] {
  const out: PublicTension[] = [];
  const rec = state.rulers?.[sid];
  if (rec && rec.how !== 'başlangıç') {
    const days = Math.floor((state.lastSimMinutes - rec.since) / DAY);
    out.push({ kind: 'yönetim', text: `${rec.address} ${days} gündür yönetimde.` });
  }
  const people = getNpcProfiles().filter((p) => p.settlementId === sid && !isAway(state, p.id));
  const feuds: { a: NpcProfile; b: NpcProfile; v: number }[] = [];
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      const a = people[i];
      const b = people[j];
      if (isSecretRel(state, a.id, b.id)) continue;
      const v = getRel(state, a.id, b.id);
      if (v <= -35) feuds.push({ a, b, v });
    }
  }
  feuds.sort((x, y) => x.v - y.v);
  for (const f of feuds.slice(0, 4)) {
    out.push({ kind: 'husumet', text: `${f.a.short} ile ${f.b.short} arasında ${f.v <= -60 ? 'açık düşmanlık' : 'soğukluk'} var.` });
  }
  const flags = getNpcProfiles()
    .filter((p) => p.settlementId === sid && state.npcFlags?.[p.id] && !isNewcomer(p.id))
    .map((p) => ({ p, f: state.npcFlags![p.id] }))
    .sort((x, y) => y.f.at - x.f.at)
    .slice(0, 4);
  for (const { p, f } of flags) {
    out.push({ kind: f.text.includes('göç') ? 'göç' : 'olay', text: `${p.short}: ${f.text}.` });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Adım
// ---------------------------------------------------------------------------

export function stepSettlementPolitics(state: WorldEconomyState, now: number, cal: GameCalendarState, ctx: PoliticsContext) {
  if (cal.hour !== 10 || !state.npcs) return;
  ensureRulers(state, now);
  stepSuccession(state, now, cal, ctx);
  stepTravel(state, now, ctx);
  stepMigration(state, now, ctx);
}
