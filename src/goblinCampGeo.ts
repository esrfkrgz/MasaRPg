import {
  GRID_COLS,
  GRID_ROWS,
  KM_PER_PX,
  getHexNeighbors,
  hexDistanceKm,
  hexKey,
  hexToCenter,
} from './mapGrid';
import { NAMED_REGIONS, WALLED_CITIES } from './worldData';
import { getAtlasHexSample } from './worldTerrainAtlas';

export type CivilizedHubId =
  | 'altinova'
  | 'yesilkoru'
  | 'camliyuva'
  | 'basakbuku'
  | 'sogutcay';

export interface GoblinCampCandidate {
  col: number;
  row: number;
  key: string;
  x: number;
  y: number;
  terrain: 'forest' | 'mountain' | 'plains';
  regionLabel: string;
  nearestCityId: CivilizedHubId;
  nearestCityDistKm: number;
  lairDistKm: number;
  roadDistKm: number;
  score: number;
}

const GOBLIN_INI_CENTER = { col: 23, row: 12 };

const CIVILIZED_CENTERS: { id: CivilizedHubId; name: string; col: number; row: number }[] = [
  { id: 'altinova', name: 'Altınova', col: 7, row: 24 },
  { id: 'yesilkoru', name: 'Yeşilkoru', col: 51, row: 20 },
  { id: 'camliyuva', name: 'Çamlıyuva', col: 12, row: 40 },
  { id: 'basakbuku', name: 'Başakbükü', col: 7, row: 6 },
  { id: 'sogutcay', name: 'Söğütçay', col: 3, row: 13 },
];

function describeCampRegion(
  col: number,
  row: number,
  terrain: 'forest' | 'mountain' | 'plains'
): string {
  if (row <= 10 && col >= 34) {
    return terrain === 'mountain' ? 'Kuzeydoğu Sıradağ Eteği' : 'Kuzey Kıyı Korusu';
  }
  if (row >= 12 && row <= 23 && col >= 33 && col <= 47) {
    return terrain === 'mountain' ? 'Doğu Geçidi Kayalıkları' : 'Zümrüt Vadi Ormanı';
  }
  if (row >= 17 && row <= 26 && col >= 13 && col <= 29) {
    return terrain === 'mountain' ? 'Orta Sırt Geçidi' : 'Orta Vadi Ormanı';
  }
  if (row >= 27 && row <= 36 && col >= 16 && col <= 34) {
    return terrain === 'mountain' ? 'Göl Batısı Tepeleri' : 'İç Göl Batı Ormanı';
  }
  if (row >= 34 && col >= 18) {
    return terrain === 'mountain' ? 'Güney Karlı Etekler' : 'Güney Çam Ormanı';
  }
  if (col < 18 && row >= 22) {
    return terrain === 'mountain' ? 'Batı Kayalıkları' : 'Batı Sınır Ormanı';
  }
  return terrain === 'mountain'
    ? 'Yaban Dağ Eteği'
    : terrain === 'forest'
      ? 'Yaban Ormanlık'
      : 'Yaban Kıraç';
}

let cachedCandidates: GoblinCampCandidate[] | null = null;

/**
 * Computes all valid overland hexes where temporary satellite Goblin Camps can spawn:
 * - Strictly outside Goblin Vadisi, Goblin İni, all settlements, farmlands, roads, and rivers
 * - Overland BFS reachable from Goblin İni (never placed on unreachable sea islands)
 * - Land only (forest, mountain/foothill, or wild plains; no sea, lake, alpine peaks, or sea cliffs)
 * - Not too close to civilized settlements (>= 10.5 km from settlement edges, >= 13.5 km from hubs)
 * - Off-road (>= 2.2 km from road centers) yet within raiding/foraging reach of the mainland
 */
export function getEligibleGoblinCampHexes(): readonly GoblinCampCandidate[] {
  if (cachedCandidates) return cachedCandidates;

  const excludedKeys = new Set<string>();
  const civilizedEdgeCoords: { col: number; row: number }[] = [];
  const farmlandCoords: { col: number; row: number }[] = [];
  const roadCoords: { col: number; row: number }[] = [];
  const riverCoords: { col: number; row: number }[] = [];
  const valleyCoords: { col: number; row: number }[] = [];

  for (const city of WALLED_CITIES) {
    for (const h of city.hexes) {
      excludedKeys.add(hexKey(h.col, h.row));
      if (city.id !== 'goblin-ini') {
        civilizedEdgeCoords.push(h);
      }
    }
  }

  for (const region of NAMED_REGIONS) {
    for (const h of region.hexes) {
      excludedKeys.add(hexKey(h.col, h.row));
      if (region.kind === 'farmland') farmlandCoords.push(h);
      else if (region.kind === 'road') roadCoords.push(h);
      else if (region.kind === 'river') riverCoords.push(h);
      else if (region.id === 'goblin-vadisi') valleyCoords.push(h);
    }
  }

  // BFS from Goblin İni across traversable land hexes (non-sea, non-lake)
  const reachable = new Set<string>();
  const startKey = hexKey(GOBLIN_INI_CENTER.col, GOBLIN_INI_CENTER.row);
  const queue: { col: number; row: number }[] = [GOBLIN_INI_CENTER];
  reachable.add(startKey);

  let qHead = 0;
  while (qHead < queue.length) {
    const cur = queue[qHead++];
    const neighbors = getHexNeighbors(cur.col, cur.row);
    for (const nb of neighbors) {
      const k = hexKey(nb.col, nb.row);
      if (reachable.has(k)) continue;
      const atlas = getAtlasHexSample(nb.col, nb.row);
      if (atlas.baseCode === 'S' || atlas.baseCode === 'L') continue;
      reachable.add(k);
      queue.push({ col: nb.col, row: nb.row });
    }
  }

  const candidates: GoblinCampCandidate[] = [];

  for (let row = 1; row < GRID_ROWS - 1; row++) {
    for (let col = 1; col < GRID_COLS - 1; col++) {
      const k = hexKey(col, row);
      if (!reachable.has(k)) continue;
      if (excludedKeys.has(k)) continue;

      const atlas = getAtlasHexSample(col, row);
      if (
        atlas.baseCode !== 'F' &&
        atlas.baseCode !== 'M' &&
        atlas.baseCode !== 'P'
      ) {
        continue;
      }

      // Avoid sea-cliff coasts and high alpine borders
      const neighbors = getHexNeighbors(col, row);
      const touchesSea = neighbors.some(
        (n) => getAtlasHexSample(n.col, n.row).baseCode === 'S'
      );
      if (touchesSea) continue;

      // Stay cleanly outside Goblin Vadisi & Goblin İni (at least 1 buffer hex from valley edge if desired, or >= 3.2 km)
      const here = { col, row };
      let minValleyKm = Infinity;
      for (const vh of valleyCoords) {
        const d = hexDistanceKm(here, vh);
        if (d < minValleyKm) minValleyKm = d;
      }
      if (minValleyKm < 3.5) continue;

      const lairDistKm = hexDistanceKm(here, GOBLIN_INI_CENTER);
      if (lairDistKm < 14 || lairDistKm > 95) continue;

      // Check distance to all civilized settlement edges and centers
      let minSettlementEdgeKm = Infinity;
      for (const sh of civilizedEdgeCoords) {
        const d = hexDistanceKm(here, sh);
        if (d < minSettlementEdgeKm) minSettlementEdgeKm = d;
      }
      if (minSettlementEdgeKm < 10.5) continue;

      let nearestCityId: CivilizedHubId = 'altinova';
      let nearestCityDistKm = Infinity;
      for (const hub of CIVILIZED_CENTERS) {
        const d = hexDistanceKm(here, hub);
        if (d < nearestCityDistKm) {
          nearestCityDistKm = d;
          nearestCityId = hub.id;
        }
      }
      if (nearestCityDistKm < 13.5) continue;

      // Keep off farmlands and rivers
      let minFarmKm = Infinity;
      for (const fh of farmlandCoords) {
        const d = hexDistanceKm(here, fh);
        if (d < minFarmKm) minFarmKm = d;
      }
      if (minFarmKm < 5.0) continue;

      let minRiverKm = Infinity;
      for (const rh of riverCoords) {
        const d = hexDistanceKm(here, rh);
        if (d < minRiverKm) minRiverKm = d;
      }
      if (minRiverKm < 2.2) continue;

      // Do not camp directly on roads, though camps within ~4-10 km of roads make lucrative raiding spots
      let minRoadKm = Infinity;
      for (const rdh of roadCoords) {
        const d = hexDistanceKm(here, rdh);
        if (d < minRoadKm) minRoadKm = d;
      }
      if (minRoadKm < 3.0) continue;

      const terrain: 'forest' | 'mountain' | 'plains' =
        atlas.baseCode === 'F'
          ? 'forest'
          : atlas.baseCode === 'M'
            ? 'mountain'
            : 'plains';

      // Favor concealed woods & mountain foothills within reasonable raiding range of routes & lair
      const terrainScore = terrain === 'forest' ? 28 : terrain === 'mountain' ? 22 : 10;
      const roadRaidingSweetSpot =
        minRoadKm <= 9.5 ? 18 - Math.abs(minRoadKm - 5.5) * 1.8 : 4;
      const distanceBalance =
        lairDistKm <= 48 ? 16 - Math.abs(lairDistKm - 26) * 0.25 : 4;
      const score = Number(
        (terrainScore + roadRaidingSweetSpot + distanceBalance + atlas.forestCover * 0.12).toFixed(1)
      );

      const { x, y } = hexToCenter(col, row);
      candidates.push({
        col,
        row,
        key: k,
        x,
        y,
        terrain,
        regionLabel: describeCampRegion(col, row, terrain),
        nearestCityId,
        nearestCityDistKm: Number(nearestCityDistKm.toFixed(1)),
        lairDistKm: Number(lairDistKm.toFixed(1)),
        roadDistKm: Number(minRoadKm.toFixed(1)),
        score,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  cachedCandidates = candidates;
  return candidates;
}

export function getWalkMinutesEstimate(distanceKm: number, terrainAccessibility = 55): number {
  // Base walking pace ~4.3 km/h on open track, slower in dense forest/rough hills (~3.0-4.4 km/h)
  const speedKmPerHour = 2.8 + (Math.max(10, Math.min(95, terrainAccessibility)) / 100) * 1.75;
  return Math.max(5, Math.round((distanceKm / speedKmPerHour) * 60));
}

export const GOBLIN_CAMP_WALK_RADIUS_KM = 6.2; // ~2.3 hexes (~1.5 hours immediate walking ambush radius)
export const GOBLIN_CAMP_WALK_RADIUS_PX = GOBLIN_CAMP_WALK_RADIUS_KM / KM_PER_PX;

export const GOBLIN_CAMP_SORTIE_RADIUS_KM = 19.5; // ~7.5 hexes (18–20 km band overnight raiding sortie reach)
export const GOBLIN_CAMP_SORTIE_RADIUS_PX = GOBLIN_CAMP_SORTIE_RADIUS_KM / KM_PER_PX;

export type CampRaidRouteId =
  | 'basakbuku-sogutcay'
  | 'sogutcay-altinova'
  | 'altinova-camliyuva'
  | 'camliyuva-yesilkoru'
  | 'dogu-kervan-yolu';

export interface CampRaidTarget {
  kind: 'road' | 'farmland' | 'village' | 'town';
  id: string;
  name: string;
  routeId?: CampRaidRouteId;
  linkedSettlementId: CivilizedHubId;
  distanceKm: number;
  walkMinutes: number;
  closestCol: number;
  closestRow: number;
  x: number;
  y: number;
  isImmediate: boolean;
}

const REGION_ROUTE_MAP: Record<string, { routeId?: CampRaidRouteId; hub: CivilizedHubId }> = {
  'dogu-kervan-yolu': { routeId: 'dogu-kervan-yolu', hub: 'altinova' },
  'camliyuva-patikasi': { routeId: 'altinova-camliyuva', hub: 'camliyuva' },
  'camliyuva-gol-yolu': { routeId: 'camliyuva-yesilkoru', hub: 'camliyuva' },
  'basakbuku-sogutcay-yolu': { routeId: 'basakbuku-sogutcay', hub: 'basakbuku' },
  'sogutcay-altinova-yolu': { routeId: 'sogutcay-altinova', hub: 'sogutcay' },
  'basakbuku-tarlalari': { hub: 'basakbuku' },
  'irmakbuku-tarlalari': { hub: 'sogutcay' },
};

const raidTargetsCache = new Map<string, readonly CampRaidTarget[]>();

/**
 * Resolves all vulnerable roads, village farmlands, and villages / rural outskirts within
 * the camp's 19.5 km raiding sortie reach, ordered from closest to farthest.
 * Large walled cities (Altınova, Yeşilkoru) and Altınova's walled-gate farms are never
 * raided directly by small 16–37 goblin camps; only villages, rural farmlands, and roads/caravans.
 */
export function getCampRaidTargets(
  col: number,
  row: number
): readonly CampRaidTarget[] {
  const cacheKey = hexKey(col, row);
  const existing = raidTargetsCache.get(cacheKey);
  if (existing) return existing;

  const origin = { col, row };
  const results: CampRaidTarget[] = [];

  for (const city of WALLED_CITIES) {
    if (
      city.id !== 'sogutcay' &&
      city.id !== 'basakbuku' &&
      city.id !== 'camliyuva'
    ) {
      continue;
    }
    let minKm = Infinity;
    let bestHex = city.hexes[0];
    for (const h of city.hexes) {
      const d = hexDistanceKm(origin, h);
      if (d < minKm) {
        minKm = d;
        bestHex = h;
      }
    }
    if (minKm <= GOBLIN_CAMP_SORTIE_RADIUS_KM && bestHex) {
      const { x, y } = hexToCenter(bestHex.col, bestHex.row);
      results.push({
        kind: city.id === 'camliyuva' ? 'town' : 'village',
        id: city.id,
        name: city.id === 'camliyuva' ? 'Çamlıyuva Kırsalı' : city.name,
        linkedSettlementId: city.id,
        distanceKm: Number(minKm.toFixed(1)),
        walkMinutes: getWalkMinutesEstimate(minKm, 54),
        closestCol: bestHex.col,
        closestRow: bestHex.row,
        x,
        y,
        isImmediate: minKm <= GOBLIN_CAMP_WALK_RADIUS_KM,
      });
    }
  }

  for (const region of NAMED_REGIONS) {
    if (region.kind !== 'road' && region.kind !== 'farmland') continue;
    // Foot goblin bands do not raid lake boat crossings or walled Altınova's north-gate farmlands
    if (
      region.id === 'ic-gol-sandal-hatti' ||
      region.id === 'altinova-kuzey-tarlalari'
    ) {
      continue;
    }

    let minKm = Infinity;
    let bestHex = region.hexes[0];
    for (const h of region.hexes) {
      const d = hexDistanceKm(origin, h);
      if (d < minKm) {
        minKm = d;
        bestHex = h;
      }
    }
    if (minKm <= GOBLIN_CAMP_SORTIE_RADIUS_KM && bestHex) {
      const mapping = REGION_ROUTE_MAP[region.id];
      const { x, y } = hexToCenter(bestHex.col, bestHex.row);
      results.push({
        kind: region.kind,
        id: region.id,
        name: region.name,
        routeId: mapping?.routeId,
        linkedSettlementId: mapping?.hub ?? 'altinova',
        distanceKm: Number(minKm.toFixed(1)),
        walkMinutes: getWalkMinutesEstimate(minKm, region.kind === 'road' ? 62 : 52),
        closestCol: bestHex.col,
        closestRow: bestHex.row,
        x,
        y,
        isImmediate: minKm <= GOBLIN_CAMP_WALK_RADIUS_KM,
      });
    }
  }

  results.sort((a, b) => a.distanceKm - b.distanceKm);
  raidTargetsCache.set(cacheKey, results);
  return results;
}

export const ALTINOVA_HUB = {
  id: 'altinova' as const,
  name: 'Altınova',
  col: 7,
  row: 24,
  ...hexToCenter(7, 24),
};

export interface ForestQuestHex {
  col: number;
  row: number;
  x: number;
  y: number;
  forestCover: number;
  distFromAltinovaKm: number;
  lairDistKm: number;
  regionLabel: string;
  landmarkLabel: string;
}

let cachedForestHexes: ForestQuestHex[] | null = null;

/**
 * Describes any map hex in realistic medieval landmark terms by combining
 * its nearest named road, river/creek, village/city, and terrain region.
 */
export function describeLandmarkLocation(
  col: number,
  row: number,
  terrainHint?: 'forest' | 'mountain' | 'plains'
): string {
  const here = { col, row };
  const atlas = getAtlasHexSample(col, row);
  const terrain: 'forest' | 'mountain' | 'plains' =
    terrainHint ??
    (atlas.baseCode === 'F'
      ? 'forest'
      : atlas.baseCode === 'M' || atlas.baseCode === 'A'
        ? 'mountain'
        : 'plains');

  let nearestRiverName = '';
  let nearestRiverKm = Infinity;
  let nearestRoadName = '';
  let nearestRoadKm = Infinity;

  for (const region of NAMED_REGIONS) {
    if (region.kind !== 'river' && region.kind !== 'road') continue;
    if (region.id === 'ic-gol-sandal-hatti') continue;
    let minKm = Infinity;
    for (const h of region.hexes) {
      const d = hexDistanceKm(here, h);
      if (d < minKm) minKm = d;
    }
    if (region.kind === 'river' && minKm < nearestRiverKm) {
      nearestRiverKm = minKm;
      nearestRiverName = region.name;
    } else if (region.kind === 'road' && minKm < nearestRoadKm) {
      nearestRoadKm = minKm;
      nearestRoadName = region.name;
    }
  }

  let nearestHubName = 'Altınova';
  let nearestHubKm = Infinity;
  for (const hub of CIVILIZED_CENTERS) {
    const d = hexDistanceKm(here, hub);
    if (d < nearestHubKm) {
      nearestHubKm = d;
      nearestHubName = hub.name;
    }
  }

  const baseRegion = describeCampRegion(col, row, terrain);
  const clues: string[] = [];

  if (nearestRoadKm <= 12 && nearestRoadName) {
    clues.push(`${nearestRoadName} yakını`);
  }
  if (nearestRiverKm <= 12 && nearestRiverName) {
    clues.push(`${nearestRiverName} boyu`);
  }
  if (clues.length < 2 && nearestHubKm <= 28) {
    clues.push(`${nearestHubName} kırsalı`);
  }

  if (clues.length > 0) {
    return `${clues.slice(0, 2).join(' · ')}, ${baseRegion}`;
  }
  return `${baseRegion} (${nearestHubName} yönü)`;
}

/**
 * Returns overland forest hexes outside cities, Goblin Vadisi, roads, and farms
 * suitable for forest herb-gathering and predator-hunting guild contracts.
 */
export function getForestQuestHexes(): readonly ForestQuestHex[] {
  if (cachedForestHexes) return cachedForestHexes;

  const excludedKeys = new Set<string>();
  const valleyCoords: { col: number; row: number }[] = [];

  for (const city of WALLED_CITIES) {
    for (const h of city.hexes) {
      excludedKeys.add(hexKey(h.col, h.row));
    }
  }
  for (const region of NAMED_REGIONS) {
    for (const h of region.hexes) {
      excludedKeys.add(hexKey(h.col, h.row));
      if (region.id === 'goblin-vadisi') valleyCoords.push(h);
    }
  }

  const results: ForestQuestHex[] = [];
  for (let row = 2; row < GRID_ROWS - 2; row++) {
    for (let col = 2; col < GRID_COLS - 2; col++) {
      const k = hexKey(col, row);
      if (excludedKeys.has(k)) continue;
      const atlas = getAtlasHexSample(col, row);
      if (atlas.baseCode !== 'F' || atlas.forestCover < 52) continue;

      const here = { col, row };
      const distFromAltinovaKm = hexDistanceKm(here, ALTINOVA_HUB);
      if (distFromAltinovaKm < 10 || distFromAltinovaKm > 52) continue;

      // Keep outside Goblin Vadisi (though outer border woods remain dangerous!)
      let minValleyKm = Infinity;
      for (const vh of valleyCoords) {
        const d = hexDistanceKm(here, vh);
        if (d < minValleyKm) minValleyKm = d;
      }
      if (minValleyKm < 3.2) continue;

      const lairDistKm = hexDistanceKm(here, GOBLIN_INI_CENTER);
      const { x, y } = hexToCenter(col, row);
      results.push({
        col,
        row,
        x,
        y,
        forestCover: atlas.forestCover,
        distFromAltinovaKm: Number(distFromAltinovaKm.toFixed(1)),
        lairDistKm: Number(lairDistKm.toFixed(1)),
        regionLabel: describeCampRegion(col, row, 'forest'),
        landmarkLabel: describeLandmarkLocation(col, row, 'forest'),
      });
    }
  }

  cachedForestHexes = results;
  return results;
}


