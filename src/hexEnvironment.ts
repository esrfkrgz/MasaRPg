import { MergedMapZone } from './cityPatch';
import {
  GoblinCampState,
  TradeRouteId,
  WEATHER_META,
  WorldEconomyState,
} from './economySimulation';
import { getGameCalendar } from './gameTime';
import {
  GOBLIN_CAMP_SORTIE_RADIUS_KM,
  GOBLIN_CAMP_WALK_RADIUS_KM,
  getPatrolCoverageAt,
  getWalkMinutesEstimate,
} from './goblinCampGeo';
import {
  GRID_COLS,
  GRID_ROWS,
  HEX_AREA_HECTARES,
  HEX_AREA_KM2,
  HEX_EDGE_KM,
  HEX_NEIGHBOR_DIST_KM,
  HexCoord,
  HexNeighborLink,
  KM_PER_PX,
  getHexNeighbors,
  hexDistanceKm,
  hexKey,
  hexToCenter,
  parseHexKey,
} from './mapGrid';
import { AtlasHexSample, getAtlasHexSample } from './worldTerrainAtlas';

export type TerrainKind =
  | 'settlement'
  | 'farmland'
  | 'road'
  | 'river'
  | 'lake'
  | 'sea'
  | 'coast'
  | 'forest'
  | 'plains'
  | 'mountain'
  | 'alpine';

export const TERRAIN_META: Record<
  TerrainKind,
  { label: string; colorClass: string }
> = {
  settlement: { label: 'Yerleşim Merkezi', colorClass: 'text-amber-300' },
  farmland: { label: 'Tarım Arazisi', colorClass: 'text-lime-300' },
  road: { label: 'Ticaret Yolu', colorClass: 'text-orange-300' },
  river: { label: 'Akarsu Vadisi', colorClass: 'text-sky-300' },
  lake: { label: 'İç Göl Suyu', colorClass: 'text-cyan-300' },
  sea: { label: 'Açık Deniz', colorClass: 'text-blue-300' },
  coast: { label: 'Sarp Falez Kıyısı', colorClass: 'text-slate-300' },
  forest: { label: 'Ormanlık Alan', colorClass: 'text-emerald-300' },
  plains: { label: 'Ova ve Çayır', colorClass: 'text-green-200' },
  mountain: { label: 'Kayalık Dağ ve Geçit', colorClass: 'text-stone-300' },
  alpine: { label: 'Yüksek Karlı Doruk', colorClass: 'text-sky-100' },
};

export interface HexCellData {
  col: number;
  row: number;
  key: string;
  x: number;
  y: number;
  areaKm2: number;
  areaHectares: number;
  terrain: TerrainKind;
  terrainLabel: string;
  zoneId: string | null;
  zoneName: string | null;
  zoneType: MergedMapZone['zoneType'] | null;
  /** Estimated elevation in meters above sea level */
  elevationM: number;
  /** Soil & agricultural productivity 0..100 (includes neighbor irrigation & climate) */
  fertility: number;
  /** Ambient moisture / water access 0..100 (diffused from rivers, lakes & sea) */
  moisture: number;
  /** Tree canopy density 0..100 */
  forestCover: number;
  /** Ease of foot/wagon traversal 0..100 */
  accessibility: number;
  /** Hostile raid / monster / terrain danger 0..100 */
  danger: number;
  /** Estimated ambush/raid probability 0..100 within walking travel */
  raidChancePct: number;
  /** Civilized patrol encounter probability 0..96 around Altınova, Yeşilkoru, Çamlıyuva & villages */
  patrolEncounterPct: number;
  /** Active patrol force name responsible for this hex */
  patrolForceName: string;
  /** Civilized patrol & administrative reach 0..100 */
  settlementInfluence: number;
  /** Nearest civilized or lair hub */
  nearestHubId: string;
  nearestHubName: string;
  nearestHubDistKm: number;
  /** Adjacent in-bounds neighbors (~2.62 km center-to-center) */
  neighbors: HexNeighborLink[];
  /** Mean absolute elevation change across adjacent neighbors (m) */
  avgNeighborSlopeM: number;
  /** Short human-readable environmental & neighbor influences acting on this hex */
  influenceNotes: string[];
  /** Temporary goblin camp pitched directly on this hex (if any) */
  campHere?: GoblinCampState | null;
  /** Nearest goblin camp affecting this hex within walking distance */
  nearbyCampInfluence?: {
    campId: number;
    campName: string;
    campCol: number;
    campRow: number;
    distanceKm: number;
    walkMinutes: number;
    dangerBoost: number;
    raidBoostPct: number;
    isSortie?: boolean;
  } | null;
  /** Live weather / seasonal condition label */
  weatherLabel?: string;
  /** Live physical road condition when inspecting a named road hex */
  roadConditionLabel?: string;
  roadIntegrityPct?: number;
  /** Roaming wildlife groups within ~8.5 km */
  wildlifeNearby?: {
    name: string;
    category: 'herbivore' | 'predator';
    count: number;
    distanceKm: number;
    statusNote: string;
  }[];
  /** Rural outdoor worker status when inspecting village or farmland hexes */
  ruralWorkNote?: string;
  /** Renewable medicinal herb richness (0..100) for forest hexes */
  herbRichnessPct?: number;
}

export interface HexClusterSummary {
  label: string;
  hexCount: number;
  areaKm2: number;
  areaHectares: number;
  perimeterKm: number;
  neighborStepKm: number;
  dominantTerrain: TerrainKind;
  dominantTerrainLabel: string;
  terrainBreakdown: { kind: TerrainKind; label: string; pct: number }[];
  avgElevationM: number;
  minElevationM: number;
  maxElevationM: number;
  avgSlopeM: number;
  avgFertility: number;
  avgMoisture: number;
  avgForestCover: number;
  avgAccessibility: number;
  avgDanger: number;
  avgRaidChancePct: number;
  avgPatrolEncounterPct: number;
  avgSettlementInfluence: number;
  nearestHubName: string;
  nearestHubDistKm: number;
  borderingZones: { id: string; name: string }[];
  influenceNotes: string[];
  activeCamps: GoblinCampState[];
  weatherLabel?: string;
  wildlifeSightings?: string[];
  summaryText: string;
}

export interface WorldHexEnvironment {
  cells: Map<string, HexCellData>;
  zoneSummaries: Map<string, HexClusterSummary>;
  totalLandAreaKm2: number;
  totalWaterAreaKm2: number;
  neighborDistKm: number;
  hexAreaKm2: number;
  analyzedPixels: boolean;
}

interface HubAnchor {
  id: string;
  name: string;
  col: number;
  row: number;
  x: number;
  y: number;
  isDangerSource: boolean;
  patrolRadiusHex: number;
  dangerStrength: number;
}

const HUB_ANCHORS: HubAnchor[] = [
  { id: 'altinova', name: 'Altınova', col: 7, row: 24, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 7, dangerStrength: 0 },
  { id: 'yesilkoru', name: 'Yeşilkoru', col: 53, row: 24, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 7, dangerStrength: 0 },
  { id: 'camliyuva', name: 'Çamlıyuva', col: 13, row: 39, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 6, dangerStrength: 0 },
  { id: 'basakbuku', name: 'Başakbükü', col: 7, row: 6, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 3, dangerStrength: 0 },
  { id: 'sogutcay', name: 'Söğütçay', col: 3, row: 13, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 3, dangerStrength: 0 },
  { id: 'goblin-ini', name: 'Goblin İni', col: 23, row: 12, x: 0, y: 0, isDangerSource: true, patrolRadiusHex: 5, dangerStrength: 98 },
].map((h) => {
  const p = hexToCenter(h.col, h.row);
  return { ...h, x: p.x, y: p.y };
});

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function classifyTerrain(
  _col: number,
  row: number,
  x: number,
  y: number,
  zone: MergedMapZone | undefined,
  atlas: AtlasHexSample
): {
  terrain: TerrainKind;
  forestCover: number;
  elevationM: number;
} {
  // 1. Authoritative named zone classification (enriched with full-res atlas canopy & relief)
  if (zone) {
    if (zone.zoneType === 'city' || zone.zoneType === 'village') {
      const baseElev =
        zone.id === 'basakbuku'
          ? 210
          : zone.id === 'sogutcay'
            ? 165
            : zone.id === 'camliyuva'
              ? 280
              : 120;
      return {
        terrain: 'settlement',
        forestCover:
          zone.id === 'yesilkoru' ? 46 : zone.id === 'camliyuva' ? 44 : 18,
        elevationM: baseElev,
      };
    }
    if (zone.zoneType === 'lair') {
      if (zone.id === 'goblin-ini') {
        return { terrain: 'settlement', forestCover: 18, elevationM: 760 };
      }
      // Goblin Vadisi: respect full-res alpine peaks, dense valley woods & rocky passes
      const valleyElev =
        460 + Math.max(0, 14 - row) * 42 + atlas.rockFrac * 240;
      const vTerrain: TerrainKind =
        atlas.baseCode === 'A' || atlas.alpineFrac >= 0.34
          ? 'alpine'
          : atlas.baseCode === 'F' && atlas.forestCover >= 65
            ? 'forest'
            : 'mountain';
      return {
        terrain: vTerrain,
        forestCover: atlas.forestCover,
        elevationM: Math.round(
          vTerrain === 'forest' ? valleyElev * 0.72 : valleyElev
        ),
      };
    }
    if (zone.zoneType === 'farmland') {
      return {
        terrain: 'farmland',
        forestCover: 12,
        elevationM: row < 12 ? 170 : 115,
      };
    }
    if (zone.zoneType === 'river') {
      return {
        terrain: 'river',
        forestCover: Math.max(10, Math.round(atlas.forestCover * 0.88)),
        elevationM: zone.id === 'buzulgecit-deresi' ? 430 : 110,
      };
    }
    if (zone.zoneType === 'road') {
      if (zone.id === 'ic-gol-sandal-hatti') {
        return { terrain: 'lake', forestCover: 0, elevationM: 75 };
      }
      return {
        terrain: 'road',
        forestCover: Math.max(6, Math.round(atlas.forestCover * 0.78)),
        elevationM: zone.id === 'camliyuva-patikasi' ? 205 : 150,
      };
    }
  }

  // 2. Full-resolution 2752x1536 painted terrain atlas classification
  switch (atlas.baseCode) {
    case 'S':
      return { terrain: 'sea', forestCover: 0, elevationM: 0 };
    case 'L':
      return { terrain: 'lake', forestCover: 0, elevationM: 75 };
    case 'A':
      return {
        terrain: 'alpine',
        forestCover: atlas.forestCover,
        elevationM: Math.round(1850 + atlas.alpineFrac * 1150),
      };
    case 'F': {
      const inMtn =
        (y < 650 && x >= 440 && x < 1850) || (y > 1200 && x > 720 && x < 1460);
      return {
        terrain: 'forest',
        forestCover: atlas.forestCover,
        elevationM: Math.round(
          145 +
            Math.max(0, 460 - y) * 0.36 +
            (inMtn ? atlas.rockFrac * 140 : 0)
        ),
      };
    }
    case 'M':
      return {
        terrain: 'mountain',
        forestCover: atlas.forestCover,
        elevationM: Math.round(
          620 + atlas.rockFrac * 780 + Math.max(0, 480 - y) * 0.55
        ),
      };
    case 'P':
    default: {
      const inMtn =
        (y < 650 && x >= 440 && x < 1850) || (y > 1200 && x > 720 && x < 1460);
      return {
        terrain: 'plains',
        forestCover: atlas.forestCover,
        elevationM: Math.round(
          95 +
            Math.max(0, 520 - y) * 0.16 +
            (inMtn ? atlas.rockFrac * 120 : 0)
        ),
      };
    }
  }
}

export function buildWorldHexEnvironment(
  _mapImage: HTMLImageElement | null,
  zones: MergedMapZone[]
): WorldHexEnvironment {
  // Map every hex to its highest-priority merged zone (cities/villages > rivers/roads/farmlands > danger valleys)
  const zoneByKey = new Map<string, MergedMapZone>();
  const priorityOrder = (z: MergedMapZone): number => {
    if (z.zoneType === 'city' || z.zoneType === 'village') return 5;
    if (z.id === 'goblin-ini') return 5;
    if (z.zoneType === 'river') return 4;
    if (z.zoneType === 'road') return 3;
    if (z.zoneType === 'farmland') return 2;
    return 1;
  };
  const sortedZones = [...zones].sort((a, b) => priorityOrder(a) - priorityOrder(b));
  for (const z of sortedZones) {
    for (const k of z.hexKeys) {
      zoneByKey.set(k, z);
    }
  }

  const cells = new Map<string, HexCellData>();
  const rawList: HexCellData[] = [];

  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const k = hexKey(col, row);
      const { x, y } = hexToCenter(col, row);
      const zone = zoneByKey.get(k);
      const atlas = getAtlasHexSample(col, row);
      const { terrain, forestCover, elevationM } = classifyTerrain(col, row, x, y, zone, atlas);
      const neighbors = getHexNeighbors(col, row);

      // Nearest hub calculation in real km
      let bestHub = HUB_ANCHORS[0];
      let bestDistKm = Infinity;
      for (const hub of HUB_ANCHORS) {
        const dKm = Math.hypot(hub.x - x, hub.y - y) * KM_PER_PX;
        if (dKm < bestDistKm) {
          bestDistKm = dKm;
          bestHub = hub;
        }
      }

      const patrolInfo = getPatrolCoverageAt(col, row);

      const cell: HexCellData = {
        col,
        row,
        key: k,
        x,
        y,
        areaKm2: HEX_AREA_KM2,
        areaHectares: HEX_AREA_HECTARES,
        terrain,
        terrainLabel: TERRAIN_META[terrain].label,
        zoneId: zone ? zone.id : null,
        zoneName: zone ? zone.name : null,
        zoneType: zone ? zone.zoneType : null,
        elevationM,
        fertility: 0,
        moisture: 0,
        forestCover,
        accessibility: 0,
        danger: 0,
        raidChancePct: 0,
        patrolEncounterPct: patrolInfo.patrolPct,
        patrolForceName: patrolInfo.patrolName,
        settlementInfluence: 0,
        nearestHubId: bestHub.id,
        nearestHubName: bestHub.name,
        nearestHubDistKm: Number(bestDistKm.toFixed(1)),
        neighbors,
        avgNeighborSlopeM: 0,
        influenceNotes: [],
      };

      cells.set(k, cell);
      rawList.push(cell);
    }
  }

  // Mark steep coastal cliff hexes: land hexes touching eastern sea hexes
  for (const cell of rawList) {
    if (cell.terrain === 'sea' || cell.terrain === 'lake') continue;
    const touchesSea = cell.neighbors.some(
      (n) => cells.get(hexKey(n.col, n.row))?.terrain === 'sea'
    );
    if (
      touchesSea &&
      cell.zoneId === null &&
      cell.terrain !== 'alpine' &&
      !(cell.terrain === 'mountain' && cell.elevationM >= 800) &&
      (cell.terrain !== 'forest' || cell.forestCover < 75)
    ) {
      cell.terrain = 'coast';
      cell.terrainLabel = TERRAIN_META.coast.label;
      cell.elevationM = Math.max(cell.elevationM, 95);
    }
  }

  // Initialize intrinsic base metrics from each hex's own terrain & position
  for (const c of rawList) {
    switch (c.terrain) {
      case 'sea':
        c.moisture = 100;
        c.fertility = 0;
        c.accessibility = 8; // treacherous cliff surf & currents
        c.danger = 42;
        break;
      case 'lake':
        c.moisture = 100;
        c.fertility = 12;
        c.accessibility = 42; // calm inland lake boat crossing
        c.danger = 8;
        break;
      case 'river':
        c.moisture = 96;
        c.fertility = 66;
        c.accessibility = 48;
        c.danger = c.zoneId === 'buzulgecit-deresi' ? 58 : 14;
        break;
      case 'farmland':
        c.moisture = 54;
        c.fertility = 84;
        c.accessibility = 78;
        c.danger = 6;
        break;
      case 'settlement':
        c.moisture = 50;
        c.fertility = c.zoneId === 'goblin-ini' ? 18 : 64;
        c.accessibility = c.zoneId === 'goblin-ini' ? 24 : 92;
        c.danger = c.zoneId === 'goblin-ini' ? 98 : 4;
        c.settlementInfluence =
          c.zoneId === 'goblin-ini'
            ? 0
            : c.zoneId === 'basakbuku' || c.zoneId === 'sogutcay'
              ? 52
              : 100;
        break;
      case 'road':
        c.moisture = 42;
        c.fertility = 44;
        c.accessibility = 95;
        c.danger = 10;
        c.settlementInfluence = Math.max(42, Math.round(c.patrolEncounterPct * 0.92));
        break;
      case 'forest':
        c.moisture = 58;
        c.fertility = 54;
        c.accessibility = 42;
        c.danger = 24;
        break;
      case 'coast':
        c.moisture = 62;
        c.fertility = 24;
        c.accessibility = 16; // sarp kayalık, akıntılı kıyılar
        c.danger = 44;
        break;
      case 'mountain':
        c.moisture = 32;
        c.fertility = 20;
        c.accessibility = c.zoneId === 'goblin-vadisi' ? 26 : 22;
        c.danger = c.zoneId === 'goblin-vadisi' ? 84 : 34;
        break;
      case 'alpine':
        c.moisture = 44;
        c.fertility = 8;
        c.accessibility = 10;
        c.danger = 50;
        break;
      case 'plains':
      default:
        c.moisture = 44;
        c.fertility = 66;
        c.accessibility = 78;
        c.danger = 10;
        break;
    }
  }

  // Multi-pass spatial neighbor diffusion across the ~2.62 km neighbor graph!
  // 1) Hydrological moisture diffusion from rivers, lakes & sea (4 passes = ~10.5 km reach)
  let nextMoisture = new Map<string, number>();
  for (let pass = 0; pass < 4; pass++) {
    nextMoisture = new Map<string, number>();
    for (const c of rawList) {
      if (c.terrain === 'sea' || c.terrain === 'lake' || c.terrain === 'river') {
        nextMoisture.set(c.key, c.moisture);
        continue;
      }
      let maxNeighbor = 0;
      let sumNeighbor = 0;
      for (const n of c.neighbors) {
        const nc = cells.get(hexKey(n.col, n.row));
        if (!nc) continue;
        if (nc.moisture > maxNeighbor) maxNeighbor = nc.moisture;
        sumNeighbor += nc.moisture;
      }
      const avgN = c.neighbors.length > 0 ? sumNeighbor / c.neighbors.length : c.moisture;
      const propagated = Math.max(c.moisture, maxNeighbor * 0.72, avgN * 0.94);
      nextMoisture.set(c.key, clamp(c.moisture * 0.42 + propagated * 0.58, 12, 92));
    }
    for (const c of rawList) {
      c.moisture = nextMoisture.get(c.key) ?? c.moisture;
    }
  }

  // 2) Civilized settlement & road patrol influence (6 passes = ~16 km reach)
  for (let pass = 0; pass < 6; pass++) {
    const nextInf = new Map<string, number>();
    for (const c of rawList) {
      if (c.terrain === 'sea' || c.terrain === 'lake' || c.zoneId === 'goblin-ini') {
        nextInf.set(c.key, 0);
        continue;
      }
      if (c.terrain === 'settlement') {
        const baseInf =
          c.zoneId === 'basakbuku' || c.zoneId === 'sogutcay' ? 54 : 100;
        nextInf.set(c.key, baseInf);
        continue;
      }
      let best = Math.max(c.settlementInfluence, c.patrolEncounterPct);
      for (const n of c.neighbors) {
        const nc = cells.get(hexKey(n.col, n.row));
        if (!nc) continue;
        const stepDecay =
          c.terrain === 'road'
            ? 0.9
            : c.terrain === 'plains' || c.terrain === 'farmland'
              ? 0.78
              : c.terrain === 'mountain' || c.terrain === 'alpine'
                ? 0.48
                : 0.68;
        best = Math.max(best, nc.settlementInfluence * stepDecay);
      }
      nextInf.set(c.key, clamp(best, 0, 100));
    }
    for (const c of rawList) {
      c.settlementInfluence = nextInf.get(c.key) ?? c.settlementInfluence;
      if (c.terrain === 'road' && c.zoneId !== 'ic-gol-sandal-hatti') {
        c.patrolEncounterPct = Math.round(
          clamp(Math.max(c.patrolEncounterPct, c.settlementInfluence * 0.78), 0, 96)
        );
      }
    }
  }

  // 3) Goblin & wild danger radiation (4 passes = ~10.5 km reach), followed by smooth
  //    proportional patrol suppression near Altınova / Yeşilkoru / Çamlıyuva and
  //    natural distance-based wilderness danger escalation farther out
  for (let pass = 0; pass < 4; pass++) {
    const nextDanger = new Map<string, number>();
    for (const c of rawList) {
      if (c.terrain === 'sea' || c.terrain === 'lake') {
        nextDanger.set(c.key, c.danger);
        continue;
      }
      if (c.zoneId === 'goblin-ini') {
        nextDanger.set(c.key, 98);
        continue;
      }
      let radiated = c.danger;
      for (const n of c.neighbors) {
        const nc = cells.get(hexKey(n.col, n.row));
        if (!nc) continue;
        const spreadFactor =
          c.terrain === 'mountain' || c.terrain === 'forest' ? 0.78 : 0.66;
        radiated = Math.max(radiated, nc.danger * spreadFactor);
      }
      const wallBuffer =
        c.terrain === 'settlement' && c.zoneId !== 'goblin-ini' ? 0.45 : 1.0;
      const blended =
        c.zoneId === 'goblin-vadisi'
          ? Math.max(76, radiated)
          : clamp(radiated * wallBuffer, 2, 95);
      nextDanger.set(c.key, blended);
    }
    for (const c of rawList) {
      c.danger = nextDanger.get(c.key) ?? c.danger;
    }
  }

  for (const c of rawList) {
    if (
      c.terrain === 'sea' ||
      c.terrain === 'lake' ||
      c.zoneId === 'goblin-ini' ||
      c.zoneId === 'goblin-vadisi'
    ) {
      continue;
    }
    // Proportional patrol deterrence keeps city surroundings visibly safer while preserving a smooth outward curve
    const patrolSafetyMult = clamp(
      1 - (c.patrolEncounterPct / 100) * 0.74 - (c.settlementInfluence / 100) * 0.08,
      0.2,
      1.0
    );
    const frontierRatio = clamp((32 - c.patrolEncounterPct) / 32, 0, 1);
    const frontierDangerBonus =
      c.terrain !== 'settlement' && c.terrain !== 'farmland'
        ? frontierRatio *
          (c.terrain === 'mountain'
            ? 15
            : c.terrain === 'alpine'
              ? 16
              : c.terrain === 'forest'
                ? 13
                : c.terrain === 'road'
                  ? 8
                  : 10)
        : 0;
    c.danger = clamp(
      c.danger * patrolSafetyMult + frontierDangerBonus,
      c.terrain === 'settlement' ? 2 : 3,
      95
    );
  }

  // 4) Final derived fertility, accessibility, elevation smoothing/slope & neighbor-influence notes
  for (const c of rawList) {
    // Neighbor-driven moisture & slope boost fertility on irrigated lowlands, curb it on rocky slopes
    let slopeSum = 0;
    let hasWaterNeighbor = false;
    let hasForestNeighbor = false;
    let hasGoblinThreatNeighbor = false;
    let hasRoadNeighbor = false;
    let hasFarmlandNeighbor = false;

    for (const n of c.neighbors) {
      const nc = cells.get(hexKey(n.col, n.row));
      if (!nc) continue;
      slopeSum += Math.abs(c.elevationM - nc.elevationM);
      if (nc.terrain === 'river' || nc.terrain === 'lake') hasWaterNeighbor = true;
      if (nc.terrain === 'forest') hasForestNeighbor = true;
      if (nc.zoneId === 'goblin-ini' || nc.zoneId === 'goblin-vadisi') {
        hasGoblinThreatNeighbor = true;
      }
      if (nc.terrain === 'road') hasRoadNeighbor = true;
      if (nc.terrain === 'farmland') hasFarmlandNeighbor = true;
    }

    c.avgNeighborSlopeM =
      c.neighbors.length > 0 ? Math.round(slopeSum / c.neighbors.length) : 0;

    if (c.terrain !== 'sea' && c.terrain !== 'lake') {
      const waterBoost = (c.moisture - 40) * 0.34 + (hasWaterNeighbor ? 8 : 0);
      const slopePenalty = Math.min(28, c.avgNeighborSlopeM * 0.04);
      const elevPenalty = Math.max(0, (c.elevationM - 450) * 0.032);
      const neighborAgriSynergy = hasFarmlandNeighbor ? 5 : 0;
      c.fertility = Math.round(
        clamp(c.fertility + waterBoost + neighborAgriSynergy - slopePenalty - elevPenalty, 2, 98)
      );

      const roadAccessBoost = hasRoadNeighbor ? 12 : 0;
      const orderAccessBoost = c.settlementInfluence * 0.08;
      const slopeAccessDrag = Math.min(22, c.avgNeighborSlopeM * 0.035);
      c.accessibility = Math.round(
        clamp(c.accessibility + roadAccessBoost + orderAccessBoost - slopeAccessDrag, 5, 99)
      );
    } else {
      c.fertility = Math.round(c.fertility);
      c.accessibility = Math.round(c.accessibility);
    }

    c.moisture = Math.round(c.moisture);
    c.danger = Math.round(c.danger);
    c.settlementInfluence = Math.round(c.settlementInfluence);
    c.patrolEncounterPct = Math.round(c.patrolEncounterPct);
    if (c.patrolEncounterPct >= 18 && c.patrolForceName.startsWith('Uzak')) {
      c.patrolForceName =
        c.nearestHubId === 'altinova'
          ? 'Altınova Yol Devriyesi'
          : c.nearestHubId === 'yesilkoru'
            ? 'Yeşilkoru Elf Korucuları'
            : c.nearestHubId === 'camliyuva'
              ? 'Çamlıyuva Orman Avcıları'
              : `${c.nearestHubName} Devriyesi`;
    }
    c.forestCover = Math.round(c.forestCover);

    if (c.terrain === 'sea' || c.terrain === 'lake') {
      c.raidChancePct = 0;
    } else if (c.zoneId === 'goblin-ini') {
      c.raidChancePct = 92;
    } else if (c.zoneId === 'goblin-vadisi') {
      c.raidChancePct = Math.round(clamp(54 + (c.danger - 72) * 1.15, 54, 88));
    } else {
      c.raidChancePct = Math.round(
        clamp(
          Math.max(1, (c.danger - 6) * 0.44 - c.patrolEncounterPct * 0.12),
          1,
          48
        )
      );
    }

    // Build concise human-readable neighbor influence notes
    const notes: string[] = [];
    if (c.zoneId === 'goblin-vadisi' || c.zoneId === 'goblin-ini') {
      notes.push('Goblin İni yayılım alanı (1–2 saatte pusu riski)');
    } else if (
      hasGoblinThreatNeighbor ||
      (c.terrain !== 'sea' &&
        c.terrain !== 'lake' &&
        (c.terrain !== 'coast' ? c.danger >= 35 : c.danger >= 52))
    ) {
      notes.push(`Goblin Vadisi sınır baskısı (tehlike %${c.danger})`);
    }
    if (c.patrolEncounterPct >= 50 && c.zoneId !== 'goblin-ini') {
      notes.push(
        `${c.patrolForceName} yoğun devriye hattı (karşılaşma %${c.patrolEncounterPct}, tehlike düşük)`
      );
    } else if (c.patrolEncounterPct >= 22 && c.zoneId !== 'goblin-ini') {
      notes.push(
        `${c.patrolForceName} devriye menzili (karşılaşma %${c.patrolEncounterPct})`
      );
    } else if (
      c.terrain !== 'sea' &&
      c.terrain !== 'lake' &&
      c.zoneId !== 'goblin-ini' &&
      c.zoneId !== 'goblin-vadisi'
    ) {
      notes.push(
        `Şehir devriyelerinden uzak sınır (devriye %${c.patrolEncounterPct} · yaban tehlikesi %${c.danger})`
      );
    }
    if (hasWaterNeighbor || (c.terrain !== 'sea' && c.terrain !== 'lake' && c.moisture >= 68)) {
      notes.push(`Tatlı su / kıyı nemi (verimi besliyor, nem %${c.moisture})`);
    }
    if (hasRoadNeighbor && c.terrain !== 'road') {
      notes.push('Kervan yoluna bitişik kolay erişim');
    }
    if (hasForestNeighbor && c.terrain !== 'forest' && c.terrain !== 'sea' && c.terrain !== 'lake') {
      notes.push('Komşu orman sınırı (kereste & av kaynağı)');
    }
    if (c.terrain === 'coast') {
      notes.push(
        c.row <= 8 && c.col < 48
          ? 'Kuzey kıyısı · serin deniz esintisi ve kayalık sahil'
          : 'Doğu falezleri · sert akıntı ve kayalık uçurum'
      );
    }
    if (notes.length === 0) {
      notes.push(`${c.nearestHubName} merkezine ${c.nearestHubDistKm} km mesafe`);
    }
    c.influenceNotes = notes.slice(0, 3);
  }

  const env: WorldHexEnvironment = {
    cells,
    zoneSummaries: new Map<string, HexClusterSummary>(),
    totalLandAreaKm2: 0,
    totalWaterAreaKm2: 0,
    neighborDistKm: HEX_NEIGHBOR_DIST_KM,
    hexAreaKm2: HEX_AREA_KM2,
    analyzedPixels: true,
  };

  for (const c of rawList) {
    if (c.terrain === 'sea' || c.terrain === 'lake') {
      env.totalWaterAreaKm2 += c.areaKm2;
    } else {
      env.totalLandAreaKm2 += c.areaKm2;
    }
  }

  for (const z of zones) {
    const coords = Array.from(z.hexKeys).map((k) => parseHexKey(k));
    env.zoneSummaries.set(z.id, evaluateHexCluster(env, coords, z.name));
  }

  return env;
}

function formatWalkDurationShort(minutes: number): string {
  if (minutes < 60) return `${minutes} dk`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m >= 10 ? `${h} sa ${m} dk` : `${h} sa`;
}

/**
 * Applies live temporary Goblin Camp walking-distance threat & raid probability on top of
 * static terrain metrics without mutating the underlying WorldHexEnvironment cache.
 */
export function applyGoblinCampsToCell(
  cell: HexCellData,
  camps: readonly GoblinCampState[]
): HexCellData {
  if (
    camps.length === 0 ||
    cell.terrain === 'sea' ||
    cell.terrain === 'lake'
  ) {
    return cell;
  }

  let campHere: GoblinCampState | null = null;
  let bestNearby: HexCellData['nearbyCampInfluence'] = null;
  let totalDangerBoost = 0;
  let totalRaidBoost = 0;

  const isSortieVulnerableTarget =
    (cell.terrain === 'road' && cell.zoneId !== 'ic-gol-sandal-hatti') ||
    (cell.terrain === 'farmland' && cell.zoneId !== 'altinova-kuzey-tarlalari') ||
    (cell.terrain === 'settlement' &&
      (cell.zoneId === 'sogutcay' ||
        cell.zoneId === 'basakbuku' ||
        cell.zoneId === 'camliyuva'));

  for (const camp of camps) {
    const distKm = Math.hypot(camp.x - cell.x, camp.y - cell.y) * KM_PER_PX;
    if (camp.col === cell.col && camp.row === cell.row) {
      campHere = camp;
      const dBoost = Math.round(38 + (camp.population / 45) * 18);
      const rBoost = Math.round(48 + (camp.population / 45) * 20);
      totalDangerBoost = Math.max(totalDangerBoost, dBoost);
      totalRaidBoost = Math.max(totalRaidBoost, rBoost);
      bestNearby = {
        campId: camp.id,
        campName: camp.name,
        campCol: camp.col,
        campRow: camp.row,
        distanceKm: 0,
        walkMinutes: 0,
        dangerBoost: dBoost,
        raidBoostPct: rBoost,
      };
      continue;
    }

    if (distKm <= GOBLIN_CAMP_WALK_RADIUS_KM) {
      const falloff = Math.pow(
        1 - distKm / (GOBLIN_CAMP_WALK_RADIUS_KM + 1.1),
        1.15
      );
      const sizeScale = 0.78 + (camp.population / 45) * 0.36;
      const dBoost = Math.max(4, Math.round(42 * falloff * sizeScale));
      const rBoost = Math.max(6, Math.round(50 * falloff * sizeScale));
      totalDangerBoost += dBoost;
      totalRaidBoost += rBoost;

      if (!bestNearby || dBoost > bestNearby.dangerBoost) {
        bestNearby = {
          campId: camp.id,
          campName: camp.name,
          campCol: camp.col,
          campRow: camp.row,
          distanceKm: Number(distKm.toFixed(1)),
          walkMinutes: getWalkMinutesEstimate(distKm, cell.accessibility),
          dangerBoost: dBoost,
          raidBoostPct: rBoost,
        };
      }
    } else if (
      isSortieVulnerableTarget &&
      distKm <= GOBLIN_CAMP_SORTIE_RADIUS_KM
    ) {
      const sortieProgress =
        (distKm - GOBLIN_CAMP_WALK_RADIUS_KM) /
        Math.max(1, GOBLIN_CAMP_SORTIE_RADIUS_KM - GOBLIN_CAMP_WALK_RADIUS_KM);
      const falloff = Math.max(0.24, 1 - sortieProgress * 0.72);
      const sizeScale = 0.8 + (camp.population / 45) * 0.3;
      const dBoost = Math.max(3, Math.round(13 * falloff * sizeScale));
      const rBoost = Math.max(5, Math.round(19 * falloff * sizeScale));
      totalDangerBoost += dBoost;
      totalRaidBoost += rBoost;

      if (!bestNearby || dBoost > bestNearby.dangerBoost) {
        bestNearby = {
          campId: camp.id,
          campName: camp.name,
          campCol: camp.col,
          campRow: camp.row,
          distanceKm: Number(distKm.toFixed(1)),
          walkMinutes: getWalkMinutesEstimate(distKm, cell.accessibility),
          dangerBoost: dBoost,
          raidBoostPct: rBoost,
          isSortie: true,
        };
      }
    }
  }

  if (!campHere && !bestNearby) {
    return cell;
  }

  const patrolMitigation =
    cell.patrolEncounterPct >= 25
      ? clamp((cell.patrolEncounterPct - 18) / 145, 0, 0.48)
      : 0;
  const effectiveDangerBoost = Math.round(totalDangerBoost * (1 - patrolMitigation));
  const effectiveRaidBoost = Math.round(totalRaidBoost * (1 - patrolMitigation * 0.75));

  const nextDanger = Math.round(clamp(cell.danger + effectiveDangerBoost, 2, 96));
  const nextRaidChance = Math.round(
    clamp(cell.raidChancePct + effectiveRaidBoost, 1, 95)
  );

  const dynamicNote = campHere
    ? `Aktif Goblin Kampı (${campHere.name} · ${campHere.population} goblin) — baskın olasılığı %${nextRaidChance}`
    : bestNearby
      ? bestNearby.isSortie
        ? `Gece baskını menzilinde (${bestNearby.campName} · ${bestNearby.distanceKm} km / ~${formatWalkDurationShort(
            bestNearby.walkMinutes
          )}) — baskın %${nextRaidChance}`
        : `Yakın Goblin Kampı (${bestNearby.campName} · ${bestNearby.distanceKm} km / ~${formatWalkDurationShort(
            bestNearby.walkMinutes
          )} yürüyüş) — tehlike +${Math.round(bestNearby.dangerBoost * (1 - patrolMitigation))}, baskın %${nextRaidChance}`
      : null;

  return {
    ...cell,
    danger: nextDanger,
    raidChancePct: nextRaidChance,
    campHere,
    nearbyCampInfluence: bestNearby,
    influenceNotes: dynamicNote
      ? [dynamicNote, ...cell.influenceNotes].slice(0, 3)
      : cell.influenceNotes,
  };
}

const ZONE_TO_ROUTE: Record<string, TradeRouteId> = {
  'basakbuku-sogutcay-yolu': 'basakbuku-sogutcay',
  'sogutcay-altinova-yolu': 'sogutcay-altinova',
  'camliyuva-patikasi': 'altinova-camliyuva',
  'camliyuva-gol-yolu': 'camliyuva-yesilkoru',
  'dogu-kervan-yolu': 'dogu-kervan-yolu',
};

const ZONE_TO_RURAL: Record<string, 'basakbuku' | 'sogutcay' | 'camliyuva'> = {
  basakbuku: 'basakbuku',
  'basakbuku-tarlalari': 'basakbuku',
  sogutcay: 'sogutcay',
  'irmakbuku-tarlalari': 'sogutcay',
  camliyuva: 'camliyuva',
};

/**
 * Applies full live world ecology (goblin camps, season, weather, road integrity,
 * roaming wildlife packs, rural field workers, and renewable forest herb state)
 * on top of static hex metrics without mutating the cached WorldHexEnvironment.
 */
export function applyLivingWorldToCell(
  cell: HexCellData,
  economy: WorldEconomyState
): HexCellData {
  const withCamps = applyGoblinCampsToCell(cell, economy.goblinCamps);
  const cal = getGameCalendar(economy.lastSimMinutes);
  const wMeta = WEATHER_META[economy.weather];

  let nextFertility = withCamps.fertility;
  let nextMoisture = withCamps.moisture;
  let nextAccessibility = withCamps.accessibility;
  let nextDanger = withCamps.danger;

  if (withCamps.terrain !== 'sea' && withCamps.terrain !== 'lake') {
    const seasonFertDelta =
      cal.season === 'winter'
        ? withCamps.terrain === 'farmland'
          ? -24
          : -14
        : cal.season === 'autumn'
          ? -5
          : cal.season === 'summer'
            ? 4
            : 2;
    const rainFertBoost = economy.weather === 'rain' ? 4 : economy.weather === 'snow' ? -8 : 0;
    nextFertility = Math.round(clamp(nextFertility + seasonFertDelta + rainFertBoost, 2, 100));

    nextMoisture = Math.round(clamp(nextMoisture + wMeta.moistureDelta, 6, 100));

    const snowHighlandDrag =
      (economy.weather === 'snow' || cal.season === 'winter') && withCamps.elevationM >= 950
        ? -12
        : 0;
    const pavedResilience = withCamps.terrain === 'settlement' ? 0.35 : 1.0;
    nextAccessibility = Math.round(
      clamp(nextAccessibility + (wMeta.accessDelta + snowHighlandDrag) * pavedResilience, 4, 100)
    );
  }

  let roadConditionLabel: string | undefined;
  let roadIntegrityPct: number | undefined;
  const routeId = withCamps.zoneId ? ZONE_TO_ROUTE[withCamps.zoneId] : undefined;
  if (routeId && economy.roadCondition[routeId]) {
    const rc = economy.roadCondition[routeId];
    roadConditionLabel = rc.label;
    roadIntegrityPct = Math.round(rc.integrityPct);
    if (rc.integrityPct < 82) {
      nextAccessibility = Math.round(
        clamp(nextAccessibility - (82 - rc.integrityPct) * 0.45, 10, 100)
      );
    }
  }

  const ruralId = withCamps.zoneId ? ZONE_TO_RURAL[withCamps.zoneId] : undefined;
  const ruralWorkNote = ruralId ? economy.ruralWork[ruralId]?.statusLabel : undefined;

  const wildlifeNearby: NonNullable<HexCellData['wildlifeNearby']> = [];
  if (withCamps.terrain !== 'sea' && withCamps.terrain !== 'lake') {
    for (const w of economy.wildlifeGroups) {
      const dKm = hexDistanceKm({ col: w.col, row: w.row }, { col: withCamps.col, row: withCamps.row });
      if (dKm <= 8.5) {
        wildlifeNearby.push({
          name: w.name,
          category: w.category,
          count: w.count,
          distanceKm: Number(dKm.toFixed(1)),
          statusNote: w.statusNote,
        });
        if (w.category === 'predator' && economy.lastSimMinutes >= w.calmUntilMinutes) {
          const proximity = 1 - dKm / 9.2;
          const hungerScale = 0.65 + (w.hunger / 100) * 0.6;
          const patrolFactor = clamp(1 - withCamps.patrolEncounterPct / 130, 0.35, 1.0);
          nextDanger = Math.round(
            clamp(nextDanger + Math.round(13 * proximity * hungerScale * patrolFactor), 2, 98)
          );
        }
      }
    }
    wildlifeNearby.sort((a, b) => a.distanceKm - b.distanceKm);
  }

  const herbRichnessPct =
    withCamps.terrain === 'forest'
      ? Math.round((economy.hexHerbRichness[withCamps.key] ?? 1.0) * 100)
      : undefined;

  const extraNotes: string[] = [];
  if (roadConditionLabel && roadIntegrityPct !== undefined) {
    extraNotes.push(`Yol zemini: ${roadConditionLabel} (%${roadIntegrityPct})`);
  }
  if (ruralWorkNote) {
    extraNotes.push(ruralWorkNote);
  }
  if (wildlifeNearby.length > 0) {
    const topW = wildlifeNearby[0];
    extraNotes.push(
      `${topW.name} (${topW.distanceKm === 0 ? 'bu mazgalda' : `${topW.distanceKm} km`} · ${topW.statusNote})`
    );
  }
  if (herbRichnessPct !== undefined && herbRichnessPct < 85) {
    extraNotes.push(`Orman şifa otu dokusu: %${herbRichnessPct} (yenileniyor)`);
  }

  return {
    ...withCamps,
    fertility: nextFertility,
    moisture: nextMoisture,
    accessibility: nextAccessibility,
    danger: nextDanger,
    weatherLabel: `${cal.seasonLabel} · ${wMeta.label}`,
    roadConditionLabel,
    roadIntegrityPct,
    wildlifeNearby: wildlifeNearby.length > 0 ? wildlifeNearby : undefined,
    ruralWorkNote,
    herbRichnessPct,
    influenceNotes:
      extraNotes.length > 0
        ? [...extraNotes, ...withCamps.influenceNotes].slice(0, 4)
        : withCamps.influenceNotes,
  };
}

export function evaluateHexCluster(
  env: WorldHexEnvironment,
  coords: HexCoord[],
  label = 'Seçili Bölge',
  campsOrEconomy: readonly GoblinCampState[] | WorldEconomyState = []
): HexClusterSummary {
  const isEconomy = !Array.isArray(campsOrEconomy);
  const economy = isEconomy ? (campsOrEconomy as WorldEconomyState) : null;
  const goblinCamps = isEconomy ? [] : (campsOrEconomy as readonly GoblinCampState[]);

  const uniqueKeys = new Set<string>();
  const clusterCells: HexCellData[] = [];
  for (const c of coords) {
    const k = hexKey(c.col, c.row);
    if (uniqueKeys.has(k)) continue;
    uniqueKeys.add(k);
    const cell = env.cells.get(k);
    if (cell) {
      clusterCells.push(
        economy
          ? applyLivingWorldToCell(cell, economy)
          : applyGoblinCampsToCell(cell, goblinCamps)
      );
    }
  }

  if (clusterCells.length === 0) {
    return {
      label,
      hexCount: 0,
      areaKm2: 0,
      areaHectares: 0,
      perimeterKm: 0,
      neighborStepKm: HEX_NEIGHBOR_DIST_KM,
      dominantTerrain: 'plains',
      dominantTerrainLabel: TERRAIN_META.plains.label,
      terrainBreakdown: [],
      avgElevationM: 0,
      minElevationM: 0,
      maxElevationM: 0,
      avgSlopeM: 0,
      avgFertility: 0,
      avgMoisture: 0,
      avgForestCover: 0,
      avgAccessibility: 0,
      avgDanger: 0,
      avgRaidChancePct: 0,
      avgPatrolEncounterPct: 0,
      avgSettlementInfluence: 0,
      nearestHubName: '-',
      nearestHubDistKm: 0,
      borderingZones: [],
      influenceNotes: [],
      activeCamps: [],
      summaryText: 'Henüz alan seçilmedi.',
    };
  }

  let elevSum = 0;
  let minElev = Infinity;
  let maxElev = -Infinity;
  let slopeSum = 0;
  let fertSum = 0;
  let moistSum = 0;
  let forestSum = 0;
  let accessSum = 0;
  let dangerSum = 0;
  let raidSum = 0;
  let patrolSum = 0;
  let infSum = 0;
  let exposedEdges = 0;
  let bestHubName = clusterCells[0].nearestHubName;
  let bestHubDist = Infinity;

  const terrainCounts = new Map<TerrainKind, number>();
  const borderingZoneMap = new Map<string, string>();
  const collectedNotes = new Set<string>();
  const clusterCampsMap = new Map<number, GoblinCampState>();

  for (const cell of clusterCells) {
    elevSum += cell.elevationM;
    if (cell.elevationM < minElev) minElev = cell.elevationM;
    if (cell.elevationM > maxElev) maxElev = cell.elevationM;
    slopeSum += cell.avgNeighborSlopeM;
    fertSum += cell.fertility;
    moistSum += cell.moisture;
    forestSum += cell.forestCover;
    accessSum += cell.accessibility;
    dangerSum += cell.danger;
    raidSum += cell.raidChancePct;
    patrolSum += cell.patrolEncounterPct;
    infSum += cell.settlementInfluence;
    if (cell.campHere) {
      clusterCampsMap.set(cell.campHere.id, cell.campHere);
    }

    if (cell.nearestHubDistKm < bestHubDist) {
      bestHubDist = cell.nearestHubDistKm;
      bestHubName = cell.nearestHubName;
    }

    terrainCounts.set(cell.terrain, (terrainCounts.get(cell.terrain) ?? 0) + 1);
    for (const nNote of cell.influenceNotes) {
      collectedNotes.add(nNote);
    }

    // Count exposed outer boundary edges & collect bordering named regions
    let inClusterNeighbors = 0;
    for (const nb of cell.neighbors) {
      const nbKey = hexKey(nb.col, nb.row);
      if (uniqueKeys.has(nbKey)) {
        inClusterNeighbors++;
      } else {
        const nbCell = env.cells.get(nbKey);
        if (nbCell?.zoneId && nbCell.zoneName) {
          borderingZoneMap.set(nbCell.zoneId, nbCell.zoneName);
        }
      }
    }
    exposedEdges += 6 - inClusterNeighbors;
  }

  const n = clusterCells.length;
  const areaKm2 = n * HEX_AREA_KM2;
  const areaHectares = n * HEX_AREA_HECTARES;
  const perimeterKm = exposedEdges * HEX_EDGE_KM;

  const terrainBreakdown = Array.from(terrainCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([kind, count]) => ({
      kind,
      label: TERRAIN_META[kind].label,
      pct: Math.round((count / n) * 100),
    }));

  const dominantTerrain = terrainBreakdown[0]?.kind ?? 'plains';
  const dominantTerrainLabel = TERRAIN_META[dominantTerrain].label;

  const avgElevationM = Math.round(elevSum / n);
  const avgSlopeM = Math.round(slopeSum / n);
  const avgFertility = Math.round(fertSum / n);
  const avgMoisture = Math.round(moistSum / n);
  const avgForestCover = Math.round(forestSum / n);
  const avgAccessibility = Math.round(accessSum / n);
  const avgDanger = Math.round(dangerSum / n);
  const avgRaidChancePct = Math.round(raidSum / n);
  const avgPatrolEncounterPct = Math.round(patrolSum / n);
  const avgSettlementInfluence = Math.round(infSum / n);
  const activeCamps = Array.from(clusterCampsMap.values());

  const borderingZones = Array.from(borderingZoneMap.entries())
    .slice(0, 4)
    .map(([id, name]) => ({ id, name }));

  const summaryParts: string[] = [];
  summaryParts.push(`${areaKm2.toFixed(1)} km² (${n} mazgal)`);
  if (activeCamps.length > 0) {
    summaryParts.push(`${activeCamps.length} geçici goblin kampı`);
  }
  if (avgDanger >= 65) summaryParts.push('yüksek goblin/yaban tehlikesi');
  else if (avgFertility >= 70) summaryParts.push('yüksek tarım verimliliği');
  else if (avgForestCover >= 55) summaryParts.push('yoğun orman örtüsü');
  else if (avgAccessibility >= 80) summaryParts.push('kolay ulaşım hattı');
  if (borderingZones.length > 0) {
    summaryParts.push(`sınır: ${borderingZones.map((b) => b.name).join(', ')}`);
  }

  const wildlifeSightings = Array.from(
    new Set(
      clusterCells.flatMap((c) =>
        (c.wildlifeNearby ?? []).map((w) => `${w.name} (${w.count})`)
      )
    )
  ).slice(0, 3);

  return {
    label,
    hexCount: n,
    areaKm2,
    areaHectares,
    perimeterKm,
    neighborStepKm: HEX_NEIGHBOR_DIST_KM,
    dominantTerrain,
    dominantTerrainLabel,
    terrainBreakdown,
    avgElevationM,
    minElevationM: Math.round(minElev),
    maxElevationM: Math.round(maxElev),
    avgSlopeM,
    avgFertility,
    avgMoisture,
    avgForestCover,
    avgAccessibility,
    avgDanger,
    avgRaidChancePct,
    avgPatrolEncounterPct,
    avgSettlementInfluence,
    nearestHubName: bestHubName,
    nearestHubDistKm: Number(bestHubDist.toFixed(1)),
    borderingZones,
    influenceNotes: Array.from(collectedNotes).slice(0, 4),
    activeCamps,
    weatherLabel: clusterCells[0]?.weatherLabel,
    wildlifeSightings: wildlifeSightings.length > 0 ? wildlifeSightings : undefined,
    summaryText: summaryParts.join(' · '),
  };
}
