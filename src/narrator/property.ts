import { serviceBlock } from '../strangers';
import type { WorldEconomyState } from '../economySimulation';
import type { PlayerKnowledge } from '../playerKnowledge';
import { getSettlementName } from '../settlementPolitics';
import { WALLED_CITIES, type LandmarkId } from '../worldData';
import type { InstantResult } from './actions';
import { canCarry, carryLimit, groupInventory, type PlayerCharacter } from './character';
import { foldText, formatMoney, itemByName } from './items';
import { getPlace, partyList } from './town';

/**
 * Eşya bırakmak, han odasında ve satın alınan evde depo.
 *
 * - "at": envanterden bir eşyayı yere bırakır (geri alınmaz).
 * - Han odası: odayı tuttuğun handa eşyalarını odaya koyabilirsin (en çok 12). Oda süresi
 *   dolsa da hancı eşyaları 30 gün emanette tutar; o hana dönüp alabilirsin. Daha uzun
 *   kalırsa hancı onları satar.
 * - Ev: yerleşimde bir ev satın alınabilir (fiyat yerleşime göre). Evde 60 eşyalık depo var,
 *   evde uyumak han odası kadar dinlendirir. Ev kalıcıdır; yenilgide ya da esarette depo kaybolmaz.
 */

const DAY = 24 * 60;
const ROOM_CAP = 12;
const HOUSE_CAP = 60;
const ROOM_KEEP_DAYS = 30;

/** Ev fiyatları (bakır): şehir pahalı, köy ucuz */
export const HOUSE_PRICE: Record<string, number> = {
  altinova: 4000,
  yesilkoru: 3500,
  camliyuva: 2000,
  basakbuku: 1200,
  sogutcay: 1200,
};

export interface StorageBox {
  kind: 'oda' | 'ev';
  sid: string;
  items: string[];
  /** Oda: son kiralamanın bitişi (emanet süresi buna göre) */
  paidUntil?: number;
}

export interface House {
  sid: string;
  /** Evin bulunduğu mekân (yerleşim içinde) */
  lm: LandmarkId;
  boughtAt: number;
}

function boxes(c: PlayerCharacter): StorageBox[] {
  if (!c.storage) c.storage = [];
  return c.storage;
}

function boxOf(c: PlayerCharacter, kind: 'oda' | 'ev', sid: string, create = false): StorageBox | undefined {
  let b = boxes(c).find((x) => x.kind === kind && x.sid === sid);
  if (!b && create) {
    b = { kind, sid, items: [] };
    boxes(c).push(b);
  }
  return b;
}

/** Evin yerleşim içindeki mekânı: sokaklar, yoksa surlar ya da ilk mekân */
export function homePlace(sid: string): LandmarkId | null {
  const ls = (WALLED_CITIES.find((x) => x.id === sid)?.landmarks ?? []).filter((l) => l.id !== 'overview');
  return (ls.find((l) => l.id === 'streets') ?? ls.find((l) => l.id === 'walls') ?? ls[0])?.id ?? null;
}

export function houseIn(c: PlayerCharacter, sid: string | null | undefined): House | undefined {
  return sid ? c.houses?.find((h) => h.sid === sid) : undefined;
}

export function atHome(c: PlayerCharacter, k: PlayerKnowledge): boolean {
  const h = houseIn(c, k.currentSettlement);
  return !!h && getPlace(k) === h.lm;
}

/** Odada ya da evde mi (uyku daha dinlendirici) */
export function restsWell(c: PlayerCharacter, k: PlayerKnowledge, now: number): boolean {
  if (c.captive) return false;
  const inRoom = !!c.lodging && c.lodging.sid === k.currentSettlement && getPlace(k) === 'tavern' && c.lodging.until >= now;
  return inRoom || atHome(c, k);
}

/** Şu an erişilebilen depo: evdeysen ev, kendi odanın olduğu handaysan oda */
function reachableBox(c: PlayerCharacter, k: PlayerKnowledge, now: number): { box: StorageBox; cap: number; label: string } | null {
  const sid = k.currentSettlement;
  if (!sid) return null;
  if (atHome(c, k)) return { box: boxOf(c, 'ev', sid, true)!, cap: HOUSE_CAP, label: `evin (${getSettlementName(sid as never)})` };
  if (getPlace(k) === 'tavern') {
    const room = boxOf(c, 'oda', sid);
    const renting = !!c.lodging && c.lodging.sid === sid && c.lodging.until >= now;
    if (renting) {
      const b = room ?? boxOf(c, 'oda', sid, true)!;
      b.paidUntil = Math.max(b.paidUntil ?? 0, c.lodging!.until);
      return { box: b, cap: ROOM_CAP, label: 'han odan' };
    }
    if (room && room.items.length) return { box: room, cap: room.items.length, label: 'hancının emanet sandığı' };
  }
  return null;
}

/** "5 × parlak bir dere taşı" biçiminde gruplanmış liste */
export function groupItems(list: string[]): string {
  return groupInventory(list);
}

/** Bir istek metnine uyan eşya adları (envanterden ya da depodan) */
function matchNames(list: string[], want: string): string[] {
  const f = foldText(want);
  const uniq = [...new Set(list)];
  if (!f || /^(hepsi|hepsini|tum|tumu|her sey|hersey|esyalar|esyalarim)$/.test(f)) return uniq;
  const exact = uniq.filter((n) => foldText(n) === f);
  if (exact.length) return exact;
  const words = f.split(/\s+/).filter((w) => w.length >= 3 && !['bir', 'olan', 'dolu', 'tane', 'adet'].includes(w));
  const byName = uniq.filter((n) => {
    const fn = foldText(n);
    return fn.includes(f) || (words.length > 0 && words.every((w) => fn.includes(w.slice(0, Math.max(3, w.length - 2)))));
  });
  if (byName.length) return byName;
  return uniq.filter((n) => itemByName(n)?.keys.some((key) => f.includes(key)));
}

function take(list: string[], name: string, n: number): number {
  let moved = 0;
  for (let i = list.length - 1; i >= 0 && moved < n; i--) {
    if (list[i] === name) {
      list.splice(i, 1);
      moved++;
    }
  }
  return moved;
}

/** Eşya atmak */
export function resolveDrop(c: PlayerCharacter, want: string, count?: number): InstantResult {
  const names = matchNames(c.inventory, want);
  if (!names.length) return { minutes: 0, text: `BIRAKMA (motor): Üzerinde "${want}" yok. Envanterin: ${groupItems(c.inventory) || 'boş'}.` };
  const all = /hepsi|tum/.test(foldText(want)) || names.length > 1;
  const done: string[] = [];
  for (const nm of names) {
    const have = c.inventory.filter((x) => x === nm).length;
    const n = all || !count ? (all ? have : 1) : Math.min(have, count);
    const moved = take(c.inventory, nm, n);
    if (moved) done.push(moved > 1 ? `${moved} × ${nm.replace(/^bir /, '')}` : nm);
  }
  return {
    minutes: 1,
    text: `BIRAKMA (motor): ${done.join(', ')} bıraktın; artık üzerinde değil. Envanter: ${c.inventory.length}/${carryLimit(c)}.`,
  };
}

export type StoreOp = 'koy' | 'al';

/** Depoya koymak ya da depodan almak */
export function resolveStore(op: StoreOp, c: PlayerCharacter, k: PlayerKnowledge, want: string, count: number | undefined, now: number): InstantResult {
  const r = reachableBox(c, k, now);
  if (!r) {
    const sid = k.currentSettlement;
    const home = houseIn(c, sid);
    const hint = home
      ? `Evin ${getSettlementName(sid as never)} içinde, "${home.lm}" mekânında; oraya git.`
      : sid
        ? 'Depo için hanın odasını tutmalı ("al" handa bir gecelik oda) ya da burada bir ev almalısın ("al" ev).'
        : 'Depo ancak bir yerleşimde, tuttuğun han odasında ya da evinde olur.';
    return { minutes: 0, text: `DEPO (motor): Burada eşya bırakabileceğin bir yerin yok. ${hint}` };
  }
  const { box, cap, label } = r;
  if (op === 'koy') {
    if (box.kind === 'oda' && !(c.lodging && c.lodging.sid === box.sid && c.lodging.until >= now)) {
      return { minutes: 0, text: 'DEPO (motor): Odanın süresi bitmiş; hancı emanete yeni eşya almıyor. Önce odayı yeniden tut.' };
    }
    const names = matchNames(c.inventory, want);
    if (!names.length) return { minutes: 0, text: `DEPO (motor): Üzerinde "${want}" yok. Envanterin: ${groupItems(c.inventory) || 'boş'}.` };
    const all = /hepsi|tum/.test(foldText(want)) || names.length > 1;
    const done: string[] = [];
    let full = false;
    for (const nm of names) {
      const have = c.inventory.filter((x) => x === nm).length;
      let n = all ? have : Math.min(have, count && count > 0 ? count : 1);
      n = Math.min(n, cap - box.items.length);
      if (n <= 0) {
        full = true;
        break;
      }
      const moved = take(c.inventory, nm, n);
      for (let i = 0; i < moved; i++) box.items.push(nm);
      if (moved) done.push(moved > 1 ? `${moved} × ${nm.replace(/^bir /, '')}` : nm);
    }
    if (!done.length) return { minutes: 0, text: `DEPO (motor): ${label} dolu (en çok ${cap} eşya).` };
    return {
      minutes: 3,
      text: `DEPO (motor): ${done.join(', ')} ${label} içine koydun${full ? ` (yer kalmadı, en çok ${cap})` : ''}. Depoda ${box.items.length}/${cap} eşya; üzerinde ${c.inventory.length}/${carryLimit(c)}.`,
    };
  }
  // al
  if (!box.items.length) return { minutes: 0, text: `DEPO (motor): ${label} boş.` };
  const names = matchNames(box.items, want);
  if (!names.length) return { minutes: 0, text: `DEPO (motor): ${label} içinde "${want}" yok. Depoda: ${groupItems(box.items)}.` };
  const all = /hepsi|tum/.test(foldText(want)) || names.length > 1;
  const done: string[] = [];
  let noRoom = false;
  for (const nm of names) {
    const have = box.items.filter((x) => x === nm).length;
    let n = all ? have : Math.min(have, count && count > 0 ? count : 1);
    n = Math.min(n, carryLimit(c) - c.inventory.length);
    if (n <= 0) {
      noRoom = true;
      break;
    }
    const moved = take(box.items, nm, n);
    for (let i = 0; i < moved; i++) c.inventory.push(nm);
    if (moved) done.push(moved > 1 ? `${moved} × ${nm.replace(/^bir /, '')}` : nm);
  }
  if (!done.length) return { minutes: 0, text: `DEPO (motor): Taşıyacak yerin yok (en çok ${carryLimit(c)} eşya).` };
  return {
    minutes: 3,
    text: `DEPO (motor): ${done.join(', ')} ${label} içinden aldın${noRoom ? ' (gerisine yerin yetmedi)' : ''}. Üzerinde ${c.inventory.length}/${carryLimit(c)}; depoda ${box.items.length} eşya kaldı.`,
  };
}

/** Oyuncu "ev" mi almak istiyor */
export function isHouseWant(text: string | undefined): boolean {
  const f = foldText(text ?? '');
  return /^(bir )?(ev|evi|konut|hane|kulube|ev satin)\b/.test(f) || /\bev (almak|satin|al)/.test(f) || f === 'ev';
}

/** Ev satın almak (yerleşimin herhangi bir yerinde, yerel bir kâhya ya da emlakçı aracılığıyla) */
export function buyHouse(c: PlayerCharacter, k: PlayerKnowledge, economy: WorldEconomyState, now: number): InstantResult {
  const sid = k.currentSettlement;
  if (!sid) return { minutes: 0, text: 'EV (motor): Ev ancak bir yerleşimde alınır.' };
  if (houseIn(c, sid)) return { minutes: 0, text: `EV (motor): ${getSettlementName(sid)} içinde zaten bir evin var.` };
  const block = serviceBlock(economy, sid, 'ev', partyList());
  if (block) return { minutes: 0, text: block };
  const base = HOUSE_PRICE[sid];
  if (!base) return { minutes: 0, text: 'EV (motor): Burada satılık ev yok.' };
  const s = economy.settlements[sid];
  // Huzursuzluk ve kıtlıkta evler ucuzlar, şenlikte biraz pahalanır
  let f = 1;
  if ((s?.unrest ?? 0) > 50) f *= 0.85;
  if (s?.festival) f *= 1.05;
  const price = Math.round(base * f);
  const lm = homePlace(sid);
  if (!lm) return { minutes: 0, text: 'EV (motor): Burada satılık ev yok.' };
  if (c.money < price) {
    return { minutes: 10, text: `EV (motor): ${getSettlementName(sid)} içinde satılık küçük bir ev var; ${formatMoney(price)} isteniyor. Kesende ${formatMoney(c.money)}; yetmiyor.` };
  }
  c.money -= price;
  if (!c.houses) c.houses = [];
  c.houses.push({ sid, lm, boughtAt: now });
  boxOf(c, 'ev', sid, true);
  // Odada emanette kalanlar eve taşınır
  const room = boxOf(c, 'oda', sid);
  let moved = 0;
  if (room?.items.length) {
    const home = boxOf(c, 'ev', sid)!;
    moved = room.items.length;
    home.items.push(...room.items.splice(0));
  }
  const place = WALLED_CITIES.find((x) => x.id === sid)?.landmarks.find((l) => l.id === lm)?.name ?? lm;
  return {
    minutes: 60,
    text: `EV (motor): ${formatMoney(price)} ödeyip ${getSettlementName(sid)} içinde (${place} [${lm}] tarafında) küçük bir ev satın aldın; anahtarı ve tapusu sende. Evde ${HOUSE_CAP} eşyalık yer var ("depo" koy/al) ve evinde uyumak han odası kadar dinlendirir.${moved ? ` Han odasında emanette duran ${moved} eşyan eve taşındı.` : ''} Kesende kalan: ${formatMoney(c.money)}.`,
  };
}

/** Süre aşımı: emanet süresi geçen oda eşyaları hancı tarafından satılır */
export function stepStorage(c: PlayerCharacter, now: number): string | null {
  for (const b of c.storage ?? []) {
    if (b.kind !== 'oda' || !b.items.length) continue;
    if (c.lodging && c.lodging.sid === b.sid && c.lodging.until >= now) {
      b.paidUntil = Math.max(b.paidUntil ?? 0, c.lodging.until);
      continue;
    }
    if ((b.paidUntil ?? now) + ROOM_KEEP_DAYS * DAY < now) {
      const n = b.items.length;
      b.items.length = 0;
      return `DEPO: ${getSettlementName(b.sid as never)} hanında emanette bıraktığın ${n} eşya ${ROOM_KEEP_DAYS} günü aştı; hancı onları sattı.`;
    }
  }
  return null;
}

/** Anlatıcıya: ev ve depo durumu (kısa) */
export function describeProperty(c: PlayerCharacter, k: PlayerKnowledge, now: number): string[] {
  const lines: string[] = [];
  const houses = c.houses ?? [];
  if (houses.length) lines.push(`Evlerin: ${houses.map((h) => `${getSettlementName(h.sid as never)} (${h.lm})`).join(', ')}`);
  const here = reachableBox(c, k, now);
  if (here) {
    lines.push(`Burada depo: ${here.label}, ${here.box.items.length}/${here.cap} eşya${here.box.items.length ? `: ${groupItems(here.box.items)}` : ''} ("depo" eylemi: koy/al)`);
  }
  const elsewhere = (c.storage ?? []).filter((b) => b.items.length && b !== here?.box);
  if (elsewhere.length) {
    lines.push(`Başka yerlerde bıraktıkların: ${elsewhere.map((b) => `${getSettlementName(b.sid as never)} ${b.kind === 'ev' ? 'evi' : 'hanı'} ${b.items.length} eşya`).join(', ')}`);
  }
  if (k.currentSettlement && !houseIn(c, k.currentSettlement) && HOUSE_PRICE[k.currentSettlement]) {
    lines.push(`Burada satılık ev: ~${formatMoney(HOUSE_PRICE[k.currentSettlement])} ("al" eylemi, esya "ev")`);
  }
  return lines;
}

/** Envanter dolu mu (hediye gibi kendiliğinden gelen eşyalar için) */
export function roomFor(c: PlayerCharacter): boolean {
  return canCarry(c);
}
