import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type, type Content, type Schema } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Önerilen)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Hızlı)' },
] as const;

type AllowedGeminiModel = (typeof GEMINI_MODELS)[number]['id'];
const ALLOWED_MODEL_SET = new Set<string>(GEMINI_MODELS.map((m) => m.id));

type Creativity = 'sadik' | 'dengeli' | 'yaratici';

interface ChatMessageInput {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface NarratorChatRequest {
  model?: string;
  messages?: ChatMessageInput[];
  json?: boolean;
  think?: boolean;
  creativity?: Creativity;
  stream?: boolean;
  maxOutputTokens?: number;
}

const CREATIVITY_INSTRUCTION: Record<Creativity, string> = {
  sadik:
    'ÜSLUP: Kurallara ve verilen özetlere sıkı biçimde sadık kal; yalın, gerçekçi ve kısa cümlelerle anlat.',
  dengeli:
    'ÜSLUP: Dengeli, akıcı ve atmosferik bir masaüstü rol yapma anlatımı kullan; olmayan nesne/kişi uydurma.',
  yaratici:
    'ÜSLUP: Duyusal ayrıntıları (ışık, koku, ses, ruh hâli) zengin ve edebî tut; ancak DURUM dışından yeni varlık/olay ekleme.',
};

const ABILITY_ENUM = ['guc', 'ceviklik', 'dayaniklilik', 'zeka', 'sezgi', 'karizma'];
const SKILL_ENUM = [
  'kilic', 'balta', 'mizrak', 'yay', 'kalkan', 'yumruk', 'avcilik', 'tuzak',
  'otlar', 'sifa', 'iz', 'yon', 'gizlilik', 'ikna', 'pazarlik', 'gozdagi',
  'hayvan', 'asci', 'deri', 'demirci', 'simya', 'okuma', 'yok',
];
const ACTION_TYPE_ENUM = [
  'yuru', 'dinlen', 'uyu', 'ara', 'ic', 'ye', 'saldir', 'kac', 'saklan',
  'konus', 'mekan', 'al', 'sat', 'calis', 'davet', 'yoldas', 'yaklas',
  'teklif', 'gorev', 'lonca', 'baskin', 'siz', 'kullan', 'at', 'depo',
  'yolculuk', 'ogren', 'oku', 'uret', 'avla', 'yetenek', 'seruven', 'ceza', 'gizli',
  'ver', 'sir', 'belirsiz',
];
const ACTION_OP_ENUM = [
  'kabul', 'ugras', 'teslim', 'birak', 'kayit', 'al', 'kulak', 'topla',
  'koy', 'izle', 'ders', 'sec', 'kullan', 'yol', 'sorgula', 'karar', 'ode', 'ac', 'kapat',
  'arastir', 'sor',
];
const TALK_TOPIC_ENUM = ['sohbet', 'gecmis', 'dert', 'teselli', 'hediye', 'pay', 'ozur', 'elestir', 'istek_kabul', 'istek_ret', 'gorev', 'azat', 'coklu', 'kov'];
const ROMANCE_ENUM = ['iltifat', 'flort', 'itiraf', 'opucuk', 'yakinlik', 'soz'];
const DEED_ENUM = ['yardim', 'comertlik', 'cesaret', 'merhamet', 'durustluk', 'sadakat', 'fedakarlik', 'yalan', 'bencillik', 'acimasizlik', 'korkaklik', 'ihanet'];

const GEMINI_REPLY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    replikler: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          kisi: { type: Type.STRING },
          soz: { type: Type.STRING },
        },
        required: ['kisi', 'soz'],
      },
    },
    anlati: { type: Type.STRING },
    gecenDakika: { type: Type.INTEGER },
    eylem: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        tur: { type: Type.STRING, enum: ACTION_TYPE_ENUM },
        islem: { type: Type.STRING, enum: ACTION_OP_ENUM },
        beceri: { type: Type.STRING },
        tarif: { type: Type.STRING },
        ad: { type: Type.STRING },
        secim: { type: Type.STRING },
        id: { type: Type.STRING },
        cevap: { type: Type.STRING, enum: ['kabul', 'ret'] },
        konu: { type: Type.STRING, enum: TALK_TOPIC_ENUM },
        seviye: { type: Type.STRING, enum: ROMANCE_ENUM },
        yon: { type: Type.STRING },
        dakika: { type: Type.INTEGER, nullable: true },
        hedef: { type: Type.STRING, enum: ['su', 'yiyecek', 'odun', 'tas', 'iz', 'genel'] },
        esya: { type: Type.STRING },
        yer: { type: Type.STRING },
        adet: { type: Type.INTEGER },
        pazarlik: { type: Type.BOOLEAN },
        kisi: { type: Type.STRING },
        tutum: { type: Type.STRING, enum: ['olumlu', 'olumsuz', 'notr'] },
      },
      required: ['tur'],
    },
    zar: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        neden: { type: Type.STRING },
        yetenek: { type: Type.STRING, enum: ABILITY_ENUM },
        beceri: { type: Type.STRING, enum: SKILL_ENUM },
        zorluk: { type: Type.INTEGER },
      },
      required: ['neden', 'yetenek', 'zorluk'],
    },
    secenekler: { type: Type.ARRAY, items: { type: Type.STRING } },
    davranis: { type: Type.ARRAY, items: { type: Type.STRING, enum: DEED_ENUM } },
    anilar: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          kisi: { type: Type.STRING },
          ozet: { type: Type.STRING },
          onem: { type: Type.INTEGER },
        },
        required: ['kisi', 'ozet', 'onem'],
      },
    },
    izlenim: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          kisi: { type: Type.STRING },
          etki: { type: Type.INTEGER },
        },
        required: ['kisi', 'etki'],
      },
    },
  },
  required: ['replikler', 'anlati', 'gecenDakika', 'eylem', 'zar', 'secenekler', 'davranis', 'anilar', 'izlenim'],
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildGeminiPayload(body: NarratorChatRequest) {
  const model: AllowedGeminiModel =
    body.model && ALLOWED_MODEL_SET.has(body.model)
      ? (body.model as AllowedGeminiModel)
      : 'gemini-4-hydrogen';

  const rawMsgs = Array.isArray(body.messages) ? body.messages : [];
  const systemParts: string[] = [];
  const contents: Content[] = [];

  for (const m of rawMsgs) {
    if (!m || typeof m.content !== 'string' || !m.content.trim()) continue;
    if (m.role === 'system') {
      systemParts.push(m.content.trim());
      continue;
    }
    const role = m.role === 'assistant' ? 'model' : 'user';
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role && prev.parts) {
      prev.parts.push({ text: m.content });
    } else {
      contents.push({ role, parts: [{ text: m.content }] });
    }
  }

  if (body.creativity && CREATIVITY_INSTRUCTION[body.creativity]) {
    systemParts.push(CREATIVITY_INSTRUCTION[body.creativity]);
  }

  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Devam et.' }] });
  }

  const thinkingConfigFor = (m: AllowedGeminiModel) => ({
    thinkingLevel:
      m === 'gemini-3.1-flash-lite'
        ? body.think
          ? ThinkingLevel.HIGH
          : ThinkingLevel.MINIMAL
        : body.think
          ? ThinkingLevel.HIGH
          : ThinkingLevel.LOW,
  });

  const baseConfig: Record<string, unknown> = {};
  if (systemParts.length > 0) {
    baseConfig.systemInstruction = systemParts.join('\n\n');
  }
  if (body.json) {
    baseConfig.responseMimeType = 'application/json';
    baseConfig.responseSchema = GEMINI_REPLY_SCHEMA;
  }
  if (typeof body.maxOutputTokens === 'number' && body.maxOutputTokens > 0) {
    baseConfig.maxOutputTokens = Math.min(8192, Math.round(body.maxOutputTokens));
  }

  const configFor = (m: AllowedGeminiModel): Record<string, unknown> => ({
    ...baseConfig,
    thinkingConfig: thinkingConfigFor(m),
  });

  return { model, contents, configFor };
}

function isRetryable503(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /UNAVAILABLE|503|high demand|overloaded/i.test(msg);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err ?? 'Bilinmeyen hata');
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
    return {
      status: 403,
      message: 'Gemini API anahtarı geçersiz veya yetkisiz. Lütfen Ayarlar > Secrets panelinden GEMINI_API_KEY değerini kontrol edin.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
    return {
      status: 429,
      message: 'Gemini istek kotası doldu (429). Kısa süre bekleyin veya Ayarlar > Secrets panelindeki anahtarı kontrol edin.',
    };
  }
  if (/UNAVAILABLE|503|high demand|overloaded/i.test(msg)) {
    return {
      status: 503,
      message: 'Gemini sunucuları şu anda geçici olarak çok yoğun (503). Birkaç saniye bekleyip tekrar deneyin.',
    };
  }
  if (/NOT_FOUND|404/i.test(msg)) {
    return {
      status: 404,
      message: `Seçilen Gemini modeli bulunamadı: ${msg}`,
    };
  }
  return { status: 500, message: `Gemini hatası: ${msg}` };
}

// Üretim modunda yerel anlatıcı (Ollama) için: /ollama/... isteklerini 127.0.0.1:11434'e aktarır.
// (Geliştirme modunda aynı işi vite.config.ts içindeki proxy yapar.)
function attachProdOllamaProxy(app: express.Express) {
  app.use('/ollama', (req, res) => {
    const targetPath = req.url && req.url.startsWith('/') ? req.url : `/${req.url ?? ''}`;
    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: 11434,
        path: targetPath,
        method: req.method,
        headers: { ...req.headers, host: '127.0.0.1:11434' },
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers);
        proxyRes.pipe(res);
      }
    );
    proxyReq.on('error', () => {
      if (res.headersSent || res.writableEnded) {
        if (!res.writableEnded) res.end();
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (targetPath.startsWith('/api/tags')) {
        res.status(200).end(JSON.stringify({ models: [], offline: true }));
      } else {
        res.status(503).end(JSON.stringify({ error: "Ollama'ya bağlanılamadı (127.0.0.1:11434)." }));
      }
    });
    req.on('aborted', () => proxyReq.destroy());
    req.pipe(proxyReq);
  });
}

function attachProdSaves(app: express.Express) {
  const SAVE_ROOT = path.resolve(import.meta.dirname, 'kayitlar');
  const SAVE_DIRS = { oto: 'otomatik', el: 'manuel' } as const;
  const OTO_KEEP = 5;

  const readFirstLine = (file: string) => {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(8192);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      const text = buf.subarray(0, n).toString('utf8');
      const nl = text.indexOf('\n');
      return nl >= 0 ? text.slice(0, nl) : text;
    } finally {
      fs.closeSync(fd);
    }
  };

  app.get('/kayit/liste', (_req, res) => {
    const out: unknown[] = [];
    for (const dir of Object.values(SAVE_DIRS)) {
      const full = path.join(SAVE_ROOT, dir);
      if (!fs.existsSync(full)) continue;
      for (const f of fs.readdirSync(full)) {
        if (!f.endsWith('.json')) continue;
        try {
          out.push({ ...JSON.parse(readFirstLine(path.join(full, f))), id: `${dir}/${f}` });
        } catch {
          /* bozuk dosya: atla */
        }
      }
    }
    res.json(out);
  });

  app.get('/kayit/oku', (req, res) => {
    const id = String(req.query.id ?? '');
    if (!/^(otomatik|manuel)\/[\w.-]+\.json$/.test(id)) {
      res.status(400).json({ error: 'geçersiz kayıt' });
      return;
    }
    const file = path.join(SAVE_ROOT, id);
    if (!fs.existsSync(file)) {
      res.status(404).json({ error: 'kayıt yok' });
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    fs.createReadStream(file).pipe(res);
  });

  app.post('/kayit/yaz', (req, res) => {
    const tur = req.query.tur === 'el' ? 'el' : 'oto';
    const dir = path.join(SAVE_ROOT, SAVE_DIRS[tur]);
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        fs.mkdirSync(dir, { recursive: true });
        const ms = Number(req.query.zaman);
        const d = new Date(Number.isFinite(ms) ? ms : Date.now());
        const p = (n: number, w = 2) => String(n).padStart(w, '0');
        const name = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}.json`;
        const file = path.join(dir, name);
        fs.writeFileSync(`${file}.tmp`, Buffer.concat(chunks));
        fs.renameSync(`${file}.tmp`, file);
        if (tur === 'oto') {
          const old = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse().slice(OTO_KEEP);
          for (const f of old) fs.rmSync(path.join(dir, f), { force: true });
        }
        res.json({ id: `${SAVE_DIRS[tur]}/${name}` });
      } catch (e) {
        res.status(500).json({ error: String(e) });
      }
    });
  });
}

async function main() {
  const app = express();

  // Sadece /api altındaki yollar için JSON gövde çözümleyici bağla (proxy akışlarını bozmasın)
  app.use('/api', express.json({ limit: '2mb' }));

  app.get('/api/narrator/status', (_req: Request, res: Response) => {
    const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({
      configured,
      defaultModel: 'gemini-4-hydrogen',
      models: GEMINI_MODELS,
    });
  });

  app.post('/api/narrator/chat', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY sunucuda ayarlı değil. Ayarlar > Secrets panelinden ekleyin.',
      });
      return;
    }

    const body = (req.body ?? {}) as NarratorChatRequest;
    const { model, contents, configFor } = buildGeminiPayload(body);
    const altModel: AllowedGeminiModel = model === 'gemini-4-hydrogen' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
    const attempts: { m: AllowedGeminiModel; delayMs: number }[] = [
      { m: model, delayMs: 0 },
      { m: altModel, delayMs: 400 },
      { m: model, delayMs: 1000 },
      { m: altModel, delayMs: 1500 },
    ];

    if (body.stream) {
      let aborted = false;
      res.on('close', () => {
        if (!res.writableEnded) aborted = true;
      });
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      try {
        let lastErr: unknown = null;
        let succeeded = false;
        let wroteAny = false;
        for (const att of attempts) {
          if (aborted) break;
          if (att.delayMs > 0) await sleep(att.delayMs);
          if (aborted) break;
          try {
            const stream = await ai.models.generateContentStream({
              model: att.m,
              contents,
              config: configFor(att.m),
            });
            for await (const chunk of stream) {
              if (aborted) break;
              const delta = chunk.text ?? '';
              if (delta) {
                wroteAny = true;
                res.write(`${JSON.stringify({ delta })}\n`);
              }
            }
            succeeded = true;
            break;
          } catch (err) {
            lastErr = err;
            if (wroteAny || !isRetryable503(err)) throw err;
          }
        }
        if (!succeeded && lastErr) throw lastErr;
        if (!aborted && !res.writableEnded) {
          res.write(`${JSON.stringify({ done: true })}\n`);
        }
      } catch (err) {
        if (!aborted && !res.writableEnded) {
          const { message } = formatGeminiError(err);
          res.write(`${JSON.stringify({ error: message })}\n`);
        }
      } finally {
        if (!res.writableEnded) {
          res.end();
        }
      }
      return;
    }

    let aborted = false;
    res.on('close', () => {
      if (!res.writableEnded) aborted = true;
    });
    try {
      let lastErr: unknown = null;
      for (const att of attempts) {
        if (aborted) return;
        if (att.delayMs > 0) await sleep(att.delayMs);
        if (aborted) return;
        try {
          const response = await ai.models.generateContent({
            model: att.m,
            contents,
            config: configFor(att.m),
          });
          res.json({ content: response.text ?? '' });
          return;
        } catch (err) {
          lastErr = err;
          if (!isRetryable503(err)) throw err;
        }
      }
      throw lastErr;
    } catch (err) {
      if (!res.writableEnded) {
        const { status, message } = formatGeminiError(err);
        res.status(status).json({ error: message });
      }
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    let viteMw: ((req: Request, res: Response, next: () => void) => void) | null = null;
    let resolveReady!: () => void;
    const viteReady = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });
    app.use(async (req, res, next) => {
      if (!viteMw) await viteReady;
      if (viteMw) viteMw(req, res, next);
      else next();
    });
    await new Promise<void>((resolve) => {
      httpServer.listen(PORT, '0.0.0.0', () => resolve());
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer } as never,
      },
      appType: 'spa',
    });
    viteMw = vite.middlewares as unknown as typeof viteMw;
    resolveReady();
    console.log(`MasaRPg sunucusu http://0.0.0.0:${PORT} adresinde çalışıyor`);
  } else {
    attachProdSaves(app);
    attachProdOllamaProxy(app);
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`MasaRPg sunucusu http://0.0.0.0:${PORT} adresinde çalışıyor`);
    });
  }
}

void main();
