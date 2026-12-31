import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { sfxLater } from './sfx';
import type { PlayerKnowledge } from '../playerKnowledge';
import type { LandmarkId } from '../worldData';
import type { InstantResult } from './actions';
import { abilityMod, canCarry, carryLimit, groupInventory, type PlayerCharacter } from './character';
import { rollDie } from './dice';
import { EMPTY_WATERSKIN, ITEMS, findItem, foldText, formatMoney, itemByName, type ItemDef, type ItemKind } from './items';
import { workOffPromise } from './plight';
import { getPlace, partyList, peopleHere } from './town';
import { isHeldAtGate, serviceBlock, strangerPolicy, strangerStatus } from '../strangers';
import { addSkillXp, healWounds, priceFactor, skillCheck } from './skills';
import { soundEngine } from '../soundEngine';
import { addOwed, communalPolicy, dutyHours, isCommonShare, owedIn, payDuty, sharesAllowed } from './communal';

/**
 * Ticaret: alım, satım ve gündelik iş.
 *
 * Fiyatı motor belirler: eşyanın normal fiyatı × yerleşimin o maldaki fiyat endeksi (simülasyon).
 * Satarken tüccar yarı fiyat verir. Pazarlıkta motor bir Karizma zarı atar.
 * Hangi mekânda ne satıldığı mekânın türüne bağlıdır.
 */

const SELLS: Partial<Record<LandmarkId, ItemKind[]>> = {
  market: ['yiyecek', 'giysi', 'alet', 'silah', 'zirh', 'sifa', 'kitap'],
  archive: ['kitap'],
  tavern: ['yiyecek', 'icecek', 'konak'],
  harbor: ['yiyecek', 'alet'],
  caravanyard: ['yiyecek', 'alet', 'giysi'],
  streets: ['alet', 'silah', 'giysi', 'zirh'],
  hunters: ['yiyecek', 'silah', 'alet'],
  tannery: ['giysi', 'alet', 'zirh'],
  saltmine: ['yiyecek'],
  infirmary: ['sifa'],
  grove: ['sifa'],
};

type Crisis = 'plague' | 'fire' | 'crime_wave' | 'riot' | 'black_market';

function crisesOf(economy: WorldEconomyState, sid: SettlementId): Set<Crisis> {
  return new Set((economy.settlements[sid]?.crises ?? []).map((c) => c.kind as Crisis));
}

/** Malın ambardaki durumu: 'yok' (satılmaz), 'kit' (pahalı), 'var' */
function supplyOf(economy: WorldEconomyState, sid: SettlementId, item: ItemDef): 'yok' | 'kit' | 'var' {
  const s = economy.settlements[sid];
  if (!s || item.lodging) return 'var';
  const have = s.stocks?.[item.good] ?? 0;
  const floor = s.reserveFloor?.[item.good] ?? 0;
  if (have <= Math.max(1, floor * 0.25)) return 'yok';
  if (have <= floor * 0.6) return 'kit';
  return 'var';
}

/** Oyuncunun alım/satımı yerleşimin ambarına yansır (küçük ama gerçek bir etki) */
function moveStock(economy: WorldEconomyState, sid: SettlementId, item: ItemDef, units: number) {
  const s = economy.settlements[sid];
  if (!s?.stocks || item.lodging) return;
  const d = (item.price * units) / 400;
  s.stocks[item.good] = Math.max(0, (s.stocks[item.good] ?? 0) + d);
}

/** Her yerleşimde sıcak yemek ve içki satılan bir yer: han yoksa pazar */
function sellsHere(sid: SettlementId, lm: LandmarkId, economy: WorldEconomyState): ItemDef[] {
  const kinds = SELLS[lm];
  if (!kinds) return [];
  const cr = crisesOf(economy, sid);
  // İsyan sırasında pazar ve sokak tezgâhları kapalıdır
  if (cr.has('riot') && (lm === 'market' || lm === 'streets' || lm === 'caravanyard')) return [];
  return ITEMS.filter((i) => {
    if (i.noBuy) return false;
    if (supplyOf(economy, sid, i) === 'yok' && !cr.has('black_market')) return false;
    if (i.lodging) return lm === 'tavern';
    // Kitaplar arşivde ve Altınova pazarında
    if (i.kind === 'kitap') return lm === 'archive' || (lm === 'market' && sid === 'altinova');
    if (i.kind === 'sifa' && i.service) return lm === 'infirmary' || lm === 'grove';
    if (i.service) return lm === 'tavern' || lm === 'market' || lm === 'harbor' || lm === 'caravanyard';
    if (lm === 'harbor' && i.kind === 'yiyecek') return i.keys.includes('balik') || i.keys.includes('ekmek');
    return kinds.includes(i.kind);
  });
}

function priceIndex(economy: WorldEconomyState, sid: SettlementId, item: ItemDef): number {
  let p = economy.settlements[sid]?.priceIndex?.[item.good] ?? 1;
  const cr = crisesOf(economy, sid);
  const supply = supplyOf(economy, sid, item);
  if (supply === 'kit') p *= 1.35;
  // Karaborsa: kıt mal el altından iki katına satılır
  if (supply === 'yok' && cr.has('black_market')) p *= 2;
  // Salgında ilaç, yangından sonra kereste pahalanır
  if (cr.has('plague') && item.kind === 'sifa') p *= 1.6;
  if (cr.has('fire') && item.good === 'odun') p *= 1.3;
  return Math.max(0.6, Math.min(4, p));
}

export function buyPrice(economy: WorldEconomyState, sid: SettlementId, item: ItemDef): number {
  return Math.max(1, Math.round(item.price * priceIndex(economy, sid, item)));
}

export function sellPrice(economy: WorldEconomyState, sid: SettlementId, item: ItemDef): number {
  return Math.max(0, Math.floor(item.price * priceIndex(economy, sid, item) * 0.5));
}

/** Anlatıcı özetine: burada satılanlar ve fiyatları, oyuncunun satabilecekleri */
export function describeMarket(k: PlayerKnowledge, economy: WorldEconomyState, c: PlayerCharacter): string[] {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || !lm || isHeldAtGate(economy, sid)) return [];
  const lines: string[] = [];
  const goods = sellsHere(sid, lm, economy);
  const com = communalPolicy(sid);
  if (goods.length) {
    lines.push(
      `BURADA SATILANLAR ("al" eylemiyle; fiyatları motor belirler, başka fiyat söyleme): ${goods
        .map((i) => com && isCommonShare(i) ? `${i.name} (ortak ambardan, parasız; görev karşılığı)` : `${i.name} ${formatMoney(Math.round(buyPrice(economy, sid, i) * priceFactor(c, sid, false)))}${supplyOf(economy, sid, i) === 'kit' ? ' (az kalmış)' : supplyOf(economy, sid, i) === 'yok' ? ' (el altından, karaborsa)' : ''}`)
        .join('; ')}.`
    );
    const missing = ITEMS.filter((i) => !i.noBuy && (SELLS[lm] ?? []).includes(i.kind) && supplyOf(economy, sid, i) === 'yok' && !goods.includes(i));
    if (missing.length) lines.push(`BULUNMAYANLAR (ambar boş, satıcılar elinde yok diyor): ${missing.map((i) => i.name).join(', ')}.`);
    const mine = [...new Set(c.inventory)].map((n) => itemByName(n)).filter((i): i is ItemDef => !!i);
    if (mine.length) {
      lines.push(
        `SATABİLECEKLERİN ("sat" eylemiyle): ${mine.map((i) => `${i.name} → ${formatMoney(sellPrice(economy, sid, i))}`).join('; ')}.`
      );
    }
  }
  if (!goods.length && SELLS[lm] && crisesOf(economy, sid).has('riot')) lines.push('PAZAR KAPALI: isyan yüzünden tezgâhlar kapatılmış, kepenkler inik.');
  if (com) {
    lines.push(
      `GÖREV: burada gündelik iş "görev"dir ("calis" eylemi): önce ambar borcun düşer, emeğin karşılığının yalnızca küçük bir kısmı (~${formatMoney(Math.max(1, Math.round(wagePerHour(c, economy, sid) * com.wageShare)))}/saat) dış ticaret için para olarak verilir (odun taşımak, kanal temizlemek, şifahanede yardım).`
    );
    return lines;
  }
  lines.push(
    `İŞ: yerleşimde gündelik iş bulunabilir ("calis" eylemi, saat başı ~${formatMoney(wagePerHour(c, economy, sid))}; yük taşımak, temizlik, ayak işleri).`
  );
  return lines;
}

/** Gündelik ücret: kişinin gücü/karizması ve yerleşimin hâli (huzursuzluk, kıtlık, şenlik, işçi ihtiyacı) */
function wagePerHour(c: PlayerCharacter, economy?: WorldEconomyState, sid?: SettlementId | null): number {
  let w = 7 + Math.max(abilityMod(c.abilities.guc), abilityMod(c.abilities.karizma));
  const s = economy && sid ? economy.settlements[sid] : undefined;
  if (s) {
    if ((s.unrest ?? 0) > 50 || s.crises?.some((x) => x.kind === 'riot')) w *= 0.6;
    else if ((s.foodDaysCover ?? 30) < 10) w *= 0.8;
    if (s.festival) w *= 1.3;
    // Yangından sonra kereste ve yapı işi bol
    if (s.crises?.some((x) => x.kind === 'fire')) w *= 1.2;
  }
  return Math.max(3, Math.round(w));
}

function haggle(c: PlayerCharacter, now: number): { factor: number; log: { text: string; success: boolean }; notes: string[] } {
  const dc = 12;
  const r = skillCheck(c, 'pazarlik', 'karizma', dc, now, { label: 'Pazarlık', words: ['Başarı', 'Başarısızlık'] });
  const factor = r.ok ? (r.total >= dc + 5 ? 0.25 : 0.15) : r.total <= dc - 5 ? -0.1 : 0;
  return { factor, log: r.log, notes: r.notes };
}

/** Satıcının oyuncuya güveni fiyatı biraz değiştirir */
function sellerFactor(economy: WorldEconomyState, sid: SettlementId, lm: LandmarkId, kisi?: string): number {
  if (!kisi) return 0;
  const p = peopleHere(economy, sid, lm).find((x) => x.id === kisi);
  const t = p ? economy.npcs?.[p.id]?.trust ?? 0 : 0;
  return t >= 40 ? 0.1 : t >= 15 ? 0.05 : t <= -30 ? -0.15 : 0;
}

function rollHeal([n, d, b]: [number, number, number]): number {
  let t = b;
  for (let i = 0; i < n; i++) t += rollDie(d);
  return t;
}

function applyItem(c: PlayerCharacter, item: ItemDef, now = 0, sid?: string): string {
  if (item.lodging) {
    c.lodging = { sid: sid ?? '', until: now + 24 * 60 };
    return 'bir gecelik oda tuttun; anahtarı aldın (handa uyursan daha iyi dinlenir, yaraların daha çabuk kapanır)';
  }
  if (item.service && item.heal) {
    const before = c.hp;
    c.hp = Math.min(c.maxHp, c.hp + rollHeal(item.heal));
    const w = healWounds(c, 1);
    return `şifacı yaralarını temizleyip sardı (can ${before} → ${c.hp}/${c.maxHp})${w ? `. ${w}` : ''}`;
  }
  if (item.ac) {
    const cur = c.armor ? itemByName(c.armor) : undefined;
    if (!cur || (cur.ac ?? 0) < item.ac) {
      c.armor = item.name;
      return `${item.name} giydin (zırhın artık daha sağlam)`;
    }
  }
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
  if (!canCarry(c)) return `${item.name} için yerin yok (en çok ${carryLimit(c)} eşya taşıyabilirsin; çanta alırsan daha çok)`;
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
  kisi?: string,
  now = 0
): InstantResult {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || !lm) return { minutes: 0, text: 'ALIŞVERİŞ (motor): Burada alışveriş yapılacak kimse yok; bir yerleşimin içinde değilsin.' };
  const goods = sellsHere(sid, lm, economy);
  if (!goods.length) {
    if (SELLS[lm] && crisesOf(economy, sid).has('riot')) return { minutes: 1, text: 'ALIŞVERİŞ (motor): İsyan yüzünden tezgâhlar kapalı; kimse mal satmıyor.' };
    return { minutes: 0, text: 'ALIŞVERİŞ (motor): Bu mekânda bir şey satılmıyor. Pazara ya da başka bir mekâna gitmelisin.' };
  }
  const item = findItem(want, goods);
  if (!item) {
    const gone = findItem(want, ITEMS.filter((i) => !i.noBuy));
    if (gone && supplyOf(economy, sid, gone) === 'yok') return { minutes: 1, text: `ALIŞVERİŞ (motor): ${gone.name} kalmamış; ambarlar boş, satıcılar elinde yok diyor.` };
    return { minutes: 1, text: `ALIŞVERİŞ (motor): Burada "${want}" satılmıyor. Satılanlar: ${goods.map((i) => i.name).join(', ')}.` };
  }
  const n = Math.max(1, Math.min(10, Math.round(count || 1)));
  // Ortak geçim: temel yiyecek ve içecek ambardan parasız, görev karşılığı
  const com = communalPolicy(sid);
  if (com && isCommonShare(item)) {
    const allowed = sharesAllowed(economy, sid, com, n);
    if (allowed <= 0) {
      return { minutes: 2, text: `ORTAK AMBAR (motor): Ambar bekçisi sana pay vermedi; önce birikmiş görevini yapmanı istiyor (görev borcun: ${dutyHours(owedIn(economy, sid))}). "calis" ile görev yapınca yeniden pay alabilirsin.` };
    }
    const storedC = !item.service && !item.ac && !item.wear;
    const fitC = storedC ? Math.min(allowed, Math.max(0, carryLimit(c) - c.inventory.length)) : allowed;
    if (fitC <= 0 && item.food) {
      // Çanta dolu: payını ambarın önünde hemen yer
      moveStock(economy, sid, item, -1);
      addOwed(economy, sid, com.dutyPerShare);
      c.needs.aclik = Math.max(0, c.needs.aclik - item.food.aclik);
      c.needs.susuzluk = Math.max(0, c.needs.susuzluk - item.food.susuzluk);
      return { minutes: 15, text: `ORTAK AMBAR (motor): Çantan dolu olduğu için payını (${item.name}) ambarın önünde hemen yedin. Karşılığında ${dutyHours(com.dutyPerShare)} görev yazıldı (toplam görev borcun: ${dutyHours(owedIn(economy, sid))}).` };
    }
    if (fitC <= 0) return { minutes: 1, text: `ORTAK AMBAR (motor): Taşıyacak yerin yok (en çok ${carryLimit(c)} eşya). Payını hemen yiyebilir ya da önce bir şey bırakabilirsin.` };
    moveStock(economy, sid, item, -fitC);
    addOwed(economy, sid, fitC * com.dutyPerShare);
    const doneC: string[] = [];
    for (let i = 0; i < fitC; i++) doneC.push(applyItem(c, item, now, sid));
    return {
      minutes: 3,
      text: `ORTAK AMBAR (motor): ${com.store} payını verdi: ${fitC > 1 ? `${fitC} × ` : ''}${item.name}. Para istenmedi; karşılığında ${dutyHours(fitC * com.dutyPerShare)} görev yazıldı (toplam görev borcun: ${dutyHours(owedIn(economy, sid))}).${fitC < n ? ` İstediğinin hepsini vermediler (${fitC < allowed ? 'taşıyamazdın' : 'önce görevini yapmalısın'}).` : ''} ${[...new Set(doneC)].join('; ')}.`,
    };
  }
  if (item.lodging) {
    const block = serviceBlock(economy, sid, 'oda', partyList());
    if (block) return { minutes: 1, text: block };
  }
  let factor = sellerFactor(economy, sid, lm, kisi);
  const h = bargain ? haggle(c, now) : null;
  if (h) factor += h.factor;
  // Gözetimdeki yabancıya esnaf biraz fazla söyler (kısıtlı yerleşimlerde)
  if (strangerStatus(economy, sid) === 'gözetim' && strangerPolicy(sid)?.services) factor -= 0.1;
  const unit = Math.max(1, Math.round(buyPrice(economy, sid, item) * priceFactor(c, sid, false) * (1 - factor)));
  const total = unit * n;
  if (c.money < total) {
    const afford = Math.floor(c.money / unit);
    return {
      minutes: 2,
      diceLog: h?.log,
      text: `ALIŞVERİŞ (motor): ${n > 1 ? `${n} × ` : ''}${item.name} ${formatMoney(total)} tutuyor ama ${c.money > 0 ? `kesende ${formatMoney(c.money)} var` : 'kesende hiç para yok'}. ${
        afford > 0 ? `Ancak ${afford} tane alabilirsin.` : 'Hiçbirini alamazsın.'
      } Satıcı vermedi.`,
    };
  }
  const stored = !item.service && !item.ac && !item.wear;
  const fit = stored ? Math.min(n, Math.max(0, carryLimit(c) - c.inventory.length)) : n;
  if (fit <= 0 && item.food && (c.needs.aclik >= 20 || c.needs.susuzluk >= 20)) {
    // Çanta dolu ama karnı aç: bir tane alıp hemen orada yer (taşımaya gerek yok)
    c.money -= unit;
    moveStock(economy, sid, item, -1);
    c.needs.aclik = Math.max(0, c.needs.aclik - item.food.aclik);
    c.needs.susuzluk = Math.max(0, c.needs.susuzluk - item.food.susuzluk);
    soundEngine.playSfx('coins');
    return { minutes: 15, text: `ALIŞVERİŞ (motor): Çantan dolu olduğu için ${item.name} için ${formatMoney(unit)} ödeyip hemen orada yedin. Kesende kalan: ${formatMoney(c.money)}.` };
  }
  if (fit <= 0) return { minutes: 1, text: `ALIŞVERİŞ (motor): Taşıyacak yerin yok (en çok ${carryLimit(c)} eşya). Önce bir şey sat, bırak ("at") ya da depoya koy; ya da bir sırt çantası al.` };
  const paid = unit * fit;
  c.money -= paid;
  moveStock(economy, sid, item, -fit);
  const done: string[] = [];
  for (let i = 0; i < fit; i++) done.push(applyItem(c, item, now, sid));
  soundEngine.playSfx('coins');
  return {
    minutes: bargain ? 5 : 2,
    diceLog: h?.log,
    text: `ALIŞVERİŞ (motor): ${fit > 1 ? `${fit} × ` : ''}${item.name} için ${formatMoney(paid)} ödedin${fit < n ? ` (yalnızca ${fit} tanesini taşıyabildin)` : ''}${
      h ? (h.factor > 0 ? ' (pazarlıkla indirim aldın)' : h.factor < 0 ? ' (pazarlık ters tepti, satıcı fiyatı artırdı)' : ' (pazarlık işe yaramadı)') : ''
    }. ${[...new Set(done)].join('; ')}. Kesende kalan: ${formatMoney(c.money)}.${h?.notes.length ? ` ${h.notes.join(' ')}` : ''}`,
  };
}

export function resolveSell(
  k: PlayerKnowledge,
  economy: WorldEconomyState,
  c: PlayerCharacter,
  want: string,
  count: number,
  bargain: boolean,
  kisi?: string,
  now = 0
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
  if (!items.length) return { minutes: 0, text: `SATIŞ (motor): Üzerinde "${want}" yok. Envanterin: ${groupInventory(c.inventory) || 'boş'}.` };
  let factor = sellerFactor(economy, sid, lm, kisi);
  const h = bargain ? haggle(c, now) : null;
  if (h) factor += h.factor;
  const pf = priceFactor(c, sid, true);
  const sold: string[] = [];
  const refused: string[] = [];
  let gained = 0;
  for (const item of items) {
    const have = c.inventory.filter((x) => x === item.name).length;
    const n = items.length > 1 || !count ? have : Math.max(1, Math.min(have, Math.round(count)));
    const unit = Math.max(0, Math.round(sellPrice(economy, sid, item) * pf * (1 + factor)));
    if (unit === 0) {
      refused.push(item.name);
      continue;
    }
    for (let i = 0; i < n; i++) c.inventory.splice(c.inventory.indexOf(item.name), 1);
    moveStock(economy, sid, item, n);
    c.money += unit * n;
    gained += unit * n;
    sold.push(`${n > 1 ? `${n} × ` : ''}${item.name} (${formatMoney(unit * n)})`);
  }
  const parts: string[] = [];
  if (sold.length) {
    soundEngine.playSfx('coins');
    parts.push(`Sattıkların: ${sold.join(', ')}; toplam ${formatMoney(gained)} aldın${h ? (h.factor > 0 ? ' (pazarlıkla iyi fiyat aldın)' : h.factor < 0 ? ' (pazarlık ters tepti, daha az verdi)' : ' (pazarlık işe yaramadı)') : ''}.`);
  }
  if (refused.length) parts.push(`Kimse şunlar için para vermek istemedi: ${refused.join(', ')}.`);
  return {
    minutes: bargain ? 5 : 2,
    diceLog: h?.log,
    text: `SATIŞ (motor): ${parts.join(' ')} Kesende: ${formatMoney(c.money)}.${h?.notes.length ? ` ${h.notes.join(' ')}` : ''}`,
  };
}

/** Gündelik iş: saat başı ücret, yorgunluk ve açlık */
export function resolveWork(k: PlayerKnowledge, c: PlayerCharacter, minutes: number, economy?: WorldEconomyState): InstantResult {
  if (!k.currentSettlement) return { minutes: 0, text: 'İŞ (motor): Burada iş verecek kimse yok; bir yerleşimde olmalısın.' };
  const m = Math.max(60, Math.min(8 * 60, Math.round((minutes || 240) / 60) * 60));
  const hours = m / 60;
  const com = communalPolicy(k.currentSettlement);
  const owed = economy ? workOffPromise(economy, k.currentSettlement, hours) : { hours: 0, text: '' };
  const pay = Math.round(wagePerHour(c, economy, k.currentSettlement) * (hours - owed.hours) * (com ? com.wageShare : 1));
  const duty = com && economy ? payDuty(economy, k.currentSettlement, m) : 0;
  c.money += pay;
  c.needs.yorgunluk = Math.min(100, c.needs.yorgunluk + hours * 6);
  // Mekâna göre iş biraz zanaat öğretir (en çok 3. düzeye kadar)
  const lm = getPlace(k);
  const craft = lm === 'tavern' ? 'asci' : lm === 'tannery' ? 'deri' : lm === 'infirmary' || lm === 'grove' ? 'sifa' : lm === 'hunters' ? 'avcilik' : lm === 'market' || lm === 'caravanyard' ? 'pazarlik' : null;
  const learned = craft ? addSkillXp(c, craft, hours * 0.4, k.lastMinutes ?? 0, 3) : [];
  soundEngine.playSfx('coins', 0.9);
  if (lm === 'streets' && (k.currentSettlement === 'altinova' || k.currentSettlement === 'yesilkoru')) {
    sfxLater(() => soundEngine.playSfx('blacksmith_forge', 0.75), 180);
  }
  return {
    minutes: m,
    text: `${com ? 'GÖREV' : 'İŞ'} (motor): ${hours} saat ${com ? 'görev yaptın' : 'gündelik işte çalıştın'} (${craft === 'asci' ? 'mutfakta yardım' : craft === 'deri' ? 'tabakhanede post yıkamak' : craft === 'sifa' ? 'şifahanede hastalara bakmak' : craft === 'avcilik' ? 'avcıların postlarını ve oklarını hazırlamak' : 'yük taşıma, ayak işleri'})${com ? `. Emeğin ortaklığa sayıldı${duty > 0 ? `; ambar borcundan ${dutyHours(duty)} düştü (kalan: ${dutyHours(owedIn(economy!, k.currentSettlement))})` : ''}; dış ticaret için eline ${formatMoney(pay)} verildi` : ` ve ${formatMoney(pay)} kazandın`}.${owed.text} Yoruldun. Kesende: ${formatMoney(c.money)}.${learned.length ? ` ${learned.join(' ')}` : ''}`,
  };
}
