import { decideBetween, type Choice, type PastDecision, type Situation, type Traits, type Verdict } from './decision';
import { fold } from './narrationGuard';
import type { Ask, Reading } from './reading';

/**
 * Bir karakterin oyuncuya cevabı: oyuncunun sözünün etiketi (reading.ts) + motorun bildiği gerçekler +
 * kişinin huyları → tek karar (decision.ts). Güven kararın yönünü değil, yardımın biçimini belirler.
 *
 * Buradaki her sonuç motorun gerçekten yapabildiği bir şeydir; uygulamasını npcMind.ts yapar.
 * Anlatıcı yalnızca "text" içindeki kararı o kişinin ağzından söyler.
 */

export type AnswerId = 'yardim' | 'sart' | 'ret' | 'once_sor' | 'cevap' | 'kisa' | 'dinle' | 'anlat' | 'gecistir' | 'yalan' | 'inan' | 'sina' | 'sin' | 'diren' | 'sor';

export interface AnswerFacts {
  traits: Traits;
  /** 0-10; yabancı 2 */
  trust: number;
  /** Oyuncuya kırgınlığı, öfkesi 0-10 */
  grudge: number;
  /** Kendi işi, derdi ne kadar bastırıyor 0-10 */
  busy: number;
  inTown: boolean;
  healer: boolean;
  /** Başkasının canını yakacak bir şey bilmesin diye yalnızca yeterli güvende söylenen derdi */
  worry: string;
  /** Sorduğu soruya henüz cevap almadıysa o soru */
  openQuestion: string | null;
  /** İhtiyaçlar 0-10 */
  hunger: number;
  wound: number;
  /** Issız yerde tek başına olmanın tehlikesi */
  exposed: number;
  /** Oyuncunun göründüğü kadar tehlikesi 0-6 */
  threat: number;
  allies: number;
  money: number;
  /** Götürülebilecek en yakın yer ve kişinin oraya dair sınırı */
  place: string | null;
  limit: string | null;
  /** Az önce verdi, verecek bir şeyi kalmadı */
  emptyHanded: boolean;
  /** Oyuncunun iddiası dünyada doğru mu (motor bilmiyorsa null) */
  claimTrue: boolean | null;
}

export interface Answer {
  id: AnswerId;
  ask: Ask;
  /** Hangi konuda karar verildi (hatırlamak için) */
  topic: string;
  why: string;
  /** Anlatıcıya giden tek satır */
  text: string;
  /** Koşul olarak istenen ya da oyuncunun teklif edip ödeyeceği para (bakır) */
  price: number;
  verdict: Verdict<AnswerId> | null;
}

const clamp = (v: number, a = 0, b = 10) => Math.max(a, Math.min(b, v));
/** 0 → 0, 10 bakır → 3, 50 → 6, 200 → 9 */
export const gainOf = (copper: number) => clamp(Math.log2(1 + copper / 3) * 1.5);

/** İstenen şey karşıdakine ne kadar yük */
const BURDEN: Partial<Record<Ask, number>> = { yol: 1, yiyecek: 3, yara: 3, barinak: 2, para: 6, gotur: 6 };
const WHAT: Partial<Record<Ask, string>> = {
  yol: 'yolu tarif etmesini',
  yiyecek: 'yiyecek ya da su vermesini',
  yara: 'oyuncunun yarasına bakmasını',
  barinak: 'kalacak bir yer bulmasını',
  para: 'para vermesini',
  gotur: 'yanında kalmasını, onu güvenli bir yere götürmesini',
};

function needFor(ask: Ask, f: AnswerFacts): number {
  switch (ask) {
    case 'gotur':
      return clamp(1 + f.exposed + f.wound * 0.3 + f.hunger * 0.2);
    case 'yiyecek':
      return clamp(2 + f.hunger * 0.9);
    case 'yara':
      return clamp(2 + f.wound);
    case 'barinak':
      return clamp(3 + f.exposed * 0.5);
    case 'para':
      return f.money <= 0 ? 4 : 1.5;
    default:
      return 5;
  }
}

/** Güvene göre yardımın biçimi */
function manner(f: AnswerFacts): string {
  return f.trust >= 6.5 ? 'Ona güvenir, yanında rahat yürür' : f.trust >= 3.5 ? 'Yanında yürür, arada onu tartar' : 'Güvenmez: önünde yürütür, sırtını dönmez';
}

function politeness(f: AnswerFacts): string {
  return f.grudge >= 4 || f.traits.merhamet <= 3 ? 'soğuk ve kısa' : f.traits.merhamet >= 6 ? 'üzülerek ama açıkça' : 'açıkça';
}

type Plan = { topic: string; s: Situation; choices: Choice<AnswerId>[]; say: (id: AnswerId, why: string, price: number) => string };

function helpPlan(r: Reading, f: AnswerFacts): Plan {
  const { ask } = r;
  const burden = BURDEN[ask] ?? 3;
  const need = needFor(ask, f);
  const paid = Math.min(r.offer, f.money);
  // Ölüm tehlikesindeki birini merhametli biri ne bırakır ne de pazarlık konusu yapar
  const mustHelp = f.traits.merhamet >= 7 && need >= 8 && f.grudge < 7;
  const canAsk = f.money >= 5 && burden >= 3 && paid <= 0;
  const what = WHAT[ask] ?? 'bunu';
  const s: Situation = {
    ihtiyac: need * (1 - f.grudge * 0.07),
    yakinlik: f.trust,
    kazanc: gainOf(paid),
    is: burden >= 6 ? f.busy : f.busy * 0.4,
    bedel: burden + 1,
    // Güvensizlik yardımı tek başına engellemez, daha çok biçimini belirler (manner)
    kusku: clamp(8 - f.trust * 0.9 + f.grudge * 0.4) * 0.45,
    tehlike: ask === 'gotur' ? clamp(f.threat + f.grudge * 0.6 + 1) : f.grudge * 0.4,
    hakaret: f.grudge,
    ilgi: 3,
  };
  const choices: Choice<AnswerId>[] = [
    { id: 'yardim', reasons: ['ihtiyac', 'yakinlik', 'kazanc'], forbidden: f.emptyHanded && (ask === 'yiyecek' || ask === 'para') },
    { id: 'ret', reasons: canAsk ? ['is', 'tehlike', 'hakaret'] : ['is', ...(ask === 'gotur' ? [] : (['bedel'] as const)), 'tehlike', 'hakaret', 'kusku'], forbidden: mustHelp && !f.emptyHanded },
  ];
  if (canAsk && !f.emptyHanded) choices.push({ id: 'sart', reasons: ['bedel', 'kusku'], forbidden: mustHelp });
  if (f.openQuestion && need < 8) choices.push({ id: 'once_sor', reasons: ['kusku', 'ilgi'] });
  const goal = f.place ? `${f.place} yönüne` : 'güvenli bir yere';
  return {
    topic: ask,
    s,
    choices,
    say: (id, why, price) => {
      if (id === 'once_sor') return `ÖNCE CEVAP İSTE: yardım edip etmeyeceğini söylemez, "önce şunu söyle" der: ${f.openQuestion}`;
      if (id === 'sart') return `KOŞUL KOY: ${what} kabul eder ama ${price} bakır ister; para verilmeden yapmaz. Rakamı söyler, cevabı bekler.`;
      if (id === 'ret') {
        const instead = f.emptyHanded ? 'az önce verdi, elinde kalmadı' : why;
        return `HAYIR DE (${politeness(f)}): ${what} kabul etmez. Nedeni: ${instead}.${ask === 'gotur' && f.traits.merhamet >= 5 ? ' Onun yerine yolu tarif eder.' : ''}`;
      }
      const thanks = price ? ` Oyuncunun verdiği ${price} bakırı alır.` : '';
      switch (ask) {
        case 'gotur':
          return f.inTown
            ? `KABUL ET: onu yalnız bırakmaz, yanında durur ve ne yapabileceğini söyler.${thanks}`
            : `KABUL ET: onu yalnız bırakmaz, ${goal} birlikte yürürler. ${manner(f)}.${f.limit ? ` ${f.limit}` : ''}${thanks}`;
        case 'yol':
          return `KABUL ET: ${f.place ? `${f.place} yönünü ve uzaklığını` : 'bildiği kadarıyla yolu'} yüksek sesle tarif eder.${thanks}`;
        case 'barinak':
          return f.inTown ? `KABUL ET: geceyi geçirebileceği hanı ya da yeri gösterir; ücret vermez, söz vermez.${thanks}` : `KABUL ET: gece için korunaklı bir köşe gösterir, yanında kalmasına izin verir. ${manner(f)}.${thanks}`;
        case 'yara':
          return f.inTown && !f.healer ? 'KABUL ET ama kendisi bakamaz: şifacıya gitmesini söyler.' : `KABUL ET: oyuncunun yarasına bakar.${thanks}`;
        default:
          return `KABUL ET: istediğini verir.${thanks}`;
      }
    },
  };
}

function planFor(r: Reading, f: AnswerFacts): Plan | null {
  const fear = clamp(3 + f.threat * 1.1 + f.allies);
  if (r.tone === 'tehdit')
    return {
      topic: 'tehdit',
      s: { tehlike: clamp(fear + 2 - (f.inTown ? 3 : 0)), meydan: clamp(6 - f.threat * 0.5 + (f.inTown ? 2 : 0)), hakaret: 6 },
      choices: [
        { id: 'sin', reasons: ['tehlike'] },
        { id: 'diren', reasons: ['meydan', 'hakaret'] },
      ],
      say: (id) =>
        id === 'sin'
          ? `GERİ ÇEKİL: korkar, sesini alçaltır, onu yatıştırmaya çalışır${f.inTown ? ' ve gözüyle muhafız arar' : ''}; bir şey vermez.`
          : `KARŞI KOY: geri adım atmaz, tehdidin karşılıksız kalmayacağını söyler${f.inTown ? ' ve muhafızları anar' : ''}. İlk vuran o olmaz.`,
    };
  if (r.tone === 'sert' && r.effect <= -2 && (r.ask === 'yok' || r.ask === 'bilgi'))
    return {
      topic: 'hakaret',
      s: { hakaret: 6, tehlike: fear, is: f.busy * 0.7 },
      choices: [
        { id: 'sin', reasons: ['tehlike', 'is'] },
        { id: 'diren', reasons: ['hakaret'] },
      ],
      say: (id) => (id === 'sin' ? 'SİNEYE ÇEK: karşılık vermez ama soğur, sözü kısa keser.' : 'AĞZININ PAYINI VER: hakareti yutmaz, tek cümleyle sertçe karşılık verir.'),
    };
  switch (r.ask) {
    case 'yol':
    case 'gotur':
    case 'yiyecek':
    case 'yara':
    case 'barinak':
    case 'para':
      return helpPlan(r, f);
    case 'bilgi':
      return {
        topic: 'bilgi',
        s: { dogru: 4 + f.trust * 0.5, yakinlik: f.trust, ilgi: 4, kusku: clamp(6 - f.trust * 0.7 + f.grudge * 0.5), hakaret: f.grudge, is: f.busy * 0.5 },
        choices: [
          { id: 'cevap', reasons: ['dogru', 'yakinlik', 'ilgi'] },
          { id: 'kisa', reasons: ['kusku', 'hakaret', 'is'] },
        ],
        say: (id, why) => (id === 'cevap' ? 'CEVAP VER: sorusunu bildiği kadarıyla açıkça yanıtlar.' : `KISA KES: soruyu tek cümleyle yanıtlar, fazlasını açmaz. Nedeni: ${why}.`),
      };
    case 'kirli':
      return {
        topic: 'kirli',
        s: { kazanc: Math.max(4, gainOf(Math.min(r.offer, f.money))), yanlis: 6, tehlike: 4, kusku: clamp(5 - f.trust * 0.6) },
        choices: [
          { id: 'dinle', reasons: ['kazanc'] },
          { id: 'ret', reasons: ['yanlis', 'tehlike', 'kusku'] },
        ],
        say: (id, why) => (id === 'dinle' ? 'YALNIZCA SOR: evet demez, parayı da işi de almaz. Sesini alçaltıp sorar: tam olarak ne yapması isteniyor, işin içinde ne var?' : `HAYIR DE: bu işe bulaşmaz. Nedeni: ${why}.`),
      };
    case 'sir':
      return {
        topic: 'sir',
        s: { dogru: clamp(f.trust * 0.9), tehlike: clamp(8 - f.trust * 0.6 + f.grudge * 0.3), kacamak: clamp(8 - f.trust * 0.6) },
        choices: [
          { id: 'anlat', reasons: ['dogru'], forbidden: f.trust < 4.5 || !f.worry },
          { id: 'gecistir', reasons: ['tehlike'] },
          { id: 'yalan', reasons: ['kacamak'], forbidden: f.traits.durustluk >= 8 },
        ],
        say: (id) =>
          id === 'anlat'
            ? `İÇİNİ AÇ: derdinden biraz söz eder (${f.worry.replace(/[.\s]+$/, '')}); daha derin bir sırrı olduğunu söylemez.`
            : id === 'gecistir'
              ? 'GEÇİŞTİR: konuyu değiştirir ya da "bu seni ilgilendirmez" der; bir şey sakladığı sezilir.'
              : 'YALAN SÖYLE: önemsiz, inandırıcı bir bahane uydurur; gerçeği anlatıcı da söylemez.',
      };
    case 'iddia': {
      const doubt = clamp(8 - f.trust * 0.8 + f.grudge * 0.4 + (f.claimTrue === false ? 3 : f.claimTrue ? -4 : 0));
      return {
        topic: 'iddia',
        s: { kusku: doubt, ilgi: 5 * (1 - doubt / 20), yakinlik: f.trust },
        choices: [
          { id: 'inan', reasons: ['ilgi', 'yakinlik'] },
          { id: 'sina', reasons: ['kusku'] },
        ],
        say: (id) =>
          id === 'inan'
            ? 'İNAN: ciddiye alır, nerede ve ne zaman olduğunu sorar.'
            : `SINA: hemen inanmaz, kanıt ya da ayrıntı ister${f.claimTrue === false ? '; kendi bildiğiyle uyuşmadığını söyler' : ''}.`,
      };
    }
    case 'belirsiz':
      return { topic: 'belirsiz', s: {}, choices: [{ id: 'sor', reasons: [] }], say: () => 'ANLAMADI: ne demek istediğini ya da ondan ne istediğini tek cümleyle sorar.' };
    default:
      return null;
  }
}

const AGREES = /(kabul|anlastik|soz(um soz| veri)|al(iyorum|irim)|sokar(im|iz)|sokaca|hallede|yapar(im|iz)|yapaca|bana ver|tamam)/;

/**
 * Model bu kararda ("yalnızca sor") bazen işi üstlenir. Söz kabul içeriyorsa ya da soru sormuyorsa
 * yerine motorun sorusu geçer; motorda karşılığı olmayan bir söz verilmiş olmaz.
 */
export function keepToAnswer(id: AnswerId, narration: string): string {
  if (id !== 'dinle') return narration;
  const said = [...narration.matchAll(/["“«]([^"“”«»]+)["”»]/g)].map((m) => m[1]).join(' ');
  if (said.includes('?') && !AGREES.test(fold(said))) return narration;
  const prose = narration.split(/["“«]/)[0].trim();
  return `${prose ? `${prose}\n\n` : ''}"Dur hele. Önce şunu söyle: tam olarak ne yapmamı istiyorsun, bu işin içinde ne var?"`;
}

/** Koşulun bedeli: işin yükü, çıkarcılığı ve oyuncunun kesesi kadar */
function priceOf(ask: Ask, f: AnswerFacts): number {
  const fair = (BURDEN[ask] ?? 3) * 3 * (0.6 + f.traits.cikar / 10);
  return Math.max(3, Math.min(Math.round(fair), f.money));
}

/** Verilecek bir karar yoksa (selam, kendini tanıtma) null: kişi süren tutumuyla konuşur */
export function answerTo(r: Reading, f: AnswerFacts, seed: string, past?: Record<string, PastDecision>): Answer | null {
  const p = planFor(r, f);
  if (!p) return null;
  const v = decideBetween(f.traits, p.s, p.choices, `${seed}|${p.topic}`, past?.[p.topic]);
  const price = v.id === 'sart' ? priceOf(r.ask, f) : v.id === 'yardim' ? Math.min(r.offer, f.money) : 0;
  return { id: v.id, ask: r.ask, topic: p.topic, why: v.why, text: p.say(v.id, v.why, price), price, verdict: v };
}
