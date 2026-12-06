import type { WorldEconomyState } from './economySimulation';
import { hexToCenter } from './mapGrid';
import { drawPedestrian3D, type ObliqueBasis } from './caravanAnimation';
import { hash01 } from './weatherFx';

/**
 * Tarlada, kerestede ve ormanda çalışan köylüler. Gündüz görünür; kötü havada ve kışın azalır.
 * Her işçi küçük bir alanda yavaşça yürür, ara sıra durup eğilir (ekin biçer, odun keser).
 */
const WORK_SPOTS: { col: number; row: number; n: number; cloth: string[]; tool: boolean }[] = [
  { col: 7, row: 5, n: 4, cloth: ['#8a6a3a', '#6b5a44', '#a08050', '#5a4a36'], tool: true }, // Başakbükü tarlaları
  { col: 3, row: 14, n: 3, cloth: ['#5a4a36', '#6e5235', '#4a5a3a'], tool: true }, // Söğütçay keresteciler
  { col: 13, row: 40, n: 2, cloth: ['#4a5a3a', '#5b4a32'], tool: false }, // Çamlıyuva avcıları
  { col: 8, row: 20, n: 4, cloth: ['#8a6a3a', '#7a5a3a', '#6b5a44', '#9a7a48'], tool: true }, // Altınova'nın kuzey tarlaları
];

export function drawRuralWorkers(
  ctx: CanvasRenderingContext2D,
  economy: WorldEconomyState,
  timeSec: number
): void {
  const hour = (economy.lastSimMinutes / 60) % 24;
  if (hour < 6 || hour >= 20) return;
  if (economy.weather === 'storm') return;
  const winter = economy.lastSeason === 'winter';
  const rainy = economy.weather === 'rain' || economy.weather === 'snow';

  for (let s = 0; s < WORK_SPOTS.length; s++) {
    const spot = WORK_SPOTS[s];
    const center = hexToCenter(spot.col, spot.row);
    let n = spot.n;
    if (winter && spot.tool && s !== 1) n = 1; // kışın tarlada az kişi kalır
    if (rainy) n = Math.max(1, Math.round(n / 2));
    for (let i = 0; i < n; i++) {
      const k = s * 10 + i;
      const w = 0.04 + hash01(k * 1.7) * 0.05;
      const ph = hash01(k * 3.1) * 6.28;
      const x = center.x + (hash01(k * 2.3) - 0.5) * 22 + Math.sin(timeSec * w + ph) * 6;
      const y = center.y + (hash01(k * 4.9) - 0.5) * 12 + Math.sin(timeSec * w * 0.7 + ph) * 2.5;
      const vx = Math.cos(timeSec * w + ph);
      const walking = Math.sin(timeSec * 0.3 + k) > 0.2;
      const heading = vx >= 0 ? 0.1 : Math.PI - 0.1;
      // durduğunda iş yapar: gövde hafifçe aşağı yukarı iner
      const bend = walking ? 0 : Math.max(0, Math.sin(timeSec * 3 + k)) * 0.9;
      const basis: ObliqueBasis = { ox: x, oy: y + bend, cosH: Math.cos(heading), sinH: Math.sin(heading) };
      drawPedestrian3D(ctx, basis, spot.cloth[i % spot.cloth.length], {
        scale: 1.3,
        timeSec: walking ? timeSec : 0,
        seed: k,
        hatTint: i % 2 === 0 ? '#c8a860' : undefined,
        hasStaff: spot.tool,
        hasPack: !spot.tool,
      });
    }
  }
}
