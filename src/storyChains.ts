import type { SettlementId, WorldEconomyState, WorldEventKind } from './economySimulation';
import type { GameCalendarState } from './gameTime';
import { postStoryQuest, rememberNpc } from './npcLife';
import { addRel, getRel } from './npcSocial';
import { setRuler } from './settlementPolitics';
import { ALL_CHAINS } from './settlements';
import type { ChainWorld } from './settlements/types';

/**
 * Sırlardan doğan çok adımlı hikâye zincirleri.
 *
 * Her zincir, kişilerin sırlarından yazılmış bir dizi aşamadır. Aşamalar oyuncu olmasa da
 * kişilerin kendi çabasıyla (günlük bir olasılıkla) ilerler; her aşamada oyuncuya zinciri
 * hızlandıracak bir iş teklif edilir. Son aşamada sonuç, kişiler arası ilişkilere ve şansa
 * göre dallanır: aynı zincir bir oyunda kötünün ifşasıyla, başka bir oyunda tanıkların
 * susturulmasıyla bitebilir. Hesaplar günde bir kez (09:00) yapılır.
 */

const DAY = 24 * 60;

export interface StoryChainState {
  /** Tamamlanan son aşamanın sırası (-1: başlamadı) */
  stage: number;
  history: { stage: string; at: number; text: string }[];
  /** Zincirin nasıl bittiği (bitmediyse yok) */
  ending?: string;
  /** Aynı aşama için iş teklifini tekrar açmadan önce beklenen zaman */
  questCooldownUntil?: number;
  /** Son aşamanın gerçekleştiği an; aşamalar arasında en az MIN_GAP_DAYS geçer */
  lastStageAt?: number;
}

/** Hikâyenin bir kaç günde değil, mevsimler boyunca açılması için aşamalar arası en kısa süre. */
const MIN_GAP_DAYS = 90;
/** Oyuncu yerleşimle ilgiliyken aşamalar arası en kısa süre */
const INVOLVED_GAP_DAYS = 30;

export interface ChainContext {
  rand: () => number;
  push: (kind: WorldEventKind, title: string, detail: string, settlementId: SettlementId) => void;
}

// ---------------------------------------------------------------------------
// Adım
// ---------------------------------------------------------------------------

export function stepStoryChains(state: WorldEconomyState, now: number, cal: GameCalendarState, ctx: ChainContext) {
  if (cal.hour !== 9 || !state.npcs) return;
  if (!state.storyChains) state.storyChains = {};
  if (!state.npcFlags) state.npcFlags = {};

  for (const def of ALL_CHAINS) {
    const cs = (state.storyChains[def.id] ??= { stage: -1, history: [] });
    if (cs.ending) continue;
    const next = def.stages[cs.stage + 1];
    if (!next) continue;

    // Oyuncu bu yerleşimi tanıyorsa (kapıdan geçti ya da adı duyuldu) hikâye onun gözünün önünde açılır:
    // aşamalar daha sık gelir ve ilk aşamanın işi de ona teklif edilir.
    const involved = state.strangerStatus?.[def.settlementId] !== undefined || Math.abs(state.reputation?.[def.settlementId] ?? 0) >= 10;
    // Aşamayı hızlandıracak işi teklif et (aynı iş açıkken ya da beklemedeyken tekrar açılmaz)
    if (next.quest && (cs.questCooldownUntil ?? 0) <= now) {
      const key = `zincir:${def.id}:${next.id}`;
      const open = (state.npcQuests ?? []).some((q) => q.concernKey === key && (q.status === 'açık' || q.status === 'oyuncuda'));
      if (!open && (cs.stage >= 0 || involved)) {
        const q = postStoryQuest(state, next.quest.giverId, next.quest.template, key, now, ctx.rand);
        if (q) cs.questCooldownUntil = q.expiresAt + 30 * DAY;
      }
    }

    if (cs.stage >= 0 && now - (cs.lastStageAt ?? 0) < (involved ? INVOLVED_GAP_DAYS : MIN_GAP_DAYS) * DAY) continue;
    const w = chainWorld(state, def, now, cal, ctx);
    if (ctx.rand() >= next.chance(w) * 0.6) continue;
    enterStage(state, def, cs, w, now);
  }
}

function chainWorld(state: WorldEconomyState, def: (typeof ALL_CHAINS)[number], now: number, cal: GameCalendarState, ctx: ChainContext): ChainWorld {
  return {
    state,
    now,
    cal,
    rand: ctx.rand,
    push: (title, detail) => ctx.push('npc', title, detail, def.settlementId),
    mem: (id, text, importance = 2, isPublic = false) => {
      const n = state.npcs?.[id];
      if (n) rememberNpc(n, now, text, importance, isPublic);
    },
    rel: (a, b) => getRel(state, a, b),
    addRel: (a, b, d) => addRel(state, a, b, d),
    flag: (id, text, inactive) => {
      // Bir kişinin hayatında birden çok zincir iz bırakabilir; eski bayrak silinmez, eklenir
      if (!state.npcFlags) state.npcFlags = {};
      const old = state.npcFlags[id];
      state.npcFlags[id] = old
        ? { text: `${old.text} · ${text}`, inactive: Boolean(old.inactive || inactive), at: now }
        : { text, inactive, at: now };
    },
    flagged: (id) => Boolean(state.npcFlags?.[id]),
    ending: (chainId) => state.storyChains?.[chainId]?.ending,
    npc: (id) => state.npcs?.[id],
    settlement: (id) => state.settlements[id],
    setRuler: (sid, id, how) => setRuler(state, sid, id, how, now),
  };
}

function enterStage(state: WorldEconomyState, def: (typeof ALL_CHAINS)[number], cs: StoryChainState, w: ChainWorld, now: number) {
  const next = def.stages[cs.stage + 1];
  if (!next) return;
  cs.stage++;
  cs.lastStageAt = now;
  cs.history.push({ stage: next.id, at: now, text: next.summary });
  // Bu aşama için açık iş artık geçersiz
  for (const q of state.npcQuests ?? []) {
    if (q.concernKey === `zincir:${def.id}:${next.id}` && q.status === 'açık') q.status = 'geri çekildi';
  }
  cs.questCooldownUntil = 0;
  next.onEnter(w);
  if (cs.stage === def.stages.length - 1) {
    const last = state.events.find((e) => e.kind === 'npc' && e.atMinutes === now);
    cs.ending = last?.title ?? 'Bitti';
  }
}

/**
 * Oyuncu bir zincir işini bitirdi: zincir beklemeden o aşamaya geçer. Aşamanın özeti döner.
 */
export function advanceChainByPlayer(state: WorldEconomyState, concernKey: string, now: number, cal: GameCalendarState, ctx: ChainContext): string | null {
  const m = concernKey.match(/^zincir:([^:]+):(.+)$/);
  if (!m || !state.storyChains) return null;
  const def = ALL_CHAINS.find((d) => d.id === m[1]);
  const cs = def ? state.storyChains[def.id] : undefined;
  if (!def || !cs || cs.ending) return null;
  const next = def.stages[cs.stage + 1];
  if (!next || next.id !== m[2]) return null;
  enterStage(state, def, cs, chainWorld(state, def, now, cal, ctx), now);
  return next.summary;
}

/** Anlatıcı için: bir yerleşimdeki zincirlerin durumu (oyuncuya gösterilmez). */
export function getChainSummaries(state: WorldEconomyState, settlementId: SettlementId) {
  return ALL_CHAINS.filter((c) => c.settlementId === settlementId).map((c) => {
    const cs = state.storyChains?.[c.id];
    return {
      id: c.id,
      title: c.title,
      stage: cs?.stage ?? -1,
      stages: c.stages.length,
      ending: cs?.ending,
      history: cs?.history ?? [],
    };
  });
}
