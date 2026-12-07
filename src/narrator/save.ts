import type { WorldEconomyState } from '../economySimulation';
import type { PlayerKnowledge } from '../playerKnowledge';
import type { LandmarkId } from '../worldData';
import type { PlayerCharacter } from './character';
import type { Encounter } from './combat';
import type { SessionSnapshot } from './session';

/**
 * Oyun kaydı: dünya simülasyonu, oyuncunun bildikleri, karakter ve anlatıcı geçmişi.
 *
 * Kayıtlar tarayıcının IndexedDB deposunda tutulur (Set ve Map'ler olduğu gibi saklanır,
 * dünya birkaç MB olabildiği için localStorage yetmez). İki yuva var: "oto" (her anlatıcı
 * yanıtından sonra kendiliğinden) ve "el" (oyuncunun "Kaydet" ile aldığı).
 */

export type SaveSlot = 'oto' | 'el';

export interface SaveData {
  version: 1;
  savedAt: number;
  minutes: number;
  economy: WorldEconomyState;
  knowledge: PlayerKnowledge;
  character: PlayerCharacter;
  session: SessionSnapshot;
  encounter: Encounter | null;
  place: { sid: string; id: LandmarkId } | null;
}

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

export async function writeSave(slot: SaveSlot, data: SaveData): Promise<void> {
  await tx('readwrite', (s) => s.put(data, slot));
}

export async function readSave(slot: SaveSlot): Promise<SaveData | null> {
  try {
    const d = (await tx('readonly', (s) => s.get(slot))) as SaveData | undefined;
    return d && d.version === 1 ? d : null;
  } catch {
    return null;
  }
}

export async function deleteSave(slot: SaveSlot): Promise<void> {
  await tx('readwrite', (s) => s.delete(slot));
}

/** Kayıtların kısa bilgisi (menüde gösterilir) */
export interface SaveInfo {
  slot: SaveSlot;
  savedAt: number;
  minutes: number;
  name: string;
}

export async function listSaves(): Promise<SaveInfo[]> {
  const out: SaveInfo[] = [];
  for (const slot of ['oto', 'el'] as SaveSlot[]) {
    const d = await readSave(slot);
    if (d) out.push({ slot, savedAt: d.savedAt, minutes: d.minutes, name: d.character.name });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Açılış: sayfa yüklenirken hangi kaydın kurulacağı

const BOOT_KEY = 'masarpg.acilis';

/**
 * Sayfa açılırken (main.tsx, App'ten önce) çağrılır.
 *  - "yeni": yeni oyun istenmiş, kayıt yüklenmez (karakter oluşturma açılır)
 *  - "el" / "oto": o kayıt yüklenir
 *  - hiçbiri: varsa otomatik kayıt yüklenir
 */
let boot: SaveData | null = null;
let bootMode: 'yeni' | 'kayit' | 'bos' = 'bos';

export async function prepareBoot(): Promise<void> {
  const want = sessionStorage.getItem(BOOT_KEY);
  sessionStorage.removeItem(BOOT_KEY);
  if (want === 'yeni') {
    bootMode = 'yeni';
    return;
  }
  boot = await readSave(want === 'el' ? 'el' : 'oto');
  bootMode = boot ? 'kayit' : 'bos';
}

export function getBootSave(): SaveData | null {
  return boot;
}

/** Kayıt yüklenmediyse karakter oluşturma gösterilir */
export function needsCharacterCreation(): boolean {
  return bootMode !== 'kayit';
}

/** Sayfayı yeniden yükleyip bir kaydı ya da yeni oyunu kur */
export function rebootWith(mode: 'yeni' | SaveSlot) {
  sessionStorage.setItem(BOOT_KEY, mode);
  location.reload();
}
