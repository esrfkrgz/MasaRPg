import { DayNightLighting } from './gameTime';

interface CloudPuff {
  /** Normalized center X (0..1) inside sprite canvas */
  cx: number;
  /** Normalized center Y (0..1) inside sprite canvas */
  cy: number;
  /** Normalized horizontal radius */
  rx: number;
  /** Normalized vertical radius */
  ry: number;
  /** Core density (0..1) */
  alpha: number;
}

/**
 * Six distinct, organic cloud silhouette recipes:
 * 0: Broad billowing cumulus bank
 * 1: Compact fair-weather cumulus puff
 * 2: Elongated coastal trade-wind streak
 * 3: Twin drifting cumulus cluster
 * 4: Asymmetric diagonal rain-cloud plume
 * 5: Wispy broken highland cloud veil
 */
const CLOUD_SHAPE_RECIPES: CloudPuff[][] = [
  // 0: Broad billowing cumulus bank
  [
    { cx: 0.28, cy: 0.54, rx: 0.20, ry: 0.24, alpha: 0.42 },
    { cx: 0.42, cy: 0.44, rx: 0.24, ry: 0.29, alpha: 0.56 },
    { cx: 0.56, cy: 0.48, rx: 0.25, ry: 0.28, alpha: 0.58 },
    { cx: 0.70, cy: 0.54, rx: 0.20, ry: 0.22, alpha: 0.44 },
    { cx: 0.49, cy: 0.60, rx: 0.27, ry: 0.22, alpha: 0.46 },
    { cx: 0.35, cy: 0.62, rx: 0.19, ry: 0.18, alpha: 0.34 },
    { cx: 0.63, cy: 0.38, rx: 0.16, ry: 0.19, alpha: 0.34 },
    { cx: 0.78, cy: 0.58, rx: 0.13, ry: 0.14, alpha: 0.24 },
  ],
  // 1: Compact fair-weather cumulus puff
  [
    { cx: 0.38, cy: 0.54, rx: 0.21, ry: 0.24, alpha: 0.48 },
    { cx: 0.52, cy: 0.45, rx: 0.24, ry: 0.28, alpha: 0.60 },
    { cx: 0.64, cy: 0.55, rx: 0.20, ry: 0.22, alpha: 0.46 },
    { cx: 0.50, cy: 0.60, rx: 0.22, ry: 0.19, alpha: 0.42 },
    { cx: 0.44, cy: 0.38, rx: 0.14, ry: 0.16, alpha: 0.28 },
  ],
  // 2: Elongated coastal trade-wind streak
  [
    { cx: 0.18, cy: 0.56, rx: 0.16, ry: 0.14, alpha: 0.28 },
    { cx: 0.32, cy: 0.51, rx: 0.22, ry: 0.18, alpha: 0.46 },
    { cx: 0.48, cy: 0.48, rx: 0.26, ry: 0.20, alpha: 0.54 },
    { cx: 0.65, cy: 0.50, rx: 0.23, ry: 0.18, alpha: 0.48 },
    { cx: 0.80, cy: 0.54, rx: 0.17, ry: 0.14, alpha: 0.30 },
    { cx: 0.55, cy: 0.58, rx: 0.24, ry: 0.15, alpha: 0.34 },
  ],
  // 3: Twin drifting cumulus cluster (two linked lobes with soft bridge)
  [
    { cx: 0.28, cy: 0.46, rx: 0.19, ry: 0.23, alpha: 0.52 },
    { cx: 0.37, cy: 0.54, rx: 0.18, ry: 0.20, alpha: 0.44 },
    { cx: 0.50, cy: 0.56, rx: 0.16, ry: 0.15, alpha: 0.28 },
    { cx: 0.64, cy: 0.48, rx: 0.21, ry: 0.25, alpha: 0.56 },
    { cx: 0.74, cy: 0.55, rx: 0.17, ry: 0.20, alpha: 0.40 },
    { cx: 0.60, cy: 0.60, rx: 0.18, ry: 0.17, alpha: 0.34 },
  ],
  // 4: Asymmetric diagonal plume
  [
    { cx: 0.26, cy: 0.62, rx: 0.18, ry: 0.18, alpha: 0.34 },
    { cx: 0.40, cy: 0.55, rx: 0.23, ry: 0.24, alpha: 0.54 },
    { cx: 0.55, cy: 0.46, rx: 0.25, ry: 0.25, alpha: 0.58 },
    { cx: 0.68, cy: 0.40, rx: 0.20, ry: 0.21, alpha: 0.44 },
    { cx: 0.77, cy: 0.44, rx: 0.15, ry: 0.16, alpha: 0.28 },
    { cx: 0.48, cy: 0.62, rx: 0.22, ry: 0.17, alpha: 0.36 },
  ],
  // 5: Wispy broken highland cloud veil
  [
    { cx: 0.24, cy: 0.48, rx: 0.18, ry: 0.16, alpha: 0.30 },
    { cx: 0.42, cy: 0.42, rx: 0.22, ry: 0.18, alpha: 0.40 },
    { cx: 0.58, cy: 0.52, rx: 0.24, ry: 0.19, alpha: 0.44 },
    { cx: 0.74, cy: 0.46, rx: 0.19, ry: 0.16, alpha: 0.32 },
    { cx: 0.35, cy: 0.60, rx: 0.17, ry: 0.14, alpha: 0.26 },
    { cx: 0.66, cy: 0.61, rx: 0.18, ry: 0.14, alpha: 0.26 },
  ],
];

const SPRITE_W = 480;
const SPRITE_H = 300;
let cachedSprites: HTMLCanvasElement[] | null = null;

function buildCloudShadowSprites(): HTMLCanvasElement[] {
  if (cachedSprites) return cachedSprites;

  cachedSprites = CLOUD_SHAPE_RECIPES.map((puffs) => {
    const canvas = document.createElement('canvas');
    canvas.width = SPRITE_W;
    canvas.height = SPRITE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    for (const p of puffs) {
      const cx = p.cx * SPRITE_W;
      const cy = p.cy * SPRITE_H;
      const rx = p.rx * SPRITE_W;
      const ry = p.ry * SPRITE_H;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      grad.addColorStop(0, `rgba(14, 24, 38, ${p.alpha.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(16, 28, 44, ${(p.alpha * 0.68).toFixed(3)})`);
      grad.addColorStop(0.76, `rgba(18, 32, 48, ${(p.alpha * 0.24).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(18, 32, 48, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    return canvas;
  });

  return cachedSprites;
}

export interface CloudShadowInstance {
  shapeIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  rotation: number;
  flipX: 1 | -1;
  flipY: 1 | -1;
  baseOpacity: number;
  age: number;
  fadeInDur: number;
  fadeOutDur: number;
  maxLife: number;
}

export interface CloudShadowField {
  clouds: CloudShadowInstance[];
  elapsedSec: number;
  spawnCooldown: number;
  mapWidth: number;
  mapHeight: number;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function createCloudInstance(
  mapWidth: number,
  mapHeight: number,
  mode: 'initial' | 'edge' | 'midsky'
): CloudShadowInstance {
  const shapeIndex = Math.floor(Math.random() * CLOUD_SHAPE_RECIPES.length);

  // Varied sizes: small fair-weather puffs, mid-size clouds, and broad majestic cloud banks
  const sizeRoll = Math.random();
  let width: number;
  let baseOpacity: number;
  if (sizeRoll < 0.34) {
    // Small scattered puff
    width = randRange(250, 390);
    baseOpacity = randRange(0.24, 0.34);
  } else if (sizeRoll < 0.74) {
    // Medium drifting cloud
    width = randRange(440, 680);
    baseOpacity = randRange(0.28, 0.40);
  } else {
    // Large broad cumulus bank
    width = randRange(720, 1020);
    baseOpacity = randRange(0.30, 0.44);
  }

  // Foreshortened vertically to sit naturally on the 45-degree oblique terrain plane
  const height = width * randRange(0.50, 0.66);

  // Natural prevailing wind: WNW -> ESE diagonal drift with slight altitude speed variance
  const speedScale = width > 700 ? randRange(0.78, 0.96) : randRange(0.95, 1.24);
  const vx = randRange(18, 28) * speedScale;
  const vy = vx * randRange(0.14, 0.28);

  let x: number;
  let y: number;
  let age = 0;
  let fadeInDur = randRange(4, 7);
  let fadeOutDur = randRange(6, 10);
  let maxLife = randRange(130, 210);

  if (mode === 'initial') {
    x = randRange(-width * 0.15, mapWidth + width * 0.1);
    y = randRange(-height * 0.1, mapHeight * 0.92);
    age = randRange(18, 70);
  } else if (mode === 'midsky') {
    // Forms organically over the highlands/valley and gradually dissolves or exits east
    x = randRange(mapWidth * 0.06, mapWidth * 0.68);
    y = randRange(mapHeight * 0.05, mapHeight * 0.85);
    fadeInDur = randRange(9, 15);
    fadeOutDur = randRange(10, 16);
    maxLife = randRange(55, 110);
  } else {
    // Enters smoothly from the upwind western or northwestern edge
    const fromTopEdge = Math.random() < 0.28;
    if (fromTopEdge) {
      x = randRange(-width * 0.3, mapWidth * 0.58);
      y = -height * 0.56;
    } else {
      x = -width * 0.56;
      y = randRange(-height * 0.25, mapHeight * 0.88);
    }
    fadeInDur = randRange(3, 5);
    fadeOutDur = randRange(6, 10);
    maxLife = randRange(160, 240);
  }

  return {
    shapeIndex,
    x,
    y,
    width,
    height,
    vx,
    vy,
    rotation: randRange(-0.14, 0.14),
    flipX: Math.random() < 0.5 ? 1 : -1,
    flipY: Math.random() < 0.5 ? 1 : -1,
    baseOpacity,
    age,
    fadeInDur,
    fadeOutDur,
    maxLife,
  };
}

export function createCloudShadowField(
  mapWidth: number,
  mapHeight: number
): CloudShadowField {
  const clouds: CloudShadowInstance[] = [];
  const initialCount = 6;
  for (let i = 0; i < initialCount; i++) {
    const cloud = createCloudInstance(mapWidth, mapHeight, 'initial');
    // Spread initial horizontal bands nicely so clouds don't clump together at frame 0
    cloud.x = (i / initialCount) * mapWidth + randRange(-140, 140);
    clouds.push(cloud);
  }

  return {
    clouds,
    elapsedSec: 0,
    spawnCooldown: randRange(3, 7),
    mapWidth,
    mapHeight,
  };
}

export function stepCloudShadowField(field: CloudShadowField, dtSec: number) {
  if (dtSec <= 0) return;

  field.elapsedSec += dtSec;
  field.spawnCooldown -= dtSec;

  const { mapWidth, mapHeight } = field;

  // Move and age active clouds; prune any that dissolved or fully cleared the downwind border
  const alive: CloudShadowInstance[] = [];
  for (const c of field.clouds) {
    c.x += c.vx * dtSec;
    c.y += c.vy * dtSec;
    c.age += dtSec;

    const exitedRight = c.x - c.width * 0.6 > mapWidth + 40;
    const exitedBottom = c.y - c.height * 0.6 > mapHeight + 40;
    const expired = c.age >= c.maxLife;

    if (!exitedRight && !exitedBottom && !expired) {
      alive.push(c);
    }
  }
  field.clouds = alive;

  // Slowly undulating sky cover: fluctuates organically between 5 and 9 active clouds
  const weatherWave = Math.sin(field.elapsedSec * 0.018) * 1.8;
  const targetCount = Math.round(Math.max(4, Math.min(9, 6.5 + weatherWave)));

  if (field.spawnCooldown <= 0 && field.clouds.length < targetCount) {
    const mode = Math.random() < 0.28 ? 'midsky' : 'edge';
    field.clouds.push(createCloudInstance(mapWidth, mapHeight, mode));
    field.spawnCooldown = randRange(4.5, 11.5);
  } else if (field.spawnCooldown <= 0) {
    field.spawnCooldown = randRange(3.5, 7.5);
  }
}

export function drawCloudShadows(
  ctx: CanvasRenderingContext2D,
  field: CloudShadowField,
  lighting: DayNightLighting
) {
  if (field.clouds.length === 0) return;

  const sprites = buildCloudShadowSprites();

  // Sunlight creates strongest ground shadows; twilight softens them; moonlit night keeps subtle sky veils
  const lightStrength =
    1 - lighting.nightBlend * 0.72 - lighting.twilightWarmth * 0.18;
  if (lightStrength <= 0.04) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, field.mapWidth, field.mapHeight);
  ctx.clip();

  // Multiply blends the cool slate cloud shadow naturally into grass, rock, roofs, and turquoise water
  ctx.globalCompositeOperation = 'multiply';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  for (const c of field.clouds) {
    const sprite = sprites[c.shapeIndex];
    if (!sprite) continue;

    const fadeIn = smoothstep(0, c.fadeInDur, c.age);
    const fadeOut = 1 - smoothstep(c.maxLife - c.fadeOutDur, c.maxLife, c.age);
    const alpha = c.baseOpacity * fadeIn * fadeOut * lightStrength;
    if (alpha <= 0.004) continue;

    ctx.save();
    ctx.globalAlpha = Math.min(0.65, alpha);
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rotation);
    ctx.scale(c.flipX, c.flipY);
    ctx.drawImage(sprite, -c.width * 0.5, -c.height * 0.5, c.width, c.height);
    ctx.restore();
  }

  ctx.restore();
}
