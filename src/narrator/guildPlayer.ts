import { settlementCenter } from './travel';
import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { PLAYER_RESERVE_DAYS, PLAYER_RESERVED_KINDS, type GuildQuest, type GuildRank } from '../guildSimulation';
import { KM_PER_PX } from '../mapGrid';
import type { PlayerKnowledge } from '../playerKnowledge';
import { addRumor } from '../rumorNetwork';
import { abilityMod, canCarry, carryLimit, gainXp, noteAbilityUse, rollBonus, type PlayerCharacter } from './character';
import { rollDie } from './dice';
import { skillCheck } from './skills';
import { formatMoney } from './items';
import { actorLabel, shiftReputation } from './playerWorld';
import { getPlace } from './town';
import { directionLabel } from './worldBrief';

/**
 * Oyuncu ve Maceracılar Loncası. Loncanın masası Altınova'daki handadır (maceracılar orada
 * toplanır). Oyuncu kaydolur, sınıfına uygun ilanları üstlenir; motor ilanın gerçekten yapılıp
 * yapılmadığını dünyadan denetler (hedefe varmak, kampın dağılması, yırtıcının ölmesi,
 * otların toplanması). Kesilen goblin kulakları her zaman ödüle çevrilir.
 */

const DAY = 24 * 60;
const EAR_COPPER = 20;
const RANK_POWER: Record<GuildRank, number> = { C: 1, B: 2, A: 3 };
const PLAYER_ID = 'oyuncu';
const TAKE_DAYS = 10;
/** Oyuncunun üstlenebileceği ilan türleri (kervan koruma lonca partilerine kalır) */
const PLAYER_KINDS: GuildQuest['kind'][] = ['camp_rumor', 'camp_confirmed', 'forest_herb', 'forest_beast', 'major_defense'];

export type GuildOp = 'kayit' | 'al' | 'teslim' | 'kulak' | 'birak' | 'topla';

export function atGuild(k: PlayerKnowledge): boolean {
  return k.currentSettlement === 'altinova' && getPlace(k) === 'tavern';
}

function pg(economy: WorldEconomyState) {
  return economy.playerGuild;
}

function activeQuest(economy: WorldEconomyState): GuildQuest | undefined {
  const id = pg(economy)?.activeQuestId;
  return id == null ? undefined : economy.guild.quests.find((q) => q.id === id);
}

function available(economy: WorldEconomyState): GuildQuest[] {
  const p = pg(economy);
  if (!p?.registered) return [];
  return economy.guild.quests.filter(
    (q) => q.status === 'open' && PLAYER_KINDS.includes(q.kind) && RANK_POWER[q.requiredRank] <= RANK_POWER[p.rank]
  );
}

/**
 * Oyuncuya ödenen pay: ilan ücreti 4–6 kişilik partiler için biçilmiştir; tek bir maceracıya
 * beşte biri ödenir (ot toplama ~3–5, yırtıcı ~5–9, kamp dağıtmak ~8–22 altın).
 */
export function playerPay(q: GuildQuest): number {
  return Math.max(100, Math.round(q.rewardCopper / 5 / 10) * 10);
}

function questDone(economy: WorldEconomyState, q: GuildQuest): boolean {
  const p = pg(economy)!;
  switch (q.kind) {
    case 'camp_rumor':
      return !!p.reachedTarget;
    case 'camp_confirmed':
    case 'major_defense':
      return !!p.reachedTarget && q.actualCampId != null && !economy.goblinCamps.some((c) => c.id === q.actualCampId);
    case 'forest_herb':
      return (p.herbs ?? 0) >= 3;
    case 'forest_beast':
      return (p.slain ?? 0) >= 1;
    default:
      return false;
  }
}

function goalText(q: GuildQuest): string {
  switch (q.kind) {
    case 'camp_rumor':
      return 'söylenen yere gidip kampın gerçekten orada olup olmadığına bakmak ve loncaya haber getirmek';
    case 'camp_confirmed':
    case 'major_defense':
      return 'kampa gidip dağıtmak ("baskin" eylemi; tek başına çok tehlikeli olabilir)';
    case 'forest_herb':
      return 'yere gidip en az 3 demet şifalı ot toplamak ("lonca" topla) ve getirmek';
    case 'forest_beast':
      return 'yerdeki yırtıcıyı bulup öldürmek';
    default:
      return q.description;
  }
}

export interface GuildResult {
  minutes: number;
  text: string;
  diceLogs: { text: string; success: boolean }[];
}

export function resolveGuildAction(op: GuildOp, want: string | undefined, k: PlayerKnowledge, economy: WorldEconomyState, c: PlayerCharacter, now: number): GuildResult {
  const logs: GuildResult['diceLogs'] = [];
  const p = pg(economy);

  if (op === 'topla') {
    const q = activeQuest(economy);
    if (!q || q.kind !== 'forest_herb') return { minutes: 0, text: 'LONCA (motor): Üstlendiğin bir ot toplama ilanı yok.', diceLogs: logs };
    if (Math.hypot(q.targetX - k.x, q.targetY - k.y) * KM_PER_PX > 2.5) {
      return { minutes: 0, text: `LONCA (motor): Otların yetiştiği yer burası değil; ${q.locationLabel} (${dirTo(k, q)}).`, diceLogs: logs };
    }
    if (!canCarry(c)) return { minutes: 0, text: 'LONCA (motor): Taşıyacak yerin yok.', diceLogs: logs };
    const chk = skillCheck(c, 'otlar', 'sezgi', 11, now, { label: 'Ot toplama', words: ['buldun', 'bulamadın'] });
    logs.push(chk.log);
    if (!chk.ok) return { minutes: 90, text: `LONCA (motor): Bir buçuk saat aradın ama doğru otları ayırt edemedin. ${chk.notes.join(' ')}`.trim(), diceLogs: logs };
    const n = Math.max(1, Math.min(1 + rollDie(2), carryLimit(c) - c.inventory.length));
    for (let i = 0; i < n; i++) c.inventory.push('bir demet şifalı ot');
    p!.herbs = (p!.herbs ?? 0) + n;
    return { minutes: 90, text: `LONCA (motor): ${n} demet şifalı ot topladın (ilan için toplam ${p!.herbs}/3). ${chk.notes.join(' ')}`.trim(), diceLogs: logs };
  }

  if (!atGuild(k)) {
    return { minutes: 0, text: "LONCA (motor): Loncanın kayıt masası Altınova'daki handadır; oraya gitmelisin.", diceLogs: logs };
  }

  if (op === 'kayit') {
    if (p?.registered) return { minutes: 0, text: `LONCA (motor): Zaten kayıtlısın (${p.rank} sınıfı).`, diceLogs: logs };
    economy.playerGuild = { registered: true, rank: 'C', completed: 0 };
    economy.guild.playerReserveRank = 'C';
    return {
      minutes: 15,
      text: 'LONCA (motor): Kâtip adını sicile yazdı ve sana C sınıfı bir maceracı nişanı verdi. Artık lonca ilanlarını üstlenebilir, goblin kulaklarını ödüle çevirebilirsin.',
      diceLogs: logs,
    };
  }
  if (!p?.registered) return { minutes: 0, text: 'LONCA (motor): Önce loncaya kaydolmalısın ("lonca" kayit).', diceLogs: logs };

  if (op === 'kulak') {
    const ears = c.goblinEars ?? 0;
    if (!ears) return { minutes: 0, text: 'LONCA (motor): Teslim edecek goblin kulağın yok.', diceLogs: logs };
    const pay = ears * EAR_COPPER;
    c.money += pay;
    c.goblinEars = 0;
    economy.guild.totalEarsTurnedIn += ears;
    economy.guild.totalEarCopperPaid += pay;
    return { minutes: 5, text: `LONCA (motor): ${ears} goblin kulağı için ${formatMoney(pay)} aldın.`, diceLogs: logs };
  }

  if (op === 'al') {
    if (p.activeQuestId != null) return { minutes: 0, text: 'LONCA (motor): Zaten bir lonca ilanı üstlenmişsin; önce onu bitir ya da bırak.', diceLogs: logs };
    const list = available(economy);
    const n = Number(String(want ?? '').replace(/[^0-9]/g, ''));
    const q = list.find((x) => x.id === n) ?? (list.length === 1 ? list[0] : undefined);
    if (!q) {
      return {
        minutes: 0,
        text: list.length ? `LONCA (motor): Hangi ilan? Sınıfına uygun ilanlar: ${list.map((x) => `[${x.id}] ${x.title}`).join('; ')}.` : 'LONCA (motor): Şu an sınıfına uygun açık ilan yok.',
        diceLogs: logs,
      };
    }
    q.status = 'active';
    q.assignedPartyId = PLAYER_ID;
    p.activeQuestId = q.id;
    p.takenAt = now;
    p.reachedTarget = false;
    p.herbs = 0;
    p.slain = 0;
    return {
      minutes: 5,
      text: `LONCA (motor): "${q.title}" ilanını üstlendin. Yer: ${q.locationLabel} (${dirTo(k, q)}). Yapılacak: ${goalText(q)}. Ödül: ${formatMoney(playerPay(q))}. ${TAKE_DAYS} gün içinde bitirmezsen ilan geri alınır.`,
      diceLogs: logs,
    };
  }

  const q = activeQuest(economy);
  if (!q) return { minutes: 0, text: 'LONCA (motor): Üstlendiğin bir lonca ilanı yok.', diceLogs: logs };

  if (op === 'birak') {
    q.status = 'open';
    q.assignedPartyId = undefined;
    p.activeQuestId = undefined;
    const rn = shiftReputation(economy, 'altinova', -1);
    return { minutes: 2, text: `LONCA (motor): "${q.title}" ilanını bıraktın; ilan panoya geri asıldı.${rn ? ` ${rn}` : ''}`, diceLogs: logs };
  }

  // teslim
  if (!questDone(economy, q)) {
    return { minutes: 1, text: `LONCA (motor): Kâtip başını salladı: "${q.title}" henüz bitmemiş. Yapılacak: ${goalText(q)}.`, diceLogs: logs };
  }
  const notes: string[] = [];
  if (q.kind === 'forest_herb') {
    let given = 0;
    for (let i = c.inventory.length - 1; i >= 0 && given < 3; i--) {
      if (c.inventory[i] === 'bir demet şifalı ot') {
        c.inventory.splice(i, 1);
        given++;
      }
    }
    if (given < 3) return { minutes: 1, text: 'LONCA (motor): Otların üzerinde değil; en az 3 demet getirmelisin.', diceLogs: logs };
    const alt = economy.settlements.altinova;
    alt.medicinalHerbStock = Math.min(alt.medicinalHerbCapacity, alt.medicinalHerbStock + given * 4);
    alt.illnessRatePct = Math.max(0.2, alt.illnessRatePct - 0.04);
    notes.push('Otlar şifahaneye gönderildi.');
  }
  const pay = playerPay(q);
  c.money += pay;
  q.status = 'completed';
  q.completedAtMinutes = now;
  q.outcomeNote = `${c.name} (yabancı maceracı) tamamladı.`;
  economy.guild.totalQuestCopperPaid += pay;
  p.activeQuestId = undefined;
  p.completed++;
  const before = p.rank;
  if (p.completed >= 10) p.rank = 'A';
  else if (p.completed >= 4 && p.rank === 'C') p.rank = 'B';
  economy.guild.playerReserveRank = p.rank;
  if (p.rank !== before) notes.push(`Lonca seni ${p.rank} sınıfına yükseltti; artık daha tehlikeli ve daha kârlı ilanları alabilirsin.`);
  // Lonca Altınova'da; işin dokunduğu yerleşim de (kurt belası, kamp) iyiliği hatırlar
  const near = questSettlement(q);
  const rn = shiftReputation(economy, 'altinova', near && near !== 'altinova' ? 1 : 3);
  if (rn) notes.push(rn);
  if (near && near !== 'altinova') {
    const rn2 = shiftReputation(economy, near, 3);
    if (rn2) notes.push(rn2);
  }
  addRumor(economy, {
    topic: 'stranger_quest',
    origin: 'altinova',
    at: now,
    subjectId: `oyuncu:lonca:${q.id}`,
    place: 'Altınova',
    actor: actorLabel(c, economy, 'altinova'),
    what: `lonca ilanını bitirmiş (${q.title.toLocaleLowerCase('tr')})`,
    lifeDays: 12,
    rep: 2,
  });
  notes.push(...gainXp(c, 60 + Math.round(pay / 50), 'lonca ilanı'));
  return { minutes: 10, text: `LONCA (motor): "${q.title}" ilanını teslim ettin ve ${formatMoney(pay)} aldın. ${notes.join(' ')}`, diceLogs: logs };
}

function dirTo(k: PlayerKnowledge, q: GuildQuest): string {
  const km = Math.hypot(q.targetX - k.x, q.targetY - k.y) * KM_PER_PX;
  return km < 1 ? 'buradasın' : `${directionLabel(q.targetX - k.x, q.targetY - k.y)} yönünde, kuş uçuşu ~${Math.round(km)} km`;
}

/** Her ilerlemede: hedefe varıldı mı, ilanın süresi doldu mu, başkası mı halletti */
export function stepGuildPlayer(k: PlayerKnowledge, economy: WorldEconomyState, now: number): string | null {
  const p = pg(economy);
  // Eski kayıtlar: kayıtlı oyuncuya ilan ayırma
  if (p?.registered && economy.guild.playerReserveRank !== p.rank) economy.guild.playerReserveRank = p.rank;
  if (!p || p.activeQuestId == null) return null;
  const q = activeQuest(economy);
  if (!q || q.status !== 'active' || q.assignedPartyId !== PLAYER_ID) {
    p.activeQuestId = undefined;
    return q ? `LONCA: "${q.title}" ilanı başkası tarafından kapatıldı (${q.outcomeNote ?? 'artık geçerli değil'}).` : null;
  }
  if ((p.takenAt ?? now) + TAKE_DAYS * DAY < now) {
    q.status = 'open';
    q.assignedPartyId = undefined;
    p.activeQuestId = undefined;
    shiftReputation(economy, 'altinova', -2);
    return `LONCA: "${q.title}" ilanını ${TAKE_DAYS} günde bitiremedin; lonca ilanı başkasına verdi.`;
  }
  if (!p.reachedTarget && Math.hypot(q.targetX - k.x, q.targetY - k.y) * KM_PER_PX <= 2) {
    p.reachedTarget = true;
    if (q.actualCampId != null && economy.goblinCamps.some((c) => c.id === q.actualCampId)) k.knownCamps.add(q.actualCampId);
    if (q.kind === 'camp_rumor') {
      const real = q.actualCampId != null && economy.goblinCamps.some((c) => c.id === q.actualCampId);
      return `LONCA: İlandaki yere vardın. ${real ? 'Kamp gerçekten burada; dumanını ve izlerini görüyorsun.' : 'Burada kamp yok; söylenti boş çıktı.'} Loncaya dönüp haber verebilirsin.`;
    }
    return 'LONCA: İlandaki yere vardın.';
  }
  return null;
}

/** Anlatıcı özetine */
export function describeGuild(k: PlayerKnowledge, economy: WorldEconomyState, now = economy.lastSimMinutes): string[] {
  const lines: string[] = [];
  const p = pg(economy);
  const q = activeQuest(economy);
  if (p?.registered && q) {
    lines.push(
      `LONCA İLANIN: [${q.id}] ${q.title} · yer: ${q.locationLabel} (${dirTo(k, q)}) · yapılacak: ${goalText(q)} · ${questDone(economy, q) ? "TAMAM, Altınova'daki lonca masasına teslim et" : 'henüz bitmedi'}.`
    );
  }
  if (!atGuild(k)) return lines;
  if (!p?.registered) {
    lines.push('MACERACILAR LONCASI: Hanın bir köşesinde loncanın kayıt masası ve ilan panosu var. Kaydolmak için "lonca" kayit.');
    return lines;
  }
  lines.push(`MACERACILAR LONCASI: kayıtlısın, ${p.rank} sınıfı, ${p.completed} ilan bitirdin. ("lonca" eylemi: al, teslim, kulak, birak)`);
  const list = available(economy);
  if (list.length) {
    lines.push('LONCA İLANLARI (sınıfına uygun):');
    for (const x of list.slice(0, 5)) {
      const held = PLAYER_RESERVED_KINDS.includes(x.kind) ? Math.ceil(PLAYER_RESERVE_DAYS - (now - x.createdAtMinutes) / DAY) : 0;
      lines.push(
        `- [${x.id}] ${x.title} · ${x.locationLabel} (${dirTo(k, x)}) · ${x.threatLabel} · ödül ${formatMoney(playerPay(x))} · ${x.requiredRank} sınıfı${held > 0 ? ` · ${held} gün daha sana ayrılmış` : ''}`
      );
    }
  } else lines.push('LONCA İLANLARI: sınıfına uygun açık ilan yok.');
  const parties = economy.guild.parties.filter((pp) => pp.status === 'idle' || pp.status === 'recovering');
  if (parties.length) {
    lines.push(
      `HANDAKİ MACERACI PARTİLERİ: ${parties
        .slice(0, 3)
        .map((pp) => `${pp.name} (${pp.rank}, ${pp.memberCount} kişi)`)
        .join('; ')}${parties.length > 3 ? ` ve ${parties.length - 3} parti daha` : ''}.`
    );
  }
  return lines;
}

/** Lonca işinin hedefine en yakın yerleşim (12 km içinde), yoksa null */
function questSettlement(q: { targetX: number; targetY: number }): SettlementId | null {
  let best: { sid: SettlementId; km: number } | null = null;
  for (const sid of ['altinova', 'yesilkoru', 'camliyuva', 'basakbuku', 'sogutcay'] as SettlementId[]) {
    const c = settlementCenter(sid);
    if (!c) continue;
    const km = Math.hypot(c.x - q.targetX, c.y - q.targetY) * KM_PER_PX;
    if (km <= 12 && (!best || km < best.km)) best = { sid, km };
  }
  return best?.sid ?? null;
}
