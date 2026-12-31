import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  Compass,
  Scale,
  Scroll,
  Shield,
  Sparkles,
  Swords,
  Trees,
  Users,
  X,
} from 'lucide-react';
import {
  REGIONAL_ECONOMY_TARIFF,
  formatMoney,
  formatMoneyCompact,
} from './currency';
import { formatDurationMinutes } from './economySimulation';
import {
  AdventurerParty,
  GuildQuest,
  GuildRank,
  GuildSystemState,
  PartyStatus,
} from './guildSimulation';
import { GuildMemorial, PartyFinanceLine, PartyMembersList, partyRankSummary } from './PartyMembersView';

type GuildViewTab = 'quests' | 'parties' | 'logs' | 'tariff';
type QuestFilter = 'open_active' | 'all' | 'goblin' | 'forest';

const RANK_BADGE: Record<GuildRank, string> = {
  A: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  B: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  C: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
};

const PARTY_STATUS_META: Record<PartyStatus, { label: string; colorClass: string }> = {
  idle: { label: 'Handa Hazır', colorClass: 'text-emerald-300' },
  marching_out: { label: 'Göreve İlerliyor', colorClass: 'text-sky-300' },
  investigating: { label: 'İz Sürüyor', colorClass: 'text-amber-300' },
  engaged: { label: 'Sahada / Çatışmada', colorClass: 'text-orange-300' },
  retreating: { label: 'Geri Çekiliyor', colorClass: 'text-rose-300' },
  returning: { label: 'Altınova’ya Dönüyor', colorClass: 'text-teal-300' },
  recovering: { label: 'Yaralı / Dinleniyor', colorClass: 'text-amber-300' },
};

function getQuestKindLabel(kind: GuildQuest['kind']): string {
  switch (kind) {
    case 'camp_rumor':
      return 'Kamp Şüphesi';
    case 'camp_confirmed':
      return 'Doğrulanmış Kamp';
    case 'forest_herb':
      return 'Orman Bitki';
    case 'forest_beast':
      return 'Orman Avı';
    case 'caravan_escort':
      return 'Kervan Eskortu';
    case 'major_defense':
      return 'Garnizon Harekatı';
    default:
      return 'Sürekli Ödül';
  }
}

function getQuestStatusMeta(status: GuildQuest['status']): {
  label: string;
  colorClass: string;
} {
  switch (status) {
    case 'open':
      return { label: 'İlanda', colorClass: 'text-amber-300' };
    case 'active':
      return { label: 'Parti Görevde', colorClass: 'text-sky-300' };
    case 'escalated':
      return { label: 'Üst Sınıfa Devredildi', colorClass: 'text-orange-300' };
    case 'completed':
      return { label: 'Tamamlandı', colorClass: 'text-emerald-300' };
    case 'failed':
      return { label: 'Bozgun / Başarısız', colorClass: 'text-rose-300' };
    default:
      return { label: 'Kapandı', colorClass: 'text-slate-400' };
  }
}

interface GuildBoardContentProps {
  guild: GuildSystemState;
  currentMinutes: number;
  economyVersion: number;
  compact?: boolean;
  /** Oyuncu modunda: yalnızca ilanlar ve senin üstlendiğin işler; NPC partileri yalnızca evde. */
  playerView?: boolean;
}

export function GuildBoardContent({
  guild,
  currentMinutes,
  economyVersion,
  compact = false,
  playerView = false,
}: GuildBoardContentProps) {
  const [tab, setTab] = useState<GuildViewTab>('quests');
  const [questFilter, setQuestFilter] = useState<QuestFilter>('open_active');

  const { openCount, activeCount, filteredQuests } = useMemo(() => {
    void economyVersion;
    let open = 0;
    let active = 0;
    for (const q of guild.quests) {
      if (q.status === 'open') open++;
      else if (q.status === 'active') active++;
    }

    let list = guild.quests;
    if (questFilter === 'open_active') {
      list = guild.quests.filter((q) => q.status === 'open' || q.status === 'active');
    } else if (questFilter === 'goblin') {
      list = guild.quests.filter(
        (q) =>
          q.kind === 'camp_rumor' ||
          q.kind === 'camp_confirmed' ||
          q.kind === 'caravan_escort'
      );
    } else if (questFilter === 'forest') {
      list = guild.quests.filter(
        (q) => q.kind === 'forest_herb' || q.kind === 'forest_beast'
      );
    }
    if (playerView) {
      // Oyuncu modunda panoda yalnızca ilanlar ve senin üstlendiğin işler görünür.
      list = list.filter((q) => q.status === 'open' || q.assignedPartyId === 'oyuncu');
    }

    return {
      openCount: open,
      activeCount: active,
      filteredQuests: list.slice(0, 24),
    };
  }, [guild.quests, questFilter, economyVersion, playerView]);

  /** Oyuncu modunda yalnızca evde bulunan (masada bekleyen) partiler gösterilir; diğerleri gizlenir. */
  const visibleParties = playerView
    ? guild.parties.filter((p) => (p.status === 'idle' || p.status === 'recovering') && (p.members?.length ?? 0) > 0)
    : guild.parties;
  const visibleTabs: GuildViewTab[] = playerView ? ['quests', 'parties'] : ['quests', 'parties', 'tariff', 'logs'];

  const partyById = useMemo(() => {
    const map = new Map<string, AdventurerParty>();
    for (const p of guild.parties) {
      map.set(p.id, p);
    }
    return map;
  }, [guild.parties]);

  return (
    <div className="space-y-3.5">
      {/* Standing Open Bounty + Garrison Doctrine */}
      <div className="rounded-md bg-[#0d1116] border border-white/10 divide-y divide-white/10">
        <div className="px-3 py-2.5 flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
              <Coins className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>Sürekli Açık Ödül · Goblin Kulağı</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              1 çift kulak ={' '}
              <strong className="font-mono tabular-nums text-amber-200">
                {formatMoney(guild.standingEarRateCopper)}
              </strong>{' '}
              (5 goblin = 1 Altın · 1 Altın = 10 Gümüş = 100 Bakır).
            </p>
          </div>
          <div className="text-right shrink-0 tabular-nums">
            <div className="font-mono text-xs font-semibold text-slate-100">
              {guild.totalEarsTurnedIn} kulak
            </div>
            <div className="font-mono text-[10px] text-amber-300">
              {formatMoneyCompact(guild.totalEarCopperPaid)} ödendi
            </div>
          </div>
        </div>

        <div className="px-3 py-2 flex items-start gap-2 text-[11px] text-slate-300 leading-snug">
          <Shield className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-medium text-slate-200">Garnizon Kuralı: </span>
            <span className="text-slate-400">{guild.garrisonAlertNote}</span>
            {guild.garrisonSorties > 0 && (
              <span className="ml-1.5 font-mono tabular-nums text-rose-300">
                ({guild.garrisonSorties} acil çıkış)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Primary Sub-Navigation */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-[#0d1116] border border-white/10">
        {visibleTabs.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`flex items-center justify-center gap-1 px-1.5 py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === t
                ? 'bg-amber-400/20 text-amber-200 border border-amber-400/35'
                : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
            }`}
          >
            {t === 'quests' && (
              <>
                <Scroll className="w-3.5 h-3.5 shrink-0" />
                <span>İlanlar</span>
                <span className="font-mono tabular-nums text-[10px] opacity-85">
                  ({openCount + activeCount})
                </span>
              </>
            )}
            {t === 'parties' && (
              <>
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Partiler ({visibleParties.length})</span>
              </>
            )}
            {t === 'tariff' && (
              <>
                <Scale className="w-3.5 h-3.5 shrink-0" />
                <span>Tarife</span>
              </>
            )}
            {t === 'logs' && (
              <>
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span>Kayıtlar</span>
              </>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: QUEST BOARD */}
      {tab === 'quests' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'open_active', label: 'Açık ve Yürüyen' },
                { id: 'goblin', label: 'Kamp ve Eskort' },
                { id: 'forest', label: 'Orman Bitki/Av' },
                { id: 'all', label: 'Tüm Geçmiş' },
              ] as { id: QuestFilter; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setQuestFilter(opt.id)}
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  questFilter === opt.id
                    ? 'bg-white/15 text-slate-100 border border-white/20'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {filteredQuests.length === 0 ? (
            <div className="rounded-md bg-[#0d1116] border border-white/10 px-3 py-5 text-center text-xs text-slate-400">
              Bu filtrede şu anda ilan bulunmuyor; yeni baskın söylentileri ve orman talepleri zamanla tahtaya asılır.
            </div>
          ) : (
            <div
              className={`rounded-md bg-[#0d1116] border border-white/10 divide-y divide-white/10 ${
                compact ? 'max-h-[340px] overflow-y-auto' : ''
              }`}
            >
              {filteredQuests.map((q) => {
                const statusMeta = getQuestStatusMeta(q.status);
                const assigned = q.assignedPartyId
                  ? partyById.get(q.assignedPartyId)
                  : undefined;
                const isConfirmedLarge = q.kind === 'camp_confirmed';
                const isEscort = q.kind === 'caravan_escort';
                const isForest = q.kind === 'forest_herb' || q.kind === 'forest_beast';

                return (
                  <div key={q.id} className="px-3 py-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold shrink-0 ${RANK_BADGE[q.requiredRank]}`}
                        >
                          {q.requiredRank}
                        </span>
                        <span className="text-[10px] font-medium text-slate-400 shrink-0">
                          {getQuestKindLabel(q.kind)}
                        </span>
                        {isConfirmedLarge && (
                          <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                        )}
                        {isEscort && (
                          <Shield className="w-3 h-3 text-sky-400 shrink-0" />
                        )}
                        {isForest && (
                          <Trees className="w-3 h-3 text-emerald-400 shrink-0" />
                        )}
                      </div>
                      <span
                        className={`font-mono tabular-nums text-xs font-semibold shrink-0 ${
                          isConfirmedLarge ? 'text-amber-300' : 'text-yellow-200'
                        }`}
                      >
                        {formatMoneyCompact(q.rewardCopper)}
                        {q.bonusCopperEarned > 0 && (
                          <span className="text-emerald-300 ml-1">
                            (+{formatMoneyCompact(q.bonusCopperEarned)})
                          </span>
                        )}
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-slate-100 leading-snug">
                      {q.title}
                    </div>

                    <div className="text-[11px] text-amber-200/85 leading-snug">
                      {q.locationLabel} ({q.targetCol}, {q.targetRow})
                    </div>

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {q.description}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10px] tabular-nums">
                      <span className={statusMeta.colorClass}>
                        {statusMeta.label}
                        {assigned ? ` · ${assigned.name}` : ''}
                      </span>
                      <span className="text-slate-500">{q.threatLabel}</span>
                    </div>

                    {q.outcomeNote && (
                      <div className="text-[11px] text-slate-300 pt-1 border-t border-white/5">
                        {q.outcomeNote}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 4 ADVENTURER PARTIES */}
      {tab === 'parties' && (
        <div
          className={`rounded-md bg-[#0d1116] border border-white/10 divide-y divide-white/10 ${
            compact ? 'max-h-[380px] overflow-y-auto' : ''
          }`}
        >
          {visibleParties.map((p) => {
            const st = PARTY_STATUS_META[p.status];
            const activeQuest = p.activeQuestId
              ? guild.quests.find((q) => q.id === p.activeQuestId)
              : undefined;
            const hasTimer =
              p.status === 'marching_out' ||
              p.status === 'engaged' ||
              p.status === 'returning' ||
              p.status === 'retreating';
            const totalPhase = Math.max(1, p.phaseEndMinutes - p.phaseStartMinutes);
            const progPct = hasTimer
              ? Math.max(
                  5,
                  Math.min(
                    100,
                    Math.round(((currentMinutes - p.phaseStartMinutes) / totalPhase) * 100)
                  )
                )
              : 0;
            const remMinutes = hasTimer
              ? Math.max(0, p.phaseEndMinutes - currentMinutes)
              : p.status === 'recovering'
                ? Math.max(0, p.recoveryUntilMinutes - currentMinutes)
                : 0;

            return (
              <div key={p.id} className="px-3 py-2.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold shrink-0 ${RANK_BADGE[p.rank]}`}
                      >
                        {p.rank}
                      </span>
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {p.name}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">{p.rosterSummary}</div>
                  </div>
                  <span className={`text-[11px] font-medium shrink-0 ${st.colorClass}`}>
                    {st.label}
                  </span>
                </div>

                {/* Health & Progress */}
                <div className="grid grid-cols-2 gap-3 text-[10px] tabular-nums">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-slate-400">
                      <span>
                        Sağlık{p.woundedCount > 0 ? ` (${p.woundedCount} yaralı)` : ''}
                      </span>
                      <span className="font-mono text-slate-200">
                        %{Math.round(p.healthPct)}
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 100 4"
                      preserveAspectRatio="none"
                      className="w-full h-1 rounded-full overflow-hidden block"
                      aria-hidden="true"
                    >
                      <rect width="100" height="4" fill="rgba(255,255,255,0.1)" />
                      <rect
                        width={Math.max(4, Math.round(p.healthPct))}
                        height="4"
                        fill={
                          p.healthPct >= 75
                            ? 'rgba(52,211,153,0.85)'
                            : p.healthPct >= 45
                              ? 'rgba(251,191,36,0.85)'
                              : 'rgba(248,113,113,0.9)'
                        }
                      />
                    </svg>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-slate-400">
                      <span>{hasTimer ? 'Sefer İlerlemesi' : 'Durum'}</span>
                      <span className="font-mono text-slate-300">
                        {remMinutes > 0
                          ? formatDurationMinutes(remMinutes)
                          : p.status === 'idle'
                            ? 'Hazır'
                            : 'Tamam'}
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 100 4"
                      preserveAspectRatio="none"
                      className="w-full h-1 rounded-full overflow-hidden block"
                      aria-hidden="true"
                    >
                      <rect width="100" height="4" fill="rgba(255,255,255,0.1)" />
                      <rect
                        width={hasTimer ? progPct : p.status === 'idle' ? 100 : 35}
                        height="4"
                        fill={
                          p.status === 'retreating'
                            ? 'rgba(248,113,113,0.88)'
                            : p.status === 'recovering'
                              ? 'rgba(251,191,36,0.75)'
                              : hasTimer
                                ? 'rgba(56,189,248,0.85)'
                                : 'rgba(148,163,184,0.35)'
                        }
                      />
                    </svg>
                  </div>
                </div>

                {activeQuest && (
                  <div className="text-[11px] text-sky-200/90 leading-snug">
                    <span className="text-slate-400">Aktif Görev: </span>
                    {activeQuest.title}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 leading-snug">
                  {p.lastOutcomeNote}
                </p>

                <p className="text-[10px] leading-snug text-slate-500">Uzmanlık: {p.specialty}</p>

                <PartyMembersList party={p} now={currentMinutes} dense={compact} />
                <PartyFinanceLine party={p} />

                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-mono tabular-nums text-slate-400 pt-1 border-t border-white/5">
                  <span>
                    Görev: <strong className="text-slate-200">{p.completedQuests}</strong> · Çekilme:{' '}
                    <strong className="text-slate-200">{p.retreats}</strong>
                  </span>
                  <span className="text-right">
                    Kulak: <strong className="text-slate-200">{p.totalEarsTurnedIn}</strong>
                    {p.earsCarried > 0 ? ` (+${p.earsCarried})` : ''}
                  </span>
                  <span>
                    Günlük Gider:{' '}
                    <strong className="text-rose-300/90">
                      {formatMoneyCompact(p.dailyUpkeepCopper)}/gün
                    </strong>
                  </span>
                  <span className="text-right">
                    Kasa: <strong className="text-amber-300">{formatMoneyCompact(p.purseCopper)}</strong>
                  </span>
                  <span>
                    Toplam Kazanç:{' '}
                    <strong className="text-emerald-300/90">{formatMoneyCompact(p.totalEarnedCopper)}</strong>
                  </span>
                  <span className="text-right">
                    Toplam Gider:{' '}
                    <strong className="text-rose-300/90">{formatMoneyCompact(p.totalExpensesCopper)}</strong>
                  </span>
                </div>
              </div>
            );
          })}
          <GuildMemorial guild={guild} />
        </div>
      )}

      {/* TAB 3: ECONOMY & INN TARIFF TABLE */}
      {tab === 'tariff' && (
        <div
          className={`rounded-md bg-[#0d1116] border border-white/10 divide-y divide-white/10 ${
            compact ? 'max-h-[380px] overflow-y-auto' : ''
          }`}
        >
          <div className="px-3 py-2 bg-amber-500/5 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-amber-200">Sikkele Ölçeği</span>
            <span className="font-mono tabular-nums text-slate-200">
              1 Altın = 10 Gümüş = 100 Bakır
            </span>
          </div>

          {REGIONAL_ECONOMY_TARIFF.map((cat) => (
            <div key={cat.title} className="px-3 py-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-200">
                {cat.title}
              </div>
              <div className="space-y-1">
                {cat.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-baseline justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0 text-slate-300">
                      <span>{item.label}</span>
                      {item.note && (
                        <span className="text-[10px] text-slate-500 ml-1.5">
                          ({item.note})
                        </span>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-amber-200 shrink-0">
                      {item.price}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: GUILD LOGS */}
      {tab === 'logs' && (
        <div
          className={`rounded-md bg-[#0d1116] border border-white/10 divide-y divide-white/10 ${
            compact ? 'max-h-[380px] overflow-y-auto' : ''
          }`}
        >
          {guild.logs.slice(0, 25).map((log) => (
            <div key={log.id} className="px-3 py-2 space-y-0.5">
              <div className="flex items-baseline justify-between gap-2 text-[10px]">
                <span className="font-semibold text-amber-200/90">
                  {log.rank ? `[${log.rank}] ` : ''}
                  {log.title}
                </span>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  {log.timestampLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">{log.detail}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface WorldGuildDrawerProps {
  guild: GuildSystemState;
  currentMinutes: number;
  economyVersion: number;
  onClose: () => void;
  onOpenAltinovaGuild: () => void;
  className?: string;
  /** Oyuncu modunda: yalnızca ilanlar ve senin üstlendiğin işler; NPC partileri yalnızca evde. */
  playerView?: boolean;
}

export function WorldGuildDrawer({
  guild,
  currentMinutes,
  economyVersion,
  onClose,
  onOpenAltinovaGuild,
  className = '',
  playerView = false,
}: WorldGuildDrawerProps) {
  return (
    <section
      aria-label="Altınova Lonca Panosu ve Maceracı Partileri"
      className={`w-[360px] sm:w-[430px] max-w-[calc(100vw-24px)] max-h-[72vh] flex flex-col rounded-lg bg-[#12161b]/94 border border-white/15 text-slate-100 shadow-2xl overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Swords className="w-4 h-4 text-amber-300 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs font-semibold tracking-wide text-slate-100 truncate">
              Altın Başak Hanı · Lonca Panosu
            </h2>
            <p className="text-[10px] text-slate-400 truncate">
              {partyRankSummary(guild)} Sınıfı Parti · 1 Altın = 10 Gümüş = 100 Bakır
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenAltinovaGuild}
            title="Altınova Han görünümüne git"
            className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-amber-200 hover:bg-amber-400/15 border border-amber-400/25 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3" />
            <span>Hana Git</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Lonca penceresini kapat"
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
        <GuildBoardContent
          guild={guild}
          currentMinutes={currentMinutes}
          economyVersion={economyVersion}
          compact
          playerView={playerView}
        />
      </div>
    </section>
  );
}
