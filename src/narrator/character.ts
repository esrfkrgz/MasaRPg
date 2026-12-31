import { formatMoney } from './items';
import { describeNeeds, startingNeeds, type Needs } from './needs';

/**
 * Oyuncu karakteri (ilk aşama: sabit bir karakter; karakter oluşturma sonra gelecek).
 * Yetenek puanları klasik 3–18 ölçeğinde; değiştirici = floor((puan - 10) / 2).
 */

export type AbilityId = 'guc' | 'ceviklik' | 'dayaniklilik' | 'zeka' | 'sezgi' | 'karizma';

export const ABILITY_LABEL: Record<AbilityId, string> = {
  guc: 'Güç',
  ceviklik: 'Çeviklik',
  dayaniklilik: 'Dayanıklılık',
  zeka: 'Zekâ',
  sezgi: 'Sezgi',
  karizma: 'Karizma',
};

export const ABILITY_IDS = Object.keys(ABILITY_LABEL) as AbilityId[];

export interface PlayerCharacter {
  name: string;
  race: string;
  /** Romantik ilişkilerde karşı tarafın yönelimi için (eski kayıtlarda yoksa erkek sayılır) */
  gender?: 'erkek' | 'kadın';
  role: string;
  /** Görünüş (boy, ten, yapı) */
  appearance: string;
  /** Üzerindeki giysiler (envanter sayılmaz) */
  clothing: string;
  abilities: Record<AbilityId, number>;
  hp: number;
  maxHp: number;
  needs: Needs;
  /** Ayağında bir şey var mı (yalın ayak yürümek yavaş ve tehlikeli) */
  barefoot: boolean;
  inventory: string[];
  /** Kesedeki para (bakır sikke; 10 bakır = 1 gümüş, 100 bakır = 1 altın) */
  money: number;
  /** Karakterin oyuna başlarken bildiği şeyler (anlatıcıya bu kadarı söylenir). */
  background: string[];
  /** Deneyim puanı ve seviye (eski kayıtlarda yok: 0 / 1) */
  xp?: number;
  level?: number;
  /** Hangi yetenek ne kadar kullanıldı (seviye atlayınca en çok kullanılan gelişir) */
  abilityUse?: Partial<Record<AbilityId, number>>;
  /** Kesirli iyileşme birikimi (can tam sayıdır) */
  healAcc?: number;
  /** Açlık/susuzluktan can kaybı birikimi */
  starveAcc?: number;
  /** Giyilen zırh (eşya adı) */
  armor?: string;
  /** Handa tutulan oda: o hanın mekânında uyumak daha dinlendirir ve iyileştirir */
  lodging?: { sid: string; until: number };
  /** Kesilen goblin kulakları (lonca ödül verir) */
  goblinEars?: number;
  /** Goblinlere esir düştüyse */
  captive?: { campId: number; campName: string; since: number; x: number; y: number; attempts: number; lastTry?: number; lastTalk?: number };
  /** Esir düşünce goblinlerin aldığı eşyalar (o kamp basılırsa geri alınır) */
  lostGear?: { campId: number; items: string[]; money: number; armor?: string };
  /** Depolar: han odaları ve evler (eşyalar orada güvende) */
  storage?: import('./property').StorageBox[];
  /** Satın alınan evler */
  houses?: import('./property').House[];
  /** Beceriler, yetenekler, unvanlar, yaralar, fraksiyonlar, serüvenler (skills.ts) */
  prog?: import('./skills').PlayerProgress;
  /** Açılış görevi (openingQuest.ts); yalnızca yeni oyunda vardır, eski kayıtlarda yoktur */
  opening?: import('./openingQuest').OpeningState;
  /** Süren ders, iş görüşmesi ya da teslim (dealings.ts) */
  deal?: import('./dealings').Deal;
  /** Darlığını gören kişinin buna karar verdiği gün (plight.ts) */
  plightSeen?: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Gelişim: deneyim, seviye, beceri bonusu

/** Seviye üst sınırı */
export const MAX_LEVEL = 10;

/** Seviye n için gereken toplam deneyim: 150, 450, 900, 1500 ... 10. seviye 6750 */
export function xpForLevel(level: number): number {
  return (150 * level * (level - 1)) / 2;
}

/** Seviye atlayınca can artışı: 2 + Dayanıklılık değiştiricisi (en az 1) */
export function hpPerLevel(c: PlayerCharacter): number {
  return Math.max(1, 2 + Math.max(0, abilityMod(c.abilities.dayaniklilik)));
}

export function levelOf(c: PlayerCharacter): number {
  return c.level ?? 1;
}

/** Ustalık: her üç seviyede +1 (zar, saldırı, pazarlık); 10. seviyede +3 */
export function proficiency(c: PlayerCharacter): number {
  return Math.floor((levelOf(c) - 1) / 3);
}

/** Bedensel ihtiyaçların zarlara cezası (en kötü ihtiyaca göre) */
export function needPenalty(c: PlayerCharacter): number {
  const worst = Math.max(c.needs.aclik, c.needs.susuzluk, c.needs.uyku, c.needs.yorgunluk);
  return worst >= 85 ? -2 : worst >= 70 ? -1 : 0;
}

/** Tüm atışlara eklenen genel değiştirici: ustalık + ihtiyaç cezası */
export function rollBonus(c: PlayerCharacter): number {
  return proficiency(c) + needPenalty(c);
}

export function noteAbilityUse(c: PlayerCharacter, id: AbilityId | null | undefined) {
  if (!id) return;
  if (!c.abilityUse) c.abilityUse = {};
  c.abilityUse[id] = (c.abilityUse[id] ?? 0) + 1;
}

/**
 * Deneyim ver; seviye atlanırsa can artar ve en çok kullanılan yetenek gelişir.
 * Dönen satırlar anlatıcıya motor notu olarak gider.
 */
export function gainXp(c: PlayerCharacter, amount: number, reason: string): string[] {
  const notes: string[] = [];
  if (amount <= 0) return notes;
  c.level = c.level ?? 1;
  if (c.level >= MAX_LEVEL) {
    c.xp = Math.max(c.xp ?? 0, xpForLevel(MAX_LEVEL));
    return notes;
  }
  // Deneyim yavaş birikir: yarısı sayılır
  c.xp = (c.xp ?? 0) + Math.max(1, Math.round(amount * 0.5));
  while (c.level < MAX_LEVEL && c.xp >= xpForLevel(c.level + 1)) {
    c.level++;
    const gain = hpPerLevel(c);
    c.maxHp += gain;
    c.hp = Math.min(c.maxHp, c.hp + gain);
    const parts = [`SEVİYE ATLADIN: artık ${c.level}. seviyesin (${reason}). Canın ${gain} arttı (${c.hp}/${c.maxHp}).`];
    if ((c.level - 1) % 3 === 0) parts.push(`Ustalığın arttı: bütün atışlarına +${proficiency(c)}.`);
    if (c.level >= MAX_LEVEL) parts.push('Bu, ulaşabileceğin en yüksek seviye.');
    if (c.level >= 3) {
      const used = Object.entries(c.abilityUse ?? {}).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] as AbilityId | undefined;
      if (used && c.abilities[used] < 18) {
        c.abilities[used]++;
        parts.push(`En çok kullandığın ${ABILITY_LABEL[used]} gelişti (${c.abilities[used]}).`);
        c.abilityUse = {};
      }
    }
    notes.push(parts.join(' '));
  }
  return notes;
}

export function abilityMod(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function formatMod(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

export function createStartingCharacter(): PlayerCharacter {
  return {
    name: 'Kaelen Ashford',
    race: 'insan',
    gender: 'erkek',
    role: 'başka bir diyardan gelmiş yabancı',
    appearance: '185 cm boyunda, esmer, güçlü ve karizmatik bir yapı',
    clothing: 'basit bir pantolon ve gömlek; ayakkabı ya da başka bir şey yok',
    // Esref: çevik, biraz güçlü, akıllı, karizmatik
    abilities: { guc: 12, ceviklik: 15, dayaniklilik: 12, zeka: 14, sezgi: 11, karizma: 15 },
    hp: 11,
    maxHp: 11,
    needs: startingNeeds(),
    barefoot: true,
    inventory: [],
    money: 0,
    opening: { stage: 'bekliyor' },
    background: [
      'Bu dünyadan değilsin. Bir ormanın içinde, nasıl geldiğini bilmeden uyandın.',
      'Burayı, buradaki yerleri, insanları ve dilleri bilmiyorsun. Nerede olduğuna dair hiçbir bilgin yok.',
    ],
  };
}

export function describeCharacter(c: PlayerCharacter): string {
  const ab = ABILITY_IDS.map((id) => `${ABILITY_LABEL[id]} ${c.abilities[id]} (${formatMod(abilityMod(c.abilities[id]))})`).join(', ');
  return [
    `Ad: ${c.name} · ${c.race}${c.gender ? ` ${c.gender}` : ''}, ${c.role}`,
    `Görünüş: ${c.appearance}`,
    `Giysiler: ${c.clothing}`,
    `Seviye: ${levelOf(c)}${levelOf(c) >= MAX_LEVEL ? ' (en yüksek)' : ` (deneyim ${c.xp ?? 0}/${xpForLevel(levelOf(c) + 1)})`}${proficiency(c) ? ` · ustalık +${proficiency(c)}` : ''}${needPenalty(c) ? ` · açlık/yorgunluk yüzünden atışlarda ${needPenalty(c)}` : ''}`,
    `Can: ${c.hp}/${c.maxHp}${c.barefoot ? ' · yalın ayak' : ''}${c.armor ? ` · zırh: ${c.armor}` : ''}`,
    ...(c.captive ? [`DURUM: Goblin kampında (${c.captive.campName}) goblinlere ESİRSİN. Elin kolun bağlı; yalnızca kaçmayı denemek ("kac"), goblinlerle konuşmak ("konus"), dinlenmek ya da beklemek mümkün.`] : []),
    ...(c.lostGear && !c.captive ? [`Kayıp eşyaların: esir düştüğünde goblinler ${c.lostGear.items.length} eşyanı${c.lostGear.armor ? ' ve zırhını' : ''} aldı; o kampı basarsan geri alabilirsin`] : []),
    ...(c.lodging && c.lodging.until > 0 ? [`Han odası: tutulu (o handa uyursan daha iyi dinlenirsin)`] : []),
    `Beden: ${describeNeeds(c.needs)}`,
    `Yetenekler: ${ab}`,
    `Envanter (${c.inventory.length}/${carryLimit(c)}): ${c.inventory.length ? groupInventory(c.inventory) : 'boş, hiçbir eşyan yok'}${c.inventory.length >= carryLimit(c) ? ' · DOLU (yeni eşya için bir şey sat, bırak ya da depoya koy)' : ''}`,
    `Kese: ${formatMoney(c.money ?? 0)}${c.goblinEars ? ` · ${c.goblinEars} goblin kulağı (lonca ödülü için)` : ''}`,
  ].join('\n');
}

/** "5 × parlak bir dere taşı" biçiminde (anlatıcıya giden metin kısa kalsın) */
export function groupInventory(list: string[]): string {
  const m = new Map<string, number>();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].map(([n, k]) => (k > 1 ? `${k} × ${n.replace(/^bir /, '')}` : n)).join(', ');
}

/** Taşıma sınırı: çanta yoksa elde ve ceplerde 8 eşya, sırt çantasıyla 20 */
export function carryLimit(c: PlayerCharacter): number {
  return c.inventory.some((i) => /sırt çantası/.test(i)) ? 20 : 8;
}

export function canCarry(c: PlayerCharacter, n = 1): boolean {
  return c.inventory.length + n <= carryLimit(c);
}

/** Eski kayıtlar: seviye sınırı ve küçük can artışıyla yeniden dengele */
export function rebalanceCharacter(c: PlayerCharacter): void {
  const lv = Math.min(MAX_LEVEL, Math.max(1, c.level ?? 1));
  c.level = lv;
  c.xp = Math.min(Math.max(c.xp ?? 0, xpForLevel(lv)), lv >= MAX_LEVEL ? xpForLevel(MAX_LEVEL) : xpForLevel(lv + 1) - 1);
  const cap = 11 + (lv - 1) * hpPerLevel(c);
  if (c.maxHp > cap) c.maxHp = cap;
  c.hp = Math.min(c.hp, c.maxHp);
}
