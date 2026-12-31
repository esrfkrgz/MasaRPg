import type { SettlementId, WorldEconomyState } from './economySimulation';
import { getLeaderFamily, getRuler } from './leaderFamilies';
import { getSettlementContent } from './settlements';
import { addReputation, getSettlementName } from './settlementPolitics';
import { locative } from './turkishText';

/**
 * Söylenti ağı (deterministik).
 *
 * Bir olay oluştuğu yerde "görgü tanığı" bilgisi olarak doğar. Oradan iki yolla yayılır:
 *  - Kervanlar: bir sevkiyat varınca, yola çıktığı yerde o an bilinen söylentileri taşır.
 *  - Ağızdan ağıza: komşu yerleşimlere yürüyüş süresinden biraz daha yavaş ulaşır.
 * Her el değiştirmede sayılar büyür (abartı) ve güvenilirlik düşer. Gerçek değer
 * (`truthCount`) saklanır; anlatıcı neyin doğru neyin abartı olduğunu bilir, oyuncu bilmez.
 */

export type RumorTopic =
  | 'goblin_raid'
  | 'goblin_raid_threat'
  | 'hobgoblin'
  | 'livestock_theft'
  | 'infiltration'
  | 'camp_sighted'
  | 'camp_split'
  | 'camp_cleared'
  | 'predator'
  | 'plague'
  | 'fire'
  | 'riot'
  | 'price'
  | 'black_market'
  | 'crime_wave'
  | 'refugees'
  | 'drought'
  | 'legend_wolf'
  | 'white_stag'
  | 'bear_raid'
  | 'wildfire'
  | 'fish'
  | 'adventurer_death'
  | 'party_feat'
  | 'party_split'
  /** Yönetici ailelerin gerilimleri (leaderFamilies.ts) */
  | 'family_tension'
  // Oyuncunun yaptıkları (actor: dışarıdan görünüşü)
  | 'stranger_good'
  | 'stranger_bad'
  | 'stranger_goblins'
  | 'stranger_beast'
  | 'stranger_rescue'
  | 'stranger_quest'
  | 'stranger_title';

export interface RumorHeard {
  /** Bu yerleşimde duyulduğu oyun dakikası */
  at: number;
  /** Kaç el değiştirdiği (0 = görgü tanığı) */
  hops: number;
}

export interface Rumor {
  id: number;
  topic: RumorTopic;
  origin: SettlementId;
  createdAt: number;
  expiresAt: number;
  /** Gerçek sayı (goblin, kurt, ölü vb.); yoksa söylenti sayı içermez */
  truthCount?: number;
  /** Aynı konudaki tekrarları birleştirmek için (ör. `camp:4`) */
  subjectId?: string;
  /** Olayın yeri, insan diliyle */
  place?: string;
  /** Söylentinin öznesi (oyuncunun eylemlerinde: görünüşü ya da adı) */
  actor?: string;
  /** Söylentinin ayrıntısı (ör. yapılan iyilik) */
  what?: string;
  heard: Partial<Record<SettlementId, RumorHeard>>;
  /** Oyuncunun işiyse: kaynağında ünü ne kadar değiştirdi; başka yerleşime varınca azalarak oraya da yansır */
  rep?: number;
  /** Ünün yansıdığı yerleşimler (iki kez sayılmasın) */
  repApplied?: SettlementId[];
}

export interface RumorInput {
  topic: RumorTopic;
  origin: SettlementId;
  at: number;
  truthCount?: number;
  subjectId?: string;
  place?: string;
  actor?: string;
  what?: string;
  lifeDays?: number;
  /** Oyuncunun işi kaynağında ünü ne kadar değiştirdi (bkz. Rumor.rep) */
  rep?: number;
}

export interface RumorView {
  id: number;
  topic: RumorTopic;
  text: string;
  reliability: 'Görgü tanığı' | 'Yolculardan duyuldu' | 'Kulaktan kulağa';
  hops: number;
  ageDays: number;
  /** Söylentideki (abartılı olabilir) sayı */
  toldCount?: number;
  /** Gerçek sayı: yalnızca anlatıcı/hata ayıklama için */
  truthCount?: number;
  place?: string;
}

const DAY = 24 * 60;
const MAX_RUMORS = 60;

/** Yaya yolcularla haber taşıma süreleri (gün). */
const WORD_OF_MOUTH_LINKS: { a: SettlementId; b: SettlementId; days: number }[] = [
  { a: 'basakbuku', b: 'sogutcay', days: 1.5 },
  { a: 'sogutcay', b: 'altinova', days: 2 },
  { a: 'altinova', b: 'camliyuva', days: 3 },
  { a: 'camliyuva', b: 'yesilkoru', days: 5 },
];

const CIVILIZED: SettlementId[] = ['altinova', 'yesilkoru', 'camliyuva', 'basakbuku', 'sogutcay'];

function ensure(state: WorldEconomyState): Rumor[] {
  if (!state.rumors) state.rumors = [];
  if (state.nextRumorId === undefined) state.nextRumorId = 1;
  return state.rumors;
}

export function addRumor(state: WorldEconomyState, input: RumorInput): Rumor {
  const rumors = ensure(state);
  // Goblin İni'nde olanları vadideki goblinler değil, kenardaki köylüler anlatır.
  const origin: SettlementId = input.origin === 'goblin-ini' ? 'camliyuva' : input.origin;
  const life = (input.lifeDays ?? 18) * DAY;

  if (input.subjectId) {
    const same = rumors.find(
      (r) => r.topic === input.topic && r.subjectId === input.subjectId && r.expiresAt > input.at
    );
    if (same) {
      same.truthCount = input.truthCount ?? same.truthCount;
      same.place = input.place ?? same.place;
      same.actor = input.actor ?? same.actor;
      same.what = input.what ?? same.what;
      if (input.rep) same.rep = (same.rep ?? 0) + input.rep;
      same.expiresAt = input.at + life;
      // Yeni gelişme: haber kaynağından yeniden yayılır
      same.heard = { [origin]: { at: input.at, hops: 0 } };
      return same;
    }
  }

  const rumor: Rumor = {
    id: state.nextRumorId!++,
    topic: input.topic,
    origin,
    createdAt: input.at,
    expiresAt: input.at + life,
    truthCount: input.truthCount,
    subjectId: input.subjectId,
    place: input.place,
    actor: input.actor,
    what: input.what,
    heard: { [origin]: { at: input.at, hops: 0 } },
    rep: input.rep,
    repApplied: input.rep ? [origin] : undefined,
  };
  rumors.unshift(rumor);
  if (rumors.length > MAX_RUMORS) rumors.length = MAX_RUMORS;
  return rumor;
}

/** Ünün başka yerleşime yansıma oranı, el değiştirme sayısına göre (abartı da var, unutma da) */
const REP_ECHO = [1, 0.35, 0.2, 0.1];
const ECHO_CAP = 30;

function learn(state: WorldEconomyState, r: Rumor, where: SettlementId, at: number, hops: number) {
  if (where === 'goblin-ini') return;
  // Aile dedikodusu komşuya kadar gider, daha uzakta kimse o aileyi tanımaz
  if (r.topic === 'family_tension' && hops > 1) return;
  const known = r.heard[where];
  if (!known || hops < known.hops) {
    r.heard[where] = { at: known ? Math.min(known.at, at) : at, hops };
  }
  // Oyuncunun adı ondan önce gelir: işin haberi vardığı yerde ününü de biraz değiştirir
  if (r.rep && CIVILIZED.includes(where) && !(r.repApplied ??= []).includes(where)) {
    r.repApplied.push(where);
    // Kapalı topluluklar dışarıdan gelen övgüye yavaş inanır (kötü habere değil)
    const stance = getSettlementContent(where)?.stranger?.stance;
    const trust = r.rep > 0 ? (stance === 'kapalı' ? 0.5 : stance === 'temkinli' ? 0.75 : 1) : 1;
    let d = r.rep * REP_ECHO[Math.min(hops, REP_ECHO.length - 1)] * trust;
    // Yalnız duyulanla kimse çok sevilmez: söylenti ünü en çok ECHO_CAP'e taşır, ötesi orada iş görmekle gelir
    if (d > 0) d = Math.min(d, Math.max(0, ECHO_CAP - (state.reputation?.[where] ?? 0)));
    if (Math.abs(d) >= 0.2) addReputation(state, where, Math.round(d * 10) / 10);
  }
}

/**
 * Kervan varınca çağrılır: yola çıktığı yerde kalkış anında bilinen söylentileri taşır.
 */
export function spreadRumorsByCaravan(
  state: WorldEconomyState,
  from: SettlementId | 'dis-kita',
  to: SettlementId | 'dis-kita',
  departAt: number,
  arriveAt: number
) {
  if (from === 'dis-kita' || to === 'dis-kita') return;
  for (const r of ensure(state)) {
    if (r.expiresAt <= arriveAt) continue;
    const src = r.heard[from];
    if (!src || src.at > departAt) continue;
    learn(state, r, to, arriveAt, src.hops + 1);
  }
}

/** Bir ailenin söylentileri bu aralıkla değişir; söylenti daha erken unutulur, arada konu kapanır */
const FAMILY_EVERY_DAYS = 24;
const FAMILY_LIFE_DAYS = 14;

/** Yönetici ailelerin gerilimleri sırayla halkın diline düşer (rastgelelik yok, yerleşimler farklı günlerde). */
function stepFamilyTensions(state: WorldEconomyState, now: number) {
  CIVILIZED.forEach((sid, i) => {
    const day = Math.floor(now / DAY) + i * 5;
    if (day % FAMILY_EVERY_DAYS !== 0) return;
    const rulerId = getRuler(sid)?.id;
    const newRuler = (state.rulers?.[sid]?.id ?? rulerId) !== rulerId;
    const open = (getLeaderFamily(sid)?.tensions ?? []).filter(
      (t) => !t.who.some((id) => state.npcFlags?.[id] || (newRuler && id === rulerId))
    );
    if (!open.length) return;
    addRumor(state, {
      topic: 'family_tension',
      origin: sid,
      at: now,
      subjectId: `aile:${sid}`,
      place: getSettlementName(sid),
      what: open[Math.floor(day / FAMILY_EVERY_DAYS) % open.length].text,
      lifeDays: FAMILY_LIFE_DAYS,
    });
  });
}

/** Günlük: ağızdan ağıza yayılma ve eskiyen söylentilerin unutulması. */
export function stepRumorNetwork(state: WorldEconomyState, now: number) {
  stepFamilyTensions(state, now);
  const rumors = ensure(state);
  for (const r of rumors) {
    for (const link of WORD_OF_MOUTH_LINKS) {
      for (const [src, dst] of [
        [link.a, link.b],
        [link.b, link.a],
      ] as [SettlementId, SettlementId][]) {
        const h = r.heard[src];
        if (!h) continue;
        const arrive = h.at + link.days * DAY;
        if (arrive <= now && arrive < r.expiresAt) learn(state, r, dst, arrive, h.hops + 1);
      }
    }
  }
  state.rumors = rumors.filter((r) => r.expiresAt > now);
}

/** Her söylentinin kendine özgü abartı katsayısı (0.25..0.54), kimliğinden türetilir. */
function exaggeration(r: Rumor): number {
  return 0.25 + ((r.id * 37) % 30) / 100;
}

function toldCount(r: Rumor, hops: number): number | undefined {
  if (r.truthCount === undefined) return undefined;
  const n = r.truthCount * (1 + hops * exaggeration(r));
  // Kulaktan kulağa sayılar yuvarlanır: "otuz kadar", "elli kadar".
  if (hops >= 2) return Math.max(5, Math.round(n / 5) * 5);
  return Math.round(n);
}

function rumorText(r: Rumor, hops: number, n: number | undefined): string {
  const place = r.place ?? 'bölge';
  const many = n !== undefined ? `${n}` : 'bir sürü';
  switch (r.topic) {
    case 'goblin_raid':
      return `${place} çevresinde ${many} goblinlik bir sürü baskın yapmış.`;
    case 'goblin_raid_threat':
      return `${place} tarafında goblinler savaşa hazırlanıyormuş; ${many} kadar oldukları söyleniyor.`;
    case 'hobgoblin':
      return hops >= 2
        ? `${place} tarafında insan boyunda bir goblin kral ordu topluyormuş!`
        : `${place} kampının başında iri bir hobgoblin varmış.`;
    case 'livestock_theft':
      return `${place} ağıllarından geceleri hayvan kayboluyor; ${many} goblin görülmüş.`;
    case 'infiltration':
      return `Goblinler geceleri ${place} ambarlarına giriyormuş.`;
    case 'camp_sighted':
      return `${place} civarında yeni bir goblin kampı kurulmuş, ${many} kişilik.`;
    case 'camp_split':
      return `${place} kampı bölünmüş; goblinler yeni yerlere yayılıyor.`;
    case 'camp_cleared':
      return `Lonca maceracıları ${place} kampını dağıtmış, ${many} goblin kulağı getirmişler.`;
    case 'predator':
      return `${place} kıyısına aç kurtlar inmiş; ${many} tane oldukları söyleniyor.`;
    case 'plague':
      return hops >= 2
        ? `${locative(place)} kara bir salgın varmış, ölüler sokaklarda kalıyormuş.`
        : `${locative(place)} salgın baş göstermiş; şifahane dolup taşıyor.`;
    case 'fire':
      return `${locative(place)} büyük bir yangın çıkmış.`;
    case 'riot':
      return `${locative(place)} halk ayaklanmış, muhafızlarla çatışmışlar.`;
    case 'price':
      return `${locative(place)} ekmek fiyatı uçmuş; fırınların önünde kuyruk varmış.`;
    case 'black_market':
      return `${locative(place)} tüccarlar tahılı saklayıp karaborsada satıyormuş.`;
    case 'crime_wave':
      return `${locative(place)} hırsızlar kol geziyormuş; geceleri kapılar sürgüleniyor.`;
    case 'drought':
      return hops >= 2
        ? `Bu yıl kuraklıktan bütün ekinler yanmış; kışın kıtlık olacakmış.`
        : `${place} tarlaları susuz kaldı; hasat zayıf olacak.`;
    case 'legend_wolf':
      return hops >= 2
        ? `Ormanda insan sesiyle uluyan, tek gözlü dev bir kurt varmış; tuzaklar ona işlemiyormuş.`
        : `${place} tarafındaki kurtların başında tek gözlü, iri bir önder görülmüş.`;
    case 'white_stag':
      return hops >= 2
        ? `Ormanda ay ışığından yapılmış bir geyik dolaşıyormuş; onu gören bir yıl hastalanmazmış.`
        : `${place} arasında kar beyazı, gümüş boynuzlu bir geyik görülmüş.`;
    case 'bear_raid':
      return hops >= 2
        ? `${place} çevresinde ev büyüklüğünde bir ayı ambarları yıkıyormuş.`
        : `${place} ambarlarına bir ayı dadanmış; pençe izleri insan kolundan büyükmüş.`;
    case 'wildfire':
      return hops >= 2
        ? `Bütün orman yanıyormuş; alevler köylere kadar gelecekmiş.`
        : `${place} ormanında yangın çıkmış; duman uzaktan görünüyor.`;
    case 'fish':
      return `${locative(place)} ağlar boş çıkıyormuş; ırmakta balık kalmamış.`;
    case 'adventurer_death':
      return hops >= 2
        ? `Loncadan bir maceracı ormanda canavara yem olmuş; cesedini bile bulamamışlar.`
        : `${place} seferden dönmemiş; arkadaşları onu taşıyarak getirmiş.`;
    case 'party_feat':
      return hops >= 2
        ? `${place} denen maceracılar tek gecede üç goblin kampı basmış; lonca onlara altın kılıç vermiş.`
        : `${place} lonca defterinde bir üst sınıfa yükselmiş.`;
    case 'party_split':
      return hops >= 2
        ? `${place} birbirine düşmüş, kılıçlarını birbirine çekmişler; parti dağılmış.`
        : `${place} dağılmış; üyeleri handa yeni parti arıyor.`;
    case 'family_tension':
      return hops >= 1 ? `${place} tarafından gelenler anlatıyor: ${r.what ?? ''}` : (r.what ?? '');
    case 'refugees':
      return `${place} köylüleri evlerini bırakıp şehre kaçıyormuş.`;
    case 'stranger_good': {
      const who = r.actor ?? 'bir yabancı';
      return hops >= 2 ? `${who} diye biri dolaşıyormuş; yoksula yardım eden, sözünü tutan biriymiş.` : `${locative(place)} ${who} ${r.what ?? 'birine yardım etmiş'}.`;
    }
    case 'stranger_bad': {
      const who = r.actor ?? 'bir yabancı';
      return hops >= 2 ? `${who} diye birinden uzak durmak gerekiyormuş; elinden kaza çıkarmış.` : `${locative(place)} ${who} ${r.what ?? 'sorun çıkarmış'}; dikkatli olmak lazım.`;
    }
    case 'stranger_goblins': {
      const who = r.actor ?? 'bir yabancı';
      return hops >= 2 ? `${who} tek başına ${many} goblini kılıçtan geçirmiş!` : `${place} tarafında ${who} ${many} goblin öldürmüş.`;
    }
    case 'stranger_beast': {
      const who = r.actor ?? 'bir yabancı';
      return hops >= 2 ? `${who} çıplak elle koca bir yırtıcıyı yere sermiş!` : `${place} tarafında ${who} ${r.what ?? 'bir yırtıcıyı öldürmüş'}.`;
    }
    case 'stranger_rescue': {
      const who = r.actor ?? 'bir yabancı';
      return hops >= 2 ? `${who} goblin kampına dalıp ${many} esiri kurtarmış; kahraman diyorlar.` : `${who} ${place} kampından ${many} esiri kurtarıp getirmiş.`;
    }
    case 'stranger_title': {
      const who = r.actor ?? 'bir yabancı';
      return hops >= 2 ? `"${r.what ?? 'adsız'}" diye anılan biri varmış; ozanlar türküsünü söylüyor.` : `${locative(place)} herkes ${who} için "${r.what ?? ''}" diyor.`;
    }
    case 'stranger_quest': {
      const who = r.actor ?? 'bir yabancı';
      return hops >= 2 ? `${who} diye biri iş bitiriciymiş; ne iş verseniz yaparmış.` : `${locative(place)} ${who} ${r.what ?? 'birinin derdine çare olmuş'}.`;
    }
  }
}

/** Bir yerleşimde şu an konuşulan söylentiler (en tazesi önce). */
export function getSettlementRumors(
  state: WorldEconomyState,
  settlementId: SettlementId,
  now: number,
  limit = 6
): RumorView[] {
  if (!CIVILIZED.includes(settlementId)) return [];
  const views: RumorView[] = [];
  for (const r of state.rumors ?? []) {
    const h = r.heard[settlementId];
    if (!h || h.at > now || r.expiresAt <= now) continue;
    const n = toldCount(r, h.hops);
    views.push({
      id: r.id,
      topic: r.topic,
      text: rumorText(r, h.hops, n),
      // Aile dedikodusunun görgü tanığı olmaz
      reliability: r.topic === 'family_tension' ? 'Kulaktan kulağa' : h.hops === 0 ? 'Görgü tanığı' : h.hops === 1 ? 'Yolculardan duyuldu' : 'Kulaktan kulağa',
      hops: h.hops,
      ageDays: Math.max(0, (now - h.at) / DAY),
      toldCount: n,
      truthCount: r.truthCount,
      place: r.place,
    });
  }
  views.sort((a, b) => a.ageDays - b.ageDays);
  // Tek bir aile dedikodusu konuşulur (önce buranınki); tehlike haberlerinin yerini kaplamasın
  const family = views.filter((v) => v.topic === 'family_tension');
  const keep = family.find((v) => v.hops === 0) ?? family[0];
  return views.filter((v) => v.topic !== 'family_tension' || v === keep).slice(0, limit);
}
