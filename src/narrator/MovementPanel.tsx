import { useSyncExternalStore } from 'react';
import { Footprints, PanelRightClose } from 'lucide-react';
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
  const st = trailStatus(character, knowledge, economy, minutes);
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
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-300 flex-1">Hareket</span>
        {floating && onDock && (
          <button type="button" onClick={onDock} title="Yan panele geri tak" className="rounded-md p-0.5 text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer">
            <PanelRightClose className="w-3.5 h-3.5" />
          </button>
        )}
      </header>
      <div className="mt-1 flex flex-col gap-1">
        {MODES.map((m) => {
          const on = m.get(character);
          return (
            <label key={m.id} title={m.hint} className="flex items-center gap-2 text-[11.5px] cursor-pointer">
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
        <div className="text-[10.5px] leading-snug text-slate-400">
          {knowledge.currentSettlement
            ? 'Yerleşimdesin; iz bırakmıyorsun.'
            : st.makers === 0
              ? 'Elf adımları iz bırakmaz.'
              : st.fresh != null
                ? `İzlerin ~${st.fresh} dk daha okunur${st.word ? ` (${st.word})` : ''}.`
                : 'Arkanda taze iz yok.'}
        </div>
        {st.pursuers.length > 0 && <div className="text-[10.5px] leading-snug text-rose-300">Peşinde: {st.pursuers.join(', ')}</div>}
      </div>
    </section>
  );
}
