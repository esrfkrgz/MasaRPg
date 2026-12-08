/**
 * Anlatı denetçisi: anlatıcının her yanıtı ekrana düşmeden önce kodla denetlenir.
 *
 * Kural tek yerde durur; ileride yeni bir anlatı sorunu görülürse buraya bir denetim eklenir:
 *  - tekrar: önceki anlatımlardan kopyalanmış cümleler (yerel modeller kendi eski cevabını kopyalar)
 *  - meta: oyunun iç işleyişinin anlatıya sızması (motor, olay zarı, DURUM, JSON, can -1 …)
 *  - sonuçsuz: oyuncu bir şey denedi ama anlatı yalnızca "yapabilirsin" diye öneride kaldı
 *
 * Sorun bulunursa anlatıcı bir kez daha, sorunlar ve kaçınılacak cümlelerle çağrılır.
 * İkinci deneme de olmazsa meta cümleler ayıklanır.
 */

export type GuardKind = 'tekrar' | 'meta' | 'sonucsuz' | 'uydurma';

export interface GuardIssue {
  kind: GuardKind;
  detail: string;
  /** Tekrar edilen ya da ayıklanacak cümleler */
  sentences?: string[];
}

export interface GuardContext {
  /** Oyuncu bu turda bir şey yazdı mı (motor notlarını anlatma turu değil) */
  playerActed: boolean;
  /** Anlatıcı zar istedi mi */
  hasDice: boolean;
  /** Anlatıcı motorun işleteceği bir eylem verdi mi */
  hasAction: boolean;
  /** Bu tura giden metin (oyuncunun eylemi ve motor notları): gelişmeleri yalnızca motor bildirir */
  engineText?: string;
}

/** Karakter gelişimi: beceri, yetenek, unvan, seviye yalnızca motorun notlarından gelir */
const GROWTH = /(beceri(n|si|leri)?[^.]{0,40}(gelişti|arttı|ilerledi|yükseldi)|yeni bir yetene(k|ğ)|yetene(k|ğ)(in)? (açıldı|kazandın)|unvan(ın)?[^.]{0,30}(kazandın|verdiler|aldın)|artık (bir )?usta(sın| oldun)|seviye atladın|ustalaştın)/i;
const GROWTH_NOTE = /(BECERİ|YETENEK|UNVAN|SEVİYE|USTALIK|İÇİNDEKİ GÜÇ|TARİF|USTA İŞİ)/;

export function inventedGrowth(text: string, ctx: GuardContext): string[] {
  if (GROWTH_NOTE.test(ctx.engineText ?? '')) return [];
  return splitSentences(text).filter((s) => GROWTH.test(s));
}

function fold(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/[çc]/g, 'c')
    .replace(/[ğg]/g, 'g')
    .replace(/[ıi]/g, 'i')
    .replace(/[öo]/g, 'o')
    .replace(/[şs]/g, 's')
    .replace(/[üu]/g, 'u')
    .replace(/â/g, 'a');
}

/** Metni cümlelere böl (tırnak içindeki konuşmalar da cümle sayılır) */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…])\s+(?=["'“‘(A-ZÇĞİÖŞÜ])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function words(s: string): string[] {
  return fold(s)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

function trigrams(ws: string[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + 2 < ws.length; i++) out.add(`${ws[i]} ${ws[i + 1]} ${ws[i + 2]}`);
  return out;
}

/** En az bu kadar kelimelik cümleler tekrar sayılabilir (kısa "Duruyorsun." gibi cümleler sayılmaz) */
const MIN_WORDS = 6;
/** Bir cümlenin üçlülerinin bu oranı eski bir cümlede varsa kopya sayılır */
const COPY_RATIO = 0.5;

/** Yeni anlatıdaki, son anlatımlardan kopyalanmış cümleler */
export function repeatedSentences(text: string, recent: string[]): string[] {
  const old = new Set<string>();
  for (const r of recent) for (const s of splitSentences(r)) for (const t of trigrams(words(s))) old.add(t);
  if (!old.size) return [];
  const out: string[] = [];
  for (const s of splitSentences(text)) {
    const ws = words(s);
    if (ws.length < MIN_WORDS) continue;
    const tg = trigrams(ws);
    if (!tg.size) continue;
    let hit = 0;
    for (const t of tg) if (old.has(t)) hit++;
    if (hit / tg.size >= COPY_RATIO) out.push(s);
  }
  return out;
}

/** Oyunun iç işleyişini ele veren sözler. Anlatıda hiçbiri geçmemeli. */
const META_PATTERNS: { re: RegExp; label: string; allowWithDice?: boolean }[] = [
  { re: /\bmotor(un|u|a|da|dan|lar\w*)?\b/i, label: 'motor' },
  { re: /olay zar/i, label: 'olay zarı' },
  { re: /\bzar(ı|lar\w*|ın|a|da)?\b/i, label: 'zar', allowWithDice: true },
  { re: /\bDURUM\b/, label: 'DURUM' },
  { re: /\bJSON\b/i, label: 'JSON' },
  { re: /gecenDakika|secenekler|"eylem"/i, label: 'alan adı' },
  { re: /\b(oyun )?sistem(i|in|e)?\b/i, label: 'sistem' },
  { re: /\bcan\s*[-+−]\s*\d/i, label: 'can puanı' },
  { re: /\b(zorluk|başarı) (derecesi|eşiği)\b|\bDC\s*\d/i, label: 'zar terimi', allowWithDice: true },
  { re: /\bMOTOR NOTLARI\b|\bKARŞILAŞMA:/, label: 'motor başlığı' },
];

export function metaSentences(text: string, hasDice: boolean): { sentences: string[]; labels: string[] } {
  const sentences: string[] = [];
  const labels = new Set<string>();
  for (const s of splitSentences(text)) {
    for (const p of META_PATTERNS) {
      if (hasDice && p.allowWithDice) continue;
      if (p.re.test(s)) {
        sentences.push(s);
        labels.add(p.label);
        break;
      }
    }
  }
  return { sentences, labels: [...labels] };
}

/** "yapabilirsin, gerekebilir, belki de" gibi öneri kalıpları */
const HEDGE = /(abilirsin|ebilirsin|abilirdin|ebilirdin|gerekebilir|düşünebilirsin|belki de|yapman gerek|seçeneğin var|karar vermen gerek)/gi;

/** Oyuncunun denediği şey anlatılmamış, yalnızca öneri yapılmış mı */
function unresolved(text: string, ctx: GuardContext): boolean {
  if (!ctx.playerActed || ctx.hasDice || ctx.hasAction) return false;
  const hedges = text.match(HEDGE)?.length ?? 0;
  return hedges >= 2;
}

/** Anlatıyı denetle; sorun yoksa boş liste */
export function auditNarration(text: string, recent: string[], ctx: GuardContext): GuardIssue[] {
  const issues: GuardIssue[] = [];
  const rep = repeatedSentences(text, recent);
  const total = splitSentences(text).filter((s) => words(s).length >= MIN_WORDS).length || 1;
  if (rep.length >= 2 || (rep.length >= 1 && rep.length / total >= 0.34)) {
    issues.push({ kind: 'tekrar', detail: `${rep.length} cümle önceki anlatımlardan neredeyse aynen alınmış`, sentences: rep });
  }
  const meta = metaSentences(text, ctx.hasDice);
  if (meta.sentences.length) {
    issues.push({ kind: 'meta', detail: `anlatıda oyunun iç işleyişi geçiyor (${meta.labels.join(', ')})`, sentences: meta.sentences });
  }
  const grown = inventedGrowth(text, ctx);
  if (grown.length) {
    issues.push({ kind: 'uydurma', detail: 'motorun bildirmediği bir gelişme (beceri, yetenek, unvan) yazılmış', sentences: grown });
  }
  if (unresolved(text, ctx)) {
    issues.push({ kind: 'sonucsuz', detail: 'oyuncunun denediği şeyin sonucu anlatılmamış, yalnızca öneri yapılmış' });
  }
  return issues;
}

/** Anlatıcıyı yeniden çağırırken eklenecek düzeltme notu */
export function retryNote(issues: GuardIssue[]): string {
  const lines = ['DÜZELTME: Bir önceki taslağın kullanılmadı. Aynı tura yeniden, şu sorunlar olmadan yanıt ver:'];
  for (const i of issues) {
    if (i.kind === 'tekrar') {
      lines.push('- Önceki anlatımlarını tekrar ettin. Şu cümleleri ve benzerlerini KULLANMA; değişmeyen şeyleri (ağaçlar, ışık, ayak sesleri) yeniden betimleme, yalnızca bu turda yeni olanı kısaca anlat:');
      for (const s of (i.sentences ?? []).slice(0, 6)) lines.push(`  «${s.length > 160 ? `${s.slice(0, 157)}…` : s}»`);
    } else if (i.kind === 'meta') {
      lines.push('- Anlatıda oyunun iç işleyişinden söz ettin (motor, zar, durum, sayılar). Bunları hiç anma; olanları karakterin yaşadığı gibi anlat.');
    } else if (i.kind === 'uydurma') {
      lines.push('- Motorun bildirmediği bir gelişme yazdın (beceri, yetenek, unvan, seviye). Bunları yalnızca motor notlarında yazıyorsa anlat; şimdi o cümleleri çıkar.');
    } else {
      lines.push('- Oyuncunun denediği şeyi anlatmadın, yalnızca öneride bulundun. Ne yaptığını ve ne olduğunu anlat; sonuç belirsiz ve önemliyse zar iste.');
    }
  }
  return lines.join('\n');
}

/** İkinci denemede de meta kalırsa: o cümleleri ayıkla (anlatı boş kalmasın) */
export function stripSentences(text: string, drop: string[]): string {
  if (!drop.length) return text;
  const set = new Set(drop);
  const kept = splitSentences(text).filter((s) => !set.has(s));
  return kept.length ? kept.join(' ') : text;
}

/**
 * Önleyici not: son anlatımların cümle başları. Modele "bunları yeniden kullanma" diye gider;
 * böylece tekrar çoğu zaman hiç oluşmaz ve yeniden çağırmaya gerek kalmaz.
 */
export function avoidNote(recent: string[]): string {
  const heads: string[] = [];
  for (const r of recent.slice(-3)) {
    for (const s of splitSentences(r)) {
      const ws = s.split(/\s+/);
      if (ws.length < MIN_WORDS) continue;
      heads.push(ws.slice(0, 7).join(' '));
    }
  }
  if (!heads.length) return '';
  return `TEKRARLAMA: Son anlatımlarında şu cümleleri kullandın; bunları ve aynı imge dizisini yeniden kullanma, her turda yalnızca yeni olanı anlat:\n${heads
    .slice(-12)
    .map((h) => `- «${h}…»`)
    .join('\n')}`;
}

/**
 * Süreli bir eylem (yürüyüş, dinlenme, arama) başlarken anlatı kısa tutulur: asıl anlatım
 * eylem bitince gelir. Model uzun yazarsa ilk iki cümle kalır.
 */
export function trimStartNarration(text: string, maxSentences = 2): string {
  const ss = splitSentences(text);
  return ss.length <= maxSentences ? text : ss.slice(0, maxSentences).join(' ');
}

// ---------------------------------------------------------------------------
// Oyuncunun yazdığındaki belirsizlik (tahmin etmek yerine sormak için)

const DIR_WORDS = /(kuzey|guney|dogu|bati|rastgele|ayni yon|geldigim|geri don|devam|ilerle|nehre|dereye|suya|sese|yola|isiga|dumana)/;

/**
 * Oyuncu yürümek istiyor ama yönü anlaşılmıyor mu? ("3 yönünde yürüyorum")
 * Anlaşılmıyorsa anlatıcıya tahmin etmeden sorması söylenir.
 */
export function unclearDirection(playerText: string): boolean {
  const t = fold(playerText);
  if (!/(yuru|git|ilerle|yonel|don)/.test(t)) return false;
  if (DIR_WORDS.test(t)) return false;
  return /\byon/.test(t);
}
