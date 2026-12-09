import type { ChatMessage, ChatReply, Creativity } from './ollama';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export interface GeminiModelInfo {
  id: string;
  label: string;
}

export interface GeminiStatus {
  configured: boolean;
  defaultModel: string;
  models: GeminiModelInfo[];
}

export async function fetchGeminiStatus(signal?: AbortSignal): Promise<GeminiStatus> {
  const res = await fetch('/api/narrator/status', { signal });
  if (!res.ok) {
    throw new Error(`Sunucu yanıt vermedi (${res.status})`);
  }
  return (await res.json()) as GeminiStatus;
}

export async function chatGemini(
  model: string,
  messages: ChatMessage[],
  opts: {
    json?: boolean;
    think?: boolean;
    creativity?: Creativity;
    maxOutputTokens?: number;
    signal?: AbortSignal;
    onDelta?: (content: string, thinking: string) => void;
  } = {}
): Promise<ChatReply> {
  const t0 = performance.now();
  let res: Response;
  try {
    res = await fetch('/api/narrator/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: opts.signal,
      body: JSON.stringify({
        model,
        messages,
        json: !!opts.json,
        think: !!opts.think,
        creativity: opts.creativity,
        maxOutputTokens: opts.maxOutputTokens,
        stream: !!opts.onDelta,
      }),
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('Gemini sunucusuna bağlanılamadı.');
  }

  if (!res.ok) {
    let msg = `Gemini hatası (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      /* metin okunamazsa varsayılan mesaj */
    }
    throw new Error(msg);
  }

  if (opts.onDelta && res.body) {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let content = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const part = JSON.parse(line) as { delta?: string; error?: string; done?: boolean };
        if (part.error) throw new Error(part.error);
        if (part.delta) {
          content += part.delta;
          opts.onDelta(content, '');
        }
      }
    }
    const tail = buf.trim();
    if (tail) {
      const part = JSON.parse(tail) as { delta?: string; error?: string; done?: boolean };
      if (part.error) throw new Error(part.error);
      if (part.delta) {
        content += part.delta;
        opts.onDelta(content, '');
      }
    }
    return { content, thinking: '', durationMs: performance.now() - t0 };
  }

  const data = (await res.json()) as { content?: string; error?: string };
  if (data.error) throw new Error(data.error);
  return {
    content: data.content ?? '',
    thinking: '',
    durationMs: performance.now() - t0,
  };
}
