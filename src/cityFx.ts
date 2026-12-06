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

type Palette = { cloth: string[]; skin: string; hair: string; ears?: 'elf' | 'beast' | 'goblin'; height: number };

const PALETTES: Record<string, Palette> = {
  altinova: { cloth: ['#7c2d12', '#334155', '#6b4f2a', '#1e3a5f', '#7f1d1d', '#57534e', '#a16207'], skin: '#e0c6a4', hair: '#3b2a1a', height: 1 },
  yesilkoru: { cloth: ['#14532d', '#e7e5e4', '#3f6212', '#a8a29e', '#065f46', '#d6d3d1'], skin: '#ecdcc4', hair: '#e7d9a8', ears: 'elf', height: 1.12 },
  camliyuva: { cloth: ['#78350f', '#57534e', '#44403c', '#713f12', '#3f3f46'], skin: '#d6b48c', hair: '#6b4f3a', ears: 'beast', height: 1.02 },
  basakbuku: { cloth: ['#a16207', '#57534e', '#65a30d', '#78350f', '#e7e5e4'], skin: '#e3c49c', hair: '#5a3e28', height: 1 },
  sogutcay: { cloth: ['#1e40af', '#57534e', '#78350f', '#155e75', '#e7e5e4'], skin: '#e0c29a', hair: '#4a3626', height: 1 },
  'goblin-ini': { cloth: ['#3f3f1f', '#57432a', '#2f2a1a', '#4d3b23'], skin: '#6b8e3a', hair: '#2a2a18', ears: 'goblin', height: 0.78 },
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
// Küçük insan figürü
// ---------------------------------------------------------------------------

function drawPerson(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  pal: Palette,
  cloth: string,
  phase: number,
  dir: number,
  opts: { moving: boolean; armsUp?: boolean; torch?: boolean; night: number }
) {
  const hgt = s * pal.height;
  const step = opts.moving ? Math.sin(phase) : 0;
  const bob = opts.moving ? Math.abs(step) * 0.25 * s : 0;
  // gölge
  ctx.fillStyle = 'rgba(14, 12, 10, 0.35)';
  ctx.beginPath();
  ctx.ellipse(x - 0.8 * s, y + 0.25 * s, 1.5 * s, 0.55 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // bacaklar
  ctx.strokeStyle = '#2b2018';
  ctx.lineWidth = 0.55 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 0.3 * s, y - 1.6 * hgt);
  ctx.lineTo(x - 0.35 * s + step * 0.6 * s * dir, y);
  ctx.moveTo(x + 0.3 * s, y - 1.6 * hgt);
  ctx.lineTo(x + 0.35 * s - step * 0.6 * s * dir, y);
  ctx.stroke();
  // gövde
  const top = y - 3.6 * hgt - bob;
  ctx.fillStyle = cloth;
  ctx.beginPath();
  ctx.moveTo(x - 0.95 * s, y - 1.3 * hgt - bob);
  ctx.lineTo(x - 0.7 * s, top);
  ctx.lineTo(x + 0.7 * s, top);
  ctx.lineTo(x + 0.95 * s, y - 1.3 * hgt - bob);
  ctx.closePath();
  ctx.fill();
  // kollar
  if (opts.armsUp) {
    const wave = Math.sin(phase * 1.7) * 0.5 * s;
    ctx.strokeStyle = cloth;
    ctx.lineWidth = 0.5 * s;
    ctx.beginPath();
    ctx.moveTo(x + 0.6 * s, top + 0.3 * s);
    ctx.lineTo(x + 1.1 * s + wave * 0.3, top - 1.5 * s + wave);
    ctx.stroke();
  }
  // baş
  const hy = top - 0.75 * s;
  ctx.fillStyle = pal.skin;
  ctx.beginPath();
  ctx.arc(x, hy, 0.62 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.hair;
  ctx.beginPath();
  ctx.arc(x, hy - 0.15 * s, 0.64 * s, Math.PI, Math.PI * 2);
  ctx.fill();
  if (pal.ears === 'beast') {
    ctx.fillStyle = pal.hair;
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + sx * 0.25 * s, hy - 0.5 * s);
      ctx.lineTo(x + sx * 0.6 * s, hy - 1.35 * s);
      ctx.lineTo(x + sx * 0.7 * s, hy - 0.35 * s);
      ctx.fill();
    }
  } else if (pal.ears === 'elf' || pal.ears === 'goblin') {
    ctx.strokeStyle = pal.skin;
    ctx.lineWidth = 0.28 * s;
    ctx.beginPath();
    const len = pal.ears === 'goblin' ? 0.9 : 0.6;
    ctx.moveTo(x - 0.5 * s, hy);
    ctx.lineTo(x - (0.5 + len) * s, hy - 0.45 * s);
    ctx.moveTo(x + 0.5 * s, hy);
    ctx.lineTo(x + (0.5 + len) * s, hy - 0.45 * s);
    ctx.stroke();
  }
  if (opts.torch) {
    const tx = x + 1.1 * s;
    const ty = top - 1.6 * s;
    ctx.strokeStyle = '#4a3420';
    ctx.lineWidth = 0.35 * s;
    ctx.beginPath();
    ctx.moveTo(x + 0.7 * s, top + 0.6 * s);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    const fl = 0.8 + Math.sin(phase * 5.3) * 0.2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(tx, ty, 0, tx, ty, 4.2 * s * fl);
    g.addColorStop(0, `rgba(255, 200, 110, ${(0.3 + opts.night * 0.2).toFixed(3)})`);
    g.addColorStop(0.35, `rgba(255, 130, 40, ${(0.12 + opts.night * 0.1).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255, 110, 30, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(tx, ty, 4.2 * s * fl, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(tx, ty - 0.3 * s, 0.45 * s * fl, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Kalabalık
// ---------------------------------------------------------------------------

interface CrowdZone {
  spot: Spot;
  share: number;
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

function drawCrowd(
  ctx: CanvasRenderingContext2D,
  zones: CrowdZone[],
  n: number,
  pal: Palette,
  timeSec: number,
  night: number,
  scale: number,
  seedBase: number,
  opts: { armsUp?: number; torches?: number; tight?: number; speed?: number }
) {
  if (n <= 0 || zones.length === 0) return;
  const people: { x: number; y: number; i: number; dir: number; moving: boolean }[] = [];
  const total = zones.reduce((a, z) => a + z.share, 0);
  let idx = 0;
  for (const z of zones) {
    const m = Math.round((n * z.share) / total);
    const rx = z.spot.r * (opts.tight ?? 0.34);
    const ry = rx * 0.42;
    for (let j = 0; j < m; j++, idx++) {
      const k = seedBase + idx;
      const w1 = (0.05 + hash01(k * 1.3) * 0.1) * (opts.speed ?? 1);
      const w2 = (0.04 + hash01(k * 2.9) * 0.09) * (opts.speed ?? 1);
      const p1 = hash01(k * 4.1) * 6.28;
      const p2 = hash01(k * 7.3) * 6.28;
      const rr = 0.25 + hash01(k * 5.5) * 0.75;
      const x = z.spot.x + Math.sin(timeSec * w1 + p1) * rx * rr;
      const y = z.spot.y + Math.sin(timeSec * w2 + p2) * ry * rr;
      const vx = Math.cos(timeSec * w1 + p1) * w1 * rx;
      // bazıları bir süre durup alışveriş eder
      const moving = Math.sin(timeSec * 0.13 + k) > -0.35;
      people.push({ x, y, i: k, dir: vx >= 0 ? 1 : -1, moving });
    }
  }
  people.sort((a, b) => a.y - b.y);
  for (const p of people) {
    const cloth = pal.cloth[p.i % pal.cloth.length];
    const s = scale * (0.92 + hash01(p.i * 8.8) * 0.16);
    drawPerson(ctx, p.x, p.y, s, pal, cloth, timeSec * 6.5 + p.i, p.dir, {
      moving: p.moving,
      armsUp: hash01(p.i * 3.3) < (opts.armsUp ?? 0),
      torch: hash01(p.i * 6.6) < (opts.torches ?? 0),
      night,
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

  // 2. Halk
  const market = landmarkSpot(city, 'market', imgW, imgH);
  const streets = landmarkSpot(city, 'streets', imgW, imgH);
  const tavern = landmarkSpot(city, 'tavern', imgW, imgH);
  const zones: CrowdZone[] = [];
  // Kalabalık açık alanlarda toplanır (pazar meydanı ve hanın önü); çatıların üstüne taşmaz.
  if (market) zones.push({ spot: market, share: riot ? 0.3 : 0.75 });
  if (tavern) zones.push({ spot: { ...tavern, y: tavern.y + tavern.r * 0.12, r: tavern.r * 0.45 }, share: 0.25 });
  if (zones.length === 0 && streets) zones.push({ spot: streets, share: 1 });
  const { n, nightGuards } = walkerCount(state, sid, hour, night);
  drawCrowd(ctx, zones, n, pal, timeSec, night, scale * 2.4, 11, {
    torches: nightGuards ? 0.6 : 0,
    tight: 0.5,
  });

  // 3. İsyan
  if (riot) {
    const spot = market ?? streets;
    if (spot) {
      ctx.save();
      const rg = ctx.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, spot.r * 0.8);
      rg.addColorStop(0, `rgba(180, 40, 20, ${(0.16 + night * 0.12).toFixed(3)})`);
      rg.addColorStop(1, 'rgba(180, 40, 20, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, spot.r * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // devrilmiş, yanan bir araba
      drawFire(ctx, { x: spot.x + spot.r * 0.32, y: spot.y + spot.r * 0.08, r: 10 }, timeSec, 0.6, wind, scale * 0.9, night);
      drawCrowd(ctx, [{ spot, share: 1 }], Math.round(40 * (sid === 'altinova' ? 1.2 : 0.8)), pal, timeSec, night, scale * 2.5, 400, {
        armsUp: 0.55,
        torches: night > 0.3 ? 0.45 : 0.1,
        tight: 0.3,
        speed: 1.8,
      });

    }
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
