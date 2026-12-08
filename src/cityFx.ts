import { ObliqueBasis, proj } from './caravanAnimation';
import type { WorldEconomyState, SettlementId } from './economySimulation';
import type { DayNightLighting } from './gameTime';
import type { WalledCity } from './worldData';
import { hash01 } from './weatherFx';

/**
 * Şehir panoramasının üstündeki canlı katman. Hepsi simülasyonun durumundan okunur:
 * - bacalardan tüten duman (mevsime, saate ve rüzgâra göre),
 * - pazarda ve sokaklarda dolaşan halk (salgında, fırtınada ve gece seyrelir; şenlikte kalabalıklaşır),
 * - yangın krizi: alevler, kıvılcımlar ve kara duman sütunu,
 * - isyan: meydanda toplanan, kolunu kaldıran kalabalık ve gece meşaleler,
 * - şenlik geceleri havai fişek,
 * - salgında solgun bir pus.
 * Koordinatlar panorama resminin piksel uzayındadır (detailView.width × height).
 */

type ClothPair = [string, string]; // [sunlit, shaded]

type Palette = {
  cloth: ClothPair[];
  skinLit: string;
  skinShade: string;
  hair: string;
  ears?: 'elf' | 'beast' | 'goblin';
  height: number;
  scaleMul: number;
  /** Güneş yönü (-1: sol-üst, +1: sağ-üst) — gölge ve vurgu açısı panoramayla birebir örtüşür */
  sunX: -1 | 1;
};

const PALETTES: Record<string, Palette> = {
  altinova: {
    cloth: [
      ['#784834', '#422519'],
      ['#4b5663', '#272e36'],
      ['#7c674a', '#453826'],
      ['#3b4d63', '#1e2936'],
      ['#733936', '#3d1c1a'],
      ['#635f59', '#36332f'],
      ['#8f723e', '#4d3b1e'],
    ],
    skinLit: '#d9b894',
    skinShade: '#9e7c5a',
    hair: '#322317',
    height: 1,
    scaleMul: 0.96,
    sunX: -1,
  },
  yesilkoru: {
    cloth: [
      ['#345940', '#182b1e'],
      ['#cbc7bc', '#7b776d'],
      ['#566b3a', '#2c381c'],
      ['#98958b', '#525049'],
      ['#2d594b', '#152e26'],
      ['#b5b2a6', '#66635b'],
    ],
    skinLit: '#e3d0b8',
    skinShade: '#ab947c',
    hair: '#c9b88b',
    ears: 'elf',
    height: 1.09,
    scaleMul: 0.98,
    sunX: 1,
  },
  camliyuva: {
    cloth: [
      ['#754b2c', '#3d2514'],
      ['#665f57', '#38332e'],
      ['#544f49', '#2b2824'],
      ['#78532f', '#422b16'],
      ['#4a4c52', '#26272b'],
    ],
    skinLit: '#cfa982',
    skinShade: '#8f6c4b',
    hair: '#523b2a',
    ears: 'beast',
    height: 1.02,
    scaleMul: 1.16,
    sunX: -1,
  },
  basakbuku: {
    cloth: [
      ['#8d6d3b', '#4d391d'],
      ['#686259', '#38342f'],
      ['#6d7a3c', '#3b421e'],
      ['#785236', '#422b1b'],
      ['#c2bdb0', '#6e6a61'],
    ],
    skinLit: '#dcbb94',
    skinShade: '#9c7b59',
    hair: '#4a3322',
    height: 1,
    scaleMul: 0.65,
    sunX: 1,
  },
  sogutcay: {
    cloth: [
      ['#3b5375', '#1d2b3d'],
      ['#645f59', '#36322e'],
      ['#785334', '#402a18'],
      ['#375f6b', '#1b3238'],
      ['#bfb9aa', '#6e695e'],
    ],
    skinLit: '#d8b790',
    skinShade: '#997957',
    hair: '#3e2d20',
    height: 1,
    scaleMul: 1.06,
    sunX: -1,
  },
  'goblin-ini': {
    cloth: [
      ['#524e2d', '#2b2816'],
      ['#614e36', '#33281b'],
      ['#453f2b', '#221f14'],
      ['#59462f', '#2e2316'],
    ],
    skinLit: '#6c8a41',
    skinShade: '#3d5222',
    hair: '#242416',
    ears: 'goblin',
    height: 0.78,
    scaleMul: 0.92,
    sunX: -1,
  },
};

interface Spot {
  x: number;
  y: number;
  r: number;
}

function landmarkSpot(city: WalledCity, id: string, imgW: number, imgH: number): Spot | null {
  const lm = city.landmarks.find((l) => l.id === id);
  if (!lm) return null;
  return { x: lm.detailU * imgW, y: lm.detailV * imgH, r: lm.detailRadius };
}

// ---------------------------------------------------------------------------
// Duman
// ---------------------------------------------------------------------------

const CHIMNEYS_PER: Record<string, number> = {
  streets: 6,
  market: 2,
  tavern: 3,
  manor: 2,
  infirmary: 1,
  tannery: 2,
  archive: 1,
  hunters: 1,
};

interface Chimney {
  x: number;
  y: number;
  seed: number;
  dark: boolean;
  big: boolean;
}

const chimneyCache = new Map<string, Chimney[]>();

function chimneysFor(city: WalledCity, imgW: number, imgH: number): Chimney[] {
  const key = `${city.id}:${imgW}x${imgH}`;
  const hit = chimneyCache.get(key);
  if (hit) return hit;
  const out: Chimney[] = [];
  let k = 0;
  for (const lm of city.landmarks) {
    const n = city.id === 'goblin-ini' ? (lm.id === 'tavern' ? 4 : lm.id === 'streets' ? 3 : 0) : CHIMNEYS_PER[lm.id] ?? 0;
    for (let i = 0; i < n; i++) {
      k++;
      const ang = hash01(k * 3.7) * Math.PI * 2;
      const rad = lm.detailRadius * (0.15 + hash01(k * 5.3) * 0.4);
      out.push({
        x: lm.detailU * imgW + Math.cos(ang) * rad,
        y: lm.detailV * imgH + Math.sin(ang) * rad * 0.45 - lm.detailRadius * 0.12,
        seed: hash01(k * 9.1) * 10,
        dark: lm.id === 'tannery',
        big: city.id === 'goblin-ini' && lm.id === 'tavern',
      });
    }
  }
  chimneyCache.set(key, out);
  return out;
}

function smokeAmount(state: WorldEconomyState, hour: number): number {
  const season = state.lastSeason;
  let base = season === 'winter' ? 1 : season === 'autumn' ? 0.72 : season === 'spring' ? 0.5 : 0.28;
  if ((hour >= 5 && hour < 9) || (hour >= 17 && hour < 22)) base += 0.3; // ocaklar yanıyor
  if (hour >= 0 && hour < 4) base *= 0.5;
  return Math.min(1.2, base);
}

function drawPuffColumn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  seed: number,
  timeSec: number,
  opts: { amount: number; wind: number; rise: number; size: number; puffs: number; color: [number, number, number]; alpha: number; speed: number }
) {
  const { amount, wind, rise, size, puffs, color, alpha, speed } = opts;
  for (let i = 0; i < puffs; i++) {
    const a = (timeSec * speed + i / puffs + seed) % 1;
    const px = x + wind * a * a * rise * 0.9 + Math.sin(a * 6 + seed * 3) * size * 0.35;
    const py = y - a * rise;
    const r = size * (0.35 + a * 1.6);
    const fadeIn = a < 0.12 ? a / 0.12 : 1;
    const al = (1 - a) * fadeIn * alpha * amount;
    if (al < 0.004) continue;
    const g = ctx.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${al.toFixed(3)})`);
    g.addColorStop(1, `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------
// 3/4 Eğik 3B Şehir Halkı ve Kesintisiz Döngü Animasyonu
// ---------------------------------------------------------------------------

const MARKET_LOOP_SEC = 24;
const RIOT_LOOP_SEC = 12;

function smootherstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (10 + x * (-15 + 6 * x));
}

function smootherstepPrime(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  const om = 1 - x;
  return 30 * x * x * om * om;
}

/**
 * [0, 1) aralığındaki döngü saatini (u), başlangıç ve bitişi tamamen özdeş (C2 sürekli)
 * bir konum ilerlemesine p(u) ∈ [0, 1) ve türeve dp/du dönüştürür.
 * Duraklama aralıklarında hız tam 0 olur; ayaklar asla kaymaz ("moonwalk" olmaz).
 */
function evalLoopProgress(u: number, b1: number, b2: number, allowPause: boolean): { p: number; walkBlend: number } {
  if (!allowPause) {
    return { p: u, walkBlend: 1 };
  }
  let p = 0;
  let dpdu = 0;
  if (u < b1) {
    p = 0;
    dpdu = 0;
  } else if (u < 0.5) {
    const span = Math.max(0.05, 0.5 - b1);
    const s = (u - b1) / span;
    p = 0.5 * smootherstep(s);
    dpdu = (0.5 * smootherstepPrime(s)) / span;
  } else if (u < 0.5 + b2) {
    p = 0.5;
    dpdu = 0;
  } else {
    const span = Math.max(0.05, 0.5 - b2);
    const s = (u - 0.5 - b2) / span;
    p = 0.5 + 0.5 * smootherstep(s);
    dpdu = (0.5 * smootherstepPrime(s)) / span;
  }
  const walkBlend = smootherstep(Math.min(1, dpdu / 0.85));
  return { p, walkBlend };
}

/** Kapalı periyodik yürüyüş eğrisi: p=0 ve p=1'de konum ve teğet yönü birebir aynıdır. */
function samplePromenadeLoop(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rot: number,
  dirSign: number,
  wave2: number,
  p: number
): { x: number; y: number; heading: number } {
  const a = p * Math.PI * 2 * dirSign;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const c2 = Math.cos(2 * a);
  const s2 = Math.sin(2 * a);

  const lx = rx * (ca + wave2 * s2);
  const ly = ry * (sa + wave2 * 0.7 * c2);

  // Analitik türev (dx/da, dy/da)
  const dlx = rx * (-sa + 2 * wave2 * c2) * dirSign;
  const dly = ry * (ca - 1.4 * wave2 * s2) * dirSign;

  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  const x = cx + lx * cr - ly * sr;
  const y = cy + lx * sr + ly * cr;
  const vx = dlx * cr - dly * sr;
  const vy = dlx * sr + dly * cr;

  return { x, y, heading: Math.atan2(vy, vx) };
}

type HatKind = 'hair' | 'hood' | 'brim' | 'cap' | 'scarf';

/** Konik/organik uzuv çizimi (çubuk çizgiler yerine gerçekçi uyluk/baldır ve kol hacmi) */
function drawTaperedLimb(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r0: number,
  r1: number,
  fill: string | CanvasGradient
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x0 + nx * r0, y0 + ny * r0);
  ctx.lineTo(x1 + nx * r1, y1 + ny * r1);
  ctx.arc(x1, y1, r1, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.lineTo(x0 - nx * r0, y0 - ny * r0);
  ctx.arc(x0, y0, r0, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();
  ctx.fill();
}

/** Panorama güneş yönüne göre zemine uzayan yumuşak gerçekçi gölge + ayak altı temas gölgesi */
function drawCityCastShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  heightPx: number,
  sunX: -1 | 1,
  night: number
) {
  const alpha = 0.4 * (1 - night * 0.72);
  if (alpha <= 0.02) return;
  const castDir = -sunX;
  const tipX = x + castDir * heightPx * 0.92;
  const tipY = y + heightPx * 0.32;

  const g = ctx.createLinearGradient(x, y, tipX, tipY);
  g.addColorStop(0, `rgba(10, 9, 8, ${alpha.toFixed(3)})`);
  g.addColorStop(0.55, `rgba(12, 10, 8, ${(alpha * 0.5).toFixed(3)})`);
  g.addColorStop(1, 'rgba(12, 10, 8, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - 1.1, y - 0.35);
  ctx.quadraticCurveTo(x + castDir * heightPx * 0.44, y - heightPx * 0.02, tipX, tipY);
  ctx.quadraticCurveTo(x + castDir * heightPx * 0.38, y + heightPx * 0.34, x - 0.9, y + 0.75);
  ctx.closePath();
  ctx.fill();

  const cg = ctx.createRadialGradient(x, y + 0.25, 0, x, y + 0.25, Math.max(1.8, heightPx * 0.24));
  cg.addColorStop(0, `rgba(8, 7, 5, ${(alpha * 1.15).toFixed(3)})`);
  cg.addColorStop(1, 'rgba(8, 7, 5, 0)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.ellipse(x, y + 0.25, Math.max(1.8, heightPx * 0.24), Math.max(0.9, heightPx * 0.11), 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawCityPerson3D(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  pal: Palette,
  cloth: ClothPair,
  heading: number,
  stridePhase: number,
  walkBlend: number,
  loopU: number,
  seed: number,
  opts: {
    armsUp?: boolean;
    torch?: boolean;
    night: number;
    hasApron: boolean;
    hasBasket: boolean;
    hasPack: boolean;
    isSkirt: boolean;
    hatKind: HatKind;
  }
) {
  const h = s * pal.height;
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  const b: ObliqueBasis = { ox: x, oy: y, cosH, sinH };

  // Tüm sallanma ve titreme harmonikleri tam döngülüdür (loopU: 0 -> 1)
  const loopRad = loopU * Math.PI * 2;
  const idleSway = Math.sin(loopRad * 2 + seed * 3.1) * 0.03 * h * (1 - walkBlend);
  const bob = walkBlend * Math.abs(Math.sin(stridePhase)) * 0.15 * h + idleSway;
  const lean = walkBlend * 0.14 * s;
  const totalH = 4.9 * h;

  // 1. Panoramanın güneş açısına uygun uzayan gölge + temas gölgesi
  drawCityCastShadow(ctx, x, y, totalH, pal.sunX, opts.night);

  const frontFaceY = cosH >= 0 ? 0.28 * s : -0.28 * s;
  const backFaceY = -frontFaceY;
  const armSign = sinH >= 0 ? 1 : -1;

  // Gece olunca giysi parlaklığı doğal ortam ışığına uyar
  const [clothLit, clothShade] = cloth;
  const dayFade = 1 - opts.night * 0.35;

  const drawLeg = (ly: number, phaseOff: number, dark: boolean) => {
    const swing = walkBlend * Math.sin(stridePhase + phaseOff) * 0.54 * s + (1 - walkBlend) * (phaseOff === 0 ? 0.06 : -0.06) * s;
    const lift = walkBlend * Math.max(0, Math.cos(stridePhase + phaseOff)) * 0.2 * s;
    const [hipX, hipY] = proj(b, 0, ly, 2.1 * h + bob);
    const [kneeX, kneeY] = proj(b, swing * 0.52 + 0.06 * s, ly, 1.08 * h + lift * 0.55 + bob * 0.4);
    const [ankX, ankY] = proj(b, swing, ly, 0.18 * h + lift);
    const [toeX, toeY] = proj(b, swing + 0.2 * s, ly, 0.06 * h + lift);

    const legCol = dark ? '#1f1a15' : '#322921';
    const bootCol = dark ? '#17110c' : '#291d13';
    drawTaperedLimb(ctx, hipX, hipY, kneeX, kneeY, 0.21 * s, 0.16 * s, legCol);
    drawTaperedLimb(ctx, kneeX, kneeY, ankX, ankY, 0.15 * s, 0.11 * s, bootCol);
    drawTaperedLimb(ctx, ankX, ankY, toeX, toeY, 0.11 * s, 0.08 * s, bootCol);
  };

  // 2. Uzak bacak
  drawLeg(backFaceY, Math.PI, true);

  // 3. Uzak kol (arkada)
  if (!opts.armsUp) {
    const backArmSwing = walkBlend * Math.sin(stridePhase) * 0.36 * s;
    const [baShX, baShY] = proj(b, lean * 0.55, backFaceY * 1.42, 3.65 * h + bob);
    const [baElX, baElY] = proj(b, backArmSwing * 0.5, backFaceY * 1.5, 2.9 * h + bob);
    const [baHdX, baHdY] = proj(b, backArmSwing + 0.05 * s, backFaceY * 1.48, 2.25 * h + bob);
    drawTaperedLimb(ctx, baShX, baShY, baElX, baElY, 0.16 * s, 0.13 * s, clothShade);
    drawTaperedLimb(ctx, baElX, baElY, baHdX, baHdY, 0.13 * s, 0.09 * s, clothShade);
  }

  // 4. Sırt çantası veya heybe (varsa)
  if (opts.hasPack) {
    const [pkX, pkY] = proj(b, -0.4 * s + lean * 0.25, 0, 3.08 * h + bob);
    const pg = ctx.createLinearGradient(pkX - 0.35 * s, pkY - 0.4 * h, pkX + 0.35 * s, pkY + 0.4 * h);
    pg.addColorStop(0, '#785a39');
    pg.addColorStop(1, '#382615');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(pkX, pkY, 0.36 * s, 0.52 * h, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Gövde eklemleri (gerçekçi 1:7 insan oranı, küçük baş ve boyun)
  const hemZ = opts.isSkirt ? 0.65 * h : 1.85 * h;
  const [hemX, hemY] = proj(b, 0, 0, hemZ + bob);
  const [waistX, waistY] = proj(b, lean * 0.4, 0, 2.62 * h + bob);
  const [shX, shY] = proj(b, lean * 0.85, 0, 3.74 * h + bob);
  const [neckX, neckY] = proj(b, lean * 0.92, 0, 3.98 * h + bob);
  const [headX, headY] = proj(b, lean, 0, 4.35 * h + bob);

  const hemHalf = opts.isSkirt ? 0.72 * s : 0.52 * s;
  const skirtSway = opts.isSkirt ? walkBlend * Math.sin(stridePhase) * 0.1 * s : 0;

  // Işık yönüne göre hacimli gövde gradyanı
  const gX0 = shX + pal.sunX * 0.55 * s;
  const gX1 = shX - pal.sunX * 0.55 * s;
  const torsoGrad = ctx.createLinearGradient(gX0, shY, gX1, hemY);
  torsoGrad.addColorStop(0, clothLit);
  torsoGrad.addColorStop(1, clothShade);

  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.moveTo(hemX - hemHalf + skirtSway, hemY);
  ctx.quadraticCurveTo(waistX - 0.42 * s, waistY, shX - 0.5 * s, shY + 0.1 * h);
  ctx.quadraticCurveTo(shX, shY - 0.12 * h, shX + 0.5 * s, shY + 0.1 * h);
  ctx.quadraticCurveTo(waistX + 0.42 * s, waistY, hemX + hemHalf + skirtSway, hemY);
  ctx.quadraticCurveTo(hemX + skirtSway, hemY + 0.08 * h, hemX - hemHalf + skirtSway, hemY);
  ctx.closePath();
  ctx.fill();

  // Pazar önlüğü (doğal kırık beyaz/keten gölgeli)
  if (opts.hasApron) {
    const apGrad = ctx.createLinearGradient(waistX + pal.sunX * 0.4 * s, waistY, waistX - pal.sunX * 0.4 * s, hemY);
    apGrad.addColorStop(0, '#cfc6b0');
    apGrad.addColorStop(1, '#8a8270');
    ctx.fillStyle = apGrad;
    ctx.beginPath();
    ctx.moveTo(waistX - 0.38 * s, waistY + 0.04 * h);
    ctx.lineTo(waistX + 0.38 * s, waistY + 0.04 * h);
    ctx.lineTo(hemX + hemHalf * 0.68 + skirtSway, hemY);
    ctx.lineTo(hemX - hemHalf * 0.68 + skirtSway, hemY);
    ctx.closePath();
    ctx.fill();
  }

  // İnce deri kemer
  ctx.strokeStyle = '#332113';
  ctx.lineWidth = 0.22 * s;
  ctx.beginPath();
  ctx.moveTo(waistX - 0.4 * s, waistY);
  ctx.lineTo(waistX + 0.4 * s, waistY);
  ctx.stroke();

  // Güneş gören omuz ince vurgusu
  if (dayFade > 0.4) {
    ctx.strokeStyle = `rgba(248, 232, 200, ${(0.24 * dayFade).toFixed(2)})`;
    ctx.lineWidth = 0.24 * s;
    ctx.beginPath();
    ctx.moveTo(shX, shY + 0.05 * h);
    ctx.lineTo(shX + pal.sunX * 0.45 * s, shY + 0.14 * h);
    ctx.stroke();
  }

  // 6. Yakın bacak (etek giyiyorsa yalnızca alt ayak ucu görünür)
  if (!opts.isSkirt) {
    drawLeg(frontFaceY, 0, false);
  } else {
    const swing = walkBlend * Math.sin(stridePhase) * 0.36 * s;
    const [fx, fy] = proj(b, swing, frontFaceY * 0.7, 0.12 * h);
    ctx.fillStyle = '#241a12';
    ctx.beginPath();
    ctx.ellipse(fx, fy, 0.2 * s, 0.11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. Yakın kol + pazar sepeti / meşale / isyan kolu
  if (opts.armsUp) {
    const waveA = Math.sin(loopRad * 12 + seed * 5.2) * 0.26 * s;
    const waveB = Math.cos(loopRad * 12 + seed * 3.7) * 0.24 * s;
    drawTaperedLimb(ctx, shX - 0.44 * s, shY + 0.1 * h, shX - 0.76 * s + waveA, shY - 0.95 * h, 0.15 * s, 0.1 * s, clothLit);
    drawTaperedLimb(ctx, shX + 0.44 * s, shY + 0.1 * h, shX + 0.78 * s + waveB, shY - 1.02 * h, 0.15 * s, 0.1 * s, clothLit);
  } else {
    const frontArmSwing = walkBlend * Math.sin(stridePhase + Math.PI) * 0.36 * s;
    const [faShX, faShY] = proj(b, lean * 0.65, frontFaceY * 1.45, 3.65 * h + bob);
    const [faElX, faElY] = proj(b, frontArmSwing * 0.5 + (opts.torch ? 0.18 * s : 0.05 * s), frontFaceY * 1.54, 2.94 * h + bob);
    const [faHdX, faHdY] = proj(
      b,
      frontArmSwing + (opts.torch ? 0.36 * s : 0.12 * s),
      frontFaceY * 1.48,
      (opts.torch ? 2.85 : opts.hasBasket ? 2.45 : 2.28) * h + bob
    );

    drawTaperedLimb(ctx, faShX, faShY, faElX, faElY, 0.16 * s, 0.13 * s, clothLit);
    drawTaperedLimb(ctx, faElX, faElY, faHdX, faHdY, 0.13 * s, 0.09 * s, clothLit);

    ctx.fillStyle = pal.skinLit;
    ctx.beginPath();
    ctx.arc(faHdX, faHdY, 0.11 * s, 0, Math.PI * 2);
    ctx.fill();

    // Hasır pazar sepeti veya bohça
    if (opts.hasBasket && !opts.torch) {
      const bx = faHdX + armSign * 0.06 * s;
      const by = faHdY + 0.3 * h;
      const bg = ctx.createLinearGradient(bx - 0.3 * s, by - 0.25 * s, bx + 0.3 * s, by + 0.25 * s);
      bg.addColorStop(0, '#ab844e');
      bg.addColorStop(1, '#5e4321');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(bx, by, 0.36 * s, 0.28 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Meşale (tam döngülü alev titremesi + taş zemine sıcak ışık havuzu)
    if (opts.torch) {
      const [trTopX, trTopY] = proj(b, frontArmSwing + 0.56 * s, frontFaceY * 1.56, 3.92 * h + bob);
      drawTaperedLimb(ctx, faHdX, faHdY, trTopX, trTopY, 0.09 * s, 0.07 * s, '#45301d');

      const fl = 0.86 + 0.09 * Math.sin(loopRad * 24 + seed * 7.1) + 0.05 * Math.cos(loopRad * 40 + seed * 3.3);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Zemine düşen sıcak meşale ışığı
      const gg = ctx.createRadialGradient(x, y, 0, x, y, 6.2 * s * fl);
      gg.addColorStop(0, `rgba(255, 168, 72, ${(0.12 + opts.night * 0.16).toFixed(3)})`);
      gg.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.ellipse(x, y, 6.2 * s * fl, 3.1 * s * fl, 0, 0, Math.PI * 2);
      ctx.fill();

      const g = ctx.createRadialGradient(trTopX, trTopY, 0, trTopX, trTopY, 3.8 * s * fl);
      g.addColorStop(0, `rgba(255, 206, 122, ${(0.36 + opts.night * 0.24).toFixed(3)})`);
      g.addColorStop(0.38, `rgba(255, 134, 44, ${(0.14 + opts.night * 0.12).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 110, 30, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(trTopX, trTopY, 3.8 * s * fl, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff0b8';
      ctx.beginPath();
      ctx.arc(trTopX, trTopY - 0.18 * h, 0.32 * s * fl, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 8. Boyun ve gerçekçi 1:7 oval baş (çizgi film dış hatları yok, hacimli ışık geçişi)
  drawTaperedLimb(ctx, shX, shY, neckX, neckY, 0.14 * s, 0.11 * s, pal.skinShade);

  const hGrad = ctx.createRadialGradient(headX + pal.sunX * 0.1 * s, headY - 0.1 * h, 0.04 * s, headX, headY, 0.34 * s);
  hGrad.addColorStop(0, pal.skinLit);
  hGrad.addColorStop(1, pal.skinShade);
  ctx.fillStyle = hGrad;
  ctx.beginPath();
  ctx.ellipse(headX, headY, 0.27 * s, 0.32 * h, 0, 0, Math.PI * 2);
  ctx.fill();

  if (pal.ears === 'beast') {
    ctx.fillStyle = pal.hair;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(headX + sx * 0.12 * s, headY - 0.24 * h);
      ctx.lineTo(headX + sx * 0.32 * s, headY - 0.62 * h);
      ctx.lineTo(headX + sx * 0.34 * s, headY - 0.16 * h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (pal.ears === 'elf' || pal.ears === 'goblin') {
    ctx.fillStyle = pal.skinLit;
    const len = pal.ears === 'goblin' ? 0.45 : 0.28;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(headX + sx * 0.22 * s, headY - 0.03 * h);
      ctx.lineTo(headX + sx * (0.22 + len) * s, headY - 0.2 * h);
      ctx.lineTo(headX + sx * 0.24 * s, headY + 0.08 * h);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (opts.hatKind === 'brim') {
    ctx.fillStyle = '#8b6f44';
    ctx.beginPath();
    ctx.ellipse(headX, headY - 0.16 * h, 0.56 * s, 0.16 * h, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b532e';
    ctx.beginPath();
    ctx.arc(headX, headY - 0.18 * h, 0.28 * s, Math.PI, Math.PI * 2);
    ctx.fill();
  } else if (opts.hatKind === 'hood') {
    ctx.fillStyle = clothShade;
    ctx.beginPath();
    ctx.ellipse(headX, headY - 0.05 * h, 0.31 * s, 0.28 * h, 0, Math.PI * 0.86, Math.PI * 2.14);
    ctx.closePath();
    ctx.fill();
  } else if (opts.hatKind === 'scarf') {
    ctx.fillStyle = '#b7ab94';
    ctx.beginPath();
    ctx.ellipse(headX, headY - 0.08 * h, 0.3 * s, 0.26 * h, 0, Math.PI * 0.85, Math.PI * 2.15);
    ctx.closePath();
    ctx.fill();
  } else if (opts.hatKind === 'cap') {
    ctx.fillStyle = '#3d4552';
    ctx.beginPath();
    ctx.ellipse(headX, headY - 0.11 * h, 0.29 * s, 0.22 * h, 0, Math.PI * 0.9, Math.PI * 2.1);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = pal.hair;
    ctx.beginPath();
    ctx.ellipse(headX, headY - 0.09 * h, 0.29 * s, 0.25 * h, 0, Math.PI * 0.9, Math.PI * 2.1);
    ctx.closePath();
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------
// Kalabalık
// ---------------------------------------------------------------------------

type WalkZone =
  | { kind: 'plaza'; u: number; v: number; rx: number; ry: number; share: number }
  | { kind: 'lane'; pts: [number, number][]; halfWidth: number; share: number };

/**
 * Her şehrin yüksek çözünürlüklü panoramasına göre kalibre edilmiş yürünebilir
 * sokak, taş köprü ve açık meydan ağları ([u, v] ∈ [0, 1] normalize resim koordinatı).
 * Çatı, tente, ağaç, uçurum ve göl/nehir/kanal yüzeyleri kesinlikle dışlanır.
 */
const WALK_NETWORKS: Record<string, WalkZone[]> = {
  altinova: [
    // Merkez pazar iç taş meydanı (4 çadır arasındaki açık taş avlu)
    { kind: 'plaza', u: 0.532, v: 0.468, rx: 0.016, ry: 0.011, share: 0.26 },
    // Ana pazar–güney kapısı taş caddesi (ev duvarları ve arabalardan uzak orta şerit)
    { kind: 'lane', pts: [[0.512, 0.492], [0.520, 0.540], [0.504, 0.608], [0.488, 0.670]], halfWidth: 0.0045, share: 0.36 },
    // Kuzey pazar taş caddesi
    { kind: 'lane', pts: [[0.542, 0.415], [0.548, 0.345], [0.550, 0.275]], halfWidth: 0.004, share: 0.20 },
    // Güney kapı dışı kervan toprak yolu (burç köşesinden uzak dış yol)
    { kind: 'lane', pts: [[0.475, 0.915], [0.425, 0.908], [0.345, 0.878], [0.255, 0.858]], halfWidth: 0.005, share: 0.18 },
  ],
  yesilkoru: [
    // Pazar adasının doğu taş rıhtım caddesi (tentelerle binalar arasındaki açık döşeli yol)
    { kind: 'lane', pts: [[0.576, 0.436], [0.566, 0.495], [0.562, 0.555], [0.580, 0.592]], halfWidth: 0.004, share: 0.34 },
    // Orta kemerli taş kanal köprüsü (tam taş köprü güvertesi üstü)
    { kind: 'lane', pts: [[0.386, 0.406], [0.444, 0.388], [0.500, 0.398], [0.542, 0.418]], halfWidth: 0.0018, share: 0.16 },
    // Alt kemerli taş kanal köprüsü (tam taş köprü güvertesi üstü)
    { kind: 'lane', pts: [[0.492, 0.728], [0.512, 0.698], [0.548, 0.668], [0.594, 0.648]], halfWidth: 0.0018, share: 0.16 },
    // Üst kemerli taş kanal köprüsü (tam taş köprü güvertesi üstü)
    { kind: 'lane', pts: [[0.418, 0.284], [0.458, 0.256], [0.498, 0.256], [0.516, 0.264]], halfWidth: 0.0018, share: 0.10 },
    // Güneydoğu kemerli avlu taş meydanı
    { kind: 'lane', pts: [[0.742, 0.706], [0.788, 0.694]], halfWidth: 0.004, share: 0.08 },
    // Üst falez sırtı toprak yolu
    { kind: 'lane', pts: [[0.578, 0.106], [0.650, 0.089], [0.724, 0.056], [0.736, 0.015]], halfWidth: 0.003, share: 0.08 },
    // Güney kapı kemer içi taş merdivenleri
    { kind: 'lane', pts: [[0.618, 0.900], [0.606, 0.980]], halfWidth: 0.003, share: 0.08 },
  ],
  camliyuva: [
    // Büyük salon önü açık toprak teras (ahşap basamakların güneyinde)
    { kind: 'lane', pts: [[0.478, 0.414], [0.525, 0.416], [0.566, 0.424]], halfWidth: 0.0035, share: 0.24 },
    // Güney meydan yolu (ateş çukurunun batısı ve kuzeydoğusu — ateşe ve kulübelere değmez)
    { kind: 'lane', pts: [[0.412, 0.606], [0.456, 0.578], [0.476, 0.568]], halfWidth: 0.0038, share: 0.16 },
    { kind: 'lane', pts: [[0.524, 0.530], [0.565, 0.522]], halfWidth: 0.0038, share: 0.12 },
    // Doğu meydan açık toprak şeritleri
    { kind: 'lane', pts: [[0.618, 0.488], [0.652, 0.465]], halfWidth: 0.0035, share: 0.14 },
    { kind: 'lane', pts: [[0.635, 0.592], [0.665, 0.562]], halfWidth: 0.004, share: 0.12 },
    // Ana kazıklı kapı içi toprak yolu (arabanın önünden güney ev duvarının önünden geçer)
    { kind: 'lane', pts: [[0.272, 0.778], [0.342, 0.690], [0.395, 0.625], [0.415, 0.605]], halfWidth: 0.004, share: 0.22 },
  ],
  basakbuku: [
    // Kuzey ve güney kulübe sıraları arasındaki ana köy toprak yolu (çit ve çatılardan uzak açık yol)
    { kind: 'lane', pts: [[0.452, 0.534], [0.484, 0.545], [0.532, 0.542], [0.570, 0.524]], halfWidth: 0.0032, share: 0.86 },
    // Değirmen önü ahşap köprü / rıhtım
    { kind: 'lane', pts: [[0.526, 0.428], [0.554, 0.418]], halfWidth: 0.0016, share: 0.14 },
  ],
  sogutcay: [
    // Üst köy toprak yolu (kuzey kulübe çitlerinden ve nehirden uzak açık yol)
    { kind: 'lane', pts: [[0.518, 0.300], [0.500, 0.365], [0.488, 0.440]], halfWidth: 0.004, share: 0.34 },
    // Alt köy toprak yolu (tekerlek izlerinin ortasında, çitlerden solda)
    { kind: 'lane', pts: [[0.494, 0.522], [0.534, 0.610], [0.568, 0.720], [0.618, 0.845]], halfWidth: 0.0045, share: 0.50 },
    // Alt yol çatalı açık toprak şerit
    { kind: 'lane', pts: [[0.596, 0.805], [0.642, 0.822]], halfWidth: 0.004, share: 0.16 },
  ],
  'goblin-ini': [
    // Mağara ve ocaklar önündeki açık toprak meydan (ateş yığını, çadır ve kazıklardan uzak)
    { kind: 'lane', pts: [[0.448, 0.608], [0.506, 0.608], [0.568, 0.592]], halfWidth: 0.0045, share: 0.40 },
    // Mağara ağzı iç toprak önü (kazık çitlerin arasında)
    { kind: 'lane', pts: [[0.462, 0.456], [0.492, 0.460], [0.504, 0.470]], halfWidth: 0.003, share: 0.20 },
    // Batı giriş toprak yolu (kayalıktan ve çadırdan önce açık yol)
    { kind: 'lane', pts: [[0.120, 0.778], [0.185, 0.722], [0.242, 0.692]], halfWidth: 0.0045, share: 0.24 },
    // Doğu üst dağ patikası (gözetleme kulesi ve nehirden uzak)
    { kind: 'lane', pts: [[0.805, 0.352], [0.832, 0.308], [0.852, 0.282]], halfWidth: 0.004, share: 0.16 },
  ],
};

interface CompiledLane {
  pts: [number, number][];
  cumLen: number[];
  normals: [number, number][];
  totalLen: number;
}

function compileLane(pts: [number, number][], imgW: number, imgH: number): CompiledLane {
  const pxPts: [number, number][] = pts.map(([u, v]) => [u * imgW, v * imgH]);
  const n = pxPts.length;
  const cumLen: number[] = [0];
  const segTangents: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pxPts[i + 1][0] - pxPts[i][0];
    const dy = pxPts[i + 1][1] - pxPts[i][1];
    const len = Math.hypot(dx, dy) || 1;
    cumLen.push(cumLen[i] + len);
    segTangents.push([dx / len, dy / len]);
  }
  const normals: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    let tx = 0;
    let ty = 0;
    if (i > 0) {
      tx += segTangents[i - 1][0];
      ty += segTangents[i - 1][1];
    }
    if (i < n - 1) {
      tx += segTangents[i][0];
      ty += segTangents[i][1];
    }
    const len = Math.hypot(tx, ty) || 1;
    normals.push([-ty / len, tx / len]);
  }
  return { pts: pxPts, cumLen, normals, totalLen: cumLen[n - 1] || 1 };
}

function evalLanePoint(lane: CompiledLane, tNorm: number, latPx: number): [number, number] {
  const d = Math.max(0, Math.min(1, tNorm)) * lane.totalLen;
  const n = lane.pts.length;
  if (n < 2) return lane.pts[0] ?? [0, 0];
  let i = 0;
  while (i < n - 2 && d > lane.cumLen[i + 1]) i++;
  const segLen = Math.max(0.001, lane.cumLen[i + 1] - lane.cumLen[i]);
  const f = Math.max(0, Math.min(1, (d - lane.cumLen[i]) / segLen));
  const cx = lane.pts[i][0] + (lane.pts[i + 1][0] - lane.pts[i][0]) * f;
  const cy = lane.pts[i][1] + (lane.pts[i + 1][1] - lane.pts[i][1]) * f;
  let nx = lane.normals[i][0] + (lane.normals[i + 1][0] - lane.normals[i][0]) * f;
  let ny = lane.normals[i][1] + (lane.normals[i + 1][1] - lane.normals[i][1]) * f;
  const nl = Math.hypot(nx, ny) || 1;
  nx /= nl;
  ny /= nl;
  return [cx + nx * latPx, cy + ny * latPx];
}

/** Sokak/köprü koridorunda p ∈ [0, 1) için kusursuz kapalı gidiş-dönüş yürüyüşü */
function sampleLaneLoop(
  lane: CompiledLane,
  tA: number,
  tB: number,
  latAmp: number,
  dirSign: number,
  p: number
): { x: number; y: number; heading: number } {
  const tMid = (tA + tB) * 0.5;
  const tAmp = (tB - tA) * 0.5;
  const sample = (pv: number): [number, number] => {
    const theta = pv * Math.PI * 2;
    const t = tMid - tAmp * Math.cos(theta);
    const lat = dirSign * latAmp * Math.sin(theta);
    return evalLanePoint(lane, t, lat);
  };
  const [x, y] = sample(p);
  const [x2, y2] = sample((p + 0.004) % 1);
  return { x, y, heading: Math.atan2(y2 - y, x2 - x) };
}

function walkerCount(state: WorldEconomyState, sid: string, hour: number, night: number): { n: number; nightGuards: boolean } {
  const base: Record<string, number> = { altinova: 34, yesilkoru: 24, camliyuva: 20, basakbuku: 14, sogutcay: 14, 'goblin-ini': 18 };
  let n = base[sid] ?? 12;
  const s = state.settlements[sid as SettlementId];
  const crises = s?.crises ?? [];
  if (crises.some((c) => c.kind === 'plague')) n *= 0.25;
  if (crises.some((c) => c.kind === 'crime_wave')) n *= 0.7;
  if (s?.festival) n *= 1.8;
  if (state.weather === 'storm') n *= 0.15;
  else if (state.weather === 'rain') n *= 0.45;
  else if (state.weather === 'snow') n *= 0.6;
  const dayFactor = hour >= 7 && hour < 19 ? 1 : hour >= 5 && hour < 22 ? 0.45 : 0.08;
  n *= dayFactor;
  if (s?.festival && night > 0.3) n = Math.max(n, (base[sid] ?? 12) * 0.9);
  return { n: Math.round(n), nightGuards: night > 0.5 };
}

const HAT_KINDS: HatKind[] = ['hair', 'hair', 'hood', 'brim', 'cap', 'scarf'];

function drawCrowd(
  ctx: CanvasRenderingContext2D,
  zones: WalkZone[],
  n: number,
  pal: Palette,
  timeSec: number,
  night: number,
  scale: number,
  imgW: number,
  imgH: number,
  seedBase: number,
  opts: { armsUp?: number; torches?: number; tight?: number; speed?: number }
) {
  if (n <= 0 || zones.length === 0) return;
  const isRiot = (opts.speed ?? 1) > 1.2 || (opts.armsUp ?? 0) > 0;
  const loopSec = isRiot ? RIOT_LOOP_SEC : MARKET_LOOP_SEC;
  const uGlobal = (((timeSec % loopSec) + loopSec) % loopSec) / loopSec;

  const people: {
    x: number;
    y: number;
    i: number;
    heading: number;
    stridePhase: number;
    walkBlend: number;
    uLocal: number;
  }[] = [];

  const total = zones.reduce((a, z) => a + z.share, 0);
  let idx = 0;
  for (const z of zones) {
    const m = Math.round((n * z.share) / total);
    const compiledLane = z.kind === 'lane' ? compileLane(z.pts, imgW, imgH) : null;
    for (let j = 0; j < m; j++, idx++) {
      const k = seedBase + idx;
      const uOff = hash01(k * 2.71);
      const uLocal = (uGlobal + uOff) % 1;
      const dirSign = hash01(k * 8.17) > 0.5 ? 1 : -1;

      // %75'i tezgâhlarda/yol kenarında durup soluklanır, %25'i sürekli devriye / ulak gibi yürür
      const allowPause = !isRiot && hash01(k * 9.41) > 0.25;
      const b1 = 0.08 + hash01(k * 1.91) * 0.09;
      const b2 = 0.08 + hash01(k * 4.33) * 0.09;
      const { p, walkBlend } = evalLoopProgress(uLocal, b1, b2, allowPause);

      if (z.kind === 'plaza') {
        const tight = opts.tight ?? 1;
        const rr = 0.34 + hash01(k * 5.5) * 0.66;
        const rx = z.rx * imgW * rr * tight;
        const ry = z.ry * imgH * rr * tight;
        const rot = (hash01(k * 2.13) - 0.5) * 0.5;
        const wave2 = (hash01(k * 3.77) - 0.5) * 0.18;

        const perim = Math.PI * (rx + ry);
        const halfSteps = Math.max(4, Math.min(10, Math.round(perim / 13)));
        const stridePhase = p * halfSteps * 2 * Math.PI * 2;
        const { x, y, heading } = samplePromenadeLoop(z.u * imgW, z.v * imgH, rx, ry, rot, dirSign, wave2, p);
        people.push({ x, y, i: k, heading, stridePhase, walkBlend, uLocal });
      } else if (compiledLane) {
        const span = Math.min(0.88, 0.38 + hash01(k * 3.17) * 0.5);
        const tA = hash01(k * 2.13) * (1 - span);
        const tB = tA + span;
        const halfW = z.halfWidth * imgW * (opts.tight ?? 1);
        const latAmp = (0.28 + hash01(k * 5.5) * 0.62) * halfW;

        const pathLen = 2 * span * compiledLane.totalLen;
        const halfSteps = Math.max(4, Math.min(12, Math.round(pathLen / 14)));
        const stridePhase = p * halfSteps * 2 * Math.PI * 2;
        const { x, y, heading } = sampleLaneLoop(compiledLane, tA, tB, latAmp, dirSign, p);
        people.push({ x, y, i: k, heading, stridePhase, walkBlend, uLocal });
      }
    }
  }

  people.sort((a, b) => a.y - b.y);
  for (const p of people) {
    const cloth = pal.cloth[p.i % pal.cloth.length];
    const depthScale = 0.84 + 0.32 * Math.max(0, Math.min(1, p.y / Math.max(1, imgH)));
    const s = scale * pal.scaleMul * depthScale * (0.93 + hash01(p.i * 8.8) * 0.14);
    const isSkirt = pal.ears !== 'goblin' && !isRiot && hash01(p.i * 2.93) < 0.38;
    const hatKind = pal.ears === 'goblin' ? 'hair' : HAT_KINDS[Math.floor(hash01(p.i * 4.7) * HAT_KINDS.length)];
    const hasApron = !isRiot && hash01(p.i * 7.2) < 0.32;
    const hasBasket = !isRiot && hash01(p.i * 5.9) < 0.4;
    const hasPack = !isRiot && !isSkirt && !hasApron && hash01(p.i * 6.1) < 0.28;
    drawCityPerson3D(ctx, p.x, p.y, s, pal, cloth, p.heading, p.stridePhase, p.walkBlend, p.uLocal, p.i, {
      armsUp: hash01(p.i * 3.3) < (opts.armsUp ?? 0),
      torch: hash01(p.i * 6.6) < (opts.torches ?? 0),
      night,
      hasApron,
      hasBasket,
      hasPack,
      isSkirt,
      hatKind,
    });
  }
}

// ---------------------------------------------------------------------------
// Yangın
// ---------------------------------------------------------------------------

function drawFire(ctx: CanvasRenderingContext2D, spot: Spot, timeSec: number, intensity: number, wind: number, scale: number, night = 0) {
  const fx = spot.x;
  const fy = spot.y;
  // Kara duman sütunu (gece alevlerin ışığıyla alttan kızıl görünür)
  drawPuffColumn(ctx, fx, fy - 10 * scale, 0.3, timeSec, {
    amount: Math.min(1, intensity * 1.2),
    wind: 1 + wind,
    rise: 85 * scale,
    size: 12 * scale,
    puffs: 18,
    color: night > 0.5 ? [150, 98, 72] : [58, 54, 52],
    alpha: 0.85,
    speed: 0.08,
  });
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Kızıl ışıma
  const glowR = 46 * scale * (0.92 + Math.sin(timeSec * 7) * 0.05 + Math.sin(timeSec * 11.3) * 0.03);
  const g = ctx.createRadialGradient(fx, fy - 4 * scale, 0, fx, fy - 4 * scale, glowR);
  g.addColorStop(0, `rgba(255, 150, 60, ${((0.32 + night * 0.25) * intensity).toFixed(3)})`);
  g.addColorStop(0.45, `rgba(255, 90, 25, ${((0.12 + night * 0.12) * intensity).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255, 60, 10, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(fx, fy - 4 * scale, glowR, 0, Math.PI * 2);
  ctx.fill();
  // Alev parçacıkları: alttan sarı-beyaz doğar, yükseldikçe kızarıp söner
  const n = 46;
  const width = 15 * scale;
  const height = 20 * scale * (0.6 + intensity * 0.4);
  for (let i = 0; i < n; i++) {
    const life = 0.55 + hash01(i * 2.7) * 0.5;
    const a = ((timeSec / life + hash01(i * 5.1)) % 1);
    const base = (hash01(i * 3.3) - 0.5) * 2;
    const x = fx + base * width * (1 - a * 0.6) + wind * a * a * 9 * scale + Math.sin(timeSec * 9 + i) * a * 1.5 * scale;
    const y = fy - a * height * (0.7 + hash01(i * 7.7) * 0.6);
    const r = (1 - a * 0.75) * (3.2 + hash01(i * 1.9) * 2.4) * scale;
    const gr = Math.round(230 - a * 170);
    const bl = Math.round(120 - a * 110);
    const al = (1 - a) * 0.55 * intensity;
    const pg = ctx.createRadialGradient(x, y, 0, x, y, r);
    pg.addColorStop(0, `rgba(255, ${gr}, ${bl}, ${al.toFixed(3)})`);
    pg.addColorStop(1, `rgba(255, ${Math.max(0, gr - 60)}, 0, 0)`);
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Kıvılcımlar
  ctx.fillStyle = 'rgba(255, 225, 150, 0.95)';
  for (let i = 0; i < 24; i++) {
    const a = (timeSec * 0.5 + hash01(i * 3.9)) % 1;
    const x = fx + (hash01(i * 7.1) - 0.5) * width * 2 + wind * a * 26 * scale + Math.sin(a * 12 + i) * 3 * scale;
    const y = fy - height * 0.6 - a * 50 * scale;
    ctx.globalAlpha = (1 - a) * intensity;
    ctx.beginPath();
    ctx.arc(x, y, 0.55 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Havai fişek
// ---------------------------------------------------------------------------

const FIREWORK_COLORS: Record<string, string[]> = {
  default: ['255, 214, 102', '255, 120, 120', '140, 200, 255', '190, 255, 170', '255, 170, 240'],
  yedi_dal: ['200, 255, 200', '220, 240, 255', '170, 240, 210', '255, 250, 210'],
  av: ['255, 170, 80', '255, 220, 140', '255, 110, 60'],
};

function drawFireworks(ctx: CanvasRenderingContext2D, imgW: number, imgH: number, timeSec: number, festivalId: string, scale: number) {
  const colors = FIREWORK_COLORS[festivalId] ?? FIREWORK_COLORS.default;
  const life = 2.6;
  const every = 0.45;
  const newest = Math.floor(timeSec / every);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let k = newest - 6; k <= newest; k++) {
    if (hash01(k * 1.37) > 0.8) continue;
    const t = timeSec - k * every;
    if (t < 0 || t > life) continue;
    const bx = imgW * (0.18 + hash01(k * 4.3) * 0.64);
    const by = imgH * (0.06 + hash01(k * 2.7) * 0.2);
    const groundY = imgH * 0.6;
    const col = colors[Math.floor(hash01(k * 9.9) * colors.length)];
    const rise = 0.7;
    if (t < rise) {
      const p = t / rise;
      const y = groundY + (by - groundY) * (1 - (1 - p) * (1 - p));
      ctx.fillStyle = 'rgba(255, 230, 180, 0.9)';
      ctx.beginPath();
      ctx.arc(bx, y, 1.1 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 200, 140, 0.35)';
      ctx.lineWidth = 0.8 * scale;
      ctx.beginPath();
      ctx.moveTo(bx, y);
      ctx.lineTo(bx, y + 14 * scale);
      ctx.stroke();
      continue;
    }
    const p = (t - rise) / (life - rise);
    const n = 48;
    const radius = (62 + hash01(k * 6.1) * 36) * scale;
    const fade = Math.max(0, 1 - p);
    if (p < 0.12) {
      const fg = ctx.createRadialGradient(bx, by, 0, bx, by, radius * 1.4);
      fg.addColorStop(0, `rgba(${col}, ${(0.35 * (1 - p / 0.12)).toFixed(3)})`);
      fg.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(bx, by, radius * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + hash01(k) * 0.5;
      const sp = 0.75 + hash01(k * 3 + i) * 0.25;
      const d = radius * sp * (1 - Math.pow(1 - p, 2.2));
      const x = bx + Math.cos(ang) * d;
      const y = by + Math.sin(ang) * d + p * p * 26 * scale;
      ctx.fillStyle = `rgba(${col}, ${(fade * 0.95).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, (1.1 - p * 0.5) * scale, 0, Math.PI * 2);
      ctx.fill();
      // iz
      ctx.strokeStyle = `rgba(${col}, ${(fade * 0.3).toFixed(3)})`;
      ctx.lineWidth = 0.6 * scale;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(bx + Math.cos(ang) * d * 0.82, by + Math.sin(ang) * d * 0.82 + p * p * 20 * scale);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Ana çizim
// ---------------------------------------------------------------------------

export interface CityFxFrame {
  city: WalledCity;
  state: WorldEconomyState;
  lighting: DayNightLighting;
  hour: number;
  timeSec: number;
  wind: number;
  imgW: number;
  imgH: number;
}

/** Resim uzayında, gece/şafak bindirmesinden sonra çağrılır. */
export function drawCityLife(ctx: CanvasRenderingContext2D, f: CityFxFrame) {
  const { city, state, lighting, hour, timeSec, wind, imgW, imgH } = f;
  const sid = city.id;
  const sim = state.settlements[sid as SettlementId];
  const night = lighting.nightBlend;
  const pal = PALETTES[sid] ?? PALETTES.altinova;
  // Panorama genişliğine göre figür ölçeği (1376 px genişlikte ~1)
  const scale = imgW / 1376;
  const crises = sim?.crises ?? [];
  const fire = crises.find((c) => c.kind === 'fire');
  const riot = crises.find((c) => c.kind === 'riot');
  const plague = crises.some((c) => c.kind === 'plague');

  // 1. Baca dumanı
  const amount = smokeAmount(state, hour);
  const smokeCol: [number, number, number] = night > 0.5 ? [120, 126, 138] : [228, 228, 224];
  for (const c of chimneysFor(city, imgW, imgH)) {
    drawPuffColumn(ctx, c.x, c.y, c.seed, timeSec, {
      amount: c.big ? 1 : amount,
      wind: wind,
      rise: (c.big ? 90 : 60) * scale,
      size: (c.big ? 12 : 8) * scale,
      puffs: 7,
      color: c.dark ? [96, 88, 80] : smokeCol,
      alpha: c.dark ? 0.6 : night > 0.5 ? 0.42 : 0.55,
      speed: 0.11 + (c.seed % 1) * 0.04,
    });
  }

  // 2. Halk: yalnızca şehre özel kalibre edilmiş açık meydan, sokak ve köprü ağlarında gezer
  const fallbackSpot = landmarkSpot(city, 'market', imgW, imgH) ?? landmarkSpot(city, 'streets', imgW, imgH);
  const walkZones: WalkZone[] =
    WALK_NETWORKS[sid] ??
    (fallbackSpot
      ? [{ kind: 'plaza', u: fallbackSpot.x / imgW, v: fallbackSpot.y / imgH, rx: (fallbackSpot.r * 0.22) / imgW, ry: (fallbackSpot.r * 0.14) / imgH, share: 1 }]
      : []);
  const { n, nightGuards } = walkerCount(state, sid, hour, night);
  drawCrowd(ctx, walkZones, n, pal, timeSec, night, scale * 2.55, imgW, imgH, 11, {
    torches: nightGuards ? 0.6 : 0,
  });

  // 3. İsyan: halkın toplandığı ana açık meydan / caddede kopar
  if (riot && walkZones.length > 0) {
    const primary = walkZones[0];
    let riotX = imgW * 0.5;
    let riotY = imgH * 0.5;
    let riotR = 46 * scale;
    if (primary.kind === 'plaza') {
      riotX = primary.u * imgW;
      riotY = primary.v * imgH;
      riotR = Math.max(36 * scale, primary.rx * imgW * 1.6);
    } else {
      const compiled = compileLane(primary.pts, imgW, imgH);
      [riotX, riotY] = evalLanePoint(compiled, 0.5, 0);
      riotR = Math.max(38 * scale, compiled.totalLen * 0.35);
    }
    ctx.save();
    const rg = ctx.createRadialGradient(riotX, riotY, 0, riotX, riotY, riotR);
    rg.addColorStop(0, `rgba(180, 40, 20, ${(0.16 + night * 0.12).toFixed(3)})`);
    rg.addColorStop(1, 'rgba(180, 40, 20, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(riotX, riotY, riotR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // devrilmiş, yanan bir araba
    drawFire(ctx, { x: riotX + 12 * scale, y: riotY + 4 * scale, r: 10 }, timeSec, 0.6, wind, scale * 0.9, night);
    const riotZones = walkZones.slice(0, Math.min(2, walkZones.length));
    drawCrowd(ctx, riotZones, Math.round(36 * (sid === 'altinova' ? 1.2 : 0.85)), pal, timeSec, night, scale * 2.65, imgW, imgH, 400, {
      armsUp: 0.55,
      torches: night > 0.3 ? 0.45 : 0.1,
      tight: 0.75,
      speed: 1.8,
    });
  }

  // 4. Yangın
  if (fire) {
    const candidates = ['streets', 'market', 'tavern', 'manor'].map((id) => landmarkSpot(city, id, imgW, imgH)).filter(Boolean) as Spot[];
    if (candidates.length > 0) {
      const spot = candidates[Math.floor(hash01(fire.startedAt * 0.001) * candidates.length)];
      const span = Math.max(1, fire.untilMinutes - fire.startedAt);
      const prog = Math.max(0, Math.min(1, (state.lastSimMinutes - fire.startedAt) / span));
      const intensity = 0.45 + 0.55 * Math.sin(Math.min(1, prog * 1.3) * Math.PI) ;
      const off = { x: spot.x + (hash01(fire.startedAt) - 0.5) * spot.r * 0.4, y: spot.y - spot.r * 0.1, r: spot.r };
      drawFire(ctx, off, timeSec, Math.max(0.35, intensity), wind, scale * 2.2, night);
    }
  }

  // 5. Salgın: solgun pus, boş sokaklar
  if (plague) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgba(214, 226, 196, 0.5)';
    ctx.fillRect(0, 0, imgW, imgH);
    ctx.restore();
  }

  // 6. Şenlik: gece havai fişek
  if (sim?.festival && lighting.lanternIntensity > 0.35 && sid !== 'goblin-ini') {
    drawFireworks(ctx, imgW, imgH, timeSec, sim.festival.id, scale);
  }
}
