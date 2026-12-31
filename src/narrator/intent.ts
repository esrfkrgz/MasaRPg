import { isAdultMode } from './adultMode';
import { asksNight } from './openScene';
import type { NarratorAction } from './actions';
import { fold, speaksTo } from './narrationGuard';

/**
 * Oyuncunun yazdığından niyet: yön, yürüyüş, dinlenme, toplama, yemek ve sahnedeki birine yapılan teklifler.
 *
 * Açık istekler ("doğuya devam", "biraz dinleniyorum", "beni yanına alır mısın") modele sorulmadan motora gider.
 * Böylece yön şaşmaz, dinlenme ve yemek gerçekten işler, birlikte yola çıkma teklifine motor evet ya da hayır der.
 */

/** Küçük harf, Türkçe harfsiz; "güney doğu" ile "güneydoğu" aynı yön sayılır */
export function plain(text: string): string {
  return fold(text)
    .replace(/\b(kuzey|guney)[\s-]+(dogu|bati)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

const DIR = '(kuzeydogu|kuzeybati|guneydogu|guneybati|kuzey|guney|dogu|bati)';
const OPPOSITE: Record<string, string> = {
  kuzey: 'guney', guney: 'kuzey', dogu: 'bati', bati: 'dogu',
  kuzeydogu: 'guneybati', guneybati: 'kuzeydogu', kuzeybati: 'guneydogu', guneydogu: 'kuzeybati',
};

/** Yazıdaki tek yön; birden çok yön varsa gidilen ("doğuya", "doğu yönüne"), o da belirsizse null */
export function directionIn(text: string): string | null {
  const s = plain(text);
  const all = [...s.matchAll(new RegExp(`\\b${DIR}(?=$|[^a-z]|y?[ae]|d[ae]|nun|in|sun|lu)`, 'g'))].map((m) => m[1]);
  const toward = [...s.matchAll(new RegExp(`\\b${DIR}(?:y?[ae]\\b|\\s+(?:yon|taraf|istikamet))`, 'g'))].map((m) => m[1]);
  for (const list of [toward, all]) {
    const u = [...new Set(list)];
    if (u.length === 1) return u[0];
  }
  return null;
}

/** "30 dk", "2 saat", "yarım saat", "bir saat" */
export function statedMinutes(text: string): number | null {
  const s = plain(text);
  const m = s.match(/(\d+)\s*(dk|dakika|saat|sa)\b/);
  if (m) return Number(m[1]) * (m[2].startsWith('sa') ? 60 : 1);
  if (/\byarim saat/.test(s)) return 30;
  if (/\bbir saat/.test(s)) return 60;
  return null;
}

const FIRST = '(?:iyorum|iyoruz|uyorum|uyoruz|eyim|ayim|elim|alim|erim|arim|irim|urum|eriz|ariz|iriz|uruz|ecegim|acagim|ecegiz|acagiz|mek|mak|erek|arak|ip|up)';
const MOVES = new RegExp(
  `\\b(?:(?:yur|ilerl|yonel|uzaklas|ayril|dolas|gez|tirman|yaklas|koyul|hareket ed|takip ed|yol al|devam ed)[a-z]{0,2}?|(?:git|gid|don|kos|cik|gec|var|in|gel|kac)y?)${FIRST}\\b`
);

/** Oyuncu bir yere gitmek istediğini yazdı mı? (Sohbetin ortasında kendi kendine yürüyüş başlamasın.) */
export function wantsToMove(text: string): boolean {
  const s = plain(text);
  if (/^\W*(?:yola |yoluma |yuruyuse |yurumeye )?(?:devam|ileri|geri)\b/.test(s)) return true;
  if (MOVES.test(s)) return true;
  if (speaksTo(text)) return false;
  return new RegExp(`\\b${DIR}(?:y?[ae]\\b|$|\\s+(?:yon|taraf|dogru))`).test(s) || /[ae] dogru\b/.test(s);
}

/** Sahnede konuşulan biri varken bu yazı bir söz mü, yoksa bedenle yapılan bir iş mi? */
export function isTalk(text: string, inConversation: boolean): boolean {
  if (speaksTo(text)) return true;
  if (!inConversation || wantsToMove(text)) return false;
  const s = plain(text);
  if (/\b(soyle|anlat|teklif|ikna|guven ver)/.test(s)) return true;
  const verbs = s.match(/\b[a-z]+(?:iyorum|uyorum)\b/g) ?? [];
  // Söz ve duygu bildiren fiiller ("bilmiyorum", "istiyorum") bir iş yapmak değildir
  return verbs.every((v) => /^(bil|isti|san|dusun|hisset|hissed|sev|anl|inan|guven|hatirl|kork|merak|umu|yapabil|olabil|ed)/.test(v));
}

/**
 * Söze karışmış küçük beden işleri: "kim izliyor?" diye fısıldarken su aramak, dereye çömelip içmek.
 * Model eylemi unutursa motor bunu buradan anlar (yoksa oyuncu içtiğini okur ama susuzluğu geçmez).
 */
export function bodyAction(text: string): NarratorAction | null {
  const s = plain(text.replace(/["“«][^"“”«»]*["”»]/g, ' '));
  if (/\b(istemiyorum|vazgec\w*|ic(mi|me)yor\w*|arami\w*)\b/.test(s)) return null;
  if (/\b(su\w*|dere\w*|matara\w*|tulum\w*|avuc\w*|yudum|kana kana|pinar\w*)\b/.test(s) && /\b(iciyor(um|uz)|icerim|iceyim|icelim)\b/.test(s)) return { tur: 'ic' };
  if (/\b(su|dere|pinar|su kaynagi|su birikintisi)\w{0,3} (var mi diye )?(ariyor(um|uz)|ararim|arayayim|arayalim|bulmaya calis\w*)\b/.test(s)) return { tur: 'ara', hedef: 'su' };
  if (/\b(yiyecek|yemek|yenecek)\w*( bir sey\w*)? (ariyor(um|uz)|ararim|arayayim|bulmaya calis\w*)\b/.test(s)) return { tur: 'ara', hedef: 'yiyecek' };
  if (/\b(yemis|mantar|kok|yiyecek|meyve)\w*\b[^.!?]*\b(topluyor(um|uz)|toplarim|toplayayim|toplayalim)\b/.test(s)) return { tur: 'ara', hedef: 'yiyecek' };
  if (/\b(uyuyor(um|uz)|uyurum|uyuyayim|uyuyalim|uykuya (dal|yat)iyorum)\b/.test(s) && !/\b(uyumadan|uyuyamiyorum|birlikte|koynuna)\b/.test(s)) {
    const h = s.match(/(\d+)\s*saat/);
    return { tur: 'uyu', dakika: h ? Math.min(12, Number(h[1])) * 60 : 480 };
  }
  // Yaraya ot, merhem ya da sargı (motor yalnızca üzerinde varsa kullanır)
  const med = s.match(/\b(sifali ot|ot|merhem|sargi|bandaj)\w*\b[^.!?]*\b(suruyor(um|uz)|sariyor(um|uz)|bastiriyorum|surup|kullaniyorum)\b/);
  if (med) return { tur: 'kullan', esya: med[1] === 'ot' ? 'sifali ot' : med[1] };
  return null;
}

/** Başka bir işle birlikte yazılmış yeme ya da içme ("yemişleri yiyip yola çıkıyorum"): o da gerçekten olur */
export function sideMeal(text: string): ('ye' | 'ic')[] {
  const s = plain(text.replace(/["“«][^"“”«»]*["”»]/g, ' '));
  if (/\b(istemiyorum|vazgec\w*|ic(mi|me)yor\w*|ye(mi|me)yor\w*)\b/.test(s)) return [];
  const out: ('ye' | 'ic')[] = [];
  if (/\b(yiyor(um|uz)|yiyip|yiyerek|yerim|yiyeyim|yedikten sonra)\b/.test(s)) out.push('ye');
  if (/\b(su\w*|dere\w*|gol\w*|matara\w*|tulum\w*)\b/.test(s) && /\b(icip|icerek|ictikten sonra|iciyor(um|uz))\b/.test(s)) out.push('ic');
  return out;
}

const NEGATED = /\b(istemiyorum|istemem|vazgec\w*|hayir|yapma|gelme|gitme)\b/;

function isPlainWalk(s: string): boolean {
  if (s.split(' ').length > 8) return false;
  if (!/(yuru|ilerl|devam|yol al|git|gid|yonel|don)/.test(s) && !new RegExp(`^${DIR}y?[ae]?( dogru)?$`).test(s)) return false;
  return !/(dur(uyorum|urum|ayim)|bekl|dinlen|otur|\buyu|kamp|\bara(st|y|r|m)|bak(iyor|ar|ip)|gozle|topla|konus|sor(uyor|ar|up)|gizl|sessiz|sinsi|saklan|birlikte|beraber|onunla|seninle|benimle|takip|kos|izle(yerek|yip)|\?)/.test(s);
}

/**
 * Açık bir yürüyüş isteği mi? Yön yazılmışsa o, yalnızca "devam" denmişse son yön, "geri dönüyorum" ise tersi.
 * Bir hedef adı geçiyorsa ("nehre doğru") null döner; onu durum özetini gören model çözer.
 */
export function plainWalk(text: string, lastDir: string | null): NarratorAction | null {
  const s = plain(text);
  if (!isPlainWalk(s)) return null;
  const last = lastDir ? plain(lastDir) : null;
  let yon = directionIn(text);
  if (!yon) {
    const rest = s
      .replace(/\d+\s*(dk|dakika|saat|sa)\b/g, '')
      .replace(/\b(ayni|yone|yonde|yola|yoluma|yolumuza|yolculuga|yuruyuse|yurumeye|yuruyerek|biraz|daha|geri|geldigim|bir|sure|dogru|et|ed|ettim)\b/g, '')
      .replace(/\b(devam|yuru|ilerl|don|git|gid|ediyor|eder|edel|edey)[a-z]*/g, '')
      .replace(/[^a-z]/g, '');
    if (rest || !last) return null;
    yon = /\b(geri|geldigim)\b/.test(s) ? (OPPOSITE[last] ?? null) : last;
  }
  return yon ? { tur: 'yuru', yon, dakika: statedMinutes(text) ?? 30 } : null;
}

/** Modelin verdiği yürüyüşte yön ve süre oyuncunun yazdığına uysun */
export function correctWalk(a: NarratorAction, text: string, lastDir: string | null): NarratorAction {
  if (a.tur !== 'yuru') return a;
  const own = plainWalk(text, lastDir);
  const yon = directionIn(text) ?? (own?.tur === 'yuru' ? own.yon : a.yon);
  return { ...a, yon, dakika: statedMinutes(text) ?? a.dakika };
}

export interface IntentScene {
  /** Yanında konuşulabilecek yol arkadaşı adayları ve yoldaşlar (ad: oyuncunun bildiği hâliyle aranır) */
  people: { id: string; name: string; member: boolean }[];
  /** Yorgunluk (0–100) */
  tired: number;
  /** Fark edilmiş, toplanabilecek bir yiyecek var */
  forage: boolean;
  /** Üstünde yenecek bir şey var */
  food: boolean;
  /** Yerleşimin içinde: yürümek mekân değiştirmektir, yönle yürünmez */
  inTown: boolean;
  /** Bir devriye ya da korucu başında: yürümek ve teklifler onların kararına bağlı */
  guarded: boolean;
}

/** Yorgunluğu azaltmaya yetecek dinlenme (saatte 25 iner), çeyrek saate yuvarlanır */
export function restMinutes(tired: number): number {
  return Math.max(15, Math.min(120, Math.ceil((((tired - 20) / 25) * 60) / 15) * 15));
}

function addressee(s: string, people: IntentScene['people']): IntentScene['people'][number] | null {
  const named = people.filter((p) => s.includes(plain(p.name.split(' ')[0])));
  if (named.length === 1) return named[0];
  return people.length === 1 ? people[0] : null;
}

const INVITE = [
  /\b(beni|bizi)\b.*\bya[a-z]{0,3}n[a-z]*\s*al/,
  /\b(beni|bizi)\b.*\b(yaninda|birlikte|beraber|seninle)\b.*\bgotur/,
  /\b(benimle|bizimle) (birlikte |beraber )?(gel|yuru|yola cik|yolculuk)/,
  /\b(seninle|sizinle|onunla) (birlikte |beraber )?(gel(eyim|ebilir|mek|iyorum|ecegim|mey)|git|gid|yuru|yola cik|yolculuk)/,
  /\b(birlikte|beraber) (gid|git|yuru|yola cik|yolculuk|seyahat|devam ed)/,
  /\b(yol arkadasi(m)? ol|partime|partiye (katil|davet)|bana katil)/,
];
const INTIMATE = /\b(sex|seks|sevis(elim|mek|ir|eyim)|yatalim|benimle yat)/;
const KISS = /\b(opuyorum|opeyim|opebilir|opmek|opusmek|opuselim)/;

/** Modele sorulmadan motorun yapacağı iş; emin değilse null */
export function quickIntent(text: string, scene: IntentScene, lastDir: string | null): NarratorAction | null {
  const s = plain(text);
  const no = NEGATED.test(s);
  if (!no && !scene.guarded) {
    const who = addressee(s, scene.people);
    if (who) {
      if (INTIMATE.test(s) || (isAdultMode() && asksNight(s))) return { tur: 'yaklas', kisi: who.id, seviye: 'yakinlik' };
      if (KISS.test(s)) return { tur: 'yaklas', kisi: who.id, seviye: 'opucuk' };
      if (!who.member && INVITE.some((r) => r.test(s))) return { tur: 'davet', kisi: who.id };
    }
  }
  if (no || speaksTo(text)) return null;
  const body = scene.guarded ? null : bodyAction(text);
  if (body) return body;
  const short = s.split(' ').length <= 9;
  if (short && scene.forage && /\b(topl|kopar|al(iyorum|ayim|irim)|ye(mek|r|yecek|yeyim)|yiyor)/.test(s) && /(yemis|mantar|cali|meyve|bogurtlen)/.test(s)) {
    return { tur: 'ara', hedef: 'yiyecek', ...(/\b(yiyor|yerim|yiyeyim|yiyecegim)/.test(s) ? { ye: true } : {}) };
  }
  if (short && scene.food && /\b(yiyorum|yerim|yiyeyim|yiyecegim)\b/.test(s)) return { tur: 'ye', esya: text };
  if (
    short &&
    /\b(dinlen(iyorum|irim|eyim|ip|ecegim)|mola ver(iyorum|irim|eyim)|sekerleme yap|soluklan(iyorum|irim|ip))/.test(s) &&
    !/\b(sonra|once)\b/.test(s) &&
    !wantsToMove(text)
  ) {
    return { tur: 'dinlen', dakika: statedMinutes(text) ?? Math.min(restMinutes(scene.tired), /\b(biraz|kisa|azicik)\b/.test(s) ? 45 : 120) };
  }
  if (!scene.inTown && !scene.guarded) return plainWalk(text, lastDir);
  return null;
}
