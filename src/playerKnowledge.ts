import type { SettlementId, WorldEconomyState, WorldEvent, WorldEventKind } from './economySimulation';
import type { MergedMapZone } from './cityPatch';
import { isPointInsideMergedZone } from './cityPatch';
import { findOverlandHexPath, samplePolylineAt, type Waypoint } from './hexPathfinding';
import { GRID_COLS, GRID_ROWS, HEX_WIDTH, hexKey, hexToCenter, parseHexKey, pixelToHex } from './mapGrid';
import { getGameCalendar } from './gameTime';
import { getSettlementRumors, type RumorTopic } from './rumorNetwork';

/**
 * Oyuncu bilgisi katmanı.
 *
 * Oyuncu (henüz yalnızca haritada bir "sakin" figürü) dünyayı ancak gördüğü, gezdiği,
 * duyduğu ya da öğrendiği kadarıyla bilir. Bilgi kaynakları ayrı tutulur:
 *  - explored: yürürken gözüyle gördüğü arazi (hex)
 *  - charted:  bir haritadan öğrendiği arazi; arazinin sisini kaldırır ama kampları,
 *              canlı şeyleri ya da kişileri göstermez
 *  - visitedSettlements: içine girdiği yerleşimler
 *  - met: tanıştığı kişiler (portre ve ad ancak o zaman görünür)
 *  - knownCamps: kendi gözüyle gördüğü ya da söylentisini duyduğu goblin kampları
 *  - journal: tanık olduğu olaylar ve duyduğu söylentiler (kendi günlüğü)
 *
 * Simülasyon bu katmanı bilmez; yalnızca arayüz ne göstereceğine buradan karar verir.
 * "Her şeyi göster" (izleyici modu) açıkken bu katman yok sayılır.
 */

/** Açık arazide görüş yarıçapı (piksel). Bir hex komşusu ~38 px ≈ 2,6 km. */
export const SIGHT_PX = HEX_WIDTH * 2.6;
/** Yürüyüş hızı (km/sa), arazi zorluğu `effectiveCostKm` ile hesaba katılır. */
const WALK_KMH = 4.5;
const JOURNAL_MAX = 120;

/**
 * Başlangıç noktası: Yeşilkoru'nun kuzeyindeki sık orman (hex 52,16).
 * Yeşilkoru'ya yürüyerek ~5,3 saat (arazi zorluğuyla).
 */
export const START_HEX = { col: 52, row: 16 };

export interface PlayerTravel {
  waypoints: Waypoint[];
  costKm: number;
  distanceKm: number;
  /** 0..1 */
  progress: number;
  destLabel: string;
  /** Varınca açılacak yerleşim ekranı */
  openOnArrival?: string;
}

export interface PlayerKnowledge {
  x: number;
  y: number;
  travel: PlayerTravel | null;
  currentZoneId: string | null;
  currentSettlement: SettlementId | null;
  explored: Set<string>;
  charted: Set<string>;
  visitedSettlements: Set<string>;
  met: Set<string>;
  knownCamps: Set<number>;
  heardRumors: Set<number>;
  journal: WorldEvent[];
  journalSeq: number;
  lastEventIdSeen: number;
  lastMinutes: number;
  /** Bir değişiklikte artar; arayüz ve sis tuvali buna bakar. */
  version: number;
  /** Yalnızca arazi (sis) değişince artar. */
  terrainVersion: number;
  /** Varışta açılması istenen şehir (App okur ve temizler). */
  arrivedOpenCity: string | null;
  /**
   * Yürüyüşü yarıda kesen bir şey oldu (kamp görüldü, yerleşime girildi, varıldı).
   * App okur, zamanı durdurur ve anlatıcıya not düşer.
   */
  interrupt: string | null;
}

function zoneCenter(zone: MergedMapZone): { x: number; y: number } {
  if (zone.labelAnchor) return zone.labelAnchor;
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const k of zone.hexKeys) {
    const { col, row } = parseHexKey(k);
    const c = hexToCenter(col, row);
    sx += c.x;
    sy += c.y;
    n++;
  }
  return n ? { x: sx / n, y: sy / n } : { x: 0, y: 0 };
}

export function getZoneCenter(zone: MergedMapZone) {
  return zoneCenter(zone);
}

export function createPlayerKnowledge(
  zones: MergedMapZone[],
  economy: WorldEconomyState,
  start: string | { col: number; row: number } = START_HEX
): PlayerKnowledge {
  const c =
    typeof start === 'string'
      ? zoneCenter(zones.find((z) => z.id === start) ?? zones[0])
      : hexToCenter(start.col, start.row);
  const k: PlayerKnowledge = {
    x: c.x,
    y: c.y,
    travel: null,
    currentZoneId: null,
    currentSettlement: null,
    explored: new Set(),
    charted: new Set(),
    visitedSettlements: new Set(),
    met: new Set(),
    knownCamps: new Set(),
    heardRumors: new Set(),
    journal: [],
    journalSeq: 1,
    lastEventIdSeen: economy.events[0]?.id ?? 0,
    lastMinutes: economy.lastSimMinutes,
    version: 1,
    terrainVersion: 1,
    arrivedOpenCity: null,
    interrupt: null,
  };
  // Başka bir diyardan gelen yabancı: hiçbir yeri bilmeden ormanda uyanır
  if (typeof start !== 'string') {
    addJournal(k, {
      kind: 'civic',
      atMinutes: economy.lastSimMinutes,
      title: 'Ormanda uyandın',
      detail: 'Sık ağaçların arasında, üzerinde yalnızca bir pantolon ve gömlekle gözlerini açtın. Nerede olduğunu bilmiyorsun.',
    });
  }
  updatePresence(k, zones, economy);
  revealAround(k);
  return k;
}

function revealAround(k: PlayerKnowledge): boolean {
  const center = pixelToHex(k.x, k.y);
  if (!center) return false;
  const span = Math.ceil(SIGHT_PX / HEX_WIDTH) + 1;
  let changed = false;
  for (let row = Math.max(0, center.row - span - 1); row <= Math.min(GRID_ROWS - 1, center.row + span + 1); row++) {
    for (let col = Math.max(0, center.col - span - 1); col <= Math.min(GRID_COLS - 1, center.col + span + 1); col++) {
      const p = hexToCenter(col, row);
      if (Math.hypot(p.x - k.x, p.y - k.y) > SIGHT_PX) continue;
      const key = hexKey(col, row);
      if (!k.explored.has(key)) {
        k.explored.add(key);
        changed = true;
      }
    }
  }
  if (changed) k.terrainVersion++;
  return changed;
}

function updatePresence(k: PlayerKnowledge, zones: MergedMapZone[], economy: WorldEconomyState): boolean {
  let zone: MergedMapZone | null = null;
  for (const z of zones) {
    if (isPointInsideMergedZone(z, k.x, k.y)) {
      // Şehir, aynı noktadaki yol bölgesinden önce gelir.
      if (!zone || (z.city && !zone.city)) zone = z;
    }
  }
  const zoneId = zone?.id ?? null;
  const settlement = (zone?.city?.id as SettlementId | undefined) ?? null;
  if (zoneId === k.currentZoneId && settlement === k.currentSettlement) return false;
  k.currentZoneId = zoneId;
  k.currentSettlement = settlement;
  if (zone) {
    // Bir bölgeye girince o bölgenin tamamı görülmüş sayılır (şehir, köy, yol).
    let grew = false;
    for (const key of zone.hexKeys) {
      if (!k.explored.has(key)) {
        k.explored.add(key);
        grew = true;
      }
    }
    if (grew) k.terrainVersion++;
  }
  if (settlement && !k.visitedSettlements.has(settlement)) {
    k.visitedSettlements.add(settlement);
    addJournal(k, {
      kind: 'civic',
      atMinutes: economy.lastSimMinutes,
      title: `${zone?.name ?? settlement} yerleşimine girdin`,
      detail: 'Sokakları, mekânları ve halkın konuştuklarını artık kendi gözünle görebilirsin.',
      settlementId: settlement,
    });
  }
  return true;
}

function addJournal(k: PlayerKnowledge, ev: Omit<WorldEvent, 'id' | 'timestampLabel'> & { timestampLabel?: string }) {
  const cal = getGameCalendar(ev.atMinutes);
  k.journal.unshift({
    id: k.journalSeq++,
    timestampLabel: ev.timestampLabel ?? `${cal.year}. Yıl · ${cal.day}. Gün · ${cal.formattedTime}`,
    ...ev,
  } as WorldEvent);
  if (k.journal.length > JOURNAL_MAX) k.journal.length = JOURNAL_MAX;
}

const RUMOR_KIND: Partial<Record<RumorTopic, WorldEventKind>> = {
  goblin_raid: 'raid',
  goblin_raid_threat: 'goblin_activity',
  hobgoblin: 'goblin_leader',
  livestock_theft: 'goblin_activity',
  infiltration: 'goblin_activity',
  camp_sighted: 'goblin_activity',
  camp_split: 'goblin_fission',
  camp_cleared: 'quest',
  predator: 'predator_descent',
  legend_wolf: 'predator_descent',
  bear_raid: 'predator_descent',
  white_stag: 'wildlife_boom',
  plague: 'crisis',
  fire: 'crisis',
  riot: 'crisis',
  crime_wave: 'crisis',
  refugees: 'crisis',
  price: 'market',
  black_market: 'market',
  drought: 'wildlife_famine',
  wildfire: 'wildlife_famine',
  fish: 'wildlife_famine',
  adventurer_death: 'quest',
  party_feat: 'quest',
  party_split: 'quest',
};

/** Her karede çağrılır. Bir şey değiştiyse true döner. */
export function stepPlayerKnowledge(
  k: PlayerKnowledge,
  economy: WorldEconomyState,
  nowMinutes: number,
  zones: MergedMapZone[],
  settlementNames: Record<string, string>
): boolean {
  let changed = false;
  const dt = Math.max(0, Math.min(6 * 60, nowMinutes - k.lastMinutes));
  k.lastMinutes = nowMinutes;

  // 1. Yürüyüş
  if (k.travel && dt > 0) {
    const t = k.travel;
    const kmPerMin = WALK_KMH / 60;
    t.progress = Math.min(1, t.progress + (dt * kmPerMin) / Math.max(0.2, t.costKm));
    const p = samplePolylineAt(t.waypoints, k.x, k.y, k.x, k.y, t.progress);
    k.x = p.x;
    k.y = p.y;
    changed = true;
    if (t.progress >= 1) {
      if (t.openOnArrival) k.arrivedOpenCity = t.openOnArrival;
      k.travel = null;
      k.interrupt = `${t.destLabel} yönündeki yürüyüşün bitti.`;
    }
  }
  if (changed) {
    revealAround(k);
    const before = k.currentSettlement;
    updatePresence(k, zones, economy);
    if (k.travel && k.currentSettlement && k.currentSettlement !== before && k.travel.openOnArrival !== k.currentSettlement) {
      k.interrupt = `Yürürken ${settlementNames[k.currentSettlement] ?? k.currentSettlement} yerleşimine girdin ve durdun.`;
    }
  }

  // 2. Görüş alanındaki kamplar
  for (const camp of economy.goblinCamps) {
    if (k.knownCamps.has(camp.id)) continue;
    if (Math.hypot(camp.x - k.x, camp.y - k.y) <= SIGHT_PX) {
      k.knownCamps.add(camp.id);
      addJournal(k, {
        kind: 'goblin_activity',
        atMinutes: nowMinutes,
        title: `Bir goblin kampı gördün: ${camp.name}`,
        detail: `${camp.regionLabel} civarında duman ve çalı çitler. Yeri haritana işlendi.`,
      });
      k.interrupt = `Bir goblin kampı gördün: ${camp.name} (${camp.regionLabel}).`;
      changed = true;
    }
  }

  // 3. Bulunduğun yerleşimde olan olaylar (kendi gözünle)
  const evs = economy.events;
  if (evs.length && evs[0].id > k.lastEventIdSeen) {
    const fresh: WorldEvent[] = [];
    for (const ev of evs) {
      if (ev.id <= k.lastEventIdSeen) break;
      fresh.push(ev);
    }
    k.lastEventIdSeen = evs[0].id;
    for (const ev of fresh.reverse()) {
      const here = !!k.currentSettlement && ev.settlementId === k.currentSettlement;
      if (here || ev.kind === 'season_change') {
        k.journal.unshift({ ...ev, id: k.journalSeq++ });
        changed = true;
      }
    }
    if (k.journal.length > JOURNAL_MAX) k.journal.length = JOURNAL_MAX;
  }

  // 4. Bulunduğun yerleşimde konuşulan söylentiler
  const sid = k.currentSettlement;
  if (sid && economy.rumors?.length) {
    let views: ReturnType<typeof getSettlementRumors> | null = null;
    for (const r of economy.rumors) {
      if (k.heardRumors.has(r.id)) continue;
      const h = r.heard[sid];
      if (!h || h.at > nowMinutes || r.expiresAt <= nowMinutes) continue;
      views ??= getSettlementRumors(economy, sid, nowMinutes, 60);
      const v = views.find((x) => x.id === r.id);
      if (!v) continue;
      k.heardRumors.add(r.id);
      addJournal(k, {
        kind: RUMOR_KIND[r.topic] ?? 'civic',
        atMinutes: nowMinutes,
        title: `${settlementNames[sid] ?? sid} söylentisi · ${v.reliability}`,
        detail: `“${v.text}”`,
        settlementId: sid,
      });
      const m = r.subjectId?.match(/^camp:(\d+)$/);
      if (m) {
        const campId = Number(m[1]);
        if (economy.goblinCamps.some((c) => c.id === campId)) k.knownCamps.add(campId);
      }
      changed = true;
    }
  }

  if (changed) k.version++;
  return changed;
}

/** Haritada bir noktaya yürümeye başla. */
export function startTravel(
  k: PlayerKnowledge,
  toX: number,
  toY: number,
  destLabel: string,
  openOnArrival?: string
): PlayerTravel | null {
  if (Math.hypot(toX - k.x, toY - k.y) < 4) return null;
  const path = findOverlandHexPath(k.x, k.y, toX, toY);
  if (!path.waypoints.length) return null;
  const wps = [{ x: k.x, y: k.y }, ...path.waypoints.slice(1)];
  k.travel = {
    waypoints: wps,
    costKm: path.effectiveCostKm,
    distanceKm: path.distanceKm,
    progress: 0,
    destLabel,
    openOnArrival,
  };
  k.version++;
  return k.travel;
}

/**
 * Oyuncuyu bir noktaya taşı (anlatıcının yürüyüşü adım adım buradan ilerler).
 * Görüş açılır, bulunulan bölge güncellenir. Yeni bir yerleşime girildiyse adını döndürür.
 */
export function movePlayerTo(
  k: PlayerKnowledge,
  x: number,
  y: number,
  zones: MergedMapZone[],
  economy: WorldEconomyState
): { enteredSettlement: SettlementId | null } {
  k.x = x;
  k.y = y;
  revealAround(k);
  const before = k.currentSettlement;
  updatePresence(k, zones, economy);
  k.version++;
  return { enteredSettlement: k.currentSettlement && k.currentSettlement !== before ? k.currentSettlement : null };
}

export function stopTravel(k: PlayerKnowledge) {
  if (!k.travel) return;
  k.travel = null;
  k.version++;
}

/** Kalan yürüyüş süresi (oyun dakikası) */
export function travelMinutesLeft(t: PlayerTravel): number {
  return ((1 - t.progress) * t.costKm) / (WALK_KMH / 60);
}

/** Bir bölge haritası edinmek: arazinin sisi kalkar, kamplar ve canlılar gizli kalır. */
export function applyRegionMap(k: PlayerKnowledge, zones: MergedMapZone[], economy: WorldEconomyState) {
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) k.charted.add(hexKey(col, row));
  }
  for (const z of zones) for (const key of z.hexKeys) k.charted.add(key);
  addJournal(k, {
    kind: 'civic',
    atMinutes: economy.lastSimMinutes,
    title: 'Bölge haritası edindin',
    detail: 'Yollar, yerleşimler ve arazi artık haritanda. Kamplar ve gizli yerler haritada yok; onları ancak görerek ya da duyarak öğrenebilirsin.',
  });
  k.terrainVersion++;
  k.version++;
}

export function meetPerson(k: PlayerKnowledge, id: string) {
  if (k.met.has(id)) return;
  k.met.add(id);
  k.version++;
}

export function isHexKnown(k: PlayerKnowledge, key: string): boolean {
  return k.explored.has(key) || k.charted.has(key);
}

export function isZoneKnown(k: PlayerKnowledge, zone: MergedMapZone): boolean {
  if (zone.city && k.visitedSettlements.has(zone.city.id)) return true;
  for (const key of zone.hexKeys) if (k.explored.has(key) || k.charted.has(key)) return true;
  return false;
}

export function isPointKnown(k: PlayerKnowledge, x: number, y: number): boolean {
  const h = pixelToHex(x, y);
  return !!h && isHexKnown(k, hexKey(h.col, h.row));
}

export function isInSight(k: PlayerKnowledge, x: number, y: number, pad = 0): boolean {
  return Math.hypot(x - k.x, y - k.y) <= SIGHT_PX + pad;
}
