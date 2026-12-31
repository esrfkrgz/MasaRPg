import { isAdultMode } from './adultMode';
import { fold } from './narrationGuard';
import { isTalk, plain } from './intent';
import { chat, type ChatMessage } from './ollama';

/**
 * Oyuncunun sözünü okumak: motor söylenenin anlamını bilemez, yalnızca etiketini bilir.
 *
 * Açık sözler ("yolu gösterir misin", "keseni ver") kelimelerinden tanınır. Tanınmayan söz modele birkaç
 * kapalı soruyla sorulur: ne isteniyor, kime, hangi tonla, karşıdakine iyi mi kötü mü geldi. Model karar
 * vermez; kararı etiketlerden ve kişinin huyundan motor verir (answer.ts). Ne istendiği anlaşılmıyorsa
 * kişi "ne demek istiyorsun" diye sorar.
 */

export type Ask = 'yol' | 'gotur' | 'yiyecek' | 'yara' | 'barinak' | 'para' | 'bilgi' | 'kirli' | 'sir' | 'iddia' | 'ilgi' | 'kabul' | 'ret' | 'yok' | 'belirsiz';
export type Tone = 'icten' | 'duz' | 'alay' | 'sert' | 'tehdit';

export interface Reading {
  ask: Ask;
  tone: Tone;
  /** Karşıdakinde bıraktığı etki (-3..3) */
  effect: number;
  /** Teklif edilen para (bakır) */
  offer: number;
  /** Kime söylendi (kimlik); anlaşılmıyorsa null */
  to: string | null;
  /** Kelimelerden kesin tanındı. Modelin okuduğu bir tehdit tek başına ağır sonuç doğurmaz. */
  certain: boolean;
}

const THREAT = /\b(oldur(ur|ec)|gebert|canini (yak|al)|pisman (ol|ed)|bogazini|girtlag|kese(ni|nizi) ver|paran?i (ver|cikar)|kan(ini)? dok|sonun (kotu|fena)|bicagi (karnina|bogazina))/;
const INSULT = /\b(aptal|salak|ahmak|serefsiz|pislik|asagilik|korkak|budala|ucube|defol|kapa cene|igrenc)/;
const TO_YOU = /\b(sen|seni|senin|sana|siz|sizi|sizin|size)\b|s[iu]n(iz)?\b|\b(defol|kapa cene)/;
const KIND = /\b(lutfen|tesekkur|minnet|ozur dile|sag ol|sagol|eyvallah|memnun ol|rica ed|kusura bakma)/;
const NOT = /\b(istemiyorum|istemem|gerek yok|ihtiyacim yok|gerekmez|vazgec)/;

const GIVE = '(ver(ir|ebilir|sen|sene|in|iyor|meni|ecek)|paylas|var mi|lazim|istiyorum|isterim|alabilir miyim|birak(ir|abilir))';
const ASKS: [Ask, RegExp][] = [
  ['kirli', /\b(rusvet|kimse(ye)? (gormeden|duymadan|soyleme)|gormezden gel|kacak (mal|sok)|gizlice sok|sahte|cal(alim|mama|mak icin)|soyalim|ortadan kaldir)/],
  ['gotur', /\b(birakma|birakip gitme|kurtar|yalniz (birak|koy)|tek basima (kal|birak)|goturur mu|goturebilir|gotur(un|sene)?\b|eslik e[dt]|benimle kal|gitme\b|(birlikte|beraber|ayni yone|ayni yoldan|yanimda|benimle)\b[^.!?]*\b(yuru(sek|yelim|yebilir|r)|gid(elim|sek|ebilir|er)|ilerle(sek|yelim|yebilir)|gel(ir|sen|ebilir|sene)))|(kurt|ayi|goblin)[a-z]* (beni|bizi) (yer|oldurur|parcalar|bulur)\b|\b(sabaha cikma|donarak ol|burada olur(um|uz)|olecegim|yasayamam)/],
  ['yara', /\b(yara(mi|lari|yi|ma)\w*.*(bak|sar|iyiles|temizle)|sar(ar|abilir) mi|sifa ver|iyilestir(ir|ebilir|sene)|kaniyor|merhem.*(var|ver)|kan kaybed)/],
  ['yiyecek', new RegExp(`\\b(ekmek|yemek|yiyecek|azik|su|icecek|yiyecek bir sey|icecek bir sey|lokma|matara)\\w*\\b.*\\b${GIVE}|\\bkarnim(i)? (ac|doyur)|\\bac(im|iz)\\b|\\b(cok )?susad|acliktan`)],
  ['yol', /\b(yol(u|umu)?\b.*(goster|tarif|kaybet|bulam|bilmiyor|soyle)|kayboldu|en yakin (koy|sehir|kasaba|yerlesim)|nasil (gid|cik)|ne tarafta|hangi yon|cikis nere)/],
  ['barinak', /\b(kalacak (bir )?yer|geceyi gecir|uyuyacak|siginabilir|yatacak (bir )?yer|barin|burada kalabilir)/],
  ['para', new RegExp(`\\b(para|bakir|gumus|altin|borc|sadaka)\\w*\\b.*\\b(ver(ir|ebilir|sen|sene)|lazim|borc)|\\bborc ver`)],
  ['sir', /\b(sakl(iyor|adig)|sirrin|gizledig|gizliyor|aslinda kimsin|gecmisin|neyi? sakl|seni (uzen|korkutan)|derdin ne|neden surul)/],
  ['iddia', /\b(gozumle gor|izini gor|izleri(ni)? gor|gordum|duydum ki|haberim var)/],
];
const YES = /^(tamam|peki|olur|kabul|anlastik|evet|al(,| )|iste para|buyur|tabii|elbette)/;
const NO = /^(hayir|olmaz|istemem|vazgectim|kabul etmiyorum|yok )/;
const QUESTION = /\?|\b(kim|ne|neden|nicin|nasil|nerede|nereden|nereye|hangi|kac|m[iu]|m[iu]s[iu]n|m[iu]y[iu]m|m[iu]d[iu]r)\b/;
const SMALL_TALK = /\b(selam|merhaba|gunaydin|iyi (gun|aksam|gece)ler|tesekkur|sag ol|sagol|adim|ben(im)? ad|hosca ?kal|gorusuruz|memnun oldum)\b/;

const COIN: Record<string, number> = { bakir: 1, gumus: 10, altin: 100 };
/** "50 bakır", "2 altın veririm" */
export function offerIn(text: string): number {
  if (!/\b(ver(iyorum|irim|ebilirim|eyim|ecegim)|oder|senin|sana|karsilig|teklif|al\b|buyur)/.test(plain(text))) return 0;
  const m = plain(text).match(/(\d+|bir|iki|uc|bes|on)\s*(bakir|gumus|altin)/);
  if (!m) return 0;
  return (Number(m[1]) || { bir: 1, iki: 2, uc: 3, bes: 5, on: 10 }[m[1]] || 0) * COIN[m[2]];
}

export interface Listener {
  id: string;
  name: string;
  /** Oyuncu adını bilmiyorsa mesleğiyle seslenir */
  occupation: string;
}

/** Sözde adı ya da mesleği geçen kişi; sahnede tek kişi varsa o */
export function listenerIn(text: string, people: Listener[]): string | null {
  const s = plain(text);
  const named = people.filter((p) => s.includes(plain(p.name.split(' ')[0])) || (p.occupation && s.includes(plain(p.occupation).split(' ').pop()!)));
  if (named.length === 1) return named[0].id;
  return people.length === 1 ? people[0].id : null;
}

/** Kelimelerden okuma; açık değilse null */
export function readByWords(text: string, people: Listener[]): Reading | null {
  const s = plain(text).replace(/['’]/g, '');
  const to = listenerIn(text, people);
  const kind = KIND.test(s);
  const make = (ask: Ask, tone: Tone = kind ? 'icten' : 'duz', effect = kind ? 1 : 0): Reading => ({ ask, tone, effect, offer: offerIn(text), to, certain: true });
  // "Seni öldürmem", "korkak değilsin" gibi olumsuzlar tehdit ya da hakaret değildir
  if (THREAT.test(s) && !/\b(goblin|kurt|ayi|onlar|beni)\w*\b.*\boldur/.test(s) && !/\boldurme[mz]/.test(s)) return make('yok', 'tehdit', -3);
  if (INSULT.test(s) && TO_YOU.test(s)) return /\bdegil/.test(s) ? null : make('yok', 'sert', -2);
  if (NOT.test(s)) return make('ret');
  for (const [ask, re] of ASKS) if (re.test(s)) return make(ask);
  const short = s.split(' ').length <= 6;
  if (short && YES.test(s)) return make('kabul');
  if (short && NO.test(s)) return make('ret');
  if (QUESTION.test(s)) return make('bilgi');
  if (SMALL_TALK.test(s)) return make('yok');
  return null;
}

const MEANING: Partial<Record<Ask, string>> = {
  yol: 'asks for directions',
  gotur: 'asks to be taken along, escorted or not left alone, also indirectly ("Burada kalırsam kurtlar beni yer")',
  yiyecek: 'asks for food or water',
  yara: 'asks for treatment of a wound',
  barinak: 'asks for shelter',
  para: 'asks for money',
  bilgi: 'asks a question (about the place, news, the person, small things)',
  kirli: 'proposes something illegal or dishonest, a bribe',
  sir: "asks about the person's hidden or painful personal matter",
  iddia: 'claims a fact the person would care about, asks nothing',
  ilgi: 'shows romantic interest',
  kabul: "accepts the person's offer",
  ret: 'refuses',
  yok: 'small talk, introduces themselves, thanks, comments: wants nothing',
  belirsiz: 'what they want cannot be understood',
};

/** Modele sorulan kapalı sorular. prefix: anlatıcı isteğiyle aynı başlangıç; önbellekte hazır olduğu için yeniden işlenmez. */
export function readingRequest(prefix: ChatMessage[], text: string, people: Listener[]): { messages: ChatMessage[]; schema: object } {
  const asks = (Object.keys(MEANING) as Ask[]).filter((a) => a !== 'ilgi' || isAdultMode());
  return {
    messages: [
      ...prefix,
      {
        role: 'user',
        content: `LABEL ONLY, do not narrate or decide. The player says this to someone: "${text}"
Present: ${people.map((p) => `${p.id} = ${p.name}, ${p.occupation}`).join('; ')}
istek (what the player wants from them): ${asks.map((a) => `${a} = ${MEANING[a]}`).join('; ')}
kime: who it is said to, or "yok". ton: icten sincere, duz plain, alay mocking, sert rude, tehdit threatening.
etki: how it lands on the listener, -3 (very bad) to 3 (very good), 0 if neutral.`,
      },
    ],
    schema: {
      type: 'object',
      properties: {
        istek: { type: 'string', enum: asks },
        kime: { type: 'string', enum: [...people.map((p) => p.id), 'yok'] },
        ton: { type: 'string', enum: ['icten', 'duz', 'alay', 'sert', 'tehdit'] },
        etki: { type: 'integer', minimum: -3, maximum: 3 },
      },
      required: ['istek', 'kime', 'ton', 'etki'],
    },
  };
}

export function parseReading(raw: string, text: string, people: Listener[]): Reading | null {
  try {
    const o = JSON.parse(raw) as { istek?: Ask; kime?: string; ton?: Tone; etki?: number };
    if (!o.istek || !(o.istek in MEANING) || (o.istek === 'ilgi' && !isAdultMode())) return null;
    const effect = Math.max(-3, Math.min(3, Math.round(Number(o.etki) || 0)));
    return { ask: o.istek, tone: o.ton ?? 'duz', effect, offer: offerIn(text), to: listenerIn(text, people) ?? (people.some((p) => p.id === o.kime) ? o.kime! : null), certain: false };
  } catch {
    return null;
  }
}

/** Tırnaksız ve sorusuz da olsa bu yazı yanındaki birinden bir şey istiyor mu ("Çok susadım", "Beni burada bırakma") */
export function asksSomeone(text: string, people: Listener[]): boolean {
  if (!isTalk(text, true)) return false;
  const r = readByWords(text, people);
  return !!r && (r.tone === 'tehdit' || !['bilgi', 'yok', 'kabul', 'ret'].includes(r.ask));
}

/** Önce kelimeler, olmazsa model. Model yanıt vermezse null: kişi eski kararıyla konuşur. */
export async function readPlayer(text: string, people: Listener[], model: string | null, prefix: () => ChatMessage[], signal?: AbortSignal): Promise<Reading | null> {
  if (!people.length) return null;
  const known = readByWords(text, people);
  if (known || !model || fold(text).replace(/[^a-z]/g, '').length < 3) return known;
  const { messages, schema } = readingRequest(prefix(), text, people);
  try {
    const r = await chat(model, messages, { schema, think: false, signal, options: { temperature: 0, num_predict: 60 } });
    return parseReading(r.content, text, people);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    return null;
  }
}
