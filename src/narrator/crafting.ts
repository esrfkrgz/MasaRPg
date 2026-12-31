import { getGameCalendar } from '../gameTime';
import { sfxLater } from './sfx';
import { addRumor } from '../rumorNetwork';
import { strangerStatus } from '../strangers';
import { actorLabel, shiftReputation } from './playerWorld';
import { isStealth } from './trails';
import { settlementCenter } from './travel';
import { KM_PER_PX } from '../mapGrid';
import type { ActionCtx, InstantResult } from './actions';
import { canCarry, carryLimit, type PlayerCharacter } from './character';
import { rollDie } from './dice';
import { baseItemName, foldText, itemByName } from './items';
import { members } from './party';
import { getPlace } from './town';
import { directionLabel } from './worldBrief';
import {
  addBuff,
  addSkillXp,
  getFaction,
  shiftFaction,
  countDeed,
  fold,
  hasPerk,
  prog,
  progressChanged,
  skillCheck,
  skillLevel,
  SKILLS,
  type SkillId,
} from './skills';
import { soundEngine } from '../soundEngine';

/**
 * Zanaat: tarifler, mevsimlik malzemeler, adlı (usta işi) eşyalar ve yemeklerin geçici etkileri.
 * Avlanmak da burada: av yaban hayatından gerçekten eksilir (sürü küçülür, et fiyatı etkilenir).
 */

const HOUR = 60;

export interface RecipeDef {
  id: string;
  label: string;
  skill: SkillId;
  min: number;
  /** Envanterden harcanan malzemeler (eşya adı → adet) */
  needs: Record<string, number>;
  /** Nerede yapılır */
  where: 'ates' | 'yerlesim' | 'tabakhane' | 'her yer';
  output: string;
  count?: number;
  dc: number;
  minutes: number;
  /** Yenince/içince geçici etki */
  buff?: { label: string; skill?: SkillId | 'hepsi'; ability?: import('./character').AbilityId; value: number; hours: number };
  /** Adlı eşya olabilir mi (silah, zırh) */
  nameable?: boolean;
}

export const RECIPES: RecipeDef[] = [
  { id: 'kozlenmis_et', label: 'Közlenmiş et', skill: 'asci', min: 0, needs: { 'taze av eti': 1 }, where: 'ates', output: 'közlenmiş et', dc: 8, minutes: 40 },
  { id: 'ada_cayi', label: 'Ada çayı', skill: 'asci', min: 0, needs: { 'bir demet şifalı ot': 1 }, where: 'ates', output: 'bir matara ada çayı', count: 2, dc: 8, minutes: 20, buff: { label: 'ada çayıyla açılmış zihin', ability: 'sezgi', value: 1, hours: 4 } },
  { id: 'av_yahnisi', label: 'Av yahnisi', skill: 'asci', min: 2, needs: { 'taze av eti': 1, 'birkaç yenebilir yabani kök': 1 }, where: 'ates', output: 'bir kap av yahnisi', count: 2, dc: 11, minutes: 60, buff: { label: 'av yahnisinin verdiği güç', ability: 'dayaniklilik', value: 1, hours: 8 } },
  { id: 'yol_coregi', label: 'Ballı yol çöreği', skill: 'asci', min: 2, needs: { 'yaban balı': 1, 'bir somun ekmek': 1 }, where: 'ates', output: 'ballı yol çöreği', count: 3, dc: 11, minutes: 45, buff: { label: 'ballı çöreğin tatlı gücü', skill: 'hepsi', value: 1, hours: 3 } },
  { id: 'sifali_merhem', label: 'Şifalı merhem', skill: 'simya', min: 2, needs: { 'bir demet şifalı ot': 2 }, where: 'ates', output: 'bir kavanoz şifalı merhem', dc: 12, minutes: 90 },
  { id: 'sargi', label: 'Temiz sargı', skill: 'sifa', min: 1, needs: { 'bir demet şifalı ot': 1 }, where: 'her yer', output: 'temiz sargı bezi', count: 2, dc: 10, minutes: 30 },
  { id: 'cesaret_iksiri', label: 'Cesaret iksiri', skill: 'simya', min: 4, needs: { 'kar çiçeği': 1, 'yaban balı': 1 }, where: 'ates', output: 'bir şişe cesaret iksiri', dc: 15, minutes: 120, buff: { label: 'cesaret iksirinin ateşi', skill: 'hepsi', value: 2, hours: 1 } },
  { id: 'tabaklama', label: 'Post tabaklamak', skill: 'deri', min: 1, needs: { 'bir hayvan postu': 1 }, where: 'tabakhane', output: 'tabaklanmış deri', dc: 10, minutes: 180 },
  { id: 'deri_yelek', label: 'Kalın deri yelek', skill: 'deri', min: 3, needs: { 'tabaklanmış deri': 2 }, where: 'yerlesim', output: 'kalın deri bir yelek', dc: 13, minutes: 360, nameable: true },
  { id: 'tuzak_kur', label: 'Av tuzağı', skill: 'tuzak', min: 1, needs: { 'kenevir ip': 1, 'sağlam bir değnek': 1 }, where: 'her yer', output: 'bir av tuzağı', dc: 10, minutes: 40 },
  { id: 'bicak_dov', label: 'Av bıçağı dövmek', skill: 'demirci', min: 2, needs: { 'bir parça demir': 1 }, where: 'yerlesim', output: 'bir av bıçağı', dc: 12, minutes: 240, nameable: true },
  { id: 'mizrak_dov', label: 'Mızrak ucu dövmek', skill: 'demirci', min: 3, needs: { 'bir parça demir': 1, 'sağlam bir değnek': 1 }, where: 'yerlesim', output: 'bir mızrak', dc: 13, minutes: 300, nameable: true },
  { id: 'kilic_dov', label: 'Kısa kılıç dövmek', skill: 'demirci', min: 5, needs: { 'bir parça demir': 3 }, where: 'yerlesim', output: 'bir kısa kılıç', dc: 16, minutes: 600, nameable: true },
];

/** Yiyecek ya da içecekten gelen etki (pişmiş yemekler) */
export function foodBuff(itemName: string): RecipeDef['buff'] | undefined {
  return RECIPES.find((r) => r.output === baseItemName(itemName))?.buff;
}

/** Yemek yenince etkisini uygula (ziyafet yeteneğiyle iki kat sürer) */
export function applyFoodBuff(c: PlayerCharacter, itemName: string, now: number): string | null {
  const b = foodBuff(itemName);
  if (!b) return null;
  const hours = b.hours * (hasPerk(c, 'ziyafet') ? 2 : 1);
  addBuff(c, { id: `yemek:${b.label}`, label: b.label, until: now + hours * HOUR, skill: b.skill, ability: b.ability, value: b.value });
  return `ETKİ: ${b.label} (${hours} saat).`;
}

function findRecipe(c: PlayerCharacter, want: string): RecipeDef | undefined {
  const f = fold(want);
  return (
    RECIPES.find((r) => r.id === want || fold(r.label) === f) ??
    RECIPES.find((r) => f.includes(fold(r.label)) || fold(r.label).includes(f) || f.includes(fold(r.output).replace(/^bir (kap |kavanoz |sise |matara )?/, ''))) ??
    RECIPES.find((r) => prog(c).recipes.includes(r.id) && f.split(' ').some((w) => w.length > 3 && fold(r.output).includes(w)))
  );
}

function hasFire(ctx: ActionCtx): boolean {
  if (ctx.k.currentSettlement) return true;
  return ctx.character.inventory.some((i) => /çakmak takımı/.test(i));
}

/** Becerin tarifin ustasıysa ve henüz bilmiyorsan tarifi kendin keşfedersin */
function selfDiscover(c: PlayerCharacter): string[] {
  const p = prog(c);
  const out: string[] = [];
  for (const r of RECIPES) {
    if (!p.recipes.includes(r.id) && skillLevel(c, r.skill) >= r.min + 2) {
      p.recipes.push(r.id);
      out.push(`TARİF: ${SKILLS[r.skill].label} becerin sayesinde "${r.label}" yapmayı kendin çözdün.`);
    }
  }
  if (out.length) progressChanged();
  return out;
}

const ADJ = ['Kurt Dişi', 'Sessiz', 'Kara', 'Gümüş Çizgili', 'Yaban', 'Sadık', 'Ay Işığı'];

export function resolveCraft(ctx: ActionCtx, want: string): InstantResult {
  const c = ctx.character;
  const p = prog(c);
  const disc = selfDiscover(c);
  const r = findRecipe(c, want);
  const known = RECIPES.filter((x) => p.recipes.includes(x.id));
  if (!r) return { minutes: 0, text: `ÜRETİM (motor): "${want}" diye bir tarif bilmiyorsun. Bildiklerin: ${known.map((x) => x.label).join(', ') || 'hiç'}.` };
  if (!p.recipes.includes(r.id)) {
    return { minutes: 0, text: `ÜRETİM (motor): ${r.label} yapmayı bilmiyorsun. Bir ustadan ya da kitaptan öğrenebilirsin (${SKILLS[r.skill].label}).` };
  }
  if (r.where === 'ates' && !hasFire(ctx)) return { minutes: 0, text: 'ÜRETİM (motor): Ateş yakacak bir şeyin yok (çakmak takımı gerekir ya da bir yerleşimde olmalısın).' };
  if (r.where === 'yerlesim' && !ctx.k.currentSettlement) return { minutes: 0, text: `ÜRETİM (motor): ${r.label} için bir yerleşimdeki ocak ve aletler gerekir.` };
  if (r.where === 'tabakhane' && !(ctx.k.currentSettlement && getPlace(ctx.k) === 'tannery') && skillLevel(c, 'deri') < 3) {
    return { minutes: 0, text: 'ÜRETİM (motor): Post tabaklamak için tabakhanenin havuzları gerekir (ya da dericilikte daha usta olmalısın).' };
  }
  const missing: string[] = [];
  for (const [name, n] of Object.entries(r.needs)) {
    const have = c.inventory.filter((i) => baseItemName(i) === name).length;
    if (have < n) missing.push(`${n > 1 ? `${n} × ` : ''}${name}`);
  }
  if (missing.length) return { minutes: 0, text: `ÜRETİM (motor): ${r.label} için eksiklerin: ${missing.join(', ')}.` };
  // Malzemeyi harca
  for (const [name, n] of Object.entries(r.needs)) {
    for (let i = 0; i < n; i++) c.inventory.splice(c.inventory.findIndex((x) => baseItemName(x) === name), 1);
  }
  const chk = skillCheck(c, r.skill, SKILLS[r.skill].ability, r.dc + Math.max(0, r.min - skillLevel(c, r.skill)) * 2, ctx.minutes, {
    label: r.label,
    words: ['oldu', 'olmadı'],
  });
  soundEngine.playSfx(
    r.skill === 'demirci'
      ? 'blacksmith_forge'
      : r.skill === 'deri' || r.skill === 'tuzak'
        ? 'craft_leather'
        : r.skill === 'sifa'
          ? 'heal'
          : 'craft_cook'
  );
  const notes = [...disc, ...chk.notes];
  if (!chk.ok) {
    return { minutes: r.minutes, diceLog: chk.log, text: `ÜRETİM (motor): ${r.label} denedin ama olmadı; malzemeler heba oldu. ${notes.join(' ')}`.trim() };
  }
  const n = r.count ?? 1;
  let name = r.output;
  const lv = skillLevel(c, r.skill);
  if (r.nameable && (chk.natural === 'kritik' || (hasPerk(c, 'usta_isi') && lv >= 5))) {
    const first = c.name.split(' ')[0];
    name = `${r.output} «${first}'in ${ADJ[rollDie(ADJ.length) - 1]}»`;
  }
  const made: string[] = [];
  const left: string[] = [];
  for (let i = 0; i < n; i++) {
    // Zırh hemen giyilir
    const def = itemByName(name);
    if (def?.ac && (!c.armor || (itemByName(c.armor)?.ac ?? 0) <= def.ac)) {
      c.armor = name;
      made.push(`${name} (üstüne giydin)`);
      continue;
    }
    if (canCarry(c)) {
      c.inventory.push(name);
      made.push(name);
    } else left.push(name);
  }
  if (name !== r.output) notes.push(`USTA İŞİ: Bu, adı anılacak bir eşya oldu: ${name}.`);
  return {
    minutes: r.minutes,
    diceLog: chk.log,
    text: `ÜRETİM (motor): ${r.label} yaptın: ${made.join(', ')}.${left.length ? ` Taşıyamadığın için yere bıraktın: ${left.join(', ')} (en çok ${carryLimit(c)} eşya).` : ''} ${notes.join(' ')}`.trim(),
  };
}

// ---------------------------------------------------------------------------
// Avlanmak

export function resolveHunt(ctx: ActionCtx): InstantResult {
  const { k, economy, character: c } = ctx;
  if (k.currentSettlement) return { minutes: 0, text: 'AV (motor): Yerleşimin içinde avlanılmaz; araziye çıkmalısın.' };
  const trackLv = skillLevel(c, 'iz');
  const range = (2 + trackLv * 0.5) / KM_PER_PX;
  const prey = economy.wildlifeGroups
    .filter((g) => g.category !== 'predator' && g.count > 0)
    .map((g) => ({ g, d: Math.hypot(g.x - k.x, g.y - k.y) }))
    .filter((x) => x.d <= range)
    .sort((a, b) => a.d - b.d)[0];
  if (!prey) return smallGame(ctx);
  const g = prey.g;
  const bow = c.inventory.find((i) => itemByName(i)?.ranged);
  const spear = c.inventory.find((i) => /mızrak/.test(i));
  const trap = c.inventory.findIndex((i) => /av tuzağı/.test(i));
  const useTrap = trap >= 0 && skillLevel(c, 'tuzak') >= 1;
  const skill: SkillId = useTrap ? 'tuzak' : bow ? 'yay' : 'avcilik';
  const pets = c.prog?.pet ? 1 : 0;
  const dc = 13 + (getGameCalendar(ctx.minutes).season === 'winter' ? 2 : 0) + (useTrap || bow ? 0 : spear ? 1 : 3);
  const chk = skillCheck(c, skill, useTrap ? 'zeka' : 'ceviklik', dc, ctx.minutes, {
    label: `Av (${g.name})`,
    extra: (bow ? 2 : spear ? 1 : 0) + pets + Math.floor(skillLevel(c, 'avcilik') / 3),
    words: ['vurdun', 'kaçırdın'],
    crisis: 'keskin_goz',
  });
  const notes = [...chk.notes];
  soundEngine.playSfx(bow ? 'bow_shot' : spear ? 'sword_swing' : 'search_rustle', 0.9);
  if (chk.ok && bow) sfxLater(() => soundEngine.playSfx('arrow_hit', 0.8), 160);
  // Avcılık hep biraz öğrenir (yaklaşmak, yüzmek)
  if (skill !== 'avcilik') notes.push(...addSkillXp(c, 'avcilik', chk.ok ? 0.8 : 0.4, ctx.minutes));
  const mins = 120 + Math.round(prey.d * KM_PER_PX * 20);
  if (!chk.ok) {
    return { minutes: mins, diceLog: chk.log, text: `AV (motor): ${g.name} izini ${directionLabel(g.x - k.x, g.y - k.y)} yönünde buldun ama yaklaşırken ürktüler; eli boş döndün. ${notes.join(' ')}`.trim() };
  }
  if (useTrap) c.inventory.splice(trap, 1);
  g.count = Math.max(0, g.count - 1);
  const got = ['taze av eti', 'taze av eti', 'bir hayvan postu'];
  const taken: string[] = [];
  for (const x of got) if (canCarry(c)) {
    c.inventory.push(x);
    taken.push(x);
  }
  countDeed(c, 'av');
  const poach = poachingConsequence(ctx, g.name);
  if (poach) notes.push(poach);
  // Partide hayvan postu yüzmeyi bilen biri varsa et fazladan
  const helper = members().find((m) => /av|iz/.test(m.role));
  return {
    minutes: mins,
    diceLog: chk.log,
    text: `AV (motor): ${g.name} sürüsünden birini ${useTrap ? 'kurduğun tuzakla' : bow ? 'okla' : spear ? 'mızrakla' : 'gizlice yaklaşıp'} avladın${helper ? ` (${helper.name} yüzmene yardım etti)` : ''}. ${taken.length ? `Aldıkların: ${taken.join(', ')}.` : 'Taşıyacak yerin olmadığı için eti bıraktın.'} Sürüde ${g.count} hayvan kaldı. ${notes.join(' ')}`.trim(),
  };
}

/** Yakında sürü yoksa küçük av (tavşan, keklik): az et, sürüye dokunmaz */
function smallGame(ctx: ActionCtx): InstantResult {
  const c = ctx.character;
  const winter = getGameCalendar(ctx.minutes).season === 'winter';
  const chk = skillCheck(c, 'avcilik', 'ceviklik', winter ? 15 : 13, ctx.minutes, {
    label: 'Küçük av',
    extra: (c.prog?.pet ? 1 : 0) + (c.inventory.some((i) => itemByName(i)?.ranged) ? 1 : 0),
    words: ['yakaladın', 'kaçırdın'],
  });
  soundEngine.playSfx(c.inventory.some((i) => itemByName(i)?.ranged) ? 'bow_shot' : 'search_rustle', 0.75);
  if (!chk.ok) {
    return { minutes: 120, diceLog: chk.log, text: `AV (motor): Yakında büyük av sürüsü yok; iki saat tavşan ve keklik kovaladın ama hiçbirini yakalayamadın. ${chk.notes.join(' ')}`.trim() };
  }
  const got = canCarry(c) ? 'taze av eti' : null;
  if (got) c.inventory.push(got);
  return {
    minutes: 120,
    diceLog: chk.log,
    text: `AV (motor): Yakında büyük av sürüsü yok; iki saatte ${winter ? 'bir kar tavşanı' : rollDie(2) === 1 ? 'bir tavşan' : 'iki keklik'} yakaladın. ${got ? 'Aldığın: taze av eti.' : 'Taşıyacak yerin olmadığı için bıraktın.'} ${chk.notes.join(' ')}`.trim(),
  };
}

/** Mevsimlik toplayıcılık: arama sonucuna eklenir (otlar becerisi) */
export function seasonalForage(c: PlayerCharacter, terrain: string | undefined, forestCover: number, minutes: number): string | null {
  const season = getGameCalendar(minutes).season;
  const lv = skillLevel(c, 'otlar');
  if (lv < 1) return null;
  const roll = rollDie(6) + Math.floor(lv / 2);
  if (season === 'winter' && (terrain === 'mountain' || terrain === 'alpine') && lv >= 2 && roll >= 5) return 'kar çiçeği';
  if (season !== 'winter' && forestCover >= 40 && roll >= 4) return season === 'summer' && roll >= 6 ? 'yaban balı' : 'bir demet şifalı ot';
  return null;
}

/** "ye" ile yenen ham et: az doyurur, bazen mide bozar */
export function rawMeatNote(name: string): string | null {
  return foldText(name).includes('taze av eti') ? 'Çiğ et midene ağır geldi; pişirmek ("uret" közlenmiş et) çok daha iyi olurdu.' : null;
}

// ---------------------------------------------------------------------------
// Kaçak av: Yeşilkoru'nun korusunda elflerin izni olmadan avlanmak

/** Koru sınırı: Yeşilkoru merkezine bu kadar km yakın av, elflerin korusunda sayılır */
const GROVE_KM = 14;

function poachingConsequence(ctx: ActionCtx, prey: string): string | null {
  const { k, economy, character: c } = ctx;
  const center = settlementCenter('yesilkoru');
  if (!center) return null;
  const km = Math.hypot(center.x - k.x, center.y - k.y) * KM_PER_PX;
  if (km > GROVE_KM) return null;
  // İzin: elflerin gözünde iyi biri (elfler ≥ 30) ya da elflerin tam kabul ettiği biri korudan yiyecek kadar avlanabilir
  if (getFaction(c, 'elfler') >= 30 || strangerStatus(economy, 'yesilkoru') === 'kabul' && getFaction(c, 'elfler') >= 10) return null;
  // Korucuların görme ihtimali: koruya yakınlık, gizli mod ve gizlilik becerisi
  const seenChance = Math.max(0.1, 0.55 - (km / GROVE_KM) * 0.25 - (isStealth(c) ? 0.15 : 0) - skillLevel(c, 'gizlilik') * 0.03);
  const seen = rollDie(1000) <= seenChance * 1000;
  shiftFaction(c, 'elfler', seen ? -6 : -1);
  if (!seen) return 'KORU: Elflerin korusunda izinsiz avlandın; kimse görmedi, ama korucular yarın kesilmiş izleri bulabilir.';
  const rn = shiftReputation(economy, 'yesilkoru', -4);
  addRumor(economy, {
    topic: 'stranger_bad',
    origin: 'yesilkoru',
    at: ctx.minutes,
    subjectId: `oyuncu:kacak_av:${Math.floor(ctx.minutes / (24 * 60))}`,
    place: 'Yeşilkoru korusu',
    actor: actorLabel(c, economy, 'yesilkoru'),
    what: `korudan izinsiz ${prey.toLocaleLowerCase('tr')} avlamış`,
    lifeDays: 15,
    rep: -4,
  });
  return `KORU: Bir elf korucusu ağaçların arasından izinsiz avlandığını gördü ve sessizce uzaklaştı. Yeşilkoru'da bunu duyacaklar: kaçak avcıya iyi gözle bakmazlar.${rn ? ` ${rn}` : ''}`;
}
