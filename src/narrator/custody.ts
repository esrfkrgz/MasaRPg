import type { SettlementId, WorldEconomyState } from '../economySimulation';
import type { PlayerKnowledge } from '../playerKnowledge';
import { getSettlementContent } from '../settlements';
import type { CustodyPolicy } from '../settlements/types';
import { getSettlementName } from '../settlementPolitics';
import { standingIn, type Companionish } from '../strangers';
import { rollDie } from './dice';
import { dative, locative } from '../turkishText';
import { nearestOutside, routeKm, settlementCenter } from './travel';

/**
 * Gözaltı (Yeşilkoru gibi kapalı yerleşimler): sınır devriyesi kayıp bir yabancıyı salıp
 * göndermez; onu şehre götürür (cevapları kötüyse elleri bağlı). Şehirde bir yetkili sorgular,
 * sonucu motor zarla verir:
 *   kalma izni (gözetim) · insan şehrine rehberle gönderme · sınırdan kovma · hapis (sonra rehber)
 * Veriler yerleşim paketinde (`stranger.custody`), burada yalnızca akış var.
 */

type Custody = NonNullable<WorldEconomyState['custody']>;
const DAY = 24 * 60;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Son gözaltı olayı (anlatıcı özetinde kısa bir süre görünür) ve kayda henüz yazılmamışlar */
let news: { text: string; at: number } | null = null;
let unseen: string[] = [];
function pushNews(text: string, now: number) {
  news = { text, at: now };
  unseen.push(text);
}

export function custodyPolicy(sid: string | undefined | null): CustodyPolicy | undefined {
  return sid ? getSettlementContent(sid as SettlementId)?.stranger.custody : undefined;
}

export function getCustody(e: WorldEconomyState): Custody | null {
  return e.custody ?? null;
}

/** Devriye bu yabancıyı şehre götürmeli mi: politika var, oyuncu orada henüz kabul görmemiş, süreç yok */
export function shouldEscort(e: WorldEconomyState, sid: string): boolean {
  if (!custodyPolicy(sid) || e.custody) return false;
  if (e.strangerStatus?.[sid as SettlementId]) return false;
  // Yakın zamanda kovulmuş/gönderilmiş biri yeniden götürülmez, uzaklaştırılır
  return (e.strangerRefused?.[sid as SettlementId] ?? -Infinity) <= (e.lastSimMinutes ?? 0);
}

/** Devriye götürmeye karar verdi */
export function startEscort(e: WorldEconomyState, sid: SettlementId, impression: number, now: number): string {
  const bound = impression <= -3;
  e.custody = { sid, stage: 'escort', at: now, patrol: clamp(impression, -10, 10), score: 0, answers: 0, bound };
  const name = getSettlementName(sid);
  const text = bound
    ? `GÖZALTI (motor): Devriye seni salmayacak: cevapların onları ikna etmedi; bileklerini önden bir iple bağladılar ve seni ${dative(name)} götürüyorlar. Orada bir yetkili seni sorgulayacak.`
    : `GÖZALTI (motor): Devriye seni ormanda yalnız bırakmayacak: kayıp bir yabancıyı salmak onların yasasına aykırı. Seni aralarına alıp ${dative(name)} götürüyorlar; orada bir yetkili seni sorgulayacak.`;
  pushNews(text, now);
  return text;
}

/** Yürüyüş hedefi: götürülüyorsan oyuncu nereye yürürse yürüsün motor bu hedefe sürer */
export function custodyDest(e: WorldEconomyState, k: PlayerKnowledge): { label: string; x: number; y: number; sid?: string } | null {
  const c = e.custody;
  if (!c) return null;
  if (c.stage === 'escort') {
    const p = settlementCenter(c.sid);
    return p ? { label: getSettlementName(c.sid), ...p, sid: c.sid } : null;
  }
  if (c.stage === 'rehber' && c.to) {
    const p = settlementCenter(c.to);
    return p ? { label: getSettlementName(c.to), ...p, sid: c.to } : null;
  }
  if (c.stage === 'kov') {
    const o = nearestOutside(c.sid, k.x, k.y);
    return o ? { label: `${getSettlementName(c.sid)} sınırının dışı`, x: o.x, y: o.y } : null;
  }
  return null;
}

/** En yakın rehber hedefi (insan yerleşimi) */
function guideTarget(sid: SettlementId, pol: CustodyPolicy): SettlementId {
  let best = pol.guideTo[0];
  let bestKm = Infinity;
  for (const t of pol.guideTo) {
    const km = routeKm(sid, t) || Infinity;
    if (km < bestKm) {
      bestKm = km;
      best = t;
    }
  }
  return best;
}

const MOVING = new Set(['escort', 'rehber', 'kov']);
/** Hücrede ve sorgu sırasında yapılabilenler */
const HELD_OK = new Set(['konus', 'dinlen', 'uyu', 'ye', 'ic', 'yoldas', 'ver', 'kullan', 'at', 'sir', 'gizli', 'yetenek']);

export interface CustodyGuard {
  /** Bu hedefe yürüt (korucular ya da rehber götürüyor) */
  dest?: { label: string; x: number; y: number; sid?: string };
  minutes?: number;
  text: string;
  diceLog?: { text: string; success: boolean };
}

/**
 * Oyuncunun eylemi gözaltıyla çakışıyor mu. Götürülürken her yürüyüş hedefe yönlenir,
 * kaçmak zarla denenir; sorguda ve hücrede yalnızca konuşma, dinlenme vb. yapılabilir.
 */
export function custodyGuard(e: WorldEconomyState, k: PlayerKnowledge, tur: string, stealthBonus = 0): CustodyGuard | null {
  const c = e.custody;
  if (!c) return null;
  const pol = custodyPolicy(c.sid);
  if (!pol) {
    delete e.custody;
    return null;
  }
  const name = getSettlementName(c.sid);
  if (MOVING.has(c.stage)) {
    if (tur === 'kac' && c.stage === 'escort') {
      const roll = rollDie(20);
      const total = roll + stealthBonus - (c.bound ? 4 : 0);
      const ok = total >= 16;
      const diceLog = { text: `Korucuların elinden kaçma: d20 ${roll}${stealthBonus ? ` +${stealthBonus}` : ''}${c.bound ? ' −4 (bağlı)' : ''} = ${total} / 16`, success: ok };
      if (ok) {
        delete e.custody;
        (e.patrolWord ??= {})[c.sid] = { v: -8, at: e.lastSimMinutes ?? 0 };
        return { minutes: 5, diceLog, text: `KAÇIŞ (motor): Bir anlık dalgınlıklarını kollayıp ağaçların arasına daldın ve korucuları atlattın. Artık ${name} korucuları seni kaçak olarak biliyor; yeniden yakalanırsan iş daha da kötü olur.` };
      }
      c.bound = true;
      c.patrol = clamp(c.patrol - 3, -10, 10);
      return { minutes: 3, diceLog, text: `KAÇIŞ (motor): Üç adım bile atamadan bir korucu önüne çıktı, öteki kolunu kavradı. Bileklerini bağladılar; artık seni iple götürüyorlar ve sana daha da kuşkuyla bakıyorlar.` };
    }
    if (tur === 'yuru' || tur === 'yolculuk') {
      const dest = custodyDest(e, k);
      if (!dest) return null;
      const who = c.stage === 'escort' ? `Korucular seni ${dative(name)} götürüyor${c.bound ? ' (bilekleri bağlı)' : ''}` : c.stage === 'rehber' ? `Rehberin seni ${dative(dest.label)} götürüyor` : `Korucular seni ${name} sınırının dışına çıkarıyor`;
      return { dest, text: `GÖZALTI (motor): ${who}; istediğin yöne değil, onların yolundan yürüyorsun. Motor yolu buluyor; varınca durursun.` };
    }
    if (tur === 'mekan' && c.stage !== 'rehber') return { text: `GÖZALTI (motor): Korucular seni bırakmıyor; kendi başına bir yere gidemezsin.` };
    return null;
  }
  if (HELD_OK.has(tur)) return null;
  if (c.stage === 'sorgu') return { text: `SORGU (motor): ${pol.authority.name} seni sorguluyor; sorgu bitmeden hiçbir yere gidemez, bir iş yapamazsın. Sorularına cevap ver.` };
  if (c.stage === 'hapis') {
    const left = Math.max(1, Math.ceil(((c.until ?? 0) - (e.lastSimMinutes ?? 0)) / 60));
    return { text: `HÜCRE (motor): ${pol.cell}. Buradan çıkamazsın; ~${left} saat daha tutulacaksın. Dinlenebilir, uyuyabilir, nöbetçiyle konuşabilirsin.` };
  }
  return null;
}

/** Anlatıcının "izlenim" alanı: sorgudaki yetkiliye verilen cevabın etkisi */
export function custodyImpression(e: WorldEconomyState, kisi: string, etki: number): boolean {
  const c = e.custody;
  if (!c || c.stage !== 'sorgu') return false;
  const pol = custodyPolicy(c.sid);
  if (!pol) return false;
  const w = kisi.toLocaleLowerCase('tr');
  const first = pol.authority.name.split(' ')[0].toLocaleLowerCase('tr');
  if (!(w.includes(first) || (pol.authority.id && w.includes(pol.authority.id)) || /sorgu|komutan|yetkili|muhafız|korucu/.test(w))) return false;
  c.score = clamp(c.score + clamp(Math.round(etki), -3, 3), -9, 9);
  c.answers++;
  return true;
}

/** Sorgunun sonucu: zar + cevaplar + devriyenin sözü + duruş */
function resolveInterrogation(e: WorldEconomyState, c: Custody, pol: CustodyPolicy, party: Companionish[], now: number): string {
  const st = standingIn(e, c.sid, party);
  const roll = rollDie(20);
  const total = roll + c.score + Math.round(c.patrol / 2) + clamp(Math.round(st.value / 10), -4, 4) - (c.bound ? 2 : 0) + (st.sponsor ? 3 : 0);
  const who = pol.authority.name;
  const name = getSettlementName(c.sid);
  const log = `(zar d20 ${roll}, toplam ${total})`;
  if (st.wanted || total <= 5) {
    const days = pol.jailDays[0] + rollDie(pol.jailDays[1] - pol.jailDays[0] + 1) - 1;
    c.stage = 'hapis';
    c.at = now;
    c.until = now + days * DAY;
    c.to = guideTarget(c.sid, pol);
    return `SORGU SONUCU (motor) ${log}: ${who} cevaplarına inanmadı${st.wanted ? ' (adın aranan biri olarak biliniyor)' : ''}. Seni ${days} gün hücrede tutmaya karar verdi: ${pol.cell}. Süre dolunca bir rehberle insan topraklarına gönderileceksin.`;
  }
  if (total <= 10) {
    c.stage = 'kov';
    c.at = now;
    (e.strangerRefused ??= {})[c.sid] = now + pol.banDays * DAY;
    return `SORGU SONUCU (motor) ${log}: ${who} seni ${locative(name)} istemiyor. Korucular seni sınırın dışına çıkaracak; ${pol.banDays} gün boyunca kapıdan alınmayacaksın. Oyuncu yürüyünce motor onu korucularla sınırın dışına götürür.`;
  }
  if (total <= 15) {
    c.stage = 'rehber';
    c.at = now;
    c.to = guideTarget(c.sid, pol);
    (e.strangerRefused ??= {})[c.sid] = now + Math.ceil(pol.banDays / 2) * DAY;
    return `SORGU SONUCU (motor) ${log}: ${who} sana kötü niyetli demedi ama burada yerin olmadığına karar verdi. Seni bir rehbere teslim ediyor: ${pol.guide}. O seni ${dative(getSettlementName(c.to))}, insanların arasına götürecek. Yola çıkmadan bir öğün ve su verildi. Oyuncu yürüyünce motor onu rehberle oraya götürür; isterse yolda rehberle konuşabilir.`;
  }
  delete e.custody;
  (e.strangerStatus ??= {})[c.sid] = 'gözetim';
  return `SORGU SONUCU (motor) ${log}: ${who} seni dinledikten sonra uzun bir sessizlik oldu; sonunda kalmana izin verdi. Gözetim altındasın: ${getSettlementContent(c.sid)?.stranger.watcher ?? 'yerliler gözlerini senden ayırmıyor'}. Yalnızca dış halkada dolaşabilirsin; görev karşılığında ortak ambardan yemek ve su alabilirsin. Güven kazandıkça kısıtlar kalkar.`;
}

/**
 * Her turda (anlatıcı özetinden önce) gözaltının akışını ilerletir: şehre varınca sorgu,
 * yeterince cevap ya da süre geçince karar, hapis bitince rehber, hedefe varınca serbest.
 */

/** Oyuncu kaydına yazılacak yeni gözaltı olayları (bir kez döner) */
export function takeCustodyNews(): string[] {
  const n = unseen;
  unseen = [];
  return n;
}

export function tickCustody(e: WorldEconomyState, k: PlayerKnowledge, party: Companionish[], now: number): string[] {
  const out = tickInner(e, k, party, now);
  if (out.length) pushNews(out.join(' '), now);
  return out;
}

function tickInner(e: WorldEconomyState, k: PlayerKnowledge, party: Companionish[], now: number): string[] {
  const c = e.custody;
  if (!c) return [];
  const pol = custodyPolicy(c.sid);
  if (!pol) {
    delete e.custody;
    return [];
  }
  const name = getSettlementName(c.sid);
  if (c.stage === 'escort' && k.currentSettlement === c.sid) {
    c.stage = 'sorgu';
    c.at = now;
    return [`GÖZALTI (motor): Korucular seni ${dative(name)} soktu ve doğruca sorgu yerine götürdü: ${pol.where}. ${pol.authority.name} (${pol.authority.title}) seni sorgulamak için bekliyor.`];
  }
  if (c.stage === 'sorgu' && (c.answers >= 3 || now - c.at >= 60)) {
    return [resolveInterrogation(e, c, pol, party, now)];
  }
  if (c.stage === 'hapis' && now >= (c.until ?? 0)) {
    c.stage = 'rehber';
    c.at = now;
    c.to ??= guideTarget(c.sid, pol);
    return [`HÜCREDEN ÇIKTIN (motor): Süren doldu. Korucular seni hücreden çıkarıp bir rehbere teslim etti: ${pol.guide}. O seni ${dative(getSettlementName(c.to))} götürecek. Oyuncu yürüyünce motor onu rehberle oraya götürür.`];
  }
  if (c.stage === 'rehber' && c.to && k.currentSettlement === c.to) {
    delete e.custody;
    return [`REHBER (motor): ${dative(getSettlementName(c.to))} vardınız. Rehberin seni yerleşimin girişinde bıraktı, kısa bir başla selam verip geldiği yola döndü. Artık serbestsin.`];
  }
  if (c.stage === 'kov' && k.currentSettlement !== c.sid && now - c.at >= 30) {
    delete e.custody;
    return [`KOVULDUN (motor): Korucular seni ${name} sınırının dışında bıraktı ve geri dönmemeni söyleyip ağaçların arasında kayboldu. Artık serbestsin ama ${pol.banDays} gün kapıdan alınmayacaksın.`];
  }
  return [];
}

/** Anlatıcı özeti için gözaltı satırları */
export function describeCustody(e: WorldEconomyState, now: number): string[] {
  const recent = news && now - news.at <= 30 ? [`AZ ÖNCE (motor, bunu anlat): ${news.text}`] : [];
  return [...recent, ...stageLines(e)];
}

function stageLines(e: WorldEconomyState): string[] {
  const c = e.custody;
  if (!c) return [];
  const pol = custodyPolicy(c.sid);
  if (!pol) return [];
  const name = getSettlementName(c.sid);
  const a = pol.authority;
  switch (c.stage) {
    case 'escort':
      return [
        `GÖTÜRÜLÜYORSUN: Devriye seni ${dative(name)} götürüyor${c.bound ? '; bileklerin önden bir iple bağlı' : '; bağlı değilsin ama iki korucu iki yanında yürüyor'}. Oyuncu yürümek ya da yolculuk etmek isterse motor onu korucularla şehre sürer (eylem: yolculuk). Kaçmaya kalkarsa "kac" eylemi (zar). Korucular yolda kısa ve soğuk konuşur, soruları kendi bildikleri kadar yanıtlar; seni bırakmaları için yalvarmak işe yaramaz, kararı şehirde ${a.name} verecek.`,
      ];
    case 'sorgu': {
      const q = pol.questions[Math.min(c.answers, pol.questions.length - 1)];
      return [
        `SORGU: ${pol.where}. ${a.name} (${a.title}) seni sorguluyor. KONUŞMA TARZI: ${a.speech}.`,
        `BU TUR ${a.name.split(' ')[0].toLocaleUpperCase('tr')}: şu soruyu kendi ağzından, "replikler" alanında doğrudan sor: "${q}" Oyuncu cevap verdiyse önce cevaba kısaca karşılık ver. Cevabın onu nasıl etkilediğini "izlenim" alanına yaz (kisi: "${a.name.split(' ')[0]}", etki -3..3: tutarlı, dürüst ve saygılı cevap artı; yalan, kaçamak, kibir ya da tehdit eksi). Kararı (kalma, gönderme, kovma, hapis) motor verecek; önceden söyleme ya da ima etme.`,
      ];
    }
    case 'hapis': {
      const left = Math.max(1, Math.ceil(((c.until ?? 0) - (e.lastSimMinutes ?? 0)) / 60));
      return [`HÜCREDESİN: ${pol.cell}. ~${left} saat daha. Nöbetçi korucu kısa konuşur; ekmek ve su ortak ambardan, karşılıksız gelir. Süre dolunca bir rehberle insan topraklarına gönderileceksin.`];
    }
    case 'rehber':
      return [
        `REHBERLE YOLDASIN: Rehberin (${pol.guide}) seni ${c.to ? dative(getSettlementName(c.to)) : 'bir insan yerleşimine'} götürüyor. Oyuncu yürürse motor onu rehberle oraya sürer (eylem: yolculuk). Rehber az konuşur ama sorulursa ormanı, yolu ve insan şehirlerini bildiği kadar anlatır.`,
      ];
    case 'kov':
      return [`KOVULUYORSUN: Korucular seni ${name} sınırının dışına çıkarıyor. Oyuncu yürürse motor onu sınırın dışına sürer; geri dönmesine izin verilmez.`];
  }
  return [];
}
