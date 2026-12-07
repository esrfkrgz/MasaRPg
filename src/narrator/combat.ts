import type { GoblinCampState, WildlifeGroupState, WorldEconomyState } from '../economySimulation';
import { abilityMod, formatMod, type PlayerCharacter } from './character';
import { rollDie } from './dice';
import { itemByName } from './items';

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
  if (!e.hostile) return `KARŞILAŞMA: ${e.label}.`;
  const foes = e.foes.map((f) => `${f.name} (${f.state === 'ayakta' ? `can ${f.hp}/${f.maxHp}` : f.state})`).join(', ');
  return `KARŞILAŞMA (düşman${e.fighting ? `, dövüş sürüyor, ${e.round}. tur` : ', henüz dövüş başlamadı'}): ${e.label}. ${foes}.`;
}

function alive(e: Encounter): Foe[] {
  return e.foes.filter((f) => f.state === 'ayakta');
}

export function playerAc(c: PlayerCharacter): number {
  return 10 + abilityMod(c.abilities.ceviklik);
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

/** Düşmanların sırası */
function foesAttack(e: Encounter, c: PlayerCharacter, logs: CombatOutcome['logs'], lines: string[]) {
  const ac = playerAc(c);
  for (const f of alive(e)) {
    if (c.hp <= 0) break;
    const r = rollDie(20);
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
  lines.push(
    e.kind === 'goblin'
      ? 'Bilincini kaybettin. Goblinler seni ölü sanıp bıraktı; uyandığında saatler geçmişti, her yerin ağrıyor.'
      : 'Bilincini kaybettin. Hayvan seni bırakıp gitti; uyandığında saatler geçmişti, her yerin ağrıyor.'
  );
  if (e.kind === 'goblin') {
    c.inventory.length = 0;
    c.money = 0;
  }
  return 180;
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
  const mod = useDex ? abilityMod(c.abilities.ceviklik) : abilityMod(c.abilities.guc);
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
  const mod = abilityMod(c.abilities.ceviklik) - (c.barefoot ? 1 : 0);
  const r = rollDie(20);
  const ok = r === 20 || (r !== 1 && r + mod >= e.fleeDc);
  logs.push({ text: `Kaçış: d20 = ${r} ${formatMod(mod)} → ${r + mod} / ${e.fleeDc} · ${ok ? 'kurtuldun' : 'yakalandın'}`, success: ok });
  if (ok) {
    lines.push('Koşarak uzaklaştın ve peşindekileri ardında bıraktın.');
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
  const mod = abilityMod(c.abilities.ceviklik);
  const dc = 13 - (forestCover >= 60 ? 3 : 0) + (e.kind === 'beast' ? 2 : 0);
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
  const mod = abilityMod(c.abilities.karizma);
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
