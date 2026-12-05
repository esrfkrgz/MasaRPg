/**
 * Canonical regional currency & price scale:
 * 1 Altın = 10 Gümüş = 100 Bakır
 * All internal coin values are stored as integer Bakır (copper) for exact arithmetic.
 */

export const COPPER_PER_SILVER = 10;
export const COPPER_PER_GOLD = 100;

export function goldToCopper(gold: number): number {
  return Math.round(gold * COPPER_PER_GOLD);
}

export function silverToCopper(silver: number): number {
  return Math.round(silver * COPPER_PER_SILVER);
}

/**
 * Formats an integer Bakır (copper) amount cleanly in Altın / Gümüş / Bakır.
 * Examples:
 * - 20 -> "2 Gümüş"
 * - 320 -> "3 Altın 2 Gümüş"
 * - 4500 -> "45 Altın"
 * - 7 -> "7 Bakır"
 */
export function formatMoney(copperRaw: number): string {
  const sign = copperRaw < 0 ? '-' : '';
  const total = Math.round(Math.abs(copperRaw));
  if (total === 0) return '0 Bakır';

  const gold = Math.floor(total / COPPER_PER_GOLD);
  const remAfterGold = total % COPPER_PER_GOLD;
  const silver = Math.floor(remAfterGold / COPPER_PER_SILVER);
  const copper = remAfterGold % COPPER_PER_SILVER;

  const parts: string[] = [];
  if (gold > 0) parts.push(`${gold.toLocaleString('tr-TR')} Altın`);
  if (silver > 0) parts.push(`${silver} Gümüş`);
  if (copper > 0 && gold === 0) parts.push(`${copper} Bakır`);

  return sign + parts.join(' ');
}

/**
 * Compact label for map overlays and dense stats (e.g. "3,2 Altın" or "8 Gümüş").
 */
export function formatMoneyCompact(copperRaw: number): string {
  const sign = copperRaw < 0 ? '-' : '';
  const total = Math.round(Math.abs(copperRaw));
  if (total === 0) return '0 Bakır';
  if (total >= COPPER_PER_GOLD) {
    const goldVal = total / COPPER_PER_GOLD;
    const formatted = Number.isInteger(goldVal)
      ? goldVal.toLocaleString('tr-TR')
      : goldVal.toFixed(1).replace('.', ',');
    return `${sign}${formatted} Altın`;
  }
  if (total >= COPPER_PER_SILVER) {
    const silverVal = total / COPPER_PER_SILVER;
    const formatted = Number.isInteger(silverVal)
      ? String(silverVal)
      : silverVal.toFixed(1).replace('.', ',');
    return `${sign}${formatted} Gümüş`;
  }
  return `${sign}${total} Bakır`;
}

export interface TariffCategory {
  title: string;
  items: { label: string; price: string; note?: string }[];
}

export const REGIONAL_ECONOMY_TARIFF: TariffCategory[] = [
  {
    title: 'Yiyecek ve İçecek (Han)',
    items: [
      { label: 'Ekmek / Çorba / Bir Maşrapa Bira', price: '2–4 Bakır', note: 'üçü ~7–8 Bakır' },
      { label: 'Sıcak Akşam Yemeği', price: '6–8 Bakır', note: 'et + ekmek + bira' },
    ],
  },
  {
    title: 'Han Konaklaması (Gecelik)',
    items: [
      { label: 'Samanlık / Ortak Salon', price: '3–5 Bakır' },
      { label: 'Standart Özel Oda', price: '2 Gümüş', note: '20 Bakır' },
      { label: 'İyi / Tüccar Odası', price: '5–7 Gümüş', note: '0,5–0,7 Altın' },
    ],
  },
  {
    title: 'Günlük Yevmiyeler',
    items: [
      { label: 'Gündelikçi / Tarım İşçisi', price: '3–4 Gümüş / gün', note: 'günlük gider ~8–10 Bakır' },
      { label: 'Şehir / Kervan Muhafızı', price: '8–10 Gümüş / gün', note: 'oda + yemek ~3,5 Gümüş' },
    ],
  },
  {
    title: 'Parti Gideri ve Lonca Ödülleri',
    items: [
      { label: 'Parti Günlük Han & Bakım', price: '1,5–2 Altın / gün', note: '4–5 kişi' },
      { label: '1 Goblin Kulağı Ödülü', price: '2 Gümüş', note: '5 kulak = 1 Altın' },
      { label: 'Orman Bitki Görevi', price: '15–25 Altın' },
      { label: 'Hayvan / Yırtıcı Avı', price: '25–45 Altın' },
      { label: 'Küçük Goblin Kampı (16–20)', price: '40–55 Altın' },
      { label: 'Büyük Goblin Kampı (> 20)', price: '90–150 Altın' },
    ],
  },
];
