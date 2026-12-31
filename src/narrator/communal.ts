import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { getSettlementContent } from '../settlements';
import type { CommunalPolicy } from '../settlements/types';
import type { ItemDef } from './items';
import { isHeldAtGate } from '../strangers';

/**
 * Ortak geçim (ör. Yeşilkoru): yerleşim içinde yemek ve su paraya değil göreve bağlıdır.
 * Ambar payı parasız verir ama her pay için görev borcu yazar; "calis" önce bu borcu düşer,
 * ücretin yalnızca bir kısmı para olarak verilir (dış ticaret için). Veriler paketteki `communal`.
 */

export function communalPolicy(sid: SettlementId | null | undefined): CommunalPolicy | undefined {
  return sid ? getSettlementContent(sid)?.communal : undefined;
}

/** Ortak ambardan verilen temel pay mı (gündelik yiyecek ve içecek; lüks değil) */
export function isCommonShare(item: ItemDef): boolean {
  return (item.kind === 'yiyecek' || item.kind === 'icecek') && item.price <= 40;
}

export function owedIn(e: WorldEconomyState, sid: SettlementId): number {
  return e.communalOwed?.[sid] ?? 0;
}

function hours(min: number): string {
  const h = Math.round((min / 60) * 10) / 10;
  return `${String(h).replace('.', ',')} saat`;
}

/** Kaç pay verilebilir (görev borcu sınırına göre) */
export function sharesAllowed(e: WorldEconomyState, sid: SettlementId, pol: CommunalPolicy, want: number): number {
  return Math.max(0, Math.min(want, Math.floor((pol.maxOwed - owedIn(e, sid)) / pol.dutyPerShare)));
}

export function addOwed(e: WorldEconomyState, sid: SettlementId, min: number) {
  (e.communalOwed ??= {})[sid] = Math.max(0, owedIn(e, sid) + min);
}

/** Görev: çalışılan dakikalar önce borçtan düşer; düşülen dakika döner */
export function payDuty(e: WorldEconomyState, sid: SettlementId, minutes: number): number {
  const paid = Math.min(owedIn(e, sid), minutes);
  if (paid > 0) addOwed(e, sid, -paid);
  return paid;
}

/** Anlatıcı için: bu yerleşimde para ve görev nasıl işler */
export function describeCommunal(e: WorldEconomyState, sid: SettlementId | null): string[] {
  const pol = communalPolicy(sid);
  if (!pol || !sid || isHeldAtGate(e, sid)) return [];
  const owed = owedIn(e, sid);
  return [
    `ORTAK GEÇİM: ${pol.summary} Ambar: ${pol.store}. Yemek ve içecek "al" eylemiyle ambardan parasız alınır; her pay için ~${hours(pol.dutyPerShare)} görev yazılır, "calis" ile ödenir. ${
      owed > 0 ? `Şu an görev borcun: ${hours(owed)}${owed >= pol.maxOwed ? ' (ambar, görevini yapmadan yeni pay vermez)' : ''}.` : 'Şu an görev borcun yok.'
    } Yemeğe ve suya fiyat söyleme; yalnızca yabancı mallar ve dış ticaret parayla.`,
  ];
}

export { hours as dutyHours };
