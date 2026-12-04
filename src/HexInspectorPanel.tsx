import React from 'react';
import { Compass, Layers, MapPin, ShieldAlert } from 'lucide-react';
import {
  HexCellData,
  HexClusterSummary,
  TERRAIN_META,
} from './hexEnvironment';

interface HexInspectorPanelProps {
  hoveredCell: HexCellData | null;
  activeCluster: HexClusterSummary | null;
  className?: string;
}

function MetricRow({
  label,
  value,
  fillColor,
  displayText,
}: {
  label: string;
  value: number;
  fillColor: string;
  displayText?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono tabular-nums text-slate-200 font-medium">
          {displayText ?? `%${clamped}`}
        </span>
      </div>
      <svg
        viewBox="0 0 100 4"
        preserveAspectRatio="none"
        className="w-full h-1 rounded-full overflow-hidden block"
        aria-hidden="true"
      >
        <rect width="100" height="4" fill="rgba(255,255,255,0.1)" />
        <rect width={clamped} height="4" fill={fillColor} />
      </svg>
    </div>
  );
}

export function HexInspectorPanel({
  hoveredCell,
  activeCluster,
  className = '',
}: HexInspectorPanelProps) {
  if (!hoveredCell && !activeCluster) {
    return (
      <aside
        className={`w-[320px] max-w-[calc(100vw-24px)] rounded-xl bg-[#12161b]/90 backdrop-blur-md border border-white/15 px-3.5 py-2.5 text-xs text-slate-300 shadow-2xl ${className}`}
      >
        <div className="flex items-center gap-2 text-slate-200 font-semibold">
          <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>Mazgal Çevre Analizi</span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
          Bir mazgalın üzerine gelerek komşu mesafesini, alanını ve çevre
          değerlerini inceleyin; fırça veya alan aracıyla toplu bölge analizi
          yapın.
        </p>
      </aside>
    );
  }

  // Collective summary takes focus when multi-hex selection or merged zone hover is active
  if (activeCluster) {
    const dangerColor =
      activeCluster.avgDanger >= 65
        ? 'rgba(248,113,113,0.88)'
        : activeCluster.avgDanger >= 35
          ? 'rgba(251,191,36,0.85)'
          : 'rgba(52,211,153,0.78)';
    const terrainMeta = TERRAIN_META[activeCluster.dominantTerrain];

    return (
      <aside
        className={`w-[336px] max-w-[calc(100vw-24px)] rounded-xl bg-[#12161b]/92 backdrop-blur-md border border-white/15 p-3.5 text-xs text-slate-100 shadow-2xl space-y-2.5 ${className}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <h3 className="font-semibold text-slate-100 truncate">
                {activeCluster.label}
              </h3>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400 flex flex-wrap items-center gap-x-1.5">
              <span className={terrainMeta.colorClass}>
                {activeCluster.dominantTerrainLabel}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-300">
                {activeCluster.hexCount} mazgal
              </span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="font-mono tabular-nums font-semibold text-amber-200">
              {activeCluster.areaKm2.toFixed(1)} km²
            </div>
            <div className="font-mono tabular-nums text-[10px] text-slate-400">
              Çevre {activeCluster.perimeterKm.toFixed(1)} km
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300 pt-2 border-t border-white/10 tabular-nums">
          <span>
            Rakım{' '}
            <strong className="font-mono text-slate-100">
              {activeCluster.avgElevationM} m
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span>
            Eğim{' '}
            <strong className="font-mono text-slate-100">
              ±{activeCluster.avgSlopeM} m
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span>
            Adım{' '}
            <strong className="font-mono text-slate-100">
              {activeCluster.neighborStepKm.toFixed(2)} km
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-x-3.5 gap-y-2 pt-1">
          <MetricRow
            label="Verimlilik"
            value={activeCluster.avgFertility}
            fillColor="rgba(163,230,53,0.85)"
          />
          <MetricRow
            label="Nem & Su"
            value={activeCluster.avgMoisture}
            fillColor="rgba(56,189,248,0.85)"
          />
          <MetricRow
            label="Orman Örtüsü"
            value={activeCluster.avgForestCover}
            fillColor="rgba(52,211,153,0.85)"
          />
          <MetricRow
            label="Ulaşım"
            value={activeCluster.avgAccessibility}
            fillColor="rgba(251,191,36,0.85)"
          />
          <MetricRow
            label="Tehlike"
            value={activeCluster.avgDanger}
            fillColor={dangerColor}
          />
          <MetricRow
            label="Yerleşim Etkisi"
            value={activeCluster.avgSettlementInfluence}
            fillColor="rgba(253,224,71,0.78)"
          />
        </div>

        {activeCluster.terrainBreakdown.length > 1 && (
          <div className="pt-2 border-t border-white/10 text-[11px] text-slate-400">
            <span className="text-slate-300 font-medium">Arazi Dağılımı: </span>
            {activeCluster.terrainBreakdown
              .map((t) => `${t.label} %${t.pct}`)
              .join(' · ')}
          </div>
        )}

        {(activeCluster.borderingZones.length > 0 ||
          activeCluster.influenceNotes.length > 0) && (
          <div className="pt-1.5 border-t border-white/10 space-y-1 text-[11px] text-slate-400 leading-snug">
            {activeCluster.borderingZones.length > 0 && (
              <div>
                <span className="text-slate-300 font-medium">Komşu Bölgeler: </span>
                {activeCluster.borderingZones.map((b) => b.name).join(', ')}
              </div>
            )}
            {activeCluster.influenceNotes.slice(0, 2).map((note, idx) => (
              <div key={idx} className="flex items-start gap-1.5">
                <ShieldAlert className="w-3 h-3 text-amber-300/80 shrink-0 mt-0.5" />
                <span>{note}</span>
              </div>
            ))}
          </div>
        )}
      </aside>
    );
  }

  // Single hovered hex inspector
  if (!hoveredCell) return null;
  const terrainMeta = TERRAIN_META[hoveredCell.terrain];
  const dangerColor =
    hoveredCell.danger >= 65
      ? 'rgba(248,113,113,0.88)'
      : hoveredCell.danger >= 35
        ? 'rgba(251,191,36,0.85)'
        : 'rgba(52,211,153,0.78)';

  return (
    <aside
      className={`w-[336px] max-w-[calc(100vw-24px)] rounded-xl bg-[#12161b]/92 backdrop-blur-md border border-white/15 p-3.5 text-xs text-slate-100 shadow-2xl space-y-2.5 ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <h3 className="font-semibold text-slate-100 font-mono tabular-nums">
              Mazgal ({hoveredCell.col}, {hoveredCell.row})
            </h3>
          </div>
          <div className="mt-0.5 text-[11px] flex flex-wrap items-center gap-x-1.5">
            <span className={terrainMeta.colorClass}>
              {hoveredCell.terrainLabel}
            </span>
            {hoveredCell.zoneName && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-amber-200">{hoveredCell.zoneName}</span>
              </>
            )}
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="font-mono tabular-nums font-semibold text-amber-200">
            {hoveredCell.areaKm2.toFixed(2)} km²
          </div>
          <div className="font-mono tabular-nums text-[10px] text-slate-400">
            {Math.round(hoveredCell.areaHectares)} ha
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300 pt-2 border-t border-white/10 tabular-nums">
        <span>
          Komşu Mesafesi{' '}
          <strong className="font-mono text-slate-100">
            {hoveredCell.neighbors[0]?.distanceKm.toFixed(2) ?? '2.62'} km
          </strong>
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span>
          Rakım{' '}
          <strong className="font-mono text-slate-100">
            {hoveredCell.elevationM} m
          </strong>
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span>
          Eğim{' '}
          <strong className="font-mono text-slate-100">
            ±{hoveredCell.avgNeighborSlopeM} m
          </strong>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-x-3.5 gap-y-2 pt-1">
        <MetricRow
          label="Verimlilik"
          value={hoveredCell.fertility}
          fillColor="rgba(163,230,53,0.85)"
        />
        <MetricRow
          label="Nem & Su"
          value={hoveredCell.moisture}
          fillColor="rgba(56,189,248,0.85)"
        />
        <MetricRow
          label="Orman Örtüsü"
          value={hoveredCell.forestCover}
          fillColor="rgba(52,211,153,0.85)"
        />
        <MetricRow
          label="Ulaşım"
          value={hoveredCell.accessibility}
          fillColor="rgba(251,191,36,0.85)"
        />
        <MetricRow
          label="Tehlike"
          value={hoveredCell.danger}
          fillColor={dangerColor}
        />
        <MetricRow
          label="Yerleşim Etkisi"
          value={hoveredCell.settlementInfluence}
          fillColor="rgba(253,224,71,0.78)"
        />
      </div>

      <div className="pt-2 border-t border-white/10 space-y-1 text-[11px] text-slate-400 leading-snug">
        <div>
          <span className="text-slate-300 font-medium">En Yakın Merkez: </span>
          {hoveredCell.nearestHubName} (
          <span className="font-mono tabular-nums text-slate-200">
            {hoveredCell.nearestHubDistKm} km
          </span>
          ) · {hoveredCell.neighbors.length} komşu mazgal
        </div>
        {hoveredCell.influenceNotes.map((note, idx) => (
          <div key={idx} className="flex items-start gap-1.5">
            <ShieldAlert className="w-3 h-3 text-amber-300/80 shrink-0 mt-0.5" />
            <span>{note}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}
