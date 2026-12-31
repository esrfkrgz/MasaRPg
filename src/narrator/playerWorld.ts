import type { MergedMapZone } from '../cityPatch';
import {
  destroyGoblinCampByPlayer,
  pushWorldEvent,
  rescueCampCaptives,
  type SettlementId,
  type WorldEconomyState,
} from '../economySimulation';
import type { GameCalendarState } from '../gameTime';
import { KM_PER_PX } from '../mapGrid';
import { getZoneCenter, movePlayerTo, type PlayerKnowledge } from '../playerKnowledge';
import { addRumor } from '../rumorNetwork';
import { addReputation, addReputationScar, getReputation, getSettlementName, reputationLabel } from '../settlementPolitics';
import { WALLED_CITIES, type LandmarkId } from '../worldData';
import { abilityMod, carryLimit, gainXp, noteAbilityUse, rollBonus, type PlayerCharacter } from './character';
import type { Encounter } from './combat';
import { getEncounter } from './actions';
import { DEED_LABEL, type Deed } from './companions';
import { rollDie } from './dice';
import { formatMoney } from './items';
import type { NeedMods } from './needs';
import { soundEngine } from '../soundEngine';
import { setPlaceState } from './town';
import { getParty } from './party';
import { getMemoryStore } from './personalMemory';
import { getNpcProfile, rememberNpc } from '../npcLife';
import { addBounty, bountyIn, countDeed, hasPerk, mainTitle, prog, shiftFaction, type TitleDef } from './skills';

/**
 * Oyuncunun dünyayla bağı: yaptıklarının ün ve söylenti olarak yayılması, dövüş sonrası
 * dünyaya etkiler (kulak, ganimet, esir kurtarma, kampın dağılması), ağır yenilginin
 * sonuçları (esir düşmek, bulunup taşınmak), esaret, beden (iyileşme, açlıktan can kaybı,
 * soğuk ve eşyaların etkisi).
 */

const DAY = 24 * 60;
const CIVILIZED: SettlementId[] = ['altinova', 'yesilkoru', 'camliyuva', 'basakbuku', 'sogutcay'];

// ---------------------------------------------------------------------------
// Yardımcılar

export interface WorldCtx {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  zones: MergedMapZone[];
  character: PlayerCharacter;
  minutes: number;
}

/** En yakın yerleşim ve uzaklığı (km) */
export function nearestSettlement(k: PlayerKnowledge, zones: MergedMapZone[]): { sid: SettlementId; km: number; x: number; y: number } | null {
  if (k.currentSettlement && CIVILIZED.includes(k.currentSettlement)) {
    const z = zones.find((zz) => zz.city?.id === k.currentSettlement);
    const c = z ? getZoneCenter(z) : { x: k.x, y: k.y };
    return { sid: k.currentSettlement, km: 0, x: c.x, y: c.y };
  }
  let best: { sid: SettlementId; km: number; x: number; y: number } | null = null;
  for (const z of zones) {
    const sid = z.city?.id as SettlementId | undefined;
    if (!sid || !CIVILIZED.includes(sid)) continue;
    const c = getZoneCenter(z);
    const km = Math.hypot(c.x - k.x, c.y - k.y) * KM_PER_PX;
    if (!best || km < best.km) best = { sid, km, x: c.x, y: c.y };
  }
  return best;
}

/** Söylentilerde oyuncu nasıl anılır: ünlüyse adıyla, değilse görünüşüyle */
export function actorLabel(c: PlayerCharacter, economy: WorldEconomyState, sid: SettlementId | null): string {
  const rep = sid ? getReputation(economy, sid) : 0;
  const title = mainTitle(c);
  if (title) return `"${title}" denen ${c.name}`;
  if (Math.abs(rep) >= 25 || (c.level ?? 1) >= 4) return `${c.name} adındaki yabancı`;
  return c.gender === 'kadın' ? 'yabancı bir kadın' : 'yabancı bir adam';
}

function repNote(economy: WorldEconomyState, sid: SettlementId, before: number): string | null {
  const after = getReputation(economy, sid);
  const a = reputationLabel(before).label;
  const b = reputationLabel(after).label;
  if (a === b) return null;
  return `ÜN: ${getSettlementName(sid)} halkının gözünde artık "${b}" biri sayılıyorsun.`;
}

/** Ünü değiştir; etiket değiştiyse anlatıcıya not döner */
export function shiftReputation(economy: WorldEconomyState, sid: SettlementId | null, d: number): string | null {
  if (!sid || !CIVILIZED.includes(sid) || !d) return null;
  const before = getReputation(economy, sid);
  addReputation(economy, sid, d);
  return repNote(economy, sid, before);
}

// ---------------------------------------------------------------------------
// Davranışlar → ün ve söylenti

const DEED_REP: Record<Deed, number> = {
  yardim: 3,
  comertlik: 2,
  merhamet: 2,
  soz_tutmak: 2,
  kibarlik: 1,
  cesaret: 1,
  acgozluluk: -1,
  yalan: -1,
  kabalik: -1,
  korkaklik: -1,
  soz_bozmak: -3,
  kanun_cignemek: -4,
  zorbalik: -4,
  hirsizlik: -5,
  acimasizlik: -5,
  masuma_zarar: -8,
};

const DEED_RUMOR: Partial<Record<Deed, string>> = {
  yardim: 'birine karşılıksız yardım etmiş',
  comertlik: 'yoksullara cömert davranmış',
  merhamet: 'düşmanına bile merhamet göstermiş',
  soz_tutmak: 'verdiği sözü tutmuş',
  cesaret: 'kimsenin yapamadığını göze almış',
  hirsizlik: 'hırsızlık yapmış',
  zorbalik: 'zayıflara zorbalık etmiş',
  acimasizlik: 'acımasızca kan dökmüş',
  masuma_zarar: 'masum birine zarar vermiş',
  kanun_cignemek: 'kanunu çiğnemiş',
  soz_bozmak: 'sözünü bozmuş',
};

/** Yeni unvan: söylenti olur, yerleşimde ozanlar türküsünü yakar (fiyatlara kalıcı iz) */
export function announceTitle(t: TitleDef, w: WorldCtx): string {
  const near = nearestSettlement(w.k, w.zones);
  const sid = near && near.km <= 15 ? near.sid : null;
  if (sid && CIVILIZED.includes(sid)) {
    addRumor(w.economy, {
      topic: 'stranger_title',
      origin: sid,
      at: w.minutes,
      subjectId: `oyuncu:unvan:${t.id}`,
      place: getSettlementName(sid),
      actor: w.character.name,
      what: t.label,
      lifeDays: 60,
      rep: t.fear ? -3 : 3,
    });
    prog(w.character).marks.push({ sid, text: t.fear ? `${getSettlementName(sid)} halkı "${t.label}" adını fısıltıyla anıyor` : `${getSettlementName(sid)} ozanları "${t.label}" türküsünü söylüyor`, price: t.price ?? 0, at: w.minutes });
  }
  return `UNVAN: Artık halk sana "${t.label}" diyor; adın söylentiyle yayılacak (${t.attitude}).`;
}

/** Kötülüklerin bedeli: kelle ve fraksiyonlar */
const DEED_BOUNTY: Partial<Record<Deed, number>> = { hirsizlik: 200, kanun_cignemek: 150, acimasizlik: 300, masuma_zarar: 500, zorbalik: 100 };
const DEED_FACTION: Partial<Record<Deed, [import('./skills').FactionId, number][]>> = {
  hirsizlik: [['karaborsa', 4], ['tuccarlar', -6]],
  kanun_cignemek: [['karaborsa', 4], ['soylular', -5]],
  masuma_zarar: [['soylular', -8]],
  acimasizlik: [['karaborsa', 2]],
  yardim: [['soylular', 1]],
  comertlik: [['tuccarlar', 1]],
  soz_tutmak: [['tuccarlar', 2]],
  soz_bozmak: [['tuccarlar', -4]],
};

/** Anlatıcı dürüst konuşmayı "söz tutmak" sanabiliyor: verilmiş bir söz yoksa sayılmaz */
export function plausibleDeeds(deeds: Deed[]): Deed[] {
  const promised = Object.values(getParty().companions).some((c) => c.promised) || Object.values(getMemoryStore()).some((l) => l.some((m) => m.kind === 'soz'));
  // Merhamet ancak karşısında bir düşman varken olur; bir tanıdığın hâlini sormak düşmana merhamet değildir
  const foe = !!getEncounter()?.hostile || (getEncounter()?.foes.length ?? 0) > 0;
  return deeds.filter((d) => (promised || (d !== 'soz_tutmak' && d !== 'soz_bozmak')) && (foe || d !== 'merhamet'));
}

/**
 * Anlatıcının bildirdiği davranışlar: yerleşimde ya da yakınındaysa tanıklar olur, ün değişir
 * ve belirgin bir iyilik ya da kötülük söylentiye dönüşüp yayılır.
 */
export function applyDeedsToWorld(deeds: Deed[], w: WorldCtx): string[] {
  const notes: string[] = [];
  const near = nearestSettlement(w.k, w.zones);
  if (!near || near.km > 3) return notes; // ıssız yerde tanık yok (yoldaşlar ayrıca tepki verir)
  const uniq = [...new Set(deeds)];
  let sum = 0;
  let best: Deed | null = null;
  let worst: Deed | null = null;
  for (const d of uniq) {
    const v = DEED_REP[d] ?? 0;
    sum += v;
    if (v > 0 && (!best || v > DEED_REP[best])) best = d;
    if (v < 0 && (!worst || v < DEED_REP[worst])) worst = d;
  }
  // Şehrin dışında daha az tanık
  const scale = near.km === 0 ? 1 : 0.5;
  const d = Math.max(-10, Math.min(6, Math.round(sum * scale)));
  const rn = shiftReputation(w.economy, near.sid, d);
  if (rn) notes.push(rn);
  // Fraksiyonlar ve kelle (yalnızca tanıklı yerde)
  for (const dd of uniq) {
    for (const [f, v] of DEED_FACTION[dd] ?? []) {
      const fn = shiftFaction(w.character, f, v * scale);
      if (fn) notes.push(fn);
    }
    const b = DEED_BOUNTY[dd];
    if (b && CIVILIZED.includes(near.sid)) notes.push(addBounty(w.character, near.sid, Math.round(b * scale), DEED_LABEL[dd], w.minutes));
    if ((DEED_REP[dd] ?? 0) <= -4) {
      const t = countDeed(w.character, 'kotu');
      if (t) notes.push(announceTitle(t, w));
    }
  }
  // Ağır kötülük kalıcı leke bırakır: ün sonradan ne kadar iyilik yapılsa da eski tavanına çıkamaz
  if (worst && DEED_REP[worst] <= -3 && CIVILIZED.includes(near.sid)) {
    addReputationScar(w.economy, near.sid, Math.abs(DEED_REP[worst]) * scale * 1.5);
    notes.push(`${getSettlementName(near.sid)} bunu kolay unutmayacak; bu iş adına kalıcı bir leke oldu.`);
  }
  const pick = worst && DEED_REP[worst] <= -3 ? worst : best && DEED_REP[best] >= 2 ? best : null;
  if (pick && DEED_RUMOR[pick]) {
    addRumor(w.economy, {
      topic: DEED_REP[pick] > 0 ? 'stranger_good' : 'stranger_bad',
      origin: near.sid,
      at: w.minutes,
      subjectId: `oyuncu:${pick}`,
      place: getSettlementName(near.sid),
      actor: actorLabel(w.character, w.economy, near.sid),
      what: DEED_RUMOR[pick],
      lifeDays: DEED_REP[pick] <= -5 ? 30 : 15,
      rep: d,
    });
    notes.push(`TANIKLAR: ${DEED_LABEL[pick]} görüldü; ${getSettlementName(near.sid)} ahalisi bunu konuşacak.`);
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Dövüşten sonra

const BEAST_XP: Record<string, number> = { kurt: 30, ayı: 90, vaşak: 20, 'yaban domuzu': 25 };

export interface AfterCombat {
  notes: string[];
  /** Ek geçen süre (bayılma, taşınma) */
  minutes: number;
}

export function afterCombat(e: Encounter, won: boolean, w: WorldCtx): AfterCombat {
  const { character: c, economy, k } = w;
  const notes: string[] = [];
  let minutes = 0;
  const dead = e.foes.filter((f) => f.state === 'öldü');
  const near = nearestSettlement(k, w.zones);
  const witnessed = !!near && near.km <= 15;

  // Deneyim
  let xp = 0;
  for (const f of dead) {
    const base = f.name.replace(/ \d+$/, '');
    xp += e.kind === 'goblin' ? (f.maxHp > 10 ? 80 : 20) : BEAST_XP[base] ?? 20;
  }
  if (won) xp += 10;
  notes.push(...gainXp(c, xp, 'dövüşlerden öğrendiklerin'));
  // Unvan sayaçları
  const titleCounts: [string, number][] = [];
  if (e.kind === 'goblin') titleCounts.push(['goblin', dead.length]);
  if (e.kind === 'beast') {
    const bears = dead.filter((f) => /ayı|pençe|göz/i.test(f.name)).length;
    titleCounts.push(['ayi', bears], ['yirtici', dead.length - bears]);
  }
  for (const [key, n] of titleCounts) {
    if (n <= 0) continue;
    const t = countDeed(c, key, n);
    if (t) notes.push(announceTitle(t, w));
  }
  // Ödül avcıları: yenersen kelle kalır ama korkarlar; yenilirsen cezayı kesenden alırlar
  if (e.bounty) {
    if (won) notes.push('Ödül avcıları dağıldı; ama başındaki ödül duruyor, başkaları da gelecek.');
    else if (e.playerDown) {
      const sid = e.bounty;
      const due = bountyIn(c, sid);
      const took = Math.min(c.money, due);
      c.money -= took;
      prog(c).bounties = prog(c).bounties.filter((b) => b.sid !== sid);
      notes.push(`Ödül avcıları seni bağlayıp ${getSettlementName(sid as SettlementId)} muhafızlarına teslim etti; kesenden ${formatMoney(took)} ceza alındı, kellen düştü. Bir gece zindanda kaldın.`);
      e.rescuedBy = 'muhafızlar';
      minutes += 12 * 60;
    }
  }

  if (e.kind === 'goblin') {
    const goblins = dead.filter((f) => f.maxHp <= 10).length;
    if (goblins && !e.playerDown) {
      c.goblinEars = (c.goblinEars ?? 0) + goblins;
      notes.push(`${goblins} goblin kulağı kestin (Maceracılar Loncası her birine ödül verir; toplam ${c.goblinEars}).`);
    }
    const camp = e.campId != null ? economy.goblinCamps.find((x) => x.id === e.campId) : undefined;
    if (camp && won && e.raid) {
      // Baskın kazanıldı: ganimet ve esirler
      // Esirken alınan eşyalar bu kamptaysa geri alınır
      if (c.lostGear && c.lostGear.campId === camp.id) {
        const g = c.lostGear;
        c.lostGear = undefined;
        const room = Math.max(0, carryLimit(c) - c.inventory.length);
        const back = g.items.slice(0, room);
        c.inventory.push(...back);
        if (g.armor && !c.armor) c.armor = g.armor;
        notes.push(
          `Yağma yığınında kendi eşyalarını buldun${back.length ? `: ${back.length} eşya` : ''}${g.armor ? `${back.length ? ' ve' : ':'} zırhın` : ''}${g.items.length > back.length ? ` (${g.items.length - back.length} tanesine yerin yetmedi)` : ''}.`
        );
      }
      const loot = Math.min(800, Math.round(camp.lootCopper * 0.4));
      if (loot > 0) {
        camp.lootCopper -= loot;
        c.money += loot;
        notes.push(`Kampın yağma yığınından ${loot} bakır değerinde sikke ve eşya topladın.`);
      }
      const freed = rescueCampCaptives(economy, camp.id, Math.min(camp.captives, 2 + goblins), actorLabel(c, economy, camp.nearestCityId));
      if (freed > 0) {
        notes.push(`${freed} esiri çözdün; ${getSettlementName(camp.nearestCityId)} yerleşimine dönüyorlar.`);
        const rn = shiftReputation(economy, camp.nearestCityId, Math.min(12, freed * 2));
        if (rn) notes.push(rn);
        addRumor(economy, {
          topic: 'stranger_rescue',
          origin: camp.nearestCityId,
          at: w.minutes,
          truthCount: freed,
          subjectId: `kurtarma:${camp.id}`,
          place: camp.name,
          actor: actorLabel(c, economy, camp.nearestCityId),
          lifeDays: 30,
          rep: Math.min(12, freed * 2),
        });
        notes.push(...gainXp(c, freed * 15, 'esirleri kurtarmak'));
      }
    }
    // Baskın kazanıldı ve kampta az goblin kaldıysa kalanlar dağılır; kalabalık kampın gözü korkar
    if (camp && won && e.raid && camp.population > 0) {
      if (camp.population <= 8) {
        notes.push(`Kaçan goblinler geri dönmedi; kampta kalan ${camp.population} goblin de dağılıp gitti.`);
        camp.population = 0;
      } else {
        camp.aggression = Math.max(0, (camp.aggression ?? 50) - 25);
        camp.stage = 'steal';
        notes.push(`Kampta hâlâ ${camp.population} kadar goblin var ama gözleri korktu; bir süre köylere saldırmaya cesaret edemezler.`);
      }
    }
    if (camp && camp.population <= 0) {
      const note = destroyGoblinCampByPlayer(economy, camp.id, actorLabel(c, economy, camp.nearestCityId));
      notes.push(`Kampta (${camp.name}) ayakta goblin kalmadı; kamp dağıldı.${note ? ` ${note}` : ''}`);
      const rn = shiftReputation(economy, camp.nearestCityId, 10);
      if (rn) notes.push(rn);
      notes.push(...gainXp(c, 120, 'bir goblin kampını dağıtmak'));
    }
    if (goblins >= 2 && witnessed && near) {
      addRumor(economy, {
        topic: 'stranger_goblins',
        origin: near.sid,
        at: w.minutes,
        truthCount: goblins,
        subjectId: `oyuncu:goblin:${e.campId ?? 'x'}`,
        place: camp?.regionLabel ?? getSettlementName(near.sid),
        actor: actorLabel(c, economy, near.sid),
        lifeDays: 20,
        rep: Math.min(6, goblins),
      });
      const rn = shiftReputation(economy, near.sid, Math.min(6, goblins));
      if (rn) notes.push(rn);
    }
  } else if (e.kind === 'beast' && dead.length) {
    const what = dead[0].name.replace(/ \d+$/, '');
    if (witnessed && near && /kurt|ayı|vaşak/.test(what)) {
      addRumor(economy, {
        topic: 'stranger_beast',
        origin: near.sid,
        at: w.minutes,
        subjectId: `oyuncu:av:${e.groupId ?? what}`,
        place: getSettlementName(near.sid),
        actor: actorLabel(c, economy, near.sid),
        what: `${dead.length > 1 ? `${dead.length} ${what}` : `bir ${what}`} öldürmüş`,
        lifeDays: 15,
        rep: what === 'ayı' ? 4 : 2,
      });
      const rn = shiftReputation(economy, near.sid, what === 'ayı' ? 4 : 2);
      if (rn) notes.push(rn);
    }
    // Lonca ilanı: yırtıcı avı
    const pg = economy.playerGuild;
    if (pg?.activeQuestId != null && /kurt|ayı|vaşak/.test(what)) {
      const q = economy.guild.quests.find((x) => x.id === pg.activeQuestId);
      if (q && q.kind === 'forest_beast' && Math.hypot(q.targetX - k.x, q.targetY - k.y) * KM_PER_PX <= 5) {
        pg.slain = (pg.slain ?? 0) + dead.length;
        notes.push('LONCA: ilandaki yırtıcıyı öldürdün; Altınova\'daki lonca masasına haber verebilirsin.');
      }
    }
  }

  // Ağır yenilgi: yoldaş kurtarmadıysa
  if (e.playerDown && !e.rescuedBy) {
    const out = defeatAftermath(e, w);
    notes.push(...out.notes);
    minutes += out.minutes;
  }
  return { notes, minutes };
}

/** Yere serildin ve kimse seni çekip çıkarmadı: esir düşmek, bulunmak ya da yaralı uyanmak */
function defeatAftermath(e: Encounter, w: WorldCtx): AfterCombat {
  const { character: c, economy, k } = w;
  const camp = e.campId != null ? economy.goblinCamps.find((x) => x.id === e.campId) : undefined;
  if (e.kind === 'goblin' && camp && rollDie(100) <= 60) {
    // Esir: goblinler her şeyi alır; eşyalar kampın yağma yığınına gider (kamp basılırsa geri alınabilir)
    c.lostGear = { campId: camp.id, items: [...c.inventory], money: c.money, armor: c.armor };
    camp.lootCopper += c.money;
    c.inventory.length = 0;
    c.money = 0;
    c.armor = undefined;
    c.captive = { campId: camp.id, campName: camp.name, since: w.minutes, x: camp.x, y: camp.y, attempts: 0 };
    movePlayerTo(k, camp.x, camp.y, w.zones, economy);
    k.knownCamps.add(camp.id);
    camp.captives += 1;
    return {
      notes: [
        `ESİR DÜŞTÜN: Goblinler seni ölü sanmadı; ellerini bağlayıp kamplarına (${camp.name}) sürüklediler. Kafesli bir çukurda, başka esirlerin yanında uyandın. Üzerinde hiçbir şey yok. Kaçmayı deneyebilir, goblinlerle konuşabilir ya da kurtarılmayı bekleyebilirsin.`,
      ],
      minutes: 240,
    };
  }
  const near = nearestSettlement(k, w.zones);
  if (near && near.km > 0 && near.km <= 8 && rollDie(100) <= 55) {
    movePlayerTo(k, near.x, near.y, w.zones, economy);
    const city = WALLED_CITIES.find((x) => x.id === near.sid);
    const lm: LandmarkId | undefined =
      (city?.landmarks.find((l) => l.id === 'infirmary')?.id as LandmarkId | undefined) ??
      (city?.landmarks.find((l) => l.id === 'tavern')?.id as LandmarkId | undefined);
    if (lm) setPlaceState({ sid: near.sid, id: lm });
    c.hp = Math.max(c.hp, 3);
    const lost = e.kind === 'goblin' || e.kind === 'kisi' ? robbedPurse(c, camp) : '';
    return {
      notes: [
        `BULUNDUN: Yoldan geçen biri seni baygın buldu ve ${getSettlementName(near.sid)} yerleşimine taşıdı. ${lm === 'infirmary' ? 'Şifahanede' : 'Handa'} bir yatakta uyandın; yaraların sarılmış (can ${c.hp}/${c.maxHp}). Eşyaların yanında.${lost}`,
      ],
      minutes: 360,
    };
  }
  // Ölü sanıldın: eşyaların üzerinde kalır; goblinler yalnızca kesene el atmış olabilir
  const lost = e.kind === 'goblin' || e.kind === 'kisi' ? robbedPurse(c, camp) : '';
  if (e.kind === 'kisi')
    return { notes: [`Seni yere serip bıraktılar; uyandığında saatler geçmişti, her yerin ağrıyor. Eşyaların üzerinde.${lost}`], minutes: 180 };
  return {
    notes: [
      e.kind === 'goblin'
        ? `Goblinler seni ölü sanıp bıraktı; uyandığında saatler geçmişti, her yerin ağrıyor. Eşyaların ve zırhın üzerinde.${lost}`
        : 'Hayvan seni bırakıp gitti; uyandığında saatler geçmişti, her yerin ağrıyor. Eşyaların üzerinde.',
    ],
    minutes: 180,
  };
}

/** Ölü sanılınca goblinler yalnızca keseyi karıştırır: paranın yarısı gider */
function robbedPurse(c: PlayerCharacter, camp?: { lootCopper: number }): string {
  if (c.money <= 0) return '';
  const took = Math.ceil(c.money / 2);
  c.money -= took;
  if (camp) camp.lootCopper += took;
  return ` Ama kesen hafiflemiş: paranın yarısını almışlar (${formatMoney(took)}).`;
}

// ---------------------------------------------------------------------------
// Esaret

export function isCaptive(c: PlayerCharacter): boolean {
  return !!c.captive;
}

export interface CaptiveResult {
  minutes: number;
  text: string;
  diceLogs: { text: string; success: boolean }[];
}

function freeFromCamp(w: WorldCtx, how: string): string {
  const cap = w.character.captive!;
  w.character.captive = undefined;
  const camp = w.economy.goblinCamps.find((x) => x.id === cap.campId);
  if (camp && camp.captives > 0) camp.captives -= 1;
  // Kamptan biraz uzaklaşmış olarak
  const ang = rollDie(360) * (Math.PI / 180);
  const off = 0.8 / KM_PER_PX;
  movePlayerTo(w.k, cap.x + Math.cos(ang) * off, cap.y + Math.sin(ang) * off, w.zones, w.economy);
  return how;
}

/** Esirken "kac" ya da "konus" */
export function resolveCaptiveAction(tur: 'kac' | 'konus', w: WorldCtx): CaptiveResult {
  const c = w.character;
  const cap = c.captive!;
  const logs: CaptiveResult['diceLogs'] = [];
  const night = (() => {
    const h = Math.floor((w.minutes % DAY) / 60);
    return h >= 21 || h < 5;
  })();
  if (tur === 'kac') {
    const useStr = abilityMod(c.abilities.guc) > abilityMod(c.abilities.ceviklik);
    const mod = (useStr ? abilityMod(c.abilities.guc) : abilityMod(c.abilities.ceviklik)) + rollBonus(c);
    noteAbilityUse(c, useStr ? 'guc' : 'ceviklik');
    // Kamp kalabalıksa ya da hobgoblin varsa nöbet sıkı; son denemenin üstünden az zaman geçtiyse göz üstünde
    const camp = w.economy.goblinCamps.find((x) => x.id === cap.campId);
    const watched = cap.lastTry != null && w.minutes - cap.lastTry < 12 * 60;
    const dc =
      18 +
      (camp?.hasHobgoblin ? 1 : 0) +
      ((camp?.population ?? 0) >= 25 ? 1 : 0) +
      (watched ? 4 : 0) -
      (night ? 2 : 0) -
      Math.min(2, Math.floor(cap.attempts / 2));
    cap.lastTry = w.minutes;
    const r = rollDie(20);
    const ok = r === 20 || (r !== 1 && r + mod >= dc);
    logs.push({ text: `Kaçış (esaret): d20 = ${r} ${mod >= 0 ? '+' : ''}${mod} → ${r + mod} / ${dc} · ${ok ? 'kurtuldun' : 'yakalandın'}${watched ? ' (nöbetçiler gözünü senden ayırmıyor)' : ''}`, success: ok });
    if (ok) {
      const t = freeFromCamp(w, `Bağlarını gevşetip ${night ? 'karanlıktan yararlanarak' : 'nöbetçinin dalgınlığından yararlanarak'} kamptan sıvıştın. Kamp yaklaşık 1 km gerinde kaldı.`);
      const xp = gainXp(c, 40, 'esaretten kaçmak');
      return { minutes: 30, text: `KAÇIŞ (motor): ${t} ${xp.join(' ')}`, diceLogs: logs };
    }
    cap.attempts++;
    c.hp = Math.max(1, c.hp - rollDie(3));
    return {
      minutes: 60,
      text: `KAÇIŞ (motor): Bağlarından kurtulmaya çalışırken yakalandın; goblinler seni dövüp daha sıkı bağladı (can ${c.hp}/${c.maxHp}). Bir süre gözleri üzerinde olacak; yarım gün geçmeden yeniden denemek çok zor. Gece daha kolay.`,
      diceLogs: logs,
    };
  }
  const mod = abilityMod(c.abilities.karizma) + rollBonus(c);
  noteAbilityUse(c, 'karizma');
  const r = rollDie(20);
  const talkedRecently = cap.lastTalk != null && w.minutes - cap.lastTalk < DAY;
  cap.lastTalk = w.minutes;
  const tdc = talkedRecently ? 23 : 19;
  const ok = r === 20 ? !talkedRecently : r !== 1 && r + mod >= tdc;
  logs.push({ text: `Goblinleri ikna: d20 = ${r} ${mod >= 0 ? '+' : ''}${mod} → ${r + mod} / ${tdc} · ${ok ? 'başarı' : 'başarısızlık'}`, success: ok });
  if (ok) {
    const t = freeFromCamp(w, 'Goblinleri, seni salarlarsa köylerden onlara erzak getireceğine inandırdın (ya da başlarına bela olacağına). Kıkırdayarak ipini kestiler ve seni ormana kovaladılar.');
    return { minutes: 20, text: `KONUŞMA (motor): ${t}`, diceLogs: logs };
  }
  return { minutes: 10, text: 'KONUŞMA (motor): Goblinler seninle alay etti, yüzüne tükürdü; seni salmaya niyetleri yok.', diceLogs: logs };
}

/** Esaret sürerken her saat: kamp dağıldıysa ya da lonca/devriye geldiyse kurtulursun */
export function stepCaptivity(w: WorldCtx, hours: number): string | null {
  const cap = w.character.captive;
  if (!cap) return null;
  const camp = w.economy.goblinCamps.find((x) => x.id === cap.campId);
  if (!camp) {
    return freeFromCamp(w, 'KURTULDUN: Kamp basıldı; maceracılar esirlerin iplerini kesti. Sen de serbestsin.');
  }
  // Goblinler esirlerini ölmeyecek kadar besler
  w.character.needs.susuzluk = Math.min(w.character.needs.susuzluk, 80);
  w.character.needs.aclik = Math.min(w.character.needs.aclik, 85);
  const p = (camp.nearestCityDistKm < 20 ? 0.006 : 0.002) * hours;
  if (rollDie(100000) <= p * 100000) {
    return freeFromCamp(w, `KURTULDUN: Gece yarısı kampa bir devriye baskın yaptı; kargaşada iplerini kesen bir asker seni ormana itti: "Koş!" ${getSettlementName(camp.nearestCityId)} yönüne kaçabilirsin.`);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Beden: iyileşme, açlıktan can kaybı, soğuk ve eşyalar

export interface BodyEnv {
  activity: 'idle' | 'walk' | 'rest' | 'sleep';
  cal: GameCalendarState;
  weather: 'clear' | 'rain' | 'storm' | 'snow';
  /** Handa, tuttuğun odada mısın */
  inLodging: boolean;
  /** Bir yerleşimin içinde misin (çatı altı) */
  indoors: boolean;
}

function hasCloak(c: PlayerCharacter): boolean {
  return /pelerin/.test(c.clothing);
}
function hasItem(c: PlayerCharacter, re: RegExp): boolean {
  return c.inventory.some((i) => re.test(i));
}

/** İhtiyaç artış çarpanları ve dinlenmenin verimi */
export function bodyMods(c: PlayerCharacter, env: BodyEnv): { mods: NeedMods; recovery: number; coldNote: string | null } {
  const { cal, weather } = env;
  const mods: NeedMods = { aclik: 1, susuzluk: 1, yorgunluk: 1 };
  let recovery = 1;
  let coldNote: string | null = null;
  const cold = !env.indoors && (weather === 'snow' || cal.season === 'winter' || (cal.phase === 'night' && cal.season !== 'summer'));
  if (cold) {
    // Pelerin soğuğu keser; battaniye uykuda, ateş (çakmak takımı + odun) kampta işe yarar
    let warmth = hasCloak(c) ? 0.6 : 0;
    const resting = env.activity === 'sleep' || env.activity === 'rest';
    if (resting && hasItem(c, /battaniye/)) warmth += 0.5;
    if (resting && hasItem(c, /çakmak takımı/) && hasItem(c, /değnek|odun|dal/)) warmth += 0.5;
    warmth = Math.min(1, warmth);
    mods.aclik! *= 1 + 0.3 * (1 - warmth);
    mods.yorgunluk! *= 1 + 0.15 * (1 - warmth);
    if (env.activity === 'sleep') recovery *= 0.7 + 0.3 * warmth;
    if (warmth < 0.5 && env.activity === 'sleep') coldNote = 'Soğuk iliklerine işledi; titreyerek, bölük pörçük uyudun.';
  }
  if (!env.indoors && cal.season === 'summer' && cal.phase === 'day' && weather === 'clear') {
    mods.susuzluk! *= 1.5;
    mods.yorgunluk! *= 1.2;
  }
  if (!env.indoors && (weather === 'rain' || weather === 'storm')) {
    mods.yorgunluk! *= weather === 'storm' ? 1.3 : 1.15;
    mods.susuzluk! *= 0.8;
    if (env.activity === 'sleep') recovery *= hasCloak(c) || hasItem(c, /battaniye/) ? 0.9 : 0.75;
  }
  if (env.inLodging) recovery *= 1.4;
  // Yol bilen: gücünü idareli kullanır, yürürken daha yavaş yorulur
  if (env.activity === 'walk' && hasPerk(c, 'yol_bilen')) mods.yorgunluk! *= 0.75;
  return { mods, recovery, coldNote };
}

/**
 * Can: uykuda ve dinlenirken yavaşça iyileşir (handa daha çabuk), açlık ya da susuzluk
 * dayanılmazsa iyileşme durur ve can azalır. Not dönerse anlatıcıya bildirilir.
 */
export function stepHealth(c: PlayerCharacter, minutes: number, env: BodyEnv, now: number): string | null {
  const h = minutes / 60;
  if (c.lodging && c.lodging.until < now) c.lodging = undefined;
  const starving = c.needs.aclik >= 100;
  const parched = c.needs.susuzluk >= 100;
  if (starving || parched) {
    c.starveAcc = (c.starveAcc ?? 0) + h * ((parched ? 0.5 : 0) + (starving ? 0.25 : 0));
    if (c.starveAcc >= 1) {
      const lost = Math.floor(c.starveAcc);
      c.starveAcc -= lost;
      const before = c.hp;
      c.hp = Math.max(1, c.hp - lost);
      if (c.hp < before) {
        return c.hp <= 1
          ? `${parched ? 'Susuzluk' : 'Açlık'} seni tüketti; ayakta duracak hâlin kalmadı (can ${c.hp}/${c.maxHp}). Hemen ${parched ? 'su' : 'yiyecek'} bulmalısın.`
          : `${parched ? 'Susuzluktan' : 'Açlıktan'} bedenin zayıflıyor (can ${c.hp}/${c.maxHp}).`;
      }
    }
    return null;
  }
  if (c.hp >= c.maxHp || c.needs.aclik >= 90 || c.needs.susuzluk >= 90) return null;
  const rate = env.activity === 'sleep' ? (env.inLodging ? 1 : 0.5) : env.activity === 'rest' ? 0.2 : 0.04;
  c.healAcc = (c.healAcc ?? 0) + rate * h * (c.captive ? 0.3 : 1);
  if (c.healAcc >= 1) {
    const gain = Math.floor(c.healAcc);
    c.healAcc -= gain;
    c.hp = Math.min(c.maxHp, c.hp + gain);
    if (c.hp === c.maxHp) return `Yaraların kapandı; kendini yeniden sağlam hissediyorsun (can ${c.hp}/${c.maxHp}).`;
  }
  return null;
}

/** Sargı ya da merhem kullanmak */
export function resolveUseItem(c: PlayerCharacter, want: string, findHeal: (want: string) => { name: string; heal: [number, number, number] } | null): CaptiveResult {
  const item = findHeal(want);
  if (!item) return { minutes: 1, text: `KULLANMA (motor): Üzerinde kullanılabilecek "${want}" yok.`, diceLogs: [] };
  const idx = c.inventory.indexOf(item.name);
  if (idx < 0) return { minutes: 1, text: `KULLANMA (motor): Üzerinde ${item.name} yok.`, diceLogs: [] };
  if (c.hp >= c.maxHp) return { minutes: 1, text: 'KULLANMA (motor): Yaran yok; boşa harcamadın.', diceLogs: [] };
  c.inventory.splice(idx, 1);
  const [n, d, b] = item.heal;
  let t = b;
  for (let i = 0; i < n; i++) t += rollDie(d);
  const before = c.hp;
  c.hp = Math.min(c.maxHp, c.hp + Math.max(1, t));
  soundEngine.playSfx('heal');
  return { minutes: 10, text: `KULLANMA (motor): ${item.name} ile yaralarını sardın (can ${before} → ${c.hp}/${c.maxHp}).`, diceLogs: [] };
}

// ---------------------------------------------------------------------------
// Partideki sakinler: simülasyonda "yolda" sayılır, ayrılınca güven ve anı geri yazılır

export function syncPartyResidents(economy: WorldEconomyState, now: number) {
  const party = getParty();
  if (!economy.withPlayer) economy.withPlayer = {};
  const wp = economy.withPlayer;
  const inParty = new Set<string>();
  for (const c of Object.values(party.companions)) {
    if (!c.residentId) continue;
    if (c.status === 'partide') {
      inParty.add(c.residentId);
      if (wp[c.residentId] == null) wp[c.residentId] = now;
    } else if (c.status === 'oldu' && !economy.npcFlags?.[c.residentId]?.inactive) {
      if (!economy.npcFlags) economy.npcFlags = {};
      economy.npcFlags[c.residentId] = { text: 'oyuncuyla yolculukta öldü', inactive: true, at: now };
      const p = getNpcProfile(c.residentId);
      if (p) pushWorldEvent(economy, 'npc', now, `${p.short} yolda öldü`, `${p.short}, yanına katıldığı yabancıyla yolculuk ederken hayatını kaybetti.`, p.settlementId);
    }
  }
  for (const id of Object.keys(wp)) {
    if (inParty.has(id)) continue;
    const since = wp[id];
    delete wp[id];
    const c = Object.values(party.companions).find((x) => x.residentId === id);
    const n = economy.npcs?.[id];
    if (c && n) {
      n.trust = Math.max(-100, Math.min(100, Math.round((n.trust + c.trust * 2) / 3)));
      const days = Math.max(1, Math.round((now - since) / DAY));
      rememberNpc(n, now, `${days} gün boyunca yabancıyla yol arkadaşlığı yaptı ve evine döndü.`, 3, true);
    }
  }
}
