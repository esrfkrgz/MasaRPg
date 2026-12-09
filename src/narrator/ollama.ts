/**
 * Yerel Ollama sunucusu ile konuşma. Vite, `/ollama` yolunu http://127.0.0.1:11434 adresine yönlendirir
 * (vite.config.ts), böylece tarayıcıda CORS sorunu çıkmaz.
 */

export const DEFAULT_MODEL = 'gemma4-heretic:12b';
const MODEL_KEY = 'masarpg.anlaticiModeli';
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
    return localStorage.getItem(MODEL_KEY) || DEFAULT_MODEL;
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

export interface NarratorSettings {
  provider: NarratorProvider;
  geminiModel: string;
  /** Düşünme (yavaş ama kurallara daha sadık) */
  think: boolean;
  creativity: Creativity;
}

const SETTINGS_KEY = 'masarpg.anlaticiAyarlari';
const DEFAULT_SETTINGS: NarratorSettings = {
  provider: 'ollama',
  geminiModel: 'gemini-4-hydrogen',
  think: false,
  creativity: 'sadik',
};

export function loadNarratorSettings(): NarratorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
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
    // Kaçak uzun yanıtları kes (düşünme açıkken düşünce de buna dahil)
    num_predict: s.think ? 4000 : 900,
  };
}

export async function chat(
  model: string,
  messages: ChatMessage[],
  opts: {
    json?: boolean;
    /** JSON şeması: model yanıtı bu biçime uymak zorunda kalır */
    schema?: object;
    think?: boolean;
    signal?: AbortSignal;
    numCtx?: number;
    options?: Record<string, number>;
    /** Verilirse yanıt akışla gelir; her parçada o ana kadarki metin bildirilir */
    onDelta?: (content: string, thinking: string) => void;
  } = {}
): Promise<ChatReply> {
  const t0 = performance.now();
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: opts.signal,
      body: JSON.stringify({
        model,
        messages,
        stream: !!opts.onDelta,
        think: opts.think ?? false,
        ...(opts.schema ? { format: opts.schema } : opts.json ? { format: 'json' } : {}),
        options: { num_ctx: opts.numCtx ?? 16384, ...(opts.options ?? { temperature: 0.6 }) },
      }),
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('Ollama\'ya bağlanılamadı. Ollama açık mı? (ollama serve)');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Ollama hatası (${res.status}): ${txt.slice(0, 200)}`);
  }
  if (opts.onDelta && res.body) {
    // Akış: her satır bir JSON parçası ({"message":{"content":"..."},"done":false})
    const reader = res.body.getReader();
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
      opts.onDelta(content, thinking);
    }
    return { content, thinking, durationMs: performance.now() - t0 };
  }
  const data = (await res.json()) as { message?: { content?: string; thinking?: string } };
  return {
    content: data.message?.content ?? '',
    thinking: data.message?.thinking ?? '',
    durationMs: performance.now() - t0,
  };
}
