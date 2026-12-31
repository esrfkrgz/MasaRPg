import { fold } from './narrationGuard';

/**
 * Olgu düzeltmeleri: anlatı ekrana düşmeden önce kodla onarılan şeyler.
 * Yazım (karışan ırk adı, bozuk ekler), bilinmeyen adlar ve yerleşime uzaklık ile yön.
 */

// ---------------------------------------------------------------------------
// Yazım

/** Kalın ünlüyle bitse de ince ek alan sözler (saatler, haller, dikkatler…) */
const SOFT_STEM = /(l|at|alp|arp|arf|urp)$/i;
const BACK: Record<string, string> = { e: 'a', i: 'ı' };

export function fixSpelling(text: string): string {
  return (
    text
      // "Elif/Elifler/Elfi," ırk adıdır; oyunda Elif diye biri yok
      .replace(/(?<![\p{L}])([Ee])lif(?=ler|in|i|e|ce|\s|[.,;!?'’])/gu, '$1lf')
      .replace(/(?<![\p{L}])([Ee])lflar/gu, '$1lfler')
      .replace(/(^|[.!?"”]\s+)Elfi,/g, '$1Elf,')
      // "soğukluğuin" → "soğukluğu"
      .replace(/(l[ıiuü]ğ[ıiuü])[ıiuü]n(?![\p{L}])/gu, '$1')
      // "İnsanlerin" → "İnsanların"
      .replace(/(?<![\p{L}])(\p{L}*[aıouAIOU][^aeıioöuüAEIİOÖUÜâîû\s\p{P}]{1,3})ler((?:i|e|in|im|imiz|iniz|den|de|deki|ini|ine|inde|inden|inin|le)?)(?![\p{L}])/gu, (m, stem: string, suf: string) =>
        SOFT_STEM.test(stem) ? m : `${stem}lar${suf.replace(/[ei]/g, (c) => BACK[c])}`
      )
      .replace(/Yeşilkoru(['’])n([ae])(?![\p{L}])/gu, 'Yeşilkoru$1ya')
  );
}

// ---------------------------------------------------------------------------
// Adını henüz söylememiş kişi

const QUOTED = /(["“«][^"“”«»]*(?:["”»]|$))/;
const isQuote = (s: string) => /^["“«]/.test(s);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Kişi adını kendi ağzından söyledi mi */
export function introduces(text: string, name: string): boolean {
  const re = new RegExp(`(?<![\\p{L}])${escapeRe(name.split(' ')[0])}(?![\\p{L}])`, 'u');
  return text.split(QUOTED).some((p) => isQuote(p) && re.test(p));
}

/** "Lyra'nın" → "yabancının": tanışılmamış kişinin adı betimlemede geçmez */
export function maskName(text: string, name: string): string {
  const [first, ...rest] = name.split(' ');
  const full = rest.length ? `(?:\\s+${escapeRe(rest.join(' '))})?` : '';
  const re = new RegExp(`(?<![\\p{L}])${escapeRe(first)}${full}(?:['’](\\p{L}+))?(?![\\p{L}])`, 'gu');
  const suffix = (s: string | undefined) => {
    if (!s) return '';
    const f = fold(s);
    if (/^n?in$/.test(f) || /^n?un$/.test(f)) return 'nın';
    if (/^d[ae]n$|^t[ae]n$/.test(f)) return 'dan';
    if (/^[dt][ae]$/.test(f)) return 'da';
    if (/^y?l[ae]$/.test(f)) return 'yla';
    if (/^y?[ae]$/.test(f)) return 'ya';
    if (/^y?[iu]$/.test(f)) return 'yı';
    return '';
  };
  return text
    .split(QUOTED)
    .map((p) => (isQuote(p) ? p : p.replace(re, (_m, suf: string | undefined, at: number) => `${/(^|[.!?…]|\n)\s*$/.test(p.slice(0, at)) ? 'Y' : 'y'}abancı${suffix(suf)}`)))
    .join('');
}

// ---------------------------------------------------------------------------
// Yerleşimin yönü ve uzaklığı

export interface Way {
  name: string;
  /** "güneydoğu" gibi */
  dir: string;
  km: number;
  hours: number;
}

const NUMS = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on'];
const numWord = (n: number) => NUMS[n] ?? String(n);
const RING = ['doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı', 'kuzey', 'kuzeydoğu'];

export function wayText(w: Way): string {
  return `${w.name}: ${w.dir} yönünde, bu yolcunun hızıyla yaklaşık ${numWord(Math.max(1, Math.round(w.hours)))} saat (~${Math.round(w.km)} km)`;
}

/** Yön sözünü aynı ekle başka yöne çevir ("güneydeki" → "doğudaki") */
function inflectDir(dir: string, suffix: string): string {
  const front = /ey$/.test(dir);
  const v = suffix
    .replace(/^y?[ae]$/, front ? 'e' : 'ya')
    .replace(/^d[ae]/, front ? 'de' : 'da')
    .replace(/^(n?[ıiuü]n)$/, front ? 'in' : dir.endsWith('u') ? 'nun' : 'nın');
  return dir + v;
}

/** Yerleşimin adı geçen sözlerde yanlış uzaklık ve yönü doğrusuyla değiştir */
export function fixWay(text: string, w: Way | null, asked = ''): string {
  if (!w) return text;
  const about = (p: string) => p.includes(w.name);
  return text
    .split(QUOTED)
    // Cümle cümle: aynı sözde anılan suyun ya da kampın yönü yerleşimin yönü sanılmasın
    .flatMap((part) => (isQuote(part) ? part.split(/(?<=[.!?…])(?=\s)/).map((s) => ({ s, q: true })) : [{ s: part, q: false }]))
    .map(({ s: part, q }) => {
      if (!q || /(?<!\p{L})(su|suyu|göl|dere|pınar|ırmak|nehir|kamp)\p{L}*/iu.test(part) || !(about(part) || (about(asked) && /(yürü|yol|uzak|mesafe|sür)/i.test(part)))) return part;
      const hours = Math.max(1, Math.round(w.hours));
      let out = part.replace(
        /(?<![\p{L}\d])(yarım|bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|\d+)(?:\s+buçuk)?\s+(gün|saat|hafta|kilometre|km)(lük|lik|luk|lık|de|te|e|a)?(?![\p{L}])/giu,
        (m, n: string, unit: string, suf = '') => {
          const word = n.toLocaleLowerCase('tr');
          const v = word === 'yarım' ? 0.5 : NUMS.indexOf(word) > 0 ? NUMS.indexOf(word) : Number(n);
          if (!Number.isFinite(v)) return m;
          const u = unit.toLocaleLowerCase('tr');
          const dist = u === 'km' || u === 'kilometre';
          const claimed = dist ? v : v * (u === 'gün' ? 8 : u === 'hafta' ? 56 : 1);
          const real = dist ? w.km : w.hours;
          if (claimed <= real * 1.6 && claimed >= real / 1.6) return m;
          if (dist) return `${Math.round(w.km)} ${unit}${suf}`;
          const s = /^l/.test(suf) ? 'lik' : /^[dt]e$/.test(suf) ? 'te' : suf ? 'e' : '';
          return `${numWord(hours)} saat${s}`;
        }
      );
      // Yalnızca tek bir yön söylenmişse: birden çok yön bir yol tarifi olabilir
      const re = /(?<![\p{L}])(kuzeydoğu|kuzeybatı|güneydoğu|güneybatı|kuzey|güney|doğu|batı)(ya|ye|e|a|daki|deki|da|de|dan|den|nun|nın|in)?(?![\p{L}])/giu;
      const found = [...out.matchAll(re)].map((m) => m[1].toLocaleLowerCase('tr'));
      if (new Set(found).size === 1) {
        const gap = Math.abs(RING.indexOf(found[0]) - RING.indexOf(w.dir));
        if (Math.min(gap, 8 - gap) > 1) {
          out = out.replace(re, (m, _d: string, suf = '') => {
            const r = inflectDir(w.dir, suf);
            return m[0] === m[0].toLocaleUpperCase('tr') ? r[0].toLocaleUpperCase('tr') + r.slice(1) : r;
          });
        }
      }
      return out;
    })
    .join('');
}
