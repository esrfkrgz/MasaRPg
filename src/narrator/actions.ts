import { isPointInsideMergedZone, type MergedMapZone } from '../cityPatch';
import { WEATHER_META, type WorldEconomyState } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import type { HexCellData, TerrainKind, WorldHexEnvironment } from '../hexEnvironment';
import { needWord } from './needs';
import { GRID_COLS, GRID_ROWS, HEX_WIDTH, KM_PER_PX, MAP_HEIGHT, MAP_WIDTH, hexKey, hexToCenter, pixelToHex } from '../mapGrid';
import { movePlayerTo, type PlayerKnowledge } from '../playerKnowledge';
import { type PlayerCharacter } from './character';
import { rollDie } from './dice';
import { EMPTY_WATERSKIN, foldText, itemByName } from './items';
import { directionLabel } from './worldBrief';
import { findOverlandHexPath } from '../hexPathfinding';
import { onCombatEnded, ROMANCE_LEVELS, TALK_TOPICS, type RomanceLevel, type TalkTopic } from './party';
import type { QuestOp } from './quests';
import { KOZ_OPS, type KozOp } from './plight';
import type { GuildOp } from './guildPlayer';
import type { SagaOp } from './questEngine';
import { sagaCombatResult, sagaTracks } from './questEngine';
import { addBounty, addWound, bountyIn, hasPerk, raceTraits, skillCheck, skillLevel, type SkillId } from './skills';
import { applyFoodBuff, rawMeatNote, seasonalForage } from './crafting';
import { isStealth, layTrail, readOtherTracks, stealthCheck, STEALTH_SPEED } from './trails';
import { meetLocal, members } from './party';
import { approachPatrolMult, nearestApproach, newSigns, rollLocal } from './approach';
import { escortSid, passingLocalNote } from './acquaintance';
import { shouldEscort } from './custody';
import { afterCombat } from './playerWorld';
import { onPersonEncounterEnded } from './npcMind';
import { destroyGoblinCampByPlayer, rescueCampCaptives, type SettlementId } from '../economySimulation';
import { addReputation, getReputation, getSettlementName } from '../settlementPolitics';
import { isHeldAtGate } from '../strangers';
import { addRumor } from '../rumorNetwork';
import { canCarry, carryLimit, gainXp } from './character';
import { soundEngine } from '../soundEngine';
import {
  campRaidEncounter,
  beastEncounter,
  goblinEncounter,
  patrolEncounter,
  patrolProfile,
  resolveAttack,
  resolveFlee,
  resolveHide,
  resolveTalk,
  type Encounter,
} from './combat';

import { openingCombatEnd, openingQuiet, openingWalk, type OpeningMove } from './openingQuest';

/** O anki karşılaşma (motorun belirlediği; anlatıcı yalnızca okur) */
let encounter: Encounter | null = null;
export function getEncounter(): Encounter | null {
  return encounter;
}
export function clearEncounter() {
  encounter = null;
}
/** Deneme için (geliştirici konsolu) */
export function forceEncounter(e: Encounter | null) {
  encounter = e;
}

/**
 * Anlatıcının istediği eylemleri motor uygular. Anlatıcı yalnızca ne yapıldığını söyler;
 * nereye varıldığına, ne bulunduğuna, yolda ne olduğuna motor karar verir.
 */

export type NarratorAction =
  | { tur: 'yuru'; yon: string; dakika: number | null }
  | { tur: 'dinlen'; dakika: number }
  | { tur: 'uyu'; dakika: number }
  | { tur: 'ara'; hedef: SearchTarget; /** Bulduğunu hemen yesin */ ye?: boolean }
  | { tur: 'ic' }
  | { tur: 'ye'; esya: string }
  | { tur: 'saldir' }
  | { tur: 'kac' }
  | { tur: 'saklan' }
  | { tur: 'konus'; kisi?: string; tutum?: 'olumlu' | 'olumsuz' | 'notr' }
  | { tur: 'mekan'; yer: string }
  | { tur: 'al' | 'sat'; esya: string; adet: number; pazarlik: boolean; kisi?: string }
  | { tur: 'calis'; dakika: number }
  | { tur: 'davet'; kisi: string }
  | { tur: 'yoldas'; kisi: string; konu: TalkTopic; esya?: string; adet?: number }
  | { tur: 'yaklas'; kisi: string; seviye: RomanceLevel }
  | { tur: 'teklif'; cevap: 'kabul' | 'ret' }
  | { tur: 'gorev'; islem: QuestOp; id?: string; dakika: number | null }
  | { tur: 'lonca'; islem: GuildOp; id?: string }
  | { tur: 'baskin'; hedef?: string }
  | { tur: 'siz'; hedef?: string }
  | { tur: 'kullan'; esya: string }
  | { tur: 'at'; esya: string; adet?: number }
  | { tur: 'depo'; islem: 'koy' | 'al'; esya: string; adet?: number }
  | { tur: 'yolculuk'; yer: string }
  | { tur: 'ogren'; kisi?: string; beceri?: string; izle: boolean }
  | { tur: 'oku'; esya: string }
  | { tur: 'uret'; tarif: string }
  | { tur: 'avla' }
  | { tur: 'yetenek'; islem: 'sec' | 'kullan'; ad: string }
  | { tur: 'seruven'; islem: SagaOp; id?: string; yol?: string; secim?: string }
  | { tur: 'ceza'; islem: 'ode' }
  | { tur: 'sir'; islem: string; kisi?: string; secim?: string }
  | { tur: 'koz'; islem: KozOp; kisi?: string; adet?: number; agir?: boolean; secim?: string }
  | { tur: 'ver' }
  | { tur: 'gizli'; acik: boolean }
  /** Açılış görevinin adımı (openingQuest.ts); model vermez, motor oyuncunun seçiminden çıkarır */
  | { tur: 'acilis'; secim: OpeningMove };

export type SearchTarget = 'su' | 'yiyecek' | 'odun' | 'tas' | 'iz' | 'genel';

export interface ActionCtx {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  env: WorldHexEnvironment;
  zones: MergedMapZone[];
  character: PlayerCharacter;
  minutes: number;
}

// ---------------------------------------------------------------------------
// Ayrıştırma

function fold(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .trim();
}

const DIR_VECTORS: Record<string, [number, number]> = {
  kuzey: [0, -1],
  guney: [0, 1],
  dogu: [1, 0],
  bati: [-1, 0],
  kuzeydogu: [Math.SQRT1_2, -Math.SQRT1_2],
  kuzeybati: [-Math.SQRT1_2, -Math.SQRT1_2],
  guneydogu: [Math.SQRT1_2, Math.SQRT1_2],
  guneybati: [-Math.SQRT1_2, Math.SQRT1_2],
};

export function parseDirection(raw: string): { dx: number; dy: number; label: string } | null {
  const s = fold(raw).replace(/[^a-z]/g, '');
  if (/rastgele|herhangi|bilinmeyen|rasgele/.test(s)) {
    const keys = Object.keys(DIR_VECTORS);
    const [dx, dy] = DIR_VECTORS[keys[rollDie(keys.length) - 1]];
    return { dx, dy, label: directionLabel(dx, dy) };
  }
  // En uzun eşleşme önce (kuzeydogu, kuzeyden önce)
  const keys = Object.keys(DIR_VECTORS).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (s.startsWith(key)) {
      const [dx, dy] = DIR_VECTORS[key];
      return { dx, dy, label: directionLabel(dx, dy) };
    }
  }
  return null;
}

/** Tehlike anında oyuncunun yazdığından dövüş eylemini çıkar (model zar isterse diye) */
export function inferCombatAction(text: string): NarratorAction | null {
  const s = fold(text);
  if (/kac|uzaklas|geri cekil|tabana kuvvet/.test(s)) return { tur: 'kac' };
  if (/sakla|gizlen|cali.*(sin|gir)/.test(s)) return { tur: 'saklan' };
  if (/konus|ikna|korkut|bagir|seslen|yatistir|uzlas/.test(s)) return { tur: 'konus' };
  if (/saldir|vur|dovus|savas|uzerine|hucum|yumruk|sopa|degnek|bicak/.test(s)) return { tur: 'saldir' };
  return null;
}

/** Pazarda model zar isterse oyuncunun yazdığından alım/satım eylemini çıkar */
export function inferTradeAction(text: string): NarratorAction | null {
  const s = fold(text);
  const bargain = /pazarl/.test(s);
  if (/sat(iyorum|mak|arim|ayim|maya|acagim|tim|ar)|satis/.test(s)) return { tur: 'sat', esya: text, adet: 0, pazarlik: bargain };
  if (/satin al|al(iyorum|mak|ayim|arim|acagim|mayi|maya)|ismarl/.test(s)) return { tur: 'al', esya: text, adet: 1, pazarlik: bargain };
  return null;
}

export function parseAction(raw: unknown): NarratorAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const tur = fold(String(o.tur ?? o.type ?? ''));
  const dk = Number(o.dakika ?? o.sure);
  const minutes = Number.isFinite(dk) && dk > 0 ? Math.round(dk) : null;
  if (tur.startsWith('yolculuk') || tur.startsWith('seyahat') || ((tur === 'git' || tur.startsWith('yuru')) && o.yer && !o.yon)) {
    // "git" ile bir yer adı: yerleşim içi mekân mı uzak bir hedef mi, App karar verir
    return tur.startsWith('yolculuk') || tur.startsWith('seyahat') ? { tur: 'yolculuk', yer: String(o.yer ?? o.hedef ?? '') } : { tur: 'mekan', yer: String(o.yer ?? '') };
  }
  if (tur.startsWith('mekan')) return { tur: 'mekan', yer: String(o.yer ?? '') };
  // Beceri sistemi
  if (tur.startsWith('ogren') || tur.startsWith('ders') || tur.startsWith('izle')) {
    const op = fold(String(o.islem ?? o.işlem ?? ''));
    return { tur: 'ogren', kisi: o.kisi ? String(o.kisi) : undefined, beceri: o.beceri ? String(o.beceri) : undefined, izle: tur.startsWith('izle') || op.startsWith('izle') };
  }
  if (tur.startsWith('oku')) return { tur: 'oku', esya: String(o.esya ?? o.eşya ?? o.kitap ?? '') };
  if (tur.startsWith('uret') || tur.startsWith('pisir') || tur.startsWith('yap') || tur.startsWith('dov') && (o.tarif || o.esya) || tur.startsWith('tabakla') || tur.startsWith('kaynat')) {
    return { tur: 'uret', tarif: String(o.tarif ?? o.esya ?? o.eşya ?? '') };
  }
  if (tur.startsWith('avla') || tur === 'av') return { tur: 'avla' };
  if (tur.startsWith('yetenek')) {
    const op = fold(String(o.islem ?? o.işlem ?? 'kullan'));
    return { tur: 'yetenek', islem: op.startsWith('sec') ? 'sec' : 'kullan', ad: String(o.ad ?? o.yetenek ?? o.esya ?? '') };
  }
  if (tur.startsWith('seruven') || tur.startsWith('serüven')) {
    const op = fold(String(o.islem ?? o.işlem ?? 'yol'));
    const islem: SagaOp = /kabul|ustlen/.test(op) ? 'kabul' : /sorgu|arastir|sor/.test(op) ? 'sorgula' : /karar|sec/.test(op) ? 'karar' : /teslim|bitir|haber/.test(op) ? 'teslim' : /birak|vazgec/.test(op) ? 'birak' : 'yol';
    return { tur: 'seruven', islem, id: o.id != null ? String(o.id) : undefined, yol: o.yol ? String(o.yol) : o.beceri ? String(o.beceri) : undefined, secim: o.secim ? String(o.secim) : o.seçim ? String(o.seçim) : undefined };
  }
  if (tur === 'sir' || tur.startsWith('sirlar') || tur.startsWith('santaj')) {
    const op = tur.startsWith('santaj') ? 'santaj' : fold(String(o.islem ?? o.işlem ?? 'kulak'));
    return { tur: 'sir', islem: op, kisi: o.kisi ? String(o.kisi) : undefined, secim: o.secim ? String(o.secim) : o.seçim ? String(o.seçim) : undefined };
  }
  if (tur === 'koz' || tur.startsWith('borc')) {
    const op = fold(String(o.islem ?? o.işlem ?? ''));
    const islem = KOZ_OPS.find((x) => op.startsWith(x.slice(0, 4)));
    if (!islem) return null;
    return { tur: 'koz', islem, kisi: o.kisi ? String(o.kisi) : undefined, adet: Number(o.adet) || undefined, agir: o.agir === true, secim: o.secim ? String(o.secim) : undefined };
  }
  if (tur.startsWith('ceza') || tur.startsWith('kefaret')) return { tur: 'ceza', islem: 'ode' };
  if (tur === 'ver' || tur.startsWith('teslim') || tur.startsWith('boyun')) return { tur: 'ver' };
  if (tur.startsWith('gizli') || tur.startsWith('hareket') || tur === 'mod') {
    const op = fold(String(o.islem ?? o.işlem ?? o.mod ?? ''));
    const off = o.acik === false || o.açık === false || /kapa|birak|bitir|kaldir|normal|hayir/.test(op);
    return { tur: 'gizli', acik: !off };
  }
  if (tur === 'at' || tur.startsWith('birak') || tur.startsWith('firlat') || tur.startsWith('cope')) {
    const adet = Number(o.adet);
    return { tur: 'at', esya: String(o.esya ?? o.eşya ?? ''), adet: Number.isFinite(adet) && adet > 0 ? Math.round(adet) : undefined };
  }
  if (tur.startsWith('depo') || tur.startsWith('sakla') && o.islem) {
    const op = fold(String(o.islem ?? o.işlem ?? 'koy'));
    const adet = Number(o.adet);
    return {
      tur: 'depo',
      islem: /^(al|cikar|geri)/.test(op) ? 'al' : 'koy',
      esya: String(o.esya ?? o.eşya ?? ''),
      adet: Number.isFinite(adet) && adet > 0 ? Math.round(adet) : undefined,
    };
  }
  if (tur.startsWith('davet') || tur.startsWith('katil')) return { tur: 'davet', kisi: String(o.kisi ?? '') };
  if (tur.startsWith('yoldas')) {
    const k = fold(String(o.konu ?? 'sohbet')).replace(/[^a-z_]/g, '');
    const konu = TALK_TOPICS.find((t) => t === k) ?? TALK_TOPICS.find((t) => k.startsWith(t.slice(0, 4))) ?? 'sohbet';
    const adet = Number(o.adet);
    return {
      tur: 'yoldas',
      kisi: String(o.kisi ?? ''),
      konu,
      esya: o.esya ? String(o.esya) : undefined,
      adet: Number.isFinite(adet) && adet > 0 ? Math.round(adet) : undefined,
    };
  }
  if (tur.startsWith('gorev')) {
    const op = fold(String(o.islem ?? o.işlem ?? o.konu ?? 'ugras'));
    const islem: QuestOp = /kabul|al|ustlen/.test(op) ? 'kabul' : /teslim|bitir|haber/.test(op) ? 'teslim' : /birak|vazgec/.test(op) ? 'birak' : 'ugras';
    return { tur: 'gorev', islem, id: o.id != null ? String(o.id) : o.kisi != null ? String(o.kisi) : undefined, dakika: minutes };
  }
  if (tur.startsWith('lonca')) {
    const op = fold(String(o.islem ?? o.işlem ?? ''));
    const islem: GuildOp = /kayit|kaydol|uye/.test(op)
      ? 'kayit'
      : /kulak/.test(op)
        ? 'kulak'
        : /teslim|bitir/.test(op)
          ? 'teslim'
          : /birak|vazgec/.test(op)
            ? 'birak'
            : /topla|ot/.test(op)
              ? 'topla'
              : 'al';
    return { tur: 'lonca', islem, id: o.id != null ? String(o.id) : undefined };
  }
  if (tur.startsWith('baskin')) return { tur: 'baskin', hedef: o.yer ? String(o.yer) : o.kisi ? String(o.kisi) : undefined };
  if (tur.startsWith('siz') || tur.startsWith('kurtar')) return { tur: 'siz', hedef: o.yer ? String(o.yer) : o.kisi ? String(o.kisi) : undefined };
  if (tur.startsWith('kullan') || tur.startsWith('sar') || tur.startsWith('tedavi')) return { tur: 'kullan', esya: String(o.esya ?? o.eşya ?? '') };
  if (tur.startsWith('teklif')) {
    const c = fold(String(o.cevap ?? ''));
    return { tur: 'teklif', cevap: c.startsWith('kabul') || c.startsWith('evet') ? 'kabul' : 'ret' };
  }
  if (tur.startsWith('yaklas') || tur.startsWith('flort') || tur.startsWith('romant')) {
    const sv = fold(String(o.seviye ?? (tur.startsWith('flort') ? 'flort' : 'iltifat'))).replace(/[^a-z]/g, '');
    const seviye: RomanceLevel = ROMANCE_LEVELS.find((l) => l === sv) ?? ROMANCE_LEVELS.find((l) => sv.startsWith(l.slice(0, 3))) ?? 'iltifat';
    return { tur: 'yaklas', kisi: String(o.kisi ?? ''), seviye };
  }
  if (tur === 'al' || tur.startsWith('satin') || tur === 'sat') {
    const adet = Number(o.adet);
    return {
      tur: tur === 'sat' ? 'sat' : 'al',
      esya: String(o.esya ?? o.eşya ?? ''),
      adet: Number.isFinite(adet) && adet > 0 ? Math.round(adet) : 1,
      pazarlik: o.pazarlik === true || o.pazarlik === 'true',
      kisi: o.kisi ? String(o.kisi) : undefined,
    };
  }
  if (tur.startsWith('calis') || tur.startsWith('is')) return { tur: 'calis', dakika: minutes ?? 240 };
  if (tur.startsWith('yuru') || tur.startsWith('ilerle') || tur === 'git') {
    return { tur: 'yuru', yon: String(o.yon ?? o.yön ?? ''), dakika: minutes };
  }
  if (tur.startsWith('dinlen') || tur.startsWith('otur')) return { tur: 'dinlen', dakika: Math.min(minutes ?? 30, 8 * 60) };
  if (tur.startsWith('uyu')) return { tur: 'uyu', dakika: Math.min(minutes ?? 7 * 60, 14 * 60) };
  if (tur.startsWith('ara') || tur.startsWith('topla')) {
    const h = fold(String(o.hedef ?? 'genel'));
    const hedef: SearchTarget = h.startsWith('su')
      ? 'su'
      : /yiye|yemis|mantar|kok|meyve|besin/.test(h)
        ? 'yiyecek'
        : /odun|dal|degnek|sopa/.test(h)
          ? 'odun'
          : /tas/.test(h)
            ? 'tas'
            : /iz|ayak/.test(h)
              ? 'iz'
              : 'genel';
    return { tur: 'ara', hedef };
  }
  if (tur.startsWith('sald') || tur.startsWith('dov') || tur.startsWith('vur')) return { tur: 'saldir' };
  if (tur.startsWith('kac')) return { tur: 'kac' };
  if (tur.startsWith('sakla') || tur.startsWith('gizlen')) return { tur: 'saklan' };
  if (tur.startsWith('konus') || tur.startsWith('ikna')) {
    const t = fold(String(o.tutum ?? ''));
    const tutum = t.startsWith('olumlu') ? 'olumlu' : t.startsWith('olumsuz') ? 'olumsuz' : 'notr';
    return { tur: 'konus', kisi: o.kisi ? String(o.kisi) : undefined, tutum };
  }
  if (tur.startsWith('ic')) return { tur: 'ic' };
  if (tur.startsWith('ye')) return { tur: 'ye', esya: String(o.esya ?? o.eşya ?? '') };
  return null;
}

// ---------------------------------------------------------------------------
// Yardımcılar

const INTERESTING: Partial<Record<TerrainKind, string>> = {
  river: 'bir akarsu',
  lake: 'bir göl',
  sea: 'deniz',
  coast: 'kıyı ve yarlar',
  road: 'bir yol',
  farmland: 'ekili tarlalar',
  settlement: 'bir yerleşim',
  plains: 'açık bir ova',
  mountain: 'kayalık yamaçlar',
};
/** Görüş taraması dışında kalan, yalnızca üzerinde durulan araziler */
const HERE_LABEL: Partial<Record<TerrainKind, string>> = {
  forest: 'ormanlık bir alan',
  alpine: 'yüksek dağlık bir arazi',
};

function cellAt(env: WorldHexEnvironment, x: number, y: number): HexCellData | undefined {
  const h = pixelToHex(x, y);
  return h ? env.cells.get(hexKey(h.col, h.row)) : undefined;
}

function cellsWithin(env: WorldHexEnvironment, x: number, y: number, radiusPx: number): { c: HexCellData; d: number }[] {
  const h = pixelToHex(x, y);
  if (!h) return [];
  const span = Math.ceil(radiusPx / HEX_WIDTH) + 1;
  const out: { c: HexCellData; d: number }[] = [];
  for (let row = Math.max(0, h.row - span - 1); row <= Math.min(GRID_ROWS - 1, h.row + span + 1); row++) {
    for (let col = Math.max(0, h.col - span - 1); col <= Math.min(GRID_COLS - 1, h.col + span + 1); col++) {
      const c = env.cells.get(hexKey(col, row));
      if (!c) continue;
      const p = hexToCenter(col, row);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= radiusPx) out.push({ c, d });
    }
  }
  return out;
}

function fmtDist(px: number): string {
  const km = px * KM_PER_PX;
  return km < 1 ? `~${Math.max(50, Math.round(km * 10) * 100)} m` : `~${km.toFixed(1).replace('.', ',')} km`;
}

function discoveryRadius(cell: HexCellData | undefined): number {
  return (cell?.forestCover ?? 0) >= 60 ? HEX_WIDTH * 1.2 : HEX_WIDTH * 2.6;
}

function visibleInteresting(ctx: ActionCtx): Map<TerrainKind, { d: number; x: number; y: number }> {
  const { k, env } = ctx;
  const here = cellAt(env, k.x, k.y);
  const m = new Map<TerrainKind, { d: number; x: number; y: number }>();
  for (const { c, d } of cellsWithin(env, k.x, k.y, discoveryRadius(here))) {
    if (!INTERESTING[c.terrain]) continue;
    if (c.terrain === here?.terrain) continue;
    const prev = m.get(c.terrain);
    if (!prev || d < prev.d) m.set(c.terrain, { d, x: c.x, y: c.y });
  }
  return m;
}

/** Bir yerde fark edilmiş ama alınmamış şeyler (yolda görülen yemiş çalısı vb.) */
const spotFinds = new Map<string, string[]>();

/** Anlatıcı için: yakında gözle görülmüş, toplanabilecek şey */
export function describeSpot(k: PlayerKnowledge): string | null {
  const at = spotNear(k);
  const items = at ? spotFinds.get(at) : null;
  return items?.length ? `YAKINDA TOPLANABİLİR: ${items.join(', ')}. Olgun ve yenir; kimse buna ham, zehirli ya da zararlı demez. Toplamak "ara" eylemidir (hedef "yiyecek").` : null;
}

/** Buradaki ya da az önce yanından geçilen (en çok iki mazgal geride) fark edilmiş yiyeceğin yeri */
export function spotNear(k: PlayerKnowledge): string | null {
  const h = pixelToHex(k.x, k.y);
  if (!h) return null;
  let best: { key: string; d: number } | null = null;
  for (const [key, items] of spotFinds) {
    if (!items.length) continue;
    const [col, row] = key.split(',').map(Number);
    const p = hexToCenter(col, row);
    const d = Math.hypot(p.x - k.x, p.y - k.y);
    if (d <= HEX_WIDTH * 2.2 && (!best || d < best.d)) best = { key, d };
  }
  return best?.key ?? null;
}

function hereKey(k: PlayerKnowledge): string {
  const h = pixelToHex(k.x, k.y);
  return h ? hexKey(h.col, h.row) : '';
}

// ---------------------------------------------------------------------------
// Yürüyüş

export interface WalkState {
  kind: 'walk';
  dx: number;
  dy: number;
  dirLabel: string;
  limit: number | null;
  elapsed: number;
  pending: number;
  distPx: number;
  rolls: number;
  prevTypes: Set<TerrainKind>;
  noticedAnimals: Set<string>;
  darkNoted: boolean;
  /** Tehlikeli bir beden uyarısı geldi (açlık, susuzluk, bitkinlik, can kaybı): yürüyüş durur */
  bodyStop?: string;
  climbM?: number;
  /** Hedefe yürüyüş: yol bulmanın ara noktaları */
  route?: { x: number; y: number }[];
  routeIdx?: number;
  dest?: { label: string; x: number; y: number; sid?: string };
  /** Hedef yerleşimin kenarı ile merkezi arası (km): varış kenarda sayılır */
  edgeKm?: number;
  /** Durmayı gerektirmeyen küçük olaylar (yürüyüş bitince topluca bildirilir) */
  notes?: string[];
}

export interface TimedState {
  kind: 'rest' | 'sleep';
  limit: number;
  elapsed: number;
}

export type ActiveAction = WalkState | TimedState;

export const WALK_STEP_MIN = 5;
const WALK_MAX_MIN = 10 * 60;

/** Bilinen bir yere yol bularak yürümek ("X'e git") */
export function startRouteWalk(
  ctx: ActionCtx,
  dest: { label: string; x: number; y: number; sid?: string },
  limit: number | null
): { walk: WalkState; km: number; hours: number } | null {
  const { k } = ctx;
  if (Math.hypot(dest.x - k.x, dest.y - k.y) * KM_PER_PX < 0.2) return null;
  const path = findOverlandHexPath(k.x, k.y, dest.x, dest.y);
  const route = [...(path.waypoints.length ? path.waypoints.slice(1) : []), { x: dest.x, y: dest.y }];
  const first = route[0];
  const dx = first.x - k.x;
  const dy = first.y - k.y;
  const d = Math.hypot(dx, dy) || 1;
  const w = startWalk(ctx, { dx: dx / d, dy: dy / d, label: directionLabel(dx, dy) }, limit);
  w.route = route;
  w.routeIdx = 0;
  w.dest = dest;
  w.dirLabel = `${dest.label} yönüne`;
  const full = Math.max(path.distanceKm, Math.hypot(dest.x - k.x, dest.y - k.y) * KM_PER_PX);
  // Yerleşime sınırından girilir: yol ve süre merkeze değil kenara kadar sayılır
  const zone = dest.sid ? ctx.zones.find((z) => z.city?.id === dest.sid) : undefined;
  let entry: { x: number; y: number } | undefined;
  let from = { x: k.x, y: k.y };
  for (const p of zone ? route : []) {
    const steps = Math.max(1, Math.ceil(Math.hypot(p.x - from.x, p.y - from.y) / 4));
    for (let i = 1; i <= steps && !entry; i++) {
      const q = { x: from.x + ((p.x - from.x) * i) / steps, y: from.y + ((p.y - from.y) * i) / steps };
      if (isPointInsideMergedZone(zone!, q.x, q.y)) entry = q;
    }
    if (entry) break;
    from = p;
  }
  w.edgeKm = entry ? Math.min(full * 0.95, Math.hypot(dest.x - entry.x, dest.y - entry.y) * KM_PER_PX) : 0;
  const km = full - w.edgeKm;
  return { walk: w, km, hours: (path.effectiveCostKm / 4.5) * (km / full) };
}

export function startWalk(ctx: ActionCtx, dir: { dx: number; dy: number; label: string }, limit: number | null): WalkState {
  const types = new Set<TerrainKind>(visibleInteresting(ctx).keys());
  const here = cellAt(ctx.env, ctx.k.x, ctx.k.y);
  if (here) types.add(here.terrain);
  return {
    kind: 'walk',
    dx: dir.dx,
    dy: dir.dy,
    dirLabel: dir.label,
    limit,
    elapsed: 0,
    pending: 0,
    distPx: 0,
    rolls: 0,
    prevTypes: types,
    noticedAnimals: new Set(
      ctx.economy.wildlifeGroups.filter((g) => Math.hypot(g.x - ctx.k.x, g.y - ctx.k.y) < HEX_WIDTH * 1.5).map((g) => g.id)
    ),
    darkNoted: getGameCalendar(ctx.minutes).phase === 'night',
  };
}

/** Dakikada kaç piksel yürünür (arazi, hava, yalın ayak ve yorgunluk hesaba katılır) */
/** Yokuş: iki mazgal arası rakım farkından metre/km eğim (yalnızca çıkış) */
function climbPerKm(here: HexCellData | undefined, next: HexCellData | undefined): number {
  if (!here || !next) return 0;
  return Math.max(0, (next.elevationM - here.elevationM) / (HEX_WIDTH * KM_PER_PX));
}

export function walkPxPerMin(ctx: ActionCtx, cell: HexCellData | undefined, grade = 0): number {
  const acc = cell?.accessibility ?? 60;
  let f = 0.35 + (0.65 * acc) / 100;
  // Yokuş yukarı yavaşlar (100 m/km eğimde ~%33 daha yavaş)
  f /= 1 + grade / 200;
  f /= WEATHER_META[ctx.economy.weather].movePenalty;
  if (ctx.character.barefoot) f *= 0.85;
  if (ctx.character.needs.yorgunluk >= 70) f *= 0.75;
  if (isStealth(ctx.character) && !escortSid(ctx.economy)) f *= STEALTH_SPEED;
  return (4.5 / 60) * f / KM_PER_PX;
}

export interface WalkStepOutcome {
  /** Yürüyüş durduysa nedeni */
  stop: string | null;
  /** Olay zarı sonucu kayda yazılacaksa */
  diceLog: string | null;
}

/** Yürüyüşü verilen oyun dakikası kadar ilerletir; 5 dakikada bir adım ve olay zarı. */
export function advanceWalk(ctx: ActionCtx, w: WalkState, minutes: number): WalkStepOutcome {
  w.pending += minutes;
  while (w.pending >= WALK_STEP_MIN) {
    w.pending -= WALK_STEP_MIN;
    const r = walkStep(ctx, w);
    if (r.stop) return r;
  }
  return { stop: null, diceLog: null };
}

/** Durmayı gerektirmeyen olayı yürüyüş notlarına ekle (aynısını iki kez yazma) */
function note(w: WalkState, text: string) {
  if (!w.notes) w.notes = [];
  if (!w.notes.includes(text) && w.notes.length < 6) w.notes.push(text);
}

/** Yolda geçen biri manzaradan önemlidir: yer dolduysa en eski not düşer */
function noteEvent(w: WalkState, text: string) {
  if (w.notes && w.notes.length >= 6) w.notes.shift();
  note(w, text);
}

/** Bir günde bir kez dost devriye için durulur; sonrakiler yalnızca not */
let lastPatrolStop = -Infinity;
/** Kayıt için (JSON -Infinity tutamaz: null) */
export function getLastPatrolStop(): number | null {
  return Number.isFinite(lastPatrolStop) ? lastPatrolStop : null;
}
export function setLastPatrolStop(v: number | null | undefined) {
  lastPatrolStop = v ?? -Infinity;
}

function walkStep(ctx: ActionCtx, w: WalkState): WalkStepOutcome {
  const { k, env, economy, zones, character } = ctx;
  let toEnd = Infinity;
  // Hedefe yürüyüş: sıradaki ara noktaya yönel
  if (w.route && w.dest) {
    let i = w.routeIdx ?? 0;
    // Son noktaya gerçekten varılır (yoksa kısa yol hiç yürünmeden "vardın" olur); suda bitiyorsa kıyısında durulur
    const end = w.route[w.route.length - 1];
    const endCell = end && cellAt(env, end.x, end.y);
    const wet = endCell?.terrain === 'sea' || endCell?.terrain === 'lake';
    const near = (n: number) => (n === w.route!.length - 1 && !wet ? 0.05 / KM_PER_PX : HEX_WIDTH * 0.5);
    while (i < w.route.length && Math.hypot(w.route[i].x - k.x, w.route[i].y - k.y) < near(i)) i++;
    w.routeIdx = i;
    if (i >= w.route.length) {
      return { stop: `Hedefe vardın: ${w.dest.label}.`, diceLog: null };
    }
    const tx = w.route[i].x - k.x;
    const ty = w.route[i].y - k.y;
    const td = Math.hypot(tx, ty) || 1;
    w.dx = tx / td;
    w.dy = ty / td;
    if (i === w.route.length - 1) toEnd = td;
  }
  const here = cellAt(env, k.x, k.y);
  const ahead = cellAt(env, k.x + w.dx * HEX_WIDTH, k.y + w.dy * HEX_WIDTH);
  const grade = climbPerKm(here, ahead);
  const step = Math.min(walkPxPerMin(ctx, here, grade) * WALK_STEP_MIN, toEnd);
  const nx = k.x + w.dx * step;
  const ny = k.y + w.dy * step;
  if (nx < 4 || ny < 4 || nx > MAP_WIDTH - 4 || ny > MAP_HEIGHT - 4) {
    return { stop: 'Bu yönde daha ileri gidemiyorsun; önün geçilmez bir arazi.', diceLog: null };
  }
  const next = cellAt(env, nx, ny);
  // Yol bulmanın seçtiği güzergâh kıyıdan geçer; sığ kıyı mazgalında durulmaz
  if (next && (next.terrain === 'sea' || next.terrain === 'lake') && w.route) {
    note(w, next.terrain === 'lake' ? 'Bir süre gölün kıyısı boyunca yürüdün.' : 'Bir süre deniz kıyısı boyunca yürüdün.');
  } else if (next && (next.terrain === 'sea' || next.terrain === 'lake')) {
    return { stop: `Önünde ${next.terrain === 'sea' ? 'deniz' : 'geniş bir göl'} var; bu yönde yürüyerek ilerleyemezsin.`, diceLog: null };
  }
  w.elapsed += WALK_STEP_MIN;
  w.distPx += step;
  // Tırmanış ve dağlık arazi ek yorgunluk getirir
  const climbM = (grade * step * KM_PER_PX);
  let extra = climbM / 25;
  if (here && (here.terrain === 'mountain' || here.terrain === 'alpine')) extra += 0.4;
  character.needs.yorgunluk = Math.min(100, character.needs.yorgunluk + extra);
  w.climbM = (w.climbM ?? 0) + climbM;
  const moved = movePlayerTo(k, nx, ny, zones, economy);
  ctx.minutes += WALK_STEP_MIN;
  // İzler ve gizli mod (yerleşim dışında)
  if (!k.currentSettlement) {
    layTrail(character, k, economy, ctx.minutes, cellAt(env, k.x, k.y)?.moisture);
    const sn = stealthCheck(character, ctx.minutes);
    if (sn) note(w, sn);
  }
  if (moved.enteredSettlement) {
    const z = zones.find((zz) => zz.city?.id === moved.enteredSettlement);
    if (isHeldAtGate(economy, moved.enteredSettlement)) {
      return { stop: `${getSettlementName(moved.enteredSettlement)} kapısının önüne çıktın. Kapıdaki muhafızlar seni tanıdı ve yolunu kesti: içeri alınmıyorsun, yasağın sürüyor. Kapının dışındasın; şehrin içinde değilsin.`, diceLog: null };
    }
    if (w.dest?.sid === moved.enteredSettlement) return { stop: `Hedefe vardın: ${w.dest.label}; yerleşimin içindesin.`, diceLog: null };
    return { stop: `Bir yerleşimin içine girdin${z ? `: ${z.name}` : ''}.`, diceLog: null };
  }

  // Açılış görevi: savaş izleri, elfin sığınağı
  const op = openingWalk(character, k, economy, ctx.minutes);
  if (op) return { stop: op, diceLog: null };
  const quiet = openingQuiet(character, k);

  // Olay zarı (her 5 dakikada bir)
  w.rolls++;
  const roll = rollDie(20);
  const cell = cellAt(env, k.x, k.y);
  const winter = getGameCalendar(ctx.minutes).season === 'winter';
  if (roll === 1 && rollDie(character.barefoot ? 3 : 6) === 1) {
    character.hp = Math.max(1, character.hp - 1);
    // Küçük bir aksilik: yürüyüş sürer, sonunda topluca bildirilir
    note(
      w,
      character.barefoot ? 'Yalın ayağınla keskin bir şeye bastın; tabanın kesildi (can -1).' : 'Ayağın bir köke takıldı, bileğini incittin (can -1).'
    );
    return { stop: null, diceLog: `Olay zarı: 1, kötü bir adım` };
  }
  if (roll === 20 && rollDie(2) === 1 && cell && cell.terrain === 'forest' && !winter && !escortSid(economy)) {
    const item = (cell.moisture ?? 50) > 60 && rollDie(2) === 1 ? 'birkaç yenebilir mantar' : 'bir avuç yabani yemiş';
    const key = hereKey(k);
    spotFinds.set(key, [...(spotFinds.get(key) ?? []), item]);
    // Aç değilse not olarak geç; açsa durup bakmaya değer
    const txt = `Yakınında ${item === 'bir avuç yabani yemiş' ? 'olgun yemişlerle dolu bir çalı' : 'nemli bir kütüğün dibinde mantarlar'} fark ettin. (Toplamak istersen ara.)`;
    if (character.needs.aclik >= 60) return { stop: txt, diceLog: `Olay zarı: 20, bir şey fark ettin` };
    note(w, txt.replace(' (Toplamak istersen ara.)', ''));
  }

  // Görüş alanına giren yeni arazi
  const vis = visibleInteresting(ctx);
  if (cell) vis.set(cell.terrain, { d: 0, x: k.x, y: k.y });
  for (const [t, v] of vis) {
    if (w.prevTypes.has(t)) continue;
    const what = INTERESTING[t] ?? HERE_LABEL[t] ?? 'farklı bir arazi';
    const txt =
      v.d === 0
        ? t === 'plains'
          ? 'Ağaçlar seyreldi; açık bir ovaya çıktın.'
          : t === 'forest'
            ? 'Yeniden ağaçların arasına girdin.'
            : `Artık ${what} üzerindesin.`
        : `İleride ${what} görünüyor (${directionLabel(v.x - k.x, v.y - k.y)}, ${fmtDist(v.d)}).`;
    // Yönsüz yürüyüşte yol ve yerleşim görmek durmaya değer; gerisi yürüyüş notu
    if (!w.route && v.d > 0 && (t === 'road' || t === 'settlement')) {
      w.prevTypes = new Set(vis.keys());
      return { stop: txt, diceLog: null };
    }
    note(w, txt.replace(/ \(.*?\)/, ''));
  }
  w.prevTypes = new Set(vis.keys());

  // Bir yerleşimin çevresi: işaretler (yönsüz yürüyüşte belirgin olanında durulur)
  const ap = nearestApproach(k, zones);
  if (ap) {
    for (const s of newSigns(k, ap)) {
      if (s.stop && !w.route) return { stop: s.text, diceLog: null };
      note(w, s.text);
    }
  }

  // Tehlike: yakın goblin kampı ve mazgalın tehlikesi (yalnızca simülasyonda var olan kamplardan)
  const danger = cell?.danger ?? 0;
  let campNear: { camp: (typeof economy.goblinCamps)[number]; d: number } | null = null;
  for (const camp of economy.goblinCamps) {
    if (camp.population < 2) continue;
    const d = Math.hypot(camp.x - k.x, camp.y - k.y) * KM_PER_PX;
    if (d < 6 && (!campNear || d < campNear.d)) campNear = { camp, d };
  }
  const sneak = isStealth(character) ? 0.5 : 1;
  const goblinP = sneak * (campNear ? 0.05 * (1 - campNear.d / 6) * (0.5 + (campNear.camp.aggression ?? 50) / 100) + (danger / 100) * 0.01 : 0);
  // Yerleşime yaklaştıkça devriye sıklaşır (settlements/*.ts approach.patrolBoost)
  const patrolP = ((cell?.patrolEncounterPct ?? 0) / 100) * 0.025 * approachPatrolMult(ap);
  const threat = rollDie(100);
  const escort = escortSid(economy);
  if (quiet) {
    // Açılış görevine giderken başka karşılaşma çıkmaz
  } else if (campNear && threat <= Math.round(goblinP * 100) && escort) {
    noteEvent(w, 'Ağaçların arasında goblinler kıpırdadı; korucular yaylarını gerince dağıldılar, yürüyüş sürdü.');
  } else if (campNear && threat <= Math.round(goblinP * 100)) {
    encounter = goblinEncounter(campNear.camp);
    soundEngine.playSfx('combat_alert');
    return {
      stop: `Tehlike! ${encounter.label} karşına çıktı (${fmtDist(30 / KM_PER_PX)} kadar ötede). Seni henüz tam fark etmediler.`,
      diceLog: `Tehlike zarı: d100 = ${threat} ≤ ${Math.round(goblinP * 100)} · goblinler`,
    };
  }
  if (!quiet && !campNear && cell && cell.patrolEncounterPct > 0 && threat > 100 - Math.round(patrolP * 100)) {
    const force = cell.patrolForceName || 'Bir';
    const pp = patrolProfile(force);
    const psid = pp?.sid as SettlementId | undefined;
    const since = ctx.minutes - lastPatrolStop;
    // Aranan biri ya da kapalı bir yerleşimin tanımadığı yabancı selamla geçiştirilmez
    const suspect = !!psid && since >= 2 * 60 && (bountyIn(character, psid) > 0 || shouldEscort(economy, psid));
    if (escort) {
      noteEvent(w, escort === psid ? `${force} devriyesiyle karşılaştınız; seni götürenlerle kısaca selamlaşıp geçtiler.` : `${force} devriyesi uzaktan geçti; seni götüren korucuları görünce karışmadı.`);
    } else if (!suspect && (w.route || since < 24 * 60)) {
      // Dost devriye: günde bir kez durup karşılaşılır, hedefe yürürken yalnızca selamlaşılır
      noteEvent(w, isStealth(character) ? `${force} devriyesi yakınından geçti; gizli ilerlediğin için seni fark etmediler.` : `${force} devriyesiyle karşılaştın; selamlaşıp geçtiniz.`);
    } else {
      lastPatrolStop = ctx.minutes;
      encounter = patrolEncounter(force, {
        stealth: isStealth(character),
        wounded: character.hp < character.maxHp,
        barefoot: !!character.barefoot,
        rep: psid ? getReputation(economy, psid) : 0,
        bounty: psid ? bountyIn(character, psid) : 0,
      });
      if (encounter.hostile) soundEngine.playSfx('combat_alert');
      return { stop: `Yaklaşan ayak sesleri: ${encounter.label}.`, diceLog: `Karşılaşma zarı: d100 = ${threat} · devriye` };
    }
  }

  // Yerleşimin çevresinde kendi başına dolaşan bir yerli (avcı, gözcü, otacı…)
  const local = !quiet && !campNear && ap ? rollLocal(ap, ctx.minutes, WALK_STEP_MIN) : null;
  if (local && ap && escort) {
    // Korucular götürürken yerliler yolu kesmez, oyuncudan cevap beklemez
    noteEvent(w, passingLocalNote(escort, ap.sid, local));
  } else if (local && ap && isStealth(character) && rollDie(100) <= 60) {
    noteEvent(w, `Ağaçların arasında ${local.occupation} gördün; gizli ilerlediğin için seni fark etmedi.`);
  } else if (local && ap) {
    const c = meetLocal(k, ctx.minutes, ap.sid, local);
    return {
      stop: `Yolda biriyle karşılaştın: ${c.occupation}. ${c.look} O da seni fark etti ve durdu; ne yapacağına kendisi karar veriyor. (Konuşmak için "konus", kisi: ${c.id}.)`,
      diceLog: `Karşılaşma zarı: yerleşim çevresi · ${local.occupation}`,
    };
  }

  // Yakındaki hayvanlar
  const closeR = (cell?.forestCover ?? 0) >= 60 ? 0.6 / KM_PER_PX : 2 / KM_PER_PX;
  for (const g of economy.wildlifeGroups) {
    if (g.count <= 0 || w.noticedAnimals.has(g.id) || (quiet && g.category === 'predator')) continue;
    const d = Math.hypot(g.x - k.x, g.y - k.y);
    if (d > closeR) continue;
    w.noticedAnimals.add(g.id);
    if (g.category === 'predator' && escort) {
      noteEvent(w, `Korucular yakında bir yırtıcı (${g.name}) fark edip gürültüyle uzaklaştırdı.`);
      continue;
    }
    if (g.category === 'predator' && (g.aggression > 55 || g.hunger > 65)) {
      const enc = beastEncounter(g);
      if (enc) {
        encounter = enc;
        soundEngine.playSfx('beast_growl');
        return {
          stop: `Tehlike! ${enc.label}: ${directionLabel(g.x - k.x, g.y - k.y)} yönünde, ${fmtDist(d)} ötede. Aç ya da saldırgan görünüyor.`,
          diceLog: null,
        };
      }
    }
    const seen = `Yakında canlı bir şey fark ettin: ${g.name} (${g.count > 1 ? `${g.count} kadar` : 'tek'}, ${directionLabel(g.x - k.x, g.y - k.y)}, ${fmtDist(d)})${g.category === 'predator' ? '. Bu bir yırtıcı.' : '.'}`;
    // Yırtıcı ya da av işi varken durmaya değer; otçullar yürüyüş notu
    if (g.category === 'predator' && !w.route) return { stop: seen, diceLog: null };
    note(w, seen.replace('Yakında canlı bir şey fark ettin: ', 'Yolda gördüğün: '));
  }

  // Hava karardı
  const cal = getGameCalendar(ctx.minutes);
  if (!w.darkNoted && cal.phase === 'night') {
    w.darkNoted = true;
    return { stop: 'Hava karardı; önünü zor görüyorsun.', diceLog: null };
  }

  if (w.limit != null && w.elapsed >= w.limit) return { stop: 'Yürüyüş için belirlenen süre doldu; durdun.', diceLog: null };
  if (w.elapsed >= WALK_MAX_MIN) return { stop: 'Saatlerdir durmadan yürüyorsun; mola vermeden daha fazla gidemezsin.', diceLog: null };
  return { stop: null, diceLog: null };
}

export function walkSummary(w: WalkState, ctx?: { k: PlayerKnowledge }): string {
  const km = (w.distPx * KM_PER_PX).toFixed(1).replace('.', ',');
  const h = Math.floor(w.elapsed / 60);
  const m = w.elapsed % 60;
  const dir = w.dirLabel.charAt(0).toLocaleUpperCase('tr') + w.dirLabel.slice(1);
  const head = w.dest
    ? `${w.dest.label} hedefine doğru ${h ? `${h} sa ` : ''}${m} dk yürüdün (~${km} km)`
    : w.elapsed < 1
      ? `${dir} yönüne daha birkaç adım attın`
      : `${dir} yönüne ${h ? `${h} sa ` : ''}${m} dk yürüdün (~${km} km)`;
  const arrived = !!w.dest?.sid && w.dest.sid === ctx?.k.currentSettlement;
  const leftKm = w.dest && ctx && !arrived ? Math.hypot(w.dest.x - ctx.k.x, w.dest.y - ctx.k.y) * KM_PER_PX - (w.edgeKm ?? 0) : 0;
  const left =
    leftKm > 0.5
      ? `; hedefe kuş uçuşu ~${leftKm.toFixed(1).replace('.', ',')} km kaldı (devam etmek için yine "yolculuk")`
      : '';
  const notes = w.notes?.length ? `. Yolda: ${w.notes.join(' ')}` : '';
  // Notlar noktayla biter; çağıran ". " ekler, çift nokta olmasın
  return `${head}${left}${notes}`.replace(/[.!?…]+\s*$/, '');
}

// ---------------------------------------------------------------------------
// Arama, içme, yeme (anında çözülür)

export interface InstantResult {
  minutes: number;
  /** Anlatıcıya gidecek sonuç */
  text: string;
  /** Kayda yazılacak zar satırı */
  diceLog?: { text: string; success: boolean };
  diceLogs?: { text: string; success: boolean }[];
}

/** Dövüş eylemleri: düşman karşılaşması ya da devriyeye karşı saldırı/kaçış/saklanma */
export function resolveCombatAction(ctx: ActionCtx, tur: 'saldir' | 'kac' | 'saklan' | 'konus'): InstantResult | null {
  const e = encounter;
  if (!e) return null;
  if (!e.hostile) {
    if (e.kind !== 'patrol' || tur === 'konus') return null;
    if (tur === 'saldir') {
      e.hostile = true;
      e.label = `${e.label.split(';')[0]}; çatışma başladı`;
      soundEngine.playSfx('combat_alert');
      if (e.patrolSid) {
        addReputation(ctx.economy, e.patrolSid as SettlementId, -15);
        const bn = addBounty(ctx.character, e.patrolSid, 75, 'devriyeye saldırmak', ctx.minutes);
        const cell = cellAt(ctx.env, ctx.k.x, ctx.k.y);
        void cell;
        const out = resolveAttack(e, ctx.character, ctx.economy);
        return finishCombatOut(ctx, e, { ...out, text: `${out.text} ${bn}` });
      }
    }
  }
  const cell = cellAt(ctx.env, ctx.k.x, ctx.k.y);
  const out =
    tur === 'saldir'
      ? resolveAttack(e, ctx.character, ctx.economy)
      : tur === 'kac'
        ? resolveFlee(e, ctx.character, ctx.economy)
        : tur === 'saklan'
          ? resolveHide(e, ctx.character, ctx.economy, cell?.forestCover ?? 0)
          : resolveTalk(e, ctx.character, ctx.economy);
  if (e.kind === 'patrol' && !e.hostile && e.fighting && !out.ended) {
    e.hostile = true;
    e.label = `${e.label.split(';')[0]}; yolunu kesip silah çektiler`;
    soundEngine.playSfx('combat_alert');
  }
  return finishCombatOut(ctx, e, out);
}

/** Dövüş turunun sonucunu işler; dövüş bittiyse sonrasını uygular */
export function finishCombatOut(ctx: ActionCtx, e: Encounter, out: { minutes: number; text: string; logs: { text: string; success: boolean }[]; ended: boolean }): InstantResult {
  if (out.ended) {
    encounter = null;
    const won = e.foes.every((f) => f.state !== 'ayakta') && !e.playerDown;
    if (e.playerDown) soundEngine.playSfx('defeat', 0.9);
    else if (e.foes.some((f) => f.state === 'öldü' || f.state === 'kaçtı') && won) soundEngine.playSfx('victory', 0.85);
    const after = afterCombat(e, won, { k: ctx.k, economy: ctx.economy, zones: ctx.zones, character: ctx.character, minutes: ctx.minutes });
    const notes = onCombatEnded(won && ctx.character.hp > 1, ctx.minutes);
    // Ağır yenilgi kalıcı iz bırakır
    if (e.playerDown) {
      const w = addWound(ctx.character, ctx.minutes, rollDie(100) <= 35);
      if (w) after.notes.push(w);
    }
    onPersonEncounterEnded(e);
    const on = openingCombatEnd(ctx, e);
    if (on) after.notes.push(on);
    if (e.sagaId != null) {
      const sn = sagaCombatResult(ctx.character, e.sagaId, won);
      if (sn) after.notes.push(sn);
    }
    const extra = [after.notes.join(' '), notes.length ? `PARTİ: ${notes.join(' ')}` : ''].filter(Boolean).join(' ');
    return { minutes: out.minutes + after.minutes, text: extra ? `${out.text} ${extra}` : out.text, diceLogs: out.logs };
  }
  return { minutes: out.minutes, text: out.text, diceLogs: out.logs };
}

// ---------------------------------------------------------------------------
// Goblin kampına baskın ve gizlice esir kurtarma

function campHere(ctx: ActionCtx, want?: string) {
  const near = ctx.economy.goblinCamps
    .filter((c) => ctx.k.knownCamps.has(c.id))
    .map((c) => ({ c, d: Math.hypot(c.x - ctx.k.x, c.y - ctx.k.y) * KM_PER_PX }))
    .filter((x) => x.d <= 1.5)
    .sort((a, b) => a.d - b.d);
  if (want) {
    const f = fold(want);
    const named = near.find((x) => fold(x.c.name).includes(f) || f.includes(fold(x.c.name)));
    if (named) return named.c;
  }
  return near[0]?.c;
}

export function startCampRaid(ctx: ActionCtx, want?: string): InstantResult {
  const camp = campHere(ctx, want);
  if (!camp) return { minutes: 0, text: 'BASKIN (motor): Yakınında bildiğin bir goblin kampı yok (en çok 1,5 km yakınında olmalı).' };
  if (camp.population <= 0) {
    const note = destroyGoblinCampByPlayer(ctx.economy, camp.id, 'Bir yabancı');
    return { minutes: 10, text: `BASKIN (motor): Goblin kampı (${camp.name}) bomboş; kalan çadırları dağıttın.${note ? ` ${note}` : ''}` };
  }
  encounter = campRaidEncounter(camp);
  soundEngine.playSfx('combat_alert');
  return {
    minutes: 5,
    text: `BASKIN (motor): Goblin kampına (${camp.name}) daldın! ${encounter.label}. Dövüş başladı; kaçmak zor (zorluk ${encounter.fleeDc}).`,
  };
}

/** Gece, gizlice kampa sızıp esirleri çözmek: dövüşmeden */
export function sneakRescue(ctx: ActionCtx, want?: string): InstantResult {
  const camp = campHere(ctx, want);
  if (!camp) return { minutes: 0, text: 'SIZMA (motor): Yakınında bildiğin bir goblin kampı yok.' };
  if (camp.captives <= 0) return { minutes: 20, text: `SIZMA (motor): Goblin kampını (${camp.name}) gözetledin; kafeslerde esir yok.` };
  const c = ctx.character;
  const hour = Math.floor((ctx.minutes % (24 * 60)) / 60);
  const night = hour >= 21 || hour < 5;
  const cell = cellAt(ctx.env, ctx.k.x, ctx.k.y);
  const dc = 15 - (night ? 3 : 0) - ((cell?.forestCover ?? 0) >= 60 ? 1 : 0) + (camp.hasHobgoblin ? 2 : 0) + Math.min(3, Math.floor(camp.population / 15));
  const chk = skillCheck(c, 'gizlilik', 'ceviklik', dc, ctx.minutes, { label: 'Sızma', words: ['fark edilmedin', 'fark edildin'] });
  const ok = chk.ok;
  const log = chk.log;
  if (ok) {
    const freed = rescueCampCaptives(ctx.economy, camp.id, Math.min(camp.captives, 2 + rollDie(3)), 'Bir yabancı');
    addRumor(ctx.economy, {
      topic: 'stranger_rescue',
      origin: camp.nearestCityId,
      at: ctx.minutes,
      truthCount: freed,
      subjectId: `kurtarma:${camp.id}`,
      place: camp.name,
      lifeDays: 30,
      rep: Math.min(10, freed * 2),
    });
    if (freed > 0) addReputation(ctx.economy, camp.nearestCityId as SettlementId, Math.min(10, freed * 2));
    const notes = [...chk.notes, ...gainXp(c, 30 + freed * 15, 'esir kurtarmak')];
    return {
      minutes: 60,
      diceLog: log,
      text: `SIZMA (motor): ${night ? 'Karanlıkta' : 'Gölgelerden'} süzülüp kafeslere ulaştın ve ${freed} esirin iplerini kestin; birlikte ormana sıvıştınız. Esirler ${camp.nearestCityId === 'altinova' ? 'Altınova' : 'evlerine'} yönüne kaçıyor. ${notes.join(' ')}`,
    };
  }
  encounter = campRaidEncounter(camp);
  encounter.fighting = false;
  encounter.label = `kampta (${camp.name}) fark edildin! ${encounter.label}`;
  soundEngine.playSfx('combat_alert');
  return { minutes: 20, diceLog: log, text: `SIZMA (motor): Bir kuru dal çatırdadı; nöbetçi bağırdı. ${encounter.label}. Kaç, saklan ya da dövüş. ${chk.notes.join(' ')}`.trim() };
}

/** Kayıt için: arama noktalarında bulunan ama alınmamış şeyler */
export function getSpotFinds(): Record<string, string[]> {
  return Object.fromEntries(spotFinds);
}
export function setSpotFinds(v: Record<string, string[]> | undefined) {
  spotFinds.clear();
  for (const [key, items] of Object.entries(v ?? {})) spotFinds.set(key, items);
}

const SEARCH_DC: Record<SearchTarget, number> = { su: 10, yiyecek: 12, odun: 6, tas: 8, iz: 12, genel: 11 };

function nearestWater(ctx: ActionCtx, radiusPx: number, fresh = false) {
  let best: { c: HexCellData; d: number } | null = null;
  for (const e of cellsWithin(ctx.env, ctx.k.x, ctx.k.y, radiusPx)) {
    if (e.c.terrain !== 'river' && e.c.terrain !== 'lake' && (fresh || e.c.terrain !== 'coast')) continue;
    if (!best || e.d < best.d) best = e;
  }
  return best;
}

export function resolveSearch(ctx: ActionCtx, target: SearchTarget): InstantResult {
  const { k, character } = ctx;
  const cell = cellAt(ctx.env, k.x, k.y);
  const winter = getGameCalendar(ctx.minutes).season === 'winter';
  // Gece: partide gece gören biri (elf, hayvan-soylu) varsa ceza yarıya iner
  const night = getGameCalendar(ctx.minutes).phase === 'night';
  const nightSight = members().some((m) => raceTraits(m.race).includes('gece_gorusu')) || raceTraits(character.race).includes('gece_gorusu');
  const dc = SEARCH_DC[target] + (night ? (nightSight ? 2 : 4) : 0);
  const skill: SkillId | null = target === 'iz' ? 'iz' : target === 'yiyecek' ? 'otlar' : target === 'su' ? 'yon' : null;
  const scent = target === 'iz' && members().some((m) => raceTraits(m.race).includes('koku_izi')) ? 1 : 0;
  // Mazgalın zenginliği: şifalı ot dokusu ve verim yiyecek aramayı kolaylaştırır ya da zorlaştırır
  const herbs = cell && cell.terrain === 'forest' ? Math.round((ctx.economy.hexHerbRichness?.[cell.key] ?? 1) * 100) : null;
  const rich =
    target === 'yiyecek' || target === 'genel'
      ? herbs != null
        ? herbs >= 90 ? 2 : herbs < 40 ? -2 : 0
        : cell && (cell.terrain === 'plains' || cell.terrain === 'farmland')
          ? cell.fertility >= 70 ? 1 : cell.fertility <= 25 ? -1 : 0
          : 0
      : 0;
  // Yanmış mazgal: kül ve kararmış gövde, yiyecek ve ot neredeyse yok
  const burnt = cell && (ctx.economy.nature?.burned?.[cell.key] ?? 0) > ctx.minutes && (target === 'yiyecek' || target === 'genel') ? -4 : 0;
  const extra = burnt + scent + rich + (character.prog?.pet ? 1 : 0) + (target === 'su' && hasPerk(character, 'yol_bilen') ? 2 : 0);
  const chk = skillCheck(character, skill, 'sezgi', dc, ctx.minutes, { label: `Arama (${target})`, extra, words: ['Başarı', 'Başarısızlık'], crisis: 'keskin_goz' });
  soundEngine.playSfx('search_rustle', 0.85);
  const ok = chk.ok;
  const diceLog = chk.log;
  const found: string[] = [];
  const lines: string[] = [];
  // Yolda gözle görülmüş bir şeyi toplamak için zar gerekmez
  const spotAt = spotNear(k);
  const spotOnly = target === 'yiyecek' && spotAt != null;
  const forest = cell?.terrain === 'forest' || (cell?.forestCover ?? 0) >= 40;

  if (target === 'su' || target === 'genel') {
    // Deniz suyu içilmez; susuz birine su diye gösterilmez
    const w = nearestWater(ctx, HEX_WIDTH * 3, target === 'su');
    if (w && (ok || w.d < HEX_WIDTH * 1.2)) {
      const what = w.c.terrain === 'river' ? 'akan su (bir dere ya da ırmak)' : w.c.terrain === 'lake' ? 'bir göl' : 'deniz kıyısı';
      lines.push(
        w.d < HEX_WIDTH * 1.2
          ? `Hemen yakında ${what} var (${directionLabel(w.c.x - k.x, w.c.y - k.y)}); oraya gidip içebilirsin.`
          : w.d * KM_PER_PX <= 4
            ? `${directionLabel(w.c.x - k.x, w.c.y - k.y)} yönünden su sesi geliyor: ${what}, ${fmtDist(w.d)} kadar ötede.`
            : `Arazi ${directionLabel(w.c.x - k.x, w.c.y - k.y)} yönüne alçalıyor, bitki örtüsü o yana doğru gürleşiyor: ${what} o tarafta, ${fmtDist(w.d)} kadar ötede olmalı.`
      );
    } else if (target === 'su') lines.push('Yakınlarda su bulamadın.');
  }
  if (target === 'yiyecek' || target === 'genel') {
    const spot = spotAt ? spotFinds.get(spotAt) : undefined;
    if (spotAt && spot?.length) {
      found.push(...spot);
      spotFinds.delete(spotAt);
    } else if (ok && forest && !winter) {
      found.push((cell?.moisture ?? 50) > 60 && rollDie(2) === 1 ? 'birkaç yenebilir mantar' : 'bir avuç yabani yemiş');
    } else if (ok && !winter && (cell?.terrain === 'plains' || cell?.terrain === 'farmland')) {
      found.push('birkaç yenebilir yabani kök');
    } else if (target === 'yiyecek') {
      lines.push(winter ? 'Kış; yenebilecek bir şey bulamadın.' : 'Yenebilecek bir şey bulamadın.');
    }
  }
  if (target === 'odun' || (target === 'genel' && ok && forest)) {
    if (forest || cell?.terrain === 'river') found.push('sağlam bir değnek');
    else if (target === 'odun') lines.push('Burada işe yarar bir dal yok.');
  }
  if (target === 'tas') {
    if (ok && cell && ['mountain', 'river', 'forest', 'plains', 'alpine'].includes(cell.terrain)) found.push('keskin kenarlı bir çakmaktaşı');
    else lines.push('İşe yarar bir taş bulamadın.');
  }
  if (target === 'iz' || (target === 'genel' && ok)) {
    const tl = readTracks(ctx, ok && target === 'iz');
    if (tl.length) lines.push(...tl);
    else if (target === 'iz') lines.push('Kayda değer bir iz bulamadın.');
  }
  // Mevsimlik otlar (otlar becerisi)
  if (ok && (target === 'yiyecek' || target === 'genel')) {
    const herb = seasonalForage(character, cell?.terrain, cell?.forestCover ?? 0, ctx.minutes);
    if (herb) found.push(herb);
  }
  lines.push(...chk.notes);
  const taken: string[] = [];
  const left: string[] = [];
  for (const f of found) {
    if (canCarry(character)) {
      character.inventory.push(f);
      taken.push(f);
    } else left.push(f);
  }
  if (taken.length) lines.push(`Bulduğun ve aldığın: ${taken.join(', ')}.`);
  if (left.length) lines.push(`Taşıyacak yerin kalmadığı için bıraktıkların: ${left.join(', ')} (en çok ${carryLimit(character)} eşya; bir çanta işini görür).`);
  if (!lines.length) lines.push('Kayda değer bir şey bulamadın.');
  return {
    minutes: target === 'genel' ? 20 : spotOnly ? 10 : 15,
    text: `ARAMA SONUCU (motor): ${lines.join(' ')}`,
    diceLog: spotOnly ? undefined : diceLog,
  };
}

/** Karakterin sesini duyabildiği tatlı su ("dereye gidiyorum" için hedef) */
export function waterInEarshot(ctx: ActionCtx): { x: number; y: number } | null {
  const w = nearestWater(ctx, HEX_WIDTH * 2.5, true);
  return w && w.d * KM_PER_PX <= 4 ? { x: w.c.x, y: w.c.y } : null;
}

export function resolveDrink(ctx: ActionCtx): InstantResult {
  // Gözaltında suyu başındakiler verir
  const held = ctx.economy.custody?.stage;
  if (held && held !== 'rehber') {
    ctx.character.needs.susuzluk = Math.max(0, ctx.character.needs.susuzluk - 60);
    soundEngine.playSfx('drink');
    return { minutes: 2, text: `İÇME (motor): ${held === 'sorgu' || held === 'hapis' ? 'Kapıdaki korucu sana bir tas su getirdi' : 'Koruculardan biri matarasını uzattı'}; içtin. Susuzluğun büyük ölçüde geçti.` };
  }
  const w = nearestWater(ctx, HEX_WIDTH * 1.2);
  const inv = ctx.character.inventory;
  const FULL = 'deri bir su tulumu (dolu)';
  if (!w) {
    const i = inv.indexOf(FULL);
    if (i >= 0) {
      inv[i] = EMPTY_WATERSKIN;
      ctx.character.needs.susuzluk = Math.max(0, ctx.character.needs.susuzluk - 60);
      soundEngine.playSfx('drink');
      return { minutes: 2, text: 'İÇME (motor): Su tulumundan içtin; tulum boşaldı. Susuzluğun büyük ölçüde geçti.' };
    }
    if (ctx.k.currentSettlement) {
      ctx.character.needs.susuzluk = 0;
      for (let j = 0; j < inv.length; j++) if (inv[j] === EMPTY_WATERSKIN) inv[j] = FULL;
      soundEngine.playSfx('drink');
      return { minutes: 5, text: 'İÇME (motor): Yerleşimin çeşmesinden ya da kuyusundan doyasıya içtin. Susuzluğun geçti.' };
    }
    return { minutes: 1, text: 'İÇME (motor): Yakında içilecek su yok.' };
  }
  ctx.character.needs.susuzluk = 0;
  let refilled = 0;
  for (let i = 0; i < inv.length; i++) if (inv[i] === EMPTY_WATERSKIN) { inv[i] = FULL; refilled++; }
  soundEngine.playSfx('drink');
  if (refilled) {
    return { minutes: 7, text: `İÇME (motor): Suya eğilip doyasıya içtin ve su tulumunu doldurdun. Susuzluğun geçti.` };
  }
  return { minutes: 5, text: `İÇME (motor): Suya eğilip doyasıya içtin (${w.c.terrain === 'coast' ? 'tuzlu deniz suyu değil, kıyıdaki bir kaynaktan' : 'temiz akan sudan'}). Susuzluğun geçti.` };
}

function foodOf(name: string) {
  return itemByName(name)?.food;
}

export function resolveEat(ctx: ActionCtx, want: string): InstantResult {
  const inv = ctx.character.inventory;
  const f = foldText(want);
  let idx = inv.findIndex((it) => {
    const def = itemByName(it);
    return !!def?.food && (f === '' || foldText(it).includes(f) || def.keys.some((k) => f.includes(k)));
  });
  if (idx < 0) idx = inv.findIndex((it) => foodOf(it));
  if (idx < 0) return { minutes: 1, text: 'YEME (motor): Üzerinde yenecek hiçbir şey yok.' };
  const item = inv[idx];
  inv.splice(idx, 1);
  const n = ctx.character.needs;
  const food = foodOf(item)!;
  n.aclik = Math.max(0, n.aclik - food.aclik);
  n.susuzluk = Math.max(0, n.susuzluk - food.susuzluk);
  const extra = [applyFoodBuff(ctx.character, item, ctx.minutes), rawMeatNote(item)].filter(Boolean).join(' ');
  soundEngine.playSfx('eat');
  return { minutes: 5, text: `YEME (motor): ${item} yedin; açlığın azaldı, şimdi: ${needWord('aclik', n.aclik)}.${extra ? ` ${extra}` : ''}` };
}

// ---------------------------------------------------------------------------
// İz okuma: düzey arttıkça daha uzak, daha ayrıntılı (görüşün ötesi)

function ageWord(minutes: number): string {
  return minutes < 180 ? 'çok taze, birkaç saatlik' : minutes < 24 * 60 ? 'bugünden kalma' : 'birkaç günlük';
}

/**
 * İzler: 2. düzeyden sonra (iz okuma yeteneğiyle) birkaç km ötedeki sürüleri, kampları seçer.
 * Ayrıntı düzeye göre: tür ve yön → sayı → yaralı mı, ne kadar taze → in ve kamp ipuçları.
 * Kamp ipucu bilinen kamplara eklenir (oyuncu ne öğrendiyse haritada o görünür).
 */
export function readTracks(ctx: ActionCtx, success: boolean): string[] {
  const { k, character: c, economy } = ctx;
  if (!success) return [];
  const lv = skillLevel(c, 'iz');
  const perk = hasPerk(c, 'iz_okuma');
  const rangeKm = perk ? 3 + lv * 1.2 : 3;
  const groups = economy.wildlifeGroups
    .filter((g) => g.count > 0)
    .map((g) => ({ g, d: Math.hypot(g.x - k.x, g.y - k.y) * KM_PER_PX }))
    .filter((x) => x.d <= rangeKm)
    .sort((a, b) => a.d - b.d)
    .slice(0, perk ? 3 : 1);
  const out: string[] = [];
  for (const { g, d } of groups) {
    const parts = [`${g.name} izleri, ${directionLabel(g.x - k.x, g.y - k.y)} yönüne`];
    if (perk || lv >= 2) parts.push(`~${d < 1 ? 'yarım' : Math.round(d)} km ötede`);
    if (lv >= 4) parts.push(`${g.count} kadar hayvan`);
    if (lv >= 6) {
      parts.push(ageWord(Math.max(0, ctx.minutes - (g.lastMovedAt ?? ctx.minutes))));
      if (g.hunger > 60) parts.push(g.category === 'predator' ? 'aç ve huzursuz' : 'zayıf düşmüşler');
      if (g.aggression > 60) parts.push('saldırgan');
    }
    out.push(`Yerde izler var: ${parts.join(', ')}.`);
  }
  // Kamp ipuçları: 5. düzeyde, iz okuma yeteneğiyle
  if (perk && lv >= 5) {
    const camp = economy.goblinCamps
      .filter((cp) => cp.population > 0 && !k.knownCamps.has(cp.id))
      .map((cp) => ({ cp, d: Math.hypot(cp.x - k.x, cp.y - k.y) * KM_PER_PX }))
      .filter((x) => x.d <= rangeKm + 2)
      .sort((a, b) => a.d - b.d)[0];
    if (camp) {
      k.knownCamps.add(camp.cp.id);
      out.push(`Küçük, çıplak ayak izleri ve sürüklenmiş ganimet izleri: ${directionLabel(camp.cp.x - k.x, camp.cp.y - k.y)} yönünde, ~${Math.round(camp.d)} km ötede bir goblin kampı olmalı (${camp.cp.name}; artık yerini biliyorsun).`);
    }
  }
  // Goblinler, gruplar, yolcular ve peşindekiler (elfler iz bırakmaz)
  out.push(...readOtherTracks(k, economy, c, ctx.minutes, rangeKm));
  out.push(...sagaTracks(c, k));
  return out;
}
