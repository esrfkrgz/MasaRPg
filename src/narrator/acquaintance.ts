import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { getSettlementContent } from '../settlements';
import { getSettlementName } from '../settlementPolitics';
import type { SettlementScale } from '../settlements/types';
import { rollDie } from './dice';

/**
 * Tanışıklık: aynı yerleşimden iki kişi birbirini şahsen tanıyabilir de tanımayabilir de.
 * Olasılık yerleşimin büyüklüğüne ve ortak işe bağlıdır; bir çift için sonuç hep aynıdır
 * (kimliklerden hesaplanır, kayda yazılmaz). Tanışmayanlar da hemşehri olduklarını
 * kıyafetten, konuşmadan ve görevden anlar.
 */

/** Hemşehrilerin şahsen tanışma olasılığı (%) */
const KNOW_PCT: Record<SettlementScale, number> = { köy: 90, kasaba: 60, şehir: 30 };
/** Devriyeyle benzer işte olanlar (gözcü, avcı, muhafız) birbirini daha çok görür */
const DUTY = /gözcü|avcı|muhafız|korucu|izci|asker|tuzakçı|nöbet/i;
/** Yerleşik olmayan gezgin türleri: en yakın yerleşim onların yurdu sayılmaz */
const ROOTED = new Set(['avci', 'sifaci', 'oduncu']);

interface Person {
  id: string;
  occupation: string;
  race: string;
  archetype?: string;
  residentId?: string;
  home: { sid: SettlementId };
}

function hashPct(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) % 100;
}

/** Kişinin gerçekten yaşadığı yerleşim (gelip geçen yolcularda yok) */
export function hometownOf(c: Person): SettlementId | null {
  if (c.residentId) return c.home.sid;
  if (!c.archetype) return null;
  const pkg = getSettlementContent(c.home.sid);
  if (!pkg) return null;
  if (pkg.approach?.locals.some((l) => l.id === c.archetype)) return c.home.sid;
  const sameRace = pkg.race.split('-')[0] === c.race.split('-')[0];
  return sameRace && ROOTED.has(c.archetype) ? c.home.sid : null;
}

function patrolKnowPct(sid: SettlementId, occupation: string): number {
  const base = KNOW_PCT[getSettlementContent(sid)?.scale ?? 'şehir'];
  return Math.min(95, base + (DUTY.test(occupation) ? 35 : 0));
}

/** Bu kişi kendi yerleşiminin devriyesindekilerden birini şahsen tanıyor mu */
export function knowsPatrol(c: Person, sid: SettlementId): boolean {
  return hashPct(`${sid}|devriye|${c.id}|${c.occupation}`) < patrolKnowPct(sid, c.occupation);
}

/** Aynı yerleşimden iki kişi şahsen tanışıyor mu */
export function knowEachOther(a: Person, b: Person): boolean {
  const sid = hometownOf(a);
  if (!sid || sid !== hometownOf(b)) return false;
  const [x, y] = [a.residentId ?? a.id, b.residentId ?? b.id].sort();
  const both = DUTY.test(a.occupation) && DUTY.test(b.occupation);
  return hashPct(`${sid}|${x}|${y}`) < Math.min(95, KNOW_PCT[getSettlementContent(sid)?.scale ?? 'şehir'] + (both ? 35 : 0));
}

/** Oyuncuyu şu an yanında götüren korucuların yerleşimi (gözaltında yolda ya da sınırdan çıkarılırken) */
export function escortSid(e: WorldEconomyState): SettlementId | null {
  const c = e.custody;
  return c && (c.stage === 'escort' || c.stage === 'kov') ? c.sid : null;
}

/** Korucularla yürürken yanlarından geçen bir yerli: yürüyüş durmaz, oyuncuya soru sorulmaz */
export function passingLocalNote(patrol: SettlementId, home: SettlementId, l: { occupation: string }): string {
  const head = `Yolda ${l.occupation} yanınızdan geçti`;
  if (patrol !== home) return `${head}; korucuları görünce kenara çekilip yol verdi, kimse durmadı.`;
  return rollDie(100) <= patrolKnowPct(home, l.occupation)
    ? `${head}; korucuların birini tanıyordu, adıyla selamlaşıp seni ona sordu, kısa bir cevap alıp yoluna gitti.`
    : `${head}; korucuları şahsen tanımıyordu ama kıyafetlerinden bildi, başıyla selam verip seni süzdü ve yoluna gitti.`;
}

/** Anlatıcıya: kişinin yanındaki devriyeyle ilişkisi */
export function patrolRelation(c: Person, sid: SettlementId, group: string): string {
  if (hometownOf(c) !== sid) return `aynı yerleşimden değiller; ${group} görevde, bunu görür`;
  const name = getSettlementName(sid);
  return knowsPatrol(c, sid)
    ? `ikisi de ${name} halkından ve şahsen tanışıyorlar; adıyla selamlaşırlar`
    : `ikisi de ${name} halkından ama şahsen tanışmıyorlar; kıyafetten ve konuşmadan hemşehri olduklarını bilirler, düşman ya da yabancı muamelesi yapmazlar`;
}
