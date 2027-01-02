import type { PlayerCharacter } from './character';
import type { Encounter } from './combat';
import { plain } from './intent';
import { hearAnswer } from './parley';
import { bountyIn, payBounty, prog, progressChanged } from './skills';

/**
 * Silah çekmiş devriyeyle konuşma: teslim olmak anlaşılır ve sahne biter.
 *
 * Teslim olan oyuncuya vurulmaz. Ödülü varsa bir kez sorulur: öder ya da üstündeki para cezaya sayılır.
 * Yabancıyı şehre götüren yerleşimlerde (custody.ts) karşılığı gözaltıdır; onu npcMind.ts başlatır.
 */

const NO = /\b(teslim olm(am|uyor\w*|aya\w*|ayi\w*)|(silahimi|kilicimi) (birakm\w*|indirm\w*|atm(am|iyor\w*|aya\w*)))\b/;
const YES =
  /\b(teslim ol\w*|pes ed\w*|(silah|kilic|yay|balta|bicag)\w* (yere )?(birak|at|indir|koy)\w*|eller\w* (havada|havaya|yukari|kaldir|uzat)\w*|diz cok\w*|karsi koym(am|uyor\w*|aya\w*)|direnm(em|iyor\w*|eye\w*)|sizinle gel\w*)/;

export function surrenders(said: string): boolean {
  const s = plain(said).replace(/['’]/g, '');
  return !NO.test(s) && (YES.test(s) || hearAnswer(said) === 'kabul');
}

/** Silahları çekili ama dövüş başlamamış devriye ya da ödül avcıları; ya da teslim olunca ceza soranlar */
export const atGunpoint = (e: Encounter | null): e is Encounter => !!e && e.kind === 'patrol' && !e.fighting && (e.hostile || e.surrendered != null);

const silver = (copper: number) => `${Math.max(1, Math.round(copper / 10))} gümüş`;

export interface ArrestResult {
  text: string;
  /** Sahne bitti, devriye gider */
  over?: boolean;
  /** Uyarılar tükendi */
  fight?: boolean;
}

/** Yerleşimin gözaltısı yoksa: teslim olunca ve sonrasında konuşulunca. Söz bunlardan değilse null */
export function arrestTurn(e: Encounter, c: PlayerCharacter, sid: string | null, said: string): ArrestResult | null {
  const a = hearAnswer(said);
  if (!a) return null;
  const due = Math.round(bountyIn(c, sid));
  if (e.surrendered == null) {
    if (!surrenders(said)) {
      // İkna etmeye çalışmak zar ister ("konus"); uyarıya aldırmamak ise bir yere kadar sürer
      e.stalled = (e.stalled ?? 0) + 1;
      if (e.stalled < 3) return null;
      return { text: 'SÖZ BİTTİ: sabırları tükenir, tek kısa söz söyler ve üstüne gelirler.', fight: true };
    }
    e.hostile = false;
    e.warnings = undefined;
    if (due <= 0) return { text: 'TESLİM ALIR: silahlarını indirirler, geldiği yöne dönmesini söyleyip yoldan çekilirler. Yeni bir şey istemez.', over: true };
    e.surrendered = 0;
    return { text: `TESLİM ALIR: silahlarını indirirler, oyuncuya vurmazlar. Tek soru sorar: başındaki ${silver(due)} ödülü şimdi ödeyecek mi?` };
  }
  if (a === 'soru' && e.surrendered < 1) {
    e.surrendered++;
    return { text: `Sorusuna kısaca cevap verir (suçu: ${prog(c).bounties.find((b) => b.sid === sid)?.reason ?? 'bilinmiyor'}); parayı beklediğini belli eder.` };
  }
  if (a !== 'yok' && a !== 'ret' && c.money >= due) {
    const paid = payBounty(c, sid!);
    if (bountyIn(c, sid) <= 0) return { text: `${paid} Parayı alır, hesabın kapandığını söyler ve gider.`, over: true };
  }
  const took = Math.min(c.money, due);
  const b = prog(c).bounties.find((x) => x.sid === sid);
  c.money -= took;
  if (b) b.amount -= took;
  progressChanged();
  return { text: `CEZA (motor): ${took > 0 ? `Üstündeki ${took} bakırı cezaya sayıp alırlar` : 'Üstünde alınacak para bulamazlar'}; kalan ${silver(due - took)} yerleşimin yönetimine ödenecek. Bunu söyler, uyarıp giderler.`, over: true };
}
