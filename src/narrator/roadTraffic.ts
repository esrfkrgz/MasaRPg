import type { MergedMapZone } from '../cityPatch';
import { GOOD_LIST, type SettlementId, type WorldEconomyState } from '../economySimulation';
import { KM_PER_PX } from '../mapGrid';
import { getZoneCenter, type PlayerKnowledge } from '../playerKnowledge';
import { getSettlementName } from '../settlementPolitics';
import { talkTopics } from './npcTopics';
import { directionLabel } from './worldBrief';

/**
 * Yoldaki kervanlar: simülasyondaki sevkiyatlar iki yerleşim arasında (yaklaşık düz bir hat
 * üzerinde) ilerler. Görüş alanındaysa görülür, değilse yolda izi kalır. Tehlikeli yolda
 * soyulmuş kervanın kalıntısı görülebilir. Sayı ve kaynak adı anlatıcıya gitmez.
 */

function centerOf(zones: MergedMapZone[], sid: string): { x: number; y: number } | null {
  const z = zones.find((zz) => zz.city?.id === sid);
  return z ? getZoneCenter(z) : null;
}

/** p noktasının a→b doğrusuna izdüşümü: t (0..1) ve uzaklık (px) */
function project(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): { t: number; d: number } {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const L2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L2));
  return { t, d: Math.hypot(a.x + vx * t - p.x, a.y + vy * t - p.y) };
}

function cargoWords(cargo: Partial<Record<string, number>>): string {
  const top = Object.entries(cargo)
    .filter(([, v]) => (v ?? 0) > 0)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .slice(0, 2)
    .map(([id]) => GOOD_LIST.find((g) => g.id === id)?.label.toLocaleLowerCase('tr'))
    .filter(Boolean);
  return top.length ? top.join(' ve ') : 'örtülü yükler';
}

export function describeRoadTraffic(k: PlayerKnowledge, economy: WorldEconomyState, zones: MergedMapZone[], minutes: number, sightPx: number, onRoad: boolean): string[] {
  if (k.currentSettlement) return [];
  const seen: string[] = [];
  let tracks = false;
  for (const sh of economy.activeShipments ?? []) {
    if (sh.from === 'dis-kita' || sh.to === 'dis-kita') continue;
    const a = centerOf(zones, sh.from);
    const b = centerOf(zones, sh.to);
    if (!a || !b) continue;
    const span = Math.max(1, sh.arriveMinutes - sh.departMinutes);
    const prog = (minutes - sh.departMinutes) / span;
    if (prog < 0 || prog > 1) continue;
    const pos = { x: a.x + (b.x - a.x) * prog, y: a.y + (b.y - a.y) * prog };
    const d = Math.hypot(pos.x - k.x, pos.y - k.y);
    if (d <= sightPx) {
      const dir = directionLabel(pos.x - k.x, pos.y - k.y);
      const goingTo = directionLabel(b.x - pos.x, b.y - pos.y);
      const news = talkTopics(economy, { sid: sh.from as SettlementId, occupation: 'kervancı tüccar', minutes, road: true }).slice(0, 2);
      seen.push(
        `${sh.transportLabel.toLocaleLowerCase('tr')} (${dir}, ~${(d * KM_PER_PX).toFixed(1).replace('.', ',')} km; ${goingTo} yönüne gidiyor, ${cargoWords(sh.cargo)} taşıyor${sh.reason ? `; ${sh.reason.toLocaleLowerCase('tr')}` : ''}). ${getSettlementName(sh.from as SettlementId)} tarafından geliyorlar${news.length ? `; kervancıların ağzındaki haberler: ${news.join(' | ')}` : ''}`
      );
      continue;
    }
    // Görüş dışında: kervan buradan son birkaç saatte geçtiyse yolda izi kalır
    if (onRoad && !tracks) {
      const pr = project({ x: k.x, y: k.y }, a, b);
      if (pr.d * KM_PER_PX <= 1.2 && pr.t < prog && (prog - pr.t) * span <= 6 * 60) tracks = true;
    }
  }
  const out: string[] = [];
  if (seen.length) out.push(`YOLDA GÖRÜLEN KERVANLAR (yanlarına gidip konuşulabilir, birlikte yürünebilir): ${seen.slice(0, 2).join(' || ')}.`);
  if (tracks) out.push('YOLDA İZ: toprakta taze tekerlek izleri ve at gübresi var; birkaç saat önce buradan yüklü bir kervan geçmiş.');

  // Tehlikeli yol: soyulmuş kervanın kalıntısı (yolun üzerindeysen)
  if (onRoad) {
    for (const [rid, rd] of Object.entries(economy.routeDanger ?? {})) {
      if (!rd?.isDangerous || rd.dangerUntilMinutes <= minutes) continue;
      const [h1, h2] = rid.split('-');
      const a = centerOf(zones, h1);
      const b = centerOf(zones, h2);
      if (!a || !b) continue;
      if (project({ x: k.x, y: k.y }, a, b).d * KM_PER_PX > 1.2) continue;
      out.push('YOL KENARINDA: devrilmiş bir araba, yarılmış çuvallar, kırık oklar ve kurumuş kan; burada yakın zamanda bir kervan basılmış. Yol tekin değil.');
      break;
    }
  }
  return out;
}
