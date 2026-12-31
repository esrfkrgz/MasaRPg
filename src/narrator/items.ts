import type { GoodId } from '../economySimulation';

/**
 * Eşya kataloğu: envanterdeki her eşyanın adı bu listedeki `name` ile aynıdır.
 *
 * Para birimi bakır sikkedir: 10 bakır = 1 gümüş, 10 gümüş = 1 altın (görev ödülleri altın olarak verilir).
 * `price` normal zamandaki bakır fiyatıdır; yerleşimin o malın fiyat endeksi (`good`) ile çarpılır.
 */

export type ItemKind = 'yiyecek' | 'icecek' | 'giysi' | 'silah' | 'alet' | 'doga' | 'zirh' | 'sifa' | 'konak' | 'hediye' | 'kitap';

export interface ItemDef {
  name: string;
  /** Oyuncunun ya da modelin yazabileceği anahtar sözcükler (Türkçe harfler sadeleştirilmiş) */
  keys: string[];
  kind: ItemKind;
  good: GoodId;
  price: number;
  /** Yenirse ya da içilirse */
  food?: { aclik: number; susuzluk: number };
  /** Silahsa hasar zarı [adet, yüz] */
  dmg?: [number, number];
  /** Giyilince: çizme yalın ayaklığı bitirir */
  wear?: 'ayak' | 'ust';
  /** Satılmaz (yalnızca toplanır) */
  noBuy?: boolean;
  /** Yerinde tüketilen hizmet (sıcak yemek, bira): envantere girmez */
  service?: boolean;
  /** Zırh: zırh sınıfına katkı */
  ac?: number;
  /** Kullanılınca iyileştirir: [zar adedi, zar yüzü, sabit] */
  heal?: [number, number, number];
  /** Handa bir gecelik oda (hizmet) */
  lodging?: boolean;
  /** Kullanılınca bölge haritası açılır: arazinin sisi kalkar (kamplar, canlılar gizli kalır) */
  regionMap?: boolean;
  /** Kitap: okununca bir beceriyi geliştirir (en çok cap düzeyine); literacy: okuma bilmek gerekir */
  book?: { skill: import('./skills').SkillId; cap: number; literacy: boolean; recipe?: string };
  /** Kalkan: zırh sınıfına katkı (kalkan becerisiyle artar) */
  shield?: number;
  /** Uzaktan silah (yay) */
  ranged?: boolean;
}

export const ITEMS: ItemDef[] = [
  // Doğada toplananlar (satılabilir ama pazarda alınmaz)
  { name: 'bir avuç yabani yemiş', keys: ['yemis', 'meyve', 'bogurtlen'], kind: 'doga', good: 'tahil', price: 4, food: { aclik: 22, susuzluk: 6 }, noBuy: true },
  { name: 'birkaç yenebilir mantar', keys: ['mantar'], kind: 'doga', good: 'tahil', price: 6, food: { aclik: 18, susuzluk: 0 }, noBuy: true },
  { name: 'birkaç yenebilir yabani kök', keys: ['kok'], kind: 'doga', good: 'tahil', price: 3, food: { aclik: 15, susuzluk: 0 }, noBuy: true },
  { name: 'sağlam bir değnek', keys: ['degnek', 'sopa', 'dal'], kind: 'doga', good: 'odun', price: 1, dmg: [1, 4], noBuy: true },
  { name: 'keskin kenarlı bir çakmaktaşı', keys: ['cakmaktasi', 'tas'], kind: 'doga', good: 'tuz', price: 1, dmg: [1, 3], noBuy: true },

  // Yiyecek ve içecek
  { name: 'bir somun ekmek', keys: ['ekmek', 'somun'], kind: 'yiyecek', good: 'tahil', price: 5, food: { aclik: 30, susuzluk: 0 } },
  { name: 'bir parça peynir', keys: ['peynir'], kind: 'yiyecek', good: 'et', price: 8, food: { aclik: 25, susuzluk: 0 } },
  { name: 'bir torba elma', keys: ['elma'], kind: 'yiyecek', good: 'tahil', price: 4, food: { aclik: 14, susuzluk: 8 } },
  { name: 'kurutulmuş et', keys: ['kurutulmus', 'pastirma', 'kuru et', 'et'], kind: 'yiyecek', good: 'et', price: 15, food: { aclik: 40, susuzluk: 0 } },
  { name: 'tuzlanmış balık', keys: ['balik'], kind: 'yiyecek', good: 'et', price: 10, food: { aclik: 30, susuzluk: 0 } },
  { name: 'sıcak bir kâse yemek', keys: ['sicak', 'yemek', 'corba', 'kase', 'tabak'], kind: 'yiyecek', good: 'et', price: 12, food: { aclik: 55, susuzluk: 10 }, service: true },
  { name: 'bir maşrapa bira', keys: ['bira', 'masrapa', 'sarap', 'icki'], kind: 'icecek', good: 'tahil', price: 4, food: { aclik: 5, susuzluk: 30 }, service: true },

  // Giysi
  { name: 'bir çift deri çizme', keys: ['cizme', 'ayakkabi', 'cizmeler', 'carik'], kind: 'giysi', good: 'ozel', price: 150, wear: 'ayak' },
  { name: 'yün bir pelerin', keys: ['pelerin', 'harmaniye', 'kaban'], kind: 'giysi', good: 'ozel', price: 200, wear: 'ust' },

  // Alet
  { name: 'deri bir su tulumu (dolu)', keys: ['tulum', 'matara', 'su kabi'], kind: 'alet', good: 'ozel', price: 30 },
  { name: 'bir sırt çantası', keys: ['canta', 'heybe'], kind: 'alet', good: 'ozel', price: 80 },
  { name: 'bir yün battaniye', keys: ['battaniye', 'yorgan'], kind: 'alet', good: 'ozel', price: 60 },
  { name: 'kenevir ip', keys: ['ip', 'halat'], kind: 'alet', good: 'ozel', price: 30 },
  { name: 'bir bölge haritası', keys: ['bolge haritasi', 'harita', 'parsomen harita'], kind: 'alet', good: 'ozel', price: 60, regionMap: true },
  { name: 'çakmak takımı', keys: ['cakmak', 'kav', 'ates'], kind: 'alet', good: 'demir', price: 40 },

  // Silah
  { name: 'bir av bıçağı', keys: ['bicak', 'hancer'], kind: 'silah', good: 'demir', price: 180, dmg: [1, 4] },
  { name: 'bir mızrak', keys: ['mizrak'], kind: 'silah', good: 'demir', price: 250, dmg: [1, 6] },
  { name: 'bir kısa kılıç', keys: ['kilic'], kind: 'silah', good: 'demir', price: 800, dmg: [1, 8] },
  { name: 'paslı bir goblin hançeri', keys: ['goblin hanceri', 'pasli hancer'], kind: 'silah', good: 'demir', price: 30, dmg: [1, 6], noBuy: true },
  { name: 'bir savaş baltası', keys: ['balta'], kind: 'silah', good: 'demir', price: 450, dmg: [1, 8] },

  // Zırh (satın alınınca giyilir; en iyisi geçerli)
  { name: 'kalın deri bir yelek', keys: ['deri zirh', 'yelek', 'zirh'], kind: 'zirh', good: 'ozel', price: 300, ac: 2 },
  { name: 'pullu bir zırh yeleği', keys: ['pullu', 'zincir', 'demir zirh'], kind: 'zirh', good: 'demir', price: 1200, ac: 4 },

  // Şifa (şifahane, pazar)
  { name: 'temiz sargı bezi', keys: ['sargi', 'bez', 'bandaj'], kind: 'sifa', good: 'ozel', price: 15, heal: [1, 4, 1] },
  { name: 'bir kavanoz şifalı merhem', keys: ['merhem', 'ilac', 'iksir'], kind: 'sifa', good: 'ozel', price: 60, heal: [2, 4, 2] },
  { name: 'şifacı bakımı', keys: ['bakim', 'tedavi', 'sifaci', 'pansuman', 'yara'], kind: 'sifa', good: 'ozel', price: 40, heal: [3, 6, 3], service: true },

  // Han
  { name: 'handa bir gecelik oda', keys: ['oda', 'yatak', 'konak', 'gecelik'], kind: 'konak', good: 'odun', price: 20, service: true, lodging: true },

  // Yoldaş hediyeleri (pazarda alınmaz ama satılabilir; kese yenir)
  { name: 'kurutulmuş yemişlerle dolu bir kese', keys: ['yemis kesesi', 'kese', 'kuru yemis', 'kurutulmus yemis'], kind: 'hediye', good: 'tahil', price: 8, food: { aclik: 25, susuzluk: 0 }, noBuy: true },
  { name: 'oyma bir ahşap tılsım', keys: ['tilsim', 'muska', 'oyma'], kind: 'hediye', good: 'ozel', price: 12, noBuy: true },
  { name: 'örülmüş bir bileklik', keys: ['bileklik', 'bilezik'], kind: 'hediye', good: 'ozel', price: 10, noBuy: true },
  { name: 'parlak bir dere taşı', keys: ['dere tasi', 'parlak tas'], kind: 'hediye', good: 'tuz', price: 2, noBuy: true },

  // Lonca için (pazarda satılmaz)
  { name: 'bir demet şifalı ot', keys: ['sifali ot', 'ot demeti', 'demet'], kind: 'doga', good: 'ozel', price: 12, noBuy: true, heal: [1, 2, 0] },

  // Av ve toplayıcılık (beceri sistemi)
  { name: 'taze av eti', keys: ['taze et', 'av eti', 'cig et', 'geyik eti', 'domuz eti'], kind: 'doga', good: 'et', price: 12, food: { aclik: 12, susuzluk: 0 }, noBuy: true },
  { name: 'bir hayvan postu', keys: ['post', 'deri parcasi', 'ham deri'], kind: 'doga', good: 'ozel', price: 25, noBuy: true },
  { name: 'tabaklanmış deri', keys: ['tabaklanmis', 'islenmis deri'], kind: 'doga', good: 'ozel', price: 45, noBuy: true },
  { name: 'kar çiçeği', keys: ['kar cicegi'], kind: 'doga', good: 'ozel', price: 40, noBuy: true },
  { name: 'yaban balı', keys: ['bal', 'yaban bali'], kind: 'doga', good: 'tahil', price: 20, food: { aclik: 15, susuzluk: 0 }, noBuy: true },
  { name: 'bir parça demir', keys: ['demir parcasi', 'demir kulce', 'kulce'], kind: 'alet', good: 'demir', price: 35 },

  // Pişirilenler ve üretilenler (pazarda alınmaz)
  { name: 'közlenmiş et', keys: ['kozlenmis', 'kebap', 'izgara'], kind: 'yiyecek', good: 'et', price: 14, food: { aclik: 40, susuzluk: 0 }, noBuy: true },
  { name: 'bir kap av yahnisi', keys: ['yahni', 'av yahnisi', 'guvec'], kind: 'yiyecek', good: 'et', price: 25, food: { aclik: 55, susuzluk: 10 }, noBuy: true },
  { name: 'bir matara ada çayı', keys: ['ada cayi', 'cay', 'bitki cayi'], kind: 'icecek', good: 'ozel', price: 8, food: { aclik: 0, susuzluk: 25 }, noBuy: true },
  { name: 'ballı yol çöreği', keys: ['corek', 'yol coregi', 'balli'], kind: 'yiyecek', good: 'tahil', price: 15, food: { aclik: 35, susuzluk: 0 }, noBuy: true },
  { name: 'bir şişe cesaret iksiri', keys: ['cesaret iksiri', 'iksir sisesi'], kind: 'sifa', good: 'ozel', price: 90, noBuy: true },
  { name: 'bir av tuzağı', keys: ['tuzak', 'kapan'], kind: 'alet', good: 'demir', price: 45 },

  // Silah ve kalkan
  { name: 'bir av yayı', keys: ['yay', 'ok ve yay', 'av yayi'], kind: 'silah', good: 'odun', price: 220, dmg: [1, 6], ranged: true },
  { name: 'bir tahta kalkan', keys: ['kalkan'], kind: 'silah', good: 'odun', price: 120, shield: 1 },

  // Kitaplar (Altınova pazarı ve arşivler)
  { name: 'bir alfabe kitabı', keys: ['alfabe', 'harf kitabi', 'okuma kitabi'], kind: 'kitap', good: 'ozel', price: 90, book: { skill: 'okuma', cap: 3, literacy: false } },
  { name: 'Avcının Defteri', keys: ['avcinin defteri', 'av defteri'], kind: 'kitap', good: 'ozel', price: 180, book: { skill: 'iz', cap: 4, literacy: true, recipe: 'tuzak_kur' } },
  { name: 'Otlar Risalesi', keys: ['otlar risalesi', 'ot kitabi', 'bitki kitabi'], kind: 'kitap', good: 'ozel', price: 200, book: { skill: 'otlar', cap: 4, literacy: true, recipe: 'sifali_merhem' } },
  { name: 'Pazarcının Sırları', keys: ['pazarcinin sirlari', 'ticaret kitabi'], kind: 'kitap', good: 'ozel', price: 150, book: { skill: 'pazarlik', cap: 3, literacy: true } },
  { name: 'Kılıç Ustasının Notları', keys: ['kilic ustasinin', 'eskrim kitabi'], kind: 'kitap', good: 'ozel', price: 260, book: { skill: 'kilic', cap: 4, literacy: true } },
  { name: 'Şifa Elkitabı', keys: ['sifa elkitabi', 'sifa kitabi', 'hekim kitabi'], kind: 'kitap', good: 'ozel', price: 220, book: { skill: 'sifa', cap: 4, literacy: true, recipe: 'sargi' } },
  { name: 'Mutfak Defteri', keys: ['mutfak defteri', 'yemek kitabi'], kind: 'kitap', good: 'ozel', price: 120, book: { skill: 'asci', cap: 4, literacy: true, recipe: 'yol_coregi' } },
];

export const EMPTY_WATERSKIN = 'deri bir su tulumu (boş)';

export function foldText(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/â/g, 'a')
    .trim();
}

/** Adlı (usta işi) eşyalar: "bir av bıçağı «…»" → katalogdaki asıl eşya */
export function baseItemName(name: string): string {
  const i = name.indexOf(' «');
  return i > 0 ? name.slice(0, i) : name;
}

export function isNamedItem(name: string): boolean {
  return name.includes(' «');
}

export function itemByName(name: string): ItemDef | undefined {
  if (isNamedItem(name)) return itemByName(baseItemName(name));
  if (name === EMPTY_WATERSKIN) return { ...ITEMS.find((i) => i.keys.includes('tulum'))!, name: EMPTY_WATERSKIN, price: 25 };
  return ITEMS.find((i) => i.name === name);
}

/** Serbest yazılmış bir eşya adını katalogdaki eşyaya eşle */
export function findItem(text: string, pool: ItemDef[] = ITEMS): ItemDef | undefined {
  const t = foldText(text);
  if (!t) return undefined;
  const exact = pool.find((i) => foldText(i.name) === t);
  if (exact) return exact;
  // En uzun anahtar önce ("kuru et" "et"ten önce)
  let best: { i: ItemDef; len: number } | null = null;
  for (const i of pool) {
    for (const k of i.keys) {
      if (t.includes(k) && (!best || k.length > best.len)) best = { i, len: k.length };
    }
  }
  return best?.i;
}

/** 135 → "1 gümüş 3 bakır" */
export function formatMoney(bakir: number): string {
  const b = Math.max(0, Math.round(bakir));
  if (b === 0) return 'hiç para yok';
  const a = Math.floor(b / 100);
  const g = Math.floor((b % 100) / 10);
  const c = b % 10;
  const parts: string[] = [];
  if (a) parts.push(`${a} altın`);
  if (g) parts.push(`${g} gümüş`);
  if (c) parts.push(`${c} bakır`);
  return parts.join(' ');
}
