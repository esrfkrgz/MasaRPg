/**
 * Bedensel ihtiyaçlar: açlık, susuzluk, yorgunluk, uykusuzluk (0 = hiç, 100 = dayanılmaz).
 * Zaman yalnızca eylemlerle aktığı için bunlar da yalnızca eylemlerle değişir.
 */

export type NeedId = 'aclik' | 'susuzluk' | 'yorgunluk' | 'uyku';
export type Activity = 'idle' | 'walk' | 'rest' | 'sleep';

export const NEED_LABEL: Record<NeedId, string> = {
  aclik: 'Açlık',
  susuzluk: 'Susuzluk',
  yorgunluk: 'Yorgunluk',
  uyku: 'Uyku',
};

export const NEED_IDS: NeedId[] = ['aclik', 'susuzluk', 'yorgunluk', 'uyku'];

export type Needs = Record<NeedId, number>;

/** Hava ve mevsimin artış hızlarına çarpanı (yalnızca artışları etkiler) */
export type NeedMods = Partial<Record<NeedId, number>>;

/** Saat başına değişim */
const RATES: Record<Activity, Needs> = {
  idle: { aclik: 4, susuzluk: 5, yorgunluk: 1, uyku: 4 },
  walk: { aclik: 6, susuzluk: 9, yorgunluk: 13, uyku: 5 },
  rest: { aclik: 3, susuzluk: 4, yorgunluk: -25, uyku: 3 },
  sleep: { aclik: 2, susuzluk: 2, yorgunluk: -30, uyku: -14 },
};

export function startingNeeds(): Needs {
  // Uyanmış ama bir süredir yememiş, içmemiş
  return { aclik: 35, susuzluk: 30, yorgunluk: 10, uyku: 5 };
}

/** İhtiyaçları ilerletir; yukarı doğru geçilen eşikleri döndürür. */
export function stepNeeds(n: Needs, minutes: number, activity: Activity, mods: NeedMods = {}, recovery = 1): { id: NeedId; level: number }[] {
  const crossed: { id: NeedId; level: number }[] = [];
  const h = minutes / 60;
  for (const id of NEED_IDS) {
    const before = n[id];
    const rate = RATES[activity][id];
    const after = Math.max(0, Math.min(100, before + (rate > 0 ? rate * (mods[id] ?? 1) : rate * recovery) * h));
    n[id] = after;
    for (const lvl of [50, 70, 90]) if (before < lvl && after >= lvl) crossed.push({ id, level: lvl });
  }
  return crossed;
}

export function needWord(id: NeedId, v: number): string {
  const words: Record<NeedId, [string, string, string, string]> = {
    aclik: ['tok', 'hafif aç', 'aç', 'çok aç, midesi kazınıyor'],
    susuzluk: ['susuz değil', 'hafif susamış', 'susamış', 'çok susamış, ağzı kurumuş'],
    yorgunluk: ['dinç', 'biraz yorgun', 'yorgun', 'bitkin, bacakları titriyor'],
    uyku: ['uyanık', 'biraz uykulu', 'uykulu', 'gözleri kapanıyor'],
  };
  const w = words[id];
  return v < 30 ? w[0] : v < 55 ? w[1] : v < 85 ? w[2] : w[3];
}

export function crossingNote(id: NeedId, level: number): string {
  const t: Record<NeedId, Record<number, string>> = {
    aclik: { 50: 'Karnın acıkmaya başladı.', 70: 'Acıktın; miden guruldamaya başladı.', 90: 'Açlıktan halsizsin.' },
    susuzluk: { 50: 'Boğazın kurumaya başladı.', 70: 'Susadın; ağzın kurudu.', 90: 'Susuzluktan başın dönüyor.' },
    yorgunluk: { 50: 'Bacakların yorulmaya başladı.', 70: 'Yoruldun; dinlenmen gerek.', 90: 'Bitkinsin; daha fazla zor yürürsün.' },
    uyku: { 50: 'Esnemeye başladın.', 70: 'Uykun geldi.', 90: 'Gözlerin kapanıyor; uyuman gerek.' },
  };
  return t[id][level];
}

/** Dinlenmenin sonunda bedenin gerçek hâli: anlatıcı "gücün yerine geldi" diye uydurmasın */
export function restedNote(tired: number): string {
  if (tired < 30) return 'Dinçsin.';
  const more = Math.ceil((((tired - 25) / 25) * 60) / 5) * 5;
  return `${tired < 55 ? 'Biraz toparlandın ama tam dinlenmiş değilsin' : 'Hâlâ yorgunsun'}; iyice dinlenmek için ~${more} dk daha gerek.`;
}

export function describeNeeds(n: Needs): string {
  return NEED_IDS.map((id) => `${NEED_LABEL[id]} ${Math.round(n[id])}/100 (${needWord(id, n[id])})`).join(', ');
}
