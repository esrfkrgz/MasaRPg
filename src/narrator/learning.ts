import { isHeldAtGate, serviceBlock } from '../strangers';
import type { WorldEconomyState } from '../economySimulation';
import type { PlayerKnowledge } from '../playerKnowledge';
import { effectiveTrust } from '../settlementPolitics';
import type { InstantResult } from './actions';
import type { PlayerCharacter } from './character';
import { findItem, formatMoney, ITEMS } from './items';
import { getParty, members, type Companion } from './party';
import { shelterTeacher } from './openingQuest';
import { closeDeal, openDeal } from './dealings';
import { setBeat } from './beats';
import {
  addSkillXp,
  factionOf,
  fold,
  getFaction,
  normalizeSkill,
  prog,
  raiseGate,
  rankLabel,
  skillGate,
  skillCheck,
  skillLevel,
  SKILLS,
  TEACHER_GATE,
  type FactionId,
  type SkillId,
} from './skills';
import { getPlace, partyList, peopleHere, shiftTrust, type PersonHere } from './town';
import { offerMasteryTrial } from './questEngine';

/**
 * Öğrenmenin yolları: öğretmenler (para, güven ya da iyilik + oyun zamanı), yoldaşlar,
 * bir ustayı izlemek ve kitaplar. Öğretmenlerin kişiliği vardır; aynı beceriyi öğreten iki usta
 * aynı yerdeyse birbirini çekemez (birinden ders alana öteki küser).
 */

const DAY = 24 * 60;

export type TeacherMood = 'sabırlı' | 'sert' | 'açgözlü' | 'kibirli' | 'olağan';

export interface Teacher {
  id: string;
  name: string;
  occupation: string;
  /** Beceri → öğretebileceği en yüksek düzey */
  skills: Partial<Record<SkillId, number>>;
  mood: TeacherMood;
  companion?: boolean;
  faction: FactionId | null;
}

/** Meslek → öğretilen beceriler (en yüksek düzey) */
const TEACH_RULES: [RegExp, Partial<Record<SkillId, number>>][] = [
  [/avcilar.*bas|avci.*bas|locasi/, { iz: 8, avcilik: 9, tuzak: 7, yay: 7 }],
  [/avci/, { iz: 6, avcilik: 7, tuzak: 6, yay: 6 }],
  [/bas sifaci/, { sifa: 9, otlar: 7, simya: 6 }],
  [/sifa|ebe|ot bilen/, { sifa: 6, otlar: 6, simya: 4 }],
  [/demirci/, { demirci: 9, balta: 5 }],
  [/demir ve dokuma|dokuma/, { demirci: 6, deri: 4 }],
  [/tabakhane|deri/, { deri: 8 }],
  [/hanci/, { asci: 6, sokak: 4, gorgu: 3 }],
  [/firinci/, { asci: 5 }],
  [/tellal|araci/, { pazarlik: 6, yalan: 5, ikna: 4 }],
  [/tuccar|kervanbasi|elci/, { pazarlik: 8, ikna: 6, gorgu: 4 }],
  [/komutan/, { kilic: 8, kalkan: 8, mizrak: 7, gozdagi: 6 }],
  [/muhafiz|nobetci|cavus|kapi bekcisi/, { kilic: 6, mizrak: 6, kalkan: 6, gozdagi: 5 }],
  [/arsiv|katib|katip/, { okuma: 9, yon: 4 }],
  [/haritaci/, { yon: 8, okuma: 6 }],
  [/ozan/, { ikna: 6, gorgu: 5, yalan: 5 }],
  [/sokak cocugu/, { sokak: 5, gizlilik: 5, yalan: 3 }],
  [/gozcu|izci|haberci/, { iz: 6, yon: 6, gizlilik: 6 }],
  [/esir tuccari/, { gozdagi: 6, yalan: 5, pazarlik: 5 }],
  [/bahcivan|ay yosunu/, { otlar: 6, kutsama: 5, ruh: 5 }],
  [/rahip|tapinak|kahin/, { kutsama: 7, ruh: 5 }],
  [/kayikci|balikci|liman/, { yon: 5 }],
  [/arici|coban/, { hayvan: 5 }],
  [/oduncu|marangoz/, { balta: 5, demirci: 3 }],
  [/recine/, { otlar: 4, simya: 3 }],
  [/lord|leydi|\(.*aile/, { gorgu: 7, ikna: 5 }],
];

/** Yoldaşların öğretebildikleri */
const COMPANION_TEACH: Record<string, Partial<Record<SkillId, number>>> = {
  yd_lyra: { yay: 6, iz: 5, gizlilik: 5, otlar: 4, yon: 4, avcilik: 3 },
  yd_torvin: { avcilik: 6, iz: 6, tuzak: 5, deri: 4 },
  yd_rowan: { kilic: 5, kalkan: 6, mizrak: 4 },
  yd_sera: { gizlilik: 5, sokak: 6, yalan: 5 },
  yd_mirelle: { sifa: 6, otlar: 6, simya: 4 },
  yd_aurek: { kilic: 6, gorgu: 7, ikna: 6 },
  yd_nyra: { iz: 6, gizlilik: 6, kilic: 4 },
  yd_elian: { ikna: 5, yalan: 5, gorgu: 4 },
};

function moodOf(traits: string[]): TeacherMood {
  const t = fold(traits.join(' '));
  if (/acgozlu|hesapci|pinti|cikarci/.test(t)) return 'açgözlü';
  if (/kibirli|soguk|magrur|kendini begenmis/.test(t)) return 'kibirli';
  if (/huysuz|sert|mukemmeliyetci|titiz|kati/.test(t)) return 'sert';
  if (/sabirli|guler yuzlu|nese|yumusak|anac|cömert|comert|sefkatli/.test(t)) return 'sabırlı';
  return 'olağan';
}

export function teacherFromPerson(p: PersonHere, sid?: string): Teacher | null {
  const o = fold(p.occupation);
  for (const [re, skills] of TEACH_RULES) {
    if (re.test(o)) return { id: p.id, name: p.name, occupation: p.occupation, skills, mood: moodOf(p.traits), faction: factionOf(p.occupation, sid) };
  }
  return null;
}

function teacherFromCompanion(c: Companion): Teacher | null {
  const key = c.seedId ?? c.id;
  const skills = COMPANION_TEACH[key];
  if (!skills) return null;
  return { id: c.id, name: c.name, occupation: c.role, skills, mood: 'sabırlı', companion: true, faction: null };
}

/** Bulunduğun mekânda ders verebilecekler */
export function teachersHere(k: PlayerKnowledge, economy: WorldEconomyState, c: PlayerCharacter): Teacher[] {
  const out: Teacher[] = [];
  const sid = k.currentSettlement;
  const lm = sid ? getPlace(k) : null;
  if (sid && lm) for (const p of peopleHere(economy, sid, lm)) {
    const t = teacherFromPerson(p, sid);
    if (t) out.push(t);
  }
  const host = shelterTeacher(k, c);
  for (const m of host ? [...members(), host] : members()) {
    const t = teacherFromCompanion(m);
    if (t) out.push(t);
  }
  return out;
}

/** Aynı beceriyi öğreten başka bir öğretmenden ders alındı mı (rekabet) */
function rivalTaken(c: PlayerCharacter, t: Teacher, skill: SkillId): string | null {
  const p = prog(c);
  for (const [id, l] of Object.entries(p.lessons)) {
    if (id !== t.id && l.skill === skill && !id.startsWith('yd_')) return id;
  }
  return null;
}

export function lessonPrice(c: PlayerCharacter, t: Teacher, skill: SkillId): number {
  if (t.companion) return 0;
  const lv = skillLevel(c, skill);
  let price = 15 * (lv + 2);
  if (t.mood === 'açgözlü') price *= 1.6;
  if (t.mood === 'sabırlı') price *= 0.8;
  if (rivalTaken(c, t, skill) && !t.companion) price *= 1.5;
  if (t.faction) price *= 1 - getFaction(c, t.faction) / 250;
  return Math.max(5, Math.round(price));
}

function find(list: Teacher[], who: string | undefined, skill: SkillId | null): Teacher | undefined {
  const f = fold(who ?? '');
  const byName = f ? list.find((t) => t.id === who || fold(t.name).includes(f) || f.includes(fold(t.name).split(' ')[0])) : undefined;
  if (byName) return byName;
  if (skill) return list.filter((t) => t.skills[skill]).sort((a, b) => (b.skills[skill] ?? 0) - (a.skills[skill] ?? 0))[0];
  return list.length === 1 ? list[0] : undefined;
}

/**
 * Ders almak ("ogren"): ilk çağrı dersi açar (yoklama, gösterme; dealings.ts), sonrakiler oyuncunun denemesidir.
 * İlerleme denemenin sonucuna bağlıdır; ücret ilk denemede alınır. islem "izle": ustayı izleyerek öğrenmek (bedava, yavaş, en çok 2. düzey).
 */
export function resolveLesson(
  k: PlayerKnowledge,
  economy: WorldEconomyState,
  c: PlayerCharacter,
  who: string | undefined,
  skillRaw: string | undefined,
  watch: boolean,
  now: number
): InstantResult {
  const list = teachersHere(k, economy, c).filter((t) => !watch || !t.companion);
  let skill = normalizeSkill(skillRaw ?? '');
  const t = find(list, who, skill);
  if (!t) {
    return {
      minutes: 0,
      text: list.length
        ? `ÖĞRENME (motor): Burada öğretebilecekler: ${list.map((x) => `${x.id} = ${x.name} (${Object.keys(x.skills).map((s) => SKILLS[s as SkillId].label).join(', ')})`).join('; ')}.`
        : 'ÖĞRENME (motor): Burada sana bir şey öğretebilecek kimse yok.',
    };
  }
  if (!skill || !t.skills[skill]) {
    const opts = Object.keys(t.skills) as SkillId[];
    skill = opts.sort((a, b) => skillLevel(c, a) - skillLevel(c, b))[0];
    if (skillRaw && normalizeSkill(skillRaw) && !t.skills[normalizeSkill(skillRaw)!]) {
      return { minutes: 1, text: `ÖĞRENME (motor): ${t.name} ${SKILLS[normalizeSkill(skillRaw)!].label} bilmez; öğretebildikleri: ${opts.map((s) => SKILLS[s].label).join(', ')}.` };
    }
  }
  const max = t.skills[skill]!;
  const lv = skillLevel(c, skill);
  const p = prog(c);

  if (watch) {
    if (lv >= 2) return { minutes: 2, text: `İZLEME (motor): ${t.name} işini yaparken izlemek sana artık yeni bir şey öğretmiyor; ders alman gerek.` };
    const notes = addSkillXp(c, skill, 3, now, 2);
    if (!t.companion) shiftTrust(economy, t.id, 1);
    return {
      minutes: 90,
      text: `İZLEME (motor): Bir buçuk saat ${t.name} (${t.occupation}) işini yaparken izledin; ${SKILLS[skill].label} hakkında birkaç şey kaptın. ${notes.join(' ')}`.trim(),
    };
  }

  if (lv >= max) {
    return { minutes: 2, text: `ÖĞRENME (motor): ${t.name} sana ${SKILLS[skill].label} konusunda öğretebileceği her şeyi öğretti (${rankLabel(lv)}). Daha iyisi için daha usta birini bulmalısın.` };
  }
  // Güven: yoldaşlar sana güvenmeli; yerleşimdekiler en azından temkinli olmamalı
  let trust = 0;
  if (t.companion) {
    const m = getParty().companions[t.id];
    trust = m?.trust ?? 0;
    if (trust < 15) return { minutes: 2, text: `ÖĞRENME (motor): ${t.name} sana henüz bildiklerini öğretecek kadar güvenmiyor.` };
  } else if (k.currentSettlement) {
    const block = serviceBlock(economy, k.currentSettlement, 'ders', partyList());
    if (block) return { minutes: 2, text: block };
    trust = effectiveTrust(economy, t.id, k.currentSettlement as never);
    const need = t.mood === 'kibirli' ? 25 : -5;
    if (trust < need) return { minutes: 2, text: `ÖĞRENME (motor): ${t.name} seni tanımadığı birine ders vermez${t.mood === 'kibirli' ? '; kendini beğenmiş biri, önce saygısını kazanmalısın' : ''}.` };
  }
  const rival = !t.companion ? rivalTaken(c, t, skill) : null;
  const last = p.lessons[t.id];
  // Güvendiği biri haftada bir hatırına bedava öğretir
  const favor = !t.companion && trust >= 50 && (!last || now - last.last > 7 * DAY);
  const d = c.deal?.kind === 'ders' && c.deal.who === t.id && c.deal.skill === skill && c.deal.close == null ? c.deal : null;
  const price = favor || d?.tries ? 0 : lessonPrice(c, t, skill);
  if ((c.money ?? 0) < price) {
    return { minutes: 1, text: `ÖĞRENME (motor): ${t.name} bir ders için ${formatMoney(price)} istiyor; o kadar paran yok. (Güvenini kazanırsan hatırına öğretebilir.)` };
  }
  const label = SKILLS[skill].label;
  if (!d) {
    // Bu ustadan bu beceriyi daha önce çalıştıysa yeniden yoklamaz, doğrudan gösterir
    openDeal(c, k, { kind: 'ders', who: t.id, name: t.name, skill, level: rankLabel(lv), price: price ? formatMoney(price) : undefined, tries: 0, step: last?.skill === skill ? 1 : 0, companion: t.companion }, now);
    return { minutes: 2, text: `ÖĞRENME (motor): ${t.name} sana ${label} göstermeyi kabul etti${price ? `; ders ${formatMoney(price)}` : favor ? '; hatırın için para istemiyor' : ''}. Ders yeni başlıyor, henüz bir şey öğrenmedin.` };
  }
  if (d.step === 0) {
    setBeat(d, 1);
    return { minutes: 2, text: `ÖĞRENME (motor): ${t.name} derse geçti; şimdi gösterecek. Henüz denemedin.` };
  }
  c.money -= price;
  d.at = now;
  // Deneme: ikinci denemede düzeltme, sabırlı ustada sabır işe yarar
  const whole = t.companion ? 120 : 180;
  const retry = (d.tries ?? 0) > 0;
  const chk = skillCheck(c, skill, SKILLS[skill].ability, 11 + lv, now, { label: `${label} dersi`, words: ['başardın', 'olmadı'], extra: (retry ? 3 : 0) + (t.mood === 'sabırlı' ? 1 : 0), practice: 0 });
  d.tries = (d.tries ?? 0) + 1;
  if (!chk.ok && !retry) {
    setBeat(d, 2);
    return { minutes: (whole * 2) / 3, text: `ÖĞRENME (motor): ${t.name} gösterdi, sen denedin ama olmadı.${price ? ` (${formatMoney(price)} ödedin)` : ''} Ders bitmedi; önce hatanı düzeltecek.`, diceLogs: [chk.log] };
  }
  const gain = (t.mood === 'sert' ? 11 : 8) * (!chk.ok ? 0.6 : chk.natural === 'kritik' ? 1.5 : retry ? 1 : 1.25);
  closeDeal(
    d,
    chk.ok
      ? `Denemeni görür; ${retry ? 'düzelttiğin şeyi' : 'neyi doğru yaptığını'} tek cümleyle söyler ve dersi bitirir.`
      : 'Bu kez de olmadığını saklamadan söyler; neyi kendi başına çalışman gerektiğini tek cümleyle anlatır ve dersi bitirir.'
  );
  const gateNote = chk.ok && raiseGate(c, skill, Math.min(max, TEACHER_GATE)) ? ` ${t.name}'in dersleriyle ${SKILLS[skill].label} becerinde ${Math.min(max, TEACHER_GATE)}. düzeye kadar ilerleyebilirsin.` : '';
  const notes = addSkillXp(c, skill, gain, now, max);
  p.lessons[t.id] = { n: (last?.n ?? 0) + 1, last: now, skill };
  if (t.companion) {
    const m = getParty().companions[t.id];
    // Sığınaktaki ilk dersler onları birbirine alıştırır
    if (m) m.trust = Math.min(100, m.trust + (m.status === 'partide' ? 1 : 2));
  } else {
    shiftTrust(economy, t.id, t.mood === 'sert' ? 0 : 2);
    if (rival) shiftTrust(economy, rival, -3);
  }
  const moodLine =
    t.mood === 'sert'
      ? 'Sert ve titiz bir öğretmen: hatalarını yüzüne vurdu ama çok şey öğrendin.'
      : t.mood === 'açgözlü'
        ? 'Parasını peşin aldı, bilgisini damla damla verdi.'
        : t.mood === 'kibirli'
          ? 'Tepeden baktı ama bildiğini gösterdi.'
          : t.mood === 'sabırlı'
            ? 'Sabırla, tekrar tekrar gösterdi.'
            : '';
  const extra: string[] = [];
  if (rival) extra.push(`Başka bir ustadan da ders aldığını bilen ${t.name} biraz kırgın; ötekisi de bunu duyunca bozulacak.`);
  // Ustalık sınavı: usta bir öğretmenle üç dersten sonra, kapıya dayanmışsan
  if (!t.companion && max >= 8 && p.lessons[t.id].n >= 3 && skillLevel(c, skill) >= TEACHER_GATE && skillGate(c, skill) <= TEACHER_GATE) {
    const tn = offerMasteryTrial(c, economy, t, skill, k.currentSettlement ?? '', now);
    if (tn) extra.push(tn);
  }
  return {
    minutes: retry ? whole / 3 : whole,
    diceLogs: [chk.log],
    text: `ÖĞRENME (motor): ${t.name} ile ${label} dersi bitti: ${chk.ok ? (retry ? 'ikinci denemende oldu' : 'ilk denemede başardın') : 'ikinci denemede de olmadı, ama bir şeyler kaptın'}${price ? ` (${formatMoney(price)} ödedin)` : favor ? ' (hatırın için para almadı)' : ''}. ${moodLine}${gateNote} ${notes.join(' ')} ${extra.join(' ')}`.replace(/\s+/g, ' ').trim(),
  };
}

// ---------------------------------------------------------------------------
// Kitaplar

export function resolveRead(c: PlayerCharacter, want: string, now: number): InstantResult {
  const own = ITEMS.filter((i) => i.book && c.inventory.includes(i.name));
  const it = findItem(want, own) ?? (own.length === 1 ? own[0] : undefined);
  if (!it || !it.book) {
    return { minutes: 0, text: own.length ? `OKUMA (motor): Hangi kitap? Üzerindekiler: ${own.map((i) => i.name).join(', ')}.` : 'OKUMA (motor): Üzerinde okunacak bir kitap yok.' };
  }
  const b = it.book;
  if (b.literacy && skillLevel(c, 'okuma') < 1) {
    return { minutes: 5, text: `OKUMA (motor): Sayfaları çeviriyorsun ama bu diyarın yazısını sökemiyorsun. Önce okumayı öğrenmelisin (bir kâtipten, arşivciden ya da bir alfabe kitabından).` };
  }
  const p = prog(c);
  const done = p.books[it.name] ?? 0;
  if (done >= 3) return { minutes: 5, text: `OKUMA (motor): "${it.name}" kitabını defalarca okudun; sana öğretebileceği bir şey kalmadı.` };
  p.books[it.name] = done + 1;
  const notes = addSkillXp(c, b.skill, 6, now, b.cap);
  if (b.recipe && !p.recipes.includes(b.recipe)) {
    p.recipes.push(b.recipe);
    notes.push(`TARİF: Kitaptan yeni bir tarif öğrendin (${b.recipe.replace(/_/g, ' ')}).`);
  }
  if (b.literacy) addSkillXp(c, 'okuma', 1, now, 6);
  return {
    minutes: 120,
    text: `OKUMA (motor): İki saat "${it.name}" kitabını okudun (${done + 1}/3). ${SKILLS[b.skill].label} hakkında yeni şeyler öğrendin. ${notes.join(' ')}`.trim(),
  };
}

/** Anlatıcı özetine: buradaki öğretmenler (kısa) */
export function describeTeachers(k: PlayerKnowledge, economy: WorldEconomyState, c: PlayerCharacter): string | null {
  if (k.currentSettlement && isHeldAtGate(economy, k.currentSettlement)) return null;
  const list = teachersHere(k, economy, c);
  if (!list.length) return null;
  // Kısa tut: önce buradaki ustalar, sonra yoldaşlar; en çok 3 kişi, kişi başı 2 beceri
  const ordered = [...list.filter((t) => !t.companion), ...list.filter((t) => t.companion)];
  const parts = ordered.map((t) => {
    const sk = (Object.entries(t.skills) as [SkillId, number][])
      .filter(([s, max]) => skillLevel(c, s) < max)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([s, max]) => `${SKILLS[s].label} ${max >= 8 ? 'usta' : 'kalfa'} ${t.companion ? '' : `${formatMoney(lessonPrice(c, t, s))}`}`.trim());
    return sk.length ? `${t.name} [${t.id}] (${t.mood}${t.companion ? ', yoldaş' : ''}): ${sk.join(', ')}` : null;
  }).filter(Boolean).slice(0, 3);
  return parts.length ? `ÖĞRETEBİLECEKLER ("ogren" eylemi; izleyerek öğrenmek "ogren" islem "izle"): ${parts.join('; ')}.` : null;
}

