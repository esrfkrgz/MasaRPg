import { useState } from 'react';
import { Lock, Plus, X } from 'lucide-react';
import { FIXED_LIMITS, KINDS, MAX_TOPICS, readTopic, setLimits, useLimits, type NarrationLevel } from './narrator/limits';

const LEVELS: [NarrationLevel, string, string][] = [
  ['acik', 'Açık', 'Baş başa sahneler ayrıntısıyla anlatılır.'],
  ['yumusak', 'Yumuşak', 'Sahne sürer ama ayrıntıya girilmez.'],
  ['karar', 'Kararsın', 'Yakınlaşma kabul edilince sahne kararır, sabaha geçilir.'],
];

const field = 'min-w-0 flex-1 rounded-md border border-white/15 bg-black/30 px-2 py-1 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-300/60';
const iconBtn = 'shrink-0 rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-slate-100 cursor-pointer';

/** Ayarlar'daki sınırlar alanı. people: oyuncunun tanıdığı kişiler */
export function LimitsPanel({ people }: { people: { id: string; name: string }[] }) {
  const l = useLimits();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const add = () => {
    const parts = draft.split(',').map((x) => x.trim()).filter(Boolean);
    const read = parts.map(readTopic);
    const bad = read.find((r) => 'error' in r);
    if (!parts.length) return;
    if (bad && 'error' in bad) return setError(bad.error);
    if (l.topics.length + parts.length > MAX_TOPICS) return setError(`En çok ${MAX_TOPICS} konu yazılabilir.`);
    setLimits({ topics: [...l.topics, ...read.flatMap((r) => ('topic' in r ? [r.topic] : []))] });
    setDraft('');
    setError('');
  };
  /** Düzenlenen konu; boş bırakılırsa silinir, geçersizse eskisi kalır */
  const edit = (i: number, el: HTMLInputElement) => {
    const text = el.value.trim();
    if (text === l.topics[i]) return;
    const r = text ? readTopic(text) : null;
    if (r && 'error' in r) {
      el.value = l.topics[i];
      return setError(r.error);
    }
    setError('');
    setLimits({ topics: l.topics.flatMap((t, j) => (j !== i ? [t] : r && 'topic' in r ? [r.topic] : [])) });
  };
  const free = people.filter((p) => !l.people.some((x) => x.id === p.id));

  return (
    <div className="space-y-3 rounded-lg border border-rose-300/20 bg-rose-950/20 p-2.5 text-[12px]">
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 font-medium text-rose-200">
          <Lock className="h-3.5 w-3.5" /> Sabit sınırlar
        </div>
        <p className="mb-1.5 leading-snug text-slate-400">Her zaman geçerlidir, değiştirilemez.</p>
        <ul className="space-y-1.5">
          {FIXED_LIMITS.map((f) => (
            <li key={f.title} className="leading-snug">
              <span className="text-slate-100">{f.title}.</span> <span className="text-slate-400">{f.text}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2.5 border-t border-white/10 pt-2.5">
        <div className="font-medium text-rose-200">Senin sınırların</div>

        <div>
          <div className="mb-1 text-slate-200">Anlatım düzeyi</div>
          <div className="flex gap-1">
            {LEVELS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={l.level === id}
                onClick={() => setLimits({ level: id })}
                className={`flex-1 rounded-md border px-2 py-1 cursor-pointer ${l.level === id ? 'border-rose-300/60 bg-rose-400/20 text-rose-100' : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-1 leading-snug text-slate-400">{LEVELS.find(([id]) => id === l.level)![2]}</p>
        </div>

        <div>
          <div className="mb-1 text-slate-200">İstemediğin konular</div>
          <div className="space-y-1">
            {l.topics.map((t, i) => (
              <div key={`${i}-${t}`} className="flex items-center gap-1">
                <input
                  defaultValue={t}
                  maxLength={40}
                  aria-label={`Konu: ${t}`}
                  onBlur={(e) => edit(i, e.currentTarget)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className={field}
                />
                <button type="button" title="Sil" aria-label={`${t} konusunu sil`} onClick={() => setLimits({ topics: l.topics.filter((_, j) => j !== i) })} className={iconBtn}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-1">
              <input
                value={draft}
                placeholder="Yeni konu ekle"
                aria-label="Yeni konu"
                onChange={(e) => {
                  setDraft(e.target.value);
                  setError('');
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') add();
                }}
                className={field}
              />
              <button type="button" title="Ekle" aria-label="Konuyu ekle" onClick={add} className={iconBtn}>
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <p className={`mt-1 leading-snug ${error ? 'text-amber-300' : 'text-slate-400'}`}>{error || 'Bir iki kelimeyle yaz. Romantik ve cinsel sahnelerde geçmez.'}</p>
        </div>

        <div>
          <div className="mb-1 text-slate-200">Romantizm olmayacak kişiler</div>
          <div className="flex flex-wrap gap-1">
            {l.people.map((p) => (
              <span key={p.id} className="flex items-center gap-0.5 rounded-md bg-white/10 pl-2 text-slate-100">
                {p.name}
                <button type="button" title="Çıkar" aria-label={`${p.name} kişisini çıkar`} onClick={() => setLimits({ people: l.people.filter((x) => x.id !== p.id) })} className={iconBtn}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          {free.length > 0 ? (
            <select
              value=""
              aria-label="Kişi ekle"
              onChange={(e) => {
                const p = free.find((x) => x.id === e.target.value);
                if (p) setLimits({ people: [...l.people, p] });
              }}
              className="mt-1 w-full rounded-md border border-white/15 bg-[#12161b] px-2 py-1 text-slate-300 cursor-pointer"
            >
              <option value="">Kişi ekle…</option>
              {free.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          ) : (
            <p className="mt-1 leading-snug text-slate-400">Yeni kişilerle tanıştıkça buradan seçebilirsin.</p>
          )}
        </div>

        <div>
          <div className="mb-1 text-slate-200">Romantizmde karşına çıkabilecekler</div>
          <div className="space-y-1">
            {KINDS.map(([id, label]) => (
              <label key={id} className="flex cursor-pointer items-center gap-2.5 text-slate-200">
                <input type="checkbox" checked={l.kinds[id]} onChange={(e) => setLimits({ kinds: { ...l.kinds, [id]: e.target.checked } })} className="accent-rose-400" />
                {label}
              </label>
            ))}
          </div>
          <p className="mt-1 leading-snug text-slate-400">Kapattıkların dünyada yaşamayı sürdürür; yalnızca flört, teklif ve sahne olmaz. Süren ilişkin bozulmaz, yeniden açınca kaldığı yerden devam eder.</p>
        </div>

        <label className="block">
          <span className="flex justify-between text-slate-200">
            <span>Yakınlaşma için gereken güven</span>
            <span className="font-mono tabular-nums">{l.trust || 'yok'}</span>
          </span>
          <input type="range" min={0} max={90} step={10} value={l.trust} onChange={(e) => setLimits({ trust: Number(e.target.value) })} className="mt-1 w-full accent-rose-400 cursor-pointer" />
        </label>

        <label className="flex cursor-pointer items-center gap-2.5 text-slate-200">
          <input type="checkbox" checked={l.offers} onChange={(e) => setLimits({ offers: e.target.checked })} className="accent-rose-400" />
          Ahlaksız teklifler gelsin
        </label>
      </div>
    </div>
  );
}
