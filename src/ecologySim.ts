import type { SettlementId, WildlifeGroupState, WorldEconomyState } from './economySimulation';
import { hexDistanceKm, hexKey } from './mapGrid';
import type { SeasonId } from './gameTime';

/**
 * Doğa / besin zinciri (deterministik, `nextRand` kullanmaz).
 *
 * Her 4 oyun saatinde bir çalışır. Zincir:
 *   ot zenginliği → otçul doğumları → kurt avı → kurt tokluğu/açlığı → kurt üremesi/ölümü
 *   avcı baskısı (köylerin et ihtiyacı) → otçul kaybı → av azalınca kurt açlığı → köye iniş
 * Avın bolluğu (`gameAbundance`) Çamlıyuva ve Söğütçay'ın et üretimini de etkiler.
 */

/** Doğa adımı uzunluğu (gün). 4 saat = 1/6 gün. */
const DT = 4 / 24;

/** Otçul sürü taşıma kapasitesi (ot zenginliği 1.0 iken). */
const HERB_K: Record<string, number> = { deer_herd: 46, boar_sounder: 30 };
/** Bir sürüde kalacak en az birey: sürü tamamen yok olmaz, ama çok seyrelir. */
const HERB_MIN = 3;
/** Kurt sürüsü tavanı (bölünme ~9'dan itibaren olur). */
const WOLF_CAP = 14;
/** Kurt başına bu kadar (yenebilir) otçul düşerse sürü tam doyar. */
const WOLF_PREY_PER_WOLF_OK = 4;
/** Tok sürüde yıllık ~%22 doğal ölüm (yaşlılık, kavga, kaza, avcı tuzağı). */
const WOLF_BASE_MORTALITY = 0.22 / 365;
/** Ayı/vaşak gibi yalnız yırtıcıların bölgedeki doğal tavanı. */
const SOLO_CAP: Record<string, number> = { bear: 3, lynx: 5 };
/** Kurt başına günlük büyük av ihtiyacı (otçul birey). 7 kurtluk sürü ~10 günde bir geyik/domuz devirir; gerisi küçük av. */
const WOLF_DAILY_NEED = 0.014;
/** Kurtların av için gidebildiği en uzak sürü mesafesi. */
const WOLF_HUNT_RANGE_KM = 34;

/** Avcıların bulunduğu yerleşimler ve av sahalarının merkezleri. */
const HUNTING_HUBS: { id: SettlementId; col: number; row: number; weight: number }[] = [
  { id: 'camliyuva', col: 12, row: 40, weight: 1.0 },
  { id: 'sogutcay', col: 3, row: 13, weight: 0.45 },
  { id: 'basakbuku', col: 7, row: 6, weight: 0.25 },
];
const HUNTING_RANGE_KM = 26;

/** Başlangıçtaki toplam otçul sayısı; av bolluğu buna göre ölçülür. */
export const BASELINE_HERBIVORES = 51;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function herbBirthRate(season: SeasonId): number {
  // Doğumlar ilkbaharda yoğun, yazın sürer, sonbaharda azalır, kışın durur.
  if (season === 'spring') return 0.02;
  if (season === 'summer') return 0.008;
  if (season === 'autumn') return 0.002;
  return 0;
}

function herbNaturalDeathRate(season: SeasonId, weather: string): number {
  let rate = 0.0012;
  if (season === 'winter') rate += weather === 'snow' ? 0.004 : 0.0022;
  return rate;
}

/** Bir sürüden kesirli kayıp düşer; tam sayıya ulaşınca birey eksilir. */
function applyLoss(w: WildlifeGroupState, amount: number, floor: number): number {
  if (amount <= 0) return 0;
  w.mortalityAcc = (w.mortalityAcc ?? 0) + amount;
  let removed = 0;
  while (w.mortalityAcc >= 1 && w.count > floor) {
    w.mortalityAcc -= 1;
    w.count -= 1;
    removed++;
  }
  if (w.count <= floor) w.mortalityAcc = Math.min(w.mortalityAcc, 0.99);
  return removed;
}

export type WildlifeLossCause = 'hunters' | 'wolves' | 'winter' | 'goblins';

/** Bir sürünün son rapordan bu yana kayıplarını nedenine göre biriktirir (olay metni için). */
export function tallyWildlifeLoss(w: WildlifeGroupState, cause: WildlifeLossCause, n: number) {
  if (n <= 0) return;
  w.lossTally = w.lossTally ?? {};
  w.lossTally[cause] = (w.lossTally[cause] ?? 0) + n;
}

export function stepEcology(
  state: WorldEconomyState,
  _stepEndMinutes: number,
  season: SeasonId
): void {
  const groups = state.wildlifeGroups;
  if (groups.length === 0) return;

  const herbivores = groups.filter((w) => w.category === 'herbivore');
  const wolves = groups.filter((w) => w.kind === 'wolf_pack');

  // --- 1. Avcı baskısı: köylerin et ihtiyacı, kürk mevsimi ve kıtlık avı artırır ---
  const cam = state.settlements.camliyuva;
  const alt = state.settlements.altinova;
  let targetPressure = 32;
  if (season === 'winter') targetPressure += 15; // kürk mevsimi
  if (season === 'autumn') targetPressure += 8; // kış öncesi tütsüleme
  if (alt.policy === 'shift_to_meat') targetPressure += 18;
  if (cam.foodDaysCover < 10) targetPressure += 10;
  const hungryTowns = (['altinova', 'basakbuku', 'sogutcay', 'camliyuva'] as SettlementId[]).filter(
    (id) => state.settlements[id].foodDaysCover < 8
  ).length;
  targetPressure += hungryTowns * 6;
  targetPressure = clamp(targetPressure, 10, 100);
  const prevPressure = state.hunterPressure ?? 32;
  state.hunterPressure = prevPressure + (targetPressure - prevPressure) * 0.08;

  for (const h of herbivores) {
    let proximity = 0;
    for (const hub of HUNTING_HUBS) {
      const d = hexDistanceKm({ col: h.col, row: h.row }, hub);
      if (d <= HUNTING_RANGE_KM) proximity += hub.weight * (1 - d / HUNTING_RANGE_KM);
    }
    if (proximity <= 0) continue;
    // Seyrek sürüde av zorlaşır: avcılar az sayıda hayvanı bulmakta zorlanır.
    const scarcity = clamp(h.count / 12, 0.25, 1);
    const daily = h.count * 0.003 * (state.hunterPressure / 50) * Math.min(1.4, proximity) * scarcity;
    tallyWildlifeLoss(h, 'hunters', applyLoss(h, daily * DT, HERB_MIN));
  }

  // --- 2. Kurt avı: her kurt sürüsü menzildeki en yakın/kalabalık sürüden beslenir ---
  // Av-avcı döngüsü: bol geyik → tok sürü → ilkbaharda kalabalık batın → sürü büyür → geyik azalır
  // → kurt başına düşen av azalır → açlık, batın küçülür ya da hiç olmaz → sürü erir → geyik toparlanır.
  const year = Math.floor(_stepEndMinutes / (24 * 60) / 365);
  for (const wolf of wolves) {
    const need = wolf.count * WOLF_DAILY_NEED * DT;
    const inRange = herbivores
      .map((h) => ({ h, d: hexDistanceKm({ col: h.col, row: h.row }, { col: wolf.col, row: wolf.row }) }))
      .filter((p) => p.d <= WOLF_HUNT_RANGE_KM);
    // Menzildeki av, başka kurt sürüleriyle paylaşılır.
    const rivals = wolves.filter(
      (o) => o !== wolf && hexDistanceKm({ col: o.col, row: o.row }, { col: wolf.col, row: wolf.row }) <= WOLF_HUNT_RANGE_KM
    );
    const wolvesSharing = wolf.count + rivals.reduce((a, o) => a + o.count * 0.6, 0);
    const preyAvail = inRange.reduce((a, p) => a + Math.max(0, p.h.count - HERB_MIN), 0);
    const preyPerWolf = preyAvail / Math.max(1, wolvesSharing);
    wolf.preyPerWolf = Number(preyPerWolf.toFixed(2));
    const prey = inRange
      .filter((p) => p.h.count > HERB_MIN)
      .sort((a, b) => b.h.count / (4 + b.d) - a.h.count / (4 + a.d))[0];
    let eaten = 0;
    if (prey) {
      // Av başarısı sürü yoğunluğuna ve kurt başına düşen ava bağlı: seyrek av, kalabalık sürü = aç kurt.
      const density = clamp(prey.h.count / 18, 0.2, 1);
      const share = clamp(preyPerWolf / WOLF_PREY_PER_WOLF_OK, 0.15, 1);
      const success = density * share * (season === 'winter' ? 1.15 : 1);
      eaten = need * Math.min(1, success);
      tallyWildlifeLoss(prey.h, 'wolves', applyLoss(prey.h, eaten, HERB_MIN));
    }
    // Küçük av (tavşan, keklik; bkz. natureLife) açlığı yumuşatır ama tek başına sürüyü doyurmaz.
    const smallGame = state.nature?.smallGame ?? 1;
    const fed = need > 0 ? clamp(eaten / need + 0.2 * smallGame, 0, 1) : 1;
    wolf.fedRatio = (wolf.fedRatio ?? 0.8) * 0.9 + fed * 0.1;

    // Tokluk açlığı bastırır, kıtlık açlığı hızla artırır. Mevsimsel açlık (kışın yüksek)
    // `stepWildlifeGroups` içinde ayrıca uygulanır; burada sadece avın etkisi eklenir.
    wolf.hunger = clamp(wolf.hunger + (1 - fed) * 7 - fed * 1.2, 10, 95);

    // Yılda bir batın: ilkbaharda, sürüde bir çift varsa. Batın büyüklüğü tokluğa ve kurt başına düşen ava bağlı.
    const dayOfYear = Math.floor(_stepEndMinutes / (24 * 60)) % 365;
    if (season === 'spring' && dayOfYear >= 40 && wolf.count >= 2 && wolf.litterYear !== year) {
      wolf.litterYear = year;
      const fedF = clamp((wolf.fedRatio - 0.4) / 0.45, 0, 1);
      const preyF = clamp(preyPerWolf / (WOLF_PREY_PER_WOLF_OK * 1.6), 0, 1);
      const crowd = clamp(1 - (wolf.count - 8) / 6, 0, 1);
      const pups = Math.round(7 * fedF * (0.4 + 0.6 * preyF) * crowd);
      const room = Math.max(0, WOLF_CAP - wolf.count);
      const born = Math.min(room, pups);
      if (born > 0) {
        wolf.count += born;
        wolf.lastLitter = born;
      } else {
        wolf.lastLitter = 0;
      }
    }
    // Ölümler: yaşlılık/kavga/kaza tabanı, kışın biraz fazlası; tokluk düşükse açlıktan ölüm.
    let rate = WOLF_BASE_MORTALITY + (season === 'winter' ? 0.0008 : 0);
    if (wolf.fedRatio < 0.55) rate += 0.016 * ((0.55 - wolf.fedRatio) / 0.55);
    // Bölgesi dar gelen kalabalık sürüde iç kavga ve dağılma
    if (wolf.count > 10) rate += 0.002 * (wolf.count - 10);
    const deaths = wolf.count * rate * DT;
    tallyWildlifeLoss(wolf, 'winter', applyLoss(wolf, deaths, 2));
  }

  // --- 3. Yalnız yırtıcılar (ayı, vaşak): avlanınca azalır, yıllar içinde yavaşça geri gelir ---
  for (const w of groups) {
    const cap = SOLO_CAP[w.kind];
    if (!cap) continue;
    if (w.count < cap && (season === 'spring' || season === 'summer')) {
      w.reproductionAcc = (w.reproductionAcc ?? 0) + (1 / 60) * DT;
      if (w.reproductionAcc >= 1) {
        w.reproductionAcc -= 1;
        w.count += 1;
      }
    }
  }

  // --- 4. Otçul doğum, doğal ölüm ve otlak tüketimi ---
  for (const h of herbivores) {
    const k = hexKey(h.col, h.row);
    const richness = state.hexHerbRichness[k] ?? 1;
    const K = (HERB_K[h.kind] ?? 40) * (0.55 + 0.45 * richness);
    const r = herbBirthRate(season);
    const births = r * h.count * Math.max(0, 1 - h.count / K) * DT;
    h.reproductionAcc = (h.reproductionAcc ?? 0) + births;
    while (h.reproductionAcc >= 1) {
      h.reproductionAcc -= 1;
      h.count += 1;
    }
    // Taşıma kapasitesini aşan sürüde açlık ölümleri artar.
    const crowd = h.count > K ? (h.count - K) * 0.02 : 0;
    const deaths = (h.count * herbNaturalDeathRate(season, state.weather) + crowd) * DT;
    tallyWildlifeLoss(h, 'winter', applyLoss(h, deaths, HERB_MIN));

    // Sürü otlağı tüketir (orman şifalı ot zenginliği; `stepForestHerbRegrowth` yeniden doldurur).
    if (state.hexHerbRichness[k] !== undefined || h.count > 20) {
      const consume = 0.0008 * h.count * DT;
      state.hexHerbRichness[k] = Number(Math.max(0.18, richness - consume).toFixed(3));
    }
  }

  // --- 5. Av bolluğu: köy avcılarının verimini belirler ---
  const herbTotal = herbivores.reduce((a, w) => a + w.count, 0);
  state.gameAbundance = clamp(herbTotal / BASELINE_HERBIVORES, 0, 2);
}

/** Av bolluğuna göre köy avcılarının et/kürk verim çarpanı. */
export function getHuntingYieldMultiplier(state: WorldEconomyState): number {
  const abundance = state.gameAbundance ?? 1;
  return clamp(0.55 + 0.45 * abundance, 0.55, 1.12);
}

export interface NatureEventDraft {
  kind: 'wildlife_boom' | 'wildlife_famine';
  title: string;
  detail: string;
}

/**
 * Sürü sayısı son rapordan bu yana belirgin değiştiyse dünya diliyle bir olay taslağı üretir.
 * Her sürü için en fazla 12 günde bir rapor verilir.
 */
export function collectWildlifeReports(
  state: WorldEconomyState,
  stepEndMinutes: number
): NatureEventDraft[] {
  const out: NatureEventDraft[] = [];
  for (const w of state.wildlifeGroups) {
    if (w.lastReportedCount === undefined) {
      w.lastReportedCount = w.count;
      continue;
    }
    const base = w.lastReportedCount;
    const isWolf = w.kind === 'wolf_pack';
    const isHerb = w.category === 'herbivore';
    if (!isWolf && !isHerb) continue;
    const grew = w.count >= base * 1.35 && w.count - base >= (isWolf ? 2 : 5);
    const shrank = w.count <= base * 0.7 && base - w.count >= (isWolf ? 2 : 4);
    if (!grew && !shrank) continue;
    const key = `wild:${w.id}`;
    const lastAt = state.lastAlertAt[key] ?? -Infinity;
    if (stepEndMinutes - lastAt < 12 * 24 * 60) continue;
    state.lastAlertAt[key] = stepEndMinutes;

    const tally = w.lossTally ?? {};
    const topCause = (Object.entries(tally).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] ??
      'winter') as WildlifeLossCause;

    if (isHerb) {
      const unit = 'baş';
      if (grew) {
        out.push({
          kind: 'wildlife_boom',
          title: `${w.name} kalabalıklaştı`,
          detail: `Bol otlak ve sakin geçen haftalarla sürü yaklaşık ${w.count} ${unit} oldu. Avcılar için bereketli günler geliyor; kurtlar da bu sürünün peşine düşecek.`,
        });
      } else {
        const why =
          topCause === 'hunters'
            ? 'Köy avcıları sürüyü fazla avladı'
            : topCause === 'wolves'
              ? 'Kurtlar sürüyü durmadan kovaladı'
              : topCause === 'goblins'
                ? 'Goblinler geceleri sürüden hayvan kaçırıyor'
                : 'Sert hava ve kıt otlak sürüyü yordu';
        out.push({
          kind: 'wildlife_famine',
          title: `${w.name} seyreldi`,
          detail: `${why}; geriye yaklaşık ${w.count} ${unit} kaldı. Av azaldıkça kurtlar yiyeceği köylerin kıyısında arayabilir.`,
        });
      }
    } else if (isWolf) {
      if (grew) {
        out.push({
          kind: 'wildlife_boom',
          title: `${w.name} büyüdü`,
          detail: `Bol av sayesinde sürüye yavrular katıldı; ormanda artık yaklaşık ${w.count} kurt dolaşıyor. Oduncular ve avcılar tetikte.`,
        });
      } else {
        const why =
          topCause === 'hunters'
            ? 'Lonca avcıları sürüyü seyreltti'
            : 'Av bulamayan sürü açlıktan zayıfladı';
        out.push({
          kind: 'wildlife_famine',
          title: `${w.name} küçüldü`,
          detail: `${why}; geriye yaklaşık ${w.count} kurt kaldı.`,
        });
      }
    }
    w.lastReportedCount = w.count;
    w.lossTally = {};
  }
  return out;
}
