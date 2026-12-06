import type { SettlementId } from '../economySimulation';
import { ALTINOVA } from './altinova';
import { BASAKBUKU } from './basakbuku';
import { CAMLIYUVA } from './camliyuva';
import { COMMON_CONCERNS } from './common';
import { SOGUTCAY } from './sogutcay';
import { YESILKORU } from './yesilkoru';
import { LIFE_BY_RACE, NAMES_BY_RACE, type ChainDef, type ConcernDef, type LifeCycle, type NpcTuning, type QuestTemplate, type Race, type SettlementContent } from './types';

/**
 * Yerleşke mekaniğinin kayıt defteri. Motor bütün yerleşim bilgisini buradan okur.
 * Goblin İni bilerek yoktur: goblinler kendi ekolojisiyle (goblinEcology.ts) yaşar.
 */
export const SETTLEMENT_CONTENT: SettlementContent[] = [ALTINOVA, YESILKORU, CAMLIYUVA, BASAKBUKU, SOGUTCAY];

const BY_ID = new Map<SettlementId, SettlementContent>(SETTLEMENT_CONTENT.map((c) => [c.id, c]));

export function getSettlementContent(id: SettlementId): SettlementContent | undefined {
  return BY_ID.get(id);
}

const TUNING = new Map<string, NpcTuning>();
const GOALS = new Map<string, QuestTemplate[]>();
const REACHED = new Map<string, string>();
for (const c of SETTLEMENT_CONTENT) {
  for (const [id, t] of Object.entries(c.npcs)) TUNING.set(id, t);
  for (const [id, q] of Object.entries(c.goalQuests)) GOALS.set(id, q);
  for (const [id, r] of Object.entries(c.goalReached)) REACHED.set(id, r);
}

export function npcTuning(id: string): NpcTuning {
  return TUNING.get(id) ?? {};
}

export function goalQuestsOf(id: string): QuestTemplate[] {
  return GOALS.get(id) ?? [];
}

export function goalReachedText(id: string): string | undefined {
  return REACHED.get(id);
}

/** Ortak dertler önce, sonra her yerleşimin kendi dertleri. */
export const ALL_CONCERNS: ConcernDef[] = [...COMMON_CONCERNS, ...SETTLEMENT_CONTENT.flatMap((c) => c.concerns)];

export const ALL_CHAINS: ChainDef[] = SETTLEMENT_CONTENT.flatMap((c) => c.chains);

export const ALL_PAIRS: [string, string, number, boolean?][] = SETTLEMENT_CONTENT.flatMap((c) => c.pairs);

/** Kişinin yaşam döngüsü: yerleşimin ırkından farklıysa kendi ırkınınki. */
export function lifeFor(p: { settlementId: SettlementId; race: Race }): LifeCycle {
  const c = BY_ID.get(p.settlementId)!;
  return p.race === c.race ? c.life : LIFE_BY_RACE[p.race];
}

/** Kişinin yakınlarına verilecek ad havuzu. */
export function namesFor(p: { settlementId: SettlementId; race: Race }): { female: string[]; male: string[] } {
  const c = BY_ID.get(p.settlementId)!;
  return p.race === c.race ? c.names : NAMES_BY_RACE[p.race];
}

export type { SettlementContent } from './types';
