import type { GoblinCampState, WildlifeGroupState, WorldEconomyState } from '../economySimulation';
import { sfxLater } from './sfx';
import { abilityMod, formatMod, type PlayerCharacter } from './character';
import { rollDie } from './dice';
import { isNamedItem, itemByName } from './items';
import { combatAllies, companionDied, fearFor, members, type Companion } from './party';
import { addSkillXp, hasPerk, innateActive, isFeared, raceTraits, skillCheck, skillLevel, skillBonus, type SkillId } from './skills';
import { soundEngine } from '../soundEngine';

/**
 * Karşılaşmalar ve basit dövüş. Karşılaşmalar yalnızca simülasyonda gerçekten var olan
 * şeylerden doğar (goblin kampları, hayvan sürüleri, devriyeler). Zarların hepsini motor atar;
 * anlatıcı yalnızca ne olduğunu anlatır. Ölen goblinler kamptan, ölen hayvanlar sürüden düşer.
 */

export interface Foe {
  name: string;
  hp: number;
  maxHp: number;
  ac: number;
  atk: number;
  dmg: [number, number];
  state: 'ayakta' | 'öldü' | 'kaçtı';
}

export interface Encounter {
  kind: 'goblin' | 'beast' | 'patrol' | 'kisi';
  label: string;
  hostile: boolean;
  /** Dövüş başladı mı (saklanma ancak başlamadan işe yarar) */
  fighting: boolean;
  round: number;
  foes: Foe[];
  campId?: number;
  groupId?: string;
  /** Kaçma zorluğu */
  fleeDc: number;
  /** Konuşarak yatıştırma zorluğu (null: konuşulamaz) */
  talkDc: number | null;
  /** Oyuncunun bir kampa kendi başlattığı baskın */
  raid?: boolean;
  /** Oyuncu yere serildi mi; bir yoldaş mı kurtardı */
  playerDown?: boolean;
  rescuedBy?: string;
  /** Meydan okuma: kalan tur (düşmanlar yalnızca oyuncuya saldırır) */
  taunt?: number;
  /** Bu dövüşte kullanılan ortak hamleler */
  combosUsed?: string[];
  /** Ödül avcıları / muhafızlar (kelle) */
  bounty?: string;
  /** Devriyenin bağlı olduğu yerleşim kimliği */
  patrolSid?: string;
  /** Devriyenin o anki şüphe / görev bağlamı (anlatıcıya gider) */
  patrolContext?: string;
  /** Barışçıl karşılaşmada devriyenin kaç kez uyarı verdiği */
  warnings?: number;
  /** Karşılaşma anlatıldı: durdurma ve sorgu emri bir daha gitmez */
  told?: boolean;
  /** Silah çekip yaptıkları uyarı anlatıldı */
  warned?: boolean;
  /** Teslim oldu; ceza için kaç kez karşı soru sordu (arrest.ts) */
  surrendered?: number;
  /** Silah çekiliyken uyarıya kaç tur aldırmadı */
  stalled?: number;
  /** Serüvenin dövüşü (questEngine sonucu işler) */
  sagaId?: number;
  /** Partide olmayan ama yanında dövüşen biri: kaç düşmanı oyaladığı; oyuncu düşerse onu o taşır */
  helper?: { name: string; holds: number };
  /** Oyuncu dövüşten kaçarak kurtuldu */
  playerFled?: boolean;
  /** Kendi kararıyla yolunu kesen kişi (npcMind) */
  mindId?: string;
  /** Soygun ya da haraç talebi: oyuncu "ver" ile boyun eğebilir */
  demand?: { by: string; mindId: string; money: number; food: boolean; text: string; parley?: import('./parley').Parley };
}

type BeastKind = WildlifeGroupState['kind'];

const BEAST: Record<BeastKind, { name: string; hp: number; ac: number; atk: number; dmg: [number, number]; flee: number } | null> = {
  wolf_pack: { name: 'kurt', hp: 11, ac: 13, atk: 4, dmg: [1, 6], flee: 15 },
  bear: { name: 'ayı', hp: 30, ac: 11, atk: 5, dmg: [2, 6], flee: 12 },
  lynx: { name: 'vaşak', hp: 6, ac: 13, atk: 4, dmg: [1, 4], flee: 14 },
  boar_sounder: { name: 'yaban domuzu', hp: 11, ac: 11, atk: 3, dmg: [1, 6], flee: 12 },
  deer_herd: null,
};

function rollDice([n, sides]: [number, number]): number {
  let t = 0;
  for (let i = 0; i < n; i++) t += rollDie(sides);
  return t;
}

export function goblinEncounter(camp: GoblinCampState): Encounter {
  const count = Math.max(2, Math.min(5, Math.round(camp.population * 0.15)));
  const foes: Foe[] = [];
  for (let i = 0; i < count; i++) foes.push({ name: `goblin ${i + 1}`, hp: 7, maxHp: 7, ac: 13, atk: 4, dmg: [1, 6], state: 'ayakta' });
  return {
    kind: 'goblin',
    label: `${count} goblin (${camp.name} kampından bir av ya da yağma grubu)`,
    hostile: true,
    fighting: false,
    round: 0,
    foes,
    campId: camp.id,
    fleeDc: 12,
    talkDc: 16,
  };
}

export function beastEncounter(g: WildlifeGroupState): Encounter | null {
  const t = BEAST[g.kind];
  if (!t) return null;
  const count = g.kind === 'bear' ? 1 : Math.max(1, Math.min(3, g.count));
  const foes: Foe[] = [];
  for (let i = 0; i < count; i++) foes.push({ name: count > 1 ? `${t.name} ${i + 1}` : t.name, hp: t.hp, maxHp: t.hp, ac: t.ac, atk: t.atk, dmg: t.dmg, state: 'ayakta' });
  return {
    kind: 'beast',
    label: `${count > 1 ? `${count} ${t.name}` : `bir ${t.name}`} (${g.name}), saldırmaya hazır`,
    hostile: true,
    fighting: false,
    round: 0,
    foes,
    groupId: g.id,
    fleeDc: t.flee,
    talkDc: null,
  };
}

/**
 * Devriyelerin kimliği: hangi yerleşime bağlı, hangi halktan, nasıl göründükleri.
 * Anlatıcı ve sahne görseli bunu kullanır (ör. elf korucularını metal zırhlı şövalye gibi anlatmasın).
 */
export interface PatrolProfile {
  sid: string;
  race: 'insan' | 'elf' | 'hayvan-soylu';
  look: string;
  mandate: string;
  foeTitle: string;
  /** Nasıl konuşurlar (anlatıcının karakter kartı) */
  speech: string;
  /** Örnek bir söz (tarzı göstermek için; aynen kullanılmaz) */
  sample: string;
  /** Ne bilirler (bilmediklerini söylemezler) */
  knows: string;
  hp: number;
  ac: number;
  atk: number;
  dmg: [number, number];
  /** Sahne görseli anahtarı (yaratik_<anahtar>); yoksa çerçeve boş kalır */
  portraitKey: string;
}

const PATROL_PROFILES: { match: RegExp; profile: PatrolProfile }[] = [
  {
    match: /Yeşilkoru/i,
    profile: {
      sid: 'yesilkoru',
      race: 'elf',
      look: 'elf korucuları: uzun yaylar ve ince kılıçlar; yaprak desenli deri zırh, yeşil-kahverengi pelerinler; metal zırh ve miğfer giymezler, ormanda neredeyse ses çıkarmadan yürürler',
      mandate:
        'Yeşilkoru sınır devriyesi: ormanı ve kutsal koruyu izinsiz yabancılardan, kaçak avcılardan ve goblin izlerinden korurlar. Mesafeli, kuşkucu ve otoriterdirler; yabancıyı hemen durdurup kim olduğunu, burada ne aradığını sorgular, tatmin olmazlarsa ormandan çıkmasını emreder ya da oklarını doğrultur.',
      foeTitle: 'elf korucu',
      speech: 'ölçülü, resmî ve soğuk; kısa ve kusursuz cümleler kurar, yabancıya "yabancı" diye hitap eder, duygusunu belli etmez, gereksiz söz etmez; emir kipini rahat kullanır',
      sample: 'Dur, yabancı. Adını ve bu ormanda ne aradığını söyle.',
      knows: "Yeşilkoru'nun ormanı, yolları ve kuralları; şehrin hangi yönde olduğu ve kapıda yabancıların sorgulandığı; uzak diyarlar hakkında az şey",
      hp: 13,
      ac: 14,
      atk: 5,
      dmg: [1, 8],
      portraitKey: 'devriye elf',
    },
  },
  {
    match: /Çamlıyuva/i,
    profile: {
      sid: 'camliyuva',
      race: 'hayvan-soylu',
      look: 'kurt ve ayı soylu avcılar: kulakları ve kuyrukları belli; mızrak ve kısa yay, kürk ve kalın deri giysiler',
      mandate:
        'Çamlıyuva avcı devriyesi: doğrudan ve gururlu konuşurlar; kokunu ve izini süzer, av bölgesinde ne aradığını sorar, saygısızlık ya da kaçak avcılık sezerlerse yolunu kesip geri çevirirler.',
      foeTitle: 'avcı',
      speech: 'doğrudan, gururlu ve kısa; koku, iz ve av benzetmeleri kullanır, kaba ama dürüst; dolandırmaz',
      sample: 'Kokun buralı değil. Av yerimizde ne arıyorsun?',
      knows: "Çamlıyuva'nın av bölgesi, izler, hayvanlar ve köyün yeri",
      hp: 14,
      ac: 13,
      atk: 5,
      dmg: [1, 8],
      portraitKey: 'devriye hayvan soylu',
    },
  },
  {
    match: /Altınova/i,
    profile: {
      sid: 'altinova',
      race: 'insan',
      look: 'insan muhafızlar: zincir zırh, mızrak ve kalkan, kalkanlarında Altınova\'nın arması',
      mandate:
        'Altınova muhafız devriyesi: kuralcı ve otoriterdirler; nereden gelip nereye gittiğini sorar, şüpheli gördüğünü sorgular ve gerekirse eşya kontrolü ya da geri dönme emri dayatırlar.',
      foeTitle: 'muhafız',
      speech: 'kuralcı ve otoriter; yüksek sesle emir verir, "sen" diye hitap eder, kanun ve izin sözcükleri sık geçer',
      sample: 'Dur orada! Nereden gelip nereye gittiğini söyle.',
      knows: "Altınova'nın yolları, kapı kuralları, şehrin yeri ve son asayiş olayları",
      hp: 12,
      ac: 14,
      atk: 4,
      dmg: [1, 8],
      portraitKey: 'devriye',
    },
  },
  {
    match: /Başakbükü/i,
    profile: {
      sid: 'basakbuku',
      race: 'insan',
      look: 'köylü bekçiler: dirgen, sopa ve birkaç eski kılıç; kalın yün giysiler, deri yelekler',
      mandate:
        'Başakbükü köy bekçileri: goblin baskınlarından ötürü gergin ve tetiktedirler; silahlı ya da yaralı bir yabancıyı hemen durdurup niyetini kanıtlamasını isterler.',
      foeTitle: 'bekçi',
      speech: 'gergin ve kaba köy ağzı; kısa, kuşkulu sorular sorar, goblinlerden söz eder, sesi titrek ama kararlı',
      sample: 'Kimsin sen? Elini silahından uzak tut, goblin artığı mısın yoksa?',
      knows: 'Başakbükü köyü, tarlalar, yakın goblin baskınları',
      hp: 10,
      ac: 12,
      atk: 3,
      dmg: [1, 6],
      portraitKey: 'devriye',
    },
  },
  {
    match: /Söğütçay/i,
    profile: {
      sid: 'sogutcay',
      race: 'insan',
      look: 'köy korucuları: kısa yay ve balta, deri yelek ve kukuletalı pelerin',
      mandate:
        'Söğütçay sınır korucuları: uyanık ve pratiktirler; yabancıyı durdurup haber ve niyet sorar, kuşku uyandıranı sınır hattından uzak tutarlar.',
      foeTitle: 'korucu',
      speech: 'pratik ve sakin; haber ve niyet sorar, kısa ve iş bitirici konuşur',
      sample: 'Selam, yolcu. Hangi yoldan geldin, gözüne bir şey çarptı mı?',
      knows: "Söğütçay'ın sınırı, nehir yolu ve köyün yeri",
      hp: 11,
      ac: 13,
      atk: 4,
      dmg: [1, 6],
      portraitKey: 'devriye',
    },
  },
];

/** Devriyenin adından (ya da etiketinden) kimliğini bul */
export function patrolProfile(nameOrLabel: string): PatrolProfile | null {
  return PATROL_PROFILES.find((p) => p.match.test(nameOrLabel))?.profile ?? null;
}

export interface PatrolContextOpts {
  stealth?: boolean;
  wounded?: boolean;
  barefoot?: boolean;
  rep?: number;
  bounty?: number;
}

export function patrolEncounter(force: string, opts: PatrolContextOpts = {}): Encounter {
  const n = 3 + rollDie(3);
  const pp = patrolProfile(force);
  const foes: Foe[] = [];
  for (let i = 0; i < n; i++) {
    foes.push({
      name: `${pp?.foeTitle ?? 'devriye'} ${i + 1}`,
      hp: pp?.hp ?? 12,
      maxHp: pp?.hp ?? 12,
      ac: pp?.ac ?? 13,
      atk: pp?.atk ?? 4,
      dmg: pp?.dmg ?? [1, 8],
      state: 'ayakta',
    });
  }
  const notes: string[] = [];
  if (opts.stealth) notes.push('Gizlenerek ilerlediğini fark ettiler; neden saklandığını hesap sorar gibi sorgularlar.');
  if (opts.barefoot || opts.wounded) {
    notes.push('Yaralı ya da yalınayak oluşun hemen dikkatlerini çeker; bunu şüpheli ya da kazazede işareti sayıp nereden geldiğini sertçe sorarlar.');
  }
  if ((opts.rep ?? 0) <= -10) notes.push('Bölgede ünün kötü; soğuk davranıp topraklarından çıkmanı emrederler.');
  else if ((opts.rep ?? 0) >= 20) notes.push('Bölgede iyi tanınıyorsun; yine de görev gereği durumu yoklayıp çevrede tehlike olup olmadığını sorarlar.');
  if ((opts.bounty ?? 0) > 0 && (opts.bounty ?? 0) < 150) {
    notes.push('Üzerinde ufak bir suç kaydı ya da eşkal şüphesi var; kimliğini ve son işlerini sıkıca sorgularlar.');
  }
  const hostileBounty = (opts.bounty ?? 0) >= 150 && !!pp?.sid;
  return {
    kind: 'patrol',
    label: hostileBounty
      ? `${force} devriyesi (${n} silahlı kişi) seni tanıdı; "Başına ödül konmuş, silahını bırak!" diye yolunu kesti`
      : `${force} devriyesi (${n} silahlı kişi); önünü kesip durmanı istiyorlar`,
    hostile: hostileBounty,
    fighting: false,
    round: 0,
    foes,
    fleeDc: 12,
    talkDc: hostileBounty ? 15 : 10,
    bounty: hostileBounty ? pp?.sid : undefined,
    patrolSid: pp?.sid,
    patrolContext: notes.join(' '),
  };
}

export function describeEncounter(e: Encounter): string {
  if (!e.hostile) {
    const pp = e.kind === 'patrol' ? patrolProfile(e.label) : null;
    if (pp) {
      // Durdurma bir kez olan bir olaydır; sonrasında ne yapacakları yalnızca KARARLAR'daki niyettir
      const first = !e.told && e.surrendered == null;
      const parts = [`KARŞILAŞMA: ${first ? e.label : `${e.label.split(/; | seni tanıdı/)[0]} karşında; seni zaten durdurdular`}.`, `Görünüşleri: ${pp.look}.`];
      if (first) parts.push(`Tavırları: ${pp.mandate}`);
      if (first && e.patrolContext) parts.push(`Durum: ${e.patrolContext}`);
      if (e.warnings) parts.push('Uyarı: Devriyenin sabrı tükenmek üzere; bir kez daha terslenirse zor kullanacaklar.');
      return parts.join(' ');
    }
    return `KARŞILAŞMA: ${e.label}.`;
  }
  const foes = e.foes.map((f) => `${f.name} (${f.state === 'ayakta' ? `can ${f.hp}/${f.maxHp}` : f.state})`).join(', ');
  return `KARŞILAŞMA (düşman${e.fighting ? `, dövüş sürüyor, ${e.round}. tur` : ', henüz dövüş başlamadı'}): ${e.kind === 'patrol' && e.warned && !e.fighting ? `${e.label.split(/; | seni tanıdı|,/)[0]} silahlarını doğrultmuş` : e.label}. ${foes}.`;
}

function alive(e: Encounter): Foe[] {
  return e.foes.filter((f) => f.state === 'ayakta');
}

export function playerAc(c: PlayerCharacter, e?: Encounter | null): number {
  const armor = c.armor ? itemByName(c.armor)?.ac ?? 0 : 0;
  const shield = c.inventory.some((i) => itemByName(i)?.shield) ? 1 + skillBonus(skillLevel(c, 'kalkan')) : 0;
  const taunt = e?.taunt ? 2 : 0;
  const wall = e && comboActive(c, 'kalkan_duvari') ? 1 : 0;
  return 10 + abilityMod(c.abilities.ceviklik) + armor + shield + taunt + wall;
}

// ---------------------------------------------------------------------------
// Yoldaşlarla ortak hamleler (güvenen bir yoldaş ve yeterli beceriyle)

export interface ComboDef {
  id: string;
  label: string;
  role: RegExp;
  skill: SkillId;
  min: number;
  desc: string;
}

export const COMBOS: ComboDef[] = [
  { id: 'capraz_ates', label: 'Çapraz ateş', role: /okçu/, skill: 'yay', min: 2, desc: 'iki yandan ok: her tur fazladan 1d4 hasar' },
  { id: 'kalkan_duvari', label: 'Kalkan duvarı', role: /ön saf|savaşçı/, skill: 'kalkan', min: 2, desc: 'omuz omuza: zırhın +1' },
  { id: 'sifa_zinciri', label: 'Şifa zinciri', role: /şifacı/, skill: 'sifa', min: 2, desc: 'birlikte sararsınız: şifacının iyileştirmesi +2' },
  { id: 'sessiz_kuşatma', label: 'Sessiz kuşatma', role: /iz sürücü|hançer/, skill: 'gizlilik', min: 2, desc: 'fark edilmeden başlayan dövüşte ilk vuruşun iki zarla' },
];

export function activeCombos(c: PlayerCharacter): { def: ComboDef; with: Companion }[] {
  const out: { def: ComboDef; with: Companion }[] = [];
  for (const d of COMBOS) {
    if (skillLevel(c, d.skill) < d.min) continue;
    const m = members().find((x) => d.role.test(x.role) && x.trust >= 30 && !x.downed && !x.fled && x.hp > 0);
    if (m) out.push({ def: d, with: m });
  }
  return out;
}

function comboActive(c: PlayerCharacter, id: string): Companion | null {
  return activeCombos(c).find((x) => x.def.id === id)?.with ?? null;
}

/** Oyuncunun kendi başlattığı kamp baskını: kampın nöbetçileri ve savaşçıları üstüne gelir */
export function campRaidEncounter(camp: GoblinCampState): Encounter {
  const count = Math.max(3, Math.min(8, Math.round(camp.population * 0.3)));
  const foes: Foe[] = [];
  for (let i = 0; i < count; i++) foes.push({ name: `goblin ${i + 1}`, hp: 7, maxHp: 7, ac: 13, atk: 4, dmg: [1, 6], state: 'ayakta' });
  if (camp.hasHobgoblin) foes.unshift({ name: camp.hobgoblinName ?? 'hobgoblin', hp: 22, maxHp: 22, ac: 15, atk: 5, dmg: [1, 10], state: 'ayakta' });
  return {
    kind: 'goblin',
    label: `${camp.name} kampı: ${count} goblin${camp.hasHobgoblin ? ` ve başlarında ${camp.hobgoblinName ?? 'bir hobgoblin'}` : ''} silahlarına sarıldı`,
    hostile: true,
    fighting: true,
    round: 0,
    foes,
    campId: camp.id,
    fleeDc: 14,
    talkDc: null,
    raid: true,
  };
}

interface Weapon {
  name: string;
  dmg: [number, number];
  skill: SkillId;
  ranged: boolean;
  named: boolean;
}

function weaponSkill(name: string): SkillId {
  if (/kılıç|bıçak|hançer/.test(name)) return 'kilic';
  if (/balta|topuz|değnek|sopa/.test(name)) return 'balta';
  if (/mızrak/.test(name)) return 'mizrak';
  if (/yay/.test(name)) return 'yay';
  return 'yumruk';
}

function weapon(c: PlayerCharacter): Weapon {
  let best: Weapon = { name: 'yumruk', dmg: [1, 2], skill: 'yumruk', ranged: false, named: false };
  let bestScore = 2;
  for (const n of c.inventory) {
    const it = itemByName(n);
    if (!it?.dmg) continue;
    const named = isNamedItem(n);
    const sk = weaponSkill(it.name);
    // Becerisi olan silah biraz daha çekici
    const score = it.dmg[0] * it.dmg[1] + (named ? 1 : 0) + skillLevel(c, sk) * 0.6;
    if (score > bestScore) {
      bestScore = score;
      best = {
        name: it.keys.includes('degnek') ? 'değnek' : it.keys.includes('cakmaktasi') ? 'keskin taş' : n.replace(/^bir /, ''),
        dmg: it.dmg,
        skill: it.keys.includes('cakmaktasi') ? 'yumruk' : sk,
        ranged: !!it.ranged,
        named,
      };
    }
  }
  return best;
}

/** Oyuncunun vuruşu: beceri, pusu, doğuştan güç */
function playerStrike(e: Encounter, c: PlayerCharacter, target: Foe, w: Weapon, now: number, opts: { ambush: boolean; free?: boolean }, logs: CombatOutcome['logs'], lines: string[]) {
  const useDex = w.ranged || (abilityMod(c.abilities.ceviklik) > abilityMod(c.abilities.guc) && w.name !== 'değnek');
  const ambushAdv = opts.ambush && (hasPerk(c, 'pusu') || !!comboActive(c, 'sessiz_kuşatma'));
  const chk = skillCheck(c, w.skill, useDex ? 'ceviklik' : 'guc', target.ac, now, {
    label: `${opts.free ? 'İlk ok' : 'Saldırın'} (${w.name})`,
    words: ['isabet', 'ıskaladın'],
    advantage: ambushAdv,
    crisis: c.hp <= c.maxHp * 0.3 ? 'dev_gucu' : w.ranged ? 'keskin_goz' : undefined,
  });
  if (w.ranged) {
    soundEngine.playSfx('bow_shot');
  } else if (chk.ok) {
    soundEngine.playSfx(w.skill === 'kilic' || w.skill === 'mizrak' ? 'sword_hit' : 'blunt_hit');
  } else {
    soundEngine.playSfx('sword_swing');
  }
  if (chk.ok) {
    if (w.ranged) {
      sfxLater(() => soundEngine.playSfx('arrow_hit'), 150);
    }
    let d = rollDice(w.dmg) * (chk.natural === 'kritik' ? 2 : 1) + abilityMod(c.abilities.guc) + (w.named ? 1 : 0);
    if (ambushAdv) d += rollDice(w.dmg);
    if (innateActive(c, 'dev_gucu') && !w.ranged) d += 2;
    d = Math.max(1, d);
    target.hp = Math.max(0, target.hp - d);
    if (target.hp === 0) target.state = 'öldü';
    logs.push({ text: `${chk.log.text}, ${d} hasar`, success: true });
    lines.push(`${target.name} hedefine ${w.name} ile ${opts.free ? 'dövüş başlamadan ok saldın' : 'vurdun'}${ambushAdv ? ' (pusudan, habersiz yakaladın)' : ''} (${d} hasar)${target.state === 'öldü' ? ' ve yere yığıldı, öldü' : `, canı ${target.hp}/${target.maxHp}`}.`);
  } else {
    logs.push(chk.log);
    lines.push(`${target.name} hedefine ${opts.free ? 'ok saldın' : 'saldırdın'} ama ıskaladın.`);
  }
  lines.push(...chk.notes);
}

export interface CombatOutcome {
  /** Anlatıcıya gidecek sonuç */
  text: string;
  /** Kayda yazılacak zar satırları */
  logs: { text: string; success: boolean }[];
  minutes: number;
  /** Karşılaşma bitti mi */
  ended: boolean;
}

/** Düşmanların sırası: hedef oyuncu ya da ayakta kalan yoldaşlardan biri */
function foesAttack(e: Encounter, c: PlayerCharacter, logs: CombatOutcome['logs'], lines: string[]) {
  const ac = playerAc(c, e);
  const shield = c.inventory.some((i) => itemByName(i)?.shield);
  const up = alive(e);
  // Yardımcı bir kısmını oyalar; en az biri oyuncunun karşısında kalır
  for (const f of e.helper ? up.slice(0, Math.max(1, up.length - e.helper.holds)) : up) {
    if (c.hp <= 0) break;
    const allies = e.taunt ? [] : combatAllies();
    // Ön saftakiler daha çok hedef olur
    const pool: (Companion | null)[] = [null, null];
    for (const a of allies) {
      pool.push(a);
      if (/ön saf|savaşçı/.test(a.role)) pool.push(a);
    }
    const target = pool[rollDie(pool.length) - 1];
    const r = rollDie(20);
    if (target) {
      const hit = r === 20 || (r !== 1 && r + f.atk >= target.ac);
      if (hit) {
        const d = Math.max(1, rollDice(f.dmg) * (r === 20 ? 2 : 1));
        target.hp -= d;
        logs.push({ text: `${f.name} → ${target.name}: d20 = ${r} +${f.atk} → ${r + f.atk} / ${target.ac} · isabet, ${d} hasar`, success: false });
        if (target.hp <= -Math.ceil(target.maxHp / 2)) {
          lines.push(`${f.name} ${target.name}'e öldürücü bir darbe indirdi. ${companionDied(target, 0)}`);
        } else if (target.hp <= 0) {
          target.hp = 0;
          target.downed = true;
          lines.push(`${f.name} ${target.name}'i yere serdi; ${target.name} baygın.`);
        } else lines.push(`${f.name} ${target.name}'e vurdu (${d} hasar).`);
      } else {
        logs.push({ text: `${f.name} → ${target.name}: d20 = ${r} +${f.atk} → ${r + f.atk} / ${target.ac} · ıskaladı`, success: true });
        lines.push(`${f.name} ${target.name}'e saldırdı ama ıskaladı.`);
      }
      continue;
    }
    const hit = r === 20 || (r !== 1 && r + f.atk >= ac);
    if (shield || e.taunt) lines.push(...addSkillXp(c, 'kalkan', hit ? 0.3 : 0.5, e.round * 1 + (c.prog?.lastDaily ?? 0)));
    if (hit) {
      soundEngine.playSfx(e.kind === 'beast' ? 'beast_bite' : 'sword_hit', 0.85);
      const d = Math.max(1, rollDice(f.dmg) * (r === 20 ? 2 : 1));
      c.hp = Math.max(0, c.hp - d);
      logs.push({ text: `${f.name} saldırdı: d20 = ${r} +${f.atk} → ${r + f.atk} / ${ac} · isabet, ${d} hasar (canın ${c.hp})`, success: false });
      lines.push(`${f.name} sana vurdu (${d} hasar${r === 20 ? ', kritik' : ''}).`);
    } else {
      soundEngine.playSfx(
        e.kind === 'beast' ? 'beast_growl' : shield || e.taunt ? 'shield_block' : 'sword_parry',
        0.8
      );
      logs.push({ text: `${f.name} saldırdı: d20 = ${r} +${f.atk} → ${r + f.atk} / ${ac} · ıskaladı`, success: true });
      lines.push(`${f.name} saldırdı ama ıskaladı.`);
    }
  }
}

/** Yoldaşların sırası: korku zarı, saldırı ya da şifa */
function alliesAct(e: Encounter, c: PlayerCharacter, logs: CombatOutcome['logs'], lines: string[]) {
  const fear = fearFor(e.kind);
  for (const a of combatAllies()) {
    if (!alive(e).length) break;
    // Korkusu bu düşmansa: cesaret zarı
    if (fear && a.fears.includes(fear) && e.round <= 3) {
      const r = rollDie(20);
      const ok = r !== 1 && (r === 20 || r + a.axes.cesaret * 2 >= 11);
      logs.push({ text: `${a.name} korkusuyla yüzleşiyor: d20 = ${r} ${formatMod(a.axes.cesaret * 2)} → ${r + a.axes.cesaret * 2} / 11 · ${ok ? 'dayandı' : r === 1 ? 'kaçtı' : 'dondu'}`, success: ok });
      if (!ok) {
        a.stress = Math.min(100, a.stress + 15);
        if (r === 1) {
          a.fled = true;
          lines.push(`${a.name} korkudan kaçtı.`);
        } else lines.push(`${a.name} korkudan donup kaldı.`);
        continue;
      }
    }
    // Şifacı: yaralı biri varsa sarar
    if (/şifacı/.test(a.role)) {
      const hurt = [{ n: 'seni', hp: c.hp, max: c.maxHp, heal: (v: number) => (c.hp = Math.min(c.maxHp, c.hp + v)) }, ...members()
        .filter((m) => m.status === 'partide' && m.id !== a.id && !m.fled)
        .map((m) => ({ n: m.name, hp: m.hp, max: m.maxHp, heal: (v: number) => { m.hp = Math.min(m.maxHp, m.hp + v); if (m.hp > 0) m.downed = false; } }))]
        .filter((h) => h.hp < h.max * 0.5)
        .sort((x, y) => x.hp / x.max - y.hp / y.max)[0];
      if (hurt) {
        const v = rollDie(4) + 2 + (comboActive(c, 'sifa_zinciri') ? 2 : 0);
        hurt.heal(v);
        soundEngine.playSfx('heal', 0.85);
        logs.push({ text: `${a.name} şifa verdi: ${hurt.n} +${v} can`, success: true });
        lines.push(`${a.name} ${hurt.n === 'seni' ? 'senin' : `${hurt.n}'in`} yarasını sardı (+${v} can).`);
        continue;
      }
    }
    const t = alive(e)[rollDie(alive(e).length) - 1];
    const r = rollDie(20);
    const hit = r === 20 || (r !== 1 && r + a.atk >= t.ac);
    const allyRanged = /okçu|avcı/.test(a.role);
    soundEngine.playSfx(allyRanged ? 'bow_shot' : hit ? 'sword_hit' : 'sword_swing', 0.65);
    if (hit) {
      const d = Math.max(1, rollDice(a.dmg) * (r === 20 ? 2 : 1));
      t.hp = Math.max(0, t.hp - d);
      if (t.hp === 0) t.state = 'öldü';
      logs.push({ text: `${a.name} → ${t.name}: d20 = ${r} +${a.atk} → ${r + a.atk} / ${t.ac} · isabet, ${d} hasar`, success: true });
      lines.push(`${a.name} ${t.name} hedefine vurdu (${d} hasar)${t.state === 'öldü' ? ' ve yere serdi' : ''}.`);
    } else {
      logs.push({ text: `${a.name} → ${t.name}: d20 = ${r} +${a.atk} → ${r + a.atk} / ${t.ac} · ıskaladı`, success: false });
      lines.push(`${a.name} ${t.name} hedefine saldırdı ama ıskaladı.`);
    }
  }
}

/** Moral: goblinler yarısı düşünce, hayvanlar ağır yaralanınca kaçar */
function morale(e: Encounter, lines: string[]) {
  const total = e.foes.length;
  const down = e.foes.filter((f) => f.state !== 'ayakta').length;
  if (e.kind === 'goblin' && down * 2 >= total && alive(e).length) {
    for (const f of alive(e)) f.state = 'kaçtı';
    lines.push('Kalan goblinler çığlık atarak ağaçların arasına kaçtı.');
  }
  if (e.kind === 'beast') {
    for (const f of alive(e)) {
      if (f.hp <= f.maxHp * 0.35) {
        f.state = 'kaçtı';
        lines.push(`${f.name} yaralı halde kaçtı.`);
      }
    }
  }
}

/** Ölenleri simülasyona yansıt */
function applyLosses(e: Encounter, economy: WorldEconomyState) {
  const dead = e.foes.filter((f) => f.state === 'öldü').length;
  if (!dead) return;
  if (e.campId != null) {
    const camp = economy.goblinCamps.find((c) => c.id === e.campId);
    if (camp) camp.population = Math.max(0, camp.population - dead);
  }
  if (e.groupId) {
    const g = economy.wildlifeGroups.find((w) => w.id === e.groupId);
    if (g) g.count = Math.max(0, g.count - dead);
  }
}

function defeat(e: Encounter, c: PlayerCharacter, lines: string[]): number {
  c.hp = 1;
  e.playerDown = true;
  if (e.helper) {
    e.rescuedBy = e.helper.name;
    for (const f of alive(e)) f.state = 'kaçtı';
    lines.push(`Bilincini kaybettin. ${e.helper.name} son gücüyle goblinleri dağıttı ve seni oradan sürükleyip çıkardı; saatler geçti.`);
    return 240;
  }
  // Ayakta bir yoldaş varsa seni sürükleyip kurtarır
  const rescuer = combatAllies()[0];
  if (rescuer) {
    e.rescuedBy = rescuer.name;
    for (const f of alive(e)) f.state = 'kaçtı';
    lines.push(`Bilincini kaybettin. ${rescuer.name} seni omzuna alıp sürükleyerek çatışmadan çıkardı; uyandığında bir saat geçmişti, her yerin ağrıyor ama eşyaların yerinde.`);
    rescuer.affection = Math.min(100, rescuer.affection + 5);
    return 60;
  }
  // Sonrası (esir düşmek, bulunup taşınmak ya da yaralı uyanmak) motor tarafından dövüşten sonra belirlenir
  // Eşyalara ne olacağı (esir mi düştün, ölü mü sanıldın) dövüşten sonra belirlenir
  lines.push('Bilincini kaybettin.');
  return 0;
}

function finish(e: Encounter, economy: WorldEconomyState) {
  applyLosses(e, economy);
}

export function resolveAttack(e: Encounter, c: PlayerCharacter, economy: WorldEconomyState, now = economy.lastSimMinutes): CombatOutcome {
  const logs: CombatOutcome['logs'] = [];
  const lines: string[] = [];
  const ambush = !e.fighting && e.round === 0;
  e.fighting = true;
  e.round++;
  if (!alive(e)[0]) return { text: 'DÖVÜŞ (motor): Karşında ayakta kimse yok.', logs, minutes: 1, ended: true };
  const w = weapon(c);
  // Nişancı: dövüş başlamadan bir ok
  if (ambush && w.ranged && hasPerk(c, 'nisanci')) playerStrike(e, c, alive(e)[0], w, now, { ambush: false, free: true }, logs, lines);
  const target = alive(e)[0];
  if (target) playerStrike(e, c, target, w, now, { ambush }, logs, lines);
  // Çapraz ateş: okçu yoldaşla birlikte
  const archer = comboActive(c, 'capraz_ates');
  const t2 = alive(e)[0];
  if (archer && t2 && w.ranged) {
    const d = rollDie(4);
    t2.hp = Math.max(0, t2.hp - d);
    if (t2.hp === 0) t2.state = 'öldü';
    lines.push(`${archer.name} ile çapraz ateş: ${t2.name} ${d} hasar daha aldı${t2.state === 'öldü' ? ' ve düştü' : ''}.`);
  }
  morale(e, lines);
  if (alive(e).length) {
    alliesAct(e, c, logs, lines);
    morale(e, lines);
  }
  if (alive(e).length) foesAttack(e, c, logs, lines);
  if (e.taunt) e.taunt--;
  let minutes = 1;
  let ended = false;
  if (c.hp <= 0) {
    minutes += defeat(e, c, lines);
    ended = true;
  } else if (!alive(e).length) {
    lines.push('Dövüş bitti.');
    ended = true;
  }
  if (ended) finish(e, economy);
  return { text: `DÖVÜŞ TURU ${e.round} (motor): ${lines.join(' ')} Canın: ${c.hp}/${c.maxHp}.`, logs, minutes, ended };
}

/** Meydan okuma: düşmanları üstüne çek (yoldaşlar korunur), iki tur zırh +2 */
export function resolveTaunt(e: Encounter, c: PlayerCharacter, economy: WorldEconomyState): CombatOutcome {
  const logs: CombatOutcome['logs'] = [];
  const lines: string[] = [`Göğsünü gerip bağırdın; ${e.kind === 'beast' ? 'hayvanlar' : 'düşmanlar'} gözlerini sana dikti, yoldaşlarını bırakıp üstüne geliyorlar.`];
  e.taunt = 2;
  e.fighting = true;
  e.round++;
  lines.push(...addSkillXp(c, skillLevel(c, 'kalkan') >= skillLevel(c, 'gozdagi') ? 'kalkan' : 'gozdagi', 1, economy.lastSimMinutes));
  foesAttack(e, c, logs, lines);
  e.taunt--;
  if (c.hp <= 0) {
    const m = defeat(e, c, lines);
    finish(e, economy);
    return { text: `MEYDAN OKUMA (motor): ${lines.join(' ')}`, logs, minutes: 1 + m, ended: true };
  }
  return { text: `MEYDAN OKUMA (motor): ${lines.join(' ')} Canın: ${c.hp}/${c.maxHp}.`, logs, minutes: 1, ended: false };
}

export function resolveFlee(e: Encounter, c: PlayerCharacter, economy: WorldEconomyState): CombatOutcome {
  const logs: CombatOutcome['logs'] = [];
  const lines: string[] = [];
  const chk = skillCheck(c, null, 'ceviklik', e.fleeDc, economy.lastSimMinutes, {
    label: 'Kaçış',
    extra: -(c.barefoot ? 1 : 0) + (skillLevel(c, 'yon') >= 3 ? 1 : 0),
    words: ['kurtuldun', 'yakalandın'],
  });
  const ok = chk.ok;
  logs.push(chk.log);
  lines.push(...chk.notes);
  if (ok) {
    soundEngine.playSfx('flee');
    e.playerFled = true;
    lines.push(`Koşarak uzaklaştın ve peşindekileri ardında bıraktın${combatAllies().length ? '; yoldaşların da peşinden geldi' : ''}.`);
    c.needs.yorgunluk = Math.min(100, c.needs.yorgunluk + 10);
    finish(e, economy);
    return { text: `KAÇIŞ (motor): ${lines.join(' ')}`, logs, minutes: 5, ended: true };
  }
  e.fighting = true;
  e.round++;
  lines.push('Kaçmaya çalıştın ama önünü kestiler.');
  foesAttack(e, c, logs, lines);
  let minutes = 1;
  if (c.hp <= 0) {
    minutes += defeat(e, c, lines);
    finish(e, economy);
    return { text: `KAÇIŞ (motor): ${lines.join(' ')}`, logs, minutes, ended: true };
  }
  return { text: `KAÇIŞ (motor): ${lines.join(' ')} Canın: ${c.hp}/${c.maxHp}.`, logs, minutes, ended: false };
}

export function resolveHide(e: Encounter, c: PlayerCharacter, economy: WorldEconomyState, forestCover: number): CombatOutcome {
  const logs: CombatOutcome['logs'] = [];
  if (e.fighting) {
    return { text: 'SAKLANMA (motor): Dövüşün ortasında saklanamazsın; seni görüyorlar.', logs, minutes: 0, ended: false };
  }
  // Kalabalık bir parti daha zor saklanır (ormanda elfler iz bırakmaz)
  const quiet = forestCover >= 60 ? combatAllies().filter((a) => raceTraits(a.race).includes('orman_sessizligi')).length : 0;
  const dc = 13 - (forestCover >= 60 ? 3 : 0) + (e.kind === 'beast' ? 2 : 0) + combatAllies().length - quiet;
  const chk = skillCheck(c, 'gizlilik', 'ceviklik', dc, economy.lastSimMinutes, { label: 'Saklanma', words: ['görünmedin', 'fark edildin'], extra: c.prog?.pet ? -1 : 0 });
  logs.push(chk.log);
  if (chk.ok) {
    finish(e, economy);
    return { text: `SAKLANMA (motor): Saklandın; seni fark etmeden geçip gittiler. ${chk.notes.join(' ')}`.trim(), logs, minutes: 10, ended: true };
  }
  const lines = ['Saklanmaya çalıştın ama seni fark ettiler ve saldırdılar.', ...chk.notes];
  e.fighting = true;
  e.round++;
  foesAttack(e, c, logs, lines);
  if (c.hp <= 0) {
    const m = defeat(e, c, lines);
    finish(e, economy);
    return { text: `SAKLANMA (motor): ${lines.join(' ')}`, logs, minutes: 1 + m, ended: true };
  }
  return { text: `SAKLANMA (motor): ${lines.join(' ')} Canın: ${c.hp}/${c.maxHp}.`, logs, minutes: 1, ended: false };
}

export function resolveTalk(e: Encounter, c: PlayerCharacter, economy: WorldEconomyState): CombatOutcome {
  const logs: CombatOutcome['logs'] = [];
  // Hayvan dili: vahşi hayvanı yatıştırmak
  if (e.talkDc == null && e.kind === 'beast' && hasPerk(c, 'hayvan_dili')) {
    const chk = skillCheck(c, 'hayvan', 'sezgi', 14 + (e.fighting ? 3 : 0), economy.lastSimMinutes, { label: 'Yatıştırma', words: ['sakinleşti', 'ürktü'] });
    logs.push(chk.log);
    if (chk.ok) {
      finish(e, economy);
      return { text: `KONUŞMA (motor): Alçak, yumuşak sesinle ve ağır hareketlerle hayvanı yatıştırdın; geri çekilip uzaklaştı. ${chk.notes.join(' ')}`.trim(), logs, minutes: 5, ended: true };
    }
    const lines = ['Yatıştırmaya çalıştın ama hayvan ürktü ve saldırdı.', ...chk.notes];
    e.fighting = true;
    e.round++;
    foesAttack(e, c, logs, lines);
    if (c.hp <= 0) {
      const m = defeat(e, c, lines);
      finish(e, economy);
      return { text: `KONUŞMA (motor): ${lines.join(' ')}`, logs, minutes: 1 + m, ended: true };
    }
    return { text: `KONUŞMA (motor): ${lines.join(' ')} Canın: ${c.hp}/${c.maxHp}.`, logs, minutes: 1, ended: false };
  }
  if (e.talkDc == null) {
    const lines = ['Hayvanla konuşulmaz; seslenmen onu yalnızca kışkırttı.'];
    e.fighting = true;
    e.round++;
    foesAttack(e, c, logs, lines);
    if (c.hp <= 0) {
      const m = defeat(e, c, lines);
      finish(e, economy);
      return { text: `KONUŞMA (motor): ${lines.join(' ')}`, logs, minutes: 1 + m, ended: true };
    }
    return { text: `KONUŞMA (motor): ${lines.join(' ')} Canın: ${c.hp}/${c.maxHp}.`, logs, minutes: 1, ended: false };
  }
  const dc = e.talkDc + (e.fighting ? 3 : 0);
  // Korkulan biriysen ya da gözdağında daha iyiysen korkutursun; değilse ikna edersin
  const scare = isFeared(c) || skillLevel(c, 'gozdagi') > skillLevel(c, 'ikna') || e.kind === 'goblin' && skillLevel(c, 'gozdagi') >= 2;
  const chk = skillCheck(c, scare ? 'gozdagi' : 'ikna', 'karizma', dc, economy.lastSimMinutes, { label: scare ? 'Gözdağı' : 'İkna' });
  const ok = chk.ok;
  logs.push(chk.log);
  if (ok) {
    finish(e, economy);
    return {
      text: `KONUŞMA (motor): ${e.kind === 'goblin' ? (scare ? 'Goblinler sesinden ve bakışından korkup kaçıştı; şimdilik seni bıraktılar.' : 'Goblinler tereddüt etti ve geri çekildi; şimdilik seni bıraktılar.') : 'Sözlerin işe yaradı; gerginlik yatıştı.'} ${chk.notes.join(' ')}`.trim(),
      logs,
      minutes: 3,
      ended: true,
    };
  }
  const lines = ['Sözlerin işe yaramadı; saldırdılar.', ...chk.notes];
  e.fighting = true;
  e.round++;
  foesAttack(e, c, logs, lines);
  if (c.hp <= 0) {
    const m = defeat(e, c, lines);
    finish(e, economy);
    return { text: `KONUŞMA (motor): ${lines.join(' ')}`, logs, minutes: 1 + m, ended: true };
  }
  return { text: `KONUŞMA (motor): ${lines.join(' ')} Canın: ${c.hp}/${c.maxHp}.`, logs, minutes: 1, ended: false };
}
