import { formatMoney } from './items';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Dices, Loader2, Send, Settings2, X } from 'lucide-react';
import { ABILITY_IDS, ABILITY_LABEL, abilityMod, formatMod, type PlayerCharacter } from './character';
import { getEncounter, inferCombatAction, inferTradeAction, inferWalkAction, type InstantResult, type NarratorAction } from './actions';
import type { Encounter } from './combat';
import type { Deed } from './companions';
import { NEED_IDS, NEED_LABEL, needWord } from './needs';
import { describeRequest, resolveRoll, resultForNarrator } from './dice';
import { SKILLS } from './skills';
import { SUMMARIZE_AT, SUMMARIZE_CHUNK, runNarratorTurn, summarizeHistory, withNarration } from './narrator';
import { auditNarration, peoplePresent, speaksTo, avoidNote, retryNote, splitSentences, stripSentences, trimStartNarration, unclearDirection } from './narrationGuard';
import { DEFAULT_GEMINI_MODEL, fetchGeminiStatus, type GeminiModelInfo } from './gemini';
import {
  CREATIVITY_META,

  KNOWN_MODELS,
  modelLabel,
  listModels,
  loadModelName,
  loadNarratorSettings,
  saveModelName,
  saveNarratorSettings,
  type Creativity,
  type NarratorProvider,
  type NarratorSettings,
  THINK_META,
  type ThinkLevel,
} from './ollama';
import { narratorSession, useNarratorSession, type LogEntry } from './session';
import { soundEngine } from '../soundEngine';

interface Props {
  character: PlayerCharacter;
  /** Motorun o anki, oyuncunun görebildiği kadarlık durum özeti */
  getBrief: () => string;
  /** Anlatıcının söylediği süre kadar dünyayı ilerlet */
  onAdvance: (minutes: number) => void;
  /** Zaman şu an ilerliyor mu (yürüyüş ya da anlatılan süre) */
  timeRunning: boolean;
  /** Anlatıcının istediği eylemi motora ver */
  /** dryRun: yalnızca motorun karışıp karışmayacağını sor */
  onAction: (a: NarratorAction, dryRun?: boolean) => ActionOutcome;
  /** O anki karşılaşma (yalnızca App'in yeniden çizimi için; değer motordan okunur) */
  encounter?: Encounter | null;
  /** Yeniden çizim için (oyun dakikası) */
  now: number;
  /** Elle kaydet; sonucu (ör. "Kaydedildi") döndürür */
  onSaveGame?: () => Promise<string>;
  /** Ana menüye dön (kayıt yükle, yeni oyun) */
  onMainMenu?: () => void;
  /** Anlatıcının bildirdiği oyuncu davranışı (yoldaşlar tepki verir) */
  onDeeds?: (deeds: Deed[]) => void;
  /** Anlatıcının çıkardığı kişisel anılar */
  onMemories?: (ms: { kisi: string; ozet: string; onem: number }[]) => void;
  /** Oyuncunun sözlerinin bir varlıkta bıraktığı izlenim */
  onImpressions?: (ms: { kisi: string; etki: number }[]) => void;
  /** Anlatı altta: yazı solda, durum/seçenekler/giriş sağ sütunda */
  wide?: boolean;
  className?: string;
}

export type ActionOutcome =
  | { kind: 'started' }
  | { kind: 'instant'; result: InstantResult }
  | { kind: 'error'; text: string }
  /** Motorun yapacağı bir şey yok; anlatıcının kendi anlatısı ve süresi geçerli */
  | { kind: 'none' };

function fmtMinutes(m: number): string {
  if (m < 60) return `${m} dakika`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} saat ${r} dakika` : `${h} saat`;
}

function Entry({ e }: { e: LogEntry }) {
  const [open, setOpen] = useState(false);
  if (e.kind === 'player') {
    return (
      <div className="ml-8 rounded-lg bg-amber-400/10 border border-amber-400/25 px-2.5 py-1.5 text-amber-50 whitespace-pre-wrap text-[calc(12px*var(--anl-fs,1))]">
        {e.text}
      </div>
    );
  }
  if (e.kind === 'narrator') {
    return (
      <div className="mr-4 text-slate-100 leading-relaxed">
        <div className="whitespace-pre-wrap font-serif text-[calc(15px*var(--anl-fs,1))] leading-[1.65]">{e.text}</div>
        {e.thinking && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="mt-1 flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-300 cursor-pointer"
          >
            {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            Anlatıcının düşüncesi{e.meta ? ` · ${e.meta}` : ''}
          </button>
        )}
        {open && e.thinking && (
          <div className="mt-1 max-h-48 overflow-auto rounded bg-black/30 p-2 text-[10px] text-slate-400 whitespace-pre-wrap">{e.thinking}</div>
        )}
      </div>
    );
  }
  if (e.kind === 'dice') {
    return (
      <div
        className={`flex items-center gap-2 rounded-md border px-2 py-1 text-[11px] ${
          e.success ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-100' : 'border-rose-400/35 bg-rose-400/10 text-rose-100'
        }`}
      >
        <Dices className="w-3.5 h-3.5 shrink-0" />
        <span>{e.text}</span>
      </div>
    );
  }
  if (e.kind === 'error') {
    return <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-200">{e.text}</div>;
  }
  // time & engine
  return <div className="text-center text-[10.5px] text-slate-500 italic">{e.text}</div>;
}

function NeedBar({ label, value, word, health }: { label: string; value: number; word: string; health?: boolean }) {
  // İhtiyaçta dolu çubuk kötü; canda dolu çubuk iyi
  const bad = health ? 100 - value : value;
  const tone = bad >= 85 ? 'bg-rose-500' : bad >= 55 ? 'bg-amber-400' : 'bg-emerald-400/70';
  return (
    <div className="flex-1 min-w-0" title={`${label}: ${word} (${Math.round(value)}/100)`}>
      <div className="text-[9.5px] text-slate-400 truncate">{label}</div>
      <div className="h-1 rounded bg-white/10 overflow-hidden">
        <div className={`h-full ${tone}`} style={{ width: `${Math.max(3, value)}%` }} />
      </div>
    </div>
  );
}

export function NarratorPanel({ character, getBrief, onAdvance, onAction, timeRunning, onSaveGame, onMainMenu, onDeeds, onMemories, onImpressions, now, wide = false, className = '' }: Props) {
  const [saveMsg, setSaveMsg] = useState('');
  useNarratorSession();
  const encounter = getEncounter();
  const s = narratorSession.get();
  const [input, setInput] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [model, setModel] = useState(loadModelName);
  const [models, setModels] = useState<string[] | null>(null);
  const [geminiModels, setGeminiModels] = useState<GeminiModelInfo[]>([
    { id: DEFAULT_GEMINI_MODEL, label: 'Gemini 4 Hydrogen (Önerilen)' },
    { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Hızlı)' },
  ]);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [nset, setNset] = useState<NarratorSettings>(loadNarratorSettings);
  const updateNset = (patch: Partial<NarratorSettings>) => {
    const next = { ...nset, ...patch };
    setNset(next);
    saveNarratorSettings(next);
  };
  const [conn, setConn] = useState<'checking' | 'ok' | 'missing' | 'down'>('checking');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let alive = true;
    const ac = new AbortController();
    setConn('checking');

    fetchGeminiStatus(ac.signal)
      .then((status) => {
        if (!alive) return;
        setGeminiConfigured(status.configured);
        if (status.models?.length) setGeminiModels(status.models);
        if (nset.provider === 'gemini') {
          setConn(status.configured ? 'ok' : 'missing');
        }
      })
      .catch(() => {
        if (!alive) return;
        setGeminiConfigured(false);
        if (nset.provider === 'gemini') setConn('down');
      });

    if (nset.provider === 'ollama') {
      listModels()
        .then((m) => {
          if (!alive) return;
          setModels(m);
          setConn(m.includes(model) ? 'ok' : 'missing');
        })
        .catch(() => alive && setConn('down'));
    }

    return () => {
      alive = false;
      ac.abort();
    };
  }, [model, nset.provider, nset.geminiModel]);

  // Oyun açılınca anlatıcı hikâyeyi kendisi başlatır
  const startStory = () => {
    narratorSession.markStarted();
    void callNarrator('HİKÂYEYİ BAŞLAT');
  };
  useEffect(() => {
    if (conn === 'ok' && !narratorSession.get().started && narratorSession.get().log.length === 0) startStory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conn]);

  // Motor bir şey olduğunu bildirdiyse (yürüyüş bitti, uyandın, arama sonucu) anlatıcı kendiliğinden konuşur
  useEffect(() => {
    if (!s.autoPending || s.busy || timeRunning || s.pendingDice) return;
    if (narratorSession.takeAuto()) void callNarrator('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.version, timeRunning]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [s.version, collapsed]);

  async function callNarrator(userText: string) {
    narratorSession.setBusy(true);
    const notes = narratorSession.takeNotes();
    const input = `${notes.length ? `MOTOR NOTLARI (bu arada olanlar):\n${notes.map((n) => `- ${n}`).join('\n')}\n\n` : ''}${
      userText || 'Oyuncu bir şey yazmadı. Motor notlarındaki olanları anlat ve oyuncuya ne yapacağını sor.'
    }`;
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      // Son anlatımlar: tekrarı önlemek (modele not) ve denetlemek için
      const recent = narratorSession
        .get()
        .log.filter((l) => l.kind === 'narrator')
        .slice(-8)
        .map((l) => l.text);
      const avoid = avoidNote(recent);
      // Dünya durumu bir kez hazırlanır (sahnedekilerin kararları bu sırada verilir); yeniden istekte de aynısı gider
      const brief = getBrief();
      const addressed = userText.startsWith('EYLEM:') && peoplePresent(brief) && speaksTo(userText);
      const ask = (extra: string[], stream = true) =>
        runNarratorTurn(
          model,
          nset,
          narratorSession.get().history,
          brief,
          input,
          ac.signal,
          narratorSession.get().summary,
          stream ? (t) => narratorSession.setStreaming(t) : undefined,
          extra
        );
      let turn = await ask(avoid ? [avoid] : []);
      narratorSession.setStreaming('');
      // Eylemi yalnızca oyuncu seçer: açılışta ya da kendiliğinden anlatımda modelin önerdiği eylem işletilmez
      // (yoksa sonuç yeniden anlatım ister, model yine eylem verir ve anlatıcı hiç durmaz)
      const playerTurn = !!userText && userText !== 'HİKÂYEYİ BAŞLAT';
      const noAuto = <T extends { action: unknown }>(t: T): T => (playerTurn ? t : { ...t, action: null });
      turn = noAuto(turn);
      // Anlatı denetçisi: tekrar, iç işleyiş sızıntısı, sonuçsuz eylem. Sorun varsa bir kez yeniden iste.
      const guardCtx = (t: typeof turn) => ({
        playerActed: userText.startsWith('EYLEM:'),
        hasDice: !!t.dice,
        hasAction: !!t.action,
        engineText: userText,
        addressed: addressed && !t.dice,
        spoke: (t.lines?.length ?? 0) > 0,
      });
      let issues = auditNarration(turn.narration, recent, guardCtx(turn));
      let fixNote = '';
      // Tekrar, iç işleyiş ve uydurma gelişme yerinde düzeltilir (o cümleler ayıklanır); yeniden yazdırmak
      // yalnızca anlatı eksikse gerekir: cevapsız kalan konuşma, sonucu anlatılmayan eylem ya da ayıklayınca
      // geriye neredeyse hiçbir şey kalmaması.
      const strippable = (k: string) => k === 'meta' || k === 'uydurma' || k === 'tekrar';
      const dropOf = (list: typeof issues) => list.filter((i) => strippable(i.kind)).flatMap((i) => i.sentences ?? []);
      const tooThin = (t: string) => splitSentences(t).length < 2 || t.length < 120;
      const needRetry = issues.some((i) => !strippable(i.kind)) || (dropOf(issues).length > 0 && !turn.action && tooThin(stripSentences(turn.narration, dropOf(issues))));
      if (issues.length) console.info(`[anlatı denetçisi] ${needRetry ? 'yeniden isteniyor' : 'yerinde düzeltiliyor'}:`, issues.map((i) => i.detail).join('; '));
      if (needRetry && !ac.signal.aborted) {
        // İlk metin ekranda kalır; yeni yanıt akışla değil, bitince tek seferde yerine geçer
        narratorSession.setStreaming(turn.narration, true);
        const second = noAuto(await ask([avoid, retryNote(issues)].filter(Boolean), false));
        narratorSession.setStreaming('');
        const issues2 = auditNarration(second.narration, recent, guardCtx(second));
        const worse = (l: typeof issues) => l.filter((i) => !strippable(i.kind)).length * 10 + l.length;
        if (worse(issues2) <= worse(issues)) {
          turn = { ...second, durationMs: turn.durationMs + second.durationMs, thinking: second.thinking };
          issues = issues2;
        }
        fixNote = ` · düzeltildi (${issues.length ? 'kısmen' : 'tam'})`;
      }
      // Hâlâ iç işleyiş sızıyorsa o cümleleri ayıkla
      const drop = dropOf(issues);
      if (drop.length) {
        turn.narration = stripSentences(turn.narration, drop);
        turn.raw = withNarration(turn.raw, turn.narration);
      }
      // Tehlike anında zarları motor atar: model zar isterse oyuncunun yazdığından dövüş eylemini çıkar
      if (getEncounter()?.hostile && !turn.action && userText.startsWith('EYLEM:')) {
        const inferred = inferCombatAction(userText);
        if (inferred) {
          turn.action = inferred;
          turn.dice = null;
        }
      }
      // Pazarda alım/satımı motor yapar: model zar isterse ya da eylemi unutursa oyuncunun yazdığından çıkar
      if (!turn.action && userText.startsWith('EYLEM:') && getBrief().includes('BURADA SATILANLAR')) {
        const inferred = inferTradeAction(userText.slice(6));
        if (inferred) {
          turn.action = inferred;
          turn.dice = null;
        }
      }
      // Yürümek isteyen oyuncu için model eylem vermeyi unuttuysa yürüyüşü motor başlatır (yoksa yalnızca zaman geçer)
      if (!turn.action && !getEncounter() && userText.startsWith('EYLEM:')) {
        const lastWalk = [...narratorSession.get().log]
          .reverse()
          .find((l) => l.kind === 'engine' && / yönüne yürümeye başladın/.test(l.text));
        const inferred = inferWalkAction(userText.slice(6), lastWalk ? lastWalk.text.split(' yönüne')[0].toLocaleLowerCase('tr') : null);
        if (inferred) {
          turn.action = inferred;
          turn.dice = null;
        }
      }
      // Motorun işleteceği bir eylem başlıyorsa yalnızca kısa bir giriş: asıl anlatım sonuç gelince
      // (yürüyüşte tek cümle: yolda olanları sonuç anlatımı verir, yoksa yürüyüş iki kez anlatılır)
      if (turn.action && onAction(turn.action, true).kind !== 'none') {
        const short = trimStartNarration(turn.narration, turn.action.tur === 'yuru' || turn.action.tur === 'yolculuk' ? 1 : 2);
        if (short !== turn.narration) {
          turn.narration = short;
          turn.raw = withNarration(turn.raw, short);
        }
      }
      narratorSession.pushHistory(input, turn.raw);
      narratorSession.addLog('narrator', turn.narration, {
        thinking: turn.thinking,
        meta: `${(turn.durationMs / 1000).toFixed(1).replace('.', ',')} sn${fixNote}`,
      });
      if (turn.deeds.length && userText.startsWith('EYLEM:')) onDeeds?.(turn.deeds);
      if (turn.memories?.length) onMemories?.(turn.memories);
      if (turn.impressions?.length || userText.startsWith('EYLEM:')) onImpressions?.(turn.impressions ?? []);
      if (turn.action && onAction(turn.action, true).kind === 'none') {
        // Motorun karışmadığı eylem (ör. dostça biriyle konuşmak): motor yalnızca kaydı tutar, anlatıcının süresi geçerli
        onAction(turn.action);
        if (turn.minutes > 0 && userText) {
          narratorSession.addLog('time', `${fmtMinutes(turn.minutes)} geçti`);
          onAdvance(turn.minutes);
        }
      } else if (turn.action) {
        // Süreyi motor işletir; anlatıcının verdiği süre yok sayılır
        const out = onAction(turn.action);
        if (out.kind === 'error') {
          narratorSession.engineNote(out.text);
          narratorSession.requestNarration();
        } else if (out.kind === 'instant') {
          const r = out.result;
          if (r.diceLog) {
            soundEngine.playSfx('dice', 0.8);
            narratorSession.addLog('dice', r.diceLog.text, { success: r.diceLog.success });
          }
          if (r.diceLogs?.length) {
            if (!r.diceLog) soundEngine.playSfx('dice', 0.75);
            for (const d of r.diceLogs) narratorSession.addLog('dice', d.text, { success: d.success });
          }
          if (r.minutes > 0) {
            narratorSession.addLog('time', `${fmtMinutes(r.minutes)} geçti`);
            onAdvance(r.minutes);
          }
          narratorSession.engineNote(r.text, false);
          narratorSession.requestNarration();
        }
      } else if (turn.minutes > 0 && userText && userText !== 'HİKÂYEYİ BAŞLAT') {
        // Motorun bildirdiği olayları anlatırken ya da açılışta zaman zaten işlemiştir
        narratorSession.addLog('time', `${fmtMinutes(turn.minutes)} geçti`);
        onAdvance(turn.minutes);
      }
      narratorSession.setDice(turn.dice);
      narratorSession.setOptions(turn.options);
    } catch (e) {
      // Gönderilemeyen notlar kaybolmasın
      for (const n of notes) narratorSession.get().pendingNotes.push(n);
      if ((e as Error).name === 'AbortError') narratorSession.addLog('error', 'Anlatıcı durduruldu.');
      else narratorSession.addLog('error', (e as Error).message);
    } finally {
      abortRef.current = null;
      narratorSession.setStreaming('');
      narratorSession.setBusy(false);
    }
    void maybeSummarize();
  }

  /** Geçmiş uzadıysa en eski turları arka planda özete katla (yanıtlar hızlı kalsın) */
  async function maybeSummarize() {
    const st = narratorSession.get();
    if (st.summarizing || st.history.length <= SUMMARIZE_AT) return;
    narratorSession.setSummarizing(true);
    try {
      const chunk = st.history.slice(0, SUMMARIZE_CHUNK);
      const summary = await summarizeHistory(model, nset, st.summary, chunk);
      if (summary) narratorSession.foldHistory(SUMMARIZE_CHUNK, summary);
    } catch (e) {
      console.warn('Geçmiş özetlenemedi', e);
    } finally {
      narratorSession.setSummarizing(false);
    }
  }

  /** Envanterdeki bölge haritasını aç (motor eylemi, anlatıcı sonra anlatır) */
  const openRegionMap = () => {
    if (s.busy || s.pendingDice || timeRunning) return;
    const out = onAction({ tur: 'kullan', esya: 'bölge haritası' });
    if (out.kind === 'error') {
      narratorSession.engineNote(out.text);
      narratorSession.requestNarration();
    } else if (out.kind === 'instant') {
      const r = out.result;
      if (r.minutes > 0) {
        narratorSession.addLog('time', `${fmtMinutes(r.minutes)} geçti`);
        onAdvance(r.minutes);
      }
      narratorSession.addLog('player', 'Bölge haritasını açıp inceliyorum.');
      narratorSession.engineNote(r.text, false);
      narratorSession.requestNarration();
    }
  };

  const send = (picked?: string) => {
    const text = (picked ?? input).trim();
    if (!text || s.busy || s.pendingDice || timeRunning) return;
    if (!picked) setInput('');
    narratorSession.setOptions([]);
    narratorSession.addLog('player', text);
    // Belirsiz yön: anlatıcı tahmin etmesin, sorsun
    if (unclearDirection(text)) {
      narratorSession.engineNote(
        `Oyuncunun yazdığı yön anlaşılmadı ("${text}"). Yürüme eylemi verme ve yön tahmin etme; hangi yönü kastettiğini kısaca sor.`,
        false
      );
    }
    void callNarrator(`EYLEM: ${text}`);
  };

  const roll = () => {
    const req = s.pendingDice;
    if (!req || s.busy) return;
    soundEngine.playSfx('dice');
    const r = resolveRoll(req, character, now);
    const ab = r.request.ability ? ` ${r.request.skill ? SKILLS[r.request.skill].label : ABILITY_LABEL[r.request.ability]} ${r.mod >= 0 ? '+' : ''}${r.mod}` : '';
    narratorSession.addLog(
      'dice',
      `${req.reason}: d20 = ${r.roll}${ab} → ${r.total} / ${req.dc} · ${r.success ? 'Başarı' : 'Başarısızlık'}${
        r.natural === 'kritik' ? ' (kritik!)' : r.natural === 'felaket' ? ' (felaket!)' : ''
      }`,
      { success: r.success }
    );
    narratorSession.setDice(null);
    void callNarrator(resultForNarrator(r));
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className={`flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#12161b]/90 px-3 py-1.5 text-xs text-amber-100 shadow-lg hover:bg-[#1a2028] cursor-pointer ${className}`}
      >
        <BookOpen className="w-3.5 h-3.5" /> Anlatıcı
        {s.pendingDice && <Dices className="w-3.5 h-3.5 text-amber-300 animate-pulse" />}
      </button>
    );
  }

  const disabled = s.busy || !!s.pendingDice || timeRunning;
  const connDot =
    conn === 'ok' ? 'bg-emerald-400' : conn === 'checking' ? 'bg-slate-400 animate-pulse' : conn === 'missing' ? 'bg-amber-400' : 'bg-rose-500';
  const activeGeminiModel = nset.geminiModel || DEFAULT_GEMINI_MODEL;
  const connTitle =
    nset.provider === 'gemini'
      ? conn === 'ok'
        ? `Bağlı: ${activeGeminiModel}`
        : conn === 'checking'
          ? 'Gemini denetleniyor…'
          : conn === 'missing'
            ? 'GEMINI_API_KEY sunucuda ayarlı değil (Ayarlar > Secrets)'
            : 'Gemini sunucusuna ulaşılamıyor'
      : conn === 'ok'
        ? `Bağlı: ${modelLabel(model)}`
        : conn === 'checking'
          ? 'Ollama denetleniyor…'
          : conn === 'missing'
            ? `Ollama açık ama "${model}" modeli yok`
            : "Ollama'ya ulaşılamıyor";

  const log = (
        <div ref={scrollRef} className="flex-1 min-h-0 min-w-0 overflow-y-auto px-4 py-3 space-y-3.5">
          {!s.busy && !s.log.some((e) => e.kind === 'narrator') && (
            <div className="text-[11px] text-slate-500 leading-snug space-y-2">
              <div>
                Anlatıcı yalnızca karakterinin gördüğünü bilir. Zaman yalnızca sen bir şey yaptığında ilerler. Ne yapacağını
                seçeneklerden seçebilir ya da serbestçe yazabilirsin.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={startStory}
                  disabled={conn !== 'ok'}
                  className="rounded-md border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-amber-100 hover:bg-amber-400/25 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                >
                  Hikâyeyi başlat
                </button>
                {conn !== 'ok' && nset.provider === 'ollama' && geminiConfigured === true && (
                  <button
                    type="button"
                    onClick={() => updateNset({ provider: 'gemini' })}
                    className="rounded-md border border-sky-400/40 bg-sky-400/15 px-2.5 py-1 text-sky-100 hover:bg-sky-400/25 cursor-pointer"
                  >
                    Yerel Ollama kapalı — Gemini ile başlat
                  </button>
                )}
              </div>
            </div>
          )}
          {s.log.map((e) => (
            <Entry key={e.id} e={e} />
          ))}
          {s.busy && s.streaming && (
            <div className="mr-4 text-slate-100 leading-relaxed">
              <div className="whitespace-pre-wrap font-serif text-[calc(15px*var(--anl-fs,1))] leading-[1.65]">
                {s.streaming}
                {!s.fixing && <span className="ml-0.5 inline-block w-1.5 animate-pulse text-amber-300">▍</span>}
              </div>
            </div>
          )}
          {s.summarizing && !s.busy && (
            <div className="flex items-center gap-2 text-[10.5px] text-slate-500">
              <Loader2 className="w-3 h-3 animate-spin" /> Eski olaylar özetleniyor…
            </div>
          )}
          {s.busy && (
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> {s.fixing ? 'Anlatı düzeltiliyor…' : s.streaming ? 'Anlatıcı yazıyor…' : 'Anlatıcı düşünüyor…'}
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="ml-auto rounded border border-white/15 px-1.5 text-slate-400 hover:bg-white/10 cursor-pointer"
              >
                Durdur
              </button>
            </div>
          )}
        </div>
  );

  return (
    <section
      aria-label="Anlatıcı"
      className={`flex flex-col w-[min(94vw,400px)] rounded-lg border border-white/15 bg-[#12161b]/92 text-xs text-slate-200 shadow-xl ${wide ? 'flex-row!' : ''} ${className}`}
    >
      {wide && log}
      <div className={wide ? 'w-[400px] shrink-0 min-h-0 flex flex-col overflow-y-auto border-l border-white/10 [&>*]:shrink-0' : 'contents'}>
      <header className="relative flex items-center gap-2 border-b border-white/10 px-3 py-2">
        {/* Görünmez taşıma tutamacı: başlığın en solundan tutup sürükle */}
        <span aria-hidden title="Sürükleyerek taşı" className="absolute inset-y-0 left-0 w-3 cursor-move touch-none" />
        <BookOpen className="w-4 h-4 text-amber-300" />
        <span className="font-semibold text-slate-100">Anlatıcı</span>
        <span className={`w-2 h-2 rounded-full ${connDot}`} title={connTitle} />
        <span className="text-[10px] text-slate-500 truncate">{character.name}</span>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            title="Anlatıcı ayarları"
            className="rounded p-1 text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Küçült"
            className="rounded p-1 text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="flex gap-2 border-b border-white/10 px-3 py-1.5">
        <NeedBar label="Can" health value={(character.hp / character.maxHp) * 100} word={`${character.hp}/${character.maxHp}`} />
        {NEED_IDS.map((id) => (
          <NeedBar key={id} label={NEED_LABEL[id]} value={character.needs[id]} word={needWord(id, character.needs[id])} />
        ))}
      </div>
      <div className="border-b border-white/10 px-3 py-1 text-[10px] text-slate-400 flex flex-wrap gap-x-2">
        {ABILITY_IDS.map((id) => (
          <span key={id} title={`${ABILITY_LABEL[id]} ${character.abilities[id]}`}>
            {ABILITY_LABEL[id]} <span className="text-slate-200">{formatMod(abilityMod(character.abilities[id]))}</span>
          </span>
        ))}
      </div>
      <div
        className="border-b border-white/10 px-3 py-1 text-[10px] text-slate-400 truncate"
        title={[character.clothing, ...character.inventory].join(', ')}
      >
        <span className="text-amber-200/80">Kese: {formatMoney(character.money ?? 0)}</span>
        {character.inventory.includes('bir bölge haritası') && (
          <>
            {' · '}
            <button
              type="button"
              onClick={openRegionMap}
              disabled={s.busy || !!s.pendingDice || timeRunning}
              className="text-amber-200 underline decoration-dotted hover:text-amber-100 disabled:opacity-40 cursor-pointer"
              title="Haritayı açıp incele: arazinin sisi kalkar"
            >
              Haritayı aç
            </button>
          </>
        )}
        {character.inventory.length > 0 && <> · Üzerinde: {character.inventory.join(', ')}</>}
      </div>

      {settingsOpen && (
        <div className="border-b border-white/10 px-3 py-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
            {onSaveGame && (
              <button
                type="button"
                disabled={s.busy || timeRunning}
                onClick={() => {
                  setSaveMsg('Kaydediliyor…');
                  void onSaveGame().then(setSaveMsg, (e: Error) => setSaveMsg(`Kaydedilemedi: ${e.message}`));
                }}
                className="rounded border border-white/15 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                Kaydet
              </button>
            )}
            {onMainMenu && (
              <button
                type="button"
                disabled={s.busy || timeRunning}
                onClick={onMainMenu}
                className="rounded border border-white/15 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                Ana menü
              </button>
            )}
            <span className="text-[10.5px] text-slate-500">{saveMsg || 'Her anlatıdan sonra otomatik kaydedilir.'}</span>
          </div>
          <label className="block pt-1 text-[11px] text-slate-400">Anlatıcı sağlayıcısı</label>
          <div className="flex gap-1">
            {(
              [
                { id: 'ollama', label: 'Ollama (Yerel)' },
                { id: 'gemini', label: 'Gemini' },
              ] as { id: NarratorProvider; label: string }[]
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => updateNset({ provider: p.id })}
                className={`flex-1 rounded border px-1.5 py-1 text-[11px] cursor-pointer ${
                  nset.provider === p.id
                    ? 'border-amber-400/50 bg-amber-400/20 text-amber-100'
                    : 'border-white/15 text-slate-300 hover:bg-white/10'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {nset.provider === 'gemini' ? (
            <>
              <label className="block pt-1 text-[11px] text-slate-400">Gemini modeli</label>
              <div className="flex gap-1.5">
                <select
                  value={activeGeminiModel}
                  onChange={(e) => updateNset({ geminiModel: e.target.value })}
                  className="flex-1 rounded border border-white/15 bg-black/30 px-1.5 py-1 text-slate-100"
                >
                  {geminiModels.map((gm) => (
                    <option key={gm.id} value={gm.id}>
                      {gm.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <>
              <label className="block pt-1 text-[11px] text-slate-400">Ollama modeli</label>
              <div className="flex gap-1.5">
                <select
                  value={model}
                  onChange={(e) => {
                    setModel(e.target.value);
                    saveModelName(e.target.value);
                  }}
                  className="flex-1 rounded border border-white/15 bg-black/30 px-1.5 py-1 text-slate-100"
                >
                  {[...new Set([...KNOWN_MODELS.map((k) => k.name), model, ...(models ?? [])])].map((m) => (
                    <option key={m} value={m}>
                      {modelLabel(m)}
                      {models && !models.includes(m) ? ' (kurulu değil)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
          <div className="text-[10.5px] text-slate-500">{connTitle}</div>

          <label className="block pt-1 text-[11px] text-slate-400">Yaratıcılık</label>
          <div className="flex gap-1">
            {(Object.keys(CREATIVITY_META) as Creativity[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => updateNset({ creativity: c })}
                title={CREATIVITY_META[c].hint}
                className={`flex-1 rounded border px-1.5 py-1 text-[11px] cursor-pointer ${
                  nset.creativity === c
                    ? 'border-amber-400/50 bg-amber-400/20 text-amber-100'
                    : 'border-white/15 text-slate-300 hover:bg-white/10'
                }`}
              >
                {CREATIVITY_META[c].label}
              </button>
            ))}
          </div>
          <div className="text-[10.5px] text-slate-500">{CREATIVITY_META[nset.creativity].hint}.</div>

          <div className="pt-1 text-[11px] text-slate-200">Düşünme</div>
          <div className="flex gap-1">
            {(Object.keys(THINK_META) as ThinkLevel[]).map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => updateNset({ think: lv })}
                className={`flex-1 rounded border px-1.5 py-0.5 text-[10.5px] ${
                  nset.think === lv
                    ? 'border-amber-400/50 bg-amber-400/20 text-amber-100'
                    : 'border-white/15 text-slate-300 hover:bg-white/10'
                }`}
              >
                {THINK_META[lv].label}
              </button>
            ))}
          </div>
          <div className="text-[10.5px] text-slate-500">{THINK_META[nset.think].hint}.</div>

        </div>
      )}

      {!wide && log}

      {encounter && (
        <div
          className={`border-t px-3 py-1.5 text-[11px] ${
            encounter.hostile ? 'border-rose-500/30 bg-rose-500/10 text-rose-100' : 'border-sky-400/30 bg-sky-400/10 text-sky-100'
          }`}
        >
          <div className="font-medium">{encounter.hostile ? 'Tehlike' : 'Karşılaşma'}: {encounter.label}</div>
          {encounter.hostile && encounter.foes.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px]">
              {encounter.foes.map((f, i) => (
                <span key={i} className={f.state === 'ayakta' ? '' : 'opacity-50 line-through'}>
                  {f.name} {f.state === 'ayakta' ? `${f.hp}/${f.maxHp}` : f.state}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {s.options.length > 0 && !s.busy && !s.pendingDice && !timeRunning && (
        <div className="border-t border-white/10 px-3 py-2 flex flex-col gap-1">
          {s.options.map((o, i) => (
            <button
              key={i}
              type="button"
              onClick={() => send(o)}
              className="text-left rounded-md border border-white/12 bg-white/5 px-2 py-1 text-[calc(11.5px*var(--anl-fs,1))] text-slate-100 hover:bg-amber-400/15 hover:border-amber-400/40 cursor-pointer"
            >
              <span className="text-amber-300 mr-1.5">{i + 1}.</span>
              {o}
            </button>
          ))}
        </div>
      )}

      {s.pendingDice && !s.busy && (
        <div className="border-t border-white/10 px-3 py-2 space-y-1.5">
          <div className="text-[11px] text-amber-100">
            Anlatıcı zar istiyor: <span className="text-slate-300">{s.pendingDice.reason}</span>
          </div>
          <button
            type="button"
            onClick={roll}
            className="w-full flex items-center justify-center gap-2 rounded-md border border-amber-400/45 bg-amber-400/20 px-2 py-1.5 font-medium text-amber-100 hover:bg-amber-400/30 cursor-pointer"
          >
            <Dices className="w-4 h-4" /> Zar at ({describeRequest(s.pendingDice, character, now)})
          </button>
        </div>
      )}

      <form
        className="flex items-end gap-1.5 border-t border-white/10 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={2}
          placeholder={
            timeRunning ? 'Zaman ilerliyor…' : s.pendingDice ? 'Önce zarı at' : s.busy ? 'Anlatıcı yanıtlıyor…' : 'Ne yapıyorsun?'
          }
          disabled={disabled}
          className="flex-1 resize-none rounded-md border border-white/15 bg-black/30 px-2 py-1.5 text-[calc(12px*var(--anl-fs,1))] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/50 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || !input.trim()}
          title="Gönder (Enter)"
          className="rounded-md border border-amber-400/40 bg-amber-400/15 p-2 text-amber-100 hover:bg-amber-400/25 disabled:opacity-40 cursor-pointer disabled:cursor-default"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
      </div>
    </section>
  );
}
