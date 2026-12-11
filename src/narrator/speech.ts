import type { Axis } from './companions';

/**
 * Konuşma tarzı: anlatıcıya giden karakter kartının "nasıl konuşur" kısmı.
 * Irkın genel ağzı + kişiliğin (eksenler) rengi. Kısa tutulur; küçük model uzun kartı okumaz.
 */

const RACE_SPEECH: { match: RegExp; speech: string }[] = [
  { match: /^elf/i, speech: 'elf ağzı: ölçülü, resmî ve biraz soğuk; kusursuz, kısa cümleler; duygusunu belli etmez' },
  { match: /hayvan|kin|soylu|kurt|ayı|tilki|kedi/i, speech: 'hayvan-soylu ağzı: doğrudan ve gururlu; koku, iz ve av benzetmeleri' },
  { match: /cüce/i, speech: 'cüce ağzı: kaba, açık sözlü, iş ve zanaat üzerine' },
  { match: /goblin/i, speech: 'bozuk Ortak Dil: kısa, kırık cümleler, yanlış ekler, homurtular' },
];

/** "İnsan; topal sol bacak…" gibi bir tanımdan ırkı çıkar */
export function raceOf(kin: string | undefined): string {
  return (kin ?? '').split(/[;,(]/)[0].trim().toLocaleLowerCase('tr') || 'insan';
}

export function speechStyle(race: string | undefined, traits: string[] = [], axes?: Partial<Record<Axis, number>>): string {
  const parts: string[] = [];
  const r = RACE_SPEECH.find((x) => x.match.test(race ?? ''));
  if (r) parts.push(r.speech);
  if (axes) {
    const a = (k: Axis) => axes[k] ?? 0;
    if (a('sosyallik') >= 1) parts.push('konuşkan, soru sorar');
    else if (a('sosyallik') <= -1) parts.push('az ve kısa konuşur');
    if (a('merhamet') >= 1) parts.push('yumuşak sesli');
    else if (a('merhamet') <= -1) parts.push('sert, alaycı');
    if (a('durustluk') <= -1) parts.push('kaçamak, lafı dolandırır');
    if (a('cesaret') >= 2) parts.push('kendinden emin');
    else if (a('cesaret') <= -1) parts.push('çekingen, tedirgin');
    if (a('hirs') >= 2) parts.push('çıkarını kollar, pazarlıkçı');
  }
  if (!axes && traits.length) parts.push(`mizacına uygun (${traits.slice(0, 3).join(', ')})`);
  return parts.join('; ') || 'sade, gündelik konuşur';
}
