import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import http from 'node:http';
import path from 'path';
import type {Connect, Plugin} from 'vite';
import {defineConfig} from 'vite';

// Yerel anlatıcı (Ollama) için: /ollama/... isteklerini 127.0.0.1:11434'e aktarır.
// Ollama kapalıyken proxy hatası üretmeden temiz yanıt döndürür.
function createOllamaMiddleware(): Connect.NextHandleFunction {
  return (req, res) => {
    const targetPath = req.url && req.url.startsWith('/') ? req.url : `/${req.url ?? ''}`;
    const headers: http.OutgoingHttpHeaders = {...req.headers, host: '127.0.0.1:11434'};
    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: 11434,
        path: targetPath,
        method: req.method,
        headers,
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers);
        proxyRes.pipe(res);
      },
    );

    proxyReq.on('error', () => {
      if (res.headersSent || res.writableEnded) {
        if (!res.writableEnded) res.end();
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (targetPath.startsWith('/api/tags')) {
        res.statusCode = 200;
        res.end(JSON.stringify({models: [], offline: true}));
      } else {
        res.statusCode = 503;
        res.end(JSON.stringify({error: "Ollama'ya bağlanılamadı (127.0.0.1:11434)."}));
      }
    });

    req.on('aborted', () => {
      proxyReq.destroy();
    });

    req.pipe(proxyReq);
  };
}

function ollamaSafeProxyPlugin(): Plugin {
  const middleware = createOllamaMiddleware();
  return {
    name: 'ollama-safe-proxy',
    configureServer(server) {
      server.middlewares.use('/ollama', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/ollama', middleware);
    },
  };
}

// Oyun kayıtları: oyun klasöründe kayitlar/otomatik ve kayitlar/manuel altında JSON dosyaları.
// Her dosyanın ilk satırı kısa bilgi (ad, zaman), ikinci satırı kaydın kendisi.
//   GET  /kayit/liste           → tüm kayıtların kısa bilgisi
//   GET  /kayit/oku?id=…        → bir kaydın dosyası
//   POST /kayit/yaz?tur=oto|el  → yeni kayıt dosyası (otomatiklerden en yeni OTO_KEEP tanesi kalır)
const SAVE_ROOT = path.resolve(import.meta.dirname, 'kayitlar');
const SAVE_DIRS = {oto: 'otomatik', el: 'manuel'} as const;
const OTO_KEEP = 5;

function readFirstLine(file: string): string {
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
}

function stampName(ms: number): string {
  const d = new Date(Number.isFinite(ms) ? ms : Date.now());
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`;
}

function createSaveMiddleware(): Connect.NextHandleFunction {
  return (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const send = (code: number, body: unknown) => {
      res.statusCode = code;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method === 'GET' && url.pathname === '/liste') {
        const out: unknown[] = [];
        for (const dir of Object.values(SAVE_DIRS)) {
          const full = path.join(SAVE_ROOT, dir);
          if (!fs.existsSync(full)) continue;
          for (const f of fs.readdirSync(full)) {
            if (!f.endsWith('.json')) continue;
            try {
              out.push({...JSON.parse(readFirstLine(path.join(full, f))), id: `${dir}/${f}`});
            } catch {
              /* bozuk dosya: atla */
            }
          }
        }
        return send(200, out);
      }
      if (req.method === 'GET' && url.pathname === '/oku') {
        const id = url.searchParams.get('id') ?? '';
        if (!/^(otomatik|manuel)\/[\w.-]+\.json$/.test(id)) return send(400, {error: 'geçersiz kayıt'});
        const file = path.join(SAVE_ROOT, id);
        if (!fs.existsSync(file)) return send(404, {error: 'kayıt yok'});
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        fs.createReadStream(file).pipe(res);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/yaz') {
        const tur = url.searchParams.get('tur') === 'el' ? 'el' : 'oto';
        const dir = path.join(SAVE_ROOT, SAVE_DIRS[tur]);
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          try {
            fs.mkdirSync(dir, {recursive: true});
            const name = `${stampName(Number(url.searchParams.get('zaman')))}.json`;
            const file = path.join(dir, name);
            fs.writeFileSync(file + '.tmp', Buffer.concat(chunks));
            fs.renameSync(file + '.tmp', file);
            if (tur === 'oto') {
              const old = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse().slice(OTO_KEEP);
              for (const f of old) fs.rmSync(path.join(dir, f), {force: true});
            }
            send(200, {id: `${SAVE_DIRS[tur]}/${name}`});
          } catch (e) {
            send(500, {error: String(e)});
          }
        });
        return;
      }
      send(404, {error: 'bilinmeyen istek'});
    } catch (e) {
      send(500, {error: String(e)});
    }
  };
}

function saveFilesPlugin(): Plugin {
  const middleware = createSaveMiddleware();
  return {
    name: 'masarpg-save-files',
    configureServer(server) {
      server.middlewares.use('/kayit', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/kayit', middleware);
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      ollamaSafeProxyPlugin(),
      saveFilesPlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {ignored: ['**/kayitlar/**']},
    },
  };
});
