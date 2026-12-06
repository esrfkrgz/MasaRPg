import { GRID_COLS, GRID_ROWS, HEX_RADIUS, MAP_HEIGHT, MAP_WIDTH, getHexVertices, hexKey, hexToCenter } from './mapGrid';
import type { PlayerKnowledge } from './playerKnowledge';
import { SIGHT_PX, isHexKnown } from './playerKnowledge';

/**
 * Harita sisi ve oyuncu figürü çizimi.
 * Sis, bilinmeyen hex'leri kaplayan bulut dokusudur; bilinen (gezilmiş ya da haritadan
 * öğrenilmiş) hex'ler yumuşak kenarlarla açılır. Tuval yalnızca bilgi değişince yeniden kurulur.
 */

const FOG_SCALE = 0.25;

let cloudTexture: HTMLCanvasElement | null = null;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getCloudTexture(w: number, h: number): HTMLCanvasElement {
  if (cloudTexture && cloudTexture.width === w && cloudTexture.height === h) return cloudTexture;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2a3138');
  g.addColorStop(1, '#20272e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = rng(7331);
  // Bulut kabarıkları
  for (let i = 0; i < 340; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = 22 + r() * 70;
    const light = r() < 0.6;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, light ? `rgba(196,206,216,${0.035 + r() * 0.05})` : `rgba(8,12,16,${0.05 + r() * 0.07})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  cloudTexture = c;
  return c;
}

export function buildFogCanvas(k: PlayerKnowledge): HTMLCanvasElement {
  const w = Math.ceil(MAP_WIDTH * FOG_SCALE);
  const h = Math.ceil(MAP_HEIGHT * FOG_SCALE);

  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const m = mask.getContext('2d')!;
  m.scale(FOG_SCALE, FOG_SCALE);
  m.fillStyle = '#fff';
  m.beginPath();
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (!isHexKnown(k, hexKey(col, row))) continue;
      const { x, y } = hexToCenter(col, row);
      const v = getHexVertices(x, y, HEX_RADIUS * 1.18);
      m.moveTo(v[0][0], v[0][1]);
      for (let i = 1; i < 6; i++) m.lineTo(v[i][0], v[i][1]);
      m.closePath();
    }
  }
  m.fill();

  const fog = document.createElement('canvas');
  fog.width = w;
  fog.height = h;
  const f = fog.getContext('2d')!;
  f.drawImage(getCloudTexture(w, h), 0, 0);
  f.globalCompositeOperation = 'destination-out';
  f.filter = 'blur(5px)';
  f.drawImage(mask, 0, 0);
  f.filter = 'none';
  f.globalCompositeOperation = 'source-over';
  return fog;
}

/** Sisi haritanın dünya koordinatlarına çizer (hafifçe dalgalanır). */
export function drawFogOfWar(ctx: CanvasRenderingContext2D, fog: HTMLCanvasElement, sec: number) {
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(fog, 0, 0, MAP_WIDTH, MAP_HEIGHT);
  // Kenarlarda ağır ağır kayan ikinci bulut katmanı
  ctx.globalAlpha = 0.28 + 0.08 * Math.sin(sec * 0.25);
  const dx = Math.sin(sec * 0.05) * 14;
  const dy = Math.cos(sec * 0.04) * 9;
  ctx.drawImage(fog, dx, dy, MAP_WIDTH, MAP_HEIGHT);
  ctx.restore();
}

/** Canlı şeyleri (kervan, hayvan, parti…) yalnızca görüş alanında çizmek için kırpma. */
export function clipToSight(ctx: CanvasRenderingContext2D, k: PlayerKnowledge) {
  ctx.beginPath();
  ctx.arc(k.x, k.y, SIGHT_PX, 0, Math.PI * 2);
  ctx.clip();
}

/** Görüş alanının yumuşak sınırı: görüş dışında kalan bilinen arazi hafifçe kararır. */
export function drawSightVignette(ctx: CanvasRenderingContext2D, k: PlayerKnowledge) {
  ctx.save();
  const g = ctx.createRadialGradient(k.x, k.y, SIGHT_PX * 0.85, k.x, k.y, SIGHT_PX * 1.25);
  g.addColorStop(0, 'rgba(10,14,20,0)');
  g.addColorStop(1, 'rgba(10,14,20,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
  ctx.restore();
}

/** Kalan yürüyüş rotası (sisin altında çizilir; bilinmeyen arazideki kısmı görünmez) */
export function drawPlayerRoute(ctx: CanvasRenderingContext2D, k: PlayerKnowledge, sec: number) {
  const t = k.travel;
  if (t) {
    // Kalan rota
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -sec * 12;
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.85)';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 3;
    ctx.beginPath();
    ctx.moveTo(k.x, k.y);
    let passed = 0;
    let total = 0;
    for (let i = 1; i < t.waypoints.length; i++) {
      total += Math.hypot(t.waypoints[i].x - t.waypoints[i - 1].x, t.waypoints[i].y - t.waypoints[i - 1].y);
    }
    const done = total * t.progress;
    for (let i = 1; i < t.waypoints.length; i++) {
      const a = t.waypoints[i - 1];
      const b = t.waypoints[i];
      passed += Math.hypot(b.x - a.x, b.y - a.y);
      if (passed > done) ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    const end = t.waypoints[t.waypoints.length - 1];
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(253, 230, 138, 0.9)';
    ctx.beginPath();
    ctx.arc(end.x, end.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** Oyuncu figürü */
export function drawPlayerAvatar(ctx: CanvasRenderingContext2D, k: PlayerKnowledge, sec: number, night: number) {
  const t = k.travel;
  const bob = t ? Math.abs(Math.sin(sec * 7)) * 1.6 : 0;
  const x = k.x;
  const y = k.y - bob;
  ctx.save();
  // Zemin halkası
  const pulse = 0.5 + 0.5 * Math.sin(sec * 2.4);
  ctx.strokeStyle = `rgba(253, 224, 71, ${0.45 + pulse * 0.35})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(k.x, k.y + 6, 11 + pulse * 2, 4.5 + pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Gece feneri
  if (night > 0.05) {
    const g = ctx.createRadialGradient(x, y - 4, 0, x, y - 4, 26);
    g.addColorStop(0, `rgba(255, 210, 120, ${0.45 * night})`);
    g.addColorStop(1, 'rgba(255, 210, 120, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y - 4, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pelerinli küçük yolcu figürü
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 4;
  ctx.fillStyle = '#7c2d12';
  ctx.beginPath();
  ctx.moveTo(x - 5.5, y + 6);
  ctx.quadraticCurveTo(x, y - 9, x + 5.5, y + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f5d0a9';
  ctx.beginPath();
  ctx.arc(x, y - 6.5, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(x, y - 6.5, 3.2, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  // Ad etiketi
  ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.strokeText('Sen', x, y - 13);
  ctx.fillStyle = '#fef3c7';
  ctx.fillText('Sen', x, y - 13);
  ctx.restore();
}
