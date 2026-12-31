import { useEffect, useMemo, useState } from 'react';
import { usePanelOpen } from './panelState';
import { ChevronDown, ChevronUp, GripVertical, PanelRightClose, ScrollText } from 'lucide-react';
import {
  SettlementId,
  WorldEvent,
  WorldEventKind,
} from './economySimulation';

type EventFilter = 'all' | 'quests' | 'trade' | 'governance' | 'life' | 'nature' | 'alerts';

interface WorldEventsPanelProps {
  events: WorldEvent[];
  economyVersion: number;
  onSelectSettlement?: (id: SettlementId) => void;
  className?: string;
  /** Başlıktan sürükleme başlatır (verilmezse panel taşınamaz) */
  onDragStart?: (e: React.PointerEvent<HTMLElement>) => void;
  /** Panel haritanın üstünde serbest duruyorsa true */
  floating?: boolean;
  /** Serbest paneli yan panele geri takar */
  onDock?: () => void;
  /** Yalnızca açık panelin kutusuna eklenen sınıflar (saydamlık vb.) */
  panelClassName?: string;
}

const KIND_META: Record<
  WorldEventKind,
  { label: string; colorClass: string }
> = {
  trade_depart: { label: 'Sevkiyat', colorClass: 'text-sky-300' },
  trade_arrive: { label: 'Teslimat', colorClass: 'text-emerald-300' },
  policy_change: { label: 'Yönetim', colorClass: 'text-amber-300' },
  season_change: { label: 'Mevsim', colorClass: 'text-indigo-300' },
  stock_alert: { label: 'Ambar', colorClass: 'text-rose-300' },
  civic: { label: 'Şehir', colorClass: 'text-teal-300' },
  personal: { label: 'Sen', colorClass: 'text-amber-300' },
  raid: { label: 'Baskın', colorClass: 'text-red-400' },
  quest: { label: 'Lonca', colorClass: 'text-amber-200' },
  goblin_fission: { label: 'Goblin', colorClass: 'text-red-300' },
  goblin_leader: { label: 'Goblin', colorClass: 'text-red-300' },
  goblin_activity: { label: 'Goblin', colorClass: 'text-orange-300' },
  predator_descent: { label: 'Yırtıcı', colorClass: 'text-red-400' },
  wildlife_boom: { label: 'Doğa', colorClass: 'text-emerald-300' },
  wildlife_famine: { label: 'Doğa', colorClass: 'text-lime-300' },
  market: { label: 'Pazar', colorClass: 'text-yellow-300' },
  crisis: { label: 'Kriz', colorClass: 'text-rose-400' },
  festival: { label: 'Şenlik', colorClass: 'text-fuchsia-300' },
  npc: { label: 'Halk', colorClass: 'text-cyan-300' },
};

const FILTER_OPTIONS: { id: EventFilter; label: string }[] = [
  { id: 'all', label: 'Tümü' },
  { id: 'quests', label: 'Lonca' },
  { id: 'trade', label: 'Ticaret' },
  { id: 'governance', label: 'Yönetim' },
  { id: 'life', label: 'Yaşam' },
  { id: 'nature', label: 'Doğa' },
  { id: 'alerts', label: 'Tehlike' },
];

export function WorldEventsPanel({
  events,
  economyVersion,
  onSelectSettlement,
  className = '',
  onDragStart,
  floating = false,
  onDock,
  panelClassName = '',
}: WorldEventsPanelProps) {
  // Başlıktaki düğmelere basınca sürükleme başlamasın
  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!onDragStart || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    onDragStart(e);
  };
  const grip = onDragStart ? (
    <span
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        onDragStart(e);
      }}
      title="Sürükleyerek taşı"
      className="flex items-center text-slate-400 hover:text-slate-200 cursor-move touch-none shrink-0"
    >
      <GripVertical className="w-3.5 h-3.5" />
    </span>
  ) : null;
  const dockButton = floating && onDock ? (
    <button
      type="button"
      onClick={onDock}
      title="Yan panele geri tak"
      aria-label="Yan panele geri tak"
      className="flex items-center justify-center rounded-md p-1 text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
    >
      <PanelRightClose className="w-3.5 h-3.5" />
    </button>
  ) : null;
  const [open, setOpen] = usePanelOpen('olaylar', true);
  const [filter, setFilter] = useState<EventFilter>('all');
  const [seenEventId, setSeenEventId] = useState<number>(
    events[0]?.id ?? 0
  );

  const latestEventId = events[0]?.id ?? 0;

  useEffect(() => {
    if (open && latestEventId > seenEventId) {
      setSeenEventId(latestEventId);
    }
  }, [open, latestEventId, seenEventId, economyVersion]);

  const unreadCount = useMemo(() => {
    void economyVersion;
    if (open) return 0;
    let count = 0;
    for (const ev of events) {
      if (ev.id > seenEventId) count++;
      else break;
    }
    return count;
  }, [events, open, seenEventId, economyVersion]);

  const filteredEvents = useMemo(() => {
    void economyVersion;
    if (filter === 'all') return events;
    if (filter === 'quests') {
      return events.filter((ev) => ev.kind === 'quest');
    }
    if (filter === 'trade') {
      return events.filter(
        (ev) => ev.kind === 'trade_depart' || ev.kind === 'trade_arrive'
      );
    }
    if (filter === 'governance') {
      return events.filter(
        (ev) =>
          ev.kind === 'policy_change' ||
          ev.kind === 'season_change' ||
          ev.kind === 'civic'
      );
    }
    if (filter === 'life') {
      return events.filter(
        (ev) => ev.kind === 'personal' || ev.kind === 'market' || ev.kind === 'crisis' || ev.kind === 'festival' || ev.kind === 'npc'
      );
    }
    if (filter === 'nature') {
      return events.filter(
        (ev) =>
          ev.kind === 'wildlife_boom' ||
          ev.kind === 'wildlife_famine' ||
          ev.kind === 'predator_descent'
      );
    }
    return events.filter(
      (ev) =>
        ev.kind === 'stock_alert' ||
        ev.kind === 'raid' ||
        ev.kind === 'crisis' ||
        ev.kind === 'predator_descent' ||
        ev.kind === 'goblin_activity' ||
        ev.kind === 'goblin_leader' ||
        ev.kind === 'goblin_fission'
    );
  }, [events, filter, economyVersion]);

  if (!open) {
    return (
      <div className={`flex items-center gap-1 ${className}`}>
        {grip}
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setSeenEventId(latestEventId);
          }}
          className={`flex min-w-0 ${floating ? 'max-w-[420px]' : ''} flex-1 items-center gap-2 rounded-lg bg-[#12161b]/88 hover:bg-[#1a2028] border border-white/15 px-3 py-2 text-xs font-medium text-slate-100 shadow-lg transition-colors cursor-pointer whitespace-nowrap`}
        >
          <ScrollText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="shrink-0">Dünya Olayları</span>
          <span
            className={`shrink-0 font-mono tabular-nums text-[12px] ${
              unreadCount > 0 ? 'text-amber-300 font-semibold' : 'text-slate-300'
            }`}
          >
            {unreadCount > 0 ? `+${unreadCount} yeni` : `${events.length}`}
          </span>
          {events[0] && (
            <span className="min-w-0 flex-1 truncate text-left font-normal text-slate-300" title={events[0].title}>
              {events[0].title}
            </span>
          )}
          <ChevronUp className="ml-auto w-3.5 h-3.5 text-slate-300 shrink-0" />
        </button>
        {dockButton}
      </div>
    );
  }

  return (
    <section
      aria-label="Dünya Olayları"
      className={`w-[330px] sm:w-[380px] max-w-[calc(100vw-24px)] max-h-[42vh] flex flex-col rounded-lg bg-[#12161b]/90 border border-white/15 text-slate-100 shadow-2xl overflow-hidden ${className} ${panelClassName}`}
    >
      {/* Header Row */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/10 shrink-0 ${onDragStart ? 'cursor-move touch-none' : ''}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {grip}
          <ScrollText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <h2 className="text-xs font-semibold tracking-wide text-slate-100 whitespace-nowrap">
            Dünya Olayları
          </h2>
          <span aria-hidden="true" className="text-slate-400">
            ·
          </span>
          <span className="font-mono tabular-nums text-[12px] text-slate-300">
            {filteredEvents.length}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
        {dockButton}
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Dünya olayları panelini kapat"
          title="Paneli daralt"
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>Gizle</span>
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 px-3 py-1.5 border-b border-white/10 bg-[rgba(13,17,22,calc(var(--anl-op,1)*0.6))] shrink-0">
        {FILTER_OPTIONS.map((opt) => {
          const active = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-amber-400/20 text-amber-200 border border-amber-400/35'
                  : 'text-slate-300 hover:text-slate-100 hover:bg-white/5 border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Chronological Feed (newest on top) */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-white/5">
        {filteredEvents.length === 0 ? (
          <div className="px-4 py-6 text-xs text-slate-300 text-center">
            Bu kategoride henüz kaydedilmiş bir olay yok.
          </div>
        ) : (
          filteredEvents.map((ev) => {
            const meta = KIND_META[ev.kind];
            const clickable = Boolean(ev.settlementId && onSelectSettlement);
            return (
              <div
                key={ev.id}
                onClick={
                  clickable && ev.settlementId
                    ? () => onSelectSettlement?.(ev.settlementId!)
                    : undefined
                }
                role={clickable ? 'button' : undefined}
                tabIndex={clickable ? 0 : undefined}
                onKeyDown={
                  clickable && ev.settlementId
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectSettlement?.(ev.settlementId!);
                        }
                      }
                    : undefined
                }
                className={`px-3.5 py-2.5 space-y-1 transition-colors ${
                  clickable
                    ? 'hover:bg-white/[0.04] cursor-pointer focus-visible:outline-none focus-visible:bg-white/[0.06]'
                    : ''
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 text-[calc(11.5px*var(--anl-fs,1))]">
                  <span className={`font-semibold ${meta.colorClass}`}>
                    {meta.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-400 shrink-0">
                    {ev.timestampLabel}
                  </span>
                </div>
                <div className="text-[calc(13px*var(--anl-fs,1))] font-medium text-slate-50 leading-snug">
                  {ev.title}
                </div>
                <p className="text-[calc(12.5px*var(--anl-fs,1))] leading-relaxed text-slate-300">
                  {ev.detail}
                </p>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
