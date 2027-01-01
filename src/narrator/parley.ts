import { beatIntent, setBeat, turnBeat, type Beat, type BeatState, type Heard } from './beats';
import type { PlayerCharacter } from './character';
import type { Encounter } from './combat';
import { seeded } from './decision';
import { plain } from './intent';
import { itemByName } from './items';
import { intentsOf } from './options';
import { skillCheck, skillLevel } from './skills';

/**
 * Yol kesenle konuşma: düşman karşıda ama dövüş başlamamışken geçen her tur (haydut, kaçak, goblin…).
 *
 * Karşıdakinin tek somut amacı vardır. Oyuncu kabul edince, reddedince ya da pazarlık edince talep kapanır ve sahne
 * bir adım ilerler; aynı şey ikinci kez istenmez. Adımlar beats.ts ile yürür, sonucu (para, zar, salıverme) motor işler.
 * Amaçlar yalnızca mal, emek ve bilgidir; başka bir karşılık türü tanımlı değildir ve eklenmez.
 */

export type Aim = 'mal' | 'yuk' | 'haber';
/** 0: isteğini söyler · 1: kabul edilen iş başlar · 2: iş biter */
export type ParleyStep = 0 | 1 | 2;

export interface Parley extends BeatState<ParleyStep> {
  step: ParleyStep;
  aim: Aim;
  /** Oyuncu kaç kez karşı koydu, kaç kez oyaladı */
  refused: number;
  stalled: number;
  haggled?: boolean;
  /** Pazarlıkla istediği azaldı */
  half?: boolean;
  /** Bu tur motorun söylediği tek şey (zarın ya da üst aramanın sonucu) */
  note?: string;
}

export type Answer = 'kabul' | 'ret' | 'pazarlik' | 'yok' | 'soru' | 'diger';

const YIELDS =
  /^t[a]?mam\b|\b(peki|pekala|olur|kabul|anlastik|evet|ne istersen\w*|ne istiyorsan\w*|ne dersen\w*|dedigini|dediklerini|istediklerini|emredersin\w*|boyun eg\w*|diz cok\w*|itaat\w*|teslim ol\w*|basimi eg\w*|(takip|hizmet) ed\w*|pesinden|arkandan|arkasindan|yapacagim|yaparim|yapiyorum|veriyorum|veririm|verecegim|uzatirim|uzatiyorum|tasirim|tasiyorum|al hepsini|alin hepsini)\b/;
const REFUSES = /\b(hayir|asla|olmaz|vermem|vermiyorum|vermeyecegim|yapmam|yapmiyorum|yapmayacagim|istemiyorum|istemem|redded\w*|karsi koy\w*|direnirim|direniyorum|boyun egmem|diz cokmem|defol\w*|cekil yolumdan)\b/;
const EMPTY = /\b(hic ?bir sey\w* (yok|kalmadi)|bir seyim yok|(param|paramiz|yiyecegim|yemegim|azigim|esyam|degerli bir sey\w*) yok|ustumde (bir sey|hic ?bir sey)?\s?yok|elim(de)? bos|meteliksiz\w*|parasizim|cebim bos|kesem bos)\b/;
const HAGGLES = /\b(pazarlik\w*|anlasalim|anlasma|yarisi\w*|onun yerine|bunun yerine|karsiliginda|daha az\w*|birazini|bir kismini|baska bir sey (ver|yap)\w*)\b/;
const ASKS = /\?|\b(ne istiyorsun\w*|ne istedig\w*|kimsin\w*|kimsiniz|neden|niye|nicin|nereye|nereden|ne yapacak\w*|ne yapmam|ne olacak|ne kadar|sorarim|soruyorum)\b/;

/** Oyuncunun sözü ya da hareketi talebe ne cevap veriyor. Dövüş, kaçış ve saklanma söz değildir: null */
export function hearAnswer(said: string): Answer | null {
  const its = intentsOf(said);
  if (its.has('saldir') || its.has('kac') || its.has('saklan')) return null;
  const s = plain(said).replace(/['’]/g, '');
  if (EMPTY.test(s)) return 'yok';
  if (HAGGLES.test(s)) return 'pazarlik';
  if (REFUSES.test(s)) return 'ret';
  // "Tamam ama ne istiyorsun?" hem boyun eğer hem sorar: soruya cevap verilir, iş sonraki tura kalmaz
  if (YIELDS.test(s)) return 'kabul';
  if (ASKS.test(s)) return 'soru';
  return 'diger';
}

const food = (c: PlayerCharacter) => c.inventory.some((x) => itemByName(x)?.kind === 'yiyecek');
export const hasLoot = (c: PlayerCharacter) => c.money > 0 || food(c);
const hurtBadly = (c: PlayerCharacter) => c.hp < c.maxHp * 0.5;

/** Eli boş birinden istenecek iş: yaralıya yük taşıtılmaz, haber sorulur */
function otherAim(e: Encounter, c: PlayerCharacter): Aim {
  if (hurtBadly(c)) return 'haber';
  if (e.kind === 'goblin') return 'yuk';
  return e.foes.length > 1 && seeded(`${e.demand!.mindId}/amac`) < 0.6 ? 'yuk' : 'haber';
}

export function parleyOf(e: Encounter): Parley {
  const d = e.demand!;
  return (d.parley ??= { step: 0, cue: 'yeni', aim: 'mal', refused: 0, stalled: 0 });
}

/** Dövüş başlamamış, bir şey isteyen biri karşısında mı */
export const parleying = (e: Encounter | null): e is Encounter => !!e?.demand && e.hostile && !e.fighting;

function wants(e: Encounter, p: Parley): { ask: string; why: string } {
  const gob = e.kind === 'goblin';
  const pair = e.foes.length > 1;
  if (p.aim === 'mal') {
    return gob
      ? { ask: p.half ? 'yemeğini ya da paranı, ikisinden birini' : 'yemeğini ve parlak şeylerini', why: 'kampta karınları aç' }
      : { ask: p.half ? 'kesendekinin bir kısmını; azığın sende kalır' : 'kesendeki paranın çoğunu ve azığını', why: 'yoldan geçenlerden geçiniyor' };
  }
  if (p.aim === 'yuk') {
    return gob
      ? { ask: `yakındaki çalının dibine ${p.half ? 'bir kucak' : 'birkaç kucak'} odun taşımanı`, why: 'kamp ateşi için odun lazım, kendileri taşımaya üşeniyor' }
      : { ask: `az ötedeki çukurda duran ${p.half ? 'küçük çuvalı' : 'iki ağır çuvalı'} kayalığın arkasına taşımanı`, why: `çuvallar yol kenarında göze batıyor${pair ? ', yandaşı da gözcülük yapmak zorunda' : ''}` };
  }
  return gob
    ? { ask: 'buralarda silahlı adam görüp görmediğini', why: 'devriyeden korkuyorlar' }
    : { ask: 'yolda silahlı bir devriye ya da yüklü bir kervan görüp görmediğini', why: 'yakalanmak istemiyor, sıradaki işini de buna göre seçecek' };
}

/** Sahnedeki ötekilerin bu adımda yaptığı (arkadaki adam unutulmasın) */
function others(e: Encounter, p: Parley): string {
  const n = e.foes.filter((f) => f.state === 'ayakta').length - 1;
  if (n < 1) return '';
  const who = e.kind === 'goblin' ? `öteki ${n} goblin` : 'yandaşı';
  return [`${who} arkanda durup yolu kapatıyor`, `${who} yolu gözlüyor`, `${who} silahını indirip öne geçiyor`][p.step];
}

export function parleyBeat(e: Encounter): Beat {
  const p = parleyOf(e);
  const w = wants(e, p);
  const act = others(e, p);
  const calm = 'vurmak, yeni yara, sadakat yemini, kölelik, hizmet sözü';
  if (p.step === 0) {
    const yields = p.aim === 'haber' ? 'Yolda gördüklerimi anlatırım.' : p.aim === 'yuk' ? 'Tamam, taşırım derim.' : 'İstediklerini veririm.';
    return {
      niyet: `Tek bir şey ister: ${w.ask}. Yaparsa gideceğini, yapmazsa zor kullanacağını birer kısa sözle söyler.`,
      hareket: act,
      yok: calm,
      options: [yields, p.haggled ? 'Bunu neden istediğini sorarım.' : 'Pazarlık etmeyi denerim.', 'Hayır, yapmam derim.', 'Kaçmaya çalışırım.'],
    };
  }
  if (p.step === 1) {
    return {
      niyet: `Kabul edilen iş başlar (${p.half ? 'küçük yük' : 'yük'}): nereden alıp nereye bırakacağını gösterir. Yeni bir şey istemez, tehdidini yinelemez.`,
      hareket: act,
      yok: `${calm}, işin bittiği`,
      options: ['Yükü sırtlayıp taşırım.', 'Taşırken bunların ne olduğunu sorarım.', 'Dikkati dağılınca kaçmaya çalışırım.'],
    };
  }
  return { niyet: 'İş bitti.', hareket: act };
}

export interface ParleyResult {
  /** KARARLAR satırındaki niyet */
  text: string;
  /** Sahne bitti: mal el değiştirdi ya da oyuncu salındı */
  over?: 'verdi' | 'salindi' | 'vazgecti';
  /** Söz tükendi, dövüş başladı */
  fight?: boolean;
  dice?: { text: string; success: boolean };
  minutes?: number;
}

const HEARD: Heard = { rude: false, care: false, asksName: false, wantsLesson: false, attends: true, refuses: false };

/** Tur başına bir kez. Söz konuşma değilse (saldırı, kaçış) null: onu dövüş kuralları işler */
export function parleyTurn(e: Encounter, c: PlayerCharacter, said: string, now: number): ParleyResult | null {
  const p = parleyOf(e);
  p.note = undefined;
  if (!said) {
    turnBeat(p, null, (x) => x);
    return null;
  }
  const a = hearAnswer(said);
  if (!a) return null;
  const go = (step: ParleyStep): ParleyResult => {
    setBeat(p, step);
    turnBeat(p, HEARD, (x) => x);
    return { text: parleyIntent(e) };
  };
  const release = (how: string, minutes = 0): ParleyResult => ({
    text: `${how} Kısa bir son söz söyler ve gider; yeni bir şey istemez, tehdit etmez.`,
    over: 'salindi',
    minutes,
  });
  const pass = (note: string): ParleyResult => {
    p.note = note;
    turnBeat(p, HEARD, (x) => x);
    return { text: parleyIntent(e) };
  };

  // İş sürerken: taşımayı bırakmadıkça iş biter ve söz tutulur
  if (p.step > 0 && a !== 'ret' && a !== 'pazarlik') {
    if (a === 'soru') return pass(`Sorusuna kısa ve açık cevap verir (bildiği: ${wants(e, p).why}); sonra işe devam etmesini işaret eder.`);
    c.needs.yorgunluk = Math.min(100, c.needs.yorgunluk + (p.half ? 6 : 12));
    return release(`İŞ BİTTİ (motor): oyuncu yükü gösterilen yere taşıdı, yoruldu. ${e.kind === 'goblin' ? 'Goblinler' : 'Karşısındaki'} sözünü tutar ve onu salar.`, p.half ? 20 : 40);
  }

  if (a === 'soru') {
    const w = wants(e, p);
    // Sorunun cevabı talebin kendisidir; duyduktan sonra oyalanma sayılmaz
    return pass(`Oyuncunun sorusuna açık cevap verir: istediği ${w.ask}; nedeni: ${w.why}. Sorulan başka bir şeyse onu cevaplar.`);
  }

  if (a === 'yok' && p.aim === 'mal') {
    if (hasLoot(c)) {
      // Yalan: üstünü arar
      const chk = skillCheck(c, 'ikna', 'karizma', 13, now, { label: 'Üstünde bir şey olmadığına inandırma' });
      if (!chk.ok) return { ...pass('Oyuncuya inanmaz, üstünü yoklar ve saklı olanı bulur; alaycı bir söz söyler.'), over: 'verdi', dice: chk.log };
      p.aim = otherAim(e, c);
      return { ...go(0), dice: chk.log };
    }
    p.aim = otherAim(e, c);
    const r = go(0);
    p.note = 'Üstüne bakar ve gerçekten bir şey olmadığını görür; malını istemekten vazgeçer.';
    return { ...r, text: parleyIntent(e) };
  }

  if (a === 'kabul' || (a === 'yok' && p.aim !== 'mal') || (a === 'diger' && p.aim === 'haber')) {
    if (p.aim === 'mal') {
      if (hasLoot(c)) return { text: '', over: 'verdi' };
      p.aim = otherAim(e, c);
      const r = go(0);
      p.note = 'Oyuncu boyun eğdi ama üstünde alınacak bir şey yok. Bunu görür, itaat istemeyi bırakır.';
      return { ...r, text: parleyIntent(e) };
    }
    if (p.aim === 'haber') {
      // "Tamam" demek haberin kendisi değildir: bir kez sorulur, sonra salınır
      if (a === 'kabul' && p.stalled === 0 && plain(said).split(' ').length <= 4) {
        p.stalled++;
        return pass('Oyuncu razı oldu; sorusunu bir kez, kısa ve somut sorar. Başka bir şey istemez.');
      }
      return release('Oyuncunun söylediğini dinler, kendi huyuna göre tartar ve yetinir; onu salar.');
    }
    // İş başlayınca gözleri yükte ve yoldadır: kaçmak kolaylaşır
    e.fleeDc = Math.max(6, e.fleeDc - 3);
    return go(1);
  }

  if (a === 'pazarlik' && !p.haggled) {
    p.haggled = true;
    const chk = skillCheck(c, 'ikna', 'karizma', (e.talkDc ?? 13) - 2, now, { label: 'Pazarlık' });
    p.half = chk.ok || p.half;
    const r = pass(chk.ok ? `Pazarlığı kabul eder, istediğini azaltır; yeni istediği: ${wants(e, p).ask}.` : 'Pazarlığı reddeder, nedenini bir sözle söyler; istediği değişmez.');
    return { ...r, dice: chk.log };
  }

  // Karşı koymak: önce sözün gücü, sonra son uyarı, sonra dövüş
  if (a === 'ret' || a === 'pazarlik') {
    p.refused++;
    const scare = skillLevel(c, 'gozdagi') > skillLevel(c, 'ikna');
    const chk = skillCheck(c, scare ? 'gozdagi' : 'ikna', 'karizma', e.talkDc ?? 13, now, { label: 'Karşı koyma' });
    if (chk.ok) return { ...release('VAZGEÇER: oyuncunun kararlılığını görür, uğraşmaya değmeyeceğine karar verir ve geri çekilir.'), over: 'vazgecti', dice: chk.log };
    if (p.refused >= 2) return { text: 'SÖZ BİTTİ: sabrı tükenir, tek kısa söz söyler ve silahını kaldırır. Henüz vurmaz; oyuncunun hamlesini bekle.', fight: true, dice: chk.log };
    return { ...pass('Reddedilince sertleşir, bir adım yaklaşır ve son kez uyarır; istediğini uzun uzun yinelemez.'), dice: chk.log };
  }

  // Ne kabul ne ret: bir kez bekler, sonra kendisi bir adım atar
  p.stalled++;
  if (p.stalled < 2) return pass('Oyuncunun yaptığına ya da dediğine tepki verir ve kısa bir cevap bekler.');
  p.stalled = 0;
  p.refused++;
  return p.refused >= 2
    ? { ...release('SIKILIR: oyuncudan bir şey çıkmayacağını anlar, yoldan ses gelmesinden çekinir ve çekilir.'), over: 'vazgecti' }
    : pass('Oyalandığını anlar: bir adım yaklaşır ve hemen karar vermesini ister.');
}

/** Anlatıcıya giden tek adımlık niyet */
export function parleyIntent(e: Encounter): string {
  const p = parleyOf(e);
  const b = parleyBeat(e);
  const tail = ' Söylediği tehdit tek ve tutarlı olur. Görünüşünü yeniden betimleme.';
  if (!p.note) return beatIntent(b, p) + tail;
  // Zarın ya da sorunun cevabı bu turun tek olayıdır; yeni talep yalnızca adım değiştiyse söylenir
  const next = p.reply?.moved ? ` Sonra: ${b.niyet}` : ' Önceki sözlerini yinelemez, yeni bir şey istemez.';
  return `${p.note}${next}${b.hareket ? ` ÖTEKİLER: ${b.hareket}.` : ''} En çok iki kısa cümle konuşur, sonra oyuncuyu bekler.${b.yok ? ` HENÜZ YOK: ${b.yok}.` : ''}${tail}`;
}
