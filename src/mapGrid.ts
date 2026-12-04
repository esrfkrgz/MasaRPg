export const MAP_WIDTH = 2752;
export const MAP_HEIGHT = 1536;

// Small pointy-top hex radius in map-image coordinate space (2752 x 1536)
export const HEX_RADIUS = 22;

const SQRT3 = Math.sqrt(3);
export const HEX_WIDTH = SQRT3 * HEX_RADIUS;
export const ROW_STEP = 1.5 * HEX_RADIUS;

// World scale anchored to Söğütçay ↔ Altınova (~392 px = 27 km = 1 loaded-wagon walking day)
export const REFERENCE_ROAD_PX = 392;
export const REFERENCE_ROAD_KM = 27;
export const KM_PER_PX = REFERENCE_ROAD_KM / REFERENCE_ROAD_PX;
export const HEX_RADIUS_KM = HEX_RADIUS * KM_PER_PX;
export const HEX_NEIGHBOR_DIST_PX = HEX_WIDTH;
export const HEX_NEIGHBOR_DIST_KM = HEX_NEIGHBOR_DIST_PX * KM_PER_PX;
export const HEX_AREA_KM2 = ((3 * SQRT3) / 2) * HEX_RADIUS_KM * HEX_RADIUS_KM;
export const HEX_AREA_HECTARES = HEX_AREA_KM2 * 100;
export const HEX_EDGE_KM = HEX_RADIUS_KM;

export const GRID_COLS = Math.ceil(MAP_WIDTH / HEX_WIDTH) + 1;
export const GRID_ROWS = Math.ceil(MAP_HEIGHT / ROW_STEP) + 1;

export interface HexCoord {
  col: number;
  row: number;
}

export interface HexNeighborLink {
  col: number;
  row: number;
  dirLabel: string;
  distancePx: number;
  distanceKm: number;
}

export function hexKey(col: number, row: number): string {
  return `${col},${row}`;
}

export function parseHexKey(key: string): HexCoord {
  const [c, r] = key.split(',').map(Number);
  return { col: c, row: r };
}

export function hexToCenter(col: number, row: number): { x: number; y: number } {
  const x = col * HEX_WIDTH + (row & 1 ? HEX_WIDTH / 2 : 0);
  const y = row * ROW_STEP;
  return { x, y };
}

export function hexDistanceKm(a: HexCoord, b: HexCoord): number {
  const pa = hexToCenter(a.col, a.row);
  const pb = hexToCenter(b.col, b.row);
  return Math.hypot(pb.x - pa.x, pb.y - pa.y) * KM_PER_PX;
}

const EVEN_ROW_NEIGHBORS: [number, number, string][] = [
  [1, 0, 'Doğu'],
  [0, -1, 'Kuzeydoğu'],
  [-1, -1, 'Kuzeybatı'],
  [-1, 0, 'Batı'],
  [-1, 1, 'Güneybatı'],
  [0, 1, 'Güneydoğu'],
];

const ODD_ROW_NEIGHBORS: [number, number, string][] = [
  [1, 0, 'Doğu'],
  [1, -1, 'Kuzeydoğu'],
  [0, -1, 'Kuzeybatı'],
  [-1, 0, 'Batı'],
  [0, 1, 'Güneybatı'],
  [1, 1, 'Güneydoğu'],
];

export function getHexNeighbors(col: number, row: number): HexNeighborLink[] {
  const deltas = (row & 1) === 1 ? ODD_ROW_NEIGHBORS : EVEN_ROW_NEIGHBORS;
  const c = hexToCenter(col, row);
  const out: HexNeighborLink[] = [];
  for (const [dc, dr, dirLabel] of deltas) {
    const nc = col + dc;
    const nr = row + dr;
    if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
    const n = hexToCenter(nc, nr);
    const distancePx = Math.hypot(n.x - c.x, n.y - c.y);
    out.push({
      col: nc,
      row: nr,
      dirLabel,
      distancePx,
      distanceKm: distancePx * KM_PER_PX,
    });
  }
  return out;
}

export function getHexVertices(cx: number, cy: number, radius = HEX_RADIUS): [number, number][] {
  const vertices: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    vertices.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
  }
  return vertices;
}

export function pixelToHex(x: number, y: number): HexCoord | null {
  const q = ((SQRT3 / 3) * x - (1 / 3) * y) / HEX_RADIUS;
  const r = ((2 / 3) * y) / HEX_RADIUS;

  const cx = q;
  const cz = r;
  const cy = -cx - cz;

  let rx = Math.round(cx);
  let ry = Math.round(cy);
  let rz = Math.round(cz);

  const dx = Math.abs(rx - cx);
  const dy = Math.abs(ry - cy);
  const dz = Math.abs(rz - cz);

  if (dx > dy && dx > dz) {
    rx = -ry - rz;
  } else if (dy > dz) {
    ry = -rx - rz;
  } else {
    rz = -rx - ry;
  }

  const col = rx + Math.floor((rz - (rz & 1)) / 2);
  const row = rz;

  if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) {
    return null;
  }

  return { col, row };
}

export function getHexesInRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): HexCoord[] {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  const minRow = Math.max(0, Math.floor((minY - HEX_RADIUS) / ROW_STEP));
  const maxRow = Math.min(GRID_ROWS - 1, Math.ceil((maxY + HEX_RADIUS) / ROW_STEP));
  const minCol = Math.max(0, Math.floor((minX - HEX_WIDTH) / HEX_WIDTH));
  const maxCol = Math.min(GRID_COLS - 1, Math.ceil((maxX + HEX_WIDTH) / HEX_WIDTH));

  const hits: HexCoord[] = [];
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const { x, y } = hexToCenter(col, row);
      if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
        hits.push({ col, row });
      }
    }
  }
  return hits;
}

export function sortHexKeys(keys: Iterable<string>): string[] {
  return Array.from(keys).sort((a, b) => {
    const ha = parseHexKey(a);
    const hb = parseHexKey(b);
    return ha.row !== hb.row ? ha.row - hb.row : ha.col - hb.col;
  });
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PolygonBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
}

/**
 * Merges a group of hexes by canceling all shared interior edges and chaining
 * the remaining outer/hole edges into closed perimeter polygon loops (largest outer loop first).
 */
export function extractMergedHexBoundaryLoops(hexes: HexCoord[]): Point2D[][] {
  const keyOf = (x: number, y: number) =>
    `${Math.round(x * 10)},${Math.round(y * 10)}`;

  interface DirEdge {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    aKey: string;
    bKey: string;
  }

  const edgeMap = new Map<string, DirEdge>();

  for (const hex of hexes) {
    const { x, y } = hexToCenter(hex.col, hex.row);
    const verts = getHexVertices(x, y, HEX_RADIUS);
    for (let i = 0; i < 6; i++) {
      const [ax, ay] = verts[i];
      const [bx, by] = verts[(i + 1) % 6];
      const aKey = keyOf(ax, ay);
      const bKey = keyOf(bx, by);
      const reverseKey = `${bKey}->${aKey}`;
      if (edgeMap.has(reverseKey)) {
        edgeMap.delete(reverseKey);
      } else {
        edgeMap.set(`${aKey}->${bKey}`, { ax, ay, bx, by, aKey, bKey });
      }
    }
  }

  const nextByStart = new Map<string, DirEdge[]>();
  for (const edge of edgeMap.values()) {
    const list = nextByStart.get(edge.aKey);
    if (list) list.push(edge);
    else nextByStart.set(edge.aKey, [edge]);
  }

  const unvisited = new Map<string, DirEdge>();
  for (const edge of edgeMap.values()) {
    unvisited.set(`${edge.aKey}->${edge.bKey}`, edge);
  }

  const loops: Point2D[][] = [];
  while (unvisited.size > 0) {
    const firstKey = unvisited.keys().next().value as string | undefined;
    if (!firstKey) break;
    let curr: DirEdge | undefined = unvisited.get(firstKey);
    const loop: Point2D[] = [];
    while (curr && unvisited.has(`${curr.aKey}->${curr.bKey}`)) {
      unvisited.delete(`${curr.aKey}->${curr.bKey}`);
      loop.push({ x: curr.ax, y: curr.ay });
      const candidates: DirEdge[] = nextByStart.get(curr.bKey) ?? [];
      curr = candidates.find((e) => unvisited.has(`${e.aKey}->${e.bKey}`));
    }
    if (loop.length >= 3) {
      loops.push(loop);
    }
  }

  loops.sort((a, b) => b.length - a.length);
  return loops;
}

/**
 * Merges a contiguous group of hexes by canceling all shared interior edges
 * and chaining the outer perimeter polygon.
 */
export function extractMergedHexBoundary(hexes: HexCoord[]): Point2D[] {
  return extractMergedHexBoundaryLoops(hexes)[0] ?? [];
}

export function getPolygonBounds(poly: Point2D[]): PolygonBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function pointInPolygon(px: number, py: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
