import { getMergedCityZone, isPointInsideMergedZone } from '../cityPatch';
import type { WorldEconomyState } from '../economySimulation';
import { findOverlandHexPath } from '../hexPathfinding';
import { KM_PER_PX } from '../mapGrid';
import { getZoneCenter, isZoneKnown, type PlayerKnowledge } from '../playerKnowledge';
import { WALLED_CITIES } from '../worldData';
import { foldText } from './items';
import { directionLabel } from './worldBrief';

/**
 * Uzak hedefler: yerleşimlerin merkezi, sınırı ve aralarındaki yol uzunluğu.
 * "X'e git" (yolculuk), ulak işlerinin süresi ve "dışarıda" yapılan işlerin yön tarifi buradan.
 */

const WALK_KMH = 4.5;
/** Bir günde yürünebilen saat (dinlenme, uyku ve molalar dışında) */
const WALK_HOURS_PER_DAY = 8;

function zoneOf(sid: string) {
  const city = WALLED_CITIES.find((c) => c.id === sid);
  return city ? getMergedCityZone(city) : null;
}

export function settlementCenter(sid: string): { x: number; y: number } | null {
  const z = zoneOf(sid);
  return z ? getZoneCenter(z) : null;
}

const routeCache = new Map<string, number>();

/** İki yerleşim arasındaki yürüyüş yolu (km, yol bulma ile) */
export function routeKm(a: string, b: string): number {
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  const hit = routeCache.get(key);
  if (hit != null) return hit;
  const ca = settlementCenter(a);
  const cb = settlementCenter(b);
  if (!ca || !cb) return 0;
  const p = findOverlandHexPath(ca.x, ca.y, cb.x, cb.y);
  const km = Math.max(p.distanceKm, Math.hypot(cb.x - ca.x, cb.y - ca.y) * KM_PER_PX);
  routeCache.set(key, km);
  return km;
}

/** Yürüyerek kaç gün sürer (günde ~8 saat yürüyüş) */
export function walkDays(km: number): number {
  return km / (WALK_KMH * WALK_HOURS_PER_DAY);
}

/** Yerleşimin dışına çıkmak için en yakın nokta (sınırın 300 m ötesi) */
export function nearestOutside(sid: string, fromX: number, fromY: number): { x: number; y: number; km: number; dir: string } | null {
  const z = zoneOf(sid);
  if (!z) return null;
  let best: { x: number; y: number; km: number; dir: string } | null = null;
  for (let a = 0; a < 16; a++) {
    const dx = Math.cos((a * Math.PI) / 8);
    const dy = Math.sin((a * Math.PI) / 8);
    for (let km = 0.25; km <= 30; km += 0.25) {
      const x = fromX + (dx * km) / KM_PER_PX;
      const y = fromY + (dy * km) / KM_PER_PX;
      if (!isPointInsideMergedZone(z, x, y)) {
        const out = km + 0.3;
        if (!best || out < best.km) best = { x: fromX + (dx * out) / KM_PER_PX, y: fromY + (dy * out) / KM_PER_PX, km: out, dir: directionLabel(dx, dy) };
        break;
      }
      if (best && km >= best.km) break;
    }
  }
  return best;
}

export interface Destination {
  label: string;
  x: number;
  y: number;
  sid?: string;
}

/** Oyuncunun ya da anlatıcının yazdığı hedefi bilinen bir yere eşle */
export function resolveDestination(text: string, k: PlayerKnowledge, economy: WorldEconomyState, extra: Destination[] = []): Destination | null {
  const f = foldText(text).replace(/['’]?(e|a|ye|ya|ne|na)$/, '');
  if (!f) return null;
  // Yerleşimin dışı / arazi
  if (/disar|arazi|sinir|kir|kent disi|yerlesim disi|sehir disi/.test(f) && k.currentSettlement) {
    const o = nearestOutside(k.currentSettlement, k.x, k.y);
    if (o) return { label: 'yerleşimin dışı', x: o.x, y: o.y };
  }
  // Bilinen yerleşimler
  for (const city of WALLED_CITIES) {
    const name = foldText(city.name);
    if (!(f.includes(name) || name.includes(f) || (f.length >= 4 && name.startsWith(f.slice(0, 4))))) continue;
    const z = zoneOf(city.id);
    if (!z || !(k.visitedSettlements.has(city.id) || isZoneKnown(k, z))) continue;
    const c = settlementCenter(city.id);
    if (c) return { label: city.name, x: c.x, y: c.y, sid: city.id };
  }
  // Bilinen goblin kampları
  for (const camp of economy.goblinCamps) {
    if (!k.knownCamps.has(camp.id)) continue;
    const n = foldText(camp.name);
    if (f.includes(n) || n.includes(f)) return { label: camp.name, x: camp.x, y: camp.y };
  }
  for (const d of extra) {
    const n = foldText(d.label);
    if (f.includes(n) || n.includes(f)) return d;
  }
  return null;
}
