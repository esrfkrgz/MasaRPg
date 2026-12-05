import type { WorldEconomyState, WildlifeGroupState } from './economySimulation';
import { hexToCenter } from './mapGrid';

/**
 * Renders rural workers (farmers, lumberjacks, hunters) near settlements and farmlands
 * when daytime work is active.
 */
export function drawRuralWorkers(
  ctx: CanvasRenderingContext2D,
  economy: WorldEconomyState,
  timeSec: number
): void {
  const hour = (economy.lastSimMinutes / 60) % 24;
  const isDaytime = hour >= 6 && hour < 20;
  if (!isDaytime) return;

  const workerSpots = [
    { col: 7, row: 5, label: 'Tarım İşçileri', color: '#a3e635' }, // Başakbükü
    { col: 3, row: 14, label: 'Kereste Kesiciler', color: '#fb923c' }, // Söğütçay
    { col: 13, row: 40, label: 'Orman Avcıları', color: '#34d399' }, // Çamlıyuva
    { col: 8, row: 20, label: 'Kuzey Tarla İşçileri', color: '#bef264' }, // Altınova tarlaları
  ];

  for (let i = 0; i < workerSpots.length; i++) {
    const spot = workerSpots[i];
    const center = hexToCenter(spot.col, spot.row);
    const bob = Math.sin(timeSec * 2.2 + i * 1.5) * 1.8;
    const x = center.x + Math.sin(i * 2.3) * 12;
    const y = center.y + Math.cos(i * 1.7) * 8 + bob;

    ctx.save();
    // Shadow
    ctx.fillStyle = 'rgba(10, 14, 18, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y + 4, 5, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tiny figure silhouette
    ctx.fillStyle = spot.color;
    ctx.beginPath();
    ctx.arc(x, y - 4, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(x - 2.5, y - 1);
    ctx.lineTo(x + 2.5, y - 1);
    ctx.lineTo(x + 1.8, y + 3.5);
    ctx.lineTo(x - 1.8, y + 3.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }
}

/**
 * Renders roaming wildlife herds & predators across the overland map.
 */
export function drawWildlifeHerds(
  ctx: CanvasRenderingContext2D,
  wildlifeGroups: readonly WildlifeGroupState[],
  timeSec: number
): void {
  for (const w of wildlifeGroups) {
    const isPredator = w.category === 'predator';
    const color = isPredator ? '#f87171' : '#a7f3d0';
    const sway = Math.sin(timeSec * 1.5 + w.col) * 2.2;
    const x = w.x + sway;
    const y = w.y;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 18, 0.4)';
    ctx.beginPath();
    ctx.ellipse(x, y + 5, 7, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.8;

    const count = Math.min(4, Math.max(1, Math.round(w.count / 3)));
    for (let i = 0; i < count; i++) {
      const offsetX = (i - (count - 1) / 2) * 5;
      const offsetY = Math.sin(timeSec * 2 + i) * 1.2;
      ctx.beginPath();
      ctx.arc(x + offsetX, y + offsetY, isPredator ? 3.2 : 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (isPredator) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, y, 7.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

/**
 * Renders seasonal weather precipitation (rain / storm drops, snow flakes).
 */
export function drawSeasonalWeatherAndRoads(
  ctx: CanvasRenderingContext2D,
  economy: WorldEconomyState,
  timeSec: number,
  mapWidth: number,
  mapHeight: number
): void {
  const weather = economy.weather;
  const isWinter = economy.lastSeason === 'winter';

  if (weather === 'rain' || weather === 'storm' || weather === 'snow') {
    ctx.save();
    const count = weather === 'storm' ? 140 : weather === 'rain' ? 80 : 70;
    const speed = weather === 'storm' ? 420 : weather === 'rain' ? 280 : 75;
    const angle = weather === 'storm' ? 0.38 : weather === 'rain' ? 0.25 : 0.05;

    if (weather === 'snow' || isWinter) {
      ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
      for (let i = 0; i < count; i++) {
        const seed = i * 137.5;
        const x = (seed + timeSec * (25 + (i % 15))) % mapWidth;
        const y = ((seed * 3.7) + timeSec * (35 + (i % 20))) % mapHeight;
        const r = 1.2 + (i % 2.5);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = weather === 'storm' ? 'rgba(186, 230, 253, 0.55)' : 'rgba(125, 211, 252, 0.45)';
      ctx.lineWidth = weather === 'storm' ? 1.4 : 1.0;
      ctx.lineCap = 'round';

      for (let i = 0; i < count; i++) {
        const seed = i * 93.7;
        const x = (seed + timeSec * 60) % mapWidth;
        const y = ((seed * 5.1) + timeSec * speed) % mapHeight;
        const len = weather === 'storm' ? 18 : 12;

        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + angle * len, y + len);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
