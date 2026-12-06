import type { DayNightLighting, SeasonId } from './gameTime';
import type { WeatherId } from './economySimulation';

/**
 * Hava ve mevsim efektleri (harita ve şehir görünümü ortak).
 *
 * - Yağmur, fırtına ve kar ekran uzayında çizilir: yakınlaştırma ne olursa olsun yoğunluk aynı kalır.
 * - Sis sabah saatlerinde, yağmurdan sonra ve mevsime göre yoğunlaşır.
 * - Mevsim tonu resmin üstüne yumuşak bir renk derecelendirmesi olarak biner.
 * - Bütün geçişler yumuşaktır: hava ya da mevsim değişince efekt birkaç saniyede kararır ya da açılır.
 */

export interface FxMemory {
  rain: number;
  storm: number;
  snow: number;
  fog: number;
  wind: number;
  /** Mevsim tonu: yumuşak ışık rengi ve gücü, doygunluk kaybı, kar örtüsü */
  tint: [number, number, number, number];
  desat: number;
  frost: number;
  last: number;
}

export function createFxMemory(): FxMemory {
  return { rain: 0, storm: 0, snow: 0, fog: 0, wind: 0.35, tint: [255, 255, 255, 0], desat: 0, frost: 0, last: -1 };
}

const SEASON_TINT: Record<SeasonId, { tint: [number, number, number, number]; desat: number; frost: number }> = {
  spring: { tint: [160, 214, 120, 0.12], desat: 0, frost: 0 },
  summer: { tint: [255, 206, 120, 0.14], desat: 0, frost: 0 },
  autumn: { tint: [236, 128, 46, 0.3], desat: 0.1, frost: 0 },
  winter: { tint: [176, 200, 236, 0.22], desat: 0.38, frost: 0.2 },
};

/** 0..1 arasında yumuşak tümsek */
function bump(x: number, a: number, peak: number, b: number): number {
  if (x <= a || x >= b) return 0;
  return x < peak ? (x - a) / (peak - a) : (b - x) / (b - peak);
}

export function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export interface FxInputs {
  weather: WeatherId;
  season: SeasonId;
  hour: number;
  /** Bölgeye özgü ek sis (örn. elf ormanı) */
  extraFog?: number;
}

/** `realSec` gerçek zaman olmalı (oyun duraklatılsa da geçişler tamamlansın). */
export function updateFxMemory(mem: FxMemory, inp: FxInputs, realSec: number) {
  const dt = mem.last < 0 ? 10 : Math.min(0.25, Math.max(0, realSec - mem.last));
  mem.last = realSec;
  const k = Math.min(1, dt * 0.6);
  const lerp = (a: number, b: number) => a + (b - a) * k;

  const w = inp.weather;
  const rainT = w === 'rain' ? 1 : w === 'storm' ? 1 : 0;
  const stormT = w === 'storm' ? 1 : 0;
  const snowT = w === 'snow' ? 1 : 0;
  const seasonMist = inp.season === 'autumn' ? 0.62 : inp.season === 'spring' ? 0.5 : inp.season === 'winter' ? 0.45 : 0.25;
  const morning = bump(inp.hour, 3.5, 6.5, 10);
  const evening = bump(inp.hour, 19, 22, 24) * 0.35;
  const fogT = Math.min(
    1,
    seasonMist * Math.max(morning, evening) + (w === 'rain' ? 0.22 : 0) + (w === 'snow' ? 0.18 : 0) + (inp.extraFog ?? 0)
  );
  const windT = w === 'storm' ? 1.7 : w === 'rain' ? 0.9 : w === 'snow' ? 0.6 : 0.35;

  mem.rain = lerp(mem.rain, rainT);
  mem.storm = lerp(mem.storm, stormT);
  mem.snow = lerp(mem.snow, snowT);
  mem.fog = lerp(mem.fog, fogT);
  mem.wind = lerp(mem.wind, windT);

  const st = SEASON_TINT[inp.season];
  const ks = Math.min(1, dt * 0.35);
  for (let i = 0; i < 4; i++) mem.tint[i] = mem.tint[i] + (st.tint[i] - mem.tint[i]) * ks;
  mem.desat += (st.desat - mem.desat) * ks;
  mem.frost += (st.frost + (w === 'snow' ? 0.12 : 0) - mem.frost) * ks;
}

/**
 * Mevsim tonu ve kötü havanın karartması. Resim uzayında, resmin üstüne çizilir.
 * `snowCover` haritada kışın beyaz örtünün ne kadar güçlü olacağıdır.
 */
export function drawSeasonGrade(
  ctx: CanvasRenderingContext2D,
  mem: FxMemory,
  w: number,
  h: number,
  lighting: DayNightLighting,
  snowCover = 1
) {
  const day = 1 - lighting.nightBlend * 0.7;
  ctx.save();
  if (mem.desat > 0.01) {
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = `rgba(128, 128, 128, ${(mem.desat * 0.9).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  const [r, g, b, a] = mem.tint;
  if (a > 0.005) {
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${(a * day).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (mem.frost > 0.01) {
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = `rgba(214, 226, 242, ${(mem.frost * 0.32 * snowCover * day).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  const gloom = mem.rain * 0.16 + mem.storm * 0.2 + mem.snow * 0.06;
  if (gloom > 0.01) {
    ctx.globalCompositeOperation = 'multiply';
    const v = 255 - gloom * 120;
    ctx.fillStyle = `rgb(${Math.round(v)}, ${Math.round(v + gloom * 14)}, ${Math.round(v + gloom * 34)})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

/** Yağmur, fırtına ve kar. Ekran uzayında (CSS pikseli) çizilir. */
export function drawPrecipitation(
  ctx: CanvasRenderingContext2D,
  mem: FxMemory,
  w: number,
  h: number,
  timeSec: number,
  lighting: DayNightLighting
) {
  const night = lighting.nightBlend;
  ctx.save();
  const rainAmt = mem.rain;
  if (rainAmt > 0.02) {
    const n = Math.round((150 + mem.storm * 230) * rainAmt * (w * h) / (1440 * 900));
    const slant = 0.18 + mem.wind * 0.12;
    const len = 13 + mem.storm * 9;
    const speed = 820 + mem.storm * 520;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.2;
    const alpha = (0.32 + mem.storm * 0.12) * (1 - night * 0.3);
    ctx.strokeStyle = `rgba(${night > 0.5 ? '170, 190, 220' : '205, 222, 240'}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sx = hash01(i * 3.1);
      const sy = hash01(i * 7.7 + 1);
      const sp = 0.75 + hash01(i * 1.3 + 4) * 0.5;
      const span = h + len;
      const y = ((sy * span + timeSec * speed * sp) % span) - len;
      const x = (((sx * (w + 200) + y * slant) % (w + 200)) + (w + 200)) % (w + 200) - 100;
      ctx.moveTo(x, y);
      ctx.lineTo(x + slant * len, y + len);
    }
    ctx.stroke();
    // Yere düşen damla halkaları (ekranın alt yarısında hafif)
    const splashes = Math.round(n * 0.12);
    ctx.strokeStyle = `rgba(220, 232, 245, ${(alpha * 0.8).toFixed(3)})`;
    ctx.lineWidth = 0.8;
    for (let i = 0; i < splashes; i++) {
      const cyc = 0.45;
      const ph = (timeSec / cyc + hash01(i * 9.1)) % 1;
      const slot = Math.floor(timeSec / cyc + hash01(i * 9.1));
      const x = hash01(i * 5.3 + slot * 1.7) * w;
      const y = h * 0.3 + hash01(i * 2.9 + slot * 3.1) * h * 0.7;
      ctx.beginPath();
      ctx.ellipse(x, y, 1 + ph * 3.5, 0.4 + ph * 1.2, 0, 0, Math.PI * 2);
      ctx.globalAlpha = 1 - ph;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (mem.snow > 0.02) {
    const n = Math.round(260 * mem.snow * (w * h) / (1440 * 900));
    ctx.fillStyle = `rgba(246, 249, 252, ${(0.8 - night * 0.25).toFixed(3)})`;
    for (let i = 0; i < n; i++) {
      const depth = 0.4 + hash01(i * 4.4) * 0.6;
      const r = 0.7 + depth * 1.6;
      const fall = 32 + depth * 46;
      const y = ((hash01(i * 2.2) * (h + 10) + timeSec * fall) % (h + 10)) - 5;
      const drift = Math.sin(timeSec * (0.6 + depth) + i) * 9 * depth + timeSec * mem.wind * 18 * depth;
      const x = ((((hash01(i * 6.6) * (w + 40) + drift) % (w + 40)) + (w + 40)) % (w + 40)) - 20;
      ctx.globalAlpha = 0.45 + depth * 0.55;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Yerde süzülen sis kümeleri. Resim uzayında; `band` sisin dikeyde nerede yoğunlaşacağı (0 üst, 1 alt). */
export function drawFog(
  ctx: CanvasRenderingContext2D,
  mem: FxMemory,
  w: number,
  h: number,
  timeSec: number,
  lighting: DayNightLighting,
  opts: { banks?: number; band?: [number, number]; strength?: number } = {}
) {
  const amt = mem.fog * (opts.strength ?? 1);
  if (amt < 0.02) return;
  const banks = opts.banks ?? 16;
  const [b0, b1] = opts.band ?? [0, 1];
  const night = lighting.nightBlend;
  const col = night > 0.5 ? [120, 132, 150] : [226, 230, 234];
  ctx.save();
  ctx.globalCompositeOperation = night > 0.5 ? 'source-over' : 'screen';
  for (let i = 0; i < banks; i++) {
    const speed = 4 + hash01(i * 1.9) * 7 + mem.wind * 6;
    const rx = w * (0.12 + hash01(i * 3.3) * 0.16);
    const ry = rx * (0.22 + hash01(i * 8.1) * 0.12);
    const x = ((hash01(i * 4.7) * (w + rx * 2) + timeSec * speed) % (w + rx * 2)) - rx;
    const y = h * (b0 + (b1 - b0) * hash01(i * 6.1)) + Math.sin(timeSec * 0.05 + i) * ry * 0.3;
    const a = amt * (0.18 + hash01(i * 2.5) * 0.16);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    g.addColorStop(0, `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${a.toFixed(3)})`);
    g.addColorStop(1, `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0)`);
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.translate(-x, -y);
    ctx.beginPath();
    ctx.arc(x, y, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Genel pus
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${(amt * 0.1).toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/** Fırtınada şimşek: ekranın kısa süre aydınlanması (ve isteğe bağlı yıldırım çizgisi). Ekran uzayında. */
export function drawLightning(
  ctx: CanvasRenderingContext2D,
  mem: FxMemory,
  w: number,
  h: number,
  timeSec: number,
  withBolt: boolean
) {
  if (mem.storm < 0.3) return;
  const period = 2.4;
  const slot = Math.floor(timeSec / period);
  if (hash01(slot * 13.7) > 0.28) return;
  const start = hash01(slot * 5.1) * (period - 0.5);
  const ph = timeSec - slot * period - start;
  if (ph < 0 || ph > 0.45) return;
  // İki çakmalı parlama
  const f = ph < 0.08 ? 1 - ph / 0.08 : ph > 0.14 && ph < 0.22 ? 0.7 * (1 - (ph - 0.14) / 0.08) : Math.max(0, 0.25 * (1 - ph / 0.45));
  const a = f * mem.storm;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = `rgba(205, 220, 255, ${(a * 0.42).toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);
  if (withBolt && ph < 0.22) {
    let x = w * (0.15 + hash01(slot * 2.3) * 0.7);
    let y = 0;
    const endY = h * (0.18 + hash01(slot * 7.9) * 0.16);
    ctx.strokeStyle = `rgba(240, 246, 255, ${Math.min(1, a * 1.2).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.shadowColor = 'rgba(190, 210, 255, 0.9)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(x, y);
    let i = 0;
    while (y < endY) {
      y += 8 + hash01(slot * 3 + i) * 14;
      x += (hash01(slot * 11 + i * 1.7) - 0.5) * 22;
      ctx.lineTo(x, y);
      i++;
    }
    ctx.stroke();
  }
  ctx.restore();
}
