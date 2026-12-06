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
  role: string;
  abilities: Record<AbilityId, number>;
  hp: number;
  maxHp: number;
  inventory: string[];
  /** Karakterin oyuna başlarken bildiği şeyler (anlatıcıya bu kadarı söylenir). */
  background: string[];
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
    role: 'gezgin',
    abilities: { guc: 12, ceviklik: 14, dayaniklilik: 13, zeka: 10, sezgi: 13, karizma: 9 },
    hp: 11,
    maxHp: 11,
    inventory: ['yıpranmış yolcu pelerini', 'kısa kılıç', 'av bıçağı', 'çakmaktaşı ve kav', 'iki günlük kuru erzak', 'deri su matarası'],
    background: [
      'Elf şehri Yeşilkoru\'ya gitmek için yola çıktın. Şehir bu ormanın güneyinde, yürüyerek yarım günden az bir mesafede.',
      'Bu ormanı daha önce hiç gezmedin; içinde ne olduğunu bilmiyorsun.',
    ],
  };
}

export function describeCharacter(c: PlayerCharacter): string {
  const ab = ABILITY_IDS.map((id) => `${ABILITY_LABEL[id]} ${c.abilities[id]} (${formatMod(abilityMod(c.abilities[id]))})`).join(', ');
  return [
    `Ad: ${c.name} · ${c.race}, ${c.role}`,
    `Can: ${c.hp}/${c.maxHp}`,
    `Yetenekler: ${ab}`,
    `Üzerindekiler: ${c.inventory.join(', ')}`,
  ].join('\n');
}
