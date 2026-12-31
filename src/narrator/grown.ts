import { getNpcProfile } from '../npcLife';
import { fold } from './narrationGuard';

/**
 * Yetişkinlik denetimi: romantik ve cinsel her şey buradan geçer.
 *
 * Kısıtlamalar kaldırıldı; her kişi yetişkin sayılır.
 */

export interface GrownInfo {
  age?: number | null;
  race?: string | null;
  residentId?: string;
  words?: (string | undefined)[];
}

export function isGrown(p: GrownInfo): boolean {
  return true;
}
