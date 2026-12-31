import type { WorldEconomyState } from '../economySimulation';
import type { MergedMapZone } from '../cityPatch';
import { KM_PER_PX } from '../mapGrid';
import { meetPerson, movePlayerTo, type PlayerKnowledge } from '../playerKnowledge';
import { escortSid } from './acquaintance';
import { finishCombatOut, forceEncounter, getEncounter, type ActionCtx, type InstantResult, type NarratorAction } from './actions';
import { canCarry, type PlayerCharacter } from './character';
import type { Encounter, Foe } from './combat';
import { rollDie } from './dice';
import { plain } from './intent';
import { itemByName } from './items';
import { beatIntent, hearPlayer, setBeat, turnBeat, type BeatState } from './beats';
import { LYRA_KNOWS, LYRA_VOICE, lyraBeat, nextStep, stepOptions, type TalkStep } from './openingTalk';
import type { Reading } from './reading';
import { getParty, partyChanged, type Companion } from './party';
import { addMemory } from './personalMemory';
import { skillCheck, skillLevel, SKILLS, type SkillId } from './skills';
import { directionLabel } from './worldBrief';

/**
 * Açılış görevi: ormandaki yalnız elf (yalnızca yeni oyunda).
 *
 * Uyandığı yerden batıya giden oyuncu bir savaşın izlerini bulur; izleri sürebilirse dört goblinin
 * köşeye sıkıştırdığı bitkin elf kadını görür. Yardım ederse birlikte sığınağa giderler, elf ona ormanda
 * yaşamayı öğretir, araları geliştikçe partiye katılabilir (davet ve ilişki kuralları party.ts'te).
 *
 * İzi sürerken kaybederse, bir yöne yürümeye başlayınca elfin sesini duyar; sese gitmek zar istemez.
 *
 * Süresi yoktur: oyuncu izleri bulana kadar her şey yerinde bekler. Oyuncu kaçarsa ya da yenilirse elf
 * yine yaşar ve hep sığınağının çevresinde bulunur; yalnızca ilişkinin başlangıcı değişir.
 * Durum character.opening içindedir; bu alanı olmayan eski kayıtlarda görev hiç başlamaz.
 */

export const OPENING_ID = 'yd_lyra';
export const GOBLIN_DAGGER = 'paslı bir goblin hançeri';

const HOUR = 60;
const DAY = 24 * HOUR;
/** Savaş izleri uyanılan yerin bu kadar batısında başlar */
const FIELD_KM = 1;
/** Elf kendi kararıyla katılmadan önce kazanılması gereken güven */
const JOIN_TRUST = 40;
const FOREVER = 1e8;

interface Spot {
  x: number;
  y: number;
}

export interface OpeningState extends BeatState<TalkStep> {
  /**
   * bekliyor: savaş izleri bulunmadı · alan: ölü goblinler bulundu · gozcu: elf ve goblinler görülüyor ·
   * dovus · sonra: goblinler kaçtı, elf yanında · siginak: elf sığınağında, yeri biliniyor · kacti: oyuncu kaçtı, sığınağı bilmiyor
   */
  stage: 'bekliyor' | 'alan' | 'gozcu' | 'dovus' | 'sonra' | 'siginak' | 'kacti';
  stageAt?: number;
  origin?: Spot;
  field?: Spot;
  clearing?: Spot;
  shelter?: Spot;
  looted?: boolean;
  /** Başarısız iz sürme denemeleri (her biri sonrakini kolaylaştırır) */
  tries?: number;
  /** İz kaybedildikten sonra elfin sesinin duyulduğu yer */
  voice?: Spot;
  /** Ses şu an duyuluyor mu (uzaklaşıp dönünce yeniden bildirilir) */
  heard?: boolean;
  /** Elf oyuncuyu nasıl hatırlıyor */
  bond?: 'kurtardi' | 'dustu' | 'yarim' | 'gordu' | 'habersiz';
  /** Kaçan goblinlerin geri geleceği an */
  revengeAt?: number;
  /** Oyuncu izlerin yanında mı (aynı yer iki kez bildirilmesin) */
  near?: boolean;
  offered?: boolean;
  /** Sığınakta verdikleri */
  gave?: { su?: boolean; et?: boolean };
}

export type OpeningMove = 'iz' | 'ses' | 'silah' | 'yardim' | 'silah_yardim' | 'kac' | 'siginak' | 'birak';

const off = (p: Spot, dxKm: number, dyKm: number): Spot => ({ x: p.x + dxKm / KM_PER_PX, y: p.y + dyKm / KM_PER_PX });
const kmTo = (k: Spot, p: Spot | undefined) => (p ? Math.hypot(p.x - k.x, p.y - k.y) * KM_PER_PX : Infinity);
const elf = (): Companion => getParty().companions[OPENING_ID];
const called = (k: PlayerKnowledge) => (k.met.has(OPENING_ID) ? 'Lyra' : 'elf kadın');
const cap = (s: string) => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);
const armed = (c: PlayerCharacter) => c.inventory.some((i) => !!itemByName(i)?.dmg);

/** Ses bu kadar uzaktan duyulur */
const VOICE_KM = 1;
const VOICE_PLACE = 'sesin geldiği yer';

/** Ölü goblinlerin ve izlerin yanında mı (açıklık ancak görüldükten sonra sayılır) */
const nearTracks = (o: OpeningState, k: Spot, km = 0.5) => kmTo(k, o.field) < km || (o.stage !== 'alan' && kmTo(k, o.clearing) < km);
const hearsVoice = (o: OpeningState, k: Spot) => o.stage === 'alan' && !!o.voice && kmTo(k, o.clearing) < VOICE_KM;
const voiceDir = (o: OpeningState, k: Spot) => directionLabel(o.clearing!.x - k.x, o.clearing!.y - k.y);

function setStage(o: OpeningState, stage: OpeningState['stage'], now: number) {
  o.stage = stage;
  o.stageAt = now;
}

/** Elf evine bağlı: yolda rastgele çıkmaz, oyuncunun peşinden de sürüklenmez */
export function livesInForest(c: PlayerCharacter, id: string): boolean {
  return id === OPENING_ID && !!c.opening;
}

/** Görevin gergin anları: araya yoldan geçen biri ya da devriye girmez */
export function openingBusy(c: PlayerCharacter): boolean {
  const s = c.opening?.stage;
  return s === 'gozcu' || s === 'dovus' || s === 'sonra';
}

/** Uyandığı yerden batıya, izlere doğru yürürken de yol kesilmez */
export function openingQuiet(c: PlayerCharacter, k: PlayerKnowledge): boolean {
  const o = c.opening;
  if (!o) return false;
  if (o.stage === 'alan') return kmTo(k, o.field) < 1 || hearsVoice(o, k);
  return openingBusy(c) || (o.stage === 'bekliyor' && !!o.origin && westOf(o.origin, k, 0));
}

function westOf(from: Spot, k: Spot, minKm: number): boolean {
  const dx = (from.x - k.x) * KM_PER_PX;
  const dy = Math.abs(from.y - k.y) * KM_PER_PX;
  return dx >= minKm && dx <= 6 && dy <= Math.max(0.5, dx * 0.45);
}

export function atShelter(c: PlayerCharacter, k: PlayerKnowledge): boolean {
  return c.opening?.stage === 'siginak' && !k.currentSettlement && kmTo(k, c.opening.shelter) < 0.4;
}

/** Elf şu an oyuncunun yanında mı (partide değilken) */
function elfHere(k: PlayerKnowledge): boolean {
  const c = elf();
  return c.status !== 'partide' && c.status !== 'oldu' && !!c.roadSpot && kmTo(k, c.roadSpot) < 1.5;
}

/** Son adım söylendikten sonra seçenekler ve dersler açılır */
const lastStep = (o: OpeningState) => o.step === 14 || o.step === 22;

/** Lyra'nın sözlerini şu an görev mi veriyor (npcMind kendi kararını katmaz) */
export function openingLeads(c: PlayerCharacter, id: string): boolean {
  const o = c.opening;
  return id === OPENING_ID && !!o && o.step != null && (o.stage === 'sonra' || o.stage === 'siginak') && elf().status === 'aday';
}

/** Yazılan, konuşmanın önerdiği seçeneklerden biriyse başka bir eylem sanılmasın */
export function openingSays(text: string, c: PlayerCharacter): boolean {
  return openingLeads(c, OPENING_ID) && stepOptions(c.opening!.step!).includes(text) && text !== 'Geri çekilip giderim.';
}

/**
 * Anlatıcıya sorulan her turda bir kez: oyuncu bir şey söylediyse konuşma bir adım ilerler.
 * Konuşma bittiyse true döner.
 */
export function openingTurn(c: PlayerCharacter, k: PlayerKnowledge, r: Reading | null, said: string, now: number): boolean {
  const o = c.opening!;
  if (!said) {
    turnBeat(o, null, nextStep);
    return false;
  }
  if (lastStep(o) && o.cue !== 'yeni') {
    setBeat(o, undefined);
    return true;
  }
  const h = hearPlayer(said, r);
  turnBeat(o, h, nextStep);
  const step = o.step!;
  const her = elf();
  her.lastTalkAt = now;
  if (h.rude) her.trust -= 4;
  else if (h.care) her.trust += 2;
  if (step >= 11 && step <= 14) share(c, 'su');
  if (step >= 12 && step <= 14 && !k.met.has(OPENING_ID)) meetPerson(k, OPENING_ID);
  if (step === 13 || step === 14) share(c, 'et');
  partyChanged();
  return false;
}

function share(c: PlayerCharacter, what: 'su' | 'et') {
  const g = (c.opening!.gave ??= {});
  if (g[what]) return;
  g[what] = true;
  if (what === 'su') c.needs.susuzluk = Math.max(0, c.needs.susuzluk - 50);
  else c.needs.aclik = Math.max(0, c.needs.aclik - 35);
}

/** KARARLAR satırı: yalnızca bu turun küçük adımı */
export function openingMindLine(c: PlayerCharacter, k: PlayerKnowledge): string {
  const o = c.opening!;
  const known = k.met.has(OPENING_ID);
  const intent = beatIntent(lyraBeat(o.step!, o.bond), o);
  return `- ${known ? `Lyra [${OPENING_ID}]` : 'Elf kadın'}: yaralı ve yorgun. KONUŞMA TARZI: ${LYRA_VOICE}. BİLDİKLERİ: ${LYRA_KNOWS}. BU TUR NİYETİ: ${intent}${known ? '' : ' Adını oyuncu bilmiyor.'}`;
}

/** Sığınakta ders verebilir mi (learning.ts) */
export function shelterTeacher(k: PlayerKnowledge, c: PlayerCharacter): Companion | null {
  if (openingLeads(c, OPENING_ID) && !lastStep(c.opening!)) return null;
  return atShelter(c, k) && elfHere(k) && k.met.has(OPENING_ID) ? elf() : null;
}

function settle(o: OpeningState, now: number) {
  const c = elf();
  if (o.shelter && c.status !== 'partide' && c.status !== 'oldu') c.roadSpot = { ...o.shelter, until: now + FOREVER };
}

/** İlişkinin başlangıcı: oyuncunun yaptığına göre. Bir kez işler */
function bondWith(o: OpeningState, how: NonNullable<OpeningState['bond']>, now: number) {
  if (o.bond) return;
  o.bond = how;
  const c = elf();
  c.joinTrust = JOIN_TRUST;
  if (c.status === 'partide') return;
  const [trust, affection, attraction, text] = {
    kurtardi: [20, 12, 45, 'Ormanda dört goblinin arasında kalmıştım, bitmiştim. Tanımadığım bu yabancı kaçmadı, yanımda dövüştü ve hayatımı kurtardı.'],
    dustu: [20, 14, 45, 'Beni goblinlerden kurtarmaya çalışırken yere serildi; onu sığınağıma ben taşıdım. Kaçabilirdi, kaçmadı.'],
    yarim: [4, 2, 32, 'Goblinlere karşı yardımıma geldi ama dövüşün ortasında kaçtı.'],
    gordu: [-10, -4, 25, 'Goblinler beni köşeye sıkıştırdığında göz göze geldik; arkasını dönüp gitti.'],
    habersiz: [0, 0, 30, ''],
  }[how] as [number, number, number, string];
  c.trust = trust;
  c.affection = affection;
  c.attraction = attraction;
  c.stage = Math.max(c.stage, how === 'habersiz' ? 0 : 1);
  if (text) {
    c.memory.unshift({ at: now, text });
    addMemory(OPENING_ID, text, now, 3);
  }
}

// ---------------------------------------------------------------------------
// Yürürken

const FIELD_TEXT =
  'Ağaçların arasında bir savaşın izleri: üç ölü goblin, birinin boğazında ince tüylü bir ok, kırık dallar, ezilmiş otlar. Kan henüz kurumamış. Cesetlerin yanında silahları duruyor; ezik otlar ve kan damlaları daha derine doğru gidiyor. (Kimin dövüştüğü belli değil.)';

/** Yürüyüşün her adımında: görevin bir yerine gelindiyse durma nedeni */
export function openingWalk(c: PlayerCharacter, k: PlayerKnowledge, economy: WorldEconomyState, now: number): string | null {
  const o = c.opening;
  if (!o || k.currentSettlement || c.captive || escortSid(economy) || getEncounter()) return null;
  if (o.stage === 'bekliyor') {
    o.origin ??= { x: k.x, y: k.y };
    if (!westOf(o.origin, k, FIELD_KM)) return null;
    o.field = { x: k.x, y: k.y };
    o.clearing = off(o.field, -0.25, -0.35);
    o.shelter = off(o.clearing, -0.8, -0.8);
    o.near = true;
    setStage(o, 'alan', now);
    return FIELD_TEXT;
  }
  if (o.stage === 'kacti' && kmTo(k, o.shelter) < 0.35) return findShelter(c, k, now);
  if (o.stage === 'alan') {
    const voice = hearVoice(o, k, now);
    if (voice) return voice;
  }
  if (o.stage === 'alan' || o.stage === 'kacti') {
    const near = nearTracks(o, k, 0.3);
    const came = near && !o.near;
    o.near = near;
    if (came) return o.stage === 'alan' ? 'Yine ölü goblinlerin yattığı yerdesin; ezik otlar ve kan damlaları hâlâ derine doğru gidiyor.' : 'Yine dövüşün olduğu yerdesin. Ölü goblinler yerde; elf kadından eser yok ama ağır adımlarla uzaklaşan birinin izleri seçiliyor.';
  }
  return null;
}

/** İzi kaybeden oyuncu yürürken: elfin sesi duyulur; sese doğru yürürse açıklığa varır */
function hearVoice(o: OpeningState, k: PlayerKnowledge, now: number): string | null {
  if (!o.voice) {
    if (!o.tries) return null;
    // Oyuncu uzaktaysa dövüş de ormanda yer değiştirmiştir: elf geri çekile çekile duyulacak kadar yaklaşmış olur
    const d = kmTo(k, o.clearing);
    if (d > 0.6) o.clearing = { x: k.x + ((o.clearing!.x - k.x) * 0.45) / d, y: k.y + ((o.clearing!.y - k.y) * 0.45) / d };
    o.voice = { x: k.x, y: k.y };
  } else {
    const d = kmTo(k, o.clearing);
    if (d < 0.2) {
      setStage(o, 'gozcu', now);
      return clearingText(o, 'Sese doğru yürüyüp');
    }
    if (d > VOICE_KM) o.heard = false;
    if (o.heard || d > 0.6) return null;
  }
  o.heard = true;
  return `Durup kulak kesildin: ${voiceDir(o, k)} yönünden, ağaçların arasından bir kadının öfkeyle karışık bağırışı ve metal sesi geliyor; çok uzakta değil. (Kimin bağırdığını bilmiyorsun. İstersen sesin geldiği yöne gidebilirsin.)`;
}

function clearingText(o: OpeningState, how: string): string {
  return `${how} küçük bir açıklığın kenarına geldin; ağaçların ardındasın, seni kimse fark etmedi. Dört goblin, sırtını bir kayaya vermiş yalnız bir elf kadını sıkıştırmış. Yayı elinden düşmüş, kolundan kan akıyor, kısa bıçağını zor tutuyor; pes etmek üzere. Çevrede ölü goblinler${o.looted ? '' : ' ve düşmüş silahlar'} var. Yardım edebilir ya da görünmeden gidebilirsin.`;
}

function findShelter(c: PlayerCharacter, k: PlayerKnowledge, now: number): string {
  const o = c.opening!;
  setStage(o, 'siginak', now);
  settle(o, now);
  setBeat(o, 20);
  return `Sarmaşıkların ardında, devrilmiş dev bir ağacın altına gizlenmiş bir sığınak buldun. Elf kadın yaşıyor; yaralarını kendi sarmış. Seni görünce eli yayına gitti. (Sığınağın yerini artık biliyorsun.)`;
}

// ---------------------------------------------------------------------------
// Oyuncunun seçimi

/** Modelin ya da motorun verdiği eylem görevin bir adımı mı */
export function openingMove(c: PlayerCharacter, k: PlayerKnowledge, a: NarratorAction): OpeningMove | null {
  const o = c.opening;
  if (!o || getEncounter()?.hostile) return null;
  if (a.tur === 'acilis') return a.secim;
  const near = nearTracks(o, k);
  if (hearsVoice(o, k) && a.tur === 'yolculuk' && /\bses(e|in|ler)?\b/.test(plain(a.yer))) return 'ses';
  if (near && (o.stage === 'alan' || o.stage === 'kacti') && a.tur === 'ara' && a.hedef === 'iz') return 'iz';
  if (near && (o.stage === 'alan' || o.stage === 'gozcu') && !o.looted && (a.tur === 'al' || (a.tur === 'ara' && a.hedef === 'genel'))) return 'silah';
  if (o.stage === 'gozcu') {
    if (a.tur === 'saldir' || a.tur === 'konus') return 'yardim';
    if (a.tur === 'kac' || a.tur === 'yuru' || a.tur === 'yolculuk') return 'kac';
  }
  if (o.stage === 'sonra') {
    if (a.tur === 'yolculuk' && /siginag|siginak/.test(plain(a.yer))) return invited(o) ? 'siginak' : null;
    if (a.tur === 'yuru' || a.tur === 'yolculuk') return 'birak';
  }
  return null;
}

/** Elf sığınağından söz etti mi */
const invited = (o: OpeningState) => o.step == null || o.step >= 3;

const LESSONS: SkillId[] = ['iz', 'otlar', 'gizlilik', 'yon', 'avcilik', 'yay'];

/** Oyuncunun yazdığı ya da seçtiği cümle görevin bir adımı mı (modele sorulmaz) */
export function openingIntent(text: string, c: PlayerCharacter, k: PlayerKnowledge): NarratorAction | null {
  const o = c.opening;
  if (!o) return null;
  const s = plain(text);
  if (/\?|\b(istemiyorum|vazgec\w*|hayir)\b/.test(s) && o.stage !== 'siginak') return null;
  const move = (secim: OpeningMove): NarratorAction => ({ tur: 'acilis', secim });
  const near = nearTracks(o, k);
  const loot = !o.looted && /\b(silah|hancer)/.test(s) && /\b(al|kap|kavra|kusan)[a-z]*/.test(s);
  if (o.stage === 'gozcu') {
    // "yardım etmem", "yardım etmeden uzaklaşırım" yardım değildir
    const refuses = /\b(etme|saldirma|karisma|bulasma)(m|den|dan|yecegim|yacagim|yiz)?\b/.test(s);
    if (refuses || /\b(kac(iyorum|arim|ayim|ip)|uzaklas|geri (cekil|don)|sivis|ayril|cekip gid)/.test(s)) return move('kac');
    if (/\b(yardim|saldir|kurtar|atil|dalar|daliyor|dovus|vur|bagir|haykir)/.test(s)) return move(loot ? 'silah_yardim' : 'yardim');
    return loot ? move('silah') : null;
  }
  const refusesToGo = /m[iu]yor|\b(gitme|ilerleme|yurume|donme)[a-z]*|uzaklas|aldirma|bosver/.test(s);
  if (o.stage === 'alan' && o.voice && !refusesToGo) {
    const toVoice = /\b(ses(e|i|in|ler[a-z]*)?|bagir(is|an|ti)[a-z]*|ciglik[a-z]*|cigli[a-z]*)\b/.test(s) && /\b(git|gid|ilerl|yuru|yonel|kos|takip|izl|pesin|yaklas|dogru|don|var)/.test(s);
    if (hearsVoice(o, k) && (toVoice || (/\b(yardim|kurtar)/.test(s) && !/\betme/.test(s)))) return move('ses');
    if (toVoice) return { tur: 'yolculuk', yer: VOICE_PLACE };
  }
  if ((o.stage === 'alan' || o.stage === 'kacti') && near) {
    if (/\biz(ler|i\b|e\b|in)[a-z]*/.test(s) && /\b(takip|sur|izl|pesin|ara|bak|incel)/.test(s)) return move('iz');
    if (o.stage === 'alan' && loot) return move('silah');
  }
  if ((o.stage === 'alan' || o.stage === 'kacti') && !near && !refusesToGo && ((/(savas|dovus)[a-z]* (alan|izler|oldugu)|olu goblin|goblin[a-z]* (yanina|oldug|yattig|bulundug|cesed|ceset)|\bcesetler/.test(s) && /\b(don|git|gid)/.test(s)) || (/\bkan iz/.test(s) && /\b(takip|sur|izl|pesin|bak|incel|don|git|gid)/.test(s)))) return { tur: 'yolculuk', yer: 'savaş alanı' };
  if (o.stage === 'sonra') {
    if (/\b(birak|yoluma|ayril)/.test(s)) return move('birak');
    if (o.step != null && o.step >= 3 && o.stage === 'sonra' && /\b(devam|yuru|kalk|yola)/.test(s) && !/\bm[iu]\b|m[iu]yor|yuruyemi/.test(s)) return move('siginak');
    if (invited(o) && /siginag|siginak|\b(onunla|birlikte|beraber|pesinden)\b.*\b(git|gid|yuru|gel)/.test(s)) return move('siginak');
  }
  if (o.stage === 'siginak') {
    if (!atShelter(c, k) && /siginag|siginak/.test(s) && /\b(don|git|gid|yuru|var)/.test(s)) return { tur: 'yolculuk', yer: 'sığınak' };
    if (shelterTeacher(k, c) && /\b(ogren|ogret|ders)/.test(s)) {
      const skill = LESSONS.find((id) => s.includes(plain(SKILLS[id].label).slice(0, 6)) || (id === 'yay' && /\b(yay|ok)\b/.test(s)));
      return { tur: 'ogren', kisi: OPENING_ID, beceri: skill, izle: false };
    }
  }
  return null;
}

const GO_TO_VOICE = 'Sesin geldiği yöne ilerlerim.';

/** Ekrandaki öneriler: görevin seçenekleri hep görünür, kalan yere modelin önerileri gelir */
export function openingOptions(options: string[], c: PlayerCharacter, k: PlayerKnowledge): string[] {
  const o = c.opening;
  if (!o || getEncounter() || c.captive || k.currentSettlement) return options;
  const near = nearTracks(o, k);
  const fill = (own: string[], n: number) => [...own, ...options.filter((x) => !own.includes(x) && !openingIntent(x, c, k)).slice(0, Math.max(0, n - own.length))];
  if (o.stage === 'bekliyor') {
    const fresh = !o.origin || kmTo(k, o.origin) < 0.1;
    if (!fresh || !options.length || options.some((x) => /\bbati/.test(plain(x)))) return options;
    return [...options.slice(0, 3), 'Batıya doğru yürüyorum.'];
  }
  if (o.stage === 'alan' && near) {
    return [...(hearsVoice(o, k) ? [GO_TO_VOICE] : []), 'Yerdeki izleri takip ederim.', ...(o.looted ? [] : ['Ölü goblinlerden birinin silahını alırım.']), 'Geldiğim yöne geri dönüyorum.'];
  }
  if (hearsVoice(o, k)) return fill([GO_TO_VOICE], 4);
  if (o.stage === 'gozcu') {
    return armed(c)
      ? ['Elf kadına yardım etmek için goblinlere saldırırım.', 'Fark edilmeden uzaklaşırım.']
      : [...(o.looted ? [] : ['Ölü goblinin silahını alıp elf kadına yardım ederim.']), 'Silahsız da olsa goblinlerin üstüne atılırım.', 'Fark edilmeden uzaklaşırım.'];
  }
  // Konuşma sürerken yalnızca o anın karşılıkları önerilir; modelin önerileri sahneyi atlatmasın
  if (openingLeads(c, OPENING_ID) && !lastStep(o) && (o.stage === 'sonra' || atShelter(c, k))) return stepOptions(o.step!);
  if (o.stage === 'sonra') return fill([`${k.met.has(OPENING_ID) ? "Lyra'yla" : 'Elf kadınla'} birlikte sığınağına giderim.`, 'Onu burada bırakıp kendi yoluma giderim.'], 4);
  if (o.stage === 'kacti' && near) return fill(['Yerdeki izleri takip ederim.'], 4);
  const her = shelterTeacher(k, c);
  if (her) {
    const own: string[] = [];
    const next = [...LESSONS].sort((a, b) => skillLevel(c, a) - skillLevel(c, b))[0];
    if (her.trust >= 15) own.push(`Lyra'dan ${SKILLS[next].label.toLocaleLowerCase('tr')} öğrenirim.`);
    if (her.trust >= JOIN_TRUST) own.push('Lyra, benimle gelir misin?');
    return fill(own, 4);
  }
  return options;
}

export function applyOpening(ctx: ActionCtx, move: OpeningMove): InstantResult {
  const { character: c, k } = ctx;
  const o = c.opening!;
  const stay = (text: string): InstantResult => ({ minutes: 0, text: `GÖREV (motor): ${text}` });
  switch (move) {
    case 'silah': {
      const t = takeWeapon(c);
      return { minutes: t.ok ? 2 : 0, text: `GÖREV (motor): ${t.text}${o.stage === 'gozcu' ? ' Goblinler hâlâ elfle uğraşıyor, seni fark etmediler.' : ''}` };
    }
    case 'iz':
      if (o.stage !== 'alan' && o.stage !== 'kacti') return stay('Burada sürülecek bir iz yok.');
      return followTracks(ctx);
    case 'ses': {
      if (!hearsVoice(o, k)) return stay('Şu an duyulan bir ses yok.');
      const minutes = Math.max(5, Math.round((kmTo(k, o.clearing) / 3) * 60));
      place(ctx, o.clearing!);
      setStage(o, 'gozcu', ctx.minutes);
      return { minutes, text: `GÖREV (motor): ${clearingText(o, 'Sesin geldiği yöne sessizce ilerleyip')}` };
    }
    case 'silah_yardim':
    case 'yardim': {
      if (o.stage !== 'gozcu') return stay('Şu an yardım bekleyen kimse yok.');
      const took = move === 'silah_yardim' ? `${takeWeapon(c).text} ` : '';
      return joinFight(ctx, took);
    }
    case 'kac': {
      if (o.stage !== 'gozcu') return stay('Kaçılacak bir şey yok.');
      const chk = skillCheck(c, 'gizlilik', 'ceviklik', 11, ctx.minutes, { label: 'Sessizce uzaklaşma', words: ['kimse görmedi', 'elf seni gördü'] });
      bondWith(o, chk.ok ? 'habersiz' : 'gordu', ctx.minutes);
      retreat(ctx);
      return {
        minutes: 12,
        diceLog: chk.log,
        text: `GÖREV (motor): Yardım etmeden uzaklaştın. ${chk.ok ? 'Ne goblinler ne de elf seni fark etti.' : 'Goblinler seni fark etmedi ama dönüp giderken elf kadınla bir an göz göze geldiniz.'} Ardından bir süre çelik sesi geldi, sonra orman sustu. Ona ne olduğunu bilmiyorsun. ${chk.notes.join(' ')}`.trim(),
      };
    }
    case 'siginak':
      if (o.stage !== 'sonra') return stay('Şu an seni sığınağına götürecek kimse yok.');
      if (!invited(o)) return stay('Elf kadın seni bir yere çağırmadı.');
      return walkHome(ctx);
    case 'birak':
      if (o.stage !== 'sonra') return stay('Yanında bırakacak kimse yok.');
      return { minutes: 2, text: `GÖREV (motor): ${partWays(c, k, ctx.minutes)}` };
  }
}

/** Oyuncu elfi dövüşten sonra bırakıp yürüdü: elf sığınağının yerini söyler, orada kalır */
export function partWays(c: PlayerCharacter, k: PlayerKnowledge, now: number): string {
  const o = c.opening!;
  setStage(o, 'siginak', now);
  settle(o, now);
  if (o.step != null) setBeat(o, 10);
  return `${cap(called(k))} arkandan seslendi; sana bir can borcu olduğunu söyledi ve gizli sığınağının yerini tarif etti: kuzeybatıda, devrilmiş dev bir ağacın altında. "Yolun düşerse kapım açık." Tek başına, ağır adımlarla oraya döndü. (Yerini artık biliyorsun: "yolculuk", yer: sığınak.)`;
}

function takeWeapon(c: PlayerCharacter): { ok: boolean; text: string } {
  const o = c.opening!;
  if (o.looted) return { ok: false, text: 'Ölü goblinlerin işe yarar tek silahını zaten almıştın.' };
  if (!canCarry(c)) return { ok: false, text: 'Silahı taşıyacak yerin yok.' };
  o.looted = true;
  c.inventory.push(GOBLIN_DAGGER);
  return { ok: true, text: `Ölü bir goblinin elinden ${GOBLIN_DAGGER} aldın.` };
}

function place(ctx: ActionCtx, p: Spot) {
  movePlayerTo(ctx.k, p.x, p.y, ctx.zones as MergedMapZone[], ctx.economy);
}

function followTracks(ctx: ActionCtx): InstantResult {
  const { character: c, k } = ctx;
  const o = c.opening!;
  const again = o.stage === 'kacti';
  const chk = skillCheck(c, 'iz', 'sezgi', (again ? 11 : 10) - Math.min(4, o.tries ?? 0), ctx.minutes, { label: 'İz sürme', words: ['izi sürdün', 'izi kaybettin'] });
  const notes = chk.notes.length ? ` ${chk.notes.join(' ')}` : '';
  if (!chk.ok) {
    o.tries = (o.tries ?? 0) + 1;
    return { minutes: 20, diceLog: chk.log, text: `GÖREV (motor): İzler taşlık bir yerde karıştı; bir süre dolanıp başladığın yere döndün. İzler hâlâ orada, yanlış yönleri eledin; yeniden deneyebilirsin.${notes}` };
  }
  o.tries = 0;
  if (again) {
    place(ctx, o.shelter!);
    return { minutes: 35, diceLog: chk.log, text: `GÖREV (motor): ${findShelter(c, k, ctx.minutes)}${notes}` };
  }
  place(ctx, o.clearing!);
  setStage(o, 'gozcu', ctx.minutes);
  return {
    minutes: 10,
    diceLog: chk.log,
    text: `GÖREV (motor): ${clearingText(o, 'İzleri sürüp')}${notes}`,
  };
}

function goblins(n: number, hp: number, from = 1): Foe[] {
  return Array.from({ length: n }, (_, i) => ({ name: `goblin ${i + from}`, hp, maxHp: 7, ac: 12, atk: 3, dmg: [1, 6], state: 'ayakta' as const }));
}

function joinFight(ctx: ActionCtx, took: string): InstantResult {
  const { character: c, economy } = ctx;
  const o = c.opening!;
  setStage(o, 'dovus', ctx.minutes);
  // Elfle uzun süredir dövüşen goblinler yaralı ve yorgun; oyuncunun gelişiyle dikkati dağılan birini elf indirir
  const foes = goblins(4, 4);
  foes[3].hp = 0;
  foes[3].state = 'öldü';
  const e: Encounter = {
    kind: 'goblin',
    label: '4 goblin (yalnız bir elf kadını sıkıştırmışlar)',
    hostile: true,
    fighting: true,
    round: 0,
    foes,
    campId: nearestCamp(economy, ctx.k),
    fleeDc: 10,
    talkDc: 13,
    helper: { name: 'elf kadın', holds: 2 },
  };
  forceEncounter(e);
  // Bu tur yalnızca atılıştır; oyuncunun ilk vuruşu kendi seçimidir
  return {
    minutes: 1,
    text: `GÖREV (motor): ${took}Ağaçların arasından fırlayıp goblinlerin üstüne atıldın. Şaşkınlıkla sana döndüler; elf kadın o anı kaçırmadı ve ${foes[3].name} hedefini bıçağıyla devirdi. Kalanlardan ikisini o oyalıyor; ${foes[0].name} hedefi sana döndü. Dövüş sürüyor, henüz kimseye vurmadın. Bundan sonrasını yazma.`,
  };
}

function nearestCamp(economy: WorldEconomyState, k: Spot): number | undefined {
  return economy.goblinCamps.filter((g) => g.population >= 2 && kmTo(k, g) < 15).sort((a, b) => kmTo(k, a) - kmTo(k, b))[0]?.id;
}

/** Oyuncu dövüşten ayrıldı: savaş izlerinin başladığı (ya da sesi duyduğu) yere kadar geri çekilir */
function retreat(ctx: ActionCtx) {
  const o = ctx.character.opening!;
  setStage(o, 'kacti', ctx.minutes);
  o.near = true;
  o.tries = 0;
  place(ctx, o.voice && kmTo(o.voice, o.clearing) < 0.6 ? o.voice : o.field!);
}

/** Görevin dövüşü bitti (actions.ts finishCombatOut) */
export function openingCombatEnd(ctx: ActionCtx, e: Encounter): string | null {
  const o = ctx.character.opening;
  if (!o || o.stage !== 'dovus' || !e.helper) return null;
  const her = elf();
  her.hp = Math.min(her.hp, Math.ceil(her.maxHp / 3));
  if (e.playerFled) {
    bondWith(o, 'yarim', ctx.minutes);
    retreat(ctx);
    return 'GÖREV: Elf kadını dövüşün ortasında bırakıp kaçtın. Arkandan çelik sesleri geldi, sonra orman sustu; ona ne olduğunu bilmiyorsun.';
  }
  o.revengeAt = ctx.minutes + (3 + rollDie(3)) * DAY;
  if (e.playerDown) {
    bondWith(o, 'dustu', ctx.minutes);
    return arrive(ctx, 'Gözlerini elfin gizli sığınağında açtın; seni buraya o taşımış, yaralarını sarmış.');
  }
  bondWith(o, 'kurtardi', ctx.minutes);
  setStage(o, 'sonra', ctx.minutes);
  setBeat(o, 0);
  her.roadSpot = { x: ctx.k.x, y: ctx.k.y, until: ctx.minutes + FOREVER };
  partyChanged();
  return 'GÖREV: Goblinler gitti. Elf kadın yaşıyor ama ayakta zor duruyor; bıçağını indirmedi, gözü sende.';
}

function walkHome(ctx: ActionCtx): InstantResult {
  const o = ctx.character.opening!;
  // Yol iki parça: yarısında elf soluklanmak için durur, konuşacak zaman olur
  if (o.step === 3) {
    const { k } = ctx;
    place(ctx, { x: (k.x + o.shelter!.x) / 2, y: (k.y + o.shelter!.y) / 2 });
    elf().roadSpot = { x: k.x, y: k.y, until: ctx.minutes + FOREVER };
    setBeat(o, 4);
    return { minutes: 20, text: 'GÖREV (motor): Kuzeybatıya, sık ağaçların arasına doğru ağır ağır yürüdünüz. Yolun yarısında elf kadın durdu; yarası onu yoruyor. Sığınağa henüz varmadınız.' };
  }
  if (o.step != null) return { minutes: 20, text: `GÖREV (motor): Yolun kalanını birlikte yürüdünüz. ${arrive(ctx, 'Sarmaşıkların ardında, devrilmiş dev bir ağacın altındaki gizli sığınağına vardınız.')}` };
  return { minutes: 40, text: `GÖREV (motor): Elf kadına destek olup ağır ağır yürüdünüz. ${arrive(ctx, 'Sarmaşıkların ardında, devrilmiş dev bir ağacın altındaki gizli sığınağına vardınız.')}` };
}

/** Birlikte sığınağa varış; ad, su, yemek ve ders sırayla, konuşurken gelir */
function arrive(ctx: ActionCtx, how: string): string {
  const { character: c } = ctx;
  const o = c.opening!;
  place(ctx, o.shelter!);
  setStage(o, 'siginak', ctx.minutes);
  settle(o, ctx.minutes);
  setBeat(o, 10);
  elf().lastTalkAt = ctx.minutes;
  c.hp = Math.min(c.maxHp, c.hp + 2);
  partyChanged();
  return `${how} (Sığınağın yerini artık biliyorsun.)`;
}

// ---------------------------------------------------------------------------
// Saat başı

export function stepOpening(w: { k: PlayerKnowledge; economy: WorldEconomyState; character: PlayerCharacter; minutes: number; busy: boolean }, hours: number): { notes: string[]; encounter?: Encounter } {
  const o = w.character.opening;
  const notes: string[] = [];
  if (!o || o.stage === 'bekliyor' || o.stage === 'alan') return { notes };
  const c = elf();
  if (c.status === 'partide') o.step = undefined;
  const since = w.minutes - (o.stageAt ?? w.minutes);
  if (o.stage === 'gozcu' && since >= HOUR) {
    // Oyuncu ne yardım etti ne gitti: elf kendi başına kurtulup çekilir
    bondWith(o, 'habersiz', w.minutes);
    setStage(o, 'kacti', w.minutes);
    o.near = true;
    notes.push('Sen beklerken elf kadın son bir hamleyle goblinlerin arasından sıyrıldı ve ormanda gözden kayboldu; goblinler de dağıldı. Geride onun izleri kaldı.');
  } else if (o.stage === 'sonra' && since >= 3 * HOUR) {
    notes.push(partWays(w.character, w.k, w.minutes));
  }
  // Konuşmadan uyuyan ya da dinlenen oyuncuyu aç bırakmaz
  if (o.stage === 'siginak' && o.step != null && o.step >= 10 && o.step < 14 && !o.gave?.et && since >= 4 * HOUR && atShelter(w.character, w.k) && elfHere(w.k)) {
    share(w.character, 'su');
    share(w.character, 'et');
    notes.push(`${cap(called(w.k))} bir şey demeden yanına su tulumunu ve bir parça kuru et bırakmış; yedin, içtin.`);
  }
  if (o.stage === 'siginak') {
    if (c.status !== 'partide' && c.status !== 'oldu') {
      c.hp = Math.min(c.maxHp, c.hp + 0.5 * hours);
      // Evinden uzaklaştıysa (gücendi, partiden ayrıldı, yol gösterdi) sonunda hep sığınağına döner
      const away = !c.roadSpot || kmTo(c.roadSpot, o.shelter) > 0.1;
      const busy = c.escortUntil != null && c.escortUntil > w.minutes;
      if (away && !busy && (kmTo(w.k, o.shelter) > 1.5 || w.minutes - Math.max(c.lastTalkAt, c.leftAt ?? -Infinity) > 6 * HOUR)) settle(o, w.minutes);
      if (!o.offered && c.trust >= JOIN_TRUST && shelterTeacher(w.k, w.character)) {
        o.offered = true;
        notes.push('Lyra bir süredir yola bakıyor; tek başına yaşamaktan yorulduğunu, sorarsan seninle gelmeyi düşünebileceğini belli ediyor.');
      }
    }
  }
  // Dövüşten kaçan iki goblin bir arkadaşlarıyla geri gelir
  if (o.revengeAt != null && w.minutes >= o.revengeAt && !w.busy && !w.k.currentSettlement && !w.character.captive && !escortSid(w.economy)) {
    o.revengeAt = undefined;
    return {
      notes,
      encounter: {
        kind: 'goblin',
        label: '3 goblin (ikisi elfi sıkıştırırken elinizden kaçanlar; seni tanıdılar, öç almaya gelmişler)',
        hostile: true,
        fighting: false,
        round: 0,
        foes: goblins(3, 7),
        campId: nearestCamp(w.economy, w.k),
        fleeDc: 12,
        talkDc: 16,
      },
    };
  }
  return { notes };
}

/** Oyuncunun yol sorabileceği görev yerleri ("yolculuk") */
export function openingPlaces(c: PlayerCharacter, k: PlayerKnowledge): { label: string; x: number; y: number }[] {
  const o = c.opening;
  if (!o?.field) return [];
  if (o.stage === 'siginak') return [k.met.has(OPENING_ID) ? "Lyra'nın sığınağı" : 'elfin sığınağı', 'sığınak', 'sığınağı'].map((label) => ({ label, ...o.shelter! }));
  if (o.stage === 'alan' || o.stage === 'kacti') {
    const out = ['savaş alanı', 'ölü goblinlerin olduğu yer'].map((label) => ({ label, ...o.field! }));
    return o.stage === 'alan' && o.voice ? [...out, { label: VOICE_PLACE, ...o.clearing! }] : out;
  }
  return [];
}

// ---------------------------------------------------------------------------
// Anlatıcı özeti

export function describeOpening(c: PlayerCharacter, k: PlayerKnowledge): string[] {
  const o = c.opening;
  if (!o || o.stage === 'bekliyor' || k.currentSettlement) return [];
  const near = nearTracks(o, k);
  if (o.stage === 'alan') {
    const voice = hearsVoice(o, k)
      ? [`SAHNE (motor): ${cap(voiceDir(o, k))} yönünden bir kadının bağırışı ve metal sesi geliyor. Oyuncu kim olduğunu bilmiyor; adını, ırkını, orada ne olduğunu yazma. Oyuncuyu oraya sen götürme.`]
      : [];
    return near
      ? [...voice, `SAHNE (motor): Üç ölü goblin${o.looted ? '' : ', yanlarında silahları'}; derine giden taze izler. Kimin dövüştüğünü oyuncu bilmiyor, sen de söyleme; izlerin sonunda ne olduğunu yazma. İzleri sürmek: "ara", hedef "iz".`]
      : voice;
  }
  if (o.stage === 'gozcu') {
    return ['SAHNE (motor): Oyuncu ağaçların ardında, görünmüyor. Açıklıkta dört goblin bitkin, yaralı bir elf kadını kayaya sıkıştırmış; kadın pes etmek üzere. Adını oyuncu bilmiyor. Oyuncu karar verene kadar dövüşün sonucunu yazma, kimseyi öldürme. Yardım: "saldir"; gitmek: "kac".'];
  }
  if (o.stage === 'dovus') return ['SAHNE (motor): Yaralı elf kadın da dövüşüyor, goblinlerden ikisini oyalıyor. Adını oyuncu bilmiyor. Kimin öldüğünü yalnızca motor söyler.'];
  if (o.stage === 'sonra') return [`SAHNE (motor): Oyuncu ${called(k)} için dövüştü. Elf yaralı ve yorgun; bu yabancıya güvenip güvenmeyeceğini bilmiyor. Ne söyleyeceği KARARLAR'da; ötesine geçme. Bir yere gidilirse motor götürür, sen götürme.`];
  if (o.stage === 'kacti') return near ? ['SAHNE (motor): Dövüş bitmiş, elf kadın burada değil. Ona ne olduğunu oyuncu bilmiyor; söyleme. Uzaklaşan birinin izleri var ("ara", hedef "iz").'] : [];
  if (!atShelter(c, k)) return [];
  const her = elfHere(k) && !openingLeads(c, OPENING_ID);
  return [
    `SAHNE (motor): Burası elfin gizli sığınağı: devrilmiş dev bir ağacın altı, sarmaşıkla örtülü; içeride yosundan bir yatak, küçük bir ocak, asılı otlar. Güvenli.${
      !her
        ? ''
        : o.bond === 'kurtardi' || o.bond === 'dustu'
          ? ' Lyra oyuncuya hayatını borçlu; minnetini sözle değil işle gösterir, ona ormanda yaşamayı öğretiyor. Yakınlık ancak zamanla gelir.'
          : o.bond === 'gordu' || o.bond === 'yarim'
            ? ' Elf oyuncunun onu goblinlerin arasında bırakıp gittiğini biliyor; soğuk ama düşman değil. Güveni ancak zamanla kazanılır.'
            : ' Elf oyuncuyu yeni tanıyor; temkinli.'
    }`,
  ];
}
