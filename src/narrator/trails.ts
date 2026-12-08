import type { WorldEconomyState } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import { fitMembers } from '../guildMembers';
import { KM_PER_PX } from '../mapGrid';
import type { PlayerKnowledge } from '../playerKnowledge';
import type { PlayerCharacter } from './character';
import { beastEncounter, goblinEncounter, type Encounter } from './combat';
import { rollDie } from './dice';
import { members } from './party';
import { fold, hasPerk, prog, progressChanged, raceTraits, skillCheck, skillLevel, type SkillId } from './skills';
import { settlementCenter } from './travel';
import { directionLabel } from './worldBrief';

/**
 * Doğada izler ve "Gizli mod".
 *
 * Oyuncu (ve partisi) yerleşim dışında yürürken iz bırakır. İzler 1–2 oyun saatinde silinir:
 * yağmur ve yağan kar daha çabuk siler; çamurlu toprakta ve karlı zeminde daha uzun ve daha
 * belirgin kalır. Elfler hiç iz bırakmaz (elf oyuncu, elf yoldaş).
 *
 * İzine rastlayan goblinler, aç yırtıcılar ve ödül avcıları peşine düşebilir (takip). Takipçi
 * her saat izi okumaya çalışır; izler örtülüyse ya da silindiyse izi kaybeder. Yakalarsa karşılaşma çıkar.
 * Oyuncu sezgi/iz becerisiyle peşindekini fark edebilir; fark etmediyse anlatıcı da bilmez.
 *
 * Gizli mod: daha yavaş ve yorucu yürüyüş; her saat gizlilik (ya da iz) atışıyla izler örtülür.
 * Partideki elf olmayan her yoldaş örtmeyi zorlaştırır; iz bilen yoldaş yardım eder.
 * Bütün durum character.prog.trails içinde: kayda kendiliğinden girer.
 */

const HOUR = 60;
/** Gizli modda yürüyüş hızı çarpanı */
export const STEALTH_SPEED = 0.6;

export interface TrailMark {
  x: number;
  y: number;
  at: number;
  /** Bu izin kaç dakika okunabilir kalacağı (hava ve zemine göre) */
  life: number;
  /** Örtme derecesi 0…12 (takipçinin zorluğuna eklenir) */
  hide: number;
  /** Zemin izi ne kadar belirgin tutuyor (çamur, kar: +) */
  clarity: number;
  /** İz bırakan kişi sayısı */
  n: number;
}

export type PursuerKind = 'goblin' | 'kurt' | 'avci';

export interface Pursuit {
  id: number;
  by: PursuerKind;
  name: string;
  /** İz okuma değiştiricisi */
  skill: number;
  distKm: number;
  since: number;
  known: boolean;
  lost: number;
  campId?: number;
  groupId?: string;
  bountySid?: string;
}

export interface TrailState {
  stealth: boolean;
  marks: TrailMark[];
  pursuits: Pursuit[];
  seq: number;
  /** Örtme derecesi (son gizlilik atışı) */
  hideLevel: number;
  lastHideCheck: number;
  /** Son saatlik adımdaki konum (hız ve yorgunluk için) */
  lastX?: number;
  lastY?: number;
  /** Son takip başlangıcı (çok sık takip çıkmasın) */
  lastPursuitAt: number;
}

export function trails(c: PlayerCharacter): TrailState {
  const p = prog(c);
  const t = (p.trails ??= {} as TrailState);
  t.stealth ??= false;
  t.marks ??= [];
  t.pursuits ??= [];
  t.seq ??= 0;
  t.hideLevel ??= 0;
  t.lastHideCheck ??= 0;
  t.lastPursuitAt ??= -Infinity;
  return t;
}

export function isStealth(c: PlayerCharacter): boolean {
  return !!c.prog?.trails?.stealth;
}

function isElf(race: string | undefined): boolean {
  return fold(race ?? '').startsWith('elf');
}

/** İz bırakan kişi sayısı (elfler sayılmaz) */
export function trailMakers(c: PlayerCharacter): number {
  return (isElf(c.race) ? 0 : 1) + members().filter((m) => !isElf(m.race) && m.hp > 0).length;
}

/** Gizli modu aç/kapat; anlatıcıya gidecek metni döndürür */
export function setStealth(c: PlayerCharacter, on: boolean): string {
  const t = trails(c);
  if (t.stealth === on) return `HAREKET (motor): Gizli mod zaten ${on ? 'açık' : 'kapalı'}.`;
  t.stealth = on;
  t.lastHideCheck = on ? -Infinity : t.lastHideCheck;
  if (!on) t.hideLevel = 0;
  progressChanged();
  if (!on) return 'HAREKET (motor): Gizli modu bıraktın; artık olağan hızınla yürüyorsun, izlerini örtmüyorsun.';
  const elfNote = trailMakers(c) === 0 ? ' (Elf adımların zaten iz bırakmıyor; gizli mod yine de sessizlik ve dikkat sağlar.)' : '';
  return `HAREKET (motor): Gizli moda geçtin: yavaş ve dikkatli yürüyorsun, izlerini dallarla örtüyor, sert zemini seçiyorsun. Yürüyüş ~%${Math.round((1 - STEALTH_SPEED) * 100)} yavaş ve daha yorucu.${elfNote}`;
}

// ---------------------------------------------------------------------------
// Hava ve zemin

function trailGround(economy: WorldEconomyState, now: number, moisture?: number): { life: number; clarity: number; word: string } {
  const winter = getGameCalendar(now).season === 'winter';
  let life = 90;
  let clarity = 0;
  const words: string[] = [];
  if (winter) {
    life *= 1.8;
    clarity += 3;
    words.push('karlı zeminde belirgin');
  } else if ((moisture ?? 50) >= 65 || economy.weather === 'rain' || economy.weather === 'storm') {
    life *= 1.4;
    clarity += 2;
    words.push('çamurda derin');
  }
  if (economy.weather === 'rain') {
    life *= 0.55;
    words.push('yağmur çabuk siliyor');
  } else if (economy.weather === 'storm') {
    life *= 0.35;
    words.push('sağanak hemen siliyor');
  } else if (economy.weather === 'snow') {
    life *= 0.6;
    words.push('yağan kar örtüyor');
  }
  return { life: Math.round(Math.max(30, Math.min(200, life))), clarity, word: words.join(', ') };
}

/** Yürüyüşte çağrılır: yerleşim dışındaysa son izden ~20 dk ya da ~1 km sonra yeni iz bırakır */
export function layTrail(c: PlayerCharacter, k: PlayerKnowledge, economy: WorldEconomyState, now: number, moisture?: number) {
  if (k.currentSettlement) return;
  const n = trailMakers(c);
  if (n <= 0) return;
  const t = trails(c);
  const last = t.marks[t.marks.length - 1];
  if (last && now - last.at < 20 && Math.hypot(last.x - k.x, last.y - k.y) * KM_PER_PX < 1) return;
  const g = trailGround(economy, now, moisture);
  t.marks.push({ x: k.x, y: k.y, at: now, life: g.life, hide: t.stealth ? t.hideLevel : 0, clarity: g.clarity, n });
  if (t.marks.length > 30) t.marks.splice(0, t.marks.length - 30);
}

function freshMarks(t: TrailState, now: number): TrailMark[] {
  return t.marks.filter((m) => now - m.at < m.life);
}

// ---------------------------------------------------------------------------
// Gizli mod: izleri örtme atışı

/** Örtmede en iyi beceri ve partinin etkisi */
function coverParty(c: PlayerCharacter): { skill: SkillId; extra: number; helper?: string } {
  const skill: SkillId = skillLevel(c, 'iz') > skillLevel(c, 'gizlilik') ? 'iz' : 'gizlilik';
  const others = members().filter((m) => !isElf(m.race) && m.hp > 0);
  let extra = -Math.max(0, others.length - 1);
  const scout = members().find((m) => /iz|avcı|izci|keşif|korucu/.test(m.role) || isElf(m.race));
  if (scout) extra += 1;
  if (raceTraits(c.race).includes('orman_sessizligi')) extra += 1;
  return { skill, extra, helper: scout?.name };
}

/** Gizli modda yürürken saatte bir örtme atışı (yürüyüş adımından çağrılır); not döndürür */
export function stealthCheck(c: PlayerCharacter, now: number): string | null {
  const t = trails(c);
  if (!t.stealth || now - t.lastHideCheck < HOUR) return null;
  t.lastHideCheck = now;
  if (trailMakers(c) === 0) {
    t.hideLevel = 12;
    return null;
  }
  const cp = coverParty(c);
  const chk = skillCheck(c, cp.skill, cp.skill === 'iz' ? 'sezgi' : 'ceviklik', 12, now, { label: 'İzleri örtmek', words: ['örttün', 'iz kaldı'], extra: cp.extra, practice: 0.5 });
  t.hideLevel = Math.max(0, Math.min(12, chk.ok ? chk.total - 8 : chk.total - 13));
  progressChanged();
  const how = t.hideLevel >= 8 ? 'neredeyse hiç iz bırakmadın' : t.hideLevel >= 4 ? 'izlerinin çoğunu örttün' : 'izlerin hâlâ seçiliyor';
  return `Gizli yürüyüş: ${how}${cp.helper && chk.ok ? ` (${cp.helper} yardım etti)` : ''}.${chk.notes.length ? ` ${chk.notes.join(' ')}` : ''}`;
}

// ---------------------------------------------------------------------------
// Takip

const PURSUER_SPEED: Record<PursuerKind, number> = { goblin: 4.2, kurt: 6, avci: 4.8 };

function startPursuit(t: TrailState, p: Omit<Pursuit, 'id' | 'known' | 'lost'>): Pursuit {
  const np: Pursuit = { ...p, id: ++t.seq, known: false, lost: 0 };
  t.pursuits.push(np);
  t.lastPursuitAt = p.since;
  return np;
}

export interface TrailWorld {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  character: PlayerCharacter;
  minutes: number;
  busy: boolean;
}

/** Serüvenin başlattığı takip (kiralık takipçiler, uyanan goblinler) */
export function startSagaPursuit(c: PlayerCharacter, by: PursuerKind, name: string, now: number, o: { known?: boolean; distKm?: number; campId?: number } = {}): void {
  const t = trails(c);
  if (t.pursuits.some((p) => p.name === name)) return;
  const p = startPursuit(t, { by, name, skill: by === 'goblin' ? 3 : 5, distKm: o.distKm ?? 4, since: now, campId: o.campId });
  p.known = !!o.known;
  progressChanged();
}

/** Ödül avcıları artık doğrudan çıkmaz: izini sürerler (progressStep çağırır) */
export function startBountyPursuit(c: PlayerCharacter, sid: string, total: number, now: number): void {
  const t = trails(c);
  if (t.pursuits.some((p) => p.by === 'avci')) return;
  startPursuit(t, { by: 'avci', name: `${total >= 600 ? 3 : 2} ödül avcısı`, skill: 6, distKm: 6 + rollDie(6), since: now, bountySid: sid });
}

export interface TrailStep {
  notes: string[];
  /** Takipçi yetişti */
  caught?: Pursuit;
  encounter?: Encounter;
}

/** Saat başı: iz budama, gizli mod yorgunluğu, takip başlangıcı ve ilerleyişi */
export function stepTrails(w: TrailWorld, hours: number): TrailStep {
  const { k, economy, character: c, minutes: now } = w;
  const t = trails(c);
  const notes: string[] = [];
  // Hareket: saatlik konum farkı (hız, gizli mod yorgunluğu)
  const movedKm = t.lastX != null && t.lastY != null ? Math.hypot(k.x - t.lastX, k.y - t.lastY) * KM_PER_PX : 0;
  t.lastX = k.x;
  t.lastY = k.y;
  const speed = movedKm / Math.max(1, hours);
  if (t.stealth && movedKm > 0.2) c.needs.yorgunluk = Math.min(100, c.needs.yorgunluk + movedKm * 1.2);
  // Eski izleri at
  t.marks = t.marks.filter((m) => now - m.at < m.life * 1.5);
  const fresh = freshMarks(t, now);
  const latest = fresh[fresh.length - 1];

  // Yeni takip: taze izlerine rastlayan goblinler ve aç yırtıcılar
  if (!w.busy && latest && !k.currentSettlement && now - t.lastPursuitAt > 6 * HOUR && t.pursuits.length < 2) {
    const cover = 1 - latest.hide / 14;
    const nScale = Math.min(1.6, 0.8 + latest.n * 0.2);
    let started: Pursuit | null = null;
    for (const camp of economy.goblinCamps) {
      if (started || camp.population < 3) continue;
      const d = Math.hypot(camp.x - latest.x, camp.y - latest.y) * KM_PER_PX;
      if (d > 5) continue;
      const p = 0.1 * (1 - d / 6) * (0.6 + (camp.aggression ?? 50) / 100) * cover * nScale * hours;
      if (rollDie(1000) <= p * 1000) {
        started = startPursuit(t, { by: 'goblin', name: `${camp.name} kampından goblin avcılar`, skill: 3, distKm: Math.max(1, d), since: now, campId: camp.id });
      }
    }
    if (!started) {
      for (const g of economy.wildlifeGroups) {
        if (started || g.category !== 'predator' || g.count <= 0 || g.hunger < 55) continue;
        const d = Math.hypot(g.x - latest.x, g.y - latest.y) * KM_PER_PX;
        if (d > 4) continue;
        // Koku: örtme kurtlara karşı yarı yarıya işe yarar
        const p = 0.06 * (1 - d / 5) * (1 - latest.hide / 28) * nScale * hours;
        if (rollDie(1000) <= p * 1000) started = startPursuit(t, { by: 'kurt', name: g.name, skill: 5, distKm: Math.max(0.8, d), since: now, groupId: g.id });
      }
    }
  }

  // Süren takipler
  for (const p of [...t.pursuits]) {
    const end = (why: string | null) => {
      t.pursuits = t.pursuits.filter((x) => x !== p);
      if (why && p.known) notes.push(why);
      progressChanged();
    };
    if (k.currentSettlement) {
      if (p.by !== 'avci' || now - p.since > 12 * HOUR) {
        end(`TAKİP: ${p.name} yerleşime girdiğini görünce peşini bıraktı.`);
        continue;
      }
      continue;
    }
    // İzi okumak: zorluk = 8 + örtme - zemin + yaş
    const near = fresh.length ? fresh[fresh.length - 1] : undefined;
    let ok: boolean;
    if (!near) ok = p.distKm < 0.5 && rollDie(2) === 1;
    else {
      const age = (now - near.at) / near.life;
      const hide = p.by === 'kurt' ? near.hide / 2 : near.hide;
      const dc = 8 + hide - near.clarity + Math.round(age * 6);
      ok = rollDie(20) + p.skill >= dc;
    }
    if (!ok) {
      p.lost++;
      if (p.lost >= 2) {
        end(`TAKİP: ${p.name} izini kaybetti; artık peşinde değiller.`);
        continue;
      }
    } else p.lost = 0;
    const close = ok ? (PURSUER_SPEED[p.by] - speed) * hours : -speed * hours * 0.5;
    p.distKm = Math.max(0, p.distKm - close);
    if (p.distKm > 14) {
      end(`TAKİP: ${p.name} çok geride kaldı ve vazgeçti.`);
      continue;
    }
    // Fark etmek
    if (!p.known) {
      const pet = prog(c).pet ? 2 : 0;
      const chk = skillCheck(c, 'iz', 'sezgi', p.distKm < 2 ? 13 : 16, now, { label: 'Peşindekini sezmek', words: ['fark ettin', 'sezmedin'], extra: pet, practice: 0.3 });
      if (chk.ok) {
        p.known = true;
        const who = skillLevel(c, 'iz') >= 3 || hasPerk(c, 'iz_okuma') ? p.name : p.by === 'kurt' ? 'bir şey (dört ayaklı, sürü hâlinde)' : 'birileri';
        notes.push(`TAKİP: Peşine biri düşmüş! Arkanda ${who} izini sürüyor, ~${Math.max(1, Math.round(p.distKm))} km geride. (Gizli moda geçip izlerini örtebilir, bir yerleşime sığınabilir ya da pusu kurabilirsin.)`);
        progressChanged();
      }
    }
    if (p.distKm <= 0.3 && !w.busy) {
      end(null);
      // Yetişen takipten sonra bir süre yeni takip çıkmaz
      t.lastPursuitAt = now + 12 * HOUR;
      const enc = pursuitEncounter(p, economy);
      if (enc) return { notes, caught: p, encounter: enc };
      if (p.by === 'avci') return { notes, caught: p };
    }
  }
  return { notes };
}

function pursuitEncounter(p: Pursuit, economy: WorldEconomyState): Encounter | undefined {
  if (p.by === 'goblin') {
    const camp = economy.goblinCamps.find((x) => x.id === p.campId);
    if (!camp) return undefined;
    const e = goblinEncounter(camp);
    e.label = `${e.label}; izini sürüp sana yetiştiler`;
    return e;
  }
  if (p.by === 'kurt') {
    const g = economy.wildlifeGroups.find((x) => x.id === p.groupId && x.count > 0);
    const e = g ? beastEncounter(g) : null;
    if (e) e.label = `${e.label}; kokunu alıp peşinden gelmişler`;
    return e ?? undefined;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Başkalarının izleri (iz okuma: "ara iz")

function tripPos(economy: WorldEconomyState, id: string, now: number): { x: number; y: number; from: string } | null {
  const trip = economy.npcTravel?.[id];
  if (!trip) return null;
  const a = settlementCenter(trip.from);
  const b = settlementCenter(trip.to);
  if (!a || !b) return null;
  const f = Math.max(0, Math.min(1, (now - trip.since) / Math.max(1, trip.until - trip.since)));
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, from: trip.from };
}

/**
 * Hayvan dışındaki izler: goblinler, lonca partileri (elf üyeler sayılmaz), yolcular (elfler iz bırakmaz)
 * ve oyuncunun kendi peşindekileri. Başarılı iz okumada çağrılır.
 */
export function readOtherTracks(k: PlayerKnowledge, economy: WorldEconomyState, c: PlayerCharacter, now: number, rangeKm: number): string[] {
  const out: string[] = [];
  const lv = skillLevel(c, 'iz');
  const g = trailGround(economy, now);
  const rainy = economy.weather === 'rain' || economy.weather === 'storm';
  const range = rainy ? rangeKm * 0.6 : rangeKm;
  // Goblin avcıları kampın çevresinde dolaşır
  for (const camp of economy.goblinCamps) {
    if (camp.population <= 0) continue;
    const d = Math.hypot(camp.x - k.x, camp.y - k.y) * KM_PER_PX;
    if (d > range + 1.5 || d < 0.3) continue;
    out.push(`Küçük, çıplak ayak izleri ve sürüklenmiş dallar: ${lv >= 3 ? `${Math.max(2, Math.round(camp.population * 0.15))} kadar goblin` : 'birkaç küçük yaratık'}, ${directionLabel(camp.x - k.x, camp.y - k.y)} yönünden gelip gitmiş.`);
    break;
  }
  // Lonca partileri (yürüyüşte ya da dönüşte)
  for (const party of economy.guild?.parties ?? []) {
    if (party.status === 'idle' || party.status === 'recovering') continue;
    const d = Math.hypot(party.currentX - k.x, party.currentY - k.y) * KM_PER_PX;
    if (d > range) continue;
    const walkers = fitMembers(party).filter((m) => !isElf(m.race)).length;
    if (!walkers) continue;
    out.push(`Çizme ve nal izleri: ${lv >= 3 ? `${walkers} kişilik silahlı bir grup` : 'birkaç kişi'}, ${directionLabel(party.currentX - k.x, party.currentY - k.y)} yönüne${lv >= 5 ? `, ${party.status === 'returning' || party.status === 'retreating' ? 'dönüş yolunda, adımları ağır' : 'kararlı adımlarla ilerliyor'}` : ''}.`);
    break;
  }
  // Yolcular (elfler iz bırakmaz)
  let seen = 0;
  for (const id of Object.keys(economy.npcTravel ?? {})) {
    if (seen >= 1) break;
    const pos = tripPos(economy, id, now);
    if (!pos || pos.from === 'yesilkoru') continue;
    const d = Math.hypot(pos.x - k.x, pos.y - k.y) * KM_PER_PX;
    if (d > range) continue;
    seen++;
    out.push(`Yol kenarında tek bir yolcunun ayak izleri, ${directionLabel(pos.x - k.x, pos.y - k.y)} yönüne.`);
  }
  // Kendi peşindekiler: kendi izinin üstünde taze izler
  for (const p of trails(c).pursuits) {
    if (p.distKm > range + 1) continue;
    if (!p.known) {
      p.known = true;
      progressChanged();
    }
    out.push(`Geri dönüp baktığında kendi izlerinin üstünde taze izler var: ${p.by === 'kurt' ? 'kurt pençeleri' : p.by === 'goblin' ? 'küçük çıplak ayaklar' : 'ağır çizmeler'}; ~${Math.max(1, Math.round(p.distKm))} km geride biri peşinde.`);
  }
  if (out.length && g.word && lv >= 2) out.push(`Zemin: ${g.word}.`);
  return out;
}

// ---------------------------------------------------------------------------
// Anlatıcı özeti

export function describeTrails(c: PlayerCharacter, k: PlayerKnowledge, economy: WorldEconomyState, now: number): string[] {
  const t = trails(c);
  const lines: string[] = [];
  const makers = trailMakers(c);
  if (t.stealth) lines.push(`HAREKET: Gizli mod AÇIK (yavaş, yorucu; izler örtülüyor${t.hideLevel >= 8 ? ', çok iyi' : t.hideLevel >= 4 ? ', iyi' : ', zayıf'}). Kapatmak: {"tur": "gizli", "islem": "kapat"}.`);
  if (!k.currentSettlement) {
    if (makers === 0) lines.push('İZLER: Elf adımları iz bırakmaz.');
    else {
      const fresh = freshMarks(t, now);
      const g = trailGround(economy, now);
      if (fresh.length) {
        const last = fresh[fresh.length - 1];
        lines.push(`İZLER: ${makers > 1 ? `Partinin (${makers} kişi) izleri` : 'İzlerin'} ~${Math.round(Math.max(0, last.life - (now - last.at)))} dk daha okunur${g.word ? ` (${g.word})` : ''}.`);
      }
    }
  }
  const known = t.pursuits.filter((p) => p.known);
  if (known.length) lines.push(`PEŞİNDE (oyuncu biliyor): ${known.map((p) => `${p.name}, ~${Math.max(1, Math.round(p.distKm))} km geride`).join('; ')}.`);
  return lines;
}

/** Panel için kısa durum */
export function trailStatus(c: PlayerCharacter, k: PlayerKnowledge, economy: WorldEconomyState, now: number): { fresh: number | null; word: string; makers: number; pursuers: string[] } {
  const t = trails(c);
  const fresh = freshMarks(t, now);
  const last = fresh[fresh.length - 1];
  return {
    fresh: !k.currentSettlement && last ? Math.max(0, Math.round(last.life - (now - last.at))) : null,
    word: trailGround(economy, now).word,
    makers: trailMakers(c),
    pursuers: t.pursuits.filter((p) => p.known).map((p) => `${p.name} (~${Math.max(1, Math.round(p.distKm))} km)`),
  };
}
