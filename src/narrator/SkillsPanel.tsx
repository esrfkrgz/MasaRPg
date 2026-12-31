import { useSyncExternalStore } from 'react';
import { usePanelOpen } from '../panelState';
import { ChevronDown, ChevronRight, Sparkles } from 'lucide-react';
import type { PlayerCharacter } from './character';
import { RECIPES } from './crafting';
import { narratorSession } from './session';
import {
  FACTION_LABEL,
  FAMILY_LABEL,
  INNATE,
  RACE_TRAIT_LABEL,
  SKILLS,
  SKILL_IDS,
  WOUNDS,
  choosePerk,
  eligiblePerks,
  factionWord,
  onProgressChange,
  perkDef,
  perkSlots,
  perkSlotsLeft,
  prog,
  progressVersion,
  raceTraits,
  skillLevel,
  skillProgress,
  titleLabel,
  totalSkillLevels,
  type FactionId,
  type SkillFamily,
} from './skills';

/**
 * Yan paneldeki "Beceriler" kartı: aileye göre beceriler ve ilerleme, yetenekler (seçilebilenler düğmeyle),
 * soy özellikleri, ortaya çıkmışsa doğuştan güç, yaralar, unvanlar, fraksiyonlar, kelle, etkiler, tarifler, serüvenler.
 */

const FAMILIES: SkillFamily[] = ['savas', 'doga', 'sosyal', 'zanaat', 'mistik'];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-white/10 pt-1">
      <div className="text-[11.5px] uppercase tracking-wide text-slate-400">{title}</div>
      <div className="text-[12px] leading-snug text-slate-300">{children}</div>
    </div>
  );
}

export function SkillsPanel({ character, className = '' }: { character: PlayerCharacter; className?: string }) {
  useSyncExternalStore(onProgressChange, progressVersion);
  const [open, setOpen] = usePanelOpen('beceriler', false);
  const collapsed = !open;
  const c = character;
  const p = prog(c);
  const total = totalSkillLevels(c);
  const choosable = perkSlotsLeft(c) > 0 ? eligiblePerks(c) : [];
  const traits = raceTraits(c.race);
  const sagas = p.sagas.filter((s) => s.status === 'aktif' || s.status === 'karar' || s.status === 'teslim');
  const facts = (Object.entries(p.factions) as [FactionId, number][]).filter(([, v]) => Math.abs(v) >= 5);
  const bounty = p.bounties.reduce((s, b) => s + b.amount, 0);
  return (
    <div className={`shrink-0 rounded-lg border border-white/15 bg-[#12161b] px-2 py-1.5 text-[12px] text-slate-200 shadow-lg ${className}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-1.5 cursor-pointer">
        <Sparkles className="w-3.5 h-3.5 text-amber-200" />
        <span className="font-semibold text-amber-200">Beceriler</span>
        <span className="text-slate-400">
          {total > 0 ? `${total} seviye` : 'henüz yok'}
          {choosable.length > 0 && <span className="ml-1 text-emerald-300">· yetenek seçilebilir</span>}
        </span>
        <span className="ml-auto text-slate-400">{collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}</span>
      </button>
      {!collapsed && (
        <div className="mt-1.5 max-h-[40vh] space-y-1.5 overflow-y-auto pr-0.5">
          {FAMILIES.map((fam) => {
            const ids = SKILL_IDS.filter((id) => SKILLS[id].family === fam && (skillLevel(c, id) > 0 || skillProgress(c, id) > 0));
            if (!ids.length) return null;
            return (
              <div key={fam}>
                <div className="text-[11.5px] uppercase tracking-wide text-slate-400">{FAMILY_LABEL[fam]}</div>
                {ids.map((id) => {
                  const lv = skillLevel(c, id);
                  const gate = p.skills[id]?.gate ?? 4;
                  return (
                    <div key={id} className="flex items-center gap-1.5" title={SKILLS[id].hint}>
                      <span className="w-28 truncate text-slate-200">{SKILLS[id].label}</span>
                      <span className="w-4 text-right text-amber-100">{lv}</span>
                      <div className="h-1 flex-1 overflow-hidden rounded bg-white/10">
                        <div className="h-full bg-amber-300/70" style={{ width: `${skillProgress(c, id) * 100}%` }} />
                      </div>
                      {lv >= gate && lv < 10 && <span className="text-[9.5px] text-rose-300" title="Daha ilerisi için usta gerekir">usta</span>}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {total === 0 && <div className="text-[12px] text-slate-400">Henüz hiçbir şeyde eğitimli değilsin. Yaparak, izleyerek, ders alarak ve okuyarak öğrenirsin.</div>}

          <Section title={`Yetenekler (${p.perks.length}/${perkSlots(c)})`}>
            {p.perks.length ? p.perks.map((id) => perkDef(id)?.label).join(' · ') : <span className="text-slate-400">yok</span>}
            {choosable.length > 0 && (
              <div className="mt-0.5 flex flex-wrap gap-1">
                {choosable.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    title={d.desc}
                    onClick={() => narratorSession.engineNote(choosePerk(c, d.id))}
                    className="rounded border border-emerald-400/40 bg-emerald-400/10 px-1.5 py-0.5 text-[11.5px] text-emerald-100 hover:bg-emerald-400/25 cursor-pointer"
                  >
                    + {d.label}
                  </button>
                ))}
              </div>
            )}
          </Section>

          {(traits.length > 0 || p.innate?.revealed) && (
            <Section title="Soy ve beden">
              {[...traits.map((t) => RACE_TRAIT_LABEL[t]), ...(p.innate?.revealed ? [`${INNATE[p.innate.id].label} (doğuştan)`] : [])].join(' · ')}
            </Section>
          )}
          {p.wounds.length > 0 && (
            <Section title="Kalıcı yaralar">
              {p.wounds.map((w) => (
                <div key={w.id} className="text-rose-200">
                  {WOUNDS[w.id].label}
                  {w.severity === 2 ? ' (ağır)' : ''}: <span className="text-slate-400">{WOUNDS[w.id].effect}</span>
                </div>
              ))}
            </Section>
          )}
          {p.titles.length > 0 && <Section title="Unvanlar">{p.titles.map(titleLabel).join(' · ')}</Section>}
          {facts.length > 0 && (
            <Section title="Adın">
              {facts.map(([f, v]) => `${FACTION_LABEL[f]}: ${factionWord(v)}`).join(' · ')}
            </Section>
          )}
          {bounty >= 20 && (
            <Section title="Aranıyorsun">
              <span className="text-rose-300">Başında toplam {Math.round(bounty / 10)} gümüş ödül var.</span>
            </Section>
          )}
          {p.buffs.length > 0 && <Section title="Geçici etkiler">{p.buffs.map((b) => b.label).join(' · ')}</Section>}
          {p.pet && (
            <Section title="Hayvan dostun">
              {p.pet.name} ({p.pet.kind})
            </Section>
          )}
          <Section title="Bildiğin tarifler">{p.recipes.map((r) => RECIPES.find((x) => x.id === r)?.label ?? r).join(' · ')}</Section>
          {sagas.length > 0 && (
            <Section title="Serüvenler">
              {sagas.map((s) => (
                <div key={s.id}>
                  <span className="text-amber-100">{s.title}</span>{' '}
                  <span className="text-slate-400">
                    {s.status === 'karar' ? 'karar bekliyor' : s.status === 'teslim' ? 'teslim edilecek' : `${Math.min(s.progress, s.need)}/${s.need}`}
                  </span>
                </div>
              ))}
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
