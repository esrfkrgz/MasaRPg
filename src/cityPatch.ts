import {
  HexCoord,
  Point2D,
  PolygonBounds,
  extractMergedHexBoundaryLoops,
  getPolygonBounds,
  hexKey,
  pointInPolygon,
} from './mapGrid';
import {
  CityPatchSpec,
  NamedMapRegion,
  PatchFeatherEdges,
  WalledCity,
} from './worldData';

const featheredCache = new Map<string, HTMLCanvasElement>();

export interface MergedMapZone {
  id: string;
  name: string;
  subtitle: string;
  zoneType: 'city' | 'road' | 'lair' | 'region' | 'village' | 'farmland' | 'river';
  hexKeys: Set<string>;
  boundary: Point2D[];
  boundaryLoops: Point2D[][];
  bounds: PolygonBounds;
  labelAnchor?: { x: number; y: number };
  city?: WalledCity;
  region?: NamedMapRegion;
}

const zoneCache = new Map<string, MergedMapZone>();

function buildMergedZone(
  id: string,
  name: string,
  subtitle: string,
  zoneType: 'city' | 'road' | 'lair' | 'region' | 'village' | 'farmland' | 'river',
  hexes: HexCoord[],
  extras: {
    labelAnchor?: { x: number; y: number };
    city?: WalledCity;
    region?: NamedMapRegion;
  }
): MergedMapZone {
  const cached = zoneCache.get(id);
  if (cached) return cached;

  const hexKeys = new Set(hexes.map((h) => hexKey(h.col, h.row)));
  const boundaryLoops = extractMergedHexBoundaryLoops(hexes);
  const boundary = boundaryLoops[0] ?? [];
  const bounds = getPolygonBounds(boundary);

  const zone: MergedMapZone = {
    id,
    name,
    subtitle,
    zoneType,
    hexKeys,
    boundary,
    boundaryLoops,
    bounds,
    ...extras,
  };
  zoneCache.set(id, zone);
  return zone;
}

export function getMergedCityZone(city: WalledCity): MergedMapZone {
  const popLabel = city.populationUnit
    ? `${city.population.toLocaleString('tr-TR')} ${city.populationUnit}`
    : `${city.population.toLocaleString('tr-TR')} Nüfus`;
  return buildMergedZone(
    city.id,
    city.name,
    `${popLabel} · ${city.race}`,
    city.zoneType ?? (city.id === 'goblin-ini' ? 'lair' : 'city'),
    city.hexes,
    { city }
  );
}

export function getMergedRegionZone(region: NamedMapRegion): MergedMapZone {
  return buildMergedZone(
    region.id,
    region.name,
    region.subtitle,
    region.kind,
    region.hexes,
    {
      labelAnchor: region.labelAnchor,
      region,
    }
  );
}

export function traceMergedBoundary(
  ctx: CanvasRenderingContext2D,
  boundary: Point2D[] | Point2D[][]
) {
  if (boundary.length === 0) return;
  const loops: Point2D[][] = Array.isArray(boundary[0])
    ? (boundary as Point2D[][])
    : [boundary as Point2D[]];
  ctx.beginPath();
  for (const loop of loops) {
    if (loop.length === 0) continue;
    ctx.moveTo(loop[0].x, loop[0].y);
    for (let i = 1; i < loop.length; i++) {
      ctx.lineTo(loop[i].x, loop[i].y);
    }
    ctx.closePath();
  }
}

/**
 * Creates a smoothly edge-feathered offscreen canvas from a terrain-integrated patch
 * so it fuses invisibly into the surrounding world map (while keeping map-border edges flush).
 */
export function buildFeatheredPatchCanvas(
  img: HTMLImageElement,
  cacheKey: string,
  featherEdges: PatchFeatherEdges = {
    left: true,
    right: true,
    top: true,
    bottom: true,
  },
  featherShape: 'rect' | 'ellipse' | 'corridor' = 'rect',
  corridorPath?: [number, number][],
  corridorRadius = 0.06
): HTMLCanvasElement {
  const cached = featheredCache.get(cacheKey);
  if (cached) return cached;

  const w = img.naturalWidth || 1024;
  const h = img.naturalHeight || 1024;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, w, h);

  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d');
  if (mctx) {
    if (featherShape === 'corridor' && corridorPath && corridorPath.length >= 2) {
      const baseW = Math.min(w, h) * corridorRadius;
      mctx.lineCap = 'round';
      mctx.lineJoin = 'round';
      const tracePath = () => {
        mctx.beginPath();
        mctx.moveTo(corridorPath[0][0] * w, corridorPath[0][1] * h);
        for (let i = 1; i < corridorPath.length; i++) {
          mctx.lineTo(corridorPath[i][0] * w, corridorPath[i][1] * h);
        }
      };
      // Layered concentric alpha strokes create an ultra-smooth feathered ribbon without needing ctx.filter
      const layers: [number, number][] = [
        [baseW * 2.15, 0.14],
        [baseW * 1.75, 0.26],
        [baseW * 1.4, 0.45],
        [baseW * 1.1, 0.72],
        [baseW * 0.82, 1.0],
      ];
      for (const [lw, alpha] of layers) {
        tracePath();
        mctx.lineWidth = lw;
        mctx.strokeStyle = `rgba(255,255,255,${alpha})`;
        mctx.stroke();
      }
    } else if (featherShape === 'ellipse') {
      const cx = w * 0.505;
      const cy = h * 0.525;
      const maxR = Math.min(w, h) * 0.49;
      const grad = mctx.createRadialGradient(cx, cy, maxR * 0.72, cx, cy, maxR);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.65, 'rgba(255,255,255,0.92)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = grad;
      mctx.fillRect(0, 0, w, h);
    } else {
      const fadeLeft = featherEdges.left !== false;
      const fadeRight = featherEdges.right !== false;
      const fadeTop = featherEdges.top !== false;
      const fadeBottom = featherEdges.bottom !== false;

      mctx.fillStyle = '#ffffff';
      mctx.fillRect(0, 0, w, h);

      const fadeX = 0.12;
      const fadeY = 0.12;

      mctx.globalCompositeOperation = 'destination-in';

      if (fadeLeft || fadeRight) {
        const gradH = mctx.createLinearGradient(0, 0, w, 0);
        gradH.addColorStop(0, fadeLeft ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,1)');
        if (fadeLeft) gradH.addColorStop(fadeX, 'rgba(255,255,255,1)');
        if (fadeRight) gradH.addColorStop(1 - fadeX, 'rgba(255,255,255,1)');
        gradH.addColorStop(1, fadeRight ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,1)');
        mctx.fillStyle = gradH;
        mctx.fillRect(0, 0, w, h);
      }

      if (fadeTop || fadeBottom) {
        const gradV = mctx.createLinearGradient(0, 0, 0, h);
        gradV.addColorStop(0, fadeTop ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,1)');
        if (fadeTop) gradV.addColorStop(fadeY, 'rgba(255,255,255,1)');
        if (fadeBottom) gradV.addColorStop(1 - fadeY, 'rgba(255,255,255,1)');
        gradV.addColorStop(1, fadeBottom ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,1)');
        mctx.fillStyle = gradV;
        mctx.fillRect(0, 0, w, h);
      }
    }

    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }

  featheredCache.set(cacheKey, canvas);
  return canvas;
}

export function isPointInsideMergedZone(
  zone: MergedMapZone,
  x: number,
  y: number
): boolean {
  let inside = false;
  for (const loop of zone.boundaryLoops) {
    if (pointInPolygon(x, y, loop)) {
      inside = !inside;
    }
  }
  return inside;
}

export function drawMapPatch(
  ctx: CanvasRenderingContext2D,
  patch: CityPatchSpec,
  patchCanvas: HTMLCanvasElement | null
) {
  if (!patchCanvas) return;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(patchCanvas, patch.x, patch.y, patch.width, patch.height);
  ctx.restore();
}

export function drawZoneFloatingLabel(
  ctx: CanvasRenderingContext2D,
  zone: MergedMapZone,
  highlighted: boolean,
  subtitleOverride?: string
) {
  const labelX = zone.labelAnchor ? zone.labelAnchor.x : zone.bounds.cx;
  const subY = zone.labelAnchor
    ? zone.labelAnchor.y
    : zone.bounds.minY - 16;
  const titleY = subY - 20;
  const subText = subtitleOverride ?? zone.subtitle;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const titleSize = zone.zoneType === 'city' ? 22 : 18;
  ctx.font = `600 ${titleSize}px "Cinzel", Georgia, serif`;
  ctx.lineWidth = 5.2;
  ctx.strokeStyle = 'rgba(10, 14, 18, 0.9)';
  ctx.strokeText(zone.name, labelX, titleY);
  ctx.fillStyle = highlighted ? '#fde68a' : '#f8f4e8';
  ctx.fillText(zone.name, labelX, titleY);

  ctx.font = '500 12.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(10, 14, 18, 0.88)';
  ctx.strokeText(subText, labelX, subY);
  ctx.fillStyle = highlighted ? '#fef3c7' : '#d6d3c8';
  ctx.fillText(subText, labelX, subY);
  ctx.restore();
}
