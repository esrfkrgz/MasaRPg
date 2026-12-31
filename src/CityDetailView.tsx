import { START_YEAR_YS } from './lore';
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Compass,
  Minus,
  Plus,
  RotateCcw,
  Snowflake,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LandmarkId, WalledCity } from './worldData';
import { landmarkToAmbientScene, soundEngine } from './soundEngine';
import {
  GameCalendarState,
  GameSpeed,
  getDayNightLighting,
} from './gameTime';
import { drawCityDetailTwilightOverlay } from './nightLighting';
import { createFxMemory, drawFog, drawLightning, drawPrecipitation, drawSeasonGrade, updateFxMemory } from './weatherFx';
import { drawCityLife } from './cityFx';
import { HexClusterSummary } from './hexEnvironment';
import { TimeHud } from './TimeHud';
import {
  GOOD_LIST,
  POLICY_META,
  RuralWorkId,
  SETTLEMENT_NAMES,
  SettlementId,
  WEATHER_META,
  WorldEconomyState,
  formatCargoSummary,
  formatDurationMinutes,
  getSettlementRoadStatuses,
  getSettlementRouteDanger,
  getSettlementTrades,
} from './economySimulation';
import { formatMoneyCompact } from './currency';
import { GuildBoardContent } from './GuildPanel';
import { getFoodPriceIndex } from './cityLife';
import { getSettlementRumors } from './rumorNetwork';
import { getLeaderFamily } from './leaderFamilies';
import { getResidentsAt } from './residents';
import { QUEST_KIND_LABEL, getNpcProfiles, questRewardCopper, getOpenQuests, moodLabel } from './npcLife';
import { getRel, isSecretRel } from './npcSocial';
import { hasArrived } from './npcPresence';
import { PortraitThumb, type PortraitPerson } from './PortraitView';
import { UNKNOWN_PERSON, useKnowledge } from './KnowledgeContext';
import { getNpcProfile } from './npcLife';
import { getNotablesAt, notableAge } from './notables';
import { PartyMemberRow, partyRankSummary } from './PartyMembersView';
import { getGameCalendar } from './gameTime';
import {
  effectiveTrust,
  getPublicTensions,
  getReputation,
  getSettlementName,
  getTrip,
  getVisitors,
  reputationLabel,
} from './settlementPolitics';

const NIGHT_OPACITY_CLASSES = [
  'opacity-0',
  'opacity-10',
  'opacity-20',
  'opacity-30',
  'opacity-40',
  'opacity-50',
  'opacity-60',
  'opacity-70',
  'opacity-80',
  'opacity-90',
  'opacity-100',
] as const;

interface CityDetailViewProps {
  city: WalledCity;
  calendar: GameCalendarState;
  speed: GameSpeed;
  gameMinutesRef: React.RefObject<number>;
  economyState: WorldEconomyState;
  economyVersion: number;
  zoneSummary?: HexClusterSummary | null;
  initialLandmarkId?: LandmarkId;
  onChangeSpeed: (next: GameSpeed) => void;
  showSpeed?: boolean;
  /** Sağdaki şehir bilgi paneli (varsayılan açık; oyuncu modunda ayarlardan açılır) */
  showInfo?: boolean;
  onClose: () => void;
}

export function CityDetailView({
  city,
  calendar,
  speed,
  gameMinutesRef,
  economyState,
  economyVersion,
  zoneSummary = null,
  initialLandmarkId = 'overview',
  onChangeSpeed,
  showSpeed = true,
  showInfo = true,
  onClose,
}: CityDetailViewProps) {
  const [selectedId, setSelectedId] = useState<LandmarkId>(initialLandmarkId);
  const soundSettings = useSyncExternalStore(
    (cb) => soundEngine.subscribe(cb),
    () => soundEngine.getSettings()
  );
  const selectLandmark = useCallback(
    (id: LandmarkId) => {
      setSelectedId((prev) => {
        if (prev !== id) soundEngine.playSfx('door_place');
        return id;
      });
    },
    []
  );
  const [season, setSeason] = useState<'warm' | 'winter'>(
    calendar.isWinter ? 'winter' : 'warm'
  );
  const [hoveredId, setHoveredId] = useState<LandmarkId | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [detailImage, setDetailImage] = useState<HTMLImageElement | null>(null);
  const [nightDetailImage, setNightDetailImage] =
    useState<HTMLImageElement | null>(null);
  const [imgError, setImgError] = useState(false);

  /** Portre kartı için yalnızca halka açık bilgiler (sır ve eğilim yok). */
  // Oyuncu bilgisi: tanışılmamış kişinin adı ve özeli gösterilmez.
  const kn = useKnowledge();
  const nm = (id: string, name: string) => (kn.knows(id) ? name : UNKNOWN_PERSON);
  const portraitPerson = (id: string, name: string, subtitle?: string, info?: string): PortraitPerson => {
    const flag = economyState.npcFlags?.[id];
    const trip = getTrip(economyState, id);
    return {
      id,
      name,
      subtitle,
      info,
      race: getNpcProfile(id)?.race,
      inactive: !!flag?.inactive,
      statusText: flag?.text,
      travelingTo: trip ? getSettlementName(trip.to) : undefined,
    };
  };

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  } | null>(null);

  const activeLandmark = useMemo(
    () => city.landmarks.find((l) => l.id === selectedId) ?? city.landmarks[0],
    [city.landmarks, selectedId]
  );

  const sim = useMemo(() => {
    void economyVersion;
    return economyState.settlements[city.id as SettlementId];
  }, [economyState, city.id, economyVersion]);

  const settlementTrades = useMemo(() => {
    void economyVersion;
    return getSettlementTrades(economyState, city.id as SettlementId);
  }, [economyState, city.id, economyVersion]);

  const dangerousRoutes = useMemo(() => {
    void economyVersion;
    return getSettlementRouteDanger(economyState, city.id as SettlementId);
  }, [economyState, city.id, economyVersion]);

  const roadStatuses = useMemo(() => {
    void economyVersion;
    return getSettlementRoadStatuses(economyState, city.id as SettlementId);
  }, [economyState, city.id, economyVersion]);

  // Load crisp daytime & moonlit-night panoramic city images & reset state when city changes
  useEffect(() => {
    setSelectedId('overview');
    setHoveredId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setDetailImage(null);
    setNightDetailImage(null);

    const img = new Image();
    img.src = city.detailView.imageUrl;
    img.onload = () => setDetailImage(img);

    if (city.detailView.nightImageUrl) {
      const nImg = new Image();
      nImg.src = city.detailView.nightImageUrl;
      nImg.onload = () => setNightDetailImage(nImg);
    }
  }, [city.id, city.detailView.imageUrl, city.detailView.nightImageUrl]);

  // Keep the seasonal lore toggle synchronized whenever the in-game year shifts into or out of winter
  useEffect(() => {
    setSeason(calendar.isWinter ? 'winter' : 'warm');
  }, [city.id, calendar.isWinter]);

  useEffect(() => {
    setImgError(false);
  }, [activeLandmark.imageUrl]);

  useEffect(() => {
    soundEngine.setAmbient({
      scene: landmarkToAmbientScene(city.id, selectedId),
      weather: economyState.weather,
      night: calendar.phase === 'night',
      season: calendar.season,
      festival: !!sim?.festival,
      intensity: 1,
    });
  }, [city.id, selectedId, economyState.weather, calendar.phase, calendar.season, sim?.festival]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const computeViewTransform = useCallback(
    (canvasW: number, canvasH: number, targetZoom = zoom, targetPan = pan) => {
      const imgW = city.detailView.width;
      const imgH = city.detailView.height;
      // Kapla: şehir görseli alanı her zaman doldurur (siyah şerit yok); taşan kısım sürüklenerek görülür
      const fitScale = Math.max(canvasW / imgW, canvasH / imgH);
      const scale = fitScale * targetZoom;
      const offsetX = (canvasW - imgW * scale) / 2 + targetPan.x;
      const offsetY = (canvasH - imgH * scale) / 2 + targetPan.y;
      return { scale, offsetX, offsetY, fitScale };
    },
    [city.detailView.height, city.detailView.width, zoom, pan]
  );

  const clampPan = useCallback(
    (nextPan: { x: number; y: number }, targetZoom: number) => {
      const stage = stageRef.current;
      if (!stage) return { x: 0, y: 0 };
      const viewW = stage.clientWidth;
      const viewH = stage.clientHeight;
      const fitScale = Math.max(
        viewW / city.detailView.width,
        viewH / city.detailView.height
      );
      const scaledW = city.detailView.width * fitScale * targetZoom;
      const scaledH = city.detailView.height * fitScale * targetZoom;
      const maxX = Math.max(0, (scaledW - viewW) / 2);
      const maxY = Math.max(0, (scaledH - viewH) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextPan.x)),
        y: Math.max(-maxY, Math.min(maxY, nextPan.y)),
      };
    },
    [city.detailView.height, city.detailView.width]
  );

  const economyStateRef = useRef(economyState);
  economyStateRef.current = economyState;
  const fxMemRef = useRef(createFxMemory());

  useEffect(() => {
    let rafId = 0;
    const startTime = performance.now();

    const drawFrame = (now: number) => {
      const canvas = canvasRef.current;
      const stage = stageRef.current;
      if (!canvas || !stage) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = stage.clientWidth;
      const cssH = stage.clientHeight;
      if (cssW === 0 || cssH === 0) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const imgW = city.detailView.width;
      const imgH = city.detailView.height;
      const { scale, offsetX, offsetY } = computeViewTransform(cssW, cssH);
      const timeSec = (now - startTime) / 1000;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#0d1317';
      ctx.fillRect(0, 0, cssW, cssH);

      // 1. Draw the crisp 2K panoramic city artwork with real-time Day -> Dusk -> Moonlit Night -> Dawn blending
      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const currentMinutes = gameMinutesRef.current ?? 7 * 60;
      const lighting = getDayNightLighting((currentMinutes % (24 * 60)) / 60);

      if (detailImage && detailImage.complete && detailImage.naturalWidth > 0) {
        ctx.drawImage(detailImage, 0, 0, imgW, imgH);
      }

      if (
        lighting.nightBlend > 0.005 &&
        nightDetailImage &&
        nightDetailImage.complete &&
        nightDetailImage.naturalWidth > 0
      ) {
        ctx.save();
        ctx.globalAlpha = lighting.nightBlend;
        ctx.drawImage(nightDetailImage, 0, 0, imgW, imgH);
        ctx.restore();
      } else if (lighting.nightBlend > 0.005) {
        // Fallback luminous moonlight tint while night image is still loading
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        const mr = Math.round(255 - lighting.nightBlend * 135);
        const mg = Math.round(255 - lighting.nightBlend * 118);
        const mb = Math.round(255 - lighting.nightBlend * 76);
        ctx.fillStyle = `rgb(${mr}, ${mg}, ${mb})`;
        ctx.fillRect(0, 0, imgW, imgH);
        ctx.restore();
      }

      drawCityDetailTwilightOverlay(ctx, imgW, imgH, lighting);

      // 1b. Mevsim tonu, canlı şehir katmanı (duman, halk, yangın, isyan, şenlik) ve yerde süzülen sis
      const econ = economyStateRef.current;
      const hour = (currentMinutes % (24 * 60)) / 60;
      const fx = fxMemRef.current;
      updateFxMemory(
        fx,
        { weather: econ.weather, season: econ.lastSeason, hour, extraFog: city.id === 'yesilkoru' ? 0.12 : city.id === 'camliyuva' ? 0.06 : 0 },
        now / 1000
      );
      drawSeasonGrade(ctx, fx, imgW, imgH, lighting, 1.4);
      drawCityLife(ctx, { city, state: econ, lighting, hour, timeSec, wind: fx.wind, imgW, imgH });
      drawFog(ctx, fx, imgW, imgH, timeSec, lighting, { banks: 12, band: [0.45, 1], strength: 1 });
      ctx.restore();

      // 1c. Yağmur, kar ve şimşek ekranın önünde (yalnızca panoramanın üstünde)
      ctx.save();
      ctx.beginPath();
      ctx.rect(offsetX, offsetY, imgW * scale, imgH * scale);
      ctx.clip();
      ctx.translate(offsetX, offsetY);
      drawPrecipitation(ctx, fx, imgW * scale, imgH * scale, timeSec, lighting);
      drawLightning(ctx, fx, imgW * scale, imgH * scale, timeSec, true);
      ctx.restore();

      // 2. Draw crisp screen-space interactive landmark markers & hover-only labels cleanly ABOVE each location
      const interactiveLandmarks = city.landmarks.filter((l) => l.id !== 'overview');

      for (const lm of interactiveLandmarks) {
        const isSelected = selectedId === lm.id;
        const isHovered = hoveredId === lm.id;

        const sx = offsetX + lm.detailU * imgW * scale;
        const sy = offsetY + lm.detailV * imgH * scale;
        const ringR = lm.detailRadius * 0.62 * scale;

        if (isSelected || isHovered) {
          const pulse = 1 + Math.sin(timeSec * 3.2) * 0.035;
          ctx.save();
          ctx.beginPath();
          ctx.arc(sx, sy, ringR * pulse, 0, Math.PI * 2);
          ctx.fillStyle = isSelected
            ? 'rgba(250, 204, 71, 0.14)'
            : 'rgba(255, 255, 255, 0.08)';
          ctx.fill();
          ctx.strokeStyle = isSelected
            ? 'rgba(250, 204, 71, 0.92)'
            : 'rgba(248, 250, 252, 0.8)';
          ctx.lineWidth = isSelected ? 2 : 1.5;
          ctx.stroke();
          ctx.restore();
        }

        // Subtle marker dot on the structure
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, isHovered ? 5.5 : isSelected ? 5 : 3.6, 0, Math.PI * 2);
        ctx.fillStyle =
          isHovered || isSelected ? '#facc15' : 'rgba(248, 250, 252, 0.62)';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#0f141a';
        ctx.stroke();

        // Name label appears strictly on hover, positioned cleanly ABOVE the structure without covering it
        if (isHovered) {
          ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
          const textW = ctx.measureText(lm.name).width;
          const boxW = textW + 18;
          const boxH = 26;
          const ringTopY = sy - ringR;
          const desiredLabelY = ringTopY - boxH / 2 - 12;
          const labelY = Math.max(boxH / 2 + 10, desiredLabelY);

          // Short stem connecting top of the hover ring to the floating label
          if (ringTopY - 2 > labelY + boxH / 2) {
            ctx.beginPath();
            ctx.moveTo(sx, ringTopY - 2);
            ctx.lineTo(sx, labelY + boxH / 2);
            ctx.strokeStyle = isSelected
              ? 'rgba(250, 204, 71, 0.85)'
              : 'rgba(248, 250, 252, 0.72)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }

          ctx.fillStyle = 'rgba(15, 20, 26, 0.92)';
          ctx.strokeStyle = isSelected
            ? 'rgba(250, 204, 71, 0.92)'
            : 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 1;

          ctx.beginPath();
          ctx.roundRect(sx - boxW / 2, labelY - boxH / 2, boxW, boxH, 5);
          ctx.fill();
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = isSelected ? '#fde68a' : '#f8fafc';
          ctx.fillText(lm.name, sx, labelY + 0.5);
        }
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    city,
    detailImage,
    nightDetailImage,
    selectedId,
    hoveredId,
    gameMinutesRef,
    computeViewTransform,
  ]);

  const screenToDetailImage = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { scale, offsetX, offsetY } = computeViewTransform(
      rect.width,
      rect.height
    );
    return {
      x: (sx - offsetX) / scale,
      y: (sy - offsetY) / scale,
    };
  };

  const findHitLandmark = (ix: number, iy: number): LandmarkId | null => {
    const imgW = city.detailView.width;
    const imgH = city.detailView.height;
    const clickable = city.landmarks.filter((l) => l.id !== 'overview');
    let closest: { id: LandmarkId; dist: number } | null = null;

    for (const lm of clickable) {
      const lx = lm.detailU * imgW;
      const ly = lm.detailV * imgH;
      const dist = Math.hypot(ix - lx, iy - ly);
      if (dist <= lm.detailRadius && (!closest || dist < closest.dist)) {
        closest = { id: lm.id, dist };
      }
    }
    return closest ? closest.id : null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = panDragRef.current;
    if (drag) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 4) {
        drag.moved = true;
      }
      if (drag.moved) {
        setPan(
          clampPan({ x: drag.origPanX + dx, y: drag.origPanY + dy }, zoom)
        );
      }
      return;
    }

    const pt = screenToDetailImage(e.clientX, e.clientY);
    if (!pt) return;
    setHoveredId(findHitLandmark(pt.x, pt.y));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = panDragRef.current;
    panDragRef.current = null;
    if (drag && !drag.moved) {
      const pt = screenToDetailImage(e.clientX, e.clientY);
      if (pt) {
        const hit = findHitLandmark(pt.x, pt.y);
        selectLandmark(hit ?? 'overview');
      }
    }
  };

  const applyZoom = (
    nextZoomRaw: number,
    anchorClient?: { x: number; y: number }
  ) => {
    const nextZoom = Math.max(1, Math.min(3, Number(nextZoomRaw.toFixed(2))));
    if (nextZoom === 1) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }

    const stage = stageRef.current;
    if (stage && anchorClient) {
      const rect = stage.getBoundingClientRect();
      const sx = anchorClient.x - rect.left;
      const sy = anchorClient.y - rect.top;
      const prevT = computeViewTransform(rect.width, rect.height, zoom, pan);
      const ix = (sx - prevT.offsetX) / prevT.scale;
      const iy = (sy - prevT.offsetY) / prevT.scale;
      const nextScale = prevT.fitScale * nextZoom;
      const desiredPanX =
        sx - ix * nextScale - (rect.width - city.detailView.width * nextScale) / 2;
      const desiredPanY =
        sy - iy * nextScale - (rect.height - city.detailView.height * nextScale) / 2;
      setZoom(nextZoom);
      setPan(clampPan({ x: desiredPanX, y: desiredPanY }, nextZoom));
    } else {
      setZoom(nextZoom);
      setPan((p) => clampPan(p, nextZoom));
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.14 : 0.88;
    applyZoom(zoom * factor, { x: e.clientX, y: e.clientY });
  };

  return (
    <div className="fixed top-0 left-0 right-[var(--side-w,0px)] bottom-[var(--ov-b,0px)] z-30 flex flex-col lg:flex-row bg-[#0d1317] text-slate-100">
      {/* Left/Main 2K Panoramic City Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-[54vh] lg:min-h-0 overflow-hidden bg-[#0d1317]"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setHoveredId(null);
            panDragRef.current = null;
          }}
          onWheel={handleWheel}
          className={`block w-full h-full touch-none ${
            hoveredId
              ? 'cursor-pointer'
              : 'cursor-grab active:cursor-grabbing'
          }`}
        />

        {/* Top-left Return & Zoom Bar */}
        <div className="absolute top-4 left-4 z-10 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-2 rounded-lg bg-[#12161b]/90 hover:bg-[#1a2028] border border-white/15 px-3.5 py-2 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Haritaya Dön</span>
          </button>

          <div className="flex items-center rounded-lg bg-[#12161b]/90 border border-white/15 p-1 text-xs">
            <button
              type="button"
              onClick={() => applyZoom(zoom - 0.3)}
              aria-label="Uzaklaştır"
              className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono tabular-nums text-[11px] text-slate-300 min-w-[46px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => applyZoom(zoom + 0.3)}
              aria-label="Yakınlaştır"
              className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
              <button
                type="button"
                onClick={() => applyZoom(1)}
                aria-label="Görünümü sıfırla"
                className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => soundEngine.updateSettings({ muted: !soundSettings.muted })}
            aria-label={soundSettings.muted ? 'Sesi aç' : 'Sesi kapat'}
            title={soundSettings.muted ? 'Sesi aç' : 'Sesi kapat'}
            className={`flex items-center justify-center rounded-lg bg-[#12161b]/90 hover:bg-[#1a2028] border border-white/15 p-2 transition-colors cursor-pointer ${
              soundSettings.muted ? 'text-rose-300' : 'text-amber-300'
            }`}
          >
            {soundSettings.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Top-right Live Time & Speed Controls inside City Detail View */}
        <TimeHud
          calendar={calendar}
          speed={speed}
          weatherId={economyState.weather}
          weatherLabel={WEATHER_META[economyState.weather].shortLabel}
          onChangeSpeed={onChangeSpeed}
          showSpeed={showSpeed}
          className="absolute top-4 right-4 z-10"
        />
      </div>

      {/* Right Cartographic Inspector Panel */}
      {showInfo && (
      <aside className="w-full lg:w-[400px] xl:w-[420px] shrink-0 bg-[#12161b] border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col max-h-[46vh] lg:max-h-none overflow-y-auto">
        <div className="relative aspect-video w-full bg-[#181e26] shrink-0 overflow-hidden border-b border-white/10">
          {!imgError ? (
            <>
              <img
                src={activeLandmark.imageUrl}
                alt={activeLandmark.name}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
              {city.detailView.nightImageUrl && (
                <img
                  src={city.detailView.nightImageUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ease-linear pointer-events-none ${
                    NIGHT_OPACITY_CLASSES[
                      Math.round(
                        getDayNightLighting(calendar.hourFloat).nightBlend * 10
                      )
                    ]
                  }`}
                />
              )}
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1b222c] to-[#11151b] text-slate-400">
              <Compass className="w-7 h-7 text-amber-400/70" />
              <span className="font-display text-sm text-slate-200">
                {activeLandmark.name}
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#12161b] via-[#12161b]/20 to-transparent" />
          <div className="absolute bottom-3 left-5 right-5">
            <h1 className="font-display text-2xl font-semibold tracking-wide text-slate-50 leading-tight">
              {activeLandmark.name}
            </h1>
            <p className="mt-1 text-xs text-slate-300 tracking-wide">
              {activeLandmark.subtitle}
            </p>
          </div>
        </div>

        <div className="px-5 pt-4 pb-3 border-b border-white/10">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0d1116] border border-white/10">
            {city.landmarks.map((lm) => {
              const active = lm.id === selectedId;
              return (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => selectLandmark(lm.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                    active
                      ? 'bg-amber-400/20 text-amber-200 border border-amber-400/35'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  {lm.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 space-y-6">
          <p className="text-sm leading-relaxed text-slate-300">
            {activeLandmark.description}
          </p>

          <div className="grid grid-cols-2 gap-x-5 gap-y-4 pt-4 border-t border-white/10">
            {activeLandmark.highlights.map((item) => {
              const displayValue =
                selectedId === 'overview' &&
                sim &&
                (item.label === 'Nüfus' ||
                  item.label === 'Sürü Büyüklüğü' ||
                  item.label === 'Tahmini Sayı')
                  ? city.populationUnit
                    ? `${sim.population.toLocaleString('tr-TR')} ${city.populationUnit}`
                    : sim.population.toLocaleString('tr-TR')
                  : item.value;
              return (
                <div key={item.label}>
                  <div className="text-xs text-slate-400">{item.label}</div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-100 tabular-nums">
                    {displayValue}
                  </div>
                </div>
              );
            })}
          </div>

          {selectedId === 'overview' && (
            <div className="pt-4 border-t border-white/10 space-y-2">
              {city.economy && (
                <div>
                  <div className="text-xs text-slate-400">Öne Çıkan Ürünler</div>
                  <div className="mt-0.5 text-xs leading-snug text-slate-200">{city.economy.signatureResource}</div>
                </div>
              )}
              <details>
                <summary className="cursor-pointer text-[11px] text-slate-400 hover:text-slate-200">
                  Nüfus dağılımı
                </summary>
                <ul className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                  {city.populationBreakdown.map((g) => (
                    <li key={g.group} className="flex justify-between gap-3">
                      <span>{g.group}</span>
                      <span className="shrink-0 tabular-nums text-slate-400">
                        %{Math.round((g.count / city.populationBreakdown.reduce((a, x) => a + x.count, 0)) * 100)}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}

          {selectedId === 'overview' && sim && (() => {
            const isGoblinLair = city.id === 'goblin-ini';
            const popPct = Math.min(
              100,
              Math.max(4, Math.round((sim.population / sim.maxPopulation) * 100))
            );
            const happyRound = Math.round(sim.happiness);
            const crimeRound = Math.round(sim.crimeRate);
            const foodDaysRound = Math.round(sim.foodDaysCover);
            const foodBarPct = Math.min(
              100,
              Math.max(4, Math.round((sim.foodDaysCover / 24) * 100))
            );
            const aggressionRound = Math.round(sim.aggression);
            const captiveBarPct = Math.min(
              100,
              Math.max(0, Math.round((sim.captives / 18) * 100))
            );
            const policyInfo = POLICY_META[sim.policy];
            const policyAccent =
              sim.policy === 'prioritize_grain' || sim.policy === 'shift_to_meat'
                ? 'text-amber-300'
                : sim.policy === 'winter_caution'
                  ? 'text-sky-300'
                  : sim.policy === 'raider_lair'
                    ? 'text-rose-300'
                    : 'text-emerald-300';

            const goblinStatus =
              aggressionRound >= 68
                ? {
                    label: 'Yüksek Baskın Tehlikesi',
                    color: 'text-rose-300',
                    summary:
                      'Büyüyen sürü yiyecek stoklarını hızla eritiyor; çevre geçitlere ve yollara baskın olasılığı çok yüksek.',
                  }
                : sim.foodOverflowActive
                  ? {
                      label: 'Bolluk ve Hızlı Çoğalma',
                      color: 'text-amber-300',
                      summary:
                        'Yemek depoları kapasite sınırını zorluyor; gıda bolluğu mağaradaki sürü nüfusunu hızla artırıyor.',
                    }
                  : {
                      label: 'Dağınık Sürü Düzeni',
                      color: 'text-slate-200',
                      summary:
                        'Goblin Vadisi’nde kol gezen gruplar yüzünden vadiye girenler 1–2 saat içinde saldırıya uğrayabilir; sürü çevrede av ve yağmayla beslenir.',
                    };

            return (
              <>
                {/* 1. Live Dynamic Population & Civic / Goblin Lair Order */}
                <div className="pt-4 border-t border-white/10 space-y-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                      {isGoblinLair
                        ? 'Canlı Sürü ve Mağara Durumu'
                        : 'Canlı Nüfus ve Şehir Düzeni'}
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-amber-300">
                      {sim.population.toLocaleString('tr-TR')} /{' '}
                      {sim.maxPopulation.toLocaleString('tr-TR')}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <svg
                      viewBox="0 0 100 4"
                      preserveAspectRatio="none"
                      className="w-full h-1.5 rounded-full overflow-hidden block"
                      aria-hidden="true"
                    >
                      <rect width="100" height="4" fill="rgba(255,255,255,0.1)" />
                      <rect
                        width={popPct}
                        height="4"
                        fill={
                          isGoblinLair
                            ? 'rgba(248,113,113,0.82)'
                            : 'rgba(251,191,36,0.82)'
                        }
                      />
                    </svg>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
                      <span>
                        {sim.recentBirths > 0 || sim.recentDeaths > 0 ? (
                          <>
                            <span className="text-emerald-300">
                              +{sim.recentBirths}{' '}
                              {isGoblinLair ? 'artış' : 'doğum'}
                            </span>
                            <span aria-hidden="true" className="mx-1.5 text-slate-600">
                              ·
                            </span>
                            <span className="text-rose-300">
                              -{sim.recentDeaths}{' '}
                              {isGoblinLair ? 'kayıp' : 'ölüm'}
                            </span>
                          </>
                        ) : isGoblinLair ? (
                          'Sürü sayısı dengede'
                        ) : (
                          'Doğum ve ölüm dengede'
                        )}
                      </span>
                      <span>
                        {isGoblinLair
                          ? `Mağara doluluğu %${popPct}`
                          : `Denge kapasitesi %${popPct}`}
                      </span>
                    </div>
                  </div>

                  {isGoblinLair ? (
                    <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/5">
                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-400">
                          Gıda Güvencesi
                        </div>
                        <div
                          className={`text-sm font-semibold tabular-nums ${
                            sim.foodOverflowActive
                              ? 'text-amber-300'
                              : foodDaysRound >= 10
                                ? 'text-emerald-300'
                                : foodDaysRound >= 6
                                  ? 'text-amber-300'
                                  : 'text-rose-300'
                          }`}
                        >
                          {foodDaysRound} gün
                        </div>
                        <svg
                          viewBox="0 0 100 4"
                          preserveAspectRatio="none"
                          className="w-full h-1 rounded-full overflow-hidden block"
                          aria-hidden="true"
                        >
                          <rect
                            width="100"
                            height="4"
                            fill="rgba(255,255,255,0.1)"
                          />
                          <rect
                            width={foodBarPct}
                            height="4"
                            fill={
                              sim.foodOverflowActive
                                ? 'rgba(251,191,36,0.88)'
                                : foodDaysRound >= 10
                                  ? 'rgba(52,211,153,0.82)'
                                  : foodDaysRound >= 6
                                    ? 'rgba(251,191,36,0.82)'
                                    : 'rgba(251,113,133,0.85)'
                            }
                          />
                        </svg>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-400">Esirler</div>
                        <div className="text-sm font-semibold tabular-nums text-amber-200">
                          {sim.captives}
                        </div>
                        <svg
                          viewBox="0 0 100 4"
                          preserveAspectRatio="none"
                          className="w-full h-1 rounded-full overflow-hidden block"
                          aria-hidden="true"
                        >
                          <rect
                            width="100"
                            height="4"
                            fill="rgba(255,255,255,0.1)"
                          />
                          <rect
                            width={captiveBarPct}
                            height="4"
                            fill="rgba(251,146,60,0.85)"
                          />
                        </svg>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] text-slate-400">
                          Saldırganlık
                        </div>
                        <div
                          className={`text-sm font-semibold tabular-nums ${
                            aggressionRound >= 68
                              ? 'text-rose-300'
                              : aggressionRound >= 45
                                ? 'text-amber-300'
                                : 'text-slate-200'
                          }`}
                        >
                          %{aggressionRound}
                        </div>
                        <svg
                          viewBox="0 0 100 4"
                          preserveAspectRatio="none"
                          className="w-full h-1 rounded-full overflow-hidden block"
                          aria-hidden="true"
                        >
                          <rect
                            width="100"
                            height="4"
                            fill="rgba(255,255,255,0.1)"
                          />
                          <rect
                            width={aggressionRound}
                            height="4"
                            fill={
                              aggressionRound >= 68
                                ? 'rgba(248,113,113,0.88)'
                                : aggressionRound >= 45
                                  ? 'rgba(251,191,36,0.82)'
                                  : 'rgba(148,163,184,0.75)'
                            }
                          />
                        </svg>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/5">
                        <div className="space-y-1">
                          <div className="text-[11px] text-slate-400">Mutluluk</div>
                          <div
                            className={`text-sm font-semibold tabular-nums ${
                              happyRound >= 70
                                ? 'text-emerald-300'
                                : happyRound >= 50
                                  ? 'text-amber-300'
                                  : 'text-rose-300'
                            }`}
                          >
                            %{happyRound}
                          </div>
                          <svg
                            viewBox="0 0 100 4"
                            preserveAspectRatio="none"
                            className="w-full h-1 rounded-full overflow-hidden block"
                            aria-hidden="true"
                          >
                            <rect
                              width="100"
                              height="4"
                              fill="rgba(255,255,255,0.1)"
                            />
                            <rect
                              width={happyRound}
                              height="4"
                              fill={
                                happyRound >= 70
                                  ? 'rgba(52,211,153,0.82)'
                                  : happyRound >= 50
                                    ? 'rgba(251,191,36,0.82)'
                                    : 'rgba(251,113,133,0.82)'
                              }
                            />
                          </svg>
                        </div>

                        <div className="space-y-1">
                          <div className="text-[11px] text-slate-400">
                            Suç Oranı
                          </div>
                          <div
                            className={`text-sm font-semibold tabular-nums ${
                              crimeRound <= 12
                                ? 'text-emerald-300'
                                : crimeRound <= 28
                                  ? 'text-amber-300'
                                  : 'text-rose-300'
                            }`}
                          >
                            %{crimeRound}
                          </div>
                          <svg
                            viewBox="0 0 100 4"
                            preserveAspectRatio="none"
                            className="w-full h-1 rounded-full overflow-hidden block"
                            aria-hidden="true"
                          >
                            <rect
                              width="100"
                              height="4"
                              fill="rgba(255,255,255,0.1)"
                            />
                            <rect
                              width={crimeRound}
                              height="4"
                              fill={
                                crimeRound <= 12
                                  ? 'rgba(52,211,153,0.75)'
                                  : crimeRound <= 28
                                    ? 'rgba(251,191,36,0.82)'
                                    : 'rgba(251,113,133,0.85)'
                              }
                            />
                          </svg>
                        </div>

                        <div className="space-y-1">
                          <div className="text-[11px] text-slate-400">
                            Gıda Güvencesi
                          </div>
                          <div
                            className={`text-sm font-semibold tabular-nums ${
                              foodDaysRound >= 14
                                ? 'text-emerald-300'
                                : foodDaysRound >= 7
                                  ? 'text-amber-300'
                                  : 'text-rose-300'
                            }`}
                          >
                            {foodDaysRound} gün
                          </div>
                          <svg
                            viewBox="0 0 100 4"
                            preserveAspectRatio="none"
                            className="w-full h-1 rounded-full overflow-hidden block"
                            aria-hidden="true"
                          >
                            <rect
                              width="100"
                              height="4"
                              fill="rgba(255,255,255,0.1)"
                            />
                            <rect
                              width={foodBarPct}
                              height="4"
                              fill={
                                foodDaysRound >= 14
                                  ? 'rgba(52,211,153,0.82)'
                                  : foodDaysRound >= 7
                                    ? 'rgba(251,191,36,0.82)'
                                    : 'rgba(251,113,133,0.85)'
                              }
                            />
                          </svg>
                        </div>
                      </div>

                      {(() => {
                        const illPct = sim.illnessRatePct;
                        const sickPeople = Math.max(1, Math.round((sim.population * illPct) / 100));
                        const herbStock = Math.round(sim.medicinalHerbStock);
                        const herbCap = sim.medicinalHerbCapacity;
                        const herbPct = Math.min(
                          100,
                          Math.max(4, Math.round((herbStock / Math.max(1, herbCap)) * 100))
                        );
                        return (
                          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/5">
                            <div className="space-y-1">
                              <div className="flex items-baseline justify-between text-[11px]">
                                <span className="text-slate-400">Hastalık Oranı</span>
                                <span className="font-mono tabular-nums text-[10px] text-slate-500">
                                  ~{sickPeople} hasta
                                </span>
                              </div>
                              <div
                                className={`text-xs font-semibold tabular-nums ${
                                  illPct <= 0.45
                                    ? 'text-emerald-300'
                                    : illPct <= 0.85
                                      ? 'text-amber-300'
                                      : 'text-rose-300'
                                }`}
                              >
                                %{illPct.toFixed(2).replace('.', ',')}
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-baseline justify-between text-[11px]">
                                <span className="text-slate-400">Şifalı Bitki</span>
                                <span className="font-mono tabular-nums text-[10px] text-slate-300">
                                  {herbStock}/{herbCap}
                                </span>
                              </div>
                              <svg
                                viewBox="0 0 100 4"
                                preserveAspectRatio="none"
                                className="w-full h-1.5 rounded-full overflow-hidden block mt-1.5"
                                aria-hidden="true"
                              >
                                <rect
                                  width="100"
                                  height="4"
                                  fill="rgba(255,255,255,0.1)"
                                />
                                <rect
                                  width={herbPct}
                                  height="4"
                                  fill={
                                    herbPct >= 50
                                      ? 'rgba(52,211,153,0.82)'
                                      : herbPct >= 28
                                        ? 'rgba(251,191,36,0.82)'
                                        : 'rgba(251,113,133,0.85)'
                                  }
                                />
                              </svg>
                            </div>
                          </div>
                        );
                      })()}
                    </>
                  )}

                  <div className="pt-2.5 border-t border-white/5 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
                      <span className="text-slate-400">
                        {isGoblinLair ? 'Sürü Durumu' : 'Yönetim Politikası'}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span
                        className={`font-semibold ${
                          isGoblinLair ? goblinStatus.color : policyAccent
                        }`}
                      >
                        {isGoblinLair ? goblinStatus.label : policyInfo.label}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {isGoblinLair ? goblinStatus.summary : policyInfo.summary}
                    </p>
                  </div>

                  {(city.id === 'basakbuku' || city.id === 'sogutcay' || city.id === 'camliyuva') &&
                    (() => {
                      const rw = economyState.ruralWork[city.id as RuralWorkId];
                      if (!rw) return null;
                      const effPct = Math.round(rw.efficiency * 100);
                      const statusColor =
                        rw.status === 'sheltered_threat'
                          ? 'text-rose-300'
                          : rw.status === 'weather_slowed'
                            ? 'text-amber-300'
                            : rw.status === 'sheltered_night'
                              ? 'text-sky-300'
                              : 'text-emerald-300';
                      return (
                        <div className="pt-2.5 border-t border-white/5 space-y-1 text-xs">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-slate-400">{rw.activityLabel}</span>
                            <span className={`font-mono tabular-nums text-[11px] font-medium ${statusColor}`}>
                              %{effPct} verim
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 leading-snug">
                            {rw.statusLabel}
                          </p>
                        </div>
                      );
                    })()}
                </div>

                {/* 1b. Pazar, halkın nabzı, krizler ve handa konuşulan söylentiler */}
                {!isGoblinLair &&
                  (() => {
                    const food = getFoodPriceIndex(sim);
                    const unrest = Math.round(sim.unrest ?? 0);
                    const priceLabel =
                      food >= 2.1
                        ? 'Çok pahalı'
                        : food >= 1.45
                          ? 'Pahalı'
                          : food >= 1.15
                            ? 'Biraz pahalı'
                            : food <= 0.8
                              ? 'Ucuz'
                              : 'Olağan';
                    const priceColor =
                      food >= 1.45 ? 'text-rose-300' : food >= 1.15 ? 'text-amber-300' : 'text-emerald-300';
                    const moodLabel =
                      unrest >= 70
                        ? 'Ayaklanma eşiğinde'
                        : unrest >= 40
                          ? 'Öfkeli'
                          : unrest >= 20
                            ? 'Huzursuz'
                            : 'Sakin';
                    const moodColor =
                      unrest >= 40 ? 'text-rose-300' : unrest >= 20 ? 'text-amber-300' : 'text-emerald-300';
                    const crisisLabels: Record<string, string> = {
                      plague: 'Salgın',
                      fire: 'Yangın sonrası',
                      crime_wave: 'Hırsızlık dalgası',
                      riot: 'İsyan',
                      black_market: 'Karaborsa',
                    };
                    const crises = (sim.crises ?? []).map((c) => crisisLabels[c.kind] ?? c.kind);
                    const now = gameMinutesRef.current ?? 0;
                    const rumors = getSettlementRumors(economyState, city.id as SettlementId, now, 4);
                    return (
                      <div className="pt-4 border-t border-white/10 space-y-3">
                        <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                          Pazar ve Halkın Nabzı
                        </h2>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <div className="text-[11px] text-slate-400">Ekmek fiyatı</div>
                            <div className={`mt-0.5 font-semibold ${priceColor}`}>
                              {priceLabel}{' '}
                              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                ×{food.toFixed(2).replace('.', ',')}
                              </span>
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Halkın havası</div>
                            <div className={`mt-0.5 font-semibold ${moodColor}`}>
                              {moodLabel}{' '}
                              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                %{unrest}
                              </span>
                            </div>
                          </div>
                        </div>
                        {(crises.length > 0 || sim.festival) && (
                          <div className="flex flex-wrap gap-1.5">
                            {sim.festival && (
                              <span className="rounded-full bg-fuchsia-500/15 border border-fuchsia-400/30 px-2 py-0.5 text-[11px] text-fuchsia-200">
                                {sim.festival.name}
                              </span>
                            )}
                            {crises.map((c) => (
                              <span
                                key={c}
                                className="rounded-full bg-rose-500/15 border border-rose-400/30 px-2 py-0.5 text-[11px] text-rose-200"
                              >
                                {c}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="space-y-1.5">
                          <div className="text-[11px] text-slate-400">Handa konuşulanlar</div>
                          {rumors.length === 0 ? (
                            <p className="text-[11px] text-slate-500 italic">Bugünlerde kayda değer bir dedikodu yok.</p>
                          ) : (
                            <ul className="space-y-1.5">
                              {rumors.map((r) => (
                                <li key={r.id} className="text-xs leading-snug text-slate-200">
                                  “{r.text}”
                                  <span className="ml-1.5 text-[10px] text-slate-500">
                                    {r.reliability}
                                    {r.ageDays >= 1 ? ` · ${Math.floor(r.ageDays)} gün önce` : ' · bugün'}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                {/* 1c. Yerleşimi yöneten aile (sırlar ve gizli eğilimler gösterilmez) */}
                {!isGoblinLair &&
                  (() => {
                    const family = getLeaderFamily(city.id as SettlementId);
                    if (!family) return null;
                    return (
                      <div className="pt-4 border-t border-white/10 space-y-3">
                        <div>
                          <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                            Yönetici Aile · {family.name}
                          </h2>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {family.rule} · {family.seat}
                          </p>
                          <p className="mt-1 text-[11px] italic text-amber-200/80">“{family.motto}”</p>
                          <p className="mt-1 text-[11px] leading-snug text-slate-300">
                            <span className="text-slate-500">Amaçları: </span>
                            {family.familyGoal}
                          </p>
                          {(() => {
                            const rec = economyState.rulers?.[city.id as SettlementId];
                            const rep = getReputation(economyState, city.id as SettlementId);
                            const rl = reputationLabel(rep);
                            return (
                              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[11px]">
                                {rec && (
                                  <span className="text-slate-300">
                                    <span className="text-slate-500">Şu an yöneten: </span>
                                    {rec.address}
                                    {rec.how !== 'başlangıç' && (
                                      <span className="text-slate-500">
                                        {' '}
                                        ({rec.how}, {Math.floor((economyState.lastSimMinutes - rec.since) / (24 * 60))} gündür)
                                      </span>
                                    )}
                                  </span>
                                )}
                                <span>
                                  <span className="text-slate-500">Buradaki ünün: </span>
                                  <span className={rl.color}>{rl.label}</span>
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                        <details className="group">
                          <summary className="cursor-pointer text-[11px] text-slate-400 hover:text-slate-200">
                            Ailenin geçmişi
                          </summary>
                          <p className="mt-1.5 text-xs leading-snug text-slate-300">{family.history}</p>
                        </details>
                        <ul className="space-y-2">
                          {family.members.map((m) => (
                            <li key={m.id} className="flex gap-2.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-2">
                              <PortraitThumb person={portraitPerson(m.id, `${m.title} ${m.name}`, m.title, m.publicImage)} />
                              <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-100">
                                  {m.title} {m.name}
                                </span>
                                <span className="shrink-0 font-mono tabular-nums text-[10px] text-slate-500">
                                  {m.age} yaş
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500">{m.kin}</div>
                              <p className="mt-1 text-[11px] leading-snug text-slate-300">{m.publicImage}</p>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {m.traits.map((t) => (
                                  <span
                                    key={t}
                                    className="rounded-full border border-sky-400/25 bg-sky-500/10 px-1.5 py-px text-[10px] text-sky-200"
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })()}

                {/* 2. Warehouse Stocks (Single Food Pile for Goblin İni, 6-Category Warehouses for Settlements) */}
                {isGoblinLair ? (
                  (() => {
                    const foodStock = Math.round(sim.stocks.et);
                    const foodCap = sim.capacity.et;
                    const foodReserve = sim.reserveFloor.et;
                    const foodPct = Math.min(
                      100,
                      Math.max(0, Math.round((foodStock / foodCap) * 100))
                    );
                    const reservePct = Math.min(
                      98,
                      Math.max(2, Math.round((foodReserve / foodCap) * 100))
                    );
                    const netFood = sim.dailyNet.et;
                    const foodBarColor =
                      foodStock < foodReserve
                        ? 'rgba(251,113,133,0.85)'
                        : sim.foodOverflowActive
                          ? 'rgba(251,191,36,0.9)'
                          : 'rgba(52,211,153,0.8)';

                    return (
                      <div className="pt-4 border-t border-white/10 space-y-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                            Mağara Gıda Stoğu
                          </h2>
                          <span className="font-mono tabular-nums text-xs text-slate-200">
                            {foodStock} / {foodCap} birim
                          </span>
                        </div>

                        <svg
                          viewBox="0 0 100 4"
                          preserveAspectRatio="none"
                          className="w-full h-1.5 rounded-full overflow-hidden block"
                          aria-hidden="true"
                        >
                          <rect
                            width="100"
                            height="4"
                            fill="rgba(255,255,255,0.1)"
                          />
                          <rect width={foodPct} height="4" fill={foodBarColor} />
                          <rect
                            x={reservePct}
                            width="1.4"
                            height="4"
                            fill="rgba(255,255,255,0.5)"
                          />
                        </svg>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                          <span className="text-slate-400">
                            {calendar.seasonLabel} · çevre avcılığı ve tüketim
                          </span>
                          <span
                            className={
                              netFood > 0.05
                                ? 'text-emerald-300'
                                : netFood < -0.05
                                  ? 'text-rose-300'
                                  : 'text-slate-400'
                            }
                          >
                            {netFood > 0 ? `+${netFood}` : netFood}/gün
                          </span>
                        </div>

                        <p className="text-[11px] leading-relaxed text-slate-400">
                          Goblinler tuzu doğrudan topraktan çıkarır, yakacak odun
                          sıkıntısı çekmez; yalnızca çevredeki avcılık ve yağmayla
                          kıt kanaat gıda biriktirirler.
                        </p>

                        {economyState.goblinCamps.length > 0 && (
                          <div className="pt-3 mt-1 border-t border-white/10 space-y-2">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs font-semibold text-red-200">
                                Dış Goblin Kampları
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                {economyState.goblinCamps.length} geçici kamp
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {economyState.goblinCamps.map((camp) => (
                                <div
                                  key={camp.id}
                                  className="rounded-md bg-red-950/30 border border-red-400/20 px-2.5 py-2 text-[11px] space-y-0.5"
                                >
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span className="font-medium text-red-200 truncate">
                                      {camp.name} ({camp.col}, {camp.row})
                                    </span>
                                    <span className="font-mono tabular-nums text-slate-200 shrink-0">
                                      {camp.population} goblin
                                    </span>
                                  </div>
                                  <div className="text-slate-400 tabular-nums">
                                    {Math.round(camp.foodStock)}/{camp.foodCapacity} erzak ·{' '}
                                    {formatMoneyCompact(camp.lootCopper)} · {camp.captives} esir ·{' '}
                                    {camp.valuables} eşya
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <div className="pt-4 border-t border-white/10 space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                        Depo Stokları
                      </h2>
                      <span className="text-[11px] text-slate-400">
                        {calendar.seasonLabel} · günlük net akış
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                      {GOOD_LIST.map((g) => {
                        const stock = Math.round(sim.stocks[g.id]);
                        const cap = sim.capacity[g.id];
                        const reserve = sim.reserveFloor[g.id];
                        const pct = Math.min(
                          100,
                          Math.max(0, Math.round((stock / cap) * 100))
                        );
                        const reservePct = Math.min(
                          98,
                          Math.max(2, Math.round((reserve / cap) * 100))
                        );
                        const net = sim.dailyNet[g.id];
                        const barFill =
                          stock < reserve
                            ? 'rgba(251,113,133,0.85)'
                            : stock < reserve * 1.45
                              ? 'rgba(56,189,248,0.82)'
                              : 'rgba(251,191,36,0.82)';

                        return (
                          <div key={g.id} className="space-y-1">
                            <div className="flex items-baseline justify-between gap-1 text-xs">
                              <span className="text-slate-200 font-medium truncate">
                                {g.shortLabel}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-slate-300 shrink-0">
                                {stock}/{cap}
                              </span>
                            </div>
                            <svg
                              viewBox="0 0 100 4"
                              preserveAspectRatio="none"
                              className="w-full h-1.5 rounded-full overflow-hidden block"
                              aria-hidden="true"
                            >
                              <rect
                                width="100"
                                height="4"
                                fill="rgba(255,255,255,0.1)"
                              />
                              <rect width={pct} height="4" fill={barFill} />
                              <rect
                                x={reservePct}
                                width="1.4"
                                height="4"
                                fill="rgba(255,255,255,0.5)"
                              />
                            </svg>
                            <div className="flex items-center justify-between text-[10px] tabular-nums">
                              <span className="text-slate-500">{g.unit}</span>
                              <span
                                className={
                                  net > 0.05
                                    ? 'text-emerald-300/90'
                                    : net < -0.05
                                      ? 'text-rose-300/90'
                                      : 'text-slate-400'
                                }
                              >
                                {net > 0 ? `+${net}` : net}/gün
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {zoneSummary && (
                  <div className="pt-4 border-t border-white/10 space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                        Konum ve Çevre Profili
                      </h2>
                      <span className="text-[11px] font-mono tabular-nums text-amber-200">
                        {zoneSummary.areaKm2.toFixed(1)} km² · {zoneSummary.hexCount} mazgal
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-300 tabular-nums">
                      <span>
                        Rakım{' '}
                        <strong className="font-mono text-slate-100">
                          {zoneSummary.avgElevationM} m
                        </strong>
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span>
                        Verimlilik{' '}
                        <strong className="font-mono text-lime-300">
                          %{zoneSummary.avgFertility}
                        </strong>
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span>
                        Nem{' '}
                        <strong className="font-mono text-sky-300">
                          %{zoneSummary.avgMoisture}
                        </strong>
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span>
                        Tehlike{' '}
                        <strong
                          className={`font-mono ${
                            zoneSummary.avgDanger >= 60
                              ? 'text-rose-300'
                              : zoneSummary.avgDanger >= 30
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                          }`}
                        >
                          %{zoneSummary.avgDanger}
                        </strong>
                      </span>
                    </div>

                    {zoneSummary.influenceNotes.length > 0 && (
                      <p className="text-[11px] leading-relaxed text-slate-400">
                        {zoneSummary.influenceNotes.join(' · ')}
                      </p>
                    )}
                  </div>
                )}

                {/* 3. Live Trade Flow (In-Transit + Completed Dispatches) */}
                {city.id !== 'goblin-ini' && (
                  <div className="pt-4 border-t border-white/10 space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                        Canlı Ticaret Akışı
                      </h2>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {settlementTrades.active.length > 0
                          ? `${settlementTrades.active.length} sevkiyat yolda`
                          : `${settlementTrades.recent.length} tamamlanan`}
                      </span>
                    </div>

                    {roadStatuses.length > 0 && (
                      <div className="space-y-1 pb-1">
                        {roadStatuses.map((rs) => (
                          <div
                            key={rs.routeId}
                            className="flex items-baseline justify-between gap-2 text-[11px] tabular-nums"
                          >
                            <span className="text-slate-300 truncate">{rs.label}</span>
                            <span className="font-mono shrink-0 text-slate-400">
                              <span
                                className={
                                  rs.integrityPct >= 82
                                    ? 'text-emerald-300'
                                    : rs.integrityPct >= 66
                                      ? 'text-amber-300'
                                      : 'text-rose-300'
                                }
                              >
                                {rs.conditionLabel} (%{rs.integrityPct})
                              </span>
                              {rs.isDangerous ? ' · Tehlikeli' : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {dangerousRoutes.length > 0 && (
                      <div className="rounded bg-amber-950/35 border border-amber-400/25 px-2.5 py-1.5 text-[11px] text-amber-200 leading-snug">
                        <span className="font-semibold">Tehlikeli Yol: </span>
                        {dangerousRoutes.map((r) => r.label).join(', ')} — baskınlar nedeniyle kervanlar seyrekleşti ve eskort bekliyor.
                      </div>
                    )}

                    {settlementTrades.active.length > 0 && (
                      <div className="space-y-2.5">
                        {settlementTrades.active.map((sh) => {
                          const totalDur = Math.max(
                            1,
                            sh.arriveMinutes - sh.departMinutes
                          );
                          const nowMin = Math.max(
                            economyState.lastSimMinutes,
                            gameMinutesRef.current ?? economyState.lastSimMinutes
                          );
                          const remainingMin = Math.max(
                            0,
                            sh.arriveMinutes - nowMin
                          );
                          const progPct = Math.min(
                            100,
                            Math.max(
                              6,
                              Math.round(
                                ((nowMin - sh.departMinutes) / totalDur) * 100
                              )
                            )
                          );
                          const isIncoming = sh.to === city.id;
                          return (
                            <div
                              key={sh.id}
                              className="space-y-1 pb-2.5 border-b border-white/5 last:border-b-0 last:pb-0"
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
                                <span className="font-medium text-slate-100">
                                  {SETTLEMENT_NAMES[sh.from]} →{' '}
                                  {SETTLEMENT_NAMES[sh.to]}
                                </span>
                                <span
                                  className={`text-[11px] ${
                                    isIncoming ? 'text-emerald-300' : 'text-sky-300'
                                  }`}
                                >
                                  {isIncoming ? 'Gelen' : 'Giden'} · {sh.transportLabel}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
                                <span className="text-amber-200/90 tabular-nums">
                                  {formatCargoSummary(sh.cargo)}
                                </span>
                                <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                                  {formatDurationMinutes(remainingMin)} kaldı · yol{' '}
                                  {formatDurationMinutes(totalDur)}
                                </span>
                              </div>
                              {sh.reason && (
                                <div className="text-[11px] text-slate-400">
                                  {sh.reason}
                                </div>
                              )}
                              <svg
                                viewBox="0 0 100 3"
                                preserveAspectRatio="none"
                                className="w-full h-1 rounded-full overflow-hidden block mt-1"
                                aria-hidden="true"
                              >
                                <rect
                                  width="100"
                                  height="3"
                                  fill="rgba(255,255,255,0.1)"
                                />
                                <rect
                                  width={progPct}
                                  height="3"
                                  fill={
                                    isIncoming
                                      ? 'rgba(52,211,153,0.8)'
                                      : 'rgba(56,189,248,0.8)'
                                  }
                                />
                              </svg>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {settlementTrades.recent.length > 0 ? (
                      <div className="divide-y divide-white/5">
                        {settlementTrades.recent.map((tr) => {
                          const isIncoming = tr.to === city.id;
                          return (
                            <div
                              key={tr.id}
                              className="py-2 first:pt-0 last:pb-0 space-y-0.5"
                            >
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span
                                  className={`font-medium ${
                                    isIncoming ? 'text-emerald-200' : 'text-sky-200'
                                  }`}
                                >
                                  {SETTLEMENT_NAMES[tr.from]} →{' '}
                                  {SETTLEMENT_NAMES[tr.to]}
                                </span>
                                <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                                  {tr.timestampLabel}
                                </span>
                              </div>
                              <div className="text-xs text-slate-200 tabular-nums">
                                {formatCargoSummary(tr.cargo)}
                              </div>
                              {tr.reason && (
                                <div className="text-[11px] text-slate-400">
                                  {tr.reason}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      settlementTrades.active.length === 0 && (
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Zaman başlatıldığında bu yerleşimin canlı sevkiyatları ve
                          teslimat kayıtları burada akacaktır.
                        </p>
                      )
                    )}
                  </div>
                )}
              </>
            );
          })()}

          {selectedId === 'overview' && city.economy && (() => {
            const eco = city.economy;
            const activePeriod =
              season === 'warm' ? eco.warmSeason : eco.winterSeason;
            return (
              <>
                <div className="pt-4 border-t border-white/10 space-y-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                      Hizmetler ve Görev Düzeni
                    </h2>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-slate-100">
                          {eco.services.innAndGuild.title}
                        </span>
                        <span aria-hidden="true" className="text-slate-500">
                          ·
                        </span>
                        <span
                          className={
                            eco.services.innAndGuild.hasInn
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                          }
                        >
                          {eco.services.innAndGuild.scale}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {eco.services.innAndGuild.detail}
                      </p>
                      {city.id === 'altinova' && (
                        <button
                          type="button"
                          onClick={() => setSelectedId('tavern')}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 px-2.5 py-1 text-[11px] font-medium text-amber-200 transition-colors cursor-pointer"
                        >
                          <span>Lonca Panosu &amp; 4 Maceracı Partisini Aç</span>
                          <span className="font-mono tabular-nums text-amber-300">
                            ({economyState.guild.quests.filter((q) => q.status === 'open' || q.status === 'active').length})
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-white/5">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-slate-100">
                          {eco.services.blacksmith.title}
                        </span>
                        <span aria-hidden="true" className="text-slate-500">
                          ·
                        </span>
                        <span
                          className={
                            eco.services.blacksmith.hasBlacksmith
                              ? 'text-amber-300'
                              : 'text-slate-400'
                          }
                        >
                          {eco.services.blacksmith.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">
                        {eco.services.blacksmith.detail}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-white/10 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                      Mevsimsel Ekonomi
                    </h2>
                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0d1116] border border-white/10">
                      <button
                        type="button"
                        onClick={() => setSeason('warm')}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          season === 'warm'
                            ? 'bg-amber-400/20 text-amber-200 border border-amber-400/35'
                            : 'text-slate-400 hover:text-slate-100 border border-transparent'
                        }`}
                      >
                        <Sun className="w-3 h-3" />
                        <span>Sıcak Aylar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSeason('winter')}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          season === 'winter'
                            ? 'bg-sky-400/20 text-sky-200 border border-sky-400/35'
                            : 'text-slate-400 hover:text-slate-100 border border-transparent'
                        }`}
                      >
                        <Snowflake className="w-3 h-3" />
                        <span>Kış</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-300">
                    {activePeriod.summary}
                  </p>

                  <div className="space-y-3">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
                        {season === 'warm' ? 'Sıcak Aylar Üretimi' : 'Kış Üretimi ve Değişim'}
                      </div>
                      <ul className="space-y-1.5 text-xs leading-relaxed text-slate-200">
                        {activePeriod.produces.map((item, idx) => (
                          <li key={idx} className="flex gap-2">
                            <span className="text-amber-400/80 shrink-0">—</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-2 border-t border-white/5">
                      <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
                        {season === 'warm' ? 'Temel İhtiyaçlar' : 'Kış İhtiyaçları'}
                      </div>
                      <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
                        {activePeriod.needs.map((item, idx) => (
                          <li key={idx} className="flex gap-2">
                            <span className="text-sky-400/80 shrink-0">—</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-white/10 space-y-3">
                  <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                    Ticaret Bağlantıları
                  </h2>
                  <div className="divide-y divide-white/5">
                    {eco.tradeRoutes.map((tr) => (
                      <div key={tr.partner} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
                          <span className="font-semibold text-slate-100">
                            {tr.partner}
                          </span>
                          <span aria-hidden="true" className="text-slate-500">
                            ·
                          </span>
                          <span className="text-slate-400">{tr.route}</span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-300">
                          <span className="text-amber-300/90 font-medium">Gönderir: </span>
                          {tr.exports}
                        </p>
                        <p className="text-xs leading-relaxed text-slate-300">
                          <span className="text-sky-300/90 font-medium">Alır: </span>
                          {tr.imports}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            );
          })()}

          {city.id === 'altinova' && selectedId === 'tavern' && (
            <div className="pt-4 border-t border-white/10 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xs font-semibold text-amber-200 tracking-wide">
                  Canlı Lonca İlanları ve Maceracı Partileri
                </h2>
                <span className="font-mono tabular-nums text-[10px] text-slate-400">
                  {partyRankSummary(economyState.guild)} Sınıfı
                </span>
              </div>
              <GuildBoardContent
                guild={economyState.guild}
                currentMinutes={economyState.lastSimMinutes}
                economyVersion={economyVersion}
                playerView={!kn.godMode}
              />
            </div>
          )}

          <div className="pt-4 border-t border-white/10">
            <h2 className="text-xs font-semibold text-slate-200 tracking-wide mb-2.5">
              Bölge Notları
            </h2>
            <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
              {activeLandmark.details.map((line, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="text-amber-400/80 shrink-0">—</span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Halkın bildiği gerilimler (sırlar gösterilmez) */}
          {selectedId === 'overview' &&
            city.id !== 'goblin-ini' &&
            (() => {
              const tensions = getPublicTensions(economyState, city.id as SettlementId);
              if (tensions.length === 0) return null;
              const tone: Record<string, string> = {
                yönetim: 'border-amber-400/25 bg-amber-500/[0.05] text-amber-100',
                husumet: 'border-rose-500/25 bg-rose-950/20 text-rose-100',
                olay: 'border-white/10 bg-white/[0.03] text-slate-200',
                göç: 'border-sky-400/25 bg-sky-500/[0.05] text-sky-100',
              };
              return (
                <div className="pt-4 border-t border-white/10 space-y-2">
                  <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                    Gerilimler <span className="font-normal text-[10px] text-slate-500">· herkesin konuştukları</span>
                  </h2>
                  <ul className="space-y-1.5">
                    {tensions.map((t, i) => (
                      <li key={i} className={`rounded-md border px-2.5 py-1.5 text-[11px] leading-snug ${tone[t.kind]}`}>
                        {t.text}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}

          {/* Kişilerin dertlerinden doğan iş teklifleri */}
          {(() => {
            const sid = city.id as SettlementId;
            const isOverview = selectedId === 'overview';
            const quests = getOpenQuests(economyState, sid, isOverview ? undefined : selectedId);
            if (quests.length === 0) return null;
            const nowMin = economyState.lastSimMinutes;
            return (
              <div className="pt-4 border-t border-white/10 space-y-2.5">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                  İş Teklifleri <span className="font-mono text-[10px] text-slate-500">{quests.length}</span>
                </h2>
                <ul className="space-y-2">
                  {quests.map((q) => {
                    const locked = effectiveTrust(economyState, q.giverId, sid) < q.minTrust;
                    const daysLeft = Math.max(0, Math.ceil((q.expiresAt - nowMin) / (24 * 60)));
                    const place = city.landmarks.find((l) => l.id === q.landmarkId)?.shortLabel ?? '';
                    return (
                      <li
                        key={q.id}
                        className={`rounded-md border px-2.5 py-2 ${
                          q.dark ? 'border-rose-500/25 bg-rose-950/20' : 'border-amber-400/20 bg-amber-500/[0.04]'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100">
                            {locked ? 'Söylenmemiş bir iş' : q.title}
                          </span>
                          <span className="shrink-0 font-mono tabular-nums text-[10px] text-slate-400">
                            {daysLeft} gün
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                          <span className="text-slate-400">{q.giverName}</span>
                          {isOverview && place && <span className="text-slate-500">· {place}</span>}
                          <span
                            className={`rounded-full px-1.5 py-px ${
                              q.dark ? 'bg-rose-500/15 text-rose-200' : 'bg-white/5 text-slate-300'
                            }`}
                          >
                            {QUEST_KIND_LABEL[q.kind]}
                          </span>
                          <span className="rounded-full bg-white/5 px-1.5 py-px text-slate-400">
                            {q.where === 'pano' ? 'Lonca panosu' : 'Yüz yüze'}
                          </span>
                        </div>
                        {!isOverview && (
                          <p className="mt-1 text-[11px] leading-snug text-slate-300">
                            {locked
                              ? `${q.giverName} bir şey söylemek istiyor gibi ama sana henüz yeterince güvenmiyor.`
                              : q.text}
                          </p>
                        )}
                        {!locked && (
                          <div className="mt-1 text-[10px] text-amber-200">
                            Ödül: {questRewardCopper(q) > 0 ? formatMoneyCompact(questRewardCopper(q)) : 'para yok'}
                            {q.rewardNote ? ` · ${q.rewardNote}` : ''}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })()}

          {/* Altın Başak Hanı: şu an handa olan maceracılar */}
          {city.id === 'altinova' && selectedId === 'tavern' && (() => {
            const now = economyState.lastSimMinutes;
            const home = economyState.guild.parties.filter(
              (p) => (p.status === 'idle' || p.status === 'recovering') && (p.members?.length ?? 0) > 0
            );
            const free = economyState.guild.freeAgents ?? [];
            if (home.length === 0 && free.length === 0) return null;
            return (
              <div className="pt-4 border-t border-white/10 space-y-2.5">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">Handaki Maceracılar</h2>
                {home.map((p) => (
                  <div key={p.id} className="rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-2 space-y-2">
                    <div className="flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-amber-200">{p.name}</span>
                      <span className="text-[10px] text-slate-400">
                        {p.rank} Sınıfı · {p.status === 'recovering' ? 'yaralarını sarıyor' : 'masada ilan bekliyor'}
                      </span>
                    </div>
                    {p.members!.map((m) => (
                      <PartyMemberRow key={m.id} party={p} m={m} now={now} dense />
                    ))}
                  </div>
                ))}
                {free.length > 0 && (
                  <p className="text-[11px] leading-snug text-slate-400">
                    <span className="text-slate-300">Partisiz, iş arayan: </span>
                    {free.map((m) => `${m.name} (${m.role})`).join(', ')}
                  </p>
                )}
              </div>
            );
          })()}

          {/* Ana kişilerin çocukları ve büyüyüp yetişkin olan yeni kuşak */}
          {(() => {
            const sid = city.id as SettlementId;
            const isOverview = selectedId === 'overview';
            const now = economyState.lastSimMinutes;
            const kids = getNotablesAt(economyState, sid, isOverview ? undefined : selectedId);
            if (kids.length === 0) return null;
            return (
              <div className="pt-4 border-t border-white/10 space-y-2.5">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">Yeni Kuşak</h2>
                <ul className="space-y-2">
                  {kids.map((n) => {
                    const cal = getGameCalendar(n.bornAt);
                    const parents = n.parents.map((p) => `${p.rel === 'annesi' ? 'Annesi' : 'Babası'} ${p.name}`).join(', ');
                    const dead = !!economyState.npcFlags?.[n.id]?.inactive;
                    const pp = portraitPerson(
                      n.id,
                      n.name,
                      n.stage === 'çocuk' ? 'Çocuk' : n.occupation,
                      [n.publicImage, parents].filter(Boolean).join(' · ')
                    );
                    return (
                      <li key={n.id} className="flex gap-2.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-2">
                        <PortraitThumb person={{ ...pp, race: n.race, inactive: pp.inactive || dead }} />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className={`text-xs font-semibold ${kn.knows(n.id) ? 'text-slate-100' : 'italic text-slate-400'}`}>{nm(n.id, n.name)}</span>
                            <span className="shrink-0 text-[10px] text-slate-500">
                              {notableAge(n, now)} yaş · {n.stage}
                            </span>
                          </div>
                          <div className="text-[10px] text-amber-200/70">
                            {n.stage === 'çocuk' ? 'Çocuk' : n.occupation}
                            {n.fate ? ` · ${n.fate}` : ''}
                          </div>
                          <div className="text-[10px] text-slate-400">{parents}</div>
                          <div className="text-[10px] text-slate-500">
                            Doğum: {START_YEAR_YS + cal.year} Y.S. {cal.day}. Gün · {n.traits.join(', ')}
                          </div>
                          {n.goal && kn.knows(n.id) && <div className="text-[10px] text-slate-400">Hedefi: {n.goal}</div>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })()}

          {/* Bu mekânda karşılaşılabilecek kişiler (sırlar gösterilmez) */}
          {(() => {
            const sid = city.id as SettlementId;
            const isOverview = selectedId === 'overview';
            const people = getResidentsAt(sid, isOverview ? undefined : selectedId).filter((r) =>
              hasArrived(economyState, r.id)
            );
            const family = getLeaderFamily(sid);
            const familyHere = !isOverview && family && family.seat === activeLandmark.name;
            const visitors = isOverview ? getVisitors(economyState, sid) : [];
            if (people.length === 0 && !familyHere && visitors.length === 0) return null;
            const placeLabel = (id: string) => city.landmarks.find((l) => l.id === id)?.shortLabel ?? '';
            return (
              <div className="pt-4 border-t border-white/10 space-y-2.5">
                <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                  {isOverview ? 'Tanınan Yüzler' : 'Burada Karşılaşabileceklerin'}
                </h2>
                {familyHere && family && (
                  <p className="text-[11px] leading-snug text-slate-400">
                    {family.name}:{' '}
                    {family.members
                      .filter((m) => m.role !== 'rakip')
                      .map((m) => {
                        const flag = economyState.npcFlags?.[m.id];
                        return `${m.title} ${m.name.split(' ')[0]}${flag ? ` (${flag.text.toLocaleLowerCase('tr-TR')})` : ''}`;
                      })
                      .join(', ')}
                  </p>
                )}
                {visitors.length > 0 && (
                  <div className="rounded-md border border-sky-400/20 bg-sky-500/[0.05] px-2.5 py-2 text-[11px] leading-snug text-sky-100">
                    <span className="text-slate-400">Şehirde misafir: </span>
                    {visitors
                      .map(
                        (v) =>
                          `${kn.knows(v.profile.id) ? v.profile.short : 'bir yabancı'} (${getSettlementName(v.profile.settlementId)}, ${v.daysLeft} gün daha)`
                      )
                      .join(', ')}
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {visitors.map((v) => (
                        <PortraitThumb
                          key={v.profile.id}
                          person={portraitPerson(v.profile.id, v.profile.name, getSettlementName(v.profile.settlementId))}
                        />
                      ))}
                    </div>
                  </div>
                )}
                <ul className="space-y-2">
                  {people.map((r) => (
                    <li key={r.id} className="flex gap-2.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-2">
                      <PortraitThumb person={portraitPerson(r.id, r.name, r.occupation, r.publicImage)} />
                      <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={`text-xs font-semibold ${kn.knows(r.id) ? 'text-slate-100' : 'italic text-slate-400'}`}>{nm(r.id, r.name)}</span>
                        <span className="shrink-0 text-[10px] text-slate-500">
                          {isOverview ? placeLabel(r.landmarkId) : `${r.age} yaş`}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[10px] text-amber-200/70">{r.occupation}</span>
                        {(() => {
                          const ns = economyState.npcs?.[r.id];
                          if (!ns) return null;
                          const flag = economyState.npcFlags?.[r.id];
                          if (flag) return <span className="shrink-0 text-[10px] text-rose-300">{flag.text}</span>;
                          const trip = getTrip(economyState, r.id);
                          if (trip)
                            return (
                              <span className="shrink-0 text-[10px] text-sky-300">
                                Yolda · {getSettlementName(trip.to)}
                              </span>
                            );
                          const m = moodLabel(ns.mood);
                          return <span className={`shrink-0 text-[10px] ${m.color}`}>{m.label}</span>;
                        })()}
                      </div>
                      {!isOverview && !kn.knows(r.id) && (
                        <p className="mt-1 text-[11px] leading-snug text-slate-500 italic">
                          Henüz tanışmadınız. Kim olduğunu, yakınlarını ve derdini ancak tanışınca öğrenebilirsin.
                        </p>
                      )}
                      {!isOverview && kn.knows(r.id) && (
                        <>
                          <div className="mt-0.5 text-[10px] text-slate-500">{r.kin}</div>
                          <p className="mt-1 text-[11px] leading-snug text-slate-300">{r.publicImage}</p>
                          {(() => {
                            const ns = economyState.npcs?.[r.id];
                            if (!ns) return null;
                            const kin = ns.kin.filter((k) => k.rel !== 'çırağı' || k.alive);
                            const life = ns.memory.filter((m) => m.public && (m.importance ?? 1) >= 2).slice(0, 3);
                            const nowMin = economyState.lastSimMinutes;
                            const others = getNpcProfiles().filter(
                              (o) => o.settlementId === r.settlementId && o.id !== r.id && !isSecretRel(economyState, r.id, o.id)
                            );
                            const friends = others.filter((o) => getRel(economyState, r.id, o.id) >= 45).map((o) => o.short);
                            const foes = others.filter((o) => getRel(economyState, r.id, o.id) <= -30).map((o) => o.short);
                            return (
                              <div className="mt-1.5 space-y-1 text-[10px] leading-snug">
                                {kin.length > 0 && (
                                  <div className="text-slate-400">
                                    <span className="text-slate-500">Yakınları: </span>
                                    {kin.map((k, i) => (
                                      <span key={k.rel + k.name} className={k.alive ? '' : 'text-slate-600 line-through'}>
                                        {i > 0 ? ', ' : ''}
                                        {k.rel} {k.name}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {friends.length > 0 && (
                                  <div className="text-emerald-300/80">
                                    <span className="text-slate-500">Yakın dostları: </span>
                                    {friends.join(', ')}
                                  </div>
                                )}
                                {foes.length > 0 && (
                                  <div className="text-rose-300/80">
                                    <span className="text-slate-500">Arası bozuk: </span>
                                    {foes.join(', ')}
                                  </div>
                                )}
                                {life.length > 0 && (
                                  <ul className="text-slate-400">
                                    {life.map((m, i) => (
                                      <li key={i}>
                                        <span className="text-slate-600">
                                          {Math.max(0, Math.floor((nowMin - m.at) / (24 * 60)))} gün önce ·{' '}
                                        </span>
                                        {m.text}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            );
                          })()}
                          {r.offers && r.offers.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {r.offers.map((o) => (
                                <span
                                  key={o}
                                  className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-px text-[10px] text-emerald-200"
                                >
                                  {o}
                                </span>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })()}
        </div>
      </aside>
      )}
    </div>
  );
}
