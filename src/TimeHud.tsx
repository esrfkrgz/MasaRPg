import { START_YEAR_YS } from './lore';
import { Moon, Pause, Play, Sun, Sunrise, Sunset } from 'lucide-react';
import type { WeatherId } from './economySimulation';
import { GameCalendarState, GameSpeed } from './gameTime';

interface TimeHudProps {
  calendar: GameCalendarState;
  speed: GameSpeed;
  weatherId?: WeatherId;
  weatherLabel?: string;
  onChangeSpeed: (next: GameSpeed) => void;
  /** Oyuncu modunda zaman yalnızca eylemlerle ilerler; hız düğmeleri gizlenir. */
  showSpeed?: boolean;
  className?: string;
}

const SPEED_OPTIONS: GameSpeed[] = [1, 2, 10, 500];

export function TimeHud({
  calendar,
  speed,
  weatherId = 'clear',
  weatherLabel,
  onChangeSpeed,
  showSpeed = true,
  className = '',
}: TimeHudProps) {
  const PhaseIcon =
    calendar.phase === 'night'
      ? Moon
      : calendar.phase === 'dawn'
        ? Sunrise
        : calendar.phase === 'dusk'
          ? Sunset
          : Sun;

  const iconTone =
    calendar.phase === 'night'
      ? 'text-sky-300'
      : calendar.phase === 'dawn'
        ? 'text-rose-300'
        : calendar.phase === 'dusk'
          ? 'text-orange-300'
          : 'text-amber-300';

  const weatherTone =
    weatherId === 'storm'
      ? 'text-indigo-300'
      : weatherId === 'snow'
        ? 'text-cyan-200'
        : weatherId === 'rain'
          ? 'text-sky-300'
          : 'text-slate-300';

  return (
    <div
      className={`flex items-center gap-2 rounded-lg bg-[#12161b]/88 border border-white/15 px-3 py-1.5 text-xs text-slate-100 shadow-lg ${className}`}
    >
      {/* Calendar & Clock Metadata (unboxed text with typographic separators, tabular numerals) */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
        <PhaseIcon className={`w-3.5 h-3.5 shrink-0 ${iconTone}`} aria-hidden="true" />
        <span className="font-mono tabular-nums font-medium text-slate-100">
          {START_YEAR_YS + calendar.year} Y.S.
        </span>
        <span aria-hidden="true" className="text-slate-500">
          ·
        </span>
        <span className="font-mono tabular-nums text-slate-200">
          {calendar.day}. Gün
        </span>
        <span aria-hidden="true" className="text-slate-500 hidden md:inline">
          ·
        </span>
        <span
          className={`text-[11px] hidden md:inline ${
            calendar.isWinter ? 'text-sky-300' : 'text-slate-300'
          }`}
        >
          {calendar.seasonLabel}
        </span>
        {weatherLabel && (
          <>
            <span aria-hidden="true" className="text-slate-500 hidden lg:inline">
              ·
            </span>
            <span className={`text-[11px] hidden lg:inline ${weatherTone}`}>
              {weatherLabel}
            </span>
          </>
        )}
        <span aria-hidden="true" className="text-slate-500">
          ·
        </span>
        <span className="font-mono tabular-nums font-semibold text-amber-200 min-w-[38px]">
          {calendar.formattedTime}
        </span>
        <span aria-hidden="true" className="text-slate-500 hidden sm:inline">
          ·
        </span>
        <span className="text-[11px] text-slate-400 hidden sm:inline min-w-[42px]">
          {calendar.phaseLabel}
        </span>
      </div>

      {showSpeed && <div className="h-4 w-px bg-white/15 shrink-0" />}

      {/* Pause & Speed Controls (x1, x2, x10, x500) */}
      {showSpeed && (
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={() => onChangeSpeed(speed === 0 ? 1 : 0)}
          aria-label={speed === 0 ? 'Zamanı başlat' : 'Zamanı duraklat'}
          title={speed === 0 ? 'Devam et (Boşluk)' : 'Duraklat (Boşluk)'}
          className={`flex items-center justify-center rounded-md px-1.5 py-1 transition-colors cursor-pointer shrink-0 ${
            speed === 0
              ? 'bg-sky-400/20 text-sky-200 border border-sky-400/40'
              : 'text-slate-300 hover:text-white hover:bg-white/10 border border-transparent'
          }`}
        >
          {speed === 0 ? (
            <Play className="w-3.5 h-3.5" />
          ) : (
            <Pause className="w-3.5 h-3.5" />
          )}
        </button>

        {SPEED_OPTIONS.map((opt) => {
          const active = speed === opt;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onChangeSpeed(opt)}
              aria-label={`Hız x${opt}`}
              className={`rounded-md px-2 py-1 font-mono tabular-nums text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                  : 'text-slate-300 hover:text-white hover:bg-white/10 border border-transparent'
              }`}
            >
              x{opt}
            </button>
          );
        })}
      </div>
      )}
    </div>
  );
}
