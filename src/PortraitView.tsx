import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Race } from './settlements/types';
import {
  creatureFallbackUrl,
  hasBundledPortrait,
  hasUploadedPortrait,
  portraitUrl,
  removeUploadedPortrait,
  silhouetteUrl,
  uploadPortrait,
  usePortraitVersion,
} from './portraits';
import { UNKNOWN_PERSON, useKnowledge } from './KnowledgeContext';

/**
 * Kart üzerindeki küçük portre. Tıklanınca büyük görünüm açılır; portresi olmayan
 * kişiye oradan (ya da küçük "Yükle" düğmesiyle) portre yüklenebilir.
 * Yalnızca halka açık bilgi gösterilir: sır ve gizli eğilim burada yoktur.
 */
export interface PortraitPerson {
  id: string;
  name: string;
  /** Unvan ya da meslek */
  subtitle?: string;
  race?: Race;
  /** Büyük görünümde gösterilecek halka açık metin */
  info?: string;
  /** Hayatta değil / yerleşimden ayrıldı */
  inactive?: boolean;
  /** "Öldü", "Göç etti" gibi kısa durum */
  statusText?: string;
  /** Yoldaysa hedef */
  travelingTo?: string;
}

function usePicker(id: string) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const element = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      className="hidden"
      onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setBusy(true);
        setError(null);
        try {
          await uploadPortrait(id, f);
        } catch {
          setError('Görsel yüklenemedi.');
        } finally {
          setBusy(false);
        }
      }}
    />
  );
  return { element, open: () => input.current?.click(), busy, error };
}

export function PortraitThumb({ person, className = '' }: { person: PortraitPerson; className?: string }) {
  usePortraitVersion();
  const [open, setOpen] = useState(false);
  const picker = usePicker(person.id);
  const kn = useKnowledge();
  const url = portraitUrl(person.id, 'kucuk');
  if (!kn.knows(person.id)) {
    // Tanışılmamış kişi: yalnızca siluet; tanışınca portre ve ad açılır.
    return (
      <div className={`relative shrink-0 ${className}`}>
        <div
          title={`${UNKNOWN_PERSON}${person.subtitle ? ` · ${person.subtitle}` : ''}`}
          className="block h-[70px] w-12 overflow-hidden rounded border border-white/10 bg-black/40"
        >
          <img
            src={silhouetteUrl(person.race)}
            alt=""
            loading="lazy"
            className={`h-full w-full object-cover opacity-50 ${person.inactive ? 'grayscale' : ''}`}
          />
        </div>
        {kn.meet && !person.inactive && (
          <button
            type="button"
            onClick={() => kn.meet?.(person.id)}
            title="Yanına gidip kendini tanıt"
            className="mt-0.5 block w-12 rounded border border-amber-300/30 bg-amber-400/10 text-[9px] leading-4 text-amber-100 hover:bg-amber-400/20"
          >
            Tanış
          </button>
        )}
      </div>
    );
  }
  return (
    <div className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={url ? `${person.name} — büyüt` : `${person.name} — portresi yok`}
        className="block h-[70px] w-12 overflow-hidden rounded border border-amber-200/20 bg-black/30 hover:border-amber-200/60 focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-200/60"
      >
        <img
          src={url ?? silhouetteUrl(person.race)}
          alt=""
          loading="lazy"
          className={`h-full w-full object-cover ${person.inactive ? 'grayscale opacity-60' : ''}`}
        />
      </button>
      {person.travelingTo && !person.inactive && (
        <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded bg-sky-900/90 px-1 text-[8px] leading-tight text-sky-100">
          Yolda
        </span>
      )}
      {!url && (
        <>
          {picker.element}
          <button
            type="button"
            onClick={picker.open}
            disabled={picker.busy}
            className="mt-0.5 block w-12 rounded border border-white/10 bg-white/[0.04] text-[9px] leading-4 text-slate-300 hover:bg-white/10"
          >
            {picker.busy ? '…' : 'Yükle'}
          </button>
        </>
      )}
      {open && <PortraitModal person={person} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function PortraitModal({ person, onClose }: { person: PortraitPerson; onClose: () => void }) {
  usePortraitVersion();
  const picker = usePicker(person.id);
  const url = portraitUrl(person.id, 'buyuk');
  const uploaded = hasUploadedPortrait(person.id);
  const bundled = hasBundledPortrait(person.id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-full w-full max-w-sm flex-col overflow-hidden rounded-lg border border-white/15 bg-slate-950/95 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative">
          <img
            src={url ?? (person.id.startsWith('yaratik_') ? creatureFallbackUrl(person.id) : silhouetteUrl(person.race))}
            alt={person.name}
            className={`block aspect-[416/608] max-h-[62vh] w-full object-cover object-top ${person.inactive ? 'grayscale' : ''}`}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-sm text-slate-200 hover:bg-black/80"
          >
            ✕
          </button>
          {!url && (
            <div className="absolute inset-x-0 bottom-3 text-center text-xs text-slate-400">Bu kişinin henüz portresi yok.</div>
          )}
        </div>
        <div className="space-y-1.5 px-4 py-3">
          <div className="text-sm font-semibold text-slate-100">{person.name}</div>
          {person.subtitle && <div className="text-[11px] text-amber-200/80">{person.subtitle}</div>}
          {(person.statusText || person.travelingTo) && (
            <div className="text-[11px] text-rose-300">
              {person.statusText ?? `Yolda · ${person.travelingTo}`}
            </div>
          )}
          {person.info && <p className="text-xs leading-snug text-slate-300">{person.info}</p>}
          <div className="flex flex-wrap items-center gap-2 pt-1.5">
            {picker.element}
            <button
              type="button"
              onClick={picker.open}
              disabled={picker.busy}
              className="rounded border border-amber-200/30 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-100 hover:bg-amber-500/20"
            >
              {picker.busy ? 'Yükleniyor…' : url ? 'Portreyi değiştir' : 'Portre yükle'}
            </button>
            {uploaded && (
              <button
                type="button"
                onClick={() => removeUploadedPortrait(person.id)}
                className="rounded border border-white/15 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
              >
                {bundled ? 'Yüklediğimi kaldır (asıl portreye dön)' : 'Kaldır'}
              </button>
            )}
            {picker.error && <span className="text-[11px] text-rose-300">{picker.error}</span>}
          </div>
          <p className="text-[10px] text-slate-500">
            Yüklenen portre bu tarayıcıda saklanır; otomatik olarak 2:3 oranında kırpılır.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
