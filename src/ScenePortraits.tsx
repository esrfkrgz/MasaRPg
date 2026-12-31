import { useState, type CSSProperties, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { Encounter } from './narrator/combat';
import { PortraitModal, type PortraitPerson } from './PortraitView';
import { UNKNOWN_PERSON, useKnowledge } from './KnowledgeContext';
import { creatureFallbackUrl, portraitUrl, silhouetteUrl, usePortraitVersion } from './portraits';
import { getSceneSpeaker, setSceneSpeaker, useSceneVersion } from './sceneFocus';
import { getEncounter } from './narrator/actions';
import { patrolProfile } from './narrator/combat';
import { useNarratorSession } from './narrator/session';

/**
 * Anlatıcı kutusunun üstündeki sahne şeridi: konuştuğun kişinin portresi ve
 * karşına çıkan yaratıklar/kişiler. Görseli olmayan için tematik bir yedek çizim
 * gösterilir; çerçeveye tıklayıp görsel yüklenebilir. Kişi portresi yalnızca tanışınca açılır.
 *
 * Yaratık görselleri: portraits/yaratiklar/yaratik_<ad>.png (ör. yaratik_kurt.png)
 * konup scripts/portrelerHazirla.py çalıştırılınca oyuna girer.
 */

/** Konuşma bu kadar oyun dakikası sonra kendiliğinden sahneden düşer */
const SPEAKER_TTL_MIN = 4 * 60;

const CREATURE_INFO: Record<string, string> = {
  kurt: 'Sürü hâlinde avlanır; yalnız ve yaralı olanı seçer.',
  ayı: 'Tek başına dolaşır; yavrusu ya da yiyeceği varsa çok tehlikelidir.',
  vaşak: 'Sessiz ve çevik bir avcı; insandan kaçar ama sıkışınca saldırır.',
  'yaban domuzu': 'Sürüyle gezer; azılı erkekleri dişleriyle saldırır.',
  goblin: 'Kamplarda yaşayan küçük, kurnaz yağmacılar.',
  hobgoblin: 'Goblin sürülerini demir yumrukla yöneten iri, zırhlı savaşçı.',
  devriye: 'Silahlı bir yerleşim devriyesi.',
  'elf korucu': 'Yeşilkoru sınırlarını kollayan keskin nişancı elf devriyesi.',
  avcı: 'Çamlıyuva av sahasını koruyan hayvan soylu avcı devriyesi.',
  muhafız: 'Altınova yollarını ve kapılarını tutan silahlı şehir muhafızları.',
  bekçi: 'Başakbükü sınırlarını bekleyen köy bekçileri.',
  korucu: 'Söğütçay kıyı ve orman hattını gözleyen sınır korucuları.',
};

function fold(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

interface CreatureGroup {
  key: string;
  name: string;
  total: number;
  standing: number;
}

function creatureGroups(enc: Encounter): CreatureGroup[] {
  const pp = enc.kind === 'patrol' ? patrolProfile(enc.label) : null;
  if (!enc.foes.length) {
    const name = enc.kind === 'patrol' ? 'devriye' : enc.kind === 'goblin' ? 'goblin' : 'yaratık';
    // Devriyenin görseli halkına göre: elf korucusu için insan şövalye gösterilmez
    const key = pp?.portraitKey ?? name;
    return [{ key, name, total: 1, standing: 1 }];
  }
  const out = new Map<string, CreatureGroup>();
  for (const f of enc.foes) {
    const base = f.name.replace(/\s+\d+$/, '').trim() || f.name;
    const key = pp?.portraitKey ?? base;
    const g = out.get(key) ?? { key, name: base, total: 0, standing: 0 };
    g.total++;
    if (f.state === 'ayakta') g.standing++;
    out.set(key, g);
  }
  return [...out.values()];
}

/** Kart görsellerinin en/boy oranı */
const IMG_RATIO = 64 / 94;
const SPEAKER_IMG_W = 120;
/** Karşılaşma görselinin genişliği: ne kadar az grup varsa o kadar büyük */
const CREATURE_IMG_W: Record<number, number> = { 1: 180, 2: 150, 3: 120 };

/**
 * Görsel boyutu. Harita alanı darsa ya da kısaysa küçülür: `cols` yan yana görsel sayısı,
 * `rows` üst üste duran kart sayısıdır. Yazılar ve boşluklar için kart başına 130px ayrılır.
 */
function imageSize(width: number, cols: number, rows: number): CSSProperties {
  const byHeight = `calc(((100vh - var(--ov-b, 0px) - 24px) / ${rows} - 130px) * ${IMG_RATIO.toFixed(4)})`;
  const byWidth = `calc((100vw - var(--side-w, 0px) - 60px) / ${cols})`;
  return { width: `max(64px, min(${width}px, ${byHeight}, ${byWidth}))`, aspectRatio: '64 / 94' };
}

function cap(s: string): string {
  return s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);
}

function CreatureCard({ g, enc, size }: { g: CreatureGroup; enc: Encounter; size: CSSProperties }) {
  usePortraitVersion();
  const [open, setOpen] = useState(false);
  const id = `yaratik_${fold(g.key)}`;
  const url = portraitUrl(id, 'buyuk');
  const displayUrl = url ?? creatureFallbackUrl(id);
  const person: PortraitPerson = {
    id,
    name: cap(g.name),
    subtitle: enc.hostile ? 'Düşman' : 'Karşılaşma',
    info: CREATURE_INFO[g.name] ?? enc.label,
    inactive: g.standing === 0,
    statusText: g.standing === 0 ? (enc.foes.some((f) => f.state === 'kaçtı') ? 'Kaçtı / yere serildi' : 'Yere serildi') : undefined,
  };
  return (
    <div className="shrink-0" style={{ width: size.width }}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`${person.name}${g.total > 1 ? ` ×${g.total}` : ''} — büyüt${url ? '' : ' / görsel yükle'}`}
        className={`relative block overflow-hidden rounded focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-200/60 ${
          enc.hostile ? 'ring-1 ring-rose-500/50' : 'ring-1 ring-sky-400/40'
        }`}
      >
        <img
          src={displayUrl}
          alt=""
          style={size}
          className={`block object-cover object-top ${g.standing === 0 ? 'grayscale opacity-50' : ''}`}
        />
        {g.total > 1 && (
          <span className="absolute right-0.5 top-0.5 rounded bg-black/75 px-1 text-[12px] font-semibold text-slate-100">×{g.total}</span>
        )}
      </button>
      <div className="mt-0.5 truncate text-center text-[13px] text-slate-200">{cap(g.name)}</div>
      {enc.foes.length > 0 && g.standing < g.total && (
        <div className="truncate text-center text-[12px] text-rose-300">{g.standing} ayakta</div>
      )}
      {open && <PortraitModal person={person} onClose={() => setOpen(false)} />}
    </div>
  );
}

function SpeakerCard({ now, size }: { now: number; size: CSSProperties }) {
  usePortraitVersion();
  const kn = useKnowledge();
  const [open, setOpen] = useState(false);
  const s = getSceneSpeaker();
  if (!s || now - s.at > SPEAKER_TTL_MIN) return null;
  const known = kn.knows(s.knowId) || kn.knows(s.portraitId);
  const url = known ? portraitUrl(s.portraitId, 'buyuk') : undefined;
  const person: PortraitPerson = { id: s.portraitId, name: s.name, subtitle: s.subtitle, race: s.race, info: s.info };
  return (
    <div className="flex min-w-0 flex-1 items-end gap-2">
      <button
        type="button"
        onClick={() => known && setOpen(true)}
        title={known ? `${s.name} — büyüt` : UNKNOWN_PERSON}
        className="shrink-0 overflow-hidden rounded ring-1 ring-amber-200/40 hover:ring-amber-200/80 focus:outline-none"
      >
        {url ? (
          <img src={url} alt="" style={size} className="block object-cover object-top" />
        ) : known ? (
          <img src={silhouetteUrl(s.race)} alt="" style={size} className="block object-cover object-top opacity-90" />
        ) : (
          <img src={silhouetteUrl(s.race)} alt="" style={size} className="block object-cover opacity-50" />
        )}
      </button>
      <div className="min-w-0 flex-1 pb-0.5">
        <div className="text-[12px] uppercase tracking-wider text-amber-300/70">Konuşuyorsun</div>
        <div className="truncate text-[13px] font-semibold text-amber-50">{known ? s.name : UNKNOWN_PERSON}</div>
        {s.subtitle && <div className="truncate text-[12px] text-slate-400">{s.subtitle}</div>}
        {known && s.info && <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-slate-400">{s.info}</div>}
      </div>
      <button
        type="button"
        onClick={() => setSceneSpeaker(null)}
        title="Sahneden kaldır"
        className="mb-auto shrink-0 rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-slate-200"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      {open && <PortraitModal person={person} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function ScenePortraits({ now, op = 0.9 }: { now: number; op?: number }) {
  useSceneVersion();
  // Karşılaşma motorda tutulur; anlatıcı oturumu her değiştiğinde yeniden okunur
  useNarratorSession();
  const encounter = getEncounter();
  const s = getSceneSpeaker();
  const speaking = !!s && now - s.at <= SPEAKER_TTL_MIN;
  const groups = encounter ? creatureGroups(encounter) : [];
  if (!speaking && !groups.length) return null;

  const cardBackground = `rgba(18, 22, 27, ${op})`;
  const cardBorder = op < 0.4 ? 'rgba(0, 0, 0, 0)' : 'rgba(255, 255, 255, 0.1)';
  const cardTextShadow = op < 0.4 ? '0 1px 3px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.9)' : undefined;

  const rows = speaking && groups.length ? 2 : 1;
  const shown = groups.slice(0, 3);
  const creatureSize = imageSize(CREATURE_IMG_W[shown.length] ?? 120, shown.length, rows);

  const cards: ReactNode[] = [];
  if (speaking) {
    cards.push(
      <div
        key="speaker"
        className="w-full shrink-0 rounded-lg border p-1.5"
        style={{ backgroundColor: cardBackground, borderColor: cardBorder, ...(cardTextShadow ? { textShadow: cardTextShadow } : {}) }}
      >
        <SpeakerCard now={now} size={imageSize(SPEAKER_IMG_W, 2, rows)} />
      </div>
    );
  }
  if (groups.length > 0) {
    cards.push(
      <div
        key="encounter"
        className="shrink-0 rounded-lg border p-1.5"
        style={{ backgroundColor: cardBackground, borderColor: cardBorder, ...(cardTextShadow ? { textShadow: cardTextShadow } : {}) }}
      >
        {!speaking && encounter && (
          <div className="mb-1.5 w-0 min-w-full">
            <div className={`text-[12px] uppercase tracking-wider ${encounter.hostile ? 'text-rose-300/80' : 'text-sky-300/80'}`}>
              {encounter.hostile ? (encounter.fighting ? `Dövüş · ${encounter.round}. tur` : 'Tehlike') : 'Karşılaşma'}
            </div>
            <div className="line-clamp-3 text-[12px] leading-snug text-slate-300">{cap(encounter.label)}</div>
          </div>
        )}
        <div className={`flex items-start gap-1.5 ${speaking ? 'border-l border-white/10 pl-2' : ''}`}>
          {shown.map((g) => (
            <CreatureCard key={g.key} g={g} enc={encounter!} size={creatureSize} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: 'absolute', right: 'calc(var(--ov-r, 0px) + 12px)', bottom: 'calc(var(--ov-b, 0px) + 12px)', width: 420, maxWidth: 'calc(100% - var(--ov-r, 0px) - 24px)', zIndex: 30, display: 'flex', flexDirection: 'column-reverse', alignItems: 'flex-end', gap: 8 }}>
      {cards}
    </div>
  );
}
