/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Castle,
  Check,
  Compass,
  Copy,
  Flame,
  Hexagon,
  PanelRightClose,
  Minus,
  Paintbrush,
  PawPrint,
  Plus,
  RotateCcw,
  LocateFixed,
  Settings,
  SquareDashedMousePointer,
  Swords,
  Trash2,
  Trees,
  Volume2,
  VolumeX,
  Waves,
  Wheat,
  X,
} from 'lucide-react';
import { drawAnimatedCaravans } from './caravanAnimation';
import { drawAnimatedSeabirds } from './seabirdAnimation';
import { WaterField, buildWaterField, drawAnimatedWater } from './waterAnimation';
import { CityDetailView } from './CityDetailView';
import {
  BASE_MINUTES_PER_REAL_SEC,
  GameSpeed,
  INITIAL_GAME_MINUTES,
  getDayNightLighting,
  getGameCalendar,
} from './gameTime';
import { drawWorldDayNightAtmosphere } from './nightLighting';
import {
  CloudShadowField,
  createCloudShadowField,
  drawCloudShadows,
  stepCloudShadowField,
} from './cloudShadows';
import { TimeHud } from './TimeHud';
import { WorldEventsPanel } from './WorldEventsPanel';
import { HexInspectorPanel } from './HexInspectorPanel';
import {
  HexClusterSummary,
  WorldHexEnvironment,
  applyLivingWorldToCell,
  buildWorldHexEnvironment,
  evaluateHexCluster,
} from './hexEnvironment';
import {
  drawGoblinCampFloatingLabel,
  drawGoblinCampThreatRings,
  drawGoblinCampsDaylight,
  drawGoblinCampsNightGlow,
  findHoveredGoblinCamp,
} from './goblinCampRender';
import {
  drawAdventurerParties,
  findHoveredParty,
} from './guildRender';
import { WorldGuildDrawer } from './GuildPanel';
import { resolveLesson, resolveRead } from './narrator/learning';
import { resolveCraft, resolveHunt } from './narrator/crafting';
import { stepProgress, applyAbility } from './narrator/progressStep';
import type { Race as StoryRace } from './settlements/types';
import { getLastLocalAt, setLastLocalAt } from './narrator/approach';
import { polishStoryLines, storyAiEnabled, storyAwaits, storyIgnored, storyNeedsPolish, STORY_POLISH_SCHEMA, storyReact, talkStoryPerson } from './narrator/storyDirector';
import { chat as ollamaChat, loadModelName } from './narrator/ollama';
import { resolveSagaAction } from './narrator/questEngine';
import { bountyIn, getFaction, payBounty, prog, type FactionId } from './narrator/skills';
import { setPlayerProbe } from './strangers';
import { setPlayerNameProbe } from './playerName';
import { resolveSecretAction } from './narrator/secrets';
import { isStealth, setStealth } from './narrator/trails';
import { MovementPanel } from './narrator/MovementPanel';
import {
  landmarkToAmbientScene,
  resolveFootstepSurface,
  soundEngine,
  wildernessToAmbientScene,
} from './soundEngine';
import { PartyHoverCard } from './PartyMembersView';
import { drawRuralWorkers } from './livingAtmosphereRender';
import { drawSettlementSignals, drawTravelers, drawWildfire, drawWildlifeAnimals } from './mapFx';
import { createFxMemory, drawFog, drawLightning, drawPrecipitation, drawSeasonGrade, updateFxMemory } from './weatherFx';
import {
  SettlementId,
  WEATHER_META,
  WorldEconomyState,
  createInitialWorldEconomy,
  stepWorldEconomy,
} from './economySimulation';
import type { LandmarkId } from './worldData';
import {
  MergedMapZone,
  buildFeatheredPatchCanvas,
  drawMapPatch,
  drawZoneFloatingLabel,
  getMergedCityZone,
  getMergedRegionZone,
  isPointInsideMergedZone,
  traceMergedBoundary,
} from './cityPatch';
import {
  GRID_COLS,
  GRID_ROWS,
  HEX_RADIUS,
  MAP_HEIGHT,
  MAP_WIDTH,
  getHexVertices,
  getHexesInRect,
  hexKey,
  KM_PER_PX,
  hexToCenter,
  parseHexKey,
  pixelToHex,
  sortHexKeys,
} from './mapGrid';
import { NAMED_REGIONS, WALLED_CITIES } from './worldData';
import {
  PlayerKnowledge,
  SIGHT_PX,
  applyRegionMap,
  createPlayerKnowledge,
  getZoneCenter,
  isHexKnown,
  isInSight,
  isZoneKnown,
  meetPerson,
  movePlayerTo,
  stepPlayerKnowledge,
} from './playerKnowledge';
import { buildFogCanvas, clipToSight, drawFogOfWar, drawPlayerAvatar, drawSightVignette } from './fogOfWar';
import { KnowledgeContext, type KnowledgeView, loadGodMode, saveGodMode } from './KnowledgeContext';
import { NarratorPanel } from './narrator/NarratorPanel';
import { createStartingCharacter } from './narrator/character';
import { buildPlayerBrief, directionLabel, sceneMarkNow } from './narrator/worldBrief';
import { admitAtGate, goToPlace, matchPlace, shiftTrust, talkTo } from './narrator/town';
import { resolveBuy, resolveSell, resolveWork } from './narrator/trade';
import { getBootSave, SAVE_VERSION, snapshotPrefs, writeSave, type SaveData, type SaveSlot } from './narrator/save';
import { StartScreen } from './narrator/StartScreen';
import { companionTargetHere, findPersonHere, getPlace, getPlaceState, setPlaceState } from './narrator/town';
import { addMemory, getMemoryStore, setMemoryStore } from './narrator/personalMemory';
import { PartyPanel } from './narrator/PartyPanel';
import { SkillsPanel } from './narrator/SkillsPanel';
import { LimitsPanel } from './LimitsPanel';
import { isAdultMode, secretIslandClick, setAdultMode, useAdultMode } from './narrator/adultMode';
import {
  approach,
  respondOffer,
  buyCaptive,
  candidatesHere,
  chatMember,
  findCompanion,
  getParty,
  invite,
  members as partyMembers,
  reactToDeeds,
  setParty,
  stepParty,
  takePendingEncounter,
  getPendingEncounter,
  setPendingEncounter,
  talkCandidate,
  talkMember,
  type PartyWorld,
  type Companion,
  takeStoryDice,
  nightNow,
} from './narrator/party';
import { ScenePortraits } from './ScenePortraits';
import { buyHouse, isHouseWant, resolveDrop, resolveStore, restsWell, stepStorage } from './narrator/property';
import { resolveDestination, settlementCenter, type Destination } from './narrator/travel';
import { isTalk, plainWalk, quickIntent } from './narrator/intent';
import { fixWay, introduces, maskName, wayText, type Way } from './narrator/facts';
import { peoplePresent } from './narrator/narrationGuard';
import { itemByName } from './narrator/items';
import { nearestSettlement } from './narrator/playerWorld';
import { portraitRace, setSceneSpeaker } from './sceneFocus';
import { getNpcProfile, getNpcProfiles } from './npcLife';
import { onSessionChange } from './narrator/session';
import { narratorSession } from './narrator/session';
import {
  advanceWalk,
  clearEncounter,
  forceEncounter,
  getEncounter,
  parseDirection,
  resolveCombatAction,
  finishCombatOut,
  resolveDrink,
  waterInEarshot,
  resolveEat,
  resolveSearch,
  sneakRescue,
  startCampRaid,
  getSpotFinds,
  getLastPatrolStop,
  setLastPatrolStop,
  setSpotFinds,
  startWalk,
  startRouteWalk,
  spotNear,
  walkPxPerMin,
  walkSummary,
  type ActionCtx,
  type ActiveAction,
  type NarratorAction,
} from './narrator/actions';
import { crossingNote, restedNote, stepNeeds, type Activity } from './narrator/needs';
import {
  applyDeedsToWorld,
  plausibleDeeds,
  bodyMods,
  resolveCaptiveAction,
  resolveUseItem,
  stepCaptivity,
  stepHealth,
  syncPartyResidents,
} from './narrator/playerWorld';
import { dealAction, dealNow, dealSpoke } from './narrator/dealings';
import { resolveQuestAction, stepPlayerQuests } from './narrator/quests';
import { atGuild, resolveGuildAction, stepGuildPlayer } from './narrator/guildPlayer';
import { findItem, ITEMS } from './narrator/items';
import { gainXp } from './narrator/character';
import { boundByNeed, playerNeeds } from './leverage';
import { leverageIntent, resolveLeverage, stepPlayerLeverage } from './narrator/plight';
import { getLastTalk, peopleHere, setLastTalk } from './narrator/town';
import { syncNotableProfiles } from './npcLife';
import type { ActionOutcome } from './narrator/NarratorPanel';
import { beastEncounter, goblinEncounter, patrolProfile } from './narrator/combat';
import { answerPlayer, applyImpressions, escortInstead, getMinds, giveInToDemand, initiativeFor, cleanNarration, listenersFor, nightWorld, notesTold, openSceneNote, parleyHandled, sceneOptions, sexualBlock, sceneSays, setAct, setMinds, takeMindDice, takeParleyMinutes, updateMinds } from './narrator/npcMind';
import { custodyAsk, custodyGuard, custodyHeard, custodyReady, takeCustodyNews } from './narrator/custody';
import { blockedNote, escapedSentences, fitOptions, type OptionCtx } from './narrator/options';
import { readScene } from './narrator/scene';
import { applyOpening, atShelter, openingIntent, openingMove, openingLeads, openingOptions, openingPlaces, openingSays, partWays } from './narrator/openingQuest';
if (import.meta.env.DEV) {
  // Geliştirici konsolundan karşılaşma denemek için
  Object.assign(window, { __masaDev: { forceEncounter, getEncounter, goblinEncounter, beastEncounter, narratorSession, getParty, setSceneSpeaker } });
  // teleport: App içinde eklenir (bilgi katmanına erişmek için)
}

/** Oyuncu modunda eylemle geçen süre ekranda bu hızla akar (oyun dakikası / gerçek saniye). */
const ACTION_TIME_RATE = 120;

/** Kapılı yerleşimde sorgudan geçmeden yapılamayan hizmetler */
const GATED_ACTIONS = new Set(['al', 'sat', 'calis', 'gorev', 'lonca', 'ogren', 'depo', 'uret', 'sir']);

function fmtDuration(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  return h > 0 ? `${h} sa ${m % 60} dk` : `${m} dk`;
}

const MAP_IMAGE_URL =
  '/assets/aistudio/world_map_north_sea_v3.jpg';

type SelectTool = 'brush' | 'box';

interface BoxDragState {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  mode: 'add' | 'remove';
}

function drawHexPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius = HEX_RADIUS
) {
  const verts = getHexVertices(cx, cy, radius);
  ctx.beginPath();
  ctx.moveTo(verts[0][0], verts[0][1]);
  for (let i = 1; i < 6; i++) {
    ctx.lineTo(verts[i][0], verts[i][1]);
  }
  ctx.closePath();
}

export default function App() {
  const bootSave = getBootSave();
  const [gridVisible, setGridVisible] = useState(false);
  const [atmosphereVisible, setAtmosphereVisible] = useState(true);
  const [tool, setTool] = useState<SelectTool>('brush');
  const [selectedHexes, setSelectedHexes] = useState<Set<string>>(() => new Set());
  const [selectedZoneIds, setSelectedZoneIds] = useState<Set<string>>(() => new Set());
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [hoveredZoneId, setHoveredZoneId] = useState<string | null>(null);
  const [hoveredCampId, setHoveredCampId] = useState<number | null>(null);
  const [hoveredPartyId, setHoveredPartyId] = useState<string | null>(null);
  const [partyHoverPos, setPartyHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [guildDrawerOpen, setGuildDrawerOpen] = useState(false);
  const [activeCityId, setActiveCityId] = useState<string | null>(null);
  const [initialLandmarkId, setInitialLandmarkId] = useState<LandmarkId>('overview');
  const [copied, setCopied] = useState(false);
  const [gameSpeed, setGameSpeed] = useState<GameSpeed>(0);
  const [displayedMinutes, setDisplayedMinutes] = useState<number>(
    () => bootSave?.minutes ?? INITIAL_GAME_MINUTES
  );
  const [economyVersion, setEconomyVersion] = useState<number>(0);

  const gameMinutesRef = useRef<number>(bootSave?.minutes ?? INITIAL_GAME_MINUTES);
  const gameSpeedRef = useRef<GameSpeed>(0);
  const economyRef = useRef<WorldEconomyState>(null as unknown as WorldEconomyState);
  if (!economyRef.current) {
    economyRef.current = bootSave?.economy ?? createInitialWorldEconomy();
    // Kayıttan yüklenince simülasyonda yetişkin olmuş gençler kişi listesine hemen katılsın
    if (bootSave) syncNotableProfiles(economyRef.current);
  }
  const fxMemRef = useRef(createFxMemory());
  if (import.meta.env.DEV) Object.assign(window, { __masa: economyRef, __masaTime: gameMinutesRef });
  const waterAnimSecRef = useRef<number>(0);
  const trafficAnimSecRef = useRef<number>(0);
  const flickerSecRef = useRef<number>(0);
  const cloudFieldRef = useRef<CloudShadowField>(
    createCloudShadowField(MAP_WIDTH, MAP_HEIGHT)
  );

  const calendar = useMemo(
    () => getGameCalendar(displayedMinutes),
    [displayedMinutes]
  );

  useEffect(() => {
    gameSpeedRef.current = gameSpeed;
  }, [gameSpeed]);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [mapImage, setMapImage] = useState<HTMLImageElement | null>(null);
  const [patchCanvases, setPatchCanvases] = useState<
    Record<string, HTMLCanvasElement>
  >({});

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderQualityRef = useRef<RenderQuality>('dengeli');
  const baseGridCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waterFieldRef = useRef<WaterField | null>(null);

  const dragModeRef = useRef<'add' | 'remove' | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const boxDragRef = useRef<BoxDragState | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  } | null>(null);

  const [boxPreview, setBoxPreview] = useState<BoxDragState | null>(null);

  // --- Oyuncu bilgisi: varsayılan olarak yalnızca oyuncunun bildikleri görünür ---
  const [godMode, setGodMode] = useState<boolean>(() => loadGodMode());
  const godModeRef = useRef(godMode);
  useEffect(() => {
    godModeRef.current = godMode;
    saveGodMode(godMode);
    // Oyuncu modunda zaman kendiliğinden akmaz
    if (!godMode) setGameSpeed(0);
    else {
      advanceBudgetRef.current = 0;
      activeActionRef.current = null;
    }
  }, [godMode]);
  /** Oyuncunun bu turda yazdığı */
  const saidRef = useRef('');
  const characterRef = useRef<ReturnType<typeof createStartingCharacter>>(null as unknown as ReturnType<typeof createStartingCharacter>);
  if (!characterRef.current) characterRef.current = bootSave?.character ?? createStartingCharacter();
  // Kayıttan açılışta anlatıcı geçmişi, karşılaşma ve şehirdeki yer bir kez geri kurulur
  useState(() => {
    if (bootSave) {
      narratorSession.restore(bootSave.session);
      forceEncounter(bootSave.encounter);
      setPlaceState(bootSave.place);
      setSpotFinds(bootSave.spotFinds);
      setLastTalk(bootSave.lastTalk);
      setPendingEncounter(bootSave.misc?.pendingEncounter);
      setLastPatrolStop(bootSave.misc?.lastPatrolStop);
      setLastLocalAt(bootSave.misc?.lastLocalAt);
    }
    setParty(bootSave?.party ?? null);
    setMemoryStore(bootSave?.memories ?? null);
    setMinds(bootSave?.minds ?? null);
    setAdultMode(!!bootSave?.adult);
    return true;
  });
  /** Açılış ekranı geçildi mi (oyuncu modunda karakter oluşturma ya da "Devam et") */
  const [gameReady, setGameReady] = useState(false);
  /** Oyuncu modunda henüz akıtılmamış oyun dakikası (anlatıcının söylediği süre ya da yürüyüş) */
  const advanceBudgetRef = useRef(0);
  /** Saat başı işler için son işlenen oyun saati */
  const lastHourRef = useRef(-1);
  /** Motorun yürüttüğü süreli eylem (yürüyüş, dinlenme, uyku) */
  const activeActionRef = useRef<ActiveAction | null>(bootSave?.action ?? null);
  const [timeRunning, setTimeRunning] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsOpenRef = useRef(false);
  settingsOpenRef.current = settingsOpen;
  const guildDrawerOpenRef = useRef(false);
  guildDrawerOpenRef.current = guildDrawerOpen;
  // "?" ile açılan kısayol listesi
  const [shortcutHelp, setShortcutHelp] = useState(false);
  const [mapHintClosed, setMapHintClosed] = useState(() => {
    try {
      return localStorage.getItem('masarpg.haritaIpucu') === 'kapali';
    } catch {
      return false;
    }
  });
  const closeMapHint = () => {
    setMapHintClosed(true);
    try {
      localStorage.setItem('masarpg.haritaIpucu', 'kapali');
    } catch {
      /* yok say */
    }
  };
  const shortcutHelpRef = useRef(false);
  shortcutHelpRef.current = shortcutHelp;
  const adultMode = useAdultMode();
  const soundSettings = useSyncExternalStore(
    (cb) => soundEngine.subscribe(cb),
    () => soundEngine.getSettings()
  );
  const gameReadyRef = useRef(gameReady);
  useEffect(() => {
    gameReadyRef.current = gameReady;
  }, [gameReady]);
  const footstepCooldownRef = useRef(0);
  const ambientSyncMsRef = useRef(0);

  // Dünya Olayları paneli: null = yan panelde; değilse ekranda serbest konum (sürüklenebilir, hatırlanır)
  const EVENTS_POS_KEY = 'masarpg.olaylarKonumu';
  const [eventsPos, setEventsPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem(EVENTS_POS_KEY);
      const p = raw ? JSON.parse(raw) : null;
      return p && typeof p.x === 'number' && typeof p.y === 'number' ? p : null;
    } catch {
      return null;
    }
  });
  const eventsBoxRef = useRef<HTMLDivElement | null>(null);
  // Görünüm: anlatıcı yazı ölçeği, olaylar ve tarih panelinin arka plan opaklığı (hatırlanır)
  const LOOK_KEY = 'masarpg.panelGorunum';
  /** Ekran düzeni: klasik = harita solda + koyu yan panel; genis = tam ekran harita + geniş yarı saydam panel;
   *  alt = tam ekran harita, anlatı ekranın altında enlemesine şerit */
  type ScreenLayout = 'klasik' | 'genis' | 'alt';
  /** Harita çizim kalitesi: tuvalin piksel sayısına üst sınır koyar (büyük/yüksek çözünürlüklü monitörlerde FPS için) */
  type RenderQuality = 'yuksek' | 'dengeli' | 'performans';
  /** cityInfo: şehir ekranında şehir bilgi paneli (istatistik, pazar, gerilimler, kişiler…) gösterilsin mi */
  type PanelLook = { fs: number; eventsOp: number; timeOp: number; moveOp: number; layout: ScreenLayout; quality: RenderQuality; cityInfo: boolean };
  const [look, setLook] = useState<PanelLook>(() => {
    const def: PanelLook = { fs: 1, eventsOp: 0.9, timeOp: 0.88, moveOp: 0.88, layout: 'genis', quality: 'dengeli', cityInfo: false };
    try {
      const raw = localStorage.getItem(LOOK_KEY);
      const p = raw ? JSON.parse(raw) : null;
      return p && typeof p === 'object' ? { ...def, ...p } : def;
    } catch {
      return def;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(LOOK_KEY, JSON.stringify(look));
    } catch {
      /* yalnızca bu oturumda kalır */
    }
  }, [look]);
  const ENCOUNTER_OP_KEY = 'masarpg.encountersOp';
  const [encountersOp, setEncountersOp] = useState<number>(() => {
    const def = 0.9;
    try {
      const raw = localStorage.getItem(ENCOUNTER_OP_KEY);
      const v = raw ? Number(JSON.parse(raw)) : NaN;
      return Number.isFinite(v) ? v : def;
    } catch {
      return def;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(ENCOUNTER_OP_KEY, JSON.stringify(encountersOp));
    } catch {
      /* yalnızca bu oturumda kalır */
    }
  }, [encountersOp]);
  /** Saydam panel: yalnızca arka plan saydamlaşır; çok düşükte çerçeve kalkar, yazıya gölge düşer */
  const glassCls = (op: number) =>
    `bg-[rgba(18,22,27,var(--anl-op))]! ${op < 0.9 ? 'backdrop-blur-none!' : ''} ${
      op < 0.4 ? 'border-transparent! shadow-none! [text-shadow:0_1px_3px_rgba(0,0,0,0.95),0_0_2px_rgba(0,0,0,0.9)]' : ''
    }`;
  // Tarih/saat paneli: null = yan panelde; değilse serbest konum
  const TIME_POS_KEY = 'masarpg.tarihKonumu';
  const [timePos, setTimePos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem(TIME_POS_KEY);
      const p = raw ? JSON.parse(raw) : null;
      return p && typeof p.x === 'number' && typeof p.y === 'number' ? p : null;
    } catch {
      return null;
    }
  });
  const timeBoxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    try {
      if (timePos) localStorage.setItem(TIME_POS_KEY, JSON.stringify(timePos));
      else localStorage.removeItem(TIME_POS_KEY);
    } catch {
      /* yalnızca bu oturumda kalır */
    }
  }, [timePos]);
  // Hareket paneli: null = yan panelde; değilse serbest konum (hatırlanır)
  const MOVE_POS_KEY = 'masarpg.hareketKonumu';
  const [movePos, setMovePos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem(MOVE_POS_KEY);
      const p = raw ? JSON.parse(raw) : null;
      return p && typeof p.x === 'number' && typeof p.y === 'number' ? p : null;
    } catch {
      return null;
    }
  });
  const moveBoxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    try {
      if (movePos) localStorage.setItem(MOVE_POS_KEY, JSON.stringify(movePos));
      else localStorage.removeItem(MOVE_POS_KEY);
    } catch {
      /* yalnızca bu oturumda kalır */
    }
  }, [movePos]);
  const clampMovePos = (x: number, y: number) => {
    const w = moveBoxRef.current?.offsetWidth ?? 260;
    return {
      x: Math.max(0, Math.min(Math.max(0, window.innerWidth - Math.min(w, 120)), x)),
      y: Math.max(0, Math.min(Math.max(0, window.innerHeight - 30), y)),
    };
  };
  const startMoveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const box = moveBoxRef.current;
    if (!box || e.button !== 0) return;
    e.preventDefault();
    const rect = box.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      moved = true;
      setMovePos(clampMovePos(ev.clientX - dx, ev.clientY - dy));
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const side = sideRef.current?.getBoundingClientRect();
      if (moved && side && ev.clientX >= side.left) setMovePos(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };
  const clampTimePos = (x: number, y: number) => {
    const w = timeBoxRef.current?.offsetWidth ?? 300;
    return {
      x: Math.max(0, Math.min(Math.max(0, window.innerWidth - Math.min(w, 120)), x)),
      y: Math.max(0, Math.min(Math.max(0, window.innerHeight - 30), y)),
    };
  };
  // Tarih panelinin herhangi bir yerinden sürüklenir (düğmeler hariç); yan panele bırakınca geri takılır
  const startTimeDrag = (e: React.PointerEvent<HTMLElement>) => {
    const box = timeBoxRef.current;
    if (!box || e.button !== 0 || (e.target as HTMLElement).closest('button, input')) return;
    e.preventDefault();
    const rect = box.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      moved = true;
      setTimePos(clampTimePos(ev.clientX - dx, ev.clientY - dy));
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const side = sideRef.current?.getBoundingClientRect();
      if (moved && side && ev.clientX >= side.left) setTimePos(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };
  const sideRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    try {
      if (eventsPos) localStorage.setItem(EVENTS_POS_KEY, JSON.stringify(eventsPos));
      else localStorage.removeItem(EVENTS_POS_KEY);
    } catch {
      /* depolama kapalıysa konum yalnızca bu oturumda kalır */
    }
  }, [eventsPos]);
  const clampEventsPos = (x: number, y: number) => {
    const box = eventsBoxRef.current;
    const w = box?.offsetWidth ?? 380;
    const maxX = Math.max(0, window.innerWidth - Math.min(w, 120));
    const maxY = Math.max(0, window.innerHeight - 40);
    return { x: Math.max(0, Math.min(maxX, x)), y: Math.max(0, Math.min(maxY, y)) };
  };
  // Anlatıcı paneli: yan panelde ya da serbest (taşınır, boyutlanır); arka plan opaklığı ayarlanır. Hepsi hatırlanır.
  const NARRATOR_BOX_KEY = 'masarpg.anlaticiKutusu';
  type NarratorBox = { floating: boolean; x: number; y: number; w: number; h: number; op: number };
  const [narratorBox, setNarratorBox] = useState<NarratorBox>(() => {
    const def: NarratorBox = { floating: false, x: 80, y: 80, w: 420, h: 620, op: 0.92 };
    try {
      const raw = localStorage.getItem(NARRATOR_BOX_KEY);
      const p = raw ? JSON.parse(raw) : null;
      return p && typeof p === 'object' ? { ...def, ...p } : def;
    } catch {
      return def;
    }
  });
  const narratorBoxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(NARRATOR_BOX_KEY, JSON.stringify(narratorBox));
    } catch {
      /* depolama kapalıysa yalnızca bu oturumda kalır */
    }
  }, [narratorBox]);
  // Elle boyutlandırma (sağ alt köşe) bitince yeni boyutu kaydet
  useEffect(() => {
    const el = narratorBoxRef.current;
    if (!el || !narratorBox.floating || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      setNarratorBox((b) => (b.floating && (b.w !== w || b.h !== h) ? { ...b, w, h } : b));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [narratorBox.floating, activeCityId]);
  const startNarratorDrag = (e: React.PointerEvent<HTMLElement>) => {
    const box = narratorBoxRef.current;
    if (!box || e.button !== 0) return;
    e.preventDefault();
    const rect = box.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    const startW = narratorBox.floating ? narratorBox.w : Math.round(rect.width);
    const startH = narratorBox.floating ? narratorBox.h : Math.min(Math.round(rect.height), Math.round(window.innerHeight * 0.75));
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      moved = true;
      const x = Math.max(0, Math.min(window.innerWidth - 120, ev.clientX - dx));
      const y = Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - dy));
      setNarratorBox((b) => ({ ...b, floating: true, x, y, w: b.floating ? b.w : startW, h: b.floating ? b.h : startH }));
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const side = sideRef.current?.getBoundingClientRect();
      if (moved && side && ev.clientX >= side.left) setNarratorBox((b) => ({ ...b, floating: false }));
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };
  // Anlatıcının kendi başlığından da sürüklenebilsin (düğmeler ve yazı alanları hariç)
  const handleNarratorPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    const t = e.target as HTMLElement;
    if (!t.closest('section[aria-label="Anlatıcı"] > header')) return;
    if (t.closest('button, input, textarea, select, a')) return;
    startNarratorDrag(e);
  };

  const startEventsDrag = (e: React.PointerEvent<HTMLElement>) => {
    const box = eventsBoxRef.current;
    if (!box) return;
    e.preventDefault();
    const rect = box.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      moved = true;
      setEventsPos(clampEventsPos(ev.clientX - dx, ev.clientY - dy));
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      // Yan panelin üstüne bırakılırsa yerine geri takılır
      const side = sideRef.current?.getBoundingClientRect();
      if (moved && side && ev.clientX >= side.left) setEventsPos(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };
  const [knowledgeVersion, setKnowledgeVersion] = useState(0);
  const knowledgeRef = useRef<PlayerKnowledge | null>(null);
  const fogRef = useRef<{ canvas: HTMLCanvasElement; terrainVersion: number } | null>(null);

  // Unified merged territories: cities + roads/named regions
  const mergedZones = useMemo<MergedMapZone[]>(
    () => [
      ...WALLED_CITIES.map((city) => getMergedCityZone(city)),
      ...NAMED_REGIONS.map((region) => getMergedRegionZone(region)),
    ],
    []
  );

  const hexKeyToZone = useMemo(() => {
    const map = new Map<string, MergedMapZone>();
    for (const zone of mergedZones) {
      for (const k of zone.hexKeys) {
        map.set(k, zone);
      }
    }
    return map;
  }, [mergedZones]);

  const activeCity = useMemo(
    () => WALLED_CITIES.find((c) => c.id === activeCityId) ?? null,
    [activeCityId]
  );

  if (!knowledgeRef.current) {
    knowledgeRef.current = bootSave?.knowledge ?? createPlayerKnowledge(mergedZones, economyRef.current);
  }
  const knowledge = knowledgeRef.current;
  const settlementNames = useMemo(
    () => Object.fromEntries(WALLED_CITIES.map((c) => [c.id, c.name])) as Record<string, string>,
    []
  );

  setPlayerNameProbe(() => characterRef.current?.name);
  // Yabancı kuralları (strangers.ts) oyuncunun kellesini ve grup ününü buradan okur
  setPlayerProbe({
    bounty: (sid) => bountyIn(characterRef.current, sid),
    faction: (f) => getFaction(characterRef.current, f as FactionId),
  });

  const makeActionCtx = (): ActionCtx => ({
    k: knowledgeRef.current!,
    economy: economyRef.current,
    env: hexEnvRef.current,
    zones: mergedZones,
    character: characterRef.current,
    minutes: gameMinutesRef.current,
  });

  /** Süreli eylemi bitir: motor notu düşer, anlatıcı olanı anlatır. */
  const finishAction = (reason: string, narrate = true) => {
    const act = activeActionRef.current;
    activeActionRef.current = null;
    if (!act) return;
    let note: string;
    if (act.kind === 'walk') note = `${walkSummary(act, { k: knowledgeRef.current! })}. ${reason}`;
    else if (act.kind === 'sleep') note = `${fmtDuration(act.elapsed)} uyudun. ${reason}`;
    else note = `${fmtDuration(act.elapsed)} dinlendin. ${restedNote(characterRef.current.needs.yorgunluk)} ${reason}`;
    narratorSession.engineNote(note);
    // Yürüyüş başka nedenle bittiyse bedenin uyarısı kaybolmasın
    if (act.kind === 'walk' && act.bodyStop && !reason.includes(act.bodyStop)) narratorSession.engineNote(act.bodyStop);
    // Olgu listesi: hiçbir şey olmadıysa anlatıcıya açıkça söylenir (yoksa olay uydurup eski anlatımını kopyalıyor)
    if (act.kind === 'walk' && !act.notes?.length) {
      narratorSession.engineNote('Yolda başka kayda değer hiçbir şey olmadı; yeni olay uydurma, yürüyüşü kısa geç.', false);
    }
    if (narrate) narratorSession.requestNarration();
    setKnowledgeVersion((v) => v + 1);
  };
  /** Partinin dünyadan gördüğü (bağlam, korkular, olaylar için) */
  const makePartyWorld = (activity: Activity): PartyWorld => {
    const k = knowledgeRef.current!;
    const ph = pixelToHex(k.x, k.y);
    const cell = ph ? hexEnvRef.current.cells.get(hexKey(ph.col, ph.row)) : undefined;
    const enc = getEncounter();
    return {
      k,
      economy: economyRef.current,
      character: characterRef.current,
      minutes: gameMinutesRef.current,
      forestCover: cell?.forestCover ?? 0,
      terrain: cell?.terrain ?? 'plains',
      activity,
      place: k.currentSettlement ? getPlace(k) : null,
      distKm: (sid) => {
        const z = mergedZones.find((zz) => zz.city?.id === sid);
        if (!z) return Infinity;
        const c = getZoneCenter(z);
        return Math.hypot(c.x - k.x, c.y - k.y) * KM_PER_PX;
      },
      hostile: !!enc?.hostile,
      encounterKind: enc?.kind,
    };
  };
  const makePartyWorldRef = useRef(makePartyWorld);
  makePartyWorldRef.current = makePartyWorld;
  const makeActionCtxRef = useRef(makeActionCtx);
  makeActionCtxRef.current = makeActionCtx;
  const finishActionRef = useRef(finishAction);
  finishActionRef.current = finishAction;
  if (import.meta.env.DEV) {
    // Geliştirme: oyuncuyu bir yerleşimin ortasına koy (yerleşim konuşmalarını denemek için)
    (window as unknown as { __masaDev?: Record<string, unknown> }).__masaDev!.teleport = (sid: string) => {
      const z = mergedZones.find((x) => x.city?.id === sid);
      if (!z) return false;
      const c = getZoneCenter(z);
      movePlayerTo(knowledgeRef.current!, c.x, c.y, mergedZones, economyRef.current);
      setKnowledgeVersion((v) => v + 1);
      return knowledgeRef.current!.currentSettlement;
    };
    (window as unknown as { __masaDev: Record<string, unknown> }).__masaDev.character = () => characterRef.current;
    // Geliştirme: harita pikselinden ekran konumuna (gizli ada denemesi için)
    (window as unknown as { __masaDev: Record<string, unknown> }).__masaDev.mapToClient = (x: number, y: number) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const t = computeWorldTransform(rect.width, rect.height);
      return { x: rect.left + t.offsetX + x * t.scale, y: rect.top + t.offsetY + y * t.scale };
    };
    // Geliştirme: birini doğrudan partiye al (yoldaş arayüzünü denemek için)
    (window as unknown as { __masaDev: Record<string, unknown> }).__masaDev.recruit = (id: string) => {
      const c = getParty().companions[id];
      if (!c) return false;
      knowledgeRef.current!.met.add(id);
      c.trust = Math.max(c.trust, c.joinTrust + 20);
      for (let i = 0; i < 20 && c.status !== 'partide'; i++) invite({ companion: c }, characterRef.current, knowledgeRef.current!, gameMinutesRef.current);
      setKnowledgeVersion((v) => v + 1);
      return c.status;
    };
  }

  /** Oyunu kaydet: dünya, oyuncunun bildikleri, karakter, anlatıcı geçmişi */
  const saveGame = async (slot: SaveSlot) => {
    const data: SaveData = structuredClone({
      version: SAVE_VERSION,
      savedAt: Date.now(),
      minutes: gameMinutesRef.current,
      economy: economyRef.current,
      knowledge: { ...knowledgeRef.current!, interrupt: null },
      character: characterRef.current,
      session: narratorSession.snapshot(),
      encounter: getEncounter(),
      place: getPlaceState(),
      party: getParty(),
      memories: getMemoryStore(),
      minds: getMinds(),
      adult: isAdultMode(),
      spotFinds: getSpotFinds(),
      lastTalk: getLastTalk(),
      misc: { pendingEncounter: getPendingEncounter(), lastPatrolStop: getLastPatrolStop(), lastLocalAt: getLastLocalAt() },
      action: activeActionRef.current,
      prefs: snapshotPrefs(),
    });
    await writeSave(slot, data);
  };
  const saveGameRef = useRef(saveGame);
  saveGameRef.current = saveGame;

  // Otomatik kayıt: anlatıcı sustuktan ve süren bir eylem kalmadıktan sonra
  useEffect(() => {
    if (godMode || !gameReady) return;
    let timer: number | undefined;
    const off = onSessionChange(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const s = narratorSession.get();
        if (s.busy || s.autoPending || activeActionRef.current || advanceBudgetRef.current > 0) return;
        void saveGameRef.current('oto').catch((e) => console.warn('Otomatik kayıt başarısız', e));
      }, 2500);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [godMode, gameReady]);

  /** Sahne portresi: konuşulan yoldaş/aday */
  const focusCompanion = (c: Companion, at: number) =>
    setSceneSpeaker({
      portraitId: c.residentId ?? c.id,
      knowId: c.id,
      name: c.name,
      subtitle: c.status === 'partide' ? c.role : c.occupation,
      race: portraitRace(c.race),
      info: c.look,
      at,
    });

  /** "X'e git" için ek hedefler: lonca ilanının yeri */
  const travelExtras = (ctx: ActionCtx): Destination[] => {
    const out: Destination[] = [];
    const pgq = ctx.economy.playerGuild?.activeQuestId;
    const q = pgq != null ? ctx.economy.guild.quests.find((x) => x.id === pgq) : undefined;
    if (q) out.push({ label: q.locationLabel, x: q.targetX, y: q.targetY }, { label: 'lonca ilanı', x: q.targetX, y: q.targetY });
    out.push(...openingPlaces(ctx.character, ctx.k));
    // Sesi duyulan su: "dereye gidelim" bilinen bir hedeftir
    const water = ctx.k.currentSettlement ? null : waterInEarshot(ctx);
    if (water) for (const label of ['dere', 'su sesi', 'ırmak', 'nehir', 'göl', 'su kaynağı']) out.push({ label, ...water });
    // Birinin adını ve yönünü söylediği yerleşim artık gidilebilecek bir hedeftir
    const told = narratorSession.get().log.filter((l) => l.kind === 'narrator' && /["“«]/.test(l.text)).map((l) => l.text).join('\n');
    for (const c of WALLED_CITIES) {
      const p = c.id !== ctx.k.currentSettlement && told.includes(c.name) ? settlementCenter(c.id) : null;
      if (p) out.push({ label: c.name, ...p, sid: c.id });
    }
    return out;
  };
  const knownDestinations = (ctx: ActionCtx): string[] => [
    ...WALLED_CITIES.filter((c) => {
      const z = mergedZones.find((zz) => zz.city?.id === c.id);
      return c.id !== ctx.k.currentSettlement && (ctx.k.visitedSettlements.has(c.id) || (!!z && isZoneKnown(ctx.k, z)));
    }).map((c) => c.name),
    ...ctx.economy.goblinCamps.filter((c) => ctx.k.knownCamps.has(c.id)).map((c) => c.name),
    ...new Set([...travelExtras(ctx).slice(0, 1), ...travelExtras(ctx).filter((d) => d.sid), ...openingPlaces(ctx.character, ctx.k).slice(0, 1)].map((d) => d.label)),
    ...(ctx.k.currentSettlement ? ['yerleşimin dışı'] : []),
  ];
  /** Bilinen bir yere yol bularak yürümeye başla */
  const beginRouteWalk = (ctx: ActionCtx, yer: string): ActionOutcome | null => {
    const dest = resolveDestination(yer, ctx.k, ctx.economy, travelExtras(ctx));
    if (!dest) return null;
    if (dest.sid && dest.sid === ctx.k.currentSettlement) {
      return { kind: 'instant', result: { minutes: 0, text: `YOLCULUK (motor): Zaten ${dest.label} içindesin.` } };
    }
    const r = startRouteWalk(ctx, dest, null);
    if (!r) return { kind: 'instant', result: { minutes: 0, text: `YOLCULUK (motor): Zaten ${dest.label} yanındasın.` } };
    activeActionRef.current = r.walk;
    const h = Math.max(1, Math.round(r.hours));
    narratorSession.addLog(
      'engine',
      `${dest.label} hedefine yola çıktın: yol ~${Math.round(r.km)} km, yürüyerek ~${h} saat${h > 9 ? ' (gece mola vermen gerekecek)' : ''}. Motor yolu buluyor; yalnızca önemli bir şey olursa durursun.${
        h >= 8 && !ctx.character.inventory.includes('deri bir su tulumu (dolu)') ? ' Dikkat: dolu bir su tulumun yok; uzun yolda susuz kalabilirsin.' : ''
      }`
    );
    return { kind: 'started' };
  };

  /** Yolda konuşulan ama adını söylememiş biriyle tanış; anlatıcıya adını söylediğini bildir */
  const introduce = (ctx: ActionCtx, c: Companion): string => {
    if (ctx.k.met.has(c.id) || c.residentId || c.status !== 'aday') return '';
    talkCandidate(ctx.k, c, undefined, ctx.minutes);
    return ` (Bu arada adını söyledi: ${c.name.split(' ')[0]}.)`;
  };

  /** En yakın yerleşimin gerçek yönü ve yürüyüş süresi (kişilerin verdiği yol bilgisi buna uyar) */
  const wayRef = useRef<{ key: string; way: Way | null }>({ key: '', way: null });
  const nearestWay = (): Way | null => {
    const ctx = makeActionCtx();
    if (ctx.k.currentSettlement) return null;
    const h = pixelToHex(ctx.k.x, ctx.k.y);
    const key = h ? hexKey(h.col, h.row) : '';
    if (wayRef.current.key === key) return wayRef.current.way;
    const n = nearestSettlement(ctx.k, ctx.zones);
    const name = n ? settlementNames[n.sid] : '';
    const r = n ? startRouteWalk(ctx, { label: name, x: n.x, y: n.y, sid: n.sid }, null) : null;
    // Oyuncunun gerçek hızı (sık orman, yalın ayak) yol aramasının varsaydığından yavaş olabilir
    const kmh = walkPxPerMin(ctx, h ? ctx.env.cells.get(key) : undefined) * KM_PER_PX * 60;
    const way = n && r ? { name, dir: directionLabel(n.x - ctx.k.x, n.y - ctx.k.y), km: r.km, hours: Math.max(r.hours, r.km / Math.max(1, kmh)) } : null;
    wayRef.current = { key, way };
    return way;
  };

  /** Oyuncunun ne gördüğü ne de duyduğu bir yerin adını veren öneriler elenir */
  const unheardOut = (options: string[]): string[] => {
    const k = knowledgeRef.current!;
    const st = narratorSession.get();
    const heard = `${st.summary}\n${st.log.map((l) => l.text).join('\n')}`;
    const hidden = WALLED_CITIES.filter((c) => !k.visitedSettlements.has(c.id) && !heard.includes(c.name)).map((c) => c.name);
    return options.filter((o) => !hidden.some((n) => o.includes(n)));
  };

  /** Sahnedeki, adını henüz söylememiş yolcular */
  const strangersHere = () => {
    const k = knowledgeRef.current!;
    return candidatesHere(k, k.currentSettlement ? getPlace(k) : null).filter((c) => !k.met.has(c.id));
  };

  /** Anlatıcıya giden durum özeti (kararlar verildikten sonra) */
  const briefNow = (): string => {
    const way = nearestWay();
    const brief = buildPlayerBrief({
      k: knowledgeRef.current!,
      economy: economyRef.current,
      env: hexEnvRef.current,
      zones: mergedZones,
      character: characterRef.current,
      minutes: gameMinutesRef.current,
      encounter: getEncounter(),
    });
    // Yalnızca yanında konuşulabilecek biri varken: karakter bunu ancak birinden duyar
    return way && peoplePresent(brief) ? `${brief}\nYOL BİLGİSİ (yerliler bunu kesin bilir, karakter bilmez; biri yol, uzaklık ya da süre söylerse yalnızca bunu söyler): ${wayText(way)}.` : brief;
  };
  const optionCtx = (): OptionCtx => ({ k: knowledgeRef.current!, economy: economyRef.current, character: characterRef.current, minutes: gameMinutesRef.current });

  /** Anlatıcının istediği eylemi motor uygular */
  const handleNarratorAction = (a: NarratorAction, dryRun = false): ActionOutcome => {
    // Sığınakta konuşurken modelin "oturmak" için verdiği yer değiştirme bir eylem değildir
    if ((a.tur === 'mekan' || a.tur === 'yolculuk') && openingLeads(characterRef.current, 'yd_lyra') && atShelter(characterRef.current, knowledgeRef.current!) && (a.tur === 'mekan' || /s[ıi][ğg][ıi]na/i.test(a.yer))) return { kind: 'none' };
    if (dryRun) {
      if (parleyHandled() && (a.tur === 'konus' || a.tur === 'ver' || a.tur === 'ceza')) return { kind: 'none' };
      const enc0 = getEncounter();
      if (openingMove(characterRef.current, knowledgeRef.current!, a)) return { kind: 'started' };
      const combat = a.tur === 'saldir' || a.tur === 'kac' || a.tur === 'saklan' || a.tur === 'konus';
      if (!combat) return { kind: 'started' };
      if (enc0?.hostile) return { kind: 'started' };
      if (enc0?.kind === 'patrol' && a.tur !== 'konus') return { kind: 'started' };
      const stage = economyRef.current.custody?.stage;
      if (stage === 'escort' && a.tur !== 'konus') return { kind: 'started' };
      if (stage === 'kov' && (a.tur === 'saldir' || a.tur === 'saklan')) return { kind: 'started' };
      return { kind: 'none' };
    }
    const ctx = makeActionCtx();
    // Tepki bekleyen hikâye sahnesi varken konuşmak dışında bir şey yapmak, cevap vermemek sayılır
    if (a.tur !== 'konus') {
      const ig = storyIgnored(ctx.character, ctx.economy, ctx.k, ctx.minutes);
      if (ig) narratorSession.engineNote(ig, false);
    }
    const enc = getEncounter();
    // Gözaltı: korucular/rehber götürürken yürüyüş hedefe yönlenir; sorguda ve hücrede çoğu eylem yapılamaz
    // Karşıda bir düşman varken önce o çözülür
    const held = enc?.hostile ? null : custodyGuard(ctx.economy, ctx.k, a.tur);
    if (held) {
      if (held.dest) {
        setSceneSpeaker(null);
        if (enc && !enc.hostile) clearEncounter();
        const r = startRouteWalk(ctx, held.dest, null);
        if (r) {
          activeActionRef.current = r.walk;
          narratorSession.addLog('engine', `${held.text} (yol ~${Math.round(r.km)} km, ~${Math.max(1, Math.round(r.hours))} saat)`);
          return { kind: 'started' };
        }
      } else {
        if (a.tur === 'kac' && enc && !enc.hostile) clearEncounter();
        return { kind: 'instant', result: { minutes: held.minutes ?? 0, text: held.text, diceLog: held.diceLog } };
      }
    }
    // Açılış görevi: ormandaki yalnız elf
    const om = held || ctx.character.captive ? null : openingMove(ctx.character, ctx.k, a);
    if (om === 'birak' && a.tur !== 'acilis') narratorSession.engineNote(partWays(ctx.character, ctx.k, ctx.minutes), false);
    else if (om) {
      const r = applyOpening(ctx, om);
      setKnowledgeVersion((v) => v + 1);
      return { kind: 'instant', result: r };
    }
    const wctx = { k: ctx.k, economy: ctx.economy, zones: ctx.zones, character: ctx.character, minutes: ctx.minutes };
    // Esaret: yalnızca kaçmak, konuşmak, dinlenmek, yemek/içmek
    if (ctx.character.captive && !enc) {
      if (a.tur === 'kac' || a.tur === 'konus') {
        const r = resolveCaptiveAction(a.tur, wctx);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      if (a.tur !== 'dinlen' && a.tur !== 'uyu' && a.tur !== 'ye' && a.tur !== 'ic' && a.tur !== 'yoldas') {
        return { kind: 'error', text: `Bunu yapamazsın: goblin kampında (${ctx.character.captive.campName}) esirsin, ellerin bağlı. Kaçmayı denemek ("kac"), goblinlerle konuşmak ("konus") ya da dinlenmek mümkün.` };
      }
    }
    if (
      enc?.hostile &&
      a.tur !== 'saldir' &&
      a.tur !== 'kac' &&
      a.tur !== 'saklan' &&
      a.tur !== 'konus' &&
      a.tur !== 'ver' &&
      a.tur !== 'ceza' &&
      a.tur !== 'yoldas' &&
      !(a.tur === 'yetenek' && a.islem === 'kullan')
    ) {
      return { kind: 'error', text: `Bunu şimdi yapamazsın: ${enc.label} karşında. Önce dövüşmeli, kaçmalı, saklanmalı ya da konuşmalısın.` };
    }
    // Kapı: kapılı bir yerleşimde henüz sorgulanmadan ya da çevrildikten sonra hizmet istenirse
    if (!enc && ctx.k.currentSettlement && GATED_ACTIONS.has(a.tur)) {
      const g = admitAtGate(ctx.k, ctx.economy);
      if (g.blocked) {
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: g.blocked };
      }
      if (g.note) narratorSession.engineNote(g.note, false);
    }
    switch (a.tur) {
      case 'acilis':
        return { kind: 'error', text: 'Bunu şimdi yapamazsın.' };
      case 'saldir':
      case 'kac':
      case 'saklan':
      case 'konus': {
        // Yol kesene verilen cevap bu turda zaten işlendi (parley.ts)
        if (a.tur === 'konus' && parleyHandled()) return { kind: 'none' };
        const r = resolveCombatAction(ctx, a.tur);
        if (r) return { kind: 'instant', result: r };
        // Barışçıl devriye karşılaşması: oyuncu terslenir ya da emre uymazsa devriye sertleşir ve silah çeker
        if (a.tur === 'konus' && enc?.kind === 'patrol' && !enc.hostile) {
          if (a.tutum === 'olumlu') enc.warnings = undefined;
          if (a.tutum === 'olumsuz') {
            enc.warnings = (enc.warnings ?? 0) + 1;
            if (enc.warnings >= 2) {
              enc.hostile = true;
              enc.label = `${enc.label.split(';')[0]}; sabırları tükendi ve silahlarını doğrulttular`;
              soundEngine.playSfx('combat_alert');
              narratorSession.engineNote('Devriye sabrını tüketti ve silahlarını sana doğrulttu; artık yolunu zorla kesiyorlar.', false);
            } else {
              narratorSession.engineNote('Devriye sertleşti; silahları tetikte, bir kez daha terslenir ya da emre uymazsan zor kullanacaklar.', false);
            }
            setKnowledgeVersion((v) => v + 1);
          }
          return { kind: 'none' };
        }
        // Karşılaşma yoksa ya da dostçaysa: sıradan bir eylem, anlatıcı kendisi anlatır.
        // Tepki bekleyen bir hikâye sahnesi varsa oyuncunun konuşması onun zarını belirler.
        if (a.tur === 'konus') {
          const sr = storyReact(ctx.character, ctx.economy, ctx.k, a.tutum, ctx.minutes);
          if (sr) narratorSession.engineNote(sr, false);
        }
        // Yerleşimde biriyle konuşuluyorsa motor tanışmayı ve kişinin hafızasını kaydeder.
        if (a.tur === 'konus' && a.kisi) {
          // Önce partideki yoldaşlar, sonra buradaki gezgin adaylar, sonra yerleşimin sakinleri
          let storyPerson: ReturnType<typeof talkStoryPerson> = null;
          const member = findCompanion(a.kisi, partyMembers());
          const cand = member ? undefined : findCompanion(a.kisi, candidatesHere(ctx.k, ctx.k.currentSettlement ? getPlace(ctx.k) : null));
          if (member) {
            chatMember(member, a.tutum, ctx.minutes);
            focusCompanion(member, ctx.minutes);
          } else if (cand) {
            // Lyra adını ilk konuşmaların kendi sırasında söyler (openingTalk.ts)
            if (!openingLeads(ctx.character, cand.id)) talkCandidate(ctx.k, cand, a.tutum, ctx.minutes);
            focusCompanion(cand, ctx.minutes);
          } else if ((storyPerson = talkStoryPerson(ctx.character, ctx.k, a.kisi, a.tutum))) {
            setSceneSpeaker({
              portraitId: storyPerson.id,
              knowId: storyPerson.id,
              name: storyPerson.name,
              subtitle: storyPerson.occupation,
              race: storyPerson.race as StoryRace,
              info: undefined,
              at: ctx.minutes,
            });
          } else {
            const id = talkTo(ctx.k, ctx.economy, ctx.character.name, a.kisi, ctx.minutes);
            if (id && a.tutum && a.tutum !== 'notr') shiftTrust(ctx.economy, id, a.tutum === 'olumlu' ? 3 : -4);
            const p = id ? findPersonHere(ctx.k, ctx.economy, id) : null;
            if (p) {
              setSceneSpeaker({
                portraitId: p.id,
                knowId: p.id,
                name: p.name,
                subtitle: p.occupation,
                race: getNpcProfile(p.id)?.race,
                info: p.publicImage,
                at: ctx.minutes,
              });
            }
          }
          setKnowledgeVersion((v) => v + 1);
        }
        return { kind: 'none' };
      }
      case 'al':
      case 'sat': {
        // Esir satın almak: buradaki esir adaylardan biri adıyla ya da kimliğiyle anılıyorsa
        if (a.tur === 'al') {
          const here = candidatesHere(ctx.k, ctx.k.currentSettlement ? getPlace(ctx.k) : null).filter((c) => c.bound && !c.owned);
          const captive = (a.kisi && findCompanion(a.kisi, here)) || (here.length && /esir|kole|köle/i.test(a.esya) ? here[0] : undefined) || findCompanion(a.esya, here);
          if (captive) {
            const r = buyCaptive(captive, ctx.character, ctx.k, a.pazarlik, ctx.minutes);
            setKnowledgeVersion((v) => v + 1);
            return { kind: 'instant', result: { minutes: r.minutes, text: r.text, diceLogs: r.diceLogs } };
          }
        }
        if (a.tur === 'al' && isHouseWant(a.esya)) {
          const r = buyHouse(ctx.character, ctx.k, ctx.economy, ctx.minutes);
          setKnowledgeVersion((v) => v + 1);
          return { kind: 'instant', result: r };
        }
        const fn = a.tur === 'al' ? resolveBuy : resolveSell;
        const r = fn(ctx.k, ctx.economy, ctx.character, a.esya, a.adet, a.pazarlik, a.kisi, ctx.minutes);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'calis': {
        const r = resolveWork(ctx.k, ctx.character, a.dakika, ctx.economy);
        const xp = gainXp(ctx.character, Math.round(r.minutes / 60) * 2, 'çalışmak');
        return { kind: 'instant', result: xp.length ? { ...r, text: `${r.text} ${xp.join(' ')}` } : r };
      }
      case 'mekan': {
        setSceneSpeaker(null);
        // Yerleşimin dışındaysan ya da yazılan bir mekân değil de uzak bir yerse: oraya yol bularak yürü
        if (!ctx.k.currentSettlement || (!matchPlace(ctx.k, a.yer) && resolveDestination(a.yer, ctx.k, ctx.economy, travelExtras(ctx)))) {
          const out = beginRouteWalk(ctx, a.yer);
          if (out) return out;
        }
        const r = goToPlace(ctx.k, ctx.economy, a.yer, ctx.character);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'yuru': {
        if (enc && !enc.hostile) clearEncounter();
        setSceneSpeaker(null);
        // Yerleşim içinde bir mekâna gitmek yürüyüş değildir (model bazen "yuru" der)
        if (ctx.k.currentSettlement) {
          const said = [...narratorSession.get().log].reverse().find((l) => l.kind === 'player')?.text ?? '';
          const lm = matchPlace(ctx.k, said);
          if (lm) {
            const r = goToPlace(ctx.k, ctx.economy, lm, ctx.character);
            setKnowledgeVersion((v) => v + 1);
            return { kind: 'instant', result: r };
          }
        }
        const dir = parseDirection(a.yon);
        if (!dir) return { kind: 'error', text: `Yürüme yönü anlaşılamadı ("${a.yon}"). Oyuncuya hangi yöne yürüyeceğini sor.` };
        activeActionRef.current = startWalk(ctx, dir, a.dakika);
        narratorSession.addLog(
          'engine',
          `${dir.label.charAt(0).toLocaleUpperCase('tr')}${dir.label.slice(1)} yönüne yürümeye başladın${a.dakika ? ` (${fmtDuration(a.dakika)})` : ' (süre belirtilmedi: yorulana ya da bir şey olana kadar)'}.`
        );
        return { kind: 'started' };
      }
      case 'dinlen':
      case 'uyu':
        activeActionRef.current = { kind: a.tur === 'uyu' ? 'sleep' : 'rest', limit: a.dakika, elapsed: 0 };
        narratorSession.addLog('engine', `${a.tur === 'uyu' ? 'Uyuyorsun' : 'Dinleniyorsun'} (${fmtDuration(a.dakika)}).`);
        return { kind: 'started' };
      case 'ara': {
        const r = resolveSearch(ctx, a.hedef);
        if (!a.ye || !/yemiş|mantar/.test(r.text)) return { kind: 'instant', result: r };
        const ate = resolveEat(ctx, 'yemis mantar');
        return { kind: 'instant', result: { ...r, minutes: r.minutes + ate.minutes, text: `${r.text} ${ate.text}` } };
      }
      case 'ic':
        return { kind: 'instant', result: resolveDrink(ctx) };
      case 'ye':
        return { kind: 'instant', result: resolveEat(ctx, a.esya) };
      case 'davet': {
        const t = companionTargetHere(ctx.k, ctx.economy, a.kisi);
        if (!t) {
          return {
            kind: 'error',
            text: `"${a.kisi}" adında biri burada yok; ancak yanında olan biri (buradaki kişiler ya da yakındaki yolcu) partiye çağrılabilir.`,
          };
        }
        // Yolda konuşulan biri: teklif konuşurken yapılır, kendini de o sırada tanıtır
        const intro = introduce(ctx, t.companion);
        focusCompanion(t.companion, ctx.minutes);
        const r = invite(t, ctx.character, ctx.k, ctx.minutes);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: { minutes: r.minutes, text: `${r.text}${t.companion.status === 'partide' ? '' : escortInstead(ctx, t.companion)}${intro}`, diceLogs: r.diceLogs } };
      }
      case 'yoldas': {
        const c = findCompanion(a.kisi, partyMembers());
        if (!c) {
          const names = partyMembers().map((m) => `${m.id} = ${m.name}`).join('; ');
          return { kind: 'error', text: `"${a.kisi}" partinde değil. ${names ? `Partidekiler: ${names}.` : 'Partinde kimse yok.'}` };
        }
        focusCompanion(c, ctx.minutes);
        // Hikâyesini anlatırken aynı konuşma ikinci bir sohbet eylemi sayılmaz
        if (c.story && (a.konu === 'sohbet' || a.konu === 'gecmis' || a.konu === 'dert' || a.konu === 'teselli')) return { kind: 'none' };
        const r = talkMember(c, a.konu, ctx.character, ctx.minutes, { esya: a.esya, adet: a.adet });
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: { minutes: r.minutes, text: r.text, diceLogs: r.diceLogs } };
      }
      case 'yaklas': {
        const c = findCompanion(a.kisi, partyMembers()) ?? companionTargetHere(ctx.k, ctx.economy, a.kisi)?.companion;
        if (!c) return { kind: 'error', text: `"${a.kisi}" burada değil.` };
        const nw = nightWorld(ctx);
        // Sahne zaten sürüyor: aynı kişiyle ikinci bir yakınlaşma eylemi sayılmaz
        if (nightNow(nw)?.ids.includes(c.id)) return { kind: 'none' };
        const act = activeActionRef.current;
        const cal = getGameCalendar(ctx.minutes);
        const others = partyMembers().filter((m) => m.id !== c.id).length;
        const intro = introduce(ctx, c);
        focusCompanion(c, ctx.minutes);
        const r = approach(c, a.seviye, ctx.character, { minutes: ctx.minutes, private: true, held: nw.held || boundByNeed(ctx.economy, c.residentId ?? c.id, ctx.minutes), spot: nw.spot });
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: { minutes: r.minutes, text: `${r.text}${intro}`, diceLogs: r.diceLogs } };
      }
      case 'teklif': {
        const r = respondOffer(a.cevap, ctx.character, ctx.minutes, { needy: playerNeeds(ctx.character, ctx.economy).length > 0, ...nightWorld(ctx) });
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: { minutes: r.minutes, text: r.text, diceLogs: r.diceLogs } };
      }
      case 'gorev': {
        // Aynı söz konuşmada zaten işlendi (anlaşma, pazarlık, teslim)
        if (dealSpoke(ctx.character)) return { kind: 'none' };
        const r = resolveQuestAction(a.islem, a.id, ctx.k, ctx.economy, ctx.character, ctx.minutes, a.dakika, Math.random);
        if (r.encounter) {
          // Arazide iş görürken tehlike: yakındaki bir yırtıcı ya da goblinler
          const g = ctx.economy.wildlifeGroups
            .filter((w) => w.category === 'predator' && w.count > 0)
            .map((w) => ({ w, d: Math.hypot(w.x - ctx.k.x, w.y - ctx.k.y) }))
            .sort((x, y) => x.d - y.d)[0];
          const camp = ctx.economy.goblinCamps
            .filter((c) => c.population >= 2)
            .map((c) => ({ c, d: Math.hypot(c.x - ctx.k.x, c.y - ctx.k.y) }))
            .sort((x, y) => x.d - y.d)[0];
          const e = camp && (!g || camp.d < g.d) && camp.d * KM_PER_PX < 10 ? goblinEncounter(camp.c) : g && g.d * KM_PER_PX < 10 ? beastEncounter(g.w) : null;
          if (e) {
            forceEncounter(e);
            r.text += ` Tehlike! İşin ortasında ${e.label} karşına çıktı.`;
          }
        }
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'lonca': {
        const r = resolveGuildAction(a.islem, a.id, ctx.k, ctx.economy, ctx.character, ctx.minutes);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'baskin': {
        const r = startCampRaid(ctx, a.hedef);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'siz': {
        const r = sneakRescue(ctx, a.hedef);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'yolculuk': {
        setSceneSpeaker(null);
        if (enc && !enc.hostile) clearEncounter();
        const out = beginRouteWalk(ctx, a.yer);
        if (out) return out;
        const known = knownDestinations(ctx);
        return {
          kind: 'error',
          text: `"${a.yer}" bilinen bir yer değil; karakter oraya giden yolu bilmiyor. Bilinen hedefler: ${known.join(', ') || 'yok'}. Yön vererek yürümek için "yuru" kullan.`,
        };
      }
      case 'at': {
        const r = resolveDrop(ctx.character, a.esya, a.adet);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'depo': {
        const r = resolveStore(a.islem, ctx.character, ctx.k, a.esya, a.adet, ctx.minutes);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'kullan': {
        if (/meydan|sifa eli|şifa eli|kutsa|koruyucu dua|hayvan dost/i.test(a.esya) && !ITEMS.some((i) => ctx.character.inventory.includes(i.name) && findItem(a.esya, [i]))) {
          return handleNarratorAction({ tur: 'yetenek', islem: 'kullan', ad: a.esya });
        }
        const mapItem = ITEMS.find((i) => i.regionMap);
        if (mapItem && ctx.character.inventory.includes(mapItem.name) && findItem(a.esya, [mapItem])) {
          if (ctx.k.charted.size > 0) {
            return { kind: 'instant', result: { minutes: 1, text: 'KULLANMA (motor): Bölge haritasını zaten incelemiştin; yollar ve arazi haritanda.', diceLogs: [] } };
          }
          applyRegionMap(ctx.k, mergedZones, ctx.economy);
          setKnowledgeVersion((v) => v + 1);
          return { kind: 'instant', result: { minutes: 15, text: 'KULLANMA (motor): Bölge haritasını açıp inceledin. Yollar, yerleşimler ve arazi artık haritanda; kamplar ve gizli yerler haritada yok.', diceLogs: [] } };
        }
        const r = resolveUseItem(ctx.character, a.esya, (want) => {
          const own = ITEMS.filter((i) => i.heal && !i.service && ctx.character.inventory.includes(i.name));
          const it = findItem(want, own) ?? own[0];
          return it && it.heal ? { name: it.name, heal: it.heal } : null;
        });
        return { kind: 'instant', result: r };
      }
      case 'ogren': {
        if (dealSpoke(ctx.character)) return { kind: 'none' };
        const r = resolveLesson(ctx.k, ctx.economy, ctx.character, a.kisi, a.beceri, a.izle, ctx.minutes);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'oku': {
        const r = resolveRead(ctx.character, a.esya, ctx.minutes);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'uret': {
        const r = resolveCraft(ctx, a.tarif);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'avla': {
        const r = resolveHunt(ctx);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'yetenek': {
        const r = applyAbility({ k: ctx.k, economy: ctx.economy, character: ctx.character, minutes: ctx.minutes, encounter: enc }, a.ad, a.islem);
        setKnowledgeVersion((v) => v + 1);
        if (r.combat && enc) return { kind: 'instant', result: finishCombatOut(ctx, enc, r.combat) };
        return { kind: 'instant', result: r };
      }
      case 'seruven': {
        if (enc?.hostile) return { kind: 'error', text: `Bunu şimdi yapamazsın: ${enc.label} karşında.` };
        const r = resolveSagaAction(a.islem, a.id, { yol: a.yol, secim: a.secim }, ctx.k, ctx.economy, ctx.character, ctx.minutes);
        if (r.deeds?.length) for (const n of applyDeedsToWorld(r.deeds, wctx)) r.text += ` ${n}`;
        if (r.encounter) forceEncounter(r.encounter);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'sir': {
        const r = resolveSecretAction(ctx, a.islem, a.kisi, a.secim);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'koz': {
        const r = resolveLeverage(ctx, a);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: r };
      }
      case 'gizli': {
        const text = setStealth(ctx.character, a.acik);
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: { minutes: 0, text } };
      }
      case 'ver': {
        if (parleyHandled()) return { kind: 'none' };
        const r = giveInToDemand(ctx);
        setKnowledgeVersion((v) => v + 1);
        return r
          ? { kind: 'instant', result: { minutes: 2, text: r.text } }
          : { kind: 'error', text: 'Şu an senden bir şey isteyen yok.' };
      }
      case 'ceza': {
        if (parleyHandled()) return { kind: 'none' };
        // Ödülü koyan yerleşimin devriyesine de ödenebilir
        const sid = ctx.k.currentSettlement ?? (enc?.kind === 'patrol' ? (patrolProfile(enc.label)?.sid ?? null) : null);
        const text = sid ? payBounty(ctx.character, sid) : 'CEZA (motor): Ödülü ödemek için bir yerleşimin yönetimine ya da onun devriyesine gitmelisin.';
        if (sid && enc?.kind === 'patrol' && enc.hostile && !enc.fighting && bountyIn(ctx.character, sid) <= 0) {
          enc.hostile = false;
          enc.foes = [];
        }
        setKnowledgeVersion((v) => v + 1);
        return { kind: 'instant', result: { minutes: sid ? 30 : 0, text } };
      }
    }
  };

  /** Bir yerleşime git: izleyici modunda ya da oradaysan ekranı açar, değilsen yürür. */
  const goToCity = useCallback(
    (cityId: string, landmark: LandmarkId = 'overview') => {
      const k = knowledgeRef.current!;
      if (godModeRef.current || k.currentSettlement === cityId) {
        setInitialLandmarkId(landmark);
        setActiveCityId(cityId);
        return;
      }
      // Oyuncu modunda haritaya tıklayarak yürünmez; yürümek anlatıcıya söylenir.
    },
    []
  );

  const showCityButton = (cityId: string) => {
    if (godMode) return true;
    if (knowledge.visitedSettlements.has(cityId)) return true;
    const zone = mergedZones.find((z) => z.id === cityId);
    return !!zone && isZoneKnown(knowledge, zone);
  };

  const knowledgeView = useMemo<KnowledgeView>(
    () => ({
      godMode,
      knows: (id: string) => godMode || knowledgeRef.current!.met.has(id),
      meet: activeCityId
        ? (id: string) => {
            meetPerson(knowledgeRef.current!, id);
            setKnowledgeVersion((v) => v + 1);
          }
        : undefined,
      version: knowledgeVersion,
    }),
    [godMode, knowledgeVersion, activeCityId]
  );

  const hoveredZone = useMemo(
    () => mergedZones.find((z) => z.id === hoveredZoneId) ?? null,
    [mergedZones, hoveredZoneId]
  );

  const hexEnv = useMemo<WorldHexEnvironment>(
    () => buildWorldHexEnvironment(mapImage, mergedZones),
    [mapImage, mergedZones]
  );

  const hexEnvRef = useRef<WorldHexEnvironment>(hexEnv);
  useEffect(() => {
    hexEnvRef.current = hexEnv;
  }, [hexEnv]);

  // Load base world map & all feathered 3D patches (cities + roads) once
  useEffect(() => {
    const img = new Image();
    img.src = MAP_IMAGE_URL;
    img.onload = () => {
      try {
        waterFieldRef.current = buildWaterField(img);
      } catch {
        waterFieldRef.current = null;
      }
      setMapImage(img);
    };

    WALLED_CITIES.forEach((city) => {
      const pImg = new Image();
      pImg.src = city.patch.imageUrl;
      pImg.onload = () => {
        const feathered = buildFeatheredPatchCanvas(
          pImg,
          city.id,
          city.patch.featherEdges,
          city.patch.featherShape
        );
        setPatchCanvases((prev) => ({ ...prev, [city.id]: feathered }));
      };
    });

    NAMED_REGIONS.forEach((region) => {
      if (region.patch) {
        const pImg = new Image();
        pImg.src = region.patch.imageUrl;
        pImg.onload = () => {
          const feathered = buildFeatheredPatchCanvas(
            pImg,
            region.id,
            region.patch?.featherEdges,
            region.patch?.featherShape,
            region.patch?.corridorPath,
            region.patch?.corridorRadius
          );
          setPatchCanvases((prev) => ({ ...prev, [region.id]: feathered }));
        };
      }
      region.extraPatches?.forEach((extra, idx) => {
        const key = `${region.id}__extra_${idx}`;
        const eImg = new Image();
        eImg.src = extra.imageUrl;
        eImg.onload = () => {
          const feathered = buildFeatheredPatchCanvas(
            eImg,
            key,
            extra.featherEdges,
            extra.featherShape,
            extra.corridorPath,
            extra.corridorRadius
          );
          setPatchCanvases((prev) => ({ ...prev, [key]: feathered }));
        };
      });
    });
  }, []);

  // Pre-render hex grid onto offscreen canvas: omit interior lines inside all merged zones
  const getBaseGridCanvas = useCallback(() => {
    if (baseGridCanvasRef.current) {
      return baseGridCanvasRef.current;
    }

    const offscreen = document.createElement('canvas');
    offscreen.width = MAP_WIDTH;
    offscreen.height = MAP_HEIGHT;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return offscreen;

    // 1. Regular unmerged hexes
    ctx.beginPath();
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (hexKeyToZone.has(hexKey(col, row))) continue;
        const { x, y } = hexToCenter(col, row);
        const verts = getHexVertices(x, y, HEX_RADIUS);
        ctx.moveTo(verts[0][0], verts[0][1]);
        for (let i = 1; i < 6; i++) {
          ctx.lineTo(verts[i][0], verts[i][1]);
        }
        ctx.closePath();
      }
    }

    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(10, 16, 22, 0.34)';
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.stroke();

    // 2. Single unified outer boundary around each merged zone (no internal dividing hex lines)
    for (const zone of mergedZones) {
      traceMergedBoundary(ctx, zone.boundaryLoops);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.8;
      ctx.strokeStyle = 'rgba(10, 16, 22, 0.65)';
      ctx.stroke();

      ctx.lineWidth = 1.9;
      ctx.strokeStyle =
        zone.zoneType === 'city'
          ? zone.id === 'yesilkoru'
            ? 'rgba(134, 239, 172, 0.85)'
            : zone.id === 'camliyuva'
              ? 'rgba(251, 146, 60, 0.88)'
              : 'rgba(253, 224, 71, 0.8)'
          : zone.zoneType === 'village'
            ? 'rgba(253, 230, 138, 0.86)'
            : zone.zoneType === 'farmland'
              ? 'rgba(190, 242, 100, 0.82)'
              : zone.zoneType === 'river'
                ? 'rgba(56, 189, 248, 0.88)'
                : zone.zoneType === 'lair'
                  ? 'rgba(248, 113, 113, 0.84)'
                  : 'rgba(251, 191, 114, 0.82)';
      ctx.stroke();
    }

    baseGridCanvasRef.current = offscreen;
    return offscreen;
  }, [hexKeyToZone, mergedZones]);

  const computeWorldTransform = useCallback(
    (viewW: number, viewH: number, targetZoom = zoom, targetPan = pan) => {
      const fitScale = Math.max(viewW / MAP_WIDTH, viewH / MAP_HEIGHT);
      const scale = fitScale * targetZoom;
      const offsetX = (viewW - MAP_WIDTH * scale) / 2 + targetPan.x;
      const offsetY = (viewH - MAP_HEIGHT * scale) / 2 + targetPan.y;
      return { scale, offsetX, offsetY, fitScale };
    },
    [zoom, pan]
  );

  const clampPan = useCallback(
    (nextPan: { x: number; y: number }, targetZoom: number) => {
      const stage = stageRef.current;
      if (!stage) return { x: 0, y: 0 };
      const viewW = stage.clientWidth;
      const viewH = stage.clientHeight;
      const fitScale = Math.max(viewW / MAP_WIDTH, viewH / MAP_HEIGHT);
      const scaledW = MAP_WIDTH * fitScale * targetZoom;
      const scaledH = MAP_HEIGHT * fitScale * targetZoom;
      // Harita alanı her zaman dolu kalsın: kenarın ötesine (siyah boşluğa) kaydırılamaz
      const maxX = Math.max(0, (scaledW - viewW) / 2);
      const maxY = Math.max(0, (scaledH - viewH) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextPan.x)),
        y: Math.max(-maxY, Math.min(maxY, nextPan.y)),
      };
    },
    []
  );

  // Haritayı karaktere ortalar. Yan panel haritanın üstünde duruyorsa (geniş/alt düzen) karakter,
  // panelin altında kalmasın diye haritanın görünen kısmının ortasına alınır.
  const centerOnPlayer = useCallback(
    (z: number) => {
      const stage = stageRef.current;
      const k = knowledgeRef.current;
      if (!stage || !k || stage.clientWidth === 0) return false;
      const viewW = stage.clientWidth;
      const viewH = stage.clientHeight;
      const sr = stage.getBoundingClientRect();
      const side = sideRef.current?.getBoundingClientRect();
      const coveredRight = side && side.left > sr.left && side.left < sr.right ? sr.right - side.left : 0;
      const scale = Math.max(viewW / MAP_WIDTH, viewH / MAP_HEIGHT) * z;
      const targetX = (viewW - coveredRight) / 2;
      const targetY = viewH / 2;
      const p = {
        x: targetX - k.x * scale - (viewW - MAP_WIDTH * scale) / 2,
        y: targetY - k.y * scale - (viewH - MAP_HEIGHT * scale) / 2,
      };
      setZoom(z);
      setPan(clampPan(p, z));
      return true;
    },
    [clampPan]
  );
  const centerOnPlayerRef = useRef(centerOnPlayer);
  centerOnPlayerRef.current = centerOnPlayer;

  // Oyuncu modunda açılışta haritayı karaktere yaklaştır
  const focusedOnceRef = useRef(false);
  useEffect(() => {
    if (focusedOnceRef.current || godMode) return;
    if (centerOnPlayer(2.4)) focusedOnceRef.current = true;
  }, [godMode, centerOnPlayer, mapImage]);

  const drawWorldMap = useCallback((
    waterSec: number,
    trafficSec: number,
    flickerSec: number,
    gameMinutes: number
  ) => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const cssW = stage.clientWidth;
    const cssH = stage.clientHeight;
    if (cssW === 0 || cssH === 0) return;
    // Tuval piksel sayısına üst sınır: 1440p/4K ekranda tam çözünürlükte her kare çizmek çok pahalı.
    const quality = renderQualityRef.current;
    const maxPx = quality === 'yuksek' ? 8_300_000 : quality === 'dengeli' ? 2_100_000 : 1_000_000;
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(maxPx / (cssW * cssH)));

    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0d1317';
    ctx.fillRect(0, 0, cssW, cssH);

    const { scale, offsetX, offsetY } = computeWorldTransform(cssW, cssH);
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // 1. Base untouched terrain map
    if (mapImage && mapImage.complete && mapImage.naturalWidth > 0) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = quality === 'performans' ? 'low' : quality === 'dengeli' ? 'medium' : 'high';
      ctx.drawImage(mapImage, 0, 0, MAP_WIDTH, MAP_HEIGHT);
    }

    // 2. Seamlessly integrated 3D cities
    for (const city of WALLED_CITIES) {
      drawMapPatch(ctx, city.patch, patchCanvases[city.id] ?? null);
    }

    // 3. Seamlessly integrated 3D roads & regional features
    for (const region of NAMED_REGIONS) {
      if (region.patch) {
        drawMapPatch(ctx, region.patch, patchCanvases[region.id] ?? null);
      }
      region.extraPatches?.forEach((extra, idx) => {
        const key = `${region.id}__extra_${idx}`;
        drawMapPatch(ctx, extra, patchCanvases[key] ?? null);
      });
    }

    const hourFloat = (gameMinutes % (24 * 60)) / 60;
    const lighting = getDayNightLighting(hourFloat);
    const god = godMode;
    const kn = knowledgeRef.current!;
    // Oyuncu modunda yalnızca gördüğün ya da duyduğun kamplar haritada
    const goblinCamps = god
      ? economyRef.current.goblinCamps
      : economyRef.current.goblinCamps.filter((c) => kn.knownCamps.has(c.id));
    const withSight = (fn: () => void) => {
      if (god) return fn();
      ctx.save();
      clipToSight(ctx, kn);
      fn();
      ctx.restore();
    };

    // 3a. Live animated coastal crashing surf, lake wavelets & painted sea sparkles
    if (mapImage && mapImage.complete && mapImage.naturalWidth > 0) {
      drawAnimatedWater(ctx, waterFieldRef.current, waterSec);
    }

    // 3a2. Temporary satellite Goblin Camps & walking-distance threat radius
    if (goblinCamps.length > 0) {
      drawGoblinCampThreatRings(ctx, goblinCamps, hoveredCampId, gridVisible);
      drawGoblinCampsDaylight(ctx, goblinCamps, waterSec, hoveredCampId);
    }

    // 3b. Live animated merchant caravans, carts, walkers & lake boats
    withSight(() => drawAnimatedCaravans(ctx, trafficSec, 0));

    // 3c. Coastal seabird flock soaring over the eastern sea stack & cliff headland
    drawAnimatedSeabirds(ctx, waterSec);

    // 3c2. Rural workers, roaming wildlife herds & seasonal weather/road effects
    const fx = fxMemRef.current;
    updateFxMemory(
      fx,
      { weather: economyRef.current.weather, season: economyRef.current.lastSeason, hour: hourFloat },
      performance.now() / 1000
    );
    if (atmosphereVisible) {
      // Mevsim tonu (kışın kar örtüsü, sonbaharda kızıl yapraklar) ve kötü havanın karartması
      drawSeasonGrade(ctx, fx, MAP_WIDTH, MAP_HEIGHT, lighting, 1);
      drawRuralWorkers(ctx, economyRef.current, waterSec);
      withSight(() => {
        drawWildlifeAnimals(ctx, economyRef.current.wildlifeGroups, waterSec, lighting, economyRef.current.nature);
        drawTravelers(ctx, economyRef.current, waterSec, lighting.lanternIntensity);
        drawSettlementSignals(ctx, economyRef.current, waterSec, fx.wind, lighting);
        drawWildfire(ctx, economyRef.current, waterSec, fx.wind);
      });
    }

    // 3d. Soft drifting cloud shadows sweeping organically across terrain, water & settlements
    drawCloudShadows(ctx, cloudFieldRef.current, lighting);
    if (atmosphereVisible) {
      drawFog(ctx, fx, MAP_WIDTH, MAP_HEIGHT, waterSec, lighting, { banks: 22, strength: 0.75 });
    }

    // 3e. Smooth dawn / golden sunset / luminous moonlit-night grading & warm settlement lights
    drawWorldDayNightAtmosphere(ctx, MAP_WIDTH, MAP_HEIGHT, lighting, flickerSec);

    // 3f. Emit only warm lantern halos on moving caravans, carts & goblin campfires above the night wash
    if (lighting.lanternIntensity > 0.05) {
      withSight(() => drawAnimatedCaravans(ctx, trafficSec, lighting.lanternIntensity, true));
      if (goblinCamps.length > 0) {
        drawGoblinCampsNightGlow(ctx, goblinCamps, lighting.lanternIntensity, flickerSec);
      }
    }

    // 3g. Live Altınova Adventurer Parties marching on quests or retreating across the map
    withSight(() =>
      drawAdventurerParties(
        ctx,
        economyRef.current.guild.parties,
        economyRef.current.guild.quests,
        gameMinutes,
        hoveredPartyId,
        lighting.lanternIntensity,
        waterSec
      )
    );

    // 3h. Harita sisi: bilinmeyen arazi bulutla kaplı; görüş dışı bilinen arazi hafifçe kararır
    if (!god) {
      drawSightVignette(ctx, kn);
      if (!fogRef.current || fogRef.current.terrainVersion !== kn.terrainVersion) {
        fogRef.current = { canvas: buildFogCanvas(kn), terrainVersion: kn.terrainVersion };
      }
      drawFogOfWar(ctx, fogRef.current.canvas, waterSec);
    }
    const chNow = characterRef.current;
    const actNow = activeActionRef.current;
    drawPlayerAvatar(ctx, kn, waterSec, lighting.lanternIntensity, {
      name: chNow?.name,
      race: chNow?.race,
      gender: chNow?.gender,
      armor: chNow?.armor,
      barefoot: chNow?.barefoot,
      captive: !!chNow?.captive,
      activity: actNow ? (actNow.kind === 'walk' ? 'walk' : actNow.kind) : 'idle',
      headingX: actNow?.kind === 'walk' ? actNow.dx : undefined,
      headingY: actNow?.kind === 'walk' ? actNow.dy : undefined,
      partyCount: partyMembers().length,
    });

    const getLiveZoneSubtitle = (zone: MergedMapZone): string | undefined => {
      const zoneSummary = hexEnvRef.current.zoneSummaries.get(zone.id);
      if (zone.city) {
        if (!god && !kn.visitedSettlements.has(zone.city.id)) return 'Henüz girmedin';
        const sim = economyRef.current.settlements[zone.city.id as SettlementId];
        if (!sim) return undefined;
        const popLabel = zone.city.populationUnit
          ? `${sim.population.toLocaleString('tr-TR')} ${zone.city.populationUnit}`
          : `${sim.population.toLocaleString('tr-TR')} Nüfus`;
        const areaText = zoneSummary
          ? ` · ${zoneSummary.areaKm2.toFixed(0)} km²`
          : '';
        return `${popLabel} · ${zone.city.race}${areaText}`;
      }
      if (zoneSummary) {
        return `${zoneSummary.areaKm2.toFixed(0)} km² · ${zone.subtitle}`;
      }
      return undefined;
    };

    // 4. When grid is CLOSED: zero grid lines, strictly show hover name cleanly ABOVE the hovered location
    if (!gridVisible) {
      if (hoveredZone) {
        drawZoneFloatingLabel(ctx, hoveredZone, true, getLiveZoneSubtitle(hoveredZone));
      } else if (hoveredCampId !== null) {
        const hoveredCamp = goblinCamps.find((c) => c.id === hoveredCampId);
        if (hoveredCamp) {
          drawGoblinCampFloatingLabel(ctx, hoveredCamp);
        }
      }
    }

    // 5. When grid is OPEN: show unified merged territories & hex selection overlay
    if (gridVisible) {
      ctx.drawImage(getBaseGridCanvas(), 0, 0);

      // Selected regular hexes
      if (selectedHexes.size > 0) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.36)';
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.92)';
        ctx.lineWidth = 2;

        for (const key of selectedHexes) {
          const { col, row } = parseHexKey(key);
          const { x, y } = hexToCenter(col, row);
          drawHexPath(ctx, x, y, HEX_RADIUS - 0.6);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Selected merged territories (highlighted as unified regions)
      for (const zone of mergedZones) {
        if (selectedZoneIds.has(zone.id)) {
          ctx.save();
          traceMergedBoundary(ctx, zone.boundaryLoops);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
          ctx.fill('evenodd');
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.96)';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Box selection preview
      if (boxPreview) {
        const previewHits = getHexesInRect(
          boxPreview.startX,
          boxPreview.startY,
          boxPreview.currentX,
          boxPreview.currentY
        );

        const touchedZones = new Set<string>();

        ctx.fillStyle =
          boxPreview.mode === 'add'
            ? 'rgba(56, 189, 248, 0.32)'
            : 'rgba(248, 113, 113, 0.34)';
        ctx.strokeStyle =
          boxPreview.mode === 'add'
            ? 'rgba(125, 211, 252, 0.9)'
            : 'rgba(252, 165, 165, 0.9)';
        ctx.lineWidth = 1.6;

        for (const hex of previewHits) {
          const k = hexKey(hex.col, hex.row);
          const z = hexKeyToZone.get(k);
          if (z) {
            touchedZones.add(z.id);
            continue;
          }
          const { x, y } = hexToCenter(hex.col, hex.row);
          drawHexPath(ctx, x, y, HEX_RADIUS - 0.6);
          ctx.fill();
          ctx.stroke();
        }

        for (const zone of mergedZones) {
          if (!touchedZones.has(zone.id)) continue;
          ctx.save();
          traceMergedBoundary(ctx, zone.boundaryLoops);
          ctx.fill('evenodd');
          ctx.lineJoin = 'round';
          ctx.lineWidth = 2.6;
          ctx.stroke();
          ctx.restore();
        }

        const rx = Math.min(boxPreview.startX, boxPreview.currentX);
        const ry = Math.min(boxPreview.startY, boxPreview.currentY);
        const rw = Math.abs(boxPreview.currentX - boxPreview.startX);
        const rh = Math.abs(boxPreview.currentY - boxPreview.startY);

        ctx.save();
        ctx.fillStyle =
          boxPreview.mode === 'add'
            ? 'rgba(56, 189, 248, 0.12)'
            : 'rgba(248, 113, 113, 0.12)';
        ctx.strokeStyle =
          boxPreview.mode === 'add'
            ? 'rgba(186, 230, 253, 0.95)'
            : 'rgba(254, 202, 202, 0.95)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([10, 6]);
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      }

      // Hover highlight while grid is open
      if (!boxPreview) {
        if (hoveredZone) {
          ctx.save();
          traceMergedBoundary(ctx, hoveredZone.boundaryLoops);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
          ctx.fill('evenodd');
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.95)';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.restore();

          drawZoneFloatingLabel(
            ctx,
            hoveredZone,
            true,
            getLiveZoneSubtitle(hoveredZone)
          );
        } else if (hoveredKey) {
          const { col, row } = parseHexKey(hoveredKey);
          const { x, y } = hexToCenter(col, row);
          drawHexPath(ctx, x, y, HEX_RADIUS - 0.5);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
      }
    }

    ctx.restore();

    // 6. Yağmur, kar ve şimşek ekranın önünde (yakınlaştırmadan bağımsız)
    if (atmosphereVisible) {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawPrecipitation(ctx, fx, cssW, cssH, waterSec, lighting);
      drawLightning(ctx, fx, cssW, cssH, waterSec, false);
      ctx.restore();
    }
  }, [
    mapImage,
    patchCanvases,
    gridVisible,
    hoveredZone,
    hoveredCampId,
    hoveredPartyId,
    selectedHexes,
    selectedZoneIds,
    mergedZones,
    hexKeyToZone,
    hoveredKey,
    boxPreview,
    computeWorldTransform,
    getBaseGridCanvas,
    godMode,
  ]);

  const drawWorldMapRef = useRef(drawWorldMap);
  const mapDirtyRef = useRef(true);
  useEffect(() => {
    drawWorldMapRef.current = drawWorldMap;
    mapDirtyRef.current = true;
  }, [drawWorldMap]);
  useEffect(() => {
    renderQualityRef.current = look.quality;
    mapDirtyRef.current = true;
  }, [look.quality]);
  // F3: FPS / kare süresi göstergesi (React'e dokunmadan doğrudan DOM'a yazılır)
  const perfBoxRef = useRef<HTMLDivElement | null>(null);
  const perfOnRef = useRef(false);

  const activeCityIdRef = useRef(activeCityId);
  useEffect(() => {
    activeCityIdRef.current = activeCityId;
  }, [activeCityId]);

  // Master simulation loop: advances in-game Year/Day/Hour continuously across both World Map & City Views
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();
    let lastShownIntMin = Math.floor(gameMinutesRef.current);
    let wasRunning = false;
    let lastDrawNow = 0;
    let pfFrames = 0, pfDraws = 0, pfDrawMs = 0, pfTickMs = 0, pfMaxGap = 0, pfStart = performance.now();

    const tick = (now: number) => {
      const tickStart = performance.now();
      if (perfOnRef.current) pfMaxGap = Math.max(pfMaxGap, now - lastNow);
      const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;

      // İzleyici modunda hız düğmeleri; oyuncu modunda yalnızca eylemlerin biriktirdiği süre akar.
      let advance = 0;
      if (godModeRef.current) {
        advance = dt * BASE_MINUTES_PER_REAL_SEC * gameSpeedRef.current;
      } else if (activeActionRef.current) {
        const act = activeActionRef.current;
        advance = dt * ACTION_TIME_RATE;
        if (act.kind !== 'walk') advance = Math.min(advance, Math.max(0, act.limit - act.elapsed));
        else if (act.limit != null) advance = Math.min(advance, Math.max(0.01, act.limit - act.elapsed + 0.01));
      } else if (advanceBudgetRef.current > 0) {
        advance = Math.min(advanceBudgetRef.current, dt * ACTION_TIME_RATE);
        advanceBudgetRef.current -= advance;
        if (advanceBudgetRef.current < 1e-6) advanceBudgetRef.current = 0;
      }
      const running = !godModeRef.current && (advanceBudgetRef.current > 0 || !!activeActionRef.current);
      if (running !== wasRunning) {
        wasRunning = running;
        setTimeRunning(running);
      }
      if (advance <= 0) {
        // Zaman dururken de su kıpırdar, fenerler titrer
        waterAnimSecRef.current += dt * 0.75;
        flickerSecRef.current += dt;
      }
      if (advance > 0) {
        const spd = dt > 0 ? advance / (dt * BASE_MINUTES_PER_REAL_SEC) : 1;
        gameMinutesRef.current += advance;
        const waterScale = Math.min(2.2, 0.75 + spd * 0.25);
        const trafficScale = spd < 1.5 ? 1.0 : spd < 6 ? 1.8 : spd < 100 ? 5.2 : 12.0;
        const cloudScale = spd < 1.5 ? 1.0 : spd < 6 ? 1.7 : spd < 100 ? 4.6 : 11.0;
        waterAnimSecRef.current += dt * waterScale;
        trafficAnimSecRef.current += dt * trafficScale;
        flickerSecRef.current += dt;
        stepCloudShadowField(cloudFieldRef.current, dt * cloudScale);

        const nextIntMin = Math.floor(gameMinutesRef.current);
        if (nextIntMin !== lastShownIntMin) {
          lastShownIntMin = nextIntMin;
          setDisplayedMinutes(nextIntMin);
        }

        if (stepWorldEconomy(economyRef.current, gameMinutesRef.current)) {
          setEconomyVersion((v) => v + 1);
        }

        // Oyuncu: beden ve süreli eylem (yürüyüş, dinlenme, uyku)
        if (!godModeRef.current) {
          const act = activeActionRef.current;
          const activity: Activity = !act ? 'idle' : act.kind === 'walk' ? 'walk' : act.kind;
          const cal = getGameCalendar(gameMinutesRef.current);
          const ch = characterRef.current;
          const kn0 = knowledgeRef.current!;
          const inLodging = restsWell(ch, kn0, gameMinutesRef.current);
          const env = { activity, cal, weather: economyRef.current.weather, inLodging, indoors: !!kn0.currentSettlement && !ch.captive };
          const body = bodyMods(ch, env);
          const crossed = stepNeeds(ch.needs, advance, activity, body.mods, body.recovery);
          const hn = stepHealth(ch, advance, env, gameMinutesRef.current);
          if (hn) {
            // Açlık ya da susuzluktan can kaybı yürüyüşü durdurur
            if (act?.kind === 'walk' && /zayıflıyor|tüketti/.test(hn)) act.bodyStop = hn;
            else narratorSession.engineNote(hn);
          }
          if (body.coldNote && act?.kind === 'sleep' && act.elapsed + advance >= act.limit - 1e-6) narratorSession.engineNote(body.coldNote);
          // Saat başı: esaret, üstlenilen işler, lonca ilanı, partideki sakinler
          const hourNow = Math.floor(gameMinutesRef.current / 60);
          if (hourNow !== lastHourRef.current) {
            const hrs = lastHourRef.current < 0 ? 1 : Math.min(48, hourNow - lastHourRef.current);
            lastHourRef.current = hourNow;
            const wctx = { k: kn0, economy: economyRef.current, zones: mergedZones, character: ch, minutes: gameMinutesRef.current };
            const cn = stepCaptivity(wctx, hrs);
            if (cn) {
              narratorSession.engineNote(cn);
              setKnowledgeVersion((v) => v + 1);
            }
            for (const n of stepPlayerQuests(economyRef.current, ch, gameMinutesRef.current)) narratorSession.engineNote(n);
            for (const n of stepPlayerLeverage({ k: kn0, economy: economyRef.current, character: ch, minutes: gameMinutesRef.current })) narratorSession.engineNote(n);
            const sn = stepStorage(ch, gameMinutesRef.current);
            if (sn) narratorSession.engineNote(sn);
            const gn = stepGuildPlayer(kn0, economyRef.current, gameMinutesRef.current);
            if (gn) narratorSession.engineNote(gn);
            syncPartyResidents(economyRef.current, gameMinutesRef.current);
            const ps = stepProgress({ k: kn0, economy: economyRef.current, character: ch, minutes: gameMinutesRef.current, busy: !!getEncounter() || !!ch.captive || !!economyRef.current.custody }, hrs);
            for (const n of ps.notes) narratorSession.engineNote(n);
            // Hikâye yönetmeni: bekleyen sahnenin repliklerini yerel YZ cilalar (kapalıysa motorun repliği kalır)
            if (storyAiEnabled() && storyNeedsPolish(ch, economyRef.current)) {
              void polishStoryLines(ch, async (system, user) =>
                (await ollamaChat(loadModelName(), [{ role: 'system', content: system }, { role: 'user', content: user }], { schema: STORY_POLISH_SCHEMA, think: false, numCtx: 4096 })).content,
                economyRef.current
              );
            }
            if (ps.encounter) {
              forceEncounter(ps.encounter);
              soundEngine.playSfx(ps.encounter.kind === 'beast' ? 'beast_growl' : 'combat_alert');
              advanceBudgetRef.current = 0;
              if (activeActionRef.current) finishActionRef.current(`Tehlike! ${ps.encounter.label}.`);
              else narratorSession.requestNarration();
            }
          }
          let stopReason: string | null = null;
          for (const c of crossed) {
            const note = crossingNote(c.id, c.level);
            // Yürürken hafif uyarı yolu kesmez, yalnızca yol anlatımına karışır; tehlikeli seviyede durulur
            if (act?.kind === 'walk') {
              if (c.level >= 90) act.bodyStop ??= note;
              else narratorSession.engineNote(`${note.replace(' dinlenmen gerek.', ' yine de yürümeyi sürdürdün.')} (Yolda oldu; durmadın.)`, false);
            }
            else if (act?.kind === 'sleep' && c.level >= 90 && (c.id === 'aclik' || c.id === 'susuzluk')) stopReason = stopReason ?? `${note} Uyandın.`;
            else narratorSession.engineNote(note);
          }
          // Yola yeni çıkılmışsa birkaç adım atılır, sonra durulur (yoksa hiç yürümeden "durdun" olurdu)
          if (act?.kind === 'walk' && act.bodyStop && act.elapsed >= 20) stopReason = `${act.bodyStop} Durdun.`;
          const isWalkingNow = act?.kind === 'walk' && !stopReason;
          if (isWalkingNow) {
            const phWalk = pixelToHex(kn0.x, kn0.y);
            const cellWalk = phWalk ? hexEnvRef.current.cells.get(hexKey(phWalk.col, phWalk.row)) : undefined;
            const stealth = isStealth(ch);
            const surface = resolveFootstepSurface({
              settlementId: kn0.currentSettlement,
              landmarkId: kn0.currentSettlement ? getPlace(kn0) : null,
              terrain: cellWalk?.terrain,
              forestCover: cellWalk?.forestCover,
              weather: economyRef.current.weather,
              season: cal.season,
            });
            footstepCooldownRef.current -= dt;
            if (footstepCooldownRef.current <= 0) {
              soundEngine.playFootstep(surface, { stealth, barefoot: ch.barefoot });
              footstepCooldownRef.current = stealth ? 0.78 : surface === 'mud' || surface === 'snow' ? 0.64 : 0.56;
            }
          } else {
            footstepCooldownRef.current = 0.05;
          }
          if (act && !stopReason) {
            if (act.kind === 'walk') {
              const out = advanceWalk(makeActionCtxRef.current(), act, advance);
              if (out.diceLog) {
                soundEngine.playSfx('dice', 0.55);
                narratorSession.addLog('dice', out.diceLog, { success: !out.diceLog.includes(': 1') });
              }
              if (out.stop) stopReason = out.stop;
            } else {
              act.elapsed += advance;
              if (act.elapsed >= act.limit - 1e-6) stopReason = act.kind === 'sleep' ? 'Uyandın.' : 'Dinlenmen bitti.';
            }
          }
          if (act && stopReason) finishActionRef.current(stopReason);

          // Parti: yoldaşların kararları, korkuları, ilişkileri ve karşılaşmalar
          const pr = stepParty(makePartyWorldRef.current(activity), advance);
          if (pr.dice.length) soundEngine.playSfx('dice', 0.55);
          for (const d of pr.dice) narratorSession.addLog('dice', d.text, { success: d.success });
          for (const n of pr.notes) narratorSession.engineNote(n);
          const pe = takePendingEncounter();
          if (pe) {
            forceEncounter(pe);
            soundEngine.playSfx(pe.kind === 'beast' ? 'beast_growl' : 'combat_alert');
          }
          if (pr.interrupt || pe) {
            advanceBudgetRef.current = 0;
            if (activeActionRef.current) finishActionRef.current(pr.interrupt ?? 'Durdun.');
            else narratorSession.requestNarration();
          }
        }
      }

      // Oyuncu bilgisi: yürüyüş, görüş, tanık olunan olaylar, duyulan söylentiler
      const kn = knowledgeRef.current;
      if (kn) {
        const prevSettlement = kn.currentSettlement;
        if (stepPlayerKnowledge(kn, economyRef.current, gameMinutesRef.current, mergedZones, settlementNames)) {
          setKnowledgeVersion(kn.version);
        }
        // Oyuncu bir şehre girince şehrin yakın ekranı açılır, çıkınca kapanır
        if (!godModeRef.current && kn.currentSettlement !== prevSettlement) {
          const entered = kn.currentSettlement;
          if (entered && WALLED_CITIES.some((c) => c.id === entered)) {
            setInitialLandmarkId('overview');
            setActiveCityId(entered);
          } else if (prevSettlement && activeCityIdRef.current === prevSettlement) {
            setActiveCityId(null);
          }
        }
        if (kn.interrupt) {
          const msg = kn.interrupt;
          kn.interrupt = null;
          if (!godModeRef.current) {
            advanceBudgetRef.current = 0;
            if (activeActionRef.current) finishActionRef.current(msg);
            else narratorSession.engineNote(msg);
            setKnowledgeVersion(kn.version);
          }
        }
      }

      if (!activeCityIdRef.current) {
        if (now - ambientSyncMsRef.current >= 250) {
          ambientSyncMsRef.current = now;
          const calNow = getGameCalendar(gameMinutesRef.current);
          if (!gameReadyRef.current) {
            soundEngine.setAmbient({
              scene: 'silent',
              weather: economyRef.current.weather,
              night: calNow.phase === 'night',
              season: calNow.season,
              intensity: 0,
            });
          } else if (godModeRef.current) {
            soundEngine.setAmbient({
              scene: 'plains',
              weather: economyRef.current.weather,
              night: calNow.phase === 'night',
              season: calNow.season,
              intensity: 0.35,
            });
          } else if (kn) {
            const actNow = activeActionRef.current;
            const resting = actNow?.kind === 'rest' || actNow?.kind === 'sleep';
            const phAmb = pixelToHex(kn.x, kn.y);
            const cellAmb = phAmb ? hexEnvRef.current.cells.get(hexKey(phAmb.col, phAmb.row)) : undefined;
            const sidAmb = kn.currentSettlement as SettlementId | null;
            const scene = sidAmb
              ? landmarkToAmbientScene(sidAmb, getPlace(kn))
              : wildernessToAmbientScene({
                  terrain: cellAmb?.terrain,
                  forestCover: cellAmb?.forestCover,
                  resting,
                });
            soundEngine.setAmbient({
              scene,
              weather: economyRef.current.weather,
              night: calNow.phase === 'night',
              season: calNow.season,
              festival: !!(sidAmb && economyRef.current.settlements[sidAmb]?.festival),
              intensity: 1,
            });
          }
        }
        // Zaman dururken (yalnızca su/fener kıpırtısı) haritayı ~30 fps çiz; zaman akarken ya da
        // kaydırma/yakınlaştırma/hover gibi bir değişiklik olunca hemen çiz. Menüler akıcı kalsın diye.
        if (advance > 0 || mapDirtyRef.current || now - lastDrawNow >= 33) {
          mapDirtyRef.current = false;
          lastDrawNow = now;
          const d0 = performance.now();
          drawWorldMapRef.current(
            waterAnimSecRef.current,
            trafficAnimSecRef.current,
            flickerSecRef.current,
            gameMinutesRef.current
          );
          pfDrawMs += performance.now() - d0;
          pfDraws++;
        }
      }

      if (perfOnRef.current) {
        pfFrames++;
        pfTickMs += performance.now() - tickStart;
        const span = now - pfStart;
        if (span >= 500 && perfBoxRef.current) {
          const c = canvasRef.current;
          perfBoxRef.current.textContent =
            `${Math.round((pfFrames * 1000) / span)} fps · çizim ${(pfDrawMs / Math.max(1, pfDraws)).toFixed(1)} ms · ` +
            `kare ${(pfTickMs / pfFrames).toFixed(1)} ms · en uzun ara ${pfMaxGap.toFixed(0)} ms · ` +
            `tuval ${c ? `${c.width}×${c.height}` : '-'} · dpr ${window.devicePixelRatio}`;
          pfFrames = pfDraws = 0;
          pfDrawMs = pfTickMs = pfMaxGap = 0;
          pfStart = now;
        }
      } else {
        pfStart = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Yazı yazılırken (input, textarea, select, contentEditable) kısayollar çalışmasın
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.code === 'Space' && godModeRef.current) {
        e.preventDefault();
        setGameSpeed((prev) => (prev === 0 ? 1 : 0));
        return;
      }
      if (e.key === 'F3') {
        e.preventDefault();
        perfOnRef.current = !perfOnRef.current;
        if (perfBoxRef.current) {
          perfBoxRef.current.style.display = perfOnRef.current ? 'block' : 'none';
          perfBoxRef.current.textContent = 'ölçülüyor...';
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // "/" ya da Enter: anlatıcının yazma kutusuna geç (oyuncu modunda)
      if ((e.key === '/' || e.key === 'Enter') && !godModeRef.current) {
        const box = document.querySelector<HTMLTextAreaElement>('textarea[data-anlatici-giris]');
        if (box && !box.disabled) {
          e.preventDefault();
          box.focus();
          return;
        }
      }
      // Esc: açık olan geçici paneli kapat (ayarlar, lonca panosu, bölge incelemesi); şehir görünümü kendi Esc'ini dinler
      if (e.key === 'Escape') {
        if (settingsOpenRef.current) setSettingsOpen(false);
        else if (guildDrawerOpenRef.current) setGuildDrawerOpen(false);
        else if (shortcutHelpRef.current) setShortcutHelp(false);
        return;
      }
      if (e.key === '?') {
        setShortcutHelp((v) => !v);
        return;
      }
      if (activeCityId) return;
      if (e.key === 'g' || e.key === 'G') {
        setGridVisible((v) => !v);
      }
      // M: haritayı karaktere ortala (oyuncu modunda)
      if ((e.key === 'm' || e.key === 'M') && !godModeRef.current) {
        centerOnPlayerRef.current(2.4);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCityId]);

  const clientToMapPoint = useCallback(
    (clientX: number, clientY: number) => {
      const stage = stageRef.current;
      if (!stage) return null;
      const rect = stage.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const { scale, offsetX, offsetY } = computeWorldTransform(
        rect.width,
        rect.height
      );
      return {
        x: (sx - offsetX) / scale,
        y: (sy - offsetY) / scale,
      };
    },
    [computeWorldTransform]
  );

  const findZoneAtPoint = useCallback(
    (mx: number, my: number): MergedMapZone | null => {
      for (const zone of mergedZones) {
        if (isPointInsideMergedZone(zone, mx, my)) {
          return zone;
        }
      }
      return null;
    },
    [mergedZones]
  );

  const applyBrushSegment = useCallback(
    (
      from: { x: number; y: number },
      to: { x: number; y: number },
      mode: 'add' | 'remove'
    ) => {
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const step = HEX_RADIUS * 0.4;
      const steps = Math.max(1, Math.ceil(dist / step));
      const touchedHexes = new Set<string>();

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = from.x + (to.x - from.x) * t;
        const y = from.y + (to.y - from.y) * t;
        const hex = pixelToHex(x, y);
        if (hex) {
          const k = hexKey(hex.col, hex.row);
          if (!hexKeyToZone.has(k)) {
            touchedHexes.add(k);
          }
        }
      }

      if (touchedHexes.size === 0) return;

      setSelectedHexes((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const key of touchedHexes) {
          if (mode === 'add' && !next.has(key)) {
            next.add(key);
            changed = true;
          } else if (mode === 'remove' && next.has(key)) {
            next.delete(key);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    },
    [hexKeyToZone]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientToMapPoint(e.clientX, e.clientY);
    if (!pt) return;

    if (e.button === 1 || (!gridVisible && e.button === 0)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
        moved: false,
      };
      return;
    }

    if (!gridVisible) return;
    if (e.button !== 0 && e.button !== 2) return;

    e.currentTarget.setPointerCapture(e.pointerId);

    const isRightClick = e.button === 2;
    const useBoxMode = tool === 'box' || e.shiftKey;

    if (useBoxMode) {
      const mode: 'add' | 'remove' = isRightClick || e.altKey ? 'remove' : 'add';
      const boxState: BoxDragState = {
        startX: pt.x,
        startY: pt.y,
        currentX: pt.x,
        currentY: pt.y,
        mode,
      };
      boxDragRef.current = boxState;
      setBoxPreview(boxState);
      return;
    }

    const hit = pixelToHex(pt.x, pt.y);
    if (!hit) return;

    const key = hexKey(hit.col, hit.row);
    const mergedZone = hexKeyToZone.get(key);

    if (mergedZone) {
      setSelectedZoneIds((prev) => {
        const next = new Set(prev);
        if (isRightClick || next.has(mergedZone.id)) {
          next.delete(mergedZone.id);
        } else {
          next.add(mergedZone.id);
        }
        return next;
      });
      return;
    }

    const mode: 'add' | 'remove' =
      isRightClick || selectedHexes.has(key) ? 'remove' : 'add';

    dragModeRef.current = mode;
    lastPointRef.current = pt;
    applyBrushSegment(pt, pt, mode);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panDragRef.current) {
      const drag = panDragRef.current;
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

    const pt = clientToMapPoint(e.clientX, e.clientY);
    if (!pt) return;

    if (!gridVisible) {
      const kn = knowledgeRef.current!;
      const hitPartyRaw = findHoveredParty(
        economyRef.current.guild.parties,
        gameMinutesRef.current,
        pt.x,
        pt.y
      );
      const hitParty = hitPartyRaw && (godMode || isInSight(kn, pt.x, pt.y)) ? hitPartyRaw : null;
      setHoveredPartyId(hitParty ? hitParty.id : null);
      setPartyHoverPos(hitParty ? { x: e.clientX, y: e.clientY } : null);

      const hitZoneRaw = findZoneAtPoint(pt.x, pt.y);
      const hitZone = hitZoneRaw && (godMode || isZoneKnown(kn, hitZoneRaw)) ? hitZoneRaw : null;
      setHoveredZoneId(hitZone ? hitZone.id : null);
      if (hitZone || hitParty) {
        setHoveredCampId(null);
      } else {
        const hitCamp = findHoveredGoblinCamp(
          godMode
            ? economyRef.current.goblinCamps
            : economyRef.current.goblinCamps.filter((c) => kn.knownCamps.has(c.id)),
          pt.x,
          pt.y
        );
        setHoveredCampId(hitCamp ? hitCamp.id : null);
      }
      return;
    }

    if (boxDragRef.current) {
      const updated: BoxDragState = {
        ...boxDragRef.current,
        currentX: pt.x,
        currentY: pt.y,
      };
      boxDragRef.current = updated;
      setBoxPreview(updated);
      return;
    }

    const hit = pixelToHex(pt.x, pt.y);
    if (hit) {
      const key = hexKey(hit.col, hit.row);
      const mergedZone = hexKeyToZone.get(key);
      if (mergedZone) {
        setHoveredZoneId(mergedZone.id);
        setHoveredKey(null);
        setHoveredCampId(null);
      } else {
        setHoveredZoneId(null);
        setHoveredKey(key);
        const campAtHex = economyRef.current.goblinCamps.find(
          (c) => c.col === hit.col && c.row === hit.row
        );
        setHoveredCampId(campAtHex ? campAtHex.id : null);
      }
    } else {
      setHoveredZoneId(null);
      setHoveredKey(null);
      setHoveredCampId(null);
    }

    if (dragModeRef.current && lastPointRef.current) {
      applyBrushSegment(lastPointRef.current, pt, dragModeRef.current);
      lastPointRef.current = pt;
    }
  };

  const finishDrag = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (panDragRef.current) {
      const drag = panDragRef.current;
      panDragRef.current = null;
      if (!drag.moved && !gridVisible && e) {
        const pt = clientToMapPoint(e.clientX, e.clientY);
        if (pt && secretIslandClick(pt.x, pt.y)) {
          // Kayda girmesi için otomatik kayıt bu kayıt satırıyla tetiklenir
          narratorSession.addLog('engine', '+18 modu açıldı. Ayarlardan kapatabilirsin.');
        }
        if (pt) {
          const hitZone = findZoneAtPoint(pt.x, pt.y);
          if (godMode) {
            if (hitZone?.city) {
              setInitialLandmarkId('overview');
              setActiveCityId(hitZone.city.id);
            }
          } else if (hitZone?.city) {
            // Oyuncu modunda yalnızca içinde bulunduğun yerleşimin ekranı açılır
            goToCity(hitZone.city.id);
          }
        }
      }
      return;
    }

    if (boxDragRef.current) {
      const box = boxDragRef.current;
      const hits = getHexesInRect(
        box.startX,
        box.startY,
        box.currentX,
        box.currentY
      );

      if (hits.length > 0) {
        const touchedZones = new Set<string>();
        const regularHexKeys: string[] = [];

        for (const h of hits) {
          const k = hexKey(h.col, h.row);
          const z = hexKeyToZone.get(k);
          if (z) {
            touchedZones.add(z.id);
          } else {
            regularHexKeys.push(k);
          }
        }

        if (regularHexKeys.length > 0) {
          setSelectedHexes((prev) => {
            const next = new Set(prev);
            for (const k of regularHexKeys) {
              if (box.mode === 'add') next.add(k);
              else next.delete(k);
            }
            return next;
          });
        }

        if (touchedZones.size > 0) {
          setSelectedZoneIds((prev) => {
            const next = new Set(prev);
            for (const zid of touchedZones) {
              if (box.mode === 'add') next.add(zid);
              else next.delete(zid);
            }
            return next;
          });
        }
      }

      boxDragRef.current = null;
      setBoxPreview(null);
    }

    dragModeRef.current = null;
    lastPointRef.current = null;
  };

  const applyZoomStep = (
    nextZoomRaw: number,
    anchorClient?: { x: number; y: number }
  ) => {
    const nextZoom = Math.max(1, Math.min(4.5, Number(nextZoomRaw.toFixed(2))));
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
      const prevT = computeWorldTransform(rect.width, rect.height, zoom, pan);
      const mapX = (sx - prevT.offsetX) / prevT.scale;
      const mapY = (sy - prevT.offsetY) / prevT.scale;
      const nextScale = prevT.fitScale * nextZoom;
      const desiredPanX =
        sx - mapX * nextScale - (rect.width - MAP_WIDTH * nextScale) / 2;
      const desiredPanY =
        sy - mapY * nextScale - (rect.height - MAP_HEIGHT * nextScale) / 2;
      setZoom(nextZoom);
      setPan(clampPan({ x: desiredPanX, y: desiredPanY }, nextZoom));
    } else {
      setZoom(nextZoom);
      setPan((p) => clampPan(p, nextZoom));
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    applyZoomStep(zoom * factor, { x: e.clientX, y: e.clientY });
  };

  const totalSelectedCount = selectedHexes.size + selectedZoneIds.size;

  const hoveredCell = useMemo(() => {
    void economyVersion;
    const economy = economyRef.current;
    // Oyuncu modunda canlı bilgi (kamp nüfusu, aşaması) yalnızca kamp şu an görüş alanındaysa gösterilir
    const scoped = (cell: ReturnType<typeof applyLivingWorldToCell>) => {
      if (godMode || !cell.campHere) return cell;
      const kn = knowledgeRef.current!;
      const c = cell.campHere;
      const seen = kn.knownCamps.has(c.id) && Math.hypot(c.x - kn.x, c.y - kn.y) <= SIGHT_PX;
      return seen ? cell : { ...cell, campHere: null };
    };
    if (hoveredKey) {
      if (!godMode && !isHexKnown(knowledgeRef.current!, hoveredKey)) return null;
      const base = hexEnv.cells.get(hoveredKey) ?? null;
      return base ? scoped(applyLivingWorldToCell(base, economy)) : null;
    }
    if (!gridVisible && hoveredCampId !== null) {
      const camp = economy.goblinCamps.find((c) => c.id === hoveredCampId);
      if (camp) {
        const base = hexEnv.cells.get(hexKey(camp.col, camp.row)) ?? null;
        return base ? scoped(applyLivingWorldToCell(base, economy)) : null;
      }
    }
    return null;
  }, [hoveredKey, gridVisible, hoveredCampId, hexEnv, economyVersion, godMode]);

  const activeCluster = useMemo<HexClusterSummary | null>(() => {
    void economyVersion;
    const economy = economyRef.current;
    if (totalSelectedCount > 0) {
      const coords = Array.from(selectedHexes).map((k) => parseHexKey(k));
      const zoneNames: string[] = [];
      for (const zone of mergedZones) {
        if (selectedZoneIds.has(zone.id)) {
          zoneNames.push(zone.name);
          for (const k of zone.hexKeys) {
            coords.push(parseHexKey(k));
          }
        }
      }
      const label =
        zoneNames.length > 0 && selectedHexes.size === 0
          ? zoneNames.join(' + ')
          : zoneNames.length > 0
            ? `${zoneNames.join(' + ')} + Seçim`
            : 'Seçili Bölge';
      return evaluateHexCluster(hexEnv, coords, label, economy);
    }
    if (hoveredZone) {
      const coords = Array.from(hoveredZone.hexKeys).map((k) => parseHexKey(k));
      return evaluateHexCluster(hexEnv, coords, hoveredZone.name, economy);
    }
    return null;
  }, [totalSelectedCount, selectedHexes, selectedZoneIds, mergedZones, hexEnv, hoveredZone, economyVersion]);

  const handleCopySelection = async () => {
    if (totalSelectedCount === 0) return;
    const parts: string[] = [];

    for (const zone of mergedZones) {
      if (selectedZoneIds.has(zone.id)) {
        parts.push(zone.name);
      }
    }
    if (selectedHexes.size > 0) {
      parts.push(...sortHexKeys(selectedHexes));
    }

    const text = parts.join(' ');

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.className = 'fixed opacity-0 pointer-events-none';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleClearSelection = () => {
    setSelectedHexes(new Set());
    setSelectedZoneIds(new Set());
  };

  // Görünüm ayarlarını varsayılan değerlere döndürür (ızgara, atmosfer, anlatıcı yazı boyutu,
  // panel arka plan opaklıkları ve panel konumları; oyun ilerlemesi kayıtlarla korunur).
  const handleResetAppearance = () => {
    if (!confirm('Tüm görünüm ayarları varsayılana dönsün mü?')) return;
    // State'i başlangıç (varsayılan) değerlerine çevir
    setGridVisible(false);
    setAtmosphereVisible(true);
    setLook((l) => ({ fs: 1, eventsOp: 0.9, timeOp: 0.88, moveOp: 0.88, layout: 'genis', quality: l.quality, cityInfo: l.cityInfo }));
    setMovePos(null);
    setNarratorBox({ floating: false, x: 80, y: 80, w: 420, h: 620, op: 0.92 });
    setEventsPos(null);
    setTimePos(null);
    // Tarayıcıdaki görünüm/ayar anahtarlarını temizle
    const APPEARANCE_KEYS = [
      'masarpg.anlaticiKutusu',
      'masarpg.olaylarKonumu',
      'masarpg.tarihKonumu',
      'masarpg.hareketKonumu',
      'masarpg.panelGorunum',
    ];
    for (const k of APPEARANCE_KEYS) {
      try {
        localStorage.removeItem(k);
      } catch {
        /* depolama kapalıysa yalnızca state sıfırlanır */
      }
    }
  };

  const cursorClass = gridVisible
    ? hoveredZone
      ? 'cursor-pointer'
      : 'cursor-crosshair'
    : hoveredZone?.city
      ? 'cursor-pointer'
      : 'cursor-grab active:cursor-grabbing';

  /** Oyuncu modunda lonca masasının bulunduğu ev (Altınova hanı) */
  const atGuildTavern = !godMode && gameReady && atGuild(knowledge);
  // Oyuncu lonca evinden ayrılırsa açık olan lonca çekmecesini kapat
  useEffect(() => {
    if (godMode || !gameReady) return;
    if (atGuildTavern) return;
    setGuildDrawerOpen(false);
  }, [atGuildTavern, godMode, gameReady]);

  // Şehir ekranı da aynı düzeni kullanır (alt düzende şehir, anlatı şeridinin üstünde kalır)
  const layout: ScreenLayout = look.layout;
  const layoutVars: Record<string, string> =
    layout === 'klasik'
      ? { '--side-w': 'clamp(360px, calc(100vw - 179.17vh), 480px)', '--ov-r': '0px', '--ov-b': '0px' }
      : layout === 'alt'
        ? { '--side-w': 'clamp(300px, 24vw, 420px)', '--alt-h': '34vh', '--ov-r': 'var(--side-w)', '--ov-b': 'var(--alt-h)' }
        : { '--side-w': 'clamp(420px, 34vw, 640px)', '--ov-r': 'var(--side-w)', '--ov-b': '0px' };

  return (
    <KnowledgeContext.Provider value={knowledgeView}>
    <main
      className={`relative w-screen h-screen overflow-hidden bg-[#0d1317] select-none ${layout === 'klasik' ? 'flex' : ''}`}
      style={{ ...layoutVars, '--anl-fs': String(look.fs) } as React.CSSProperties}
    >
      {/* Sol: harita alanı. Harita bu alanı her zaman doldurur (siyah şerit kalmaz). */}
      <div className={layout === 'klasik' ? 'relative flex-1 min-w-0 h-full' : 'absolute inset-0'}>
        {/* Dünya haritası tuvali */}
        <div ref={stageRef} className="w-full h-full">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={() => finishDrag()}
            onPointerLeave={() => {
              setHoveredKey(null);
              setHoveredZoneId(null);
              setHoveredCampId(null);
              setHoveredPartyId(null);
              if (!boxDragRef.current) {
                dragModeRef.current = null;
                lastPointRef.current = null;
                panDragRef.current = null;
              }
            }}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            className={`block w-full h-full touch-none ${cursorClass}`}
          />
        </div>

        {/* İlk açılış ipucu: sisli harita boş görünmesin; kapatılınca bir daha çıkmaz */}
        {!activeCity && !godMode && gameReady && !mapHintClosed && !shortcutHelp && knowledge.journal.length <= 3 && (
          <div className="absolute top-3 left-3 z-20 max-w-[340px] rounded-lg border border-amber-400/30 bg-[#12161b]/90 px-3 py-2 text-[13px] leading-snug text-slate-100 shadow-xl select-text">
            <div className="flex items-start gap-2">
              <Compass className="mt-0.5 w-4 h-4 shrink-0 text-amber-300" />
              <div className="flex-1 space-y-1">
                <div>Karakterin yalnızca gördüğü yerleri bilir; gerisi sisle kaplı. Gezdikçe harita açılır.</div>
                <div className="text-slate-300">Haritaya tıklayarak yürü ya da sağdaki anlatıcıya ne yaptığını yaz. Kısayollar için <kbd className="rounded border border-white/20 px-1 font-mono text-[12px]">?</kbd></div>
              </div>
              <button
                type="button"
                onClick={closeMapHint}
                aria-label="İpucunu kapat"
                className="rounded p-0.5 text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Kısayol listesi ("?") */}
        {shortcutHelp && (
          <div className="absolute top-3 left-3 z-30 w-[300px] rounded-lg border border-white/15 bg-[#12161b] px-3 py-2.5 text-[13px] text-slate-100 shadow-2xl">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-semibold">Kısayollar</span>
              <button type="button" onClick={() => setShortcutHelp(false)} aria-label="Kapat" className="rounded p-0.5 text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-slate-200">
              {(godMode
                ? [
                    ['Boşluk', 'Zamanı durdur / başlat'],
                    ['G', 'Altıgen ızgara'],
                    ['Esc', 'Açık paneli kapat'],
                    ['F3', 'Performans göstergesi'],
                    ['?', 'Bu liste'],
                  ]
                : [
                    ['/ ya da Enter', 'Anlatıcıya yaz'],
                    ['Esc', 'Yazmayı bırak, açık paneli kapat'],
                    ['M', 'Haritayı karaktere ortala'],
                    ['G', 'Altıgen ızgara'],
                    ['Fare tekerleği', 'Yakınlaştır / uzaklaştır'],
                    ['?', 'Bu liste'],
                  ]
              ).map(([k, d]) => (
                <Fragment key={k}>
                  <dt><kbd className="rounded border border-white/20 bg-white/5 px-1.5 font-mono text-[12px]">{k}</kbd></dt>
                  <dd className="text-slate-300">{d}</dd>
                </Fragment>
              ))}
            </dl>
          </div>
        )}

        {/* Sahne kartları: haritanın sağ altı */}
        <ScenePortraits now={displayedMinutes} op={encountersOp} />

        {/* Haritada parti üstüne gelince üyeler */}
        {!activeCity && hoveredPartyId && partyHoverPos && (() => {
          const hp = economyRef.current.guild.parties.find((p) => p.id === hoveredPartyId);
          return hp?.members?.length ? (
            <PartyHoverCard party={hp} now={economyRef.current.lastSimMinutes} x={partyHoverPos.x} y={partyHoverPos.y} />
          ) : null;
        })()}

        {/* Floating Guild Quest Board & Adventurer Parties Drawer */}
        {!activeCity && guildDrawerOpen && (godMode || knowledge.currentSettlement === 'altinova') && (
          <WorldGuildDrawer
            guild={economyRef.current.guild}
            currentMinutes={economyRef.current.lastSimMinutes}
            economyVersion={economyVersion}
            onClose={() => setGuildDrawerOpen(false)}
            onOpenAltinovaGuild={() => {
              setGuildDrawerOpen(false);
              setInitialLandmarkId('tavern');
              setActiveCityId('altinova');
            }}
            className="absolute top-3 right-[calc(var(--ov-r)+12px)] z-30"
            playerView={!godMode}
          />
        )}

        {/* Bottom-right Live Hex & Collective Region Environmental Inspector (Grid open OR hovering a Goblin Camp) */}
        {!activeCity && (gridVisible || (!hoveredZone && hoveredCell?.campHere)) && (
          <HexInspectorPanel
            hoveredCell={hoveredCell}
            activeCluster={activeCluster}
            className="absolute bottom-[calc(var(--ov-b)+12px)] right-[calc(var(--ov-r)+12px)] z-20"
          />
        )}

        {/* F3 performans göstergesi */}
        <div
          ref={perfBoxRef}
          style={{ display: 'none' }}
          className="fixed bottom-2 left-2 z-[60] pointer-events-none rounded bg-black/80 px-2 py-1 font-mono text-[12px] text-lime-300"
        />

        {/* Ayarlar: her şeyi göster (izleyici modu) */}
        {settingsOpen && (
          <div className="fixed top-3 right-[calc(var(--side-w)+12px)] z-40 max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain w-[360px] max-w-[calc(100vw-24px)] rounded-lg border border-white/15 bg-[#12161b]/90 p-3 text-xs text-slate-200 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100">Ayarlar</span>
              <button type="button" onClick={() => setSettingsOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                Kapat
              </button>
            </div>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={godMode}
                onChange={(e) => setGodMode(e.target.checked)}
                className="mt-0.5 accent-fuchsia-400"
              />
              <span>
                <span className="font-medium text-slate-100">Her şeyi göster (izleyici modu)</span>
                <span className="block mt-0.5 text-[12px] leading-snug text-slate-400">
                  Kapalıyken yalnızca karakterinin bildikleri görünür: haritada sis, girmediğin şehirler kapalı,
                  tanışmadığın kişilerin portresi gizli, yalnızca tanık olduğun olaylar ve duyduğun söylentiler.
                </span>
              </span>
            </label>
            <div className="space-y-2 border-t border-white/10 pt-2.5">
              <span className="font-semibold text-slate-100">Görünüm</span>
              <div className="space-y-1">
                <span className="text-slate-300">Harita çizim kalitesi</span>
                <div className="grid grid-cols-3 gap-1">
                  {([
                    ['yuksek', 'Yüksek', 'Tam çözünürlük. Büyük monitörde FPS düşebilir.'],
                    ['dengeli', 'Dengeli', 'En fazla ~1080p kadar piksel çizer. Önerilen.'],
                    ['performans', 'Performans', 'Daha az piksel, en akıcı. Harita biraz yumuşak görünür.'],
                  ] as const).map(([id, label, tip]) => (
                    <button
                      key={id}
                      type="button"
                      title={tip}
                      onClick={() => setLook((l) => ({ ...l, quality: id }))}
                      className={`rounded-md border px-2 py-1.5 cursor-pointer transition-colors ${
                        look.quality === id
                          ? 'border-amber-400/70 bg-amber-400/15 text-amber-100'
                          : 'border-white/15 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="block text-[12px] text-slate-400">F3: FPS göstergesini aç/kapat</span>
              </div>
              <div className="space-y-1">
                <span className="text-slate-300">Ekran düzeni</span>
                <div className="grid grid-cols-3 gap-1">
                  {([
                    ['genis', 'Geniş panel', 'Tam ekran harita, sağda geniş yarı saydam panel'],
                    ['alt', 'Anlatı altta', 'Tam ekran harita, anlatı ekranın altında enlemesine'],
                    ['klasik', 'Klasik', 'Eski görünüm: harita solda, sağda koyu yan panel'],
                  ] as const).map(([id, label, tip]) => (
                    <button
                      key={id}
                      type="button"
                      title={tip}
                      onClick={() => setLook((l) => ({ ...l, layout: id }))}
                      className={`rounded-md border px-2 py-1.5 cursor-pointer transition-colors ${
                        look.layout === id
                          ? 'border-amber-400/70 bg-amber-400/15 text-amber-100'
                          : 'border-white/15 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-start gap-2.5 cursor-pointer" title="Şehir ekranındaki sağ bilgi paneli">
                <input
                  type="checkbox"
                  checked={godMode || look.cityInfo}
                  disabled={godMode}
                  onChange={(e) => setLook((l) => ({ ...l, cityInfo: e.target.checked }))}
                  className="mt-0.5 accent-amber-400"
                />
                <span>
                  Şehir bilgi paneli
                  <span className="block mt-0.5 text-[12px] leading-snug text-slate-400">
                    Şehir ekranında istatistik, pazar, gerilimler ve kişiler. Kapalıyken yalnızca şehrin kendisi görünür.
                  </span>
                </span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gridVisible}
                  onChange={(e) => setGridVisible(e.target.checked)}
                  className="accent-amber-400"
                />
                <Hexagon className="w-3.5 h-3.5 text-amber-300" />
                <span>Izgara <span className="text-slate-400">(G)</span></span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer" title="Kırsal figür, hayvan ve hava efektleri">
                <input
                  type="checkbox"
                  checked={atmosphereVisible}
                  onChange={(e) => setAtmosphereVisible(e.target.checked)}
                  className="accent-emerald-400"
                />
                <PawPrint className="w-3.5 h-3.5 text-emerald-300" />
                <span>Atmosfer (figür, hayvan, hava efektleri)</span>
              </label>
              <label className="flex items-center gap-2">
                <span className="w-36 shrink-0">Yazı boyutu (anlatıcı, olaylar)</span>
                <input
                  type="range"
                  min={0.8}
                  max={1.6}
                  step={0.05}
                  value={look.fs}
                  onChange={(e) => setLook((l) => ({ ...l, fs: Number(e.target.value) }))}
                  className="flex-1 accent-amber-400 cursor-pointer"
                />
                <span className="font-mono tabular-nums w-9 text-right">{Math.round(look.fs * 100)}%</span>
              </label>
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-slate-100">Opaklık Ayarları</span>
                  <span className="block text-[12px] text-slate-400">Panel ve kart arka planı (0% = yalnızca yazılar görünür)</span>
                </div>
                {([
                  ['Anlatıcı', narratorBox.op, (v: number) => setNarratorBox((b) => ({ ...b, op: v }))],
                  ['Dünya olayları', look.eventsOp, (v: number) => setLook((l) => ({ ...l, eventsOp: v }))],
                  ['Tarih ve saat', look.timeOp, (v: number) => setLook((l) => ({ ...l, timeOp: v }))],
                  ['Hareket', look.moveOp, (v: number) => setLook((l) => ({ ...l, moveOp: v }))],
                  ['Karşılaşma kartları', encountersOp, (v: number) => setEncountersOp(v)],
                ] as const).map(([label, val, set]) => (
                <label key={label} className="flex items-center gap-2">
                  <span className="w-36 shrink-0">{label}</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={val}
                    onChange={(e) => set(Number(e.target.value))}
                    className="flex-1 accent-amber-400 cursor-pointer"
                  />
                  <span className="font-mono tabular-nums w-9 text-right">{Math.round(val * 100)}%</span>
                </label>
                ))}
              </div>
            </div>
            <div className="space-y-2 border-t border-white/10 pt-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-100">Ses</span>
                <label className="flex items-center gap-1.5 cursor-pointer text-[12px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={!soundSettings.muted}
                    onChange={(e) => soundEngine.updateSettings({ muted: !e.target.checked })}
                    className="accent-amber-400"
                  />
                  <span>{soundSettings.muted ? 'Sessiz' : 'Açık'}</span>
                </label>
              </div>
              {([
                ['Genel ses', soundSettings.volume, (v: number) => soundEngine.updateSettings({ volume: v })],
                ['Ortam sesleri', soundSettings.ambientVolume, (v: number) => soundEngine.updateSettings({ ambientVolume: v })],
                ['Yürüme ve efektler', soundSettings.sfxVolume, (v: number) => soundEngine.updateSettings({ sfxVolume: v })],
              ] as const).map(([label, val, set]) => (
                <label key={label} className="flex items-center gap-2">
                  <span className="w-36 shrink-0">{label}</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={val}
                    onChange={(e) => set(Number(e.target.value))}
                    className="flex-1 accent-amber-400 cursor-pointer"
                  />
                  <span className="font-mono tabular-nums w-9 text-right">{Math.round(val * 100)}%</span>
                </label>
              ))}
            </div>
            {adultMode && (
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adultMode}
                  onChange={(e) => {
                    setAdultMode(e.target.checked);
                    if (!e.target.checked) narratorSession.addLog('engine', '+18 modu kapatıldı.');
                  }}
                  className="mt-0.5 accent-rose-400"
                />
                <span>
                  <span className="font-medium text-rose-200">+18 modu</span>
                  <span className="block mt-0.5 text-[12px] leading-snug text-slate-400">
                    Yetişkinler arası açık sahneler, femboy karakterler ve sert şiddet. Kapatınca gizlenir; yeniden açmak için gizli yolu kullan.
                  </span>
                </span>
              </label>
            )}
            {adultMode && (
              <LimitsPanel
                people={[
                  ...Object.values(getParty().companions).filter((c) => c.status !== 'oldu' && (c.status === 'partide' || knowledgeRef.current?.met.has(c.residentId ?? c.id))).map((c) => ({ id: c.residentId ?? c.id, name: c.name })),
                  ...getNpcProfiles().filter((p) => knowledgeRef.current?.met.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
                ].filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i).sort((a, b) => a.name.localeCompare(b.name, 'tr'))}
              />
            )}
            <div className="border-t border-white/10 pt-2.5">
              <button
                type="button"
                onClick={handleResetAppearance}
                className="w-full flex items-center justify-center gap-1.5 rounded-md bg-white/10 hover:bg-white/20 border border-white/15 text-slate-100 px-2.5 py-1.5 font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Ayarları sıfırla
              </button>
            </div>
          </div>
        )}

      </div>

      {/* Sağ: kalıcı yan panel. Menü, anlatıcı ve diğer paneller burada durur, haritanın üstüne binmez.
          Şehir ekranı da yalnızca bu sütunun soluna açılır; yan panel orada da yerinde kalır.
          Not: bu sütunda z-index, transform ya da backdrop-filter olmamalı; serbest bırakılan
          paneller "fixed" ile buradan çıkıp haritanın/şehrin üstünde durur. */}
      <aside
        ref={sideRef}
        className={
          layout === 'klasik'
            ? 'h-full shrink-0 flex flex-col gap-2 p-2 border-l border-white/10 bg-[#0b1014] overflow-y-auto'
            : `absolute top-0 right-0 z-[35] flex flex-col gap-2 p-3 overflow-y-auto ${
                activeCity ? 'bg-[#0b1014] border-l border-white/10' : 'bg-gradient-to-l from-black/45 via-black/25 to-transparent'
              }`
        }
        style={{ width: 'var(--side-w)', ...(layout === 'klasik' ? {} : { bottom: layout === 'alt' ? 'var(--alt-h)' : 0 }) }}
      >
        {/* Takvim, saat ve hız */}
        {/* Sürüklenip haritaya bırakılabilir; yan panele bırakınca ya da düğmeyle geri takılır */}
        {!activeCity && (
          <div
            ref={timeBoxRef}
            onPointerDown={startTimeDrag}
            title="Sürükleyerek taşı"
            className={`flex items-center gap-1 cursor-move touch-none ${timePos ? 'fixed z-40' : 'shrink-0 w-full'}`}
            style={{
              ['--anl-op' as string]: String(look.timeOp),
              ...(timePos ? (() => { const p = clampTimePos(timePos.x, timePos.y); return { left: p.x, top: p.y }; })() : {}),
            }}
          >
            <TimeHud
              calendar={calendar}
              speed={gameSpeed}
              weatherId={economyRef.current.weather}
              weatherLabel={WEATHER_META[economyRef.current.weather].shortLabel}
              onChangeSpeed={setGameSpeed}
              showSpeed={godMode}
              className={`${timePos ? '' : 'flex-1 min-w-0'} flex-wrap ${glassCls(look.timeOp)}`}
            />
            {timePos && (
              <button
                type="button"
                onClick={() => setTimePos(null)}
                title="Yan panele geri tak"
                className="rounded-md p-1 text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Menü (yan panelin üstünde) */}
        <div className="shrink-0 flex flex-wrap items-center gap-1.5 rounded-lg bg-[#12161b] border border-white/15 px-2 py-1.5 text-xs text-slate-100 shadow-lg">
          {!gridVisible && (
            <>
              <div className="h-4 w-px bg-white/15 mx-0.5" />
              {showCityButton('altinova') && (
              <button
                type="button"
                onClick={() => {
                  goToCity('altinova');
                }}
                className="flex items-center gap-1.5 rounded-md bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-200 px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Castle className="w-3.5 h-3.5" />
                <span>Altınova</span>
              </button>
              )}
              {showCityButton('yesilkoru') && (
              <button
                type="button"
                onClick={() => {
                  goToCity('yesilkoru');
                }}
                className="flex items-center gap-1.5 rounded-md bg-emerald-400/15 hover:bg-emerald-400/25 border border-emerald-400/35 text-emerald-200 px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trees className="w-3.5 h-3.5" />
                <span>Yeşilkoru</span>
              </button>
              )}
              {showCityButton('camliyuva') && (
              <button
                type="button"
                onClick={() => {
                  goToCity('camliyuva');
                }}
                className="flex items-center gap-1.5 rounded-md bg-orange-400/15 hover:bg-orange-400/25 border border-orange-400/35 text-orange-200 px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <PawPrint className="w-3.5 h-3.5" />
                <span>Çamlıyuva</span>
              </button>
              )}
              {showCityButton('basakbuku') && (
              <button
                type="button"
                onClick={() => {
                  goToCity('basakbuku');
                }}
                className="flex items-center gap-1.5 rounded-md bg-yellow-300/15 hover:bg-yellow-300/25 border border-yellow-300/35 text-yellow-100 px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Wheat className="w-3.5 h-3.5" />
                <span>Başakbükü</span>
              </button>
              )}
              {showCityButton('sogutcay') && (
              <button
                type="button"
                onClick={() => {
                  goToCity('sogutcay');
                }}
                className="flex items-center gap-1.5 rounded-md bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/35 text-sky-200 px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Waves className="w-3.5 h-3.5" />
                <span>Söğütçay</span>
              </button>
              )}
              {showCityButton('goblin-ini') && (
              <button
                type="button"
                onClick={() => {
                  goToCity('goblin-ini');
                }}
                className="flex items-center gap-1.5 rounded-md bg-red-500/15 hover:bg-red-500/25 border border-red-400/35 text-red-200 px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Goblin İni</span>
              </button>
              )}
              <div className="h-4 w-px bg-white/15 mx-0.5" />
              {godMode && (
              <button
                type="button"
                onClick={() => setGuildDrawerOpen((v) => !v)}
                title={`Altınova Lonca Panosu ve ${economyRef.current.guild.parties.length} Maceracı Partisi`}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  guildDrawerOpen
                    ? 'bg-amber-400/25 text-amber-100 border border-amber-400/50'
                    : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/35'
                }`}
              >
                <Swords className="w-3.5 h-3.5" />
                <span>Lonca</span>
                <span className="font-mono tabular-nums text-[11.5px] text-amber-300">
                  ({economyRef.current.guild.quests.filter((q) => q.status === 'open' || q.status === 'active').length})
                </span>
              </button>
              )}
            </>
          )}

          <div className="h-4 w-px bg-white/15 mx-0.5" />

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => applyZoomStep(zoom - 0.35)}
              aria-label="Uzaklaştır"
              className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            {godMode && (
              <span className="font-mono tabular-nums text-[12px] text-slate-300 min-w-[40px] text-center">
                {Math.round(zoom * 100)}%
              </span>
            )}
            <button
              type="button"
              onClick={() => applyZoomStep(zoom + 0.35)}
              aria-label="Yakınlaştır"
              className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            {!godMode && (
              <button
                type="button"
                onClick={() => centerOnPlayer(2.4)}
                aria-label="Haritayı karaktere ortala"
                title="Beni bul (M)"
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <LocateFixed className="w-3.5 h-3.5" />
              </button>
            )}
            {zoom > 1 && (
              <button
                type="button"
                onClick={() => applyZoomStep(1)}
                aria-label="Haritayı sığdır"
                title="Haritayı sığdır"
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="h-4 w-px bg-white/15 mx-0.5" />
          <button
            type="button"
            onClick={() => soundEngine.updateSettings({ muted: !soundSettings.muted })}
            title={soundSettings.muted ? 'Sesi aç' : 'Sesi kapat'}
            aria-label={soundSettings.muted ? 'Sesi aç' : 'Sesi kapat'}
            className={`flex items-center rounded-md p-1 transition-colors cursor-pointer shrink-0 ${
              soundSettings.muted ? 'text-rose-300 hover:bg-white/10' : 'text-amber-300 hover:bg-white/10'
            }`}
          >
            {soundSettings.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            title="Ayarlar"
            className={`flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              settingsOpen ? 'bg-white/20 text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            {godMode && <span className="text-[11.5px] text-fuchsia-300">· İzleyici</span>}
          </button>

          {gridVisible && (
            <>
              <div className="h-4 w-px bg-white/15 mx-0.5" />

              <button
                type="button"
                onClick={() => setTool('brush')}
                title="Fırça: Tıkla veya sürükleyerek seç / kaldır (Sağ tık: sil)"
                className={`flex items-center gap-1 rounded-md px-2 py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  tool === 'brush'
                    ? 'bg-white/20 text-white'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" />
                <span>Fırça</span>
              </button>

              <button
                type="button"
                onClick={() => setTool('box')}
                title="Alan: Dikdörtgen çizerek toplu seç (Alt/Sağ tık: toplu kaldır)"
                className={`flex items-center gap-1 rounded-md px-2 py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  tool === 'box'
                    ? 'bg-white/20 text-white'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                <SquareDashedMousePointer className="w-3.5 h-3.5" />
                <span>Alan</span>
              </button>

              <div className="h-4 w-px bg-white/15 mx-0.5" />

              <span
                className={`text-[12px] min-w-[54px] text-center whitespace-nowrap ${
                  hoveredZone
                    ? 'font-medium text-amber-300 px-1'
                    : 'font-mono tabular-nums text-slate-300'
                }`}
              >
                {hoveredZone ? hoveredZone.name : hoveredKey ?? '--,--'}
              </span>

              {totalSelectedCount > 0 && (
                <>
                  <div className="h-4 w-px bg-white/15 mx-0.5" />

                  <span className="text-amber-300 font-medium tabular-nums px-1 whitespace-nowrap">
                    {totalSelectedCount} seçili
                  </span>

                  <button
                    type="button"
                    onClick={handleCopySelection}
                    title="Seçili konumları kopyala"
                    className="flex items-center gap-1 rounded-md bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/35 text-amber-200 px-2 py-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Kopyalandı</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Kopyala</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleClearSelection}
                    title="Seçimi temizle"
                    className="flex items-center justify-center rounded-md p-1 text-slate-300 hover:text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </>
          )}
        </div>

        {/* Oyuncunun konumu ve yürüyüşü */}
        {!activeCity && !gridVisible && (
          <div className="shrink-0 rounded-lg border border-white/15 bg-[#12161b] px-3 py-1.5 text-[12px] text-slate-200 shadow-lg flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200 shrink-0">
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              {characterRef.current.name}
            </span>
            <span className="text-slate-300 truncate min-w-0 flex-1">
              {(() => {
                const z = mergedZones.find((zz) => zz.id === knowledge.currentZoneId);
                const ph = pixelToHex(knowledge.x, knowledge.y);
                const cellHere = ph ? hexEnv.cells.get(hexKey(ph.col, ph.row)) : undefined;
                const here = z && isZoneKnown(knowledge, z) ? z.name : cellHere ? cellHere.terrainLabel : 'Açık arazi';
                const act = activeActionRef.current;
                if (!godMode && act) {
                  if (act.kind === 'walk') return `${here} · ${act.dirLabel} yönüne yürüyorsun · ${fmtDuration(act.elapsed)} · ${act.rolls} olay zarı`;
                  return `${here} · ${act.kind === 'sleep' ? 'uyuyorsun' : 'dinleniyorsun'} · ${fmtDuration(act.elapsed)} / ${fmtDuration(act.limit)}`;
                }
                return `${here} · beklemede`;
              })()}
            </span>
            {!godMode && activeActionRef.current && (
              <button
                type="button"
                onClick={() => finishAction('Kendin durdun.', false)}
                className="rounded border border-white/15 px-1.5 text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Dur
              </button>
            )}
            {!godMode && !activeActionRef.current && (
              <span className="text-slate-400 hidden">Ne yapacağını anlatıcıya yaz (ör. “güneye yürüyorum”)</span>
            )}
          </div>
        )}

        {/* Parti: yoldaşlar (yalnızca oyuncu modunda) */}
        {!godMode && gameReady && <PartyPanel />}
        {/* Hareket: gizli mod ve ileride başka yürüyüş kipleri; sürüklenip haritaya bırakılabilir */}
        {!godMode && gameReady && characterRef.current && (
          <div
            ref={moveBoxRef}
            className={movePos ? 'fixed z-40 w-64 empty:hidden' : 'shrink-0 w-full empty:hidden'}
            style={{
              ['--anl-op' as string]: String(look.moveOp),
              ...(movePos ? (() => { const p = clampMovePos(movePos.x, movePos.y); return { left: p.x, top: p.y }; })() : {}),
            }}
          >
            <MovementPanel
              character={characterRef.current}
              knowledge={knowledge}
              economy={economyRef.current}
              minutes={gameMinutesRef.current}
              className={glassCls(look.moveOp)}
              floating={!!movePos}
              onDragStart={startMoveDrag}
              onDock={() => setMovePos(null)}
            />
          </div>
        )}
        {!godMode && gameReady && characterRef.current && <SkillsPanel character={characterRef.current} />}

        {/* Oyuncu modunda lonca masasının bulunduğu ev: küçük "Lonca Panosu" düğmesi */}
        {!godMode && gameReady && atGuild(knowledge) && (
          <button
            type="button"
            onClick={() => setGuildDrawerOpen(true)}
            title="Altınova Lonca Panosu"
            className="shrink-0 flex items-center gap-1.5 rounded-md bg-[#12161b] border border-amber-400/35 px-2.5 py-1.5 text-[12px] font-medium text-amber-200 transition-colors cursor-pointer"
          >
            <Swords className="w-3.5 h-3.5 text-amber-300" />
            <span>Lonca Panosu</span>
          </button>
        )}

        {/* Anlatıcı: oyuncu modunda eylemler buradan yazılır */}
        {!godMode && gameReady && (() => {
          const nb = narratorBox;
          const floatNarr = nb.floating;
          const nx = Math.max(0, Math.min(nb.x, window.innerWidth - 120));
          const ny = Math.max(0, Math.min(nb.y, window.innerHeight - 40));
          const opVar = { ['--anl-op' as string]: String(nb.op), ['--anl-fs' as string]: String(look.fs) };
          return (
          <div
            ref={narratorBoxRef}
            onPointerDown={handleNarratorPointerDown}
            className={
              floatNarr
                ? 'fixed z-40 flex flex-col min-w-[300px] min-h-[220px] max-w-[96vw] max-h-[96vh] resize overflow-hidden select-text'
                : layout === 'alt'
                  ? activeCity
                    ? 'fixed left-0 right-0 bottom-0 h-[var(--alt-h)] p-3 bg-[#0b1014] border-t border-white/10 flex flex-col select-text [&_.font-serif]:max-w-[120ch]'
                    : 'fixed left-3 right-3 bottom-3 h-[calc(var(--alt-h)-12px)] flex flex-col select-text [&_.font-serif]:max-w-[120ch]'
                  : layout === 'klasik'
                    ? 'flex-1 min-h-0 flex flex-col select-text'
                    : 'flex-1 min-h-[55vh] flex flex-col select-text'
            }
            style={floatNarr ? { ...opVar, left: nx, top: ny, width: nb.w, height: nb.h } : opVar}
          >
            {floatNarr && (
              <div className="shrink-0 flex items-center gap-2 px-1 pb-1 text-[11.5px] text-slate-400">
                {floatNarr && (
                  <button
                    type="button"
                    onClick={() => setNarratorBox((b) => ({ ...b, floating: false }))}
                    title="Yan panele geri tak"
                    className="ml-auto flex items-center gap-1 whitespace-nowrap rounded px-1 py-0.5 text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <PanelRightClose className="w-3.5 h-3.5" /> Yerine tak
                  </button>
                )}
                {floatNarr && <span className="text-slate-400" title="Sağ alt köşeden boyutlandır">↘</span>}
              </div>
            )}
          <NarratorPanel
            onSaveGame={async () => {
              await saveGame('el');
              await saveGame('oto');
              return 'Kaydedildi.';
            }}
            onMainMenu={() => {
              void saveGame('oto').finally(() => location.reload());
            }}
            character={characterRef.current}
            timeRunning={timeRunning}
            onAdvance={(m) => {
              advanceBudgetRef.current += m;
            }}
            onAction={handleNarratorAction}
            fitOptions={(o) => sceneOptions({ ...optionCtx(), zones: mergedZones }, openingOptions(fitOptions(unheardOut(o), optionCtx(), getEncounter()), characterRef.current, knowledgeRef.current!))}
            sideDone={(meal, said) => {
              const ctx = makeActionCtx();
              const r = meal === 'ye' ? resolveEat(ctx, said) : resolveDrink(ctx);
              return / (yedin|içtin)/.test(r.text) ? r.text.replace(' (motor)', '') : null;
            }}
            namedPlace={(t) => {
              const out = t.replace(/["“«][^"“”«»]*["”»]/g, ' ');
              // "Suya doğru yürüyoruz": sesi ya da nemi alınan suya yol bulunur
              if (/(^|\s)(suya|su kaynağına|göle|dereye|ırmağa|nehre)(?=[\s.,!]|$)/i.test(out) && waterInEarshot(makeActionCtx())) return 'su kaynağı';
              const c = WALLED_CITIES.find((c) => new RegExp(`${c.name}['’]?y?[ae](\\s|[.,!]|$)`).test(out));
              return c && resolveDestination(c.name, knowledgeRef.current!, economyRef.current!, travelExtras(makeActionCtx())) ? c.name : null;
            }}
            blockedNote={(t) => sexualBlock({ ...optionCtx(), zones: mergedZones }, t) ?? blockedNote(t, optionCtx(), getEncounter())}
            openScene={(local) => openSceneNote({ ...optionCtx(), zones: mergedZones }, local)}
            quickAction={(text, lastDir) => {
              const ctx = makeActionCtx();
              const scene = readScene(ctx, getEncounter());
              if (scene.hostile || scene.confined) return null;
              // Baş başa sahnede yazılan her şey sahnenin içindedir; yalnızca açıkça yürüyüp gitmek onu bitirir
              if (nightNow(nightWorld(ctx))) return ctx.k.currentSettlement ? null : plainWalk(text, lastDir);
              const op = scene.escorted ? null : openingIntent(text, ctx.character, ctx.k);
              if (op) return op;
              const attempt = dealAction(text, dealNow(ctx.character, ctx.k, ctx.minutes));
              if (attempt) return attempt;
              if (openingSays(text, ctx.character) || sceneSays({ ...optionCtx(), zones: mergedZones }, text)) return null;
              const inPlace = ctx.k.currentSettlement ? getPlace(ctx.k) : null;
              const debt = inPlace ? leverageIntent(text, peopleHere(ctx.economy, ctx.k.currentSettlement!, inPlace)) : null;
              if (debt) return debt;
              const here = candidatesHere(ctx.k, ctx.k.currentSettlement ? getPlace(ctx.k) : null).filter((c) => !c.bound);
              return quickIntent(
                text,
                {
                  people: [...partyMembers().map((c) => ({ id: c.id, name: c.name, member: true })), ...here.map((c) => ({ id: c.id, name: c.name, member: false }))],
                  tired: ctx.character.needs.yorgunluk,
                  forage: spotNear(ctx.k) != null,
                  food: ctx.character.inventory.some((i) => !!itemByName(i)?.food),
                  inTown: !!ctx.k.currentSettlement,
                  guarded: !!scene.guard || !!economyRef.current.custody || !!getEncounter(),
                },
                lastDir
              );
            }}
            fixFacts={(text, said) => {
              let t = cleanNarration({ ...optionCtx(), zones: mergedZones }, text);
              for (const c of strangersHere()) if (!introduces(t, c.name)) t = maskName(t, c.name);
              return fixWay(t, nearestWay(), said);
            }}
            finishSpeech={(text) => custodyAsk(economyRef.current, text)}
            onNarrated={(text) => {
              // Gönderilen olaylar ve emirler anlatıldı: bir daha gitmez
              notesTold({ k: knowledgeRef.current!, economy: economyRef.current, character: characterRef.current, minutes: gameMinutesRef.current });
              // Adını kendi ağzından söyleyen yolcuyla tanışılmış olur
              for (const c of strangersHere()) {
                if (!introduces(text, c.name)) continue;
                talkCandidate(knowledgeRef.current!, c, undefined, gameMinutesRef.current);
                setKnowledgeVersion((v) => v + 1);
              }
            }}
            findEscapes={(l) => escapedSentences(l, optionCtx(), getEncounter())}
            onDeeds={(told) => {
              const deeds = plausibleDeeds(told);
              for (const n of reactToDeeds(deeds, gameMinutesRef.current, characterRef.current)) narratorSession.engineNote(n);
              // Kapalı kapılar ardında (sorgu odası, hücre, goblin esareti) halktan tanık yoktur
              if (readScene(optionCtx(), getEncounter()).confined) return;
              for (const n of applyDeedsToWorld(deeds, {
                k: knowledgeRef.current!,
                economy: economyRef.current,
                zones: mergedZones,
                character: characterRef.current,
                minutes: gameMinutesRef.current,
              }))
                narratorSession.engineNote(n);
            }}
            onMemories={(ms) => {
              const k = knowledgeRef.current!;
              for (const m of ms) {
                // Yalnızca şu an yanındaki ya da burada bulunan biri hatırlayabilir
                const c = findCompanion(m.kisi, partyMembers());
                const key =
                  (c ? (c.residentId ?? c.id) : null) ??
                  findPersonHere(k, economyRef.current, m.kisi)?.id ??
                  companionTargetHere(k, economyRef.current, m.kisi)?.companion?.id ??
                  null;
                if (key) addMemory(key, m.ozet, gameMinutesRef.current, m.onem);
              }
            }}
            encounter={getEncounter()}
            now={displayedMinutes}
            onImpressions={(ms) => {
              applyImpressions(
                { k: knowledgeRef.current!, economy: economyRef.current, zones: mergedZones, character: characterRef.current, minutes: gameMinutesRef.current },
                ms
              );
              // Anlatılmış hikâye sahnesine verilen cevap, model eylem vermese de işlenir
              const tone = ms.reduce((t, x) => t + x.etki, 0);
              const sr = isTalk(saidRef.current, true) && storyAwaits(characterRef.current)
                ? storyReact(characterRef.current, economyRef.current, knowledgeRef.current!, tone > 0 ? 'olumlu' : tone < 0 ? 'olumsuz' : 'notr', gameMinutesRef.current)
                : null;
              if (sr) narratorSession.engineNote(sr, false);
              // Son soru da cevaplandı: karar oyuncunun yeniden sormasını beklemeden gelir
              if (custodyReady(economyRef.current)) narratorSession.requestNarration();
            }}
            getScene={() => sceneMarkNow(makeActionCtx())}
            getListeners={(said) => listenersFor({ k: knowledgeRef.current!, economy: economyRef.current, zones: mergedZones, character: characterRef.current, minutes: gameMinutesRef.current }, said)}
            getBrief={(reading, said) => {
              // Sahnedeki varlıklar kendi kararlarını verir (yardım, soru, soygun, saldırı…) ve motor uygular
              const mind = { k: knowledgeRef.current!, economy: economyRef.current, zones: mergedZones, character: characterRef.current, minutes: gameMinutesRef.current };
              saidRef.current = said ?? '';
              updateMinds(mind);
              custodyHeard(economyRef.current, said ?? '');
              // Oyuncunun sözüne, seslendiği kişi kendi kararıyla cevap verir
              answerPlayer(mind, reading ?? null, said ?? '');
              advanceBudgetRef.current += takeParleyMinutes();
              for (const d of [...takeStoryDice(), ...takeMindDice()]) narratorSession.addLog('dice', d.text, { success: d.success });
              for (const n of takeCustodyNews()) narratorSession.addLog('engine', n);
              return briefNow();
            }}
            initiative={{
              who: (reading, said) => initiativeFor({ ...optionCtx(), zones: mergedZones }, reading, said),
              act: (id, act, why) => {
                setAct({ ...optionCtx(), zones: mergedZones }, id, act, why);
                return briefNow();
              },
            }}
            wide={layout === 'alt' && !floatNarr}
            className={`${glassCls(nb.op)} flex-1 min-h-0 w-full!`}
          />
          </div>
          );
        })()}

        {/* Dünya olayları (yan panelin altında) */}
        {/* Başlığından sürüklenip haritanın istenen yerine bırakılabilir; yan panele bırakınca geri takılır */}
        {(
          <div
            ref={eventsBoxRef}
            className={eventsPos ? 'fixed z-40' : 'shrink-0'}
            style={{
              ['--anl-op' as string]: String(look.eventsOp),
              ...(eventsPos ? (() => { const p = clampEventsPos(eventsPos.x, eventsPos.y); return { left: p.x, top: p.y }; })() : {}),
            }}
          >
            <WorldEventsPanel
              key={godMode ? 'izleyici' : 'oyuncu'}
              events={godMode ? economyRef.current.events : knowledge.journal}
              economyVersion={economyVersion + knowledgeVersion * 100000}
              onSelectSettlement={(id) => goToCity(id)}
              className={eventsPos ? '' : 'w-full! max-w-none!'}
              panelClassName={glassCls(look.eventsOp)}
              onDragStart={startEventsDrag}
              floating={!!eventsPos}
              onDock={() => setEventsPos(null)}
            />
          </div>
        )}

      </aside>

      {/* Karakter oluşturma / devam ekranı */}
      {!godMode && !gameReady && (
        <StartScreen
          onContinue={() => setGameReady(true)}
          onStart={(c) => {
            const pg = prog(c);
            for (const sk of Object.values(pg.skills)) if (sk) sk.used = gameMinutesRef.current;
            pg.lastDaily = gameMinutesRef.current - 1440 + 60;
            characterRef.current = c;
            setGameReady(true);
          }}
        />
      )}

      {/* Interactive 2K Panoramic City Detail View */}
      {activeCity && (
        <CityDetailView
          city={activeCity}
          calendar={calendar}
          speed={gameSpeed}
          gameMinutesRef={gameMinutesRef}
          economyState={economyRef.current}
          economyVersion={economyVersion}
          zoneSummary={hexEnv.zoneSummaries.get(activeCity.id) ?? null}
          initialLandmarkId={initialLandmarkId}
          onChangeSpeed={setGameSpeed}
          showSpeed={godMode}
          showInfo={godMode || look.cityInfo}
          onClose={() => setActiveCityId(null)}
        />
      )}
    </main>
    </KnowledgeContext.Provider>
  );
}
