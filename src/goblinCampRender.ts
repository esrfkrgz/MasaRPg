import { formatMoneyCompact } from './currency';
import type { GoblinCampState } from './economySimulation';
import {
  GOBLIN_CAMP_SORTIE_RADIUS_PX,
  GOBLIN_CAMP_WALK_RADIUS_PX,
  getCampRaidTargets,
} from './goblinCampGeo';

export function findHoveredGoblinCamp(
  camps: readonly GoblinCampState[],
  mapX: number,
  mapY: number,
  hitRadiusPx = 22
): GoblinCampState | null {
  let closest: GoblinCampState | null = null;
  let bestDist = hitRadiusPx;
  for (const camp of camps) {
    const d = Math.hypot(mapX - camp.x, mapY - camp.y);
    if (d <= bestDist) {
      bestDist = d;
      closest = camp;
    }
  }
  return closest;
}

export function drawGoblinCampThreatRings(
  ctx: CanvasRenderingContext2D,
  camps: readonly GoblinCampState[],
  hoveredCampId: number | null,
  showAllRings: boolean
) {
  for (const camp of camps) {
    const isHovered = camp.id === hoveredCampId;
    if (!showAllRings && !isHovered) continue;

    const r = GOBLIN_CAMP_WALK_RADIUS_PX;
    ctx.save();

    // Outer night-sortie raiding reach (<= 26.5 km) + target lines shown on hover
    if (isHovered) {
      const outerR = GOBLIN_CAMP_SORTIE_RADIUS_PX;
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 8]);
      ctx.beginPath();
      ctx.arc(camp.x, camp.y, outerR, 0, Math.PI * 2);
      ctx.stroke();

      const targets = getCampRaidTargets(camp.col, camp.row).slice(0, 6);
      for (const t of targets) {
        ctx.strokeStyle =
          t.kind === 'village'
            ? 'rgba(248, 113, 113, 0.45)'
            : 'rgba(251, 191, 36, 0.38)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(camp.x, camp.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle =
          t.kind === 'village'
            ? 'rgba(248, 113, 113, 0.85)'
            : 'rgba(251, 191, 36, 0.85)';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const grad = ctx.createRadialGradient(camp.x, camp.y, 12, camp.x, camp.y, r);
    grad.addColorStop(0, isHovered ? 'rgba(239, 68, 68, 0.16)' : 'rgba(239, 68, 68, 0.09)');
    grad.addColorStop(0.7, isHovered ? 'rgba(239, 68, 68, 0.08)' : 'rgba(239, 68, 68, 0.04)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isHovered
      ? 'rgba(248, 113, 113, 0.72)'
      : 'rgba(248, 113, 113, 0.36)';
    ctx.lineWidth = isHovered ? 2 : 1.3;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawGoblinCampsDaylight(
  ctx: CanvasRenderingContext2D,
  camps: readonly GoblinCampState[],
  timeSec: number,
  hoveredCampId: number | null
) {
  for (const camp of camps) {
    const cx = camp.x;
    const cy = camp.y;
    const isHovered = camp.id === hoveredCampId;
    const s = isHovered ? 1.12 : 1.0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);

    // 1. Trampled mud/ash clearing
    ctx.fillStyle = 'rgba(48, 36, 26, 0.62)';
    ctx.beginPath();
    ctx.ellipse(0, 1.2, 11.5, 7.6, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // 2. Crude sharpened perimeter stakes
    ctx.strokeStyle = '#3a2617';
    ctx.lineWidth = 1.15;
    ctx.lineCap = 'round';
    const stakes: [number, number, number][] = [
      [-9.5, 2.5, -10.8],
      [-7.8, -2.5, -8.8],
      [8.5, -1.8, 9.6],
      [9.4, 2.8, 10.6],
    ];
    for (const [sx, sy, tx] of stakes) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, sy - 3.6);
      ctx.stroke();
    }

    // 3. Two ragged hide tents + smaller lean-to with lower-left sun shadows
    const drawTent = (
      tx: number,
      ty: number,
      w: number,
      h: number,
      shade: string,
      lit: string
    ) => {
      // Lower-left ground shadow
      ctx.fillStyle = 'rgba(15, 13, 10, 0.45)';
      ctx.beginPath();
      ctx.ellipse(tx - 2.1, ty + 1.4, w * 0.55, w * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      // Left shadowed slope
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(tx - w * 0.52, ty + 0.8);
      ctx.lineTo(tx, ty - h);
      ctx.lineTo(tx + 0.4, ty + 1.2);
      ctx.closePath();
      ctx.fill();

      // Right upper-right sunlit hide panel
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.moveTo(tx, ty - h);
      ctx.lineTo(tx + w * 0.54, ty + 0.7);
      ctx.lineTo(tx + 0.4, ty + 1.2);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(26, 18, 12, 0.72)';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(tx - w * 0.52, ty + 0.8);
      ctx.lineTo(tx, ty - h);
      ctx.lineTo(tx + w * 0.54, ty + 0.7);
      ctx.stroke();
    };

    drawTent(-4.8, -1.4, 7.6, 5.4, '#543927', '#7b553a');
    drawTent(4.6, -2.0, 6.8, 4.8, '#4a3322', '#6e4d34');
    if (camp.population >= 28) {
      drawTent(4.2, 3.1, 5.8, 4.1, '#4f3726', '#725138');
    }

    // 4. Central campfire pit & flickering ember
    ctx.fillStyle = '#261d17';
    ctx.beginPath();
    ctx.ellipse(-0.3, 2.1, 2.6, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();

    const flicker = 0.88 + Math.sin(timeSec * 7.5 + camp.id * 2.1) * 0.14;
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.arc(-0.3, 1.6, 1.65 * flicker, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(-0.3, 1.4, 0.85 * flicker, 0, Math.PI * 2);
    ctx.fill();

    // 5. Gentle drifting campfire smoke wisps
    for (let i = 0; i < 3; i++) {
      const p = (timeSec * 0.34 + camp.id * 0.27 + i * 0.33) % 1;
      const sx = -0.3 - p * 4.5 + Math.sin(p * 5 + camp.id) * 1.1;
      const sy = 0.4 - p * 12.5;
      const r = 1.1 + p * 2.6;
      const a = Math.sin(p * Math.PI) * 0.22;
      if (a > 0.01) {
        ctx.fillStyle = `rgba(210, 205, 198, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle crimson highlight ring on hover
    if (isHovered) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.9)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 13.5, 9.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export function drawGoblinCampsNightGlow(
  ctx: CanvasRenderingContext2D,
  camps: readonly GoblinCampState[],
  lanternIntensity: number,
  timeSec: number
) {
  if (camps.length === 0 || lanternIntensity <= 0.02) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const camp of camps) {
    const fx = camp.x - 0.3;
    const fy = camp.y + 1.5;
    const flicker =
      1 +
      Math.sin(timeSec * 6.0 + camp.id * 3.7) * 0.12 +
      Math.sin(timeSec * 10.3 + camp.id * 7.1) * 0.06;
    const haloR = 14.5 * flicker;
    const haloA = Math.min(0.65, 0.42 * lanternIntensity * flicker);

    const grad = ctx.createRadialGradient(fx, fy, 0, fx, fy, haloR);
    grad.addColorStop(0, `rgba(255, 132, 42, ${haloA.toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(255, 92, 32, ${(haloA * 0.4).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(200, 60, 20, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx, fy, haloR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(255, 224, 136, ${Math.min(0.95, 0.85 * lanternIntensity * flicker).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 1.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawGoblinCampFloatingLabel(
  ctx: CanvasRenderingContext2D,
  camp: GoblinCampState
) {
  const labelX = camp.x;
  const subY = camp.y - 18;
  const titleY = subY - 18;
  const subText = `${camp.population} goblin · ${Math.round(camp.foodStock)}/${camp.foodCapacity} erzak · ${formatMoneyCompact(camp.lootCopper)} · ${camp.captives} esir`;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = '600 17px "Cinzel", Georgia, serif';
  ctx.lineWidth = 4.8;
  ctx.strokeStyle = 'rgba(10, 14, 18, 0.92)';
  ctx.strokeText(camp.name, labelX, titleY);
  ctx.fillStyle = '#fca5a5';
  ctx.fillText(camp.name, labelX, titleY);

  ctx.font = '500 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.lineWidth = 3.8;
  ctx.strokeStyle = 'rgba(10, 14, 18, 0.9)';
  ctx.strokeText(subText, labelX, subY);
  ctx.fillStyle = '#fde68a';
  ctx.fillText(subText, labelX, subY);
  ctx.restore();
}
