import { START_YEAR_YS } from '../lore';
import { useEffect, useMemo, useState } from 'react';
import { getGameCalendar } from '../gameTime';
import { ABILITY_IDS, ABILITY_LABEL, abilityMod, createStartingCharacter, formatMod, type AbilityId, type PlayerCharacter } from './character';
import { BACKGROUNDS, setupProgress, type BackgroundId } from './skills';
import { getBootSave, listSaves, needsCharacterCreation, rebootWith, type SaveInfo } from './save';

/**
 * Açılış ekranı: kayıt yüklendiyse "Devam et", yoksa karakter oluşturma.
 *
 * Karakter oluşturma: ad, görünüş, eski dünyadaki uğraş ve puan dağıtımı (8–15 arası,
 * D&D tarzı maliyet tablosu). Irk ve başlangıç (ormanda hiçbir şey bilmeden uyanmak) sabittir.
 */

const COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
const BUDGET = 36;

const ABILITY_HINT: Record<AbilityId, string> = {
  guc: 'kaldırmak, itmek, dövüşte vuruş',
  ceviklik: 'kaçmak, saklanmak, savunma, el çabukluğu',
  dayaniklilik: 'can, yorgunluğa ve açlığa direnç',
  zeka: 'bilgi, plan, bulmaca',
  sezgi: 'fark etmek, iz ve yiyecek bulmak',
  karizma: 'ikna, pazarlık, ilk izlenim',
};

const NAME_IDEAS = ['Kaelen Ashford', 'Dorian Vale', 'Marek Holt', 'Ilya Brennan', 'Soren Kade', 'Lucan Merrow', 'Elias Thorne'];

interface Props {
  onStart: (c: PlayerCharacter) => void;
  onContinue: () => void;
}

export function StartScreen({ onStart, onContinue }: Props) {
  const loaded = !needsCharacterCreation();
  const bootSave = getBootSave();
  const [mode, setMode] = useState<'menu' | 'create'>(loaded ? 'menu' : 'create');
  const [saves, setSaves] = useState<SaveInfo[]>([]);
  useEffect(() => {
    void listSaves().then(setSaves);
  }, []);

  const base = useMemo(() => createStartingCharacter(), []);
  const [name, setName] = useState(base.name);
  const [appearance, setAppearance] = useState(base.appearance);
  const [gender, setGender] = useState<'erkek' | 'kadın'>('erkek');
  const [pastLife, setPastLife] = useState('');
  const [bg, setBg] = useState<BackgroundId | ''>('');
  const [ab, setAb] = useState<Record<AbilityId, number>>({ ...base.abilities });
  const spent = ABILITY_IDS.reduce((s, id) => s + COST[ab[id]], 0);
  const left = BUDGET - spent;

  const bump = (id: AbilityId, d: number) => {
    const v = ab[id] + d;
    if (v < 8 || v > 15) return;
    if (COST[v] - COST[ab[id]] > left) return;
    setAb({ ...ab, [id]: v });
  };

  const start = () => {
    const c = createStartingCharacter();
    c.name = name.trim() || base.name;
    c.appearance = appearance.trim() || base.appearance;
    c.gender = gender;
    c.abilities = { ...ab };
    c.maxHp = 10 + abilityMod(ab.dayaniklilik);
    c.hp = c.maxHp;
    if (pastLife.trim()) c.background.push(`Eski dünyanda ${pastLife.trim()} olarak yaşıyordun; bu bilgi ve beceriler aklında.`);
    setupProgress(c, bg || null);
    onStart(c);
  };

  const fmtSave = (s: SaveInfo) => {
    const cal = getGameCalendar(s.minutes);
    return `${s.name} · ${START_YEAR_YS + cal.year} Y.S. ${cal.day}. Gün ${cal.formattedTime} · ${new Date(s.savedAt).toLocaleString('tr-TR', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-xl border border-white/15 bg-slate-950/95 p-5 text-slate-200 shadow-2xl">
        <h1 className="text-lg font-semibold text-amber-100">MasaRPg</h1>

        {mode === 'menu' && (
          <div className="mt-4 space-y-2">
            <button
              type="button"
              onClick={onContinue}
              className="w-full rounded-md border border-amber-400/50 bg-amber-400/20 px-3 py-2 text-left text-amber-50 hover:bg-amber-400/30 cursor-pointer"
            >
              Devam et
              {bootSave && (
                <span className="block text-[11px] text-amber-200/70">
                  {fmtSave({ id: '', slot: 'oto', savedAt: bootSave.savedAt, minutes: bootSave.minutes, name: bootSave.character.name })}
                </span>
              )}
            </button>
            {([
              ['oto', 'Otomatik kayıtlar', 'kayitlar/otomatik'],
              ['el', 'Manuel kayıtlar', 'kayitlar/manuel'],
            ] as const).map(([slot, title, dir]) => {
              const list = saves.filter((s) => s.slot === slot);
              if (!list.length) return null;
              return (
                <div key={slot} className="pt-1">
                  <div className="flex items-baseline justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-300">{title}</span>
                    {!list[0].id.startsWith('idb:') && <span className="font-mono text-slate-500">{dir}</span>}
                  </div>
                  <div className="mt-1 max-h-40 space-y-1 overflow-y-auto pr-1">
                    {list.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => rebootWith(s.id)}
                        title="Bu kaydı yükle"
                        className="w-full rounded-md border border-white/10 px-3 py-1.5 text-left text-[11.5px] hover:bg-white/10 cursor-pointer"
                      >
                        {fmtSave(s)}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => rebootWith('yeni')}
              className="w-full rounded-md border border-white/15 px-3 py-2 text-left hover:bg-white/10 cursor-pointer"
            >
              Yeni oyun
              <span className="block text-[11px] text-slate-400">Yeni bir karakter ve yeni bir dünya. Eski kayıtlar klasörde kalır.</span>
            </button>
          </div>
        )}

        {mode === 'create' && (
          <div className="mt-3 space-y-3 text-[12px]">
            <p className="text-[11.5px] leading-snug text-slate-400">
              Bu dünyadan değilsin. Bir ormanda, nasıl geldiğini bilmeden uyanacaksın; üzerinde yalnızca bir pantolon ve
              gömlek olacak.
            </p>
            <label className="block">
              <span className="text-slate-400">Adın</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded border border-white/15 bg-black/30 px-2 py-1.5 text-slate-100"
              />
              <span className="mt-1 flex flex-wrap gap-1">
                {NAME_IDEAS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setName(n)}
                    className="rounded border border-white/10 px-1.5 py-0.5 text-[10.5px] text-slate-400 hover:bg-white/10 cursor-pointer"
                  >
                    {n}
                  </button>
                ))}
              </span>
            </label>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Cinsiyetin</span>
              {(['erkek', 'kadın'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGender(g)}
                  className={`rounded border px-2 py-0.5 capitalize cursor-pointer ${
                    gender === g ? 'border-amber-300/60 bg-amber-400/15 text-amber-100' : 'border-white/15 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {g}
                </button>
              ))}
              <span className="text-[10px] text-slate-500">(yoldaşların romantik ilgisini etkiler)</span>
            </div>
            <label className="block">
              <span className="text-slate-400">Görünüşün</span>
              <textarea
                value={appearance}
                onChange={(e) => setAppearance(e.target.value)}
                rows={2}
                className="mt-1 w-full resize-none rounded border border-white/15 bg-black/30 px-2 py-1.5 text-slate-100"
              />
            </label>
            <label className="block">
              <span className="text-slate-400">Geçmişin (başlangıç becerileri)</span>
              <select
                value={bg}
                onChange={(e) => setBg(e.target.value as BackgroundId | '')}
                className="mt-1 w-full rounded border border-white/15 bg-black/30 px-2 py-1.5 text-slate-100"
              >
                <option value="">Hiçbiri: sıradan biri</option>
                {BACKGROUNDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label} · {b.desc}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-slate-400">Eski dünyandaki uğraşın, ayrıntı (isteğe bağlı)</span>
              <input
                value={pastLife}
                onChange={(e) => setPastLife(e.target.value)}
                placeholder="ör. aşçı, mühendis, öğrenci, asker"
                className="mt-1 w-full rounded border border-white/15 bg-black/30 px-2 py-1.5 text-slate-100 placeholder:text-slate-600"
              />
            </label>

            <div>
              <div className="flex items-baseline justify-between">
                <span className="text-slate-400">Yetenekler</span>
                <span className={left === 0 ? 'text-slate-500' : 'text-amber-200'}>Kalan puan: {left}</span>
              </div>
              <div className="mt-1 space-y-1">
                {ABILITY_IDS.map((id) => (
                  <div key={id} className="flex items-center gap-2">
                    <span className="w-24 text-slate-200">{ABILITY_LABEL[id]}</span>
                    <button
                      type="button"
                      onClick={() => bump(id, -1)}
                      className="h-6 w-6 rounded border border-white/15 hover:bg-white/10 cursor-pointer"
                    >
                      −
                    </button>
                    <span className="w-6 text-center text-slate-100">{ab[id]}</span>
                    <button
                      type="button"
                      onClick={() => bump(id, 1)}
                      className="h-6 w-6 rounded border border-white/15 hover:bg-white/10 cursor-pointer"
                    >
                      +
                    </button>
                    <span className="w-7 text-amber-200/80">{formatMod(abilityMod(ab[id]))}</span>
                    <span className="flex-1 truncate text-[10.5px] text-slate-500">{ABILITY_HINT[id]}</span>
                  </div>
                ))}
              </div>
              <div className="mt-1 text-[10.5px] text-slate-500">
                Can: {10 + abilityMod(ab.dayaniklilik)} · Puanlar 8 ile 15 arasında; yüksek puanlar daha pahalı.
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              {loaded && (
                <button
                  type="button"
                  onClick={() => setMode('menu')}
                  className="rounded-md border border-white/15 px-3 py-1.5 hover:bg-white/10 cursor-pointer"
                >
                  Geri
                </button>
              )}
              <button
                type="button"
                onClick={start}
                className="flex-1 rounded-md border border-amber-400/50 bg-amber-400/20 px-3 py-1.5 text-amber-50 hover:bg-amber-400/30 cursor-pointer"
              >
                Ormanda uyan
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
