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

export type GuardKind = 'tekrar' | 'meta' | 'sonucsuz' | 'uydurma' | 'sessiz' | 'kacis' | 'esya' | 'ayni_soz' | 'bos';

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
  /** Oyuncu sahnedeki birine seslendi, bir şey sordu ya da cevap verdi */
  addressed?: boolean;
  /** Anlatıcı "replikler" alanına doğrudan konuşma yazdı mı */
  spoke?: boolean;
  /** Oyuncu sorguda, hücrede ya da esirken onu dışarı çıkaran cümleler (motor bırakmadı) */
  escaped?: string[];
  /** Oyuncuda olmayan eşyadan söz eden cümleler */
  invented?: string[];
}

/** DURUM'da konuşulabilecek biri var mı (devriye, karar veren varlık, yerleşimdeki kişi, yoldaş) */
export function peoplePresent(brief: string): boolean {
  return /KARARLAR \(|KARŞILAŞMA|BURADAKİ KİŞİLER \(|YAKINDAKİ YOLCU|PARTİ|^SORGU: |^HÜCREDESİN: |^GÖTÜRÜLÜYORSUN: |^REHBERLE YOLDASIN: |^KOVULUYORSUN: /m.test(brief);
}

/** Oyuncunun yazdığı birine söz söylemek mi (tırnak, soru, "soruyorum", "diyorum"…) */
export function speaksTo(playerText: string): boolean {
  // Tek tırnak yalnızca söz başında sayılır ("Yeşilkoru'ya" gibi ekler konuşma değildir)
  if (/(^|[\s:])["'“«]|\?/.test(playerText)) return true;
  const t = fold(playerText);
  if (/\b(konusma(dan|m)|sormu|sormadan|soyle(mi|me)(yor|den)|cevap verm(i|e)(yor|den))/.test(t)) return false;
  return (
    /\b(sor(uyorum|arim|dum|ayim)?|di(yorum|dim)|soyluyorum|konus(uyorum|ayim)?|anlat(iyorum|ayim)?|acikliyorum|rica|teklif ediyorum|tesekkur|selam|ozur)\b/.test(t) ||
    /\b(cevap|yanit|seslen|yalvar|tehdit)/.test(t) ||
    /\b(kimsin|nerede(yim|yiz|sin))\b|\bm[iu](sin|siniz|yim|yiz|dir)?\s*[.!]*$/.test(t)
  );
}

/** Konuşma var mı: replikler ya da anlatıda tırnak içinde söz */
function hasSpeech(text: string, ctx: GuardContext): boolean {
  return !!ctx.spoke || /["“«][^"”»]{6,}["”»]/.test(text) || /(^|\s)'[^']{6,}'/.test(text);
}

/** Karakter gelişimi: beceri, yetenek, unvan, seviye yalnızca motorun notlarından gelir */
const GROWTH = /(beceri(n|si|leri)?[^.]{0,40}(gelişti|arttı|ilerledi|yükseldi)|yeni bir yetene(k|ğ)|yetene(k|ğ)(in)? (açıldı|kazandın)|unvan(ın)?[^.]{0,30}(kazandın|verdiler|aldın)|artık (bir )?usta(sın| oldun)|seviye atladın|ustalaştın)/i;
const GROWTH_NOTE = /(BECERİ|YETENEK|UNVAN|SEVİYE|USTALIK|İÇİNDEKİ GÜÇ|TARİF|USTA İŞİ)/;

export function inventedGrowth(text: string, ctx: GuardContext): string[] {
  if (GROWTH_NOTE.test(ctx.engineText ?? '')) return [];
  return splitSentences(text).filter((s) => GROWTH.test(s));
}

export function fold(s: string): string {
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

/** Bu kadar kelimelik bir dizi aynen geçiyorsa (ör. "seni izleyen sessiz nöbetçiler gibi yükseliyor") kopya imge sayılır */
const PHRASE_WORDS = 6;

function ngrams(ws: string[], n: number): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + n <= ws.length; i++) out.add(ws.slice(i, i + n).join(' '));
  return out;
}

/** Yürürken her seferinde dönüp gelen dolgu imgeler: son anlatımlarda geçtiyse kopya sayılır */
const STOCK = [/\b(toprag|toprak)[a-z]* doku/, /bitki ortusu/, /isi(k|g)[a-z]* (huzme|serit)/, /agac[a-z]* golge/];

/** Yeni anlatıdaki, son anlatımlardan kopyalanmış cümleler (cümlenin çoğu ya da ayırt edici bir imge dizisi) */
export function repeatedSentences(text: string, recent: string[]): string[] {
  const old = new Set<string>();
  const oldPhrases = new Set<string>();
  for (const r of recent) {
    for (const s of splitSentences(r)) {
      const ws = words(s);
      for (const t of trigrams(ws)) old.add(t);
      for (const p of ngrams(ws, PHRASE_WORDS)) oldPhrases.add(p);
    }
  }
  if (!old.size) return [];
  const out: string[] = [];
  for (const s of splitSentences(text)) {
    const ws = words(s);
    if (ws.length < MIN_WORDS) continue;
    if (STOCK.some((r) => r.test(fold(s)) && recent.slice(-4).some((x) => r.test(fold(x))))) {
      out.push(s);
      continue;
    }
    const tg = trigrams(ws);
    if (!tg.size) continue;
    let hit = 0;
    for (const t of tg) if (old.has(t)) hit++;
    if (hit / tg.size >= COPY_RATIO || [...ngrams(ws, PHRASE_WORDS)].some((p) => oldPhrases.has(p))) out.push(s);
  }
  return out;
}

/** Kişinin son konuşmalarda söylediğini neredeyse aynen yineleyen sözler (sıra ve ek farkı sayılmaz) */
export function repeatedSpeech(text: string, recent: string[]): string[] {
  const said = (t: string) => [...t.matchAll(/["“«]([^"“”«»]+)["”»]/g)].flatMap((m) => splitSentences(m[1]));
  const stems = (s: string) => new Set(words(s).map((w) => w.slice(0, 5)));
  const old = recent.flatMap(said).map(stems).filter((s) => s.size >= 4);
  return said(text).filter((s) => {
    const now = stems(s);
    return now.size >= 4 && old.some((o) => [...now].filter((w) => o.has(w)).length / now.size >= 0.75);
  });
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

/** Model anlatıyı boş bırakınca konan yer tutucu; ekrana düşmeden yeniden istenir */
export const SILENT = '(Anlatıcı sessiz kaldı.)';

/** Anlatıyı denetle; sorun yoksa boş liste */
export function auditNarration(text: string, recent: string[], ctx: GuardContext): GuardIssue[] {
  const issues: GuardIssue[] = [];
  if (text === SILENT) return [{ kind: 'bos', detail: 'anlatıcı boş yanıt verdi' }];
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
  if (ctx.invented?.length) {
    issues.push({ kind: 'esya', detail: 'oyuncuda olmayan bir eşyadan söz edilmiş', sentences: ctx.invented });
  }
  if (ctx.addressed && !hasSpeech(text, ctx)) {
    issues.push({ kind: 'sessiz', detail: 'oyuncu birine seslendi ama kimse doğrudan konuşarak cevap vermedi' });
  }
  const said = ctx.playerActed || /(DAVET|YAKINLAŞMA) \(motor\)/.test(ctx.engineText ?? '') ? repeatedSpeech(text, recent.slice(-5)) : [];
  if (said.length) {
    issues.push({ kind: 'ayni_soz', detail: 'karşısındaki daha önce verdiği cevabı yineledi', sentences: said });
  }
  if (ctx.escaped?.length) {
    issues.push({ kind: 'kacis', detail: 'motor bırakmadığı hâlde oyuncu serbest bırakılmış ya da başka yere götürülmüş', sentences: ctx.escaped });
  }
  if (unresolved(text, ctx)) {
    issues.push({ kind: 'sonucsuz', detail: 'oyuncunun denediği şeyin sonucu anlatılmamış, yalnızca öneri yapılmış' });
  }
  return issues;
}

/** Anlatıcıyı yeniden çağırırken eklenecek düzeltme notu */
export function retryNote(issues: GuardIssue[]): string {
  const lines = ['CORRECTION: your previous draft was discarded. Answer the same turn again (in Turkish) without these problems:'];
  for (const i of issues) {
    if (i.kind === 'tekrar') {
      lines.push('- You repeated earlier narration. Do NOT use these sentences or similar ones; do not re-describe unchanged things (trees, light, footsteps), narrate only what is new this turn, briefly:');
      for (const s of (i.sentences ?? []).slice(0, 6)) lines.push(`  «${s.length > 160 ? `${s.slice(0, 157)}…` : s}»`);
    } else if (i.kind === 'meta') {
      lines.push('- You mentioned the game\'s inner workings (engine, dice, state, numbers). Never mention them; narrate events as the character experiences them.');
    } else if (i.kind === 'bos') {
      lines.push('- "anlati" was empty. Write it: 1–3 plain sentences saying what the player does and what they notice or hear; if there is nothing, say so.');
    } else if (i.kind === 'uydurma') {
      lines.push('- You wrote progress the engine did not report (skill, ability, title, level). Narrate such things only if MOTOR NOTLARI say so; remove those sentences now.');
    } else if (i.kind === 'esya') {
      lines.push('- You mentioned an item the player does not have. They own only what "Envanter" lists.');
    } else if (i.kind === 'kacis') {
      lines.push('- You released the player or moved them elsewhere, but they are STILL held (see SAHNENİN BÜTÜNÜ and YAPILABİLECEKLER). Nobody announces a verdict or lets them go; stay in the same room, with the same people, and continue from there.');
    } else if (i.kind === 'ayni_soz') {
      lines.push('- The person repeated an answer they already gave. They must say something NEW that settles it: a plain yes, a plain no, or one concrete condition, or they notice the player is asking again and end the subject. Do not reuse:');
      for (const s of (i.sentences ?? []).slice(0, 4)) lines.push(`  «${s}»`);
    } else if (i.kind === 'sessiz') {
      lines.push('- The player spoke to someone present but nobody answered aloud. The person addressed MUST answer now in direct speech: write their words in "replikler" and in quotes in "anlati", in their KONUŞMA TARZI, following their BU TUR NİYETİ from KARARLAR. Do not only describe their posture or face.');
    } else {
      lines.push('- You did not narrate what the player attempted, you only made suggestions. Narrate what they did and what happened; ask for a roll if the outcome is uncertain and important.');
    }
  }
  return lines.join('\n');
}

/**
 * İkinci denemede de meta kalırsa: o cümleleri ayıkla (anlatı boş kalmasın).
 * Tırnak içi ve dışı ayrı ayrı ayıklanır; böylece konuşmanın bir cümlesi atılınca tırnaklar ve paragraflar bozulmaz.
 */
export function stripSentences(text: string, drop: string[]): string {
  if (!drop.length) return text;
  const norm = (s: string) => ` ${words(s).join(' ')} `;
  const dropped = drop.map(norm);
  const keep = (part: string) =>
    splitSentences(part)
      .filter((s) => !words(s).length || !dropped.some((d) => d.includes(norm(s))))
      .join(' ');
  const out = text
    .split(/(\n+)/)
    .map((par) =>
      /^\n+$/.test(par)
        ? par
        : par
            .split(/(["“«][^"“”«»]*["”»])/)
            .map((seg) => {
              if (!/^["“«].*["”»]$/.test(seg)) return keep(seg);
              const inner = keep(seg.slice(1, -1));
              return inner && `${seg[0]}${inner}${seg[seg.length - 1]}`;
            })
            .filter(Boolean)
            .join(' ')
            .replace(/(["”»]) ([,.;:!?…])/g, '$1$2')
    )
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return words(out).length ? out : text;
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
  return `NO REPETITION: your recent narration used these sentence openings; do not reuse them or the same chain of images, narrate only what is new:\n${heads
    .slice(-12)
    .map((h) => `- «${h}…»`)
    .join('\n')}`;
}

/**
 * Süreli bir eylem (yürüyüş, dinlenme, arama) başlarken anlatı kısa tutulur: asıl anlatım
 * eylem bitince gelir. Model uzun yazarsa ilk iki cümle kalır. Sınır yalnızca betimlemeyi keser: söylenen söz hep tam kalır.
 */
export function trimStartNarration(text: string, maxSentences = 2): string {
  const open = text.search(/["“«]/);
  if (open < 0) {
    const ss = splitSentences(text);
    return ss.length <= maxSentences ? text : ss.slice(0, maxSentences).join(' ');
  }
  let left = maxSentences;
  return text
    .split(/(["“«][^"“”«»]*(?:["”»]|$))/)
    .map((seg) => {
      if (/^["“«]/.test(seg)) return seg;
      const ss = splitSentences(seg);
      const kept = ss.slice(0, Math.max(0, left));
      left -= ss.length;
      return kept.length === ss.length ? seg : kept.join(' ');
    })
    .filter((seg) => seg.trim())
    .join(' ')
    .replace(/ *(\n+) */g, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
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
