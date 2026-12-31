import type { SettlementId, WorldEconomyState } from '../economySimulation';
import type { PlayerKnowledge } from '../playerKnowledge';
import { isHeldAtGate, placeNeed, standingIn } from '../strangers';
import { WALLED_CITIES } from '../worldData';
import type { PlayerCharacter } from './character';
import type { Encounter } from './combat';
import { custodyPolicy } from './custody';
import { foldText } from './items';
import { readScene, type Scene } from './scene';
import { getPlace, partyList } from './town';

/**
 * Oyuncunun o an yapabilecekleri. Anlatıcı model sahneye uymayan bir öneri (sorgudayken pazara
 * gitmek gibi) verebilir; motor her öneriyi sahneye göre denetler, uymayanı atar ve yerine
 * o sahnede yapılabilen bir şey koyar. Aynı denetim oyuncunun yazdığına da bakar.
 */

type Intent = 'git' | 'ticaret' | 'is' | 'ara' | 'uyu' | 'dinlen' | 'saldir' | 'kac' | 'saklan';
type Mode = 'sorgu' | 'hapis' | 'esir' | 'escort' | 'kov' | 'rehber' | 'dusman' | 'dovus' | 'sehir' | 'kir';

export interface OptionCtx {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  character: PlayerCharacter;
  minutes: number;
}

/** Bu durumlarda yapılamayanlar */
const FORBID: Record<Mode, Intent[]> = {
  sorgu: ['git', 'ticaret', 'is', 'ara', 'uyu', 'saldir', 'kac', 'saklan'],
  hapis: ['git', 'ticaret', 'is', 'ara', 'saldir', 'kac', 'saklan'],
  esir: ['git', 'ticaret', 'is', 'ara', 'saldir', 'saklan'],
  escort: ['ticaret', 'is', 'ara', 'uyu', 'saldir', 'saklan'],
  kov: ['ticaret', 'is', 'ara', 'uyu', 'saldir', 'kac', 'saklan'],
  rehber: ['is', 'saklan'],
  dusman: ['git', 'ticaret', 'is', 'ara', 'uyu', 'dinlen'],
  dovus: ['git', 'ticaret', 'is', 'ara', 'uyu', 'dinlen', 'saklan'],
  sehir: [],
  kir: ['is'],
};

const FALLBACK: Record<Mode, string[]> = {
  sorgu: ['Soruya dürüstçe cevap veririm.', 'Kısa ve temkinli bir cevap veririm.', 'Bana ne olacağını sorarım.'],
  hapis: ['Nöbetçiyle konuşurum.', 'Bir süre dinlenirim.', 'Uyuyup sürenin geçmesini beklerim.'],
  esir: ['Kaçmayı denerim.', 'Goblinlerle konuşurum.', 'Dinlenip fırsat kollarım.'],
  escort: ['Korucularla yürümeye devam ederim.', 'Koruculara beni nereye götürdüklerini sorarım.', 'Kısa bir mola isterim.'],
  kov: ['Korucularla sınıra yürürüm.', 'Koruculara neden kovulduğumu sorarım.'],
  rehber: ['Rehberle yola devam ederim.', 'Rehbere gideceğimiz yeri sorarım.'],
  dusman: ['Saldırırım.', 'Kaçmaya çalışırım.', 'Saklanmaya çalışırım.'],
  dovus: ['Saldırırım.', 'Kaçmaya çalışırım.'],
  sehir: ['Buradaki biriyle konuşurum.', 'Çevreme dikkatle bakarım.'],
  kir: ['Çevreme dikkatle bakarım.', 'Yürümeye devam ederim.'],
};

function modeOf(s: Scene, c: OptionCtx, enc: Encounter | null): Mode {
  if (s.hostile) return enc?.fighting ? 'dovus' : 'dusman';
  if (s.confined) return s.confined;
  const stage = c.economy.custody?.stage;
  if (stage === 'escort' || stage === 'kov' || stage === 'rehber') return stage;
  return s.inTown ? 'sehir' : 'kir';
}

/** Kelime başındaki kök → niyet (sırayla denenir) */
const STEMS: [RegExp, Intent][] = [
  [/^(kac(?!in)|uzaklas|kos(?!ul)|firar|sivis)/, 'kac'],
  [/^(git|gid|yuru|ilerl|cik(?!ari[ryp]|art)|ayril|dolas|gez(?!d)|kesf|gir(?!is)|var(?=ir|iy|ma)|ugr)/, 'git'],
  [/^sat(?=i|a|m)/, 'ticaret'],
  [/^(ara(?=r|y|m|n)|ari(?=y)|topl|avl|karistir)/, 'ara'],
  [/^(uyu)/, 'uyu'],
  [/^(dinlen|uzan)/, 'dinlen'],
  [/^(saldir|vur(?!g)|dovus|hucum|yumruk)/, 'saldir'],
  [/^(saklan|gizlen|sin(?=er|iy|ip|me))/, 'saklan'],
];
/** Cümlenin asıl işi konuşmak, sormak ya da beklemek */
const SPEECH = /^(soyle|anlat|sor|acikla|cevap|konus|rica|iste|vurgula|bildir|belirt|seslen|de(?:rim|r|yip|yerek)?$|diyor|diye|tesekkur|bekle|izin|yalvar|ozur|itiraf|teklif)/;
/** Yan cümledeki fiil gerçekten yapılıyor (gidip, koşarak); "geldiğimi" gibi ortaçlar yapılmıyor */
const CONVERB = /(ip|up|arak|erek)$/;
const FINITE = /(r|rim|rum|yorum|yom|cagim|cegim|elim|alim|mak|mek|maya|meye|mayi|meyi|dim|dum|tim|tum|dik|duk)$/;

const NEGATIVE = /(mi|mu)yor(um|uz)?$|(ma|me)(m|dan|den)$/;

/** Oyuncunun cümlesinde gerçekten yapmak istediği işler (tırnak içi söz ve anlatılan şeyler sayılmaz) */
export function intentsOf(text: string): Set<Intent> {
  const out = new Set<Intent>();
  const quoteless = text.replace(/["“”«»][^"“”«»]*["“”«»]/g, ' ').replace(/(^|\s)['‘][^'’]{6,}['’](?=\s|$)/g, ' ');
  const ws = foldText(quoteless).replace(/['’]\S*/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const speechAt = ws.reduce((last, w, i) => (SPEECH.test(w) ? i : last), -1);
  if (speechAt < 0 && ws.some((w) => /^(satin|pazarlik|alisveris)/.test(w))) out.add('ticaret');
  if (speechAt < 0 && ws.includes('mola')) out.add('dinlen');
  ws.forEach((w, i) => {
    if (NEGATIVE.test(w)) return;
    // "ikna etmeye çalışırım" iş değildir; "tarlada çalışırım" iştir
    if (/^calis/.test(w) && FINITE.test(w) && !/(maya|meye)$/.test(ws[i - 1] ?? '')) out.add('is');
    for (const [re, intent] of STEMS) {
      if (!re.test(w)) continue;
      // Düşmanın üzerine yürümek uzaklaşmak değildir
      if (intent === 'git' && ws[i - 1] === 'uzerine') break;
      if (CONVERB.test(w) || (FINITE.test(w) && i > speechAt)) out.add(intent);
      break;
    }
  });
  return out;
}

/** Cümlede adı geçen, bulunulan yerleşimdeki mekânlar */
function venuesIn(text: string, sid: string | null, here?: string | null) {
  const t = foldText(text);
  return (WALLED_CITIES.find((c) => c.id === sid)?.landmarks ?? []).filter((l) => l.id !== 'overview' && l.id !== here && t.includes(foldText(l.name).split(/[('’]/)[0].trim()));
}

const MARKET = /tezgah|pazarda|tuccar/;
/** Tutulan birinin önerisinde adı geçmemesi gereken, listede olmayan yerler */
const ELSEWHERE = /(^|\s)(ambar|sifahane|carsi|pazar|meydan|handa|hana|hanin|lonca|tapinak|demirci|ormana|sehre)|ambar[iad]/;

function fits(text: string, mode: Mode, c: OptionCtx): boolean {
  const its = intentsOf(text);
  if (FORBID[mode].some((i) => its.has(i))) return false;
  const sid = c.k.currentSettlement ?? c.economy.custody?.sid ?? null;
  const venues = venuesIn(text, sid);
  // Odadan çıkamayan ya da korucularla yürüyen biri şehirdeki başka bir mekânda iş göremez
  if (mode === 'sorgu' || mode === 'hapis' || mode === 'escort' || mode === 'kov') return venues.length === 0 && !MARKET.test(foldText(text)) && !ELSEWHERE.test(foldText(text));
  if (mode === 'sehir' && /(^|\s)avlan/.test(foldText(text))) return false;
  // Kapıdan çevrilen biri içerideki yerlere gidemez, orada iş göremez
  if (mode === 'sehir' && sid && isHeldAtGate(c.economy, sid as SettlementId) && (venues.length > 0 || MARKET.test(foldText(text)) || ELSEWHERE.test(foldText(text)))) return false;
  if (mode === 'sehir' && venues.length && its.has('git')) {
    const st = standingIn(c.economy, sid as SettlementId, partyList()).value;
    return venues.some((l) => st >= placeNeed(sid as SettlementId, l.id));
  }
  return true;
}

/** Ekranda gösterilecek öneriler: sahneye uymayanlar atılır, en az iki öneri kalacak kadar uygunu eklenir */
export function fitOptions(options: string[], c: OptionCtx, enc: Encounter | null): string[] {
  if (!options.length) return options;
  const mode = modeOf(readScene(c, enc), c, enc);
  const kept = options.filter((o) => fits(o, mode, c));
  if (kept.length === options.length) return kept;
  const spare = [...FALLBACK[mode]];
  if (enc?.demand) spare.unshift('İstediklerini veririm.');
  else if (mode === 'dusman' && enc?.talkDc != null) spare.splice(2, 0, 'Konuşup yatıştırmayı denerim.');
  for (const f of spare) {
    if (kept.length >= Math.min(3, options.length)) break;
    if (!kept.includes(f)) kept.push(f);
  }
  return kept;
}

/**
 * Oyuncu odadan çıkamazken (sorgu, hücre, esaret) başka bir yere gitmek ya da orada olmayan bir iş
 * yapmak isterse anlatıcıya giden not. Yoksa model onu dışarı çıkarıp motordan kopuyor.
 */
export function blockedNote(text: string, c: OptionCtx, enc: Encounter | null): string | null {
  const mode = modeOf(readScene(c, enc), c, enc);
  if ((mode !== 'sorgu' && mode !== 'hapis' && mode !== 'esir') || fits(text, mode, c)) return null;
  // Başka bir yeri sormak ya da ondan söz etmek serbest; orada bir şey yapmak değil
  const does = FORBID[mode].some((i) => intentsOf(text).has(i));
  if (!does && foldText(text).split(/[^a-z0-9]+/).some((w) => SPEECH.test(w)) && !MARKET.test(foldText(text))) return null;
  const pol = custodyPolicy(c.economy.custody?.sid);
  const who = mode === 'sorgu' ? `${pol?.authority.name ?? 'Yetkili'} ve kapıdaki korucular` : mode === 'hapis' ? 'Hücrenin kilitli kapısı ve nöbetçi' : 'Bağları ve başındaki goblinler';
  const where = mode === 'sorgu' ? 'sorgu odasında' : mode === 'hapis' ? 'hücrede' : 'goblinlerin elinde';
  return `ENGEL (motor): Oyuncu bunu istedi ama yapamaz; hâlâ ${where}. ${who} onu hemen durdurur. Yalnızca bu kısa girişimi ve verilen karşılığı anlat; onu başka bir yere götürme, serbest bırakma, "eylem" verme.`;
}

/** Anlatıcı, motor bırakmadan oyuncuyu dışarı çıkardı mı: o cümleler */
export function escapedSentences(sentences: string[], c: OptionCtx, enc: Encounter | null): string[] {
  const mode = modeOf(readScene(c, enc), c, enc);
  if (mode !== 'sorgu' && mode !== 'hapis' && mode !== 'esir') return [];
  const sid = c.k.currentSettlement;
  const place = getPlace(c.k);
  return sentences.filter((s) => {
    const t = foldText(s);
    // "Cevap verirsen gidebilirsin" bir koşuldur, karar değil
    if (/(^|\s)(eger|once|sonra|kadar)(\s|$)|[iu]rsan|ersen|[iu]rsen|arsan|madan|meden/.test(t)) return false;
    if (/serbest birak(?!m)|serbestsin|(gidebilir|girebilir|dolasabilir|cikabilir)sin|dolasmana izin|gitmene izin veri(?!lm)|kapidan (gec|cik)(ip|iyorsun|tin)/.test(t)) return true;
    const here = venuesIn(s, sid, place).length > 0;
    return here && /(ilerliyorsun|variyorsun|yuruyorsun|giriyorsun|ulasiyorsun|geliyorsun|duruyorsun|gidiyorsun)/.test(t);
  });
}

/** Anlatıcıya: "secenekler" yalnızca bunlardan olabilir (olağan durumda satır yok) */
export function describeAllowed(c: OptionCtx, enc: Encounter | null): string[] {
  const mode = modeOf(readScene(c, enc), c, enc);
  if (mode === 'sehir' || mode === 'kir') return [];
  const stay = mode === 'sorgu' || mode === 'hapis' || mode === 'esir' ? ` Oyuncu ${mode === 'sorgu' ? 'sorgu odasından' : mode === 'hapis' ? 'hücreden' : 'goblinlerin elinden'} çıkmadı; önceki anlatım başka söylese bile hâlâ orada. Kararı ve serbest kalmayı yalnızca motor bildirir.` : '';
  return [`YAPILABİLECEKLER: "secenekler" yalnızca bu türden olsun: ${FALLBACK[mode].join(' ')}${stay}`];
}
