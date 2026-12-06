import type {
  GoodId,
  SettlementId,
  SettlementSimState,
  StockRecord,
  WorldEconomyState,
  WorldEventKind,
} from './economySimulation';
import type { GameCalendarState } from './gameTime';
import { ablative, dative, locative } from './turkishText';
import { addRumor } from './rumorNetwork';
import { rulerAddress } from './leaderFamilies';

/**
 * Şehir hayatı: fiyatlar, halkın huzursuzluğu, krizler, mülteciler ve gelenekler.
 *
 * Zincir:
 *   ambar stoğu → fiyat → mutluluk ve huzursuzluk → karaborsa → isyan → muhafız/lord tepkisi
 *   hastalık + şifalı ot kıtlığı → salgın
 *   suç oranı → hırsızlık dalgası
 *   köy çevresinde uzun süren goblin tehdidi → köylüler şehre sığınır, tehdit geçince döner
 *   takvim → şenlikler (kriz ya da kıtlık varsa iptal edilir ve halk öfkelenir)
 * Ağır hesaplar günde bir kez (06:00) yapılır; rastgelelik `ctx.rand` (simülasyonun
 * deterministik üreteci) üzerinden gelir.
 */

export type CrisisKind = 'plague' | 'fire' | 'crime_wave' | 'riot' | 'black_market';

export interface ActiveCrisis {
  kind: CrisisKind;
  startedAt: number;
  untilMinutes: number;
}

export type FestivalId = 'bahar' | 'yedi_dal' | 'hasat' | 'av' | 'gundonumu';

export interface ActiveFestival {
  id: FestivalId;
  name: string;
  untilMinutes: number;
}

export interface RefugeeGroup {
  from: SettlementId;
  to: SettlementId;
  count: number;
  since: number;
}

export type HarvestQuality = 'bereketli' | 'olagan' | 'zayif' | 'kuraklik';

export interface HarvestYear {
  year: number;
  quality: HarvestQuality;
  /** Büyüme ve hasat döneminde tahıl üretim çarpanı */
  mult: number;
}

const HARVEST_TABLE: { quality: HarvestQuality; chance: number; mult: number }[] = [
  { quality: 'bereketli', chance: 0.2, mult: 1.15 },
  { quality: 'olagan', chance: 0.45, mult: 1.0 },
  { quality: 'zayif', chance: 0.22, mult: 0.8 },
  { quality: 'kuraklik', chance: 0.13, mult: 0.6 },
];
/** Hasadın etkilediği günler: ekimden hasat sonuna (yılın 60.-275. günleri). */
const GROWING_START_DAY = 60;
const GROWING_END_DAY = 275;

/** Bu yılın hasat çarpanı; elf meyve bahçeleri kuraklıktan daha az etkilenir. */
export function getHarvestMultiplier(state: WorldEconomyState, day: number, settlementId: SettlementId): number {
  const h = state.harvest;
  if (!h || day < GROWING_START_DAY || day > GROWING_END_DAY) return 1;
  if (settlementId === 'yesilkoru') return 1 - (1 - h.mult) * 0.5;
  return h.mult;
}

export interface CityLifeContext {
  rand: () => number;
  push: (kind: WorldEventKind, title: string, detail: string, settlementId?: SettlementId) => void;
}

const DAY = 24 * 60;
const CIVILIZED: SettlementId[] = ['altinova', 'yesilkoru', 'camliyuva', 'basakbuku', 'sogutcay'];
const VILLAGES: SettlementId[] = ['basakbuku', 'sogutcay'];

const NAME: Record<string, string> = {
  altinova: 'Altınova',
  yesilkoru: 'Yeşilkoru',
  camliyuva: 'Çamlıyuva',
  basakbuku: 'Başakbükü',
  sogutcay: 'Söğütçay',
};

const GOODS: GoodId[] = ['tahil', 'et', 'tuz', 'odun', 'demir', 'ozel'];

const FESTIVALS: {
  id: FestivalId;
  name: string;
  day: number;
  days: number;
  places: SettlementId[];
  intro: string;
}[] = [
  {
    id: 'bahar',
    name: 'Bahar Şenliği',
    day: 21,
    days: 2,
    places: ['altinova', 'basakbuku', 'sogutcay', 'camliyuva'],
    intro: 'Meydanlarda çiçekli direkler kuruldu, gençler dans ediyor, tüccarlar kış sonrası ilk tezgâhlarını açtı.',
  },
  {
    id: 'yedi_dal',
    name: 'Yedi Dal Konseyi Şöleni',
    day: 140,
    days: 3,
    places: ['yesilkoru'],
    intro: 'Elf konseyi kutsal korunun altında toplandı; fenerler ağaç dallarına asıldı, ezgiler gece boyu sürüyor.',
  },
  {
    id: 'hasat',
    name: 'Hasat Bayramı',
    day: 200,
    days: 3,
    places: ['altinova', 'basakbuku', 'sogutcay'],
    intro: 'Son demetler bağlandı; değirmenler süslendi, han önlerinde uzun sofralar kuruldu.',
  },
  {
    id: 'av',
    name: 'Çamlıyuva Av Şenliği',
    day: 232,
    days: 2,
    places: ['camliyuva'],
    intro: 'Avcılar yılın en iyi postlarını sergiliyor; okçuluk yarışları ve ateş başı hikâyeleri başladı.',
  },
  {
    id: 'gundonumu',
    name: 'Kış Gündönümü Ateşleri',
    day: 300,
    days: 1,
    places: ['altinova', 'yesilkoru', 'camliyuva', 'basakbuku', 'sogutcay'],
    intro: 'Yılın en uzun gecesinde tepelerde ateşler yakıldı; sıcak şarap ve dualarla bahar bekleniyor.',
  },
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function throttled(state: WorldEconomyState, key: string, now: number, days: number): boolean {
  const lastAt = state.lastAlertAt[key] ?? -Infinity;
  if (now - lastAt < days * DAY) return true;
  state.lastAlertAt[key] = now;
  return false;
}

function hasCrisis(s: SettlementSimState, kind: CrisisKind): boolean {
  return (s.crises ?? []).some((c) => c.kind === kind);
}

function startCrisis(s: SettlementSimState, kind: CrisisKind, now: number, days: number) {
  s.crises = [...(s.crises ?? []), { kind, startedAt: now, untilMinutes: now + days * DAY }];
}

export function getFoodPriceIndex(s: SettlementSimState): number {
  const p = s.priceIndex;
  if (!p) return 1;
  return p.tahil * 0.6 + p.et * 0.4;
}

export function createInitialPriceIndex(): StockRecord {
  return { tahil: 1, et: 1, tuz: 1, odun: 1, demir: 1, ozel: 1 };
}

// ---------------------------------------------------------------------------
// Fiyat motoru
// ---------------------------------------------------------------------------

function stepPrices(state: WorldEconomyState, s: SettlementSimState, now: number, ctx: CityLifeContext) {
  const p = (s.priceIndex = s.priceIndex ?? createInitialPriceIndex());
  const blackMarket = hasCrisis(s, 'black_market');
  for (const g of GOODS) {
    const comfortable = Math.max(s.reserveFloor[g] * 2, s.capacity[g] * 0.3, 1);
    const ratio = Math.max(0.05, s.stocks[g] / comfortable);
    let target = clamp(Math.pow(ratio, -0.55), 0.6, 3.2);
    if (blackMarket && g === 'tahil') target *= 1.35;
    if (s.festival && (g === 'et' || g === 'ozel')) target *= 1.1;
    p[g] = Number((p[g] + (target - p[g]) * 0.3).toFixed(3));
  }

  const food = getFoodPriceIndex(s);
  const name = NAME[s.id];
  const band = food >= 2.1 ? 2 : food >= 1.45 ? 1 : food < 1.15 ? 0 : (s.priceBand ?? 0);
  const prev = s.priceBand ?? 0;
  s.priceBand = band;
  if (band > prev) {
    if (band === 1) {
      ctx.push(
        'market',
        `${locative(name)} ekmek pahalandı`,
        `Ambarlar boşaldıkça fırıncılar fiyatı artırdı; bir somun artık eskisinin yaklaşık ${food.toFixed(1).replace('.', ',')} katı. Pazarda homurdanmalar başladı.`,
        s.id
      );
    } else {
      ctx.push(
        'market',
        `${locative(name)} ekmek fiyatı ikiye katlandı`,
        `Fırınların önünde sabah kuyrukları uzuyor. Yoksul mahallelerde insanlar öğün atlamaya başladı; öfke büyüyor.`,
        s.id
      );
      addRumor(state, { topic: 'price', origin: s.id, at: now, place: name, subjectId: `price:${s.id}` });
    }
  } else if (band === 0 && prev >= 1) {
    ctx.push(
      'market',
      `${locative(name)} fiyatlar normale döndü`,
      `Ambarlar yeniden doldu; fırın önündeki kuyruklar dağıldı ve pazarın havası yumuşadı.`,
      s.id
    );
  }

  // Pahalı ekmek mutluluğu kalıcı olarak aşağı çeker.
  if (food > 1.25) s.happiness = clamp(s.happiness - (food - 1.25) * 1.2, 0, 100);
}

// ---------------------------------------------------------------------------
// Huzursuzluk, karaborsa ve isyan
// ---------------------------------------------------------------------------

function stepUnrest(state: WorldEconomyState, s: SettlementSimState, now: number, ctx: CityLifeContext) {
  const food = getFoodPriceIndex(s);
  const isElven = s.id === 'yesilkoru';
  let target = 0;
  target += Math.max(0, food - 1.1) * 38;
  target += Math.max(0, 55 - s.happiness) * 0.7;
  target += Math.max(0, s.illnessRatePct - 0.6) * 30;
  for (const c of s.crises ?? []) {
    target += c.kind === 'plague' ? 18 : c.kind === 'black_market' ? 10 : c.kind === 'crime_wave' ? 8 : c.kind === 'fire' ? 6 : 0;
  }
  const hostedRefugees = (state.refugees ?? []).filter((r) => r.to === s.id).reduce((a, r) => a + r.count, 0);
  if (hostedRefugees > 0) target += Math.min(10, hostedRefugees / 4);
  if (s.festival) target -= 15;
  if (isElven) target *= 0.6; // Yedi Dal Konseyi ve elf geleneği halkı daha sakin tutar
  target = clamp(target, 0, 100);
  const prev = s.unrest ?? 0;
  s.unrest = Number((prev + (target - prev) * 0.2).toFixed(2));

  if (s.unrest > 35) s.crimeRate = clamp(s.crimeRate + (s.unrest - 35) * 0.03, 0, 100);

  const name = NAME[s.id];
  // Karaborsa: halk öfkeli ve ekmek pahalıyken tüccarlar tahılı saklar.
  const bmCalm = now - (state.lastAlertAt[`bm-end:${s.id}`] ?? -Infinity) < 20 * DAY;
  if (!isElven && !bmCalm && !hasCrisis(s, 'black_market') && s.unrest >= 40 && food >= 1.6) {
    startCrisis(s, 'black_market', now, 12);
    ctx.push(
      'crisis',
      `${locative(name)} karaborsa`,
      `Bazı tüccarlar tahılı depolarına kilitleyip arka kapıdan fahiş fiyata satıyor. Muhafızlar göz yumuyor, halk iyice öfkeleniyor.` +
        (s.id === 'altinova' ? ' Pazarda, tüccarların geceleri hazinedarın adamlarıyla görüştüğü fısıldanıyor.' : ''),
      s.id
    );
    addRumor(state, { topic: 'black_market', origin: s.id, at: now, place: name, subjectId: `bm:${s.id}` });
  }

  // İsyan: huzursuzluk taşınca.
  const riotCalm = now - (state.lastAlertAt[`riot:${s.id}`] ?? -Infinity) < 30 * DAY;
  if (!isElven && !riotCalm && !hasCrisis(s, 'riot') && s.unrest >= 72 && s.population >= 150 && ctx.rand() < 0.35) {
    startCrisis(s, 'riot', now, 2);
    state.lastAlertAt[`riot:${s.id}`] = now;
    s.stocks.ozel = Math.max(0, s.stocks.ozel * 0.92);
    s.happiness = clamp(s.happiness - 6, 0, 100);
    s.popAccumulator -= Math.max(1, s.population * 0.0004);
    ctx.push(
      'crisis',
      `${locative(name)} isyan çıktı`,
      riotText(s.id, state),
      s.id
    );
    addRumor(state, { topic: 'riot', origin: s.id, at: now, place: name, subjectId: `riot:${s.id}` });
  }
}

function riotText(id: SettlementId, state: WorldEconomyState): string {
  const ruler = rulerAddress(id, state);
  switch (id) {
    case 'altinova':
      return `Aç kalabalık Büyük Pazar'daki tahıl tüccarlarının dükkânlarını bastı, Lordun Konağı'na yürüdü. Muhafızlarla çatışmada yaralananlar var.`;
    case 'camliyuva':
      return `Ocak Meydanı'nda toplanan öfkeli avcılar Büyük Klan Konağı'nın kilerini zorladı. ${ruler} kalabalığın önüne çıkıp kan dökülmesini zor önledi.`;
    case 'basakbuku':
      return `Köy meydanında toplanan öfkeli kalabalık değirmenin ambarını zorladı. ${ruler} kapıda durup yalvardı; komşular birbirine düştü.`;
    case 'sogutcay':
      return `İskele başında toplanan kalabalık tütsühanenin ve kereste deposunun kapısını kırdı. ${ruler} bile sözünü dinletemedi.`;
    default:
      return `Öfkeli bir kalabalık ambarları zorladı; komşular birbirine düştü.`;
  }
}

function endCrisis(state: WorldEconomyState, s: SettlementSimState, c: ActiveCrisis, now: number, ctx: CityLifeContext) {
  const name = NAME[s.id];
  if (c.kind === 'riot') {
    s.unrest = Math.max(0, (s.unrest ?? 0) - 40);
    s.crimeRate = Math.max(0, s.crimeRate - 6);
    s.happiness = clamp(s.happiness - 2, 0, 100);
    let lordNote = '';
    if (s.id === 'altinova' && !throttled(state, 'lord:granary', now, 60)) {
      const release = Math.min(90, s.capacity.tahil * 0.035);
      s.stocks.tahil = Math.min(s.capacity.tahil, s.stocks.tahil + release);
      s.unrest = Math.max(0, s.unrest - 10);
      lordNote = ` ${rulerAddress('altinova', state)}, konağın kiler ambarını açtırıp halka tahıl dağıttı.`;
    }
    ctx.push(
      'crisis',
      `${locative(name)} düzen sağlandı`,
      `Muhafızlar sokakları yeniden tuttu, elebaşları zindana atıldı.${lordNote}`,
      s.id
    );
  } else if (c.kind === 'plague') {
    ctx.push('crisis', `${locative(name)} salgın geriledi`, `Şifahaneye yetişen bitkiler ve sıkı karantinayla hastalık yayılmayı bıraktı.`, s.id);
  } else if (c.kind === 'black_market') {
    state.lastAlertAt[`bm-end:${s.id}`] = now;
    ctx.push('market', `${locative(name)} karaborsa dağıldı`, `Fiyatlar yatışınca saklanan tahıl tezgâhlara geri döndü.`, s.id);
  } else if (c.kind === 'crime_wave') {
    ctx.push('crisis', `${locative(name)} hırsızlık dalgası dindi`, `Gece devriyeleri artırıldı; sokaklar yeniden sakin.`, s.id);
  }
}

// ---------------------------------------------------------------------------
// Krizler: salgın, yangın, hırsızlık dalgası
// ---------------------------------------------------------------------------

function stepCrises(state: WorldEconomyState, s: SettlementSimState, now: number, cal: GameCalendarState, ctx: CityLifeContext) {
  const name = NAME[s.id];
  const herbFill = s.medicinalHerbStock / Math.max(1, s.medicinalHerbCapacity);

  // Süresi biten ya da koşulu ortadan kalkan krizleri kapat.
  const stillActive: ActiveCrisis[] = [];
  for (const c of s.crises ?? []) {
    let over = now >= c.untilMinutes;
    if (c.kind === 'plague' && herbFill >= 0.5 && now - c.startedAt > 5 * DAY) over = true;
    if (c.kind === 'black_market' && getFoodPriceIndex(s) < 1.3) over = true;
    if (c.kind === 'crime_wave' && s.crimeRate < 20) over = true;
    if (over) endCrisis(state, s, c, now, ctx);
    else stillActive.push(c);
  }
  s.crises = stillActive;

  // Süren krizlerin günlük etkileri
  for (const c of s.crises) {
    if (c.kind === 'plague') {
      s.illnessRatePct = Math.max(s.illnessRatePct, 1.1);
      s.medicinalHerbStock = Math.max(0, s.medicinalHerbStock - 1);
      s.popAccumulator -= s.population * 0.0008;
    } else if (c.kind === 'black_market') {
      s.stocks.tahil = Math.max(0, s.stocks.tahil * 0.985);
      s.crimeRate = clamp(s.crimeRate + 0.6, 0, 100);
    } else if (c.kind === 'crime_wave') {
      s.stocks.ozel = Math.max(0, s.stocks.ozel * 0.992);
      s.happiness = clamp(s.happiness - 0.4, 0, 100);
    }
  }

  // Salgın: hastalık yüksek ve şifalı ot tükenmişken
  if (!hasCrisis(s, 'plague') && s.illnessRatePct >= 0.85 && herbFill < 0.3 && ctx.rand() < 0.18) {
    startCrisis(s, 'plague', now, 30);
    ctx.push(
      'crisis',
      `${locative(name)} salgın baş gösterdi`,
      `Ateşli bir öksürük evden eve yayılıyor; şifahane dolup taştı ve şifalı ot neredeyse bitti. Ormandan bitki getirecek ellere ihtiyaç var.`,
      s.id
    );
    addRumor(state, { topic: 'plague', origin: s.id, at: now, place: name, subjectId: `plague:${s.id}` });
  }

  // Yangın: kuru yaz, açık hava ve dolu odun depoları riski artırır.
  // Bir yangından sonra 45 gün aynı yerde yeni yangın çıkmaz (insanlar dikkatli, depolar boş).
  const lastFireAt = state.lastAlertAt[`fire:${s.id}`] ?? -Infinity;
  if (!hasCrisis(s, 'fire') && now - lastFireAt >= 45 * DAY) {
    let chance = 0.0012;
    if (cal.season === 'summer') chance += 0.0015;
    if (state.harvest?.quality === 'kuraklik' && cal.season !== 'winter') chance *= 2;
    if (state.weather === 'clear') chance *= 1.3;
    if (state.weather === 'rain' || state.weather === 'storm') chance *= 0.3;
    if (s.stocks.odun / Math.max(1, s.capacity.odun) > 0.6) chance *= 1.4;
    if (s.id === 'yesilkoru') chance *= 0.5;
    if (ctx.rand() < chance) {
      state.lastAlertAt[`fire:${s.id}`] = now;
      startCrisis(s, 'fire', now, 4);
      s.stocks.odun *= 0.82;
      s.stocks.tahil *= 0.94;
      s.stocks.ozel *= 0.94;
      s.happiness = clamp(s.happiness - 5, 0, 100);
      const dead = Math.floor(ctx.rand() * 4);
      s.popAccumulator -= dead;
      const where =
        s.id === 'altinova'
          ? 'Demirci mahallesinde bir ocaktan sıçrayan kıvılcım'
          : s.id === 'yesilkoru'
            ? 'Kuru bir yaz gecesi düşen yıldırım'
            : s.id === 'sogutcay'
              ? 'Kereste deposunda devrilen bir fener'
              : s.id === 'camliyuva'
                ? 'Tütsühanede kontrolden çıkan ateş'
                : 'Samanlıkta unutulan bir kandil';
      ctx.push(
        'crisis',
        `${locative(name)} yangın`,
        `${where} kısa sürede yayıldı. Kova zinciri sabaha kadar çalıştı; odun ve erzak depolarının bir kısmı kül oldu${dead > 0 ? `, ${dead} kişi hayatını kaybetti` : ''}.`,
        s.id
      );
      addRumor(state, { topic: 'fire', origin: s.id, at: now, place: name, subjectId: `fire:${s.id}:${now}` });
    }
  }

  // Hırsızlık dalgası
  if (!hasCrisis(s, 'crime_wave') && s.crimeRate >= 28 && ctx.rand() < 0.25) {
    startCrisis(s, 'crime_wave', now, 10);
    ctx.push(
      'crisis',
      `${locative(name)} hırsızlık dalgası`,
      `Geceleri dükkân kepenkleri zorlanıyor, pazarda kese kesiciler cirit atıyor. Esnaf kendi bekçisini tutmaya başladı.`,
      s.id
    );
    addRumor(state, { topic: 'crime_wave', origin: s.id, at: now, place: name, subjectId: `crime:${s.id}` });
  }
}

// ---------------------------------------------------------------------------
// Mülteciler: goblin tehdidi altındaki köylüler şehre sığınır
// ---------------------------------------------------------------------------

function stepRefugees(state: WorldEconomyState, now: number, ctx: CityLifeContext) {
  let refugees: RefugeeGroup[] = state.refugees ?? [];
  const alt = state.settlements.altinova;
  for (const vid of VILLAGES) {
    const v = state.settlements[vid];
    const rw = state.ruralWork[vid as 'basakbuku' | 'sogutcay'];
    const campThreat =
      rw?.status === 'sheltered_threat' && !!rw.threatSource && state.goblinCamps.some((c) => c.name === rw.threatSource);
    v.threatDays = campThreat ? (v.threatDays ?? 0) + 1 : 0;

    const existing: RefugeeGroup | undefined = refugees.find((r) => r.from === vid);
    if (!existing && (v.threatDays ?? 0) >= 3) {
      const count = Math.max(4, Math.round(v.population * 0.08));
      v.population -= count;
      alt.population += count;
      refugees = [...refugees, { from: vid, to: 'altinova', count, since: now }];
      ctx.push(
        'crisis',
        `${NAME[vid]} köylüleri Altınova'ya sığındı`,
        `Günlerdir süren goblin tehdidi yüzünden ${count} köylü hayvanlarını ve tarlalarını bırakıp surların ardına geldi. Şehirde hem yer hem ekmek daralıyor.`,
        'altinova'
      );
      addRumor(state, { topic: 'refugees', origin: vid, at: now, place: NAME[vid], subjectId: `ref:${vid}` });
    } else if (existing && (v.threatDays ?? 0) === 0 && now - existing.since >= 4 * DAY) {
      const back = Math.min(existing.count, Math.max(0, alt.population - Math.round(alt.maxPopulation * 0.72)));
      alt.population -= back;
      v.population += back;
      refugees = refugees.filter((r) => r !== existing);
      ctx.push(
        'civic',
        `${NAME[vid]} köylüleri evlerine döndü`,
        `Tehdit dağılınca sığınan ${back} köylü tarlalarına geri döndü. Kırık çitler ve boş ağıllar onları bekliyor.`,
        vid
      );
    }
  }
  state.refugees = refugees;
}

// ---------------------------------------------------------------------------
// Takvim ve şenlikler
// ---------------------------------------------------------------------------

function stepFestivals(state: WorldEconomyState, now: number, cal: GameCalendarState, ctx: CityLifeContext) {
  for (const id of CIVILIZED) {
    const s = state.settlements[id];
    if (s.festival && now >= s.festival.untilMinutes) s.festival = undefined;
  }
  for (const f of FESTIVALS) {
    if (cal.day !== f.day) continue;
    const held: SettlementId[] = [];
    const cancelled: { id: SettlementId; why: string }[] = [];
    for (const id of f.places) {
      const s = state.settlements[id];
      const food = getFoodPriceIndex(s);
      let why = '';
      if (hasCrisis(s, 'plague')) why = 'salgın yüzünden';
      else if (hasCrisis(s, 'riot')) why = 'sokaklardaki kargaşa yüzünden';
      else if (food >= 1.8) why = 'kıtlık ve pahalılık yüzünden';
      else if (f.id === 'av' && (state.gameAbundance ?? 1) < 0.7) why = 'ormanda av kalmadığı için';
      if (why) {
        cancelled.push({ id, why });
        s.unrest = clamp((s.unrest ?? 0) + 6, 0, 100);
        s.happiness = clamp(s.happiness - 2, 0, 100);
        continue;
      }
      held.push(id);
      s.festival = { id: f.id, name: f.name, untilMinutes: now + f.days * DAY };
      s.happiness = clamp(s.happiness + 5, 0, 100);
      s.unrest = clamp((s.unrest ?? 0) - 12, 0, 100);
      s.stocks.et *= 0.97;
      s.stocks.ozel *= 0.97;
      s.crimeRate = clamp(s.crimeRate + 2, 0, 100); // kalabalıkta yankesiciler
    }
    if (held.length > 0) {
      ctx.push(
        'festival',
        `${f.name} başladı`,
        `${held.map((h) => NAME[h]).join(', ')}: ${f.intro}`,
        held[0]
      );
    }
    for (const c of cancelled) {
      ctx.push(
        'festival',
        `${locative(NAME[c.id])} ${f.name} iptal edildi`,
        `Bu yıl şenlik ${c.why} yapılamadı. Halk hayal kırıklığı içinde; kahvelerde yönetime sitem ediliyor.`,
        c.id
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Hasat yılı: yağışa göre bereketli, olağan, zayıf ya da kuraklık
// ---------------------------------------------------------------------------

function stepHarvestYear(state: WorldEconomyState, now: number, cal: GameCalendarState, ctx: CityLifeContext) {
  if (!state.harvest || state.harvest.year !== cal.year) {
    const rollHarvest = () => {
      let roll = ctx.rand();
      for (const row of HARVEST_TABLE) {
        if (roll < row.chance) return row;
        roll -= row.chance;
      }
      return HARVEST_TABLE[1];
    };
    let pick = rollHarvest();
    // Üst üste kötü yıllar olabilir ama nadirdir: geçen yıl kötüyse kötü sonuç yarı yarıya yeniden çekilir.
    const lastWasBad = state.harvest && (state.harvest.quality === 'zayif' || state.harvest.quality === 'kuraklik');
    if (lastWasBad && pick.mult < 1 && ctx.rand() < 0.5) pick = rollHarvest();
    state.harvest = { year: cal.year, quality: pick.quality, mult: pick.mult };
  }
  const h = state.harvest;
  // Yazın başında ekinlerin durumu belli olur
  if (cal.day === 95) {
    if (h.quality === 'bereketli') {
      ctx.push(
        'market',
        'Bereketli bir yıl bekleniyor',
        'Bahar yağmurları tam zamanında geldi; başaklar dolgun, değirmenciler yoğun bir hasat mevsimine hazırlanıyor.',
        'basakbuku'
      );
    } else if (h.quality === 'zayif') {
      ctx.push(
        'market',
        'Bahar yağmurları az geldi',
        'Başaklar cılız kaldı; köylüler bu yıl hasadın zayıf olacağından endişeli. Akıllı tüccarlar şimdiden tahıl stokluyor.',
        'basakbuku'
      );
      addRumor(state, { topic: 'drought', origin: 'basakbuku', at: now, place: 'Kuzey ovası', subjectId: `harvest:${h.year}` });
    } else if (h.quality === 'kuraklik') {
      ctx.push(
        'crisis',
        'Kuraklık',
        'Haftalardır damla yağmur düşmedi. Dereler çekildi, tarlalar çatlıyor, kuyular dibini gösteriyor. Bu kış ekmek pahalı olacak; kuru otlar yüzünden yangın riski de arttı.',
        'basakbuku'
      );
      addRumor(state, { topic: 'drought', origin: 'basakbuku', at: now, place: 'Kuzey ovası', subjectId: `harvest:${h.year}` });
      for (const id of CIVILIZED) {
        const s = state.settlements[id];
        s.unrest = clamp((s.unrest ?? 0) + 4, 0, 100);
      }
    }
  }
  // Hasat bitince sonuç
  if (cal.day === 230 && h.quality !== 'olagan') {
    const text =
      h.quality === 'bereketli'
        ? { t: 'Ambarlar ağzına kadar doldu', d: 'Yılın hasadı beklenenden de iyi çıktı; köylerde düğünler, şehirde bol ve ucuz ekmek var.' }
        : h.quality === 'zayif'
          ? { t: 'Hasat zayıf kaldı', d: 'Ambarlar yarı boş; köylüler kışı tutumlu geçirmek zorunda. Tahıl fiyatlarının artması bekleniyor.' }
          : { t: 'Kuraklık hasadı yaktı', d: 'Tarlalardan alınan ürün olağanın yarısı bile değil. Kış uzun ve aç geçecek; dış kervanlara her zamankinden çok iş düşüyor.' };
    ctx.push('market', text.t, text.d, 'basakbuku');
  }
}

// ---------------------------------------------------------------------------
// Kıtlık yardımı: ekmek çok pahalanınca bolluk içindeki komşu yardım kervanı yollar
// ---------------------------------------------------------------------------

function stepFamineRelief(state: WorldEconomyState, now: number, ctx: CityLifeContext) {
  for (const id of CIVILIZED) {
    const s = state.settlements[id];
    if (getFoodPriceIndex(s) < 2.0) continue;
    if (now - (state.lastAlertAt[`relief:${id}`] ?? -Infinity) < 25 * DAY) continue;
    let donor: SettlementSimState | null = null;
    let best = 0;
    for (const otherId of CIVILIZED) {
      if (otherId === id) continue;
      const o = state.settlements[otherId];
      if (getFoodPriceIndex(o) > 1.3) continue;
      const surplus = o.stocks.tahil - o.reserveFloor.tahil * 1.5;
      if (surplus > best) {
        best = surplus;
        donor = o;
      }
    }
    const room = Math.max(0, s.capacity.tahil - s.stocks.tahil);
    if (donor) {
      const amount = Math.min(best * 0.25, s.capacity.tahil * 0.15, room);
      if (amount < 5) continue;
      donor.stocks.tahil -= amount;
      s.stocks.tahil += amount;
      s.unrest = clamp((s.unrest ?? 0) - 8, 0, 100);
      donor.happiness = clamp(donor.happiness + 1, 0, 100);
      state.lastAlertAt[`relief:${id}`] = now;
      ctx.push(
        'market',
        `${ablative(NAME[donor.id])} ${dative(NAME[id])} yardım kervanı`,
        `${NAME[donor.id]} ambarlarındaki fazlayı paylaştı: yaklaşık ${Math.round(amount)} ölçek tahıl yola çıktı. Fırın kuyruklarında umut yeniden yeşerdi.`,
        id
      );
    } else if (id === 'altinova') {
      const amount = Math.min(120, room);
      if (amount < 5) continue;
      s.stocks.tahil += amount;
      s.unrest = clamp((s.unrest ?? 0) - 6, 0, 100);
      state.lastAlertAt[`relief:${id}`] = now;
      ctx.push(
        'market',
        'Doğu Kervanı tahıl getirdi',
        `${rulerAddress('altinova', state)}, hazineden ödeme yaparak doğudaki ovalardan ${Math.round(amount)} ölçek tahıl getirtti. Fiyatlar biraz yumuşayacak.`,
        id
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Giriş noktası
// ---------------------------------------------------------------------------

/** Her simülasyon saatinde çağrılır; asıl hesaplar günde bir kez 06:00'da yapılır. */
export function stepCityLife(
  state: WorldEconomyState,
  now: number,
  cal: GameCalendarState,
  ctx: CityLifeContext
) {
  if (cal.hour !== 6) return;
  stepHarvestYear(state, now, cal, ctx);
  for (const id of CIVILIZED) {
    const s = state.settlements[id];
    stepPrices(state, s, now, ctx);
    stepCrises(state, s, now, cal, ctx);
    stepUnrest(state, s, now, ctx);
  }
  stepFamineRelief(state, now, ctx);
  stepRefugees(state, now, ctx);
  stepFestivals(state, now, cal, ctx);
}
