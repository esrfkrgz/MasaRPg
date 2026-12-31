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

// --- Siluetler ve yedek kartlar -------------------------------------------------

function svgUrl(defs: string, body: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 187"><defs>${defs}<radialGradient id="bg" cx="50%" cy="32%" r="72%"><stop offset="0%" stop-color="#3a3026"/><stop offset="55%" stop-color="#221c16"/><stop offset="100%" stop-color="#110e0b"/></radialGradient><linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8b6c46" stop-opacity="0.45"/><stop offset="100%" stop-color="#2b231b" stop-opacity="0.9"/></linearGradient><linearGradient id="cloak" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4e4032"/><stop offset="100%" stop-color="#1d1712"/></linearGradient><linearGradient id="skin" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#695744"/><stop offset="100%" stop-color="#3c3025"/></linearGradient></defs><rect width="128" height="187" fill="url(#bg)"/>${body}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const BUST_BACKDROP =
  '<circle cx="64" cy="64" r="46" fill="#8f6739" opacity="0.10"/><path d="M0 187V142c8-18 30-28 64-28s56 10 64 28v45z" fill="url(#cloak)" stroke="#231c15" stroke-width="2"/><path d="M40 118l24 22 24-22" fill="none" stroke="#8b6c46" stroke-width="2" opacity="0.45"/><path d="M51 96h26v24c-7 9-19 9-26 0z" fill="url(#skin)"/>';

const SILHOUETTES: Record<Race, string> = {
  insan: svgUrl(
    '',
    BUST_BACKDROP +
      '<ellipse cx="64" cy="70" rx="23" ry="28" fill="url(#skin)" stroke="#8b6c46" stroke-opacity="0.35" stroke-width="1.5"/>' +
      '<path d="M40 66c0-18 11-29 24-29s24 11 24 29c-4-10-12-16-24-16s-20 6-24 16z" fill="#2c2219"/>'
  ),
  elf: svgUrl(
    '',
    '<circle cx="64" cy="64" r="48" fill="#3a6b48" opacity="0.14"/>' +
      BUST_BACKDROP +
      '<path d="M42 66L17 48l24 28zM86 66l25-18-24 28z" fill="url(#skin)" stroke="#8b6c46" stroke-opacity="0.35" stroke-width="1.2"/>' +
      '<ellipse cx="64" cy="70" rx="21" ry="27" fill="url(#skin)" stroke="#8b6c46" stroke-opacity="0.35" stroke-width="1.5"/>' +
      '<path d="M42 64c2-18 11-29 22-29s20 11 22 29c-5-11-12-16-22-16s-17 5-22 16z" fill="#28231c"/>'
  ),
  'hayvan-soylu': svgUrl(
    '',
    '<circle cx="64" cy="64" r="46" fill="#7a5b38" opacity="0.14"/>' +
      BUST_BACKDROP +
      '<path d="M41 56L34 22l22 23zM87 56l7-34-22 23z" fill="url(#skin)" stroke="#8b6c46" stroke-opacity="0.4" stroke-width="1.4"/>' +
      '<path d="M43 52L38 30l14 16zM85 52l5-22-14 16z" fill="#2a2119"/>' +
      '<ellipse cx="64" cy="72" rx="22" ry="26" fill="url(#skin)" stroke="#8b6c46" stroke-opacity="0.35" stroke-width="1.5"/>'
  ),
  cüce: svgUrl(
    '',
    '<circle cx="64" cy="72" r="46" fill="#9a5228" opacity="0.12"/>' +
      '<path d="M0 187V146c10-16 32-25 64-25s54 9 64 25v41z" fill="url(#cloak)" stroke="#231c15" stroke-width="2"/>' +
      '<ellipse cx="64" cy="80" rx="24" ry="24" fill="url(#skin)" stroke="#8b6c46" stroke-opacity="0.35" stroke-width="1.5"/>' +
      '<path d="M40 84c2 24 11 40 24 44 13-4 22-20 24-44-6 8-14 12-24 12s-18-4-24-12z" fill="#463526" stroke="#281e15" stroke-width="1.5"/>' +
      '<path d="M54 96v26M74 96v26" stroke="#7c6044" stroke-width="1.2" opacity="0.5"/>'
  ),
  ork: svgUrl(
    '',
    '<circle cx="64" cy="66" r="46" fill="#4f613b" opacity="0.14"/>' +
      BUST_BACKDROP +
      '<ellipse cx="64" cy="70" rx="25" ry="27" fill="#4d533f" stroke="#7c8364" stroke-opacity="0.35" stroke-width="1.5"/>' +
      '<path d="M49 85l-3 11 8-6zM79 85l3 11-8-6z" fill="#c8beaa" opacity="0.75"/>' +
      '<path d="M40 62c2-16 11-26 24-26s22 10 24 26c-6-8-14-12-24-12s-18 4-24 12z" fill="#23221d"/>'
  ),
  kuzeyli: svgUrl(
    '',
    '<circle cx="64" cy="64" r="48" fill="#5b7285" opacity="0.14"/>' +
      '<path d="M0 187V136c10-20 30-30 64-30s54 10 64 30v51z" fill="url(#cloak)"/>' +
      '<path d="M22 122c14-12 28-14 42-8 14-6 28-4 42 8l-8 20H30z" fill="#5e5143" opacity="0.8"/>' +
      '<ellipse cx="64" cy="68" rx="23" ry="28" fill="url(#skin)" stroke="#8b6c46" stroke-opacity="0.35" stroke-width="1.5"/>' +
      '<path d="M43 74c2 18 10 30 21 34 11-4 19-16 21-34-6 7-13 10-21 10s-15-3-21-10z" fill="#5d4c37"/>'
  ),
};

export function silhouetteUrl(race: Race = 'insan'): string {
  return SILHOUETTES[race] ?? SILHOUETTES.insan;
}

/** Görseli olmayan ikincil yaratık/haydut/devriye karşılaşmaları için tematik çizim kartları. */
function creatureCardSvg(accent: string, bgTop: string, bgBot: string, inner: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 187"><defs><linearGradient id="cb" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBot}"/></linearGradient></defs><rect width="128" height="187" fill="url(#cb)"/><circle cx="64" cy="68" r="44" fill="${accent}" opacity="0.14"/>${inner}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const CREATURE_FALLBACKS: Record<string, string> = {
  yaratik_devriye_hayvan_soylu: creatureCardSvg(
    '#c7883f',
    '#202b24',
    '#101511',
    '<path d="M10 187L26 96l12 36 16-54 14 44 20-38 28 103z" fill="#172019"/>' +
      '<path d="M18 187v-44c12-18 28-26 46-26s34 8 46 26v44z" fill="#3a2f24" stroke="#110d0a" stroke-width="3"/>' +
      '<path d="M28 134c16-12 56-12 72 0l-6 18H34z" fill="#5c4936" stroke="#110d0a" stroke-width="2.5"/>' +
      '<path d="M42 62L32 20l22 25zM86 62l10-42-22 25z" fill="#7c634a" stroke="#110d0a" stroke-width="3"/>' +
      '<path d="M35 24l-3-11M93 24l3-11" stroke="#110d0a" stroke-width="3" stroke-linecap="round"/>' +
      '<ellipse cx="64" cy="76" rx="22" ry="25" fill="#7c634a" stroke="#110d0a" stroke-width="3"/>' +
      '<path d="M51 73l8 3-7 3zM77 73l-8 3 7 3z" fill="#eab354"/>' +
      '<path d="M105 187V36l7 16-7 16" fill="none" stroke="#8a7965" stroke-width="3.5" stroke-linecap="round"/>'
  ),
  yaratik_hobgoblin: creatureCardSvg(
    '#c9483b',
    '#2a1a18',
    '#120c0b',
    '<path d="M12 187v-42c12-20 30-28 52-28s40 8 52 28v42z" fill="#462622" stroke="#100908" stroke-width="3"/>' +
      '<path d="M28 136l36 18 36-18" fill="none" stroke="#7d6f67" stroke-width="4"/>' +
      '<path d="M38 66c0-20 12-33 26-33s26 13 26 33v18c0 12-12 22-26 22s-26-10-26-22z" fill="#73392e" stroke="#100908" stroke-width="3"/>' +
      '<path d="M36 58c4-18 14-26 28-26s24 8 28 26l-8 4H44z" fill="#52565c" stroke="#100908" stroke-width="3"/>' +
      '<path d="M40 44l-10-18 18 10zM88 44l10-18-18 10z" fill="#b7ab94" stroke="#100908" stroke-width="2.5"/>' +
      '<path d="M48 72l10 3-8 4zM80 72l-10 3 8 4z" fill="#f59e0b"/>' +
      '<path d="M51 94l-3 10 7-6zM77 94l3 10-7-6z" fill="#e7dcc8" stroke="#100908" stroke-width="2"/>'
  ),
  yaratik_odul_avcisi: creatureCardSvg(
    '#d97706',
    '#252028',
    '#121015',
    '<path d="M14 187v-40c10-20 28-30 50-30s40 10 50 30v40z" fill="#2d262b" stroke="#0d0b0e" stroke-width="3"/>' +
      '<path d="M35 66c0-20 12-34 29-34s29 14 29 34l6 48H29z" fill="#3b3136" stroke="#0d0b0e" stroke-width="3"/>' +
      '<ellipse cx="64" cy="74" rx="19" ry="22" fill="#181316"/>' +
      '<path d="M46 80h36l-4 18H50z" fill="#58302d" stroke="#0d0b0e" stroke-width="2.5"/>' +
      '<path d="M52 70l8 2-7 3zM76 70l-8 2 7 3z" fill="#fbbf24"/>'
  ),
};

export function creatureFallbackUrl(id: string): string {
  if (CREATURE_FALLBACKS[id]) return CREATURE_FALLBACKS[id];
  if (/tahsildar|odul_avcisi|takipci|kacak|haydut/.test(id)) return CREATURE_FALLBACKS.yaratik_odul_avcisi;
  if (/hobgoblin/.test(id)) return CREATURE_FALLBACKS.yaratik_hobgoblin;
  if (/hayvan_soylu|avci/.test(id)) return CREATURE_FALLBACKS.yaratik_devriye_hayvan_soylu;
  return SILHOUETTES.insan;
}
