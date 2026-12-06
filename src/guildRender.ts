import type { AdventurerParty, GuildQuest, GuildRank } from './guildSimulation';
import { getRemainingWaypoints, samplePolylineAt } from './hexPathfinding';
import { drawPedestrian3D, type ObliqueBasis } from './caravanAnimation';

/**
 * Partinin üyelerini küçük figürler olarak çizer:
 * yürürken iki sıra halinde ilerler, araştırırken etrafa dağılır,
 * çatışmada bir halka kurup kılıç sallar; gece mola verdiğinde kamp ateşi yakar.
 */
function drawPartyMembers(
  ctx: CanvasRenderingContext2D,
  party: AdventurerParty,
  pos: { x: number; y: number },
  heading: number,
  animSec: number,
  cloak: string,
  nightIntensity: number
) {
  const n = Math.min(6, Math.max(3, party.memberCount));
  const moving = party.status === 'marching_out' || party.status === 'returning' || party.status === 'retreating';
  const engaged = party.status === 'engaged';
  const searching = party.status === 'investigating';
  const ch = Math.cos(heading);
  const sh = Math.sin(heading);
  const figs: { x: number; y: number; h: number; walk: boolean; i: number }[] = [];
  for (let i = 0; i < n; i++) {
    let x: number;
    let y: number;
    let h = heading;
    let walk = moving;
    if (moving) {
      const row = Math.floor(i / 2);
      const col = (i % 2) - 0.5;
      const back = row * 4.2 + (party.status === 'retreating' ? Math.sin(animSec * 3 + i) * 0.8 : 0);
      x = pos.x - ch * back - sh * col * 3.2;
      y = pos.y - sh * back * 0.72 + ch * col * 3.2 * 0.72;
    } else if (engaged) {
      const a = (i / n) * Math.PI * 2 + Math.sin(animSec * 0.6) * 0.3;
      x = pos.x + Math.cos(a) * 7;
      y = pos.y + Math.sin(a) * 4.2;
      h = a + Math.PI; // merkeze dönük
      walk = Math.sin(animSec * 2.5 + i * 1.3) > 0.2;
    } else {
      const w = 0.25 + (i % 3) * 0.07;
      const a = animSec * w * (searching ? 1 : 0.3) + i * 1.9;
      const rr = searching ? 10 + (i % 2) * 5 : 5;
      x = pos.x + Math.cos(a) * rr;
      y = pos.y + Math.sin(a) * rr * 0.55;
      h = a + Math.PI / 2;
      walk = searching;
    }
    figs.push({ x, y, h, walk, i });
  }
  // Gece mola: kamp ateşi
  if (!moving && !engaged && nightIntensity > 0.25) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fl = 0.85 + Math.sin(animSec * 9) * 0.1 + Math.sin(animSec * 13.7) * 0.05;
    const g = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, 22 * fl);
    g.addColorStop(0, `rgba(255, 170, 70, ${(0.6 * nightIntensity).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 22 * fl, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 230, 150, 0.95)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y - 1, 1.3 * fl, 2.2 * fl, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  figs.sort((a, b) => a.y - b.y);
  for (const f of figs) {
    const basis: ObliqueBasis = { ox: f.x, oy: f.y, cosH: Math.cos(f.h), sinH: Math.sin(f.h) };
    drawPedestrian3D(ctx, basis, f.i === 0 ? cloak : f.i % 2 ? '#5b4a3a' : '#3f4a52', {
      scale: 1.35,
      timeSec: f.walk ? animSec * (party.status === 'retreating' ? 1.6 : 1) : 0,
      seed: f.i * 3 + party.id.length,
      hatTint: f.i % 3 === 0 ? '#9ca3af' : undefined,
      hasStaff: f.i === n - 1,
      hasPack: f.i % 2 === 1,
    });
    // çatışmada kılıç parıltısı
    if (engaged && Math.sin(animSec * 7 + f.i * 2.2) > 0.75) {
      const sx = f.x + Math.cos(f.h) * 2.5;
      const sy = f.y - 4.5;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(235, 240, 255, 0.9)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(sx - 1.6, sy - 1.6);
      ctx.lineTo(sx + 1.6, sy + 1.6);
      ctx.moveTo(sx + 1.6, sy - 1.6);
      ctx.lineTo(sx - 1.6, sy + 1.6);
      ctx.stroke();
      ctx.restore();
    }
  }
}

const RANK_STYLE: Record<
  GuildRank,
  { fill: string; border: string; text: string; line: string }
> = {
  A: {
    fill: '#d97706',
    border: '#fde68a',
    text: '#fffbeb',
    line: 'rgba(251, 191, 36, 0.5)',
  },
  B: {
    fill: '#0284c7',
    border: '#bae6fd',
    text: '#f0f9ff',
    line: 'rgba(56, 189, 248, 0.45)',
  },
  C: {
    fill: '#059669',
    border: '#a7f3d0',
    text: '#ecfdf5',
    line: 'rgba(52, 211, 153, 0.42)',
  },
};

export function getLivePartyPosition(
  party: AdventurerParty,
  gameMinutes: number
): { x: number; y: number } {
  if (
    party.status === 'marching_out' ||
    party.status === 'returning' ||
    party.status === 'retreating'
  ) {
    const dur = Math.max(1, party.phaseEndMinutes - party.phaseStartMinutes);
    const t = Math.max(0, Math.min(1, (gameMinutes - party.phaseStartMinutes) / dur));
    return samplePolylineAt(
      party.waypoints,
      party.originX,
      party.originY,
      party.targetX,
      party.targetY,
      t
    );
  }
  return { x: party.currentX, y: party.currentY };
}

export function isPartyFieldActive(party: AdventurerParty): boolean {
  return (
    party.status === 'marching_out' ||
    party.status === 'investigating' ||
    party.status === 'engaged' ||
    party.status === 'retreating' ||
    party.status === 'returning'
  );
}

export function findHoveredParty(
  parties: readonly AdventurerParty[],
  gameMinutes: number,
  mapX: number,
  mapY: number,
  hitRadiusPx = 18
): AdventurerParty | null {
  let best: AdventurerParty | null = null;
  let bestDist = hitRadiusPx;
  for (const p of parties) {
    if (!isPartyFieldActive(p)) continue;
    const pos = getLivePartyPosition(p, gameMinutes);
    const d = Math.hypot(mapX - pos.x, mapY - pos.y);
    if (d <= bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

export function drawAdventurerParties(
  ctx: CanvasRenderingContext2D,
  parties: readonly AdventurerParty[],
  quests: readonly GuildQuest[],
  gameMinutes: number,
  hoveredPartyId: string | null,
  nightIntensity: number,
  animSec = gameMinutes / 30
) {
  for (const party of parties) {
    if (!isPartyFieldActive(party)) continue;
    const pos = getLivePartyPosition(party, gameMinutes);
    const style = RANK_STYLE[party.rank];
    const isHovered = party.id === hoveredPartyId;
    const isRetreating = party.status === 'retreating';

    ctx.save();

    // Show overland A* waypoint path ahead of moving/retreating party
    if (
      isHovered ||
      party.status === 'marching_out' ||
      party.status === 'retreating'
    ) {
      const dur = Math.max(1, party.phaseEndMinutes - party.phaseStartMinutes);
      const t = Math.max(0, Math.min(1, (gameMinutes - party.phaseStartMinutes) / dur));
      const remaining =
        party.status === 'engaged' || party.status === 'investigating'
          ? [pos]
          : getRemainingWaypoints(
              party.waypoints,
              party.originX,
              party.originY,
              party.targetX,
              party.targetY,
              t
            );
      if (remaining.length >= 2) {
        ctx.strokeStyle = isRetreating
          ? 'rgba(248, 113, 113, 0.55)'
          : isHovered
            ? style.line
            : style.line.replace(/0\.\d+\)$/, '0.24)');
        ctx.lineWidth = isHovered ? 1.8 : 1.15;
        ctx.setLineDash([5, 5]);
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(remaining[0].x, remaining[0].y);
        for (let i = 1; i < remaining.length; i++) {
          ctx.lineTo(remaining[i].x, remaining[i].y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Üyeler: yürüyen, arayan ya da çatışan figürler
    const ahead = getLivePartyPosition(party, gameMinutes + 20);
    const heading =
      Math.hypot(ahead.x - pos.x, ahead.y - pos.y) > 0.01
        ? Math.atan2(ahead.y - pos.y, ahead.x - pos.x)
        : 0;
    drawPartyMembers(ctx, party, pos, heading, animSec, isRetreating ? '#7f1d1d' : style.fill, nightIntensity);

    // Sancak direği ve kalkan yalnızca fareyle üstüne gelince görünür
    const bannerY = pos.y - 15;
    if (isHovered) {
      ctx.strokeStyle = '#4a3622';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x, bannerY);
      ctx.stroke();
    }

    // Warm torch glow at night when marching
    if (nightIntensity > 0.1) {
      const grad = ctx.createRadialGradient(pos.x, pos.y, 1, pos.x, pos.y, 18);
      grad.addColorStop(
        0,
        `rgba(253, 224, 71, ${(0.38 * nightIntensity).toFixed(3)})`
      );
      grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 18, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isHovered) {
      // Medieval heater shield / banner token
      const r = isHovered ? 8.5 : 6.8;
      ctx.fillStyle = isRetreating ? '#b91c1c' : style.fill;
      ctx.strokeStyle = isHovered ? '#ffffff' : style.border;
      ctx.lineWidth = isHovered ? 2.1 : 1.4;
      ctx.beginPath();
      ctx.moveTo(pos.x - r * 0.85, bannerY - r * 0.85);
      ctx.lineTo(pos.x + r * 0.85, bannerY - r * 0.85);
      ctx.lineTo(pos.x + r * 0.85, bannerY + r * 0.1);
      ctx.quadraticCurveTo(pos.x + r * 0.6, bannerY + r * 0.9, pos.x, bannerY + r * 1.15);
      ctx.quadraticCurveTo(pos.x - r * 0.6, bannerY + r * 0.9, pos.x - r * 0.85, bannerY + r * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Rank letter inside shield
      ctx.fillStyle = style.text;
      ctx.font = '700 8.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(party.rank, pos.x, bannerY + 0.5);
    }

    // Floating name + status tag when hovered
    if (isHovered) {
      const activeQuest = quests.find((q) => q.id === party.activeQuestId);
      const statusLabel =
        party.status === 'retreating'
          ? 'Geri Çekiliyor'
          : party.status === 'engaged'
            ? 'Görevde / Çatışmada'
            : party.status === 'returning'
              ? 'Altınova’ya Dönüyor'
              : 'Göreve İlerliyor';
      const subText = `${party.rank} Sınıfı · ${statusLabel}${
        activeQuest ? ` · ${activeQuest.title}` : ''
      }`;
      const labelY = pos.y - 30;
      const subY = pos.y - 46;

      ctx.font = '600 15px "Cinzel", Georgia, serif';
      ctx.lineWidth = 4.2;
      ctx.strokeStyle = 'rgba(10, 14, 18, 0.94)';
      ctx.strokeText(party.name, pos.x, subY);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(party.name, pos.x, subY);

      ctx.font = '500 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(10, 14, 18, 0.92)';
      ctx.strokeText(subText, pos.x, labelY);
      ctx.fillStyle = isRetreating ? '#fca5a5' : '#e2e8f0';
      ctx.fillText(subText, pos.x, labelY);
    }

    ctx.restore();
  }
}
