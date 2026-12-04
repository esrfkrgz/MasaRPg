import { MergedMapZone } from './cityPatch';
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
  avgSettlementInfluence: number;
  nearestHubName: string;
  nearestHubDistKm: number;
  borderingZones: { id: string; name: string }[];
  influenceNotes: string[];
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
  { id: 'altinova', name: 'Altınova', col: 7, row: 24, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 6, dangerStrength: 0 },
  { id: 'yesilkoru', name: 'Yeşilkoru', col: 51, row: 20, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 6, dangerStrength: 0 },
  { id: 'camliyuva', name: 'Çamlıyuva', col: 12, row: 40, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 5, dangerStrength: 0 },
  { id: 'basakbuku', name: 'Başakbükü', col: 7, row: 6, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 4, dangerStrength: 0 },
  { id: 'sogutcay', name: 'Söğütçay', col: 3, row: 13, x: 0, y: 0, isDangerSource: false, patrolRadiusHex: 4, dangerStrength: 0 },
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
        c.settlementInfluence = c.zoneId === 'goblin-ini' ? 0 : 100;
        break;
      case 'road':
        c.moisture = 42;
        c.fertility = 44;
        c.accessibility = 95;
        c.danger = 10;
        c.settlementInfluence = 55;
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

  // 2) Civilized settlement & road patrol influence (5 passes = ~13 km reach)
  for (let pass = 0; pass < 5; pass++) {
    const nextInf = new Map<string, number>();
    for (const c of rawList) {
      if (c.terrain === 'settlement' && c.zoneId !== 'goblin-ini') {
        nextInf.set(c.key, 100);
        continue;
      }
      let best = c.settlementInfluence;
      for (const n of c.neighbors) {
        const nc = cells.get(hexKey(n.col, n.row));
        if (!nc) continue;
        const stepDecay =
          c.terrain === 'road'
            ? 0.88
            : c.terrain === 'plains' || c.terrain === 'farmland'
              ? 0.76
              : c.terrain === 'mountain' || c.terrain === 'alpine'
                ? 0.52
                : 0.66;
        best = Math.max(best, nc.settlementInfluence * stepDecay);
      }
      nextInf.set(c.key, clamp(best, 0, 100));
    }
    for (const c of rawList) {
      c.settlementInfluence = nextInf.get(c.key) ?? c.settlementInfluence;
    }
  }

  // 3) Goblin & wild danger radiation (4 passes = ~10.5 km reach, buffered by civilized patrols)
  for (let pass = 0; pass < 4; pass++) {
    const nextDanger = new Map<string, number>();
    for (const c of rawList) {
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
      // Civilized patrol aura pushes back external danger on roads & settled plains
      const patrolSuppression = c.settlementInfluence * 0.44;
      const blended =
        c.zoneId === 'goblin-vadisi'
          ? Math.max(76, radiated)
          : clamp(radiated - patrolSuppression, 2, 95);
      nextDanger.set(c.key, blended);
    }
    for (const c of rawList) {
      c.danger = nextDanger.get(c.key) ?? c.danger;
    }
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
    c.forestCover = Math.round(c.forestCover);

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
    if (hasWaterNeighbor || (c.terrain !== 'sea' && c.terrain !== 'lake' && c.moisture >= 68)) {
      notes.push(`Tatlı su / kıyı nemi (verimi besliyor, nem %${c.moisture})`);
    }
    if (c.settlementInfluence >= 45 && c.zoneId !== 'goblin-ini') {
      notes.push(`${c.nearestHubName} devriye & lojistik etkisi (%${c.settlementInfluence})`);
    } else if (hasRoadNeighbor && c.terrain !== 'road') {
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

export function evaluateHexCluster(
  env: WorldHexEnvironment,
  coords: HexCoord[],
  label = 'Seçili Bölge'
): HexClusterSummary {
  const uniqueKeys = new Set<string>();
  const clusterCells: HexCellData[] = [];
  for (const c of coords) {
    const k = hexKey(c.col, c.row);
    if (uniqueKeys.has(k)) continue;
    uniqueKeys.add(k);
    const cell = env.cells.get(k);
    if (cell) clusterCells.push(cell);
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
      avgSettlementInfluence: 0,
      nearestHubName: '-',
      nearestHubDistKm: 0,
      borderingZones: [],
      influenceNotes: [],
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
  let infSum = 0;
  let exposedEdges = 0;
  let bestHubName = clusterCells[0].nearestHubName;
  let bestHubDist = Infinity;

  const terrainCounts = new Map<TerrainKind, number>();
  const borderingZoneMap = new Map<string, string>();
  const collectedNotes = new Set<string>();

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
    infSum += cell.settlementInfluence;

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
  const avgSettlementInfluence = Math.round(infSum / n);

  const borderingZones = Array.from(borderingZoneMap.entries())
    .slice(0, 4)
    .map(([id, name]) => ({ id, name }));

  const summaryParts: string[] = [];
  summaryParts.push(`${areaKm2.toFixed(1)} km² (${n} mazgal)`);
  if (avgDanger >= 65) summaryParts.push('yüksek goblin/yaban tehlikesi');
  else if (avgFertility >= 70) summaryParts.push('yüksek tarım verimliliği');
  else if (avgForestCover >= 55) summaryParts.push('yoğun orman örtüsü');
  else if (avgAccessibility >= 80) summaryParts.push('kolay ulaşım hattı');
  if (borderingZones.length > 0) {
    summaryParts.push(`sınır: ${borderingZones.map((b) => b.name).join(', ')}`);
  }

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
    avgSettlementInfluence,
    nearestHubName: bestHubName,
    nearestHubDistKm: Number(bestHubDist.toFixed(1)),
    borderingZones,
    influenceNotes: Array.from(collectedNotes).slice(0, 3),
    summaryText: summaryParts.join(' · '),
  };
}
