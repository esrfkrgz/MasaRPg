import { beatIntent, type Beat, type BeatState } from './beats';
import { plain } from './intent';

/**
 * Baş başa sahne (+18 modu): yakınlaşma kabul edilince tek cevapta bitmez, beats.ts ile adım adım ilerler.
 *
 * Açık anlatım izni moda değil bu sahneye bağlıdır: anlatıcı izni yalnızca motor sahneyi açtıysa ve o tur
 * bütün denetimlerden geçtiyse alır (party.ts nightNow). Her adımda karşıdaki de kendi kararını verir.
 */

export type NightStep = 0 | 1 | 2 | 3 | 4;

export interface Night extends BeatState<NightStep> {
  step: NightStep;
  /** Yoldaş kimlikleri; ahlaksız teklifte boştur */
  ids: string[];
  /** Teklifi yapan (yoldaş kaydı olmayan yetişkin) */
  guest?: { name: string; by: string; age: number; ask: string; same?: boolean };
  /** Bu adımda geçen tur */
  turns: number;
  at: number;
  /** Başladığı yer; oradan ayrılınca biter */
  spot: string;
  /** Karşıdakinin bu turdaki kararı */
  pace?: 'devam' | 'yavasla';
  /** Son karşılık; bir tur anlatılır ve sahne kapanır */
  close?: string;
  /** Kapanış bir geri çekilme mi (o turda açık anlatım yoktur) */
  stopped?: boolean;
}

const STEPS: Record<NightStep, Beat> = {
  0: {
    niyet: 'Baş başa, gözden uzak bir yere geçerler. Yakınlaşır, öper, dokunur; ne istediğini kendi huyuyla söyler ve oyuncunun da isteyip istemediğini sorar.',
    yok: 'soyunma, sevişme',
    options: ['Onu öpüp kendime çekerim.', 'Ne istediğini sorarım.'],
  },
  1: {
    niyet: 'Soyunurlar ve birbirlerinin bedenini keşfederler; hoşuna gideni gösterir ya da ister.',
    yok: 'sevişmenin kendisi, sonrası',
    options: ['Acele etmeden dokunmayı sürdürürüm.', 'Neyin hoşuna gittiğini sorarım.', 'Onu kendime çekip devam ederim.'],
  },
  2: {
    niyet: 'Sevişirler; bu turda yeni bir an, yeni bir konum ya da istek olur, öncekini yinelemez.',
    yok: 'doruk, sonrası',
    options: ['Onun istediği gibi devam ederim.', 'Yavaşlayıp gözlerine bakarım.', 'Kendimi bırakır, sona yaklaşırım.'],
  },
  3: {
    niyet: 'Doruğa ulaşırlar.',
    yok: 'uyku, sabah, ayrılık',
    options: ['Ona sarılırım.', 'Nasıl olduğunu sorarım.'],
  },
  4: {
    niyet: 'Sonrası: soluklanırlar; bu gecenin onun için ne olduğunu huyuna göre bir sözle ya da şakayla belli eder.',
    yok: 'verilmemiş sözler, yeni bir iş',
    options: ['Yanında uzanıp kalırım.', 'Ona iyi geceler dilerim.'],
  },
};

export const nightOptions = (n: Night): string[] => (n.close == null ? (STEPS[n.step].options ?? []) : []);

const FINISH = /\b(sona yaklas|doru[kg]|bosal|kendimi birak|dayanam)/;
const SLOW = /\b(yavas|acele etme|boyle kal|surdur|neyin hosuna|ne istedigini)/;

/** Oyuncu karşılık verince sahnenin geçeceği adım */
export function nextNight(n: Night, said: string): NightStep {
  const s = plain(said);
  if (n.step === 4 || SLOW.test(s)) return n.step;
  if (n.step === 2 && n.turns < 2 && !FINISH.test(s)) return 2;
  return (n.step + 1) as NightStep;
}

/** Yanındakilerin KARARLAR satırındaki niyeti */
export function nightIntent(n: Night, desire: string): string {
  if (n.close != null) return n.close;
  if (n.pace === 'yavasla') return 'YAVAŞLAMAK İSTER: bunu kendi ağzından söyler; olduğu yerde kalır, ileri gitmez. Oyuncunun buna uymasını bekler. En çok iki kısa cümle.';
  const b = STEPS[n.step];
  const deal = n.guest && n.step === 0 ? ` Anlaşılan şey: ${n.guest.ask}; bunun dışına çıkmaz.` : '';
  const own = desire && n.step > 0 && n.step < 3 ? ` Kendi isteği: ${desire}.` : '';
  // Adımda kalındıysa da sahne donmaz: aynı yerde yeni bir an
  if (n.reply && !n.reply.moved) return `Önce oyuncunun yaptığına ya da sorduğuna kendi huyuyla karşılık verir. Aynı yerde kalırlar ama yeni bir an olur; önceki cümleler yinelenmez.${own} En çok iki kısa cümle konuşur, sonra oyuncuyu bekler. HENÜZ YOK: ${b.yok}.`;
  return `${beatIntent(b, n)}${deal}${own}`;
}

const SEXUAL = /\b(sevis\w*|seks\w*|sex\w*|orgazm\w*|bosal\w*|(benimle|seninle|onunla) yat\w*|ciplak\w*|meme(si|leri|ler)\w*|kalca(si|lari)\w*|yarrak\w*|amin[ai]\b|opus\w*|soyun\w*|soyar\w*)/;
/** ı ile i burada ayrı kalmalı ("sıkıyorum" başka bir şeydir) */
const CRUDE = /(^|[^a-zçğıöşü])sik(iyor|er|mek|eyim|iş)/;
/** Oyuncunun yazdığı cinsel ya da tensel bir şey mi (yanında yetişkin olmayan biri varken hiç işletilmez) */
export const isSexual = (text: string) => SEXUAL.test(plain(text)) || CRUDE.test(text.toLocaleLowerCase('tr'));

const EXPLICIT = /\b(sevis(iyor|ti|me|ir)\w*|orgazm\w*|bosal(iyor|di|ma|ir)\w*|yarrak\w*|meme(si|leri|ler)\w*|kalca(si|lari)\w*|penis\w*|vajina\w*|klitoris\w*)/;
/** Yalnızca açık sahnede geçebilecek bir cümle mi */
export const isExplicit = (text: string) => EXPLICIT.test(plain(text)) || CRUDE.test(text.toLocaleLowerCase('tr'));

const ASKS_NIGHT = /\b(sevis(mek|elim|iyor|ir|eyim)|(benimle|seninle|onunla) yat(mak|alim|ar|iyor|sana))/;
export const asksNight = (s: string) => ASKS_NIGHT.test(s);
