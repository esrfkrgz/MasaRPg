import type { SettlementId, WorldEconomyState } from './economySimulation';
import { getNpcProfile } from './npcLife';
import { getSettlementRumors } from './rumorNetwork';
import { getSettlementContent } from './settlements';
import type { StrangerPolicy, StrangerService, StrangerStatus } from './settlements/types';
import { getReputation, getSettlementName } from './settlementPolitics';
import { WALLED_CITIES, type LandmarkId } from './worldData';

/**
 * Yerleşimlerin yabancılara tutumu (bkz. docs/yerleske-mekanigi.md, "Yabancıya tutum").
 *
 * Motor yalnızca üç şeyi uygular:
 *  1. Kapı: kapısı olan yerleşime ilk girişte sorgu (süre) ve gerekirse geri çevrilme.
 *  2. Mekân kilidi: `places` içindeki mekânlara duruş yetmeden girilmez.
 *  3. Gözetim: duruş `fullAt`a ulaşana dek yanında bir gözcü vardır (anlatıcıya bildirilir).
 * Duruş = yerleşimdeki ün + en iyi kefil katkısı + partideki sürgünlerin cezası.
 */

export type { StrangerStatus };

/**
 * Oyuncunun yerleşimden bağımsız izleri (kelle, grup ünü). strangers.ts oyuncu karakterini
 * tanımaz; uygulama açılırken bir yoklayıcı kaydedilir (App ve test botu).
 */
export interface PlayerProbe {
  bounty: (sid: SettlementId) => number;
  faction: (f: string) => number;
}
let probe: PlayerProbe | null = null;
export function setPlayerProbe(p: PlayerProbe | null) {
  probe = p;
}

const DAY_MIN = 24 * 60;
/** Kapıdan çevrilen bir gün boyunca yeniden sorgulanmaz */
const REFUSE_DAYS = 1;
/** "kabul" durumunun düşmesi için fullAt'ın ne kadar altına inmek gerekir (gidip gelmesin diye) */
const DEMOTE_MARGIN = 15;
/** Devriyenin kapıya ilettiği söz kaç gün geçerli */
const PATROL_WORD_DAYS = 3;

/** Partideki yoldaş (party.ts'e bağımlı olmamak için düz veri) */
export interface Companionish {
  id: string;
  name: string;
  homeSid?: SettlementId;
}

export function strangerPolicy(sid: SettlementId): StrangerPolicy | undefined {
  return getSettlementContent(sid)?.stranger;
}

export function strangerStatus(economy: WorldEconomyState, sid: SettlementId): StrangerStatus | undefined {
  const p = strangerPolicy(sid);
  if (p && !p.gate && p.fullAt <= 0) return 'kabul';
  return economy.strangerStatus?.[sid];
}

function setStatus(economy: WorldEconomyState, sid: SettlementId, st: StrangerStatus) {
  (economy.strangerStatus ??= {})[sid] = st;
}

export interface Standing {
  value: number;
  sponsor: string | null;
  exile: { name: string; note: string } | null;
  /** Bu yerleşimde başına ödül konmuş */
  wanted: boolean;
  /** Grup ününün katkısı (ör. Yeşilkoru'da elflerin gözündeki ün) */
  faction: number;
  /** Sınır devriyesinin kapıya ilettiği sözün katkısı */
  patrol: number;
}

export function standingIn(economy: WorldEconomyState, sid: SettlementId, party: Companionish[]): Standing {
  const p = strangerPolicy(sid);
  let value = getReputation(economy, sid);
  if (!p) return { value, sponsor: null, exile: null, wanted: false, faction: 0, patrol: 0 };
  let sponsor: string | null = null;
  // Kefil: partideki bir yerli ya da bu yerleşimden sana güvenen (≥40) biri
  const local = party.find((c) => c.homeSid === sid && !p.exiles?.[c.id]);
  if (local) sponsor = local.name;
  else {
    for (const [id, n] of Object.entries(economy.npcs ?? {})) {
      if (n.trust < 40) continue;
      const prof = getNpcProfile(id);
      if (prof?.settlementId === sid) {
        sponsor = prof.name;
        break;
      }
    }
  }
  if (sponsor) value += p.sponsor;
  let exile: Standing['exile'] = null;
  for (const c of party) {
    const e = p.exiles?.[c.id];
    if (e) {
      value += e.penalty;
      exile = { name: c.name, note: e.note };
    }
  }
  // Grup ünü: bu yerleşimin bağlı olduğu topluluğun gözündeki yerin (en çok ±15)
  const faction = p.faction && probe ? Math.max(-15, Math.min(15, Math.round(probe.faction(p.faction) / 3))) : 0;
  value += faction;
  // Sınır devriyesinin sözü: devriyeyi ikna eden kapıda kolay, kuşku uyandıran zor sorgulanır (3 gün geçerli)
  const pw = economy.patrolWord?.[sid];
  const patrol = pw && (economy.lastSimMinutes ?? 0) - pw.at < PATROL_WORD_DAYS * DAY_MIN ? Math.max(-15, Math.min(12, Math.round(pw.v * 3))) : 0;
  value += patrol;
  // Kelle: aranan biri kimsenin gözünde güvenilir değildir
  const wanted = (probe?.bounty(sid) ?? 0) > 0;
  if (wanted) value -= 25;
  return { value, sponsor, exile, wanted, faction, patrol };
}

/** Mekâna girmek için gereken duruş (0 = herkese açık) */
export function placeNeed(sid: SettlementId, lm: LandmarkId): number {
  return strangerPolicy(sid)?.places[lm] ?? -Infinity;
}

/** Bu yerleşime oyuncu hakkında ulaşmış en taze söylenti (başka yerde olmuş bir iş), yoksa null */
function heardOfPlayer(economy: WorldEconomyState, sid: SettlementId, now: number): string | null {
  const v = getSettlementRumors(economy, sid, now, 30).find((r) => r.topic.startsWith('stranger_') && r.hops > 0);
  return v ? v.text : null;
}

function refusedUntil(economy: WorldEconomyState, sid: SettlementId): number {
  return economy.strangerRefused?.[sid] ?? -Infinity;
}

function hoursLeft(min: number): string {
  const h = Math.max(1, Math.ceil(min / 60));
  return `${h} saat`;
}

/**
 * Yabancı durumu iki yönlüdür: güven kaybedilebilir. "kabul" edilmiş biri suç işler, başına ödül
 * konur ya da ünü düşerse yeniden gözetime alınır; ünü kapıdan çevrilecek kadar düşerse durumu
 * silinir (bir dahaki gelişte yeniden sorgulanır). Değişiklik olursa anlatıcı için not döner.
 */
export function reviewStatus(economy: WorldEconomyState, sid: SettlementId, party: Companionish[]): string {
  const p = strangerPolicy(sid);
  const status = economy.strangerStatus?.[sid];
  if (!p || !status) return '';
  const st = standingIn(economy, sid, party);
  if (p.gate && (st.value < p.refuseBelow || (st.wanted && p.stance !== 'açık'))) {
    delete economy.strangerStatus![sid];
    return `GÜVEN KAYBI: ${getSettlementName(sid)} halkı sana artık güvenmiyor${st.wanted ? ' (başına ödül konmuş)' : ''}; muhafızlar bir dahaki gelişinde seni yeniden sorgulayacak. `;
  }
  if (status === 'kabul' && (st.value < p.fullAt - DEMOTE_MARGIN || st.wanted) && p.fullAt > 0) {
    setStatus(economy, sid, 'gözetim');
    return `GÜVEN KAYBI: ${getSettlementName(sid)} yerlileri sana yeniden kuşkuyla bakıyor; ${p.watcher ? `yanına yine bir gözcü verildi (${p.watcher})` : 'gözler yine üzerinde'}. `;
  }
  return '';
}

const SERVICE_LABEL: Record<StrangerService, string> = {
  ev: 'ev satın almak',
  ders: 'bir ustadan ders almak',
  pano: 'iş panosundan iş almak',
  oda: 'handa oda tutmak',
};

/**
 * Hizmet kilidi: politikada `services` ile kısıtlanan hizmet için yabancının durumu yetiyor mu?
 * Yetmiyorsa anlatıcıya gidecek ret metni döner, yetiyorsa null.
 */
export function serviceBlock(economy: WorldEconomyState, sid: SettlementId, service: StrangerService, party: Companionish[]): string | null {
  const p = strangerPolicy(sid);
  if (!p) return null;
  const name = getSettlementName(sid);
  if (isHeldAtGate(economy, sid)) return `YABANCI: ${name} kapısından çevrildin; içeride ${SERVICE_LABEL[service]} mümkün değil.`;
  const need = p.services?.[service];
  if (!need) return null;
  const status = strangerStatus(economy, sid);
  if (status === 'kabul') return null;
  if (need === 'gözetim' && status) return null;
  if (need === 'kefil' && standingIn(economy, sid, party).sponsor) return null;
  const how = need === 'kefil' ? 'yerlilerin seni tam kabul etmesi ya da güvendikleri birinin kefil olması' : 'yerlilerin seni tam kabul etmesi';
  return `YABANCI: ${name} halkı gözetimdeki bir yabancıya ${SERVICE_LABEL[service]} izni vermiyor; bunun için ${how} gerekiyor (iş görerek, yardım ederek ün kazan).`;
}

/** Kapıdan çevrilmiş ve henüz içeri alınmamış mı (hizmetler kapalı) */
export function isHeldAtGate(economy: WorldEconomyState, sid: SettlementId): boolean {
  const p = strangerPolicy(sid);
  if (!p?.gate || strangerStatus(economy, sid)) return false;
  return refusedUntil(economy, sid) > (economy.lastSimMinutes ?? 0);
}

export interface EntryCheck {
  ok: boolean;
  /** Kapı sorgusu ya da ret için harcanan dakika */
  minutes: number;
  text: string;
}

/**
 * Oyuncu yerleşim içinde `to` mekânına gitmek istiyor. Kapı sorgusunu (ilk kez) ve mekân kilidini uygular.
 * `atEntry`: oyuncu şu an giriş mekânında (kapıda) mı.
 */
/** Kapının o günkü havası: kriz ve tehditte sıkılaşır, şenlikte gevşer */
function gateMood(economy: WorldEconomyState, sid: SettlementId): { shift: number; extra: number; note: string } {
  const s = economy.settlements[sid];
  if (!s) return { shift: 0, extra: 0, note: '' };
  const kinds = new Set((s.crises ?? []).map((c) => c.kind));
  let shift = 0;
  let extra = 0;
  const notes: string[] = [];
  if (kinds.has('plague')) {
    shift += 10;
    extra += 20;
    notes.push('İçeride salgın var: kapıda bir şifacı alnına, diline ve koltuk altlarına baktı, ellerini sirkeli suyla yıkattı; öksüren kimse içeri alınmıyor.');
  }
  if (kinds.has('riot')) {
    shift += 15;
    notes.push('Şehirde ayaklanma var: kapı yarı kapalı, muhafızlar gergin ve sorular sert.');
  }
  if ((s.threatDays ?? 0) > 0 || (economy.refugees ?? []).some((r) => r.to === sid)) {
    shift += 5;
    extra += 5;
    notes.push('Goblin korkusu yüzünden kapıdaki nöbetçi sayısı artmış; yükün ve silahın ayrıca soruldu.');
  }
  if (s.festival && !kinds.has('plague') && !kinds.has('riot')) {
    shift -= 10;
    notes.push(`${s.festival.name} şenliği yüzünden kapı kalabalık; muhafızlar kısa kesti.`);
  }
  return { shift, extra, note: notes.join(' ') };
}

export function checkEntry(
  economy: WorldEconomyState,
  sid: SettlementId,
  to: LandmarkId,
  toName: string,
  atEntry: boolean,
  party: Companionish[]
): EntryCheck {
  const p = strangerPolicy(sid);
  if (!p) return { ok: true, minutes: 0, text: '' };
  const now = economy.lastSimMinutes ?? 0;
  const st = standingIn(economy, sid, party);
  let minutes = 0;
  let text = reviewStatus(economy, sid, party);
  let status = strangerStatus(economy, sid);
  const refused = refusedUntil(economy, sid);
  if (!status && p.gate && refused > now) {
    return {
      ok: false,
      minutes: 0,
      text: `${text}KAPI: Muhafızlar seni bugün bir kez geri çevirdi; yüzünü hatırlıyorlar ve ${hoursLeft(refused - now)} içinde yeniden sorguya almayacaklar. Kapı önünden uzaklaşabilir ya da biri sana kefil olana dek bekleyebilirsin.`,
    };
  }
  if (!status) {
    if (p.gate && atEntry) {
      const mood = gateMood(economy, sid);
      minutes = Math.max(3, Math.round((p.gateMinutes ?? 10) * (mood.shift < 0 ? 0.5 : 1)) + mood.extra);
      const val = st.value - mood.shift;
      if (mood.note) text += `KAPININ HÂLİ: ${mood.note} `;
      if (val < p.refuseBelow || (st.wanted && p.stance !== 'açık')) {
        (economy.strangerRefused ??= {})[sid] = now + REFUSE_DAYS * DAY_MIN;
        return {
          ok: false,
          minutes,
          text: `KAPI: ${getSettlementName(sid)} muhafızları seni sorguladıktan sonra içeri almadı (${minutes} dk). ${
            st.wanted ? 'Adın burada aranan biri olarak biliniyor; başındaki ödül ödenmeden kapı sana açılmaz.' : st.value >= p.refuseBelow ? `Bu günlerde kapı yabancılara sıkı: ${mood.note}` : 'Burada adın kötüye çıkmış.'
          }${st.exile ? ` Yanındaki ${st.exile.name} de işini zorlaştırdı.` : ''} Kapıda kalabilir ya da uzaklaşabilirsin; içerideki hiçbir hizmetten (pazar, han, iş, lonca) yararlanamazsın.`,
        };
      }
      status = val >= p.fullAt ? 'kabul' : 'gözetim';
      const heard = heardOfPlayer(economy, sid, now);
      text += `KAPI: ${p.stance === 'açık' && mood.shift <= 0 ? `muhafızlar kısa bir bakışla geçirdi (${minutes} dk)` : `${minutes} dakika sorgulandın`}. ${
        st.sponsor ? `${st.sponsor} sana kefil oldu. ` : ''
      }${heard ? `Muhafızlardan biri seni süzüp duyduğunu hatırladı: "${heard}" ` : ''}${st.patrol >= 3 ? 'Sınır devriyesi senin hakkında iyi söz göndermişti; muhafızlar bunu biliyordu. ' : st.patrol <= -3 ? 'Sınır devriyesi senden kuşkulandığını haber vermişti; sorular sertleşti. ' : ''}${st.faction >= 5 ? 'Adını duymuşlar; bu, sorguyu kısalttı. ' : st.faction <= -5 ? 'Adın burada hoş anılmıyor; sorular sertleşti. ' : ''}${
        st.exile ? `${st.exile.name} yüzünden muhafızlar daha da sertti. ` : ''
      }${
        status === 'kabul' ? 'Serbestçe girmene izin verildi.' : p.watcher ? `Gözetim altında içeri alındın; yanına bir gözcü verildi (${p.watcher}).` : 'İçeri alındın, ama yerliler gözlerini senden ayırmıyor.'
      } `;
    } else {
      // Kapısız yerleşim ya da kapıdan başka bir yerden içeri getirildi (ör. yaralı taşındı)
      status = st.value >= p.fullAt ? 'kabul' : 'gözetim';
    }
    setStatus(economy, sid, status);
  } else if (status === 'gözetim' && st.value >= p.fullAt) {
    setStatus(economy, sid, 'kabul');
    text += 'Artık sana güveniyorlar: gözcü yanından ayrıldı. ';
  }
  const need = placeNeed(sid, to);
  if (st.value < need) {
    return {
      ok: false,
      minutes,
      text: `${text}MEKÂN: ${toName} yabancılara kapalı; ${
        status === 'gözetim' && p.watcher ? 'gözcün yolunu kesti' : p.gate ? 'kapıdakiler seni içeri almadı' : 'yerliler seni oraya sokmadı'
      }. Buraya girebilmek için bu yerleşimde daha çok güven kazanman gerekiyor (iş görmek, yardım etmek ya da güvenilir bir yerlinin kefil olması).`,
    };
  }
  return { ok: true, minutes, text };
}

/** Anlatıcı için: yerleşimin içindeyken yabancı durumu */
export function describeStranger(economy: WorldEconomyState, sid: SettlementId, atEntry: boolean, party: Companionish[]): string[] {
  const p = strangerPolicy(sid);
  if (!p) return [];
  const st = standingIn(economy, sid, party);
  const status = strangerStatus(economy, sid);
  const lines = [`YABANCIYA TUTUM: ${p.summary}${p.races ? ` ${p.races}` : ''}`];
  if (isHeldAtGate(economy, sid)) {
    lines.push('KAPIDAN ÇEVRİLDİN: muhafızlar seni içeri almadı; pazar, han, iş ve lonca sana kapalı. Ancak bir kefil bulursan ya da ünün düzelirse yeniden denenebilir.');
  } else if (!status && p.gate && atEntry) {
    lines.push(
      `KAPIDASIN, HENÜZ İÇERİ ALINMADIN: ${p.gate} Muhafızlar seni sorgulamadan geçirmez; sorgunun sonucuna, oyuncu içerideki bir mekâna gitmek isteyince ("mekan" eylemi) motor karar verir. Sonucu önceden söyleme.`
    );
  } else if (status === 'gözetim') {
    lines.push(`GÖZETİM ALTINDASIN: ${p.watcher ?? 'yerliler gözlerini üzerinden ayırmıyor'}.`);
  }
  const locked = Object.entries(p.places)
    .filter(([, need]) => st.value < (need ?? 0))
    .map(([lm]) => WALLED_CITIES.find((c) => c.id === sid)?.landmarks.find((l) => l.id === lm)?.name ?? lm);
  if (locked.length) lines.push(`SANA HENÜZ KAPALI MEKÂNLAR: ${locked.join(', ')} (gitmek istersen kapıdakiler ya da gözcün durdurur).`);
  if (st.exile) lines.push(`DİKKAT: ${st.exile.note}`);
  if (st.wanted) lines.push('ARANIYORSUN: bu yerleşimde başına ödül konmuş; muhafızlar ve yerliler seni tanırsa yakalamaya çalışır.');
  if (st.faction >= 5) lines.push('Bu yerleşimin halkı adını iyi işlerinle duymuş; yabancı muamelesi hafifliyor.');
  else if (st.faction <= -5) lines.push('Bu yerleşimin halkı adını kötü bir işle duymuş; soğuk ve kuşkulu davranırlar.');
  return lines;
}

/** Anlatıcı için: dışarıdayken yakındaki yerleşimlerin yabancıya bakışı (yerliler bilir) */
export function strangerLore(sid: SettlementId): string | null {
  const p = strangerPolicy(sid);
  return p ? `${getSettlementName(sid)} (${p.stance}): ${p.summary}` : null;
}
