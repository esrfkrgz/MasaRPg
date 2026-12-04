export type GameSpeed = 0 | 1 | 2 | 10 | 500;

export type DayPhase = 'night' | 'dawn' | 'day' | 'dusk';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export const MINUTES_PER_DAY = 24 * 60;
export const DAYS_PER_YEAR = 365;
/** Game starts at Year 0, Day 1, 07:00 */
export const INITIAL_GAME_MINUTES = 7 * 60;
/** At 1x speed, 12 in-game minutes elapse per real second (1 full day = 2 real minutes; 10x = 12s/day) */
export const BASE_MINUTES_PER_REAL_SEC = 12;

export interface GameCalendarState {
  year: number;
  day: number;
  hour: number;
  minute: number;
  hourFloat: number;
  formattedTime: string;
  phase: DayPhase;
  phaseLabel: string;
  season: SeasonId;
  seasonLabel: string;
  isWinter: boolean;
}

export interface DayNightLighting {
  /** 0 = full daylight, 1 = full moonlit night */
  nightBlend: number;
  /** 0..1 warm amber/coral golden-hour glow during sunset & sunrise */
  twilightWarmth: number;
  /** True during sunrise, false during sunset */
  isDawn: boolean;
  /** 0 = lights off, 1 = full lanterns/torches/hearth glow */
  lanternIntensity: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function getGameCalendar(totalMinutes: number): GameCalendarState {
  const safeMinutes = Math.max(0, totalMinutes);
  const totalDays = Math.floor(safeMinutes / MINUTES_PER_DAY);
  const year = Math.floor(totalDays / DAYS_PER_YEAR);
  const day = (totalDays % DAYS_PER_YEAR) + 1;

  const minuteOfDay = safeMinutes % MINUTES_PER_DAY;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = Math.floor(minuteOfDay % 60);
  const hourFloat = minuteOfDay / 60;

  const formattedTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  let phase: DayPhase = 'day';
  let phaseLabel = 'Gündüz';
  if (hourFloat < 5.0 || hourFloat >= 20.5) {
    phase = 'night';
    phaseLabel = 'Gece';
  } else if (hourFloat < 7.0) {
    phase = 'dawn';
    phaseLabel = 'Şafak';
  } else if (hourFloat >= 17.5) {
    phase = 'dusk';
    phaseLabel = 'Akşam';
  }

  let season: SeasonId = 'spring';
  let seasonLabel = 'İlkbahar';
  if (day >= 91 && day <= 185) {
    season = 'summer';
    seasonLabel = 'Yaz';
  } else if (day >= 186 && day <= 275) {
    season = 'autumn';
    seasonLabel = 'Sonbahar';
  } else if (day >= 276) {
    season = 'winter';
    seasonLabel = 'Kış';
  }

  return {
    year,
    day,
    hour,
    minute,
    hourFloat,
    formattedTime,
    phase,
    phaseLabel,
    season,
    seasonLabel,
    isWinter: season === 'winter',
  };
}

export function getDayNightLighting(hourFloat: number): DayNightLighting {
  const h = ((hourFloat % 24) + 24) % 24;

  // Dawn: 04:45 -> 06:45 (nightBlend 1 -> 0)
  // Dusk: 18:15 -> 20:30 (nightBlend 0 -> 1)
  let nightBlend = 0;
  if (h < 4.75 || h >= 20.5) {
    nightBlend = 1;
  } else if (h < 6.75) {
    nightBlend = 1 - smoothstep(4.75, 6.75, h);
  } else if (h >= 18.25) {
    nightBlend = smoothstep(18.25, 20.5, h);
  }

  // Warm golden-hour glow peaking at sunrise (~05:45) and sunset (~18:55)
  let twilightWarmth = 0;
  let isDawn = false;
  if (h >= 4.75 && h <= 7.25) {
    isDawn = true;
    const rise = smoothstep(4.75, 5.85, h);
    const fall = 1 - smoothstep(5.85, 7.25, h);
    twilightWarmth = Math.min(rise, fall) * 0.62;
  } else if (h >= 17.25 && h <= 20.4) {
    isDawn = false;
    const rise = smoothstep(17.25, 18.85, h);
    const fall = 1 - smoothstep(18.85, 20.4, h);
    twilightWarmth = Math.min(rise, fall) * 0.78;
  }

  // Lanterns & torches come alive during dusk (17:45 -> 19:20) and stay on until morning (05:45 -> 07:00)
  let lanternIntensity = 0;
  if (h < 5.75 || h >= 19.35) {
    lanternIntensity = 1;
  } else if (h < 7.0) {
    lanternIntensity = 1 - smoothstep(5.75, 7.0, h);
  } else if (h >= 17.75) {
    lanternIntensity = smoothstep(17.75, 19.35, h);
  }

  return {
    nightBlend,
    twilightWarmth,
    isDawn,
    lanternIntensity,
  };
}
