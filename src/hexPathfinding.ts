import {
  GRID_COLS,
  GRID_ROWS,
  HEX_NEIGHBOR_DIST_KM,
  KM_PER_PX,
  getHexNeighbors,
  hexKey,
  hexToCenter,
  pixelToHex,
} from './mapGrid';
import { NAMED_REGIONS, WALLED_CITIES } from './worldData';
import { getAtlasHexSample } from './worldTerrainAtlas';

export interface Waypoint {
  x: number;
  y: number;
}

export interface OverlandPathResult {
  waypoints: Waypoint[];
  distanceKm: number;
  effectiveCostKm: number;
}

const TOTAL_HEXES = GRID_COLS * GRID_ROWS;
let cachedMovementCost: Float32Array | null = null;

function idxOf(col: number, row: number): number {
  return row * GRID_COLS + col;
}

/**
 * Builds and caches a static movement-cost grid over all 74x48 hexes.
 * Roads and farmlands are fast; forests and rivers add friction; mountains are slow;
 * sea and lake hexes are impassable (Infinity) so overland parties skirt coastlines & lakeshores.
 */
function getMovementCostTable(): Float32Array {
  if (cachedMovementCost) return cachedMovementCost;

  const table = new Float32Array(TOTAL_HEXES);
  const roadSet = new Set<string>();
  const farmlandSet = new Set<string>();
  const riverSet = new Set<string>();
  const settlementSet = new Set<string>();

  for (const city of WALLED_CITIES) {
    for (const h of city.hexes) {
      settlementSet.add(hexKey(h.col, h.row));
    }
  }
  for (const region of NAMED_REGIONS) {
    for (const h of region.hexes) {
      const k = hexKey(h.col, h.row);
      if (region.kind === 'road' && region.id !== 'ic-gol-sandal-hatti') {
        roadSet.add(k);
      } else if (region.kind === 'farmland') {
        farmlandSet.add(k);
      } else if (region.kind === 'river') {
        riverSet.add(k);
      }
    }
  }

  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const k = hexKey(col, row);
      const atlas = getAtlasHexSample(col, row);
      const idx = idxOf(col, row);

      if (atlas.baseCode === 'S' || atlas.baseCode === 'L') {
        table[idx] = Infinity;
        continue;
      }

      if (roadSet.has(k)) {
        table[idx] = 0.44;
      } else if (settlementSet.has(k) || farmlandSet.has(k)) {
        table[idx] = 0.62;
      } else if (riverSet.has(k)) {
        table[idx] = 1.45;
      } else if (atlas.baseCode === 'P') {
        table[idx] = 0.78;
      } else if (atlas.baseCode === 'F') {
        table[idx] = 1.18 + (atlas.forestCover / 100) * 0.38;
      } else if (atlas.baseCode === 'M') {
        table[idx] = 2.15;
      } else if (atlas.baseCode === 'A') {
        table[idx] = 6.5;
      } else {
        table[idx] = 1.0;
      }
    }
  }

  cachedMovementCost = table;
  return table;
}

function findNearestPassableHex(
  col: number,
  row: number,
  costs: Float32Array
): { col: number; row: number } {
  const c0 = Math.max(0, Math.min(GRID_COLS - 1, Math.round(col)));
  const r0 = Math.max(0, Math.min(GRID_ROWS - 1, Math.round(row)));
  if (Number.isFinite(costs[idxOf(c0, r0)])) {
    return { col: c0, row: r0 };
  }

  const visited = new Uint8Array(TOTAL_HEXES);
  const queue: { col: number; row: number }[] = [{ col: c0, row: r0 }];
  visited[idxOf(c0, r0)] = 1;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const nb of getHexNeighbors(cur.col, cur.row)) {
      const ni = idxOf(nb.col, nb.row);
      if (visited[ni]) continue;
      if (Number.isFinite(costs[ni])) {
        return { col: nb.col, row: nb.row };
      }
      visited[ni] = 1;
      queue.push({ col: nb.col, row: nb.row });
    }
  }
  return { col: c0, row: r0 };
}

/**
 * Computes a terrain-weighted A* overland hex path between two coordinates.
 * Prefers roads and open plains, detours around sea/lake water, and reflects real
 * terrain friction in `effectiveCostKm`.
 */
export function findOverlandHexPath(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): OverlandPathResult {
  const costs = getMovementCostTable();
  const rawStart = pixelToHex(fromX, fromY) ?? { col: 7, row: 24 };
  const rawGoal = pixelToHex(toX, toY) ?? { col: 7, row: 24 };
  const start = findNearestPassableHex(rawStart.col, rawStart.row, costs);
  const goal = findNearestPassableHex(rawGoal.col, rawGoal.row, costs);

  const startIdx = idxOf(start.col, start.row);
  const goalIdx = idxOf(goal.col, goal.row);

  if (startIdx === goalIdx) {
    const distKm = Math.hypot(toX - fromX, toY - fromY) * KM_PER_PX;
    return {
      waypoints: [
        { x: fromX, y: fromY },
        { x: toX, y: toY },
      ],
      distanceKm: distKm,
      effectiveCostKm: Math.max(0.5, distKm),
    };
  }

  const gScore = new Float32Array(TOTAL_HEXES);
  const fScore = new Float32Array(TOTAL_HEXES);
  const cameFrom = new Int32Array(TOTAL_HEXES);
  const closed = new Uint8Array(TOTAL_HEXES);
  const inOpen = new Uint8Array(TOTAL_HEXES);

  gScore.fill(Infinity);
  fScore.fill(Infinity);
  cameFrom.fill(-1);

  const goalCenter = hexToCenter(goal.col, goal.row);
  const startCenter = hexToCenter(start.col, start.row);
  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(goalCenter.x - startCenter.x, goalCenter.y - startCenter.y) * KM_PER_PX * 0.44;

  const open: number[] = [startIdx];
  inOpen[startIdx] = 1;

  let found = false;
  while (open.length > 0) {
    let bestPos = 0;
    let current = open[0];
    let bestF = fScore[current];
    for (let i = 1; i < open.length; i++) {
      const node = open[i];
      if (fScore[node] < bestF) {
        bestF = fScore[node];
        current = node;
        bestPos = i;
      }
    }

    if (current === goalIdx) {
      found = true;
      break;
    }

    open[bestPos] = open[open.length - 1];
    open.pop();
    inOpen[current] = 0;
    closed[current] = 1;

    const curCol = current % GRID_COLS;
    const curRow = Math.floor(current / GRID_COLS);
    const curCost = costs[current];

    for (const nb of getHexNeighbors(curCol, curRow)) {
      const nbIdx = idxOf(nb.col, nb.row);
      if (closed[nbIdx]) continue;
      const nbTerrainCost = costs[nbIdx];
      if (!Number.isFinite(nbTerrainCost)) continue;

      const stepCost = HEX_NEIGHBOR_DIST_KM * ((curCost + nbTerrainCost) * 0.5);
      const tentativeG = gScore[current] + stepCost;
      if (tentativeG < gScore[nbIdx]) {
        cameFrom[nbIdx] = current;
        gScore[nbIdx] = tentativeG;
        const nbCenter = hexToCenter(nb.col, nb.row);
        const hKm = Math.hypot(goalCenter.x - nbCenter.x, goalCenter.y - nbCenter.y) * KM_PER_PX;
        fScore[nbIdx] = tentativeG + hKm * 0.44;
        if (!inOpen[nbIdx]) {
          open.push(nbIdx);
          inOpen[nbIdx] = 1;
        }
      }
    }
  }

  if (!found) {
    const distKm = Math.hypot(toX - fromX, toY - fromY) * KM_PER_PX;
    return {
      waypoints: [
        { x: fromX, y: fromY },
        { x: toX, y: toY },
      ],
      distanceKm: distKm,
      effectiveCostKm: Math.max(1, distKm * 1.15),
    };
  }

  const hexIndices: number[] = [];
  let trace = goalIdx;
  while (trace !== -1) {
    hexIndices.push(trace);
    trace = cameFrom[trace];
  }
  hexIndices.reverse();

  const waypoints: Waypoint[] = [{ x: fromX, y: fromY }];
  for (let i = 1; i < hexIndices.length - 1; i++) {
    const c = hexIndices[i] % GRID_COLS;
    const r = Math.floor(hexIndices[i] / GRID_COLS);
    const pt = hexToCenter(c, r);
    waypoints.push({ x: pt.x, y: pt.y });
  }
  waypoints.push({ x: toX, y: toY });

  let distanceKm = 0;
  for (let i = 1; i < waypoints.length; i++) {
    distanceKm +=
      Math.hypot(waypoints[i].x - waypoints[i - 1].x, waypoints[i].y - waypoints[i - 1].y) *
      KM_PER_PX;
  }

  return {
    waypoints,
    distanceKm: Number(distanceKm.toFixed(2)),
    effectiveCostKm: Number(Math.max(0.8, gScore[goalIdx]).toFixed(2)),
  };
}

/**
 * Evaluates a position along a polyline of waypoints at normalized progress `t` in [0, 1].
 */
export function samplePolylineAt(
  waypoints: readonly Waypoint[] | undefined,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  t: number
): Waypoint {
  const clampedT = Math.max(0, Math.min(1, t));
  if (!waypoints || waypoints.length < 2) {
    return {
      x: originX + (targetX - originX) * clampedT,
      y: originY + (targetY - originY) * clampedT,
    };
  }

  if (clampedT <= 0) return waypoints[0];
  if (clampedT >= 1) return waypoints[waypoints.length - 1];

  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 1; i < waypoints.length; i++) {
    const len = Math.hypot(
      waypoints[i].x - waypoints[i - 1].x,
      waypoints[i].y - waypoints[i - 1].y
    );
    segLens.push(len);
    totalLen += len;
  }

  if (totalLen <= 0.001) return waypoints[waypoints.length - 1];

  let targetDist = clampedT * totalLen;
  for (let i = 0; i < segLens.length; i++) {
    const segLen = segLens[i];
    if (targetDist <= segLen || i === segLens.length - 1) {
      const localT = segLen > 0.001 ? Math.max(0, Math.min(1, targetDist / segLen)) : 0;
      const a = waypoints[i];
      const b = waypoints[i + 1];
      return {
        x: a.x + (b.x - a.x) * localT,
        y: a.y + (b.y - a.y) * localT,
      };
    }
    targetDist -= segLen;
  }

  return waypoints[waypoints.length - 1];
}

/**
 * Returns the remaining polyline starting from the interpolated current point at `t`
 * through the rest of the waypoints toward the destination.
 */
export function getRemainingWaypoints(
  waypoints: readonly Waypoint[] | undefined,
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  t: number
): Waypoint[] {
  const clampedT = Math.max(0, Math.min(1, t));
  if (!waypoints || waypoints.length < 2) {
    const cur = {
      x: originX + (targetX - originX) * clampedT,
      y: originY + (targetY - originY) * clampedT,
    };
    return [cur, { x: targetX, y: targetY }];
  }

  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 1; i < waypoints.length; i++) {
    const len = Math.hypot(
      waypoints[i].x - waypoints[i - 1].x,
      waypoints[i].y - waypoints[i - 1].y
    );
    segLens.push(len);
    totalLen += len;
  }
  if (totalLen <= 0.001) return [waypoints[0], waypoints[waypoints.length - 1]];

  let targetDist = clampedT * totalLen;
  for (let i = 0; i < segLens.length; i++) {
    const segLen = segLens[i];
    if (targetDist <= segLen || i === segLens.length - 1) {
      const localT = segLen > 0.001 ? Math.max(0, Math.min(1, targetDist / segLen)) : 0;
      const a = waypoints[i];
      const b = waypoints[i + 1];
      const cur = {
        x: a.x + (b.x - a.x) * localT,
        y: a.y + (b.y - a.y) * localT,
      };
      return [cur, ...waypoints.slice(i + 1)];
    }
    targetDist -= segLen;
  }

  return [waypoints[waypoints.length - 1]];
}
