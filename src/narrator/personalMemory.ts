/**
 * Karakter hafızası: her kişinin (sakin, yönetici, yoldaş, yabancı) OYUNCUYLA yaşadıklarına dair
 * kendi anıları. Kayda girer.
 *
 * - Anılar kısa özetlerdir; önem 1 (sıradan) … 5 (unutulmaz).
 * - Kişi başına en çok MAX anı tutulur; taşınca eski ve önemsiz olanlar tek bir "eski anılar"
 *   özetinde birleştirilir, önemliler korunur.
 * - Anlatıcı bir kişiyi yalnızca o kişinin anılarıyla görür (başkasının anısını bilmez).
 *
 * Kimlik: yerleşim sakinleri kendi kimlikleriyle (sakinden gelen yoldaş "sk_<id>" aynı kişiye yazar),
 * gezgin yoldaşlar ve yabancılar kendi kimlikleriyle.
 */

import { rollDie } from './dice';

export type MemoryKind = 'olay' | 'soz' | 'iyilik' | 'kotuluk' | 'konusma' | 'duygu' | 'ozet';

export interface PersonMemory {
  at: number;
  text: string;
  imp: number;
  kind: MemoryKind;
  /** Kişi bunu en son ne zaman kendiliğinden andı */
  told?: number;
}

export type MemoryStore = Record<string, PersonMemory[]>;

const MAX = 18;
const MERGE = 5;
const DAY = 24 * 60;

let store: MemoryStore = {};
let version = 0;

export function personKey(id: string): string {
  return id.startsWith('sk_') ? id.slice(3) : id;
}

export function getMemoryStore(): MemoryStore {
  return store;
}

export function setMemoryStore(s: MemoryStore | null | undefined) {
  store = s ? JSON.parse(JSON.stringify(s)) : {};
  version++;
}

const KIND_WORDS: [RegExp, MemoryKind, number][] = [
  [/aldatt|terk et|ihanet|öldür|ölüm|azat|kurtard|hayatını/i, 'duygu', 5],
  [/söz verdi|sözünü|yemin|ant iç/i, 'soz', 4],
  [/romantik|öp|sevgili|yakınlık|itiraf|razı oldu/i, 'duygu', 4],
  [/hoş karşılamadı|kırıld|hakaret|tehdit|vurdu|çaldı|yalan|üsteledi|reddetti/i, 'kotuluk', 3],
  [/takdir|yardım|hediye|iyilik|teselli|paylaştı/i, 'iyilik', 3],
  [/tanıştı/i, 'olay', 1],
];

/** Metinden tür ve önem tahmini (motor çağrıları için) */
export function guessKind(text: string): { kind: MemoryKind; imp: number } {
  for (const [re, kind, imp] of KIND_WORDS) if (re.test(text)) return { kind, imp };
  return { kind: 'olay', imp: 2 };
}

/** Bir kişiye anı ekle */
export function addMemory(id: string, text: string, now: number, imp?: number, kind?: MemoryKind) {
  const key = personKey(id);
  const t = text.trim().replace(/\s+/g, ' ').slice(0, 220);
  if (!key || t.length < 3) return;
  const g = guessKind(t);
  const m: PersonMemory = { at: now, text: t, imp: Math.max(1, Math.min(5, Math.round(imp ?? g.imp))), kind: kind ?? g.kind };
  const list = (store[key] ??= []);
  // Aynı şey kısa süre içinde ikinci kez yazılmasın
  if (list.some((x) => x.text === m.text && now - x.at < 6 * 60)) return;
  list.push(m);
  if (list.length > MAX) compress(list, now);
  version++;
}

/** Eski ve önemsiz anıları tek bir özette birleştir; önemliler (4–5) dokunulmaz kalır */
function compress(list: PersonMemory[], now: number) {
  const candidates = list
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => m.kind !== 'ozet' && m.imp <= 3 && now - m.at > DAY)
    .sort((a, b) => a.m.imp - b.m.imp || a.m.at - b.m.at)
    .slice(0, MERGE);
  if (candidates.length >= 2) {
    const picked = candidates.sort((a, b) => a.m.at - b.m.at);
    const summary = picked.map(({ m }) => m.text.replace(/\.$/, '')).join('; ');
    const old = list.find((m) => m.kind === 'ozet');
    const drop = new Set(picked.map(({ i }) => i));
    const rest = list.filter((_, i) => !drop.has(i));
    if (old) {
      old.text = `Eski anılar: ${`${old.text.replace(/^Eski anılar: /, '')}; ${summary}`.slice(-260)}`;
      old.at = Math.max(old.at, picked[picked.length - 1].m.at);
    } else {
      rest.unshift({ at: picked[picked.length - 1].m.at, text: `Eski anılar: ${summary}`.slice(0, 260), imp: 2, kind: 'ozet' });
    }
    list.length = 0;
    list.push(...rest.sort((a, b) => a.at - b.at));
  }
  // Hâlâ fazlaysa en önemsiz ve en eskiyi at
  while (list.length > MAX) {
    let worst = 0;
    for (let i = 1; i < list.length; i++) if (score(list[i], now) < score(list[worst], now)) worst = i;
    list.splice(worst, 1);
  }
}

function score(m: PersonMemory, now: number): number {
  const days = Math.max(0, (now - m.at) / DAY);
  return m.imp * 3 - Math.min(8, days / 4) + (m.kind === 'ozet' ? 2 : 0);
}

export function agoText(now: number, at: number): string {
  const min = Math.max(0, now - at);
  if (min < 60) return 'az önce';
  if (min < DAY) return `${Math.round(min / 60)} saat önce`;
  const d = Math.round(min / DAY);
  if (d < 14) return `${d} gün önce`;
  if (d < 60) return `${Math.round(d / 7)} hafta önce`;
  if (d < 330) return `${Math.round(d / 30)} ay önce`;
  const y = d / 360;
  return y < 1.5 ? 'bir yıl kadar önce' : `${Math.round(y)} yıl kadar önce`;
}

/** Kişinin anıları: önem ve yakınlığa göre en anlamlı n tanesi, zaman sırasıyla */
export function recall(id: string, now: number, n = 6): PersonMemory[] {
  const list = store[personKey(id)];
  if (!list?.length) return [];
  return [...list]
    .sort((a, b) => score(b, now) - score(a, now))
    .slice(0, n)
    .sort((a, b) => a.at - b.at);
}

/** Anlatıcıya giden satır: "seninle anıları: …" (yoksa null) */
export function memoryLine(id: string, now: number, n = 6): string | null {
  // Aynı anı birden çok kez yazılmışsa (ör. "romantik bir an") tek satırda say
  const all = recall(id, now, n * 3);
  if (!all.length) return null;
  const groups = new Map<string, { m: PersonMemory; count: number }>();
  for (const m of all) {
    const g = groups.get(m.text);
    if (g) {
      g.count++;
      if (m.at > g.m.at) g.m = m;
    } else groups.set(m.text, { m, count: 1 });
  }
  // Eski bir tanışma, başka anı varken yer kaplamasın; tek anıysa "uzun zamandır tanıyor" olarak söylenir
  const isMeet = (m: PersonMemory) => /tanıştı/.test(m.text) && m.imp <= 1;
  let pool = [...groups.values()];
  if (pool.some((g) => !isMeet(g.m))) pool = pool.filter((g) => !isMeet(g.m) || now - g.m.at < 30 * DAY);
  else if (pool.every((g) => isMeet(g.m) && now - g.m.at >= 30 * DAY)) return `seninle ilgili hatırladıkları: seni ${agoText(now, pool[0].m.at).replace(' önce', 'dır')} tanıyor; aranızda anılacak bir olay geçmedi`;
  const ms = pool
    .sort((a, b) => score(b.m, now) - score(a.m, now))
    .slice(0, n)
    .sort((a, b) => a.m.at - b.m.at);
  return `seninle ilgili hatırladıkları (yalnızca bu kişi bilir; uygun düşerse kendiliğinden anabilir): ${ms
    .map(({ m, count }) => `${m.kind === 'ozet' ? '' : `(${count > 1 ? `${count} kez, en son ` : ''}${agoText(now, m.at)}${m.imp >= 4 ? ', unutmaz' : ''}) `}${m.text.replace(/\.+$/, '')}`)
    .join(' / ')}`;
}

/** Kendiliğinden anılacak önemli bir anı: en az bir gün önce olmuş, önemi ≥ 3 */
export function memorableFor(id: string, now: number): PersonMemory | null {
  const list = store[personKey(id)] ?? [];
  const xs = list.filter((m) => m.kind !== 'ozet' && m.imp >= 3 && now - m.at > DAY && (m.told == null || now - m.told > 7 * DAY));
  if (!xs.length) return null;
  const m = xs[rollDie(xs.length) - 1];
  m.told = now;
  version++;
  return m;
}
