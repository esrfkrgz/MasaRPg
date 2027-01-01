import { findLeaderPerson } from '../leaderFamilies';
import { getNpcProfile } from '../npcLife';
import { RESIDENTS } from '../residents';
import { fold } from './narrationGuard';

/**
 * Yetişkinlik denetimi: romantik ve cinsel her şey buradan geçer. Ayarla, modla ya da kayıtla kapatılamaz.
 *
 * Yaş bilinmiyorsa, ırkın ölçeğine göre küçükse ya da kişi çocuk diye betimleniyorsa yetişkin sayılmaz.
 */

export interface GrownInfo {
  age?: number | null;
  race?: string | null;
  residentId?: string;
  words?: (string | undefined)[];
}

const ADULT_AGE = 18;
/** Elfler yavaş büyür: bu yaşın altı onlarda çocukluk ya da ilk gençliktir */
const ELF_ADULT_AGE = 120;

/** Çocukluğu anlatan sözler (çocuk sahibi olmak değil) */
const CHILD = /\b(cocuk(?! (annesi|babasi|sahibi))|cocugu|cocuksu|cocukca|kiz cocu\w*|ergen\w*|yeniyetme\w*|bebek|cok genc|kucuk (bir )?(kiz|oglan|erkek|cocu)\w*|resit (degil|olmayan)\w*|lise\w*|okul kizi)\b/;
const SMALL_AGE = /\b(([1-9]|1[0-7])|(on )?(bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz)|on) yas(inda|indaki|indaymis|larinda|inda gibi)?\b/;
/** "on sekiz" ve üstü küçük yaş değildir */
const BIG_AGE = /\b(on (sekiz|dokuz)|(yirmi|otuz|kirk|elli|altmis|yetmis|seksen|doksan|yuz)( \w+)?) yas\w*/g;

/** Metin bir çocuğu ya da çocuk gibi davranmayı anlatıyor mu */
export function childish(text: string): boolean {
  const s = fold(text);
  return CHILD.test(s) || SMALL_AGE.test(s.replace(BIG_AGE, ''));
}

export function isGrown(p: GrownInfo): boolean {
  const id = p.residentId;
  const card = id ? (RESIDENTS.find((r) => r.id === id) ?? findLeaderPerson(id)?.person) : undefined;
  const profile = id ? getNpcProfile(id) : undefined;
  const elf = /^elf/.test(fold(p.race ?? profile?.race ?? '')) || /^elf/.test(fold(card?.kin ?? ''));
  const ages = [p.age, card?.age].filter((a) => a != null);
  if (!ages.length || ages.some((a) => !Number.isFinite(a) || a! < (elf ? ELF_ADULT_AGE : ADULT_AGE))) return false;
  return ![...(p.words ?? []), card && 'occupation' in card ? card.occupation : undefined, card?.kin, card?.publicImage].some((w) => w && childish(w));
}
