import { ITEMS } from './items';
import { fold, splitSentences } from './narrationGuard';
import type { MoveNarration } from './sceneChange';

/**
 * Sade anlatım: bir eşyayı almak, yemek, aramak gibi küçük eylemler bir iki düz cümleyle geçer.
 *
 * Yerel model her turu süslü bir kapanışla bitirmeye ve oyuncuda olmayan eşyadan söz etmeye yatkın;
 * uzunluğu burası sınırlar, kapanışı ve uydurma eşyayı burası ayıklar.
 */

/** Uzun anlatılmayı hak eden sonuçlar */
const BIG = /Tehlike|SAHNE|HİKÂYE|DÖVÜŞ|BASKIN|SIZMA|SEVİYE|ESİR/;
/** Oyuncu çevreyi anlatmanı istiyor: kısa kesilmez */
const LOOKS = /\b(bak(iyorum|arim|inirim|iniyorum|ayim)|incel|gozlem|gozet|dinliyorum|dinlerim|kesfe|arastir)/;
const SMALL_NOTES = 260;
/** Motorun sonucunu anlatırken cümle başına, oyuncunun serbest eyleminde toplam harf */
const RESULT_CHARS = 90;
const ACTION_CHARS = 260;

export interface PlainInput {
  /** Oyuncunun yazdığı; motorun sonucu anlatılıyorsa boş */
  userText: string;
  notes: string[];
  /** Son anlatımdan beri envantere giren eşyalar */
  gained: string[];
  /** Sahnede konuşabilecek biri var: araya giren sözü kesmemek için kesin sınır konmaz */
  present: boolean;
}

/** Bu tur küçük bir eylem mi, nasıl anlatılsın? Değilse null. */
export function plainNarration({ userText, notes, gained, present }: PlainInput): MoveNarration | null {
  const own = gained.length ? `JUST GAINED (already in Envanter; the player had none before): ${gained.join(', ')}.` : '';
  const facts = notes.filter((n) => !/^Oyuncunun (yaptığı|sözü):/.test(n)).join(' ');
  const small = userText
    ? userText.startsWith('EYLEM:') && !facts && !LOOKS.test(fold(userText))
    : facts.length > 0 && facts.length <= SMALL_NOTES && !BIG.test(facts);
  if (!small) return own ? { note: own, max: null } : null;
  const max = userText ? 3 : Math.min(4, Math.max(2, splitSentences(facts).length + 1));
  const note = 'SMALL ACTION: 1–2 short, plain sentences: what the player does and at most one concrete detail. No mood, similes or adjective chains; then stop.';
  return {
    note: [note, own].filter(Boolean).join(' '),
    max: present ? null : max,
    chars: present ? undefined : userText ? ACTION_CHARS : RESULT_CHARS * max,
  };
}

/** Olay bittikten sonra gelen, yeni bir şey söylemeyen süslü kapanış */
const CLOSER =
  /\b(sadece|yalnizca|sirf)\b.*\bdegil\b|\b(hatirlatiyor|simgeliyor|vurguluyor|hissettiriyor|muhurluyor|yuzune vuruyor|anlamina geliyor|habercisi|(hal|yer)ine geliyor|bir parcasi (oluyor|haline)|yeni bir (baslangic|sayfa|donem))/;

const contentWords = (s: string) =>
  fold(s)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .map((w) => w.slice(0, 5));

/** Son cümle süslü bir kapanışsa at; motorun bildirdiği bir olguyu taşıyorsa ya da tek cümleyse kalır */
export function dropCloser(text: string, engineText: string): string {
  const ss = splitSentences(text);
  const last = ss[ss.length - 1];
  if (!last || /["”»]/.test(last)) return text;
  const facts = new Set(contentWords(engineText));
  const ornate = (s: string) => CLOSER.test(fold(s)) && new Set(contentWords(s).filter((w) => facts.has(w))).size < 2;
  // Kapanış, cümlenin noktalı virgülden sonraki yarısına da sığınabilir
  const semi = last.lastIndexOf(';');
  if (semi > 0 && ornate(last.slice(semi + 1)) && !CLOSER.test(fold(last.slice(0, semi)))) return `${text.slice(0, text.lastIndexOf(';'))}.`;
  if (ss.length < 2 || !ornate(last)) return text;
  const at = text.lastIndexOf(last.split(' ')[0], text.length - last.length + 1);
  return at > 0 ? text.slice(0, at).trim() : ss.slice(0, -1).join(' ');
}

/** Aynı şeyi anlatan sözler ("bıçak", "hançer"); yalnızca karıştırılmayacak kadar uzun ve tek kelimelik olanlar */
const FAMILIES: RegExp[][] = ITEMS.filter((i) => ['silah', 'alet', 'zirh'].includes(i.kind)).map((i) =>
  i.keys
    .filter((k) => k.length >= 5 && !k.includes(' '))
    // "bıçak" → "bıçağı"
    .map((k) => new RegExp(`\\b${k.endsWith('k') ? `${k.slice(0, -1)}[kg]` : k}(?!\\w* gibi\\b)`))
);
const BLADE = /\b(hancer|bica[kg])/;
const MINE = /(yorsun|[ae]rsin|[iu]rsun)\b|\b(yanin|belin|elin|sirtin|kemerin|cantan|avucun)(da|de)(ki)?\b/;
const ANOTHER = /\b(baslangic\w*|onceki|diger|ikinci|zaten)\b|\bbir (?!kez|kere|an\b)(\w+ ){0,3}daha\b/;

/**
 * Oyuncuda olmayan eşyadan söz eden cümleler. `known`: durum özeti, motor notları ve oyuncunun yazdığı;
 * orada hiç geçmeyen bir silah ya da alet uydurmadır. Yeni alınan eşya da ikinci bir eşyaymış gibi anlatılamaz.
 */
export function inventedItems(text: string, known: string, gained: string[], before: string[]): string[] {
  const world = fold(known);
  const fresh = fold(gained.join(' '));
  const had = fold(before.join(' '));
  return splitSentences(text.replace(/["“«][^"“”«»]*["”»]/g, ' ')).filter((s) => {
    const f = fold(s);
    if (!MINE.test(f) && !ANOTHER.test(f)) return false;
    const invented = FAMILIES.some((keys) => keys.some((k) => k.test(f)) && !keys.some((k) => k.test(world)) && !(BLADE.test(f) && BLADE.test(world)));
    if (invented) return MINE.test(f);
    const doubled = FAMILIES.some((keys) => keys.some((k) => k.test(f) && k.test(fresh) && !k.test(had)));
    return doubled && ANOTHER.test(f);
  });
}

/** Aramanın sonucu (ne bulundu, hangi yönde) anlatıda yoksa motorun cümlesi eklenir; oyuncu sonucu hep öğrenir */
const WATER = /\b(su|suyu|suyun|suya|suda|sudan|gol|golu|golun|gole|dere|dereye|derenin|(pinar|irmak|nehir|nehr)\w*)\b/;
export function tellFound(text: string, userText: string): string {
  // Motor "burada su yok" dediyse kimse içmiş gibi anlatılmaz
  if (/İÇME \(motor\): Yakında içilecek su yok/.test(userText)) return 'Eğilip bakıyorsun, ama burada içilecek su yok; avucuna ıslak yaprak ve topraktan başka bir şey gelmiyor.';
  // Yürüyüşün sonunda motorun söylemediği bir suya varılmaz
  const short = /km kaldı/.test(userText);
  if (/ yürüdün \(~/.test(userText) && (short || !WATER.test(fold(userText.split('Motor notlarındaki')[0].replace(/Oyuncunun yaptığı:[^\n]*/g, ''))))) {
    const said = splitSentences(text);
    const kept = said.filter((s) => !(WATER.test(fold(s)) && (short ? /(ulas|variyor|vardin|kiyisinda|kenarina gel)/ : /(ulas|variyor|vardi|kenar|kiyi|onunde|beliriyor|goruyorsun|cikiyor)/).test(fold(s)) && !/["“«]/.test(s)));
    if (kept.length < said.length) text = `${kept.join(' ')} ${short ? 'Henüz varmadın; suya biraz daha yol var.' : 'Aradığın su henüz görünmüyor.'}`.trim();
  }
  const result = userText.match(/ARAMA SONUCU \(motor\): ([^\n]+)/)?.[1];
  if (!result) return text;
  const said = fold(text);
  const missing = result.split(/(?<=[.!])\s+/).filter((s) => {
    const f = fold(s);
    if (/bulamadin|dal yok/.test(f)) return !/bulam|yok|gorem|gorun|duym|duyul|bos/.test(said);
    const dir = f.match(/\b(kuzey|guney)?(dogu|bati)?\b(?= yon|\))/)?.[0] || f.match(/\((kuzey|guney|dogu|bati)\w*\)/)?.[1];
    return !!dir && !said.includes(dir);
  });
  return missing.length ? `${text} ${missing.join(' ')}` : text;
}

/** Kısa anlatım eşyaya uzanırken bitmiş olabilir: alınan eşya hiç geçmiyorsa motor kendisi söyler */
export function tellGained(text: string, gained: string[]): string {
  const said = fold(text);
  const missing = gained.filter((g) => {
    const noun = fold(g.replace(/\s*\(.*$/, '')).split(/\s+/).pop() ?? '';
    return !said.includes(noun.slice(0, 5));
  });
  if (!missing.length || missing.length > 3) return text;
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} ve ${missing[missing.length - 1]}` : missing[0];
  return `${text} ${list[0].toLocaleUpperCase('tr')}${list.slice(1)} artık sende.`;
}
