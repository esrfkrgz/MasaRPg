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
  const data = (await res.json()) as { models?: { name: string }[] };
  return (data.models ?? []).map((m) => m.name);
}

export async function chat(
  model: string,
  messages: ChatMessage[],
  opts: { json?: boolean; think?: boolean; signal?: AbortSignal; numCtx?: number } = {}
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
        stream: false,
        think: opts.think ?? true,
        ...(opts.json ? { format: 'json' } : {}),
        options: { num_ctx: opts.numCtx ?? 16384, temperature: 0.8 },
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
  const data = (await res.json()) as { message?: { content?: string; thinking?: string } };
  return {
    content: data.message?.content ?? '',
    thinking: data.message?.thinking ?? '',
    durationMs: performance.now() - t0,
  };
}
