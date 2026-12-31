import type { MergedMapZone } from '../cityPatch';
import type { SettlementId } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import { HEX_WIDTH, KM_PER_PX, hexToCenter } from '../mapGrid';
import { getZoneCenter, isZoneKnown, type PlayerKnowledge } from '../playerKnowledge';
import { getSettlementContent } from '../settlements';
import type { ApproachLocal, ApproachProfile } from '../settlements/types';
import { rollDie } from './dice';
import { directionLabel } from './worldBrief';

/**
 * Yerleşime yaklaşma: oyuncu bir yerleşimin çevresine girdikçe işaretler belirir (anlatıcıya),
 * devriyeler sıklaşır ve yalnız dolaşan yerlilerle karşılaşılır. Veriler yerleşim paketlerinde
 * (settlements/*.ts `approach`); burada yalnızca hesap var.
 */

export interface Approach {
  sid: SettlementId;
  name: string;
  prof: ApproachProfile;
  /** Yerleşimin sınırına (en yakın mazgalına) kuş uçuşu km */
  km: number;
  /** Yakınlık: sınırda 0, merkezde 1 */
  p: number;
  /** Yerleşimin bulunduğu yön */
  dir: string;
  /** Oyuncu bu yerleşimi biliyor mu (bilmiyorsa adı anılmaz) */
  known: boolean;
}

const centers = new Map<string, { x: number; y: number }[]>();
/** Yerleşim alanının sınırına km (alanın en yakın mazgalı) */
function edgeKm(z: MergedMapZone, x: number, y: number): number {
  let cs = centers.get(z.id);
  if (!cs) {
    cs = [...z.hexKeys].map((key) => {
      const [col, row] = key.split(',').map(Number);
      return hexToCenter(col, row);
    });
    centers.set(z.id, cs);
  }
  let best = Infinity;
  for (const c of cs) best = Math.min(best, (c.x - x) ** 2 + (c.y - y) ** 2);
  return Math.max(0, Math.sqrt(best) - HEX_WIDTH / 2) * KM_PER_PX;
}

/** Oyuncunun içinde bulunduğu en güçlü yaklaşma alanı (yerleşimin içindeyken yok) */
export function nearestApproach(k: PlayerKnowledge, zones: MergedMapZone[]): Approach | null {
  if (k.currentSettlement) return null;
  let best: Approach | null = null;
  for (const z of zones) {
    if (!z.city) continue;
    const sid = z.city.id as SettlementId;
    const prof = getSettlementContent(sid)?.approach;
    if (!prof) continue;
    const c = getZoneCenter(z);
    if (Math.hypot(c.x - k.x, c.y - k.y) * KM_PER_PX > prof.radiusKm + 30) continue;
    const km = edgeKm(z, k.x, k.y);
    if (km > prof.radiusKm) continue;
    const p = Math.min(1, Math.max(0, 1 - km / prof.radiusKm));
    if (!best || p > best.p) {
      best = { sid, name: z.name, prof, km, p, dir: directionLabel(c.x - k.x, c.y - k.y), known: k.visitedSettlements.has(sid) || isZoneKnown(k, z) };
    }
  }
  return best;
}

function fill(text: string, a: Approach): string {
  return text.replace(/\{yon\}/g, a.dir);
}

/** Şu an fark edilebilen işaretler, en belirgini (en yakında görüleni) önce */
export function signsFor(a: Approach, max = 3): string[] {
  return a.prof.signs
    .filter((s) => s.maxKm >= a.km)
    .sort((x, y) => x.maxKm - y.maxKm)
    .slice(0, max)
    .map((s) => fill(s.text, a));
}

/** Yürüyüşte yeni fark edilen işaretler (her biri bir kez bildirilir; kayda yazılır) */
export function newSigns(k: PlayerKnowledge, a: Approach): { text: string; stop: boolean }[] {
  const noted = (k.notedSigns ??= new Set<string>());
  const out: { text: string; stop: boolean }[] = [];
  for (const s of [...a.prof.signs].sort((x, y) => y.maxKm - x.maxKm)) {
    const key = `${a.sid}:${s.maxKm}`;
    if (s.maxKm < a.km || noted.has(key)) continue;
    noted.add(key);
    out.push({ text: fill(s.text, a), stop: !!s.stop });
  }
  return out;
}

/** Devriye sıklığı çarpanı */
export function approachPatrolMult(a: Approach | null): number {
  return a ? 1 + a.prof.patrolBoost * a.p : 1;
}

let lastLocalAt = -Infinity;
/** Kayıt için (JSON -Infinity tutamaz: null) */
export function getLastLocalAt(): number | null {
  return Number.isFinite(lastLocalAt) ? lastLocalAt : null;
}
export function setLastLocalAt(v: number | null | undefined) {
  lastLocalAt = v ?? -Infinity;
}

/** Bu adımda yalnız bir yerliyle karşılaşılıyor mu; karşılaşılıyorsa kim */
export function rollLocal(a: Approach | null, minutes: number, stepMin: number): ApproachLocal | null {
  if (!a || !a.prof.locals.length || minutes - lastLocalAt < 3 * 60) return null;
  const night = getGameCalendar(minutes).phase === 'night';
  const pct = a.prof.localsPerHour * a.p * (night ? 0.25 : 1) * (stepMin / 60);
  if (rollDie(1000) > Math.round(pct * 10)) return null;
  // Gece ormanda ot ya da yemiş toplanmaz; yalnızca avcı ve gözcüler dolaşır
  const pool = night ? a.prof.locals.filter((l) => /avci|gozcu|tuzakci/.test(l.id)) : a.prof.locals;
  if (!pool.length) return null;
  lastLocalAt = minutes;
  const total = pool.reduce((s, l) => s + l.weight, 0);
  let r = rollDie(total);
  for (const l of pool) {
    r -= l.weight;
    if (r <= 0) return l;
  }
  return pool[0];
}

/** DURUM satırı: karakterin fark edebildiği yaklaşma işaretleri */
export function describeApproach(k: PlayerKnowledge, zones: MergedMapZone[]): string[] {
  const a = nearestApproach(k, zones);
  if (!a) return [];
  const signs = signsFor(a);
  if (!signs.length) return [];
  const who = a.known ? `${a.name} yakında, ${a.dir} yönünde` : 'kimin işi olduğunu karakter henüz bilmiyor; yerleşimin adını anma';
  return [
    `YAKLAŞMA İŞARETLERİ (karakterin şu an fark edebildikleri; ${who}): ${signs.join(' | ')} Bu çevrede insan eli var: ormanı "bakir, ıssız, iz yok" diye anlatma. Her tur hepsini sayma; yeni ya da en belirgin olanı kısaca işle.`,
  ];
}
