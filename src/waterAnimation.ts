import { MAP_HEIGHT, MAP_WIDTH } from './mapGrid';

const MASK_SCALE = 4; // 688 x 384 analysis grid (exact 1/4 of 2752 x 1536)
const MASK_W = Math.round(MAP_WIDTH / MASK_SCALE);
const MASK_H = Math.round(MAP_HEIGHT / MASK_SCALE);

interface SunGlintPoint {
  x: number;
  y: number;
  size: number;
  intensity: number;
  phase: number;
  speed: number;
  starFlare: boolean;
}

interface PaintedSeaSparkle {
  /** Exact 1:1 sub-pixel centroid of a real painted sparkle in the sea image */
  x: number;
  y: number;
  /** Measured radius of the painted sparkle in map pixels */
  radius: number;
  /** Local surrounding sea-water RGB color so the painted sparkle can smoothly dim & re-emerge */
  bgR: number;
  bgG: number;
  bgB: number;
  /** Normalized peak brightness strength [0.35..1.0] */
  strength: number;
  phase: number;
  speed: number;
  starFlare: boolean;
}

interface SurfCrashSite {
  /** Exact start endpoint along the painted rock-water surf contour */
  x0: number;
  y0: number;
  /** Exact end endpoint along the painted rock-water surf contour */
  x1: number;
  y1: number;
  /** Unit vector pointing FROM open sea perpendicularly INTO the rock face */
  inX: number;
  inY: number;
  /** Midpoint bow along (inX, inY) matching the rock/cove curvature */
  bow: number;
  /** Wave crash cycle duration in seconds */
  period: number;
  /** Staggered phase offset [0..1) */
  phase: number;
  /** Visual intensity multiplier */
  strength: number;
  /** Deterministic seed for spray droplets and lacy foam variation */
  seed: number;
}

interface SurfMaskBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WaterField {
  paintedSeaSparkles: PaintedSeaSparkle[];
  lakeGlints: SunGlintPoint[];
  surfMaskCanvas: HTMLCanvasElement;
  surfWorkCanvas: HTMLCanvasElement;
  surfBounds: SurfMaskBounds;
  lakeSurfMaskCanvas: HTMLCanvasElement;
  lakeSurfWorkCanvas: HTMLCanvasElement;
  lakeSurfBounds: SurfMaskBounds;
}

// Exact coastal cliff & sea-stack surf contours measured directly from the painted
// white foam clusters along the eastern cliffs and offshore rocks, with each wave
// traveling strictly perpendicular from open sea into its rock/cliff face.
const COASTAL_SURF_SITES: SurfCrashSite[] = [
  // Upper tall sea stack (east-south flank, south underside & west channel)
  { x0: 2424, y0: 582, x1: 2484, y1: 558, inX: -0.37, inY: -0.93, bow: 5, period: 4.3, phase: 0.08, strength: 0.94, seed: 37 },
  { x0: 2376, y0: 594, x1: 2408, y1: 590, inX: 0.12, inY: -0.99, bow: -1, period: 4.6, phase: 0.48, strength: 0.78, seed: 41 },
  { x0: 2358, y0: 543, x1: 2378, y1: 571, inX: -0.81, inY: 0.58, bow: -3, period: 4.9, phase: 0.71, strength: 0.78, seed: 43 },

  // Upper headland cliffs, ledge & small bay boulder
  { x0: 2332, y0: 588, x1: 2344, y1: 601, inX: -0.74, inY: -0.67, bow: -1, period: 4.4, phase: 0.27, strength: 0.80, seed: 53 },
  { x0: 2306, y0: 608, x1: 2328, y1: 600, inX: -0.34, inY: -0.94, bow: 1, period: 4.7, phase: 0.62, strength: 0.76, seed: 57 },
  { x0: 2304, y0: 631, x1: 2338, y1: 635, inX: -0.12, inY: -0.99, bow: -4, period: 4.2, phase: 0.34, strength: 0.86, seed: 59 },
  { x0: 2273, y0: 644, x1: 2295, y1: 628, inX: -0.59, inY: -0.81, bow: -2, period: 5.0, phase: 0.16, strength: 0.78, seed: 61 },
  { x0: 2216, y0: 688, x1: 2238, y1: 662, inX: -0.76, inY: -0.65, bow: -4, period: 4.7, phase: 0.84, strength: 0.82, seed: 67 },

  // Middle cliff headland, round offshore boulder & sweeping bay cliffs
  { x0: 2414, y0: 988, x1: 2422, y1: 964, inX: -0.95, inY: -0.31, bow: -5, period: 4.1, phase: 0.44, strength: 0.92, seed: 71 },
  { x0: 2371, y0: 986, x1: 2388, y1: 1031, inX: -0.93, inY: 0.36, bow: -2, period: 4.4, phase: 0.92, strength: 0.94, seed: 73 },
  { x0: 2306, y0: 1072, x1: 2354, y1: 1038, inX: -0.58, inY: -0.81, bow: -3, period: 4.6, phase: 0.19, strength: 0.98, seed: 79 },
  { x0: 2224, y0: 1112, x1: 2294, y1: 1066, inX: -0.55, inY: -0.83, bow: -4, period: 4.8, phase: 0.67, strength: 0.94, seed: 83 },
  { x0: 2262, y0: 1122, x1: 2314, y1: 1086, inX: -0.57, inY: -0.82, bow: 5, period: 4.2, phase: 0.36, strength: 0.96, seed: 89 },

  // Lower offshore reef boulders & rocky cove corner
  { x0: 2304, y0: 1202, x1: 2322, y1: 1221, inX: -0.73, inY: 0.68, bow: -2, period: 4.0, phase: 0.55, strength: 0.82, seed: 97 },
  { x0: 2277, y0: 1249, x1: 2280, y1: 1225, inX: -0.99, inY: -0.12, bow: -2, period: 4.5, phase: 0.09, strength: 0.82, seed: 101 },
  { x0: 2186, y0: 1285, x1: 2213, y1: 1248, inX: -0.81, inY: -0.59, bow: -2, period: 4.7, phase: 0.74, strength: 0.92, seed: 103 },
  { x0: 2230, y0: 1292, x1: 2248, y1: 1276, inX: -0.66, inY: -0.75, bow: -3, period: 4.3, phase: 0.28, strength: 0.80, seed: 107 },

  // Southern vertical cliff wall & bottom NW-SE shore cove
  { x0: 2168, y0: 1388, x1: 2169, y1: 1308, inX: -1.0, inY: 0.02, bow: -5, period: 4.9, phase: 0.48, strength: 0.98, seed: 109 },
  { x0: 2130, y0: 1443, x1: 2147, y1: 1410, inX: -0.89, inY: -0.45, bow: -2, period: 4.5, phase: 0.87, strength: 0.90, seed: 113 },
  { x0: 2126, y0: 1464, x1: 2142, y1: 1484, inX: -0.78, inY: 0.62, bow: -1, period: 4.8, phase: 0.14, strength: 0.82, seed: 121 },
  { x0: 2155, y0: 1491, x1: 2201, y1: 1532, inX: -0.66, inY: 0.75, bow: -3, period: 5.0, phase: 0.58, strength: 0.90, seed: 127 },
];

// Exact delicate white shore wavelet curls measured 1:1 from the central inland lake
const LAKE_SURF_SITES: SurfCrashSite[] = [
  // Top-center peninsula south-east shoreline curl
  { x0: 1759, y0: 744, x1: 1782, y1: 733, inX: -0.45, inY: -0.89, bow: -1, period: 5.4, phase: 0.14, strength: 0.78, seed: 211 },
  // Top-center peninsula south-west tip ripple
  { x0: 1717, y0: 751, x1: 1728, y1: 762, inX: 0.68, inY: -0.73, bow: -2, period: 5.8, phase: 0.62, strength: 0.62, seed: 223 },
  // Top-left peninsula south-east shoreline ripple
  { x0: 1632, y0: 776, x1: 1645, y1: 762, inX: -0.66, inY: -0.75, bow: -1, period: 5.2, phase: 0.38, strength: 0.76, seed: 229 },
  // Middle-left rocky headland bright foam wavelet
  { x0: 1511, y0: 895, x1: 1538, y1: 875, inX: -0.58, inY: -0.81, bow: -2, period: 4.9, phase: 0.77, strength: 0.96, seed: 233 },
  // Lower-right cove upper headland wing
  { x0: 1726, y0: 958, x1: 1752, y1: 944, inX: 0.45, inY: 0.89, bow: -2, period: 5.3, phase: 0.21, strength: 0.78, seed: 239 },
  // Lower-right cove main graceful crescent wave
  { x0: 1705, y0: 1014, x1: 1725, y1: 955, inX: 0.95, inY: 0.31, bow: -8, period: 5.1, phase: 0.25, strength: 1.0, seed: 241 },
];

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function isPureSeaPixel(r: number, g: number, b: number, mx = MASK_W): boolean {
  return (
    b - r >= 20 &&
    g - r >= 13 &&
    r < 175 &&
    b < 205 &&
    (mx >= 450 || (g >= 114 && b >= 132))
  );
}

function isPureLakePixel(r: number, g: number, b: number): boolean {
  return b - r >= 16 && g - r >= 14 && r < 165 && b < 195;
}

function isCoastalSurfFoamPixel(r: number, g: number, b: number): boolean {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  // Bright white/blue-white surf foam next to rocks (excludes warm brown cliff walls & green grass)
  return lum > 118 && b >= r + 1 && g >= r - 2;
}

function floodFillWater(
  data: Uint8ClampedArray,
  seedX: number,
  seedY: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  predicate: (r: number, g: number, b: number, mx: number, my: number) => boolean
): { mask: Uint8Array; x0: number; y0: number; x1: number; y1: number } {
  const mask = new Uint8Array(MASK_W * MASK_H);
  const queue = new Int32Array(MASK_W * MASK_H * 2);
  let head = 0;
  let tail = 0;

  const startIdx = seedY * MASK_W + seedX;
  mask[startIdx] = 1;
  queue[tail++] = seedX;
  queue[tail++] = seedY;

  let x0 = seedX;
  let x1 = seedX;
  let y0 = seedY;
  let y1 = seedY;

  while (head < tail) {
    const x = queue[head++];
    const y = queue[head++];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;

    const neighbors: [number, number][] = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ];

    for (const [nx, ny] of neighbors) {
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const idx = ny * MASK_W + nx;
      if (mask[idx]) continue;
      const p = idx * 4;
      if (predicate(data[p], data[p + 1], data[p + 2], nx, ny)) {
        mask[idx] = 1;
        queue[tail++] = nx;
        queue[tail++] = ny;
      }
    }
  }

  return { mask, x0, y0, x1, y1 };
}

function computeShoreDistance(
  mask: Uint8Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): Uint8Array {
  const dist = new Uint8Array(MASK_W * MASK_H);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = y * MASK_W + x;
      if (!mask[idx]) continue;
      const touchesLand =
        (x > 1 && !mask[idx - 1]) ||
        (x < MASK_W - 2 && !mask[idx + 1]) ||
        (y > 1 && !mask[idx - MASK_W]) ||
        (y < MASK_H - 2 && !mask[idx + MASK_W]);
      dist[idx] = touchesLand ? 1 : 255;
    }
  }
  for (let pass = 1; pass <= 5; pass++) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * MASK_W + x;
        if (!mask[idx] || dist[idx] <= pass) continue;
        if (
          (x > 0 && dist[idx - 1] === pass) ||
          (x < MASK_W - 1 && dist[idx + 1] === pass) ||
          (y > 0 && dist[idx - MASK_W] === pass) ||
          (y < MASK_H - 1 && dist[idx + MASK_W] === pass)
        ) {
          dist[idx] = pass + 1;
        }
      }
    }
  }
  return dist;
}

function isPureOpenSeaNeighborhood(
  mask: Uint8Array,
  mx: number,
  my: number,
  radius: number
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    const yy = my + dy;
    if (yy < 0 || yy >= MASK_H) continue;
    for (let dx = -radius; dx <= radius; dx++) {
      const xx = mx + dx;
      if (xx < 0 || xx >= MASK_W) continue;
      if (!mask[yy * MASK_W + xx]) return false;
    }
  }
  return true;
}

/**
 * Builds a feathered surf mask for a bounded water region covering pure water PLUS
 * immediately adjacent painted white shore foam, while strictly excluding rock walls & land.
 */
function buildSurfMaskForRegion(
  waterMask: Uint8Array,
  imgData: Uint8ClampedArray,
  bx0: number,
  bx1: number,
  by0: number,
  by1: number
): { maskCanvas: HTMLCanvasElement; bounds: SurfMaskBounds } {
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;

  const extended = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      if (waterMask[(by0 + y) * MASK_W + (bx0 + x)]) {
        extended[y * bw + x] = 255;
      }
    }
  }

  for (let pass = 0; pass < 3; pass++) {
    const next = new Uint8Array(extended);
    for (let y = 1; y < bh - 1; y++) {
      for (let x = 1; x < bw - 1; x++) {
        const i = y * bw + x;
        if (extended[i] > 0) continue;
        const adj =
          extended[i - 1] > 0 ||
          extended[i + 1] > 0 ||
          extended[i - bw] > 0 ||
          extended[i + bw] > 0;
        if (!adj) continue;
        const p = ((by0 + y) * MASK_W + (bx0 + x)) * 4;
        if (isCoastalSurfFoamPixel(imgData[p], imgData[p + 1], imgData[p + 2])) {
          next[i] = pass === 0 ? 235 : pass === 1 ? 185 : 120;
        }
      }
    }
    extended.set(next);
  }

  const raw = document.createElement('canvas');
  raw.width = bw;
  raw.height = bh;
  const rctx = raw.getContext('2d');
  if (rctx) {
    const id = rctx.createImageData(bw, bh);
    for (let i = 0; i < bw * bh; i++) {
      const a = extended[i];
      if (!a) continue;
      id.data[i * 4] = 255;
      id.data[i * 4 + 1] = 255;
      id.data[i * 4 + 2] = 255;
      id.data[i * 4 + 3] = a;
    }
    rctx.putImageData(id, 0, 0);
  }

  // Upscale 2x (half map resolution) with smooth anti-aliased edge feathering
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = bw * 2;
  maskCanvas.height = bh * 2;
  const mctx = maskCanvas.getContext('2d');
  if (mctx) {
    mctx.imageSmoothingEnabled = true;
    mctx.imageSmoothingQuality = 'high';
    mctx.drawImage(raw, 0, 0, maskCanvas.width, maskCanvas.height);
  }

  return {
    maskCanvas,
    bounds: {
      x: bx0 * MASK_SCALE,
      y: by0 * MASK_SCALE,
      w: bw * MASK_SCALE,
      h: bh * MASK_SCALE,
    },
  };
}

/**
 * Analyzes the loaded world map once (~9ms) to locate:
 * 1. Open-sea sun-glints strictly away from rocks/cliffs/sea-stacks
 * 2. Delicate waterline glints strictly IN the sea right where rock bases meet water
 * 3. Sparse, gentle sun glints strictly inside the central inland lake
 * 4. Pixel-accurate coastal surf mask for animated waves crashing against rocks & cliffs
 */
export function buildWaterField(mapImage: HTMLImageElement): WaterField {
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = MASK_W;
  sampleCanvas.height = MASK_H;
  const sctx = sampleCanvas.getContext('2d');
  if (!sctx) {
    throw new Error('Could not initialize offscreen water analysis context');
  }
  sctx.drawImage(mapImage, 0, 0, MASK_W, MASK_H);
  const imgData = sctx.getImageData(0, 0, MASK_W, MASK_H).data;

  const sea = floodFillWater(
    imgData,
    675,
    200,
    105,
    MASK_W - 1,
    0,
    MASK_H - 1,
    isPureSeaPixel
  );
  const lake = floodFillWater(
    imgData,
    420,
    217,
    320,
    540,
    155,
    290,
    isPureLakePixel
  );

  const lakeShoreDist = computeShoreDistance(
    lake.mask,
    lake.x0,
    lake.y0,
    lake.x1,
    lake.y1
  );

  const surfMaskObj = buildSurfMaskForRegion(
    sea.mask,
    imgData,
    510,
    640,
    122,
    MASK_H - 1
  );
  const surfWorkCanvas = document.createElement('canvas');
  surfWorkCanvas.width = surfMaskObj.maskCanvas.width;
  surfWorkCanvas.height = surfMaskObj.maskCanvas.height;

  const lakeSurfMaskObj = buildSurfMaskForRegion(
    lake.mask,
    imgData,
    Math.max(0, lake.x0 - 2),
    Math.min(MASK_W - 1, lake.x1 + 2),
    Math.max(0, lake.y0 - 2),
    Math.min(MASK_H - 1, lake.y1 + 2)
  );
  const lakeSurfWorkCanvas = document.createElement('canvas');
  lakeSurfWorkCanvas.width = lakeSurfMaskObj.maskCanvas.width;
  lakeSurfWorkCanvas.height = lakeSurfMaskObj.maskCanvas.height;

  const rand = seededRand(847291);

  // 1. Exact 1:1 full-resolution detection of REAL painted sparkles in the eastern sea strip.
  //    Zero synthetic dots are invented on blank water — every animated glint sits pixel-for-pixel
  //    inside an actual painted sparkle in the map image!
  const paintedSeaSparkles: PaintedSeaSparkle[] = [];
  const stripX0 = 2350;
  const stripW = MAP_WIDTH - stripX0; // 402 px
  const stripH = MAP_HEIGHT; // 1536 px

  const stripCanvas = document.createElement('canvas');
  stripCanvas.width = stripW;
  stripCanvas.height = stripH;
  const stCtx = stripCanvas.getContext('2d');
  if (stCtx) {
    stCtx.drawImage(
      mapImage,
      stripX0,
      0,
      stripW,
      stripH,
      0,
      0,
      stripW,
      stripH
    );
    const sData = stCtx.getImageData(0, 0, stripW, stripH).data;
    const vis = new Uint8Array(stripW * stripH);

    const lumAt = (x: number, y: number): number => {
      const p = (y * stripW + x) * 4;
      return 0.299 * sData[p] + 0.587 * sData[p + 1] + 0.114 * sData[p + 2];
    };

    const isFullResPureSea = (x: number, y: number): boolean => {
      if (x < 0 || x >= stripW || y < 0 || y >= stripH) return false;
      const p = (y * stripW + x) * 4;
      const r = sData[p];
      const g = sData[p + 1];
      const b = sData[p + 2];
      return b - r >= 18 && g - r >= 11 && r < 170;
    };

    const ringOffsets: [number, number][] = [
      [7, 0],
      [-7, 0],
      [0, 7],
      [0, -7],
      [5, 5],
      [-5, -5],
      [5, -5],
      [-5, 5],
    ];

    for (let y = 12; y < stripH - 12; y++) {
      for (let x = 12; x < stripW - 3; x++) {
        const idx = y * stripW + x;
        if (vis[idx]) continue;

        const lum = lumAt(x, y);
        if (lum < 122) continue;

        // Verify pure open sea on the coarse mask (strictly clear of coastal cliffs, rocks & surf)
        const mx = Math.floor((stripX0 + x) / MASK_SCALE);
        const my = Math.floor(y / MASK_SCALE);
        if (!isPureOpenSeaNeighborhood(sea.mask, mx, my, 4)) continue;

        // Sample surrounding 8-point ocean ring at radius 7px to confirm open water & capture exact sea RGB
        let bgR = 0;
        let bgG = 0;
        let bgB = 0;
        let bgLum = 0;
        let allSea = true;
        for (const [dx, dy] of ringOffsets) {
          const rx = Math.min(stripW - 1, x + dx);
          const ry = y + dy;
          if (!isFullResPureSea(rx, ry)) {
            allSea = false;
            break;
          }
          const rp = (ry * stripW + rx) * 4;
          bgR += sData[rp];
          bgG += sData[rp + 1];
          bgB += sData[rp + 2];
          bgLum +=
            0.299 * sData[rp] + 0.587 * sData[rp + 1] + 0.114 * sData[rp + 2];
        }
        if (!allSea) continue;
        bgLum /= 8;
        if (lum - bgLum < 22) continue;

        // BFS connected bright core of this exact painted sparkle
        const q: number[] = [x, y];
        vis[idx] = 1;
        let sx = 0;
        let sy = 0;
        let wsum = 0;
        let maxDiff = 0;
        let cnt = 0;

        for (let qi = 0; qi < q.length; qi += 2) {
          const cx = q[qi];
          const cy = q[qi + 1];
          const diff = lumAt(cx, cy) - bgLum;
          sx += cx * diff;
          sy += cy * diff;
          wsum += diff;
          cnt++;
          if (diff > maxDiff) maxDiff = diff;
          if (cnt > 55) break;

          const neighbors: [number, number][] = [
            [cx + 1, cy],
            [cx - 1, cy],
            [cx, cy + 1],
            [cx, cy - 1],
          ];
          for (const [nx, ny] of neighbors) {
            if (nx < 8 || nx >= stripW - 2 || ny < 8 || ny >= stripH - 8) continue;
            const nidx = ny * stripW + nx;
            if (vis[nidx]) continue;
            if (lumAt(nx, ny) - bgLum > 16) {
              vis[nidx] = 1;
              q.push(nx, ny);
            }
          }
        }

        if (cnt >= 1 && cnt <= 52 && wsum > 0) {
          const radius = Math.max(0.95, Math.min(3.4, Math.sqrt(cnt / Math.PI) * 1.15));
          const strength = Math.max(0.35, Math.min(1.0, (maxDiff - 18) / 115));
          paintedSeaSparkles.push({
            x: stripX0 + sx / wsum,
            y: sy / wsum,
            radius,
            bgR: Math.round(bgR / 8),
            bgG: Math.round(bgG / 8),
            bgB: Math.round(bgB / 8),
            strength,
            phase: rand() * Math.PI * 2,
            speed: 1.25 + rand() * 2.15,
            starFlare: maxDiff > 78 && rand() < 0.55,
          });
        }
      }
    }
  }

  // 2. Very sparse, subtle sunlit shimmer glints inside the central inland lake
  const lakeGlints: SunGlintPoint[] = [];
  let attempts = 0;
  while (lakeGlints.length < 18 && attempts < 2200) {
    attempts++;
    const mx = lake.x0 + Math.floor(rand() * (lake.x1 - lake.x0 + 1));
    const my = lake.y0 + Math.floor(rand() * (lake.y1 - lake.y0 + 1));
    const idx = my * MASK_W + mx;
    if (!lake.mask[idx] || lakeShoreDist[idx] < 4) continue;

    lakeGlints.push({
      x: (mx + rand()) * MASK_SCALE,
      y: (my + rand()) * MASK_SCALE,
      size: 0.6 + rand() * 0.5,
      intensity: 0.14 + rand() * 0.18,
      phase: rand() * Math.PI * 2,
      speed: 0.75 + rand() * 1.0,
      starFlare: false,
    });
  }

  return {
    paintedSeaSparkles,
    lakeGlints,
    surfMaskCanvas: surfMaskObj.maskCanvas,
    surfWorkCanvas,
    surfBounds: surfMaskObj.bounds,
    lakeSurfMaskCanvas: lakeSurfMaskObj.maskCanvas,
    lakeSurfWorkCanvas,
    lakeSurfBounds: lakeSurfMaskObj.bounds,
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Draws organic, photorealistic waves rolling perpendicularly into each coastal cliff
 * and rock contour along its exact measured [p0 -> p1] waterline, blooming into soft
 * frothy foam & fine rising sea-spray mist, then receding smoothly into the sea.
 */
function drawCrashingCoastalSurf(
  ctx: CanvasRenderingContext2D,
  water: WaterField,
  timeSec: number
) {
  const wctx = water.surfWorkCanvas.getContext('2d');
  if (!wctx) return;

  const { surfBounds: b, surfWorkCanvas, surfMaskCanvas } = water;
  const cw = surfWorkCanvas.width;
  const ch = surfWorkCanvas.height;
  const scaleX = cw / b.w;
  const scaleY = ch / b.h;

  wctx.clearRect(0, 0, cw, ch);
  wctx.save();
  wctx.scale(scaleX, scaleY);

  const sprayPuffs: { x: number; y: number; r: number; a: number }[] = [];

  for (const site of COASTAL_SURF_SITES) {
    const dx = site.x1 - site.x0;
    const dy = site.y1 - site.y0;
    const arcLen = Math.hypot(dx, dy);
    const tangentAng = Math.atan2(dy, dx);
    // Scale offshore travel distance naturally to the size of the rock/cliff so the wave visibly rolls in across open water
    const approachDist = Math.min(19.5, Math.max(9.5, arcLen * 0.34));
    const backwashDist = approachDist * 0.78;
    const midX = (site.x0 + site.x1) * 0.5;
    const midY = (site.y0 + site.y1) * 0.5;

    // Helper returning point on the exact quadratic curve along the rock contour (t in [0..1])
    // shifted offshore by `offshoreDist` (negative = slightly deeper into rock impact seam)
    const sampleSiteArc = (
      t: number,
      offshoreDist: number,
      bowScale = 1.0
    ): [number, number] => {
      const omt = 1 - t;
      const ctrlX = midX + site.inX * site.bow * bowScale;
      const ctrlY = midY + site.inY * site.bow * bowScale;
      const px =
        omt * omt * site.x0 + 2 * omt * t * ctrlX + t * t * site.x1 - site.inX * offshoreDist;
      const py =
        omt * omt * site.y0 + 2 * omt * t * ctrlY + t * t * site.y1 - site.inY * offshoreDist;
      return [px, py];
    };

    for (let waveLayer = 0; waveLayer < 2; waveLayer++) {
      const cycle =
        ((timeSec / site.period) + site.phase + waveLayer * 0.5) % 1;
      const layerStrength = site.strength * (waveLayer === 0 ? 1.0 : 0.76);
      const waveSeed = site.seed + waveLayer * 31;

      // Phase A: Incoming wave swell (subtle dark water trough + bright sunlit foam crest)
      if (cycle < 0.56) {
        const approachT = Math.min(1, cycle / 0.46);
        const easeIn = 1 - Math.pow(1 - approachT, 1.6);
        const distOffshore = (1 - easeIn) * approachDist - 0.6;
        const fadeIn = smoothstep(0.0, 0.14, cycle);
        const fadeOut = 1 - smoothstep(0.4, 0.56, cycle);
        const alpha = fadeIn * fadeOut * 0.8 * layerStrength;

        if (alpha > 0.015) {
          const puffCount = Math.max(5, Math.round(arcLen / 5.2));

          // Subtle darker swell trough just shoreward of the crest for crisp 3D wave readability
          const troughAlpha = alpha * 0.34;
          for (let i = 0; i < puffCount; i++) {
            const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
            const endTaper = Math.sin(t * Math.PI);
            const [tx, ty] = sampleSiteArc(
              t,
              Math.max(0.4, distOffshore - 2.3),
              0.55 + approachT * 0.45
            );
            const rx = (3.8 + (1 - approachT) * 1.4) * (0.45 + 0.55 * endTaper);
            const ry = Math.max(1.4, rx * 0.46);
            const ta = troughAlpha * (0.4 + 0.6 * endTaper);

            wctx.save();
            wctx.translate(tx - b.x, ty - b.y);
            wctx.rotate(tangentAng);
            const tGrad = wctx.createRadialGradient(0, 0, 0, 0, 0, rx);
            tGrad.addColorStop(0, `rgba(38, 62, 76, ${ta.toFixed(3)})`);
            tGrad.addColorStop(1, 'rgba(38, 62, 76, 0)');
            wctx.fillStyle = tGrad;
            wctx.beginPath();
            wctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            wctx.fill();
            wctx.restore();
          }

          // Bright white rolling foam crest
          for (let i = 0; i < puffCount; i++) {
            const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
            const endTaper = Math.sin(t * Math.PI);
            const jitter = Math.sin(waveSeed * 1.9 + i * 3.1);
            const [mx, my] = sampleSiteArc(
              t,
              distOffshore + jitter * 0.85,
              0.55 + approachT * 0.45
            );
            const lx = mx - b.x;
            const ly = my - b.y;
            const rx = (3.6 + (1 - approachT) * 1.35 + Math.abs(jitter) * 1.1) * (0.52 + 0.48 * endTaper);
            const ry = Math.max(1.45, rx * 0.48);
            const pa = Math.min(0.95, alpha * (0.55 + 0.45 * endTaper));

            wctx.save();
            wctx.translate(lx, ly);
            wctx.rotate(tangentAng);
            const grad = wctx.createRadialGradient(0, 0, 0, 0, 0, rx);
            grad.addColorStop(0, `rgba(255, 255, 255, ${pa.toFixed(3)})`);
            grad.addColorStop(0.5, `rgba(232, 245, 252, ${(pa * 0.68).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(198, 224, 238, 0)');
            wctx.fillStyle = grad;
            wctx.beginPath();
            wctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            wctx.fill();
            wctx.restore();
          }
        }
      }

      // Phase B: Rock Impact Surge & White Foam Bloom + Upward Sea Spray
      if (cycle > 0.34 && cycle < 0.84) {
        const impactIn = smoothstep(0.34, 0.47, cycle);
        const impactOut = 1 - smoothstep(0.52, 0.84, cycle);
        const impact = impactIn * impactOut;

        if (impact > 0.02) {
          const expand = smoothstep(0.37, 0.8, cycle);
          const puffCount = Math.max(5, Math.round(arcLen / 5.8));

          for (let i = 0; i < puffCount; i++) {
            const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
            const endTaper = 0.5 + 0.5 * Math.sin(t * Math.PI);
            const jitter1 = Math.sin(waveSeed * 1.7 + i * 2.9);
            const jitter2 = Math.cos(waveSeed * 2.3 + i * 3.7);

            const pushBack = expand * (4.4 + (jitter1 * 0.5 + 0.5) * 4.2) - 0.7;
            const [mx, my] = sampleSiteArc(t, pushBack, 0.9);
            const lx = mx - b.x + jitter1 * 1.25;
            const ly = my - b.y + jitter2 * 1.05;

            const radX = (3.8 + expand * 4.0 + Math.abs(jitter1) * 1.65) * endTaper;
            const radY = radX * 0.6;
            const a = Math.min(0.96, impact * endTaper * 0.9 * layerStrength);

            wctx.save();
            wctx.translate(lx, ly);
            wctx.rotate(tangentAng);
            const grad = wctx.createRadialGradient(0, 0, 0, 0, 0, radX);
            grad.addColorStop(0, `rgba(255, 255, 255, ${a.toFixed(3)})`);
            grad.addColorStop(0.52, `rgba(235, 246, 254, ${(a * 0.66).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(205, 226, 238, 0)');
            wctx.fillStyle = grad;
            wctx.beginPath();
            wctx.ellipse(0, 0, radX, radY, 0, 0, Math.PI * 2);
            wctx.fill();
            wctx.restore();

            // Fine upward splash mist erupting straight UP (-Y) from the exact rock contact line
            if (cycle > 0.38 && cycle < 0.7 && (i + waveLayer) % 2 === 0) {
              const splashT = (cycle - 0.38) / 0.32;
              const splashArc = Math.sin(splashT * Math.PI);
              const riseUp = splashArc * (3.5 + (jitter2 * 0.5 + 0.5) * 4.2);
              const mistAlpha = Math.min(0.84, splashArc * endTaper * 0.74 * layerStrength);
              if (mistAlpha > 0.03) {
                const [sx, sy] = sampleSiteArc(t, -0.4, 1.0);
                sprayPuffs.push({
                  x: sx + jitter1 * 1.2,
                  y: sy - riseUp,
                  r: 1.8 + splashT * 2.5,
                  a: mistAlpha,
                });
              }
            }
          }
        }
      }

      // Phase C: Lacy Receding Backwash Foam dissolving back into the sea
      if (cycle > 0.48) {
        const backT = (cycle - 0.48) / 0.52;
        const backIn = smoothstep(0.48, 0.62, cycle);
        const backOut = 1 - smoothstep(0.68, 1.0, cycle);
        const alpha = backIn * backOut * 0.54 * layerStrength;

        if (alpha > 0.015) {
          const driftBack = 2.0 + backT * backwashDist;
          const puffCount = Math.max(5, Math.round(arcLen / 6.8));
          for (let i = 0; i < puffCount; i++) {
            const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
            const endTaper = 0.46 + 0.54 * Math.sin(t * Math.PI);
            const jitter = Math.cos(waveSeed * 2.1 + i * 2.7);
            const [mx, my] = sampleSiteArc(
              t,
              driftBack + jitter * 1.2,
              0.72 - backT * 0.25
            );
            const rx = (3.8 + backT * 3.1) * endTaper;
            const ry = rx * 0.54;
            const pa = alpha * endTaper;

            wctx.save();
            wctx.translate(mx - b.x, my - b.y);
            wctx.rotate(tangentAng);
            const grad = wctx.createRadialGradient(0, 0, 0, 0, 0, rx);
            grad.addColorStop(0, `rgba(242, 250, 255, ${pa.toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(222, 238, 248, ${(pa * 0.55).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(205, 228, 240, 0)');
            wctx.fillStyle = grad;
            wctx.beginPath();
            wctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            wctx.fill();
            wctx.restore();
          }
        }
      }
    }
  }

  wctx.restore();

  // Strictly clip foam swells & backwash to the coastal sea+surf mask (zero spill onto cliffs/grass!)
  wctx.save();
  wctx.globalCompositeOperation = 'destination-in';
  wctx.drawImage(surfMaskCanvas, 0, 0, cw, ch);
  wctx.restore();

  ctx.drawImage(surfWorkCanvas, b.x, b.y, b.w, b.h);

  // Fine rising sea-spray mist puffs right at rock impact points
  if (sprayPuffs.length > 0) {
    ctx.save();
    for (const sp of sprayPuffs) {
      const grad = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, sp.r);
      grad.addColorStop(0, `rgba(255, 255, 255, ${sp.a.toFixed(3)})`);
      grad.addColorStop(0.52, `rgba(236, 247, 254, ${(sp.a * 0.55).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(220, 238, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Draws calm, delicate freshwater shore wavelets gliding perpendicularly into
 * the central inland lake's exact painted foam curves, blooming gently at the
 * rocky banks and dissolving smoothly back into the teal lake water.
 */
function drawLakeShoreWavelets(
  ctx: CanvasRenderingContext2D,
  water: WaterField,
  timeSec: number
) {
  const wctx = water.lakeSurfWorkCanvas.getContext('2d');
  if (!wctx) return;

  const {
    lakeSurfBounds: b,
    lakeSurfWorkCanvas,
    lakeSurfMaskCanvas,
  } = water;
  const cw = lakeSurfWorkCanvas.width;
  const ch = lakeSurfWorkCanvas.height;
  const scaleX = cw / b.w;
  const scaleY = ch / b.h;

  wctx.clearRect(0, 0, cw, ch);
  wctx.save();
  wctx.scale(scaleX, scaleY);

  for (const site of LAKE_SURF_SITES) {
    const dx = site.x1 - site.x0;
    const dy = site.y1 - site.y0;
    const arcLen = Math.hypot(dx, dy);
    const tangentAng = Math.atan2(dy, dx);
    // Clear, graceful freshwater travel distance proportional to each small lake wavelet
    const approachDist = Math.min(14.0, Math.max(7.2, arcLen * 0.28));
    const backwashDist = approachDist * 0.75;
    const midX = (site.x0 + site.x1) * 0.5;
    const midY = (site.y0 + site.y1) * 0.5;

    const sampleSiteArc = (
      t: number,
      offshoreDist: number,
      bowScale = 1.0
    ): [number, number] => {
      const omt = 1 - t;
      const ctrlX = midX + site.inX * site.bow * bowScale;
      const ctrlY = midY + site.inY * site.bow * bowScale;
      const px =
        omt * omt * site.x0 +
        2 * omt * t * ctrlX +
        t * t * site.x1 -
        site.inX * offshoreDist;
      const py =
        omt * omt * site.y0 +
        2 * omt * t * ctrlY +
        t * t * site.y1 -
        site.inY * offshoreDist;
      return [px, py];
    };

    for (let waveLayer = 0; waveLayer < 2; waveLayer++) {
      const cycle =
        ((timeSec / site.period) + site.phase + waveLayer * 0.5) % 1;
      const layerStrength = site.strength * (waveLayer === 0 ? 1.0 : 0.72);
      const waveSeed = site.seed + waveLayer * 29;

      // Phase A: Crisp incoming lake ripple (soft dark teal trough + bright sunlit foam rim)
      if (cycle < 0.56) {
        const approachT = Math.min(1, cycle / 0.48);
        const easeIn = 1 - Math.pow(1 - approachT, 1.5);
        const distOffshore = (1 - easeIn) * approachDist - 0.35;
        const fadeIn = smoothstep(0.0, 0.16, cycle);
        const fadeOut = 1 - smoothstep(0.4, 0.56, cycle);
        const alpha = fadeIn * fadeOut * 0.72 * layerStrength;

        if (alpha > 0.015) {
          const puffCount = Math.max(5, Math.round(arcLen / 4.6));

          // Delicate deeper-teal trough ahead of the lake ripple for natural contrast
          const troughAlpha = alpha * 0.28;
          for (let i = 0; i < puffCount; i++) {
            const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
            const endTaper = Math.sin(t * Math.PI);
            const [tx, ty] = sampleSiteArc(
              t,
              Math.max(0.3, distOffshore - 1.8),
              0.6 + approachT * 0.4
            );
            const rx = (2.8 + (1 - approachT) * 0.9) * (0.45 + 0.55 * endTaper);
            const ry = Math.max(1.0, rx * 0.42);
            const ta = troughAlpha * (0.4 + 0.6 * endTaper);

            wctx.save();
            wctx.translate(tx - b.x, ty - b.y);
            wctx.rotate(tangentAng);
            const tGrad = wctx.createRadialGradient(0, 0, 0, 0, 0, rx);
            tGrad.addColorStop(0, `rgba(48, 78, 80, ${ta.toFixed(3)})`);
            tGrad.addColorStop(1, 'rgba(48, 78, 80, 0)');
            wctx.fillStyle = tGrad;
            wctx.beginPath();
            wctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            wctx.fill();
            wctx.restore();
          }

          // Bright sunlit freshwater ripple crest
          for (let i = 0; i < puffCount; i++) {
            const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
            const endTaper = Math.sin(t * Math.PI);
            const jitter = Math.sin(waveSeed * 1.7 + i * 3.3);
            const [mx, my] = sampleSiteArc(
              t,
              distOffshore + jitter * 0.55,
              0.6 + approachT * 0.4
            );
            const rx = (2.7 + (1 - approachT) * 0.85 + Math.abs(jitter) * 0.7) * (0.5 + 0.5 * endTaper);
            const ry = Math.max(1.05, rx * 0.44);
            const pa = Math.min(0.9, alpha * (0.52 + 0.48 * endTaper));

            wctx.save();
            wctx.translate(mx - b.x, my - b.y);
            wctx.rotate(tangentAng);
            const grad = wctx.createRadialGradient(0, 0, 0, 0, 0, rx);
            grad.addColorStop(0, `rgba(252, 255, 254, ${pa.toFixed(3)})`);
            grad.addColorStop(0.52, `rgba(218, 240, 238, ${(pa * 0.64).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(182, 214, 212, 0)');
            wctx.fillStyle = grad;
            wctx.beginPath();
            wctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            wctx.fill();
            wctx.restore();
          }
        }
      }

      // Phase B: Shoreline lap & feathery freshwater foam bloom
      if (cycle > 0.35 && cycle < 0.84) {
        const impactIn = smoothstep(0.35, 0.49, cycle);
        const impactOut = 1 - smoothstep(0.54, 0.84, cycle);
        const impact = impactIn * impactOut;

        if (impact > 0.02) {
          const expand = smoothstep(0.39, 0.8, cycle);
          const puffCount = Math.max(5, Math.round(arcLen / 5.0));

          for (let i = 0; i < puffCount; i++) {
            const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
            const endTaper = 0.46 + 0.54 * Math.sin(t * Math.PI);
            const jitter1 = Math.sin(waveSeed * 1.9 + i * 2.7);
            const jitter2 = Math.cos(waveSeed * 2.3 + i * 3.5);

            const pushBack = expand * (2.8 + (jitter1 * 0.5 + 0.5) * 2.5) - 0.4;
            const [mx, my] = sampleSiteArc(t, pushBack, 0.92);
            const radX = (2.8 + expand * 2.6 + Math.abs(jitter1) * 1.0) * endTaper;
            const radY = radX * 0.5;
            const a = Math.min(0.92, impact * endTaper * 0.8 * layerStrength);

            wctx.save();
            wctx.translate(mx - b.x + jitter1 * 0.8, my - b.y + jitter2 * 0.7);
            wctx.rotate(tangentAng);
            const grad = wctx.createRadialGradient(0, 0, 0, 0, 0, radX);
            grad.addColorStop(0, `rgba(255, 255, 255, ${a.toFixed(3)})`);
            grad.addColorStop(0.52, `rgba(222, 243, 241, ${(a * 0.64).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(186, 218, 216, 0)');
            wctx.fillStyle = grad;
            wctx.beginPath();
            wctx.ellipse(0, 0, radX, radY, 0, 0, Math.PI * 2);
            wctx.fill();
            wctx.restore();
          }
        }
      }

      // Phase C: Receding lake ripple fading smoothly into the teal surface
      if (cycle > 0.5) {
        const backT = (cycle - 0.5) / 0.5;
        const backIn = smoothstep(0.5, 0.64, cycle);
        const backOut = 1 - smoothstep(0.7, 1.0, cycle);
        const alpha = backIn * backOut * 0.46 * layerStrength;

        if (alpha > 0.015) {
          const driftBack = 1.5 + backT * backwashDist;
          const puffCount = Math.max(5, Math.round(arcLen / 5.8));
          for (let i = 0; i < puffCount; i++) {
            const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
            const endTaper = 0.44 + 0.56 * Math.sin(t * Math.PI);
            const jitter = Math.cos(waveSeed * 2.1 + i * 2.5);
            const [mx, my] = sampleSiteArc(
              t,
              driftBack + jitter * 0.8,
              0.75 - backT * 0.2
            );
            const rx = (2.8 + backT * 2.0) * endTaper;
            const ry = rx * 0.46;
            const pa = alpha * endTaper;

            wctx.save();
            wctx.translate(mx - b.x, my - b.y);
            wctx.rotate(tangentAng);
            const grad = wctx.createRadialGradient(0, 0, 0, 0, 0, rx);
            grad.addColorStop(0, `rgba(236, 249, 247, ${pa.toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(212, 236, 234, ${(pa * 0.52).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(188, 218, 216, 0)');
            wctx.fillStyle = grad;
            wctx.beginPath();
            wctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            wctx.fill();
            wctx.restore();
          }
        }
      }
    }
  }

  wctx.restore();

  // Strictly clip lake wavelets inside the lake water+foam mask (zero spill onto banks or trees!)
  wctx.save();
  wctx.globalCompositeOperation = 'destination-in';
  wctx.drawImage(lakeSurfMaskCanvas, 0, 0, cw, ch);
  wctx.restore();

  ctx.drawImage(lakeSurfWorkCanvas, b.x, b.y, b.w, b.h);
}

/**
 * Animates the EXACT painted sparkles in the sea image in-place:
 * - During the dim phase, softly masks each painted sparkle with its exact surrounding
 *   ocean color so it genuinely fades down into the waves
 * - During the bright phase, subtly peaks its sunlight core and adds a razor-fine
 *   micro-glint cross strictly inside its original painted footprint
 */
function drawPaintedSeaSparkles(
  ctx: CanvasRenderingContext2D,
  sparkles: PaintedSeaSparkle[],
  timeSec: number
) {
  ctx.save();

  for (const s of sparkles) {
    const raw = 0.5 + 0.5 * Math.sin(timeSec * s.speed + s.phase);
    const mod = 0.5 + 0.5 * Math.sin(timeSec * (s.speed * 0.47) + s.phase * 1.7);
    const pulse = raw * (0.35 + 0.65 * mod);

    if (pulse < 0.56) {
      // Gently fade the painted sparkle down into its exact local sea-water tone
      const dim = smoothstep(0.56, 0.08, pulse) * 0.84;
      if (dim > 0.03) {
        ctx.globalAlpha = dim;
        ctx.fillStyle = `rgb(${s.bgR}, ${s.bgG}, ${s.bgB})`;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.radius * 1.48, s.radius * 1.28, 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (pulse > 0.68) {
      // Crisp sunlit peak strictly inside the real painted sparkle's footprint
      const flash = Math.pow((pulse - 0.68) / 0.32, 1.55) * s.strength;
      if (flash > 0.05) {
        // Subtle tight sunlit core
        ctx.globalAlpha = Math.min(0.82, flash * 0.88);
        ctx.fillStyle = '#fffef7';
        ctx.beginPath();
        ctx.ellipse(
          s.x,
          s.y,
          s.radius * (0.65 + flash * 0.3),
          s.radius * (0.55 + flash * 0.22),
          0.35,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Delicate micro-star flash on the strongest real painted sparkle peaks
        if (s.starFlare && flash > 0.38) {
          const arm = s.radius * (1.35 + flash * 1.2);
          ctx.globalAlpha = Math.min(0.62, (flash - 0.32) * 0.95);
          ctx.strokeStyle = '#fffef7';
          ctx.lineWidth = 0.45;
          ctx.beginPath();
          ctx.moveTo(s.x - arm, s.y - arm * 0.2);
          ctx.lineTo(s.x + arm, s.y + arm * 0.2);
          ctx.moveTo(s.x + arm * 0.14, s.y - arm * 0.72);
          ctx.lineTo(s.x - arm * 0.14, s.y + arm * 0.72);
          ctx.stroke();
        }
      }
    }
  }

  ctx.restore();
}

function drawSpecularGlints(
  ctx: CanvasRenderingContext2D,
  glints: SunGlintPoint[],
  timeSec: number,
  options: {
    coreColor: string;
    haloColor: string;
    shimmerSharpness: number;
  }
) {
  ctx.save();

  for (const g of glints) {
    const twinkle = 0.5 + 0.5 * Math.sin(timeSec * g.speed + g.phase);
    const sparkle = Math.pow(twinkle, options.shimmerSharpness) * g.intensity;

    if (sparkle < 0.05) continue;

    const r = g.size * (0.72 + sparkle * 0.45);

    ctx.globalAlpha = Math.min(0.14, sparkle * 0.22);
    ctx.fillStyle = options.haloColor;
    ctx.beginPath();
    ctx.ellipse(g.x, g.y, r * 1.35, r * 0.9, 0.36, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = Math.min(0.68, sparkle * 0.82);
    ctx.fillStyle = options.coreColor;
    ctx.beginPath();
    ctx.ellipse(g.x, g.y, r * 0.75, r * 0.52, 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Renders animated coastal waves crashing against the eastern cliffs & sea-stack rocks,
 * gentle shore wavelets along the central inland lake's coves, in-place twinkling of the
 * real painted sea sparkles, and sparse sunlit reflections on the inland lake.
 */
export function drawAnimatedWater(
  ctx: CanvasRenderingContext2D,
  water: WaterField | null,
  timeSec: number
) {
  if (!water) return;

  // 1. Live coastal waves crashing against eastern cliffs, reef boulders & sea-stacks
  drawCrashingCoastalSurf(ctx, water, timeSec);

  // 2. Delicate freshwater wavelets lapping softly along the central lake's coves
  drawLakeShoreWavelets(ctx, water, timeSec);

  // 3. In-place twinkling of the EXACT real painted sparkles in the sea image
  drawPaintedSeaSparkles(ctx, water.paintedSeaSparkles, timeSec);

  // 4. Subtle, sparse glints on the inland lake
  drawSpecularGlints(ctx, water.lakeGlints, timeSec, {
    coreColor: '#f4fbf7',
    haloColor: '#b5d6d0',
    shimmerSharpness: 4.8,
  });
}
