import type { AdventurerParty, GuildQuest, GuildRank } from './guildSimulation';
import { getRemainingWaypoints, samplePolylineAt } from './hexPathfinding';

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
  nightIntensity: number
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

    // Subtle ground shadow
    ctx.fillStyle = 'rgba(10, 14, 18, 0.55)';
    ctx.beginPath();
    ctx.ellipse(pos.x - 1.5, pos.y + 7.5, 8.5, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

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

    // Medieval heater shield / banner token
    const r = isHovered ? 9.5 : 8;
    ctx.fillStyle = isRetreating ? '#b91c1c' : style.fill;
    ctx.strokeStyle = isHovered ? '#ffffff' : style.border;
    ctx.lineWidth = isHovered ? 2.1 : 1.4;
    ctx.beginPath();
    ctx.moveTo(pos.x - r * 0.85, pos.y - r * 0.85);
    ctx.lineTo(pos.x + r * 0.85, pos.y - r * 0.85);
    ctx.lineTo(pos.x + r * 0.85, pos.y + r * 0.1);
    ctx.quadraticCurveTo(pos.x + r * 0.6, pos.y + r * 0.9, pos.x, pos.y + r * 1.15);
    ctx.quadraticCurveTo(pos.x - r * 0.6, pos.y + r * 0.9, pos.x - r * 0.85, pos.y + r * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rank letter inside shield
    ctx.fillStyle = style.text;
    ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(party.rank, pos.x, pos.y + 0.5);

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
      const labelY = pos.y - 20;
      const subY = pos.y - 36;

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
