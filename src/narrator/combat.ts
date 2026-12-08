import type { GoblinCampState, WildlifeGroupState, WorldEconomyState } from '../economySimulation';
import { abilityMod, formatMod, noteAbilityUse, rollBonus, type PlayerCharacter } from './character';
import { rollDie } from './dice';
import { itemByName } from './items';
import { combatAllies, companionDied, fearFor, members, type Companion } from './party';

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
  kind: 'goblin' | 'beast' | 'patrol';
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
      portraitKey: 'devriye elf',
    },
  },
  {
    match: /Çamlıyuva/i,
    profile: {
      sid: 'camliyuva',
      race: 'hayvan-soylu',
      look: 'kurt ve ayı soylu avcılar: kulakları ve kuyrukları belli; mızrak ve kısa yay, kürk ve kalın deri giysiler',
      portraitKey: 'devriye hayvan soylu',
    },
  },
  {
    match: /Altınova/i,
    profile: { sid: 'altinova', race: 'insan', look: 'insan muhafızlar: zincir zırh, mızrak ve kalkan, kalkanlarında Altınova\'nın arması', portraitKey: 'devriye' },
  },
  {
    match: /Başakbükü/i,
    profile: { sid: 'basakbuku', race: 'insan', look: 'köylü bekçiler: dirgen, sopa ve birkaç eski kılıç; kalın yün giysiler, deri yelekler', portraitKey: 'devriye' },
  },
  {
    match: /Söğütçay/i,
    profile: { sid: 'sogutcay', race: 'insan', look: 'köy korucuları: kısa yay ve balta, deri yelek ve kukuletalı pelerin', portraitKey: 'devriye' },
  },
];

/** Devriyenin adından (ya da etiketinden) kimliğini bul */
export function patrolProfile(nameOrLabel: string): PatrolProfile | null {
  return PATROL_PROFILES.find((p) => p.match.test(nameOrLabel))?.profile ?? null;
}

export function patrolEncounter(force: string): Encounter {
  const n = 3 + rollDie(3);
  return {
    kind: 'patrol',
    label: `${force} devriyesi (${n} silahlı kişi); sana doğru geliyorlar, düşmanca değiller`,
    hostile: false,
    fighting: false,
    round: 0,
    foes: [],
    fleeDc: 10,
    talkDc: 8,
  };
}

export function describeEncounter(e: Encounter): string {
  if (!e.hostile) {
    const pp = e.kind === 'patrol' ? patrolProfile(e.label) : null;
    return `KARŞILAŞMA: ${e.label}.${pp ? ` Görünüşleri: ${pp.look}.` : ''}`;
  }
  const foes = e.foes.map((f) => `${f.name} (${f.state === 'ayakta' ? `can ${f.hp}/${f.maxHp}` : f.state})`).join(', ');
  return `KARŞILAŞMA (düşman${e.fighting ? `, dövüş sürüyor, ${e.round}. tur` : ', henüz dövüş başlamadı'}): ${e.label}. ${foes}.`;
}

function alive(e: Encounter): Foe[] {
  return e.foes.filter((f) => f.state === 'ayakta');
}

export function playerAc(c: PlayerCharacter): number {
  const armor = c.armor ? itemByName(c.armor)?.ac ?? 0 : 0;
  return 10 + abilityMod(c.abilities.ceviklik) + armor;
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

function weapon(c: PlayerCharacter): { name: string; dmg: [number, number] } {
  let best: { name: string; dmg: [number, number] } = { name: 'yumruk', dmg: [1, 2] };
  for (const n of c.inventory) {
    const it = itemByName(n);
    if (it?.dmg && it.dmg[0] * it.dmg[1] > best.dmg[0] * best.dmg[1]) {
      best = { name: it.keys.includes('degnek') ? 'değnek' : it.keys.includes('cakmaktasi') ? 'keskin taş' : n.replace(/^bir /, ''), dmg: it.dmg };
    }
  }
  return best;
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
  const ac = playerAc(c);
  for (const f of alive(e)) {
    if (c.hp <= 0) break;
    const allies = combatAllies();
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
    if (hit) {
      const d = Math.max(1, rollDice(f.dmg) * (r === 20 ? 2 : 1));
      c.hp = Math.max(0, c.hp - d);
      logs.push({ text: `${f.name} saldırdı: d20 = ${r} +${f.atk} → ${r + f.atk} / ${ac} · isabet, ${d} hasar (canın ${c.hp})`, success: false });
      lines.push(`${f.name} sana vurdu (${d} hasar${r === 20 ? ', kritik' : ''}).`);
    } else {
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
        const v = rollDie(4) + 2;
        hurt.heal(v);
        logs.push({ text: `${a.name} şifa verdi: ${hurt.n} +${v} can`, success: true });
        lines.push(`${a.name} ${hurt.n === 'seni' ? 'senin' : `${hurt.n}'in`} yarasını sardı (+${v} can).`);
        continue;
      }
    }
    const t = alive(e)[rollDie(alive(e).length) - 1];
    const r = rollDie(20);
    const hit = r === 20 || (r !== 1 && r + a.atk >= t.ac);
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

export function resolveAttack(e: Encounter, c: PlayerCharacter, economy: WorldEconomyState): CombatOutcome {
  const logs: CombatOutcome['logs'] = [];
  const lines: string[] = [];
  e.fighting = true;
  e.round++;
  const target = alive(e)[0];
  if (!target) return { text: 'DÖVÜŞ (motor): Karşında ayakta kimse yok.', logs, minutes: 1, ended: true };
  const w = weapon(c);
  const useDex = abilityMod(c.abilities.ceviklik) > abilityMod(c.abilities.guc) && w.name !== 'değnek';
  const mod = (useDex ? abilityMod(c.abilities.ceviklik) : abilityMod(c.abilities.guc)) + rollBonus(c);
  noteAbilityUse(c, useDex ? 'ceviklik' : 'guc');
  const r = rollDie(20);
  const hit = r === 20 || (r !== 1 && r + mod >= target.ac);
  if (hit) {
    const d = Math.max(1, rollDice(w.dmg) * (r === 20 ? 2 : 1) + abilityMod(c.abilities.guc));
    target.hp = Math.max(0, target.hp - d);
    if (target.hp === 0) target.state = 'öldü';
    logs.push({ text: `Saldırın (${w.name}): d20 = ${r} ${formatMod(mod)} → ${r + mod} / ${target.ac} · isabet, ${d} hasar`, success: true });
    lines.push(`${target.name} hedefine ${w.name} ile vurdun (${d} hasar)${target.state === 'öldü' ? ' ve yere yığıldı, öldü' : `, canı ${target.hp}/${target.maxHp}`}.`);
  } else {
    logs.push({ text: `Saldırın (${w.name}): d20 = ${r} ${formatMod(mod)} → ${r + mod} / ${target.ac} · ıskaladın`, success: false });
    lines.push(`${target.name} hedefine saldırdın ama ıskaladın.`);
  }
  morale(e, lines);
  if (alive(e).length) {
    alliesAct(e, c, logs, lines);
    morale(e, lines);
  }
  if (alive(e).length) foesAttack(e, c, logs, lines);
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

export function resolveFlee(e: Encounter, c: PlayerCharacter, economy: WorldEconomyState): CombatOutcome {
  const logs: CombatOutcome['logs'] = [];
  const lines: string[] = [];
  const mod = abilityMod(c.abilities.ceviklik) - (c.barefoot ? 1 : 0) + rollBonus(c);
  noteAbilityUse(c, 'ceviklik');
  const r = rollDie(20);
  const ok = r === 20 || (r !== 1 && r + mod >= e.fleeDc);
  logs.push({ text: `Kaçış: d20 = ${r} ${formatMod(mod)} → ${r + mod} / ${e.fleeDc} · ${ok ? 'kurtuldun' : 'yakalandın'}`, success: ok });
  if (ok) {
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
  const mod = abilityMod(c.abilities.ceviklik) + rollBonus(c);
  noteAbilityUse(c, 'ceviklik');
  // Kalabalık bir parti daha zor saklanır
  const dc = 13 - (forestCover >= 60 ? 3 : 0) + (e.kind === 'beast' ? 2 : 0) + combatAllies().length;
  const r = rollDie(20);
  const ok = r === 20 || (r !== 1 && r + mod >= dc);
  logs.push({ text: `Saklanma: d20 = ${r} ${formatMod(mod)} → ${r + mod} / ${dc} · ${ok ? 'görünmedin' : 'fark edildin'}`, success: ok });
  if (ok) {
    finish(e, economy);
    return { text: 'SAKLANMA (motor): Saklandın; seni fark etmeden geçip gittiler.', logs, minutes: 10, ended: true };
  }
  const lines = ['Saklanmaya çalıştın ama seni fark ettiler ve saldırdılar.'];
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
  const mod = abilityMod(c.abilities.karizma) + rollBonus(c);
  noteAbilityUse(c, 'karizma');
  const dc = e.talkDc + (e.fighting ? 3 : 0);
  const r = rollDie(20);
  const ok = r === 20 || (r !== 1 && r + mod >= dc);
  logs.push({ text: `İkna: d20 = ${r} Karizma ${formatMod(mod)} → ${r + mod} / ${dc} · ${ok ? 'başarı' : 'başarısızlık'}`, success: ok });
  if (ok) {
    finish(e, economy);
    return {
      text: `KONUŞMA (motor): ${e.kind === 'goblin' ? 'Goblinler tereddüt etti ve geri çekildi; şimdilik seni bıraktılar.' : 'Sözlerin işe yaradı; gerginlik yatıştı.'}`,
      logs,
      minutes: 3,
      ended: true,
    };
  }
  const lines = ['Sözlerin işe yaramadı; saldırdılar.'];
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
