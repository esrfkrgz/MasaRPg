import type { SettlementId, WildlifeGroupState, WorldEconomyState } from './economySimulation';
import type { DayNightLighting } from './gameTime';
import { drawGroundShadow, drawPedestrian3D, proj, type ObliqueBasis } from './caravanAnimation';
import { findOverlandHexPath, samplePolylineAt, type Waypoint } from './hexPathfinding';
import { WALLED_CITIES } from './worldData';
import { getNpcProfile } from './npcLife';
import { hash01 } from './weatherFx';
import type { BeastLegend, NatureState } from './natureLife';
import { hexToCenter } from './mapGrid';

/**
 * Haritanın canlı katmanı:
 * - vahşi yaşam: geyik, yaban domuzu, kurt, ayı ve vaşak figürleri (otlayan, dolaşan, aç sürü halinde koşan),
 * - yollardaki gezginler (`npcTravel`): kişiler gerçekten bir yerleşimden ötekine yürür,
 * - yerleşimlerin bacalarından tüten duman, yangın sütunu, isyan meşaleleri ve şenlik fişekleri.
 * Hepsi harita piksel uzayında çizilir (2752 × 1536).
 */

// ---------------------------------------------------------------------------
// Hayvanlar
// ---------------------------------------------------------------------------

type AnimalKind = WildlifeGroupState['kind'];

const ANIMAL: Record<AnimalKind, { body: string; dark: string; len: number; hgt: number; thick: number; pace: number }> = {
  deer_herd: { body: '#9a6a3c', dark: '#5b3a1f', len: 2.6, hgt: 2.3, thick: 1.5, pace: 1 },
  boar_sounder: { body: '#4a3a2e', dark: '#2a201a', len: 2.1, hgt: 1.3, thick: 1.8, pace: 1.3 },
  wolf_pack: { body: '#8b8d90', dark: '#4b4d52', len: 2.4, hgt: 1.7, thick: 1.3, pace: 1.4 },
  bear: { body: '#4b3121', dark: '#2a1a10', len: 3.2, hgt: 2.2, thick: 2.6, pace: 0.7 },
  lynx: { body: '#b08a5a', dark: '#6b5236', len: 2.0, hgt: 1.5, thick: 1.2, pace: 1.1 },
};

function drawAnimal(
  ctx: CanvasRenderingContext2D,
  b: ObliqueBasis,
  kind: AnimalKind,
  s: number,
  phase: number,
  opts: { moving: boolean; grazing: number; antlers: boolean; young: boolean; palette?: { body: string; dark: string } }
) {
  const a = opts.palette ? { ...ANIMAL[kind], ...opts.palette } : ANIMAL[kind];
  const sc = s * (opts.young ? 0.62 : 1);
  const L = a.len * sc;
  const H = a.hgt * sc;
  const stride = opts.moving ? phase : 0;
  const bob = opts.moving ? Math.abs(Math.sin(stride)) * 0.18 * sc : 0;
  drawGroundShadow(ctx, b, L * 0.75, a.thick * sc * 0.45);

  const side = b.cosH >= 0 ? 0.4 * sc : -0.4 * sc;
  const leg = (lx: number, ly: number, off: number, dark: boolean) => {
    const sw = opts.moving ? Math.sin(stride + off) * 0.55 * sc : 0;
    const [tx, ty] = proj(b, lx, ly, H * 0.75 + bob);
    const [fx, fy] = proj(b, lx + sw, ly, opts.moving ? Math.max(0, Math.cos(stride + off)) * 0.3 * sc : 0);
    ctx.strokeStyle = dark ? a.dark : a.dark;
    ctx.globalAlpha = dark ? 0.8 : 1;
    ctx.lineWidth = (kind === 'bear' || kind === 'boar_sounder' ? 0.7 : 0.45) * sc;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(fx, fy);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  leg(-L * 0.38, -side, Math.PI, true);
  leg(L * 0.32, -side, 0, true);

  // gövde
  const [hx, hy] = proj(b, -L * 0.45, 0, H * 0.85 + bob);
  const [sx, sy] = proj(b, L * 0.38, 0, H * (kind === 'bear' ? 0.98 : 0.92) + bob);
  ctx.strokeStyle = a.body;
  ctx.lineCap = 'round';
  ctx.lineWidth = a.thick * sc;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(sx, sy);
  ctx.stroke();
  // sırttaki ışık
  const [h2x, h2y] = proj(b, -L * 0.3, 0, H * 0.85 + bob + a.thick * sc * 0.35);
  const [s2x, s2y] = proj(b, L * 0.28, 0, H * 0.9 + bob + a.thick * sc * 0.35);
  ctx.strokeStyle = 'rgba(245, 225, 190, 0.22)';
  ctx.lineWidth = 0.45 * sc;
  ctx.beginPath();
  ctx.moveTo(h2x, h2y);
  ctx.lineTo(s2x, s2y);
  ctx.stroke();

  // kuyruk
  if (kind === 'wolf_pack' || kind === 'lynx' || kind === 'deer_herd') {
    const tl = kind === 'wolf_pack' ? 1.4 : kind === 'deer_herd' ? 0.5 : 0.35;
    const [ex, ey] = proj(b, -L * 0.45 - tl * sc, Math.sin(phase * 0.5) * 0.15, H * (kind === 'wolf_pack' ? 0.55 : 0.9) + bob);
    ctx.strokeStyle = kind === 'deer_herd' ? '#efe6d6' : a.body;
    ctx.lineWidth = (kind === 'wolf_pack' ? 0.7 : 0.5) * sc;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }

  // boyun ve baş (otlarken eğik)
  const g = opts.grazing;
  const neckUp = kind === 'deer_herd' ? 1.25 : kind === 'bear' || kind === 'boar_sounder' ? 0.15 : 0.45;
  const [nx, ny] = proj(b, L * 0.62, 0, H * (0.92 + neckUp * (1 - g)) - g * H * 0.55 + bob);
  ctx.strokeStyle = a.body;
  ctx.lineWidth = a.thick * sc * (kind === 'deer_herd' ? 0.45 : 0.75);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(nx, ny);
  ctx.stroke();
  const snout = kind === 'boar_sounder' ? 0.9 : kind === 'wolf_pack' ? 0.8 : 0.6;
  const [mx, my] = proj(b, L * 0.62 + snout * sc, 0, H * (0.92 + neckUp * (1 - g)) - g * H * 0.75 - 0.3 * sc + bob);
  ctx.strokeStyle = a.dark;
  ctx.lineWidth = 0.6 * sc;
  ctx.beginPath();
  ctx.moveTo(nx, ny);
  ctx.lineTo(mx, my);
  ctx.stroke();
  // kulaklar / boynuzlar / dişler
  if (kind === 'deer_herd' && opts.antlers && !opts.young) {
    ctx.strokeStyle = '#d8c8a8';
    ctx.lineWidth = 0.3 * sc;
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(nx - 0.6 * sc, ny - 1.6 * sc);
    ctx.lineTo(nx - 1.1 * sc, ny - 2.1 * sc);
    ctx.moveTo(nx - 0.4 * sc, ny - 1.1 * sc);
    ctx.lineTo(nx + 0.4 * sc, ny - 1.9 * sc);
    ctx.moveTo(nx, ny);
    ctx.lineTo(nx + 0.6 * sc, ny - 1.4 * sc);
    ctx.stroke();
  } else if (kind === 'wolf_pack' || kind === 'lynx') {
    ctx.fillStyle = a.dark;
    ctx.beginPath();
    ctx.moveTo(nx - 0.25 * sc, ny);
    ctx.lineTo(nx, ny - (kind === 'lynx' ? 1.0 : 0.8) * sc);
    ctx.lineTo(nx + 0.25 * sc, ny);
    ctx.fill();
  } else if (kind === 'boar_sounder' && !opts.young) {
    ctx.strokeStyle = '#f2ead8';
    ctx.lineWidth = 0.22 * sc;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(mx + 0.2 * sc, my - 0.45 * sc);
    ctx.stroke();
  }

  leg(-L * 0.38, side, 0, false);
  leg(L * 0.32, side, Math.PI, false);
}

const LEGEND_LOOK: Record<BeastLegend['kind'], { body: string; dark: string; scale: number; glow: string }> = {
  white_stag: { body: '#f1ede4', dark: '#b9b2a3', scale: 1.3, glow: '255, 250, 225' },
  alpha_wolf: { body: '#d6d3cc', dark: '#3d3d42', scale: 1.35, glow: '220, 230, 255' },
  old_bear: { body: '#1f1b18', dark: '#0b0908', scale: 1.4, glow: '255, 170, 120' },
};

/** Vahşi yaşam grupları: nokta yerine dolaşan, otlayan, sürü halinde koşan hayvanlar. */
export function drawWildlifeAnimals(
  ctx: CanvasRenderingContext2D,
  groups: readonly WildlifeGroupState[],
  timeSec: number,
  lighting: DayNightLighting,
  nature?: NatureState
) {
  const nightDim = lighting.nightBlend;
  for (const w of groups) {
    if (w.count <= 0) continue;
    // Kış uykusundaki ayı ininde; haritada görünmez
    if (w.hibernating) continue;
    const legend = nature?.legends.find((l) => l.groupId === w.id && l.status === 'yaşıyor');
    const look = legend ? LEGEND_LOOK[legend.kind] : undefined;
    const kind = w.kind;
    const herb = w.category === 'herbivore';
    const hungry = !herb && w.hunger > 60;
    const shown = kind === 'bear' || kind === 'lynx' ? Math.min(2, w.count) : Math.min(herb ? 9 : 7, Math.max(1, Math.round(w.count / (herb ? 4 : 2))));
    const seed = hash01(w.id.length * 7.3 + w.homeCol * 3.1 + w.homeRow);
    const spread = herb ? 13 : 9;
    const spd = (hungry ? 0.12 : 0.045) * ANIMAL[kind].pace;
    // Grup merkezi yavaşça dolaşır
    const gx = w.x + Math.sin(timeSec * spd * 0.7 + seed * 6) * spread * 1.2;
    const gy = w.y + Math.sin(timeSec * spd * 0.5 + seed * 9) * spread * 0.6;
    const gvx = Math.cos(timeSec * spd * 0.7 + seed * 6);
    const gvy = Math.cos(timeSec * spd * 0.5 + seed * 9) * 0.5;
    const animals: { x: number; y: number; h: number; i: number; moving: boolean; graze: number }[] = [];
    for (let i = 0; i < shown; i++) {
      const k = seed * 100 + i;
      let x: number;
      let y: number;
      let h: number;
      let moving: boolean;
      let graze = 0;
      if (!herb && (hungry || w.kind === 'wolf_pack')) {
        // sürü sıra halinde lideri izler
        const lag = i * 0.9;
        const t2 = timeSec - lag / (spd * 40 + 0.001);
        x = w.x + Math.sin(t2 * spd * 0.7 + seed * 6) * spread * 1.2 + (hash01(k) - 0.5) * 2;
        y = w.y + Math.sin(t2 * spd * 0.5 + seed * 9) * spread * 0.6 + (hash01(k * 2) - 0.5) * 2;
        h = Math.atan2(gvy, gvx);
        moving = true;
      } else {
        const w1 = 0.03 + hash01(k * 1.7) * 0.05;
        const p1 = hash01(k * 3.3) * 6.28;
        x = gx + Math.sin(timeSec * w1 + p1) * spread * (0.3 + hash01(k * 5) * 0.7);
        y = gy + Math.cos(timeSec * w1 * 0.8 + p1) * spread * 0.45 * (0.3 + hash01(k * 6) * 0.7);
        const vx = Math.cos(timeSec * w1 + p1);
        const vy = -Math.sin(timeSec * w1 * 0.8 + p1) * 0.45;
        h = Math.atan2(vy, vx);
        // otlama döngüsü
        const cyc = Math.sin(timeSec * 0.35 + k);
        moving = cyc > 0.3;
        graze = herb && !moving ? Math.min(1, (0.3 - cyc) * 2) : 0;
      }
      animals.push({ x, y, h, i, moving, graze });
    }
    animals.sort((a, b) => a.y - b.y);
    ctx.save();
    if (nightDim > 0.5) ctx.globalAlpha = 0.85;
    for (const a of animals) {
      const basis: ObliqueBasis = { ox: a.x, oy: a.y, cosH: Math.cos(a.h), sinH: Math.sin(a.h) };
      const isLegend = look !== undefined && a.i === 0;
      if (isLegend) {
        // Efsane hayvanın çevresinde hafif bir ışıltı
        const g = ctx.createRadialGradient(a.x, a.y - 2, 0, a.x, a.y - 2, 9);
        g.addColorStop(0, `rgba(${look.glow}, ${(0.28 + Math.sin(timeSec * 2) * 0.06).toFixed(3)})`);
        g.addColorStop(1, `rgba(${look.glow}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(a.x, a.y - 2, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      drawAnimal(ctx, basis, kind, 1.25 * (isLegend ? look.scale : 1), timeSec * (hungry ? 11 : 7) * ANIMAL[kind].pace + a.i * 1.7, {
        moving: a.moving,
        grazing: a.graze,
        antlers: a.i === 0,
        young: herb && a.i > 1 && hash01(seed * 50 + a.i) < 0.3,
        palette: isLegend ? { body: look.body, dark: look.dark } : undefined,
      });
      if (isLegend && legend) {
        ctx.font = '600 7px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(20, 16, 12, 0.75)';
        ctx.strokeText(legend.name, a.x, a.y - 9);
        ctx.fillStyle = 'rgba(250, 240, 215, 0.95)';
        ctx.fillText(legend.name, a.x, a.y - 9);
      }
    }
    // Saldırgan yırtıcılar: hafif bir tehlike halkası
    if (!herb && w.aggression > 60) {
      ctx.globalAlpha = 0.35 + Math.sin(timeSec * 3) * 0.1;
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.8)';
      ctx.lineWidth = 0.9;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.ellipse(gx, gy, spread * 1.6, spread * 0.95, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Yerleşimlerin harita konumları
// ---------------------------------------------------------------------------

const CITY_POS = new Map(WALLED_CITIES.map((c) => [c.id, { x: c.hitArea.cx, y: c.hitArea.cy, r: Math.min(c.hitArea.rx, c.hitArea.ry) }]));

export function settlementMapPos(id: string): { x: number; y: number; r: number } | undefined {
  return CITY_POS.get(id);
}

// ---------------------------------------------------------------------------
// Gezginler
// ---------------------------------------------------------------------------

const pathCache = new Map<string, Waypoint[] | undefined>();

function routeBetween(from: string, to: string): { wp: Waypoint[] | undefined; a: { x: number; y: number }; b: { x: number; y: number } } | null {
  const a = CITY_POS.get(from);
  const b = CITY_POS.get(to);
  if (!a || !b) return null;
  const key = `${from}>${to}`;
  if (!pathCache.has(key)) {
    try {
      pathCache.set(key, findOverlandHexPath(a.x, a.y, b.x, b.y).waypoints);
    } catch {
      pathCache.set(key, undefined);
    }
  }
  return { wp: pathCache.get(key), a, b };
}

const RACE_CLOAK: Record<string, string> = { insan: '#7a4a2a', elf: '#2f5d3a', hayvan: '#6b5137' };

/** `npcTravel` yolculukları: gidiş ve dönüş yürüyerek, arada misafirlik. */
export function drawTravelers(ctx: CanvasRenderingContext2D, state: WorldEconomyState, timeSec: number, lantern: number) {
  const trips = state.npcTravel;
  if (!trips) return;
  const now = state.lastSimMinutes;
  const DAY = 24 * 60;
  for (const [id, t] of Object.entries(trips)) {
    const dur = Math.max(1, t.until - t.since);
    const walk = Math.min(2.5 * DAY, dur * 0.3);
    const el = now - t.since;
    let route: ReturnType<typeof routeBetween>;
    let f: number;
    if (el < walk) {
      route = routeBetween(t.from, t.to);
      f = el / walk;
    } else if (el > dur - walk) {
      route = routeBetween(t.to, t.from);
      f = (el - (dur - walk)) / walk;
    } else continue;
    if (!route) continue;
    // Şehrin içindeki ilk ve son birkaç adım gösterilmez
    if (f < 0.04 || f > 0.96) continue;
    const p = samplePolylineAt(route.wp, route.a.x, route.a.y, route.b.x, route.b.y, f);
    const q = samplePolylineAt(route.wp, route.a.x, route.a.y, route.b.x, route.b.y, Math.min(1, f + 0.01));
    const heading = Math.atan2(q.y - p.y, q.x - p.x);
    const prof = getNpcProfile(id);
    const raceKey = prof?.race === 'elf' ? 'elf' : prof?.race === 'hayvan-soylu' ? 'hayvan' : 'insan';
    const basis: ObliqueBasis = { ox: p.x, oy: p.y, cosH: Math.cos(heading), sinH: Math.sin(heading) };
    drawPedestrian3D(ctx, basis, RACE_CLOAK[raceKey] ?? RACE_CLOAK.insan, {
      scale: 1.35,
      timeSec,
      seed: id.length,
      hatTint: '#3b2a1a',
      hasPack: true,
      hasStaff: true,
    });
    if (lantern > 0.1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(p.x + 1.5, p.y - 3, 0, p.x + 1.5, p.y - 3, 9);
      g.addColorStop(0, `rgba(255, 205, 120, ${(0.45 * lantern).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 180, 90, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x + 1.5, p.y - 3, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// Yerleşim dumanı, yangın, isyan ve şenlik (harita ölçeğinde)
// ---------------------------------------------------------------------------

function puffs(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  seed: number,
  timeSec: number,
  o: { n: number; rise: number; size: number; wind: number; col: [number, number, number]; alpha: number; speed: number }
) {
  for (let i = 0; i < o.n; i++) {
    const a = (timeSec * o.speed + i / o.n + seed) % 1;
    const px = x + o.wind * a * a * o.rise + Math.sin(a * 5 + seed * 4) * o.size * 0.3;
    const py = y - a * o.rise;
    const r = o.size * (0.4 + a * 1.5);
    const al = (1 - a) * (a < 0.12 ? a / 0.12 : 1) * o.alpha;
    if (al < 0.004) continue;
    const g = ctx.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, `rgba(${o.col[0]}, ${o.col[1]}, ${o.col[2]}, ${al.toFixed(3)})`);
    g.addColorStop(1, `rgba(${o.col[0]}, ${o.col[1]}, ${o.col[2]}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Orman yangını: alev ışıltısı, kıvılcımlar ve rüzgârla eğilen kara duman sütunu. */
export function drawWildfire(ctx: CanvasRenderingContext2D, state: WorldEconomyState, timeSec: number, wind: number) {
  const f = state.nature?.wildfire;
  if (!f) return;
  const c = hexToCenter(f.col, f.row);
  for (let i = 0; i < 3; i++) {
    const ox = c.x + (hash01(f.since * 0.001 + i * 3.7) - 0.5) * 34;
    const oy = c.y + (hash01(f.since * 0.002 + i * 5.1) - 0.5) * 18;
    puffs(ctx, ox, oy, hash01(i * 7.7), timeSec, { n: 12, rise: 110, size: 11, wind: wind + 1, col: [42, 36, 32], alpha: 0.5, speed: 0.07 });
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const fx = c.x + (hash01(f.since * 0.003 + i * 2.9) - 0.5) * 40;
    const fy = c.y + (hash01(f.since * 0.004 + i * 4.3) - 0.5) * 20;
    const fl = 0.75 + Math.sin(timeSec * (7 + i) + i) * 0.25;
    const r = (9 + hash01(i * 1.3) * 8) * fl;
    const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, r);
    g.addColorStop(0, `rgba(255, 190, 90, ${(0.75 * fl).toFixed(3)})`);
    g.addColorStop(0.5, 'rgba(255, 110, 30, 0.35)');
    g.addColorStop(1, 'rgba(200, 50, 10, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(fx, fy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // kıvılcımlar
  for (let i = 0; i < 16; i++) {
    const t = (timeSec * 0.6 + hash01(i * 9.3)) % 1;
    const sx = c.x + (hash01(i * 3.3) - 0.5) * 36 + t * (wind + 1) * 10;
    const sy = c.y - t * 46;
    ctx.fillStyle = `rgba(255, 200, 110, ${((1 - t) * 0.9).toFixed(3)})`;
    ctx.fillRect(sx, sy, 1.2, 1.2);
  }
  ctx.restore();
}

export function drawSettlementSignals(
  ctx: CanvasRenderingContext2D,
  state: WorldEconomyState,
  timeSec: number,
  wind: number,
  lighting: DayNightLighting
) {
  const hour = (state.lastSimMinutes / 60) % 24;
  const season = state.lastSeason;
  let smoke = season === 'winter' ? 1 : season === 'autumn' ? 0.7 : season === 'spring' ? 0.45 : 0.25;
  if ((hour >= 5 && hour < 9) || (hour >= 17 && hour < 22)) smoke += 0.3;
  const night = lighting.nightBlend;
  const col: [number, number, number] = night > 0.5 ? [118, 124, 136] : [232, 232, 228];
  for (const c of WALLED_CITIES) {
    const pos = CITY_POS.get(c.id);
    if (!pos) continue;
    const sim = state.settlements[c.id as SettlementId];
    const n = c.id === 'altinova' ? 6 : c.id === 'yesilkoru' ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const k = c.id.length * 13 + i;
      const x = pos.x + (hash01(k * 2.3) - 0.5) * pos.r * 0.9;
      const y = pos.y + (hash01(k * 4.1) - 0.5) * pos.r * 0.5;
      puffs(ctx, x, y, hash01(k), timeSec, { n: 5, rise: 30, size: 4, wind, col, alpha: 0.2 * Math.min(1, smoke), speed: 0.1 });
    }
    const crises = sim?.crises ?? [];
    const fire = crises.find((x) => x.kind === 'fire');
    if (fire) {
      const fx = pos.x + (hash01(fire.startedAt * 0.001) - 0.5) * pos.r * 0.5;
      const fy = pos.y;
      puffs(ctx, fx, fy, 0.2, timeSec, { n: 14, rise: 120, size: 12, wind: wind + 1, col: [40, 36, 34], alpha: 0.6, speed: 0.08 });
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, 28);
      g.addColorStop(0, `rgba(255, 140, 50, ${(0.5 + Math.sin(timeSec * 9) * 0.08).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 80, 20, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fx, fy, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (crises.some((x) => x.kind === 'riot') && lighting.lanternIntensity > 0.2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 10; i++) {
        const tx = pos.x + Math.sin(timeSec * 0.3 + i * 2.1) * pos.r * 0.25;
        const ty = pos.y + Math.cos(timeSec * 0.25 + i * 1.3) * pos.r * 0.12;
        const fl = 0.7 + Math.sin(timeSec * 8 + i) * 0.3;
        const g = ctx.createRadialGradient(tx, ty, 0, tx, ty, 6 * fl);
        g.addColorStop(0, `rgba(255, 170, 80, ${(0.7 * lighting.lanternIntensity).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 100, 30, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(tx, ty, 6 * fl, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (sim?.festival && lighting.lanternIntensity > 0.35) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const every = 0.9;
      const newest = Math.floor(timeSec / every);
      for (let k = newest - 3; k <= newest; k++) {
        if (hash01(k * 2.7 + pos.x) > 0.6) continue;
        const t = timeSec - k * every;
        if (t < 0 || t > 2.2) continue;
        const bx = pos.x + (hash01(k * 3.1 + pos.y) - 0.5) * pos.r;
        const by = pos.y - pos.r * 0.6 - hash01(k * 5.7) * 30;
        const p = t / 2.2;
        const cols = ['255, 214, 102', '255, 130, 130', '150, 210, 255', '190, 255, 170'];
        const col = cols[Math.floor(hash01(k * 9.1) * cols.length)];
        for (let i = 0; i < 18; i++) {
          const ang = (i / 18) * Math.PI * 2;
          const d = 16 * (1 - Math.pow(1 - p, 2));
          ctx.fillStyle = `rgba(${col}, ${(1 - p).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(bx + Math.cos(ang) * d, by + Math.sin(ang) * d + p * p * 8, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }
}
