/**
 * Türkçe ek uyumu için küçük yardımcılar (yer adlarına kesmeyle hal ekleri).
 */
const BACK_VOWELS = 'aıou';
const FRONT_VOWELS = 'eiöü';
const HARD_CONSONANTS = 'fstkçşhp';
/** İyelik ekiyle biten birleşik adlar araya "n" alır: Başakbükü'nde, Başakbükü'ne. */
const POSSESSIVE_COMPOUNDS = new Set(['Başakbükü']);

function lastVowel(word: string): string {
  const lower = word.toLocaleLowerCase('tr-TR');
  for (let i = lower.length - 1; i >= 0; i--) {
    const ch = lower[i];
    if (BACK_VOWELS.includes(ch) || FRONT_VOWELS.includes(ch)) return ch;
  }
  return 'a';
}

function parts(name: string) {
  const lower = name.toLocaleLowerCase('tr-TR');
  const last = lower[lower.length - 1] ?? 'a';
  return {
    front: FRONT_VOWELS.includes(lastVowel(name)),
    hard: HARD_CONSONANTS.includes(last),
    vowelEnd: BACK_VOWELS.includes(last) || FRONT_VOWELS.includes(last),
    compound: POSSESSIVE_COMPOUNDS.has(name),
  };
}

/** Bulunma eki: "Altınova'da", "Başakbükü'nde". */
export function locative(name: string): string {
  const p = parts(name);
  if (p.compound) return `${name}'n${p.front ? 'de' : 'da'}`;
  return `${name}'${p.hard ? 't' : 'd'}${p.front ? 'e' : 'a'}`;
}

/** Ayrılma eki: "Altınova'dan", "Başakbükü'nden". */
export function ablative(name: string): string {
  const p = parts(name);
  if (p.compound) return `${name}'n${p.front ? 'den' : 'dan'}`;
  return `${name}'${p.hard ? 't' : 'd'}${p.front ? 'en' : 'an'}`;
}

/** Yönelme eki: "Altınova'ya", "Söğütçay'a", "Başakbükü'ne". */
export function dative(name: string): string {
  const p = parts(name);
  if (p.compound) return `${name}'n${p.front ? 'e' : 'a'}`;
  if (p.vowelEnd) return `${name}'y${p.front ? 'e' : 'a'}`;
  return `${name}'${p.front ? 'e' : 'a'}`;
}
