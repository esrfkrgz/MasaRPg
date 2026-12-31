import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { addLeverage, boundByNeed, dropLeverage, leveragesOf, npcNeed, PLAYER, playerNeeds, residentKey, respondToNeed, tieByNeed, type Leverage, type NeedId } from '../leverage';
import { getNpcProfile, rememberNpc } from '../npcLife';
import type { PlayerKnowledge } from '../playerKnowledge';
import { getSettlementRumors } from '../rumorNetwork';
import { getSettlementName } from '../settlementPolitics';
import type { InstantResult, NarratorAction } from './actions';
import type { PlayerCharacter } from './character';
import { communalPolicy } from './communal';
import { openDeal, type Deal } from './dealings';
import { decideBetween, traitsOf, type Traits } from './decision';
import { rollDie } from './dice';
import { isGrown } from './grown';
import { plain } from './intent';
import { formatMoney, itemByName } from './items';
import { shiftReputation } from './playerWorld';
import type { Reading } from './reading';
import { isSecretKnown } from './secrets';
import { addBounty, bountyIn, skillCheck } from './skills';
import { RESIDENTS } from '../residents';
import { findPersonHere, getPlace, peopleHere, type PersonHere } from './town';

/**
 * Oyuncunun zor durumundan yararlananlar ve oyuncunun başkalarının zor durumundan yararlanması (kural: leverage.ts).
 *
 * Oyuncu darda: gören kişi önce fark eder ve sorar, sonra huyuna göre şartını söyler (dealings.ts, "zor").
 * Her şartın yanında çalışarak ödeme yolu vardır ve reddedilebilir. Oyuncu başkasını kullanırken ("koz" eylemi)
 * karşısındaki kendi kararını verir; sonucu güven, ün, kin ve ileride karşılık olarak döner.
 */

const DAY = 24 * 60;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const HOST = /hancı/i;
const HEALER = /şifa|hekim|ebe\b|otacı/i;
const GUARD = /muhafız|nöbet|çavuş|komutan|bekçi|kâhya|hâkim/i;

export interface PlightCtx {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  character: PlayerCharacter;
  minutes: number;
}

const grownPerson = (p: PersonHere) => isGrown({ age: p.age, residentId: p.id, words: [p.occupation, p.publicImage, p.kin, ...p.traits] });

function traitsFor(p: PersonHere): Traits {
  return traitsOf({ id: p.id, words: p.traits, leaning: RESIDENTS.find((r) => r.id === p.id)?.disposition ?? getNpcProfile(p.id)?.disposition, occupation: p.occupation });
}

const price = (name: string, d: number) => itemByName(name)?.price ?? d;
const BASE: Partial<Record<NeedId, () => number>> = {
  parasiz: () => price('handa bir gecelik oda', 20),
  ac: () => price('sıcak bir kâse yemek', 12),
  yarali: () => price('şifacı bakımı', 40),
};
const GIVES: Partial<Record<NeedId, string>> = { parasiz: 'bir gecelik oda', ac: 'sıcak bir yemek', yarali: 'yarasının bakımı' };
const NOTICES: Partial<Record<NeedId, string>> = {
  parasiz: 'Oyuncunun kesesinin boş olduğunu fark eder; geceyi nerede geçireceğini sorar.',
  ac: 'Oyuncunun açlıktan bitkin düştüğünü fark eder; en son ne zaman yemek yediğini sorar.',
  yarali: 'Oyuncunun yarasını fark eder; parası olup olmadığını ve ne olduğunu sorar.',
  aranan: 'Oyuncuyu bir kenara çeker; başına ödül konduğunu bildiğini alçak sesle belli eder ve ne yapmayı düşündüğünü sorar.',
};

/** Bu kişi oyuncunun hangi derdini görebilir ve karşılayabilir */
function seenBy(p: PersonHere, ctx: PlightCtx, asked: Reading['ask'] | null): NeedId | null {
  const { character: c, economy, k, minutes: now } = ctx;
  const sid = k.currentSettlement!;
  const needs = new Set(playerNeeds(c, economy).map((n) => n.id));
  const cannotPay = (id: NeedId) => (c.money ?? 0) < BASE[id]!();
  const roomed = !!c.lodging && c.lodging.sid === sid && c.lodging.until >= now;
  if (HEALER.test(p.occupation)) return needs.has('yarali') && cannotPay('yarali') ? 'yarali' : null;
  if (HOST.test(p.occupation)) {
    if (asked === 'yiyecek' && cannotPay('ac')) return 'ac';
    if (needs.has('ac') && cannotPay('ac') && asked !== 'barinak') return 'ac';
    // Oda yalnızca hanın kendisinde verilir
    if (getPlace(k) === 'tavern' && !roomed && cannotPay('parasiz')) return 'parasiz';
  }
  // Ödülü herkes duymuştur; yalnızca gözü paraya bakan ve dürüst olmayan biri bunu konuşmaya çevirir
  if (bountyIn(c, sid) > 0 && !GUARD.test(p.occupation) && p.kind === 'sakin') {
    const h = traitsFor(p);
    if (h.cikar >= 6 && h.durustluk <= 4) return 'aranan';
  }
  return null;
}

function termsText(d: Deal): string {
  const what = GIVES[d.need_!] ?? '';
  if (d.need_ === 'aranan') return `muhafızlara bir şey söylememek için ${d.days} gün içinde ${formatMoney(d.amount!)} sus payı ister; istenirse ${d.hours} saat iş de olur`;
  if (d.way === 'karsiliksiz') return `${what} verir, karşılık istemez`;
  return `${what} verir; karşılığını ${d.days} gün içinde ${formatMoney(d.amount!)} olarak ödemeli ya da burada ${d.hours} saat ${d.way === 'cikar' ? 'ağır iş' : 'iş'} görmeli${d.way === 'cikar' ? '; oyuncunun başka çaresi olmadığını bilir ve bunu sesinden belli eder' : ''}`;
}

/** Sahnede biri oyuncunun darlığını görüp söze girer. Konuşma açıldıysa true. */
export function openPlight(ctx: PlightCtx, r: Reading | null): boolean {
  const { k, economy, character: c, minutes: now } = ctx;
  const sid = k.currentSettlement as SettlementId | null;
  const lm = sid ? getPlace(k) : null;
  if (!sid || !lm || c.deal || c.captive || communalPolicy(sid)) return false;
  const day = Math.floor(now / DAY);
  const asking = r && (r.ask === 'barinak' || r.ask === 'yiyecek' || r.ask === 'para' || r.ask === 'yara') ? r.ask : null;
  const seen = (c.plightSeen ??= {});
  for (const p of peopleHere(economy, sid, lm)) {
    if (r?.to && r.to !== p.id) continue;
    if (seen[p.id] === day || !grownPerson(p) || leveragesOf(economy).some((l) => l.on === PLAYER && l.holder === p.id)) continue;
    const need = seenBy(p, ctx, asking);
    if (!need) continue;
    const n = economy.npcs?.[p.id];
    const trust = n?.trust ?? 0;
    const base = need === 'aranan' ? clamp(Math.round(bountyIn(c, sid) * 0.25), 20, 150) : BASE[need]!();
    const v = respondToNeed(
      traitsFor(p),
      { need: need === 'aranan' ? 2 : 7, gain: need === 'aranan' ? 8 : 6, bond: clamp(trust / 10, 0, 10), grudge: clamp(-trust / 8, 0, 10) },
      `${p.id}|${need}|${day}`
    );
    seen[p.id] = day;
    if (v.id === 'uzak' || (need === 'aranan' && v.id !== 'cikar')) continue;
    const harsh = v.id === 'cikar';
    const d: Omit<Deal, 'at' | 'place' | 'step'> = {
      kind: 'zor',
      who: p.id,
      name: p.name,
      need_: need,
      way: v.id,
      need: NOTICES[need],
      amount: v.id === 'karsiliksiz' ? 0 : need === 'aranan' ? base : Math.round(base * (harsh ? 2.5 : 1)),
      hours: harsh ? 6 : 2,
      days: harsh ? 5 : 14,
      haggled: v.id === 'karsiliksiz',
    };
    d.terms = termsText(d as Deal);
    // Derdini zaten söylediyse sorulmaz, doğrudan şart konuşulur
    openDeal(c, k, { ...d, step: asking ? 1 : 0 }, now);
    return true;
  }
  return false;
}

function give(ctx: PlightCtx, need: NeedId): string {
  const { character: c, k, minutes: now } = ctx;
  if (need === 'parasiz') {
    c.lodging = { sid: k.currentSettlement!, until: now + DAY };
    return 'Bu gecelik han odası oyuncunun.';
  }
  if (need === 'ac') {
    c.needs.aclik = Math.max(0, c.needs.aclik - 55);
    c.needs.susuzluk = Math.max(0, c.needs.susuzluk - 20);
    return 'Oyuncu sıcak yemeği orada yedi.';
  }
  if (need === 'yarali') {
    const before = c.hp;
    c.hp = Math.min(c.maxHp, c.hp + 3 + rollDie(6) + rollDie(6));
    return `Yarası temizlenip sarıldı (can ${before} → ${c.hp}/${c.maxHp}).`;
  }
  return '';
}

export type PlightChoice = 'kabul' | 'is' | 'pazarlik' | 'ret';

/** Konuşmada oyuncunun seçtiğinin motordaki karşılığı */
export function settlePlight(ctx: PlightCtx, d: Deal, choice: PlightChoice, dice: { text: string; success: boolean }[]): string {
  const { economy, character: c, minutes: now, k } = ctx;
  const sid = k.currentSettlement as SettlementId;
  const n = economy.npcs?.[d.who];
  const harsh = d.way === 'cikar';
  const need = d.need_!;
  if (choice === 'pazarlik') {
    const chk = skillCheck(c, 'pazarlik', 'karizma', harsh ? 14 : 11, now, { label: 'Şartları hafifletmek', words: ['yumuşadı', 'olmadı'] });
    dice.push(chk.log);
    if (chk.ok) {
      d.amount = Math.max(1, Math.round(d.amount! * 0.7));
      d.hours = Math.max(1, Math.round(d.hours! * 0.7));
      return `biraz yumuşar; yeni şartı: ${termsText(d)}; son sözü bu`;
    }
    return `geri adım atmaz; şartı aynı kalır: ${termsText(d)}`;
  }
  if (choice === 'ret') {
    if (need !== 'aranan') return 'Üstelemez, kızmaz; "sen bilirsin" gibi kısa bir söz söyler. Burada gündelik iş bulunabileceğini ekler.';
    // Sus payını vermeyen her zaman ele verilmez; huyuna ve zara bağlı
    const told = rollDie(100) <= 40;
    if (n) n.trust = clamp(n.trust - 8, -100, 100);
    if (told) shiftReputation(economy, sid, -3);
    return `Omuz silker, soğuk bir sözle uzaklaşır.${told ? ' Giderken muhafızlardan yana bakar; oyuncuyu gördüğünü söyleyeceği belli.' : ' Şimdilik susacak gibidir.'}`;
  }
  const got = give(ctx, need);
  if (d.way === 'karsiliksiz') {
    tieByNeed(economy, d.who, now + 3 * DAY);
    if (n) {
      n.trust = clamp(n.trust + 3, -100, 100);
      rememberNpc(n, now, `${c.name} dardayken ona karşılıksız yardım etti.`, 2);
    }
    return `YARDIM (motor; şimdi bunu anlat): ${got} Karşılık istemedi; teşekkürü kısa keser.`;
  }
  const work = choice === 'is';
  addLeverage(economy, { holder: d.who, on: PLAYER, kind: work ? 'is' : 'borc', amount: work ? d.hours! : d.amount!, sid, at: now, due: now + d.days! * DAY, harsh });
  if (n) rememberNpc(n, now, `${c.name} dardayken ${harsh ? 'ağır şartlarla ' : ''}ona ${work ? 'iş sözü verdi' : 'borçlandı'}.`, 2);
  return `ANLAŞMA (motor; şimdi bunu anlat): ${got} Karşılığında oyuncu ${d.days} gün içinde ${work ? `burada ${d.hours} saat çalışacak` : `${formatMoney(d.amount!)} ödeyecek`}. Kişi şartı bir kez daha kısaca hatırlatır.`;
}

/** Burada çalışılan saatler önce verilen iş sözüne sayılır; ücretsiz geçen saat döner */
export function workOffPromise(economy: WorldEconomyState, sid: string, hours: number): { hours: number; text: string } {
  let used = 0;
  for (const l of leveragesOf(economy).filter((x) => x.on === PLAYER && x.kind === 'is' && x.sid === sid)) {
    const h = Math.min(hours - used, l.amount);
    if (h <= 0) break;
    used += h;
    l.amount -= h;
    if (l.amount <= 0) {
      dropLeverage(economy, l);
      const n = economy.npcs?.[l.holder];
      if (n) n.trust = clamp(n.trust + 5, -100, 100);
    }
  }
  return { hours: used, text: used ? ` Bunun ${used} saati verdiğin iş sözüne sayıldı, ücretsizdi.` : '' };
}

// ---------------------------------------------------------------------------
// Oyuncu başkasının durumundan yararlanır

export type KozOp = 'ode' | 'borcver' | 'sikistir' | 'bagisla';
export const KOZ_OPS: KozOp[] = ['ode', 'borcver', 'sikistir', 'bagisla'];

export function resolveLeverage(ctx: PlightCtx, a: { islem: KozOp; kisi?: string; adet?: number; agir?: boolean; secim?: string }): InstantResult {
  const { k, economy, character: c, minutes: now } = ctx;
  const say = (minutes: number, t: string, log?: InstantResult['diceLog']): InstantResult => ({ minutes, text: `KOZ (motor): ${t}`, diceLog: log });
  const sid = k.currentSettlement as SettlementId | null;
  if (!sid) return say(0, 'Bunun için o kişinin yanında, bir yerleşimde olmalısın.');
  const mine = leveragesOf(economy).filter((l) => l.on === PLAYER && l.kind === 'borc' && l.sid === sid);
  const p = findPersonHere(k, economy, a.kisi ?? mine[0]?.holder ?? '');
  if (!p) return say(0, `${a.kisi ? `"${a.kisi}"` : 'Aradığın kişi'} burada değil.`);
  const n = economy.npcs?.[p.id];
  if (!n || !grownPerson(p)) return say(0, `${p.name} ile böyle bir iş konuşulmaz.`);

  if (a.islem === 'ode') {
    const l = mine.find((x) => x.holder === p.id);
    if (!l) return say(0, `${p.name} kişisine para borcun yok.`);
    const pay = Math.min(c.money, l.amount);
    if (pay <= 0) return say(1, `Kesende verecek para yok; ${formatMoney(l.amount)} borcun duruyor.`);
    c.money -= pay;
    l.amount -= pay;
    if (l.amount > 0) return say(2, `${formatMoney(pay)} ödedin; ${formatMoney(l.amount)} kaldı.`);
    dropLeverage(economy, l);
    n.trust = clamp(n.trust + (l.late ? 2 : 6), -100, 100);
    rememberNpc(n, now, `${c.name} borcunu ödedi.`, 2);
    return say(2, `${formatMoney(pay)} ödeyip ${p.name} ile hesabı kapattın. Kesende: ${formatMoney(c.money)}.`);
  }

  const h = traitsFor(p);
  const owes = leveragesOf(economy).find((l) => l.holder === PLAYER && l.on === p.id && l.kind === 'borc');

  if (a.islem === 'bagisla') {
    if (!owes) return say(0, `${p.name} sana borçlu değil.`);
    dropLeverage(economy, owes);
    n.trust = clamp(n.trust + 20, -100, 100);
    n.mood = clamp(n.mood + 10, 0, 100);
    tieByNeed(economy, p.id, now + 3 * DAY);
    economy.grudges = economy.grudges?.filter((g) => g.id !== p.id);
    rememberNpc(n, now, `${c.name} borcunu karşılıksız sildi.`, 3, true);
    return say(3, `${p.name} kişisinin borcunu sildin. Bunu unutmayacak. ${shiftReputation(economy, sid, 2) ?? ''}`.trim());
  }

  if (a.islem === 'borcver') {
    const amount = Math.round(a.adet ?? 0);
    if (amount <= 0) return say(0, 'Kaç bakır vereceğini söylemelisin.');
    if (c.money < amount) return say(0, `Kesende o kadar para yok (${formatMoney(c.money)}).`);
    if (owes) return say(1, `${p.name} zaten sana borçlu; bir borcun üstüne ikincisini almıyor.`);
    const need = npcNeed(n);
    const v = decideBetween(
      h,
      { istek: need, kusku: clamp(5 - n.trust / 10 + (a.agir ? 2 : 0), 0, 10), hakaret: a.agir ? 6 : 3, isteksiz: need < 3 ? 6 : 0 },
      [
        { id: 'kabul', reasons: ['istek'] },
        { id: 'ret', reasons: ['isteksiz', 'kusku', 'hakaret'] },
      ],
      `${p.id}|borc|${Math.floor(now / DAY)}`
    );
    if (v.id === 'ret') return say(3, `${p.name} parayı almadı (neden: ${v.why}). ${need < 3 ? 'Zaten darda değil.' : 'Dar gününde bile olsa bu şartla istemiyor.'}`);
    c.money -= amount;
    const back = Math.round(amount * (a.agir ? 1.8 : 1.1));
    n.wealth = clamp(n.wealth + Math.max(2, Math.round(amount / 10)), 0, 100);
    n.trust = clamp(n.trust + (a.agir ? -4 : 8), -100, 100);
    addLeverage(economy, { holder: PLAYER, on: p.id, kind: 'borc', amount: back, sid, at: now, due: now + (a.agir ? 7 : 20) * DAY, harsh: !!a.agir });
    rememberNpc(n, now, `${c.name} dar gününde ona ${a.agir ? 'ağır faizle ' : ''}borç verdi.`, 3);
    const rep = a.agir && rollDie(100) <= 40 ? shiftReputation(economy, sid, -2) : null;
    return say(5, `${p.name} ${formatMoney(amount)} aldı; ${a.agir ? 7 : 20} gün içinde ${formatMoney(back)} geri verecek. ${a.agir ? 'Başka çaresi olmadığı için kabul etti, yüzü asıldı.' : 'Rahatladığı belli.'} ${rep ?? ''}`.trim());
  }

  // Sıkıştırma: elinde gerçek bir koz olmalı
  const secret = isSecretKnown(c, p.id) && !c.prog?.secrets?.[p.id]?.used;
  if (!owes && !secret) return say(0, `${p.name} üzerinde elinde bir koz yok; sıkıştırsan da omuz silker. (Sana borçlu olması ya da bir sırrını bilmen gerekir.)`);
  if (secret && !owes) return say(0, `Elindeki koz ${p.name} kişisinin sırrı; onu "sir" eylemi, islem "kullan" ile kullanırsın.`);
  const l = owes!;
  if (l.due > now && !l.harsh) return say(1, `Borcun vadesi gelmedi; ${p.name} bunu hatırlatıp geri çevirdi.`);
  const want = plain(a.secim ?? 'para').startsWith('bil') ? 'bilgi' : 'para';
  const chk = skillCheck(c, 'ikna', 'karizma', 12, now, { label: `${p.name} üzerinde baskı`, words: ['sarsıldı', 'aldırmadı'] });
  const v = decideBetween(
    h,
    { tehlike: 5 + (chk.ok ? 3 : 0), istek: chk.ok ? 3 : 1, meydan: 5, hakaret: 6 },
    [
      { id: 'boyun', reasons: ['istek', 'tehlike'] },
      { id: 'diren', reasons: ['meydan', 'hakaret'] },
    ],
    `${p.id}|baski|${Math.floor(now / DAY)}|${chk.ok}`
  );
  n.trust = clamp(n.trust - 15, -100, 100);
  n.mood = clamp(n.mood - 10, 0, 100);
  tieByNeed(economy, p.id, now + 30 * DAY);
  (economy.grudges ??= []).push({ id: p.id, sid, at: now });
  rememberNpc(n, now, `${c.name} zor durumunu kullanıp onu sıkıştırdı.`, 3);
  const rep = rollDie(100) <= 50 ? shiftReputation(economy, sid, -3) : null;
  const tail = `Sana kin besliyor; bunun bir karşılığı olabilir. ${rep ?? ''}`.trim();
  if (v.id === 'diren') return say(10, `${p.name} boyun eğmedi (neden: ${v.why}). ${tail}`, chk.log);
  if (want === 'bilgi') {
    const heard = getSettlementRumors(economy, sid, now, 6).filter((x) => !x.topic.startsWith('stranger_'))[0];
    l.amount = Math.max(1, Math.round(l.amount * 0.7));
    return say(15, `${p.name} para yerine bildiğini anlattı: ${heard ? heard.text : `${getSettlementName(sid)} bu aralar sakin, işine yarar bir şey bilmiyor`}. Borcundan bir kısmını düştün. ${tail}`, chk.log);
  }
  const pay = Math.min(l.amount, Math.max(3, Math.round(n.wealth)));
  c.money += pay;
  l.amount -= pay;
  n.wealth = clamp(n.wealth - pay / 10, 0, 100);
  if (l.amount <= 0) dropLeverage(economy, l);
  return say(10, `${p.name} elinde olanı çıkarıp verdi: ${formatMoney(pay)}.${l.amount > 0 ? ` Geriye ${formatMoney(l.amount)} kaldı.` : ' Borç kapandı.'} ${tail}`, chk.log);
}

/** "Borcumu ödüyorum", "Edda'ya 20 bakır borç veriyorum": model beklenmeden tanınan sözler */
export function leverageIntent(text: string, people: { id: string; name: string }[]): NarratorAction | null {
  const s = plain(text);
  if (!/\bborc/.test(s) || /\?/.test(text)) return null;
  const who = people.find((p) => s.split(/[^a-z0-9]+/).some((w) => w.startsWith(plain(p.name.split(' ').pop()!)) || w.startsWith(plain(p.name.split(' ')[0]))))?.id;
  if (/\bborcumu\b.*\b(od(uyorum|erim|eyecegim)|kapat|veriyorum)/.test(s)) return { tur: 'koz', islem: 'ode', kisi: who };
  if (!who) return null;
  if (/\bborcunu\b.*\b(sil|bagisla|unut)/.test(s)) return { tur: 'koz', islem: 'bagisla', kisi: who };
  if (/\bborcunu\b.*\b(iste|hatirlat|sikistir)/.test(s)) return { tur: 'koz', islem: 'sikistir', kisi: who };
  const m = s.match(/(\d+)\s*(bakir|gumus|altin)\w*\s+(agir |yuksek )?\w*\s*borc ver(iyorum|irim|eyim|ecegim)/);
  if (m) return { tur: 'koz', islem: 'borcver', kisi: who, adet: Number(m[1]) * { bakir: 1, gumus: 10, altin: 100 }[m[2]]!, agir: /\b(agir|yuksek|faiz)/.test(s) };
  return null;
}

// ---------------------------------------------------------------------------
// Vadeler ve karşılıklar: günde bir kez

export function stepPlayerLeverage(ctx: PlightCtx): string[] {
  const { economy, character: c, k, minutes: now } = ctx;
  const day = Math.floor(now / DAY);
  if (economy.leverageDay === day) return [];
  economy.leverageDay = day;
  const notes: string[] = [];
  const name = (id: string) => (k.met.has(id) ? getNpcProfile(id)?.name : null) ?? 'borçlandığın kişi';
  for (const l of [...leveragesOf(economy)]) {
    const other = l.on === PLAYER ? l.holder : l.holder === PLAYER ? l.on : null;
    if (!other || l.due > now) continue;
    const n = economy.npcs?.[other];
    const p = getNpcProfile(other);
    if (!n || !p || economy.npcFlags?.[other]?.inactive) {
      dropLeverage(economy, l);
      continue;
    }
    if (l.holder === PLAYER) {
      // Parası varsa kendisi getirir; oyuncu orada değilse borç bekler
      if (n.wealth >= 25 && k.currentSettlement === l.sid) {
        c.money += l.amount;
        n.wealth = clamp(n.wealth - l.amount / 10, 0, 100);
        n.trust = clamp(n.trust + (l.harsh ? 0 : 4), -100, 100);
        dropLeverage(economy, l);
        notes.push(`BORÇ (motor): ${p.name} seni bulup borcunu ödedi: ${formatMoney(l.amount)}.`);
      }
      continue;
    }
    l.late = (l.late ?? 0) + 1;
    const h = traitsOf({ id: p.id, words: p.traits, leaning: p.disposition });
    if (l.late === 1 && !l.harsh && h.merhamet >= 5) {
      l.due = now + 7 * DAY;
      notes.push(`BORÇ (motor): ${name(other)} ile konuştuğun günü geçirdin. Bir hafta daha bekleyecek.`);
      continue;
    }
    n.trust = clamp(n.trust - 15, -100, 100);
    rememberNpc(n, now, `${c.name} verdiği sözü tutmadı, borcunu ödemedi.`, 3, true);
    const rep = shiftReputation(economy, l.sid, -4);
    if (l.late >= 3) {
      dropLeverage(economy, l);
      const b = addBounty(c, l.sid, l.kind === 'borc' ? l.amount : 40, 'ödenmeyen borç', now);
      if (k.currentSettlement === l.sid) notes.push(b);
      continue;
    }
    if (l.harsh) l.amount = Math.ceil(l.amount * 1.25);
    l.due = now + 5 * DAY;
    notes.push(`BORÇ (motor): Söz verdiğin gün geçti${l.harsh ? ' ve borcun büyüdü' : ''}: ${l.kind === 'borc' ? formatMoney(l.amount) : `${l.amount} saat iş`}. ${getSettlementName(l.sid)} içinde adın sözünü tutmayana çıkıyor. ${rep ?? ''}`.trim());
  }
  // Sıkıştırılan kişi fırsatını bulunca karşılık verir
  for (const g of [...(economy.grudges ?? [])]) {
    const p = getNpcProfile(g.id);
    const bold = p ? traitsOf({ id: p.id, words: p.traits, leaning: p.disposition }).cesaret : 0;
    if (p && now - g.at < 90 * DAY && rollDie(100) > (bold >= 6 ? 8 : 3)) continue;
    economy.grudges = economy.grudges!.filter((x) => x !== g);
    if (!p || now - g.at >= 90 * DAY) continue;
    const here = k.currentSettlement === g.sid;
    if (bold >= 6) {
      const b = addBounty(c, g.sid, 40, `${p.name} kişisini sıkıştırıp parasını almak`, now);
      if (here) notes.push(`KARŞILIK (motor): ${p.name} yaptığını yönetime anlattı. ${b}`);
    } else {
      const rep = shiftReputation(economy, g.sid, -4);
      if (here) notes.push(`KARŞILIK (motor): ${p.name} ona nasıl davrandığını herkese anlatmış. ${rep ?? ''}`.trim());
    }
  }
  return notes;
}

/** Anlatıcı özeti: oyuncunun borçları ve ona borçlu olanlar */
export function describeLeverage(economy: WorldEconomyState, k: PlayerKnowledge, now: number): string[] {
  const rows = leveragesOf(economy).filter((l) => l.on === PLAYER || l.holder === PLAYER);
  if (!rows.length) return [];
  const who = (id: string) => (k.met.has(id) ? getNpcProfile(id)?.name : getNpcProfile(id) && `[${id}]`) ?? id;
  const left = (l: Leverage) => (l.due > now ? `${Math.ceil((l.due - now) / DAY)} gün kaldı` : 'günü geçti');
  return [
    'BORÇLAR VE KOZLAR ("koz" islem "ode" | "borcver" | "sikistir" | "bagisla"; karşılık yalnızca para, iş ya da bilgi olur):',
    ...rows.map((l) =>
      l.on === PLAYER
        ? `- ${who(l.holder)} (${getSettlementName(l.sid)}) alacaklı: ${l.kind === 'is' ? `orada ${l.amount} saat ücretsiz iş ("calis")` : formatMoney(l.amount)}, ${left(l)}.`
        : `- ${who(l.on)} (${getSettlementName(l.sid)}) sana borçlu: ${formatMoney(l.amount)}, ${left(l)}${l.harsh ? ', şartı ağır' : ''}.`
    ),
  ];
}

export { boundByNeed, residentKey };
