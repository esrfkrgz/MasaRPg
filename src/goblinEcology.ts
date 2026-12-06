import type {
  GoblinCampState,
  SettlementId,
  WorldEconomyState,
  WorldEventKind,
} from './economySimulation';
import type { SeasonId } from './gameTime';
import { hexDistanceKm } from './mapGrid';
import { getCampRaidTargets, getEligibleGoblinCampHexes, GOBLIN_CAMP_SORTIE_RADIUS_KM } from './goblinCampGeo';
import { tallyWildlifeLoss } from './ecologySim';
import { addRumor } from './rumorNetwork';

/**
 * Goblin kamplarının davranış ekolojisi (deterministik, `nextRand` kullanmaz).
 *
 * Aşamalar (geri dönüşlü, eşikli):
 *   steal       → geceleri ağıllardan hayvan / sürüden av kaçırır
 *   infiltrate  → köy ambarlarına sessizce sızar, erzak çalar
 *   raid        → açık baskın (mevcut baskın mantığı yalnızca bu aşamada çalışır)
 * Saldırganlık açlık, kış ve liderle artar; tok ve sakin dönemde düşer.
 * Hobgoblin lider bir kez çıkınca kalır; sürü erirse ya da kamp yok edilirse gider.
 */

export type GoblinStage = 'steal' | 'infiltrate' | 'raid';

/** Bölünme için gereken en az nüfus. */
export const FISSION_THRESHOLD = 30;
/** Bölünme için erzak deposunun doluluk oranı. */
export const FISSION_FOOD_RATIO = 0.85;
/** Hobgoblin liderin çıkması için gereken nüfus ve saldırganlık. */
export const HOBGOBLIN_THRESHOLD = 28;
const HOBGOBLIN_AGGRESSION = 60;
/** Lider ancak adı çıkmış (avlanan, baskın yapmış) ve en az 12 günlük bir kampta sivrilir. */
const HOBGOBLIN_MIN_NOTORIETY = 45;
const HOBGOBLIN_MIN_AGE_DAYS = 12;
/** Bölgede aynı anda tek hobgoblin olur; o düşmeden yenisi sivrilmez. */

const HOBGOBLIN_NAMES = [
  'Grukk',
  'Yarıkdiş Morg',
  'Kör Gözlü Zarg',
  'Kanlı Tırnak Brak',
  'Demir Çeneli Ulg',
  'Kırık Boynuz Hrask',
  'Kara Nefes Drogg',
  'Taş Yumruk Vorg',
  'Sinsi Kesik Skrag',
  'Kızıl Postlu Gharn',
];

function pickHobgoblinName(state: WorldEconomyState, camp: GoblinCampState): string {
  const used = new Set(state.goblinCamps.map((c) => c.hobgoblinName).filter(Boolean));
  for (let i = 0; i < HOBGOBLIN_NAMES.length; i++) {
    const n = HOBGOBLIN_NAMES[(camp.id * 3 + i) % HOBGOBLIN_NAMES.length];
    if (!used.has(n)) return n;
  }
  return 'Adsız Hobgoblin';
}
/** Lider bu nüfusun altına düşen sürüyü terk eder. */
const HOBGOBLIN_LOSS_POP = 12;
export const DEFAULT_CAMP_AGGRESSION = 14;

const DAY_MIN = 24 * 60;

export interface GoblinEcologyHooks {
  pushEvent: (
    kind: WorldEventKind,
    title: string,
    detail: string,
    settlementId?: SettlementId
  ) => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function throttled(state: WorldEconomyState, key: string, now: number, days: number): boolean {
  const lastAt = state.lastAlertAt[key] ?? -Infinity;
  if (now - lastAt < days * DAY_MIN) return true;
  state.lastAlertAt[key] = now;
  return false;
}

const SETTLEMENT_LABEL: Record<string, string> = {
  altinova: 'Altınova',
  yesilkoru: 'Yeşilkoru',
  camliyuva: 'Çamlıyuva',
  basakbuku: 'Başakbükü',
  sogutcay: 'Söğütçay',
};

/** Kampın yürüyüş/gece baskını menzilindeki en yakın sursuz yerleşim. */
function nearestVillageTarget(camp: GoblinCampState, maxKm: number) {
  return getCampRaidTargets(camp.col, camp.row).find(
    (t) => (t.kind === 'village' || t.kind === 'town' || t.kind === 'farmland') && t.distanceKm <= maxKm
  );
}

export function isCampInRaidStage(camp: GoblinCampState): boolean {
  return (camp.stage ?? 'raid') === 'raid';
}

/** Başarılı bir açık baskından sonra sürü cesaretlenir. */
export function onCampRaidSucceeded(camp: GoblinCampState) {
  camp.aggression = clamp((camp.aggression ?? DEFAULT_CAMP_AGGRESSION) + 4, 0, 100);
}

export function stepGoblinEcology(
  camp: GoblinCampState,
  state: WorldEconomyState,
  stepEndMinutes: number,
  season: SeasonId,
  hour: number,
  hooks: GoblinEcologyHooks
): void {
  if (camp.population <= 0) return;
  const winter = season === 'winter';
  const lair = state.settlements['goblin-ini'];

  // --- 1. Saldırganlık (günlük oranlar, saatlik uygulanır) ---
  let daily = 0;
  if (winter) daily += 2.5;
  else if (season === 'autumn') daily += 0.5;
  if (camp.foodStock < 9) daily += 3;
  if (camp.foodStock < 3) daily += 6;
  if (camp.foodStock >= 14) daily -= 3;
  if (camp.hasHobgoblin) daily += 1.5;
  if (camp.notoriety >= 40) daily += 1; // avlandığını bilen sürü köşeye sıkışır
  if (lair.aggression >= 70) daily += 1; // vadideki ana sürünün baskısı
  if (!winter && camp.foodStock >= 9 && camp.foodStock < 14) daily -= 0.8;
  camp.aggression = clamp((camp.aggression ?? DEFAULT_CAMP_AGGRESSION) + daily / 24, 0, 100);
  const aggression = camp.aggression;

  // --- 2. Aşama geçişleri (eşikli: yukarı çıkmak kolay, geri inmek için sakinleşmek gerekir) ---
  const prevStage: GoblinStage = camp.stage ?? 'steal';
  let stage: GoblinStage = prevStage;
  const desperate = camp.foodStock < 2.5;
  const wantsRaid =
    aggression >= 55 || (camp.hasHobgoblin && aggression >= 40) || desperate;
  const wantsInfiltrate = aggression >= 30 || camp.foodStock < 7;
  if (wantsRaid) stage = 'raid';
  else if (prevStage === 'raid') {
    if (aggression < 42 && camp.foodStock >= 7 && !camp.hasHobgoblin) stage = 'infiltrate';
  } else if (wantsInfiltrate) stage = 'infiltrate';
  else if (prevStage === 'infiltrate') {
    if (aggression < 20 && camp.foodStock >= 10) stage = 'steal';
  }
  camp.stage = stage;

  const nearCity = camp.nearestCityId;
  if (stage !== prevStage) {
    const up =
      (prevStage === 'steal' && stage !== 'steal') || (prevStage === 'infiltrate' && stage === 'raid');
    if (up && !throttled(state, `gstage:${camp.id}:${stage}`, stepEndMinutes, 6)) {
      if (stage === 'infiltrate') {
        hooks.pushEvent(
          'goblin_activity',
          `${camp.name} köylere sızmaya başladı`,
          `Kırlarda avlanmak artık yetmiyor; ${camp.regionLabel} civarındaki goblinler geceleri köy ambarlarının çevresinde görülüyor.`,
          nearCity
        );
      } else {
        hooks.pushEvent(
          'goblin_activity',
          `${camp.name} açık baskına hazırlanıyor`,
          desperate
            ? `Açlıktan gözü dönen sürü artık saklanmıyor; ${camp.regionLabel} çevresindeki yollar ve köyler tehlikede.`
            : `Cesaretlenen sürü artık sessiz hırsızlıkla yetinmiyor; ${camp.regionLabel} çevresinde silah sesleri ve savaş çığlıkları duyuluyor.`,
          nearCity
        );
        addRumor(state, {
          topic: 'goblin_raid_threat',
          origin: nearCity,
          at: stepEndMinutes,
          truthCount: camp.population,
          subjectId: `camp:${camp.id}`,
          place: camp.regionLabel,
        });
      }
    }
  }

  // --- 3. Hobgoblin lider: bir kez çıkar, sürü erimedikçe kalır ---
  if (
    !camp.hasHobgoblin &&
    camp.population >= HOBGOBLIN_THRESHOLD &&
    aggression >= HOBGOBLIN_AGGRESSION &&
    camp.notoriety >= HOBGOBLIN_MIN_NOTORIETY &&
    stepEndMinutes - camp.createdAtMinutes >= HOBGOBLIN_MIN_AGE_DAYS * DAY_MIN &&
    !state.goblinCamps.some((c) => c.id !== camp.id && c.hasHobgoblin)
  ) {
    camp.hasHobgoblin = true;
    camp.hobgoblinName = pickHobgoblinName(state, camp);
    hooks.pushEvent(
      'goblin_leader',
      `${camp.hobgoblinName}, ${camp.name} başına geçti`,
      `${camp.hobgoblinName} adında iri yapılı bir hobgoblin sürüyü sopayla hizaya soktu. Artık nöbet tutuluyor, baskınlar plansız değil; ${camp.regionLabel} kampı eskisinden çok daha tehlikeli.`,
      nearCity
    );
    addRumor(state, {
      topic: 'hobgoblin',
      origin: nearCity,
      at: stepEndMinutes,
      truthCount: camp.population,
      subjectId: `camp:${camp.id}`,
      place: camp.regionLabel,
    });
  } else if (camp.hasHobgoblin && camp.population < HOBGOBLIN_LOSS_POP) {
    const leader = camp.hobgoblinName ?? 'Hobgoblin';
    camp.hasHobgoblin = false;
    camp.hobgoblinName = undefined;
    hooks.pushEvent(
      'civic',
      `${camp.name} liderini kaybetti`,
      `Kayıplarla eriyen sürüyü ${leader} terk etti; geride kalan goblinler dağınık ve ürkek.`,
      nearCity
    );
  }

  // --- 4. Gece eylemleri (saat 02:00): hayvan çalma ve ambar sızması ---
  if (hour === 2) {
    if (stage === 'steal') stealLivestock(camp, state, stepEndMinutes, hooks);
    else if (stage === 'infiltrate') infiltrateVillage(camp, state, stepEndMinutes, hooks);
  }

  // --- 5. Esirler zamanla vadideki Goblin İni'ne götürülür ---
  if (camp.captives > 0) {
    camp.captiveTransferAcc = (camp.captiveTransferAcc ?? 0) + 1 / (4 * 24);
    if (camp.captiveTransferAcc >= 1) {
      camp.captiveTransferAcc -= 1;
      camp.captives -= 1;
      lair.captives += 1;
      if (!throttled(state, `gcaptive:${camp.id}`, stepEndMinutes, 10)) {
        hooks.pushEvent(
          'goblin_activity',
          `${camp.name} esirleri vadiye götürüyor`,
          `Kamptaki esirlerden biri Goblin Vadisi'ndeki mağaraya yollandı. Oraya ulaşanları kurtarmak çok daha zor.`,
          'goblin-ini'
        );
      }
    }
  } else {
    camp.captiveTransferAcc = 0;
  }
}

function stealLivestock(
  camp: GoblinCampState,
  state: WorldEconomyState,
  now: number,
  hooks: GoblinEcologyHooks
) {
  const village = nearestVillageTarget(camp, 14);
  const vs = village ? state.settlements[village.linkedSettlementId] : undefined;
  if (village && vs && vs.stocks.et > vs.reserveFloor.et * 0.4) {
    // Ağıllardan küçükbaş / tavuk / tütsülük et kaybolur.
    const take = Math.min(1.5, vs.stocks.et - vs.reserveFloor.et * 0.4);
    vs.stocks.et -= take;
    camp.foodStock = Math.min(camp.foodCapacity, camp.foodStock + take);
    camp.stolenFood = (camp.stolenFood ?? 0) + take;
    camp.notoriety = clamp(camp.notoriety + 1.2, 0, 100);
    const name = SETTLEMENT_LABEL[village.linkedSettlementId] ?? village.name;
    if (!throttled(state, `gsteal:${village.linkedSettlementId}`, now, 6)) {
      hooks.pushEvent(
        'goblin_activity',
        `${name} ağıllarından hayvan kayboluyor`,
        `Köylüler sabahları kırık çitler ve çamurda küçük, çıplak ayak izleri buluyor. Kimse bir şey görmedi ama herkes goblinlerden şüpheleniyor.`,
        village.linkedSettlementId
      );
      addRumor(state, {
        topic: 'livestock_theft',
        origin: village.linkedSettlementId,
        at: now,
        truthCount: Math.max(2, Math.round(camp.population / 6)),
        subjectId: `camp:${camp.id}`,
        place: name,
      });
    }
    return;
  }

  // Yakında köy yoksa yaban sürüsünden hayvan avlar.
  const prey = state.wildlifeGroups
    .filter((w) => w.category === 'herbivore' && w.count > 3)
    .map((w) => ({ w, d: hexDistanceKm({ col: camp.col, row: camp.row }, { col: w.col, row: w.row }) }))
    .filter((p) => p.d <= 9.5)
    .sort((a, b) => a.d - b.d)[0];
  if (prey) {
    camp.stealAcc = (camp.stealAcc ?? 0) + 0.5;
    if (camp.stealAcc >= 1) {
      camp.stealAcc -= 1;
      prey.w.count -= 1;
      tallyWildlifeLoss(prey.w, 'goblins', 1);
      camp.foodStock = Math.min(camp.foodCapacity, camp.foodStock + 1.2);
      camp.stolenFood = (camp.stolenFood ?? 0) + 1.2;
    }
  }
}

function infiltrateVillage(
  camp: GoblinCampState,
  state: WorldEconomyState,
  now: number,
  hooks: GoblinEcologyHooks
) {
  const village = nearestVillageTarget(camp, GOBLIN_CAMP_SORTIE_RADIUS_KM);
  const vs = village ? state.settlements[village.linkedSettlementId] : undefined;
  if (!village || !vs) {
    stealLivestock(camp, state, now, hooks);
    return;
  }
  const good = vs.stocks.tahil - vs.reserveFloor.tahil * 0.5 > vs.stocks.et - vs.reserveFloor.et * 0.5 ? 'tahil' : 'et';
  const available = Math.max(0, vs.stocks[good] - vs.reserveFloor[good] * 0.5);
  const take = Math.min(available, 2 + camp.population / 15);
  if (take <= 0.1) return;
  vs.stocks[good] -= take;
  vs.happiness = clamp(vs.happiness - 0.6, 0, 100);
  camp.foodStock = Math.min(camp.foodCapacity, camp.foodStock + take);
  camp.stolenFood = (camp.stolenFood ?? 0) + take;
  camp.notoriety = clamp(camp.notoriety + 2.5, 0, 100);
  const name = SETTLEMENT_LABEL[village.linkedSettlementId] ?? village.name;
  if (!throttled(state, `ginfil:${village.linkedSettlementId}`, now, 5)) {
    hooks.pushEvent(
      'goblin_activity',
      `${name} ambarlarından erzak çalınıyor`,
      `Bekçiler gece ambar kapılarının zorlandığını fark etti. Kilitler yerinde ama ${good === 'tahil' ? 'un çuvalları' : 'tütsülük et fıçıları'} eksik; duvar diplerinde goblin izleri var.`,
      village.linkedSettlementId
    );
    addRumor(state, {
      topic: 'infiltration',
      origin: village.linkedSettlementId,
      at: now,
      truthCount: Math.max(3, Math.round(camp.population / 4)),
      subjectId: `camp:${camp.id}`,
      place: name,
    });
  }
}

/**
 * Kalabalık ve erzağı dolu kamp ikiye bölünür: bir grup 5-16 km ötede yeni kamp kurar.
 * Boş kamp yuvası yoksa bölünme olmaz (nüfus kaybolmaz). Yer, kamp kurulabilir
 * hexler arasından seçilir; göl, yol, şehir hexine düşmez.
 */
export function planGoblinFission(
  camp: GoblinCampState,
  state: WorldEconomyState,
  stepEndMinutes: number,
  freeSlots: number,
  otherCamps: readonly GoblinCampState[],
  childName: string
): GoblinCampState | null {
  if (freeSlots <= 0) return null;
  if (stepEndMinutes < (camp.splitCooldownUntil ?? 0)) return null;
  const foodRatio = camp.foodStock / Math.max(1, camp.foodCapacity);
  if (camp.population < FISSION_THRESHOLD || camp.foodStock < 11 || foodRatio < FISSION_FOOD_RATIO) {
    return null;
  }

  const site = getEligibleGoblinCampHexes()
    .map((c) => ({ c, d: hexDistanceKm({ col: camp.col, row: camp.row }, c) }))
    .filter(({ c, d }) => {
      if (d < 5 || d > 16) return false;
      return !otherCamps.some(
        (o) => o.id !== camp.id && hexDistanceKm({ col: o.col, row: o.row }, c) < 8
      );
    })
    .sort((a, b) => Math.abs(a.d - 10) - Math.abs(b.d - 10) || a.c.key.localeCompare(b.c.key))[0]?.c;
  if (!site) {
    camp.splitCooldownUntil = stepEndMinutes + 2 * DAY_MIN;
    return null;
  }

  const movedPop = Math.floor(camp.population * 0.4);
  const movedFood = Math.floor(camp.foodStock * 0.4);
  camp.population -= movedPop;
  camp.foodStock = Math.max(0, camp.foodStock - movedFood);
  camp.splitCooldownUntil = stepEndMinutes + 12 * DAY_MIN;

  return {
    id: state.nextCampId++,
    name: childName,
    col: site.col,
    row: site.row,
    x: site.x,
    y: site.y,
    terrain: site.terrain,
    regionLabel: site.regionLabel,
    createdAtMinutes: stepEndMinutes,
    population: movedPop,
    growthAcc: 0,
    foodStock: movedFood,
    foodCapacity: camp.foodCapacity,
    captives: 0,
    captiveAttritionAcc: 0,
    lootCopper: 0,
    valuables: 0,
    raidCount: 0,
    notoriety: Math.round(camp.notoriety * 0.5),
    distantRaidExposure: 0,
    nextRaidCheckAt: stepEndMinutes + 20 * 60,
    nextPatrolCheckAt: stepEndMinutes + 96 * 60,
    nearestCityId: site.nearestCityId,
    nearestCityDistKm: site.nearestCityDistKm,
    statusNote: 'Ana kamptan kopan grup yeni bir mevzi kuruyor',
    // Kopan grup az erzakla ayrılır: önce sessizce çalarak tutunmaya çalışır.
    stage: 'infiltrate',
    aggression: Math.round((camp.aggression ?? DEFAULT_CAMP_AGGRESSION) * 0.8),
    hasHobgoblin: false,
    stolenFood: 0,
    splitCooldownUntil: stepEndMinutes + 20 * DAY_MIN,
  };
}
