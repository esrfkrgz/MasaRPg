import type { WorldEconomyState } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import type { PlayerKnowledge } from '../playerKnowledge';
import { getSettlementName } from '../settlementPolitics';
import type { PlayerCharacter } from './character';
import { activeCombos, resolveTaunt, type Encounter, type Foe } from './combat';
import { rollDie } from './dice';
import { members } from './party';
import { describeSagas, stepSagas } from './questEngine';
import { describeStory, stepStory } from './storyDirector';
import { describeOpening, stepOpening } from './openingQuest';
import { describeTeachers } from './learning';
import { RECIPES } from './crafting';
import {
  addBuff,
  bountyIn,
  choosePerk,
  eligiblePerks,
  FACTION_LABEL,
  factionWord,
  fold,
  hasPerk,
  INNATE,
  innateActive,
  perkDef,
  perkSlotsLeft,
  prog,
  progressChanged,
  raceTraits,
  RACE_TRAIT_LABEL,
  skillCheck,
  skillLevel,
  SKILLS,
  SKILL_IDS,
  titleLabel,
  totalBounty,
  WOUNDS,
  decaySkills,
  type FactionId,
  type PerkId,
} from './skills';
import type { InstantResult } from './actions';
import { describeTrails, startBountyPursuit, stepTrails } from './trails';

/**
 * Gelişimin zamana bağlı yanı (saat başı / gün başı) ve özel yeteneklerin kullanımı.
 */

const DAY = 24 * 60;
const HOUR = 60;

export interface ProgressWorld {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  character: PlayerCharacter;
  minutes: number;
  /** Şu an bir karşılaşma var mı (yeni karşılaşma çıkmaz) */
  busy: boolean;
}

export interface ProgressStep {
  notes: string[];
  encounter?: Encounter;
}

function hunters(n: number, sid: string, guards: boolean): Encounter {
  const foes: Foe[] = [];
  for (let i = 0; i < n; i++) {
    foes.push({ name: guards ? `muhafız ${i + 1}` : `ödül avcısı ${i + 1}`, hp: guards ? 12 : 10, maxHp: guards ? 12 : 10, ac: guards ? 14 : 13, atk: 4, dmg: [1, 8], state: 'ayakta' });
  }
  return {
    kind: 'patrol',
    label: guards ? `${getSettlementName(sid as never)} muhafızları seni tanıdı; "Başına ödül konmuş, teslim ol!" diye bağırıyorlar` : `${n} ödül avcısı peşine düşmüş, yolunu kesti`,
    hostile: true,
    fighting: false,
    round: 0,
    foes,
    fleeDc: 13,
    talkDc: 15,
    bounty: sid,
  };
}

/** Saat başı çağrılır */
export function stepProgress(w: ProgressWorld, hours: number): ProgressStep {
  const c = w.character;
  const p = prog(c);
  const notes: string[] = [];
  let encounter: Encounter | undefined;
  // Gün başı: körelme, serüvenler, kellenin azalması, eski etkiler
  if (w.minutes - p.lastDaily >= DAY) {
    p.lastDaily = w.minutes;
    notes.push(...decaySkills(c, w.minutes));
    notes.push(...stepSagas(c, w.economy, w.minutes));
    for (const b of p.bounties) b.amount *= 0.985;
    p.bounties = p.bounties.filter((b) => b.amount >= 20);
    p.buffs = p.buffs.filter((b) => b.until > w.minutes);
    if (p.marks.length > 12) p.marks = p.marks.slice(-12);
  }
  // Kelle: peşindekiler
  const total = totalBounty(c);
  if (!w.busy && total >= 100 && !c.captive) {
    const sid = w.k.currentSettlement;
    const here = bountyIn(c, sid);
    const top = [...p.bounties].sort((a, b) => b.amount - a.amount)[0];
    if (sid && here >= 150) {
      if (rollDie(1000) <= Math.min(60, here / 10) * hours) encounter = hunters(2, sid, true);
    } else if (!sid && top && (top.lastHunt ?? 0) < w.minutes - 2 * DAY) {
      // Ödül avcıları artık izini sürer: gizli mod ve yerleşimler onlardan kurtarabilir
      if (rollDie(1000) <= Math.min(25, total / 40) * hours) {
        top.lastHunt = w.minutes;
        startBountyPursuit(c, top.sid, total, w.minutes);
      }
    }
  }
  // Hikâye yönetmeni: öğlen kararı, bekleyen sahneler, dövüşle biten hikâye adımları
  notes.push(...stepStory({ k: w.k, economy: w.economy, character: c, minutes: w.minutes, busy: w.busy || !!encounter }));
  // Açılış görevi: elfin yeri, geri gelen goblinler
  const op = stepOpening({ ...w, busy: w.busy || !!encounter }, hours);
  notes.push(...op.notes);
  encounter ??= op.encounter;
  // İzler ve peşindekiler
  const tr = stepTrails(w, hours);
  notes.push(...tr.notes);
  if (!encounter && tr.encounter) encounter = tr.encounter;
  else if (!encounter && tr.caught?.by === 'avci') {
    const n = /^3/.test(tr.caught.name) ? 3 : 2;
    encounter = hunters(n, tr.caught.bountySid ?? '', false);
    if (!tr.caught.bountySid) {
      delete encounter.bounty;
      encounter.foes.forEach((f, i) => (f.name = `takipçi ${i + 1}`));
      encounter.label = `${tr.caught.name} izini sürüp sana yetişti`;
    } else encounter.label = `${encounter.label}; izini sürüp sana yetiştiler`;
  }
  if (encounter) progressChanged();
  return { notes, encounter };
}

// ---------------------------------------------------------------------------
// Yetenek kullanmak ("yetenek" eylemi)

export interface AbilityCtx {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  character: PlayerCharacter;
  minutes: number;
  encounter: Encounter | null;
}

const PET_KINDS = [
  { kind: 'kurt yavrusu', names: ['Kül', 'Duman', 'Gölge'] },
  { kind: 'şahin', names: ['Rüzgâr', 'Ok', 'Kıvılcım'] },
  { kind: 'tilki', names: ['Kızıl', 'Kurnaz', 'Közcük'] },
];

export function applyAbility(ctx: AbilityCtx, want: string, op: 'sec' | 'kullan'): InstantResult & { combat?: ReturnType<typeof resolveTaunt> } {
  const c = ctx.character;
  if (op === 'sec') return { minutes: 0, text: choosePerk(c, want) };
  const f = fold(want);
  const id = (['meydan_okuma', 'sifa_eli', 'kutsama', 'evcil_dost'] as PerkId[]).find((x) => f.includes(x.replace('_', ' ')) || f.includes(x) || fold(perkDef(x)!.label).includes(f) || f.includes(fold(perkDef(x)!.label)));
  if (!id) {
    // Seçilebilecek bir yetenekse seç
    const el = eligiblePerks(c).find((x) => fold(x.label) === f || f.includes(x.id.replace('_', ' ')));
    if (el) return { minutes: 0, text: choosePerk(c, el.id) };
    return { minutes: 0, text: `YETENEK (motor): "${want}" kullanılabilen bir yetenek değil. Kullanılabilenler: ${(prog(c).perks.filter((x) => perkDef(x)?.active).map((x) => perkDef(x)!.label).join(', ')) || 'yok'}.` };
  }
  if (!hasPerk(c, id)) return { minutes: 0, text: `YETENEK (motor): "${perkDef(id)!.label}" yeteneğin yok.` };
  const p = prog(c);
  const cd = p.cooldowns[id] ?? -Infinity;
  if (id === 'meydan_okuma') {
    const e = ctx.encounter;
    if (!e?.hostile) return { minutes: 0, text: 'YETENEK (motor): Meydan okuyacak bir düşman yok.' };
    const out = resolveTaunt(e, c, ctx.economy);
    return { minutes: out.minutes, text: out.text, diceLogs: out.logs, combat: out };
  }
  if (ctx.minutes - cd < DAY - 1) return { minutes: 0, text: `YETENEK (motor): ${perkDef(id)!.label} günde bir kez kullanılır; henüz toparlanmadın.` };
  if (id === 'sifa_eli') {
    const hurt = [
      { n: 'kendi', hp: c.hp, max: c.maxHp, heal: (v: number) => (c.hp = Math.min(c.maxHp, c.hp + v)) },
      ...members().map((m) => ({ n: m.name, hp: m.hp, max: m.maxHp, heal: (v: number) => { m.hp = Math.min(m.maxHp, m.hp + v); if (m.hp > 0) m.downed = false; } })),
    ].filter((h) => h.hp < h.max).sort((a, b) => a.hp / a.max - b.hp / b.max)[0];
    if (!hurt) return { minutes: 0, text: 'YETENEK (motor): Sarılacak bir yara yok.' };
    p.cooldowns[id] = ctx.minutes;
    const chk = skillCheck(c, 'sifa', 'sezgi', 10, ctx.minutes, { label: 'Şifa eli', words: ['sardın', 'zorlandın'], crisis: 'sifali_el' });
    let v = rollDie(6) + Math.floor(skillLevel(c, 'sifa') / 2) + (chk.ok ? 2 : 0);
    if (innateActive(c, 'sifali_el')) v = Math.round(v * 1.5);
    hurt.heal(v);
    return { minutes: 20, diceLog: chk.log, text: `YETENEK (motor): ${hurt.n === 'kendi' ? 'Kendi yaranı' : `${hurt.n}'in yarasını`} ellerinle temizleyip sardın (+${v} can). ${chk.notes.join(' ')}`.trim() };
  }
  if (id === 'kutsama') {
    p.cooldowns[id] = ctx.minutes;
    const chk = skillCheck(c, 'kutsama', 'karizma', 10, ctx.minutes, { label: 'Koruyucu dua', words: ['içten', 'dağınık'] });
    addBuff(c, { id: 'kutsama', label: 'koruyucu dua', until: ctx.minutes + 8 * HOUR, skill: 'hepsi', value: 1 });
    for (const m of members()) m.stress = Math.max(0, m.stress - (chk.ok ? 12 : 5));
    return { minutes: 10, diceLog: chk.log, text: `YETENEK (motor): Partin için koruyucu bir dua okudun; sekiz saat boyunca atışlarına +1. ${members().length ? 'Yoldaşların biraz rahatladı.' : ''} ${chk.notes.join(' ')}`.trim() };
  }
  // evcil_dost
  if (p.pet) return { minutes: 0, text: `YETENEK (motor): Zaten yanında ${p.pet.name} adında bir ${p.pet.kind} var.` };
  if (ctx.k.currentSettlement) return { minutes: 0, text: 'YETENEK (motor): Bir hayvan dost edinmek için yabana çıkmalısın.' };
  p.cooldowns[id] = ctx.minutes;
  const chk = skillCheck(c, 'hayvan', 'sezgi', 15, ctx.minutes, { label: 'Hayvan dostu', words: ['güvendi', 'kaçtı'] });
  if (!chk.ok) return { minutes: 180, diceLog: chk.log, text: `YETENEK (motor): Saatlerce sabırla bekledin, yem bıraktın; yaklaşan hayvan sonunda ürküp kaçtı. ${chk.notes.join(' ')}`.trim() };
  const pk = PET_KINDS[rollDie(PET_KINDS.length) - 1];
  p.pet = { kind: pk.kind, name: pk.names[rollDie(pk.names.length) - 1], since: ctx.minutes };
  progressChanged();
  return { minutes: 180, diceLog: chk.log, text: `YETENEK (motor): Bir ${pk.kind} sana güvendi ve peşine takıldı; adını ${p.pet.name} koydun. İz sürerken, ararken ve saklanırken yardım eder. ${chk.notes.join(' ')}`.trim() };
}

// ---------------------------------------------------------------------------
// Anlatıcı özeti (kısa tutulur)

export function describeProgress(c: PlayerCharacter, k: PlayerKnowledge, economy: WorldEconomyState, now: number): string[] {
  const p = prog(c);
  const lines: string[] = [];
  const skills = SKILL_IDS.map((id) => ({ id, lv: skillLevel(c, id) }))
    .filter((x) => x.lv > 0)
    .sort((a, b) => b.lv - a.lv)
    .slice(0, 10)
    .map((x) => `${SKILLS[x.id].label} ${x.lv}`);
  lines.push(`BECERİLER: ${skills.length ? skills.join(', ') : 'hiçbir şeyde eğitimli değil'}${skillLevel(c, 'okuma') < 1 ? ' · bu diyarın yazısını okuyamaz' : ''}.`);
  const perks = p.perks.map((x) => perkDef(x)?.label).filter(Boolean);
  const choose = perkSlotsLeft(c) > 0 ? eligiblePerks(c) : [];
  if (perks.length || choose.length) {
    lines.push(
      `YETENEKLER: ${perks.join(', ') || 'yok'}${choose.length ? ` · SEÇİLEBİLİR ("yetenek" islem "sec", ad): ${choose.slice(0, 4).map((x) => `${x.id} (${x.label})`).join(', ')}` : ''}.`
    );
  }
  const traits = raceTraits(c.race).map((t) => RACE_TRAIT_LABEL[t]);
  if (p.innate?.revealed) traits.push(`${INNATE[p.innate.id].label} (doğuştan)`);
  if (p.pet) traits.push(`yanında ${p.pet.name} adlı bir ${p.pet.kind}`);
  lines.push(`BEDEN VE SOY: ${traits.join(', ')}.`);
  if (p.wounds.length) lines.push(`KALICI YARALAR: ${p.wounds.map((w) => `${WOUNDS[w.id].label} (${WOUNDS[w.id].effect}${w.severity === 2 ? ', ağır' : ''})`).join('; ')}.`);
  const buffs = p.buffs.filter((b) => b.until > now);
  if (buffs.length) lines.push(`GEÇİCİ ETKİLER: ${buffs.map((b) => `${b.label} (${Math.ceil((b.until - now) / HOUR)} sa)`).join(', ')}.`);
  if (p.titles.length) lines.push(`UNVANLAR (halk seni bununla tanır; kişilerin tavrına yansıt): ${p.titles.map(titleLabel).join(', ')}.`);
  const facs = (Object.entries(p.factions) as [FactionId, number][]).filter(([, v]) => Math.abs(v) >= 20).map(([f, v]) => `${FACTION_LABEL[f]} ${factionWord(v)}`);
  if (facs.length) lines.push(`FRAKSİYONLAR: ${facs.join(', ')}.`);
  const here = bountyIn(c, k.currentSettlement);
  if (totalBounty(c) > 0) {
    lines.push(`ARANIYORSUN: başına ${p.bounties.map((b) => `${getSettlementName(b.sid as never)} ${Math.round(b.amount / 10)} gümüş (${b.reason})`).join(', ')} ödül konmuş${here ? '; BURADA muhafızlar seni tanıyabilir ("ceza" ile ödeyebilirsin, yönetim binasında ya da surlarda)' : ''}.`);
  }
  const marks = p.marks.filter((m) => m.sid === k.currentSettlement).slice(-1);
  if (marks.length) lines.push(`BURADA ADIN: ${marks[0].text}.`);
  const combos = activeCombos(c);
  if (combos.length) lines.push(`ORTAK HAMLELER: ${combos.map((x) => `${x.def.label} (${x.with.name}: ${x.def.desc})`).join('; ')}.`);
  const recipes = RECIPES.filter((r) => p.recipes.includes(r.id)).map((r) => r.label);
  if (recipes.length) lines.push(`BİLDİĞİN TARİFLER ("uret" eylemi): ${recipes.join(', ')}.`);
  const t = describeTeachers(k, economy, c);
  if (t) lines.push(t);
  lines.push(...describeSagas(c, k, now));
  lines.push(...describeStory(c, k, now));
  lines.push(...describeOpening(c, k));
  lines.push(...describeTrails(c, k, economy, now));
  const season = getGameCalendar(now).season;
  if (season === 'winter' && p.wounds.some((w) => w.severity === 2)) lines.push('İPUCU (ağır yaran için; yerliler bilir): kışın dağ yamaçlarında kar çiçeği açar, şifacılar onu ağır yaralarda kullanır.');
  return lines;
}

