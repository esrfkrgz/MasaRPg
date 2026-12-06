import type { SettlementId, WildlifeGroupState, WildlifeKind, WorldEconomyState, WorldEventKind } from './economySimulation';
import type { GameCalendarState, SeasonId } from './gameTime';
import { GRID_COLS, GRID_ROWS, hexDistanceKm, hexKey, hexToCenter, getHexNeighbors, type HexCoord } from './mapGrid';
import { getAtlasHexSample } from './worldTerrainAtlas';
import { addRumor } from './rumorNetwork';
import { tallyWildlifeLoss } from './ecologySim';
import { dative } from './turkishText';

/**
 * Yaşayan doğa katmanı (ecologySim'in besin zincirinin üstünde, 4 saatte bir çalışır):
 *
 * 1. Sürüler bölünür, dağılır ve dışarıdan yeni sürüler gelir. Kurt sürüsünden genç kurtlar ayrılır.
 * 2. Mevsimlik göç: otçullar yazı yaylada, kışı vadide geçirir; kurtlar avın peşinden gider.
 * 3. Ayı kışın uykuya yatar, sonbaharda arılıklara ve ambarlara dadanır. Vaşak küçük av (tavşan,
 *    keklik) avlar; küçük av azalınca kümeslere iner.
 * 4. İsimli efsane hayvanlar: Tek Göz (kurt önderi), Ak Geyik, Kara Pençe (yaşlı ayı).
 *    Söylenti olur, lonca işine konu olur, ölebilir ya da kaybolabilir.
 * 5. Balık stoku (Buzulbükü Irmağı ve İç Göl), küçük av; kuraklık, taşkın ve orman yangını.
 */

const DAY = 24 * 60;

export interface NatureContext {
  rand: () => number;
  push: (kind: WorldEventKind, title: string, detail: string, settlementId?: SettlementId) => void;
  /** Kentlerin kapladığı altıgenler (sürü oraya yerleşemez) */
  cityHexes: Set<string>;
}

export type LegendKind = 'alpha_wolf' | 'white_stag' | 'old_bear';

export interface BeastLegend {
  id: string;
  kind: LegendKind;
  name: string;
  /** Bağlı olduğu hayvan grubu */
  groupId: string;
  status: 'yaşıyor' | 'öldü' | 'kayboldu';
  since: number;
  until?: number;
  sightings: number;
  note: string;
}

export interface WildfireState {
  col: number;
  row: number;
  name: string;
  since: number;
  until: number;
}

export interface NatureState {
  /** Küçük av bolluğu (tavşan, keklik, sincap) 0..1.4 */
  smallGame: number;
  /** Balık stokları 0..1.3 */
  fish: { irmak: number; gol: number };
  legends: BeastLegend[];
  wildfire?: WildfireState;
  nextGroupNo: number;
  lastSeason?: SeasonId;
  lastDay?: number;
  /** Bir sürünün en az kaç gündür seyrek olduğu */
  lowSince: Record<string, number>;
  lastImmigrationAt: number;
  lastStagYear?: number;
  /** Yanmış altıgenler: ne zamana kadar küllü kalacakları */
  burned?: Record<string, number>;
}

export function ensureNature(state: WorldEconomyState): NatureState {
  if (!state.nature) {
    state.nature = {
      smallGame: 1,
      fish: { irmak: 1, gol: 1 },
      legends: [],
      nextGroupNo: 1,
      lowSince: {},
      lastImmigrationAt: state.lastSimMinutes,
    };
  }
  return state.nature;
}

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

const HUBS: { id: SettlementId; name: string; col: number; row: number }[] = [
  { id: 'basakbuku', name: 'Başakbükü', col: 7, row: 6 },
  { id: 'sogutcay', name: 'Söğütçay', col: 3, row: 13 },
  { id: 'camliyuva', name: 'Çamlıyuva', col: 12, row: 40 },
];

const PLACE_POOL = [
  'Kayın Yamacı',
  'Sisli Sırt',
  'Ardıç Düzü',
  'Taşlı Vadi',
  'Kuzgun Tepesi',
  'Yaban Gülü Açıklığı',
  'Meşe Kuytusu',
  'Ayazlı Yayla',
  'Pınarbaşı',
  'Çam Gölgesi',
  'Kızılkaya',
  'Eğrelti Koyağı',
];

const KIND_SUFFIX: Record<WildlifeKind, string> = {
  deer_herd: 'Geyikleri',
  boar_sounder: 'Yaban Domuzları',
  wolf_pack: 'Kurt Sürüsü',
  bear: 'Ayısı',
  lynx: 'Vaşakları',
};

/** Kurt sürüsü en çok 2: bölgedeki av ancak iki sürüyü (toplam ~8–18 kurt) besler. */
const MAX_GROUPS: Partial<Record<WildlifeKind, number>> = { deer_herd: 4, boar_sounder: 3, wolf_pack: 2 };
const HERB_K: Record<string, number> = { deer_herd: 46, boar_sounder: 30 };

function isWildHex(ctx: NatureContext, col: number, row: number): boolean {
  if (col <= 1 || row <= 1 || col >= GRID_COLS - 2 || row >= GRID_ROWS - 2) return false;
  if (ctx.cityHexes.has(hexKey(col, row))) return false;
  const a = getAtlasHexSample(col, row);
  return a.baseCode === 'F' || a.baseCode === 'P';
}

function ringHexes(center: HexCoord, minKm: number, maxKm: number, ctx: NatureContext): HexCoord[] {
  const out: HexCoord[] = [];
  const span = Math.ceil(maxKm / 2.5) + 2;
  for (let dc = -span; dc <= span; dc++) {
    for (let dr = -span; dr <= span; dr++) {
      const h = { col: center.col + dc, row: center.row + dr };
      const d = hexDistanceKm(h, center);
      if (d < minKm || d > maxKm) continue;
      if (isWildHex(ctx, h.col, h.row)) out.push(h);
    }
  }
  return out;
}

function nearestHub(h: HexCoord): { hub: (typeof HUBS)[number]; d: number } {
  let best = HUBS[0];
  let bd = Infinity;
  for (const hub of HUBS) {
    const d = hexDistanceKm(h, hub);
    if (d < bd) {
      bd = d;
      best = hub;
    }
  }
  return { hub: best, d: bd };
}

function newGroup(
  state: WorldEconomyState,
  nat: NatureState,
  kind: WildlifeKind,
  at: HexCoord,
  count: number,
  now: number,
  note: string
): WildlifeGroupState {
  const no = nat.nextGroupNo++;
  const used = new Set(state.wildlifeGroups.map((w) => w.name));
  let name = '';
  for (let i = 0; i < PLACE_POOL.length; i++) {
    const cand = `${PLACE_POOL[(no * 5 + i) % PLACE_POOL.length]} ${KIND_SUFFIX[kind]}`;
    if (!used.has(cand)) {
      name = cand;
      break;
    }
  }
  if (!name) name = `${PLACE_POOL[no % PLACE_POOL.length]} ${KIND_SUFFIX[kind]} ${no}`;
  const pos = hexToCenter(at.col, at.row);
  const g: WildlifeGroupState = {
    id: `w-${kind}-${no}`,
    name,
    kind,
    category: kind === 'wolf_pack' || kind === 'bear' || kind === 'lynx' ? 'predator' : 'herbivore',
    col: at.col,
    row: at.row,
    x: pos.x,
    y: pos.y,
    homeCol: at.col,
    homeRow: at.row,
    count,
    aggression: kind === 'wolf_pack' ? 40 : 10,
    hunger: 30,
    calmUntilMinutes: 0,
    lastMovedAt: now,
    statusNote: note,
    lastReportedCount: count,
  };
  state.wildlifeGroups.push(g);
  return g;
}

// ---------------------------------------------------------------------------
// 2. Mevsimlik göç
// ---------------------------------------------------------------------------

/** Yaz otlağı: evine 8–28 km uzaklıkta, en yüksek (alp/kaya) ama otlanabilir altıgen. */
function ensureSummerRange(w: WildlifeGroupState, ctx: NatureContext) {
  if (w.summerCol !== undefined || w.category !== 'herbivore') return;
  let best: HexCoord | null = null;
  let bestScore = -1;
  for (const h of ringHexes({ col: w.homeCol, row: w.homeRow }, 8, 28, ctx)) {
    const a = getAtlasHexSample(h.col, h.row);
    const s = a.alpineFrac * 2 + a.rockFrac + (a.baseCode === 'P' ? 0.3 : 0);
    if (s > bestScore) {
      bestScore = s;
      best = h;
    }
  }
  if (best && bestScore > 0.25) {
    w.summerCol = best.col;
    w.summerRow = best.row;
  } else {
    w.summerCol = w.homeCol;
    w.summerRow = w.homeRow;
  }
}

/** Grubun bu mevsim yöneldiği yer. stepWildlifeGroups "ev" uzaklığını buna göre ölçer. */
export function activeHome(state: WorldEconomyState, w: WildlifeGroupState, season: SeasonId): HexCoord {
  if (w.category === 'herbivore' && (season === 'summer' || season === 'autumn') && w.summerCol !== undefined) {
    return { col: w.summerCol, row: w.summerRow ?? w.homeRow };
  }
  if (w.kind === 'wolf_pack') {
    // Kurtlar sürülerin peşinden gider: bulunduğu yerden en kalabalık yakın otçul sürüsü.
    // Aç sürü daha uzağı tarar; yakında av yoksa evine değil, avın olduğu yere yönelir.
    const reach = w.hunger >= 55 ? 70 : 50;
    const prey = state.wildlifeGroups
      .filter((h) => h.category === 'herbivore' && h.count > 3)
      .map((h) => ({ h, d: hexDistanceKm(h, { col: w.col, row: w.row }) }))
      .filter((p) => p.d < reach)
      .sort((a, b) => b.h.count / (6 + b.d) - a.h.count / (6 + a.d))[0];
    if (prey) return { col: prey.h.col, row: prey.h.row };
  }
  if (w.kind === 'bear' && season === 'autumn' && w.hunger >= 35) {
    // Kış öncesi oburluk: en yakın köyün arılıklarına ve ambarlarına doğru
    const { hub } = nearestHub({ col: w.homeCol, row: w.homeRow });
    return { col: hub.col, row: hub.row };
  }
  return { col: w.homeCol, row: w.homeRow };
}

/** Uyuyan ayı yerinden kıpırdamaz, tehdit oluşturmaz, haritada görünmez. */
export function isDormant(w: WildlifeGroupState): boolean {
  return Boolean(w.hibernating);
}

// ---------------------------------------------------------------------------
// Ana adım
// ---------------------------------------------------------------------------

export function stepNatureLife(
  state: WorldEconomyState,
  now: number,
  cal: GameCalendarState,
  season: SeasonId,
  ctx: NatureContext
) {
  const nat = ensureNature(state);
  for (const w of state.wildlifeGroups) ensureSummerRange(w, ctx);

  const seasonChanged = nat.lastSeason !== undefined && nat.lastSeason !== season;
  if (seasonChanged) onSeasonChange(state, nat, season, now, ctx);
  nat.lastSeason = season;

  stepWildfire(state, nat, season, now, ctx);
  stepBears(state, nat, season, now, ctx);
  stepSmallGameAndLynx(state, nat, season, now, ctx);

  // Günde bir kez çalışanlar
  const dayNo = Math.floor(now / DAY);
  if (nat.lastDay !== dayNo) {
    nat.lastDay = dayNo;
    stepFish(state, nat, season, now, ctx);
    stepHerdDynamics(state, nat, season, now, ctx);
    stepWolfPacks(state, nat, season, now, ctx);
    stepLegends(state, nat, season, now, cal, ctx);
  }
}

function onSeasonChange(state: WorldEconomyState, nat: NatureState, season: SeasonId, now: number, ctx: NatureContext) {
  const deer = state.wildlifeGroups.filter((w) => w.kind === 'deer_herd');
  if (season === 'summer' && deer.length > 0) {
    ctx.push(
      'wildlife_boom',
      'Geyikler yaylaya çıktı',
      'Sıcaklar bastırınca geyik sürüleri serin yaylalara çekildi. Avcılar artık daha uzağa yürüyor; kurtlar da sürülerin peşinden yukarı çıkıyor.'
    );
  } else if (season === 'winter' && deer.length > 0) {
    ctx.push(
      'wildlife_boom',
      'Sürüler vadilere indi',
      'İlk karla birlikte geyikler ve domuzlar yaylalardan vadilere, köylerin yakınına indi. Kürk avının mevsimi açıldı; kurtlar da aşağıda.'
    );
  }
}

// ---------------------------------------------------------------------------
// 1. Sürü dinamiği: bölünme, dağılma, göçmen sürüler
// ---------------------------------------------------------------------------

function stepHerdDynamics(state: WorldEconomyState, nat: NatureState, season: SeasonId, now: number, ctx: NatureContext) {
  const herbs = state.wildlifeGroups.filter((w) => w.category === 'herbivore');

  // Bölünme: kalabalık sürü ilkbahar-yaz başında ikiye ayrılır
  if (season === 'spring' || season === 'summer') {
    for (const h of herbs) {
      const K = HERB_K[h.kind] ?? 40;
      const sameKind = state.wildlifeGroups.filter((w) => w.kind === h.kind).length;
      if (h.count < K * 0.82 || sameKind >= (MAX_GROUPS[h.kind] ?? 4)) continue;
      if (ctx.rand() > 1 / 12) continue;
      const spots = ringHexes({ col: h.col, row: h.row }, 9, 22, ctx).filter(
        (s) => !state.wildlifeGroups.some((o) => o.kind === h.kind && hexDistanceKm(o, s) < 8)
      );
      if (spots.length === 0) continue;
      const at = spots[Math.floor(ctx.rand() * spots.length)];
      const moved = Math.round(h.count * 0.38);
      h.count -= moved;
      h.lastReportedCount = h.count;
      const g = newGroup(state, nat, h.kind, at, moved, now, 'Yeni otlağına alışıyor');
      ensureSummerRange(g, ctx);
      const { hub, d } = nearestHub(at);
      ctx.push(
        'wildlife_boom',
        `${h.name} bölündü`,
        `Kalabalıklaşan sürüden ${moved} baş ayrılıp ${d < 18 ? `${hub.name} yakınlarına` : 'yeni bir otlağa'} yerleşti. Ormanda artık "${g.name}" diye anılıyorlar.`,
        d < 18 ? hub.id : undefined
      );
    }
  }

  // Dağılma: uzun süre seyrek kalan sürü dağılır (son bireyler kalabalık sürülere katılır ya da avlanır)
  for (const h of herbs) {
    if (h.count <= 4) {
      nat.lowSince[h.id] ??= now;
    } else {
      delete nat.lowSince[h.id];
      continue;
    }
    const kindCount = state.wildlifeGroups.filter((w) => w.kind === h.kind).length;
    if (now - nat.lowSince[h.id] < 40 * DAY) continue;
    const tally = h.lossTally ?? {};
    const cause =
      (tally.hunters ?? 0) >= (tally.wolves ?? 0) && (tally.hunters ?? 0) >= (tally.goblins ?? 0)
        ? 'Avcılar son hayvanları da vurdu'
        : (tally.goblins ?? 0) > (tally.wolves ?? 0)
          ? 'Goblinler son hayvanları da kaçırdı'
          : 'Kurtların baskısına dayanamayan son hayvanlar dağıldı';
    const target = state.wildlifeGroups
      .filter((w) => w.kind === h.kind && w.id !== h.id)
      .sort((a, b) => hexDistanceKm(a, h) - hexDistanceKm(b, h))[0];
    if (target) target.count += Math.max(0, h.count - 1);
    state.wildlifeGroups = state.wildlifeGroups.filter((w) => w.id !== h.id);
    delete nat.lowSince[h.id];
    ctx.push(
      'wildlife_famine',
      `${h.name} dağıldı`,
      `${cause}. ${kindCount <= 1 ? 'Bölgede bu türden sürü kalmadı; avcılar eli boş dönüyor.' : 'Geriye kalan birkaç hayvan başka bir sürüye karıştı.'}`
    );
  }

  // Göçmen sürüler: bir tür azaldıysa ilkbaharda dışarıdan yeni sürü gelir
  if (season === 'spring' && now - nat.lastImmigrationAt > 160 * DAY) {
    for (const kind of ['deer_herd', 'boar_sounder'] as WildlifeKind[]) {
      const total = state.wildlifeGroups.filter((w) => w.kind === kind).reduce((a, w) => a + w.count, 0);
      const groups = state.wildlifeGroups.filter((w) => w.kind === kind).length;
      if (groups >= 2 && total >= (kind === 'deer_herd' ? 22 : 10)) continue;
      if (ctx.rand() > 1 / 20) continue;
      // Haritanın kenarındaki ormanlardan girerler
      const edge: HexCoord[] = [];
      for (let c = 3; c < GRID_COLS - 3; c += 2) {
        for (const r of [3, GRID_ROWS - 4]) if (isWildHex(ctx, c, r)) edge.push({ col: c, row: r });
      }
      for (let r = 3; r < GRID_ROWS - 3; r += 2) {
        for (const c of [3, GRID_COLS - 4]) if (isWildHex(ctx, c, r)) edge.push({ col: c, row: r });
      }
      if (edge.length === 0) continue;
      const at = edge[Math.floor(ctx.rand() * edge.length)];
      const g = newGroup(state, nat, kind, at, kind === 'deer_herd' ? 7 : 5, now, 'Uzak ormanlardan yeni gelmiş, ürkek');
      ensureSummerRange(g, ctx);
      nat.lastImmigrationAt = now;
      ctx.push(
        'wildlife_boom',
        kind === 'deer_herd' ? 'Uzak ormanlardan geyikler geldi' : 'Yeni bir domuz sürüsü görüldü',
        `Avcılar "${g.name}" adını verdikleri, ${g.count} başlık ürkek bir sürünün bölgeye girdiğini söylüyor. Yerleşene kadar avlanmazsa çoğalabilir.`
      );
      break;
    }
  }
}

function stepWolfPacks(state: WorldEconomyState, nat: NatureState, season: SeasonId, now: number, ctx: NatureContext) {
  const packs = state.wildlifeGroups.filter((w) => w.kind === 'wolf_pack');
  // Genç kurtların ayrılması: kalabalık, tok sürüden ilkbaharda
  if (season === 'spring') {
    for (const p of packs) {
      // Bölünme yalnızca kalabalık, tok ve avı bol sürüde olur (kurt başına ≥4 av).
      if (p.count < 9 || (p.fedRatio ?? 0.6) < 0.6 || (p.preyPerWolf ?? 4) < 4 || packs.length >= (MAX_GROUPS.wolf_pack ?? 2)) continue;
      if (ctx.rand() > 1 / 15) continue;
      const spots = ringHexes({ col: p.col, row: p.row }, 14, 30, ctx).filter(
        (s) => !packs.some((o) => hexDistanceKm(o, s) < 14)
      );
      if (spots.length === 0) continue;
      const at = spots[Math.floor(ctx.rand() * spots.length)];
      const n = p.count >= 12 ? 4 : 3;
      p.count -= n;
      p.lastReportedCount = p.count;
      const g = newGroup(state, nat, 'wolf_pack', at, n, now, 'Yeni bir bölge arıyor');
      g.fedRatio = 0.6;
      ctx.push(
        'predator_descent',
        'Genç kurtlar sürüden ayrıldı',
        `${p.name} içinden ${n === 4 ? 'dört' : 'üç'} genç kurt kendi bölgesini aramaya çıktı. Avcılar onlara "${g.name}" diyor; yeni bir bölgede sürü kurarlarsa çevredeki geyikler tedirgin olacak.`
      );
      break;
    }
  }
  // Bölgede hiç kurt kalmadıysa, birkaç yıl içinde uzak ormanlardan yeni bir sürü gelir
  if (packs.length === 0 && season === 'spring' && ctx.rand() < 1 / 40) {
    const herbs = state.wildlifeGroups.filter((w) => w.category === 'herbivore');
    const total = herbs.reduce((a, w) => a + w.count, 0);
    const richest = [...herbs].sort((a, b) => b.count - a.count)[0];
    if (richest && total >= 40) {
      const spots = ringHexes({ col: richest.col, row: richest.row }, 16, 32, ctx);
      if (spots.length > 0) {
        const at = spots[Math.floor(ctx.rand() * spots.length)];
        const g = newGroup(state, nat, 'wolf_pack', at, 4, now, 'Uzak ormanlardan gelmiş; yeni bölgesini kokluyor');
        g.fedRatio = 0.6;
        ctx.push(
          'predator_descent',
          'Ormanlara yeniden kurt geldi',
          `Avcılar uzak ormanlardan gelen dört kurtluk bir sürünün izini buldu; ona "${g.name}" diyorlar. Geyik bol oldukça yerleşip çoğalacaklar.`
        );
      }
    }
  }
  // İki kurda inen ve aç kalan sürü dağılır
  for (const p of packs) {
    if (p.count > 2 || (p.fedRatio ?? 1) > 0.35 || packs.length <= 1) continue;
    if (ctx.rand() > 1 / 20) continue;
    state.wildlifeGroups = state.wildlifeGroups.filter((w) => w.id !== p.id);
    ctx.push('wildlife_famine', `${p.name} dağıldı`, 'Av bulamayan son kurtlar bölgeyi terk etti; ormanın o köşesi sessizleşti.');
  }
}

// ---------------------------------------------------------------------------
// 3. Ayı ve vaşak
// ---------------------------------------------------------------------------

function stepBears(state: WorldEconomyState, nat: NatureState, season: SeasonId, now: number, ctx: NatureContext) {
  for (const b of state.wildlifeGroups.filter((w) => w.kind === 'bear')) {
    const legend = nat.legends.find((l) => l.groupId === b.id && l.status === 'yaşıyor');
    const who = legend ? legend.name : b.name;
    if (season === 'winter' && !b.hibernating) {
      b.hibernating = true;
      b.col = b.homeCol;
      b.row = b.homeRow;
      const p = hexToCenter(b.col, b.row);
      b.x = p.x;
      b.y = p.y;
      b.hunger = 15;
      b.statusNote = 'İninde kış uykusunda';
      ctx.push('wildlife_boom', `${who} kış uykusuna yattı`, 'Avcılar ayının inine çekildiğini söylüyor. Bahara kadar ormanın derinlerinde ses çıkmayacak.');
      continue;
    }
    if (season !== 'winter' && b.hibernating) {
      b.hibernating = false;
      b.hunger = 70;
      b.statusNote = 'Uykudan aç uyandı';
      ctx.push(
        'predator_descent',
        `${who} uyandı`,
        'Karlar erirken ayı ininden aç çıktı. Oduncular ve avcılar ormanda bir süre çift dolaşacak.'
      );
    }
    if (b.hibernating) {
      b.calmUntilMinutes = Math.max(b.calmUntilMinutes, now + DAY);
      continue;
    }
    // Sonbahar oburluğu: köy kıyısındaysa arılığa ya da ambara dadanır
    if (season === 'autumn') b.hunger = Math.min(95, b.hunger + 1.2);
    if (now < b.calmUntilMinutes) continue;
    const { hub, d } = nearestHub(b);
    if ((season === 'autumn' || (season === 'spring' && b.hunger > 60)) && d <= 20 && b.hunger >= 35 && ctx.rand() < 1 / 50) {
      const s = state.settlements[hub.id];
      const what = hub.id === 'basakbuku' ? 'arılıkları ve değirmen ambarını' : hub.id === 'sogutcay' ? 'tütsühaneyi' : 'av locasının et askısını';
      const loss = hub.id === 'basakbuku' ? 'tahil' : 'et';
      s.stocks[loss] = Math.max(0, s.stocks[loss] - (hub.id === 'basakbuku' ? 6 : 4));
      b.hunger = Math.max(20, b.hunger - 30);
      b.raids = (b.raids ?? 0) + 1;
      b.aggression = Math.min(90, b.aggression + 8);
      b.calmUntilMinutes = now + 12 * DAY;
      ctx.push(
        'predator_descent',
        `${who} ${dative(hub.name)} dadandı`,
        `Gece köyün ${what} dağıttı; sabah çamurda kocaman pençe izleri vardı. Köylüler lonca avcılarını çağırmayı konuşuyor.`,
        hub.id
      );
      addRumor(state, { topic: 'bear_raid', origin: hub.id, at: now, subjectId: `bear:${b.id}`, place: hub.name });
    }
  }
}

function stepSmallGameAndLynx(state: WorldEconomyState, nat: NatureState, season: SeasonId, now: number, ctx: NatureContext) {
  const dt = 4 / 24;
  const r = season === 'spring' ? 0.06 : season === 'summer' ? 0.04 : season === 'autumn' ? 0.015 : 0;
  const lynx = state.wildlifeGroups.filter((w) => w.kind === 'lynx').reduce((a, w) => a + w.count, 0);
  const trappers = 0.0015 * ((state.hunterPressure ?? 30) / 40);
  const winterLoss = season === 'winter' ? (state.weather === 'snow' ? 0.004 : 0.002) : 0;
  const g = nat.smallGame;
  nat.smallGame = Math.max(0.05, Math.min(1.4, g + (r * g * (1 - g / 1.3) - lynx * 0.0012 * g - trappers * g - winterLoss) * dt));
  // Vaşağın açlığı küçük ava bağlı
  for (const l of state.wildlifeGroups.filter((w) => w.kind === 'lynx')) {
    l.hunger = Math.max(10, Math.min(95, l.hunger + (nat.smallGame < 0.5 ? 1.5 : -0.8)));
    if (now < l.calmUntilMinutes || nat.smallGame >= 0.45 || l.hunger < 60) continue;
    const { hub, d } = nearestHub(l);
    if (d > 18 || ctx.rand() > 1 / 40) continue;
    l.hunger = 35;
    l.calmUntilMinutes = now + 4 * DAY;
    ctx.push(
      'predator_descent',
      `${hub.name} kümeslerine vaşak dadandı`,
      'Ormanda tavşan ve keklik azalınca vaşaklar köy kümeslerine indi. Bir gecede yarım düzine tavuk kayboldu; çocuklar tüyleri çitin dibinde buldu.',
      hub.id
    );
  }
}

// ---------------------------------------------------------------------------
// 4. Efsane hayvanlar
// ---------------------------------------------------------------------------

function liveLegend(nat: NatureState, kind: LegendKind): BeastLegend | undefined {
  return nat.legends.find((l) => l.kind === kind && l.status === 'yaşıyor');
}

export function legendOf(state: WorldEconomyState, groupId: string): BeastLegend | undefined {
  return state.nature?.legends.find((l) => l.groupId === groupId && l.status === 'yaşıyor');
}

function stepLegends(
  state: WorldEconomyState,
  nat: NatureState,
  season: SeasonId,
  now: number,
  cal: GameCalendarState,
  ctx: NatureContext
) {
  // Bağlı olduğu grup ortadan kalkan efsane kaybolur
  for (const l of nat.legends) {
    if (l.status !== 'yaşıyor') continue;
    if (!state.wildlifeGroups.some((w) => w.id === l.groupId)) {
      l.status = 'kayboldu';
      l.until = now;
      ctx.push('wildlife_famine', `${l.name} ortadan kayboldu`, `${l.name} uzun zamandır görülmüyor. Kimi öldüğünü, kimi başka ormanlara gittiğini söylüyor.`);
    }
  }

  // Tek Göz: büyük ve aç bir kurt sürüsünün başında beliren yaşlı önder
  if (!liveLegend(nat, 'alpha_wolf') && (season === 'winter' || season === 'autumn')) {
    const pack = state.wildlifeGroups.find((w) => w.kind === 'wolf_pack' && w.count >= 3 && w.hunger >= 55);
    const recent = nat.legends.some((l) => l.kind === 'alpha_wolf' && now - (l.until ?? l.since) < 900 * DAY);
    if (pack && !recent && ctx.rand() < 1 / 60) {
      const leg: BeastLegend = {
        id: `legend-${nat.legends.length + 1}`,
        kind: 'alpha_wolf',
        name: 'Tek Göz',
        groupId: pack.id,
        status: 'yaşıyor',
        since: now,
        sightings: 1,
        note: 'Sol gözü kör, ak yeleli, olağandan iri bir kurt. Sürüsünü tuzaklardan uzak tutuyor.',
      };
      nat.legends.push(leg);
      // Dağınık yalnız kurtlar yaşlı önderin çevresinde toplanır
      pack.count += 3;
      pack.aggression = Math.min(95, pack.aggression + 15);
      ctx.push(
        'predator_descent',
        `${pack.name} başında Tek Göz görüldü`,
        `Avcılar sürünün başında tek gözlü, iri, ak yeleli bir kurt gördüklerini anlatıyor. Dağınık yalnız kurtlar onun çevresinde toplanmış; kurtlar artık tuzaklara düşmüyor; geceleri köylere daha cesur yaklaşıyorlar.`
      );
      const { hub } = nearestHub(pack);
      addRumor(state, { topic: 'legend_wolf', origin: hub.id, at: now, subjectId: leg.id, place: hub.name, lifeDays: 40 });
    }
  }
  const wolfLeg = liveLegend(nat, 'alpha_wolf');
  if (wolfLeg) {
    const pack = state.wildlifeGroups.find((w) => w.id === wolfLeg.groupId);
    if (pack) {
      pack.aggression = Math.max(pack.aggression, 60);
      // Sürü çok küçülürse önder yaşlılıktan ölür ya da sürüyü bırakır
      if (pack.count <= 2 && ctx.rand() < 1 / 30) {
        wolfLeg.status = 'öldü';
        wolfLeg.until = now;
        ctx.push('wildlife_famine', 'Tek Göz öldü', 'Avcılar yaşlı kurt önderinin cesedini bir dere yatağında buldu. Sürü dağınık; köyler biraz rahat nefes alıyor.');
      }
    }
  }

  // Ak Geyik: bolluk yıllarında ilkbaharda birkaç haftalığına görünür
  const stag = liveLegend(nat, 'white_stag');
  if (!stag && season === 'spring' && (state.gameAbundance ?? 1) >= 1.1 && cal.year - (nat.lastStagYear ?? -99) >= 3 && ctx.rand() < 1 / 60) {
    const herd = state.wildlifeGroups.filter((w) => w.kind === 'deer_herd').sort((a, b) => b.count - a.count)[0];
    if (herd) {
      nat.lastStagYear = cal.year;
      const leg: BeastLegend = {
        id: `legend-${nat.legends.length + 1}`,
        kind: 'white_stag',
        name: 'Ak Geyik',
        groupId: herd.id,
        status: 'yaşıyor',
        since: now,
        until: now + 30 * DAY,
        sightings: 1,
        note: 'Kar beyazı, gümüş boynuzlu bir geyik. Elfler onu ormanın kutsal habercisi sayar; avlamak büyük uğursuzluktur.',
      };
      nat.legends.push(leg);
      ctx.push(
        'wildlife_boom',
        'Ak Geyik görüldü',
        `${herd.name} arasında kar beyazı, gümüş boynuzlu bir geyik görülmüş. Yeşilkoru elfleri bunu bereketli bir yılın habercisi sayıyor ve ona dokunulmamasını istiyor; bazı avcılar ise postuna servet biçiyor.`,
        'yesilkoru'
      );
      addRumor(state, { topic: 'white_stag', origin: 'camliyuva', at: now, subjectId: leg.id, place: herd.name, lifeDays: 30 });
    }
  }
  if (stag) {
    const herd = state.wildlifeGroups.find((w) => w.id === stag.groupId);
    const hunted = herd ? HUBS.some((h) => hexDistanceKm(h, herd) < 16) && (state.hunterPressure ?? 30) > 45 : false;
    if (hunted && ctx.rand() < 1 / 25) {
      stag.status = 'öldü';
      stag.until = now;
      const yk = state.settlements.yesilkoru;
      yk.unrest = Math.min(100, (yk.unrest ?? 0) + 12);
      yk.happiness = Math.max(0, yk.happiness - 8);
      ctx.push(
        'crisis',
        'Ak Geyik vuruldu',
        'Bir kaçak avcı Ak Geyik\'i vurdu. Yeşilkoru Konseyi yas ilan etti ve suçlunun bulunmasını istiyor; elflerle insanlar arasında soğuk rüzgârlar esiyor.',
        'yesilkoru'
      );
    } else if (stag.until !== undefined && now >= stag.until) {
      stag.status = 'kayboldu';
      ctx.push('wildlife_boom', 'Ak Geyik ormana karıştı', 'Ak Geyik bir sabah sisin içinde kayboldu. Elfler, yılın bereketli geçeceğine inanıyor.', 'yesilkoru');
    }
  }

  // Kara Pençe: köylere üç kez dadanmış yaşlı ayı
  const bearRecent = nat.legends.some((l) => l.kind === 'old_bear' && now - (l.until ?? l.since) < 1100 * DAY);
  if (!liveLegend(nat, 'old_bear') && !bearRecent) {
    const bear = state.wildlifeGroups.find((w) => w.kind === 'bear' && (w.raids ?? 0) >= 4);
    if (bear) {
      const leg: BeastLegend = {
        id: `legend-${nat.legends.length + 1}`,
        kind: 'old_bear',
        name: 'Kara Pençe',
        groupId: bear.id,
        status: 'yaşıyor',
        since: now,
        sightings: bear.raids ?? 3,
        note: 'Sırtında eski bir mızrak yarası olan dev, kapkara bir ayı. Köy ambarlarının yolunu ezbere biliyor.',
      };
      nat.legends.push(leg);
      bear.aggression = Math.min(95, bear.aggression + 20);
      ctx.push(
        'predator_descent',
        'Köylüler ayıya ad koydu: Kara Pençe',
        'Üç kez köylere dadanan dev ayıya artık "Kara Pençe" deniyor. Sırtında eski bir mızrak yarası olduğu anlatılıyor; loncaya ödül konması konuşuluyor.'
      );
      const { hub } = nearestHub(bear);
      addRumor(state, { topic: 'bear_raid', origin: hub.id, at: now, subjectId: leg.id, place: hub.name, lifeDays: 40 });
    }
  }
}

/** Lonca bir yırtıcıyı öldürdüğünde çağrılır: efsane bağlıysa ve şans yaver giderse efsane düşer. */
export function onPredatorSlain(state: WorldEconomyState, groupId: string, now: number, rand: () => number): BeastLegend | undefined {
  const l = legendOf(state, groupId);
  if (!l) return undefined;
  if (rand() < (l.kind === 'alpha_wolf' ? 0.35 : 0.5)) {
    l.status = 'öldü';
    l.until = now;
    // Yerini genç, henüz köylere alışmamış bir hayvan alır
    const g = state.wildlifeGroups.find((w) => w.id === groupId);
    if (g) {
      g.raids = 0;
      g.hunger = 20;
      g.aggression = Math.min(g.aggression, 35);
    }
    return l;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// 5. Balık, kuraklık, orman yangını
// ---------------------------------------------------------------------------

function stepFish(state: WorldEconomyState, nat: NatureState, season: SeasonId, now: number, ctx: NatureContext) {
  const drought = state.harvest?.quality === 'kuraklik';
  const growth = season === 'spring' ? 0.035 : season === 'summer' ? 0.025 : season === 'autumn' ? 0.012 : 0.004;
  // Avlanma çabası: Söğütçay ırmakta, Yeşilkoru ve Çamlıyuva gölde balık tutar. Açlık çabayı artırır.
  const effort = (sid: SettlementId, base: number) => base * (state.settlements[sid].foodDaysCover < 10 ? 1.3 : 1);
  const step = (key: 'irmak' | 'gol', harvest: number) => {
    const f = nat.fish[key];
    let next = f + growth * f * (1 - f / 1.2) - harvest * f;
    // Kuraklıkta ırmak çekilir: yazın balık ölür
    if (drought && key === 'irmak' && (season === 'summer' || season === 'autumn')) next -= 0.0015;
    nat.fish[key] = Math.max(0.08, Math.min(1.3, next));
  };
  step('irmak', effort('sogutcay', 0.004));
  step('gol', effort('yesilkoru', 0.0025) + effort('camliyuva', 0.0015));

  const key = 'nature:fish-low';
  const lastAt = state.lastAlertAt[key] ?? -Infinity;
  if (nat.fish.irmak < 0.5 && now - lastAt > 120 * DAY) {
    state.lastAlertAt[key] = now;
    ctx.push(
      'wildlife_famine',
      'Buzulbükü Irmağı\'nda balık azaldı',
      drought
        ? 'Kuraklıkla çekilen ırmakta balıklar sığ göllerde kaldı ve öldü. Söğütçay\'ın ağları boş çıkıyor; tütsühane yarı yarıya boş.'
        : 'Söğütçay\'ın ağları yıllardır olmadığı kadar boş çıkıyor. İhtiyarlar yavrulama mevsiminde ağ atılmamasını konuşuyor.',
      'sogutcay'
    );
    addRumor(state, { topic: 'fish', origin: 'sogutcay', at: now, place: 'Söğütçay' });
  }
}

function stepWildfire(state: WorldEconomyState, nat: NatureState, season: SeasonId, now: number, ctx: NatureContext) {
  const fire = nat.wildfire;
  if (fire) {
    if (state.weather === 'rain' || state.weather === 'storm') fire.until = Math.min(fire.until, now + DAY);
    if (now >= fire.until) {
      ctx.push('wildlife_boom', `${fire.name} yangını söndü`, 'Kül olmuş ormanda ilk filizler çıkmaya başladı bile. Otlak birkaç yılda geri gelecek; sürüler o zamana kadar başka yerde.');
      nat.wildfire = undefined;
    }
    return;
  }
  const drought = state.harvest?.quality === 'kuraklik';
  const dry = drought ? 1 : state.harvest?.quality === 'zayif' ? 0.3 : 0.05;
  if (!(season === 'summer' || season === 'autumn') || state.weather === 'rain' || state.weather === 'snow') return;
  // Kuraklık yılında yazda birkaç kez, normal yıllarda çok nadiren
  if (ctx.rand() > dry / 1200) return;
  const forests: HexCoord[] = [];
  for (const w of state.wildlifeGroups) {
    for (const h of ringHexes(w, 0, 12, ctx)) if (getAtlasHexSample(h.col, h.row).baseCode === 'F') forests.push(h);
  }
  if (forests.length === 0) return;
  const at = forests[Math.floor(ctx.rand() * forests.length)];
  const name = PLACE_POOL[(at.col * 7 + at.row) % PLACE_POOL.length];
  nat.wildfire = { col: at.col, row: at.row, name, since: now, until: now + (4 + Math.floor(ctx.rand() * 5)) * DAY };
  // Otlak yanar
  const burned = [at, ...getHexNeighbors(at.col, at.row).map((n) => ({ col: n.col, row: n.row }))];
  nat.burned ??= {};
  for (const h of burned) {
    state.hexHerbRichness[hexKey(h.col, h.row)] = 0.12;
    nat.burned[hexKey(h.col, h.row)] = now + 200 * DAY;
  }
  // Yakındaki sürüler kaçar ve kayıp verir
  for (const w of state.wildlifeGroups) {
    const d = hexDistanceKm(w, at);
    if (d > 10) continue;
    if (w.category === 'herbivore') {
      const lost = Math.round(w.count * 0.15);
      w.count = Math.max(3, w.count - lost);
      tallyWildlifeLoss(w, 'winter', lost);
    }
    const away = ringHexes(at, 14, 24, ctx);
    if (away.length > 0) {
      const to = away[Math.floor(ctx.rand() * away.length)];
      w.homeCol = to.col;
      w.homeRow = to.row;
      w.summerCol = undefined;
      ensureSummerRange(w, ctx);
    }
  }
  const { hub, d } = nearestHub(at);
  ctx.push(
    'crisis',
    `${name} ormanı yanıyor`,
    `${drought ? 'Kurak yazın kavurduğu' : 'Kuru'} ormanda yangın çıktı. Duman ${d < 20 ? hub.name : 'uzak köyler'}den görülüyor; geyikler ve domuzlar kaçışıyor, otlak küle döndü.`,
    d < 20 ? hub.id : undefined
  );
  addRumor(state, { topic: 'wildfire', origin: d < 20 ? hub.id : 'camliyuva', at: now, place: name });
}

/** Söğütçay ve göl yerleşimlerinin balık verimi çarpanı. */
export function getFishYield(state: WorldEconomyState, key: 'irmak' | 'gol'): number {
  const f = state.nature?.fish[key] ?? 1;
  return Math.max(0.45, Math.min(1.1, 0.4 + 0.6 * f));
}

export function getWildfire(state: WorldEconomyState): WildfireState | undefined {
  return state.nature?.wildfire;
}
