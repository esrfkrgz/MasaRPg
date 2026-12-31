import { useSyncExternalStore } from 'react';
import { ChevronDown, ChevronRight, Footprints, PanelRightClose } from 'lucide-react';
import { usePanelOpen } from '../panelState';
import { getEncounter } from './actions';
import type { WorldEconomyState } from '../economySimulation';
import type { PlayerKnowledge } from '../playerKnowledge';
import type { PlayerCharacter } from './character';
import { narratorSession } from './session';
import { onProgressChange, progressVersion } from './skills';
import { isStealth, setStealth, STEALTH_SPEED, trailStatus } from './trails';

/**
 * "Hareket" paneli: yürüyüş kipleri. Şimdilik Gizli mod; ileride başka kipler (koşmak,
 * gece yürüyüşü …) aynı listeye eklenir. Başlığından sürüklenir, yan panele bırakınca geri takılır.
 */

interface ModeDef {
  id: string;
  label: string;
  hint: string;
  get: (c: PlayerCharacter) => boolean;
  set: (c: PlayerCharacter, on: boolean) => string;
}

const MODES: ModeDef[] = [
  {
    id: 'gizli',
    label: 'Gizli mod',
    hint: `İzlerini örtersin; ~%${Math.round((1 - STEALTH_SPEED) * 100)} yavaş ve daha yorucu. Başarı gizlilik/iz becerine ve partine bağlı.`,
    get: isStealth,
    set: (c, on) => setStealth(c, on),
  },
];

export function MovementPanel({
  character,
  knowledge,
  economy,
  minutes,
  className = '',
  floating = false,
  onDragStart,
  onDock,
}: {
  character: PlayerCharacter;
  knowledge: PlayerKnowledge;
  economy: WorldEconomyState;
  minutes: number;
  className?: string;
  floating?: boolean;
  onDragStart?: (e: React.PointerEvent<HTMLElement>) => void;
  onDock?: () => void;
}) {
  useSyncExternalStore(onProgressChange, progressVersion);
  const [open, setOpen] = usePanelOpen('hareket', true);
  const st = trailStatus(character, knowledge, economy, minutes);
  const stealthOn = MODES.some((m) => m.get(character));
  // Yeni oyuncuyu sistem diliyle karşılamamak için panel ilk tehlikeye (peşine düşen, düşmanca karşılaşma)
  // ya da gizli moda kadar gizli kalır; bir kez göründükten sonra hep görünür.
  const relevant = stealthOn || st.pursuers.length > 0 || !!getEncounter()?.hostile;
  if (!relevant && !movementPanelSeen()) return null;
  if (relevant) markMovementPanelSeen();
  return (
    <section aria-label="Hareket" className={`rounded-lg border border-white/10 bg-[#12161b]/90 px-2 py-1.5 text-slate-200 ${className}`}>
      <header
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button, input')) return;
          onDragStart?.(e);
        }}
        title="Sürükleyerek taşı"
        className="flex items-center gap-1.5 cursor-move touch-none select-none"
      >
        <Footprints className="w-3.5 h-3.5 text-amber-300" />
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex flex-1 min-w-0 items-center gap-1.5 cursor-pointer text-left">
          <span className="text-[12px] font-semibold uppercase tracking-wide text-slate-200">Hareket</span>
          {!open && (stealthOn || st.pursuers.length > 0) && (
            <span className={`truncate text-[12px] normal-case ${st.pursuers.length > 0 ? 'text-rose-300' : 'text-amber-200'}`}>
              {st.pursuers.length > 0 ? `Peşinde ${st.pursuers.length} kişi` : 'Gizli moddasın'}
            </span>
          )}
          <span className="ml-auto text-slate-400">{open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}</span>
        </button>
        {floating && onDock && (
          <button type="button" onClick={onDock} title="Yan panele geri tak" className="rounded-md p-0.5 text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer">
            <PanelRightClose className="w-3.5 h-3.5" />
          </button>
        )}
      </header>
      {open && (
      <div className="mt-1 flex flex-col gap-1">
        {MODES.map((m) => {
          const on = m.get(character);
          return (
            <label key={m.id} title={m.hint} className="flex items-center gap-2 text-[12.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={on}
                onChange={(e) => {
                  const text = m.set(character, e.target.checked);
                  narratorSession.engineNote(text);
                }}
                className="accent-amber-400 cursor-pointer"
              />
              <span className={on ? 'text-amber-200 font-semibold' : ''}>{m.label}</span>
            </label>
          );
        })}
        <div className="text-[12px] leading-snug text-slate-400">
          {knowledge.currentSettlement
            ? 'Yerleşimdesin; iz bırakmıyorsun.'
            : st.makers === 0
              ? 'Elf adımları iz bırakmaz.'
              : st.fresh != null
                ? `İzlerin ~${st.fresh} dk daha okunur${st.word ? ` (${st.word})` : ''}.`
                : 'Arkanda taze iz yok.'}
        </div>
        {st.pursuers.length > 0 && <div className="text-[12px] leading-snug text-rose-300">Peşinde: {st.pursuers.join(', ')}</div>}
      </div>
      )}
    </section>
  );
}

const SEEN_KEY = 'masarpg.hareketGoruldu';
function movementPanelSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}
function markMovementPanelSeen() {
  try {
    if (localStorage.getItem(SEEN_KEY) !== '1') localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* yok say */
  }
}
