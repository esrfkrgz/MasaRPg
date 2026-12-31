/**
 * Karar kuralı: dünyadaki herkes için tek yöntem.
 *
 * Durum, motorun bildiği gerçeklerden 0-10 puanlara çevrilir. Her puan bir huyla çarpılır
 * (durum × huy / 10) ve bir güdü olur. Bir seçeneğin gücü en güçlü nedeni ile ötekilerin
 * yarısıdır; yalnızca destekleyen nedenler sayılır, eksi puan yoktur. Öndeki açık ara öndeyse
 * karar kesindir, puanlar yakınsa zar atılır. Verilen karar, puanlar değişene kadar hatırlanır.
 *
 * Bu dosya sahneyi, oyuncuyu ya da ekranı bilmez; kim, neye, hangi nedenle karar veriyorsa buradan geçer.
 */

export type Trait = 'merhamet' | 'sorumluluk' | 'cikar' | 'cesaret' | 'temkin' | 'durustluk' | 'sadakat' | 'gurur' | 'merak';
export type Traits = Record<Trait, number>;
export const TRAITS: Trait[] = ['merhamet', 'sorumluluk', 'cikar', 'cesaret', 'temkin', 'durustluk', 'sadakat', 'gurur', 'merak'];

const clamp = (v: number, a = 0, b = 10) => Math.max(a, Math.min(b, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Oyundaki sıfatların huylara etkisi (residents.ts, leaderFamilies.ts, companions.ts, npcMind.ts) */
const WORDS: [RegExp, Partial<Traits>][] = [
  [/şefkat|yardımsever|cömert$|yufka|fedakâr|vicdanlı|babacan|nazik|iyi kalpli/, { merhamet: 3 }],
  [/güler yüzlü|sevimli|kibar|neşeli/, { merhamet: 1 }],
  [/kollar|koruyucu/, { merhamet: 2, sadakat: 2 }],
  [/acımasız|zalim/, { merhamet: -4 }],
  [/^sert|soğuk$|mesafeli|vicdanı rahat/, { merhamet: -2 }],
  [/kindar/, { merhamet: -1, gurur: 3 }],
  [/açgözlü|cimri|hırslı|^aç$/, { cikar: 4 }],
  [/hesapçı|kurnaz|pazarlıkçı|kumarbaz/, { cikar: 3 }],
  [/kıskanç|cömert görünen/, { cikar: 2, merhamet: -1 }],
  [/^cömert$|fedakâr/, { cikar: -2 }],
  [/dürüst|sözünün eri|açık sözlü|dobra|onurlu|güvenilir|vicdanlı|sözünü sakınmaz/, { durustluk: 3 }],
  [/kurnaz|iki yüzlü|yalancı|sinsi/, { durustluk: -3 }],
  [/tatlı dilli|abartıcı/, { durustluk: -2 }],
  [/adil/, { durustluk: 2, sorumluluk: 2 }],
  [/kural|titiz|mükemmeliyetçi|çalışkan|yorulmaz/, { sorumluluk: 3 }],
  [/dikkatli|güvenilir/, { sorumluluk: 2 }],
  [/kumarbaz|bağımsız/, { sorumluluk: -2 }],
  [/yorgun|uykusuz/, { sorumluluk: 1, merak: -2, merhamet: -1 }],
  [/cesur|gözü kara|atak|kavgacı|soğukkanlı|maceracı/, { cesaret: 3, temkin: -2 }],
  [/güçlü|yetenekli okçu/, { cesaret: 2 }],
  [/korkak|ürkek/, { cesaret: -3, temkin: 3 }],
  [/çekingen|utangaç|içine kapanık/, { cesaret: -1, temkin: 1 }],
  [/temkinli|ihtiyatlı|kuşkucu|şüpheci|güvensiz|dikkatli/, { temkin: 3 }],
  [/uyanık|sezgili|pratik/, { temkin: 1, merak: 1 }],
  [/saf|aceleci/, { temkin: -3 }],
  [/gurur|kibirli|alıngan|öfkeli|kavgacı|dik başlı|onurlu|huysuz/, { gurur: 3 }],
  [/inatçı|iğneleyici|sabırsız|alaycı|çekici/, { gurur: 1 }],
  [/sabırlı|sakin|bilge/, { gurur: -2 }],
  [/meraklı|kulağı delik|dedikodu|eski maceracı|hayalperest|yenilikçi/, { merak: 3 }],
  [/gözlemci|zeki|hevesli|girişken/, { merak: 2 }],
  [/konuşkan|geveze|çok konuşan|şakacı|hızlı/, { merak: 1, temkin: -1 }],
  [/sessiz|az konuşan|yalnız/, { merak: -1, temkin: 1 }],
  [/sadık|vefalı|sır tutucu/, { sadakat: 3 }],
];

/** Meslek de insanı belli eder */
const JOBS: [RegExp, Partial<Traits>][] = [
  [/muhafız|nöbet|çavuş|komutan|bekçi|gözcü/, { sorumluluk: 2, cesaret: 1 }],
  [/tüccar|satıcı|elçi|kervanbaşı/, { cikar: 1 }],
  [/şifa|hekim|ebe\b|otacı|rahip|hacı/, { merhamet: 2 }],
  [/avcı|izci|kaçak/, { temkin: 1 }],
  [/ozan|gezgin|haritacı|arşiv/, { merak: 2 }],
  [/hancı/, { sorumluluk: 1, merak: 1 }],
];

const LEANING: Record<string, Partial<Traits>> = {
  iyi: { merhamet: 1, durustluk: 1, cikar: -1 },
  kötü: { merhamet: -3, durustluk: -3, cikar: 2, sorumluluk: -1 },
};

/** Aynı girdiye hep aynı 0-1 sayısı: kayıt yeniden açılınca karar değişmez */
export function seeded(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export interface TraitSource {
  id: string;
  words: string[];
  /** Elle yazılmış kişilik eksenleri (-2..2); varsa sıfatlardan önce gelir */
  axes?: { cesaret: number; merhamet: number; hirs: number; durustluk: number; sadakat: number };
  leaning?: string;
  occupation?: string;
}

/** Kişinin huyları: 1-9, 5 sıradan. Sıfatı az olanlar birbirinin aynı olmasın diye meslek ve küçük bir kişisel fark eklenir. */
export function traitsOf(p: TraitSource): Traits {
  const h = Object.fromEntries(TRAITS.map((t) => [t, 5])) as Traits;
  const add = (d: Partial<Traits>) => {
    for (const t of Object.keys(d) as Trait[]) h[t] += d[t]!;
  };
  for (const w of p.words) for (const [re, d] of WORDS) if (re.test(w.toLocaleLowerCase('tr').trim())) add(d);
  const job = (p.occupation ?? '').toLocaleLowerCase('tr');
  for (const [re, d] of JOBS) if (re.test(job)) add(d);
  if (p.leaning && LEANING[p.leaning]) add(LEANING[p.leaning]);
  for (const t of TRAITS) h[t] += Math.round(seeded(`${p.id}/${t}`) * 2 - 1);
  if (p.axes) {
    const a = p.axes;
    Object.assign(h, { cesaret: 5 + a.cesaret * 2, merhamet: 5 + a.merhamet * 2, cikar: 5 + a.hirs * 2, durustluk: 5 + a.durustluk * 2, sadakat: 5 + a.sadakat * 2 });
  }
  for (const t of TRAITS) h[t] = clamp(h[t], 1, 9);
  return h;
}

/** Bir güdünün hangi huya dayandığı ve sahnede nasıl söyleneceği. ters: huyun eksikliği çalışır. */
const MOTIVES = {
  ihtiyac: { trait: 'merhamet', text: 'senin hâline acıması' },
  yakinlik: { trait: 'sadakat', text: 'sana duyduğu yakınlık' },
  kazanc: { trait: 'cikar', text: 'bundan kazanacağı şey' },
  bedel: { trait: 'cikar', text: 'elindekinden vermek istememesi' },
  is: { trait: 'sorumluluk', text: 'kendi işi' },
  yanlis: { trait: 'durustluk', text: 'bunun yanlış olması' },
  dogru: { trait: 'durustluk', text: 'doğruyu söylemek istemesi' },
  kacamak: { trait: 'durustluk', text: 'gerçeği saklamaya yatkınlığı', inverse: true },
  tehlike: { trait: 'temkin', text: 'kendine bir şey olmasından korkması' },
  kusku: { trait: 'temkin', text: 'sana güvenmemesi' },
  hakaret: { trait: 'gurur', text: 'gururuna dokunması' },
  meydan: { trait: 'cesaret', text: 'gözünü korkutamaman' },
  ilgi: { trait: 'merak', text: 'merakı' },
  bag: { trait: 'sadakat', text: 'başkasına verdiği söz' },
  /** Huydan bağımsız, doğrudan kişinin kendi isteği ya da isteksizliği */
  istek: { trait: null, text: 'kendi isteği' },
  isteksiz: { trait: null, text: 'içinden gelmemesi' },
  acele: { trait: null, text: 'her şeyin fazla hızlı gitmesi' },
} as const satisfies Record<string, { trait: Trait | null; text: string; inverse?: boolean }>;
export type Motive = keyof typeof MOTIVES;
export type Situation = Partial<Record<Motive, number>>;

export interface Choice<Id extends string = string> {
  id: Id;
  reasons: Motive[];
  /** Kırmızı çizgi: puanı ne olursa olsun seçilemez */
  forbidden?: boolean;
}

/** Hatırlanan karar: puanlar bundan 1'den az oynadıysa yeniden zar atılmaz */
export interface PastDecision {
  id: string;
  v: Record<string, number>;
}

export interface Verdict<Id extends string = string> {
  id: Id;
  /** Seçilenin en güçlü nedeni, sahnede söylenecek hâliyle */
  why: string;
  motive: Motive | null;
  /** Seçeneklerin güçleri */
  scores: Record<string, number>;
  /** Öndekinin olasılığı (0.5-1) ve zar atıldıysa sonucu (1-100) */
  chance: number;
  roll: number | null;
  remembered: boolean;
}

function strength(c: Choice, s: Situation, h: Traits): { v: number; motive: Motive | null } {
  const parts = c.reasons
    .map((m) => {
      const { trait, inverse } = MOTIVES[m] as { trait: Trait | null; inverse?: boolean };
      const t = trait ? (inverse ? 10 - h[trait] : h[trait]) : 10;
      return { m, v: (clamp(s[m] ?? 0) * t) / 10 };
    })
    .filter((p) => p.v > 0)
    .sort((a, b) => b.v - a.v);
  return { v: round1(parts.reduce((sum, p, i) => sum + p.v * (i ? 0.5 : 1), 0)), motive: parts[0]?.m ?? null };
}

/** Öndekinin kazanma olasılığı: eşitse %50, fark öndekinin %30'una varınca kesin */
export const oddsOf = (gap: number, top: number) => (top <= 0 ? 0.5 : Math.min(1, 0.5 + gap / top / 0.6));

/** past: aynı kişinin aynı konudaki son kararı. seed: zarın bağlı olduğu yazı (kişi, konu, gün). */
export function decideBetween<Id extends string>(h: Traits, s: Situation, choices: Choice<Id>[], seed: string, past?: PastDecision): Verdict<Id> {
  const all = choices.map((c) => ({ c, ...strength(c, s, h) }));
  const open = all.filter((x) => !x.c.forbidden).sort((a, b) => b.v - a.v);
  const scores = Object.fromEntries(all.map((x) => [x.c.id, x.v]));
  const [a, b] = open;
  const chance = b ? oddsOf(a.v - b.v, a.v) : 1;
  let win = a;
  let roll: number | null = null;
  let remembered = false;
  const old = past && open.find((x) => x.c.id === past.id);
  if (old && chance < 1 && open.every((x) => Math.abs(x.v - (past!.v[x.c.id] ?? 99)) < 1)) {
    win = old;
    remembered = true;
  } else if (chance < 1) {
    roll = Math.floor(seeded(`${seed}|${open.map((x) => `${x.c.id}${x.v}`).join()}`) * 100) + 1;
    win = roll <= Math.round(chance * 100) ? a : b;
  }
  return { id: win.c.id, motive: win.motive, why: win.motive ? MOTIVES[win.motive].text : '', scores, chance, roll, remembered };
}

/**
 * Doğru cevabı olmayan, yalnızca huydan gelen seçimler (kişinin kendiliğinden yapacağı şey): her seçeneğin şansı
 * gücüyle büyür. Öndeki kesin kazanmaz; zayıf seçenek de ara sıra çıkar, böylece kişi tek bir şeye saplanmaz.
 */
export function drawByNature<Id extends string>(h: Traits, s: Situation, choices: Choice<Id>[], rand: () => number = Math.random): { id: Id; why: string; chances: Record<string, number> } {
  const all = choices.filter((c) => !c.forbidden).map((c) => ({ c, ...strength(c, s, h) }));
  const weight = (v: number) => 0.5 + v * v * 0.2;
  const total = all.reduce((sum, x) => sum + weight(x.v), 0);
  let left = rand() * total;
  const win = all.find((x) => (left -= weight(x.v)) < 0) ?? all[all.length - 1];
  return { id: win.c.id, why: win.motive ? MOTIVES[win.motive].text : '', chances: Object.fromEntries(all.map((x) => [x.c.id, Math.round((weight(x.v) / total) * 100)])) };
}
