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
    background: [
      'Bu dünyadan değilsin. Bir ormanın içinde, nasıl geldiğini bilmeden uyandın.',
      'Burayı, buradaki yerleri, insanları ve dilleri bilmiyorsun. Nerede olduğuna dair hiçbir bilgin yok.',
    ],
  };
}

export function describeCharacter(c: PlayerCharacter): string {
  const ab = ABILITY_IDS.map((id) => `${ABILITY_LABEL[id]} ${c.abilities[id]} (${formatMod(abilityMod(c.abilities[id]))})`).join(', ');
  return [
    `Ad: ${c.name} · ${c.race}, ${c.role}`,
    `Görünüş: ${c.appearance}`,
    `Giysiler: ${c.clothing}`,
    `Can: ${c.hp}/${c.maxHp}${c.barefoot ? ' · yalın ayak' : ''}`,
    `Beden: ${describeNeeds(c.needs)}`,
    `Yetenekler: ${ab}`,
    `Envanter: ${c.inventory.length ? c.inventory.join(', ') : 'boş, hiçbir eşyan yok'}`,
    `Kese: ${formatMoney(c.money ?? 0)}`,
  ].join('\n');
}
