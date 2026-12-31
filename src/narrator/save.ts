import type { WorldEconomyState } from '../economySimulation';
import type { PlayerKnowledge } from '../playerKnowledge';
import type { LandmarkId } from '../worldData';
import { rebalanceCharacter, type PlayerCharacter } from './character';
import type { Encounter } from './combat';
import { assignInnate, prog } from './skills';
import { trails } from './trails';
import { story } from './storyDirector';
import type { ActiveAction } from './actions';
import type { SessionSnapshot } from './session';
import type { PartyState } from './party';
import type { MemoryStore } from './personalMemory';

/**
 * Oyun kaydı: dünya simülasyonu, oyuncunun bildikleri, karakter ve anlatıcı geçmişi.
 *
 * Kayıtlar oyun klasöründe JSON dosyası olarak tutulur: kayitlar/otomatik (her anlatıcı
 * yanıtından sonra, son birkaçı saklanır) ve kayitlar/manuel (oyuncunun "Kaydet" ile aldığı,
 * hepsi saklanır). Dosya sunucusu yoksa (ör. derlenmiş sürüm) tarayıcının IndexedDB'si yedektir.
 */

export type SaveSlot = 'oto' | 'el';

export interface SaveData {
  /** 1: ilk biçim; 2: arama buluntuları, son konuşmalar, oyuncunun dünya kaydı; 3: seviye sınırı, depo ve ev; 4: beceriler, yetenekler, serüvenler (character.prog); 5: doğadaki izler, gizli mod, peşindekiler (character.prog.trails) */
  version: 1 | 2 | 3 | 4 | 5 | 6;
  savedAt: number;
  minutes: number;
  economy: WorldEconomyState;
  knowledge: PlayerKnowledge;
  character: PlayerCharacter;
  session: SessionSnapshot;
  encounter: Encounter | null;
  place: { sid: string; id: LandmarkId } | null;
  /** Yoldaşlar ve ilişkiler (eski kayıtlarda yok) */
  party?: PartyState;
  /** Gizli +18 modu açık mı */
  adult?: boolean;
  /** Karakter hafızası: kişi başına oyuncuyla ilgili anılar */
  memories?: MemoryStore;
  /** Karşılaşılan varlıkların oyuncu hakkındaki kararları ve izlenimleri (npcMind) */
  minds?: Record<string, import('./npcMind').MindState>;
  /** Yolda görülüp henüz toplanmamış şeyler (konum → eşyalar) */
  spotFinds?: Record<string, string[]>;
  /** Kişiyle son konuşma anları */
  lastTalk?: Record<string, number>;
  /** Küçük motor durumları: bekleyen yoldaş karşılaşması, son devriye durdurması, son yerli karşılaşması */
  misc?: { pendingEncounter?: Encounter | null; lastPatrolStop?: number | null; lastLocalAt?: number | null };
  /** Süren eylem (yürüyüş, dinlenme, uyku): yüklenince kaldığı yerden sürer */
  action?: ActiveAction | null;
  /** Tarayıcıda tutulan "masarpg." ayarları (panel konumları, görünüm…) */
  prefs?: Record<string, string>;
}

export const SAVE_VERSION = 6;

/**
 * Eski kayıtları bugünkü biçime getirir. Yeni alanlar eklendikçe buraya bir adım eklenir;
 * böylece eski bir kayıt yüklenince eksik alanlar güvenli varsayılanlarla dolar.
 */
export function migrateSave(d: SaveData): SaveData {
  if (d.version === 1) {
    d.spotFinds ??= {};
    d.lastTalk ??= {};
    d.character.xp ??= 0;
    d.character.level ??= 1;
    d.economy.reputation ??= {};
    d.version = 2;
  }
  if (d.version === 2) {
    // Seviye üst sınırı (10) ve küçük can artışı; ödül ölçeği değiştiği için
    rebalanceCharacter(d.character);
    d.character.storage ??= [];
    d.character.houses ??= [];
    d.version = 3;
  }
  if (d.version === 3) {
    // Beceri sistemi: eski karakter hiçbir şeyde eğitimli değil; körelme sayacı kayıt anından başlar
    const p = prog(d.character);
    for (const s of Object.values(p.skills)) if (s) s.used = Math.max(s.used, d.minutes);
    p.lastDaily = d.minutes;
    assignInnate(d.character);
    d.version = 4;
  }
  if (d.version === 4) {
    // İzler: eski kayıtta iz ve takip yok; gizli mod kapalı başlar
    trails(d.character);
    d.version = 5;
  }
  if (d.version === 5) {
    // Hikâye yönetmeni: eski kayıtta yay yok; ilk karar bir sonraki öğlen verilir
    const st = story(d.character);
    st.lastRunDay = Math.floor(d.minutes / (24 * 60)) - 1;
    d.version = 6;
  }
  return d;
}

/**
 * JSON'a çevirme: Set, Map, Date, NaN/Sonsuz ve tipli diziler etiketlenerek korunur
 * (dosyaya yazılan kayıt IndexedDB'deki gibi birebir geri gelir).
 */
function encodeSave(data: unknown): string {
  return JSON.stringify(data, function (this: Record<string, unknown>, key, value) {
    const raw = this[key];
    if (raw instanceof Map) return { __t: 'Map', v: [...raw.entries()] };
    if (raw instanceof Set) return { __t: 'Set', v: [...raw.values()] };
    if (raw instanceof Date) return { __t: 'Date', v: raw.getTime() };
    if (typeof raw === 'number' && !Number.isFinite(raw)) return { __t: 'Num', v: String(raw) };
    if (ArrayBuffer.isView(raw) && !(raw instanceof DataView))
      return { __t: 'TA', c: raw.constructor.name, v: Array.from(raw as unknown as ArrayLike<number>) };
    return value;
  });
}

function decodeSave(text: string): unknown {
  return JSON.parse(text, (_k, v) => {
    if (v && typeof v === 'object' && typeof v.__t === 'string' && 'v' in v) {
      switch (v.__t) {
        case 'Map':
          return new Map(v.v);
        case 'Set':
          return new Set(v.v);
        case 'Date':
          return new Date(v.v);
        case 'Num':
          return Number(v.v);
        case 'TA': {
          const C = (globalThis as unknown as Record<string, new (a: number[]) => unknown>)[v.c];
          return C ? new C(v.v) : v.v;
        }
      }
    }
    return v;
  });
}

function validSave(d: SaveData | null | undefined): SaveData | null {
  return d && (d.version === 1 || d.version === 2 || d.version === 3 || d.version === 4 || d.version === 5 || d.version === 6) ? migrateSave(d) : null;
}

/** Kaydın kısa bilgisi (menüde gösterilir). id: "otomatik/….json", "manuel/….json" ya da "idb:oto"/"idb:el" */
export interface SaveInfo {
  id: string;
  slot: SaveSlot;
  savedAt: number;
  minutes: number;
  name: string;
}

function infoOf(slot: SaveSlot, d: SaveData) {
  return { slot, savedAt: d.savedAt, minutes: d.minutes, name: d.character?.name ?? '?' };
}

// ---------------------------------------------------------------------------
// Dosya kayıtları: oyun klasöründe kayitlar/otomatik ve kayitlar/manuel (vite.config.ts'teki /kayit uç noktası)

async function fileWrite(slot: SaveSlot, data: SaveData): Promise<string> {
  const meta = JSON.stringify(infoOf(slot, data));
  const res = await fetch(`/kayit/yaz?tur=${slot}&zaman=${data.savedAt}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: meta + '\n' + encodeSave(data),
  });
  if (!res.ok) throw new Error(`Kayıt yazılamadı (${res.status})`);
  return ((await res.json()) as { id: string }).id;
}

async function fileList(): Promise<SaveInfo[]> {
  const res = await fetch('/kayit/liste');
  if (!res.ok) throw new Error('Kayıt listesi okunamadı');
  return (await res.json()) as SaveInfo[];
}

async function fileRead(id: string): Promise<SaveData | null> {
  const res = await fetch(`/kayit/oku?id=${encodeURIComponent(id)}`);
  if (!res.ok) return null;
  const text = await res.text();
  const nl = text.indexOf('\n');
  return validSave(decodeSave(nl >= 0 ? text.slice(nl + 1) : text) as SaveData);
}

// ---------------------------------------------------------------------------
// IndexedDB: yalnızca yedek (dosya sunucusu yoksa) ve eski kayıtların taşınması için

const DB = 'masarpg';
const STORE = 'saves';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(r.result);
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
}

async function idbRead(slot: SaveSlot): Promise<SaveData | null> {
  try {
    return validSave((await tx('readonly', (s) => s.get(slot))) as SaveData | undefined);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------

/** Kaydet: önce oyun klasörüne; olmazsa tarayıcıya (IndexedDB) */
export async function writeSave(slot: SaveSlot, data: SaveData): Promise<void> {
  try {
    await fileWrite(slot, data);
  } catch (e) {
    console.warn('Dosyaya kayıt olmadı, tarayıcıya yazılıyor', e);
    await tx('readwrite', (s) => s.put(data, slot));
  }
}

/** id: dosya kaydı ("otomatik/…", "manuel/…"), "idb:oto"/"idb:el" ya da yuva adı (en yenisi) */
export async function readSave(id: string): Promise<SaveData | null> {
  try {
    if (id.startsWith('idb:')) return await idbRead(id.slice(4) as SaveSlot);
    if (id === 'oto' || id === 'el') {
      const newest = (await listSaves()).find((s) => s.slot === id);
      return newest ? await readSave(newest.id) : null;
    }
    return await fileRead(id);
  } catch {
    return null;
  }
}

/** Tüm kayıtlar, en yenisi önce. Dosya sunucusu yoksa tarayıcıdaki iki yuva. */
export async function listSaves(): Promise<SaveInfo[]> {
  try {
    return (await fileList()).sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    const out: SaveInfo[] = [];
    for (const slot of ['oto', 'el'] as SaveSlot[]) {
      const d = await idbRead(slot);
      if (d) out.push({ id: `idb:${slot}`, ...infoOf(slot, d) });
    }
    return out;
  }
}

/** İlk açılışta tarayıcıdaki eski kayıtları oyun klasörüne kopyalar (bir kez) */
const MIGRATED_KEY = 'masarpgKayitlarDosyada';
async function migrateIdbToFiles(): Promise<void> {
  if (localStorage.getItem(MIGRATED_KEY)) return;
  await fileList(); // sunucu yoksa burada düşer, işaret konmaz
  for (const slot of ['el', 'oto'] as SaveSlot[]) {
    const d = await idbRead(slot);
    if (d) await fileWrite(slot, d);
  }
  localStorage.setItem(MIGRATED_KEY, String(Date.now()));
}

// ---------------------------------------------------------------------------
// Ayarlar: tarayıcıda tutulan "masarpg." ayarları da kayda girer, kayıt yüklenince geri konur

export function snapshotPrefs(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('masarpg.')) out[k] = localStorage.getItem(k) ?? '';
    }
  } catch {
    /* depolama kapalı */
  }
  return out;
}

function restorePrefs(p: Record<string, string> | undefined) {
  if (!p) return;
  try {
    for (const [k, v] of Object.entries(p)) if (k.startsWith('masarpg.')) localStorage.setItem(k, v);
  } catch {
    /* depolama kapalı */
  }
}

// ---------------------------------------------------------------------------
// Açılış: sayfa yüklenirken hangi kaydın kurulacağı

const BOOT_KEY = 'masarpg.acilis';

/**
 * Sayfa açılırken (main.tsx, App'ten önce) çağrılır.
 *  - "yeni": yeni oyun istenmiş, kayıt yüklenmez (karakter oluşturma açılır)
 *  - bir kayıt kimliği: o kayıt yüklenir (ayarlarıyla birlikte)
 *  - hiçbiri: en yeni otomatik kayıt yüklenir
 */
let boot: SaveData | null = null;
let bootMode: 'yeni' | 'kayit' | 'bos' = 'bos';

export async function prepareBoot(): Promise<void> {
  const want = sessionStorage.getItem(BOOT_KEY);
  sessionStorage.removeItem(BOOT_KEY);
  await migrateIdbToFiles().catch(() => undefined);
  if (want === 'yeni') {
    bootMode = 'yeni';
    return;
  }
  boot = await readSave(want || 'oto');
  if (!boot && !want) boot = await readSave('el');
  if (boot && want) restorePrefs(boot.prefs);
  bootMode = boot ? 'kayit' : 'bos';
}

export function getBootSave(): SaveData | null {
  return boot;
}

/** Kayıt yüklenmediyse karakter oluşturma gösterilir */
export function needsCharacterCreation(): boolean {
  return bootMode !== 'kayit';
}

/** Sayfayı yeniden yükleyip bir kaydı (kimliğiyle) ya da yeni oyunu kur */
export function rebootWith(mode: 'yeni' | SaveSlot | string) {
  sessionStorage.setItem(BOOT_KEY, mode);
  location.reload();
}
