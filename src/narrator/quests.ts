import { pushWorldEvent, type WorldEconomyState } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import { failQuestByPlayer, getNpcProfile, questRewardCopper, resolveQuestByPlayer, type NpcQuest, type QuestKind } from '../npcLife';
import type { PlayerKnowledge } from '../playerKnowledge';
import { addRumor } from '../rumorNetwork';
import { effectiveTrust, getSettlementName } from '../settlementPolitics';
import { advanceChainByPlayer } from '../storyChains';
import { serviceBlock } from '../strangers';
import { gainXp, type AbilityId, type PlayerCharacter, ABILITY_LABEL } from './character';
import { foldText, formatMoney } from './items';
import { actorLabel, shiftReputation } from './playerWorld';
import { getPlace, partyList, peopleHere } from './town';
import { WALLED_CITIES } from '../worldData';
import { isAway } from '../npcPresence';
import { KM_PER_PX } from '../mapGrid';
import { nearestOutside, routeKm, walkDays } from './travel';
import { directionLabel } from './worldBrief';
import { openDeal, type Deal } from './dealings';
import { settlePlight, type PlightChoice } from './plight';
import { countDeed, factionOf, shiftFaction, skillCheck, SKILLS, type SkillId } from './skills';

/**
 * Oyuncunun kişilerden aldığı işler (iş teklifleri).
 *
 * Akış: kişi derdini açar (DURUM'da "derdi") → oyuncu işi üstlenir ("gorev" kabul) →
 * işin türüne uygun yerde emek verir ("gorev" ugras: motor zar atar, iş ilerler; bazı işler
 * yerleşim dışında ya da başka bir yerleşimde yapılır) → yeterince ilerleyince kişiye döner
 * ("gorev" teslim): ödül, güven, ün, söylenti; kişinin derdi çözülür, zincir işiyse hikâye ilerler.
 * Yüz yüze verilen ve birden çok emek isteyen iş önce konuşulur (dealings.ts): neden gerektiği, şartlar, anlaşma;
 * teslimde de önce nasıl gittiği sorulur. Panodaki ve tek seferlik işler doğrudan alınır ve verilir.
 * Süresi dolarsa ya da bırakılırsa kişi kırılır ve ün düşer.
 */

const DAY = 24 * 60;
const MAX_TAKEN = 3;

interface KindRule {
  ability: AbilityId;
  /** Bu işte gelişen beceri */
  skill?: SkillId;
  dc: number;
  need: number;
  /** Nerede emek verilir */
  where: 'her yer' | 'dışarıda' | 'başka yerleşimde' | 'burada';
  verb: string;
}

const RULES: Record<QuestKind, KindRule> = {
  getir: { ability: 'zeka', skill: 'otlar', dc: 12, need: 2, where: 'dışarıda', verb: 'aradın, topladın' },
  bul: { ability: 'sezgi', skill: 'iz', dc: 13, need: 2, where: 'her yer', verb: 'iz sürdün, soruşturdun' },
  araştır: { ability: 'zeka', skill: 'sokak', dc: 13, need: 3, where: 'her yer', verb: 'araştırdın' },
  koru: { ability: 'guc', skill: 'kalkan', dc: 12, need: 2, where: 'burada', verb: 'nöbet tuttun' },
  ulak: { ability: 'dayaniklilik', skill: 'yon', dc: 8, need: 1, where: 'başka yerleşimde', verb: 'mesajı ulaştırdın' },
  ikna: { ability: 'karizma', skill: 'ikna', dc: 14, need: 2, where: 'burada', verb: 'dil döktün' },
  arabulucu: { ability: 'karizma', skill: 'gorgu', dc: 13, need: 2, where: 'burada', verb: 'iki tarafı dinledin, ara buldun' },
  tahsil: { ability: 'karizma', skill: 'gozdagi', dc: 14, need: 1, where: 'burada', verb: 'borçluyu sıkıştırdın' },
  aile: { ability: 'sezgi', dc: 12, need: 2, where: 'her yer', verb: 'aileyle ilgilendin' },
  av: { ability: 'ceviklik', skill: 'avcilik', dc: 13, need: 2, where: 'dışarıda', verb: 'av peşinde dolaştın' },
  karanlık: { ability: 'ceviklik', skill: 'gizlilik', dc: 15, need: 2, where: 'burada', verb: 'gizlice işini gördün' },
};

/** Emeğin aşamaları (need kadar): her birinin nedeni bellidir, sıradaki öncekinin üstüne kurulur */
const STAGES: Record<QuestKind, string[]> = {
  getir: ['istenenin nerede bulunduğunu öğrenmek', 'bulduğun yerden sağlamını seçip toplamak'],
  bul: ['son görüldüğü yeri ve oradan çıkan izi bulmak', 'izi sonuna kadar sürmek'],
  araştır: ['olanı görenleri dinlemek', 'anlatılanlardaki çelişkiyi yakalamak', 'gerçeği kendi gözünle doğrulamak'],
  koru: ['zayıf noktayı bulup oraya yerleşmek', 'nöbeti sonuna kadar tutmak'],
  ulak: ['emaneti sahibine ulaştırmak'],
  ikna: ['asıl çekincesini öğrenmek', 'o çekinceye göre konuşup razı etmek'],
  arabulucu: ['iki tarafı ayrı ayrı dinlemek', 'ikisinin de kabul edeceği yolu buldurmak'],
  tahsil: ['borçluyu bulup ödetmek'],
  aile: ['sorunun aslını anlamak', 'aileyle birlikte çaresine bakmak'],
  av: ['avın izini ve geçtiği yeri bulmak', 'yaklaşıp avlamak'],
  karanlık: ['yeri ve gelen gideni gözlemek', 'görünmeden işi bitirmek'],
};
const stageOf = (q: NpcQuest, i = q.progress ?? 0) => STAGES[q.kind][Math.min(i, STAGES[q.kind].length - 1)];

/** İş nasıl yapıldı: temiz · olağan · zar zor */
function qualityOf(q: NpcQuest, now: number): 'temiz' | 'olagan' | 'zorla' {
  const total = q.expiresAt - (q.takenAt ?? now);
  const late = total > 0 && q.expiresAt - now < total * 0.15;
  if ((q.slips ?? 0) >= 3 || (late && (q.slips ?? 0) > 0)) return 'zorla';
  return !late && (q.shone || !(q.slips ?? 0)) ? 'temiz' : 'olagan';
}

/** Ulak işinin teslim yeri metinden çıkarılır: başka bir yerleşimin adı geçiyorsa orası */
function ulakDest(q: NpcQuest): string {
  const t = foldText(`${q.title} ${q.text}`);
  for (const c of WALLED_CITIES) {
    if (c.id === q.settlementId || c.id === 'goblin-ini') continue;
    if (t.includes(foldText(c.name))) return c.id;
  }
  if (/orman|kutug|agacin|tepede|derede|yaban/.test(t)) return 'disari';
  return 'burada';
}

/** İşin kuralı (ulak işinde teslim yerine göre) */
function ruleFor(q: NpcQuest): KindRule {
  const r = RULES[q.kind];
  if (q.kind !== 'ulak') return r;
  const d = q.dest ?? ulakDest(q);
  return { ...r, where: d === 'disari' ? 'dışarıda' : d === 'burada' ? 'burada' : 'başka yerleşimde' };
}

function playerQuests(economy: WorldEconomyState): NpcQuest[] {
  return (economy.npcQuests ?? []).filter((q) => q.status === 'oyuncuda');
}

function find(list: NpcQuest[], want: string | number | undefined): NpcQuest | undefined {
  if (want === undefined || want === '') return list.length === 1 ? list[0] : undefined;
  const n = Number(String(want).replace(/[^0-9]/g, ''));
  if (Number.isFinite(n) && n > 0) {
    const q = list.find((x) => x.id === n);
    if (q) return q;
  }
  const f = foldText(String(want));
  return (
    list.find((q) => foldText(q.title).includes(f) || f.includes(foldText(q.title))) ??
    list.find((q) => q.giverId === want || foldText(q.giverName).includes(f)) ??
    (list.length === 1 ? list[0] : undefined)
  );
}

function giverHere(k: PlayerKnowledge, economy: WorldEconomyState, q: NpcQuest): boolean {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || !lm || sid !== q.settlementId) return false;
  return peopleHere(economy, sid, lm).some((p) => p.id === q.giverId);
}

/** İşi veren yerleşimde değil (yolculukta ya da başka bir işte) */
function giverAway(economy: WorldEconomyState, q: NpcQuest): boolean {
  const t = economy.npcTravel?.[q.giverId];
  return isAway(economy, q.giverId) || (!!t && t.to !== q.settlementId);
}

/** Panodaki ilanlar handa ya da pazarda okunur */
function atBoard(k: PlayerKnowledge, q: NpcQuest): boolean {
  const lm = getPlace(k);
  return q.where === 'pano' && k.currentSettlement === q.settlementId && (lm === 'tavern' || lm === 'market');
}

export interface QuestResult {
  minutes: number;
  text: string;
  diceLogs: { text: string; success: boolean }[];
}

export type QuestOp = 'kabul' | 'ugras' | 'teslim' | 'birak';

export function resolveQuestAction(
  op: QuestOp,
  want: string | undefined,
  k: PlayerKnowledge,
  economy: WorldEconomyState,
  c: PlayerCharacter,
  now: number,
  minutes: number | null,
  rand: () => number,
  /** Konuşma bitti: iş kabul ya da teslim edilir */
  settled = false
): QuestResult & { encounter?: boolean } {
  const logs: QuestResult['diceLogs'] = [];
  const mine = playerQuests(economy);

  if (op === 'kabul') {
    const sid = k.currentSettlement;
    if (!sid) return { minutes: 0, text: 'GÖREV (motor): Burada iş veren kimse yok.', diceLogs: logs };
    if (mine.length >= MAX_TAKEN) return { minutes: 0, text: `GÖREV (motor): Zaten ${mine.length} iş üstlenmişsin; önce birini bitir ya da bırak.`, diceLogs: logs };
    const block = serviceBlock(economy, sid, 'pano', partyList());
    if (block) return { minutes: 0, text: block, diceLogs: logs };
    const offered = (economy.npcQuests ?? []).filter((q) => q.status === 'açık' && q.settlementId === sid && (giverHere(k, economy, q) || atBoard(k, q)));
    const q = find(offered, want);
    if (!q) {
      return {
        minutes: 0,
        text: offered.length
          ? `GÖREV (motor): "${want ?? ''}" anlaşılamadı. Burada üstlenilebilecek işler: ${offered.map((x) => `[${x.id}] ${x.title}`).join('; ')}.`
          : 'GÖREV (motor): Burada sana iş teklif eden kimse yok (iş veren kişinin yanında ya da ilan panosunun önünde olmalısın).',
        diceLogs: logs,
      };
    }
    if (effectiveTrust(economy, q.giverId, sid) < q.minTrust) {
      return { minutes: 1, text: `GÖREV (motor): ${q.giverName} bu işi sana henüz emanet etmiyor; seni yeterince tanımıyor.`, diceLogs: logs };
    }
    if (q.kind === 'ulak') q.dest = ulakDest(q);
    const rule = ruleFor(q);
    if (!settled && rule.need > 1 && q.where !== 'pano' && giverHere(k, economy, q)) {
      openDeal(c, k, { kind: 'is', who: q.giverId, name: q.giverName, questId: q.id, need: `${q.title}: ${q.text}`.replace(/\.$/, ''), terms: termsOf(q, k, economy, now), haggled: q.rewardGold <= 0 }, now);
      return { minutes: 2, text: `GÖREV (motor): ${q.giverName} "${q.title}" işini konuşmak istiyor. Henüz anlaşmadınız.`, diceLogs: logs };
    }
    q.status = 'oyuncuda';
    q.takenAt = now;
    q.progress = 0;
    q.need = rule.need;
    // Oyuncuya en az 7 gün tanınır (5 gün çoğu işi süresi dolarak bitiriyordu); başka yerleşime gidilecekse yol süresi kadar daha
    let minDays = q.dest === 'disari' ? 9 : 7;
    if (q.dest && q.dest !== 'disari' && q.dest !== 'burada') minDays = Math.max(7, Math.ceil(walkDays(routeKm(q.settlementId, q.dest)) * 1.5) + 3);
    q.expiresAt = Math.max(q.expiresAt, now + minDays * DAY);
    const n = economy.npcs?.[q.giverId];
    if (n) n.trust = Math.min(100, n.trust + 2);
    return {
      minutes: 5,
      text: `GÖREV (motor): "${q.title}" işini üstlendin (${q.giverName}). Ödül: ${rewardText(q)}${q.rewardNote ? `, ${q.rewardNote}` : ''}. ${whereHint(q, rule, k, economy)} Süre: ${Math.ceil((q.expiresAt - now) / DAY)} gün.`,
      diceLogs: logs,
    };
  }

  const q = find(mine, want);
  if (!q) {
    return {
      minutes: 0,
      text: mine.length ? `GÖREV (motor): Hangi iş? Üstlendiklerin: ${mine.map((x) => `[${x.id}] ${x.title}`).join('; ')}.` : 'GÖREV (motor): Üstlendiğin bir iş yok.',
      diceLogs: logs,
    };
  }
  const rule = ruleFor(q);
  const label = actorLabel(c, economy, q.settlementId);

  if (op === 'birak') {
    failQuestByPlayer(economy, q, now, label, true);
    const n = economy.npcs?.[q.giverId];
    if (n) n.trust = Math.max(-100, n.trust - 8);
    const rn = shiftReputation(economy, q.settlementId, -2);
    return { minutes: 2, text: `GÖREV (motor): "${q.title}" işini bıraktın. ${q.giverName} hayal kırıklığına uğrayacak.${rn ? ` ${rn}` : ''}`, diceLogs: logs };
  }

  if (op === 'ugras') {
    if ((q.progress ?? 0) >= (q.need ?? rule.need)) {
      return { minutes: 0, text: `GÖREV (motor): "${q.title}" için yapılacak iş bitti; ${q.giverName} kişisine dönüp haber vermelisin ("gorev" teslim).`, diceLogs: logs };
    }
    const sid = k.currentSettlement;
    const okPlace =
      rule.where === 'her yer' ||
      (rule.where === 'dışarıda' && !sid) ||
      (rule.where === 'burada' && sid === q.settlementId) ||
      (rule.where === 'başka yerleşimde' && !!sid && sid !== q.settlementId && (!q.dest || q.dest === sid));
    if (!okPlace) return { minutes: 0, text: `GÖREV (motor): Bu iş burada yapılmaz. ${whereHint(q, rule, k, economy)}`, diceLogs: logs };
    // Ulak: mektup yerine ulaşınca iş biter (geri dönmek gerekmez)
    if (q.kind === 'ulak') {
      q.progress = q.need ?? 1;
      const done = completeQuest(q, k, economy, c, now, rand, label);
      const where = q.dest && q.dest !== 'burada' && q.dest !== 'disari' ? getSettlementName(q.dest as never) : null;
      return {
        minutes: 30,
        text: `GÖREV (motor): "${q.title}" için emanet edileni ${where ? `${where} içinde ` : ''}sahibine ulaştırdın; iş bitti. ${done}`,
        diceLogs: logs,
      };
    }
    const m = Math.max(60, Math.min(8 * 60, minutes ?? 120));
    const dc = rule.dc + (q.dark ? 1 : 0);
    const chk = skillCheck(c, rule.skill ?? null, rule.ability, dc, now, { label: q.title, words: ['ilerledi', 'olmadı'] });
    const ok = chk.ok;
    logs.push(chk.log);
    c.needs.yorgunluk = Math.min(100, c.needs.yorgunluk + (m / 60) * 5);
    const stage = stageOf(q);
    if (ok) q.progress = (q.progress ?? 0) + (chk.natural === 'kritik' ? 2 : 1);
    else q.slips = (q.slips ?? 0) + 1;
    if (chk.natural === 'kritik') q.shone = true;
    const done = (q.progress ?? 0) >= (q.need ?? rule.need);
    // Av ve dışarıdaki işler tehlikeli olabilir: motor bir karşılaşma çıkarabilir
    const danger = (q.kind === 'av' || q.kind === 'getir') && !sid && rand() < 0.3;
    return {
      minutes: m,
      encounter: danger,
      text: `GÖREV (motor): "${q.title}" için ${Math.round(m / 60)} saat ${rule.verb}. Yapmaya çalıştığın: ${stage}. ${
        ok
          ? done
            ? `Oldu; iş tamam. ${q.giverName} kişisine dönüp haber ver ("gorev" teslim).`
            : `Oldu (${q.progress}/${q.need}). Bu sayede sıradaki belli: ${stageOf(q)}. Onu henüz yapmadın.`
          : `Olmadı; bunu başarmadan sonrasına geçilemez.${(q.slips ?? 0) >= 2 ? ` İş uzadıkça ${q.giverName} huzursuzlanacak.` : ''}`
      }${chk.notes.length ? ` ${chk.notes.join(' ')}` : ''}`,
      diceLogs: logs,
    };
  }

  // teslim
  if (q.kind === 'ulak' && (q.progress ?? 0) < (q.need ?? rule.need)) {
    // Ulakta "teslim" emanetin yerine bırakılmasıdır
    return resolveQuestAction('ugras', String(q.id), k, economy, c, now, minutes, rand);
  }
  if ((q.progress ?? 0) < (q.need ?? rule.need)) {
    return { minutes: 1, text: `GÖREV (motor): "${q.title}" henüz bitmedi (${q.progress ?? 0}/${q.need ?? rule.need}). ${whereHint(q, rule, k, economy)}`, diceLogs: logs };
  }
  // İşi veren yolculuktaysa (kervanbaşı gibi) işin verildiği yerde ailesine ya da yardımcısına teslim edilir
  // İşi veren öldüyse ya da kalıcı olarak gittiyse (görevden alındı, kayıp) yakınları teslim alır
  const gone = !!economy.npcFlags?.[q.giverId]?.inactive;
  const proxy = !giverHere(k, economy, q) && (giverAway(economy, q) || gone) && k.currentSettlement === q.settlementId && getPlace(k) === q.landmarkId;
  if (!giverHere(k, economy, q) && !proxy) {
    return {
      minutes: 0,
      text: gone
        ? `GÖREV (motor): ${q.giverName} artık yok (${economy.npcFlags?.[q.giverId]?.text ?? 'gitti'}); işi, verildiği yerde yakınlarına teslim edebilirsin (${getSettlementName(q.settlementId)}).`
        : `GÖREV (motor): Teslim için ${q.giverName} kişisinin yanında olmalısın (${getSettlementName(q.settlementId)}).`,
      diceLogs: logs,
    };
  }
  if (!settled && !proxy && (q.need ?? rule.need) > 1 && q.where !== 'pano') {
    openDeal(c, k, { kind: 'teslim', who: q.giverId, name: q.giverName, questId: q.id }, now);
    return { minutes: 2, text: `GÖREV (motor): ${q.giverName} kişisine "${q.title}" işinin bittiğini söyledin. Karşılığı henüz verilmedi.`, diceLogs: logs };
  }
  return {
    minutes: 10,
    text: `GÖREV (motor): "${q.title}" işini ${proxy ? (gone ? `${q.giverName} artık burada olmadığı için yakınlarına` : `${q.giverName} yolda olduğu için yardımcısına`) : `${q.giverName} kişisine`} teslim ettin. ${completeQuest(q, k, economy, c, now, rand, label)}`.trim(),
    diceLogs: logs,
  };
}

/** İşi kapat: ödül, güven, ün, söylenti, zincir, deneyim. Dönen metin anlatıcıya gider. */
function completeQuest(q: NpcQuest, _k: PlayerKnowledge, economy: WorldEconomyState, c: PlayerCharacter, now: number, rand: () => number, label: string): string {
  // İşin nasıl yapıldığı karşılığını etkiler; anlaşılan ücret her durumda ödenir
  const quality = qualityOf(q, now);
  const base = questRewardCopper(q);
  const tip = quality === 'temiz' && (q.need ?? 1) > 1 ? Math.round(base * 0.15) : 0;
  const reward = base + tip;
  c.money += reward;
  const note = resolveQuestByPlayer(economy, q, now, rand, label);
  const n = economy.npcs?.[q.giverId];
  if (n) n.trust = Math.min(100, n.trust + (quality === 'temiz' ? 18 : quality === 'zorla' ? 8 : 15));
  const notes: string[] = [];
  const rn = shiftReputation(economy, q.settlementId, q.dark ? 1 : 4);
  if (rn) notes.push(rn);
  if (!q.dark) {
    addRumor(economy, {
      topic: 'stranger_quest',
      origin: q.settlementId,
      at: now,
      subjectId: `oyuncu:is:${q.id}`,
      place: getSettlementName(q.settlementId),
      actor: label,
      what: `${getNpcProfile(q.giverId)?.short ?? q.giverName} için "${q.title.toLocaleLowerCase('tr')}" işini görmüş`,
      lifeDays: 15,
      rep: 4,
    });
  }
  const chain = q.concernKey.startsWith('zincir:')
    ? advanceChainByPlayer(economy, q.concernKey, now, getGameCalendar(now), {
        rand,
        push: (kind, title, detail, sid) => pushWorldEvent(economy, kind, now, title, detail, sid),
      })
    : null;
  notes.push(...gainXp(c, 30 + Math.round(q.rewardGold / 4), 'iş bitirmek'));
  // Fraksiyon: işi verenin mesleği ve yeri
  const fac = factionOf(peopleHereOcc(economy, q) ?? '', q.settlementId, q.dark);
  if (fac) {
    const fn = shiftFaction(c, fac, q.dark ? 4 : 3);
    if (fn) notes.push(fn);
  }
  const title = countDeed(c, 'is');
  if (title) notes.push(`UNVAN: Halk sana artık "${title.label}" diyor.`);
  return `${reward > 0 ? `Ücretin ödendi: ${formatMoney(reward)}${tip ? ` (işi temiz yaptığın için ${formatMoney(tip)} fazladan)` : ''}` : 'Para almadın'}${q.rewardNote ? `; ayrıca ${q.rewardNote}` : ''}.${quality === 'zorla' ? ` İş uzadığı ve aksadığı için ${q.giverName} tam memnun değil.` : ''} ${note}${chain ? ` Bunun ardından: ${chain}` : ''} ${notes.join(' ')}`.trim();
}

/** Şartlar, kişinin söyleyeceği hâliyle */
function termsOf(q: NpcQuest, k: PlayerKnowledge, economy: WorldEconomyState, now: number): string {
  const days = Math.max(7, Math.ceil((q.expiresAt - now) / DAY));
  return `${plainWhere(q, ruleFor(q), k, economy)}; en çok ${days} gün içinde; karşılığı ${rewardText(q)}${q.rewardNote ? ` ve ${q.rewardNote}` : ''}`;
}
const plainWhere = (q: NpcQuest, r: KindRule, k?: PlayerKnowledge, economy?: WorldEconomyState) => whereHint(q, r, k, economy).replace('uygun bir yerde', 'iz ya da bilgi nerede bulunursa orada').replace(/ \("(gorev|yolculuk)".*$/, '').replace(/\.$/, '');

/** Konuşmada söylenenin motordaki karşılığı (dealings.ts) */
export function dealHooks(k: PlayerKnowledge, economy: WorldEconomyState, c: PlayerCharacter, now: number, dice: { text: string; success: boolean }[], stingy: number) {
  const quest = (d: Deal) => (economy.npcQuests ?? []).find((q) => q.id === d.questId);
  const run = (op: QuestOp, d: Deal) => {
    const r = resolveQuestAction(op, String(d.questId), k, economy, c, now, null, Math.random, true);
    dice.push(...r.diceLogs);
    return r.text.replace(/^GÖREV \(motor\): /, '');
  };
  return {
    accept: (d: Deal) => `ANLAŞMA (motor; şimdi bunu anlat): ${run('kabul', d)} Kişi elini sıkar ya da başıyla onaylar, işe önce ${quest(d) ? stageOf(quest(d)!, 0) : 'nereden başlanacağını sormak'} ile başlanacağını tek cümleyle söyler.`,
    haggle: (d: Deal) => {
      const q = quest(d);
      if (!q) return d.terms ?? '';
      const chk = skillCheck(c, 'pazarlik', 'karizma', 12 + Math.round((stingy - 5) / 2), now, { label: 'Ücret pazarlığı', words: ['razı oldu', 'olmadı'] });
      dice.push(chk.log);
      if (chk.ok) {
        q.rewardGold = Math.max(q.rewardGold + 1, Math.round(q.rewardGold * 1.2));
        return `biraz düşünüp ücreti artırmaya razı oldu; yeni karşılığı ${rewardText(q)}, son sözü bu`;
      }
      const n = economy.npcs?.[q.giverId];
      if (n) n.trust = Math.max(-100, n.trust - 1);
      return `daha fazlasını veremez; karşılığı ${rewardText(q)} olarak kalır, nedenini kısaca söyler`;
    },
    plight: (d: Deal, choice: PlightChoice) => settlePlight({ k, economy, character: c, minutes: now }, d, choice, dice),
    deliver: (d: Deal) => `TESLİM (motor; şimdi bunu anlat): ${run('teslim', d)} Tepkisi işin nasıl yapıldığına göredir.`,
  };
}

function whereHint(q: NpcQuest, r: KindRule, k?: PlayerKnowledge, economy?: WorldEconomyState): string {
  if (q.kind === 'ulak') {
    if (q.dest && q.dest !== 'burada' && q.dest !== 'disari') {
      const km = routeKm(q.settlementId, q.dest);
      return `Emaneti ${getSettlementName(q.dest as never)} yerleşimine götür (yol ~${Math.round(km)} km, yürüyerek ~${Math.max(1, Math.ceil(walkDays(km)))} gün; "yolculuk" ile gidebilirsin). Oraya varınca "gorev" teslim: iş orada biter, geri dönmen gerekmez.`;
    }
    if (q.dest === 'disari') return `Emaneti yerleşimin dışında söylenen yere bırak${outsideHint(q, k)}; orada "gorev" teslim.`;
    return `Emaneti ${getSettlementName(q.settlementId)} içinde sahibine ulaştır ("gorev" teslim).`;
  }
  const where =
    r.where === 'dışarıda'
      ? `yerleşimin dışında, arazide${outsideHint(q, k)}${q.kind === 'av' && k && economy ? huntHint(k, economy) : ''}`
      : r.where === 'başka yerleşimde'
        ? `başka bir yerleşime gidip (${getSettlementName(q.settlementId)} dışında)`
        : r.where === 'burada'
          ? `${getSettlementName(q.settlementId)} içinde`
          : 'uygun bir yerde';
  return `Bu iş için ${where} emek vermelisin ("gorev" ugras, birkaç saat; ${r.skill ? SKILLS[r.skill].label : ABILITY_LABEL[r.ability]} zarı).`;
}

/** Yerleşimin içindeysen sınıra yön ve mesafe */
function outsideHint(q: NpcQuest, k?: PlayerKnowledge): string {
  if (!k?.currentSettlement) return k ? ' (şu an dışarıdasın, burada yapılabilir)' : '';
  const o = nearestOutside(k.currentSettlement, k.x, k.y);
  if (!o) return '';
  return ` (yerleşimin sınırı en yakın ${o.dir} yönünde, ~${o.km.toFixed(1).replace('.', ',')} km; "yolculuk" yer "yerleşimin dışı" ile çıkabilirsin)`;
}

/** Av işi: en yakın av sürüsü */
function huntHint(k: PlayerKnowledge, economy: WorldEconomyState): string {
  const g = economy.wildlifeGroups
    .filter((w) => w.category !== 'predator' && w.count > 0)
    .map((w) => ({ w, d: Math.hypot(w.x - k.x, w.y - k.y) * KM_PER_PX }))
    .filter((x) => x.d < 20)
    .sort((a, b) => a.d - b.d)[0];
  return g ? `; avcıların bildiği en yakın sürü: ${g.w.name}, ${directionLabel(g.w.x - k.x, g.w.y - k.y)} yönünde ~${Math.round(g.d)} km` : '';
}

/** Süresi dolan üstlenilmiş işler */
export function stepPlayerQuests(economy: WorldEconomyState, c: PlayerCharacter, now: number): string[] {
  const notes: string[] = [];
  for (const q of playerQuests(economy)) {
    if (q.expiresAt > now) continue;
    failQuestByPlayer(economy, q, now, actorLabel(c, economy, q.settlementId), false);
    const n = economy.npcs?.[q.giverId];
    if (n) n.trust = Math.max(-100, n.trust - 10);
    const rn = shiftReputation(economy, q.settlementId, -3);
    notes.push(`GÖREV: "${q.title}" işinin süresi doldu; ${q.giverName} artık senden umudu kesti.${rn ? ` ${rn}` : ''}`);
  }
  return notes;
}

/** Anlatıcı özetine: üstlenilen işler */
export function describePlayerQuests(economy: WorldEconomyState, now: number, k?: PlayerKnowledge): string[] {
  const mine = playerQuests(economy);
  if (!mine.length) return [];
  const lines = ['ÜSTLENDİĞİN İŞLER ("gorev" eylemi: ugras ile emek ver, teslim ile kişiye dön, birak ile vazgeç):'];
  for (const q of mine) {
    const r = ruleFor(q);
    const done = (q.progress ?? 0) >= (q.need ?? r.need);
    const where = done ? '' : ` · ${whereHint(q, r, k, economy).replace(/ \("gorev" ugras.*$/, '')}`;
    lines.push(
      `- [${q.id}] ${q.title} (${q.giverName}${economy.npcFlags?.[q.giverId]?.inactive ? ` · ARTIK YOK: ${economy.npcFlags[q.giverId].text}; yakınları teslim alır` : ''}, ${getSettlementName(q.settlementId)}) · ${done ? 'İŞ BİTTİ, teslim edilecek' : `ilerleme ${q.progress ?? 0}/${q.need ?? r.need}, sıradaki: ${stageOf(q)}`}${where} · kalan ${Math.max(0, Math.ceil((q.expiresAt - now) / DAY))} gün · ödül ${rewardText(q)}.`
    );
  }
  return lines;
}

/** Handa/pazarda panodaki ilanlar (yüz yüze olmayan işler) */
export function describeBoard(k: PlayerKnowledge, economy: WorldEconomyState): string[] {
  const sid = k.currentSettlement;
  const lm = getPlace(k);
  if (!sid || (lm !== 'tavern' && lm !== 'market')) return [];
  const board = (economy.npcQuests ?? []).filter((q) => q.status === 'açık' && q.where === 'pano' && q.settlementId === sid);
  if (!board.length) return [];
  return [
    'İLAN PANOSU (üstlenmek için "gorev" kabul, kimlik alanına numarası):',
    ...board.map((q) => `- [${q.id}] ${q.title}: ${q.text} (ilanı veren ${q.giverName}, ödül ${rewardText(q)})`),
  ];
}

/** "2 altın 5 gümüş" ya da "para yok" */
export function rewardText(q: NpcQuest): string {
  const c = questRewardCopper(q);
  return c > 0 ? formatMoney(c) : 'para yok';
}

/** İşi verenin mesleği (yerleşim sakinlerinden) */
function peopleHereOcc(economy: WorldEconomyState, q: NpcQuest): string | null {
  for (const lm of [q.landmarkId]) {
    const p = peopleHere(economy, q.settlementId, lm).find((x) => x.id === q.giverId);
    if (p) return p.occupation;
  }
  return null;
}
