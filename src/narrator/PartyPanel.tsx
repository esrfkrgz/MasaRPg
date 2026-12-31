import { useState, useSyncExternalStore } from 'react';
import { usePanelOpen } from '../panelState';
import { ChevronDown, ChevronRight, Heart, Users } from 'lucide-react';
import { PortraitThumb } from '../PortraitView';
import { FEAR_LABEL } from './companions';
import { STAGE_LABEL, attitudeWord, getParty, healthWord, members, moodWord, onPartyChange, pairOf, type Companion } from './party';

/**
 * Yan paneldeki parti kartı: yoldaşların portresi, durumu, sana bakışı ve aranızdaki bağ.
 * Değerler sayıyla değil sözle gösterilir; yalnızca karakterin bildikleri görünür.
 */

function subscribe(l: () => void) {
  return onPartyChange(l);
}

function raceOf(c: Companion): 'insan' | 'elf' | 'hayvan-soylu' {
  return c.race === 'elf' ? 'elf' : c.race === 'hayvan-kin' ? 'hayvan-soylu' : 'insan';
}

function HpBar({ c }: { c: Companion }) {
  const r = Math.max(0, Math.min(1, c.hp / c.maxHp));
  const color = r >= 0.6 ? 'bg-emerald-400/80' : r >= 0.3 ? 'bg-amber-400/80' : 'bg-rose-500/80';
  return (
    <div className="h-1 w-full rounded bg-white/10 overflow-hidden" title={healthWord(c)}>
      <div className={`h-full ${color}`} style={{ width: `${r * 100}%` }} />
    </div>
  );
}

function MemberRow({ c, open, onToggle }: { c: Companion; open: boolean; onToggle: () => void }) {
  const others = members().filter((m) => m.id !== c.id);
  const rels = others
    .map((o) => {
      const p = pairOf(c.id, o.id);
      const w =
        p.stage >= 6
          ? 'sevgilisi'
          : p.stage >= 5
            ? 'flörtleşiyorlar'
            : p.stage >= 4
              ? 'ilgi var gibi'
              : p.tension >= 60
                ? 'nefret ediyor'
                : p.tension >= 35
                  ? 'gergin'
                  : p.affection >= 50
                    ? 'çok iyi anlaşıyor'
                    : p.affection >= 25
                      ? 'arkadaş'
                      : null;
      return w ? `${o.name.split(' ')[0]}: ${w}` : null;
    })
    .filter(Boolean);
  return (
    <div className="rounded-md border border-white/10 bg-white/[0.03] p-1.5">
      <div className="flex gap-2">
        <PortraitThumb
          person={{ id: c.residentId ?? c.id, name: c.name, subtitle: c.role, race: raceOf(c), info: c.look, inactive: c.downed }}
          className="scale-[0.85] origin-top-left -mr-1.5 -mb-2"
        />
        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left cursor-pointer">
          <div className="flex items-center gap-1">
            {open ? <ChevronDown className="w-3 h-3 text-slate-400" /> : <ChevronRight className="w-3 h-3 text-slate-400" />}
            <span className="truncate font-semibold text-amber-100">{c.name}</span>
            {c.stage >= 4 && <Heart className={`w-3 h-3 shrink-0 ${c.stage >= 6 ? 'text-rose-400 fill-rose-400' : 'text-rose-300'}`} />}
          </div>
          <div className="truncate text-[11.5px] text-slate-400">
            {c.role} · {healthWord(c)} · {moodWord(c)}
          </div>
          <HpBar c={c} />
          <div className="mt-0.5 truncate text-[11.5px] text-slate-300">
            {STAGE_LABEL[c.stage]} · {attitudeWord(c)}
          </div>
          {c.bound && <div className="text-[11.5px] text-orange-300">Esirin (azat edilmedi)</div>}
          {c.wish && <div className="truncate text-[11.5px] text-sky-200/90">İstiyor: {c.wish.text}</div>}
          {c.leaveWarnedAt != null && <div className="text-[11.5px] text-rose-300">Ayrılmayı düşünüyor</div>}
        </button>
      </div>
      {open && (
        <div className="mt-1.5 space-y-0.5 border-t border-white/10 pt-1 text-[11.5px] leading-snug text-slate-300">
          <div>
            <span className="text-slate-400">Mizacı:</span> {c.traits.join(', ')}
          </div>
          <div>
            <span className="text-slate-400">{c.goalKnown ? 'Amacı:' : 'Dışarıdan:'}</span> {c.goalKnown ? c.goal : c.goalHint}
            {c.questDone ? ' (gerçekleşti)' : c.promised ? ' (söz verdin)' : ''}
          </div>
          {c.fearsKnown.length > 0 && (
            <div>
              <span className="text-slate-400">Korkuları:</span> {c.fearsKnown.map((f) => FEAR_LABEL[f]).join(', ')}
            </div>
          )}
          {c.learned.map((l, i) => (
            <div key={i} className="text-slate-400">
              • {l}
            </div>
          ))}
          {rels.length > 0 && (
            <div>
              <span className="text-slate-400">Diğerleriyle:</span> {rels.join(' · ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function PartyPanel({ className = '' }: { className?: string }) {
  useSyncExternalStore(subscribe, () => getParty().version);
  const [open, setOpen] = usePanelOpen('parti', true);
  const collapsed = !open;
  const [openId, setOpenId] = useState<string | null>(null);
  const ms = members();
  const gone = Object.values(getParty().companions).filter((c) => (c.status === 'ayrildi' || c.status === 'oldu') && c.leftAt != null);
  if (!ms.length && !gone.length) return null;
  return (
    <div className={`shrink-0 rounded-lg border border-white/15 bg-[#12161b] px-2 py-1.5 text-[12px] text-slate-200 shadow-lg ${className}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-1.5 cursor-pointer">
        <Users className="w-3.5 h-3.5 text-amber-200" />
        <span className="font-semibold text-amber-200">Parti</span>
        <span className="text-slate-400">{ms.length ? `${ms.length} yoldaş` : 'kimse yok'}</span>
        <span className="ml-auto text-slate-400">{collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}</span>
      </button>
      {!collapsed && (
        <div className="mt-1.5 max-h-[34vh] space-y-1.5 overflow-y-auto pr-0.5">
          {ms.map((c) => (
            <MemberRow key={c.id} c={c} open={openId === c.id} onToggle={() => setOpenId(openId === c.id ? null : c.id)} />
          ))}
          {gone.length > 0 && (
            <div className="text-[11.5px] text-slate-400">
              Ayrılanlar: {gone.map((c) => `${c.name} (${c.status === 'oldu' ? 'öldü' : c.leftReason ?? 'ayrıldı'})`).join(' · ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
