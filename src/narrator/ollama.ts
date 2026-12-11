/**
 * Yerel Ollama sunucusu ile konuşma. Vite, `/ollama` yolunu http://127.0.0.1:11434 adresine yönlendirir
 * (vite.config.ts), böylece tarayıcıda CORS sorunu çıkmaz.
 */

export const DEFAULT_MODEL = 'gemma4-heretic:12b';
const MODEL_KEY = 'masarpg.anlaticiModeli';

/** Seçicide en üstte, dostça adla gösterilen modeller (Ollama'da kurulu olan diğerleri altta listelenir) */
export const KNOWN_MODELS: { name: string; label: string }[] = [
  { name: DEFAULT_MODEL, label: 'Gemma 4 Heretic 12B' },
];

/** Denenip bırakılan modeller: kayıtlı seçim bunlardan biriyse varsayılana dön */
const RETIRED_MODELS = [
  'hf.co/Chun121/Qwen3-4B-RPG-Roleplay-V2:unsloth.F16.gguf',
  'qwen3-4b-rpg-v2',
  'hf.co/sinhal/SageV2-8B-LongContext-NSFW-RP:sage-roleplay-q8_0.gguf',
  'gemma3:4b',
];

export function modelLabel(name: string): string {
  return KNOWN_MODELS.find((m) => m.name === name)?.label ?? name;
}

/** Bazı modeller (ör. Qwen3) düşünceyi ayrı alanda değil, yanıtın içinde <think>…</think> olarak verir: ayır */
function splitThink(content: string, thinking: string): { content: string; thinking: string } {
  const m = content.match(/^\s*<think>([\s\S]*?)(<\/think>|$)/);
  if (!m) return { content, thinking };
  return { content: m[2] ? content.slice(m[0].length).trimStart() : '', thinking: (thinking + m[1]).trim() };
}
const BASE = '/ollama';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatReply {
  content: string;
  thinking: string;
  durationMs: number;
}

export function loadModelName(): string {
  try {
    const saved = localStorage.getItem(MODEL_KEY);
    if (!saved || RETIRED_MODELS.includes(saved)) return DEFAULT_MODEL;
    return saved;
  } catch {
    return DEFAULT_MODEL;
  }
}

export function saveModelName(name: string) {
  try {
    localStorage.setItem(MODEL_KEY, name);
  } catch {
    /* yok say */
  }
}

export async function listModels(): Promise<string[]> {
  const res = await fetch(`${BASE}/api/tags`);
  if (!res.ok) throw new Error(`Ollama yanıt vermedi (${res.status})`);
  const data = (await res.json()) as { models?: { name: string }[]; offline?: boolean };
  if (data.offline) {
    throw new Error('Ollama çevrimdışı');
  }
  return (data.models ?? []).map((m) => m.name);
}

// ---------------------------------------------------------------------------
// Anlatıcı ayarları (tarayıcıda saklanır)

export type Creativity = 'sadik' | 'dengeli' | 'yaratici';
export type NarratorProvider = 'ollama' | 'gemini';

export const CREATIVITY_META: Record<Creativity, { label: string; hint: string; temperature: number; top_p: number }> = {
  sadik: { label: 'Sadık', hint: 'Az uydurur, kurallara sıkı uyar, anlatı daha sade', temperature: 0.4, top_p: 0.85 },
  dengeli: { label: 'Dengeli', hint: 'Orta', temperature: 0.65, top_p: 0.9 },
  yaratici: { label: 'Yaratıcı', hint: 'Daha renkli anlatı, uydurma riski daha yüksek', temperature: 0.9, top_p: 0.95 },
};

export type ThinkLevel = 'kapali' | 'dusuk' | 'orta' | 'yuksek';

export const THINK_META: Record<
  ThinkLevel,
  { label: string; hint: string; api: false | 'low' | 'medium' | 'high'; prompt: string; /** Düşünce bu kadar karakteri geçerse kesilir (0 = sınırsız) */ budget: number }
> = {
  kapali: { label: 'Kapalı', hint: 'Düşünmeden yanıtlar: en hızlısı', api: false, prompt: '', budget: 0 },
  dusuk: {
    label: 'Düşük',
    hint: 'Kısa düşünür: hızlı, kurallara biraz daha sadık',
    api: 'low',
    prompt:
      'THINKING: at most 3 short bullet points (≈60 words in total): what the situation is, what the rules say, what you will narrate. Do not weigh options one by one, do not draft, do not re-check. Then answer immediately (the answer in Turkish).',
    budget: 500,
  },
  orta: {
    label: 'Orta',
    hint: 'Dengeli düşünme: biraz daha yavaş',
    api: 'medium',
    prompt:
      'THINKING: at most 6 short bullet points (≈150 words in total). Do not weigh options at length, do not draft. Then answer immediately (the answer in Turkish).',
    budget: 1500,
  },
  yuksek: { label: 'Yüksek', hint: 'Uzun düşünür: en sadık ama 5–10 kat yavaş', api: 'high', prompt: '', budget: 0 },
};

export interface NarratorSettings {
  provider: NarratorProvider;
  geminiModel: string;
  /** Düşünme düzeyi (yüksek = yavaş ama kurallara daha sadık) */
  think: ThinkLevel;
  creativity: Creativity;
}

const SETTINGS_KEY = 'masarpg.anlaticiAyarlari';
const DEFAULT_SETTINGS: NarratorSettings = {
  provider: 'ollama',
  geminiModel: 'gemini-4-hydrogen',
  think: 'dusuk',
  creativity: 'sadik',
};

export function loadNarratorSettings(): NarratorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NarratorSettings> & { think?: unknown };
      // Eski açık/kapalı ayarı: hız için Düşük düzeye taşı
      if (typeof parsed.think !== 'string' || !(parsed.think in THINK_META)) parsed.think = 'dusuk';
      return { ...DEFAULT_SETTINGS, ...parsed } as NarratorSettings;
    }
  } catch {
    /* yok say */
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveNarratorSettings(s: NarratorSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* yok say */
  }
}

/** Oyun için örnekleme ayarları */
export function samplingOptions(s: NarratorSettings): Record<string, number> {
  const c = CREATIVITY_META[s.creativity];
  return {
    temperature: c.temperature,
    top_p: c.top_p,
    top_k: 40,
    // Aynı kalıpları tekrarlamasın
    repeat_penalty: 1.1,
    // Kaçak uzun yanıtları kes. Düşünce de buna dahildir; düşük/orta düzeyde düşünceyi ayrı bütçe sınırlar,
    // bu yüzden pay bol bırakılır ki yanıt yarıda kalmasın.
    num_predict: s.think === 'kapali' ? 1500 : s.think === 'yuksek' ? 4000 : 3000,
  };
}

export async function chat(
  model: string,
  messages: ChatMessage[],
  opts: {
    json?: boolean;
    /** JSON şeması: model yanıtı bu biçime uymak zorunda kalır */
    schema?: object;
    think?: boolean | 'low' | 'medium' | 'high';
    signal?: AbortSignal;
    numCtx?: number;
    options?: Record<string, number>;
    /** Verilirse yanıt akışla gelir; her parçada o ana kadarki metin bildirilir */
    onDelta?: (content: string, thinking: string) => void;
    /**
     * Düşünce bütçesi (karakter). Yanıt başlamadan düşünce bunu geçerse istek kesilir ve aynı mesajlar
     * düşünmeden, yarım düşünce bir not olarak eklenip yeniden gönderilir. 0/boş = sınırsız.
     */
    thinkBudget?: number;
  } = {}
): Promise<ChatReply> {
  const t0 = performance.now();
  const budget = opts.thinkBudget && opts.think !== false ? opts.thinkBudget : 0;
  const streaming = !!opts.onDelta || budget > 0;
  // Kendi iptalimiz (bütçe aşımı) için ayrı denetleyici; dışarıdan gelen iptal de buna bağlanır
  const inner = new AbortController();
  const onOuterAbort = () => inner.abort();
  opts.signal?.addEventListener('abort', onOuterAbort);
  const send = (think: boolean | string, msgs: ChatMessage[] = messages, signal: AbortSignal = inner.signal) =>
    fetch(`${BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        model,
        messages: msgs,
        stream: streaming,
        think,
        ...(opts.schema ? { format: opts.schema } : opts.json ? { format: 'json' } : {}),
        options: { num_ctx: opts.numCtx ?? 16384, ...(opts.options ?? { temperature: 0.6 }) },
      }),
    });
  let res: Response;
  try {
    const think = opts.think ?? false;
    res = await send(think);
    // Model düzey (low/medium/high) kabul etmiyorsa düz "açık" ile yeniden dene
    if (!res.ok && typeof think === 'string' && res.status >= 400 && res.status < 500) {
      res = await send(true);
    }
    // Model düşünmeyi hiç desteklemiyorsa (ör. içe aktarılmış GGUF) düşünmeden yanıtlat
    if (!res.ok && think !== false && res.status >= 400 && res.status < 500) {
      res = await send(false);
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('Ollama\'ya bağlanılamadı. Ollama açık mı? (ollama serve)');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Ollama hatası (${res.status}): ${txt.slice(0, 200)}`);
  }
  if (streaming && res.body) {
    try {
      const first = await readStream(res.body, opts.onDelta, budget);
      if (!first.cut) return { ...first.reply, durationMs: performance.now() - t0 };
      // Fazla düşündü: kes, yarım düşünceyi not olarak ver ve düşünmeden yanıtlat
      inner.abort();
      const partial = first.reply.thinking.trim();
      const lastUser = messages.map((m) => m.role).lastIndexOf('user');
      const note: ChatMessage = {
        role: 'system',
        content: `Kısa ön düşüncen (yarım kaldı, devam ettirme):\n${partial}\n\nŞimdi düşünmeden, doğrudan yanıtla.`,
      };
      const msgs = lastUser >= 0 ? [...messages.slice(0, lastUser), note, ...messages.slice(lastUser)] : [...messages, note];
      let res2: Response;
      try {
        res2 = await send(false, msgs, opts.signal ?? new AbortController().signal);
      } catch (e) {
        if ((e as Error).name === 'AbortError') throw e;
        throw new Error('Ollama\'ya bağlanılamadı. Ollama açık mı? (ollama serve)');
      }
      if (!res2.ok || !res2.body) {
        const txt = await res2.text().catch(() => '');
        throw new Error(`Ollama hatası (${res2.status}): ${txt.slice(0, 200)}`);
      }
      const shown = `${partial} …(kısa kesildi)`;
      const second = await readStream(res2.body, opts.onDelta ? (c) => opts.onDelta!(c, shown) : undefined, 0);
      return { content: second.reply.content, thinking: shown, durationMs: performance.now() - t0 };
    } finally {
      opts.signal?.removeEventListener('abort', onOuterAbort);
    }
  }
  opts.signal?.removeEventListener('abort', onOuterAbort);
  const data = (await res.json()) as { message?: { content?: string; thinking?: string } };
  return {
    ...splitThink(data.message?.content ?? '', data.message?.thinking ?? ''),
    durationMs: performance.now() - t0,
  };
}

/** Akışı okur. Bütçe verilmişse ve yanıt başlamadan düşünce onu aşarsa okumayı bırakır (cut: true). */
async function readStream(
  body: ReadableStream<Uint8Array>,
  onDelta: ((content: string, thinking: string) => void) | undefined,
  budget: number
): Promise<{ reply: { content: string; thinking: string }; cut: boolean }> {
    // Akış: her satır bir JSON parçası ({"message":{"content":"..."},"done":false})
    const reader = body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let content = '';
    let thinking = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try {
          const part = JSON.parse(line) as { message?: { content?: string; thinking?: string }; error?: string };
          if (part.error) throw new Error(`Ollama hatası: ${part.error}`);
          content += part.message?.content ?? '';
          thinking += part.message?.thinking ?? '';
        } catch (e) {
          if ((e as Error).message.startsWith('Ollama')) throw e;
        }
      }
      const sp = splitThink(content, thinking);
      onDelta?.(sp.content, sp.thinking);
      if (budget > 0 && !sp.content.trim() && sp.thinking.length > budget) {
        await reader.cancel().catch(() => {});
        return { reply: sp, cut: true };
      }
    }
    return { reply: splitThink(content, thinking), cut: false };
}
