import type { WorldEconomyState } from './economySimulation';
import { RESIDENTS } from './residents';

/**
 * Bir kişi şu an yerleşiminde yaşıyor mu?
 *   - Ölen, kaçan, göç eden ya da sürgün edilen kişiler `npcFlags[id].inactive` ile işaretlenir.
 *   - Yeni gelecek sakinler (`newcomer`) yerleşim büyüyüp onları çekene kadar sahnede yoktur.
 * Yolculuktaki kişiler (npcTravel) yine de yerleşimin sakinidir; yalnızca başka yerde görünürler.
 */
const NEWCOMERS = new Set(RESIDENTS.filter((r) => r.newcomer).map((r) => r.id));

export function isNewcomer(id: string): boolean {
  return NEWCOMERS.has(id);
}

export function hasArrived(state: WorldEconomyState, id: string): boolean {
  return !NEWCOMERS.has(id) || Boolean(state.arrivedNewcomers?.[id]);
}

export function isAway(state: WorldEconomyState, id: string): boolean {
  return Boolean(state.npcFlags?.[id]?.inactive) || !hasArrived(state, id) || Boolean(state.withPlayer?.[id]);
}
