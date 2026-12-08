import { isAdultMode } from './adultMode';
import { addMemory, memoryLine } from './personalMemory';
import { adultPersonNote } from './adultContent';
import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { getLeaderFamily, rulerAddress } from '../leaderFamilies';
import { getNotablesAt } from '../notables';
import { getNpcProfile, getOpenQuests, moodLabel, rememberNpc, type NpcState } from '../npcLife';
import { rewardText } from './quests';
import { isAway } from '../npcPresence';
import { meetPerson, type PlayerKnowledge } from '../playerKnowledge';
import { getResidentsAt } from '../residents';
import { getSettlementRumors } from '../rumorNetwork';
import { getPublicTensions, getReputation, getSettlementName, getVisitors, reputationLabel } from '../settlementPolitics';
import { WALLED_CITIES, type CityLandmark, type LandmarkId } from '../worldData';
import type { InstantResult } from './actions';
import { candidateLine, candidatesHere, findCompanion, getParty, isInParty, residentCompanion, type InviteTarget } from './party';
import { RESIDENTS } from '../residents';
import { resolveFootstepSurface, soundEngine } from '../soundEngine';

/**
 * Yerleşimde dolaşmak ve kişilerle konuşmak.
 *
 * Oyuncu bir yerleşime girince kapıda (ya da ilk mekânda) durur. Mekânlar arasında
 * `mekan` eylemiyle gezer; bulunduğu mekândaki kişiler anlatıcıya kişilikleri, ruh hâlleri,
 * dertleri ve sunabilecekleriyle birlikte verilir. Kişinin adı oyuncuya ancak tanışınca açılır.
 * Gizli şeyler (sırlar) anlatıcıya hiç gösterilmez.
 */

const DAY = 24 * 60;

/** Oyuncunun yerleşim içindeki yeri (yerleşim değişince sıfırlanır). */
let place: { sid: SettlementId; id: LandmarkId } | null = null;
/** Kişiyle son konuşma anı (güven her sohbette değil, ara ara artsın) */
const lastTalk = new Map<string, number>();

function cityOf(sid: SettlementId) {
  return WALLED_CITIES.find((c) => c.id === sid) ?? null;
}

function placesOf(sid: SettlementId): CityLandmark[] {
  return (cityOf(sid)?.landmarks ?? []).filter((l) => l.id !== 'overview');
}

/** Yerleşime ilk girildiğinde durulan yer: kapılar, yoksa sokaklar ya da ilk mekân. */
function entryPlace(sid: SettlementId): LandmarkId | null {
  const ls = placesOf(sid);
  return (ls.find((l) => l.id === 'walls') ?? ls.find((l) => l.id === 'streets') ?? ls[0])?.id ?? null;
}

/** Kayıt için: kişiyle son konuşma anları */
export function getLastTalk(): Record<string, number> {
  return Object.fromEntries(lastTalk);
}
export function setLastTalk(v: Record<string, number> | undefined) {
  lastTalk.clear();
  for (const [id, at] of Object.entries(v ?? {})) lastTalk.set(id, at);
}

export function getPlaceState(): { sid: SettlementId; id: LandmarkId } | null {
  return place ? { ...place } : null;
}

export function setPlaceState(p: { sid: string; id: LandmarkId } | null) {
  place = p ? { sid: p.sid as SettlementId, id: p.id } : null;
}

export function getPlace(k: PlayerKnowledge): LandmarkId | null {
  const sid = k.currentSettlement;
  if (!sid) {
    place = null;
    return null;
  }
  if (!place || place.sid !== sid) {
    const id = entryPlace(sid);
    place = id ? { sid, id } : null;
  }
  return place?.id ?? null;
}

// ---------------------------------------------------------------------------
// Burada kim var

export interface PersonHere {
  id: string;
  name: string;
  occupation: string;
  age: number;
  kin?: string;
  traits: string[];
  publicImage: string;
  goal?: string;
  offers?: string[];
  kind: 'sakin' | 'yönetici' | 'misafir';
}

export function peopleHere(economy: WorldEconomyState, sid: SettlementId, lm: LandmarkId): PersonHere[] {
  const out: PersonHere[] = [];
  const traveling = (id: string) => {
    const t = economy.npcTravel?.[id];
    return (!!t && t.to !== sid) || isInParty(`sk_${id}`);
  };
  for (const r of getResidentsAt(sid, lm)) {
    if (isAway(economy, r.id) || traveling(r.id)) continue;
    out.push({
      id: r.id,
      name: r.name,
      occupation: r.occupation,
      age: r.age,
      kin: r.kin,
      traits: r.traits,
      publicImage: r.publicImage,
      goal: r.goal,
      offers: r.offers,
      kind: 'sakin',
    });
  }
  for (const n of getNotablesAt(economy, sid, lm)) {
    if (n.stage !== 'yetişkin' || n.fate || isAway(economy, n.id) || traveling(n.id)) continue;
    out.push({
      id: n.id,
      name: n.name,
      occupation: n.occupation ?? 'yerleşimin gençlerinden',
      age: getNpcProfile(n.id)?.age ?? 18,
      traits: n.traits,
      publicImage: n.publicImage,
      goal: n.goal,
      kind: 'sakin',
    });
  }
  const family = getLeaderFamily(sid);
  const city = cityOf(sid);
  const seat = city?.landmarks.find((l) => l.name === family?.seat)?.id ?? 'manor';
  if (family && seat === lm) {
    for (const m of family.members) {
      if (m.role === 'rakip' || isAway(economy, m.id) || traveling(m.id)) continue;
      out.push({
        id: m.id,
        name: m.name,
        occupation: `${m.title} (${family.name})`,
        age: m.age,
        kin: m.kin,
        traits: m.traits,
        publicImage: m.publicImage,
        goal: m.goal,
        kind: 'yönetici',
      });
    }
  }
  // Misafir gezginler hanı/pazarı dolaşır
  if (lm === 'tavern' || lm === 'market') {
    for (const v of getVisitors(economy, sid)) {
      out.push({
        id: v.profile.id,
        name: v.profile.name,
        occupation: `${getSettlementName(v.profile.settlementId)} yerleşiminden gelen bir yolcu`,
        age: v.profile.age,
        traits: v.profile.traits,
        publicImage: `${v.daysLeft} gün daha burada kalacak bir misafir`,
        goal: v.profile.goalText,
        kind: 'misafir',
      });
    }
  }
  return out;
}

function npcState(economy: WorldEconomyState, id: string): NpcState | undefined {
  return economy.npcs?.[id];
}

function trustWord(t: number): string {
  if (t >= 40) return 'sana güveniyor';
  if (t >= 15) return 'sana ısınmaya başladı';
  if (t > -10) return 'seni tanımıyor, temkinli';
  if (t > -40) return 'senden hoşlanmıyor';
  return 'sana düşman';
}

// ---------------------------------------------------------------------------
// Anlatıcı özeti

export function describeTown(k: PlayerKnowledge, economy: WorldEconomyState, now: number): string[] {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || !lm) return [];
  const city = cityOf(sid);
  if (!city) return [];
  const lines: string[] = [];
  const here = city.landmarks.find((l) => l.id === lm)!;
  lines.push('');
  lines.push(`YERLEŞİM: ${city.name} (${city.type}, ~${city.population.toLocaleString('tr-TR')} nüfus).`);
  lines.push(`BULUNDUĞUN MEKÂN: ${here.name} (${here.subtitle}). ${here.description}`);
  lines.push(
    `GİDİLEBİLECEK MEKÂNLAR ("mekan" eylemiyle, "yer" alanına kimliği yaz): ${placesOf(sid)
      .filter((l) => l.id !== lm)
      .map((l) => `${l.id} = ${l.name}`)
      .join('; ')}.`
  );

  for (const l of describeCityState(economy, sid)) lines.push(l);

  const people = peopleHere(economy, sid, lm);
  if (people.length === 0) {
    lines.push('BURADAKİ KİŞİLER: adı bilinen başka kimse yok; yalnızca gelip geçen halk.');
  } else {
    lines.push('BURADAKİ KİŞİLER (konuşmak için "konus" eylemi, "kisi" alanına kimliği yaz):');
    // Ayrıntı en çok 5 kişiye: tanıdıklar, işi olanlar, yöneticiler önce; gerisi tek satır
    const rank = (p: PersonHere) => {
      const n = npcState(economy, p.id);
      let r = 0;
      if (k.met.has(p.id)) r += 3;
      if ((economy.npcQuests ?? []).some((q) => q.giverId === p.id && (q.status === 'oyuncuda' || (q.status === 'açık' && q.where !== 'pano')))) r += 4;
      if (p.kind === 'yönetici') r += 2;
      if (n && n.trust >= 15) r += 1;
      return r;
    };
    const ordered = [...people].sort((a, b) => rank(b) - rank(a));
    const detailed = new Set(ordered.slice(0, 5).map((p) => p.id));
    const brief: string[] = [];
    for (const p of people) {
      const n = npcState(economy, p.id);
      const known = k.met.has(p.id);
      if (!detailed.has(p.id)) {
        brief.push(`[${p.id}] ${known ? p.name : 'adını bilmediğin biri'} (${p.occupation}${n ? `, ${trustWord(n.trust)}` : ''})`);
        continue;
      }
      const parts: string[] = [];
      parts.push(
        known
          ? `${p.name}`
          : `adını bilmiyorsun (gerçek adı ${p.name}; kendini tanıtırsa söyleyebilir, tanıtmadan bu adı kullanma)`
      );
      parts.push(`${p.occupation}, ${p.age} yaş${p.kin ? `, ${p.kin}` : ''}`);
      parts.push(`görünüşü ve ünü: ${p.publicImage.length > 180 ? `${p.publicImage.slice(0, 177)}…` : p.publicImage}`);
      parts.push(`mizacı: ${p.traits.join(', ')}`);
      if (n) {
        parts.push(`ruh hâli: ${moodLabel(n.mood).label.toLocaleLowerCase('tr')}`);
        parts.push(`sana karşı: ${trustWord(n.trust)}`);
        if (n.wealth < 20) parts.push('yoksul');
        else if (n.wealth > 75) parts.push('varlıklı');
        if (n.health < 40) parts.push('hasta ya da yaralı');
        const quests = getOpenQuests(economy, sid).filter((q) => q.giverId === p.id);
        for (const q of quests) {
          if (q.where === 'pano') continue;
          parts.push(
            n.trust + getReputation(economy, sid) * 0.5 >= q.minTrust
              ? `derdi [iş ${q.id}]: ${q.title}: ${q.text} (ödül ${rewardText(q)}${q.rewardNote ? `, ${q.rewardNote}` : ''}; oyuncu üstlenmek isterse "gorev" kabul)`
              : `bir derdi var ama sana henüz açmaz`
          );
        }
        const mine = (economy.npcQuests ?? []).filter((q) => q.status === 'oyuncuda' && q.giverId === p.id);
        for (const q of mine) parts.push(`senin üstlendiğin işi bekliyor: ${q.title}`);
        if (!quests.length && n.concerns.length) parts.push('bir şeye canı sıkkın, ama yabancıya hemen açmaz');
        const pub = n.memory.filter((m) => m.public).slice(0, 1);
        for (const m of pub) parts.push(`herkesin bildiği: ${m.text}`);
      }
      if (known) {
        const mem = memoryLine(p.id, now, 3);
        if (mem) parts.push(mem);
      }
      if (p.goal) parts.push(`istediği (rol için, oyuncuya doğrudan söyleme): ${p.goal}`);
      if (p.offers?.length) parts.push(`sunabilecekleri: ${p.offers.join(', ')}`);
      if (isAdultMode()) {
        const note = adultPersonNote(p.id, getNpcProfile(p.id)?.female ?? false, p.age);
        if (note) parts.push(`+18 rol notu: ${note}`);
      }
      lines.push(`- [${p.id}] ${parts.join('; ')}.`);
    }
    if (brief.length) lines.push(`- Ayrıca burada: ${brief.join('; ')}. (Biriyle konuşulursa ayrıntısı sonraki turda gelir.)`);
  }

  const cands = candidatesHere(k, lm);
  if (cands.length) {
    lines.push('BURADAKİ GEZGİNLER (yol arkadaşı olabilecek kişiler; konuşmak için "konus", "kisi" alanına kimliği yaz):');
    for (const c of cands) lines.push(candidateLine(k, c));
  }

  const rumors = getSettlementRumors(economy, sid, now, 4);
  if (rumors.length) {
    lines.push('ŞEHİRDE KONUŞULANLAR (kişiler bunları anlatabilir; sayılar abartılı olabilir):');
    for (const r of rumors) lines.push(`- ${r.text} (${r.reliability.toLocaleLowerCase('tr')})`);
  }
  return lines;
}

const CRISIS_TEXT: Record<string, string> = {
  plague: 'salgın var: şifahane dolu, sokaklarda öksürük, insanlar birbirinden uzak duruyor',
  fire: 'yakın zamanda büyük bir yangın çıkmış: is kokusu, kararmış duvarlar, evini kaybedenler',
  crime_wave: 'hırsızlık dalgası: geceleri kapılar sürgülü, muhafızlar yabancılara şüpheyle bakıyor',
  riot: 'halk ayaklanmış: sokaklarda öfkeli kalabalıklar, muhafızlarla çatışma; pazar kapalı',
  black_market: 'karaborsa: tüccarlar malı saklıyor, kıt mallar el altından pahalıya satılıyor',
};

/** Yerleşimin şu anki hâli: gözle görülen ve herkesin konuştuğu şeyler (anlatıcı için) */
export function describeCityState(economy: WorldEconomyState, sid: SettlementId): string[] {
  const s = economy.settlements[sid];
  if (!s) return [];
  const parts: string[] = [];
  for (const c of s.crises ?? []) if (CRISIS_TEXT[c.kind]) parts.push(CRISIS_TEXT[c.kind]);
  if (s.festival) parts.push(`${s.festival.name} şenliği sürüyor: müzik, süslü sokaklar, kalabalık`);
  const unrest = s.unrest ?? 0;
  if (unrest > 60 && !s.crises?.some((c) => c.kind === 'riot')) parts.push('halk çok huzursuz, her köşede öfkeli konuşmalar');
  else if (unrest > 35) parts.push('halk arasında homurtu var');
  if ((s.foodDaysCover ?? 30) < 8) parts.push('ambarlar boşalıyor; fırınların önünde kuyruk var');
  else if ((s.priceIndex?.tahil ?? 1) > 1.5) parts.push('ekmek pahalı');
  if (!parts.length && s.happiness > 80) parts.push('ortalık sakin, insanlar keyifli');
  const lines: string[] = [];
  lines.push(`ŞEHRİN HÂLİ: ${parts.length ? parts.join('; ') : 'sıradan bir gün'}. Yöneten: ${rulerAddress(sid, economy)}.`);
  const tensions = getPublicTensions(economy, sid).slice(0, 3);
  if (tensions.length) lines.push(`HERKESİN BİLDİĞİ GERİLİMLER: ${tensions.map((t) => t.text).join(' ')}`);
  const rep = getReputation(economy, sid);
  const rl = `${reputationLabel(rep).label}${(economy.reputationScar?.[sid] ?? 0) >= 5 ? '; geçmişteki kötü işlerin burada unutulmadı, bazıları hâlâ arkandan konuşuyor' : ''}`;
  lines.push(
    `SENİN BURADAKİ ÜNÜN: ${rl}${
      rep >= 30 ? ' (insanlar seni tanıyor, güler yüz gösteriyor, işlerini sana açmaya daha istekli)' : rep <= -30 ? ' (insanlar senden çekiniyor, kapılar yüzüne kapanabilir, muhafızlar gözünü senden ayırmıyor)' : rep <= -10 ? ' (bazıları sana şüpheyle bakıyor)' : ' (çoğu kişi seni tanımıyor)'
    }.`
  );
  return lines;
}

// ---------------------------------------------------------------------------
// Eylemler

function fold(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]/g, '');
}

/** Oyuncunun yazdığında bulunduğu yerleşimin bir mekânı geçiyor mu? (model yanlışlıkla "yuru" derse) */
export function matchPlace(k: PlayerKnowledge, text: string): LandmarkId | null {
  const sid = k.currentSettlement;
  const cur = getPlace(k);
  if (!sid || !text) return null;
  const t = fold(text);
  for (const l of placesOf(sid)) {
    if (l.id === cur) continue;
    const words = l.name.split(/\s+/).map(fold).filter((w) => w.length >= 4 && !['sehri', 'kasabasi', 'koyu', 'kuzey', 'guney', 'dogu', 'bati'].includes(w));
    if (words.some((w) => t.includes(w.slice(0, Math.max(4, w.length - 2))))) return l.id;
  }
  return null;
}

/** Yerleşim içinde başka bir mekâna yürü. */
export function goToPlace(k: PlayerKnowledge, economy: WorldEconomyState, want: string): InstantResult {
  const sid = k.currentSettlement;
  const cur = getPlace(k);
  if (!sid || !cur) return { minutes: 0, text: 'MEKÂN: Bir yerleşimin içinde değilsin; burada gidilecek bir mekân yok.' };
  const ls = placesOf(sid);
  const w = fold(want);
  const target =
    ls.find((l) => l.id === want) ??
    ls.find((l) => fold(l.name).includes(w) || fold(l.shortLabel).includes(w)) ??
    ls.find((l) => w && fold(l.name).startsWith(w.slice(0, 4)));
  if (!target) {
    return { minutes: 0, text: `MEKÂN: "${want}" diye bir yer yok. Gidilebilecek yerler: ${ls.map((l) => l.name).join(', ')}.` };
  }
  if (target.id === cur) return { minutes: 0, text: `MEKÂN: Zaten ${target.name} içindesin.` };
  place = { sid, id: target.id };
  const destSurface = resolveFootstepSurface({ settlementId: sid, landmarkId: target.id, weather: economy.weather });
  soundEngine.playFootstep('cobble', { volume: 0.42 });
  window.setTimeout(() => soundEngine.playFootstep('cobble', { volume: 0.45 }), 240);
  window.setTimeout(() => soundEngine.playFootstep(destSurface, { volume: 0.48 }), 480);
  const pop = cityOf(sid)?.population ?? 2000;
  const minutes = pop > 8000 ? 15 : pop > 3000 ? 10 : 5;
  const people = peopleHere(economy, sid, target.id);
  const faces = people.map((p) => (k.met.has(p.id) ? p.name : `bir ${p.occupation.toLocaleLowerCase('tr')}`));
  return {
    minutes,
    text: `MEKÂN: ${minutes} dakika yürüyüp ${target.name} içine geldin. ${target.description}${
      faces.length ? ` Burada göze çarpanlar: ${faces.join(', ')}.` : ''
    }`,
  };
}

/**
 * Biriyle konuşma: motor yalnızca kaydı tutar (tanışma, kişinin hafızası, güven);
 * sohbeti ve süresini anlatıcı verir.
 */
export function talkTo(k: PlayerKnowledge, economy: WorldEconomyState, playerName: string, who: string, now: number): string | null {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || !lm || !who) return null;
  const w = fold(who);
  const people = peopleHere(economy, sid, lm);
  const p =
    people.find((x) => x.id === who) ??
    people.find((x) => fold(x.name).includes(w) || w.includes(fold(x.name.split(' ')[0]))) ??
    people.find((x) => fold(x.occupation).includes(w));
  if (!p) return null;
  const first = !k.met.has(p.id);
  meetPerson(k, p.id);
  const n = npcState(economy, p.id);
  if (n) {
    const last = lastTalk.get(p.id) ?? -Infinity;
    if (first) {
      rememberNpc(n, now, `${playerName} adında bir yabancıyla tanıştı.`, 1, false);
      addMemory(p.id, `${playerName} adında bir yabancıyla tanıştı (${cityOf(sid)?.landmarks.find((l) => l.id === lm)?.name ?? cityOf(sid)?.name ?? sid}).`, now, 1, 'olay');
      n.trust = Math.min(100, n.trust + 2);
    } else if (now - last > DAY / 2) {
      rememberNpc(n, now, `${playerName} ile yine konuştu.`, 1, false);
      n.trust = Math.min(100, n.trust + 1);
    }
  }
  lastTalk.set(p.id, now);
  return p.id;
}

/** Bulunulan mekânda adı ya da kimliği verilen kişi */
export function findPersonHere(k: PlayerKnowledge, economy: WorldEconomyState, who: string): PersonHere | null {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || !lm || !who) return null;
  const w = fold(who);
  const people = peopleHere(economy, sid, lm);
  return (
    people.find((x) => x.id === who || `sk_${x.id}` === who) ??
    people.find((x) => fold(x.name).includes(w) || w.includes(fold(x.name.split(' ').slice(-1)[0]))) ??
    people.find((x) => fold(x.occupation).includes(w)) ??
    null
  );
}

/**
 * Davet ya da yakınlaşma için hedef: buradaki bir gezgin aday ya da bir sakin.
 * Sakinin yoldaş kaydı ilk seferde mizacından türetilir; güveni sakinin kendi güvenidir.
 */
export function companionTargetHere(k: PlayerKnowledge, economy: WorldEconomyState, who: string): InviteTarget | null {
  const lm = k.currentSettlement ? getPlace(k) : null;
  const cand = findCompanion(who, candidatesHere(k, lm));
  if (cand) return { companion: cand };
  const p = findPersonHere(k, economy, who);
  if (!p || !k.currentSettlement || !lm) return null;
  const n = npcState(economy, p.id);
  const party = getParty();
  let c = party.companions[`sk_${p.id}`];
  if (!c) {
    const r = RESIDENTS.find((x) => x.id === p.id);
    const married = !!n?.kin.some((x) => x.alive && (x.rel === 'karısı' || x.rel === 'kocası'));
    c = residentCompanion(
      {
        id: p.id,
        name: p.name,
        occupation: p.occupation,
        age: p.age,
        traits: p.traits,
        publicImage: p.publicImage,
        goal: p.goal ?? '',
        settlementId: r?.settlementId ?? getNpcProfile(p.id)?.settlementId ?? k.currentSettlement,
        landmarkId: r?.landmarkId ?? lm,
        kin: p.kin,
        disposition: r?.disposition,
      },
      married
    );
    party.companions[c.id] = c;
  }
  if (n) {
    c.trust = Math.max(c.trust, n.trust);
    c.affection = Math.max(c.affection, Math.round(n.trust * 0.6));
  }
  if (k.met.has(p.id)) meetPerson(k, c.id);
  return { companion: c, npcTrust: n?.trust ?? 0, ruling: p.kind === 'yönetici' };
}

/** Konuşmanın sonunda anlatıcı kişinin oyuncuya bakışının değiştiğini söylerse */
export function shiftTrust(economy: WorldEconomyState, id: string, d: number) {
  const n = npcState(economy, id);
  if (!n) return;
  n.trust = Math.max(-100, Math.min(100, n.trust + Math.max(-15, Math.min(15, d))));
}
