import type { SettlementId } from '../economySimulation';
import type { LandmarkId } from '../worldData';
import { rollDie } from './dice';

export type PolyView = 'acik' | 'belki' | 'kapali';

export interface AdultProfile {
  femboy: boolean;
  /** 0…100: cinselliğe ne kadar istekli, ne kadar sık kendisi girişir */
  libido: number;
  /** Sevdiği şeyler (rol notu) */
  desires: string[];
  /** Çoklu ilişkiye bakışı */
  poly: PolyView;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Kimliğe bağlı 0…99 arası sabit bir sayı (her tuz için farklı) */
function roll(id: string, salt: string): number {
  return hash(`${salt}:${id}`) % 100;
}

export const DESIRES = [
  'yavaş ve şefkatli sevişmek',
  'tutkulu ve hızlı olmak',
  'baskın olmak, yönlendirmek',
  'teslim olmak, yönlendirilmek',
  'uzun öpüşmeler ve sarılarak uyumak',
  'açık havada, yıldızların altında',
  'sıcak suda birlikte yıkanmak',
  'masaj ve yavaş dokunuşlar',
  'kulağa fısıldanan sözler, iltifat',
  'rol yapma oyunları',
  'ipek, dantel ve süslü giysiler',
  'gözleri bağlı sürprizler',
  'şakalaşarak, gülerek sevişmek',
  'birden fazla partnerle birlikte olmak',
  'yakalanma heyecanı (saklı köşeler)',
  'karşısındakini uzun uzun baştan çıkarmak',
] as const;

export interface AdultSeed {
  id: string;
  female: boolean;
  age: number;
  /** Tohumda zorlanan değerler */
  femboy?: boolean;
  libido?: number;
  desires?: string[];
  poly?: PolyView;
  jealous?: boolean;
}

/** Bir karakterin +18 profili: tohumdaki değerler, yoksa kimlikten türetilir */
export function adultProfile(s: AdultSeed): AdultProfile {
  const femboy = s.femboy ?? (!s.female && s.age >= 20 && s.age <= 45 && roll(s.id, 'femboy') < 18);
  const libido = s.libido ?? 25 + (roll(s.id, 'libido') % 70);
  let desires = s.desires;
  if (!desires) {
    const a = roll(s.id, 'd1') % DESIRES.length;
    let b = roll(s.id, 'd2') % DESIRES.length;
    if (b === a) b = (b + 5) % DESIRES.length;
    desires = [DESIRES[a], DESIRES[b]];
    if (libido >= 70) desires.push(DESIRES[roll(s.id, 'd3') % DESIRES.length]);
    desires = [...new Set(desires)];
  }
  const p = roll(s.id, 'poly');
  // +18 modunda çoğu kişi çoklu ilişkiye ve çoklu eşliliğe açık; kıskanç olanların bir kısmı ikna ister, çok azı kapalı
  const poly: PolyView = s.poly ?? (s.jealous === false ? 'acik' : s.jealous ? (p < 8 ? 'kapali' : p < 40 ? 'belki' : 'acik') : p < 75 ? 'acik' : p < 95 ? 'belki' : 'kapali');
  return { femboy, libido, desires, poly };
}

export const POLY_LABEL: Record<PolyView, string> = {
  acik: 'çoklu ilişkiye ve çoklu eşliliğe açık; sevgilisinin başka sevgilileri ya da eşleri olmasından rahatsız olmaz',
  belki: 'çoklu ilişkiye ikna edilebilir, ama önce sorulmalı',
  kapali: 'tek eşli; sevgilisini paylaşmak istemez',
};

export const FEMBOY_NOTE = 'femboy: açıkça yetişkin bir erkek, narin ve kadınsı bir tarzı var (süslü giysiler, uzun saç, ince yapı) ve bunu keyifle taşır';

/** Bir sakin ya da kişi için anlatıcıya giden +18 rol notu */
export function adultPersonNote(id: string, female: boolean, age: number): string | null {
  if (age < 18) return null;
  const a = adultProfile({ id, female, age });
  const p: string[] = [];
  if (a.femboy) p.push(FEMBOY_NOTE);
  p.push(`arzusu: ${a.libido >= 70 ? 'yüksek' : a.libido >= 45 ? 'orta' : 'düşük'}; hoşlandıkları: ${a.desires.join(', ')}`);
  return p.join('; ');
}

// ---------------------------------------------------------------------------
// Yabancılar: o gün orada bulunan, ilgi gösteren yetişkinler

const NAMES_M = ['Caspian', 'Lucien', 'Dorian', 'Silas', 'Emeric', 'Adrien', 'Florian', 'Rafe', 'Corin', 'Jasper', 'Valen', 'Tristan', 'Orrin', 'Bastian'];
const NAMES_F = ['Isolde', 'Rosalind', 'Vivienne', 'Marisol', 'Odette', 'Celestine', 'Briar', 'Sabine', 'Lenora', 'Ysolde', 'Delphine', 'Margot', 'Talia', 'Juniper'];
const NAMES_ELF = ['Aerendel', 'Siriel', 'Lirael', 'Thalion', 'Elowen', 'Faelar', 'Naerith', 'Saelis'];
const SURNAMES = ['Vane', 'Marlow', 'Ashby', 'Thorne', 'Wren', 'Delacroix', 'Hale', 'Rook', 'Sterling', 'Fairwind', 'Blackmere', 'Lark'];

export interface StrangerSpec {
  name: string;
  female: boolean;
  femboy: boolean;
  race: 'insan' | 'elf';
  age: number;
  occupation: string;
  look: string;
  traits: string[];
  likes: 'erkek' | 'kadın' | 'ikisi';
  libido: number;
  desires: string[];
  /** İlk hamleyi kendisi mi yapıyor */
  bold: boolean;
}

function pickOf<T>(xs: readonly T[]): T {
  return xs[rollDie(xs.length) - 1];
}

const JOBS: Partial<Record<LandmarkId, string[]>> = {
  tavern: ['handa kalan gezgin bir şair', 'paralı bir kılıç ustası', 'hanın dansçısı', 'yolcu bir kumaş tüccarı', 'kart oyuncusu bir kumarbaz'],
  market: ['baharat satan bir tüccar', 'gezgin bir mücevherci', 'pazarda dolaşan bir simyacı çırağı', 'kumaş satan bir tüccar'],
  harbor: ['bir kayıkçı', 'yük bekleyen bir tayfa'],
  caravanyard: ['yükünü bekleyen bir kervancı', 'kervanla gelen bir dansçı'],
};

/** Yeni bir yabancı tarifi; sid ve mekân, adın değil işinin seçimi içindir */
export function makeStrangerSpec(lm: LandmarkId | null, elfLand: boolean): StrangerSpec {
  const r = rollDie(100);
  const female = r <= 45;
  const femboy = !female && rollDie(100) <= 40;
  const race: 'insan' | 'elf' = elfLand && rollDie(100) <= 70 ? 'elf' : rollDie(100) <= 12 ? 'elf' : 'insan';
  const first = race === 'elf' ? pickOf(NAMES_ELF) : female ? pickOf(NAMES_F) : pickOf(NAMES_M);
  const name = `${first} ${pickOf(SURNAMES)}`;
  const age = race === 'elf' ? 90 + rollDie(200) : 21 + rollDie(17);
  const occupation = pickOf((lm && JOBS[lm]) || ['yoldan geçen bir gezgin', 'yalnız yolculuk eden bir paralı asker', 'gezgin bir şifacı']);
  const body = female
    ? pickOf(['kıvrımlı ve kendinden emin', 'uzun boylu, atletik', 'dolgun dudaklı, kalın kirpikli', 'ince belli, uzun saçlı'])
    : femboy
      ? pickOf(['narin yapılı, uzun saçlı, sürmeli gözlü', 'ince bilekli, ipek gömlekli, kadınsı yüzlü', 'kısa etekli tunik giyen, örgülü saçlı'])
      : pickOf(['geniş omuzlu, sakallı', 'uzun boylu, keskin yüzlü', 'yaralı ama yakışıklı', 'zarif giyimli, temiz yüzlü']);
  const look = `Açıkça yetişkin ${race === 'elf' ? 'bir elf' : female ? 'bir kadın' : 'bir adam'}; ${body}.${femboy ? ' Femboy tarzını saklamaz, keyifle taşır.' : ''}`;
  const traits = [pickOf(['flörtöz', 'utangaç ama meraklı', 'alaycı', 'sıcakkanlı', 'gizemli', 'cüretkâr']), pickOf(['neşeli', 'sakin', 'kurnaz', 'tutkulu', 'kibar'])];
  const likes = pickOf(['erkek', 'kadın', 'ikisi', 'ikisi'] as const);
  const libido = 50 + rollDie(50);
  const a = rollDie(DESIRES.length) - 1;
  const b = (a + 1 + rollDie(DESIRES.length - 1)) % DESIRES.length;
  return { name, female, femboy, race, age, occupation, look, traits, likes, libido, desires: [DESIRES[a], DESIRES[b]], bold: rollDie(100) <= 55 };
}

// ---------------------------------------------------------------------------
// Ahlaksız teklif

export interface IndecentOffer {
  id: string;
  /** Teklifi yapanın tarifi */
  by: string;
  byName: string;
  /** Teklifin hedefi: 'oyuncu' ya da yoldaş kimliği */
  target: string;
  /** Ne istiyor (rol notu) */
  ask: string;
  /** Karşılığında ne veriyor */
  reward: { kind: 'para' | 'bilgi'; amount: number; text: string };
  sid: SettlementId;
  at: number;
  until: number;
  /** Teklifi yapan kötü niyetli mi (ret sonrası kin tutar ama zorlamaz) */
  sleazy: boolean;
}

const OFFERERS = [
  { name: 'Gideon Krell', by: 'şişman, yüzükleri parlayan bir ipek tüccarı', sleazy: true },
  { name: 'Morwen Slate', by: 'soğuk bakışlı, zengin bir dul tefeci', sleazy: true },
  { name: 'Barnaby Thistle', by: 'terli alınlı, gümrük defterini tutan bir kâtip', sleazy: true },
  { name: 'Lady Severine Ashcombe', by: 'pahalı kürkler giymiş, sıkılmış bir soylu kadın', sleazy: false },
  { name: 'Corvin Hask', by: 'göz kırpan, altın dişli bir kervan sahibi', sleazy: true },
  { name: 'Ottilie Brand', by: 'kahkahası yüksek, varlıklı bir genelev işletmecisi', sleazy: false },
  { name: 'Percival Mott', by: 'kibirli, genç bir lonca muhasebecisi', sleazy: true },
];

const ASKS = [
  'bir gece onunla odasında kalmak',
  'bir saatliğine arka odaya gelmek',
  'onun için soyunup dans etmek',
  'bir akşam yemeğinde onun "eşlikçisi" olmak ve gecenin geri kalanında ne isterse',
];

export function makeOffer(sid: SettlementId, target: string, now: number): IndecentOffer {
  const o = pickOf(OFFERERS);
  const kind = pickOf(['para', 'para', 'para', 'bilgi'] as const);
  const amount = kind === 'para' ? 60 + rollDie(20) * 10 : 0;
  const text = kind === 'para' ? `${amount} bakır` : 'şehirde dönen karanlık bir sır (anlatıcı bir söylenti olarak anlatır)';
  return {
    id: `teklif_${now}`,
    by: o.by,
    byName: o.name,
    target,
    ask: pickOf(ASKS),
    reward: { kind, amount, text },
    sid,
    at: now,
    until: now + 6 * 60,
    sleazy: o.sleazy,
  };
}
