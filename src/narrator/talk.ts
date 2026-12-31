import { isTalk } from './intent';
import { fold, splitSentences } from './narrationGuard';

/**
 * Konuşma turu: oyuncu yanındaki birine bir şey sorduğunda ya da söylediğinde cevap öne çıkar.
 *
 * Yerel model "kısa yaz" öğüdünü tutmadığı için uzunluğu şema sınırlar: model serbest "anlati" yerine
 * kısa bir "hareket" ve "replikler" yazar, ekrandaki metni bu ikisinden motor kurar. Uzun betimleme
 * yeni yerlere, ilk karşılaşmalara ve motorun bildirdiği olaylara kalır; onlar bu yoldan geçmez.
 */

export interface TalkLimit {
  /** Konuşmanın önündeki betimleme en çok bu kadar cümle */
  sentences: number;
  /** Şemanın "hareket" alanına koyduğu harf sınırı */
  chars: number;
}

const SHORT: TalkLimit = { sentences: 2, chars: 180 };
/** Konuşma yeni başlıyorsa ya da araya anlatılacak bir olay girdiyse */
const WIDE: TalkLimit = { sentences: 3, chars: 340 };

const QUOTE = /["“«]([^"“”«»]+)["”»]/g;
const hasQuote = (t: string) => /["“«][^"”»]{6,}["”»]/.test(t);

/** Motorun karara bağladığı bir teklifin cevabı (davet, yakınlaşma): olayı anlatır ama yine bir konuşmadır */
export const ANSWER_LIMIT: TalkLimit = WIDE;

/** Son anlatımda biri konuştuysa sohbet sürüyordur */
export const inConversation = (recent: string[]) => recent.slice(-1).some(hasQuote);

/** Bu tur konuşma turu mu, betimlemeye ne kadar yer var? Değilse null (normal anlatım). */
export function talkLimit(playerText: string, someonePresent: boolean, hasNotes: boolean, recent: string[]): TalkLimit | null {
  if (!playerText.startsWith('EYLEM:') || !someonePresent || !isTalk(playerText.slice(6), inConversation(recent))) return null;
  return hasNotes || !recent.slice(-3).some(hasQuote) ? WIDE : SHORT;
}

export function talkNote(limit: TalkLimit): string {
  return `CONVERSATION TURN: the player is talking to someone, so the ANSWER matters, not description. In this reply the JSON has "hareket" INSTEAD OF "anlati":
- "hareket": at most ${limit.sentences} short Turkish sentences (${limit.sentences > 2 ? 'about 35' : '4–15'} words): the speaker's quick, visible REACTION to what was just said, the way a novel leads into a line. It fits their mood and this exact moment: anger (eyes blazing, shouting), surprise (face changing, eyes widening), fear or caution (glancing around, lowering the voice), amusement, embarrassment, impatience… Pick a different one from last time; do not copy these examples${limit.sentences > 2 ? '. Also mention anything new in MOTOR NOTLARI' : ''}. No quotes or spoken words in it. No scenery, light or hair, and no explaining what the person weighs or intends. Leave it "" if there is no real reaction.
- "replikler": the spoken answer. It directly answers what the player said, with the useful information the person is willing to give. If the player asked for something or made an offer, the FIRST sentence is a plain yes, a plain no or one concrete condition; keep to what the person already agreed to or refused, and never give the same line again. "kisi" is a label the player would recognise.`;
}

/** Konuşma turunun şeması: "anlati" yerine kısa "hareket", ardından replikler */
export function talkSchema<T extends { properties: Record<string, unknown>; required: string[] }>(schema: T, limit: TalkLimit) {
  const { anlati: _anlati, replikler, plan, ...rest } = schema.properties;
  return {
    ...schema,
    properties: { ...(plan ? { plan } : {}), hareket: { type: 'string', maxLength: limit.chars }, replikler, ...rest },
    required: [...(plan ? ['plan'] : []), 'hareket', 'replikler', ...schema.required.filter((r) => r !== 'anlati' && r !== 'replikler' && r !== 'plan')],
  };
}

/** Kelime köklerinin sırasız dörtlüleri: "başını hafifçe yana eğiyor" ile "hafifçe başını yana eğiyor" aynı sayılır */
function imagesOf(sentence: string): string[] {
  const ws = fold(sentence)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .map((w) => w.slice(0, 5));
  const out: string[] = [];
  for (let i = 0; i + 4 <= ws.length; i++) out.push(ws.slice(i, i + 4).sort().join(' '));
  return out;
}

/** Göstermek yerine açıklayan kalıplar. Kısa duygu tepkileri (öfkeyle bağırmak, sesini alçaltmak, gözleri büyümek) buraya girmez. */
const EXPLAINS = /(hissettiriyor|tartiyor gibi|tartiyormus gibi|karar vermeye calis|ses tonu|sesi(ndeki)?\b[^.]*(olculu|resmi|otoriter|mesafeli))/;

/** Sınıra takılıp yarım kalan son cümleyi at; tek cümleyse son virgülden bitir */
export function wholeSentences(text: string): string[] {
  const ss = splitSentences(text);
  const last = ss[ss.length - 1];
  if (!last || /[.!?…:]["'”»)]*$/.test(last)) return ss;
  if (ss.length > 1) return ss.slice(0, -1);
  const comma = last.search(/[,;:][^,;:]*$/);
  return [`${comma > 20 ? last.slice(0, comma) : last}.`];
}

function shortProse(text: string, limit: TalkLimit, recent: string[]): string {
  // "Öfkeden gözü dönüyor ve bağırarak" gibi söze bağlanan bir giriş yarım kalmış sayılmaz
  const t = text.trim();
  const leadIn = t.length < limit.chars && /[^.!?…:]$/.test(t);
  if (leadIn) text = `${t.replace(/[,;]+$/, '')}:`;
  const old = new Set(recent.flatMap((r) => splitSentences(r.replace(QUOTE, ' ')).flatMap(imagesOf)));
  return wholeSentences(text)
    .filter((s) => !EXPLAINS.test(fold(s)) && !imagesOf(s).some((i) => old.has(i)))
    .slice(0, limit.sentences)
    .join(' ');
}

type Line = { kisi: string; soz: string };

/** Kısa hareket ile sözlerden ekrandaki metni kur; söz varsa eskimiş betimleme cümleleri hiç gösterilmez */
export function composeTalk(prose: string, lines: Line[], limit: TalkLimit, recent: string[]): string {
  const said: Line[] = [];
  for (const l of lines) {
    const soz = l.soz.replace(/["“”«»]/g, '').replace(/\s+/g, ' ').trim();
    if (!soz) continue;
    const prev = said[said.length - 1];
    if (prev && prev.kisi === l.kisi) prev.soz += ` ${soz}`;
    else said.push({ kisi: l.kisi, soz });
  }
  if (!said.length) return wholeSentences(prose).slice(0, limit.sentences).join(' ');
  // Birden çok kişi konuşuyorsa kimin söylediği yazılır (motor kimlikleri gösterilmez)
  const many = new Set(said.map((l) => l.kisi)).size > 1;
  const label = (k: string) => (many && k && !/[_\d]/.test(k) ? `${k[0].toLocaleUpperCase('tr')}${k.slice(1)}: ` : '');
  const text = [shortProse(prose, limit, recent), ...said.map((l) => `${label(l.kisi)}"${l.soz}"`)].filter(Boolean).join('\n\n');
  // Söze bağlanan giriş, sözle aynı satırda durur
  return text.replace(/:\n\n"/, ': "');
}

/** Şemayı zorlamayan sağlayıcı yine de "anlati" yazdıysa: sözlerden önceki betimleme ile sözler ayrılır */
export function splitTalk(narration: string, lines: Line[]): { prose: string; lines: Line[] } {
  const first = narration.search(/["“«]/);
  if (first < 0) return { prose: narration, lines };
  const quoted = [...narration.matchAll(QUOTE)].map((m) => ({ kisi: '', soz: m[1] }));
  return { prose: narration.slice(0, first), lines: lines.length ? lines : quoted };
}

const JSON_STRING = '"((?:[^"\\\\]|\\\\.)*)';
const unescape = (s: string) => {
  try {
    return JSON.parse(`"${s.replace(/\\(u[0-9a-fA-F]{0,3})?$/, '')}"`) as string;
  } catch {
    return s;
  }
};

/** Akış sırasında gösterilecek metin: hareket bitince, sözler ise yazıldıkça görünür */
export function partialTalk(raw: string, limit: TalkLimit, recent: string[]): string {
  const h = raw.match(new RegExp(`"hareket"\\s*:\\s*${JSON_STRING}"`));
  if (!h || h.index === undefined) return '';
  const lines: Line[] = [];
  const re = new RegExp(`"kisi"\\s*:\\s*${JSON_STRING}"\\s*,\\s*"soz"\\s*:\\s*${JSON_STRING}`, 'g');
  // Yalnızca replikler: anilar ve izlenim de "kisi" taşır ama "soz" taşımaz
  for (const m of raw.slice(h.index).matchAll(re)) lines.push({ kisi: unescape(m[1]), soz: unescape(m[2]) });
  // Söz henüz gelmediyse de aynı ayıklama uygulanır; yoksa gösterilen cümle sonradan kaybolur
  return lines.some((l) => l.soz.trim()) ? composeTalk(unescape(h[1]), lines, limit, recent) : shortProse(unescape(h[1]), limit, recent);
}
