import type { SettlementId, WorldEconomyState } from '../economySimulation';
import type { PlayerKnowledge } from '../playerKnowledge';
import type { LandmarkId } from '../worldData';
import type { InstantResult } from './actions';
import { abilityMod, type PlayerCharacter } from './character';
import { rollDie } from './dice';
import { EMPTY_WATERSKIN, ITEMS, findItem, foldText, formatMoney, itemByName, type ItemDef, type ItemKind } from './items';
import { getPlace, peopleHere } from './town';

/**
 * Ticaret: alım, satım ve gündelik iş.
 *
 * Fiyatı motor belirler: eşyanın normal fiyatı × yerleşimin o maldaki fiyat endeksi (simülasyon).
 * Satarken tüccar yarı fiyat verir. Pazarlıkta motor bir Karizma zarı atar.
 * Hangi mekânda ne satıldığı mekânın türüne bağlıdır.
 */

const SELLS: Partial<Record<LandmarkId, ItemKind[]>> = {
  market: ['yiyecek', 'giysi', 'alet', 'silah'],
  tavern: ['yiyecek', 'icecek'],
  harbor: ['yiyecek', 'alet'],
  caravanyard: ['yiyecek', 'alet', 'giysi'],
  streets: ['alet', 'silah', 'giysi'],
  hunters: ['yiyecek', 'silah', 'alet'],
  tannery: ['giysi', 'alet'],
  saltmine: ['yiyecek'],
};

/** Her yerleşimde sıcak yemek ve içki satılan bir yer: han yoksa pazar */
function sellsHere(_sid: SettlementId, lm: LandmarkId, _economy: WorldEconomyState): ItemDef[] {
  const kinds = SELLS[lm];
  if (!kinds) return [];
  return ITEMS.filter((i) => {
    if (i.noBuy) return false;
    if (i.service) return lm === 'tavern' || lm === 'market' || lm === 'harbor' || lm === 'caravanyard';
    if (lm === 'harbor' && i.kind === 'yiyecek') return i.keys.includes('balik') || i.keys.includes('ekmek');
    return kinds.includes(i.kind);
  });
}

function priceIndex(economy: WorldEconomyState, sid: SettlementId, item: ItemDef): number {
  const p = economy.settlements[sid]?.priceIndex?.[item.good] ?? 1;
  return Math.max(0.6, Math.min(3, p));
}

export function buyPrice(economy: WorldEconomyState, sid: SettlementId, item: ItemDef): number {
  return Math.max(1, Math.round(item.price * priceIndex(economy, sid, item)));
}

export function sellPrice(economy: WorldEconomyState, sid: SettlementId, item: ItemDef): number {
  return Math.max(0, Math.floor(item.price * priceIndex(economy, sid, item) * 0.5));
}

export function canTradeHere(k: PlayerKnowledge): boolean {
  const lm = getPlace(k);
  return !!k.currentSettlement && !!lm && !!SELLS[lm];
}

/** Anlatıcı özetine: burada satılanlar ve fiyatları, oyuncunun satabilecekleri */
export function describeMarket(k: PlayerKnowledge, economy: WorldEconomyState, c: PlayerCharacter): string[] {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || !lm) return [];
  const lines: string[] = [];
  const goods = sellsHere(sid, lm, economy);
  if (goods.length) {
    lines.push(
      `BURADA SATILANLAR ("al" eylemiyle; fiyatları motor belirler, başka fiyat söyleme): ${goods
        .map((i) => `${i.name} ${formatMoney(buyPrice(economy, sid, i))}`)
        .join('; ')}.`
    );
    const mine = [...new Set(c.inventory)].map((n) => itemByName(n)).filter((i): i is ItemDef => !!i);
    if (mine.length) {
      lines.push(
        `SATABİLECEKLERİN ("sat" eylemiyle): ${mine.map((i) => `${i.name} → ${formatMoney(sellPrice(economy, sid, i))}`).join('; ')}.`
      );
    }
  }
  lines.push(
    `İŞ: yerleşimde gündelik iş bulunabilir ("calis" eylemi, saat başı ~${formatMoney(wagePerHour(c))}; yük taşımak, temizlik, ayak işleri).`
  );
  return lines;
}

function wagePerHour(c: PlayerCharacter): number {
  return Math.max(4, 7 + Math.max(abilityMod(c.abilities.guc), abilityMod(c.abilities.karizma)));
}

function haggle(c: PlayerCharacter): { factor: number; log: { text: string; success: boolean } } {
  const mod = abilityMod(c.abilities.karizma);
  const roll = rollDie(20);
  const total = roll + mod;
  const dc = 12;
  const ok = roll === 20 || (roll !== 1 && total >= dc);
  const factor = ok ? (total >= dc + 5 ? 0.25 : 0.15) : total <= dc - 5 ? -0.1 : 0;
  return {
    factor,
    log: {
      text: `Pazarlık: d20 = ${roll} Karizma ${mod >= 0 ? '+' : ''}${mod} → ${total} / ${dc} · ${ok ? 'Başarı' : 'Başarısızlık'}`,
      success: ok,
    },
  };
}

/** Satıcının oyuncuya güveni fiyatı biraz değiştirir */
function sellerFactor(economy: WorldEconomyState, sid: SettlementId, lm: LandmarkId, kisi?: string): number {
  if (!kisi) return 0;
  const p = peopleHere(economy, sid, lm).find((x) => x.id === kisi);
  const t = p ? economy.npcs?.[p.id]?.trust ?? 0 : 0;
  return t >= 40 ? 0.1 : t >= 15 ? 0.05 : t <= -30 ? -0.15 : 0;
}

function applyItem(c: PlayerCharacter, item: ItemDef): string {
  if (item.service && item.food) {
    c.needs.aclik = Math.max(0, c.needs.aclik - item.food.aclik);
    c.needs.susuzluk = Math.max(0, c.needs.susuzluk - item.food.susuzluk);
    return `${item.name} hemen orada yiyip içtin`;
  }
  if (item.wear === 'ayak') {
    c.barefoot = false;
    c.clothing = c.clothing.replace(/; ayakkabı ya da başka bir şey yok/, '');
    c.clothing += `; ayağında ${item.name}`;
    return `${item.name} giydin; artık yalın ayak değilsin`;
  }
  if (item.wear === 'ust') {
    c.clothing += `; sırtında ${item.name}`;
    return `${item.name} omzuna aldın`;
  }
  c.inventory.push(item.name);
  return `${item.name} envanterine girdi`;
}

export function resolveBuy(
  k: PlayerKnowledge,
  economy: WorldEconomyState,
  c: PlayerCharacter,
  want: string,
  count: number,
  bargain: boolean,
  kisi?: string
): InstantResult {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || !lm) return { minutes: 0, text: 'ALIŞVERİŞ (motor): Burada alışveriş yapılacak kimse yok; bir yerleşimin içinde değilsin.' };
  const goods = sellsHere(sid, lm, economy);
  if (!goods.length) return { minutes: 0, text: 'ALIŞVERİŞ (motor): Bu mekânda bir şey satılmıyor. Pazara ya da başka bir mekâna gitmelisin.' };
  const item = findItem(want, goods);
  if (!item) {
    return { minutes: 1, text: `ALIŞVERİŞ (motor): Burada "${want}" satılmıyor. Satılanlar: ${goods.map((i) => i.name).join(', ')}.` };
  }
  const n = Math.max(1, Math.min(10, Math.round(count || 1)));
  let factor = sellerFactor(economy, sid, lm, kisi);
  const h = bargain ? haggle(c) : null;
  if (h) factor += h.factor;
  const unit = Math.max(1, Math.round(buyPrice(economy, sid, item) * (1 - factor)));
  const total = unit * n;
  if (c.money < total) {
    const afford = Math.floor(c.money / unit);
    return {
      minutes: 2,
      diceLog: h?.log,
      text: `ALIŞVERİŞ (motor): ${n > 1 ? `${n} × ` : ''}${item.name} ${formatMoney(total)} tutuyor ama kesende ${formatMoney(c.money)} var. ${
        afford > 0 ? `Ancak ${afford} tane alabilirsin.` : 'Hiçbirini alamazsın.'
      } Satıcı vermedi.`,
    };
  }
  c.money -= total;
  const done: string[] = [];
  for (let i = 0; i < n; i++) done.push(applyItem(c, item));
  return {
    minutes: bargain ? 5 : 2,
    diceLog: h?.log,
    text: `ALIŞVERİŞ (motor): ${n > 1 ? `${n} × ` : ''}${item.name} için ${formatMoney(total)} ödedin${
      h ? (h.factor > 0 ? ' (pazarlıkla indirim aldın)' : h.factor < 0 ? ' (pazarlık ters tepti, satıcı fiyatı artırdı)' : ' (pazarlık işe yaramadı)') : ''
    }. ${[...new Set(done)].join('; ')}. Kesende kalan: ${formatMoney(c.money)}.`,
  };
}

export function resolveSell(
  k: PlayerKnowledge,
  economy: WorldEconomyState,
  c: PlayerCharacter,
  want: string,
  count: number,
  bargain: boolean,
  kisi?: string
): InstantResult {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || !lm || !SELLS[lm]) return { minutes: 0, text: 'SATIŞ (motor): Burada mal alan kimse yok. Pazara gitmelisin.' };
  const owned = [...new Set(c.inventory)].map((nm) => itemByName(nm)).filter((i): i is ItemDef => !!i);
  // Birden çok eşya sayılmışsa ("yemişleri ve mantarı") hepsi satılır
  const t = foldText(want);
  let items = owned.filter((i) => foldText(i.name) === t || i.keys.some((k) => t.includes(k)));
  if (items.length === 0) {
    const one = findItem(want, owned) ?? (t.includes('tulum') ? owned.find((i) => i.name === EMPTY_WATERSKIN) : undefined);
    if (one) items = [one];
  }
  if (!items.length) return { minutes: 0, text: `SATIŞ (motor): Üzerinde "${want}" yok. Envanterin: ${c.inventory.join(', ') || 'boş'}.` };
  let factor = sellerFactor(economy, sid, lm, kisi);
  const h = bargain ? haggle(c) : null;
  if (h) factor += h.factor;
  const sold: string[] = [];
  const refused: string[] = [];
  let gained = 0;
  for (const item of items) {
    const have = c.inventory.filter((x) => x === item.name).length;
    const n = items.length > 1 || !count ? have : Math.max(1, Math.min(have, Math.round(count)));
    const unit = Math.max(0, Math.round(sellPrice(economy, sid, item) * (1 + factor)));
    if (unit === 0) {
      refused.push(item.name);
      continue;
    }
    for (let i = 0; i < n; i++) c.inventory.splice(c.inventory.indexOf(item.name), 1);
    c.money += unit * n;
    gained += unit * n;
    sold.push(`${n > 1 ? `${n} × ` : ''}${item.name} (${formatMoney(unit * n)})`);
  }
  const parts: string[] = [];
  if (sold.length) parts.push(`Sattıkların: ${sold.join(', ')}; toplam ${formatMoney(gained)} aldın${h ? (h.factor > 0 ? ' (pazarlıkla iyi fiyat aldın)' : h.factor < 0 ? ' (pazarlık ters tepti, daha az verdi)' : ' (pazarlık işe yaramadı)') : ''}.`);
  if (refused.length) parts.push(`Kimse şunlar için para vermek istemedi: ${refused.join(', ')}.`);
  return {
    minutes: bargain ? 5 : 2,
    diceLog: h?.log,
    text: `SATIŞ (motor): ${parts.join(' ')} Kesende: ${formatMoney(c.money)}.`,
  };
}

/** Gündelik iş: saat başı ücret, yorgunluk ve açlık */
export function resolveWork(k: PlayerKnowledge, c: PlayerCharacter, minutes: number): InstantResult {
  if (!k.currentSettlement) return { minutes: 0, text: 'İŞ (motor): Burada iş verecek kimse yok; bir yerleşimde olmalısın.' };
  const m = Math.max(60, Math.min(8 * 60, Math.round((minutes || 240) / 60) * 60));
  const hours = m / 60;
  const pay = wagePerHour(c) * hours;
  c.money += pay;
  c.needs.yorgunluk = Math.min(100, c.needs.yorgunluk + hours * 6);
  return {
    minutes: m,
    text: `İŞ (motor): ${hours} saat gündelik işte çalıştın (yük taşıma, ayak işleri) ve ${formatMoney(pay)} kazandın. Yoruldun. Kesende: ${formatMoney(c.money)}.`,
  };
}
