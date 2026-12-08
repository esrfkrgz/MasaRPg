import { ABILITY_IDS, ABILITY_LABEL, abilityMod, formatMod, rollBonus, type AbilityId, type PlayerCharacter } from './character';
import { checkMod, skillCheck, SKILLS, type SkillId } from './skills';

/** Anlatıcının istediği zar atışı. Atışı her zaman motor yapar. */
export interface DiceRequest {
  /** Neden atılıyor (anlatıcının sözü) */
  reason: string;
  ability: AbilityId | null;
  /** Hedef zorluk (5–30) */
  dc: number;
  /** Bu atışta işe yarayan beceri (gelişir) */
  skill?: SkillId | null;
}

export interface DiceResult {
  request: DiceRequest;
  roll: number;
  mod: number;
  total: number;
  success: boolean;
  /** 20 ya da 1 */
  natural: 'kritik' | 'felaket' | null;
  /** Beceri gelişimi, uyanan yetenek gibi motor notları */
  notes?: string[];
}

/** Kriptografik rastgele 1..sides */
export function rollDie(sides: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / sides) * sides;
  let v: number;
  do {
    crypto.getRandomValues(buf);
    v = buf[0];
  } while (v >= limit);
  return (v % sides) + 1;
}

export function normalizeAbility(raw: unknown): AbilityId | null {
  if (typeof raw !== 'string') return null;
  const s = raw
    .toLocaleLowerCase('tr')
    .replace(/[âà]/g, 'a')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .trim();
  for (const id of ABILITY_IDS) if (s.startsWith(id.slice(0, 4))) return id;
  if (/str|kuvvet/.test(s)) return 'guc';
  if (/dex|cevik/.test(s)) return 'ceviklik';
  if (/con|dayan/.test(s)) return 'dayaniklilik';
  if (/int|akil/.test(s)) return 'zeka';
  if (/wis|gozlem|algi|perc/.test(s)) return 'sezgi';
  if (/cha|ikna/.test(s)) return 'karizma';
  return null;
}

/** Eşyaların zara katkısı: ip tırmanmada, çakmak takımı ateş yakmada işe yarar */
function gearBonus(req: DiceRequest, c: PlayerCharacter): number {
  const r = req.reason.toLocaleLowerCase('tr');
  let b = 0;
  if (/tırman|iple|kuyu|uçurum|sarp|in(meye|mek)/.test(r) && c.inventory.some((i) => /ip$/.test(i))) b += 2;
  if (/ateş|kamp|ısın/.test(r) && c.inventory.some((i) => /çakmak takımı/.test(i))) b += 2;
  return b;
}

export function rollMod(req: DiceRequest, c: PlayerCharacter, now = 0): number {
  if (req.ability) return checkMod(c, req.skill ?? null, req.ability, now, gearBonus(req, c));
  return rollBonus(c) + gearBonus(req, c);
}

export function describeRequest(req: DiceRequest, c: PlayerCharacter, now = 0): string {
  const mod = rollMod(req, c, now);
  const ab = req.ability ? ` ${req.skill ? SKILLS[req.skill].label : ABILITY_LABEL[req.ability]} ${formatMod(mod)}` : '';
  return `d20${ab} · zorluk ${req.dc}`;
}

export function resolveRoll(req: DiceRequest, c: PlayerCharacter, now = 0): DiceResult {
  const ability = req.ability ?? (req.skill ? SKILLS[req.skill].ability : null);
  if (!ability) {
    const roll = rollDie(20);
    const mod = rollMod(req, c, now);
    const natural = roll === 20 ? 'kritik' : roll === 1 ? 'felaket' : null;
    const success = natural === 'kritik' ? true : natural === 'felaket' ? false : roll + mod >= req.dc;
    return { request: req, roll, mod, total: roll + mod, success, natural };
  }
  const crisis = req.skill === 'iz' || req.skill === 'yay' ? 'keskin_goz' : req.skill === 'sifa' ? 'sifali_el' : ability === 'guc' ? 'dev_gucu' : undefined;
  const r = skillCheck(c, req.skill ?? null, ability, req.dc, now, { label: req.reason, extra: gearBonus(req, c), crisis });
  return { request: { ...req, ability }, roll: r.roll, mod: r.mod, total: r.total, success: r.ok, natural: r.natural, notes: r.notes };
}

/** Anlatıcıya gönderilecek sonuç satırı */
export function resultForNarrator(r: DiceResult): string {
  const ab = r.request.ability ? ` ${ABILITY_LABEL[r.request.ability]} ${formatMod(r.mod)}` : '';
  const nat = r.natural === 'kritik' ? ' (doğal 20, kritik başarı)' : r.natural === 'felaket' ? ' (doğal 1, felaket)' : '';
  const sk = r.request.skill ? ` (${SKILLS[r.request.skill].label} becerisi)` : '';
  return `ZAR SONUCU (motor attı): d20 = ${r.roll}${ab}${sk} → toplam ${r.total}, zorluk ${r.request.dc}. Sonuç: ${r.success ? 'BAŞARI' : 'BAŞARISIZLIK'}${nat}.${r.notes?.length ? ` ${r.notes.join(' ')}` : ''}`;
}
