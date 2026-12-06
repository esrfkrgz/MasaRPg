import { Point2D } from './mapGrid';

export type CaravanUnitKind =
  | 'rider'
  | 'horse'
  | 'covered_wagon'
  | 'cargo_cart'
  | 'pack_mule'
  | 'pedestrian'
  | 'lake_boat';

interface CaravanUnitSpec {
  kind: CaravanUnitKind;
  /** Distance behind the convoy leader in map pixels */
  trailDist: number;
  tint: string;
}

interface CaravanConvoyTemplate {
  units: CaravanUnitSpec[];
}

interface PedestrianSpec {
  /** Distance behind the group leader in map pixels */
  trailDist: number;
  /** Lateral offset across the road edge in map pixels */
  sideOffset: number;
  cloakTint: string;
  hatTint?: string;
  hasPack?: boolean;
  hasStaff?: boolean;
  scale?: number;
}

interface PedestrianGroupTemplate {
  people: PedestrianSpec[];
}

// Waypoints measured directly from the center of the wheel ruts in dogu_kervan_yolu_clean
// (patch origin x=0, y=840, size 360x360) from inside Altınova's dark gate archway to off the left map edge.
const RAW_ROAD_POINTS: Point2D[] = [
  { x: 244.8, y: 929.5 }, // Inside dark gatehouse tunnel
  { x: 244.1, y: 940.1 }, // Archway threshold
  { x: 235.8, y: 960.6 }, // Upper cobbled gate slope
  { x: 216.0, y: 989.4 }, // Approaching roadside shelter
  { x: 202.3, y: 1017.1 }, // Passing beside wooden shelter
  { x: 175.7, y: 1045.2 }, // Sweeping valley bend
  { x: 135.0, y: 1065.0 }, // Mid-valley straightaway
  { x: 84.6, y: 1070.4 }, // Past western hillock
  { x: 41.4, y: 1079.4 }, // Near outer map border
  { x: 0.0, y: 1097.4 }, // Left edge of the map
  { x: -18.0, y: 1105.7 }, // Just outside map border for smooth trailing fade
];

interface SampledRoad {
  points: Point2D[];
  cumDist: number[];
  totalLength: number;
}

function catmullRom(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t: number
): Point2D {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function buildSmoothRoad(raw: Point2D[]): SampledRoad {
  const points: Point2D[] = [];
  const subSteps = 12;

  for (let i = 0; i < raw.length - 1; i++) {
    const p0 = raw[Math.max(0, i - 1)];
    const p1 = raw[i];
    const p2 = raw[i + 1];
    const p3 = raw[Math.min(raw.length - 1, i + 2)];
    for (let s = 0; s < subSteps; s++) {
      points.push(catmullRom(p0, p1, p2, p3, s / subSteps));
    }
  }
  points.push(raw[raw.length - 1]);

  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y
    );
    cumDist.push(total);
  }

  return { points, cumDist, totalLength: total };
}

const CARAVAN_ROAD = buildSmoothRoad(RAW_ROAD_POINTS);

// Route A: Başakbükü ↔ Söğütçay (measured directly along basakbuku_sogutcay_road dirt track & wooden creek bridge)
const RAW_BASAKBUKU_SOGUTCAY_POINTS: Point2D[] = [
  { x: 245, y: 192 }, // Inside Başakbükü central lane
  { x: 223, y: 197 }, // Başakbükü western exit
  { x: 201, y: 201 }, // Upper bend
  { x: 197, y: 212 }, // Turning SSE
  { x: 206, y: 228 }, // Meadow upper run
  { x: 214, y: 254 }, // Passing lone tree
  { x: 216, y: 274 }, // Passing 3-tree cluster
  { x: 209, y: 300 }, // Sweeping SSW
  { x: 190, y: 332 }, // Mid-meadow
  { x: 174, y: 364 }, // Lower meadow
  { x: 156, y: 392 }, // Approaching wooden creek bridge
  { x: 151, y: 407 }, // North bridge deck
  { x: 148, y: 418 }, // South bridge deck entering Söğütçay
  { x: 143, y: 430 }, // Inside Söğütçay northern lane
];

// Route B: Söğütçay ↔ Altınova North Gate (measured directly along sogutcay_altinova_road)
const RAW_SOGUTCAY_ALTINOVA_POINTS: Point2D[] = [
  { x: 130, y: 465 }, // Inside Söğütçay central lane
  { x: 118, y: 481 }, // Söğütçay southern lane exit
  { x: 106, y: 495 }, // Turning south past stacked timber
  { x: 111, y: 517 }, // Upper meadow
  { x: 124, y: 541 }, // Curving SE
  { x: 144, y: 558 }, // Past grassy knoll
  { x: 175, y: 569 }, // Mid-bend
  { x: 199, y: 588 }, // Dipping SE
  { x: 226, y: 600 }, // Above 3 pines
  { x: 246, y: 622 }, // Turning SSE
  { x: 260, y: 651 }, // Straight meadow run
  { x: 275, y: 680 }, // Approaching south bend
  { x: 280, y: 694 }, // Lower bend
  { x: 264, y: 704 }, // Merging into Altınova north trail
  { x: 243, y: 715 }, // Final approach curve
  { x: 256, y: 727 }, // North gate threshold
  { x: 268, y: 736 }, // Inside Altınova north gatehouse
];

// Route C: Altınova South Gate ↔ Çamlıyuva (measured directly along Çamlıyuva Patikası)
const RAW_ALTINOVA_CAMLIYUVA_POINTS: Point2D[] = [
  { x: 244.8, y: 929.5 }, // Inside Altınova south gatehouse tunnel
  { x: 244.1, y: 940.1 }, // Gatehouse archway threshold
  { x: 235.8, y: 960.6 }, // Upper gate slope
  { x: 226.0, y: 979.0 }, // Branching off main road
  { x: 237.0, y: 987.0 }, // Turning east onto Çamlıyuva Patikası
  { x: 270.0, y: 991.0 }, // Meadow crossing
  { x: 302.0, y: 996.0 }, // Gentle bend SE
  { x: 320.0, y: 1014.0 }, // Past lone pine
  { x: 348.0, y: 1027.0 }, // Curving east
  { x: 384.0, y: 1024.0 }, // Approaching woodland edge
  { x: 414.0, y: 1025.0 }, // Entering pine glade
  { x: 446.0, y: 1040.0 }, // Turning south into trees
  { x: 461.0, y: 1068.0 }, // Sunlit forest clearing
  { x: 475.0, y: 1084.0 }, // Curving SE
  { x: 508.0, y: 1091.0 }, // Winding forest track
  { x: 532.0, y: 1112.0 }, // Mid-forest bend
  { x: 563.0, y: 1132.0 }, // Deep woodland path
  { x: 589.0, y: 1157.0 }, // Turning south toward Çamlıyuva
  { x: 601.0, y: 1187.0 }, // Lower pine corridor
  { x: 596.0, y: 1213.0 }, // Curving SW toward town
  { x: 565.0, y: 1233.0 }, // Approaching Çamlıyuva perimeter
  { x: 538.0, y: 1248.0 }, // Entering Çamlıyuva clearing
];

// Route D: Çamlıyuva East Gate ↔ İç Göl Trading Pier (measured pixel-accurately along the painted forest track)
const RAW_CAMLIYUVA_GOL_POINTS: Point2D[] = [
  { x: 582, y: 1296 }, // Çamlıyuva eastern perimeter exit
  { x: 614, y: 1284 }, // Entering narrow single-lane pine track
  { x: 652, y: 1274 }, // Winding east
  { x: 690, y: 1254 }, // Lower pine corridor
  { x: 732, y: 1228 }, // Rising NE north of snowy peak
  { x: 768, y: 1194 }, // Mid-forest sunlit curve
  { x: 796, y: 1152 }, // Forest straightaway
  { x: 828, y: 1114 }, // Upper forest clearing
  { x: 864, y: 1088 }, // Curving ENE
  { x: 908, y: 1057 }, // Approaching grassy glade
  { x: 956, y: 1032 }, // Entering sunlit meadow
  { x: 994, y: 1024 }, // Seam glade
  { x: 1036, y: 1024 }, // Continuing onto east ridge trail
  { x: 1088, y: 1004 }, // Climbing low hillock
  { x: 1138, y: 984 }, // Sunlit hill crest
  { x: 1192, y: 988 }, // Entering wooded peninsula ridge
  { x: 1256, y: 994 }, // Under dense pine canopy
  { x: 1322, y: 1004 }, // Emerging onto grassy headland
  { x: 1376, y: 998 }, // Sunlit peninsula meadow
  { x: 1418, y: 1002 }, // Approaching trading pier
  { x: 1458, y: 990 }, // Beside wooden cargo shed & pier entrance
];

// Lake Route: Göl İskelesi Pier Tip ↔ Yeşilkoru Western Lake Canal Arch
const RAW_IC_GOL_BOAT_POINTS: Point2D[] = [
  { x: 1508, y: 996 }, // Pulling out from wooden trading pier tip
  { x: 1536, y: 974 }, // Leaving southwest cove
  { x: 1580, y: 942 }, // Entering wide central lake basin
  { x: 1632, y: 904 }, // Deep turquoise mid-lake crossing
  { x: 1688, y: 866 }, // Gliding northeast
  { x: 1746, y: 830 }, // Approaching eastern bay
  { x: 1806, y: 798 }, // Passing clear of Yeşilkoru's southern wooded headland
  { x: 1862, y: 774 }, // Aligning with Yeşilkoru western canal mouth
  { x: 1912, y: 766 }, // Approaching stone arch bridge
  { x: 1948, y: 770 }, // Entering Yeşilkoru's inner emerald canal
];

const BASAKBUKU_SOGUTCAY_ROAD = buildSmoothRoad(RAW_BASAKBUKU_SOGUTCAY_POINTS);
const SOGUTCAY_ALTINOVA_ROAD = buildSmoothRoad(RAW_SOGUTCAY_ALTINOVA_POINTS);
const ALTINOVA_CAMLIYUVA_ROAD = buildSmoothRoad(RAW_ALTINOVA_CAMLIYUVA_POINTS);
const CAMLIYUVA_GOL_ROAD = buildSmoothRoad(RAW_CAMLIYUVA_GOL_POINTS);
const IC_GOL_BOAT_ROUTE = buildSmoothRoad(RAW_IC_GOL_BOAT_POINTS);

interface LocalCartRouteSpec {
  idSeed: number;
  road: SampledRoad;
  /** Quiet pause in seconds after a cart finishes its trip before the return trip starts (10-15s) */
  restSec: number;
  initialOffset: number;
  speed: number;
  unitScale: number;
  startFade: [number, number];
  endFade: [number, number];
  /** Optional dark archway shadow & clip at start (e.g. Altınova south gate) */
  startIsSouthGate?: boolean;
  /** Optional dark archway shadow & clip at end (e.g. Altınova north gate) */
  endIsNorthGate?: boolean;
  /** Optional canopy dimming stretch [distStart, distEnd] under dense pine trees */
  canopyDim?: [number, number];
}

const LOCAL_CART_ROUTES: LocalCartRouteSpec[] = [
  {
    idSeed: 1000,
    road: BASAKBUKU_SOGUTCAY_ROAD,
    restSec: 11.5,
    initialOffset: 7.0,
    speed: 8.4,
    unitScale: 0.84,
    startFade: [4.0, 20.0],
    endFade: [4.0, 18.0],
  },
  {
    idSeed: 2000,
    road: SOGUTCAY_ALTINOVA_ROAD,
    restSec: 13.0,
    initialOffset: 15.0,
    speed: 8.8,
    unitScale: 0.86,
    startFade: [4.0, 18.0],
    endFade: [4.0, 17.0],
    endIsNorthGate: true,
  },
  {
    idSeed: 3000,
    road: ALTINOVA_CAMLIYUVA_ROAD,
    restSec: 12.5,
    initialOffset: 22.0,
    speed: 9.2,
    unitScale: 0.88,
    startFade: [3.5, 19.5],
    endFade: [6.0, 26.0],
    startIsSouthGate: true,
    canopyDim: [380, 465],
  },
  {
    idSeed: 4000,
    road: CAMLIYUVA_GOL_ROAD,
    restSec: 12.0,
    initialOffset: 34.0,
    speed: 9.0,
    unitScale: 0.86,
    startFade: [4.0, 22.0],
    endFade: [4.0, 20.0],
    canopyDim: [610, 745],
  },
];

const SINGLE_CART_TEMPLATES: CaravanConvoyTemplate[] = [
  {
    units: [
      { kind: 'horse', trailDist: 0, tint: '#6f482b' },
      { kind: 'cargo_cart', trailDist: 6.4, tint: '#7d5332' },
    ],
  },
  {
    units: [
      { kind: 'horse', trailDist: 0, tint: '#5a3a22' },
      { kind: 'covered_wagon', trailDist: 7.0, tint: '#efe5cf' },
    ],
  },
  {
    units: [
      { kind: 'horse', trailDist: 0, tint: '#7a5233' },
      { kind: 'cargo_cart', trailDist: 6.4, tint: '#6e4729' },
    ],
  },
  {
    units: [
      { kind: 'horse', trailDist: 0, tint: '#4e331e' },
      { kind: 'covered_wagon', trailDist: 7.0, tint: '#e6d9be' },
    ],
  },
];

const CONVOY_TEMPLATES: CaravanConvoyTemplate[] = [
  {
    units: [
      { kind: 'rider', trailDist: 0, tint: '#8e3d2d' },
      { kind: 'horse', trailDist: 8.6, tint: '#6f482b' },
      { kind: 'covered_wagon', trailDist: 16.0, tint: '#f0e6d0' },
      { kind: 'horse', trailDist: 26.8, tint: '#5a3a22' },
      { kind: 'covered_wagon', trailDist: 34.2, tint: '#e7dac0' },
      { kind: 'pack_mule', trailDist: 43.8, tint: '#7a5c41' },
      { kind: 'rider', trailDist: 51.0, tint: '#3d5870' },
    ],
  },
  {
    units: [
      { kind: 'rider', trailDist: 0, tint: '#46614a' },
      { kind: 'horse', trailDist: 8.4, tint: '#7b5233' },
      { kind: 'cargo_cart', trailDist: 15.2, tint: '#7e5534' },
      { kind: 'pack_mule', trailDist: 23.6, tint: '#6d5139' },
      { kind: 'pack_mule', trailDist: 30.2, tint: '#846549' },
      { kind: 'horse', trailDist: 38.2, tint: '#5c3c24' },
      { kind: 'covered_wagon', trailDist: 45.6, tint: '#ede2ca' },
    ],
  },
  {
    units: [
      { kind: 'rider', trailDist: 0, tint: '#9a6830' },
      { kind: 'horse', trailDist: 8.6, tint: '#634027' },
      { kind: 'covered_wagon', trailDist: 16.0, tint: '#f2e8d4' },
      { kind: 'horse', trailDist: 26.5, tint: '#764e30' },
      { kind: 'cargo_cart', trailDist: 33.4, tint: '#774f2f' },
      { kind: 'rider', trailDist: 41.8, tint: '#8c3c2e' },
    ],
  },
];

// Mix of lone travelers and small informal walking groups (2-4 people)
const PEDESTRIAN_TEMPLATES: PedestrianGroupTemplate[] = [
  // Lone hooded traveler with staff & pack
  {
    people: [
      {
        trailDist: 0,
        sideOffset: 0.2,
        cloakTint: '#6c5138',
        hatTint: '#4f3a26',
        hasPack: true,
        hasStaff: true,
        scale: 1.0,
      },
    ],
  },
  // Small group of 3 villagers/travelers walking together
  {
    people: [
      {
        trailDist: 0,
        sideOffset: -1.1,
        cloakTint: '#4f6248',
        hatTint: '#8e7450',
        hasStaff: true,
        scale: 1.0,
      },
      {
        trailDist: 1.6,
        sideOffset: 1.1,
        cloakTint: '#864c38',
        hatTint: '#d8ccb2',
        hasPack: true,
        scale: 0.94,
      },
      {
        trailDist: 5.2,
        sideOffset: -0.2,
        cloakTint: '#556170',
        hatTint: '#3e352c',
        hasPack: true,
        scale: 0.98,
      },
    ],
  },
  // Lone wayfarer
  {
    people: [
      {
        trailDist: 0,
        sideOffset: -0.3,
        cloakTint: '#7a5c36',
        hatTint: '#584126',
        hasPack: true,
        scale: 0.98,
      },
    ],
  },
  // Pair of travelers walking side-by-side
  {
    people: [
      {
        trailDist: 0,
        sideOffset: -0.95,
        cloakTint: '#784234',
        hatTint: '#503425',
        hasStaff: true,
        scale: 1.0,
      },
      {
        trailDist: 1.1,
        sideOffset: 1.05,
        cloakTint: '#6f6549',
        hatTint: '#d6c8ad',
        hasPack: true,
        scale: 0.93,
      },
    ],
  },
  // Lone pilgrim with walking staff
  {
    people: [
      {
        trailDist: 0,
        sideOffset: 0.1,
        cloakTint: '#534942',
        hatTint: '#3a322c',
        hasStaff: true,
        hasPack: true,
        scale: 1.02,
      },
    ],
  },
  // Small group of 4 townsfolk/travelers on foot
  {
    people: [
      {
        trailDist: 0,
        sideOffset: -0.9,
        cloakTint: '#5c6b50',
        hatTint: '#7b6240',
        hasStaff: true,
        scale: 1.0,
      },
      {
        trailDist: 1.4,
        sideOffset: 1.2,
        cloakTint: '#8a623c',
        hatTint: '#d7cab0',
        scale: 0.92,
      },
      {
        trailDist: 4.5,
        sideOffset: -1.2,
        cloakTint: '#4b5968',
        hatTint: '#463a2e',
        hasPack: true,
        scale: 0.97,
      },
      {
        trailDist: 5.8,
        sideOffset: 0.85,
        cloakTint: '#7d463a',
        hatTint: '#c8b89b',
        hasPack: true,
        scale: 0.94,
      },
    ],
  },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sampleRoadAtDistance(
  road: SampledRoad,
  dist: number
): {
  x: number;
  y: number;
  angle: number;
} {
  const { points, cumDist, totalLength } = road;
  const clamped = Math.max(0, Math.min(totalLength, dist));

  let lo = 0;
  let hi = cumDist.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumDist[mid] <= clamped) lo = mid;
    else hi = mid;
  }

  const segStart = cumDist[lo];
  const segLen = cumDist[hi] - segStart;
  const t = segLen > 1e-5 ? (clamped - segStart) / segLen : 0;
  const a = points[lo];
  const b = points[hi];

  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

/**
 * True oblique 3/4 aerial projection matching the map's ~45-degree camera pitch:
 * - Local +X points forward along the road heading
 * - Local +Y points sideways across the road
 * - Local +Z rises straight UP vertically (-Y in screen space)
 */
export interface ObliqueBasis {
  ox: number;
  oy: number;
  cosH: number;
  sinH: number;
}

export function proj(b: ObliqueBasis, lx: number, ly: number, lz: number): [number, number] {
  const gx = lx * b.cosH - ly * b.sinH;
  const gy = lx * b.sinH + ly * b.cosH;
  return [b.ox + gx, b.oy + gy * 0.72 - lz];
}

function fillQuad(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  fillStyle: string,
  strokeStyle?: string,
  lineWidth = 0.4
) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  b: ObliqueBasis,
  halfL: number,
  halfW: number
) {
  // Sun shines from upper-right -> cast crisp shadow toward lower-left (-2.1, +1.6)
  const sb: ObliqueBasis = {
    ox: b.ox - 2.1,
    oy: b.oy + 1.5,
    cosH: b.cosH,
    sinH: b.sinH,
  };
  const poly: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    poly.push(proj(sb, Math.cos(a) * halfL, Math.sin(a) * halfW, 0));
  }
  fillQuad(ctx, poly, 'rgba(18, 16, 12, 0.42)');
}

function drawWheel(
  ctx: CanvasRenderingContext2D,
  b: ObliqueBasis,
  lx: number,
  ly: number,
  radius: number,
  spinAngle: number
) {
  // Vertical 3D spoked wooden wheel lying in the wagon's local X-Z plane
  const pts: [number, number][] = [];
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(
      proj(b, lx + Math.cos(a) * radius, ly, radius + Math.sin(a) * radius)
    );
  }
  fillQuad(ctx, pts, '#3d2817', '#23160c', 0.45);

  // Subtle spinning wooden spokes
  const [cx, cy] = proj(b, lx, ly, radius);
  ctx.strokeStyle = '#6c492c';
  ctx.lineWidth = 0.35;
  for (let s = 0; s < 2; s++) {
    const a = spinAngle + (s * Math.PI) / 2;
    const [p1x, p1y] = proj(
      b,
      lx + Math.cos(a) * radius * 0.85,
      ly,
      radius + Math.sin(a) * radius * 0.85
    );
    const [p2x, p2y] = proj(
      b,
      lx - Math.cos(a) * radius * 0.85,
      ly,
      radius - Math.sin(a) * radius * 0.85
    );
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.stroke();
  }

  // Hub dot
  ctx.fillStyle = '#9c7853';
  ctx.beginPath();
  ctx.arc(cx, cy, 0.35, 0, Math.PI * 2);
  ctx.fill();
}

function drawCoveredWagon3D(
  ctx: CanvasRenderingContext2D,
  b: ObliqueBasis,
  tint: string,
  timeSec: number,
  seed: number,
  unitScale = 1.0
) {
  const s = unitScale;
  const sway = Math.sin(timeSec * 5.2 + seed * 1.7) * 0.14 * s;
  const spin = timeSec * 5.5;
  const halfL = 4.6 * s;
  const halfW = 2.15 * s;
  const bedBot = 1.15 * s + sway;
  const bedTop = 2.65 * s + sway;
  const archTop = 5.45 * s + sway;

  // Determine which side (+Y vs -Y) and end (+X vs -X) face toward the camera (+screenY)
  const frontSideY = b.cosH >= 0 ? halfW : -halfW;
  const backSideY = -frontSideY;
  const frontEndX = b.sinH >= 0 ? halfL : -halfL;
  const backEndX = -frontEndX;

  drawGroundShadow(ctx, b, halfL * 1.05, halfW * 1.15);

  // Far-side wheels (behind wagon bed)
  drawWheel(ctx, b, -2.7 * s, backSideY * 1.04, 1.15 * s, spin);
  drawWheel(ctx, b, 2.5 * s, backSideY * 1.04, 1.05 * s, spin);

  // Wooden draft shafts leading forward to horse
  ctx.strokeStyle = '#533720';
  ctx.lineWidth = 0.65 * s;
  for (const sy of [-0.95 * s, 0.95 * s]) {
    const [s1x, s1y] = proj(b, halfL - 0.3 * s, sy, bedBot + 0.6 * s);
    const [s2x, s2y] = proj(b, halfL + 3.2 * s, sy * 0.72, bedBot + 0.85 * s);
    ctx.beginPath();
    ctx.moveTo(s1x, s1y);
    ctx.lineTo(s2x, s2y);
    ctx.stroke();
  }

  // Wooden wagon bed: back end face, camera-facing side panel, camera-facing end face
  const woodSun = '#7e5534';
  const woodShade = '#553720';
  const woodDark = '#402816';
  const sideSunlit = frontSideY < 0 ? b.sinH < 0 : b.sinH > 0;

  // Camera-facing wooden side panel
  fillQuad(
    ctx,
    [
      proj(b, -halfL, frontSideY, bedBot),
      proj(b, halfL, frontSideY, bedBot),
      proj(b, halfL, frontSideY, bedTop),
      proj(b, -halfL, frontSideY, bedTop),
    ],
    sideSunlit ? woodSun : woodShade,
    '#2f1e11',
    0.4
  );

  // Camera-facing wooden end panel
  fillQuad(
    ctx,
    [
      proj(b, frontEndX, -halfW, bedBot),
      proj(b, frontEndX, halfW, bedBot),
      proj(b, frontEndX, halfW, bedTop),
      proj(b, frontEndX, -halfW, bedTop),
    ],
    frontEndX > 0 ? woodDark : woodShade,
    '#2f1e11',
    0.4
  );

  // 3D Arched Linen Canvas Canopy constructed from smooth longitudinal ribs
  const canopyHalfL = halfL * 0.92;
  const canopyW = halfW * 1.04;
  const archSegs = 6;

  // Helper returning point on the arched hoop at angle phi (0..PI across local Y)
  const archPt = (lx: number, phi: number): [number, number] => {
    const ly = Math.cos(phi) * canopyW;
    const lz = bedTop - 0.15 + Math.sin(phi) * (archTop - bedTop + 0.15);
    return proj(b, lx, ly, lz);
  };

  // Recessed dark interior opening visible on the camera-facing arch end
  const openingPoly: [number, number][] = [];
  for (let i = 0; i <= archSegs; i++) {
    const phi = (i / archSegs) * Math.PI;
    openingPoly.push(archPt(frontEndX * 0.9, phi));
  }
  fillQuad(ctx, openingPoly, '#3b2e22', '#524232', 0.45);

  // Draw arched canvas strips from back-side to front-side so shading & depth stack cleanly
  // Order phi strips from backSideY toward frontSideY
  const strips: { i: number; midY: number; phi0: number; phi1: number }[] = [];
  for (let i = 0; i < archSegs; i++) {
    const phi0 = (i / archSegs) * Math.PI;
    const phi1 = ((i + 1) / archSegs) * Math.PI;
    const midPhi = (phi0 + phi1) / 2;
    const midY = Math.cos(midPhi) * canopyW;
    strips.push({ i, midY, phi0, phi1 });
  }
  // Painter sort by screen Y of strip center
  strips.sort((a, c) => {
    const [, ya] = archPt(0, (a.phi0 + a.phi1) / 2);
    const [, yc] = archPt(0, (c.phi0 + c.phi1) / 2);
    return ya - yc;
  });

  // Sun comes from upper-right (screen +X, -Y)
  for (const st of strips) {
    const midPhi = (st.phi0 + st.phi1) / 2;
    // Approximate surface normal in screen space for warm sunlit canvas shading
    const nyLocal = Math.cos(midPhi);
    const nzLocal = Math.sin(midPhi);
    const nxScreen = -nyLocal * b.sinH;
    const sunDot = Math.max(0, Math.min(1, 0.55 * nzLocal + 0.45 * nxScreen + 0.25));

    let fill = tint;
    if (sunDot > 0.72) fill = tint;
    else if (sunDot > 0.45) fill = '#ddd0b6';
    else fill = '#b8a88c';

    fillQuad(
      ctx,
      [
        archPt(-canopyHalfL, st.phi0),
        archPt(canopyHalfL, st.phi0),
        archPt(canopyHalfL, st.phi1),
        archPt(-canopyHalfL, st.phi1),
      ],
      fill
    );
  }

  // Subtle canvas hoop rib seams curving cleanly over the 3D arch
  ctx.strokeStyle = 'rgba(84, 68, 48, 0.42)';
  ctx.lineWidth = 0.42;
  for (const rx of [-canopyHalfL, -canopyHalfL * 0.34, canopyHalfL * 0.34, canopyHalfL]) {
    ctx.beginPath();
    for (let i = 0; i <= archSegs; i++) {
      const [px, py] = archPt(rx, (i / archSegs) * Math.PI);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Lower canvas rim hem on camera-facing side
  const [h1x, h1y] = proj(b, -canopyHalfL, frontSideY * 1.03, bedTop - 0.1);
  const [h2x, h2y] = proj(b, canopyHalfL, frontSideY * 1.03, bedTop - 0.1);
  ctx.strokeStyle = 'rgba(54, 42, 30, 0.55)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(h1x, h1y);
  ctx.lineTo(h2x, h2y);
  ctx.stroke();

  // Near-side upright spoked wheels (closest to camera!)
  drawWheel(ctx, b, -2.7 * s, frontSideY * 1.06, 1.2 * s, spin);
  drawWheel(ctx, b, 2.5 * s, frontSideY * 1.06, 1.1 * s, spin);

  // Subtle unused-variable check avoided
  void backEndX;
}

function drawCargoCart3D(
  ctx: CanvasRenderingContext2D,
  b: ObliqueBasis,
  tint: string,
  timeSec: number,
  seed: number,
  unitScale = 1.0
) {
  const s = unitScale;
  const sway = Math.sin(timeSec * 5.6 + seed * 1.9) * 0.14 * s;
  const spin = timeSec * 5.8;
  const halfL = 3.6 * s;
  const halfW = 1.85 * s;
  const bedBot = 1.1 * s + sway;
  const bedTop = 2.45 * s + sway;

  const frontSideY = b.cosH >= 0 ? halfW : -halfW;
  const backSideY = -frontSideY;
  const frontEndX = b.sinH >= 0 ? halfL : -halfL;

  drawGroundShadow(ctx, b, halfL * 1.05, halfW * 1.12);

  // Far wheel
  drawWheel(ctx, b, -0.3 * s, backSideY * 1.04, 1.2 * s, spin);

  // Draft shafts
  ctx.strokeStyle = '#533720';
  ctx.lineWidth = 0.6 * s;
  for (const sy of [-0.85 * s, 0.85 * s]) {
    const [s1x, s1y] = proj(b, halfL - 0.2 * s, sy, bedBot + 0.5 * s);
    const [s2x, s2y] = proj(b, halfL + 2.9 * s, sy * 0.7, bedBot + 0.8 * s);
    ctx.beginPath();
    ctx.moveTo(s1x, s1y);
    ctx.lineTo(s2x, s2y);
    ctx.stroke();
  }

  // Cart floor interior
  fillQuad(
    ctx,
    [
      proj(b, -halfL, -halfW, bedTop - 0.35 * s),
      proj(b, halfL, -halfW, bedTop - 0.35 * s),
      proj(b, halfL, halfW, bedTop - 0.35 * s),
      proj(b, -halfL, halfW, bedTop - 0.35 * s),
    ],
    '#4d321d'
  );

  // Stacked 3D oak barrel & bulging linen grain sacks rising visibly above the cart rim
  const [bx, by] = proj(b, -1.5 * s, -0.2 * s, bedTop + 0.55 * s);
  ctx.fillStyle = '#9a6d43';
  ctx.strokeStyle = '#3f2814';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.ellipse(bx, by, 1.45 * s, 1.15 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sunlit grain sacks piled on the front half
  for (const [sx, sy, sz, c] of [
    [1.0 * s, -0.5 * s, bedTop + 0.4 * s, '#d9cca9'],
    [0.8 * s, 0.55 * s, bedTop + 0.5 * s, '#cbbca0'],
    [0.2 * s, 0.0, bedTop + 1.0 * s, '#e6d9ba'],
  ] as [number, number, number, string][]) {
    const [px, py] = proj(b, sx, sy, sz);
    ctx.fillStyle = c;
    ctx.strokeStyle = 'rgba(56, 44, 28, 0.45)';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    ctx.ellipse(px, py, 1.3 * s, 0.85 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Camera-facing wooden side & end planks
  fillQuad(
    ctx,
    [
      proj(b, -halfL, frontSideY, bedBot),
      proj(b, halfL, frontSideY, bedBot),
      proj(b, halfL, frontSideY, bedTop),
      proj(b, -halfL, frontSideY, bedTop),
    ],
    tint,
    '#2f1e11',
    0.4
  );

  fillQuad(
    ctx,
    [
      proj(b, frontEndX, -halfW, bedBot),
      proj(b, frontEndX, halfW, bedBot),
      proj(b, frontEndX, halfW, bedTop),
      proj(b, frontEndX, -halfW, bedTop),
    ],
    '#563820',
    '#2f1e11',
    0.4
  );

  // Near upright spoked wheel
  drawWheel(ctx, b, -0.3 * s, frontSideY * 1.06, 1.25 * s, spin);
}

export function drawQuadruped3D(
  ctx: CanvasRenderingContext2D,
  b: ObliqueBasis,
  bodyColor: string,
  options: {
    scale: number;
    timeSec: number;
    seed: number;
    hasPacks?: boolean;
    riderCloak?: string;
  }
) {
  const { scale, timeSec, seed, hasPacks = false, riderCloak } = options;
  const stridePhase = timeSec * 8.2 + seed * 1.9;
  const bob = Math.abs(Math.sin(stridePhase)) * 0.25 * scale;
  const s = scale;

  drawGroundShadow(ctx, b, 2.5 * s, 1.2 * s);

  const frontSideY = b.cosH >= 0 ? 0.62 * s : -0.62 * s;
  const backSideY = -frontSideY;

  const drawLeg = (lx: number, ly: number, phaseOffset: number, dark: boolean) => {
    const swing = Math.sin(stridePhase + phaseOffset) * 0.72 * s;
    const lift = Math.max(0, Math.cos(stridePhase + phaseOffset)) * 0.45 * s;
    const [topX, topY] = proj(b, lx, ly, 1.85 * s + bob);
    const [footX, footY] = proj(b, lx + swing, ly, lift);
    ctx.strokeStyle = dark ? '#2d1c10' : '#432a18';
    ctx.lineWidth = 0.75 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.lineTo(footX, footY);
    ctx.stroke();
  };

  // Far-side trotting legs
  drawLeg(-1.35 * s, backSideY, Math.PI, true);
  drawLeg(1.25 * s, backSideY, 0, true);

  // Tail trailing gently behind
  const [t1x, t1y] = proj(b, -1.9 * s, 0, 2.2 * s + bob);
  const [t2x, t2y] = proj(
    b,
    -2.75 * s,
    Math.sin(stridePhase * 0.5) * 0.25,
    1.15 * s + bob
  );
  ctx.strokeStyle = '#2d1c10';
  ctx.lineWidth = 0.65 * s;
  ctx.beginPath();
  ctx.moveTo(t1x, t1y);
  ctx.lineTo(t2x, t2y);
  ctx.stroke();

  // Upright 3D horse/mule torso (thick rounded capsule from hip to shoulder)
  const [hipX, hipY] = proj(b, -1.45 * s, 0, 2.15 * s + bob);
  const [shX, shY] = proj(b, 1.3 * s, 0, 2.3 * s + bob);

  ctx.strokeStyle = bodyColor;
  ctx.lineWidth = 1.95 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(shX, shY);
  ctx.stroke();

  // Sunlit upper back highlight
  const [hl1x, hl1y] = proj(b, -1.1 * s, 0, 2.7 * s + bob);
  const [hl2x, hl2y] = proj(b, 1.0 * s, 0, 2.8 * s + bob);
  ctx.strokeStyle = 'rgba(240, 212, 175, 0.28)';
  ctx.lineWidth = 0.7 * s;
  ctx.beginPath();
  ctx.moveTo(hl1x, hl1y);
  ctx.lineTo(hl2x, hl2y);
  ctx.stroke();

  // Arched upright neck & horse head bobbing gently with stride
  const headNod = Math.sin(stridePhase) * 0.16 * s;
  const [neckX, neckY] = proj(b, 2.15 * s, 0, 3.45 * s + bob + headNod);
  const [noseX, noseY] = proj(b, 2.9 * s, 0, 2.85 * s + bob + headNod);

  ctx.strokeStyle = bodyColor;
  ctx.lineWidth = 1.15 * s;
  ctx.beginPath();
  ctx.moveTo(shX, shY);
  ctx.lineTo(neckX, neckY);
  ctx.stroke();

  ctx.strokeStyle = '#3b2415';
  ctx.lineWidth = 0.85 * s;
  ctx.beginPath();
  ctx.moveTo(neckX, neckY);
  ctx.lineTo(noseX, noseY);
  ctx.stroke();

  // Pack mule saddlebags draped visibly on the camera-facing flank
  if (hasPacks) {
    const [pkX, pkY] = proj(b, -0.1 * s, frontSideY * 1.15, 2.35 * s + bob);
    ctx.fillStyle = '#cfc09b';
    ctx.strokeStyle = '#4e3e2a';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.roundRect(pkX - 1.25 * s, pkY - 0.85 * s, 2.5 * s, 1.65 * s, 0.55);
    ctx.fill();
    ctx.stroke();
  }

  // Near-side trotting legs
  drawLeg(-1.35 * s, frontSideY, 0, false);
  drawLeg(1.25 * s, frontSideY, Math.PI, false);

  // Seated upright escort rider perched on the saddle (standing straight up in -Y!)
  if (riderCloak) {
    const [seatX, seatY] = proj(b, -0.15 * s, 0, 2.95 * s + bob);
    const [torsoTopX, torsoTopY] = proj(b, -0.05 * s, 0, 4.75 * s + bob);
    const [headX, headY] = proj(b, 0.05 * s, 0, 5.55 * s + bob);

    // Draped traveler cloak & torso
    ctx.fillStyle = riderCloak;
    ctx.strokeStyle = 'rgba(20, 16, 14, 0.55)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(seatX - 1.15 * s, seatY + 0.35 * s);
    ctx.lineTo(torsoTopX - 0.85 * s, torsoTopY);
    ctx.lineTo(torsoTopX + 0.85 * s, torsoTopY);
    ctx.lineTo(seatX + 1.0 * s, seatY + 0.25 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Upright head / steel cap catching upper-right daylight
    ctx.fillStyle = '#ddd3be';
    ctx.beginPath();
    ctx.arc(headX, headY, 0.72 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2c241c';
    ctx.lineWidth = 0.35;
    ctx.stroke();

    // Tall upright escort spear/banner lance angled slightly forward
    const [spBotX, spBotY] = proj(b, 0.2 * s, frontSideY, 2.7 * s + bob);
    const [spTopX, spTopY] = proj(b, 0.75 * s, frontSideY, 7.2 * s + bob);
    ctx.strokeStyle = '#5a432c';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(spBotX, spBotY);
    ctx.lineTo(spTopX, spTopY);
    ctx.stroke();
  }
}

export function drawPedestrian3D(
  ctx: CanvasRenderingContext2D,
  b: ObliqueBasis,
  cloakTint: string,
  options: {
    scale: number;
    timeSec: number;
    seed: number;
    hatTint?: string;
    hasPack?: boolean;
    hasStaff?: boolean;
  }
) {
  const { scale, timeSec, seed, hatTint, hasPack = false, hasStaff = false } = options;
  const s = scale;
  const stridePhase = timeSec * 7.6 + seed * 2.3;
  const bob = Math.abs(Math.sin(stridePhase)) * 0.16 * s;

  // Directional lower-left ground shadow matching the map's upper-right sunlight
  drawGroundShadow(ctx, b, 1.05 * s, 0.72 * s);

  const frontSideY = b.cosH >= 0 ? 0.34 * s : -0.34 * s;
  const backSideY = -frontSideY;

  const drawWalkingLeg = (ly: number, phaseOffset: number, dark: boolean) => {
    const swing = Math.sin(stridePhase + phaseOffset) * 0.52 * s;
    const lift = Math.max(0, Math.cos(stridePhase + phaseOffset)) * 0.24 * s;
    const [hipX, hipY] = proj(b, 0, ly, 1.45 * s + bob);
    const [footX, footY] = proj(b, swing, ly, lift);
    ctx.strokeStyle = dark ? '#2a1f16' : '#3d2c1e';
    ctx.lineWidth = 0.62 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(footX, footY);
    ctx.stroke();
  };

  // Far walking leg
  drawWalkingLeg(backSideY, Math.PI, true);

  // Optional traveler pack / rucksack strapped to the back
  if (hasPack) {
    const [pkX, pkY] = proj(b, -0.58 * s, 0, 2.25 * s + bob);
    ctx.fillStyle = '#9c835c';
    ctx.strokeStyle = '#3f301e';
    ctx.lineWidth = 0.32;
    ctx.beginPath();
    ctx.ellipse(pkX, pkY, 0.58 * s, 0.78 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Upright medieval tunic & draped cloak standing straight UP in -Y screen space
  const [hemX, hemY] = proj(b, 0, 0, 1.25 * s + bob);
  const [shX, shY] = proj(b, 0.05 * s, 0, 2.75 * s + bob);
  const [headX, headY] = proj(b, 0.08 * s, 0, 3.45 * s + bob);

  ctx.fillStyle = cloakTint;
  ctx.strokeStyle = 'rgba(22, 17, 13, 0.58)';
  ctx.lineWidth = 0.36;
  ctx.beginPath();
  ctx.moveTo(hemX - 0.85 * s, hemY + 0.1 * s);
  ctx.lineTo(shX - 0.68 * s, shY);
  ctx.lineTo(shX + 0.68 * s, shY);
  ctx.lineTo(hemX + 0.82 * s, hemY + 0.1 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Warm upper-right sunlit shoulder highlight
  ctx.strokeStyle = 'rgba(244, 224, 190, 0.32)';
  ctx.lineWidth = 0.45 * s;
  ctx.beginPath();
  ctx.moveTo(shX - 0.1 * s, shY + 0.15 * s);
  ctx.lineTo(shX + 0.55 * s, shY + 0.25 * s);
  ctx.stroke();

  // Near walking leg
  drawWalkingLeg(frontSideY, 0, false);

  // Upright head & medieval hood / traveler cap
  ctx.fillStyle = '#e0c6a4';
  ctx.beginPath();
  ctx.arc(headX, headY, 0.56 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2d2219';
  ctx.lineWidth = 0.3;
  ctx.stroke();

  if (hatTint) {
    ctx.fillStyle = hatTint;
    ctx.beginPath();
    ctx.arc(headX, headY - 0.14 * s, 0.58 * s, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
  }

  // Optional wooden walking staff swinging gently forward
  if (hasStaff) {
    const staffSwing = Math.sin(stridePhase + Math.PI * 0.6) * 0.35 * s;
    const [stBotX, stBotY] = proj(b, 0.45 * s + staffSwing, frontSideY * 1.45, 0.05);
    const [stTopX, stTopY] = proj(b, 0.25 * s + staffSwing * 0.4, frontSideY * 1.35, 3.55 * s + bob);
    ctx.strokeStyle = '#5a4026';
    ctx.lineWidth = 0.38 * s;
    ctx.beginPath();
    ctx.moveTo(stBotX, stBotY);
    ctx.lineTo(stTopX, stTopY);
    ctx.stroke();
  }
}

function drawDustWisp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  heading: number,
  alpha: number,
  phase: number
) {
  const backX = x - Math.cos(heading) * (3.8 + phase * 4.2);
  const backY = y - Math.sin(heading) * (3.8 + phase * 4.2) * 0.72 - phase * 1.4;
  const r = 1.2 + phase * 2.1;
  const a = Math.sin(phase * Math.PI) * 0.18 * alpha;
  if (a <= 0.01) return;

  ctx.fillStyle = `rgba(202, 182, 146, ${a.toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(backX, backY, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawLakeBoat3D(
  ctx: CanvasRenderingContext2D,
  b: ObliqueBasis,
  cloakTint: string,
  timeSec: number,
  seed: number,
  unitScale = 1.0
) {
  const s = unitScale;
  const oarPhase = timeSec * 3.4 + seed * 1.7;
  const bob = Math.sin(oarPhase * 0.5) * 0.14 * s;
  const halfL = 5.4 * s;
  const halfW = 1.95 * s;

  // 1. Subtle shimmering V-wake & oar ripples trailing on the turquoise lake surface
  for (let w = 0; w < 3; w++) {
    const p = (timeSec * 0.65 + seed * 0.19 + w * 0.33) % 1;
    const wakeAlpha = Math.sin(p * Math.PI) * 0.28;
    if (wakeAlpha <= 0.01) continue;
    const backX = -halfL * (0.75 + p * 1.65);
    const spreadY = halfW * (0.85 + p * 1.95);
    const [tipX, tipY] = proj(b, -halfL * 0.72, 0, 0);
    const [lX, lY] = proj(b, backX, -spreadY, 0);
    const [rX, rY] = proj(b, backX, spreadY, 0);

    ctx.strokeStyle = `rgba(218, 240, 242, ${wakeAlpha.toFixed(3)})`;
    ctx.lineWidth = (0.75 - p * 0.35) * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lX, lY);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(rX, rY);
    ctx.stroke();
  }

  // 2. Soft dark water shadow/reflection offset slightly toward lower-left
  const sb: ObliqueBasis = {
    ox: b.ox - 1.3 * s,
    oy: b.oy + 1.25 * s,
    cosH: b.cosH,
    sinH: b.sinH,
  };
  fillQuad(
    ctx,
    [
      proj(sb, halfL * 1.02, 0, 0),
      proj(sb, halfL * 0.38, halfW * 1.05, 0),
      proj(sb, -halfL * 0.42, halfW * 0.98, 0),
      proj(sb, -halfL * 1.0, 0, 0),
      proj(sb, -halfL * 0.42, -halfW * 0.98, 0),
      proj(sb, halfL * 0.38, -halfW * 1.05, 0),
    ],
    'rgba(12, 28, 32, 0.34)'
  );

  // Far & near sides relative to oblique camera
  const frontSideY = b.cosH >= 0 ? halfW : -halfW;
  const backSideY = -frontSideY;
  const oarSwing = Math.sin(oarPhase) * 1.55 * s;
  const oarDip = Math.max(0, -Math.cos(oarPhase));

  // Far-side wooden oar dipping into the water
  {
    const [oInX, oInY] = proj(b, -0.3 * s, backSideY * 0.85, 1.35 * s + bob);
    const [oTipX, oTipY] = proj(
      b,
      -0.6 * s + oarSwing,
      backSideY * 2.45,
      (0.55 - oarDip * 0.55) * s
    );
    ctx.strokeStyle = '#6f4e2e';
    ctx.lineWidth = 0.52 * s;
    ctx.beginPath();
    ctx.moveTo(oInX, oInY);
    ctx.lineTo(oTipX, oTipY);
    ctx.stroke();
    if (oarDip > 0.35) {
      ctx.strokeStyle = `rgba(225, 245, 248, ${(oarDip * 0.32).toFixed(3)})`;
      ctx.lineWidth = 0.45 * s;
      ctx.beginPath();
      ctx.ellipse(oTipX, oTipY, 1.3 * s, 0.65 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 3. Shaped wooden boat hull exterior (lower-rim -> gunwale)
  const hullBot = 0.15 * s + bob;
  const gunwaleZ = 1.38 * s + bob;
  const prowZ = 2.05 * s + bob;

  // Camera-facing hull plank wall
  fillQuad(
    ctx,
    [
      proj(b, halfL, 0, prowZ * 0.65),
      proj(b, halfL * 0.45, frontSideY, hullBot),
      proj(b, -halfL * 0.45, frontSideY, hullBot),
      proj(b, -halfL, 0, prowZ * 0.6),
      proj(b, -halfL * 0.45, frontSideY, gunwaleZ),
      proj(b, halfL * 0.45, frontSideY, gunwaleZ),
    ],
    '#6d4a2b',
    '#322011',
    0.42
  );

  // Dark recessed boat interior floor
  fillQuad(
    ctx,
    [
      proj(b, halfL * 0.96, 0, prowZ),
      proj(b, halfL * 0.42, halfW * 0.92, gunwaleZ),
      proj(b, -halfL * 0.45, halfW * 0.88, gunwaleZ),
      proj(b, -halfL * 0.96, 0, prowZ * 0.92),
      proj(b, -halfL * 0.45, -halfW * 0.88, gunwaleZ),
      proj(b, halfL * 0.42, -halfW * 0.92, gunwaleZ),
    ],
    '#3d2918',
    '#9a7449',
    0.55
  );

  // 4. Trade cargo bundles & small crate stacked in the bow half
  const [crateX, crateY] = proj(b, 1.85 * s, -0.15 * s, gunwaleZ + 0.55 * s);
  ctx.fillStyle = '#c8b48c';
  ctx.strokeStyle = '#4e3c24';
  ctx.lineWidth = 0.38;
  ctx.beginPath();
  ctx.roundRect(crateX - 1.25 * s, crateY - 0.85 * s, 2.4 * s, 1.55 * s, 0.35);
  ctx.fill();
  ctx.stroke();

  const [baleX, baleY] = proj(b, 0.85 * s, 0.35 * s, gunwaleZ + 0.72 * s);
  ctx.fillStyle = '#6f8564';
  ctx.strokeStyle = '#33402d';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.ellipse(baleX, baleY, 1.05 * s, 0.72 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 5. Seated boatman / rower in hooded cloak leaning gently with the oar stroke
  const lean = Math.sin(oarPhase) * 0.28 * s;
  const [seatX, seatY] = proj(b, -1.55 * s, 0, gunwaleZ + 0.25 * s);
  const [shX, shY] = proj(b, -1.75 * s + lean, 0, gunwaleZ + 1.85 * s);
  const [headX, headY] = proj(b, -1.75 * s + lean * 1.15, 0, gunwaleZ + 2.55 * s);

  ctx.fillStyle = cloakTint;
  ctx.strokeStyle = 'rgba(20, 18, 14, 0.58)';
  ctx.lineWidth = 0.38;
  ctx.beginPath();
  ctx.moveTo(seatX - 0.9 * s, seatY + 0.2 * s);
  ctx.lineTo(shX - 0.72 * s, shY);
  ctx.lineTo(shX + 0.72 * s, shY);
  ctx.lineTo(seatX + 0.85 * s, seatY + 0.2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e0caa8';
  ctx.beginPath();
  ctx.arc(headX, headY, 0.54 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2d231a';
  ctx.lineWidth = 0.3;
  ctx.stroke();

  // Near-side wooden oar dipping into the water
  {
    const [oInX, oInY] = proj(b, -0.3 * s, frontSideY * 0.85, 1.38 * s + bob);
    const [oTipX, oTipY] = proj(
      b,
      -0.6 * s + oarSwing,
      frontSideY * 2.5,
      (0.55 - oarDip * 0.55) * s
    );
    ctx.strokeStyle = '#8b643d';
    ctx.lineWidth = 0.58 * s;
    ctx.beginPath();
    ctx.moveTo(oInX, oInY);
    ctx.lineTo(oTipX, oTipY);
    ctx.stroke();
    if (oarDip > 0.35) {
      ctx.strokeStyle = `rgba(225, 245, 248, ${(oarDip * 0.36).toFixed(3)})`;
      ctx.lineWidth = 0.48 * s;
      ctx.beginPath();
      ctx.ellipse(oTipX, oTipY, 1.45 * s, 0.72 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

interface RenderableUnit {
  kind: CaravanUnitKind;
  x: number;
  y: number;
  heading: number;
  tint: string;
  hatTint?: string;
  hasPack?: boolean;
  hasStaff?: boolean;
  scale?: number;
  alpha: number;
  gateShadow: number;
  seed: number;
  dustPhase: number;
  pace?: number;
  clipMode?: 'south_gate' | 'north_gate';
}

/**
 * Renders live animated 3D oblique-perspective traffic along Doğu Kervan Yolu:
 * - Matches the map's ~45-degree camera angle (upright extruded wagons, arched canopies,
 *   vertical spoked wheels, upright trotting horses, riders, and walking travelers)
 * - Sparse caravans every ~40 seconds with calm empty intervals between convoys
 * - Much rarer pedestrians (lone travelers & small 2-4 person walking groups) every ~74 seconds
 * - Emerges naturally from under Altınova's dark stone gate archway
 * - Gradually fades out piece-by-piece as it exits the outer left map border
 */
export function drawAnimatedCaravans(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  lanternIntensity = 0,
  lanternsOnly = false
) {
  const TOTAL_DIST = CARAVAN_ROAD.totalLength;
  const renderQueue: RenderableUnit[] = [];

  // 1. Sparse merchant caravans (~40s interval)
  const CARAVAN_INTERVAL = 40.0;
  const CARAVAN_SPEED = 18.0;
  const MAX_CONVOY_LEN = 56;
  const CARAVAN_ACTIVE_DURATION =
    (TOTAL_DIST + MAX_CONVOY_LEN + 24) / CARAVAN_SPEED;

  // Offset so the first outgoing caravan begins emerging shortly after load,
  // followed by calm 40-second intervals with quiet stretches of empty road
  const caravanSimTime = timeSec + 39.2;

  const latestCaravan = Math.floor(caravanSimTime / CARAVAN_INTERVAL);
  const earliestCaravan = Math.max(
    0,
    Math.floor((caravanSimTime - CARAVAN_ACTIVE_DURATION) / CARAVAN_INTERVAL)
  );

  for (let idx = earliestCaravan; idx <= latestCaravan; idx++) {
    const elapsed = caravanSimTime - idx * CARAVAN_INTERVAL;
    if (elapsed < 0 || elapsed > CARAVAN_ACTIVE_DURATION) continue;

    const isOutgoing = idx % 2 === 0;
    const template = CONVOY_TEMPLATES[idx % CONVOY_TEMPLATES.length];
    const headProgress = elapsed * CARAVAN_SPEED;
    const laneOffset = isOutgoing ? 2.1 : -2.1;

    for (let uIdx = 0; uIdx < template.units.length; uIdx++) {
      const unit = template.units[uIdx];
      const unitTravel = headProgress - unit.trailDist;
      if (unitTravel < 0 || unitTravel > TOTAL_DIST) continue;

      const roadDist = isOutgoing ? unitTravel : TOTAL_DIST - unitTravel;
      const sample = sampleRoadAtDistance(CARAVAN_ROAD, roadDist);
      const heading = isOutgoing ? sample.angle : sample.angle + Math.PI;

      const nx = -Math.sin(sample.angle) * laneOffset;
      const ny = Math.cos(sample.angle) * laneOffset;
      const ux = sample.x + nx;
      const uy = sample.y + ny;

      const gateAlpha = smoothstep(3.5, 19.5, roadDist);
      const gateShadow = 1 - smoothstep(6.0, 21.5, roadDist);
      const edgeAlpha = smoothstep(1.5, 64.0, ux);
      const finalAlpha = Math.min(gateAlpha, edgeAlpha);

      if (finalAlpha <= 0.01) continue;

      renderQueue.push({
        kind: unit.kind,
        x: ux,
        y: uy,
        heading,
        tint: unit.tint,
        alpha: finalAlpha,
        gateShadow,
        seed: idx * 19 + uIdx,
        dustPhase: (timeSec * 0.85 + idx * 0.37 + uIdx * 0.23) % 1,
        clipMode: 'south_gate',
      });
    }
  }

  // 2. Much rarer lone travelers & small walking groups (~74s interval) on Doğu Kervan Yolu
  const PEDESTRIAN_INTERVAL = 74.0;
  const PEDESTRIAN_SPEED = 11.2;
  const MAX_GROUP_LEN = 12;
  const PED_ACTIVE_DURATION = (TOTAL_DIST + MAX_GROUP_LEN + 20) / PEDESTRIAN_SPEED;

  const pedSimTime = timeSec + 80.5;

  const latestPed = Math.floor(pedSimTime / PEDESTRIAN_INTERVAL);
  const earliestPed = Math.max(
    0,
    Math.floor((pedSimTime - PED_ACTIVE_DURATION) / PEDESTRIAN_INTERVAL)
  );

  for (let idx = earliestPed; idx <= latestPed; idx++) {
    const elapsed = pedSimTime - idx * PEDESTRIAN_INTERVAL;
    if (elapsed < 0 || elapsed > PED_ACTIVE_DURATION) continue;

    const isOutgoing = idx % 2 === 0;
    const template = PEDESTRIAN_TEMPLATES[idx % PEDESTRIAN_TEMPLATES.length];
    const headProgress = elapsed * PEDESTRIAN_SPEED;
    const shoulderOffset = isOutgoing ? 3.9 : -3.9;

    for (let pIdx = 0; pIdx < template.people.length; pIdx++) {
      const person = template.people[pIdx];
      const personTravel = headProgress - person.trailDist;
      if (personTravel < 0 || personTravel > TOTAL_DIST) continue;

      const roadDist = isOutgoing ? personTravel : TOTAL_DIST - personTravel;
      const sample = sampleRoadAtDistance(CARAVAN_ROAD, roadDist);
      const heading = isOutgoing ? sample.angle : sample.angle + Math.PI;

      const lateral = shoulderOffset + person.sideOffset;
      const nx = -Math.sin(sample.angle) * lateral;
      const ny = Math.cos(sample.angle) * lateral;
      const ux = sample.x + nx;
      const uy = sample.y + ny;

      const gateAlpha = smoothstep(3.5, 18.0, roadDist);
      const gateShadow = 1 - smoothstep(6.0, 20.5, roadDist);
      const edgeAlpha = smoothstep(1.5, 60.0, ux);
      const finalAlpha = Math.min(gateAlpha, edgeAlpha);

      if (finalAlpha <= 0.01) continue;

      renderQueue.push({
        kind: 'pedestrian',
        x: ux,
        y: uy,
        heading,
        tint: person.cloakTint,
        hatTint: person.hatTint,
        hasPack: person.hasPack,
        hasStaff: person.hasStaff,
        scale: person.scale ?? 1.0,
        alpha: finalAlpha,
        gateShadow,
        seed: 500 + idx * 31 + pIdx * 7,
        dustPhase: 0,
        clipMode: 'south_gate',
      });
    }
  }

  // 3. Strictly single-cart-per-road alternating outgoing & return trips (10–15s quiet pause between trips):
  //    - Başakbükü ↔ Söğütçay (Kuzey Köy Yolu)
  //    - Söğütçay ↔ Altınova (Irmak Köyü Yolu)
  //    - Altınova ↔ Çamlıyuva (Çamlıyuva Patikası)
  for (const route of LOCAL_CART_ROUTES) {
    const rLen = route.road.totalLength;
    const maxCartLen = 9.5 * route.unitScale;
    const tripDuration = (rLen + maxCartLen) / route.speed;
    const cycleDuration = tripDuration + route.restSec;
    const simTime = timeSec + route.initialOffset;

    const tripIdx = Math.floor(simTime / cycleDuration);
    const elapsed = simTime - tripIdx * cycleDuration;
    if (elapsed < 0 || elapsed > tripDuration) continue;

    // Strictly alternates: 1 outgoing trip -> 10-15s rest -> 1 return trip -> 10-15s rest
    const isForward = tripIdx % 2 === 0;
    const template =
      SINGLE_CART_TEMPLATES[
        (tripIdx + Math.floor(route.idSeed / 1000)) % SINGLE_CART_TEMPLATES.length
      ];
    const headProgress = elapsed * route.speed;
    const pace = route.speed / 18.0;

    for (let uIdx = 0; uIdx < template.units.length; uIdx++) {
      const unit = template.units[uIdx];
      const unitTravel = headProgress - unit.trailDist * route.unitScale;
      if (unitTravel < 0 || unitTravel > rLen) continue;

      const roadDist = isForward ? unitTravel : rLen - unitTravel;
      const sample = sampleRoadAtDistance(route.road, roadDist);
      const heading = isForward ? sample.angle : sample.angle + Math.PI;

      const ux = sample.x;
      const uy = sample.y;

      const startAlpha = smoothstep(route.startFade[0], route.startFade[1], roadDist);
      const endAlpha = smoothstep(route.endFade[0], route.endFade[1], rLen - roadDist);
      let finalAlpha = Math.min(startAlpha, endAlpha);

      if (route.canopyDim) {
        const [c0, c1] = route.canopyDim;
        if (roadDist > c0 && roadDist < c1) {
          const cIn = smoothstep(c0, c0 + 18, roadDist);
          const cOut = 1 - smoothstep(c1 - 18, c1, roadDist);
          finalAlpha *= 1 - 0.38 * Math.min(cIn, cOut);
        }
      }

      if (finalAlpha <= 0.01) continue;

      let gateShadow = 0;
      let clipMode: RenderableUnit['clipMode'];
      if (route.startIsSouthGate && roadDist < 28) {
        gateShadow = 1 - smoothstep(6.0, 21.5, roadDist);
        clipMode = 'south_gate';
      } else if (route.endIsNorthGate && rLen - roadDist < 26) {
        gateShadow = 1 - smoothstep(4.0, 19.0, rLen - roadDist);
        clipMode = 'north_gate';
      }

      renderQueue.push({
        kind: unit.kind,
        x: ux,
        y: uy,
        heading,
        tint: unit.tint,
        scale: route.unitScale,
        alpha: finalAlpha,
        gateShadow,
        seed: route.idSeed + tripIdx * 17 + uIdx * 5,
        dustPhase: (timeSec * 0.55 + route.idSeed * 0.01 + tripIdx * 0.31 + uIdx * 0.21) % 1,
        pace,
        clipMode,
      });
    }
  }

  // 4. Forest traders & couriers on foot (Yaya) along Çamlıyuva ↔ Göl İskelesi road
  {
    const rLen = CAMLIYUVA_GOL_ROAD.totalLength;
    const pedSpeed = 6.4;
    const pedRestSec = 14.0;
    const maxGroupLen = 10.0;
    const tripDuration = (rLen + maxGroupLen) / pedSpeed;
    const cycleDuration = tripDuration + pedRestSec;
    const simTime = timeSec + 84.0;

    const tripIdx = Math.floor(simTime / cycleDuration);
    const elapsed = simTime - tripIdx * cycleDuration;
    if (elapsed >= 0 && elapsed <= tripDuration) {
      const isForward = tripIdx % 2 === 0;
      const template = PEDESTRIAN_TEMPLATES[tripIdx % PEDESTRIAN_TEMPLATES.length];
      const headProgress = elapsed * pedSpeed;
      const shoulderOffset = isForward ? 1.5 : -1.5;
      const pace = pedSpeed / 11.2;

      for (let pIdx = 0; pIdx < template.people.length; pIdx++) {
        const person = template.people[pIdx];
        const personTravel = headProgress - person.trailDist;
        if (personTravel < 0 || personTravel > rLen) continue;

        const roadDist = isForward ? personTravel : rLen - personTravel;
        const sample = sampleRoadAtDistance(CAMLIYUVA_GOL_ROAD, roadDist);
        const heading = isForward ? sample.angle : sample.angle + Math.PI;

        const lateral = shoulderOffset + person.sideOffset * 0.45;
        const ux = sample.x - Math.sin(sample.angle) * lateral;
        const uy = sample.y + Math.cos(sample.angle) * lateral;

        const startAlpha = smoothstep(4.0, 20.0, roadDist);
        const endAlpha = smoothstep(4.0, 18.0, rLen - roadDist);
        let finalAlpha = Math.min(startAlpha, endAlpha);

        // Gentle dimming beneath dense pine ridge canopy
        if (roadDist > 610 && roadDist < 745) {
          const cIn = smoothstep(610, 628, roadDist);
          const cOut = 1 - smoothstep(727, 745, roadDist);
          finalAlpha *= 1 - 0.36 * Math.min(cIn, cOut);
        }

        if (finalAlpha <= 0.01) continue;

        renderQueue.push({
          kind: 'pedestrian',
          x: ux,
          y: uy,
          heading,
          tint: person.cloakTint,
          hatTint: person.hatTint,
          hasPack: person.hasPack,
          hasStaff: person.hasStaff,
          scale: (person.scale ?? 1.0) * 0.9,
          alpha: finalAlpha,
          gateShadow: 0,
          seed: 4500 + tripIdx * 29 + pIdx * 7,
          dustPhase: 0,
          pace,
        });
      }
    }
  }

  // 5. Wooden trade boats / elf skiffs crossing İç Göl between Göl İskelesi and Yeşilkoru Canal
  {
    const bLen = IC_GOL_BOAT_ROUTE.totalLength;
    const boatSpeed = 9.4;
    const boatRestSec = 9.5;
    const tripDuration = bLen / boatSpeed;
    const cycleDuration = tripDuration + boatRestSec;
    const simTime = timeSec + 18.0;

    const tripIdx = Math.floor(simTime / cycleDuration);
    const elapsed = simTime - tripIdx * cycleDuration;
    if (elapsed >= 0 && elapsed <= tripDuration) {
      const isForward = tripIdx % 2 === 0; // Pier -> Yeşilkoru, then Yeşilkoru -> Pier
      const travel = elapsed * boatSpeed;
      const routeDist = isForward ? travel : bLen - travel;
      const sample = sampleRoadAtDistance(IC_GOL_BOAT_ROUTE, routeDist);
      const heading = isForward ? sample.angle : sample.angle + Math.PI;

      const pierAlpha = smoothstep(0.0, 15.0, routeDist);
      const canalAlpha = smoothstep(2.0, 24.0, bLen - routeDist);
      const finalAlpha = Math.min(pierAlpha, canalAlpha);

      if (finalAlpha > 0.01) {
        const boatCloaks = ['#4f6b4e', '#6f4b30', '#3f5f58', '#7d5938'];
        renderQueue.push({
          kind: 'lake_boat',
          x: sample.x,
          y: sample.y,
          heading,
          tint: boatCloaks[tripIdx % boatCloaks.length],
          scale: 0.96,
          alpha: finalAlpha,
          gateShadow: 0,
          seed: 6000 + tripIdx * 13,
          dustPhase: 0,
          pace: 1.0,
        });
      }
    }
  }

  // True 3/4 isometric painter's depth sort: draw northernmost (smaller Y) units first,
  // so closer southern wagons/riders/travelers naturally overlap units behind them!
  renderQueue.sort((a, b) => a.y - b.y);

  for (const u of renderQueue) {
    ctx.save();
    if (u.clipMode === 'south_gate') {
      // Clip strictly below Altınova's south gatehouse archway lintel (y >= 933.5) and inside map border
      ctx.beginPath();
      ctx.rect(0, 933.5, 700, 420);
      ctx.clip();
    } else if (u.clipMode === 'north_gate') {
      // Clip cleanly above Altınova's north stone wall & gate tower parapet
      ctx.beginPath();
      ctx.rect(0, 400, 500, 333);
      ctx.clip();
    }

    const uScale = u.scale ?? 1.0;

    if (!lanternsOnly) {
      if (u.kind === 'covered_wagon' || u.kind === 'cargo_cart') {
        drawDustWisp(ctx, u.x, u.y, u.heading, u.alpha, u.dustPhase);
      }

      const basis: ObliqueBasis = {
        ox: u.x,
        oy: u.y,
        cosH: Math.cos(u.heading),
        sinH: Math.sin(u.heading),
      };
      const animTime = timeSec * (u.pace ?? 1.0);

      ctx.globalAlpha = u.alpha;

      if (u.kind === 'covered_wagon') {
        drawCoveredWagon3D(ctx, basis, u.tint, animTime, u.seed, uScale);
      } else if (u.kind === 'cargo_cart') {
        drawCargoCart3D(ctx, basis, u.tint, animTime, u.seed, uScale);
      } else if (u.kind === 'horse') {
        drawQuadruped3D(ctx, basis, u.tint, {
          scale: uScale,
          timeSec: animTime,
          seed: u.seed,
        });
      } else if (u.kind === 'pack_mule') {
        drawQuadruped3D(ctx, basis, u.tint, {
          scale: 0.92 * uScale,
          timeSec: animTime,
          seed: u.seed,
          hasPacks: true,
        });
      } else if (u.kind === 'pedestrian') {
        drawPedestrian3D(ctx, basis, u.tint, {
          scale: uScale,
          timeSec: animTime,
          seed: u.seed,
          hatTint: u.hatTint,
          hasPack: u.hasPack,
          hasStaff: u.hasStaff,
        });
      } else if (u.kind === 'lake_boat') {
        drawLakeBoat3D(ctx, basis, u.tint, animTime, u.seed, uScale);
      } else {
        drawQuadruped3D(ctx, basis, '#5a3b23', {
          scale: 0.98 * uScale,
          timeSec: animTime,
          seed: u.seed,
          riderCloak: u.tint,
        });
      }

      // Archway tunnel shadow dimming while entering / exiting under Altınova's gatehouses
      if (u.gateShadow > 0.02) {
        const shadowRx = (u.kind === 'pedestrian' ? 2.6 : 5.4) * uScale;
        const shadowRy = (u.kind === 'pedestrian' ? 2.4 : 4.4) * uScale;
        ctx.fillStyle = `rgba(12, 10, 9, ${(u.gateShadow * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(u.x, u.y - 2.0 * uScale, shadowRx, shadowRy, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Warm swinging lantern glow carried on wagons, carts, riders, walkers, and lake boats at night
    if (
      lanternIntensity > 0.05 &&
      (u.kind === 'covered_wagon' ||
        u.kind === 'cargo_cart' ||
        u.kind === 'lake_boat' ||
        u.kind === 'rider' ||
        (u.kind === 'pedestrian' && u.hasStaff))
    ) {
      const flicker = 0.9 + Math.sin(timeSec * 6.4 + u.seed * 2.1) * 0.1;
      const glowAlpha = lanternIntensity * u.alpha * (1 - u.gateShadow * 0.7) * flicker;
      if (glowAlpha > 0.02) {
        const isBoat = u.kind === 'lake_boat';
        const isVehicle = u.kind === 'covered_wagon' || u.kind === 'cargo_cart';
        const lx = u.x + Math.cos(u.heading) * (isBoat ? 2.8 : isVehicle ? 2.2 : 0.7) * uScale;
        const ly = u.y + Math.sin(u.heading) * (isBoat ? 1.9 : isVehicle ? 1.4 : 0.4) * uScale - 1.8 * uScale;
        const radius = (isBoat ? 6.5 : isVehicle ? 5.8 : 4.2) * uScale;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const grad = ctx.createRadialGradient(lx, ly, 0, lx, ly, radius);
        grad.addColorStop(0, `rgba(255, 214, 128, ${(glowAlpha * 0.42).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(255, 174, 72, ${(glowAlpha * 0.16).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 145, 44, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, radius, 0, Math.PI * 2);
        ctx.fill();

        // Tiny crisp lantern wick pinpoint
        ctx.fillStyle = `rgba(255, 240, 188, ${(glowAlpha * 0.82).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, (isVehicle || isBoat ? 0.95 : 0.72) * uScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }
}
