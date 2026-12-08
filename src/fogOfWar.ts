import { ObliqueBasis, proj } from './caravanAnimation';
import { samplePolylineAt } from './hexPathfinding';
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

export interface PlayerAvatarState {
  name?: string;
  race?: string;
  gender?: 'erkek' | 'kadın';
  armor?: string;
  barefoot?: boolean;
  captive?: boolean;
  activity?: 'idle' | 'walk' | 'rest' | 'sleep';
  headingX?: number;
  headingY?: number;
  partyCount?: number;
}

const AVATAR_LOOP_SEC = 4.0;

/** Konik/organik uzuv çizimi (çubuk çizgi yerine gerçekçi bacak ve kol hacmi) */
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

/** Dünya haritasının sol-üst güneş açısına uygun uzayan yumuşak zemin gölgesi */
function drawRealisticMapShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  heightPx: number,
  night: number
) {
  const alpha = 0.42 * (1 - night * 0.65);
  if (alpha <= 0.02) return;
  const tipX = x + heightPx * 0.95;
  const tipY = y + heightPx * 0.38;
  const g = ctx.createLinearGradient(x, y, tipX, tipY);
  g.addColorStop(0, `rgba(10, 9, 7, ${alpha.toFixed(3)})`);
  g.addColorStop(0.55, `rgba(14, 12, 10, ${(alpha * 0.55).toFixed(3)})`);
  g.addColorStop(1, 'rgba(14, 12, 10, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - 1.4, y - 0.6);
  ctx.quadraticCurveTo(x + heightPx * 0.45, y - heightPx * 0.05, tipX, tipY);
  ctx.quadraticCurveTo(x + heightPx * 0.4, y + heightPx * 0.42, x - 1.2, y + 1.1);
  ctx.closePath();
  ctx.fill();

  // Botların altında sıkı temas gölgesi (ayakları zemine oturtur)
  const cg = ctx.createRadialGradient(x, y + 0.4, 0, x, y + 0.4, 3.6);
  cg.addColorStop(0, `rgba(8, 7, 5, ${(alpha * 1.15).toFixed(3)})`);
  cg.addColorStop(1, 'rgba(8, 7, 5, 0)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.ellipse(x, y + 0.4, 3.6, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Oyuncu figürü — gerçekçi 1:7 insan oranları, hacimli gölgelendirme ve kesintisiz döngü animasyonu */
export function drawPlayerAvatar(
  ctx: CanvasRenderingContext2D,
  k: PlayerKnowledge,
  sec: number,
  night: number,
  avatar?: PlayerAvatarState
) {
  const u = (((sec % AVATAR_LOOP_SEC) + AVATAR_LOOP_SEC) % AVATAR_LOOP_SEC) / AVATAR_LOOP_SEC;
  const loopRad = u * Math.PI * 2;
  const activity = avatar?.activity ?? (k.travel ? 'walk' : 'idle');
  const isWalking = activity === 'walk';

  let heading = Math.PI * 0.16;
  if (avatar?.headingX !== undefined && avatar?.headingY !== undefined && Math.hypot(avatar.headingX, avatar.headingY) > 1e-4) {
    heading = Math.atan2(avatar.headingY, avatar.headingX);
  } else if (k.travel && k.travel.waypoints.length >= 2) {
    const t = k.travel;
    const p0 = samplePolylineAt(t.waypoints, k.x, k.y, k.x, k.y, Math.max(0, t.progress - 0.012));
    const p1 = samplePolylineAt(t.waypoints, k.x, k.y, k.x, k.y, Math.min(1, t.progress + 0.015));
    if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > 1e-3) {
      heading = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    }
  }

  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  const b: ObliqueBasis = { ox: k.x, oy: k.y + 1, cosH, sinH };

  const raceFold = (avatar?.race ?? 'insan').toLowerCase();
  const isElf = raceFold.includes('elf');
  const isBeast = raceFold.includes('hayvan');
  const isCaptive = !!avatar?.captive;
  const hasArmor = !!avatar?.armor && !isCaptive;
  // Gerçekçi 1:7 oranında boy ölçeği (~15 px)
  const s = 2.75 * (isElf ? 1.07 : 1.0);

  // Doğal yıpranmış yün/deri/çelik renkleri (aşırı doygun çizgi film tonları yok)
  const cloakLit = isCaptive ? '#525861' : isElf ? '#2a4d35' : isBeast ? '#6e3820' : '#7a3123';
  const cloakMid = isCaptive ? '#3c424a' : isElf ? '#1a3322' : isBeast ? '#4f2716' : '#572017';
  const cloakDark = isCaptive ? '#262a30' : isElf ? '#0f1f14' : isBeast ? '#2e160c' : '#35120d';
  const tunicLit = hasArmor ? '#8e98a4' : isElf ? '#3d4f3c' : '#4a433b';
  const tunicDark = hasArmor ? '#464f59' : isElf ? '#222d22' : '#29241f';
  const leatherColor = '#5b3f28';
  const leatherDark = '#362315';
  const skinLit = isElf ? '#e8d4bc' : isBeast ? '#cfa982' : '#debc96';
  const skinShade = isElf ? '#b89f85' : isBeast ? '#9c7856' : '#ad8966';
  const hairColor = isElf ? '#cbb889' : isBeast ? '#4c3420' : avatar?.gender === 'kadın' ? '#3d2215' : '#241912';

  const breathe = Math.sin(loopRad);
  const stride = loopRad * 6; // 4 sn = 6 tam adım
  const bob = isWalking ? Math.abs(Math.sin(stride)) * 0.16 * s : breathe * 0.05 * s;
  const pulse = 0.5 + 0.5 * Math.sin(loopRad);
  const flicker = 0.88 + 0.08 * Math.sin(loopRad * 6) + 0.04 * Math.cos(loopRad * 10);

  ctx.save();

  // 1. İnce haritacı konum halkası (abartısız ve zarif)
  const ringR = 11.2 + pulse * 0.6;
  ctx.strokeStyle = `rgba(232, 198, 130, ${0.22 + pulse * 0.14})`;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(k.x, k.y + 1.2, ringR, ringR * 0.64, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (isWalking) {
    const ax = k.x + cosH * (ringR + 3.2);
    const ay = k.y + 1.2 + sinH * (ringR + 3.2) * 0.64;
    const perpX = -sinH;
    const perpY = cosH * 0.64;
    ctx.fillStyle = 'rgba(240, 206, 136, 0.72)';
    ctx.beginPath();
    ctx.moveTo(ax + cosH * 2.8, ay + sinH * 2.8 * 0.64);
    ctx.lineTo(ax - cosH * 1.1 + perpX * 1.9, ay - sinH * 1.1 * 0.64 + perpY * 1.9);
    ctx.lineTo(ax - cosH * 1.1 - perpX * 1.9, ay - sinH * 1.1 * 0.64 - perpY * 1.9);
    ctx.closePath();
    ctx.fill();
  }

  // Gece feneri / kamp ışığı
  const glowPower = Math.max(night, activity === 'rest' ? 0.65 : activity === 'sleep' ? 0.35 : 0);
  if (glowPower > 0.05 && !isCaptive) {
    const gx = activity === 'rest' ? k.x + 5.8 : k.x;
    const gy = activity === 'rest' ? k.y + 1.8 : k.y - 4.0;
    const gr = (activity === 'rest' ? 28 : 26) * (0.94 + flicker * 0.07);
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    g.addColorStop(0, `rgba(255, 196, 108, ${(0.38 * glowPower).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(235, 132, 52, ${(0.14 * glowPower).toFixed(3)})`);
    g.addColorStop(1, 'rgba(235, 132, 52, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Uyku veya Dinlenme pozu
  if (activity === 'sleep') {
    drawRealisticMapShadow(ctx, k.x, k.y + 1, 2.8 * s, night);
    const [bx1, by1] = proj(b, -1.6 * s, -0.52 * s, 0.2 * s);
    const [bx2, by2] = proj(b, 1.5 * s, -0.52 * s, 0.2 * s);
    const [bx3, by3] = proj(b, 1.5 * s, 0.52 * s, 0.2 * s);
    const [bx4, by4] = proj(b, -1.6 * s, 0.52 * s, 0.2 * s);
    const bg = ctx.createLinearGradient(bx1, by1 - 2, bx3, by3 + 2);
    bg.addColorStop(0, '#5a5f58');
    bg.addColorStop(1, '#2b302d');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(bx1, by1);
    ctx.lineTo(bx2, by2);
    ctx.lineTo(bx3, by3);
    ctx.lineTo(bx4, by4);
    ctx.closePath();
    ctx.fill();

    // Pelerin battaniye kıvrımı
    const [cx, cy] = proj(b, -0.15 * s, 0, 0.58 * s + breathe * 0.1 * s);
    const cg = ctx.createLinearGradient(cx - s, cy - s, cx + s, cy + s);
    cg.addColorStop(0, cloakLit);
    cg.addColorStop(1, cloakDark);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 1.35 * s, 0.56 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Baş (gerçekçi oran)
    const [hx, hy] = proj(b, 1.05 * s, 0, 0.65 * s);
    ctx.fillStyle = skinLit;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 0.34 * s, 0.36 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.ellipse(hx - 0.04 * s, hy - 0.08 * s, 0.35 * s, 0.28 * s, 0, Math.PI * 0.85, Math.PI * 2.15);
    ctx.fill();

    // Küçük kamp feneri
    const [lx, ly] = proj(b, 1.45 * s, 0.95 * s, 0.32 * s);
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(lx, ly, 0.24 * s * flicker, 0, Math.PI * 2);
    ctx.fill();
  } else if (activity === 'rest') {
    drawRealisticMapShadow(ctx, k.x, k.y + 1, 3.4 * s, night);
    const fireX = k.x + 6.0;
    const fireY = k.y + 1.8;
    // Odun ve taş halkası
    ctx.fillStyle = '#52525b';
    for (let st = 0; st < 6; st++) {
      const sa = (st / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(fireX + Math.cos(sa) * 2.3, fireY + Math.sin(sa) * 1.3, 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#3f2817';
    ctx.fillRect(fireX - 1.5, fireY - 0.3, 3.0, 0.7);
    ctx.fillStyle = `rgba(249, 115, 22, ${(0.82 * flicker).toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(fireX - 1.3, fireY);
    ctx.quadraticCurveTo(fireX, fireY - 4.4 * flicker, fireX + 1.3, fireY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(fireX, fireY - 0.65, 0.85 * flicker, 0, Math.PI * 2);
    ctx.fill();

    // Oturan yolcu (gerçekçi omuz & baş oranı)
    const [seatX, seatY] = proj(b, 0, 0, 0.42 * s);
    const [shX, shY] = proj(b, 0.04 * s, 0, 2.05 * s + breathe * 0.06 * s);
    const [headX, headY] = proj(b, 0.08 * s, 0, 2.75 * s + breathe * 0.06 * s);

    const cg = ctx.createLinearGradient(shX - 0.7 * s, shY, seatX + 0.8 * s, seatY);
    cg.addColorStop(0, cloakLit);
    cg.addColorStop(0.55, cloakMid);
    cg.addColorStop(1, cloakDark);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(seatX - 0.85 * s, seatY + 0.1 * s);
    ctx.quadraticCurveTo(shX - 0.7 * s, (seatY + shY) * 0.5, shX - 0.46 * s, shY);
    ctx.quadraticCurveTo(shX, shY - 0.16 * s, shX + 0.46 * s, shY);
    ctx.quadraticCurveTo(shX + 0.7 * s, (seatY + shY) * 0.5, seatX + 0.85 * s, seatY + 0.1 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = skinLit;
    ctx.beginPath();
    ctx.ellipse(headX, headY, 0.33 * s, 0.38 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.ellipse(headX, headY - 0.1 * s, 0.35 * s, 0.32 * s, 0, Math.PI * 0.85, Math.PI * 2.15);
    ctx.fill();
  } else {
    // 3. Gerçekçi 1:7 İnsan Oranlı 3B Yürüyen / Duran Yolcu
    const totalH = 5.1 * s;
    drawRealisticMapShadow(ctx, k.x, k.y + 1, totalH, night);

    const frontFaceY = cosH >= 0 ? 0.31 * s : -0.31 * s;
    const backFaceY = -frontFaceY;
    const frontSideY = sinH >= 0 ? 1 : -1;
    const lean = isWalking ? 0.16 * s : 0.02 * s;
    const cloakWave = Math.sin(loopRad * 2 + (isWalking ? stride * 0.35 : 0)) * (isWalking ? 0.28 : 0.11) * s;

    const drawRealisticLeg = (ly: number, phaseOff: number, dark: boolean) => {
      const swing = isWalking ? Math.sin(stride + phaseOff) * 0.65 * s : (phaseOff === 0 ? 0.08 : -0.08) * s;
      const lift = isWalking ? Math.max(0, Math.cos(stride + phaseOff)) * 0.24 * s : 0;
      const [hipX, hipY] = proj(b, 0, ly, 2.22 * s + bob);
      const [kneeX, kneeY] = proj(b, swing * 0.52 + 0.08 * s, ly, 1.15 * s + lift * 0.6 + bob * 0.4);
      const [ankX, ankY] = proj(b, swing, ly, 0.22 * s + lift);
      const [toeX, toeY] = proj(b, swing + 0.24 * s, ly, 0.08 * s + lift);

      const trouserCol = dark ? '#1f1b17' : '#332b24';
      const bootCol = avatar?.barefoot ? (dark ? skinShade : skinLit) : dark ? '#1b130d' : '#302014';

      // Uyluk ve baldır
      drawTaperedLimb(ctx, hipX, hipY, kneeX, kneeY, 0.24 * s, 0.19 * s, trouserCol);
      drawTaperedLimb(ctx, kneeX, kneeY, ankX, ankY, 0.18 * s, 0.13 * s, bootCol);
      // Çizme ayağı
      drawTaperedLimb(ctx, ankX, ankY, toeX, toeY, 0.13 * s, 0.09 * s, bootCol);
    };

    // Uzak bacak
    drawRealisticLeg(backFaceY, Math.PI, true);

    // Uzak kol
    const backArmSwing = isWalking ? Math.sin(stride) * 0.42 * s : 0;
    const [baShX, baShY] = proj(b, lean * 0.6, backFaceY * 1.45, 3.82 * s + bob);
    const [baElX, baElY] = proj(b, backArmSwing * 0.5, backFaceY * 1.55, 3.05 * s + bob);
    const [baHdX, baHdY] = proj(b, backArmSwing + 0.08 * s, backFaceY * 1.52, 2.38 * s + bob);
    drawTaperedLimb(ctx, baShX, baShY, baElX, baElY, 0.19 * s, 0.15 * s, cloakDark);
    drawTaperedLimb(ctx, baElX, baElY, baHdX, baHdY, 0.15 * s, 0.11 * s, tunicDark);

    // Dalgalanan katlı pelerin (arkada hacimli geçiş)
    const [clTopL_x, clTopL_y] = proj(b, -0.05 * s + lean * 0.5, -0.45 * s, 3.88 * s + bob);
    const [clTopR_x, clTopR_y] = proj(b, -0.05 * s + lean * 0.5, 0.45 * s, 3.88 * s + bob);
    const [clHemL_x, clHemL_y] = proj(b, -0.78 * s - Math.abs(cloakWave) * 0.4, -0.68 * s + cloakWave, 1.32 * s + bob * 0.5);
    const [clHemR_x, clHemR_y] = proj(b, -0.78 * s - Math.abs(cloakWave) * 0.4, 0.68 * s + cloakWave, 1.32 * s + bob * 0.5);

    const cloakGrad = ctx.createLinearGradient(clTopL_x, clTopL_y, clHemR_x, clHemR_y);
    cloakGrad.addColorStop(0, cloakLit);
    cloakGrad.addColorStop(0.55, cloakMid);
    cloakGrad.addColorStop(1, cloakDark);
    ctx.fillStyle = cloakGrad;
    ctx.beginPath();
    ctx.moveTo(clTopL_x, clTopL_y);
    ctx.lineTo(clTopR_x, clTopR_y);
    ctx.quadraticCurveTo((clTopR_x + clHemR_x) * 0.5 + 0.15 * s, (clTopR_y + clHemR_y) * 0.5, clHemR_x, clHemR_y);
    ctx.quadraticCurveTo((clHemL_x + clHemR_x) * 0.5, (clHemL_y + clHemR_y) * 0.5 + 0.18 * s, clHemL_x, clHemL_y);
    ctx.quadraticCurveTo((clTopL_x + clHemL_x) * 0.5 - 0.12 * s, (clTopL_y + clHemL_y) * 0.5, clTopL_x, clTopL_y);
    ctx.closePath();
    ctx.fill();

    // Pelerin kumaş kıvrım gölgesi
    ctx.strokeStyle = 'rgba(12, 8, 6, 0.28)';
    ctx.lineWidth = 0.25 * s;
    ctx.beginPath();
    ctx.moveTo((clTopL_x + clTopR_x) * 0.5, clTopL_y + 0.2 * s);
    ctx.lineTo((clHemL_x + clHemR_x) * 0.5 + cloakWave * 0.3, clHemR_y - 0.1 * s);
    ctx.stroke();

    // Deri sırt çantası ve rulo yatak
    if (!isCaptive) {
      const [pkX, pkY] = proj(b, -0.45 * s + lean * 0.3, 0, 3.25 * s + bob);
      const pkGrad = ctx.createLinearGradient(pkX - 0.4 * s, pkY - 0.5 * s, pkX + 0.4 * s, pkY + 0.5 * s);
      pkGrad.addColorStop(0, '#7c5d3c');
      pkGrad.addColorStop(1, '#3b2817');
      ctx.fillStyle = pkGrad;
      ctx.beginPath();
      ctx.ellipse(pkX, pkY, 0.42 * s, 0.56 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Üstte kanvas rulo
      const [rlX, rlY] = proj(b, -0.48 * s + lean * 0.3, 0, 3.74 * s + bob);
      ctx.fillStyle = '#8b8e84';
      ctx.beginPath();
      ctx.ellipse(rlX, rlY, 0.4 * s, 0.18 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gövde eklemleri (gerçekçi omuz, bel, etek ucu, boyun, küçük baş)
    const [hemX, hemY] = proj(b, 0, 0, 1.98 * s + bob);
    const [waistX, waistY] = proj(b, lean * 0.45, 0, 2.75 * s + bob);
    const [shX, shY] = proj(b, lean * 0.85, 0, 3.92 * s + bob);
    const [neckX, neckY] = proj(b, lean * 0.95, 0, 4.18 * s + bob);
    const [headX, headY] = proj(b, lean, 0, 4.55 * s + bob);

    // Kavisli organik tunik / ceket silüeti
    const torsoGrad = ctx.createLinearGradient(shX - 0.6 * s, shY, hemX + 0.6 * s, hemY);
    torsoGrad.addColorStop(0, tunicLit);
    torsoGrad.addColorStop(1, tunicDark);
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.moveTo(hemX - 0.58 * s, hemY);
    ctx.quadraticCurveTo(waistX - 0.48 * s, waistY, shX - 0.58 * s, shY + 0.12 * s);
    ctx.quadraticCurveTo(shX, shY - 0.14 * s, shX + 0.58 * s, shY + 0.12 * s);
    ctx.quadraticCurveTo(waistX + 0.48 * s, waistY, hemX + 0.58 * s, hemY);
    ctx.quadraticCurveTo(hemX, hemY + 0.1 * s, hemX - 0.58 * s, hemY);
    ctx.closePath();
    ctx.fill();

    // Omuz pelerin yakası
    const cowlGrad = ctx.createLinearGradient(shX - 0.55 * s, shY, shX + 0.55 * s, waistY);
    cowlGrad.addColorStop(0, cloakLit);
    cowlGrad.addColorStop(1, cloakDark);
    ctx.fillStyle = cowlGrad;
    ctx.beginPath();
    ctx.moveTo(shX - 0.6 * s, shY + 0.08 * s);
    ctx.quadraticCurveTo(shX, shY - 0.12 * s, shX + 0.6 * s, shY + 0.08 * s);
    ctx.lineTo(waistX + 0.4 * s, waistY + 0.15 * s);
    ctx.quadraticCurveTo(waistX, waistY + 0.35 * s, waistX - 0.4 * s, waistY + 0.15 * s);
    ctx.closePath();
    ctx.fill();

    // Zırh omuzlukları ve göğüs parıltısı (zırh giyiyorsa)
    if (hasArmor) {
      const armGrad = ctx.createLinearGradient(shX - 0.5 * s, shY, shX + 0.5 * s, shY + 0.4 * s);
      armGrad.addColorStop(0, '#d8e0e8');
      armGrad.addColorStop(1, '#475569');
      ctx.fillStyle = armGrad;
      for (const sx of [-0.5 * s, 0.5 * s]) {
        ctx.beginPath();
        ctx.ellipse(shX + sx, shY + 0.12 * s, 0.25 * s, 0.17 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Deri kemer ve çapraz kayış + kılıç kını
    ctx.strokeStyle = leatherDark;
    ctx.lineWidth = 0.24 * s;
    ctx.beginPath();
    ctx.moveTo(waistX - 0.45 * s, waistY + 0.04 * s);
    ctx.lineTo(waistX + 0.45 * s, waistY + 0.04 * s);
    ctx.stroke();

    if (!isCaptive) {
      // Çapraz deri kayış
      ctx.strokeStyle = leatherColor;
      ctx.lineWidth = 0.16 * s;
      ctx.beginPath();
      ctx.moveTo(shX - 0.28 * s, shY + 0.08 * s);
      ctx.lineTo(waistX + 0.35 * s, waistY + 0.06 * s);
      ctx.stroke();
      // Belde kılıç kını
      const [sw1x, sw1y] = proj(b, -0.05 * s, backFaceY * 1.15, 2.55 * s + bob);
      const [sw2x, sw2y] = proj(b, -0.82 * s, backFaceY * 1.2, 1.65 * s + bob);
      ctx.strokeStyle = '#312b27';
      ctx.lineWidth = 0.14 * s;
      ctx.beginPath();
      ctx.moveTo(sw1x, sw1y);
      ctx.lineTo(sw2x, sw2y);
      ctx.stroke();
    }

    // Yakın bacak
    drawRealisticLeg(frontFaceY, 0, false);

    // Boyun
    drawTaperedLimb(ctx, shX, shY, neckX, neckY, 0.16 * s, 0.13 * s, skinShade);

    // Baş (gerçekçi 1:7 oval kafa, çizgisiz ışık-gölge geçişi)
    const headGrad = ctx.createRadialGradient(headX - 0.12 * s, headY - 0.12 * s, 0.05 * s, headX, headY, 0.4 * s);
    headGrad.addColorStop(0, skinLit);
    headGrad.addColorStop(1, skinShade);
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.ellipse(headX, headY, 0.31 * s, 0.37 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isElf) {
      ctx.fillStyle = skinLit;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(headX + sx * 0.26 * s, headY - 0.04 * s);
        ctx.lineTo(headX + sx * 0.56 * s, headY - 0.24 * s);
        ctx.lineTo(headX + sx * 0.28 * s, headY + 0.08 * s);
        ctx.closePath();
        ctx.fill();
      }
    } else if (isBeast) {
      ctx.fillStyle = hairColor;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(headX + sx * 0.14 * s, headY - 0.26 * s);
        ctx.lineTo(headX + sx * 0.34 * s, headY - 0.68 * s);
        ctx.lineTo(headX + sx * 0.38 * s, headY - 0.18 * s);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Saç ve kapüşon silüeti
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.ellipse(headX, headY - 0.1 * s, 0.33 * s, 0.3 * s, 0, Math.PI * 0.88, Math.PI * 2.12);
    ctx.closePath();
    ctx.fill();

    // Yakın kol + meşe yolcu asası ve asılı fener
    const armSwing = isWalking ? Math.sin(stride + Math.PI) * 0.36 * s : Math.sin(loopRad) * 0.05 * s;
    const [faShX, faShY] = proj(b, lean * 0.7, frontFaceY * 1.48, 3.82 * s + bob);
    const [faElX, faElY] = proj(b, armSwing * 0.55 + 0.14 * s, frontFaceY * 1.56, 3.08 * s + bob);
    const [faHdX, faHdY] = proj(b, armSwing + 0.34 * s, frontFaceY * 1.45, 2.75 * s + bob);

    drawTaperedLimb(ctx, faShX, faShY, faElX, faElY, 0.19 * s, 0.15 * s, cloakLit);
    drawTaperedLimb(ctx, faElX, faElY, faHdX, faHdY, 0.15 * s, 0.11 * s, tunicLit);
    ctx.fillStyle = skinLit;
    ctx.beginPath();
    ctx.arc(faHdX, faHdY, 0.12 * s, 0, Math.PI * 2);
    ctx.fill();

    if (!isCaptive) {
      const sideSign = frontSideY >= 0 ? 1 : -1;
      const [stBotX, stBotY] = proj(b, 0.42 * s + armSwing * 0.7, frontFaceY * 1.38 + sideSign * 0.1 * s, 0.04 * s);
      const [stTopX, stTopY] = proj(b, 0.34 * s + armSwing * 0.35, frontFaceY * 1.32 + sideSign * 0.1 * s, 4.45 * s + bob);

      drawTaperedLimb(ctx, stBotX, stBotY, stTopX, stTopY, 0.09 * s, 0.08 * s, '#4c341d');

      // Küçük demir çerçeveli yağ feneri
      const lanX = stTopX + cosH * 0.22 * s;
      const lanY = stTopY + 0.35 * s;
      ctx.fillStyle = '#292524';
      ctx.fillRect(lanX - 0.16 * s, lanY - 0.22 * s, 0.32 * s, 0.44 * s);
      ctx.fillStyle = night > 0.15 ? '#fef08a' : '#d97706';
      ctx.beginPath();
      ctx.arc(lanX, lanY, 0.18 * s * (night > 0.15 ? flicker : 1), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 4. Haritacı tarzında sade, zarif isim etiketi
  const label = (avatar?.name?.trim() || 'Gezgin').slice(0, 22);
  ctx.font = '500 10px ui-sans-serif, system-ui, sans-serif';
  const textW = ctx.measureText(label).width;
  const partyN = Math.min(4, Math.max(0, avatar?.partyCount ?? 0));
  const partyExtra = partyN > 0 ? partyN * 4 + 4 : 0;
  const padX = 6;
  const boxW = textW + padX * 2 + partyExtra;
  const boxH = 15;
  const labelY = activity === 'sleep' ? k.y - 11 : activity === 'rest' ? k.y - 14 : k.y - 17 - bob;
  const boxX = k.x - boxW / 2;
  const boxY = labelY - boxH;

  ctx.fillStyle = 'rgba(11, 14, 19, 0.74)';
  ctx.strokeStyle = isCaptive ? 'rgba(220, 100, 100, 0.45)' : 'rgba(214, 182, 118, 0.38)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 3);
  ctx.fill();
  ctx.stroke();

  const dmY = boxY + boxH / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5ecd4';
  ctx.fillText(label, boxX + padX, dmY + 0.5);

  if (partyN > 0) {
    for (let pi = 0; pi < partyN; pi++) {
      ctx.fillStyle = 'rgba(186, 220, 190, 0.85)';
      ctx.beginPath();
      ctx.arc(boxX + padX + textW + 5 + pi * 4, dmY, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
