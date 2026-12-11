import React from 'react';
import type { AdventurerParty, GuildSystemState } from './guildSimulation';
import { memberAge, memberTies, TRAIT_HINT, type PartyMember } from './guildMembers';
import { PortraitThumb } from './PortraitView';
import { portraitUrl, silhouetteUrl, usePortraitVersion } from './portraits';
import { formatMoneyCompact } from './currency';

/**
 * Lonca partilerinin üyeleri: küçük portre (yoksa siluet + "Yükle"), rol, yaş,
 * mizaç, ustalık, bağlılık, yara ve parti içi dostluk/küskünlük.
 */

const STATUS_CLASS: Record<PartyMember['status'], string> = {
  sağlam: 'text-emerald-300',
  yaralı: 'text-amber-300',
  'ağır yaralı': 'text-rose-300',
};

const RACE_LABEL: Record<PartyMember['race'], string> = {
  insan: 'İnsan',
  elf: 'Elf',
  'hayvan-soylu': 'Hayvan-soylu',
  cüce: 'Cüce',
  ork: 'Ork',
  kuzeyli: 'Kuzeyli',
};

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <svg viewBox="0 0 100 3" preserveAspectRatio="none" className="block h-[3px] w-full overflow-hidden rounded-full" aria-hidden="true">
      <rect width="100" height="3" fill="rgba(255,255,255,0.08)" />
      <rect width={Math.max(3, Math.round(value))} height="3" fill={color} />
    </svg>
  );
}

export function partyRankSummary(guild: GuildSystemState): string {
  const n = { C: 0, B: 0, A: 0 };
  for (const p of guild.parties) n[p.rank] += 1;
  return [n.C ? `${n.C} C` : '', n.B ? `${n.B} B` : '', n.A ? `${n.A} A` : ''].filter(Boolean).join(' · ');
}

export function PartyMemberRow({ party, m, now, dense = false }: { party: AdventurerParty; m: PartyMember; now: number; dense?: boolean }) {
  const ties = memberTies(party, m);
  const age = memberAge(m, now);
  const woundLeft = m.woundUntil !== undefined ? Math.max(0, Math.ceil((m.woundUntil - now) / 1440)) : 0;
  const info = [
    m.bio,
    `Mizaç: ${m.traits.map((t) => `${t} (${TRAIT_HINT[t]})`).join(' ')}`,
    `${m.missions} sefer · aldığı pay ${formatMoneyCompact(m.sharesCopper)}`,
  ].join('\n');
  return (
    <div className="flex gap-2">
      <PortraitThumb
        className={dense ? 'scale-90 origin-top-left' : ''}
        person={{
          id: m.id,
          name: m.name,
          subtitle: `${m.role} · ${party.name}`,
          race: m.race,
          info,
          statusText: m.status !== 'sağlam' ? m.status : undefined,
        }}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[11px] font-semibold text-slate-100">{m.name}</span>
          <span className={`shrink-0 text-[10px] ${STATUS_CLASS[m.status]}`}>
            {m.status === 'sağlam' ? 'Sağlam' : `${m.status === 'yaralı' ? 'Yaralı' : 'Ağır yaralı'}${woundLeft > 0 ? ` · ${woundLeft} gün` : ''}`}
          </span>
        </div>
        <div className="truncate text-[10px] text-slate-400">
          {m.role} · {RACE_LABEL[m.race]} · {age} yaş
          {m.wound ? <span className="text-rose-300/80"> · {m.wound}</span> : null}
        </div>
        <div className="flex flex-wrap gap-1">
          {m.traits.map((t) => (
            <span key={t} title={TRAIT_HINT[t]} className="rounded border border-white/10 bg-white/[0.04] px-1 text-[9px] leading-4 text-slate-300">
              {t}
            </span>
          ))}
          {m.notableId && (
            <span className="rounded border border-amber-300/25 bg-amber-300/10 px-1 text-[9px] leading-4 text-amber-200" title="Kartlı bir aileden büyüyüp loncaya katıldı">
              yerli
            </span>
          )}
        </div>
        {!dense && (
          <div className="grid grid-cols-2 gap-x-3 pt-0.5 text-[9px] tabular-nums text-slate-500">
            <div>
              <div className="flex justify-between"><span>Ustalık</span><span className="text-slate-300">{Math.round(m.skill)}</span></div>
              <Bar value={m.skill} color="rgba(56,189,248,0.8)" />
            </div>
            <div>
              <div className="flex justify-between"><span>Bağlılık</span><span className="text-slate-300">{Math.round(m.loyalty)}</span></div>
              <Bar value={m.loyalty} color={m.loyalty < 30 ? 'rgba(248,113,113,0.85)' : 'rgba(251,191,36,0.8)'} />
            </div>
          </div>
        )}
        {(ties.friend || ties.rival) && (
          <div className="truncate text-[9px] text-slate-500">
            {ties.friend && <span>Can dostu: <span className="text-emerald-300/80">{ties.friend}</span></span>}
            {ties.friend && ties.rival && ' · '}
            {ties.rival && <span>Küs: <span className="text-rose-300/80">{ties.rival}</span></span>}
          </div>
        )}
      </div>
    </div>
  );
}

export function PartyMembersList({ party, now, dense = false }: { party: AdventurerParty; now: number; dense?: boolean }) {
  const members = party.members ?? [];
  if (members.length === 0) return null;
  return (
    <div className={`grid gap-2 ${dense ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
      {members.map((m) => (
        <PartyMemberRow key={m.id} party={party} m={m} now={now} dense={dense} />
      ))}
    </div>
  );
}

export function PartyFinanceLine({ party }: { party: AdventurerParty }) {
  const debt = party.debtCopper ?? 0;
  return (
    <div className="flex flex-wrap gap-x-3 text-[10px] tabular-nums text-slate-400">
      <span>Teçhizat: <strong className="text-slate-200">%{Math.round(party.gear ?? 0)}</strong></span>
      {(party.lastShareEachCopper ?? 0) > 0 && (
        <span>Son pay: <strong className="text-amber-200">{formatMoneyCompact(party.lastShareEachCopper ?? 0)}</strong>/kişi</span>
      )}
      <span>Dağıtılan pay: <strong className="text-slate-200">{formatMoneyCompact(party.sharesPaidCopper ?? 0)}</strong></span>
      {debt > 0 && <span className="text-rose-300">Borç: {formatMoneyCompact(debt)}</span>}
    </div>
  );
}

export function GuildMemorial({ guild }: { guild: GuildSystemState }) {
  const list = (guild.memorial ?? []).slice(0, 14);
  const free = guild.freeAgents ?? [];
  if (list.length === 0 && free.length === 0) return null;
  return (
    <div className="space-y-2 px-3 py-2.5">
      {free.length > 0 && (
        <div className="text-[10px] text-slate-400">
          <span className="font-semibold text-slate-300">Handa iş bekleyenler: </span>
          {free.map((m) => `${m.name} (${m.role})`).join(', ')}
        </div>
      )}
      {list.length > 0 && (
        <div className="space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Lonca defteri · ayrılanlar ve ölenler</div>
          {list.map((f) => (
            <div key={`${f.id}-${f.at}`} className="text-[10px] leading-snug text-slate-400">
              <span className={f.reason === 'öldü' ? 'text-rose-300' : 'text-slate-200'}>{f.reason === 'öldü' ? '✝ ' : ''}{f.name}</span>
              <span className="text-slate-500"> · {f.role}, {f.partyName} — </span>
              {f.note}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Haritada partinin üstüne gelince fare yanında beliren küçük kart (tıklanmaz). */
export function PartyHoverCard({ party, now, x, y }: { party: AdventurerParty; now: number; x: number; y: number }) {
  usePortraitVersion();
  const members = party.members ?? [];
  const left = Math.min(x + 18, (typeof window !== 'undefined' ? window.innerWidth : 1600) - 300);
  const top = Math.min(y + 14, (typeof window !== 'undefined' ? window.innerHeight : 900) - 70 - members.length * 46);
  return (
    <div
      className="pointer-events-none fixed z-30 w-[280px] rounded-lg border border-white/15 bg-[#12161b]/95 p-2.5 text-slate-100 shadow-2xl"
      style={{ left, top: Math.max(8, top) }}
    >
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="truncate text-xs font-semibold text-amber-200">{party.name}</span>
        <span className="shrink-0 text-[10px] text-slate-400">{party.rank} Sınıfı · %{Math.round(party.healthPct)}</span>
      </div>
      <div className="space-y-1">
        {members.map((m) => (
          <div key={m.id} className="flex items-center gap-2">
            <img
              src={portraitUrl(m.id, 'kucuk') ?? silhouetteUrl(m.race)}
              alt=""
              className="h-10 w-7 shrink-0 rounded border border-white/10 bg-black/30 object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-1 text-[10.5px]">
                <span className="truncate font-medium text-slate-100">{m.name}</span>
                <span className={`shrink-0 ${STATUS_CLASS[m.status]}`}>{m.status}</span>
              </div>
              <div className="truncate text-[9.5px] text-slate-400">
                {m.role} · {memberAge(m, now)} yaş · {m.traits.join(', ')}
              </div>
            </div>
          </div>
        ))}
      </div>
      {party.lastOutcomeNote && <p className="mt-1.5 line-clamp-2 text-[10px] leading-snug text-slate-400">{party.lastOutcomeNote}</p>}
    </div>
  );
}
