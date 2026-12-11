import { useSyncExternalStore } from 'react';
import type { Race } from './settlements/types';

/**
 * Karakter portreleri.
 *
 * Öncelik sırası: oyuncunun yüklediği portre (IndexedDB) → oyunla gelen portre
 * (src/assets/portraits/<yerleşim>/<id>.webp, küçüğü <id>_k.webp) → ırka göre siluet.
 * Yeni hazır portreler `scripts/portrelerHazirla.py` ile dönüştürülüp klasöre konur;
 * dosya yoksa kişi siluetle görünür, hiçbir şey kırılmaz.
 */

export type PortraitSize = 'kucuk' | 'buyuk';

// --- Oyunla gelen portreler ---------------------------------------------------

const bundledFiles = import.meta.glob('./assets/portraits/*/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const bundled: Record<string, { kucuk?: string; buyuk?: string }> = {};
for (const [path, url] of Object.entries(bundledFiles)) {
  const file = path.split('/').pop()!.replace(/\.webp$/, '');
  const small = file.endsWith('_k');
  const id = small ? file.slice(0, -2) : file;
  const slot = (bundled[id] ??= {});
  if (small) slot.kucuk = url;
  else slot.buyuk = url;
}

// --- Oyuncunun yüklediği portreler (IndexedDB) ---------------------------------

interface StoredPortrait {
  kucuk: string;
  buyuk: string;
}

const DB_NAME = 'masarpg-portreler';
const STORE = 'portreler';
let uploaded: Record<string, StoredPortrait> = {};
let version = 0;
const listeners = new Set<() => void>();

function notify() {
  version++;
  listeners.forEach((l) => l());
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => resolve(req.result);
        t.onerror = () => reject(t.error);
      })
  );
}

if (typeof indexedDB !== 'undefined') {
  openDb()
    .then(
      (db) =>
        new Promise<void>((resolve) => {
          const out: Record<string, StoredPortrait> = {};
          const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
          req.onsuccess = () => {
            const c = req.result;
            if (c) {
              out[String(c.key)] = c.value as StoredPortrait;
              c.continue();
            } else {
              uploaded = out;
              notify();
              resolve();
            }
          };
          req.onerror = () => resolve();
        })
    )
    .catch(() => {});
}

// --- Görsel işleme ---------------------------------------------------------------

const SIZES: Record<PortraitSize, [number, number]> = { kucuk: [128, 187], buyuk: [416, 608] };

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Görsel okunamadı'));
    };
    img.src = url;
  });
}

/** Görseli portre oranına (yaklaşık 2:3) ortadan kırpıp verilen boyuta küçültür. */
function render(img: HTMLImageElement, [w, h]: [number, number]): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const target = w / h;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  let sx = 0;
  let sy = 0;
  if (sw / sh > target) {
    sw = sh * target;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = sw / target;
    sy = (img.naturalHeight - sh) * 0.2; // yüz genelde üsttedir
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const webp = canvas.toDataURL('image/webp', 0.85);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
}

export async function uploadPortrait(id: string, file: File): Promise<void> {
  const img = await loadImage(file);
  const entry: StoredPortrait = { kucuk: render(img, SIZES.kucuk), buyuk: render(img, SIZES.buyuk) };
  await tx('readwrite', (s) => s.put(entry, id));
  uploaded = { ...uploaded, [id]: entry };
  notify();
}

export async function removeUploadedPortrait(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
  const next = { ...uploaded };
  delete next[id];
  uploaded = next;
  notify();
}

// --- Sorgular ----------------------------------------------------------------------

export function hasUploadedPortrait(id: string): boolean {
  return id in uploaded;
}

export function hasBundledPortrait(id: string): boolean {
  return id in bundled;
}

/** Yüklenen ya da oyunla gelen portre; ikisi de yoksa undefined. */
export function portraitUrl(id: string, size: PortraitSize): string | undefined {
  const u = uploaded[id];
  if (u) return u[size];
  const b = bundled[id];
  if (!b) return undefined;
  return b[size] ?? b.buyuk ?? b.kucuk;
}

/** Portre değişince (yükleme / kaldırma) bileşeni yeniden çizdirir. */
export function usePortraitVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version
  );
}

// --- Siluetler -----------------------------------------------------------------------

function svgUrl(body: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 94"><rect width="64" height="94" fill="#1e1b18"/><g fill="#4b4339">${body}</g></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const HEAD = '<ellipse cx="32" cy="38" rx="12" ry="14"/><path d="M8 94c0-20 10-32 24-32s24 12 24 32z"/>';
const SILHOUETTES: Record<Race, string> = {
  insan: svgUrl(HEAD),
  elf: svgUrl(HEAD + '<path d="M21 36 8 26l14 16z"/><path d="M43 36l13-10-14 16z"/>'),
  'hayvan-soylu': svgUrl(HEAD + '<path d="M20 30 18 12l10 13z"/><path d="M44 30l2-18-10 13z"/>'),
  cüce: svgUrl('<ellipse cx="32" cy="44" rx="13" ry="13"/><path d="M19 48c2 14 24 14 26 0l-4 18H23z"/><path d="M6 96c0-18 10-28 26-28s26 10 26 28z"/>'),
  ork: svgUrl(HEAD + '<path d="M25 46l-2 6 4-2z"/><path d="M39 46l2 6-4-2z"/>'),
  kuzeyli: svgUrl('<ellipse cx="32" cy="34" rx="13" ry="15"/><path d="M4 94c0-22 12-36 28-36s28 14 28 36z"/>'),
};

export function silhouetteUrl(race: Race = 'insan'): string {
  return SILHOUETTES[race] ?? SILHOUETTES.insan;
}
