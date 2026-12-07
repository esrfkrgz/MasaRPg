import { pushWorldEvent, type WorldEconomyState } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import { failQuestByPlayer, getNpcProfile, resolveQuestByPlayer, type NpcQuest, type QuestKind } from '../npcLife';
import type { PlayerKnowledge } from '../playerKnowledge';
import { addRumor } from '../rumorNetwork';
import { effectiveTrust, getSettlementName } from '../settlementPolitics';
import { advanceChainByPlayer } from '../storyChains';
import { abilityMod, gainXp, noteAbilityUse, rollBonus, type AbilityId, type PlayerCharacter, ABILITY_LABEL } from './character';
import { rollDie } from './dice';
import { foldText } from './items';
import { actorLabel, shiftReputation } from './playerWorld';
import { getPlace, peopleHere } from './town';

/**
 * Oyuncunun kişilerden aldığı işler (iş teklifleri).
 *
 * Akış: kişi derdini açar (DURUM'da "derdi") → oyuncu işi üstlenir ("gorev" kabul) →
 * işin türüne uygun yerde emek verir ("gorev" ugras: motor zar atar, iş ilerler; bazı işler
 * yerleşim dışında ya da başka bir yerleşimde yapılır) → yeterince ilerleyince kişiye döner
 * ("gorev" teslim): ödül, güven, ün, söylenti; kişinin derdi çözülür, zincir işiyse hikâye ilerler.
 * Süresi dolarsa ya da bırakılırsa kişi kırılır ve ün düşer.
 */

const DAY = 24 * 60;
const MAX_TAKEN = 3;

interface KindRule {
  ability: AbilityId;
  dc: number;
  need: number;
  /** Nerede emek verilir */
  where: 'her yer' | 'dışarıda' | 'başka yerleşimde' | 'burada';
  verb: string;
}

const RULES: Record<QuestKind, KindRule> = {
  getir: { ability: 'sezgi', dc: 12, need: 2, where: 'dışarıda', verb: 'aradın, topladın' },
  bul: { ability: 'sezgi', dc: 13, need: 2, where: 'her yer', verb: 'iz sürdün, soruşturdun' },
  araştır: { ability: 'zeka', dc: 13, need: 3, where: 'her yer', verb: 'araştırdın' },
  koru: { ability: 'guc', dc: 12, need: 2, where: 'burada', verb: 'nöbet tuttun' },
  ulak: { ability: 'dayaniklilik', dc: 8, need: 1, where: 'başka yerleşimde', verb: 'mesajı ulaştırdın' },
  ikna: { ability: 'karizma', dc: 14, need: 2, where: 'burada', verb: 'dil döktün' },
  arabulucu: { ability: 'karizma', dc: 13, need: 2, where: 'burada', verb: 'iki tarafı dinledin, ara buldun' },
  tahsil: { ability: 'karizma', dc: 14, need: 1, where: 'burada', verb: 'borçluyu sıkıştırdın' },
  aile: { ability: 'sezgi', dc: 12, need: 2, where: 'her yer', verb: 'aileyle ilgilendin' },
  av: { ability: 'ceviklik', dc: 13, need: 2, where: 'dışarıda', verb: 'av peşinde dolaştın' },
  karanlık: { ability: 'ceviklik', dc: 15, need: 2, where: 'burada', verb: 'gizlice işini gördün' },
};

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
  rand: () => number
): QuestResult & { encounter?: boolean } {
  const logs: QuestResult['diceLogs'] = [];
  const mine = playerQuests(economy);

  if (op === 'kabul') {
    const sid = k.currentSettlement;
    if (!sid) return { minutes: 0, text: 'GÖREV (motor): Burada iş veren kimse yok.', diceLogs: logs };
    if (mine.length >= MAX_TAKEN) return { minutes: 0, text: `GÖREV (motor): Zaten ${mine.length} iş üstlenmişsin; önce birini bitir ya da bırak.`, diceLogs: logs };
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
    const rule = RULES[q.kind];
    q.status = 'oyuncuda';
    q.takenAt = now;
    q.progress = 0;
    q.need = rule.need;
    // Oyuncuya en az 5 gün tanınır
    q.expiresAt = Math.max(q.expiresAt, now + 5 * DAY);
    const n = economy.npcs?.[q.giverId];
    if (n) n.trust = Math.min(100, n.trust + 2);
    return {
      minutes: 5,
      text: `GÖREV (motor): "${q.title}" işini üstlendin (${q.giverName}). Ödül: ${q.rewardGold} altın${q.rewardNote ? `, ${q.rewardNote}` : ''}. ${whereHint(q, rule)} Süre: ${Math.ceil((q.expiresAt - now) / DAY)} gün.`,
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
  const rule = RULES[q.kind];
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
      (rule.where === 'başka yerleşimde' && !!sid && sid !== q.settlementId);
    if (!okPlace) return { minutes: 0, text: `GÖREV (motor): Bu iş burada yapılmaz. ${whereHint(q, rule)}`, diceLogs: logs };
    const m = Math.max(60, Math.min(8 * 60, minutes ?? 120));
    const mod = abilityMod(c.abilities[rule.ability]) + rollBonus(c);
    noteAbilityUse(c, rule.ability);
    const dc = rule.dc + (q.dark ? 1 : 0);
    const r = rollDie(20);
    const ok = r === 20 || (r !== 1 && r + mod >= dc);
    logs.push({ text: `${q.title}: d20 = ${r} ${ABILITY_LABEL[rule.ability]} ${mod >= 0 ? '+' : ''}${mod} → ${r + mod} / ${dc} · ${ok ? 'ilerledi' : 'olmadı'}`, success: ok });
    c.needs.yorgunluk = Math.min(100, c.needs.yorgunluk + (m / 60) * 5);
    if (ok) q.progress = (q.progress ?? 0) + (r === 20 ? 2 : 1);
    const done = (q.progress ?? 0) >= (q.need ?? rule.need);
    // Av ve dışarıdaki işler tehlikeli olabilir: motor bir karşılaşma çıkarabilir
    const danger = (q.kind === 'av' || q.kind === 'getir') && !sid && rand() < 0.3;
    return {
      minutes: m,
      encounter: danger,
      text: `GÖREV (motor): "${q.title}" için ${Math.round(m / 60)} saat ${rule.verb}. ${
        ok ? (done ? `İş tamam; ${q.giverName} kişisine dönüp haber ver ("gorev" teslim).` : `İlerledin (${q.progress}/${q.need}).`) : 'Bu sefer bir sonuç çıkmadı; yeniden denemek gerek.'
      }`,
      diceLogs: logs,
    };
  }

  // teslim
  if ((q.progress ?? 0) < (q.need ?? rule.need)) {
    return { minutes: 1, text: `GÖREV (motor): "${q.title}" henüz bitmedi (${q.progress ?? 0}/${q.need ?? rule.need}). ${whereHint(q, rule)}`, diceLogs: logs };
  }
  if (!giverHere(k, economy, q)) {
    return { minutes: 0, text: `GÖREV (motor): Teslim için ${q.giverName} kişisinin yanında olmalısın (${getSettlementName(q.settlementId)}).`, diceLogs: logs };
  }
  const reward = q.rewardGold * 100;
  c.money += reward;
  const note = resolveQuestByPlayer(economy, q, now, rand, label);
  const n = economy.npcs?.[q.giverId];
  if (n) n.trust = Math.min(100, n.trust + 15);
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
    });
  }
  const chain = q.concernKey.startsWith('zincir:')
    ? advanceChainByPlayer(economy, q.concernKey, now, getGameCalendar(now), {
        rand,
        push: (kind, title, detail, sid) => pushWorldEvent(economy, kind, now, title, detail, sid),
      })
    : null;
  notes.push(...gainXp(c, 60 + q.rewardGold * 3, 'iş bitirmek'));
  return {
    minutes: 10,
    text: `GÖREV (motor): "${q.title}" işini ${q.giverName} kişisine teslim ettin; ${q.rewardGold} altın ödedi${q.rewardNote ? ` ve ${q.rewardNote}` : ''}. ${note}${chain ? ` Bunun ardından: ${chain}` : ''} ${notes.join(' ')}`.trim(),
    diceLogs: logs,
  };
}

function whereHint(q: NpcQuest, r: KindRule): string {
  const where =
    r.where === 'dışarıda'
      ? 'yerleşimin dışında, arazide'
      : r.where === 'başka yerleşimde'
        ? `başka bir yerleşime gidip (${getSettlementName(q.settlementId)} dışında)`
        : r.where === 'burada'
          ? `${getSettlementName(q.settlementId)} içinde`
          : 'uygun bir yerde';
  return `Bu iş için ${where} emek vermelisin ("gorev" ugras, birkaç saat; ${ABILITY_LABEL[r.ability]} zarı).`;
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
export function describePlayerQuests(economy: WorldEconomyState, now: number): string[] {
  const mine = playerQuests(economy);
  if (!mine.length) return [];
  const lines = ['ÜSTLENDİĞİN İŞLER ("gorev" eylemi: ugras ile emek ver, teslim ile kişiye dön, birak ile vazgeç):'];
  for (const q of mine) {
    const r = RULES[q.kind];
    const done = (q.progress ?? 0) >= (q.need ?? r.need);
    lines.push(
      `- [${q.id}] ${q.title} (${q.giverName}, ${getSettlementName(q.settlementId)}): ${q.text} · ${done ? 'İŞ BİTTİ, teslim edilecek' : `ilerleme ${q.progress ?? 0}/${q.need ?? r.need}`} · kalan ${Math.max(0, Math.ceil((q.expiresAt - now) / DAY))} gün · ödül ${q.rewardGold} altın.`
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
    ...board.map((q) => `- [${q.id}] ${q.title}: ${q.text} (ilanı veren ${q.giverName}, ödül ${q.rewardGold} altın)`),
  ];
}
