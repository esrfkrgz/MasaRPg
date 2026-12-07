import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { getLeaderFamily } from '../leaderFamilies';
import { getNotablesAt } from '../notables';
import { getNpcProfile, getOpenQuests, moodLabel, rememberNpc, type NpcState } from '../npcLife';
import { isAway } from '../npcPresence';
import { meetPerson, type PlayerKnowledge } from '../playerKnowledge';
import { getResidentsAt } from '../residents';
import { getSettlementRumors } from '../rumorNetwork';
import { getSettlementName, getVisitors } from '../settlementPolitics';
import { WALLED_CITIES, type CityLandmark, type LandmarkId } from '../worldData';
import type { InstantResult } from './actions';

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
    return !!t && t.to !== sid;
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

  const people = peopleHere(economy, sid, lm);
  if (people.length === 0) {
    lines.push('BURADAKİ KİŞİLER: adı bilinen kimse yok; yalnızca gelip geçen halk.');
  } else {
    lines.push('BURADAKİ KİŞİLER (konuşmak için "konus" eylemi, "kisi" alanına kimliği yaz):');
    for (const p of people) {
      const n = npcState(economy, p.id);
      const known = k.met.has(p.id);
      const parts: string[] = [];
      parts.push(
        known
          ? `${p.name}`
          : `adını bilmiyorsun (gerçek adı ${p.name}; kendini tanıtırsa söyleyebilir, tanıtmadan bu adı kullanma)`
      );
      parts.push(`${p.occupation}, ${p.age} yaş${p.kin ? `, ${p.kin}` : ''}`);
      parts.push(`görünüşü ve ünü: ${p.publicImage}`);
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
            n.trust >= q.minTrust
              ? `derdi: ${q.title}: ${q.text} (ödül ${q.rewardGold} altın${q.rewardNote ? `, ${q.rewardNote}` : ''})`
              : `bir derdi var ama sana henüz açmaz`
          );
        }
        if (!quests.length && n.concerns.length) parts.push('bir şeye canı sıkkın, ama yabancıya hemen açmaz');
        const pub = n.memory.filter((m) => m.public).slice(0, 2);
        for (const m of pub) parts.push(`herkesin bildiği: ${m.text}`);
      }
      if (p.goal) parts.push(`istediği (rol için, oyuncuya doğrudan söyleme): ${p.goal}`);
      if (p.offers?.length) parts.push(`sunabilecekleri: ${p.offers.join(', ')}`);
      lines.push(`- [${p.id}] ${parts.join('; ')}.`);
    }
  }

  const rumors = getSettlementRumors(economy, sid, now, 4);
  if (rumors.length) {
    lines.push('ŞEHİRDE KONUŞULANLAR (kişiler bunları anlatabilir; sayılar abartılı olabilir):');
    for (const r of rumors) lines.push(`- ${r.text} (${r.reliability.toLocaleLowerCase('tr')})`);
  }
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
      n.trust = Math.min(100, n.trust + 2);
    } else if (now - last > DAY / 2) {
      rememberNpc(n, now, `${playerName} ile yine konuştu.`, 1, false);
      n.trust = Math.min(100, n.trust + 1);
    }
  }
  lastTalk.set(p.id, now);
  return p.id;
}

/** Konuşmanın sonunda anlatıcı kişinin oyuncuya bakışının değiştiğini söylerse */
export function shiftTrust(economy: WorldEconomyState, id: string, d: number) {
  const n = npcState(economy, id);
  if (!n) return;
  n.trust = Math.max(-100, Math.min(100, n.trust + Math.max(-15, Math.min(15, d))));
}
